import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { EventDispatcher } from '@larksuiteoapi/node-sdk';
import { FeishuAdapter, parseEvent } from '../src/channels/feishu/adapter.mjs';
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
test('飞书本人私聊走助理队列，共享 Web 默认聊天，重放不新增消息', async (t) => {
  const s = new Store(':memory:');
  t.after(() => s.close());
  s.set('thread_id', 'personal');
  const app = new Assistant(s, '.', {
    runtime: {
      resume: async () => 'fake',
      start: async () => ({ status: 'completed', output: '已回复' }),
      close: async () => {},
    },
  });
  await app.start();
  const input = { uuid: 'private1', question: '个人问题' };
  for (let i = 0; i < 2; i++) assert.equal(await personalAnswer(app, input, () => false), '已回复');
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
          item: { id: 'out', type: 'agentMessage', text: '群回答' },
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
