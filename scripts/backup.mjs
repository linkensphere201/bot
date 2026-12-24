import { backup, DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const source = new DatabaseSync(resolve('.local/assistant.sqlite'), { readOnly: true });
const path = resolve('.local', 'backup-' + randomUUID() + '.sqlite');
await backup(source, path);
const copy = new DatabaseSync(path, { readOnly: true });
try {
  assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  assert.deepEqual(copy.prepare('PRAGMA foreign_key_check').all(), []);
  for (const table of [
    'runs',
    'messages',
    'items',
    'item_events',
    'tool_calls',
    'run_events',
    'settings',
  ]) {
    const sql = 'SELECT count(*) n FROM ' + table;
    assert.deepEqual(copy.prepare(sql).get(), source.prepare(sql).get());
  }
  assert.deepEqual(
    copy.prepare('SELECT * FROM settings').all(),
    source.prepare('SELECT * FROM settings').all(),
  );
  console.log('Verified', path);
} finally {
  copy.close();
  source.close();
}
