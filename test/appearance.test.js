'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {once} = require('node:events');
const {inflateSync} = require('node:zlib');
const base = path.join(__dirname,'..','com.hermes.codex.limits.sdPlugin');
const { normalizeAppearance, buildStyledImage } = require(path.join(base,'plugin/appearance'));
const { renderPng } = require(path.join(base,'plugin/lcd'));
const { createController } = require(path.join(base,'plugin/quota'));
const { connect } = require(path.join(base,'plugin/index'));
const { WebSocketServer } = require(path.join(base,'node_modules/ws'));
const designs = ['bar','bar-wide','ring','minimal'];
const fonts = ['pixel','rounded','mono'];
const defaults = {design:'bar',font:'pixel',background:'',textMode:'default',textColor:'#ffffff',headingColor:''};
const short = 'com.hermes.codex.limits.short';
const week = 'com.hermes.codex.limits.week';
const sample = {rateLimits:{limitId:'codex',primary:{windowDurationMins:300,usedPercent:33},secondary:{windowDurationMins:10080,usedPercent:88}}};
const nextTurn = () => new Promise(resolve=>setImmediate(resolve));
function pixels(png) {
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16),100);
  assert.equal(png.readUInt32BE(20),100);
  assert.equal(png.subarray(37,41).toString(),'IDAT');
  const out=inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
  assert.equal(out.length,30100);
  assert.equal(png.subarray(-8,-4).toString(),'IEND');
  return out;
}
const luminance = p => [0.2126,0.7152,0.0722].reduce((a,c,i)=>a+c*(p[i]<=10?p[i]/3294.6:((p[i]/255+0.055)/1.055)**2.4),0);
const contrast=(a,b)=>{ const x=luminance(a), y=luminance(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); };

test('original default LCD image and action IDs are preserved',()=>{
  assert.deepEqual(normalizeAppearance(null),defaults);
  assert.deepEqual(normalizeAppearance({design:'else',font:7,background:'url(file:///x)',textMode:[],textColor:'cyan',headingColor:'#abc'}),defaults);
  assert.deepEqual(normalizeAppearance({design:'bar-wide',font:'rounded',background:'#FFAA00',textMode:'custom',textColor:'#AB19EF',headingColor:'#21BBCC'}),{design:'bar-wide',font:'rounded',background:'#ffaa00',textMode:'custom',textColor:'#ab19ef',headingColor:'#21bbcc'});
  for(const [key,file] of [['5H','short'],['7D','week']]) {
    const old=fs.readFileSync(path.join(base,`static/${file}.png`));
    assert.deepEqual(pixels(renderPng(`${key}\n--\nWAIT`)),pixels(old));
  }
  const m=JSON.parse(fs.readFileSync(path.join(base,'manifest.json'),'utf8'));
  assert.deepEqual(m.Actions.map(x=>x.UUID),[short,week]);
  assert.equal(m.Version,'0.2.3');
  for(const a of m.Actions) assert.ok(fs.existsSync(path.join(base,a.PropertyInspectorPath)));
});
test('all twelve combinations render both windows; backgrounds and fonts are distinct',()=>{
  for(const title of ['5H\n67%\n2h15m','7D\n100%\n3d04h','7D\n--\nNO CLI']) {
    const pngs=new Set();
    for(const design of designs) for(const font of fonts) {
      const p=renderPng(title,{design,font,background:'#7f90a0'});
      assert.deepEqual(Array.from(pixels(p).subarray(1,4)),[127,144,160]);
      pngs.add(p.toString('base64'));
    }
    assert.equal(pngs.size,12);
  }
});

const pixelAt=(data,x,y)=>data.subarray(y*301+1+x*3,y*301+4+x*3);
const geometry=data=>{
  const mask=Buffer.alloc(10000), bg=pixelAt(data,0,0);
  for(let y=0;y<100;y++) for(let x=0;x<100;x++) mask[y*100+x]=Number(!pixelAt(data,x,y).equals(bg));
  return mask;
};
test('background changes preserve every pixel of each Bar layout, including progress position',()=>{
  const title='7D\n84%\n6D16H';
  for(const font of fonts) for(const [design,mid,bottom] of [['bar',0,1],['bar-wide',1,0]]) {
    const mask=geometry(pixels(renderPng(title,{design,font})));
    for(const background of ['#000000','#ffffff','#879799','#283e61']) {
      assert.deepEqual(geometry(pixels(renderPng(title,{design,font,background}))),mask,`${design} ${font} ${background}`);
    }
    assert.equal(mask[65*100+10],mid);
    assert.equal(mask[93*100+10],bottom);
  }
});

