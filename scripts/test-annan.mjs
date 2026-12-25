import assert from 'node:assert/strict'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const b=await chromium.launch({channel:'chrome'})
const base='http://localhost:5204'
try{
for(const [width,height,hour,sky] of [[375,812,7,'morning'],[390,844,12,'noon'],[320,568,22,'night'],[1280,800,12,'noon'],[812,375,18,'night'],[375,620,11,'noon'],[768,1024,5,'morning']]){
 const p=await b.newPage({viewport:{width,height},serviceWorkers:'block',timezoneId:'America/New_York'})
 p.setDefaultTimeout(4000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/*',r=>{
  if(r.request().method()!=='GET')errors.push(r.request().method())
  return r.request().url().startsWith(base)&&r.request().method()==='GET'?r.continue():r.abort()
 })
 await p.clock.setFixedTime(new Date('2026-12-17T'+String(hour).padStart(2,'0')+':00:00+08:00'))
 await p.addInitScript(()=>{window.events=[];window.gtag=(_,n,d)=>{if(n.startsWith('island_'))window.events.push([n,d])}})
 await p.goto(base+'/guide/island')
 await p.locator('.walker canvas').waitFor()
 await p.waitForTimeout(850)
 assert.equal(await p.locator('.annan-game').getAttribute('data-sky'),sky)
 if(process.argv[2])await p.screenshot({path:process.argv[2]+'/'+width+'-'+sky+'.png'})
 assert(await p.locator('.walker canvas').evaluate(c=>c.getContext('2d').getImageData(140,140,1,1).data[3]>0))
 assert(await p.locator('.garden').evaluate(async el=>{
  const img=new Image()
  img.src=JSON.parse(getComputedStyle(el).backgroundImage.slice(4,-1))
  await img.decode()
  return img.src.endsWith('/island-'+el.closest('.annan-game').dataset.sky+'.webp')&&img.naturalWidth===1024&&img.naturalHeight===1536
 }))
 const xy=()=>p.locator('.walker').evaluate(e=>[parseFloat(e.style.left),parseFloat(e.style.top)])
 const at=async key=>{
  await p.locator('.chart[data-arrived='+key+']').waitFor({timeout:8000})
  const portrait=p.locator('#stage[data-inside] .visit img')
  await portrait.waitFor()
  assert(await portrait.evaluate((im,k)=>im.src.endsWith('green-'+k+'.webp')&&im.naturalWidth===622,key+(sky==='noon'?'':'-'+sky)))
  await portrait.evaluate(im=>Promise.all(im.getAnimations().map(a=>a.finished)))
  if(process.argv[2])await p.screenshot({path:process.argv[2]+'/'+width+'-'+sky+'-'+key+'.png'})
 }
 // 走到定點時腳要踩在路上，而且不蓋住該地點的名牌。
 const stops={shop:[42,49.8],quiz:[52.7,32.2],door:[61.3,69.7],pass:[38.6,78.1]}
 const hrefs={shop:'map.kiwimu.com/menu',quiz:'https://kiwimu.com/quiz?',door:'map.kiwimu.com/?',pass:'/?tab=hub'}
 const labels={shop:'甜點店',quiz:'觀景台',door:'到店取貨',pass:'護照'}
 const visit=async key=>{const b=p.getByRole('button',{name:labels[key],exact:true});await b.click();assert.equal(await b.getAttribute('aria-pressed'),'true')}
 // 第一次來：四個地方標 1–4，主按鈕帶去 1 號，焦點留在地圖上的 1 號。
 assert.deepEqual(await p.locator('.chart button').allInnerTexts().then(t=>t.map(x=>x.replace(/\s/g,''))),['1觀景台','2甜點店','3到店取貨','4護照'])
 assert.equal(await p.locator('#answers>*').last().innerText(),'從 1 號開始')
 for(const key of ['shop','quiz']){
  const before=await xy()
  await visit(key)
  assert((await p.locator('#answers a').last().getAttribute('href')).includes(hrefs[key]),key)
  await p.waitForTimeout(400);assert.notDeepEqual(before,await xy(),key+' 沒有走動')
  await at(key)
  const now=await xy();assert(now.every((v,i)=>Math.abs(v-stops[key][i])<.3),key+now)
 }
 // 走到一半改去別處。
 await visit('door');await p.waitForTimeout(500);await visit('pass');await at('pass')
 assert((await p.locator('#answers a').last().getAttribute('href')).includes(hrefs.pass))
 await p.emulateMedia({reducedMotion:'reduce'})
 await visit('door');await at('door')
 const y=await xy();assert(y.every((v,i)=>Math.abs(v-stops.door[i])<.3));await p.waitForTimeout(200);assert.deepEqual(y,await xy())
 assert.equal(await p.locator('a[href="/guide/start"]').count(),0)
 assert(!(await p.locator('.annan-game').innerText()).includes('安南'))
 assert(await p.locator('.chart button').evaluateAll(nodes=>nodes.every(n=>{
  const r=n.getBoundingClientRect()
  const b=n.querySelector('span').getBoundingClientRect()
  return r.width>=44&&r.height>=44&&b.left>=0&&b.right<=innerWidth&&b.bottom<=innerHeight
 })))
 assert(await p.locator('#answers a').last().evaluate(n=>n.getBoundingClientRect().bottom<=innerHeight))
 await p.getByRole('button',{name:/回地圖/}).click()
 assert.equal(await p.locator('#stage[data-inside]').count(),0)
 assert.equal(await p.locator('.chart button:focus').getAttribute('data-place'),'door')
 await p.locator('#answers button').click()
 assert.equal(await p.locator('.chart button:focus').getAttribute('data-place'),'quiz')
 await at('quiz')
 const events=await p.evaluate(()=>window.events)
 assert.equal(events.length,12)
 assert.deepEqual(events.filter(([n])=>n==='island_place_select').map(([,v])=>v.place),['shop','quiz','door','pass','door','quiz'])
 assert.deepEqual(events.filter(([n])=>n==='island_place_arrive').map(([,v])=>v.place),['shop','quiz','pass','door','quiz'])
 assert.equal(events[0][0],'island_view')
 assert(events.every(([,v])=>v.period===sky&&v.site_id==='passport'))
 assert.deepEqual(errors,[])
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 console.log(width,height,sky,'PASS')
 await p.close()
}
}finally{await b.close();console.log("Browser closed")}
