import React from 'react'
import {createRoot} from 'react-dom/client'
const root=createRoot(document.getElementById('app'))
window.__luminaDisposers=[]
window.__ModuleLoader__={load(definition){
  window.__luminaModule=definition.factory(name=>{if(name==='react')return React;throw new Error(name)})
  const ctx={effect(fn){const dispose=fn();if(dispose)window.__luminaDisposers.push(dispose)},slots:{
    inject(name,fn){return fn()},
    register(options,Component){if(options.name==='settings.section')root.render(React.createElement(Component));return ()=>{}},
  }}
  window.__luminaModule.apply(ctx)
}}
window.__disposeLumina=()=>{root.unmount();for(const dispose of window.__luminaDisposers)dispose()}
