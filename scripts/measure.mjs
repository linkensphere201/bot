// Synthetic workload, isolated from the assistant and Codex.
import { Store } from '../src/store.mjs';
import { Core } from '../src/core.ts';
import { ContextBuilder } from '../src/context.ts';
import { backup } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
const path = '.local/measure-' + randomUUID() + '.sqlite';
const store = new Store(path),
  core = new Core(store),
  builder = new ContextBuilder(core);
const bytes = (file) => statSync(file, { throwIfNoEntry: false })?.size ?? 0;
const report = () => ({ main: bytes(path), wal: bytes(path + '-wal'), backup: bytes(path + '.backup') });
const duration = Number(process.argv[2] ?? 0);
try {
  const previous = core.one('SELECT total_changes() n').n;
  const start = Date.now();
  while (Date.now() - start < duration * 1000) {
    store.snapshot();
    await wait(2500);
  }
  assert.equal(core.one('SELECT total_changes() n').n, previous);
  console.log({ idleSeconds: duration, baseline: report() });
  let peak = 0;
  for (let i = 1; i <= 1100; i++) {
    const r = core.submit({ requestId: 'bench' + i, text: '合成消息 ' + i });
    store.running(r.id, 'synthetic');
    builder.build(r);
    const output = '合成回答。'.repeat(60);
    if (i > 1000) {
      store.event(r.id, 'item/completed', {
        type: 'webSearch',
        urls: Array.from({ length: 10 }, (_, n) => 'https://example.org/' + i + '/' + n),
      });
      core.capture(r.id, output);
    }
    store.finish(r.id, 'completed', output);
    peak = Math.max(peak, bytes(path + '-wal'));
    if (i === 1000) console.log({ text: report() });
  }
  await backup(store.db, path + '.backup');
  console.log({ search: report(), peak, sources: core.one('SELECT count(*) n FROM sources').n });
} finally {
  store.close();
}
