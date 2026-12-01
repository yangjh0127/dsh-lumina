import test from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {attachSmoothScroll} from '../src/scroll.js'
function setup(){
 const dom=new JSDOM('<div data-conversation-scroll style="overflow-y:auto"><div data-chat-flow><p>正文</p><pre style="overflow-y:auto">代码</pre></div></div>',{pretendToBeVisual:true})
 const w=dom.window,element=w.document.querySelector('[data-conversation-scroll]'),frames=new Map();let time=0,id=0
 Object.defineProperties(element,{clientHeight:{value:300},scrollHeight:{value:3000}});element.scrollTop=500
 w.requestAnimationFrame=fn=>{frames.set(++id,fn);return id};w.cancelAnimationFrame=id=>frames.delete(id)
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}})
 const controller=attachSmoothScroll(w.document,{now:()=>time})
 return {w,element,controller,frames,wheel(delta,extra={}){const e=new w.WheelEvent('wheel',{deltaY:delta,bubbles:true,cancelable:true,...extra});w.document.querySelector('p').dispatchEvent(e);return e},tick(t){time=t;const values=[...frames.values()];frames.clear();for(const fn of values)fn(t)},close(){controller.dispose();w.close()}}
}
test('coarse wheels ease toward the destination and eventually stop requesting frames',()=>{
 const t=setup();assert.equal(t.wheel(120).defaultPrevented,true);assert.equal(t.element.scrollTop,500)
 t.tick(16);assert.ok(t.element.scrollTop>500&&t.element.scrollTop<620)
 for(let time=32;time<2000;time+=16)t.tick(time)
 assert.equal(t.element.scrollTop,620);assert.equal(t.frames.size,0);t.close()
})
test('small touchpad deltas, zoom and horizontal gestures stay native',()=>{
 const t=setup();assert.equal(t.wheel(5).defaultPrevented,false);assert.equal(t.wheel(120,{ctrlKey:true}).defaultPrevented,false);assert.equal(t.wheel(60,{deltaX:100}).defaultPrevented,false);assert.equal(t.frames.size,0);t.close()
})
test('keyboard, disable, external anchor changes and dispose cancel inertia',()=>{
 for(const action of ['keyboard','disable','anchor','dispose']){
  const t=setup();t.wheel(120);t.tick(16)
  if(action==='keyboard')t.w.document.dispatchEvent(new t.w.KeyboardEvent('keydown',{key:'PageUp',bubbles:true}))
  if(action==='disable')t.controller.configure({smoothScroll:false})
  if(action==='anchor'){t.element.scrollTop=100;t.tick(32);assert.equal(t.element.scrollTop,100)}
  if(action==='dispose')t.controller.dispose()
  assert.equal(t.frames.size,0,action);t.close()
 }
})
test('nested code scrollers and scroll boundaries retain native wheel behavior',()=>{
 const t=setup(),pre=t.w.document.querySelector('pre');Object.defineProperties(pre,{clientHeight:{value:50},scrollHeight:{value:200}})
 const e=new t.w.WheelEvent('wheel',{deltaY:120,bubbles:true,cancelable:true});pre.dispatchEvent(e);assert.equal(e.defaultPrevented,false)
 t.element.scrollTop=0;assert.equal(t.wheel(-120).defaultPrevented,false);t.close()
})
test('integer-quantized browser positions reach the exact target without an idle frame loop',()=>{
 const t=setup();let top=500
 Object.defineProperty(t.element,'scrollTop',{get:()=>top,set:value=>{top=Math.round(value)},configurable:true})
 t.wheel(120)
 for(let time=8;time<2000;time+=8)t.tick(time)
 assert.equal(top,620);assert.equal(t.frames.size,0);t.close()
})
