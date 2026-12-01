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
test('only newly appended prose is highlighted; native DOM, code and history stay intact',async()=>{
  const t=setup(markup)
  assert.equal(t.registry.size,0)
  const p=t.win.document.querySelector('p'), node=p.firstChild
  node.appendData('流光')
  t.win.document.querySelector('code').firstChild.appendData(';')
  await t.sync();t.advance(20)
  const ranges=[...t.registry.values()].flatMap(value=>[...value])
  assert.equal(ranges.map(range=>range.toString()).join(''),'流光')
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
