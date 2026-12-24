import { dashboard } from './dashboard.ts';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Core } from './core.ts';
import { Problem, requireThat, id, requestKey, type Data } from './domain.ts';

type Service = {
  executor(input?: Data): Data;
  core: Core;
  store: { snapshot(): Data; detail(id: number): Data | null };
  health(): Data;
  submit(input: Data): Data;
  pump(): unknown;
  cancel(id: string): Promise<Data>;
};
async function read(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    requireThat(size <= 100000, '请求过长', 413);
    chunks.push(part);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  requireThat(data && typeof data === 'object' && !Array.isArray(data), '请求无效');
  return data;
}
const instance = randomUUID();
const ok = (body: unknown, status = 200) => ({ body, status });
export async function route(app: Service, method: string, raw: string, req: IncomingMessage) {
  const url = new URL(raw, 'http://localhost');
  const path = url.pathname,
    q = Object.fromEntries(url.searchParams),
    core = app.core;
  const run = path.match(/^\/api\/runs\/([a-f0-9-]+)(?:\/(context|events|respond|cancel|retry))?$/);
  if (method === 'POST') {
    const body = await read(req);
    if (path === '/api/executor') return ok(app.executor(body));
    if (path === '/api/messages') return ok(app.submit(body), 202);
    if (path === '/api/commands') {
      const result = core.command(body.requestId, body.command, app.health?.().status === 'ready');
      if (result.runId) app.pump();
      return ok(result);
    }
    if (run) {
      const runId = run[1];
      if (run[2] === 'cancel') return ok(await app.cancel(runId));
      if (run[2] === 'respond' || run[2] === 'retry') {
        const result =
          run[2] === 'respond'
            ? core.respond(runId, body, app.health().status === 'ready')
            : core.retry(runId, requestKey(body.requestId), app.health().status === 'ready');
        app.pump();
        return ok(result);
      }
    }
  }
  if (method === 'GET') {
    if (path === '/api/executor') return ok(app.executor());
    const before = id(Number(q.before ?? Number.MAX_SAFE_INTEGER)),
      limit = Math.min(100, id(Number(q.limit ?? 50)));
    if (path === '/api/state' || path === '/api/dashboard') {
      const health = app.health();
      const revision = instance + '-' + core.one('SELECT total_changes() n')?.n + '-' + health.status;
      if (q.since === revision) return ok({ revision, unchanged: true });
      return ok({
        ...(path === '/api/state' ? app.store.snapshot() : dashboard(core)),
        health,
        revision,
      });
    }
    if (path === '/api/find') {
      const term = (q.q ?? '').trim().slice(0, 100);
      if (!term) return ok([]);
      return ok(
        core.all(
          `SELECT id,conversation_id,substr(text,max(1,instr(lower(text),lower(?))-15),90) preview
        FROM messages WHERE instr(lower(text),lower(?))>0 AND id<? ORDER BY id DESC LIMIT ?`,
          term,
          term,
          before,
          limit,
        ),
      );
    }
    const request = path.match(/^\/api\/requests\/([\w-]+)$/);
    if (request)
      return ok({
        run: core.one('SELECT id,status,input FROM runs WHERE request_id=?', request[1]) ?? null,
      });
    if (run && !run[2]) return ok(core.inspect(run[1]));
    if (run?.[2] === 'context') {
      core.run(run[1]);
      const snapshots = core
        .all('SELECT * FROM context_snapshots WHERE run_id=? ORDER BY id DESC', run[1])
        .map((row) => ({ ...row, manifest: JSON.parse(row.manifest) }));
      const legacy = core.one('SELECT manifest FROM contexts WHERE run_id=?', run[1]);
      return ok({ snapshots, legacy: legacy ? JSON.parse(legacy.manifest) : null });
    }
    if (run?.[2] === 'events') {
      core.run(run[1]);
      return ok(
        core.all(
          `SELECT id,method,created_at FROM run_events WHERE run_id=? AND id>? ORDER BY id LIMIT ?`,
          run[1],
          Number(q.after ?? 0),
          limit,
        ),
      );
    }
    if (path === '/api/items') return ok(core.items(q));
    const item = path.match(/^\/api\/items\/(\d+)$/);
    if (item) {
      const detail = app.store.detail(id(+item[1]));
      requireThat(detail, '无此事项', 404);
      return ok(detail);
    }
    if (path === '/api/conversations')
      return ok(
        core.all('SELECT * FROM conversations WHERE id<? ORDER BY id DESC LIMIT ?', before, limit),
      );
    const topic = path.match(/^\/api\/conversations\/(\d+)\/messages$/);
    if (topic) {
      core.get('conversations', +topic[1]);
      return ok(
        core.all(
          'SELECT m.*,r.status,r.error,r.delegated_item FROM messages m JOIN runs r ON r.id=m.run_id WHERE m.conversation_id=? AND m.id<? AND instr(m.text,?) ORDER BY m.id DESC LIMIT ?',
          +topic[1],
          before,
          q.q ?? '',
          limit,
        ),
      );
    }
    if (path === '/api/artifacts')
      return ok(
        core.all(
          'SELECT a.*,max(v.version) version FROM artifacts a JOIN versions v ON a.id=v.artifact_id WHERE a.id<? GROUP BY a.id ORDER BY a.id DESC LIMIT ?',
          before,
          limit,
        ),
      );
    const artifact = path.match(/^\/api\/artifacts\/(\d+)(?:\/versions\/(\d+))?$/);
    if (artifact) {
      const v = core.one(
        'SELECT id FROM versions WHERE artifact_id=? AND (?=0 OR version=?) ORDER BY version DESC LIMIT 1',
        +artifact[1],
        Number(artifact[2] ?? 0),
        Number(artifact[2] ?? 0),
      );
      requireThat(v, '找不到该版本', 404);
      return ok(core.version(v.id));
    }
    if (path === '/api/memories')
      return ok(
        core.recall(
          q.q ?? '',
          q.scope ? [q.scope] : ['user', 'project'],
          q.status ?? 'active',
          before,
          limit,
        ),
      );
    const memory = path.match(/^\/api\/memories\/(\d+)\/history$/);
    if (memory) {
      const m = core.get('memories', +memory[1]);
      return ok(
        core.all(
          'SELECT * FROM memories WHERE scope=? AND key=? AND id<? ORDER BY id DESC LIMIT ?',
          m.scope,
          m.key,
          before,
          limit,
        ),
      );
    }
  }
  throw new Problem('接口不存在', 404);
}
