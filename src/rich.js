import {normalizeSettings} from './core.js'
import {TOOL,AUXILIARY} from './output-scope.js'
const SCOPE='[data-chat-flow],[data-streaming="true"],[data-lumina-buffering]'
const INERT='script,style,template,textarea,input,select,[contenteditable="true"],[data-lumina-layer]'
const GROUP=AUXILIARY+',code,pre,math,mjx-container,.katex,svg,img,canvas,video,kbd,samp,button,[data-markdown-variant="compact"]'
/** Native painting for every output tag, including rich layouts that cannot be cloned as text. */
export function attachRichGlow(doc,options={}){
 const win=doc.defaultView,nativeData=Object.getOwnPropertyDescriptor(win.CharacterData.prototype,'data'),media=win.matchMedia?.('(prefers-reduced-motion: reduce)')
 let config=normalizeSettings(options.settings),disposed=false
 const active=new Map(),seen=new WeakSet(),snapshots=new WeakMap(),callSnapshots=new Map(),glyphCodeOwners=new WeakSet()
 for(const scope of doc.querySelectorAll(SCOPE))for(const element of scope.querySelectorAll('*'))seen.add(element)
 function clear(){for(const state of active.values()){win.clearTimeout(state.timer);state.animation.cancel();state.reveal?.cancel()}active.clear()}
 function permitted(){return config.enabled&&!doc.hidden&&!media?.matches&&(doc.getSelection()?.isCollapsed??true)}
 function target(element){
  if(!element?.closest(SCOPE)||element.closest(INERT)||element.closest('[data-lumina-queued],[data-lumina-cell-queued]'))return null
  if(element.closest('.lcKema_summary[data-streaming="true"]'))return null
  const tool=element.closest(TOOL)
  if(tool?.animate)return tool
  // Body code shares the per-glyph engine; never apply a second whole-code animation.
  const code=element.closest('code,pre')
  if(code&&!element.closest(AUXILIARY)&&element.closest('[class*="markdown"],[data-markdown-variant="compact"]')&&win.CSS?.highlights&&win.Highlight&&win.Intl?.Segmenter){
   const owner=code.closest('.md-code-block')??code.closest('pre')??code.closest('p,li,td,th')??code
   if(element.closest('[data-streaming="true"],[data-lumina-buffering],[data-chat-flow-kind="assistant-step"]')||glyphCodeOwners.has(owner)){glyphCodeOwners.add(owner);return null}
  }
  const special=element.closest(GROUP)
  // Streaming thought text uses the same per-glyph transition as the response.
  if(special?.matches('[data-markdown-variant="compact"]')&&element.closest('[data-streaming="true"],[data-lumina-buffering]'))return null
  // Render formula/SVG subtrees as one object, preserving all native shapes and colors.
  const formula=element.closest('.katex,math,mjx-container,svg')
  // Ordinary Markdown already has the per-glyph renderer; avoid double filtering it.
  if(!special&&!formula&&element.closest('[class*="markdown"]'))return null
  let value=formula??special??element
  if(value.matches('pre')&&value.querySelector('code'))value=value.querySelector('code')
  if(value.matches('[data-streaming],[data-lumina-buffering]')&&!special&&!formula)return null
  if(value.matches(INERT)||!value.animate)return null
  return value
 }
 function owner(element){return element.matches('code')?element.closest('.md-code-block')??element:element}
 function callKey(element){const row=element.closest('[data-chat-call-id]');return row?row.getAttribute('data-chat-call-id')+':'+(element===row?'row':element.getAttribute('data-tool')??element.tagName):null}
 function remember(element,content){snapshots.set(owner(element),content);const key=callKey(element);if(key){callSnapshots.set(key,content);if(callSnapshots.size>512)callSnapshots.delete(callSnapshots.keys().next().value)}}
 function signature(element){
  const states=[element,...element.querySelectorAll('[data-state],[aria-busy],[data-error],[data-process-activity]')].map(node=>['data-state','aria-busy','data-error','data-process-activity'].map(key=>node.getAttribute(key)))
  return JSON.stringify([element.textContent,element.getAttribute('src'),element.currentSrc??'',element.naturalWidth??0,states])
 }
 function pulse(element){
  if(!permitted()||!element.isConnected)return
  const content=signature(element)
  const previous=snapshots.get(owner(element))??callSnapshots.get(callKey(element))
  if(previous===content){seen.add(element);return}
  remember(element,content)
  const fresh=!seen.has(element);seen.add(element)
  const running=active.get(element)
  if(running){
   // Hold the current brightness during incoming deltas; resume the same fade after a quiet gap.
   running.animation.pause?.();win.clearTimeout(running.timer)
   running.timer=win.setTimeout(()=>{running.timer=0;if(active.get(element)===running)running.animation.play?.()},120)
   return
  }
  const strength=config.intensity/100
  if(!config.glowEnabled&&!config.colorEnabled&&(!config.revealEnabled||!fresh))return
  const css=win.getComputedStyle(element)
  if(css.display==='none'||css.visibility==='hidden')return
  const original=css.filter==='none'?'':css.filter
  const radius=config.glowEnabled?config.glowRadius:Math.max(2,config.glowRadius/2)
  const alpha=strength*(config.glowEnabled?config.glowStrength/100:.35)
  const tint=config.colorMode==='solid'?config.colorA:config.colorB
  const filter=`${original} drop-shadow(0 0 ${radius}px color-mix(in srgb, ${tint} ${alpha*100}%, transparent))`.trim()
  const duration=Math.max(config.glowEnabled?config.glowDuration:0,config.colorEnabled?config.colorDuration:0,fresh&&config.revealEnabled?config.duration:0,80)
  const opacity=Number(css.opacity)||1,easing=config.easing==='linear'?'linear':config.easing==='ease-in-out'?'ease-in-out':'ease-out'
  // Entrance opacity keeps progressing while the independent light is held steady.
  const reveal=fresh&&config.revealEnabled?element.animate([{opacity:opacity*(1-.65*strength)},{opacity}],{duration:config.duration,easing}):null
  const animation=element.animate([{filter},{filter:original||'none'}],{duration,easing})
  const state={animation,reveal,timer:0};active.set(element,state)
  animation.onfinish=()=>{if(active.get(element)===state){win.clearTimeout(state.timer);active.delete(element)}}
 }
 // Prime existing output so equivalent history reparses cannot manufacture a fresh pulse.
 const primed=new Set()
 for(const scope of doc.querySelectorAll(SCOPE))for(const element of scope.querySelectorAll('*')){const value=target(element);if(value&&!primed.has(value)){primed.add(value);remember(value,signature(value))}}
 const observer=new win.MutationObserver(records=>{
  if(disposed||!permitted())return
  const targets=new Set()
  function add(element){const found=target(element);if(found)targets.add(found)}
  for(const record of records){
   const parent=record.target.nodeType===1?record.target:record.target.parentElement
   if(parent?.closest('[data-lumina-layer]'))continue
   if(record.type==='attributes'&&record.attributeName.startsWith('data-lumina-')){
    if(parent.hasAttribute(record.attributeName))continue
    add(parent)
    for(const asset of parent.querySelectorAll('code,math,mjx-container,.katex,img,svg,canvas,video'))add(asset)
   }else if(record.type==='characterData'||record.type==='attributes')add(parent)
   for(const node of record.addedNodes??[]){
    if(node.nodeType===3){add(node.parentElement);continue}
    if(node.nodeType!==1||node.closest(INERT))continue
    if(node.matches(TOOL+','+AUXILIARY+',img,canvas,video,svg,math,mjx-container'))add(node)
    const walker=doc.createTreeWalker(node,4)
    let text
    while((text=walker.nextNode()))if(nativeData.get.call(text).trim())add(text.parentElement)
    for(const asset of node.querySelectorAll('img,canvas,video,svg,math,mjx-container'))add(asset)
   }
  }
  for(const [element,state] of active)if(!element.isConnected){win.clearTimeout(state.timer);state.animation.cancel();state.reveal?.cancel();active.delete(element)}
  // Bound simultaneous layout effects without permanently excluding any tag category.
  for(const element of [...targets].slice(-80))pulse(element)
 })
 observer.observe(doc.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-state','aria-busy','data-process-activity','data-error','data-lumina-queued','data-lumina-cell-queued']})
 const stop=()=>{if(!permitted())clear()},load=event=>{if(event.target?.matches?.('img,video')){const element=target(event.target);if(element)pulse(element)}}
 doc.addEventListener('visibilitychange',stop);doc.addEventListener('selectionchange',stop);doc.addEventListener('load',load,true);media?.addEventListener?.('change',stop)
 return {pulse,configure(value){config=normalizeSettings(value);if(!permitted())clear()},dispose(){disposed=true;observer.disconnect();clear();doc.removeEventListener('visibilitychange',stop);doc.removeEventListener('selectionchange',stop);doc.removeEventListener('load',load,true);media?.removeEventListener?.('change',stop)}}
}