function colorsIn(data,from,to,left=23,right=77) {
  const colors=new Set(), bg=pixelAt(data,0,0);
  for(let y=from;y<to;y++) for(let x=left;x<right;x++) {
    const px=pixelAt(data,x,y);
    if(!px.equals(bg)) colors.add(px.toString('hex'));
  }
  return Array.from(colors);
}
test('5H and 7D use the chosen heading color without recoloring any other pixel',()=>{
  for(const design of designs) for(const [key,chosen] of [['5H','#28abce'],['7D','#e58253']]) {
    for(const textMode of ['default','limit','custom']) {
      const options={design,font:'rounded',textMode,textColor:'#ccaaee',background:'#000000'};
      const title=`${key}\n37%\n2H15M`;
      const prior=pixels(renderPng(title,options));
      const colored=pixels(renderPng(title,{...options,headingColor:chosen}));
      const [top,bottom]={bar:[9,23],'bar-wide':[6,20],ring:[3,17],minimal:[10,24]}[design];
      assert.deepEqual(colorsIn(colored,top,bottom),[chosen.slice(1)],`${design} ${key} ${textMode}`);
      assert.deepEqual(colored.subarray(0,top*301),prior.subarray(0,top*301));
      assert.deepEqual(colored.subarray(bottom*301),prior.subarray(bottom*301));
      assert.deepEqual(geometry(colored),geometry(prior));
      for (const headingColor of ['', '#12', 42]) {
        assert.deepEqual(pixels(renderPng(title,{...options,headingColor})),prior);
      }
    }
  }
});
const progressPixels = [['bar',0,93],['bar-wide',8,65],['ring',51,23]];
const quotaColors = [[100,'46d26e'],[60,'46d26e'],[59,'f5be3c'],[25,'f5be3c'],[24,'f05050'],[3,'f05050']];
for(const [design,x,y] of progressPixels) {
  test(`${design} progress follows the quota palette, not the text setting`,()=>{
    const render=(pct,options)=>pixels(renderPng(`7D\n${pct}\n6D16H`,{design,...options}));
    for(const background of ['','#000000','#ffffff','#879799']) {
      const fillColors=new Set();
      const zero=render('0%',{background});
      for(const [pct,target] of quotaColors) {
        const title=`${pct}%`;
        const classic=pixels(renderPng(`7D\n${title}\n6D16H`,{background}));
        const expected=pixelAt(classic,0,93);
        if(!background) assert.equal(expected.toString('hex'),target);
        assert.notDeepEqual(expected,pixelAt(zero,x,y),'filled segment must differ from the empty track');
        fillColors.add(expected.toString('hex'));
        for(const textMode of ['default','limit','custom']) {
          const actual=render(title,{background,textMode,textColor:'#e714ba'});
          assert.deepEqual(pixelAt(actual,x,y),expected,`${design} ${title} ${background} ${textMode}`);
        }
      }
      assert.equal(fillColors.size,3,'all three quota levels remain distinct');
      assert.deepEqual(pixelAt(render('--',{background}),x,y),pixelAt(zero,0,0),'no indicator when quota unknown');
    }
  });
}

test('Minimal uses a quota-colored percentage by default but has no bar and honors custom text',()=>{
  const render=(pct,options)=>pixels(renderPng(`7D\n${pct}\n6D16H`,{design:'minimal',...options}));
  for(const [pct,target] of [...quotaColors,[0,'f05050']]) {
    const value=`${pct}%`;
    for(const textMode of ['default','limit','custom']) {
      const image=render(value,{textMode,textColor:'#e714ba'});
      assert.deepEqual(colorsIn(image,30,58),[textMode==='custom'?'e714ba':target]);
      assert.deepEqual(colorsIn(image,58,70,0,100),[]);
    }
  }
  const unknown=render('--',{});
  assert.deepEqual(colorsIn(unknown,30,58),colorsIn(render('--',{textMode:'limit'}),30,58));
  assert.deepEqual(colorsIn(unknown,30,58),['ffffff']);
});

