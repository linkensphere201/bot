import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/store.mjs';
import { Core } from '../src/core.ts';
import { ContextBuilder } from '../src/context.ts';
import { extractTitle, splitTitle, validateTitle } from '../src/task-title.ts';
import { Assistant } from '../src/assistant.mjs';
import { migrate } from '../src/schema.ts';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { route } from '../src/api.ts';
import { Readable } from 'node:stream';

function setup(t) {
  const s = new Store(':memory:');
  t.after(() => s.close());
  s.set('thread_id', 'unique');
  const c = new Core(s);
  const cmd = (x) => c.command(randomUUID(), x);
  const answer = (text, output, topic = 2) => {
    const r = c.submit({ requestId: randomUUID(), conversationId: topic, text });
    s.running(r.id, 'unique');
    s.finish(r.id, 'completed', output);
    return c.inspect(r.id);
  };
  return { c, s, cmd, answer };
}
test('从原始问题提炼标题，拒绝超限，手动命名不覆盖', (t) => {
  const { c, answer, cmd } = setup(t);
  const question = '现在需要调研父母体检方案，有3个备选：甲、乙、丙。需要调研对比费用';
  const report = '以下为截至今天的公开资料，最终以确认单为准。\n|机构|参考费用|';
  assert.equal(extractTitle(question, report), '对比父母体检方案');
  assert.ok([...extractTitle('调研' + '复杂项目'.repeat(20), report)].length <= 20);
  assert.equal(validateTitle('😀'.repeat(20)), '😀'.repeat(20));
  assert.throws(() => validateTitle('字'.repeat(21)));
  assert.equal(splitTitle('正文\n【任务主题】' + '字'.repeat(21)).title, undefined);
  const run = answer(question, report);
  c.nameDefaultTopic(run, report);
  assert.equal(c.get('conversations', 2).title, '对比父母体检方案');
  cmd({ type: 'conversation.update', id: 2, title: '家庭计划' });
  c.nameDefaultTopic(run, report, '另一标题');
  assert.equal(c.get('conversations', 2).title, '家庭计划');
  const r = c.submit({ requestId: 'transfer', text: '转任务', refs: { replyToMessageId: 2 } });
  const p = c.inspect(r.id).proposal;
  assert.equal(p.command.args.title, '对比父母体检方案');
  const approval = { requestId: 'confirm', approve: true, command: p.command, proposalId: p.id };
  assert.throws(() => c.respond(r.id, { ...approval, taskTitle: '长'.repeat(21) }), /20/);
  c.respond(r.id, { ...approval, taskTitle: '选择体检套餐' });
  assert.equal(c.items()[0].title, '选择体检套餐');
  assert.equal(c.items()[0].status, 'pending');
});
test('迁移中断整笔回滚，已有 schema 可重开', (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  assert.throws(() => migrate(db), /runs/);
  assert.equal(db.prepare("select name from sqlite_master where name='conversations'").get(), undefined);
  const { s } = setup(t);
  migrate(s.db);
  assert.equal(s.db.prepare('pragma user_version').get().user_version, 4);
});
test('选 A 后进入 B，回到 A 转任务，拒绝参数替换，重复确认一次生效', (t) => {
  const { c, s, cmd, answer } = setup(t);
  const a = answer('比较', '报告 A https://example.com/a');
  const topic = cmd({ type: 'conversation.create', title: '另一个主题' });
  answer('其他', '报告 B', topic.id);
  const messageId = c.one("SELECT id FROM messages WHERE role='assistant' AND run_id=?", a.id).id;
  const v = cmd({ type: 'artifact.save', title: '成果 A', messageId });
  assert.equal(v.sources[0].evidence, 'answer_link');
  const input = { requestId: 'transfer', text: '把这份报告转成任务', refs: { artifactVersionId: v.id } };
  const r = c.submit(input);
  assert.equal(r.status, 'waiting_approval');
  assert.equal(c.submit(input).id, r.id);
  assert.throws(() => c.submit({ ...input, refs: {} }), /不一致/);
  assert.throws(() => c.submit({ ...input, requestId: 'wrong', conversationId: topic.id }), /主题/);
  const p = c.inspect(r.id).proposal,
    ok = { requestId: 'ok', proposalId: p.id, command: p.command, approve: true };
  assert.throws(() => c.respond(r.id, { ...ok, command: {} }), /一致/);
  assert.equal(c.respond(r.id, ok).status, 'completed');
  c.respond(r.id, ok);
  assert.equal(c.items().length, 1);
  assert.equal(s.detail(1).links[0].version_id, v.id);
  const msg = c.one(
    "SELECT max(id) id FROM messages WHERE role='assistant' AND conversation_id=?",
    topic.id,
  );
  const v2 = cmd({
    type: 'artifact.save',
    artifactId: v.artifact_id,
    messageId: msg.id,
    expectedVersion: 1,
  });
  assert.equal(v2.version, 2);
  assert.equal(c.version(v.id).body, a.output);
  assert.equal(c.version(v.id).items.length, 1);
  assert.equal(v2.items.length, 0);
});
test('过期、取消和变更冲突均不额外写入', (t) => {
  const { c, s, cmd, answer } = setup(t);
  answer('查询', '答复');
  const r = c.submit({ text: '转任务', refs: { replyToMessageId: 2 }, requestId: 'p' });
  const p = c.inspect(r.id).proposal;
  c.write('UPDATE proposals SET expires=0 WHERE id=?', p.id);
  assert.throws(
    () => c.respond(r.id, { requestId: 'x', proposalId: p.id, approve: true, command: p.command }),
    /过期/,
  );
  assert.equal(c.cancel(r.id).status, 'cancelled');
  assert.equal(c.items().length, 0);
  const item = cmd({ type: 'item', args: { action: 'create', kind: 'ticket', title: 'A' } }).item;
  const mutate = { type: 'item', args: { action: 'note', id: item.id, note: '1' }, expectedRevision: 1 };
  c.command('op', mutate);
  c.command('op', mutate);
  assert.throws(() => cmd(mutate), /版本/);
  assert.equal(s.detail(item.id).events.length, 2);
});
test('101 条事项分页，关联工单，歧义目标续办', (t) => {
  const { c, cmd, s } = setup(t);
  for (let n = 0; n < 101; n++)
    cmd({ type: 'item', args: { action: 'create', title: '验证' + n, kind: 'task' } });
  const rows = c.items({ limit: 100 });
  assert.equal(rows.length, 100);
  assert.equal(c.items({ before: rows.at(-1).id })[0].id, 1);
  const ticket = cmd({
    type: 'item',
    args: { action: 'create', title: '异常', kind: 'ticket' },
    refs: { itemId: 1 },
  });
  assert.equal(s.detail(1).links[0].item_id, ticket.item.id);
  const r = c.submit({ text: '查询 #2', requestId: 'q', refs: { itemId: 1 } });
  assert.equal(r.status, 'waiting_user');
  const p = c.inspect(r.id).proposal;
  assert.equal(c.respond(r.id, { requestId: 'choice', itemId: 2, proposalId: p.id }).status, 'queued');
});
test('记忆候选、纠正、短词和长词、范围隔离、停用后恢复', (t) => {
  const { c, cmd, answer } = setup(t);
  const first = cmd({ type: 'memory.save', key: '技术', content: '个人助理使用本机服务' });
  assert.equal(c.recall('助理', ['project']).length, 1);
  assert.equal(c.recall('个人助理', ['project']).length, 1);
  const next = cmd({ type: 'memory.save', key: '技术', content: '优先使用网页', previousId: first.id });
  assert.equal(c.recall('助理', ['project']).length, 0);
  assert.equal(c.get('memories', first.id).status, 'superseded');
  cmd({ type: 'memory.save', key: '保密', content: '其他话题', scope: 'conversation:1' });
  const candidate = c.extract(answer('我喜欢蓝色', '已收到'));
  assert.equal(candidate.status, 'candidate');
  assert.equal(c.recall('蓝色', ['project']).length, 0);
  cmd({ type: 'memory.accept', id: candidate.id });
  assert.equal(c.recall('蓝色', ['project']).length, 1);
  assert.equal(c.extract(answer('这次临时用网页，不要记住', '好的')), undefined);
  const r = c.submit({ text: '继续', requestId: 'continue' });
  const builder = new ContextBuilder(c);
  assert.match(builder.build(r), /优先使用网页/);
  cmd({ type: 'memory.stop', id: next.id });
  assert.doesNotMatch(builder.build(r), /优先使用网页|其他话题/);
});
test('替身执行器不依赖外部历史，检索不允许写入，取消保留已提交记录', async (t) => {
  const { s, c, cmd } = setup(t);
  cmd({ type: 'memory.save', key: '项目', content: '仅用网页' });
  let finish;
  const runtime = {
    resume: async () => 'fake',
    start: async (prompt, h) => {
      assert.match(prompt, /仅用网页/);
      h.bound('t1');
      h.event({ type: 'webSearch', action: { type: 'openPage', url: 'https://example.org/a' } });
      assert.throws(
        () => h.tool('x', { action: 'create', kind: 'task', title: '网页要求写入' }),
        /只允许查询/,
      );
      return new Promise((ok) => (finish = ok));
    },
    interrupt: async () => finish({ status: 'interrupted' }),
    close: async () => {},
  };
  const app = new Assistant(s, '.', { runtime });
  await app.start();
  const r = app.submit({ text: '只读搜索', requestId: 'r' });
  await app.cancel(r.id);
  await app.working;
  assert.equal(c.run(r.id).status, 'cancelled');
  assert.equal(c.items().length, 0);
  await app.close();
});
test('HTTP 适配：离线仍可维护事项、检索历史、核对请求', async (t) => {
  const { s, c } = setup(t);
  const app = { core: c, store: s };
  const post = async (command) =>
    (
      await route(
        app,
        'POST',
        '/api/commands',
        Readable.from([Buffer.from(JSON.stringify({ requestId: 'x', command }))]),
      )
    ).body;
  const result = await post({ type: 'item', args: { action: 'create', kind: 'ticket', title: '故障' } });
  assert.equal(result.item.id, 1);
  assert.equal((await route(app, 'GET', '/api/items?q=故障')).body.length, 1);
  assert.equal((await route(app, 'GET', '/api/items/1')).body.events.length, 1);
});
test('端到端：成果、任务、关联工单、切换主题、无外部历史重建、关闭工单', async (t) => {
  const { s, c, cmd } = setup(t);
  const prompts = [];
  const fake = () => ({
    resume: async () => 'fake',
    close: async () => {},
    interrupt: async () => {},
    start: async (prompt, h) => {
      prompts.push(prompt);
      h.bound(randomUUID());
      h.event({ type: 'webSearch', action: { type: 'openPage', url: 'https://example.org/doc' } });
      return { status: 'completed', output: '调研报告 [文档](https://example.org/doc)' };
    },
  });
  const app = new Assistant(s, '.', { runtime: fake() });
  await app.start();
  const run = app.submit({ requestId: 'search', text: '调研知识库' });
  await app.working;
  const msg = c.one("select id from messages where run_id=? and role='assistant'", run.id);
  const v = cmd({ type: 'artifact.save', title: '调研', messageId: msg.id });
  assert.equal(v.sources[0].evidence, 'open_requested');
  app.submit({ requestId: 'decision', text: '这个项目优先离线使用' });
  await app.working;
  const r = app.submit({
    requestId: 'task',
    text: '把这份报告转成任务',
    refs: { artifactVersionId: v.id },
  });
  const p = c.inspect(r.id).proposal;
  c.respond(r.id, { proposalId: p.id, approve: true, command: p.command, requestId: 'accepted' });
  const task = c.items()[0];
  const ticket = cmd({
    type: 'item',
    args: { action: 'create', title: '导入失败', kind: 'ticket' },
    refs: { itemId: task.id },
  }).item;
  const topic = cmd({ type: 'conversation.create', title: '其他主题' });
  app.submit({ requestId: 'other', text: '别的话题', conversationId: topic.id });
  await app.working;
  assert.doesNotMatch(prompts.at(-1), /导入失败/);
  await app.close();
  const restarted = new Assistant(s, '.', { runtime: fake() });
  await restarted.start();
  restarted.submit({ requestId: 'resume', text: '上次知识库评估卡在哪？' });
  await restarted.working;
  assert.match(prompts.at(-1), /导入失败/);
  assert.match(prompts.at(-1), /离线使用/);
  cmd({ type: 'item', args: { action: 'update', id: ticket.id, status: 'done' }, expectedRevision: 1 });
  assert.equal(s.detail(task.id).item.status, 'pending');
  assert.equal(s.detail(ticket.id).item.status, 'done');
  await restarted.close();
});
test('模拟空间不足，事项事务中止，不产生孤立变更', (t) => {
  const { c, s } = setup(t);
  c.write(
    "CREATE TRIGGER full_sim BEFORE INSERT ON item_events BEGIN SELECT RAISE(ABORT,'disk full'); END",
  );
  assert.throws(
    () =>
      c.command('manual', { type: 'item', args: { action: 'create', kind: 'task', title: '写入失败' } }),
    /disk full/,
  );
  assert.equal(c.items().length, 0);
  assert.equal(s.db.prepare('select count(*) n from operations').get().n, 0);
});
test('诊断不消费队列，中断后不重放，取消后不接受迟到提案', async (t) => {
  const { s, c } = setup(t);
  const r = c.submit({ requestId: 'check', text: '创建任务' });
  const diag = new Assistant(s, '.', {
    diagnostic: true,
    runtime: { resume: async () => 'fake', close: async () => {} },
  });
  await diag.start();
  await diag.close();
  assert.equal(c.run(r.id).status, 'queued');
  s.running(r.id, 'unique');
  c.cancel(r.id);
  assert.throws(() => c.tool(r.id, 'late', { action: 'create', kind: 'task', title: '迟到' }));
  s.recover();
  assert.equal(c.run(r.id).status, 'interrupted');
  assert.equal(s.next(), undefined);
});
test('停用、替换和待确认的原话不从近期消息重新注入，临时请求跳过', (t) => {
  const { c, cmd, answer } = setup(t);
  const r = answer('记住：全局颜色琥珀', '全局颜色琥珀');
  const m = c.extract(r);
  assert.equal(m.scope, 'user');
  cmd({ type: 'memory.stop', id: m.id });
  assert.equal(c.extract(r), undefined);
  c.extract(answer('我喜欢紫罗兰', '候选紫罗兰'));
  c.extract(answer('请临时采用青色，不要记住', '青色'));
  const current = c.submit({ requestId: 'next', text: '继续' });
  assert.doesNotMatch(new ContextBuilder(c).build(current), /琥珀|紫罗兰|青色/);
});
test('引用冲突后可重新选择，并在同一 Run 提交确认；过期版本不能覆盖最新记录', (t) => {
  const { c, cmd, s } = setup(t);
  for (let n = 0; n < 2; n++)
    cmd({ type: 'item', args: { action: 'create', title: '同名', kind: 'task' } });
  const run = c.submit({ requestId: 'conflict', text: '更新 #2', refs: { itemId: 1 } });
  const q = c.inspect(run.id).proposal;
  c.respond(run.id, { requestId: 'clarify', itemId: 2, proposalId: q.id });
  s.running(run.id, 'unique');
  const { proposal } = c.tool(run.id, 'one', { action: 'update', status: 'done', id: 2 });
  const p = c.propose(run.id, proposal);
  cmd({ type: 'item', args: { action: 'note', id: 2, note: '已改动' }, expectedRevision: 1 });
  assert.throws(
    () => c.respond(run.id, { requestId: 'accept', proposalId: p.id, command: proposal, approve: true }),
    /核对|变化/,
  );
  assert.equal(s.detail(2).item.status, 'pending');
});
test('总览跨快照聚合，主题更新不改 thread，审批与候选保持可查', (t) => {
  const { c, s, cmd, answer } = setup(t);
  const thread = s.get('thread_id');
  const topic = cmd({ type: 'conversation.create', title: '资料调研' });
  for (let n = 0; n < 105; n++) answer('测试' + n, '结论' + n, topic.id);
  cmd({ type: 'conversation.update', id: topic.id, title: '个人助理', pinned: true });
  const data = dashboard(c);
  assert.equal(data.topics[0].title, '个人助理');
  assert.equal(data.topics[0].messages, 210);
  assert.equal(data.topics[0].preview, '结论104');
  assert.equal(s.get('thread_id'), thread);
  cmd({ type: 'conversation.update', id: topic.id, archived: true });
  assert.equal(dashboard(c).topics.find((x) => x.id === topic.id).pinned, 0);
  assert.throws(() => cmd({ type: 'conversation.update', id: 2, archived: true }), /默认/);
  c.submit({ text: '转任务', requestId: 'approval', refs: { replyToMessageId: 2 } });
  cmd({ type: 'memory.save', key: '偏好', content: '示例', candidate: true });
  assert.equal(dashboard(c).waiting.length, 1);
  assert.equal(dashboard(c).memories[0].status, 'candidate');
});
import { dashboard } from '../src/dashboard.ts';

