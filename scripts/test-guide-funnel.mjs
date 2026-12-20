import assert from 'node:assert/strict'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
const browser=await chromium.launch({channel:'chrome'})
const base='http://localhost:5204'
try {
for(const guide of ['quiz','order','member','privacy','gacha']){
 const p=await browser.newPage({viewport:{width:375,height:812},serviceWorkers:'block',reducedMotion:'reduce'})
 const errors=[]
 p.setDefaultTimeout(4500)
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/*',r=>{
  if(r.request().method()!=='GET')errors.push(r.request().method())
  return r.request().method()==='GET'&&new URL(r.request().url()).origin===base?r.continue():r.abort()
 })
 await p.addInitScript(()=>{
  window.log=[]
  window.gtag=(cmd,name,params)=>{if(cmd==='event'&&name.startsWith('guide_'))window.log.push({name,params})}
 })
 await p.goto(base+'/guide/'+guide)
 const next=()=>p.locator('.play-next').click()
 await next()
 const count=await p.locator('.play-steps li').count()
 await p.locator('.play-prev').click()
 await next()
 for(let i=0;i<count;i++){
  for(let j=0;j<8&&!await p.locator('.play-next.is-ready').count();j++){
   const tap=p.locator('.play-scene .play-tap:not([data-done]):not(:disabled)').first()
   if(await tap.count())await tap.click({force:true})
   await p.waitForTimeout(120)
  }
  await p.locator('.play-next.is-ready').waitFor()
  await next()
 }
 await p.locator('.play-clear').waitFor()
 const events=await p.evaluate(()=>window.log)
 const steps=Array.from({length:count},(_,i)=>i+1)
 for(const key of ['guide_view','guide_start','guide_complete'])assert.equal(events.filter(e=>e.name===key).length,1,key)
 for(const key of ['guide_step_view','guide_step_action'])assert.deepEqual(events.filter(e=>e.name===key).map(e=>e.params.step),steps)
 for(const {params} of events){
  assert.equal(params.guide,guide)
  assert.equal(params.site_id,'passport')
  assert(Object.keys(params).every(k=>['site_id','guide','step'].includes(k)))
 }
 assert.deepEqual(errors,[])
 console.log('PASS',guide,count,events.length)
 await p.close()
}
} finally {await browser.close()}
