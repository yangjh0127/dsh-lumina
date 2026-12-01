import {DEFAULTS} from './core.js'
import {PRESETS,parseConfiguration} from './settings.js'
import {uiCss} from './ui-css.js'

export function createUI(React,store,win){
  const {createElement:h,useEffect,useRef,useState,useSyncExternalStore}=React
  const sample='让灵感缓缓浮现，让文字自带光芒。\n\n从一束微光，到一整片星河。你好，世界 ✨\n每一个字，都有属于自己的节奏。'
  function Mark({size=20}){
    return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none','aria-hidden':true},
      h('path',{d:'M12 2.5 14.7 9.3 21.5 12 14.7 14.7 12 21.5 9.3 14.7 2.5 12 9.3 9.3Z',stroke:'currentColor',strokeWidth:1.5,strokeLinejoin:'round'}),
      h('path',{d:'m20 3 .7 1.8L22.5 5.5l-1.8.7L20 8l-.7-1.8-1.8-.7 1.8-.7Z',fill:'currentColor'}))
  }
  function Toggle({label,checked,onChange}){
    return h('label',{className:'lm-toggle'},h('span',null,label),h('input',{type:'checkbox',role:'switch',checked,onChange:e=>onChange(e.target.checked),'aria-label':label}),h('i',{'aria-hidden':true}))
  }
  function Page(){
    const config=useSyncExternalStore(store.subscribe,store.get,store.get)
    const [replay,setReplay]=useState(0),[playing,setPlaying]=useState(false),[message,setMessage]=useState('')
    const preview=useRef(null),file=useRef(null),replayTimer=useRef(0)
    const reduced=win.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const supported=Boolean(win.CSS?.highlights&&win.Highlight)
    function update(patch){
      const saved=store.set({...patch,mode:'custom'})
      if(!saved)setMessage('当前浏览器未允许本地存储；本次修改已生效，刷新后可能丢失。')
    }
    useEffect(()=>{
      const root=preview.current
      let timer=0,disposed=false,position=0
      setPlaying(true)
      root.removeAttribute('data-streaming');root.querySelector('p').textContent=''
      // Let the observer see a fresh streaming root, just like a new Assistant turn.
      timer=win.setTimeout(()=>{
        if(disposed)return
        root.setAttribute('data-streaming','true')
        const chunks=Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(sample),x=>x.segment)
        function next(){
          if(disposed)return
          const count=4+(position%4)
          root.querySelector('p').append(win.document.createTextNode(chunks.slice(position,position+count).join('')))
          position+=count
          if(position<chunks.length)timer=win.setTimeout(next,85)
          else timer=win.setTimeout(()=>{root.removeAttribute('data-streaming');setPlaying(false)},Math.max(config.catchUp,config.duration,config.glowDuration,config.colorDuration)+80)
        }
        next()
      },40)
      return ()=>{disposed=true;win.clearTimeout(timer);root.removeAttribute('data-streaming')}
    },[replay])
    useEffect(()=>{
      win.clearTimeout(replayTimer.current)
      replayTimer.current=win.setTimeout(()=>setReplay(value=>value+1),180)
      return ()=>win.clearTimeout(replayTimer.current)
    },[config])
    function range(key,label,min,max,step,unit,hint){
      const id=`lm-${key}`
      return h('div',{className:'lm-control',key},h('div',{className:'lm-control-head'},h('label',{htmlFor:id},label),h('output',{htmlFor:id},`${config[key]}${unit}`)),
        h('input',{id,type:'range',min,max,step,value:config[key],disabled:config.bufferedOutput&&key==='catchUp',style:{'--lm-range':`${(config[key]-min)/(max-min)*100}%`},onChange:e=>update({[key]:Number(e.target.value)}),'aria-label':label}),hint&&h('p',{className:'lm-hint'},hint))
    }
    function select(key,label,items){return h('label',{className:'lm-select-row'},h('span',null,label),h('select',{value:config[key],'aria-label':label,onChange:e=>update({[key]:e.target.value})},items.map(([value,text])=>h('option',{key:value,value},text))))}
    function section(number,title,subtitle,enable,children){return h('section',{className:'lm-card','data-part':enable},
      h('header',{className:'lm-card-head'},h('div',{className:'lm-step'},number),h('div',{className:'lm-card-title'},h('h2',null,title),h('p',null,subtitle)),h(Toggle,{label:`启用${title}`,checked:config[enable],onChange:value=>update({[enable]:value})})),
      h('fieldset',{className:'lm-fields',disabled:!config[enable]},children))}
    function exportConfig(){
      const blob=new win.Blob([JSON.stringify({plugin:'dsh-lumina',version:1,settings:config},null,2)],{type:'application/json'})
      const url=win.URL.createObjectURL(blob),a=win.document.createElement('a')
      a.href=url;a.download='dsh-lumina.json';a.click();win.setTimeout(()=>win.URL.revokeObjectURL(url),1000)
      setMessage('已导出当前效果配置。')
    }
    async function importConfig(event){
      try{
        const chosen=event.target.files?.[0]
        if(!chosen)return
        if(chosen.size>32768)throw new Error('配置文件不能超过 32 KB。')
        const imported=parseConfiguration(await chosen.text())
        const saved=store.set(imported)
        setMessage(saved?'配置已导入并应用。':'配置已应用，但浏览器未允许保存。')
      }catch(error){setMessage(`导入失败：${error.message}`)}
      finally{event.target.value=''}
    }
    return h('div',{className:'lm-page','data-lumina-ui':true},h('style',null,uiCss),
      h('header',{className:'lm-header'},h('div',{className:'lm-brand'},h('div',{className:'lm-brand-mark'},h(Mark,{size:28})),h('div',null,h('p',{className:'lm-eyebrow'},'DSH LUMINA'),h('h1',null,'流光吐字'),h('p',{className:'lm-subtitle'},'让每一个字，以你的方式出现。'))),
        h(Toggle,{label:'启用吐字效果',checked:config.enabled,onChange:value=>update({enabled:value})})),
      h('section',{className:'lm-preview-card','aria-label':'当前效果预览'},
        h('div',{className:'lm-preview-top'},h('div',{className:'lm-preview-label'},h(Mark,{size:15}),h('span',null,'效果预览'),h('span',{className:'lm-preview-badge'},config.mode==='custom'?'自定义组合':({soft:'柔和',glow:'流光',aurora:'华彩'}[config.mode]??'自定义组合'))),h('span',{className:'lm-preview-status'},h('i',{className:playing?'is-playing':''}),playing?'正在演绎':'演绎完成')),
        h('div',{className:'lm-preview',ref:preview,'data-lumina-preview':''},h('div',{className:'lm-preview-markdown markdown'},h('p',{style:{whiteSpace:'pre-wrap'}}))),
        h('div',{className:'lm-preview-bottom'},h('div',{className:'lm-preview-summary'},h('span',null,`${config.speed} 字/秒`),h('span',null,`强度 ${config.intensity}%`),h('span',{className:'lm-summary-note'},config.bufferedOutput?'异步匀速 · 调整自动重播':'调整参数自动重播')),h('button',{type:'button',className:'lm-replay',onClick:()=>setReplay(value=>value+1)},'↻ 重播效果'))),
      (!supported||reduced||!config.enabled)&&h('p',{className:'lm-notice',role:'status'},!supported?'当前浏览器不支持文本高亮 API，保留原生文字显示。':reduced?'系统已开启“减少动态效果”，当前使用原生文字显示。':'效果已暂停，正文使用原生文字显示；配置仍可调整。'),
      h('section',{className:'lm-presets','aria-label':'效果预设'},h('div',null,h('h2',null,'选择预设'),h('p',null,'一键开始，也可以自由组合。')),
        h('div',{className:'lm-preset-options'},...[
          ['soft','柔和','轻盈、克制'],['glow','流光','蓝紫色的呼吸'],['aurora','华彩','像极光一样展开'],
        ].map(([key,label,caption])=>h('button',{key,type:'button',className:`lm-preset ${config.mode===key?'is-active':''}`,'aria-pressed':config.mode===key,onClick:()=>store.set({...PRESETS[key],enabled:config.enabled,smoothScroll:config.smoothScroll,scrollDuration:config.scrollDuration,smoothFollow:config.smoothFollow,followDuration:config.followDuration})},h('span',{className:`lm-preset-orb lm-orb-${key}`}),h('span',null,h('strong',null,label),h('small',null,caption)))))),
      h('div',{className:'lm-section-label'},h('div',null,h('span',{className:'lm-section-index'},'01'),h('strong',null,'文字效果')),h('span',null,'四个模块，独立开关，自由叠加')),
      h('div',{className:'lm-grid'},
        section('01','吐字节奏','决定文字何时出现。','rhythmEnabled',[
          h(Toggle,{label:'异步匀速吐字',checked:config.bufferedOutput,onChange:value=>update({bufferedOutput:value})}),range('speed','吐字速度',30,180,5,' 字/秒'),range('punctuationPause','标点停顿',0,250,5,' ms'),
          range('catchUp','最大追赶延迟',100,1200,20,' ms',config.bufferedOutput?'匀速模式按字速释放，不压缩排队时间。':'突发长文本会自动加速，避免积压。'),
        ]),
        section('02','文字入场','决定每个字怎样落定。','revealEnabled',[
          range('duration','入场时长',80,1200,20,' ms'),
          range('blur','初始模糊',0,8,.25,' px'),select('easing','缓动曲线',[['ease-out','轻柔减速'],['ease-in-out','平滑起落'],['linear','匀速']]),
        ]),
        section('03','流光配色','给新字一段短暂的色彩。','colorEnabled',[
          select('colorMode','配色方式',[['solid','单色'],['gradient','三色流转'],['rainbow','彩虹色谱']]),
          h('div',{className:'lm-colors',key:'colors'},...['colorA','colorB','colorC'].map((key,index)=>h('label',{key},h('span',null,['起始色','过渡色','终点色'][index]),h('div',{className:'lm-color'},h('input',{type:'color',value:config[key],'aria-label':['起始色','过渡色','终点色'][index],onChange:e=>update({[key]:e.target.value})}),h('code',null,config[key]))))),
          range('colorDuration','色彩停留',100,1600,20,' ms'),range('colorSpread','色彩跨度',2,40,1,' 字','跨度越小，相邻文字的色彩变化越丰富。'),
        ]),
        section('04','光晕拖尾','让光缓缓散开、自然退场。','glowEnabled',[
          range('glowRadius','光晕半径',0,24,1,' px'),range('glowStrength','光晕亮度',0,100,1,'%'),range('glowDuration','拖尾时长',100,1600,20,' ms'),
        ])),
      h('section',{className:'lm-master'},h('div',null,h('h2',null,'整体强度'),h('p',null,'统一缩放位移、模糊、着色与光晕；不改变吐字节奏。')),range('intensity','效果强度',0,100,1,'%')),
      h('div',{className:'lm-section-label lm-scroll-heading'},h('div',null,h('span',{className:'lm-section-index'},'02'),h('strong',null,'滚动体验')),h('span',null,'滚轮与自动跟随，分别调整')),
      h('div',{className:'lm-scroll-grid'},h('section',{className:'lm-card'},h('header',{className:'lm-card-head'},h('div',{className:'lm-card-title'},h('h2',null,'对话滚动'),h('p',null,'鼠标滚轮平滑缓动，保留原生自动跟随与历史定位。')),h(Toggle,{label:'启用平滑滚动',checked:config.smoothScroll,onChange:value=>update({smoothScroll:value})})),h('fieldset',{className:'lm-fields',disabled:!config.smoothScroll},range('scrollDuration','滚动缓动时长',80,400,10,' ms','数值越小响应越快，越大越柔和。触控板小幅滚动、代码块内部滚动保持原生行为。'))),
      h('section',{className:'lm-card'},h('header',{className:'lm-card-head'},h('div',{className:'lm-card-title'},h('h2',null,'吐字自动跟随'),h('p',null,'上翻即暂停，只有手动滚动到真正底部才恢复。')),h(Toggle,{label:'启用吐字平滑跟随',checked:config.smoothFollow,onChange:value=>update({smoothFollow:value})})),h('fieldset',{className:'lm-fields',disabled:!config.smoothFollow},range('followDuration','自动跟随缓动时长',80,600,20,' ms','默认 240 ms。文字增长时平滑下移；手动浏览立即接管，不会被新文字拉回底部。')))),
      h('footer',{className:'lm-footer'},h('div',{className:'lm-footnote'},h('strong',null,'配置已自动保存在此浏览器'),h('p',null,'导出配置，随时带到另一台设备。')),
        h('div',{className:'lm-footer-actions'},h('button',{type:'button',onClick:exportConfig},'导出配置'),h('button',{type:'button',onClick:()=>file.current.click()},'导入配置'),h('button',{type:'button',onClick:()=>{store.reset();setMessage('已恢复流光默认效果。')}},'恢复默认'),h('input',{ref:file,type:'file',accept:'.json,application/json',hidden:true,onChange:importConfig,'aria-label':'导入 Lumina 配置'}))),
      h('p',{className:'lm-message',role:'status','aria-live':'polite'},message),
      h('p',{className:'lm-version'},'dsh-lumina · 0.1.6'))
  }
  return {Page,Mark}
}
