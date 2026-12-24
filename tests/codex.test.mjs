import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Codex } from '../src/codex.mjs';

test('协议按请求编号关联并处理服务器请求、错误及断开，不创建真实 chat', async () => {
  const fixture = `
    const rl=require('node:readline').createInterface({input:process.stdin});
    rl.on('line',l=>{const m=JSON.parse(l);if(!m.method)return;
      if(m.method==='initialize')console.log(JSON.stringify({id:m.id,result:{}}));
      else if(m.method==='test') {
        console.log(JSON.stringify({id:99,method:'item/tool/call',params:{tool:'test'}}));
        console.log(JSON.stringify({id:m.id,result:{ok:true}}));
      } else if(m.method==='bad') console.log(JSON.stringify({id:m.id,error:{code:-1,message:'no'}}));
      else if(m.method==='quit') process.exit(0);
    });`;
  const c = new Codex({ command: process.execPath, args: ['-e', fixture] });
  try {
    await c.start();
    let called = false;
    c.on('request', m => { called = m.id === 99; c.reply(m.id, {}); });
    assert.deepEqual(await c.request('test'), { ok: true }); assert.equal(called, true);
    await assert.rejects(c.request('bad'), /no/);
    await assert.rejects(c.request('ignored', {}, 30), /超时/);
    await assert.rejects(c.request('quit'), /退出|关闭/);
  } finally { await c.close(); }
});