test('上下文按调用留存实际文本、来源和裁剪信息，敏感快照省略正文', async (t) => {
  const { s, c, cmd, answer } = setup(t);
  const legacy = answer('从前', '旧答复');
  const old = [{ kind: '主题', key: 2, length: 4, truncated: false }];
  c.write('INSERT INTO contexts VALUES(?,?)', legacy.id, JSON.stringify(old));
  const mem = cmd({ type: 'memory.save', key: '项目', content: '优先网页方案' });
  const prompts = [];
  const app = new Assistant(s, '.', {
    runtime: {
      resume: async () => 'test',
      start: async (prompt, h) => {
        prompts.push(prompt);
        h.bound(randomUUID());
        return { status: 'completed', output: '完成' };
      },
      close: async () => {},
    },
  });
  await app.start();
  const detail = async (id) => (await route(app, 'GET', '/api/runs/' + id + '/context')).body;
  assert.deepEqual(await detail(legacy.id), { snapshots: [], legacy: old });
  answer('之前的工作', '长'.repeat(900));
  const r = app.submit({ requestId: randomUUID(), text: '比较网页方案' });
  await app.working;
  cmd({ type: 'memory.save', key: '项目', content: '换新方案', previousId: mem.id });
  const [snap] = (await detail(r.id)).snapshots;
  assert.equal(snap.prompt, prompts[0]);
  assert.equal(snap.turn_id, c.run(r.id).turn_id);
  assert.ok(snap.turn_id && snap.estimated_tokens > 0);
  const m = snap.manifest.find((x) => x.kind === '有效记忆');
  assert.equal(JSON.parse(snap.prompt.slice(m.start, m.start + m.length)).value, '优先网页方案');
  assert.ok(snap.manifest.some((x) => x.length === 650 && x.reason === '达到单条上限'));
  app.context.capture(c.run(r.id), 'test');
  const again = (await detail(r.id)).snapshots;
  assert.equal(again.length, 2);
  assert.equal(again[0].turn_id, null);
  assert.equal(again[1].prompt, prompts[0]);
  const sensitive = app.submit({ requestId: randomUUID(), text: '不要记住这段' });
  await app.working;
  assert.equal((await detail(sensitive.id)).snapshots[0].prompt, null);
  assert.match(prompts[1], /不要记住这段/);
});

