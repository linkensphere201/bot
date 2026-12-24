import test from 'node:test';
import assert from 'node:assert/strict';
import { Pairing } from '../src/mobile.mjs';
import { Store } from '../src/store.mjs';
test('一次性配对、设备替换、过期、尝试次数限制',()=>{
  const p=new Pairing();
  const code=p.issue(),session=p.exchange(code);
  const cookie='__Host-bot='+session;
  assert.ok(p.accepts(cookie));
  assert.equal(p.exchange(code),null);
  p.exchange(p.issue());
  assert.ok(!p.accepts(cookie));
  const next=p.issue();
  for(let i=0;i<5;i++)p.exchange('wrong');
  assert.equal(p.exchange(next),null);
  const expired=p.issue();p.expiry=Date.now()-1;
  assert.equal(p.exchange(expired),null);
});
test('断线核对原请求与读取工单详情不产生新运行',()=>{
  const s=new Store(':memory:');
  try{
    const r=s.enqueue('req','创建工单');
    s.running(r.id,'thread');
    const {item}=s.tool(r.id,'call',{action:'create',kind:'ticket',title:'验收'});
    assert.equal(s.byRequest('req').id,r.id);
    assert.equal(s.detail(item.id).events.length,1);
    assert.equal(s.detail(50),null);
    assert.equal(s.snapshot().runs.length,1);
  } finally{s.close()}
});
