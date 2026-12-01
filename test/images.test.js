import test from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {attachImageSkeletons} from '../src/images.js'
function setup(html='<div data-chat-flow><img src="/pending.png" alt="图片"></div>'){
 const dom=new JSDOM(html,{pretendToBeVisual:true,url:'http://localhost/'}),w=dom.window,frames=new Map();let next=0
 w.requestAnimationFrame=fn=>{frames.set(++next,fn);return next};w.cancelAnimationFrame=id=>frames.delete(id)
 const img=w.document.querySelector('img');let complete=false,width=0
 Object.defineProperties(img,{complete:{get:()=>complete},naturalWidth:{get:()=>width}});img.getBoundingClientRect=()=>({left:10,top:20,width:200,height:120,right:210,bottom:140})
 const engine=attachImageSkeletons(w.document)
 return {w,img,engine,frames,async sync(){await Promise.resolve();await Promise.resolve()},tick(){const callbacks=[...frames.values()];frames.clear();for(const fn of callbacks)fn()},loaded(){complete=true;width=200;img.dispatchEvent(new w.Event('load'))},failed(){complete=true;width=0;img.dispatchEvent(new w.Event('error'))},reset(){complete=false;width=0},close(){engine.dispose();w.close()}}
}
test('loading images receive a skeleton without replacing the image; load removes it and releases frames',async()=>{
 const t=setup();t.tick();const skeleton=t.w.document.querySelector('[data-lumina-image-skeleton]');assert.ok(skeleton);assert.equal(skeleton.style.width,'200px');assert.equal(t.img,t.w.document.querySelector('img'));assert.equal(t.frames.size,0)
 t.loaded();await t.sync();assert.equal(t.w.document.querySelector('[data-lumina-image-skeleton]'),null);assert.equal(t.img.hasAttribute('data-lumina-image-loading'),false);assert.equal(t.frames.size,0);t.close()
})
test('queued pictures do not expose their skeleton, and reveal starts the placeholder',async()=>{
 const t=setup('<div data-chat-flow><p data-lumina-queued><img src="/pending.png"></p></div>');t.tick();let skeleton=t.w.document.querySelector('[data-lumina-image-skeleton]');assert.equal(skeleton.style.display,'none')
 t.img.parentElement.removeAttribute('data-lumina-queued');await t.sync();t.tick();assert.notEqual(skeleton.style.display,'none');t.close()
})
test('failed images stop shimmering; source changes restart loading; disposal restores native presentation',async()=>{
 const t=setup();t.tick();t.failed();t.tick();assert.equal(t.w.document.querySelector('[data-lumina-image-skeleton]').dataset.state,'error')
 t.reset();t.img.src='/retry.png';await t.sync();t.tick();assert.equal(t.w.document.querySelector('[data-lumina-image-skeleton]').dataset.state,'loading')
 t.engine.dispose();assert.equal(t.w.document.querySelector('[data-lumina-image-skeleton]'),null);assert.equal(t.img.hasAttribute('data-lumina-image-loading'),false);assert.equal(t.frames.size,0);t.w.close()
})
test('picture source selection also gets a skeleton and disabling leaves no placeholder state',async()=>{
 const t=setup('<div data-chat-flow><picture><source srcset="/large.webp"><img alt="响应图片"></picture></div>');t.tick();assert.ok(t.w.document.querySelector('[data-lumina-image-skeleton]'))
 t.engine.configure({enabled:false});assert.equal(t.w.document.querySelector('[data-lumina-image-skeleton]'),null);assert.equal(t.img.hasAttribute('data-lumina-image-loading'),false)
 t.engine.configure({enabled:true});t.tick();assert.ok(t.w.document.querySelector('[data-lumina-image-skeleton]'));t.loaded();await t.sync();t.engine.configure({enabled:true});assert.equal(t.w.document.querySelector('[data-lumina-image-skeleton]'),null);t.close()
})
