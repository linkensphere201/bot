// Only synthetic browser data. The page and API run against an in-memory Store.
import { Store } from '../src/store.mjs';
import { Assistant } from '../src/assistant.mjs';
import { route } from '../src/api.ts';
import { Readable } from 'node:stream';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright');
const db = new Store(':memory:');
db.set('thread_id', 'fake');
const runtime = {
  defaults: { model: 'auto', reasoningEffort: 'low', webSearch: 'live' },
  selection: { model: 'synthetic', reasoningEffort: 'low' },
  models: [{ model: 'synthetic', efforts: ['low', 'high'], isDefault: true }],
  resume: async () => 'synthetic',
  close: async () => {},
  start: async (prompt, h) => {
    h.bound(randomUUID());
    if (prompt.includes('本轮为委派任务。'))
      return { status: 'completed', output: '【已交付】\n地铁换乘清单' };
    return {
      status: 'completed',
      output: '调研成果 [来源](https://example.org/)\n【任务主题】比较交通方案',
    };
  },
};
const app = new Assistant(db, '.', { runtime });
await app.start();
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
try {
  const p = await browser.newPage({ viewport: { width: 390, height: 750 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(6000);
  await p.route('**/*', async (handler) => {
    const req = handler.request(),
      url = new URL(req.url());
    if (url.host !== '127.0.0.1:8787') return handler.abort();
    const name = { '/': 'index.html', '/app.js': 'app.js', '/style.css': 'style.css' }[url.pathname];
    if (name)
      return handler.fulfill({
        contentType:
          { 'index.html': 'text/html', 'app.js': 'text/javascript', 'style.css': 'text/css' }[name] +
          '; charset=utf-8',
        body: readFileSync('public/' + name),
      });
    try {
      const r = await route(
        app,
        req.method(),
        url.pathname + url.search,
        Readable.from([req.postDataBuffer() ?? Buffer.alloc(0)]),
      );
      await handler.fulfill({ status: r.status, json: r.body });
    } catch (e) {
      errors.push(e.message);
      await handler.fulfill({ status: 400, json: { error: e.message } });
    }
  });
  await p.goto('http://127.0.0.1:8787/');

  const click = (label) => p.getByRole('button', { name: label, exact: true }).first().click();
  await p.waitForSelector('#overview');
  await p.click('#status');
  await p.selectOption('[name=reasoningEffort]', 'high');
  await p.click('#commit');
  await p.waitForSelector('#modal', { state: 'hidden' });
  assert.equal(runtime.selection.reasoningEffort, 'high');
  assert.equal(await p.getByText('手机访问').count(), 0);
  await p.fill('#quickText', '比较');
  await p.click('#quickSend');
  await p.waitForSelector('.assistant');
  await p.waitForFunction(() => document.querySelector('#drawerTitle').textContent === '比较交通方案');
  await click('上下文详情');
  await p.click('.trace-raw summary');
  assert.match(await p.locator('.trace-raw pre').textContent(), /本轮用户请求：比较/);
  assert.ok(await p.locator('#item').evaluate((e) => e.scrollWidth <= e.clientWidth));
  await p.click('#back');
  await click('存成果');
  await p.fill('#fields input', '测试成果');
  await p.click('#commit');
  await p.locator('#item a').first().waitFor();
  await p.click('#back');
  await click('转任务');
  assert.equal(await p.inputValue('[name=taskTitle]'), '比较交通方案');
  await p.fill('[name=taskTitle]', '选择出行方式');
  await p.click('#commit');
  await p.waitForFunction(() => document.querySelector('#items').innerText.includes('个人待办 #1'));
  await p.click('#dismiss');
  await p.click('#items .card');
  await click('标为进行中');
  await p.locator('#item .in_progress').waitFor();
  assert.equal(db.detail(1).item.title, '选择出行方式');
  await click('标记完成');
  await p.getByText('重新打开', { exact: true }).waitFor();
  assert.equal(db.detail(1).item.status, 'done');
  assert.equal(db.detail(1).links[0].message_id, 2);
  await p.click('#dismiss');
  await p.locator('#chats .card').first().click();
  await click('转任务');
  await p.selectOption('[name=execution]', 'delegate');
  await p.fill('[name=instructions]', '整理地铁换乘清单');
  await p.click('#commit');
  await p.getByText('地铁换乘清单', { exact: true }).first().waitFor();
  assert.equal(db.detail(2).item.status, 'done');
  assert.ok(db.detail(2).links.some((l) => l.artifact_id));
  await p.click('#dismiss');
  await p.click('#stats button:last-child');
  await p.waitForSelector('#results .card');
  await p.click('#home');
  for (const width of [360, 390, 430, 1120]) {
    await p.setViewportSize({ width, height: 750 });
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width);
  }
  await p.click('#chats .card');
  await p.click('#newTopic');
  await p.fill('#fields input', '新主题');
  await p.click('#commit');
  await p.waitForFunction(() => document.querySelector('#topic').value === '3');
  assert.equal(await p.locator('.assistant').count(), 0);
  await p.click('#manage');
  await p.selectOption('[name=pinned]', '1');
  await p.click('#commit');
  await p.waitForSelector('#modal', { state: 'hidden' });
  await p.click('#dismiss');
  await p.click('#search');
  await p.fill('#keyword', '比较');
  await p.waitForSelector('#results .card');
  await p.locator('#results .card').filter({ hasText: '比较' }).last().click();
  await p.waitForSelector('.focus');
  await p.click('#dismiss');
  await click('资料库');
  await click('长期记忆');
  await p.click('#pageAction');
  await p.fill('[name=key]', '偏好');
  await p.fill('[name=content]', '本地优先');
  await p.click('#commit');
  await p.click('#results .card');
  await p.waitForSelector('#item .box');
  await click('纠正');
  await p.fill('[name=content]', '跨平台');
  await p.click('#commit');
  await p.getByText('跨平台', { exact: true }).first().waitFor();
  assert.deepEqual(errors, []);
  console.log('Web 验收通过：主题、版本、确认、关联、结案、筛选、搜索、记忆和响应式布局。');
} finally {
  await browser.close();
  await app.close();
  db.close();
}
