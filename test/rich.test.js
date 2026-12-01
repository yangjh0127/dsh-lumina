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
 assert.ok(calls.length>old)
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
