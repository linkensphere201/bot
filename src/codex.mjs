import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export class Codex extends EventEmitter {
  constructor({ cwd, command, args } = {}) {
    super();
    this.cwd = cwd;
    this.command = command;
    this.args = args;
    this.pending = new Map();
    this.sequence = 0;
    this.diagnostics = '';
  }
  async start() {
    const shim = process.env.CODEX_JS ?? (process.env.APPDATA && join(process.env.APPDATA, 'npm/node_modules/@openai/codex/bin/codex.js'));
    const command = this.command ?? (shim && existsSync(shim) ? process.execPath : 'codex');
    const args = this.args ?? [...(command === process.execPath ? [shim] : []), 'app-server', '--listen', 'stdio://'];
    this.proc = spawn(command, args, { cwd: this.cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    const fail = error => {
      if (this.dead) return;
      this.dead = true;
      for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(error); }
      this.pending.clear();
      this.emit('disconnect', error);
    };
    this.proc.on('error', fail);
    this.proc.on('exit', code => fail(new Error(`codex app-server 已退出 (${code})`)));
    this.proc.stdin.on('error', fail);
    this.proc.stderr.on('data', b => { this.diagnostics = (this.diagnostics + b.toString()).slice(-12000); });
    this.lines = createInterface({ input: this.proc.stdout });
    this.lines.on('line', line => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      if (msg.method) { this.emit(msg.id == null ? 'notification' : 'request', msg); return; }
      const pending = this.pending.get(msg.id);
      if (!pending) return;
      this.pending.delete(msg.id); clearTimeout(pending.timer);
      if (msg.error) pending.reject(new Error(`${msg.error.code}: ${msg.error.message}`));
      else pending.resolve(msg.result);
    });
    this.lines.on('close', () => fail(new Error('codex app-server 输出已关闭')));
    await this.request('initialize', {
      clientInfo: { name: 'bot_agent_local', title: '本机微信助理验证', version: '0.1.0' },
      capabilities: { experimentalApi: true },
    });
    this.send({ method: 'initialized', params: {} });
  }
  send(message) {
    if (this.dead || !this.proc?.stdin.writable) throw new Error('codex app-server 未连接');
    this.proc.stdin.write(JSON.stringify(message) + '\n');
  }
  request(method, params = {}, timeout = 60000) {
    return new Promise((resolve, reject) => {
      const id = ++this.sequence;
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} 超时`)); }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      try { this.send({ id, method, params }); }
      catch (e) { clearTimeout(timer); this.pending.delete(id); reject(e); }
    });
  }
  reply(id, result) { this.send({ id, result }); }
  reject(id, message) { this.send({ id, error: { code: -32601, message } }); }
  async close() {
    if (!this.proc || this.dead) return;
    this.proc.stdin.end();
    await new Promise(resolve => {
      const timer = setTimeout(() => { this.proc.kill(); resolve(); }, 3000);
      this.proc.once('exit', () => { clearTimeout(timer); resolve(); });
    });
  }
}
