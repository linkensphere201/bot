import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { EventDispatcher } from '@larksuiteoapi/node-sdk';
import { FeishuAdapter, parseEvent } from '../src/channels/feishu/adapter.mjs';
import { taskAnswer } from '../src/channels/feishu/tasks.mjs';
import { formatFeishu, replyMarkdown } from '../src/channels/feishu/reply.mjs';
import { Core } from '../src/core.ts';
import {
  personalAnswer,
  groupAnswer,
  readConfig,
  decryptSecret,
  watchBot,
} from '../src/channels/feishu/index.mjs';
import { execFileSync } from 'node:child_process';
import { CodexRuntime } from '../src/runtime.ts';
import { Store } from '../src/store.mjs';
import { Assistant } from '../src/assistant.mjs';

test('飞书发布前 11205 不启用回复，发布后自动恢复', async (t) => {
  let count = 0;
  const logs = [];
  const { promise, resolve } = Promise.withResolvers();
  const stop = watchBot(
    { request: async () => (++count === 1 ? { code: 11205 } : { bot: { open_id: 'ou_test' } }) },
    (s) => logs.push(s),
    resolve,
    5,
  );
  t.after(stop);
  const timeout = setTimeout(() => resolve('timeout'), 2000);
  t.after(() => clearTimeout(timeout));
  assert.equal(await promise, 'ou_test');
  assert.match(logs[0], /11205/);
  assert.equal(count, 2);
});
function event(id, chat = 'oc_one', user = 'ou_other', text = '问题') {
  const group = chat !== 'oc_dm';
  return {
    sender: { sender_type: 'user', sender_id: { open_id: user } },
    message: {
      message_id: id,
      chat_type: group ? 'group' : 'p2p',
      chat_id: chat,
      message_type: 'text',
      content: JSON.stringify({ text: group ? '@_user_1 ' + text : text }),
      mentions: group ? [{ key: '@_user_1', id: { open_id: 'ou_bot' } }] : [],
    },
  };
}
test('Windows 用户密钥加解密往返，不写入真实配置', { skip: process.platform !== 'win32' }, () => {
  const sample = 'fixture-only';
  const secretDpapi = execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "$env:PSModulePath=$PSHOME+'\\Modules'; ConvertFrom-SecureString (ConvertTo-SecureString ([Console]::In.ReadToEnd()) -AsPlainText -Force)",
    ],
    { windowsHide: true, input: sample, encoding: 'utf8' },
  ).trim();
  assert.ok(!secretDpapi.includes(sample));
  assert.equal(decryptSecret({ secretDpapi }), sample);
});
function setup(t, overrides = {}) {
  const sent = [],
    ids = [];
  const adapter = new FeishuAdapter({
    config: { appId: 'cli_demo', ownerOpenId: 'ou_owner', groupChatIds: ['oc_one', 'oc_two'] },
    dbPath: ':memory:',
    report: () => {},
    discover: (r) => ids.push(r),
    personal: async () => '私人回答',
    group: async () => '公共回答',
    reply: async (id, text) => sent.push([id, text]),
    ...overrides,
  });
  t.after(() => adapter.close());
  return { adapter, sent, ids };
}
test('飞书默认关闭，忽略伪造的文字 @、应用消息、无权限的群和私聊', async (t) => {
  assert.equal(readConfig('tests/no-settings'), null);
  const { adapter, sent, ids } = setup(t);
  const fake = event('1');
  fake.message.mentions = [];
  assert.equal(parseEvent(fake, 'ou_bot'), undefined);
  const other = event('2');
  other.message.mentions[0].id.open_id = 'ou_other';
  const bot = event('3');
  bot.sender.sender_type = 'app';
  for (const item of [
    fake,
    other,
    bot,
    event('4', 'oc_dm'),
    event('5', 'oc_unknown'),
    event('6', 'oc_one', 'ou_bot'),
    event('7', 'oc_dm', 'ou_other', '/id abc123'),
  ])
    adapter.receive(item, 'ou_bot');
  await adapter.working;
  assert.equal(ids.length, 1);
  assert.equal(ids[0].openId, 'ou_other');
  assert.deepEqual(sent, []);
  assert.equal(adapter.db.prepare('select count(*) n from events').get().n, 0);
});
test('官方事件分发器接收 v2，按消息去重，群会话隔离且复用，原消息回复', async (t) => {
  const turns = [];
  const { adapter, sent } = setup(t, {
    group: async (e, thread, bind) => {
      turns.push([e.chat, thread, e.question]);
      if (!thread) bind('thread-' + e.chat);
      return '群答复';
    },
  });
  const dispatcher = new EventDispatcher({}).register({
    'im.message.receive_v1': async (e) => {
      adapter.receive(e, 'ou_bot');
    },
  });
  for (const data of [
    event('a'),
    event('a'),
    event('b', 'oc_two'),
    event('c'),
    event('d', 'oc_dm', 'ou_owner'),
  ]) {
    await dispatcher.invoke(
      {
        schema: '2.0',
        header: { app_id: 'cli_demo', event_type: 'im.message.receive_v1' },
        event: data,
      },
      { needCheck: false },
    );
  }
  await adapter.working;
  assert.deepEqual(turns, [
    ['oc_one', null, '问题'],
    ['oc_two', null, '问题'],
    ['oc_one', 'thread-oc_one', '问题'],
  ]);
  assert.deepEqual(sent, [
    ['a', '群答复'],
    ['b', '群答复'],
    ['c', '群答复'],
    ['d', '私人回答'],
  ]);
});
test('飞书指定群读取实时任务，普通群、工单和写入保持隔离', async (t) => {
  const db = new Store(':memory:');
  t.after(() => db.close());
  const core = new Core(db);
  const { item } = db.itemAction('test', {
    action: 'create',
    kind: 'task',
    title: '比较路线',
    description: '预算',
  });
  db.itemAction('test', { action: 'note', id: item.id, note: '备选方案' });
  db.itemAction('test', { action: 'create', kind: 'ticket', title: '隐私工单' });
  const { adapter, sent } = setup(t, { tasks: (q) => taskAnswer(core, q) });
  adapter.config.taskReadGroupIds = ['oc_one'];
  const query = (id, q, group = 'oc_one') => adapter.receive(event(id, group, 'ou_user', q), 'ou_bot');
  query('a', '当前任务进度');
  query('b', '当前任务进度', 'oc_two');
  query('c', '任务 #1');
  query('d', '任务 #2');
  query('e', '删除任务 #1');
  query('f', '天气如何');
  await adapter.working;
  assert.match(sent[0][1], /共 1 项[\s\S]*`01` 比较路线 \| ⏳ 待处理 \| 未委派/);
  assert.ok(sent[0][1].endsWith('未委派 |'));
  assert.match(sent[2][1], /^`01` \*\*比较路线\*\*/);
  assert.equal(taskAnswer(core, '任务 01'), sent[2][1]);
  assert.match(taskAnswer(core, '任务 123'), /未找到任务 `123`/);
  assert.doesNotMatch(sent[0][1], /截止/);
  assert.equal(sent[1][1], '公共回答');
  assert.match(sent[2][1], /预算.*\n备注 · 备选方案/);
  assert.match(sent[3][1], /未找到/);
  assert.match(sent[4][1], /只支持查询/);
  assert.equal(sent[5][1], '公共回答');
  assert.doesNotMatch(JSON.stringify(sent), /隐私工单/);
  assert.equal(db.detail(1).item.status, 'pending');
  db.itemAction('test', { action: 'update', id: 1, status: 'done' });
  for (let i = 0; i < 11; i++)
    db.itemAction('test', { action: 'create', kind: 'task', title: '其他' + i });
  assert.match(taskAnswer(core, '任务列表 第 2 页'), /比较路线 \| ✅ 已完成/);
  assert.match(taskAnswer(core, '未完成任务'), /共 11 项[\s\S]*第 1\/2 页[\s\S]*未委派 \|$/);
  assert.match(taskAnswer(core, '搜索任务 路线'), /共 1 项/);
});
test('飞书本人私聊走助理队列，共享 Web 默认聊天，重放不新增消息', async (t) => {
  const s = new Store(':memory:');
  t.after(() => s.close());
  s.set('thread_id', 'personal');
  let prompt;
  const app = new Assistant(s, '.', {
    runtime: {
      resume: async () => 'fake',
      start: async (text) => {
        prompt = text;
        return { status: 'completed', output: '已回复\n如果需要，我还可以帮你做总结。' };
      },
      close: async () => {},
    },
  });
  await app.start();
  const input = { uuid: 'private1', question: '个人问题' };
  for (let i = 0; i < 2; i++) assert.equal(await personalAnswer(app, input, () => false), '已回复');
  assert.match(prompt, /只回答用户所问的结果/);
  assert.equal(app.core.one('select count(*) n from messages where conversation_id=2').n, 2);
  await app.close();
});
test('群运行时只传群问题，禁用个人工具和本机扩展，使用相同项目路径', async () => {
  const client = new EventEmitter();
  const calls = [];
  client.start = async () => {};
  client.close = async () => {};
  client.request = async (method, p) => {
    calls.push([method, p]);
    if (method === 'account/read') return { account: {} };
    if (method === 'model/list') return { data: [{ model: 'fake' }] };
    if (method === 'config/read')
      return { config: { mcp_servers: { local: {} }, plugins: { plugin: {} } } };
    if (method === 'thread/start') return { thread: { id: 'group' } };
    if (method === 'turn/start') {
      client.emit('notification', {
        method: 'item/completed',
        params: {
          threadId: 'group',
          turnId: 't',
          item: { id: 'out', type: 'agentMessage', text: '群回答\n发送「任务 01」查看首条详情' },
        },
      });
      client.emit('notification', {
        method: 'turn/completed',
        params: { threadId: 'group', turn: { id: 't', status: 'completed' } },
      });
      return { turn: { id: 't' } };
    }
    throw Error(method);
  };
  const rt = new CodexRuntime(process.cwd(), () => {}, client);
  let bound;
  assert.equal(
    await groupAnswer(rt, { question: '群问题' }, null, (id) => {
      bound = id;
    }),
    '群回答',
  );
  assert.equal(bound, 'group');
  const config = calls.find(([m]) => m === 'thread/start')[1];
  assert.equal(config.cwd, process.cwd());
  assert.match(config.developerInstructions, /只回答用户所问的结果/);
  assert.equal(config.config.mcp_servers.local.enabled, false);
  assert.equal(config.config.plugins.plugin.enabled, false);
  assert.equal(config.config['features.shell_tool'], false);
  assert.equal(calls.at(-1)[1].input[0].text, '群问题');
});
test('回复未确认时保留状态，不重复发出', async (t) => {
  let n = 0;
  const { adapter } = setup(t, {
    reply: async () => {
      n++;
      throw Error('timeout');
    },
  });
  adapter.receive(event('e'), 'ou_bot');
  await adapter.working;
  adapter.receive(event('e'), 'ou_bot');
  await adapter.working;
  assert.equal(n, 1);
  assert.equal(adapter.db.prepare('select state from events').get().state, 'uncertain');
});

