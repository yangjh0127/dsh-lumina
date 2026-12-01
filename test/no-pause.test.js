import test from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {normalizeSettings} from '../src/core.js'
import {attachOutputBuffer} from '../src/buffer.js'
import {attachLumina} from '../src/engine.js'
test('legacy punctuation settings are ignored and are no longer exported',()=>{
 const settings=normalizeSettings({speed:100,punctuationPause:250});assert.equal(Object.hasOwn(settings,'punctuationPause'),false);assert.equal(settings.speed,100)
})
test('punctuation has the same buffered release cadence as ordinary characters even with old saved settings',async()=>{
 const dom=new JSDOM('<div data-chat-flow></div>',{pretendToBeVisual:true}),w=dom.window,frames=new Map();let id=0,time=0
 w.requestAnimationFrame=fn=>{frames.set(++id,fn);return id};w.cancelAnimationFrame=id=>frames.delete(id)
 const buffer=attachOutputBuffer(w.document,{now:()=>time,settings:{speed:100,punctuationPause:250}}),sync=async()=>{await Promise.resolve();await Promise.resolve()}
 w.document.querySelector('[data-chat-flow]').innerHTML='<div data-streaming="true"><div class="markdown"><p>甲，乙。丙</p></div></div>';await sync()
 for(const [at,expected] of [[20,'甲，'],[40,'甲，乙。'],[60,'甲，乙。丙']]){time=at;const callbacks=[...frames.values()];frames.clear();for(const fn of callbacks)fn(at);await sync();assert.equal(w.document.querySelector('p').textContent,expected)}
 buffer.dispose();w.close()
})
test('the requested overlay renderer is restored instead of native-only light',async()=>{
 const dom=new JSDOM('<div data-streaming="true"><div class="markdown"><p></p></div></div>',{pretendToBeVisual:true}),w=dom.window,frames=[]
 w.CSS={highlights:new Map()};w.Highlight=class extends Set{constructor(...ranges){super(ranges)}};w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.requestAnimationFrame=fn=>{frames.push(fn);return frames.length};w.cancelAnimationFrame=()=>{}
 const engine=attachLumina(w.document,{now:()=>20});w.document.querySelector('p').append('字');await Promise.resolve();await Promise.resolve();for(const fn of frames.splice(0))fn(20)
 assert.ok(w.document.querySelector('[data-lumina-glyph]'));engine.dispose();w.close()
})
