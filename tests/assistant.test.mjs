import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Store } from '../src/store.mjs';
import { Assistant } from '../src/assistant.mjs';

class FakeClient extends EventEmitter {
  constructor({ resumeFails = false } = {}) {
    super();
    this.calls = [];
    this.resumeFails = resumeFails;
    this.replies = [];
  }
  async start() {}
  async close() {
    this.emit('disconnect', new Error('closed'));
  }
  async request(method, params) {
    this.calls.push({ method, params });
    if (method === 'account/read') return { account: { type: 'chatgpt' } };
    if (method === 'model/list')
      return {
        data: [
          {
            model: 'catalog-model',
            isDefault: true,
            supportedReasoningEfforts: ['low', 'high'].map((reasoningEffort) => ({ reasoningEffort })),
          },
        ],
      };
    if (method === 'thread/list') return { data: [] };
    if (method === 'thread/start') return { thread: { id: 'unique' }, model: params.model };
    if (method === 'thread/resume') {
      if (this.resumeFails) throw new Error('resume failed');
      return { thread: { id: params.threadId }, model: params.model };
    }
    return {};
  }
  reply(id, result) {
    this.replies.push({ id, result });
  }
  reject(id, message) {
    this.replies.push({ id, error: message });
  }
}

test('执行器设置持久化、提交参数和快照一致，标题独立于回答正文', async (t) => {
  const s = new Store(':memory:');
  t.after(() => s.close());
  s.set('thread_id', 'unique');
  const first = new Assistant(s, process.cwd(), { client: new FakeClient() });
  await first.start();
  assert.throws(() => first.executor({ model: 'catalog-model', reasoningEffort: 'invalid' }));
  first.executor({ model: 'catalog-model', reasoningEffort: 'high' });
  await first.close();
  const client = new FakeClient(),
    app = new Assistant(s, process.cwd(), { client });
  const request = client.request.bind(client);
  client.request = async (method, params) => {
    if (method !== 'turn/start') return request(method, params);
    assert.equal(params.effort, 'high');
    assert.equal(params.model, 'catalog-model');
    client.emit('notification', {
      method: 'item/completed',
      params: {
        threadId: 'unique',
        turnId: 'test',
        item: { type: 'agentMessage', id: 'a', text: '报告正文\n【任务主题】比较三地交通方案' },
      },
    });
    client.emit('notification', {
      method: 'turn/completed',
      params: { threadId: 'unique', turn: { id: 'test', status: 'completed' } },
    });
    return { turn: { id: 'test' } };
  };
  await app.start();
  assert.equal(
    client.calls.find((x) => x.method === 'thread/resume').params.config.model_reasoning_effort,
    'high',
  );
  const r = app.submit({ text: '研究出行方案', requestId: 'travel' });
  await app.working;
  assert.equal(app.core.run(r.id).output, '报告正文');
  assert.equal(app.core.get('conversations', 2).title, '比较三地交通方案');
  assert.equal(app.core.one('select effort from context_snapshots').effort, 'high');
  const task = app.submit({ text: '转任务', requestId: 'travel-task', refs: { replyToMessageId: 2 } });
  assert.equal(app.core.inspect(task.id).proposal.command.args.title, '比较三地交通方案');
  assert.equal(app.executor({ reset: true }).reasoningEffort, 'low');
  await app.close();
});
test('无映射拒绝启动，有映射恢复，不因失败另建 chat', async () => {
  const s = new Store(':memory:');
  try {
    for (const phase of ['missing', 'normal', 'broken']) {
      if (phase !== 'missing') s.set('thread_id', 'unique');
      const client = new FakeClient({ resumeFails: phase === 'broken' });
      const app = new Assistant(s, process.cwd(), { client });
      if (phase === 'normal') {
        await app.start();
        assert.equal(app.threadId, 'unique');
        assert.equal(app.model, process.env.BOT_MODEL ?? 'catalog-model');
        assert.equal(client.calls.find((c) => c.method === 'thread/resume').params.cwd, process.cwd());
        await app.close();
      } else await assert.rejects(app.start(), phase === 'missing' ? /缺少/ : /resume failed/);
      assert(!client.calls.some((c) => c.method === 'thread/start'));
    }
  } finally {
    s.close();
  }
});
test('异步工具调用经适配器校验 thread 和 turn。确认前不写入，结束后拒绝迟到调用', async () => {
  const s = new Store(':memory:');
  s.set('thread_id', 'unique');
  const client = new FakeClient(),
    app = new Assistant(s, process.cwd(), { client });
  const req = client.request.bind(client);
  const tool = (threadId, turnId, callId) =>
    client.emit('request', {
      method: 'item/tool/call',
      id: callId,
      params: {
        threadId,
        turnId,
        callId,
        tool: 'assistant_items',
        arguments: { action: 'create', kind: 'task', title: '测试' },
      },
    });
  client.request = async (method, params) => {
    if (method !== 'turn/start') return req(method, params);
    tool('other', 'right', 'a');
    tool('unique', 'wrong', 'b');
    tool('unique', 'right', 'c');
    client.emit('notification', {
      method: 'turn/completed',
      params: { threadId: 'unique', turn: { id: 'right', status: 'completed' } },
    });
    return { turn: { id: 'right' } };
  };
  try {
    await app.start();
    const run = app.submit({ requestId: 'k', text: '创建任务' });
    await app.working;
    tool('unique', 'right', 'late');
    assert.deepEqual(
      client.replies.map((x) => x.result.success),
      [false, false, true, false],
    );
    assert.equal(s.snapshot().items.length, 0);
    const p = app.core.inspect(run.id).proposal;
    app.core.respond(run.id, { proposalId: p.id, requestId: 'yes', command: p.command, approve: true });
    assert.equal(s.snapshot().items.length, 1);
  } finally {
    await app.close();
    s.close();
  }
});
