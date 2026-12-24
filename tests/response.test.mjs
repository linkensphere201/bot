import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareReply } from '../src/response.ts';

const invitation = '如果需要，我还可以帮你整理成表格。';
const hint = '发送「任务 01」查看首条详情';
const clean = (text, question = '结果如何') => prepareReply('group', question, text).output;

test('只去掉末尾的提示和邀约，保留正文、来源和标题元数据', () => {
  const body = '已完成。\n\n[来源](https://example.org/)';
  assert.equal(clean(body + '\r\n\r\n' + invitation + '\n' + hint), body);
  assert.equal(clean('已完成。' + invitation), '已完成。');
  assert.equal(clean(invitation + '\n正文'), invitation + '\n正文');
  const reply = prepareReply('personal', '进度', body + '\n' + hint + '\n【任务主题】进度核对');
  assert.equal(reply.title, '进度核对');
  assert.equal(reply.output, body);
  assert.equal(clean(reply.output), reply.output);
  assert.equal(clean(invitation), '');
  assert.equal(clean(null), '');
});

test('保护原文、操作说明、澄清问题、Markdown 和业务数据', () => {
  for (const text of [
    '> ' + invitation,
    '    ' + invitation,
    '```text\n' + invitation,
    '~~~\n' + hint + '\n~~~',
    '| 说明 |\n| --- |\n| ' + hint + ' |',
    '需要查询哪一天的记录？',
    '如果需要，我还可以帮你查阅 [来源](https://example.org/)。',
  ])
    assert.equal(clean(text), text);
  assert.equal(clean(hint, '怎么查看任务详情'), hint);
  assert.equal(clean(invitation, '请原样复述'), invitation);
  for (const source of ['task', 'delivery']) {
    const text = '记录\n' + invitation;
    assert.equal(prepareReply(source, '进度', text).output, text);
  }
});
