import {normalizeSettings} from './core.js'
/** Scoped tail scrolling: keep DSH's logical target stable while the viewport eases toward it. */
export function attachSmoothFollow(doc,options={}){
 const win=doc.defaultView,now=options.now??(()=>win.performance.now()),media=win.matchMedia?.('(prefers-reduced-motion: reduce)')
 let config=normalizeSettings(options.settings),disposed=false
 const states=new Map()
 const maximum=element=>Math.max(0,element.scrollHeight-element.clientHeight)
 function cancel(state){if(state.frame)win.cancelAnimationFrame(state.frame);state.frame=0;state.auto=null}
 function enabled(){return config.smoothFollow&&!doc.hidden&&!media?.matches}
 function blocked(state,top){return config.smoothFollow&&state.paused&&!state.readerWriting&&top>state.read()+1&&top>=maximum(state.element)-1}
 function tick(state){
  state.frame=0
  if(!state.auto||disposed)return
  if(!enabled()||state.paused||!state.flow.isConnected){cancel(state);return}
  const time=now(),elapsed=Math.min(40,Math.max(1,time-state.auto.time));state.auto.time=time
  state.auto.target=Math.min(maximum(state.element),state.auto.target)
  const gap=state.auto.target-state.read()
  if(gap<=1){state.write(state.auto.target);cancel(state);return}
  const step=Math.min(gap,Math.max(1,gap*(1-Math.exp(-elapsed/(config.followDuration/4)))))
  state.write(state.read()+step)
  state.frame=win.requestAnimationFrame(()=>tick(state))
 }
 function request(state,value){
  const top=Math.max(0,Math.min(maximum(state.element),Number(value)))
  if(!Number.isFinite(top))return
  if(state.readerWriting){cancel(state);state.write(top);return}
  if(blocked(state,top))return
  const difference=top-state.read()
  const following=enabled()&&!state.paused&&!state.dragging&&now()>=state.hold&&state.flow.closest('[data-chat-following-tail]')&&state.flow.querySelector('[data-streaming="true"],[data-lumina-buffering]')
  if(following&&top>=maximum(state.element)-1&&difference>0&&difference<=Math.min(400,state.element.clientHeight*.9)){
   if(state.auto)state.auto.target=top
   else state.auto={target:top,time:now()}
   if(!state.frame)state.frame=win.requestAnimationFrame(()=>tick(state))
  }else{
   // Repeated acknowledgement of the same logical target must not cut its animation.
   if(state.auto&&following&&Math.abs(top-state.auto.target)<=1)return
   cancel(state);state.write(top)
  }
 }
 function disconnect(state){
  cancel(state)
  if(state.patchedTop){if(state.ownTop)Object.defineProperty(state.element,'scrollTop',state.ownTop);else delete state.element.scrollTop}
  if(state.patchedTo){if(state.ownTo)Object.defineProperty(state.element,'scrollTo',state.ownTo);else delete state.element.scrollTo}
  states.delete(state.element)
 }
 function connect(flow){
  let element=flow.parentElement
  while(element&&element!==doc.body){if(/auto|scroll/.test(win.getComputedStyle(element).overflowY))break;element=element.parentElement}
  if(!element||element===doc.body||states.get(element)?.flow===flow)return
  if(states.has(element))disconnect(states.get(element))
  let proto=element,descriptor
  while(proto&&!descriptor){descriptor=Object.getOwnPropertyDescriptor(proto,'scrollTop');proto=Object.getPrototypeOf(proto)}
  if(!descriptor?.get||!descriptor?.set)return
  const state={element,flow,read:()=>descriptor.get.call(element),write:value=>descriptor.set.call(element,value),auto:null,frame:0,paused:false,readerWriting:false,mayResume:false,dragging:false,hold:0,readerUntil:0,ownTop:Object.getOwnPropertyDescriptor(element,'scrollTop'),ownTo:Object.getOwnPropertyDescriptor(element,'scrollTo')}
  state.top=state.read()
  try{
   Object.defineProperty(element,'scrollTop',{configurable:true,get(){return state.auto?.target??state.read()},set(value){request(state,value)}});state.patchedTop=true
   const originalTo=element.scrollTo
   if(typeof originalTo==='function'){
    Object.defineProperty(element,'scrollTo',{configurable:true,writable:true,value:function(...args){
     const value=typeof args[0]==='object'?args[0]?.top:args[1]
     if(value===undefined)return originalTo.apply(this,args)
     const left=typeof args[0]==='object'?args[0]?.left:args[0]
     if(left!==undefined)this.scrollLeft=left
     request(state,value)
    }});state.patchedTo=true
   }
  }catch{if(state.patchedTop){if(state.ownTop)Object.defineProperty(element,'scrollTop',state.ownTop);else delete element.scrollTop}return}
  states.set(element,state)
 }
 function discover(node){if(node.nodeType!==1||node.closest('[data-lumina-layer]'))return;if(node.matches('[data-chat-flow]'))connect(node);for(const flow of node.querySelectorAll('[data-chat-flow]'))connect(flow)}
 for(const flow of doc.querySelectorAll('[data-chat-flow]'))connect(flow)
 function scroll(event){
  const state=states.get(event.target);if(!state)return
  const top=state.read(),delta=top-state.top;state.top=top
  if(!state.auto&&delta<0&&(state.dragging||now()<state.readerUntil)){state.paused=true;cancel(state)}
  if(state.paused&&state.mayResume&&maximum(state.element)-top<=1){state.paused=false;state.mayResume=false}
 }
 function nearestScroller(target){for(let e=target?.nodeType===1?target:target?.parentElement;e&&e!==doc.body;e=e.parentElement)if(/auto|scroll/.test(win.getComputedStyle(e).overflowY)&&e.scrollHeight>e.clientHeight)return e;return null}
 function intent(event){
  const nav=['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' ','Escape']
  if(event.type==='keydown'&&!nav.includes(event.key))return
  for(const state of states.values()){
   const button=event.target?.closest?.('button')
   const returnToBottom=event.type==='pointerdown'&&button&&state.element.parentElement?.contains(button)&&/底部|最新|bottom/i.test((button.getAttribute('aria-label')??'')+' '+button.textContent)
   if(returnToBottom){cancel(state);state.paused=false;state.mayResume=true;state.hold=now()+220;continue}
   if(!state.element.contains(event.target)&&event.target!==doc&&!(event.type==='keydown'&&event.target===doc.body))continue
   if(event.type==='wheel'&&nearestScroller(event.target)!==state.element)continue
   cancel(state);state.hold=now()+220;state.readerUntil=now()+1600
   if(event.type==='wheel'){
    if(event.ctrlKey||Math.abs(event.deltaX)>Math.abs(event.deltaY))continue
    if(event.deltaY<0){state.paused=true;state.mayResume=false}else if(event.deltaY>0)state.mayResume=true
   }else if(event.type==='keydown'){
    if(['ArrowUp','PageUp','Home'].includes(event.key)){state.paused=true;state.mayResume=false}else if(['ArrowDown','PageDown','End',' '].includes(event.key))state.mayResume=true
   }else{state.dragging=true;state.mayResume=true}
  }
 }
 const release=()=>{for(const state of states.values())if(state.dragging){state.dragging=false;state.readerUntil=now()+1600}}
 const stop=()=>{for(const state of states.values())cancel(state)}
 const observer=new win.MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)discover(node);for(const state of [...states.values()])if(!state.flow.isConnected||!state.element.isConnected)disconnect(state)})
 observer.observe(doc.body,{childList:true,subtree:true});doc.addEventListener('scroll',scroll,true)
 for(const name of ['wheel','pointerdown','touchstart','keydown'])doc.addEventListener(name,intent,{capture:true,passive:true})
 for(const name of ['pointerup','pointercancel','touchend','touchcancel'])doc.addEventListener(name,release,{capture:true,passive:true})
 doc.addEventListener('visibilitychange',stop);win.addEventListener('blur',stop);media?.addEventListener?.('change',stop)
 return {
  readerWrite(element,operation){const state=states.get(element);if(!state)return operation();cancel(state);state.readerWriting=true;try{return operation()}finally{state.readerWriting=false}},
  configure(value){config=normalizeSettings(value);if(!config.smoothFollow){stop();for(const state of states.values()){state.paused=false;state.mayResume=false}}},
  dispose(){if(disposed)return;disposed=true;observer.disconnect();for(const state of [...states.values()])disconnect(state);doc.removeEventListener('scroll',scroll,true);for(const name of ['wheel','pointerdown','touchstart','keydown'])doc.removeEventListener(name,intent,true);for(const name of ['pointerup','pointercancel','touchend','touchcancel'])doc.removeEventListener(name,release,true);doc.removeEventListener('visibilitychange',stop);win.removeEventListener('blur',stop);media?.removeEventListener?.('change',stop)},
 }
}
