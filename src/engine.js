import {normalizeSettings,createTimeline,appendText,activeGlyphs,settle} from './core.js'

let serial=0
const STREAM='[data-streaming="true"]'
// Complex objects use the native glow renderer (rich.js), rather than text clones.
const SKIP='svg,img,canvas,video,pre,code,kbd,samp,math,mjx-container,.katex,[class*="katex"],[data-markdown-variant="compact"],[data-turn-process-inline],button,textarea,script,style,[aria-hidden="true"],[data-lumina-layer]'
const MAX_GLYPHS=240
const bounded=value=>Math.min(1,Math.max(0,value))
const ease=(value,name)=>name==='linear'?value:name==='ease-in-out'?value*value*(3-2*value):1-(1-value)**3
const rgb=hex=>[1,3,5].map(offset=>parseInt(hex.slice(offset,offset+2),16))
const blend=(a,b,t)=>`rgb(${a.map((value,index)=>Math.round(value+(b[index]-value)*t)).join(',')})`
function accent(config,index) {
  if(config.colorMode==='rainbow')return `hsl(${(index/config.colorSpread*360)%360} 82% 74%)`
  if(config.colorMode==='solid')return config.colorA
  const wave=(Math.sin(index/config.colorSpread*Math.PI*2)+1)/2
  return wave<.5?blend(rgb(config.colorA),rgb(config.colorB),wave*2):blend(rgb(config.colorB),rgb(config.colorC),(wave-.5)*2)
}
function collect(doc,root) {
  const entries=[],walker=doc.createTreeWalker(root,4)
  let text='',node,previousParent=null
  while((node=walker.nextNode())) {
    const parent=node.parentElement
    if(!node.data || !parent || parent.closest(SKIP) || !parent.closest('[class*="markdown"]'))continue
    // A virtual boundary prevents a single shaped run crossing emphasis/block styles.
    if(previousParent&&previousParent!==parent)text+='\u200b'
    entries.push({node,start:text.length,end:text.length+node.data.length})
    text+=node.data
    previousParent=parent
  }
  return {text,entries}
}
function glyphRange(doc,entries,glyph) {
  const first=entries.find(entry=>entry.end>glyph.start)
  const last=entries.find(entry=>entry.end>=glyph.end)
  if(!first||!last||glyph.start<first.start)return null
  const range=doc.createRange()
  range.setStart(first.node,glyph.start-first.start)
  range.setEnd(last.node,glyph.end-last.start)
  return {range,parent:first.node.parentElement}
}

