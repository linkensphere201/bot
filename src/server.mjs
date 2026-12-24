import { route } from './api.ts';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { equal, mobileServer } from './mobile.mjs';
import { Store } from './store.mjs';
import { Assistant } from './assistant.mjs';
import { startFeishu } from './channels/feishu/index.mjs';

const base = dirname(dirname(fileURLToPath(import.meta.url)));
const root = import.meta.url.endsWith('/dist/src/server.mjs') ? dirname(base) : base;
const data = join(root, '.local');
mkdirSync(data, { recursive: true });
// An OS-released exclusive port prevents two workers using the same database/thread.
const port = Number(process.env.BOT_PORT ?? 8787);
const token = randomBytes(32).toString('hex');
let store, assistant, feishu;
const html = readFileSync(join(root, 'public/index.html'), 'utf8');
const assets = new Map(
  ['/app.js', '/style.css'].map((path) => [path, readFileSync(join(root, 'public', path.slice(1)))]),
);
let closing = false,
  mobile = null;
function disableMobile() {
  if (!mobile) return;
  mobile.auth.session = null;
  mobile.auth.code = null;
  mobile.server.close();
  mobile.server.closeAllConnections();
  mobile = null;
}

function json(res, code, body) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}
async function handle(req, res, remote = null) {
  try {
    const host = remote?.host ?? '127.0.0.1:' + port;
    const origin = (remote ? 'https://' : 'http://') + host;
    const deny = () => json(res, 403, { error: '访问受限' });
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin))
      return deny();
    if (req.method === 'GET' && assets.has(req.url)) {
      res.writeHead(200, {
        'Content-Type': req.url.endsWith('.js')
          ? 'text/javascript; charset=utf-8'
          : 'text/css; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      return res.end(assets.get(req.url));
    }
    if (req.url === '/' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy':
          "default-src 'self'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'self'; connect-src 'self'; frame-ancestors 'none'",
      });
      return res.end(html);
    }
    const admin = !remote && equal(req.headers.authorization, 'Bearer ' + token);
    if (!admin) {
      if (
        req.headers['x-assistant'] !== 'web' ||
        (req.method === 'POST' && req.headers.origin !== origin)
      )
        return deny();
      if (remote && req.url === '/api/pair' && req.method === 'POST') {
        const session = remote.auth.exchange(req.headers['x-pair-code']);
        if (!session) return json(res, 401, { error: '配对码无效或已过期，请在电脑上重新生成' });
        res.setHeader(
          'Set-Cookie',
          '__Host-bot=' + session + '; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400',
        );
        return json(res, 200, { ok: true });
      }
      if (remote && !remote.auth.accepts(req.headers.cookie))
        return json(res, 401, { error: '请先配对' });
    }
    if (!remote && req.method === 'POST' && req.url === '/api/mobile') {
      mobile ??= await mobileServer(handle);
      return json(res, 200, {
        url: mobile.url,
        code: mobile.auth.issue(),
        fingerprint: mobile.fingerprint,
      });
    }
    if (!remote && req.method === 'POST' && req.url === '/api/mobile/close') {
      disableMobile();
      return json(res, 200, { ok: true });
    }
    if (req.url === '/api/feishu/reload' && req.method === 'POST') {
      if (!admin) return deny();
      if (closing || assistant.status !== 'ready' || feishu?.busy())
        return json(res, 409, { error: '服务尚未就绪或飞书正在执行，请稍后重新加载' });
      await feishu?.close();
      feishu = startFeishu({ root, data, app: assistant });
      return json(res, 200, { ok: true });
    }
    if (req.url === '/api/shutdown' && !admin) return deny();
    if (req.url === '/api/shutdown' && req.method === 'POST') {
      assistant.stopping = true;
      json(res, 200, { stopping: true });
      setImmediate(() => shutdown());
      return;
    }
    const result = await route(assistant, req.method, req.url, req);
    return json(res, result.status, result.body);
  } catch (error) {
    json(res, error.status ?? 400, { error: error.message });
  }
}
const server = createServer((req, res) => handle(req, res));
// The lock is a second fixed loopback port: it is independent of BOT_PORT and
// released by the OS on crash. Never rely on a stale lock file or remove files.
const lock = createServer();
lock.on('error', () => {
  console.error('已有本机助理实例运行（锁端口 18787 被占用）');
  process.exitCode = 1;
});
lock.listen(18787, '127.0.0.1', () => {
  store = new Store(join(data, 'assistant.sqlite'));
  assistant = new Assistant(store, root);
  server.listen(port, '127.0.0.1', () => {
    writeFileSync(join(data, 'runtime.json'), JSON.stringify({ pid: process.pid, port, token, root }), {
      mode: 0o600,
    });
    console.log(`本地验证页面：http://127.0.0.1:${port}`);
    console.log('已启用本机访问。');
    assistant
      .start()
      .then(() => {
        console.log(`Codex 已连接：${assistant.threadId}`);
        if (!closing) feishu = startFeishu({ root, data, app: assistant });
      })
      .catch((e) => console.error(`Codex 连接失败：${e.message}`));
  });
});
server.on('error', async (error) => {
  console.error(error.message);
  await shutdown();
  process.exitCode = 1;
});
async function shutdown() {
  if (closing) return;
  closing = true;
  disableMobile();
  server.close();
  await feishu?.close();
  await assistant?.close();
  store?.close();
  lock.close();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
