import test from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {attachLumina} from '../src/engine.js'

function setup(html='',options={}) {
  const dom=new JSDOM(`<body>${html}</body>`,{pretendToBeVisual:true,url:'http://localhost/'})
  const win=dom.window, frames=new Map(), registry=new Map()
  let next=0,time=0
  win.requestAnimationFrame=fn=>{frames.set(++next,fn);return next}
  win.cancelAnimationFrame=id=>frames.delete(id)
  win.CSS={highlights:registry,supports:()=>true}
  win.Highlight=class extends Set { constructor(...ranges){super(ranges)} }
  win.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}})
  const engine=attachLumina(win.document,{now:()=>time,...options})
  return {dom,win,engine,registry,frames,advance(t){time=t;const work=[...frames.values()];frames.clear();for(const fn of work)fn(t)},async sync(){await Promise.resolve();await Promise.resolve()},close(){engine.dispose();win.close()}}
}
const markup='<div data-streaming="true"><div class="markdown"><p>原文</p><pre><code>const secret = 1</code></pre></div><div data-markdown-variant="compact">思考</div></div>'
// Replaying mount/history and touching code would be visible integration regressions.
test('only appended prose and code are highlighted; native DOM and history stay intact',async()=>{
  const t=setup(markup)
  assert.equal(t.registry.size,0)
  const p=t.win.document.querySelector('p'), node=p.firstChild
  node.appendData('流光')
  t.win.document.querySelector('code').firstChild.appendData(';')
  await t.sync();t.advance(20)
  const ranges=[...t.registry.values()].flatMap(value=>[...value])
  assert.equal(ranges.map(range=>range.toString()).join(''),'流光;')
  assert.equal(p.firstChild,node)
  assert.equal(p.childNodes.length,1)
  assert.equal(t.win.document.querySelector('code').textContent,'const secret = 1;')
  t.advance(1500)
  assert.equal(t.registry.size,0)
  assert.equal(t.frames.size,0)
  t.close()
})
// Markdown reparsing replaces text nodes; stale ranges must be rebound, not replayed.
test('Markdown DOM replacement keeps animation on the correct appended text',async()=>{
  const t=setup(markup),p=t.win.document.querySelector('p')
  p.innerHTML='<strong>原文</strong>新字'
  await t.sync();t.advance(20)
  assert.equal([...t.registry.values()].flatMap(x=>[...x]).map(x=>x.toString()).join(''),'新字')
  assert.equal(p.querySelector('strong').textContent,'原文')
  t.close()
})
// Stopping cannot leave invisible queued characters behind.
test('stream completion, disable and disposal immediately reveal all and release frames',async()=>{
  for(const action of ['stop','disable','dispose']){
    const t=setup(markup),p=t.win.document.querySelector('p')
    p.firstChild.appendData('新字');await t.sync();t.advance(10)
    assert.ok(t.registry.size>0)
    if(action==='stop')t.win.document.querySelector('[data-streaming]').removeAttribute('data-streaming')
    if(action==='disable')t.engine.configure({enabled:false})
    if(action==='dispose')t.engine.dispose()
    await t.sync()
    assert.equal(t.registry.size,0,action)
    assert.equal(t.frames.size,0,action)
    assert.equal(p.textContent,'原文新字')
    t.close()
  }
})
test('selection immediately releases animation, preserving the selected text',async()=>{
  const t=setup(markup),node=t.win.document.querySelector('p').firstChild
  node.appendData('新字');await t.sync();t.advance(10)
  const range=t.win.document.createRange();range.selectNodeContents(node)
  const selection=t.win.getSelection();selection.removeAllRanges();selection.addRange(range)
  t.win.document.dispatchEvent(new t.win.Event('selectionchange'))
  assert.equal(t.registry.size,0)
  assert.equal(selection.toString(),'原文新字')
  t.close()
})
test('unsupported browsers preserve ordinary output without scheduling animation',async()=>{
  const dom=new JSDOM(`<body>${markup}</body>`,{pretendToBeVisual:true})
  const engine=attachLumina(dom.window.document)
  assert.equal(engine.supported,false)
  dom.window.document.querySelector('p').firstChild.appendData('仍然可读')
  assert.equal(dom.window.document.querySelector('p').textContent,'原文仍然可读')
  engine.dispose();dom.window.close()
})
test('styled inline fragments remain separate runs and retain their own text boundaries',async()=>{
  const t=setup('<div data-streaming="true"><div class="markdown"><p></p></div></div>')
  const p=t.win.document.querySelector('p')
  p.innerHTML='<strong>of</strong>fice'
  await t.sync();t.advance(10)
  const ranges=[...t.registry.values()].flatMap(x=>[...x])
  assert.ok(ranges.length>=2)
  assert.ok(ranges.every(range=>range.startContainer===range.endContainer))
  assert.equal(ranges.map(x=>x.toString()).join(''),'office')
  t.close()
})
test('preview-local layers are removed on stop, repeated replay and disposal',async()=>{
  const t=setup('<div data-lumina-preview data-streaming="true"><div class="markdown"><p></p></div></div>')
  const root=t.win.document.querySelector('[data-lumina-preview]')
  for(let i=0;i<3;i++){
    assert.equal(root.querySelectorAll('[data-lumina-local]').length,1)
    root.querySelector('p').append('预览');await t.sync();t.advance(10+i)
    assert.ok(root.querySelector('[data-lumina-glyph]'))
    root.removeAttribute('data-streaming');await t.sync()
    assert.equal(root.querySelectorAll('[data-lumina-local]').length,0)
    root.setAttribute('data-streaming','true');await t.sync()
  }
  t.engine.dispose()
  assert.equal(t.win.document.querySelectorAll('[data-lumina-layer]').length,0)
  t.close()
})
test('stable animation frames reuse text ranges instead of allocating them every frame',async()=>{
 const t=setup(markup);let allocations=0
 const create=t.win.document.createRange.bind(t.win.document);t.win.document.createRange=()=>{allocations++;return create()}
 t.win.document.querySelector('p').firstChild.appendData('流光');await t.sync()
 for(let time=16;time<=160;time+=16)t.advance(time)
 assert.ok(allocations<=2,'expected 2 cached glyph ranges, allocated '+allocations)
 t.close()
})
test('cached geometry refreshes on scroll and while native layout animations are moving',async()=>{
 const t=setup(markup);let left=10,measurements=0
 t.win.Range.prototype.getBoundingClientRect=()=>{measurements++;return {left,top:20,right:left+20,bottom:40,width:20,height:20}}
 t.win.document.querySelector('p').firstChild.appendData('新');await t.sync();t.advance(16)
 const glyph=t.win.document.querySelector('[data-lumina-glyph]');assert.equal(glyph.style.left,'10px')
 const initial=measurements;t.advance(32);assert.equal(measurements,initial)
 left=30;t.win.document.dispatchEvent(new t.win.Event('scroll'));t.advance(48);assert.equal(glyph.style.left,'30px')
 t.win.document.getAnimations=()=>[{playState:'running',effect:{getKeyframes:()=>[{transform:'translateX(10px)'}]}}]
 left=50;t.advance(64);assert.equal(glyph.style.left,'50px')
 t.close()
})
test('new thinking text gets per-glyph transitions while its native content remains live',async()=>{
 const t=setup('<div data-streaming="true"><div data-markdown-variant="compact">思考</div></div>')
 const thought=t.win.document.querySelector('[data-markdown-variant]');thought.firstChild.appendData('继续分析');await t.sync();t.advance(20)
 assert.equal(thought.textContent,'思考继续分析')
 assert.equal([...t.registry.values()].flatMap(x=>[...x]).map(x=>x.toString()).join(''),'继续分析');t.close()
})
test('collapsed reasoning summary inside a disclosure button receives independent glyph glow',async()=>{
 const t=setup('<div data-chat-flow><div data-variant="think"><button><span class="lcKema_summary" data-streaming="true"><span class="lcKema_summaryText">摘要</span></span></button></div></div>')
 const summary=t.win.document.querySelector('.lcKema_summaryText');summary.firstChild.appendData('继续分析');await t.sync();t.advance(20)
 assert.equal([...t.registry.values()].flatMap(x=>[...x]).map(x=>x.toString()).join(''),'继续分析');t.close()
})

