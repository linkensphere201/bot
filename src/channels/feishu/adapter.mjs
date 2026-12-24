import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { prepareReply } from '../../response.ts';

export function parseEvent(data, botId) {
  const { sender, message: m } = data ?? {};
  const user = sender?.sender_id?.open_id;
  if (
    sender?.sender_type !== 'user' ||
    !user ||
    user === botId ||
    !m?.message_id ||
    !m.chat_id ||
    m.message_type !== 'text'
  )
    return;
  const group = m.chat_type === 'group';
  if (!group && m.chat_type !== 'p2p') return;
  let text;
  try {
    text = JSON.parse(m.content).text;
  } catch {
    return;
  }
  if (typeof text !== 'string') return;
  if (group) {
    const mentions = m.mentions?.filter((x) => x.id?.open_id === botId && x.key);
    if (!mentions?.some((x) => text.includes(x.key))) return;
    for (const x of mentions) text = text.replaceAll(x.key, '');
  }
  text = text.trim();
  if (!text || text.length > 10000) return;
  return { user, group, chat: m.chat_id, id: m.message_id, text };
}

// Separate spool. Never feed group events through the personal conversation builder.
export class FeishuAdapter {
  constructor({ config, dbPath, personal, group, reply, discover, report, tasks }) {
    this.tasks = tasks;
    this.config = config;
    this.personal = personal;
    this.group = group;
    this.reply = reply;
    this.discover = discover;
    this.report = report;
    this.db = new DatabaseSync(dbPath);
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS events(app TEXT,id TEXT,chat TEXT,user TEXT,is_group INTEGER,question TEXT,state TEXT,answer TEXT,uuid TEXT,PRIMARY KEY(app,id));CREATE TABLE IF NOT EXISTS threads(app TEXT,chat TEXT,thread TEXT UNIQUE,PRIMARY KEY(app,chat));',
    );
    // A group turn interrupted after dispatch must not be submitted a second time.
    this.db.prepare("UPDATE events SET state='interrupted' WHERE state='running' AND is_group=1").run();
    this.db.prepare("UPDATE events SET state='queued' WHERE state='running' AND is_group=0").run();
    this.db.prepare("UPDATE events SET state='uncertain' WHERE state='sending'").run();
  }
  allowed(event) {
    return event.group
      ? this.config.groupChatIds.includes(event.chat)
      : !!this.config.ownerOpenId && event.user === this.config.ownerOpenId;
  }
  receive(data, botId) {
    if (this.stopping || !botId || (data?.app_id && data.app_id !== this.config.appId)) return;
    const e = parseEvent(data, botId);
    if (!e) return;
    if (/^\/id [a-zA-Z0-9_-]{6,32}$/.test(e.text)) {
      this.discover({ code: e.text.slice(4), openId: e.user, chatId: e.chat, group: e.group });
      return;
    }
    if (!this.allowed(e)) return;
    const result = this.db
      .prepare(
        "INSERT OR IGNORE INTO events(app,id,chat,user,is_group,question,state,uuid) VALUES(?,?,?,?,?,?,'queued',?)",
      )
      .run(this.config.appId, e.id, e.chat, e.user, +e.group, e.text, randomUUID());
    if (result.changes) this.pump();
  }
  pump() {
    if (this.working || this.stopping) return;
    this.working = Promise.resolve()
      .then(() => this.drain())
      .catch(() => this.report('飞书队列异常'))
      .finally(() => {
        this.working = null;
      });
  }
  async drain() {
    const app = this.config.appId;
    const next = this.db.prepare(
      "SELECT * FROM events WHERE app=? AND state IN ('queued','ready','task-ready') ORDER BY rowid LIMIT 1",
    );
    const mark = this.db.prepare('UPDATE events SET state=? WHERE app=? AND id=?');
    while (!this.stopping) {
      const e = next.get(app);
      if (!e) return;
      if (!this.allowed({ user: e.user, chat: e.chat, group: e.is_group })) {
        mark.run('revoked', app, e.id);
        continue;
      }
      const canReadTasks = e.is_group && this.config.taskReadGroupIds?.includes(e.chat);
      if (e.state === 'task-ready' && !canReadTasks) {
        mark.run('revoked', app, e.id);
        continue;
      }
      if (e.state === 'queued') {
        let taskReply = false;
        mark.run('running', app, e.id);
        try {
          const answer = canReadTasks ? this.tasks(e.question) : null;
          if (answer !== null) {
            e.answer = prepareReply('task', e.question, answer).output;
            taskReply = true;
          } else if (e.is_group) {
            const thread = this.db
              .prepare('SELECT thread FROM threads WHERE app=? AND chat=?')
              .get(app, e.chat)?.thread;
            e.answer = await this.group(e, thread ?? null, (id) => {
              this.db.prepare('INSERT INTO threads VALUES(?,?,?)').run(app, e.chat, id);
            });
          } else e.answer = await this.personal(e);
          if (!e.answer?.trim()) throw Error('empty');
        } catch {
          if (this.stopping) return;
          this.report('飞书请求执行失败');
          e.answer = '本次请求未完成。';
        }
        this.db
          .prepare('UPDATE events SET state=?,answer=? WHERE app=? AND id=?')
          .run(taskReply ? 'task-ready' : 'ready', e.answer, app, e.id);
      }
      if (this.stopping) return;
      mark.run('sending', app, e.id);
      try {
        const answer = Array.from(e.answer);
        const text =
          answer.length > 3000
            ? answer.slice(0, 3000).join('') + '\n（内容较长，已截取前 3000 字）'
            : e.answer;
        await this.reply(e.id, text, e.uuid);
        mark.run('sent', app, e.id);
      } catch {
        mark.run('uncertain', app, e.id);
        this.report('飞书回复未确认送达，请核对权限和网络');
      }
    }
  }
  async close() {
    this.stopping = true;
    await this.working;
    this.db.close();
  }
}
