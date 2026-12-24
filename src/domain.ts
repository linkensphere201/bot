import { randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';

export type Data = Record<string, any>;
export type Ref = {
  replyToMessageId?: number;
  itemId?: number;
  artifactVersionId?: number;
  expectedRevision?: number;
};
export class Problem extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export function requireThat(ok: unknown, msg: string, status = 400): asserts ok {
  if (!ok) throw new Problem(msg, status);
}
export function str(value: unknown, max = 10000) {
  requireThat(typeof value === 'string' && value.trim() && value.length <= max, '文本为空或超长');
  return value.trim();
}
export function id(v: unknown): number {
  requireThat(typeof v === 'number' && Number.isSafeInteger(v) && v > 0, '无效编号');
  return v;
}
export function keys(o: Data, allowed: string[]) {
  requireThat(
    o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => allowed.includes(k)),
    '包含无效参数',
  );
}
export function canonical(v: unknown) {
  return JSON.stringify(v, (_, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, x[k]]),
        )
      : x,
  );
}
export function requestKey(v: unknown) {
  requireThat(typeof v === 'string' && /^[\w-]{1,100}$/.test(v), '请求编号无效');
  return v;
}
export class Repository {
  db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }
  one(sql: string, ...params: SQLInputValue[]): Data | undefined {
    return this.db.prepare(sql).get(...params);
  }
  all(sql: string, ...params: SQLInputValue[]): Data[] {
    return this.db.prepare(sql).all(...params);
  }
  write(sql: string, ...params: SQLInputValue[]) {
    return this.db.prepare(sql).run(...params);
  }
  get(
    table: 'items' | 'versions' | 'artifacts' | 'messages' | 'memories' | 'conversations',
    value: number,
  ) {
    const row = this.one('SELECT * FROM ' + table + ' WHERE id=?', id(value));
    requireThat(row, table + ' 对象不存在', 404);
    return row;
  }
  validateRefs(refs: Ref, topic?: number) {
    keys(refs, ['replyToMessageId', 'itemId', 'artifactVersionId', 'expectedRevision']);
    if (refs.artifactVersionId !== undefined) {
      const v = this.get('versions', refs.artifactVersionId);
      requireThat(
        refs.replyToMessageId === undefined || refs.replyToMessageId === v.message_id,
        '消息与成果不一致',
        409,
      );
      refs.replyToMessageId = v.message_id;
    }
    if (refs.replyToMessageId !== undefined) {
      const m = this.get('messages', refs.replyToMessageId);
      requireThat(topic === undefined || topic === m.conversation_id, '引用不属于当前主题', 409);
      topic = m.conversation_id;
    }
    if (refs.itemId !== undefined) {
      const i = this.get('items', refs.itemId);
      requireThat(
        refs.expectedRevision === undefined || refs.expectedRevision === i.revision,
        '事项已更新，请重新核对',
        409,
      );
    } else requireThat(refs.expectedRevision === undefined, '缺少事项编号');
    this.get('conversations', topic ?? 2);
    return topic ?? 2;
  }
  propose(run: string, command: Data, waiting = 'waiting_approval') {
    const existing = this.one("SELECT * FROM proposals WHERE run_id=? AND status='pending'", run);
    if (existing) {
      requireThat(existing.command === canonical(command), '每次只确认一个操作', 409);
      return existing;
    }
    const key = randomUUID();
    this.write(
      "INSERT INTO proposals VALUES(?,?,?,?,'pending')",
      key,
      run,
      canonical(command),
      Date.now() + 900000,
    );
    this.write('UPDATE runs SET status=? WHERE id=?', waiting, run);
    return this.one('SELECT * FROM proposals WHERE id=?', key)!;
  }
}
