import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeSettings, createTimeline, appendText, activeGlyphs, settle } from '../src/core.js'

// Losing the baseline guard would replay history or the start of an already-running message.
test('existing history is immediately visible; only subsequent text animates', () => {
  const state = createTimeline()
  appendText(state, '已有文字', 0, normalizeSettings({}))
  assert.deepEqual(activeGlyphs(state, 0), [])
  appendText(state, '已有文字新字', 10, normalizeSettings({}))
  assert.deepEqual(activeGlyphs(state, 10).map(x => x.text), ['新', '字'])
})
// Splitting UTF-16 instead of graphemes would break emoji and combining marks.
test('appended emoji, combining marks and Chinese retain UTF-16 Range boundaries', () => {
  const state = createTimeline()
  const settings = normalizeSettings({speed: 60})
  appendText(state, '', 0, settings)
  appendText(state, '中👨‍👩‍👧‍👦é', 100, settings)
  assert.deepEqual(activeGlyphs(state, 100).map(({text,start,end}) => ({text,start,end})), [
    {text:'中',start:0,end:1}, {text:'👨‍👩‍👧‍👦',start:1,end:12}, {text:'é',start:12,end:14},
  ])
})
// A fixed per-glyph delay would make a large burst stay hidden for seconds.
test('large bursts catch up within 300ms and release all highlights after fade', () => {
  const state = createTimeline()
  const settings = normalizeSettings({speed:30})
  appendText(state, '', 0, settings)
  appendText(state, '字'.repeat(1000), 100, settings)
  const glyphs = activeGlyphs(state, 100)
  assert.equal(glyphs.length, 1000)
  assert.ok(glyphs.at(-1).at <= 400)
  assert.deepEqual(activeGlyphs(state, 1500), [])
})
// On Markdown rewrite/retry, stale offsets must not hide different content.
test('replacement, truncation and settle immediately release old animation', () => {
  const state = createTimeline(), settings=normalizeSettings({})
  appendText(state, '', 0, settings)
  appendText(state, '你好世界', 10, settings)
  assert.equal(activeGlyphs(state, 10).length, 4)
  appendText(state, '换个答案', 20, settings)
  assert.deepEqual(activeGlyphs(state, 20), [])
  appendText(state, '换个答案！', 30, settings)
  settle(state)
  assert.deepEqual(activeGlyphs(state, 30), [])
})
test('invalid persisted settings cannot break rendering or run unbounded work', () => {
  const config = normalizeSettings({enabled:false,mode:'wrong',speed:Infinity,intensity:-10})
  assert.equal(config.enabled,false)
  assert.equal(config.mode,'glow')
  assert.equal(config.speed,90)
  assert.equal(config.intensity,0)
  assert.equal(normalizeSettings({speed:2000}).speed,180)
  assert.equal(normalizeSettings(null).enabled,true)
})
test('split chunks never separate a combining mark from its base', () => {
  const state=createTimeline(), config=normalizeSettings({})
  appendText(state,'',0,config)
  appendText(state,'e',10,config)
  appendText(state,'é',20,config)
  assert.deepEqual(activeGlyphs(state,20).map(x=>[x.text,x.start,x.end]),[['é',0,2]])
})
test('rhythm can be disabled independently and punctuation keeps ordinary spacing', () => {
  const state=createTimeline(), settings=normalizeSettings({speed:100,punctuationPause:80,catchUp:1000})
  appendText(state,'',0,settings)
  appendText(state,'字，字',100,settings)
  assert.deepEqual(activeGlyphs(state,100).map(x=>x.at),[100,110,120])
  const fast=createTimeline(), noRhythm=normalizeSettings({rhythmEnabled:false})
  appendText(fast,'',0,noRhythm);appendText(fast,'字，字',100,noRhythm)
  assert.deepEqual(activeGlyphs(fast,100).map(x=>x.at),[100,100,100])
})
test('custom colors and per-part controls are validated without retaining unknown imported keys', () => {
  const value=normalizeSettings({colorA:'url(evil)',colorB:'#112233',blur:200,offsetY:-3,duration:0,glowEnabled:false,unknown:'discard'})
  assert.equal(value.colorA,'#7c8cff')
  assert.equal(value.colorB,'#112233')
  assert.equal(value.blur,8)
  assert.equal(value.offsetY,0)
  assert.equal(value.duration,80)
  assert.equal(value.glowEnabled,false)
  assert.equal('unknown' in value,false)
})
test('old punctuation settings do not delay separate network chunks',()=>{
  const state=createTimeline(),settings=normalizeSettings({speed:100,punctuationPause:80,catchUp:1000})
  appendText(state,'',0,settings)
  appendText(state,'字，',100,settings)
  appendText(state,'字，字',120,settings)
  assert.equal(activeGlyphs(state,120).at(-1).at,120)
})
test('context-sensitive words animate as whole runs and preserve their time across chunks',()=>{
  const state=createTimeline(),settings=normalizeSettings({speed:100})
  appendText(state,'',0,settings)
  appendText(state,'off',100,settings)
  appendText(state,'office 中文',120,settings)
  const active=activeGlyphs(state,120)
  assert.equal(active[0].text,'office')
  assert.equal(active[0].at,100)
  assert.equal(active.filter(x=>/[a-z]/i.test(x.text)).length,1)
  const arabic=createTimeline()
  appendText(arabic,'',0,settings);appendText(arabic,'سلام',100,settings)
  assert.deepEqual(activeGlyphs(arabic,100).map(x=>x.text),['سلام'])
})
test('extending a live word preserves its glyph object and color identity',()=>{
 const state=createTimeline(),settings=normalizeSettings({});appendText(state,'',0,settings);appendText(state,'off',10,settings);const glyph=state.glyphs[0]
 appendText(state,'office',40,settings);assert.equal(state.glyphs[0],glyph);assert.equal(glyph.text,'office');assert.equal(glyph.at,10)
})
test('letters after a long pause animate only the new suffix, without relighting the old word',()=>{
 const state=createTimeline(),settings=normalizeSettings({});appendText(state,'',0,settings);appendText(state,'office',10,settings);activeGlyphs(state,2000);appendText(state,'officer',2000,settings);assert.deepEqual(state.glyphs.map(g=>g.text),['r']);assert.equal(state.glyphs[0].start,6)
 const tail=state.glyphs[0];appendText(state,'officers',2030,settings);assert.equal(state.glyphs[0],tail);assert.equal(tail.text,'rs');assert.equal(tail.at,2000)
})