test('quota and exact custom text colors are independent of progress and neighboring text',()=>{
  for(const [design,spans,progress] of [
    ['bar',[[9,23],[35,63],[71,85]],[91,96]],
    ['bar-wide',[[6,20],[30,51],[78,92]],[62,70]],
  ]) {
    for(const [pct,target] of [[84,'46d26e'],[59,'f5be3c'],[25,'f5be3c'],[24,'f05050'],[0,'f05050']]) {
      const render=options=>pixels(renderPng(`7D\n${pct}%\n6D16H`,{design,...options}));
      const normal=render({}), limit=render({textMode:'limit'}), custom=render({textMode:'custom',textColor:'#e714ba'});
      assert.deepEqual(colorsIn(limit,...spans[1]),[target]);
      for(const i of [0,2]) assert.deepEqual(colorsIn(limit,...spans[i]),colorsIn(normal,...spans[i]));
      for(const band of spans) assert.deepEqual(colorsIn(custom,...band),['e714ba']);
      const rows=data=>data.subarray(progress[0]*301,progress[1]*301);
      assert.deepEqual(rows(limit),rows(normal));
      assert.deepEqual(rows(custom),rows(normal));
    }
  }
  const wide=pixels(renderPng('7D\n84%\n6D16H',{design:'bar-wide',background:'#000000'}));
  assert.deepEqual(colorsIn(wide,30,51),['ffffff']);
  assert.deepEqual(colorsIn(wide,6,20),['fbbf24']);
});
test('chosen text has at least 4.5:1 contrast on light, dark and midtone backgrounds',()=>{
  for(const bg of ['#ffffff','#000000','#777777','#797900','#4e9a44','#c2e0fa','#18394e']) {
    const data=buildStyledImage('5H\n100%\nBLOCKED',{design:'minimal',font:'rounded',background:bg});
    const background=data.subarray(0,3);
    for(const [top,bottom] of [[10,24],[30,58],[70,84]]) {
      let drawn=0;
      for(let y=top;y<bottom;y++) for(let x=0;x<100;x++) {
        const i=(y*100+x)*3, color=data.subarray(i,i+3);
        if(!color.equals(background)) { drawn++; assert.ok(contrast(color,background)>=4.5,`contrast on ${bg}`); }
      }
      assert.ok(drawn>20, 'each text band is painted');
    }
  }
});
test('all styled fonts paint every countdown and status character',()=>{
  for(const font of fonts) {
    const blank=buildStyledImage('5H\n67%\n',{design:'minimal',font});
    const shape=new Set();
    for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/%<-') {
      const actual=buildStyledImage(`5H\n67%\n${c}`,{design:'minimal',font});
      assert.notDeepEqual(actual,blank,`missing ${c} in ${font}`);
      shape.add(actual.subarray(70*100*3).toString('base64'));
    }
    assert.ok(shape.size > 35, `too many identical glyphs in ${font}`);
  }
});

test('automatic reads start at exactly 60s without a press, shared and idle when hidden',async()=>{
  let now=0, reads=0, timer=null;
  const c=createController({ now:()=>now, read:()=>{reads++;return sample;}, render:()=>{}, setIntervalFn:(f,ms)=>{assert.equal(ms,15000); assert.equal(timer,null); timer=f;return f;}, clearIntervalFn:x=>{assert.equal(x,timer);timer=null;} });
  c.appear('a','short');c.appear('b','week');await nextTurn();assert.equal(reads,1);
  now=59999;timer();await nextTurn();assert.equal(reads,1);
  now=60000;timer();timer();await nextTurn();assert.equal(reads,2);
  now=80000;await c.press('b');assert.equal(reads,3);
  now=119999;timer();await nextTurn();assert.equal(reads,3);
  now=120000;timer();await nextTurn();assert.equal(reads,4);
  c.disappear('a');c.disappear('b');assert.equal(timer,null);
  now=240000;c.tick();await nextTurn();assert.equal(reads,4);
  c.close();
});

