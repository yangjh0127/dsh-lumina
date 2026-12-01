import test from 'node:test'
import assert from 'node:assert/strict'
import {JSDOM} from 'jsdom'
import {createSettingsStore,parseConfiguration} from '../src/settings.js'
import {STORAGE_KEY} from '../src/core.js'

test('changes persist, notify and reload, while corrupt storage recovers to defaults',()=>{
  const dom=new JSDOM('',{url:'http://localhost/'}),win=dom.window
  win.localStorage.setItem(STORAGE_KEY,'{bad')
  const store=createSettingsStore(win)
  assert.equal(store.get().enabled,true)
  let seen=0;const unsubscribe=store.subscribe(()=>seen++)
  store.set({speed:120,glowEnabled:false})
  assert.equal(seen,1)
  const restored=createSettingsStore(win)
  assert.equal(restored.get().speed,120)
  assert.equal(restored.get().glowEnabled,false)
  unsubscribe();dom.window.close()
})
test('configuration import rejects malformed or unrelated files and normalizes valid controls',()=>{
  assert.throws(()=>parseConfiguration('{bad'))
  assert.throws(()=>parseConfiguration('{"hello":"world"}'))
  assert.throws(()=>parseConfiguration('{"plugin":"dsh-lumina","version":99,"settings":{}}'))
  const config=parseConfiguration(JSON.stringify({plugin:'dsh-lumina',version:1,settings:{speed:999,colorA:'#abcdef',enabled:false}}))
  assert.equal(config.speed,180)
  assert.equal(config.colorA,'#abcdef')
  assert.equal(config.enabled,false)
})
