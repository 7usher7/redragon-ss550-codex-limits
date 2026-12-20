'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');
const root = path.join(__dirname,'..','com.hermes.codex.limits.sdPlugin');
const { WebSocketServer } = require(path.join(root,'node_modules','ws'));
const {readLimits} = require(path.join(root,'plugin/rpc'));
const {parseSnapshot, countdown, titleFor, createController} = require(path.join(root,'plugin/quota'));
const {renderPng} = require(path.join(root,'plugin/lcd'));
const {parseArgs, connect, defaultRead} = require(path.join(root,'plugin/index'));
const fixture = path.join(__dirname,'fixtures','fake-codex.js');
const current = 1_800_000_000_000;
const window = (windowDurationMins,usedPercent,resetsAt=current/1000+7200) => ({windowDurationMins,usedPercent,resetsAt});
const result = (p=window(300,33),s=window(10080,88))=>({rateLimits:{limitId:'codex',primary:p,secondary:s}});
const action = key=>'com.hermes.codex.limits.'+key;
const tick = ()=>new Promise(resolve=>setImmediate(resolve));
function reader(mode, opts={}, onSpawn=()=>{}) {
  return readLimits(process.execPath, {timeoutMs: 2000, ...opts, spawnImpl:(exe,args,flags)=>{
    assert.deepEqual(args,['app-server','--listen','stdio://']); assert.equal(flags.shell,false);
    assert.equal(flags.windowsHide,true); const proc=spawn(exe,[fixture,mode],flags);
    onSpawn(proc); return proc;
  }});
}
function crc32(data) {
  let value=0xffffffff;
  for (const byte of data) {
    value ^= byte;
    for (let bit=0;bit<8;bit++) value = (value >>> 1) ^ ((value & 1) ? 0xedb88320 : 0);
  }
  return (~value)>>>0;
}
function inspectPng(buf) {
  assert.equal(buf.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const types=[]; let offset=8, pixels;
  while (offset<buf.length) {
    const len=buf.readUInt32BE(offset); const chunk=buf.subarray(offset+4,offset+8+len);
    assert.equal(buf.readUInt32BE(offset+8+len),crc32(chunk));
    const type=chunk.subarray(0,4).toString(); types.push(type);
    if(type==='IHDR') {assert.equal(chunk.readUInt32BE(4),100);assert.equal(chunk.readUInt32BE(8),100);}
    if(type==='IDAT') pixels=zlib.inflateSync(chunk.subarray(4));
    offset+=12+len;
  }
  assert.deepEqual(types,['IHDR','IDAT','IEND']); assert.equal(offset,buf.length);
  assert.equal(pixels.length,30100); return pixels;
}

test('manifest actions, supported host and runtime dependency',()=>{
  const m=require(path.join(root,'manifest.json')); const pkg=require(path.join(root,'package.json'));
  assert.deepEqual(m.Actions.map(a=>a.UUID),[action('short'),action('week')]);
  assert.ok(m.Actions.every(a=>a.Controllers.includes('Keypad')));
  assert.equal(m.CodePathWin,'plugin/index.js'); assert.equal(m.Nodejs.Version,'20');
  assert.equal(m.Software.MinimumVersion,'3.10.188.226'); assert.equal(pkg.dependencies.ws,'8.23.4');
  for(const a of m.Actions) inspectPng(fs.readFileSync(path.join(root,a.States[0].Image)));
});
test('V2 registration arguments and exact validation',()=>{
  assert.deepEqual(parseArgs(['-port','12345','-pluginUUID','plug','-registerEvent','registerPlugin','-info','{}']),{port:12345,uuid:'plug',event:'registerPlugin'});
  assert.throws(()=>parseArgs(['-port','0','-pluginUUID','p','-registerEvent','e','-info','{}']));
  assert.throws(()=>parseArgs(['-port','12345','-pluginUUID','p','-port','1','-info','{}']));
  assert.throws(()=>parseArgs(['-port','12345','-pluginUUID','p','-registerEvent','e','-other','{}']));
  assert.throws(()=>defaultRead(),{code:'NO_CLI'});
});
test('codex bucket wins; exact durations recognized in reverse order',()=>{
  const d=result(window(300,1)); d.rateLimitsByLimitId={codex:{primary:window(10080,88),secondary:window(300,33)},astra:{primary:window(300,5)}};
  const s=parseSnapshot(d); assert.equal(s.windows.short.remaining,67); assert.equal(s.windows.week.remaining,12);
});
test('mixed/duplicate/invalid windows and wrong buckets fail closed',()=>{
  assert.deepEqual(parseSnapshot(result(window(300,33),window(300,'bad'))).windows,{short:null,week:null});
  assert.equal(parseSnapshot(result(window(30,33))).windows.short,null);
  for(const v of [-10,101,NaN,Infinity,'10',null]) assert.equal(parseSnapshot(result(window(300,v))).windows.short,null);
  const d=result(); d.rateLimits.limitId='astra'; assert.deepEqual(parseSnapshot(d).windows,{short:null,week:null});
  d.rateLimitsByLimitId={codex:{limitId:'astra',primary:window(300,33)}};
  assert.equal(parseSnapshot(d).windows.short,null);
});
test('remaining percentages, no false 100/0, resets and permission',()=>{
  for(const [used,shown] of [[0,100],[0.1,99],[25.4,75],[99.9,1],[100,0]])
    assert.equal(titleFor(parseSnapshot(result(window(300,used))), 'short',{nowMs:current}),`5H\n${shown}%\n2h00m`);
  const missing=parseSnapshot(result(null,null)); assert.equal(titleFor(missing,'week',{nowMs:current}),'7D\n--\nN/A');
  const invalid=parseSnapshot(result(window(300,33,'not epoch'),null)); assert.equal(titleFor(invalid,'short',{nowMs:current}),'5H\n67%\n--');
  const expired=parseSnapshot(result(window(300,33,current/1000),null)); assert.equal(titleFor(expired,'short',{nowMs:current}),'5H\n--\nREFRESH');
  assert.equal(countdown(current/1000+30,current),'<1m');
  assert.equal(countdown(current/1000+3*86400+4*3600,current),'3d04h');
  assert.equal(titleFor(parseSnapshot({...result(),ordinaryUsageAllowed:false}),'short',{nowMs:current}),'5H\n67%\nBLOCKED');
});
test('PNG CRCs, dimensions, and 100 versus 99 are genuinely different',()=>{
  for(const s of ['67%\n2h15m','100%\n--','--\nNO CLI','--\nLOGIN','--\nN/A','0%\nBLOCKED','12%\nSTALE']) inspectPng(renderPng('5H\n'+s));
  assert.notDeepEqual(inspectPng(renderPng('5H\n100%\n--')),inspectPng(renderPng('5H\n99%\n--')));
});
test('real child JSONL handshake, fragmentation, and observed close',async()=>{
  let closed=false;
  const r=await reader('good',{},p=>p.on('close',()=>{closed=true;}));
  assert.equal(parseSnapshot(r).windows.short.remaining,67); assert.equal(closed,true);
});
for(const [mode,code] of [['login','LOGIN'],['invalid','ERROR'],['oversize','ERROR'],['exit','ERROR'],['hang','TIMEOUT']]) {
  test(`RPC ${mode}: typed error, never raw response, child closed`,async()=>{
    let closed=false;
    await assert.rejects(reader(mode,mode==='hang'?{timeoutMs:150}:{},p=>p.on('close',()=>{closed=true;})),err=>err.code===code&&!String(err).includes('fixture-only-sensitive'));
    assert.equal(closed,true);
  });
}
test('RPC stops its child on abort',async()=>{
  let closed=false;
  const ac=new AbortController(); const p=reader('hang',{signal:ac.signal},c=>c.on('close',()=>{closed=true;}));
  ac.abort(); await assert.rejects(p,{code:'CANCELLED'}); assert.equal(closed,true);
});
test('shared reader, throttle, stale/authorization expiry, disappearance',async()=>{
  let now=0, reads=0, mode='good'; const seen=new Map(), timers=new Map();
  const c=createController({now:()=>now,read:({signal})=>{
    assert.equal(signal.aborted,false); reads++;
    if(mode!=='good') throw Object.assign(new Error(),{code:mode});
    return result();
  }, render:(k,v)=>seen.set(k,v),setIntervalFn:fn=>(timers.set(fn,fn),fn),clearIntervalFn:id=>timers.delete(id)});
  c.appear('a','short'); c.appear('b','week'); await c.refresh();
  assert.equal(reads,1); assert.equal(timers.size,1); assert.match(seen.get('a'),/67%/); assert.match(seen.get('b'),/12%/);
  now=9999; await c.press('a'); assert.equal(reads,1);
  now=10000; mode='TIMEOUT'; await c.press('b'); assert.equal(seen.get('b'),'7D\n12%\nSTALE');
  now=899999; c.tick(); assert.match(seen.get('b'),/STALE/); await c.refresh();
  now=900000; c.tick(); assert.equal(seen.get('b'),'7D\n--\nERROR');
  now=910001; mode='LOGIN'; await c.press('b'); assert.equal(seen.get('b'),'7D\n--\nLOGIN');
  c.disappear('a'); c.disappear('b'); assert.equal(timers.size,0);
  const done=reads; now+=900000; await c.press('b'); await c.refresh(); c.tick(); assert.equal(reads,done);
  c.close();
});
test('host websocket → real mock child → PNG per opaque context', {timeout: 7500}, async t=>{
  const server=new WebSocketServer({host:'127.0.0.1',port:0}); await once(server,'listening');
  const messages=[]; let reads=0, remote;
  const attached=new Promise(resolve=>server.once('connection',ws=>{
    remote=ws; ws.on('message',buf=>messages.push(JSON.parse(buf.toString()))); resolve();
  }));
  const client=connect(parseArgs(['-port',String(server.address().port),'-pluginUUID','com.hermes.codex.limits','-registerEvent','registerPlugin','-info','{}']),{read:opts=>{reads++;return reader('good',opts);}});
  t.after(()=>{client.terminate();server.close();}); await attached;
  const wait=async pred=>{for(let n=0;n<150;n++){const val=pred();if(val)return val; await new Promise(r=>setTimeout(r,16));}assert.fail('expected host message missing');};
  assert.deepEqual(await wait(()=>messages[0]),{event:'registerPlugin',uuid:'com.hermes.codex.limits'});
  const evt=(event,context,key)=>remote.send(JSON.stringify({event,context,action:action(key),payload:{}}));
  evt('willAppear','keyA','short'); evt('willAppear','keyB','week'); evt('willAppear','keyC','short'); evt('willAppear','wrong','unknown');
  await wait(()=>['keyA','keyB','keyC'].every(k=>messages.filter(x=>x.context===k).length>=2));
  const last=k=>messages.filter(x=>x.context===k).at(-1);
  const png=k=>{const x=last(k); assert.equal(x.event,'setImage');assert.equal(x.payload.target,0); assert.match(x.payload.image,/^data:image\/png;base64,/); return Buffer.from(x.payload.image.split(',')[1],'base64');};
  const a=inspectPng(png('keyA')), b=inspectPng(png('keyB')), c=inspectPng(png('keyC'));
  assert.notDeepEqual(a,b); assert.deepEqual(a,c); assert.equal(last('wrong'),undefined); assert.equal(reads,1);
  const validTitles = ['2h00m','2h01m'];
  assert.ok(validTitles.some(time=>png('keyA').equals(renderPng(`5H\n67%\n${time}`))));
  assert.ok(validTitles.some(time=>png('keyB').equals(renderPng(`7D\n12%\n${time}`))));
  evt('keyDown','keyA','short'); evt('willDisappear','keyA','short'); evt('deleteAction','keyB','week'); await tick();
  assert.equal(reads,1); remote.close(); await once(client,'close');
});