test('V2 per-key appearance persists on reappear and repaints without another quota request', {timeout: 7500}, async t=>{
  const server=new WebSocketServer({host:'127.0.0.1',port:0}); await once(server,'listening');
  let reads=0;
  const messages=[];
  const accepted=once(server,'connection');
  const client=connect({port:server.address().port,uuid:'fixture',event:'registerPlugin'},{read:()=>{reads++;return sample;}});
  t.after(()=>{client.terminate();server.close();});
  const [ws]=await accepted;
  ws.on('message',buf=>messages.push(JSON.parse(buf.toString())));
  const wait=async f=>{for(let n=0;n<100;n++){if(f())return;await new Promise(r=>setTimeout(r,15));}assert.fail('expected event missing');};
  const send=(event,context,action,payload)=>ws.send(JSON.stringify({event,context,action,payload}));
  const shots=k=>messages.filter(x=>x.event==='setImage'&&x.context===k);
  const last=k=>Buffer.from(shots(k).at(-1).payload.image.split(',')[1],'base64');
  const ring={design:'ring',font:'mono',background:'#336699'}, minimal={design:'minimal',font:'rounded',background:'#ffeecc'};
  send('willAppear','a',short,{settings:ring});send('willAppear','b',week,{settings:{}});
  await wait(()=>shots('a').length>=2&&shots('b').length>=2);
  assert.deepEqual(last('a'),renderPng('5H\n67%\n--',ring));
  const baseline=last('b');
  send('didReceiveSettings','a',short,{settings:minimal});
  await wait(()=>shots('a').length===3);
  assert.deepEqual(last('a'),renderPng('5H\n67%\n--',minimal));
  send('sendToPlugin','a',short,{kind:'previewAppearance',appearance:ring});
  await wait(()=>shots('a').length===4);
  assert.deepEqual(last('a'),renderPng('5H\n67%\n--',ring));
  send('willAppear','a',short,{settings:minimal});
  await wait(()=>shots('a').length===5);
  assert.deepEqual(last('a'),renderPng('5H\n67%\n--',minimal));
  const custom={...minimal,textMode:'custom',textColor:'#aa6622'};
  send('didReceiveSettings','a',short,{settings:custom});
  await wait(()=>shots('a').length===6);
  assert.deepEqual(last('a'),renderPng('5H\n67%\n--',custom));
  const withHeading={...custom,headingColor:'#ab56c2'};
  send('didReceiveSettings','a',short,{settings:withHeading});
  await wait(()=>shots('a').length===7);
  assert.deepEqual(last('a'),renderPng('5H\n67%\n--',withHeading));
  assert.deepEqual(last('b'),baseline);
  send('sendToPlugin','a',short,{kind:'previewAppearance',appearance:{...withHeading,headingColor:'#AB56C2'}});
  await new Promise(r=>setTimeout(r,45));
  assert.equal(shots('a').length,7);
  send('sendToPlugin','a',short,{kind:'previewAppearance',appearance:{...custom,headingColor:''}});
  await wait(()=>shots('a').length===8);
  assert.deepEqual(last('a'),renderPng('5H\n67%\n--',custom));
  send('willDisappear','a',short,{});
  send('didReceiveSettings','a',short,{settings:ring});
  send('didReceiveSettings','b',short,{settings:ring});
  send('didReceiveSettings','b',week,{settings:[]});
  await new Promise(r=>setTimeout(r,45));
  assert.equal(shots('a').length,8);assert.deepEqual(last('b'),baseline);assert.equal(reads,1);
  ws.close();await once(client,'close');
});

