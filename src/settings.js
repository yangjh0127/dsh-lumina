import {DEFAULTS,STORAGE_KEY,normalizeSettings} from './core.js'
export function parseConfiguration(text){
  if(typeof text!=='string'||text.length>32768)throw new Error('配置文件过大，请选择 Lumina 导出的 JSON 文件。')
  const value=JSON.parse(text)
  if(value?.plugin!=='dsh-lumina'||value.version!==1||!value.settings||typeof value.settings!=='object'||Array.isArray(value.settings))throw new Error('请选择 Lumina v1 配置文件。')
  return normalizeSettings(value.settings)
}
export function createSettingsStore(win){
  let value=normalizeSettings(DEFAULTS)
  try{value=normalizeSettings(JSON.parse(win.localStorage.getItem(STORAGE_KEY)))}catch{}
  const listeners=new Set()
  return {
    get:()=>value,
    subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener)},
    set(patch){
      value=normalizeSettings({...value,...patch})
      let persisted=true
      try{win.localStorage.setItem(STORAGE_KEY,JSON.stringify(value))}catch{persisted=false}
      for(const listener of listeners)listener()
      return persisted
    },
    reset(){return this.set(DEFAULTS)},
  }
}
export const PRESETS={
  soft:{...DEFAULTS,mode:'soft',speed:85,intensity:35,offsetY:1,blur:.5,duration:240,colorEnabled:false,glowEnabled:false},
  glow:{...DEFAULTS},
  aurora:{...DEFAULTS,mode:'aurora',intensity:85,duration:450,offsetY:5,blur:3,colorMode:'gradient',colorA:'#60c7fa',colorB:'#b18aff',colorC:'#f5a1d6',colorSpread:8,colorDuration:900,glowRadius:16,glowStrength:80,glowDuration:900},
}
