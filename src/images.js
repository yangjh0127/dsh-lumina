import {normalizeSettings} from './core.js'
const SCOPE='[data-chat-flow],[data-streaming="true"],[data-lumina-buffering]'
const HIDDEN='[hidden],[data-lumina-queued],[data-lumina-cell-queued]'
/** Image placeholders live in a separate layer; React retains ownership of every image. */
export function attachImageSkeletons(doc,options={}){
 const win=doc.defaultView,images=new Map()
 let config=normalizeSettings(options.settings),frame=0,disposed=false
 const style=doc.createElement('style')
 style.textContent=`[data-lumina-image-loading]{color:transparent!important}[data-lumina-image-unsized]{width:240px;max-width:100%;height:144px;object-fit:contain}.lumina-image-layer{position:fixed;inset:0;pointer-events:none;z-index:8;overflow:hidden;contain:strict}.lumina-image-skeleton{position:absolute;overflow:hidden;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#7c8294) 14%,var(--dsw-alias-bg-base,#f5f6fa));contain:strict}.lumina-image-skeleton::after{content:'';position:absolute;inset:0;transform:translateX(-100%);background:linear-gradient(100deg,transparent 15%,color-mix(in srgb,var(--dsw-alias-bg-base,#fff) 70%,transparent) 50%,transparent 85%);animation:lumina-image-shimmer 1.5s ease-in-out infinite}.lumina-image-skeleton[data-state=error]{display:grid;place-items:center;font:12px/1.5 sans-serif;color:var(--dsw-alias-label-secondary,#777)}.lumina-image-skeleton[data-state=error]::after{display:none}@keyframes lumina-image-shimmer{to{transform:translateX(100%)}}@media(prefers-reduced-motion:reduce){.lumina-image-skeleton::after{animation:none;transform:none}}`
 doc.head.append(style)
 const layer=doc.createElement('div');layer.className='lumina-image-layer';layer.dataset.luminaLayer='images';layer.setAttribute('aria-hidden','true');doc.body.append(layer)
 const resize=win.ResizeObserver?new win.ResizeObserver(()=>schedule()):null
 function remove(img){const state=images.get(img);if(!state)return;state.overlay.remove();images.delete(img);resize?.unobserve(img);img.removeAttribute('data-lumina-image-loading');img.removeAttribute('data-lumina-image-unsized');if(!images.size&&frame){win.cancelAnimationFrame(frame);frame=0}}
 function track(img,reset=false){
  if(disposed||!config.enabled||!img.isConnected||!img.closest(SCOPE)||!img.getAttribute('src')&&!img.getAttribute('srcset')&&!img.currentSrc&&!img.closest('picture')?.querySelector('source[srcset]')){remove(img);return}
  if(img.complete&&img.naturalWidth>0){remove(img);return}
  let state=images.get(img)
  if(!state){const overlay=doc.createElement('div');overlay.className='lumina-image-skeleton';overlay.dataset.luminaImageSkeleton='';overlay.style.display='none';layer.append(overlay);state={overlay,error:img.complete&&img.naturalWidth===0};images.set(img,state);resize?.observe(img)}
  if(reset)state.error=false
  img.setAttribute('data-lumina-image-loading','')
  schedule()
 }
 function scan(node){if(node.nodeType!==1||node.closest('[data-lumina-layer]'))return;if(node.matches('img'))track(node);for(const img of node.querySelectorAll('img'))track(img)}
 function schedule(){if(disposed||frame||doc.hidden||!images.size)return;frame=win.requestAnimationFrame(paint)}
 function paint(){
  frame=0
  for(const [img,state] of images){
   if(!img.isConnected||!img.closest(SCOPE)||img.complete&&img.naturalWidth>0){remove(img);continue}
   const overlay=state.overlay
   if(img.closest(HIDDEN)){overlay.style.display='none';continue}
   let rect=img.getBoundingClientRect(),css=win.getComputedStyle(img)
   if(css.display==='none'||css.visibility==='hidden'||Number(css.opacity||1)===0){overlay.style.display='none';continue}
   if(!img.hasAttribute('width')&&!img.hasAttribute('height')&&!img.style.width&&!img.style.height&&(rect.width<32||rect.height<32)&&!img.hasAttribute('data-lumina-image-unsized')){img.setAttribute('data-lumina-image-unsized','');rect=img.getBoundingClientRect()}
   let left=Math.max(0,rect.left),top=Math.max(0,rect.top),right=Math.min(win.innerWidth,rect.right),bottom=Math.min(win.innerHeight,rect.bottom)
   for(let parent=img.parentElement;parent&&parent!==doc.body;parent=parent.parentElement){const computed=win.getComputedStyle(parent);if(computed.display==='none'||computed.visibility==='hidden'||Number(computed.opacity||1)===0){right=left;break}if(/auto|scroll|hidden|clip/.test(computed.overflow+computed.overflowX+computed.overflowY)){const bounds=parent.getBoundingClientRect();left=Math.max(left,bounds.left);top=Math.max(top,bounds.top);right=Math.min(right,bounds.right);bottom=Math.min(bottom,bounds.bottom)}}
   overlay.dataset.state=state.error?'error':'loading';overlay.textContent=state.error?'图片加载失败':''
   Object.assign(overlay.style,{display:right>left&&bottom>top?(state.error?'grid':'block'):'none',left:`${left}px`,top:`${top}px`,width:`${Math.max(0,right-left)}px`,height:`${Math.max(0,bottom-top)}px`})
  }
 }
 const observer=new win.MutationObserver(records=>{
  for(const record of records){const element=record.target.nodeType===1?record.target:record.target.parentElement;if(element?.closest('[data-lumina-layer]'))continue
   if(record.type==='attributes'){
    if(element.matches('img')&&['src','srcset','sizes'].includes(record.attributeName))track(element,true)
    else if(element.matches('source')&&element.closest('picture'))for(const img of element.closest('picture').querySelectorAll('img'))track(img,true)
    else schedule()
   }else{for(const node of record.addedNodes)scan(node);if(element?.matches('picture'))for(const img of element.querySelectorAll('img'))track(img,true)}
  }
  for(const img of images.keys())if(!img.isConnected)remove(img)
 })
 observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['src','srcset','sizes','class','hidden','data-lumina-queued','data-lumina-cell-queued']})
 const loaded=event=>{if(event.target?.matches?.('img')){if(event.target.naturalWidth>0)remove(event.target);else track(event.target)}},failed=event=>{const img=event.target;if(!img?.matches?.('img'))return;track(img);const state=images.get(img);if(state){state.error=true;schedule()}},visibility=()=>{if(doc.hidden){if(frame)win.cancelAnimationFrame(frame);frame=0;layer.style.display='none'}else{layer.style.display='';schedule()}}
 doc.addEventListener('load',loaded,true);doc.addEventListener('error',failed,true);doc.addEventListener('scroll',schedule,{capture:true,passive:true});doc.addEventListener('visibilitychange',visibility);win.addEventListener('resize',refresh,{passive:true})
 function refresh(){if(config.enabled)scan(doc.body);schedule()}
 scan(doc.body)
 return {configure(value){config=normalizeSettings(value);if(!config.enabled)for(const img of [...images.keys()])remove(img);else scan(doc.body)},dispose(){if(disposed)return;disposed=true;observer.disconnect();resize?.disconnect();if(frame)win.cancelAnimationFrame(frame);frame=0;for(const img of [...images.keys()])remove(img);layer.remove();style.remove();doc.removeEventListener('load',loaded,true);doc.removeEventListener('error',failed,true);doc.removeEventListener('scroll',schedule,true);doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('resize',refresh)}}
}
