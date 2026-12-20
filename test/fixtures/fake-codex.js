'use strict';
const readline = require('node:readline');
const assert = require('node:assert/strict');
const mode = process.argv[2] || 'good';
let stage = 0;
const output = m => process.stdout.write(JSON.stringify(m) + '\n');
readline.createInterface({input: process.stdin, crlfDelay: Infinity}).on('line', line => {
  const m = JSON.parse(line);
  if (mode === 'hang') return;
  if (mode === 'exit') process.exit(9);
  if (mode === 'invalid') return process.stdout.write('broken JSON\n');
  if (mode === 'oversize') return process.stdout.write('x'.repeat(1024 * 1024 + 16));
  if (stage === 0) {
    assert.equal(m.method, 'initialize'); assert.equal(m.id, 1);
    assert.ok(m.params.clientInfo.name);
    stage++;
    output({method:'account/updated',params:{info:'фикстура'}});
    const data = Buffer.from(JSON.stringify({id:m.id,result:{userAgent:'test‑mock'}}) + '\n');
    process.stdout.write(data.subarray(0, data.length - 4));
    return setTimeout(() => process.stdout.write(data.subarray(data.length-4)),12);
  }
  if (stage === 1) {
    assert.equal(m.method,'initialized'); assert.equal(m.id, undefined);
    stage++;
    return;
  }
  if (m.method === 'account/read') {
    assert.equal(m.params.refreshToken,false);
    if (mode === 'login') return output({id:m.id,result:{account:null,requiresOpenaiAuth:true}});
    return output({id:m.id,result:{account:{type:'chatgpt'},requiresOpenaiAuth:true}});
  }
  assert.equal(m.method,'account/rateLimits/read');
  if (mode === 'login') return output({id:m.id,error:{code:401,message:'fixture-only-sensitive'}});
  const resetsAt = Math.floor(Date.now()/1000) + 7230;
  output({id:m.id,result:{rateLimits:{limitId:'codex',primary:{windowDurationMins:10080,usedPercent:88,resetsAt},secondary:{windowDurationMins:300,usedPercent:33,resetsAt}}}});
});