/** Enhances only streaming Assistant Markdown; owns all observers, ranges and overlays. */
export function attachLumina(doc,options={}) {
  const win=doc.defaultView
  let config=normalizeSettings(options.settings),disposed=false,frame=0,sequence=0
  const now=options.now??(()=>win.performance.now())
  const registry=win.CSS?.highlights
  const supported=Boolean(registry && win.Highlight && doc.createRange && win.Intl?.Segmenter)
  const id=`dsh-lumina-${++serial}`, roots=new Map()
  if(!supported)return {supported,configure(value){config=normalizeSettings(value)},dispose(){}}
  const media=win.matchMedia?.('(prefers-reduced-motion: reduce)')
  const style=doc.createElement('style')
  style.dataset.luminaStyle=id
  style.textContent=`::highlight(${id}){color:transparent!important;text-shadow:none!important;-webkit-text-fill-color:transparent!important;text-decoration-color:transparent!important}.lumina-glyph{position:fixed;display:block;white-space:pre;pointer-events:none!important;user-select:none!important;margin:0;padding:0;border:0;transform-origin:center;will-change:transform,opacity;contain:layout style}.lumina-layer{position:fixed;inset:0;pointer-events:none!important;user-select:none;z-index:8;overflow:hidden;contain:strict}`
  style.textContent+='[data-lumina-preview]{position:relative}.lumina-layer[data-lumina-local]{position:absolute;z-index:1}.lumina-layer[data-lumina-local] .lumina-glyph{position:absolute}'
  doc.head.append(style)
  const layer=doc.createElement('div')
  layer.className='lumina-layer';layer.dataset.luminaLayer=id;layer.setAttribute('aria-hidden','true')
  doc.body.append(layer)
  const visuals=new Map(),nativeHandled=new WeakSet()
  function dropRoot(root){roots.get(root)?.layer?.remove();roots.delete(root)}
  function permitted(){return config.enabled&&!media?.matches&&!doc.hidden&&(doc.getSelection()?.isCollapsed??true)}
  function clearPaint(){
    registry.delete(id)
    for(const item of visuals.values())item.span.remove()
    visuals.clear()
    if(frame)win.cancelAnimationFrame(frame)
    frame=0
  }
  function flush(){
    clearPaint()
    for(const state of roots.values())settle(state.timeline)
  }
  function hasWork(){for(const state of roots.values())if(state.timeline.glyphs.length)return true;return false}
  function clipping(root){
    let left=0,top=0,right=win.innerWidth,bottom=win.innerHeight
    for(let element=root;element&&element!==doc.body;element=element.parentElement){
      const s=win.getComputedStyle(element)
      if(/auto|scroll|hidden|clip/.test(s.overflow+s.overflowX+s.overflowY)){
        const r=element.getBoundingClientRect()
        left=Math.max(left,r.left);right=Math.min(right,r.right);top=Math.max(top,r.top);bottom=Math.min(bottom,r.bottom)
      }
    }
    return {left,top,right,bottom}
  }
  function paint(){
    if(disposed)return
    if(!permitted()){flush();return}
    const time=now(),all=[]
    for(const [root,state] of roots){
      if(!root.isConnected||!root.matches(STREAM)){dropRoot(root);continue}
      for(const glyph of activeGlyphs(state.timeline,time))all.push({glyph,state,root})
    }
    // Old characters become native immediately; expensive overlays remain bounded.
    const work=all.slice(-MAX_GLYPHS),keep=new Set(),ranges=[]
    const geometry=new Map(),computed=new Map(),origins=new Map(),prepared=[]
    // Read every Range and ancestor style before writing any overlay styles.
    // Interleaving these operations would force layout once per animated glyph.
    for(const {glyph,state,root} of work){
      const found=glyphRange(doc,state.entries,glyph)
      if(!found)continue
      const lineRects=found.range.getClientRects?.()
      if(lineRects?.length>1&&Array.from(lineRects).some(rect=>Math.abs(rect.top-lineRects[0].top)>2)){
        if(!nativeHandled.has(glyph)){nativeHandled.add(glyph);options.onNativeFallback?.(found.parent)}
        continue
      }
      ranges.push(found.range);keep.add(glyph)
      let clip=geometry.get(root)
      if(!clip){clip=clipping(root);geometry.set(root,clip)}
      let cs=computed.get(found.parent)
      if(!cs){
        const live=win.getComputedStyle(found.parent)
        cs=Object.fromEntries(['fontFamily','fontSize','fontWeight','fontStyle','fontVariant','fontFeatureSettings','fontVariationSettings','fontKerning','fontStretch','textTransform','letterSpacing','direction','textDecoration','color'].map(key=>[key,live[key]]))
        computed.set(found.parent,cs)
      }
      let origin={left:0,top:0}
      if(state.layer){
        origin=origins.get(root)
        if(!origin){origin=state.layer.getBoundingClientRect();origins.set(root,origin)}
      }
      prepared.push({glyph,rect:found.range.getBoundingClientRect?.(),cs,clip,origin,destination:state.layer??layer})
    }
    for(const {glyph,rect,cs,clip,origin,destination} of prepared){
      let visual=visuals.get(glyph)
      if(!visual){
        const span=doc.createElement('span');span.className='lumina-glyph';span.textContent=glyph.text
        span.dataset.luminaGlyph='';destination.append(span)
        visual={span,index:sequence++};visuals.set(glyph,visual)
      }
      const {span,index}=visual
      const elapsed=time-glyph.at
      if(elapsed<0){span.style.visibility='hidden';continue}
      // Native Range geometry preserves line wrapping and Unicode shaping boundaries.
      if(!rect || rect.width===0 || rect.height===0){span.style.visibility='hidden';continue}
      if(rect.bottom<=clip.top||rect.top>=clip.bottom||rect.right<=clip.left||rect.left>=clip.right){span.style.visibility='hidden';continue}
      const strength=config.intensity/100
      const progress=config.revealEnabled?ease(bounded(elapsed/config.duration),config.easing):1
      const tint=accent(config,index), colorProgress=config.colorEnabled?bounded(elapsed/config.colorDuration):1
      const glow=config.glowEnabled?(1-bounded(elapsed/config.glowDuration))*strength*config.glowStrength/100:0
      Object.assign(span.style,{
        visibility:'visible',left:`${rect.left-origin.left}px`,top:`${rect.top-origin.top}px`,height:`${rect.height}px`,
        fontFamily:cs.fontFamily,fontSize:cs.fontSize,fontWeight:cs.fontWeight,fontStyle:cs.fontStyle,
        fontVariant:cs.fontVariant,letterSpacing:cs.letterSpacing,lineHeight:`${rect.height}px`,
        fontFeatureSettings:cs.fontFeatureSettings,fontVariationSettings:cs.fontVariationSettings,fontKerning:cs.fontKerning,fontStretch:cs.fontStretch,textTransform:cs.textTransform,
        direction:cs.direction,textDecoration:cs.textDecoration,
        color:config.colorEnabled?`color-mix(in srgb, ${tint} ${(1-colorProgress)*strength*100}%, ${cs.color})`:cs.color,
        opacity:String(progress),transform:`translateY(${(1-progress)*config.offsetY*strength}px)`,
        filter:config.revealEnabled&&config.blur?`blur(${(1-progress)*config.blur*strength}px)`:'none',
        textShadow:glow>0?`0 0 ${config.glowRadius}px color-mix(in srgb, ${tint} ${glow*100}%, transparent)`:'none',
        clipPath:`inset(${Math.max(0,clip.top-rect.top)}px ${Math.max(0,rect.right-clip.right)}px ${Math.max(0,rect.bottom-clip.bottom)}px ${Math.max(0,clip.left-rect.left)}px)`,
      })
    }
    for(const [glyph,visual] of visuals)if(!keep.has(glyph)){visual.span.remove();visuals.delete(glyph)}
    if(ranges.length)registry.set(id,new win.Highlight(...ranges));else registry.delete(id)
    if(all.length && !frame)frame=win.requestAnimationFrame(()=>{frame=0;paint()})
    if(!all.length && frame){win.cancelAnimationFrame(frame);frame=0}
  }
  function scan(root,baseline=false){
    if(!root.isConnected||!root.matches(STREAM)){dropRoot(root);return}
    let state=roots.get(root)
    if(!state){
      state={timeline:createTimeline(),entries:[]};roots.set(root,state)
      if(root.hasAttribute('data-lumina-preview')){
        state.layer=layer.cloneNode(false)
        state.layer.dataset.luminaLocal=''
        root.append(state.layer)
      }
      if(!baseline)appendText(state.timeline,'',now(),config)
    }
    const content=collect(doc,root);state.entries=content.entries
    appendText(state.timeline,content.text,now(),config)
    if(!permitted())settle(state.timeline)
  }
  for(const root of doc.querySelectorAll(STREAM))scan(root,true)
  const observer=new win.MutationObserver(records=>{
    if(disposed)return
    const affected=new Set()
    for(const record of records){
      const element=record.target.nodeType===1?record.target:record.target.parentElement
      if(element?.closest('[data-lumina-layer]'))continue
      const root=element?.closest(STREAM)
      if(root)affected.add(root)
      if(record.type==='attributes'&&roots.has(element))affected.add(element)
      for(const node of record.addedNodes??[]){
        if(node.nodeType!==1||node.matches('[data-lumina-layer]'))continue
        if(node.matches(STREAM))affected.add(node)
        for(const child of node.querySelectorAll(STREAM))affected.add(child)
      }
    }
    let removed=false
    for(const [root] of roots)if(!root.isConnected){dropRoot(root);removed=true}
    if(!affected.size&&!removed)return
    for(const root of affected)scan(root)
    paint()
  })
  observer.observe(doc.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-streaming']})
  const onVisibility=()=>{if(doc.hidden)flush()},onSelection=()=>{if(!doc.getSelection()?.isCollapsed)flush()}
  const onMedia=()=>{if(media.matches)flush()}
  const onGeometry=()=>{if(hasWork())paint()}
  doc.addEventListener('visibilitychange',onVisibility)
  doc.addEventListener('selectionchange',onSelection)
  doc.addEventListener('scroll',onGeometry,true)
  win.addEventListener('resize',onGeometry)
  media?.addEventListener?.('change',onMedia)
  return {
    supported,
    configure(value){
      const wasEnabled=config.enabled;config=normalizeSettings(value)
      if(!config.enabled)flush()
      else if(!wasEnabled){for(const root of doc.querySelectorAll(STREAM)){dropRoot(root);scan(root,true)}}
      else if(hasWork())paint()
    },
    dispose(){
      if(disposed)return
      disposed=true;observer.disconnect();flush();for(const root of roots.keys())dropRoot(root);style.remove();layer.remove()
      doc.removeEventListener('visibilitychange',onVisibility);doc.removeEventListener('selectionchange',onSelection)
      doc.removeEventListener('scroll',onGeometry,true);win.removeEventListener('resize',onGeometry)
      media?.removeEventListener?.('change',onMedia)
    },
  }
}
