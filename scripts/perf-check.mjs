import {build} from 'esbuild'
import {chromium} from 'playwright'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const directory=resolve(process.env.LUMINA_PERF_OUTPUT??'work/perf')
await mkdir(directory,{recursive:true})
const baseline=resolve(process.env.LUMINA_BASELINE??directory+'/baseline/engine.js')
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-sandbox']})
const results={}
try{
 for(const [name,path] of [['before',baseline],['control',baseline],['after',resolve('src/engine.js')]]){
  const bundle=await build({entryPoints:[path],bundle:true,format:'iife',globalName:'PerfEngine',write:false,target:'chrome110'})
  const page=await browser.newPage({viewport:{width:900,height:700},deviceScaleFactor:1})
  await page.setContent('<style>body{margin:20px;font:18px/1.8 Arial;color:#353442}.markdown{width:820px}p{margin:0}</style><div data-streaming="true"><div class="markdown"><p></p></div></div>')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  await page.evaluate(()=>{
   window.testFrames=new Map();window.testTime=0;let id=0
   window.requestAnimationFrame=fn=>{testFrames.set(++id,fn);return id};window.cancelAnimationFrame=id=>testFrames.delete(id)
   window.testStats={ranges:0,rects:0,clientRects:0,styles:0,callbacks:0,scriptMs:0}
   const create=document.createRange.bind(document);document.createRange=()=>{testStats.ranges++;return create()}
   const clientRects=Range.prototype.getClientRects;Range.prototype.getClientRects=function(){testStats.clientRects++;return clientRects.call(this)}
   const rect=Range.prototype.getBoundingClientRect;Range.prototype.getBoundingClientRect=function(){testStats.rects++;return rect.call(this)}
   window.styleObserver=new MutationObserver(records=>{testStats.styles+=records.filter(r=>r.type==='attributes'&&r.target.closest('[data-lumina-layer]')).length})
   styleObserver.observe(document.body,{subtree:true,attributes:true,attributeFilter:['style']})
   window.engine=PerfEngine.attachLumina(document,{now:()=>testTime,settings:{mode:'aurora',intensity:85,blur:3,offsetY:5,duration:450,glowRadius:16,glowDuration:900,colorDuration:900}})
   document.querySelector('p').append('让文字流光闪耀保持每一帧细节'.repeat(12))
  })
  for(let frame=1;frame<=80;frame++){
   await page.evaluate(time=>{testTime=time;const frames=[...testFrames.values()];testFrames.clear();for(const fn of frames){const start=performance.now();fn(time);testStats.scriptMs+=performance.now()-start;testStats.callbacks++}},frame*16)
   if(frame===10){results[name+'Frame']=await page.evaluate(()=>[...document.querySelectorAll('[data-lumina-glyph]')].map(e=>({text:e.textContent,style:Object.fromEntries([...e.style].sort().map(k=>[k,e.style.getPropertyValue(k)]))})));await page.screenshot({path:`${directory}/${name}.png`})}
  }
  results[name]=await page.evaluate(()=>({...testStats,pendingFrames:testFrames.size,highlights:CSS.highlights.size}))
  await page.evaluate(()=>{engine.dispose();styleObserver.disconnect()});await page.close()
 }
 const identical=(await readFile(directory+'/before.png')).equals(await readFile(directory+'/after.png'))
 results.identicalFramePixels=identical
 results.identicalFrameStyles=JSON.stringify(results.beforeFrame)===JSON.stringify(results.afterFrame)
 results.baselineControlStyles=JSON.stringify(results.beforeFrame)===JSON.stringify(results.controlFrame)
 results.baselineControlPixels=(await readFile(directory+'/before.png')).equals(await readFile(directory+'/control.png'))
 delete results.beforeFrame;delete results.controlFrame;delete results.afterFrame
 assert.equal(results.identicalFrameStyles,true,'animated typography, geometry and effect values must be identical')
 assert.equal(results.after.pendingFrames,0)
 await writeFile(directory+'/results.json',JSON.stringify(results,null,2))
 console.log(JSON.stringify(results,null,2))
}finally{await browser.close()}
