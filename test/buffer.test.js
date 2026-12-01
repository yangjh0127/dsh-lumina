import test from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {attachOutputBuffer} from '../src/buffer.js'
function setup(){
 const dom=new JSDOM('<div data-chat-flow></div>',{pretendToBeVisual:true}),w=dom.window,frames=new Map();let time=0,id=0
 w.requestAnimationFrame=fn=>{frames.set(++id,fn);return id};w.cancelAnimationFrame=id=>frames.delete(id)
 const buffer=attachOutputBuffer(w.document,{now:()=>time,settings:{speed:30,punctuationPause:0}})
 return {w,buffer,frames,async sync(){await Promise.resolve();await Promise.resolve()},tick(t){time=t;const work=[...frames.values()];frames.clear();for(const f of work)f(t)},close(){buffer.dispose();w.close()}}
}
test('a fast response is buffered and revealed at the configured rate after the model finishes',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="markdown"><p>一二三四五六七八九十</p></div></div>'
 await t.sync();const root=t.w.document.querySelector('[data-streaming]'),p=root.querySelector('p')
 assert.equal(p.textContent,'')
 t.tick(100);await t.sync();assert.equal(p.textContent,'一二三')
 root.removeAttribute('data-streaming');await t.sync()
 assert.equal(p.textContent,'一二三');assert.ok(root.hasAttribute('data-lumina-buffering'))
 t.tick(200);await t.sync();assert.equal(p.textContent,'一二三四五六')
 t.tick(300);t.tick(400);await t.sync();assert.equal(p.textContent,'一二三四五六七八九十')
 t.close()
})
test('flushing or disabling immediately restores full text without corrupting code or node identity',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="markdown"><pre><code>const answer = 42;</code></pre></div></div>'
 await t.sync();const code=t.w.document.querySelector('code'),node=code.firstChild
 t.tick(100);await t.sync();assert.ok(code.textContent.length<18)
 t.buffer.flush();await t.sync();assert.equal(code.textContent,'const answer = 42;');assert.equal(code.firstChild,node)
 t.buffer.configure({bufferedOutput:false});assert.equal(code.textContent,'const answer = 42;')
 t.close()
})
test('replaced Markdown nodes retain visible progress and disposal restores the complete response',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="markdown"><p>一二三四五六</p></div></div>';await t.sync()
 t.tick(100);await t.sync();const p=t.w.document.querySelector('p');assert.equal(p.textContent,'一二三')
 p.innerHTML='<strong>一二三四</strong>五六七八';await t.sync();assert.equal(p.textContent,'一二三')
 t.buffer.dispose();assert.equal(p.textContent,'一二三四五六七八');assert.ok(p.querySelector('strong'))
 t.close()
})
test('native incremental writers retain the undisplayed suffix across appendData and data += chunks',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="markdown"><p>ABCDE</p></div></div>';await t.sync()
 const node=t.w.document.querySelector('p').firstChild
 t.tick(34);await t.sync()
 node.appendData('F');node.appendData('G');await t.sync()
 node.data+='H';await t.sync()
 node.nodeValue+='I';await t.sync()
 t.buffer.flush();await t.sync()
 assert.equal(t.w.document.querySelector('p').textContent,'ABCDEFGHI')
 t.buffer.dispose();assert.equal(Object.hasOwn(node,'data'),false);assert.equal(Object.hasOwn(node,'appendData'),false)
 t.close()
})
test('horizontal rules, future table rows and cell borders wait for their place in the output sequence',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="markdown"><p>ABCDE</p><hr><table><thead><tr><th>甲乙</th><th>丙丁</th></tr></thead><tbody><tr><td>戊己</td><td>庚辛</td></tr></tbody></table></div></div>';await t.sync()
 const doc=t.w.document,hr=doc.querySelector('hr'),table=doc.querySelector('table'),row=doc.querySelector('tbody tr'),cells=doc.querySelectorAll('th')
 assert.equal(t.w.getComputedStyle(hr).display,'none');assert.equal(t.w.getComputedStyle(table).display,'none')
 t.tick(100);await t.sync();assert.equal(doc.querySelector('p').textContent,'ABC');assert.equal(t.w.getComputedStyle(hr).display,'none')
 t.tick(200);await t.sync();assert.notEqual(t.w.getComputedStyle(hr).display,'none');assert.equal(t.w.getComputedStyle(table).display,'none')
 t.tick(234);await t.sync();assert.notEqual(t.w.getComputedStyle(table).display,'none');assert.equal(t.w.getComputedStyle(row).display,'none');assert.equal(t.w.getComputedStyle(cells[1]).visibility,'hidden')
 t.tick(334);t.tick(434);t.tick(534);await t.sync()
 assert.equal(doc.querySelectorAll('[data-lumina-queued],[data-lumina-cell-queued]').length,0)
 assert.equal(doc.querySelector('tbody').textContent,'戊己庚辛');t.close()
})
test('a source correction never leaves half a surrogate pair visible',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="markdown"><p>😀abc</p></div></div>';await t.sync();t.tick(34);await t.sync()
 const node=t.w.document.querySelector('p').firstChild;node.nodeValue='😁abc';await t.sync()
 assert.ok(['','😁'].includes(t.w.document.querySelector('p').textContent))
 t.close()
})
