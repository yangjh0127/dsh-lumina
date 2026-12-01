import {normalizeSettings,createTimeline,appendText,activeGlyphs,settle} from './core.js'

import {REALTIME_OBJECT} from './output-scope.js'

let serial=0
const STREAM='[data-streaming="true"],[data-lumina-buffering]'
const THOUGHT='[data-markdown-variant="compact"],.lcKema_summary'
const ROOT=STREAM+','+THOUGHT+',code'
const streaming=root=>root.matches(STREAM)||Boolean((root.matches(THOUGHT)||root.matches('code')&&root.closest('[class*="markdown"],'+THOUGHT))&&root.closest(STREAM))
// Complex objects use the native glow renderer (rich.js), rather than text clones.
const SKIP=REALTIME_OBJECT+',svg,img,canvas,video,kbd,samp,math,mjx-container,.katex,[class*="katex"],[data-turn-process-inline],button,textarea,script,style,[aria-hidden="true"],[data-lumina-layer],[data-lumina-queued],[data-lumina-cell-queued],[hidden],[data-code-block-banner],[data-text-interaction-exclude]'
const MAX_GLYPHS=240
const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'})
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
  const nativeData=Object.getOwnPropertyDescriptor(doc.defaultView.CharacterData.prototype,'data')
  let text='',node,previousBlock=null
  while((node=walker.nextNode())) {
    const parent=node.parentElement
    const visible=nativeData.get.call(node)
    if(parent?.closest(ROOT)!==root)continue
    if(!visible || !parent || parent.closest(root.matches('.lcKema_summary')?SKIP.replace('button,',''):SKIP) || !parent.closest('[class*="markdown"],'+THOUGHT))continue
    // Inline formatting is not a textual change. Only actual block boundaries separate words.
    const block=parent.closest('p,h1,h2,h3,h4,h5,h6,li,blockquote,td,th')
    if(entries.length&&block!==previousBlock)text+='\n'
    entries.push({node,start:text.length,end:text.length+visible.length})
    text+=visible
    previousBlock=block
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
  let config=normalizeSettings(options.settings),disposed=false,frame=0,sequence=0,geometryEpoch=0
  const now=options.now??(()=>win.performance.now())
  const registry=win.CSS?.highlights
  const supported=Boolean(registry && win.Highlight && doc.createRange && win.Intl?.Segmenter)
  const id=`dsh-lumina-${++serial}`, roots=new Map(),codeOwners=new WeakMap()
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
  const visuals=new Map(),rangeCache=new WeakMap(),runParts=new WeakMap(),styledCache=new WeakMap(),colorIndices=new WeakMap();let configRevision=0
  const highlight=new win.Highlight();let previousRanges=[]
  function requestPaint(){if(!frame&&!disposed)frame=win.requestAnimationFrame(()=>{frame=0;paint()})}
  function writeStyle(visual,values){for(const [key,value] of Object.entries(values))if(visual.lastStyle[key]!==value){visual.span.style[key]=value;visual.lastStyle[key]=value}}
  const resizeObserver=win.ResizeObserver?new win.ResizeObserver(()=>{geometryEpoch++;if(hasWork())requestPaint()}):null
  function dropRoot(root){resizeObserver?.unobserve(root);roots.get(root)?.layer?.remove();roots.delete(root)}
  const visualKeys=new Set(['offset','computedOffset','easing','composite','opacity','filter','color','backgroundColor','textShadow','boxShadow','visibility'])
  function movingLayout(){return (doc.getAnimations?.()??[]).some(animation=>animation.playState==='running'&&(animation.effect?.getKeyframes?.()??[]).some(key=>Object.keys(key).some(name=>!visualKeys.has(name))))}
  function permitted(){return config.enabled&&!media?.matches&&!doc.hidden&&(doc.getSelection()?.isCollapsed??true)}
  function clearPaint(){
    registry.delete(id);highlight.clear();previousRanges=[]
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
  function styledRuns(state,glyph){
    const cached=styledCache.get(glyph)
    if(cached?.revision===state.revision&&cached.end===glyph.end)return cached.parts
    const groups=[],entries=state.entries
    let lo=0,hi=entries.length
    while(lo<hi){const mid=(lo+hi)>>>1;if(entries[mid].end<=glyph.start)lo=mid+1;else hi=mid}
    for(let i=lo;i<entries.length&&entries[i].start<glyph.end;i++){
      const entry=entries[i]
      const start=Math.max(entry.start,glyph.start),end=Math.min(entry.end,glyph.end)
      if(start>=end)continue
      const previous=groups.at(-1),parent=entry.node.parentElement
      if(previous&&previous.parent===parent&&previous.end===start)previous.end=end
      else groups.push({start,end,parent})
    }
    if(groups.length<=1){const result=[glyph];styledCache.set(glyph,{revision:state.revision,end:glyph.end,parts:result});return result}
    let parts=runParts.get(glyph);if(!parts){parts=new Map();runParts.set(glyph,parts)}
    const result=groups.map(({start,end})=>{const key=start+':'+end;let part=parts.get(key);if(!part){part={};parts.set(key,part)}Object.assign(part,{text:state.timeline.text.slice(start,end),start,end,at:glyph.at,duration:glyph.duration,origin:glyph});return part})
    styledCache.set(glyph,{revision:state.revision,end:glyph.end,parts:result});return result
  }
  function paint(){
    if(disposed)return
    if(!permitted()){flush();return}
    const time=now(),all=[],dynamicGeometry=movingLayout()
    for(const [root,state] of roots){
      if(!root.isConnected||!streaming(root)){dropRoot(root);continue}
      for(const glyph of activeGlyphs(state.timeline,time))for(const part of styledRuns(state,glyph))all.push({glyph:part,state,root})
    }
    // Old characters become native immediately; expensive overlays remain bounded.
    const work=all.slice(-MAX_GLYPHS),keep=new Set(),ranges=[]
    let expansionBudget=MAX_GLYPHS
    const geometry=new Map(),computed=new Map(),origins=new Map(),prepared=[]
    // Read every Range and ancestor style before writing any overlay styles.
    // Interleaving these operations would force layout once per animated glyph.
    for(const {glyph,state,root} of work){
      let cached=rangeCache.get(glyph)
      if(!cached||cached.revision!==state.revision){cached={revision:state.revision,found:glyphRange(doc,state.entries,glyph)};rangeCache.set(glyph,cached)}
      const found=cached.found
      if(!found)continue
      if(cached.geometryEpoch!==geometryEpoch||dynamicGeometry){
        const lineRects=found.range.getClientRects?.()
        cached.multiline=lineRects?.length>1&&Array.from(lineRects).some(rect=>Math.abs(rect.top-lineRects[0].top)>2)
        if(lineRects?.length===1)cached.rect=lineRects[0]
        else cached.rect=found.range.getBoundingClientRect?.()
        cached.geometryEpoch=geometryEpoch
      }
      if(cached.multiline){
        // A wrapping word must not restart a filter/opacity animation on its whole paragraph.
        if(!glyph.unit&&expansionBudget){
          let parts=runParts.get(glyph);if(!parts){parts=new Map();runParts.set(glyph,parts)}
          const units=[...segmenter.segment(glyph.text)].slice(-expansionBudget)
          expansionBudget-=units.length
          for(const unit of units){const start=glyph.start+unit.index,end=start+unit.segment.length,key='unit:'+start+':'+end;let part=parts.get(key);if(!part){part={};parts.set(key,part)}Object.assign(part,{text:unit.segment,start,end,at:glyph.at,duration:glyph.duration,origin:glyph.origin??glyph,unit:true});work.push({glyph:part,state,root})}
        }
        continue
      }
      let clip=geometry.get(root)
      if(!clip){clip=clipping(root);geometry.set(root,clip)}
      let cs=computed.get(found.parent)
      if(!cs){
        const live=win.getComputedStyle(found.parent)
        cs=Object.fromEntries(['fontFamily','fontSize','fontWeight','fontStyle','fontVariant','fontFeatureSettings','fontVariationSettings','fontKerning','fontStretch','textTransform','letterSpacing','direction','textDecoration','color','fontSynthesis','fontOpticalSizing','fontVariantLigatures','fontVariantNumeric','textRendering','WebkitFontSmoothing','WebkitTextStrokeWidth','WebkitTextStrokeColor','textShadow'].map(key=>[key,live[key]]))
        computed.set(found.parent,cs)
      }
      let origin={left:0,top:0}
      if(state.layer){
        origin=origins.get(root)
        if(!origin){origin=state.layer.getBoundingClientRect();origins.set(root,origin)}
      }
      prepared.push({glyph,range:found.range,rect:cached.rect,cs,clip,origin,destination:state.layer??layer})
    }
    for(const {glyph,range,rect,cs,clip,origin,destination} of prepared.slice(-MAX_GLYPHS)){
      ranges.push(range);keep.add(glyph)
      let visual=visuals.get(glyph)
      if(!visual){
        const span=doc.createElement('span');span.className='lumina-glyph';span.textContent=glyph.text
        span.dataset.luminaGlyph='';destination.append(span)
        const identity=glyph.origin??glyph
        if(!colorIndices.has(identity))colorIndices.set(identity,sequence++)
        visual={span,index:colorIndices.get(identity),lastStyle:{},tintRevision:-1};visuals.set(glyph,visual)
      }
      const {span,index}=visual
      if(span.textContent!==glyph.text)span.textContent=glyph.text
      const elapsed=time-glyph.at
      if(elapsed<0){writeStyle(visual,{visibility:'hidden'});continue}
      // Native Range geometry preserves line wrapping and Unicode shaping boundaries.
      if(!rect || rect.width===0 || rect.height===0){writeStyle(visual,{visibility:'hidden'});continue}
      if(rect.bottom<=clip.top||rect.top>=clip.bottom||rect.right<=clip.left||rect.left>=clip.right){writeStyle(visual,{visibility:'hidden'});continue}
      const strength=config.intensity/100
      const progress=config.revealEnabled?ease(bounded(elapsed/config.duration),config.easing):1
      if(visual.tintRevision!==configRevision){visual.tint=accent(config,index);visual.tintRevision=configRevision}
      const tint=visual.tint, colorProgress=config.colorEnabled?bounded(elapsed/config.colorDuration):1
      const glow=config.glowEnabled?(1-bounded(elapsed/config.glowDuration))*strength*config.glowStrength/100:0
      writeStyle(visual,{
        visibility:'visible',left:`${rect.left-origin.left}px`,top:`${rect.top-origin.top}px`,height:`${rect.height}px`,
        fontFamily:cs.fontFamily,fontSize:cs.fontSize,fontWeight:cs.fontWeight,fontStyle:cs.fontStyle,
        fontVariant:cs.fontVariant,letterSpacing:cs.letterSpacing,lineHeight:`${rect.height}px`,
        fontFeatureSettings:cs.fontFeatureSettings,fontVariationSettings:cs.fontVariationSettings,fontKerning:cs.fontKerning,fontStretch:cs.fontStretch,textTransform:cs.textTransform,
        direction:cs.direction,textDecoration:cs.textDecoration,
        fontSynthesis:cs.fontSynthesis,fontOpticalSizing:cs.fontOpticalSizing,fontVariantLigatures:cs.fontVariantLigatures,fontVariantNumeric:cs.fontVariantNumeric,textRendering:cs.textRendering,WebkitFontSmoothing:cs.WebkitFontSmoothing,WebkitTextStrokeWidth:cs.WebkitTextStrokeWidth,WebkitTextStrokeColor:cs.WebkitTextStrokeColor,
        color:config.colorEnabled?`color-mix(in srgb, ${tint} ${(1-colorProgress)*strength*100}%, ${cs.color})`:cs.color,
        opacity:String(progress),transform:progress<1?`translateY(${(1-progress)*config.offsetY*strength}px)`:'none',willChange:progress<1?'transform,opacity':'auto',
        filter:progress<1&&config.revealEnabled&&config.blur?`blur(${(1-progress)*config.blur*strength}px)`:'none',
        textShadow:glow>0?`${cs.textShadow&&cs.textShadow!=='none'?cs.textShadow+', ':''}0 0 ${config.glowRadius}px color-mix(in srgb, ${tint} ${glow*100}%, transparent)`:cs.textShadow||'none',
        clipPath:`inset(${Math.max(0,clip.top-rect.top)}px ${Math.max(0,rect.right-clip.right)}px ${Math.max(0,rect.bottom-clip.bottom)}px ${Math.max(0,clip.left-rect.left)}px)`,
      })
    }
    for(const [glyph,visual] of visuals)if(!keep.has(glyph)){visual.span.remove();visuals.delete(glyph)}
    if(ranges.length){
      if(ranges.length!==previousRanges.length||ranges.some((range,i)=>range!==previousRanges[i])){highlight.clear();for(const range of ranges)highlight.add(range);previousRanges=ranges}
      if(registry.get(id)!==highlight)registry.set(id,highlight)
    }else{registry.delete(id);previousRanges=[];highlight.clear()}
    if(all.length && !frame)frame=win.requestAnimationFrame(()=>{frame=0;paint()})
    if(!all.length && frame){win.cancelAnimationFrame(frame);frame=0}
  }
  function codeSeat(root){
    if(!root.matches('code'))return null
    const block=root.closest('.md-code-block')??root.closest('pre')
    const owner=block??root.closest('p,li,td,th,h1,h2,h3,h4,h5,h6,[class*="markdown"]')??root.parentElement
    if(!owner)return null
    const slot=[...owner.querySelectorAll('code')].indexOf(root)
    let seats=codeOwners.get(owner);if(!seats){seats=new Map();codeOwners.set(owner,seats)}
    return {seats,slot}
  }
  function scan(root,baseline=false){
    if(!root.isConnected||!streaming(root)){dropRoot(root);return}
    let state=roots.get(root)
    if(!state){
      const seat=codeSeat(root),saved=seat?.seats.get(seat.slot)
      const previous=saved&&(!saved.root.isConnected||saved.root===root)?saved:null
      if(previous&&previous.root!==root)dropRoot(previous.root)
      state=previous?.state??{timeline:createTimeline(),entries:[],revision:0}
      roots.set(root,state);resizeObserver?.observe(root)
      if(seat)seat.seats.set(seat.slot,{root,state})
      if(root.hasAttribute('data-lumina-preview')){
        state.layer=layer.cloneNode(false)
        state.layer.dataset.luminaLocal=''
        root.append(state.layer)
      }
      if(!baseline&&state.timeline.text===null)appendText(state.timeline,'',now(),config)
    }
    const content=collect(doc,root);state.entries=content.entries;state.revision++;geometryEpoch++
    // DSH rotates the collapsed preview to a new paragraph rather than always appending.
    if(root.matches('.lcKema_summary')&&!baseline&&state.timeline.text!==null&&!content.text.startsWith(state.timeline.text)){settle(state.timeline);state.timeline.text='';state.timeline.lastBoundary=0}
    appendText(state.timeline,content.text,now(),config)
    if(!permitted())settle(state.timeline)
  }
  for(const root of doc.querySelectorAll(ROOT))scan(root,true)
  const observer=new win.MutationObserver(records=>{
    if(disposed)return
    const affected=new Set()
    for(const record of records){
      const element=record.target.nodeType===1?record.target:record.target.parentElement
      if(element?.closest('[data-lumina-layer],[data-lumina-buffer-ui]'))continue
      geometryEpoch++
      const root=element?.closest(ROOT)
      if(root)affected.add(root)
      if(record.type==='attributes'&&roots.has(element))affected.add(element)
      for(const node of record.addedNodes??[]){
        if(node.nodeType!==1||node.matches('[data-lumina-layer],[data-lumina-queued],[data-lumina-cell-queued],[hidden],[data-code-block-banner],[data-text-interaction-exclude]'))continue
        if(node.matches(ROOT))affected.add(node)
        for(const child of node.querySelectorAll(ROOT))affected.add(child)
      }
    }
    let removed=false
    for(const [root] of roots)if(!root.isConnected){dropRoot(root);removed=true}
    if(!affected.size&&!removed)return
    for(const root of affected)scan(root)
    if(hasWork())requestPaint();else clearPaint()
  })
  observer.observe(doc.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-streaming','data-lumina-buffering','data-lumina-queued','class','style','hidden']})
  const onVisibility=()=>{if(doc.hidden)flush()},onSelection=()=>{if(!doc.getSelection()?.isCollapsed)flush()}
  const onMedia=()=>{if(media.matches)flush()}
  const onGeometry=()=>{geometryEpoch++;if(hasWork())requestPaint()}
  doc.addEventListener('visibilitychange',onVisibility)
  doc.addEventListener('selectionchange',onSelection)
  doc.addEventListener('scroll',onGeometry,true)
  win.addEventListener('resize',onGeometry)
  doc.addEventListener('load',onGeometry,true);doc.fonts?.addEventListener?.('loadingdone',onGeometry)
  media?.addEventListener?.('change',onMedia)
  return {
    supported,
    configure(value){
      const wasEnabled=config.enabled;config=normalizeSettings(value);configRevision++
      if(!config.enabled)flush()
      else if(!wasEnabled){for(const root of doc.querySelectorAll(ROOT)){dropRoot(root);scan(root,true)}}
      else if(hasWork())requestPaint()
    },
    dispose(){
      if(disposed)return
      disposed=true;observer.disconnect();resizeObserver?.disconnect();flush();for(const root of roots.keys())dropRoot(root);style.remove();layer.remove()
      doc.removeEventListener('visibilitychange',onVisibility);doc.removeEventListener('selectionchange',onSelection)
      doc.removeEventListener('scroll',onGeometry,true);win.removeEventListener('resize',onGeometry);doc.removeEventListener('load',onGeometry,true);doc.fonts?.removeEventListener?.('loadingdone',onGeometry)
      media?.removeEventListener?.('change',onMedia)
    },
  }
}
