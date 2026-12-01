import {build} from 'esbuild'
import {chromium} from 'playwright'
import {createServer} from 'node:http'
import {readFile,mkdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const scratch=resolve(process.env.LUMINA_TEST_OUTPUT??'work/browser-check')
await mkdir(scratch,{recursive:true})
await build({entryPoints:['test/harness.js'],bundle:true,format:'iife',outfile:`${scratch}/harness.js`})
const html='<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><title>Lumina 本地验证</title><style>body{margin:0;background:#f9f9fc}#fixture{font:18px/1.8 sans-serif;margin:24px;padding:24px;border:1px solid #ddd}</style><body><div id="app"></div><section id="fixture"></section><script src="/harness.js"></script><script src="/client.js"></script></body></html>'
const server=createServer(async(req,res)=>{try{
  if(req.url==='/'){res.setHeader('content-type','text/html; charset=utf-8');res.end(html)}
  else if(req.url==='/harness.js'){res.setHeader('content-type','text/javascript');res.end(await readFile(`${scratch}/harness.js`))}
  else if(req.url==='/client.js'){res.setHeader('content-type','text/javascript');res.end(await readFile('client.js'))}
  else{res.statusCode=404;res.end()}
}catch(error){res.statusCode=500;res.end(String(error))}})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const address=`http://127.0.0.1:${server.address().port}`
const browser=await chromium.launch({headless:true,channel:'chrome',args:['--no-sandbox']})
const page=await browser.newPage({viewport:{width:1100,height:1000},deviceScaleFactor:1})
const errors=[];page.on('pageerror',error=>errors.push(error.message))
try{
  await page.goto(address)
  await page.getByRole('heading',{name:'流光吐字',exact:true}).waitFor()
  assert.equal(await page.locator('[data-part]').count(),4)
  const initial=await page.evaluate(()=>({preview:document.querySelector('.lm-preview-card').getBoundingClientRect().top,parts:document.querySelector('.lm-grid').getBoundingClientRect().top,highlights:!!CSS.highlights}))
  assert.ok(initial.highlights);assert.ok(initial.preview<initial.parts)
  await page.getByRole('switch',{name:'异步匀速吐字',exact:true}).uncheck()
  // DSH Settings is an opaque z-index:1000 overlay. Preview effects must share
  // its stacking context, rather than disappear behind it at body z-index:8.
  await page.evaluate(()=>{Object.assign(document.getElementById('app').style,{position:'relative',zIndex:'1000',background:'#fff'})})
  await page.getByRole('button',{name:'↻ 重播效果',exact:true}).click()
  await page.waitForTimeout(200)
  const previewStack=await page.evaluate(()=>{
    const glyph=[...document.querySelectorAll('[data-lumina-glyph]')].find(e=>getComputedStyle(e).visibility==='visible')
    if(!glyph)return {visible:false}
    let top=glyph;while(top.parentElement&&top.parentElement!==document.body)top=top.parentElement
    return {visible:true,insideSettings:top===document.getElementById('app'),zIndex:getComputedStyle(top).zIndex}
  })
  assert.ok(previewStack.visible&&(previewStack.insideSettings||Number(previewStack.zIndex)>=1000),'preview hidden behind Settings: '+JSON.stringify(previewStack))
  await page.evaluate(()=>{Object.assign(document.getElementById('app').style,{position:'',zIndex:'',background:''})})
  // Verify actual Range highlighting and overlays in Chromium, not just jsdom's boundary adapter.
  await page.evaluate(()=>{document.getElementById('fixture').innerHTML='<div data-streaming="true"><div class="markdown"><p></p><pre><code>const untouched = 1</code></pre></div></div>'})
  await page.locator('#fixture').scrollIntoViewIfNeeded()
  await page.waitForTimeout(30)
  await page.evaluate(()=>document.querySelector('#fixture p').append('中文👨‍👩‍👧‍👦，这是原生 Markdown 的流光效果。'))
  await page.waitForTimeout(70)
  const active=await page.evaluate(()=>({count:CSS.highlights.size,overlay:[...document.querySelectorAll('[data-lumina-glyph]')].filter(x=>x.textContent.includes('中')).map(x=>({opacity:getComputedStyle(x).opacity,transform:getComputedStyle(x).transform,filter:getComputedStyle(x).filter,visibility:getComputedStyle(x).visibility})),ranges:[...CSS.highlights.values()].flatMap(x=>[...x]).map(x=>x.toString()).join(''),children:document.querySelector('#fixture p').childNodes.length,code:document.querySelector('#fixture code').textContent}))
  assert.ok(active.count>0);assert.ok(active.overlay.length>0);assert.ok(active.ranges.includes('中文'));assert.ok(!active.ranges.includes('untouched'));assert.equal(active.children,1);assert.equal(active.overlay[0].visibility,'visible');assert.ok(Number(active.overlay[0].opacity)>0&&Number(active.overlay[0].opacity)<1);assert.notEqual(active.overlay[0].transform,'none')
  assert.equal(active.code,'const untouched = 1')
  await page.evaluate(()=>document.querySelector('#fixture [data-streaming]').removeAttribute('data-streaming'))
  await page.waitForTimeout(30)
  const residual=await page.evaluate(()=>[...CSS.highlights.values()].flatMap(x=>[...x]).filter(x=>x.startContainer.parentElement?.closest('#fixture')).length)
  assert.equal(residual,0)
  // Native effects must reach code, formulas, thinking, tool results and visual assets.
  await page.evaluate(()=>{
    const root=document.getElementById('fixture')
    root.innerHTML='<section data-chat-flow><div class="markdown"><code id="rich-code" style="color:rgb(220,80,80)">let result = 42</code><span id="rich-math" class="katex" aria-hidden="true">x² + y²</span><svg id="rich-svg" width="40" height="30"><circle cx="15" cy="15" r="10" fill="blue" /></svg><img id="rich-img" alt="演示图" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2230%22 height=%2230%22%3E%3Crect width=%2230%22 height=%2230%22 fill=%22red%22/%3E%3C/svg%3E"></div><div id="rich-thought" data-markdown-variant="compact">思考内容</div><section><p id="rich-tool">工具执行结果</p></section></section>'
  })
  await page.waitForTimeout(60)
  const rich=await page.evaluate(()=>Object.fromEntries(['code','math','svg','img','thought','tool'].map(name=>{
    const e=document.getElementById('rich-'+name);return [name,{animations:e.getAnimations().length,filter:getComputedStyle(e).filter,text:e.textContent,color:getComputedStyle(e).color}]
  })))
  for(const [name,value] of Object.entries(rich)){assert.ok(value.animations>0,name+' missing native glow');assert.ok(value.filter.includes('drop-shadow'),name+' missing filter')}
  assert.equal(rich.code.text,'let result = 42');assert.equal(rich.code.color,'rgb(220, 80, 80)')
  await page.waitForTimeout(800)
  assert.equal(await page.locator('#rich-code').evaluate(e=>e.getAnimations().length),0)
  await page.getByRole('switch',{name:'启用文字入场',exact:true}).uncheck()
  assert.equal(await page.locator('#lm-duration').isDisabled(),true)
  await page.getByRole('slider',{name:'吐字速度',exact:true}).focus()
  await page.keyboard.press('End')
  assert.equal(await page.getByRole('slider',{name:'吐字速度',exact:true}).inputValue(),'180')
  await page.reload()
  await page.getByRole('heading',{name:'流光吐字',exact:true}).waitFor()
  assert.equal(await page.locator('#lm-duration').isDisabled(),true)
  assert.equal(await page.locator('#lm-speed').inputValue(),'180')
  const config={plugin:'dsh-lumina',version:1,settings:{enabled:true,speed:115,colorA:'#11aacc',glowEnabled:false}}
  await page.locator('input[type=file]').setInputFiles({name:'my-effect.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(config))})
  await page.getByText('配置已导入并应用。',{exact:true}).waitFor()
  assert.equal(await page.locator('#lm-speed').inputValue(),'115')
  assert.equal(await page.getByRole('switch',{name:'启用光晕拖尾',exact:true}).isChecked(),false)
  assert.equal(await page.locator('input[type=color]').first().inputValue(),'#11aacc')
  const downloadPromise=page.waitForEvent('download')
  await page.getByRole('button',{name:'导出配置',exact:true}).click()
  const download=await downloadPromise
  const saved=JSON.parse(await readFile(await download.path(),'utf8'))
  assert.equal(saved.settings.speed,115);assert.equal(saved.settings.colorA,'#11aacc')
  await page.getByRole('button',{name:'恢复默认',exact:true}).click()
  assert.equal(await page.locator('#lm-speed').inputValue(),'90')
  await page.getByRole('button',{name:/华彩/}).click()
  await page.getByRole('button',{name:'↻ 重播效果',exact:true}).click()
  await page.waitForTimeout(800)
  await page.screenshot({path:`${scratch}/light.png`,fullPage:true})
  await page.locator('.lm-page').screenshot({path:resolve(process.env.LUMINA_PREVIEW_OUTPUT??`${scratch}/ui.png`)})
  // Responsive behavior must follow the settings panel width, not just the browser.
  await page.evaluate(()=>{document.getElementById('app').style.maxWidth='600px'})
  const panelLayout=await page.evaluate(()=>{
    const grid=document.querySelector('.lm-grid'),cards=[...grid.children],bounds=grid.getBoundingClientRect()
    return {columns:getComputedStyle(grid).gridTemplateColumns,stacked:cards[1].getBoundingClientRect().top>cards[0].getBoundingClientRect().top,overflow:cards.some(e=>e.getBoundingClientRect().right>bounds.right+1)}
  })
  assert.ok(panelLayout.stacked&&!panelLayout.overflow,'narrow Settings panel must stack cards: '+JSON.stringify(panelLayout))
  await page.locator('.lm-page').screenshot({path:`${scratch}/panel.png`})
  await page.evaluate(()=>{document.getElementById('app').style.maxWidth=''})

  await page.evaluate(()=>{for(const [name,value] of Object.entries({'--dsw-alias-label-primary':'#e8e8ef','--dsw-alias-label-secondary':'#9a9baa','--dsw-alias-border-l2':'#333442','--dsw-alias-bg-layer-1':'#1e1f29'}))document.body.style.setProperty(name,value);document.body.style.background='#181922'})
  assert.equal(await page.locator('.lm-page').evaluate(e=>getComputedStyle(e).color),'rgb(232, 232, 239)')
  await page.screenshot({path:`${scratch}/dark.png`,fullPage:true})
  await page.setViewportSize({width:390,height:844})
  await page.screenshot({path:`${scratch}/mobile.png`,fullPage:true})
  const width=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,client:document.documentElement.clientWidth}))
  assert.ok(width.scroll<=width.client,JSON.stringify(width))
  await page.evaluate(()=>{
    const fixture=document.getElementById('fixture')
    fixture.innerHTML='<div data-conversation-scroll style="height:180px;overflow-y:auto"><div data-chat-flow style="height:1800px">滚轮测试</div></div>'
  })
  const scroller=page.locator('#fixture [data-conversation-scroll]')
  await scroller.scrollIntoViewIfNeeded()
  await scroller.evaluate(e=>{e.scrollTop=400})
  const box=await scroller.boundingBox()
  await page.mouse.move(box.x+box.width/2,box.y+50)
  await page.mouse.wheel(0,240)
  await page.waitForTimeout(60)
  const middle=await scroller.evaluate(e=>e.scrollTop)
  assert.ok(middle>400&&middle<640,'wheel should move through intermediate positions: '+middle)
  await page.waitForTimeout(500)
  assert.equal(await scroller.evaluate(e=>e.scrollTop),640)
  await page.getByRole('switch',{name:'启用平滑滚动',exact:true}).uncheck()
  assert.equal(await page.locator('#lm-scrollDuration').isDisabled(),true)
  await page.getByRole('switch',{name:'启用平滑滚动',exact:true}).check()
  // Mimic DSH's instantaneous tail writes while its response grows.
  await page.evaluate(()=>{
    document.getElementById('fixture').innerHTML='<div data-conversation-scroll style="height:180px;overflow-y:auto"><div data-chat-following-tail><div data-chat-flow style="min-height:1000px"><div data-streaming="true">正在输出</div></div></div></div>'
  })
  const tail=page.locator('#fixture [data-conversation-scroll]')
  await tail.scrollIntoViewIfNeeded()
  await page.waitForTimeout(40)
  await tail.evaluate(e=>{e.scrollTop=e.scrollHeight-e.clientHeight})
  await page.waitForTimeout(40)
  await tail.evaluate(e=>{e.querySelector('[data-chat-flow]').style.minHeight='1040px';e.scrollTop=e.scrollHeight-e.clientHeight})
  await page.waitForTimeout(35)
  const followVisual=await tail.evaluate(e=>{let p=Object.getPrototypeOf(e),d;while(p&&!d){d=Object.getOwnPropertyDescriptor(p,'scrollTop');p=Object.getPrototypeOf(p)}return {gap:e.scrollHeight-e.clientHeight-e.scrollTop,physical:d.get.call(e),logical:e.scrollTop}})
  assert.equal(followVisual.gap,0)
  assert.ok(followVisual.physical<followVisual.logical&&followVisual.physical>followVisual.logical-40,'stream tail must traverse intermediate scroll positions: '+JSON.stringify(followVisual))
  const tailBox=await tail.boundingBox()
  await page.mouse.move(tailBox.x+tailBox.width/2,tailBox.y+70)
  await page.mouse.wheel(0,-200)
  await page.waitForTimeout(450)
  const held=await tail.evaluate(e=>e.scrollTop)
  await tail.evaluate(e=>{e.scrollTop=e.scrollHeight-e.clientHeight;e.scrollTo({top:e.scrollHeight,behavior:'instant'})})
  assert.equal(await tail.evaluate(e=>e.scrollTop),held,'new tokens must not pull an upward reader to bottom')
  const downToNear=await tail.evaluate(e=>Math.round(e.scrollHeight-e.clientHeight-e.scrollTop-10))
  await page.mouse.wheel(0,downToNear)
  await page.waitForTimeout(500)
  assert.equal(await tail.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop),10)
  await tail.evaluate(e=>{e.scrollTop=e.scrollHeight-e.clientHeight})
  assert.equal(await tail.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop),10,'near-bottom is not permission to resume')
  await page.mouse.wheel(0,80)
  await page.waitForTimeout(450)
  assert.equal(await tail.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop),0)
  await tail.evaluate(e=>{e.querySelector('[data-chat-flow]').style.minHeight='1080px';e.scrollTop=e.scrollHeight-e.clientHeight})
  await page.waitForTimeout(30)
  assert.equal(await tail.evaluate(e=>e.scrollHeight-e.clientHeight-e.scrollTop),0,'manual bottom must resume subsequent native tail writes')
  // Model delivery and visual delivery are independent, including after stream completion.
  await page.getByRole('slider',{name:'吐字速度',exact:true}).focus();await page.keyboard.press('Home')
  await page.getByRole('switch',{name:'异步匀速吐字',exact:true}).check()
  await page.evaluate(()=>{document.getElementById('fixture').innerHTML='<div data-streaming="true"><div class="markdown"><p id="buffer-prose">'+ '缓冲吐字保持视觉效果'.repeat(30)+'</p><hr id="buffer-rule"><table id="buffer-table"><tbody><tr><td>甲乙</td><td>丙丁</td></tr></tbody></table><pre><code id="buffer-code" style="color:red">const answer = 42;</code></pre></div></div>'})
  await page.waitForTimeout(120)
  const early=await page.locator('#buffer-prose').textContent()
  assert.ok(early.length>0&&early.length<=7,'30 chars/s must not chase a fast model: '+early.length)
  await page.evaluate(()=>document.querySelector('#fixture [data-streaming]').removeAttribute('data-streaming'))
  await page.waitForTimeout(120)
  assert.ok((await page.locator('#buffer-prose').textContent()).length<20,'model finish must not flush the pending presentation queue')
  assert.equal(await page.locator('#fixture [data-lumina-buffering]').count(),1)
  assert.equal(await page.locator('#buffer-rule').isVisible(),false)
  assert.equal(await page.locator('#buffer-table').isVisible(),false)
  assert.equal(await page.getByRole('button',{name:'立即显示全部',exact:true}).count(),0)
  assert.equal(await page.getByRole('slider',{name:'上浮距离',exact:true}).count(),0)
  await page.getByRole('switch',{name:'异步匀速吐字',exact:true}).uncheck()
  assert.equal(await page.locator('#buffer-prose').textContent(),'缓冲吐字保持视觉效果'.repeat(30))
  assert.equal(await page.locator('#buffer-code').textContent(),'const answer = 42;')
  assert.equal(await page.locator('#buffer-code').evaluate(e=>e.style.color),'red')
  assert.equal(await page.locator('[data-lumina-queued]').count(),0)
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.getByRole('button',{name:'↻ 重播效果',exact:true}).click()
  await page.waitForTimeout(150)
  assert.equal(await page.evaluate(()=>CSS.highlights.size),0)
  await page.evaluate(()=>window.__disposeLumina())
  assert.equal(await page.locator('[data-lumina-layer]').count(),0)
  assert.equal(await page.evaluate(()=>CSS.highlights.size),0)
  assert.deepEqual(errors,[])
  console.log(JSON.stringify({result:'PASS',checks:['fixed-rate asynchronous buffering; post-model drain; queued rules/table borders; no show-all or lift control','responsive 600px Settings panel; custom slider progress','streaming tail visual easing; exact-bottom manual resume','code/math/SVG/image/thinking/tool native glow','real wheel easing and settings toggle','Settings overlay stacking regression','4 effect modules; top preview','real Chromium Range/overlay/Unicode/code preservation','completion cleanup','independent part toggles','slider keyboard interaction','reload persistence','configuration import/export','presets/reset','light/dark/mobile no overflow','reduced-motion/dispose'],active,width,pageErrors:errors},null,2))
}finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
