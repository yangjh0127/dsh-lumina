import {normalizeSettings} from './core.js'
import {NON_BODY,isResponseBody} from './output-scope.js'
const ROOT='[data-streaming="true"],[data-lumina-buffering]'
const SKIP=NON_BODY+',script,style,template,textarea,input,select,[contenteditable="true"],[data-lumina-layer],[data-lumina-buffer-ui]'
const ATOMIC='hr,img,svg,canvas,video,audio,iframe,object,embed,math,mjx-container,.katex'
const META='[data-code-block-banner],[data-text-interaction-exclude]'
const MARKDOWN='[class*="markdown"],[data-markdown-variant="default"]'
const body=element=>isResponseBody(element)&&!element.closest(SKIP)
const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'})
/** A reversible presentation queue; native text nodes retain their complete received source here. */
export function attachOutputBuffer(doc,options={}){
 const win=doc.defaultView,now=options.now??(()=>win.performance.now()),roots=new Map()
 let config=normalizeSettings(options.settings),frame=0,disposed=false
 const dataDescriptor=Object.getOwnPropertyDescriptor(win.CharacterData.prototype,'data'),read=node=>dataDescriptor.get.call(node),write=(node,value)=>dataDescriptor.set.call(node,value)
 const patches=new Map()
 function unpatch(node){const values=patches.get(node);if(!values)return;for(const [key,descriptor] of values){if(descriptor)Object.defineProperty(node,key,descriptor);else delete node[key]}patches.delete(node)}
 function patch(state,node){
  if(patches.has(node))return
  const values=new Map(),get=()=>state.nodes.get(node)?.source??read(node),set=value=>{const entry=state.nodes.get(node);if(entry)entry.source=String(value);write(node,String(value))}
  for(const key of ['data','nodeValue','textContent']){const descriptor=Object.getOwnPropertyDescriptor(node,key);if(descriptor)continue;try{Object.defineProperty(node,key,{configurable:true,get,set});values.set(key,descriptor)}catch{}}
  if(!Object.hasOwn(node,'length'))try{Object.defineProperty(node,'length',{configurable:true,get:()=>get().length});values.set('length',undefined)}catch{}
  for(const name of ['appendData','insertData','deleteData','replaceData','substringData']){const descriptor=Object.getOwnPropertyDescriptor(node,name);if(descriptor)continue;const native=node[name];try{Object.defineProperty(node,name,{configurable:true,writable:true,value:function(...args){const copy=doc.createTextNode(get()),result=native.apply(copy,args);if(name!=='substringData')set(read(copy));return result}});values.set(name,descriptor)}catch{}}
  patches.set(node,values)
 }
 const style=doc.createElement('style');style.textContent='[data-lumina-queued]{display:none!important}[data-lumina-cell-queued]{visibility:hidden!important}';doc.head.append(style)
 const enabled=()=>config.enabled&&config.rhythmEnabled&&config.bufferedOutput
 function pending(state){return state.index<state.boundaries.length}
 function render(state,full=false){
  if(!full){
   while(state.renderCursor<state.entries.length){const entry=state.entries[state.renderCursor];if(entry.start>=state.visible)break;const value=entry.source.slice(0,Math.max(0,state.visible-entry.start));if(read(entry.node)!==value)write(entry.node,value);entry.rendered=value;if(entry.end<=state.visible)state.renderCursor++;else break}
   while(state.blockCursor<state.waitingBlocks.length&&(state.visible>=state.source.length||state.waitingBlocks[state.blockCursor].start<state.visible))revealBlock(state.waitingBlocks[state.blockCursor++].element)
   return
  }
  state.renderCursor=0;state.waitingBlocks=[];state.blockCursor=0
  for(const entry of state.entries){const value=entry.source.slice(0,Math.max(0,state.visible-entry.start));if(read(entry.node)!==value)write(entry.node,value);entry.rendered=value}
  while(state.renderCursor<state.entries.length&&state.entries[state.renderCursor].end<=state.visible)state.renderCursor++
  for(const [element,bounds] of state.blocks){const waiting=state.visible<state.source.length&&bounds.start>=state.visible;const key=element.matches('td,th')?'data-lumina-cell-queued':'data-lumina-queued';if(waiting!==element.hasAttribute(key))element.toggleAttribute(key,waiting);if(waiting)state.waitingBlocks.push({element,start:bounds.start})}
  state.waitingBlocks.sort((a,b)=>a.start-b.start)
 }
 function revealBlock(element){element.removeAttribute('data-lumina-queued');element.removeAttribute('data-lumina-cell-queued')}
 function restore(state){
  for(const entry of state.entries)if(read(entry.node)===entry.rendered){write(entry.node,entry.source);entry.rendered=entry.source}
  for(const element of state.blocks.keys())revealBlock(element)
  for(const entry of state.entries)unpatch(entry.node)
  state.root.removeAttribute('data-lumina-buffering');win.clearTimeout(state.timer);state.timer=0
  state.visible=state.source.length;state.index=state.boundaries.length;state.credit=0
 }
 function cleanup(state){restore(state);roots.delete(state.root)}
 function snapshot(state,baseline=false){
  const entries=[],nodes=new Map(),blocks=new Map(),walker=doc.createTreeWalker(state.root,5,{acceptNode(node){if(node.nodeType===1&&node.matches(ROOT)&&node!==state.root)return 2;const element=node.nodeType===1?node:node.parentElement;if(element?.closest(SKIP+','+META)||element?.parentElement?.closest(ATOMIC))return 2;return 1}})
  const mixed=new Set()
  for(const live of state.root.querySelectorAll(NON_BODY))for(let parent=live.parentElement;parent&&parent!==state.root;parent=parent.parentElement)mixed.add(parent)
  let node,source=''
  while((node=walker.nextNode())){
   if(node.nodeType===1){
    if(!body(node))continue
    // Gate every content container, including renderer wrappers and inline decorations.
    // Markdown roots and mixed live-output containers must never hide their realtime children.
    if(!node.matches(MARKDOWN)&&!mixed.has(node))blocks.set(node,{start:source.length,end:source.length})
    if(node.matches(ATOMIC)){blocks.set(node,{start:source.length,end:source.length+1});source+='\ufffc'}
    continue
   }
   if(!read(node)&&!state.nodes.has(node)||!body(node.parentElement)||node.parentElement?.closest('button'))continue
   const previous=state.nodes.get(node)
   const value=previous&&read(node)===previous.rendered?previous.source:read(node)
   const entry={node,source:value,rendered:read(node),start:source.length,end:source.length+value.length};entries.push(entry);nodes.set(node,entry);source+=value

  }
  for(const element of state.blocks.keys())if(!blocks.has(element))revealBlock(element)
  for(const [node,entry] of state.nodes)if(!nodes.has(node)){if(read(node)===entry.rendered)write(node,entry.source);unpatch(node)}
  const old=state.source,wasPending=pending(state),appending=source.startsWith(old)
  if(source!==old){
   let start=0
   if(appending&&old.length){start=state.lastBoundary;state.boundaries.pop()}
   else state.boundaries=[]
   for(const part of segmenter.segment(source.slice(start))){state.lastBoundary=start+part.index;state.boundaries.push(start+part.index+part.segment.length)}
   if(!appending){let common=0;while(common<Math.min(old.length,source.length)&&old[common]===source[common])common++;state.visible=Math.min(state.visible,common)}
  }
  state.source=source;state.entries=entries;state.nodes=nodes;state.blocks=blocks
  if(enabled()&&!state.bypass)for(const entry of entries)patch(state,entry.node)
  if(baseline||state.bypass||!enabled()){state.visible=source.length;state.index=state.boundaries.length;render(state,true);return}
  // Binary-search the already displayed boundary after Markdown reparsing.
  let lo=0,hi=state.boundaries.length;while(lo<hi){const mid=(lo+hi)>>>1;if(state.boundaries[mid]<=state.visible)lo=mid+1;else hi=mid}state.index=lo;state.visible=lo?state.boundaries[lo-1]:0
  if(pending(state)){win.clearTimeout(state.timer);state.timer=0;state.root.setAttribute('data-lumina-buffering','');if(!wasPending){state.last=now();state.credit=0}}
  render(state,true)
 }
 function discover(root,baseline=false){
  if(!root.isConnected||root.closest(SKIP))return
  if(roots.has(root)){snapshot(roots.get(root));return}
  const state={root,source:'',entries:[],nodes:new Map(),blocks:new Map(),boundaries:[],lastBoundary:0,visible:0,index:0,credit:0,last:now(),lastEmit:0,timer:0,bypass:false}
  roots.set(root,state);snapshot(state,baseline)
 }
 function finish(state){
  if(state.root.matches('[data-streaming="true"]')){win.clearTimeout(state.timer);state.timer=0;state.root.removeAttribute('data-lumina-buffering');return}
  const tail=Math.max(config.duration,config.colorDuration,config.glowDuration)+40
  if(enabled()&&!state.bypass&&state.lastEmit&&now()-state.lastEmit<tail)state.root.setAttribute('data-lumina-buffering','')
  if(!state.timer)state.timer=win.setTimeout(()=>cleanup(state),tail)
 }
 function schedule(){if(disposed||frame||doc.hidden||!doc.getSelection()?.isCollapsed)return;for(const state of roots.values())if(pending(state)&&!state.bypass){frame=win.requestAnimationFrame(tick);break}}
 function tick(){
  frame=0;if(disposed||doc.hidden)return
  const time=now()
  for(const state of [...roots.values()]){
   if(!state.root.isConnected){cleanup(state);continue}
   if(!pending(state)||state.bypass){finish(state);continue}
   const elapsed=Math.max(0,Math.min(100,time-state.last));state.last=time
   state.credit+=elapsed*config.speed/1000
   let changed=false
   while(state.credit>=1&&pending(state)){
    state.visible=state.boundaries[state.index++];state.credit-=1;changed=true
   }
   if(changed){state.lastEmit=time;render(state)}
   if(!pending(state)){state.credit=0;finish(state)}
  }
  schedule()
 }
 function flush(){for(const state of roots.values()){state.bypass=true;restore(state)}if(frame)win.cancelAnimationFrame(frame);frame=0}
 const observer=new win.MutationObserver(records=>{
  if(disposed)return
  const affected=new Set(),added=new Set()
  for(const record of records){
   const parent=record.target.nodeType===1?record.target:record.target.parentElement
   if(parent?.closest(SKIP))continue
   if(record.type==='characterData'){
    const root=parent?.closest(ROOT),state=roots.get(root),entry=state?.nodes.get(record.target)
    if(entry&&read(record.target)===entry.rendered)continue
   }
   const root=parent?.closest(ROOT);if(root)affected.add(root)
   if(record.type==='attributes'&&roots.has(record.target))affected.add(record.target)
   for(const node of record.addedNodes??[]){if(node.nodeType!==1||node.closest(SKIP))continue;if(node.matches('[data-streaming="true"]'))added.add(node);for(const child of node.querySelectorAll('[data-streaming="true"]'))added.add(child)}
  }
  for(const root of added)discover(root)
  for(const root of affected){if(roots.has(root))snapshot(roots.get(root));else if(root.matches('[data-streaming="true"]'))discover(root)}
  for(const state of [...roots.values()])if(!state.root.isConnected)cleanup(state);else if(!pending(state))finish(state)
  schedule()
 })
 for(const root of doc.querySelectorAll('[data-streaming="true"]'))discover(root,true)
 observer.observe(doc.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-streaming']})
 const onVisibility=()=>{if(doc.hidden){if(frame)win.cancelAnimationFrame(frame);frame=0}else{for(const state of roots.values())state.last=now();schedule()}}
 const onSelection=()=>{if(!doc.getSelection()?.isCollapsed){if(frame)win.cancelAnimationFrame(frame);frame=0}else{for(const state of roots.values())state.last=now();schedule()}}
 doc.addEventListener('selectionchange',onSelection);doc.addEventListener('visibilitychange',onVisibility)
 return {flush,configure(value){config=normalizeSettings(value);if(!enabled())flush();else schedule()},dispose(){if(disposed)return;disposed=true;observer.disconnect();flush();for(const state of roots.values())restore(state);roots.clear();style.remove();doc.removeEventListener('selectionchange',onSelection);doc.removeEventListener('visibilitychange',onVisibility)}}
}
