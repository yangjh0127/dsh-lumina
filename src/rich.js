import {normalizeSettings} from './core.js'
const SCOPE='[data-chat-flow],[data-streaming="true"]'
const INERT='script,style,template,textarea,input,select,[contenteditable="true"],[data-lumina-layer]'
const GROUP='code,pre,math,mjx-container,.katex,svg,img,canvas,video,kbd,samp,button,[data-markdown-variant="compact"]'
/** Native painting for every output tag, including rich layouts that cannot be cloned as text. */
export function attachRichGlow(doc,options={}){
 const win=doc.defaultView,nativeData=Object.getOwnPropertyDescriptor(win.CharacterData.prototype,'data'),media=win.matchMedia?.('(prefers-reduced-motion: reduce)')
 let config=normalizeSettings(options.settings),disposed=false
 const active=new Map(),seen=new WeakSet()
 for(const scope of doc.querySelectorAll(SCOPE))for(const element of scope.querySelectorAll('*'))seen.add(element)
 function clear(){for(const animation of active.values())animation.cancel();active.clear()}
 function permitted(){return config.enabled&&!doc.hidden&&!media?.matches&&(doc.getSelection()?.isCollapsed??true)}
 function target(element){
  if(!element?.closest(SCOPE)||element.closest(INERT))return null
  const special=element.closest(GROUP)
  // Render formula/SVG subtrees as one object, preserving all native shapes and colors.
  const formula=element.closest('.katex,math,mjx-container,svg')
  // Ordinary Markdown already has the per-glyph renderer; avoid double filtering it.
  if(!special&&!formula&&element.closest('[class*="markdown"]'))return null
  const value=formula??special??element
  if(value.matches(INERT)||!value.animate)return null
  return value
 }
 function pulse(element){
  if(!permitted()||!element.isConnected)return
  const fresh=!seen.has(element);seen.add(element)
  const strength=config.intensity/100
  if(!config.glowEnabled&&!config.colorEnabled&&(!config.revealEnabled||!fresh))return
  active.get(element)?.cancel();active.delete(element)
  const css=win.getComputedStyle(element)
  if(css.display==='none'||css.visibility==='hidden')return
  const original=css.filter==='none'?'':css.filter
  const radius=config.glowEnabled?config.glowRadius:Math.max(2,config.glowRadius/2)
  const alpha=strength*(config.glowEnabled?config.glowStrength/100:.35)
  const tint=config.colorMode==='solid'?config.colorA:config.colorB
  const filter=`${original} drop-shadow(0 0 ${radius}px color-mix(in srgb, ${tint} ${alpha*100}%, transparent))`.trim()
  const duration=Math.max(config.glowEnabled?config.glowDuration:0,config.colorEnabled?config.colorDuration:0,fresh&&config.revealEnabled?config.duration:0,80)
  const opacity=Number(css.opacity)||1
  const animation=element.animate([
   {filter,opacity:fresh&&config.revealEnabled?opacity*(1-.65*strength):opacity},
   {filter:original||'none',opacity},
  ],{duration,easing:config.easing==='linear'?'linear':config.easing==='ease-in-out'?'ease-in-out':'ease-out'})
  active.set(element,animation)
  animation.onfinish=()=>{if(active.get(element)===animation)active.delete(element)}
 }
 const observer=new win.MutationObserver(records=>{
  if(disposed||!permitted())return
  const targets=new Set()
  function add(element){const found=target(element);if(found)targets.add(found)}
  for(const record of records){
   const parent=record.target.nodeType===1?record.target:record.target.parentElement
   if(parent?.closest('[data-lumina-layer]'))continue
   if(record.type==='characterData')add(parent)
   for(const node of record.addedNodes){
    if(node.nodeType===3){add(node.parentElement);continue}
    if(node.nodeType!==1||node.closest(INERT))continue
    if(node.matches('img,canvas,video,svg,math,mjx-container'))add(node)
    const walker=doc.createTreeWalker(node,4)
    let text
    while((text=walker.nextNode()))if(nativeData.get.call(text).trim())add(text.parentElement)
    for(const asset of node.querySelectorAll('img,canvas,video,svg,math,mjx-container'))add(asset)
   }
  }
  // Bound simultaneous layout effects without permanently excluding any tag category.
  for(const element of [...targets].slice(-80))pulse(element)
 })
 observer.observe(doc.body,{subtree:true,childList:true,characterData:true})
 const stop=()=>{if(!permitted())clear()},load=event=>{if(event.target?.matches?.('img,video')){const element=target(event.target);if(element)pulse(element)}}
 doc.addEventListener('visibilitychange',stop);doc.addEventListener('selectionchange',stop);doc.addEventListener('load',load,true);media?.addEventListener?.('change',stop)
 return {pulse,configure(value){config=normalizeSettings(value);if(!permitted())clear()},dispose(){disposed=true;observer.disconnect();clear();doc.removeEventListener('visibilitychange',stop);doc.removeEventListener('selectionchange',stop);doc.removeEventListener('load',load,true);media?.removeEventListener?.('change',stop)}}
}
