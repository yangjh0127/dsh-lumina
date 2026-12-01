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
test('thinking stays live outside the response queue, including nested markup and later chunks',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="markdown" data-markdown-variant="compact"><p>实时思考</p><hr></div><div class="markdown"><p id="answer">ABCDE</p></div></div>';await t.sync()
 const thought=t.w.document.querySelector('[data-markdown-variant]'),answer=t.w.document.querySelector('#answer')
 assert.equal(thought.textContent,'实时思考');assert.equal(thought.querySelectorAll('[data-lumina-queued]').length,0);assert.equal(answer.textContent,'')
 thought.querySelector('p').firstChild.appendData('继续分析');await t.sync()
 assert.equal(thought.textContent,'实时思考继续分析');assert.equal(answer.textContent,'')
 t.tick(100);await t.sync();assert.equal(answer.textContent,'ABC');t.close()
})
test('collapsed reasoning summary is never buffered, including its own streaming root',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-variant="think"><button><span class="lcKema_summary" data-streaming="true"><span class="lcKema_summaryText">实时摘要</span></span></button></div>';await t.sync()
 const summary=t.w.document.querySelector('.lcKema_summaryText');assert.equal(summary.textContent,'实时摘要');summary.firstChild.appendData('继续分析');await t.sync();assert.equal(summary.textContent,'实时摘要继续分析');t.close()
})
test('only response Markdown is queued; tool calls, nested tool Markdown and status rows stay live',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="ztWv_q_callRow" data-chat-call-id="a"><div class="markdown"><p id="tool">工具完整输出</p><hr></div></div><section><p id="status">正在执行全部内容</p></section><div class="markdown"><p id="body">ABCDE</p></div></div>';await t.sync()
 const doc=t.w.document;assert.equal(doc.querySelector('#tool').textContent,'工具完整输出');assert.equal(doc.querySelector('#status').textContent,'正在执行全部内容');assert.equal(doc.querySelector('#body').textContent,'');assert.equal(doc.querySelector('[data-chat-call-id] [data-lumina-queued]'),null)
 doc.querySelector('#tool').firstChild.appendData('追加');await t.sync();assert.equal(doc.querySelector('#tool').textContent,'工具完整输出追加');t.tick(100);await t.sync();assert.equal(doc.querySelector('#body').textContent,'ABC');t.close()
})
test('command, context, error and process output remain live even when their renderer uses Markdown',async()=>{
 const t=setup(),kinds=['command','manual-compaction','context','compaction','turn-error','turn-max-tokens','unknown'];t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true">'+kinds.map(kind=>`<section data-chat-flow-kind="${kind}"><div class="markdown"><p>${kind}</p></div></section>`).join('')+'<div data-tool="custom"><div class="markdown">custom tool</div></div><button data-process-activity="tools">执行工具</button><div class="markdown"><p id="answer-only">ABCDE</p></div></div>';await t.sync()
 for(const kind of kinds)assert.equal(t.w.document.querySelector(`[data-chat-flow-kind="${kind}"]`).textContent,kind)
 assert.equal(t.w.document.querySelector('[data-tool]').textContent,'custom tool');assert.equal(t.w.document.querySelector('[data-process-activity]').textContent,'执行工具');assert.equal(t.w.document.querySelector('#answer-only').textContent,'');t.close()
})
test('code wrappers and toolbars wait for code, and toolbar labels never consume the text queue',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="markdown"><p>ABCDE</p><div class="md-code-block" style="border:1px solid;background:black"><div data-code-block-banner><span data-text-interaction-exclude>javascript</span><button>复制</button></div><div data-code-block-content><pre><code>XYZ</code></pre></div></div></div></div>';await t.sync()
 const doc=t.w.document,block=doc.querySelector('.md-code-block');assert.equal(t.w.getComputedStyle(block).display,'none');assert.equal(block.querySelector('button').textContent,'复制')
 t.tick(100);await t.sync();assert.equal(t.w.getComputedStyle(block).display,'none');t.tick(200);await t.sync();assert.notEqual(t.w.getComputedStyle(block).display,'none');assert.equal(block.querySelector('code').textContent,'X');assert.equal(block.querySelector('[data-text-interaction-exclude]').textContent,'javascript');t.close()
})
test('all future Markdown structures and atomic visuals stay hidden until their position',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="markdown"><p>ABCDE</p><div id="image-seat"><img alt="image" src="data:,"></div><span class="katex"><math><mi>x</mi></math><span aria-hidden="true">x²</span></span><div id="table-seat" style="border:1px solid"><table><tr><td>表</td></tr></table></div><h2>标题</h2><blockquote>引用</blockquote><ul><li><input type="checkbox" disabled checked>任务</li></ul><p><a href="#">链接</a>和<code>行内代码</code></p><hr></div></div>';await t.sync()
 const doc=t.w.document;for(const selector of ['#image-seat','.katex','#table-seat','h2','blockquote','ul','li','a','code','hr'])assert.equal(t.w.getComputedStyle(doc.querySelector(selector)).display,'none',selector)
 assert.equal(doc.querySelector('.katex').textContent,'xx²');t.tick(100);await t.sync();assert.equal(t.w.getComputedStyle(doc.querySelector('img')).display,'none')
 t.tick(200);await t.sync();assert.notEqual(t.w.getComputedStyle(doc.querySelector('img')).display,'none');assert.equal(t.w.getComputedStyle(doc.querySelector('.katex')).display,'none');t.tick(234);await t.sync();assert.notEqual(t.w.getComputedStyle(doc.querySelector('.katex')).display,'none');assert.equal(doc.querySelector('.katex').textContent,'xx²')
 t.buffer.dispose();assert.equal(doc.querySelectorAll('[data-lumina-queued],[data-lumina-cell-queued]').length,0);assert.equal(doc.querySelector('input').checked,true);t.w.close()
})
test('nested streaming roots have a single queue owner and preserve received text',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div data-streaming="true"><div class="markdown"><p>ABCDE</p></div></div></div>';await t.sync();t.tick(100);await t.sync();assert.equal(t.w.document.querySelector('p').textContent,'ABC');t.buffer.dispose();assert.equal(t.w.document.querySelector('p').textContent,'ABCDE');t.w.close()
})
test('a just-drained response retains its effects when the model ends instead of abruptly switching to native text',async()=>{
 const t=setup();t.w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="markdown"><p>ABC</p></div></div>';await t.sync();t.tick(100);await t.sync();const root=t.w.document.querySelector('[data-streaming]');assert.equal(root.textContent,'ABC');root.removeAttribute('data-streaming');await t.sync();assert.ok(root.hasAttribute('data-lumina-buffering'));t.close()
})