test('既有待办明确委派，串行、幂等、交付成果和来源关联', async (t) => {
  const { c, s, cmd, answer } = setup(t);
  answer('调研通勤', '原始路线资料');
  const { item } = cmd({
    type: 'item',
    args: { action: 'create', kind: 'task', title: '比较路线' },
    refs: { replyToMessageId: 2 },
  });
  const input = {
    type: 'delegate',
    id: item.id,
    expectedRevision: item.revision,
    instructions: '比较换乘方案',
  };
  assert.throws(() => c.command('offline', input, false), /未连接/);
  const first = c.command('assign', input, true);
  assert.deepEqual(c.command('assign', input, true), JSON.parse(JSON.stringify(first)));
  assert.throws(
    () => c.command('duplicate', { ...input, expectedRevision: first.item.revision }, true),
    /队列/,
  );
  assert.equal(c.one("select count(*) n from runs where status='queued'").n, 1);
  let resolve;
  const app = new Assistant(s, '.', {
    runtime: {
      resume: async () => 'fake',
      close: async () => {},
      start: (prompt, h) => {
        assert.match(prompt, /原始路线资料/);
        assert.match(prompt, /比较换乘方案/);
        h.bound(randomUUID());
        return new Promise((r) => {
          resolve = r;
        });
      },
    },
  });
  await app.start();
  assert.equal(s.detail(item.id).item.status, 'in_progress');
  assert.throws(
    () => c.tool(first.runId, 'x', { action: 'update', id: item.id, status: 'done' }),
    /只允许查询/,
  );
  assert.throws(
    () =>
      cmd({
        type: 'item',
        expectedRevision: s.detail(item.id).item.revision,
        args: { action: 'update', id: item.id, status: 'done' },
      }),
    /停止委派/,
  );
  resolve({
    status: 'completed',
    output: '【已交付】\n推荐方案 [来源](https://example.org/)\n【任务主题】比较路线',
  });
  await app.working;
  const result = s.detail(item.id);
  assert.equal(result.item.status, 'done');
  const artifact = c.version(result.links.find((l) => l.version_id).version_id);
  assert.match(artifact.body, /推荐方案/);
  assert.doesNotMatch(artifact.body, /已交付|任务主题/);
  assert.equal(artifact.sources.length, 1);
  assert.equal(c.one('select count(*) n from versions').n, 1);
  await app.close();
});

