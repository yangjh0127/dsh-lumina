export const DEFAULTS = Object.freeze({
  enabled:true,mode:'glow',speed:90,intensity:65,smoothScroll:true,scrollDuration:180,smoothFollow:true,followDuration:240,
  rhythmEnabled:true,bufferedOutput:true,catchUp:300,
  revealEnabled:true,duration:340,offsetY:3,blur:2,easing:'ease-out',
  colorEnabled:true,colorMode:'gradient',colorA:'#7c8cff',colorB:'#c084fc',colorC:'#f0a6db',colorDuration:550,colorSpread:12,
  glowEnabled:true,glowRadius:10,glowDuration:600,glowStrength:60,
})
export const STORAGE_KEY = 'dsh-lumina.settings.v1'
const segmenter = new Intl.Segmenter(undefined, {granularity:'grapheme'})
const joinedScript = text => /[\p{L}\p{M}]/u.test(text)&&!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(text)
function visualParts(text){
  const parts=[]
  for(const value of segmenter.segment(text)){
    const part={index:value.index,segment:value.segment,count:1,joined:joinedScript(value.segment)}
    const previous=parts.at(-1)
    if(part.joined&&previous?.joined){previous.segment+=part.segment;previous.count++}
    else parts.push(part)
  }
  return parts
}
const clamp = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max,Math.max(min,value)) : fallback
export function normalizeSettings(input) {
  const value=input && typeof input==='object' ? input : {}
  const result = {
    enabled:typeof value.enabled==='boolean' ? value.enabled : DEFAULTS.enabled,
    mode:['soft','glow','aurora','custom'].includes(value.mode) ? value.mode : DEFAULTS.mode,
    speed:clamp(value.speed,30,180,DEFAULTS.speed),
    intensity:clamp(value.intensity,0,100,DEFAULTS.intensity),
  }
  for (const key of ['rhythmEnabled','revealEnabled','colorEnabled','glowEnabled','smoothScroll','smoothFollow','bufferedOutput']) result[key]=typeof value[key]==='boolean'?value[key]:DEFAULTS[key]
  for (const [key,min,max] of [
    ['followDuration',80,600],['scrollDuration',80,400],['catchUp',100,1200],['duration',80,1200],['offsetY',0,16],['blur',0,8],
    ['colorDuration',100,1600],['colorSpread',2,40],['glowRadius',0,24],['glowDuration',100,1600],['glowStrength',0,100],
  ]) result[key]=clamp(value[key],min,max,DEFAULTS[key])
  result.easing=['linear','ease-out','ease-in-out'].includes(value.easing)?value.easing:DEFAULTS.easing
  result.colorMode=['solid','gradient','rainbow'].includes(value.colorMode)?value.colorMode:DEFAULTS.colorMode
  for (const key of ['colorA','colorB','colorC']) result[key]=typeof value[key]==='string'&&/^#[0-9a-f]{6}$/i.test(value[key])?value[key]:DEFAULTS[key]
  return result
}
export function createTimeline() { return {text:null,lastBoundary:0,nextAt:0,glyphs:[]} }
export function settle(state) { state.glyphs=[];state.nextAt=0 }
export function activeGlyphs(state,now) {
  state.glyphs=state.glyphs.filter(glyph=>now<glyph.at+glyph.duration)
  return state.glyphs
}
export function appendText(state,text,now,settings) {
  if (state.text===text) return
  if (state.text===null || !text.startsWith(state.text)) {
    state.text=text
    state.lastBoundary=0
    for (const part of visualParts(text)) state.lastBoundary=part.index
    settle(state)
    return
  }
  const previousLength=state.text.length
  const offset=state.lastBoundary
  const parts=visualParts(text.slice(offset))
  const added=parts.filter(part=>offset+part.index+part.segment.length>previousLength)
  activeGlyphs(state,now)
  // If a chunk completes a combining sequence, recolor the entire grapheme.
  const runStart=added[0] ? offset+added[0].index : previousLength
  const previousRun=state.glyphs.find(glyph=>glyph.start===runStart)??state.glyphs.find(glyph=>glyph.start>runStart&&glyph.end===previousLength)
  const start=previousRun?.start??Math.max(runStart,previousLength)
  state.glyphs=state.glyphs.filter(glyph=>glyph.end<=start)
  const spacing=settings.rhythmEnabled ? 1000/settings.speed : 0
  let cursor=settings.rhythmEnabled?Math.max(now,state.nextAt):now
  const duration=Math.max(settings.revealEnabled?settings.duration:0,settings.colorEnabled?settings.colorDuration:0,settings.glowEnabled?settings.glowDuration:0)
  for (const part of added) {
    const extending=part.joined&&offset+part.index<previousLength
    // Preserve the live shaped run; after it has faded, only the newly received suffix lights up.
    const end=offset+part.index+part.segment.length
    if(extending&&previousRun){previousRun.text=part.segment.slice(previousRun.start-offset-part.index);previousRun.end=end;state.glyphs.push(previousRun)}
    else {const start=extending&&part.count>1?previousLength:offset+part.index;state.glyphs.push({text:part.segment.slice(start-offset-part.index),start,end,at:cursor,duration})}
    const count=extending?[...segmenter.segment(part.segment.slice(previousLength-offset-part.index))].length:part.count
    cursor+=spacing*count

  }
  // Compress future work rather than accumulating a visible typing backlog.
  const future=state.glyphs.filter(glyph=>glyph.at>now)
  const last=future.at(-1)?.at ?? now
  if (last>now+settings.catchUp) for (const glyph of future) glyph.at=now+(glyph.at-now)*settings.catchUp/(last-now)
  state.nextAt=Math.min(cursor,now+settings.catchUp+spacing)
  state.text=text
  state.lastBoundary=parts.length ? offset+parts.at(-1).index : 0
}
