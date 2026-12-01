import {normalizeSettings} from './core.js'
/** Wheel-only easing; native Chat still owns tail following and history anchors. */
export function attachSmoothScroll(doc,options={}){
 const win=doc.defaultView,now=options.now??(()=>win.performance.now()),media=win.matchMedia?.('(prefers-reduced-motion: reduce)')
 let config=normalizeSettings(options.settings),motion=null,frame=0,disposed=false
 function cancel(){if(frame)win.cancelAnimationFrame(frame);frame=0;motion=null}
 function scroller(target){
  for(let element=target?.nodeType===1?target:target?.parentElement;element&&element!==doc.body;element=element.parentElement){
   const overflow=win.getComputedStyle(element).overflowY
   if(!/auto|scroll/.test(overflow)||element.scrollHeight<=element.clientHeight)continue
   // The nearest scrollable area wins: let nested code/tool panels handle their wheels.
   return element.matches('[data-conversation-scroll]')||element.querySelector('[data-chat-flow]')?element:null
  }
  return null
 }
 function write(element,top){const operation=()=>{element.scrollTop=top};if(options.readerWrite)options.readerWrite(element,operation);else operation()}
 function tick(){
  frame=0
  if(!motion||disposed)return
  const {element}=motion
  if(!element.isConnected||doc.hidden||media?.matches||Math.abs(element.scrollTop-motion.written)>2){cancel();return}
  const time=now(),elapsed=Math.min(40,Math.max(1,time-motion.time))
  motion.time=time
  motion.target=Math.min(Math.max(0,element.scrollHeight-element.clientHeight),motion.target)
  const gap=motion.target-element.scrollTop
  const step=Math.sign(gap)*Math.min(Math.abs(gap),Math.max(1,Math.abs(gap)*(1-Math.exp(-elapsed/(config.scrollDuration/4)))))
  const next=Math.abs(gap)<=1?motion.target:element.scrollTop+step
  write(element,next);motion.written=element.scrollTop
  if(Math.abs(motion.target-element.scrollTop)<.75){write(element,motion.target);cancel();return}
  frame=win.requestAnimationFrame(tick)
 }
 function wheel(event){
  if(disposed||!config.smoothScroll||media?.matches||doc.hidden||event.defaultPrevented||!event.cancelable||event.ctrlKey||event.metaKey||event.shiftKey||Math.abs(event.deltaX)>Math.abs(event.deltaY))return
  if(event.deltaMode===0&&(Math.abs(event.deltaY)<50||!Number.isInteger(event.deltaY))){cancel();return}
  const element=scroller(event.target)
  if(!element){cancel();return}
  const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?element.clientHeight:1)
  if(!delta)return
  const max=Math.max(0,element.scrollHeight-element.clientHeight)
  if((delta<0&&element.scrollTop<=0)||(delta>0&&element.scrollTop>=max)){cancel();return}
  if(!motion||motion.element!==element||Math.sign(delta)!==motion.direction||Math.abs(element.scrollTop-motion.written)>2){
   cancel();motion={element,target:element.scrollTop,written:element.scrollTop,time:now(),direction:Math.sign(delta)}
  }
  motion.target=Math.min(max,Math.max(0,motion.target+delta))
  event.preventDefault() // Propagation continues so DSH receives the reader's wheel intent.
  if(!frame)frame=win.requestAnimationFrame(tick)
 }
 const key=event=>{if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' ','Escape'].includes(event.key))cancel()}
 const visibility=()=>{if(doc.hidden)cancel()},preference=()=>{if(media.matches)cancel()}
 doc.addEventListener('wheel',wheel,{passive:false,capture:true})
 doc.addEventListener('pointerdown',cancel,true);doc.addEventListener('touchstart',cancel,{passive:true,capture:true});doc.addEventListener('keydown',key,true)
 doc.addEventListener('visibilitychange',visibility);win.addEventListener('blur',cancel);media?.addEventListener?.('change',preference)
 return {configure(value){config=normalizeSettings(value);if(!config.smoothScroll)cancel()},dispose(){
  disposed=true;cancel();doc.removeEventListener('wheel',wheel,true);doc.removeEventListener('pointerdown',cancel,true);doc.removeEventListener('touchstart',cancel,true);doc.removeEventListener('keydown',key,true)
  doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('blur',cancel);media?.removeEventListener?.('change',preference)
 }}
}