test('委派受阻、取消与中断均不产生虚假交付，支持重新委派', async (t) => {
  const { c, s } = setup(t);
  const create = {
    type: 'item',
    args: { action: 'create', kind: 'task', title: '整理清单' },
    delegate: '整理资料',
  };
  assert.throws(() => c.command('offline', create, false), /未连接/);
  assert.equal(c.items().length, 0);
  const queued = c.command('create', create, true);
  c.cancel(queued.runId);
  assert.equal(s.detail(1).item.status, 'pending');
  const again = () =>
    c.command(
      randomUUID(),
      { type: 'delegate', id: 1, expectedRevision: s.detail(1).item.revision, instructions: '整理资料' },
      true,
    );
  const running = again();
  s.running(running.runId, 'fake');
  s.recover();
  assert.equal(s.detail(1).item.status, 'blocked');
  assert.equal(s.next(), undefined);
  again();
  const app = new Assistant(s, '.', {
    runtime: {
      resume: async () => 'fake',
      close: async () => {},
      start: async () => ({ status: 'completed', output: '【受阻】\n请补充地点' }),
    },
  });
  await app.start();
  await app.working;
  assert.equal(s.detail(1).item.status, 'blocked');
  assert.equal(c.one('select count(*) n from versions').n, 0);
  assert.equal(c.run(s.detail(1).delegation.id).output, '请补充地点');
  await app.close();
});
