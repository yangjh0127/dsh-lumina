import {attachImageSkeletons} from './images.js'
import {attachOutputBuffer} from './buffer.js'
import {attachSmoothFollow} from './follow.js'
import {attachRichGlow} from './rich.js'
import {attachSmoothScroll} from './scroll.js'
import {attachLumina} from './engine.js'
import {createSettingsStore} from './settings.js'
import {createUI} from './ui.js'
window.__ModuleLoader__.load({
  id:'dsh-lumina',
  factory(require){
    const React=require('react'),store=createSettingsStore(window)
    const {Page,Mark}=createUI(React,store,window)
    return {inject:['slots'],apply(ctx){
      ctx.effect(()=>{
        const buffering=attachOutputBuffer(document,{settings:store.get()})
        const images=attachImageSkeletons(document,{settings:store.get()})
        const rich=attachRichGlow(document,{settings:store.get()})
        const engine=attachLumina(document,{settings:store.get(),onNativeFallback:element=>rich.pulse(element)})
        const following=attachSmoothFollow(document,{settings:store.get()})
        const scrolling=attachSmoothScroll(document,{settings:store.get(),readerWrite:(element,operation)=>following.readerWrite(element,operation)})
        const unsubscribe=store.subscribe(()=>{buffering.configure(store.get());images.configure(store.get());engine.configure(store.get());rich.configure(store.get());scrolling.configure(store.get());following.configure(store.get())})
        const section=ctx.slots.inject('settings.section',()=>ctx.slots.register({name:'settings.section',id:'dsh-lumina',order:45,label:()=> '流光吐字'},Page))
        const icon=ctx.slots.inject('settings.section.icon',()=>ctx.slots.register({name:'settings.section.icon',id:'dsh-lumina'},Mark))
        return ()=>{unsubscribe();section?.();icon?.();buffering.dispose();images.dispose();engine.dispose();rich.dispose();scrolling.dispose();following.dispose()}
      },'dsh-lumina: streaming effects and settings')
    }}
  },
})
