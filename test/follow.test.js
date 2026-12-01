import test from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {attachSmoothFollow} from '../src/follow.js'
function setup(){
 const dom=new JSDOM('<div data-conversation-scroll style="overflow-y:auto"><div data-chat-following-tail><div data-chat-flow><div data-streaming="true">输出中</div></div></div></div>',{pretendToBeVisual:true}),w=dom.window
 const scroller=w.document.querySelector('[data-conversation-scroll]'),flow=w.document.querySelector('[data-chat-flow]'),frames=new Map();let time=0,id=0
 Object.defineProperties(scroller,{clientHeight:{value:300,configurable:true},scrollHeight:{value:1000,configurable:true}});scroller.scrollTop=600
 let proto=scroller,descriptor;while(proto&&!descriptor){descriptor=Object.getOwnPropertyDescriptor(proto,'scrollTop');proto=Object.getPrototypeOf(proto)}
 const physical=()=>descriptor.get.call(scroller),physicalSet=top=>descriptor.set.call(scroller,top)
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}})
 w.requestAnimationFrame=fn=>{frames.set(++id,fn);return id};w.cancelAnimationFrame=id=>frames.delete(id)
 const engine=attachSmoothFollow(w.document,{now:()=>time})
 return {w,scroller,flow,frames,engine,physical,physicalSet,clock(t){time=t},tick(t){time=t;const work=[...frames.values()];frames.clear();for(const f of work)f(t)},scroll(top){scroller.scrollTop=top;scroller.dispatchEvent(new w.Event('scroll'))},close(){engine.dispose();w.close()}}
}
test('native tail retains its logical target while actual viewport moves through intermediate positions',()=>{
 const t=setup();Object.defineProperty(t.scroller,'scrollHeight',{value:940,configurable:true});t.scroll(640)
 assert.equal(t.scroller.scrollTop,640);assert.equal(t.physical(),600)
 t.tick(16);assert.ok(t.physical()>600&&t.physical()<640)
 Object.defineProperty(t.scroller,'scrollHeight',{value:960,configurable:true});t.scroll(660);assert.equal(t.scroller.scrollTop,660)
 for(let time=32;time<1500;time+=16)t.tick(time)
 assert.equal(t.physical(),660);assert.equal(t.frames.size,0)
 t.close()
})
test('upward reading locks native follow until an explicit reader reaches the exact bottom',()=>{
 const t=setup();t.flow.dispatchEvent(new t.w.WheelEvent('wheel',{deltaY:-100,bubbles:true}))
 t.engine.readerWrite(t.scroller,()=>{t.scroller.scrollTop=500});t.scroller.dispatchEvent(new t.w.Event('scroll'))
 t.scroll(700);assert.equal(t.physical(),500)
 t.flow.dispatchEvent(new t.w.WheelEvent('wheel',{deltaY:100,bubbles:true}))
 t.engine.readerWrite(t.scroller,()=>{t.scroller.scrollTop=690});t.scroller.dispatchEvent(new t.w.Event('scroll'))
 t.scroll(700);assert.equal(t.physical(),690,'10px above bottom stays paused')
 t.engine.readerWrite(t.scroller,()=>{t.scroller.scrollTop=700});t.scroller.dispatchEvent(new t.w.Event('scroll'))
 Object.defineProperty(t.scroller,'scrollHeight',{value:1100,configurable:true});t.clock(500);t.scroll(800)
 assert.equal(t.scroller.scrollTop,800);for(let n=516;n<2000;n+=16)t.tick(n)
 assert.equal(t.physical(),800);t.close()
})
test('long scrollbar drags and touch inertia retain reader ownership beyond the initial grace period',()=>{
 for(const input of ['pointerdown','touchstart']){
  const t=setup();t.flow.dispatchEvent(new t.w.Event(input,{bubbles:true}));t.clock(1000)
  t.physicalSet(500);t.scroller.dispatchEvent(new t.w.Event('scroll'))
  t.scroll(700);assert.equal(t.physical(),500,input)
  t.w.document.dispatchEvent(new t.w.Event(input==='pointerdown'?'pointerup':'touchend',{bubbles:true}))
  t.clock(1500);t.physicalSet(450);t.scroller.dispatchEvent(new t.w.Event('scroll'));t.scroll(700)
  assert.equal(t.physical(),450);t.close()
 }
})
test('stopped streams, history navigation and manual input cancel easing; disposal restores native descriptors',()=>{
 const t=setup();t.scroll(640);t.tick(16)
 t.flow.dispatchEvent(new t.w.Event('pointerdown',{bubbles:true}));assert.equal(t.frames.size,0)
 t.engine.configure({smoothFollow:false});t.scroll(700);assert.equal(t.physical(),700)
 t.engine.dispose();assert.equal(Object.hasOwn(t.scroller,'scrollTop'),false)
 t.scroller.scrollTop=400;assert.equal(t.physical(),400);t.close()
 const other=setup();other.w.document.querySelector('[data-streaming]').removeAttribute('data-streaming');other.scroll(650)
 assert.equal(other.physical(),650);assert.equal(other.frames.size,0);other.close()
})
