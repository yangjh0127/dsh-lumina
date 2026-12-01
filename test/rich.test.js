import test from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {attachRichGlow} from '../src/rich.js'

test('code, formula, thought, tool output and images receive effects without changing contents',async()=>{
 const dom=new JSDOM('<div data-chat-flow></div>',{pretendToBeVisual:true}),w=dom.window
 const calls=[],active=new Set()
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}})
 w.Element.prototype.animate=function(frames,options){const animation={cancel(){active.delete(animation)},onfinish:null};active.add(animation);calls.push({element:this,frames,options});return animation}
 const engine=attachRichGlow(w.document)
 const flow=w.document.querySelector('[data-chat-flow]')
 flow.innerHTML='<div class="markdown"><pre><code style="color:red">const x = 1</code></pre><span class="katex" aria-hidden="true">x²</span><img alt="图片" src="data:,"></div><div data-markdown-variant="compact">思考内容</div><section class="tool-result"><p>执行成功</p></section>'
 await Promise.resolve();await Promise.resolve()
 for(const selector of ['code','.katex','img','[data-markdown-variant]','.tool-result p'])assert.ok(calls.some(call=>call.element.matches(selector)),selector)
 assert.equal(flow.querySelector('code').textContent,'const x = 1')
 assert.equal(flow.querySelector('code').style.color,'red')
 const old=calls.length
 flow.querySelector('code').textContent='const x = 12'
 await Promise.resolve();await Promise.resolve()
 assert.equal(calls.length,old)
 engine.configure({enabled:false})
 assert.equal(active.size,0)
 engine.dispose();w.close()
})