test('collapsed summary glows when DSH switches to a different paragraph',async()=>{
 const t=setup('<div data-variant="think"><span class="lcKema_summary" data-streaming="true"><span>上一段摘要</span></span></div>')
 t.win.document.querySelector('.lcKema_summary span').textContent='下一段分析';await t.sync();t.advance(20)
 assert.equal([...t.registry.values()].flatMap(x=>[...x]).map(x=>x.toString()).join(''),'下一段分析');t.close()
})
test('nested streaming roots never paint the same text twice',async()=>{
 const t=setup('<div data-streaming="true" id="outer"></div>')
 t.win.document.querySelector('#outer').innerHTML='<div data-streaming="true"><div class="markdown"><p>新增</p></div></div>';await t.sync();t.advance(20)
 assert.equal([...t.registry.values()].flatMap(x=>[...x]).map(x=>x.toString()).join(''),'新增');t.close()
})
test('queued wrappers and code toolbar labels never interrupt prose animation',async()=>{
 const t=setup('<div data-streaming="true"><div class="markdown"><p></p><div data-lumina-queued><div data-code-block-banner>javascript</div></div></div></div>');t.win.document.querySelector('p').append('新增正文');await t.sync();t.advance(20)
 assert.equal([...t.registry.values()].flatMap(x=>[...x]).map(x=>x.toString()).join(''),'新增正文');t.close()
})
test('inline Markdown reparses preserve the current reveal progress and styled ranges',async()=>{
 const t=setup('<div data-streaming="true"><div class="markdown"><p></p></div></div>');t.win.Range.prototype.getBoundingClientRect=()=>({left:10,top:20,right:70,bottom:40,width:60,height:20})
 const p=t.win.document.querySelector('p');p.append('office');await t.sync();t.advance(100);const before=Number(t.win.document.querySelector('[data-lumina-glyph]').style.opacity)
 p.innerHTML='<strong>of</strong>fice';await t.sync();t.advance(120)
 const ranges=[...t.registry.values()].flatMap(x=>[...x]);assert.equal(ranges.map(x=>x.toString()).join(''),'office');assert.ok(ranges.every(range=>range.startContainer===range.endContainer))
 const glyphs=[...t.win.document.querySelectorAll('[data-lumina-glyph]')];assert.ok(glyphs.length>=2);assert.ok(glyphs.every(span=>Number(span.style.opacity)>=before));t.close()
})
test('a streaming Latin word updates the existing overlay rather than changing its color identity',async()=>{
 const t=setup('<div data-streaming="true"><div class="markdown"><p></p></div></div>');t.win.Range.prototype.getBoundingClientRect=()=>({left:10,top:20,right:70,bottom:40,width:60,height:20})
 const p=t.win.document.querySelector('p');p.append('off');await t.sync();t.advance(50);const glyph=t.win.document.querySelector('[data-lumina-glyph]');p.firstChild.appendData('ice');await t.sync();t.advance(70)
 assert.equal(t.win.document.querySelector('[data-lumina-glyph]'),glyph);assert.equal(glyph.textContent,'office');t.close()
})
test('overlay typography matches native weight and synthesis and releases completed compositing',async()=>{
 const t=setup('<div data-streaming="true"><div class="markdown"><p style="font-weight:400;font-synthesis:none;font-optical-sizing:none;text-rendering:geometricPrecision"></p></div></div>');t.win.Range.prototype.getBoundingClientRect=()=>({left:10,top:20,right:70,bottom:40,width:60,height:20})
 const p=t.win.document.querySelector('p');p.innerHTML='<strong style="font-weight:700;font-synthesis:none;font-optical-sizing:none;text-rendering:geometricPrecision">bold</strong>normal';await t.sync();t.advance(100)
 const spans=[...t.win.document.querySelectorAll('[data-lumina-glyph]')];for(const span of spans){assert.equal(span.style.fontWeight,span.textContent==='bold'?'700':'400');assert.equal(span.style.fontSynthesis,'none');assert.equal(span.style.fontOpticalSizing,'none');assert.equal(span.style.textRendering,'geometricPrecision')}
 t.advance(550);const resting=[...t.win.document.querySelectorAll('[data-lumina-glyph]')].filter(e=>e.style.opacity==='1');assert.ok(resting.length>0);for(const span of resting){assert.equal(span.style.filter,'none');assert.equal(span.style.transform,'none');assert.equal(span.style.willChange,'auto')};t.close()
})
test('wrapped words never fall back to flashing their entire paragraph',async()=>{
 let pulses=0;const t=setup('<div data-streaming="true"><div class="markdown"><p></p></div></div>',{onNativeFallback:()=>pulses++})
 t.win.Range.prototype.getClientRects=function(){return this.toString().length>8?[{left:10,top:20,right:70,bottom:40,width:60,height:20},{left:10,top:45,right:70,bottom:65,width:60,height:20}]:[{left:10,top:20,right:20,bottom:40,width:10,height:20}]}
 t.win.document.querySelector('p').append('averylongwrappedword');await t.sync();t.advance(100)
 assert.equal(pulses,0);assert.equal([...t.registry.values()].flatMap(x=>[...x]).map(x=>x.toString()).join(''),'averylongwrappedword');t.close()
})
test('streaming body code lights only new characters, including after a long network pause',async()=>{
 const t=setup('<div data-streaming="true"><div class="markdown"><p>原文</p><div class="md-code-block"><pre><code>const old = 1;</code></pre></div></div></div>');const code=t.win.document.querySelector('code');code.firstChild.appendData('新增');await t.sync();t.advance(100)
 assert.equal([...t.registry.values()].flatMap(x=>[...x]).map(x=>x.toString()).join(''),'新增');t.advance(1600);code.firstChild.appendData('尾部');await t.sync();t.advance(1620)
 assert.equal([...t.registry.values()].flatMap(x=>[...x]).map(x=>x.toString()).join(''),'尾部');t.close()
})
test('equivalent syntax highlighter replacements retain code timing instead of replaying old code',async()=>{
 const t=setup('<div data-streaming="true"><div class="markdown"><div class="md-code-block"><pre><code></code></pre></div></div></div>');t.win.Range.prototype.getBoundingClientRect=()=>({left:10,top:20,right:80,bottom:40,width:70,height:20})
 const pre=t.win.document.querySelector('pre');pre.querySelector('code').append('office');await t.sync();t.advance(120);const before=Number(t.win.document.querySelector('[data-lumina-glyph]').style.opacity)
 pre.innerHTML='<code><span style="color:red">of</span>fice</code>';await t.sync();t.advance(140);const spans=[...t.win.document.querySelectorAll('[data-lumina-glyph]')];assert.ok(spans.length>0);assert.ok(spans.every(e=>Number(e.style.opacity)>=before));t.advance(1700)
 pre.innerHTML='<code><span style="color:blue">office</span></code>';await t.sync();t.advance(1720);assert.equal(t.registry.size,0);t.close()
})
test('multiple code panes in one body wrapper retain independent effect ownership',async()=>{
 const t=setup('<div data-streaming="true"><div class="markdown"><div class="md-code-block"><pre><code id="left">左</code></pre><pre><code id="right">右</code></pre></div></div></div>');t.win.document.querySelector('#left').firstChild.appendData('新');t.win.document.querySelector('#right').firstChild.appendData('增');await t.sync();t.advance(30)
 assert.equal([...t.registry.values()].flatMap(x=>[...x]).map(x=>x.toString()).sort().join(''),'增新');t.close()
})
