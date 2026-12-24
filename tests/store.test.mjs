import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/store.mjs';

test('入站幂等：重放不重复，相同文本的新消息仍能分别保存', () => {
  const s = new Store(':memory:');
  try {
    const a = s.enqueue('a', '创建工单');
    assert.equal(s.enqueue('a', '创建工单').id, a.id);
    assert.notEqual(s.enqueue('b', '创建工单').id, a.id);
    assert.throws(() => s.enqueue('a', '其他内容'));
    assert.equal(s.snapshot().messages.length, 2);
  } finally { s.close(); }
});
test('工具重放只创建一次；更新、备注及失败都有一致的事务结果', () => {
  const s = new Store(':memory:');
  try {
    const r = s.enqueue('a', '测试'); s.running(r.id, 'one-thread');
    const args = { action: 'create', kind: 'ticket', title: '登录失败', priority: 'high' };
    const item = s.tool(r.id, 'call1', args).item;
    assert.equal(s.tool(r.id, 'call1', args).item.id, item.id);
    assert.equal(s.snapshot().items.length, 1);
    assert.throws(() => s.tool(r.id, 'call1', { ...args, title: '冲突' }));
    assert.throws(() => s.tool(r.id, 'bad', { action: 'update', id: item.id, due_date: '2026-02-30' }));
    assert.equal(s.tool(r.id, 'get', { action: 'get', id: item.id }).events.length, 1);
    s.tool(r.id, 'note', { action: 'note', id: item.id, note: '仅手机出现' });
    s.tool(r.id, 'update', { action: 'update', id: item.id, status: 'done' });
    const saved = s.tool(r.id, 'get2', { action: 'get', id: item.id });
    assert.equal(saved.item.status, 'done'); assert.equal(saved.events.length, 3);
    assert.throws(() => s.tool(r.id, 'noid', { action: 'update', status: 'done' }));
    assert.throws(() => s.tool(r.id, 'sql', { action: 'update', id: item.id, arbitrary: 'bad' }));
  } finally { s.close(); }
});
test('中断恢复不重放运行中的工作；队列保留且不接受迟到写入', () => {
  const s = new Store(':memory:');
  try {
    const a = s.enqueue('a', '运行中'), b = s.enqueue('b', '尚未运行');
    s.running(a.id, 'same-thread'); s.recover();
    assert.equal(s.run(a.id).status, 'interrupted'); assert.equal(s.next().id, b.id);
    assert.throws(() => s.tool(a.id, 'late', { action: 'create', kind: 'task', title: '迟到' }));
    assert.equal(s.snapshot().items.length, 0);
    s.set('thread_id', 'same-thread'); assert.equal(s.snapshot().threadId, 'same-thread');
  } finally { s.close(); }
});