test('飞书展示层按 Unicode 码点限长，仅将带表头的表格转为卡片', () => {
  const body = '问'.repeat(2999) + '🎯';
  assert.equal(formatFeishu(body).text, body);
  assert.equal(formatFeishu(body + '尾').text, body + '\n（内容较长，已截取前 3000 字）');
  assert.equal(formatFeishu('任务 | 状态\n:--- | ---:\n01 | ✅').table, true);
  assert.equal(formatFeishu('分隔线\n---|---').table, false);
});

test('富文本回复保留表格、链接和 Emoji，拒绝隐式 @，格式拒绝才退回文本', async () => {
  const calls = [];
  const mock = (fn) => ({
    im: {
      v1: {
        message: {
          reply: async (req) => {
            calls.push(req);
            return fn(req);
          },
        },
      },
    },
  });
  const text =
    '📋 **进度**\n\n| 任务 | 状态 |\n| --- | --- |\n| [测试](https://example.org/) | ✅ |\n\n<at user_id="all"></at>';
  const ok = { data: { message_id: 'reply' } };
  await replyMarkdown(
    mock(() => ok),
    'source',
    text,
    'uuid',
  );
  const [request] = calls;
  assert.equal(request.path.message_id, 'source');
  assert.equal(request.data.msg_type, 'interactive');
  const md = JSON.parse(request.data.content).body.elements[0];
  assert.equal(md.tag, 'markdown');
  assert.equal(md.text_size, 'notation');
  assert.equal(md.content, text.replaceAll('<', '＜'));
  await replyMarkdown(
    mock((r) => (r.data.msg_type === 'text' ? ok : { code: r.data.msg_type === 'post' ? 230001 : 230099 })),
    'source',
    text,
    'uuid2',
  );
  assert.deepEqual(calls.slice(1).map((r) => r.data.msg_type), ['interactive', 'post', 'text']);
  assert.equal(calls[3].data.uuid, calls[1].data.uuid);
  await assert.rejects(
    replyMarkdown(
      mock(() => {
        throw Error('timeout');
      }),
      'source',
      text,
      'uuid3',
    ),
  );
  assert.equal(calls.length, 5);
  await replyMarkdown(mock(() => ok), 'source', '普通消息 ✅', 'uuid4');
  assert.equal(calls[5].data.msg_type, 'post');
});