test('property inspector opens only loopback, preserves unrelated settings and emits reset',()=>{
  const elements=Object.fromEntries(['options','design','font','background','hex','reset','status','text-mode','text-picker','text-hex','text-color-row','heading-picker','heading-hex','heading-reset'].map(id=>[id,{value:'',h:{},addEventListener(e,cb){this.h[e]=cb;}}]));
  const sockets=[];
  class WebSocket {
    constructor(url){this.url=url;this.readyState=0;this.h={};this.sent=[];sockets.push(this);}
    addEventListener(e,cb){this.h[e]=cb;}
    send(v){this.sent.push(JSON.parse(v));}
    close(){this.readyState=3;}
  }
  const window={};
  vm.runInNewContext(fs.readFileSync(path.join(base,'propertyInspector/inspector.js'),'utf8'),{window,WebSocket,document:{getElementById:id=>elements[id]}});
  assert.equal(window.connectSocket,window.connectElgatoStreamDeckSocket);
  const info={context:'key1',action:short,payload:{settings:{design:'ring',font:'mono',background:'#FRFRFR',unrelated:42}}};
  window.connectSocket('80/evil','pi','registerPropertyInspector','',JSON.stringify(info));assert.equal(sockets.length,0);
  window.connectSocket(9000,'pi','registerPropertyInspector','',JSON.stringify(info));
  assert.equal(sockets[0].url,'ws://127.0.0.1:9000');assert.equal(elements.options.disabled,true);
  sockets[0].readyState=1;sockets[0].h.open();assert.equal(elements.options.disabled,false);assert.equal(elements.design.value,'ring');assert.equal(elements.hex.value,'');
  assert.deepEqual(sockets[0].sent,[{event:'registerPropertyInspector',uuid:'pi'},{event:'getSettings',context:'pi'}]);
  elements.hex.value='#invalid'; elements.hex.h.change();assert.equal(sockets[0].sent.length,2);
  elements.hex.value='#AABBCC';elements.hex.h.change();
  const app={...defaults,design:'ring',font:'mono',background:'#aabbcc'};
  assert.deepEqual(sockets[0].sent[2],{event:'setSettings',context:'pi',payload:{...app,unrelated:42}});
  assert.deepEqual(sockets[0].sent[3],{event:'sendToPlugin',action:short,context:'key1',payload:{kind:'previewAppearance',appearance:app}});
  const change=(id,value)=>{elements[id].value=value;elements[id].h.change();};
  const saved=()=>sockets[0].sent.filter(e=>e.event==='setSettings').at(-1).payload;
  assert.equal(elements['text-color-row'].hidden,true);
  change('text-mode','custom');assert.equal(elements['text-color-row'].hidden,false);
  change('text-hex','#AbCdEf');assert.equal(elements['text-picker'].value,'#abcdef');
  const count=sockets[0].sent.length;
  change('text-hex','not-hex');assert.equal(sockets[0].sent.length,count);
  change('text-mode','limit');assert.equal(elements['text-color-row'].hidden,true);
  assert.equal(saved().textColor,'#abcdef');
  change('design','bar-wide');change('text-mode','custom');
  elements.reset.h.click();
  assert.deepEqual(saved(),{...app,design:'bar-wide',background:'',textMode:'custom',textColor:'#abcdef',unrelated:42});
  change('background','#123456');assert.deepEqual(saved(),{...app,design:'bar-wide',background:'#123456',textMode:'custom',textColor:'#abcdef',unrelated:42});
  const beforeHeading={...saved()};
  change('heading-hex','#1188CC');
  assert.deepEqual(saved(),{...beforeHeading,headingColor:'#1188cc'});
  assert.equal(elements['heading-picker'].value,'#1188cc');
  assert.equal(sockets[0].sent.at(-1).payload.appearance.headingColor,'#1188cc');
  const afterHeading=sockets[0].sent.length;
  change('heading-hex','not-hex');assert.equal(sockets[0].sent.length,afterHeading);
  change('heading-picker','#abc829');assert.equal(elements['heading-hex'].value,'#abc829');
  elements['heading-reset'].h.click();assert.deepEqual(saved(),beforeHeading);
  sockets[0].h.message({data:JSON.stringify({event:'didReceiveSettings',context:'another',payload:{settings:{design:'bar'}}})});
  assert.equal(elements.design.value,'bar-wide');
  sockets[0].h.close();assert.equal(elements.options.disabled,true);
});
