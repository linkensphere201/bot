import { migrate } from './schema.ts';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export class Store {
  constructor(path) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, request_id TEXT UNIQUE NOT NULL,
        input TEXT NOT NULL, status TEXT NOT NULL, output TEXT, error TEXT,
        thread_id TEXT, turn_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, run_id TEXT NOT NULL,
        role TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY, kind TEXT NOT NULL,
        title TEXT NOT NULL, description TEXT NOT NULL, status TEXT NOT NULL,
        priority TEXT NOT NULL, due_date TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS item_events(id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL,
        run_id TEXT NOT NULL, action TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tool_calls(call_id TEXT PRIMARY KEY, run_id TEXT NOT NULL,
        payload TEXT NOT NULL, result TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS run_events(id INTEGER PRIMARY KEY, run_id TEXT NOT NULL,
        method TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL);`);
    migrate(this.db);
  }
  close() {
    this.db.close();
  }
  get(key) {
    return this.db.prepare('SELECT value FROM settings WHERE key=?').get(key)?.value;
  }
  set(key, value) {
    this.db
      .prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
      .run(key, value);
  }
  transaction(fn) {
    if (this.db.isTransaction) return fn();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  enqueue(requestId, input, opts = {}) {
    return this.transaction(() => {
      const existing = this.db.prepare('SELECT * FROM runs WHERE request_id=?').get(requestId);
      if (existing) {
        if (existing.input !== input || existing.payload !== (opts.payload ?? null))
          throw new Error('同一请求编号不能用于不同消息');
        return existing;
      }
      const id = randomUUID(),
        now = new Date().toISOString();
      this.db
        .prepare(
          'INSERT INTO runs(id,request_id,input,status,created_at,updated_at,conversation_id,refs,payload,retry_of) VALUES(?,?,?,?,?,?,?,?,?,?)',
        )
        .run(
          id,
          requestId,
          input,
          'queued',
          now,
          now,
          opts.topic ?? 2,
          JSON.stringify(opts.refs ?? {}),
          opts.payload ?? null,
          opts.retryOf ?? null,
        );
      this.db
        .prepare(
          'INSERT INTO messages(run_id,role,text,created_at,conversation_id,reply_to_id) VALUES(?,?,?,?,?,?)',
        )
        .run(id, 'user', input, now, opts.topic ?? 2, opts.refs?.replyToMessageId ?? null);
      return this.run(id);
    });
  }
  byRequest(id) {
    return this.db.prepare('SELECT id,status,input FROM runs WHERE request_id=?').get(id);
  }
  run(id) {
    return this.db.prepare('SELECT * FROM runs WHERE id=?').get(id);
  }
  next() {
    return this.db.prepare("SELECT * FROM runs WHERE status='queued' ORDER BY rowid LIMIT 1").get();
  }
  running(id, threadId) {
    this.transaction(() => {
      const changed = this.db
        .prepare(
          "UPDATE runs SET status='running',thread_id=?,updated_at=? WHERE id=? AND status='queued'",
        )
        .run(threadId, new Date().toISOString(), id);
      const task = this.run(id)?.delegated_item;
      if (changed.changes && task)
        this.itemAction(id, { action: 'update', id: task, status: 'in_progress' });
    });
  }
  turn(id, turnId) {
    this.db.prepare('UPDATE runs SET turn_id=? WHERE id=?').run(turnId, id);
  }
  finish(id, status, output = null, error = null) {
    this.transaction(() => {
      const current = this.run(id);
      if (
        !current ||
        !['queued', 'running', 'waiting_user', 'waiting_approval', 'cancelling'].includes(current.status)
      )
        return;
      const now = new Date().toISOString();
      if (current.delegated_item) {
        const taskStatus =
          status === 'completed' ? 'done' : status === 'cancelled' ? 'pending' : 'blocked';
        this.itemAction(id, { action: 'update', id: current.delegated_item, status: taskStatus });
      }
      this.db
        .prepare('UPDATE runs SET status=?,output=?,error=?,updated_at=? WHERE id=?')
        .run(status, output, error, now, id);
      if (output)
        this.db
          .prepare('INSERT INTO messages(run_id,role,text,created_at,conversation_id) VALUES(?,?,?,?,?)')
          .run(id, 'assistant', output, now, current.conversation_id);
    });
  }
  recover() {
    this.transaction(() => {
      for (const r of this.db
        .prepare("SELECT id FROM runs WHERE status IN ('running','cancelling')")
        .all())
        this.finish(r.id, 'interrupted', null, '服务中断，未自动重放，请核查后重试');
    });
  }
  event(runId, method, data) {
    this.db
      .prepare('INSERT INTO run_events(run_id,method,data,created_at) VALUES(?,?,?,?)')
      .run(runId, method, JSON.stringify(data), new Date().toISOString());
  }
  detail(id) {
    const item = this.db.prepare('SELECT * FROM items WHERE id=?').get(id);
    if (!item) return null;
    return {
      item,
      delegation:
        this.db
          .prepare(
            'SELECT id,status,error,input,conversation_id FROM runs WHERE delegated_item=? ORDER BY rowid DESC LIMIT 1',
          )
          .get(id) ?? null,
      links: this.db
        .prepare(
          'SELECT l.*,v.artifact_id,v.version,a.title artifact_title,m.conversation_id FROM links l LEFT JOIN versions v ON v.id=l.version_id LEFT JOIN artifacts a ON a.id=v.artifact_id LEFT JOIN messages m ON m.id=l.message_id WHERE l.item_id=? OR l.related_id=?',
        )
        .all(id, id),
      events: this.db.prepare('SELECT * FROM item_events WHERE item_id=? ORDER BY id').all(id),
    };
  }
  snapshot() {
    return {
      topics: this.db.prepare('SELECT id,title FROM conversations ORDER BY id DESC LIMIT 100').all(),
      threadId: this.get('thread_id') ?? null,
      messages: this.db
        .prepare('SELECT * FROM (SELECT * FROM messages ORDER BY id DESC LIMIT 200) ORDER BY id')
        .all(),
      runs: this.db
        .prepare(
          "SELECT r.*, (SELECT max(id) FROM messages WHERE run_id=r.id AND role='assistant') answer_id FROM runs r ORDER BY rowid DESC LIMIT 50",
        )
        .all(),
      items: this.db.prepare('SELECT * FROM items ORDER BY id DESC LIMIT 100').all(),
    };
  }
  tool(runId, callId, args) {
    return this.transaction(() => {
      const payload = JSON.stringify(args),
        previous = this.db.prepare('SELECT * FROM tool_calls WHERE call_id=?').get(callId);
      if (previous) {
        if (previous.run_id !== runId || previous.payload !== payload)
          throw new Error('工具调用标识冲突');
        return JSON.parse(previous.result);
      }
      if (this.run(runId)?.status !== 'running') throw new Error('当前执行不接受工具写入');
      const result = this.itemAction(runId, args);
      this.db
        .prepare('INSERT INTO tool_calls VALUES(?,?,?,?)')
        .run(callId, runId, payload, JSON.stringify(result));
      return result;
    });
  }
  itemAction(runId, a) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) throw new Error('工具参数必须是对象');
    const allowed = [
      'action',
      'id',
      'kind',
      'title',
      'description',
      'status',
      'priority',
      'due_date',
      'note',
    ];
    if (Object.keys(a).some((k) => !allowed.includes(k))) throw new Error('包含不支持的字段');
    const text = (v, field, max = 10000) => {
      if (typeof v !== 'string' || !v.trim() || v.length > max) throw new Error(`${field}无效`);
      return v.trim();
    };
    for (const [key, values] of Object.entries({
      kind: ['task', 'ticket'],
      status: ['pending', 'in_progress', 'done', 'blocked', 'waiting_user', 'cancelled'],
      priority: ['low', 'normal', 'high'],
    })) {
      if (a[key] != null && !values.includes(a[key])) throw new Error(`${key}无效`);
    }
    if (
      a.due_date != null &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(a.due_date) ||
        Number.isNaN(Date.parse(a.due_date)) ||
        new Date(a.due_date).toISOString().slice(0, 10) !== a.due_date)
    )
      throw new Error('截止日期必须为有效 YYYY-MM-DD');
    if (a.action === 'list') {
      return {
        items: this.db
          .prepare(
            'SELECT * FROM items WHERE (? IS NULL OR status=?) AND (? IS NULL OR kind=?) ORDER BY id DESC LIMIT 100',
          )
          .all(a.status ?? null, a.status ?? null, a.kind ?? null, a.kind ?? null),
      };
    }
    const now = new Date().toISOString();
    let id = a.id;
    if (a.action === 'create') {
      if (!a.kind) throw new Error('请选择任务或工单');
      const title = text(a.title, '标题', 200);
      if (a.description != null && typeof a.description !== 'string') throw new Error('描述无效');
      if ((a.description?.length ?? 0) > 10000) throw new Error('描述过长');
      id = Number(
        this.db
          .prepare(
            'INSERT INTO items(kind,title,description,status,priority,due_date,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)',
          )
          .run(
            a.kind,
            title,
            a.description ?? '',
            'pending',
            a.priority ?? 'normal',
            a.due_date ?? null,
            now,
            now,
          ).lastInsertRowid,
      );
    } else {
      if (!Number.isSafeInteger(id) || id < 1) throw new Error('请明确事项编号');
      const item = this.db.prepare('SELECT * FROM items WHERE id=?').get(id);
      if (!item) throw new Error('事项不存在');
      if (a.action === 'get')
        return {
          item,
          events: this.db.prepare('SELECT * FROM item_events WHERE item_id=? ORDER BY id').all(id),
        };
      if (a.action === 'update') {
        const fields = ['title', 'description', 'status', 'priority', 'due_date'].filter(
          (k) => Object.hasOwn(a, k) && (a[k] !== null || k === 'due_date'),
        );
        if (!fields.length) throw new Error('没有需要修改的字段');
        if (fields.includes('title')) text(a.title, '标题', 200);
        if (
          fields.includes('description') &&
          (typeof a.description !== 'string' || a.description.length > 10000)
        )
          throw new Error('描述无效');
        this.db
          .prepare(`UPDATE items SET ${fields.map((k) => `${k}=?`).join(',')},updated_at=? WHERE id=?`)
          .run(...fields.map((k) => a[k]), now, id);
      } else if (a.action === 'note') {
        text(a.note, '备注');
        this.db.prepare('UPDATE items SET updated_at=? WHERE id=?').run(now, id);
      } else throw new Error('不支持的事项操作');
    }
    if (a.action !== 'create')
      this.db.prepare('UPDATE items SET revision=revision+1 WHERE id=?').run(id);
    this.db
      .prepare('INSERT INTO item_events(item_id,run_id,action,data,created_at) VALUES(?,?,?,?,?)')
      .run(id, runId, a.action, JSON.stringify(a), now);
    return { saved: true, item: this.db.prepare('SELECT * FROM items WHERE id=?').get(id) };
  }
}
