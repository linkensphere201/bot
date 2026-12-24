import type { DatabaseSync } from 'node:sqlite';
import { Knowledge, privateText } from './knowledge.ts';
import { extractTitle, validateTitle } from './task-title.ts';
import { canonical, keys, requestKey, str, id, requireThat, type Data, type Ref } from './domain.ts';

interface StorePort {
  db: DatabaseSync;
  transaction<T>(fn: () => T): T;
  enqueue(requestId: string, text: string, options: Data): Data;
  itemAction(runId: string, args: Data): Data;
  tool(runId: string, callId: string, args: Data): Data;
  finish(runId: string, status: string, output?: string | null, error?: string | null): void;
  event(runId: string, method: string, data: Data): void;
}
export class Core extends Knowledge {
  store: StorePort;
  constructor(store: StorePort) {
    super(store.db);
    this.store = store;
  }
  operation(key: string, payload: Data, runId: string | null, perform: () => Data) {
    return this.store.transaction(() => {
      const fingerprint = canonical(payload);
      const old = this.one('SELECT * FROM operations WHERE id=?', key);
      if (old) {
        requireThat(old.payload === fingerprint, '同一请求不能更改操作或引用', 409);
        return JSON.parse(old.result);
      }
      const result = perform();
      this.write(
        'INSERT INTO operations(id,payload,result,run_id) VALUES(?,?,?,?)',
        key,
        fingerprint,
        JSON.stringify(result),
        runId,
      );
      return result;
    });
  }
  submit(input: Data, ready = true, retryOf?: string): Data {
    keys(input, ['requestId', 'text', 'conversationId', 'refs', 'intent']);
    const key = requestKey(input.requestId),
      text = str(input.text),
      refs: Ref = { ...input.refs };
    const payload = canonical({
      text,
      conversationId: input.conversationId,
      refs,
      intent: input.intent,
      retryOf,
    });
    return this.store.transaction(() => {
      const old = this.one('SELECT * FROM runs WHERE request_id=?', key);
      if (old) {
        requireThat(
          old.payload === payload ||
            (!old.payload &&
              old.input === text &&
              !input.conversationId &&
              !input.refs &&
              !input.intent &&
              !retryOf),
          '请求编号与原请求不一致',
          409,
        );
        return old;
      }
      const topic = this.validateRefs(refs, input.conversationId);
      if (refs.itemId && !refs.expectedRevision)
        refs.expectedRevision = this.get('items', refs.itemId).revision;
      const targets = [...text.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
      const conflict = refs.itemId && targets.some((n) => n !== refs.itemId);
      const run = this.store.enqueue(key, text, { topic, refs, payload, retryOf });
      const fromReply =
        refs.replyToMessageId &&
        !/不要|禁止|只读|如何|怎么/.test(text) &&
        /^(请)?(把|将)?.{0,18}转(为|成)?(任务|工单)[。！! ]?$/.test(text);
      if (conflict) {
        this.propose(
          run.id,
          {
            type: 'clarify',
            choices: [...new Set([refs.itemId, ...targets])].filter((n) =>
              this.one('SELECT id FROM items WHERE id=?', n!),
            ),
          },
          'waiting_user',
        );
      } else if (fromReply) {
        const source = this.get('messages', refs.replyToMessageId!);
        const artifact = refs.artifactVersionId && this.version(refs.artifactVersionId).title;
        const suggested = this.one(
          "SELECT json_extract(data,'$.title') title FROM run_events WHERE run_id=? AND method='task_title' ORDER BY id DESC LIMIT 1",
          source.run_id,
        )?.title;
        const title =
          artifact && [...artifact].length <= 20 && !/[\r\n]/.test(artifact)
            ? artifact
            : suggested || extractTitle(this.run(source.run_id).input, source.text);
        this.propose(run.id, {
          type: 'item',
          args: { action: 'create', kind: text.includes('工单') ? 'ticket' : 'task', title },
          refs,
        });
      } else {
        requireThat(ready, '执行器未连接', 503);
      }
      this.store.event(run.id, 'accepted', { topic, refs });
      return this.run(run.id);
    });
  }
  nameDefaultTopic(run: Data, output: string, suggested?: string) {
    if (
      run.conversation_id !== 2 ||
      privateText.test(run.input) ||
      /^(你好|嗨|测试|在吗|好|谢谢)[！!。？?]*$/.test(run.input)
    )
      return;
    const topic = this.get('conversations', 2);
    if (topic.title !== '日常交流') return;
    const flags = JSON.parse(this.one("SELECT value FROM settings WHERE key='topic:2'")?.value ?? '{}');
    if (flags.manualTitle) return;
    const title = suggested || extractTitle(run.input, output);
    if (!privateText.test(title) && title !== '跟进聊天事项')
      this.write("UPDATE conversations SET title=? WHERE id=2 AND title='日常交流'", title);
  }
  run(runId: string) {
    const run = this.one('SELECT * FROM runs WHERE id=?', runId);
    requireThat(run, '执行不存在', 404);
    return run;
  }
  inspect(runId: string) {
    const p = this.one('SELECT * FROM proposals WHERE run_id=? ORDER BY rowid DESC LIMIT 1', runId);
    return {
      ...this.run(runId),
      proposal: p ? { ...p, command: JSON.parse(p.command) } : null,
      changes: this.all('SELECT item_id,action FROM item_events WHERE run_id=?', runId),
      sources: this.all('SELECT * FROM sources WHERE run_id=?', runId),
    };
  }
  items(filters: Data = {}) {
    const before = Number(filters.before ?? Number.MAX_SAFE_INTEGER),
      limit = Math.min(100, id(Number(filters.limit ?? 50)));
    const q = String(filters.q ?? '').slice(0, 200);
    return this.all(
      `SELECT * FROM items WHERE id<? AND (?='' OR kind=?) AND (?='' OR status=?)
      AND (?='' OR due_date<=?) AND instr(lower(title||' '||description),lower(?)) ORDER BY id DESC LIMIT ?`,
      id(before),
      filters.kind ?? '',
      filters.kind ?? '',
      filters.status ?? '',
      filters.status ?? '',
      filters.due ?? '',
      filters.due ?? '',
      q,
      limit,
    );
  }
  delegate(item: Data, instructions: string, ready: boolean) {
    requireThat(ready, '执行器未连接，请稍后委派', 503);
    requireThat(
      item.kind === 'task' && !['done', 'cancelled'].includes(item.status),
      '只能委派未结束的任务',
    );
    requireThat(
      !this.one(
        "SELECT id FROM runs WHERE delegated_item=? AND status IN ('queued','running','cancelling')",
        item.id,
      ),
      '该任务已在执行队列中',
      409,
    );
    const source = this.one(
      'SELECT m.id,m.conversation_id FROM links l JOIN messages m ON l.message_id=m.id WHERE l.item_id=? ORDER BY l.rowid LIMIT 1',
      item.id,
    );
    const refs = { itemId: item.id, replyToMessageId: source?.id };
    const run = this.store.enqueue('delegate-' + crypto.randomUUID(), str(instructions, 10000), {
      topic: source?.conversation_id ?? 2,
      refs,
    });
    this.write('UPDATE runs SET delegated_item=? WHERE id=?', item.id, run.id);
    this.store.itemAction(run.id, { action: 'update', id: item.id, status: 'pending' });
    this.store.event(run.id, 'delegated', { itemId: item.id });
    return run.id;
  }
  command(requestId: string, c: Data, ready = false) {
    requireThat(c && typeof c === 'object' && !Array.isArray(c), '命令无效');
    return this.operation('manual:' + requestKey(requestId), c, null, () => {
      if (c.type === 'delegate') {
        keys(c, ['type', 'id', 'expectedRevision', 'instructions']);
        const item = this.get('items', c.id);
        requireThat(item.revision === c.expectedRevision, '任务已变化，请刷新后核对', 409);
        const runId = this.delegate(item, c.instructions, ready);
        return { item: this.get('items', item.id), runId };
      }
      if (c.type === 'item' && c.args?.action === 'create' && c.delegate !== undefined) {
        const { delegate, ...command } = c;
        const { item } = this.apply(command, 'manual:' + requestId);
        const runId = this.delegate(item, delegate, ready);
        return { item: this.get('items', item.id), runId };
      }
      return this.apply(c, 'manual:' + requestId);
    });
  }
  apply(c: Data, runId: string): Data {
    switch (c.type) {
      case 'conversation.update': {
        keys(c, ['type', 'id', 'title', 'pinned', 'archived']);
        const topic = this.get('conversations', c.id);
        const key = 'topic:' + topic.id;
        const flags = JSON.parse(this.one('SELECT value FROM settings WHERE key=?', key)?.value ?? '{}');
        for (const field of ['pinned', 'archived']) {
          if (c[field] !== undefined) {
            requireThat(typeof c[field] === 'boolean', '状态无效');
            flags[field] = c[field];
          }
        }
        requireThat(topic.id !== 2 || !flags.archived, '默认聊天不能归档');
        if (flags.archived) flags.pinned = false;
        if (c.title !== undefined) {
          if (c.title !== topic.title) flags.manualTitle = true;
          this.write('UPDATE conversations SET title=? WHERE id=?', str(c.title, 120), topic.id);
        }
        this.write(
          'INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
          key,
          JSON.stringify(flags),
        );
        return { ...this.get('conversations', topic.id), ...flags };
      }
      case 'conversation.create':
        return this.get(
          'conversations',
          Number(
            this.write('INSERT INTO conversations(title) VALUES(?)', str(c.title, 120)).lastInsertRowid,
          ),
        );
      case 'artifact.save':
        return this.saveVersion(c);
      case 'memory.save':
        return this.memory(c);
      case 'memory.stop':
      case 'memory.accept':
        return this.review(c);
      case 'item':
        break;
      default:
        throw Error('未知命令');
    }
    keys(c, ['type', 'args', 'refs', 'expectedRevision']);
    const a = c.args,
      refs: Ref = { ...c.refs };
    this.validateRefs(refs);
    requireThat(a && ['create', 'note', 'update'].includes(a.action), '无效事项操作');
    const editable = ['title', 'description', 'status', 'priority', 'due_date'];
    keys(
      a,
      a.action === 'create'
        ? ['action', 'kind', 'title', 'description', 'priority', 'due_date']
        : a.action === 'note'
          ? ['action', 'id', 'note']
          : ['action', 'id', ...editable],
    );
    if (a.action !== 'create') {
      const current = this.get('items', a.id);
      if (a.action === 'update')
        requireThat(
          !this.one(
            "SELECT id FROM runs WHERE delegated_item=? AND status IN ('queued','running','cancelling')",
            a.id,
          ),
          '请先停止委派再修改任务',
          409,
        );
      requireThat(!refs.itemId || a.id === refs.itemId, '操作与选定对象不一致', 409);
      requireThat(current.revision === c.expectedRevision, '事项版本已变化，请刷新后核对', 409);
    }
    const result = this.store.itemAction(runId, a);
    const related = a.action === 'create' ? refs.itemId : undefined;
    if (refs.replyToMessageId || related) {
      this.write(
        'INSERT INTO links(item_id,message_id,version_id,related_id) VALUES(?,?,?,?)',
        result.item.id,
        refs.replyToMessageId ?? null,
        refs.artifactVersionId ?? null,
        related ?? null,
      );
    }
    return result;
  }
  tool(runId: string, callId: string, a: Data) {
    const run = this.run(runId);
    requireThat(run.status === 'running', '当前执行已停止');
    if (a.action === 'list') {
      const items = this.items({ ...a, limit: 100 });
      return { items, possiblyTruncated: items.length === 100 };
    }
    if (a.action === 'get') return this.store.tool(runId, callId, a);
    requireThat(!run.delegated_item, '委派执行只允许查询，交付由助理保存');
    // Model calls only create proposals. Only an authenticated response commits them.
    requireThat(
      /创建|新建|建立|记录|改为|改成|更新|修改|添加|备注|补充|完成|关闭|转为|转成|跟进/.test(
        run.input,
      ) && !/只读|不要|禁止|仅查询|仅搜索/.test(run.input),
      '本次请求只允许查询',
    );
    const refs = JSON.parse(run.refs);
    requireThat(['create', 'note', 'update'].includes(a.action), '不支持的操作');
    if (a.action === 'create' && a.status === 'pending') {
      a = { ...a };
      delete a.status;
    }
    if (
      a.action === 'create' &&
      a.kind === 'task' &&
      refs.replyToMessageId &&
      typeof a.title === 'string'
    ) {
      a = { ...a, title: extractTitle(a.title, this.get('messages', refs.replyToMessageId).text) };
    }
    const cmd: Data = { type: 'item', args: a, refs };
    if (a.action !== 'create') {
      requireThat(!refs.itemId || refs.itemId === a.id, '不允许切换目标');
      const current = this.get('items', a.id);
      cmd.expectedRevision = current.revision;
      if (
        !refs.itemId &&
        !Array.from(run.input.matchAll(/#(\d+)/g), (m: any) => Number(m[1])).includes(a.id)
      ) {
        const choices = this.all('SELECT id FROM items WHERE title=?', current.title);
        if (choices.length > 1)
          return { saved: false, choices: choices.map((x) => x.id), ambiguous: true };
      }
    }
    return { saved: false, proposal: cmd, requiresApproval: true };
  }
  respond(runId: string, input: Data, ready = false) {
    return this.operation('response:' + requestKey(input.requestId), { ...input, runId }, runId, () => {
      const run = this.run(runId);
      const p = this.one(
        "SELECT * FROM proposals WHERE id=? AND run_id=? AND status='pending'",
        input.proposalId,
        runId,
      );
      requireThat(
        p && ['waiting_approval', 'waiting_user'].includes(run.status),
        '操作已处理或不匹配',
        409,
      );
      const action = JSON.parse(p.command);
      if (input.approve === false) {
        this.cancel(runId);
        return this.run(runId);
      }
      requireThat(Date.now() < p.expires, '确认已过期，请取消后重新提交', 409);
      if (action.type === 'clarify') {
        requireThat(action.choices.includes(input.itemId), '需要明确选择事项');
        const item = this.get('items', input.itemId);
        const refs = { ...JSON.parse(run.refs), itemId: item.id, expectedRevision: item.revision };
        this.write(
          "UPDATE runs SET refs=?,status='queued',turn_id=NULL WHERE id=?",
          JSON.stringify(refs),
          runId,
        );
        this.write("UPDATE proposals SET status='answered' WHERE id=?", p.id);
        this.store.event(runId, 'clarified', { itemId: item.id });
      } else {
        requireThat(
          input.approve === true && canonical(input.command) === p.command,
          '确认内容必须与原提案完全一致',
          409,
        );
        if (
          action.args?.action === 'create' &&
          action.args.kind === 'task' &&
          action.refs?.replyToMessageId
        ) {
          action.args.title = validateTitle(input.taskTitle ?? action.args.title);
        }
        const result = this.apply(action, runId);
        if (input.delegate !== undefined) {
          requireThat(
            action.args.action === 'create' &&
              action.args.kind === 'task' &&
              action.refs?.replyToMessageId,
            '仅支持聊天转任务时委派',
          );
          this.delegate(result.item, input.delegate, ready);
        }
        this.write("UPDATE proposals SET status='approved' WHERE id=?", p.id);
        this.store.event(runId, 'committed', { itemId: result.item.id });
        this.store.finish(
          runId,
          'completed',
          '#' + result.item.id + (input.delegate ? ' 已委派 · ' : ' 已保存 · ') + result.item.title,
        );
      }
      return this.inspect(runId);
    });
  }
  cancel(runId: string) {
    return this.store.transaction(() => {
      const run = this.run(runId);
      if (run.status === 'running') this.write("UPDATE runs SET status='cancelling' WHERE id=?", runId);
      else if (['queued', 'waiting_approval', 'waiting_user'].includes(run.status)) {
        this.write("UPDATE proposals SET status='cancelled' WHERE run_id=?", runId);
        this.store.finish(runId, 'cancelled');
      }
      return this.inspect(runId);
    });
  }
  retry(runId: string, key: string, ready: boolean) {
    const r = this.run(runId);
    requireThat(!r.delegated_item, '请在任务详情中重新委派', 409);
    requireThat(
      ['interrupted', 'failed', 'cancelled'].includes(r.status),
      '只允许重试失败、取消或中断的工作',
      409,
    );
    requireThat(
      !this.one('SELECT id FROM item_events WHERE run_id=?', runId),
      '已有变更，请先核对',
      409,
    );
    return this.submit(
      { requestId: key, text: r.input, conversationId: r.conversation_id, refs: JSON.parse(r.refs) },
      ready,
      runId,
    );
  }
}