test('history, user editing and unrelated settings do not replay',async()=>{
 const dom=new JSDOM('<div data-chat-flow><pre><code>历史代码</code></pre><textarea></textarea></div><aside>设置</aside>',{pretendToBeVisual:true}),w=dom.window
 const calls=[];w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}})
 w.Element.prototype.animate=function(){calls.push(this);return {cancel(){}}}
 const engine=attachRichGlow(w.document)
 assert.equal(calls.length,0)
 w.document.querySelector('aside').textContent='其它设置'
 w.document.querySelector('textarea').textContent='正在输入'
 await Promise.resolve();await Promise.resolve()
 assert.equal(calls.length,0)
 engine.dispose();w.close()
})
test('repeated pulses never accumulate the preceding animated drop shadow into their baseline',async()=>{
 const dom=new JSDOM('<div data-chat-flow><code style="filter:contrast(1.1)">x</code></div>',{pretendToBeVisual:true}),w=dom.window,frames=[]
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}})
 w.Element.prototype.animate=function(keyframes){const native=this.style.filter;this.style.filter=keyframes[0].filter;frames.push(keyframes);return {cancel:()=>{this.style.filter=native}}}
 const engine=attachRichGlow(w.document),code=w.document.querySelector('code')
 for(let i=0;i<4;i++){code.firstChild.appendData('x');await Promise.resolve();await Promise.resolve()}
 assert.equal((frames.at(-1)[0].filter.match(/drop-shadow/g)??[]).length,1)
 assert.ok(frames.at(-1)[0].filter.startsWith('contrast(1.1)'))
 engine.dispose();w.close()
})
test('tool call rows glow as semantic objects even with Markdown children and state-only updates',async()=>{
 const dom=new JSDOM('<div data-chat-flow></div>',{pretendToBeVisual:true}),w=dom.window,calls=[]
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}})
 w.Element.prototype.animate=function(frames){calls.push({element:this,frames});return {cancel(){}}}
 const engine=attachRichGlow(w.document);w.document.querySelector('[data-chat-flow]').innerHTML='<div class="ztWv_q_callRow" data-chat-call-id="call-a" data-state="running"><div class="markdown"><p>正在读取文件</p></div></div>'
 await Promise.resolve();await Promise.resolve();const row=w.document.querySelector('[data-chat-call-id]');assert.ok(calls.some(c=>c.element===row));assert.ok(calls.at(-1).frames[0].filter.includes('drop-shadow'))
 const count=calls.length;row.setAttribute('data-state','ok');await Promise.resolve();await Promise.resolve();assert.equal(calls.length,count);assert.equal(calls.at(-1).element,row);engine.dispose();w.close()
})
test('semantic command, context, error, custom tool and process status renderers all receive glow',async()=>{
 const dom=new JSDOM('<div data-chat-flow></div>',{pretendToBeVisual:true}),w=dom.window,calls=[]
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.Element.prototype.animate=function(){calls.push(this);return {cancel(){}}}
 const engine=attachRichGlow(w.document),kinds=['command','manual-compaction','context','compaction','turn-error','turn-max-tokens','unknown']
 w.document.querySelector('[data-chat-flow]').innerHTML=kinds.map(kind=>`<section data-chat-flow-kind="${kind}"><div class="markdown"><p>${kind}</p></div></section>`).join('')+'<div data-tool="custom"><div class="markdown">custom tool</div></div><button data-process-activity="tools">执行工具</button>'
 await Promise.resolve();await Promise.resolve();for(const kind of kinds)assert.ok(calls.includes(w.document.querySelector(`[data-chat-flow-kind="${kind}"]`)),kind)
 assert.ok(calls.includes(w.document.querySelector('[data-tool]')));const status=w.document.querySelector('[data-process-activity]');assert.ok(calls.includes(status));const before=calls.length;status.setAttribute('data-process-activity','thinking');await Promise.resolve();await Promise.resolve();assert.equal(calls.length,before);engine.dispose();w.close()
})
test('same-content Markdown reparses and stream lifecycle attributes never replay the whole sentence',async()=>{
 const dom=new JSDOM('<div data-chat-flow><div id="stream" data-streaming="true"><div class="markdown"><p>同一句话</p></div></div><div data-chat-call-id="a"><span>执行结果</span></div></div>',{pretendToBeVisual:true}),w=dom.window,calls=[]
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.Element.prototype.animate=function(){const animation={cancel(){},pause(){},play(){}};calls.push({element:this,animation});return animation}
 const engine=attachRichGlow(w.document),row=w.document.querySelector('[data-chat-call-id]');row.firstChild.textContent='新的执行结果';await Promise.resolve();await Promise.resolve();const before=calls.length
 row.innerHTML='<span>新的执行结果</span>';w.document.querySelector('#stream').removeAttribute('data-streaming');await Promise.resolve();await Promise.resolve();assert.equal(calls.length,before)
 assert.ok(!calls.some(c=>c.element.id==='stream'));engine.dispose();w.close()
})
test('rapid text deltas sustain the existing glow instead of restarting its brightness',async()=>{
 const dom=new JSDOM('<div data-chat-flow><code>原始代码</code></div>',{pretendToBeVisual:true}),w=dom.window,calls=[]
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.Element.prototype.animate=function(frames){const animation={pauses:0,cancel(){},pause(){this.pauses++},play(){}};calls.push({frames,animation});return animation}
 const engine=attachRichGlow(w.document),code=w.document.querySelector('code');code.firstChild.appendData('新增');await Promise.resolve();await Promise.resolve();const before=calls.length
 for(const text of ['一','二','三']){code.firstChild.appendData(text);await Promise.resolve();await Promise.resolve()}
 assert.equal(calls.length,before);assert.ok(calls.at(-1).animation.pauses>=3);engine.dispose();w.close()
})
test('equivalent code replacements and remounted tool call IDs do not replay their effects',async()=>{
 const dom=new JSDOM('<div data-chat-flow></div>',{pretendToBeVisual:true}),w=dom.window,calls=[]
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.Element.prototype.animate=function(){calls.push(this);return {cancel(){},pause(){},play(){}}}
 const engine=attachRichGlow(w.document),flow=w.document.querySelector('[data-chat-flow]');flow.innerHTML='<div class="markdown"><div class="md-code-block"><pre><code>固定代码</code></pre></div></div><div data-chat-call-id="stable">固定结果</div>';await Promise.resolve();await Promise.resolve();const count=calls.length
 flow.querySelector('pre').innerHTML='<code><span>固定代码</span></code>';flow.querySelector('[data-chat-call-id]').outerHTML='<div data-chat-call-id="stable">固定结果</div>';await Promise.resolve();await Promise.resolve();assert.equal(calls.length,count);engine.dispose();w.close()
})
test('a completed body code block never falls back to whole-block glow during late syntax highlighting',async()=>{
 const dom=new JSDOM('<div data-chat-flow></div>',{pretendToBeVisual:true}),w=dom.window,calls=[];w.CSS={highlights:new Map()};w.Highlight=class{}
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.Element.prototype.animate=function(){calls.push(this);return {cancel(){}}}
 const engine=attachRichGlow(w.document);w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true" id="stream"><div class="markdown"><div class="md-code-block"><pre><code>const same = 1</code></pre></div></div></div>';await Promise.resolve();await Promise.resolve();assert.equal(calls.length,0)
 w.document.querySelector('#stream').removeAttribute('data-streaming');w.document.querySelector('pre').innerHTML='<code><span style="color:red">const same = 1</span></code>';await Promise.resolve();await Promise.resolve();assert.equal(calls.length,0);engine.dispose();w.close()
})
