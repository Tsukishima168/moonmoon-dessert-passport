// 2026-12-17：舊的登島旅程已經沒有入口，這支測試只留作紀錄，不再執行。
// 先啟動本機 preview。PLAYWRIGHT_MODULE 可指向現有的 Playwright，不需安裝專案套件。
import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const base = 'http://localhost:5204'
const browser = await chromium.launch({ channel: 'chrome' })
async function check(reduced, blocked) {
  const p = await browser.newPage({ viewport: { width: 375, height: 812 }, serviceWorkers: 'block',
    reducedMotion: reduced ? 'reduce' : 'no-preference' })
  p.setDefaultTimeout(5000)
  const views = [], errors = [], events = [], writes = []
  p.on('pageerror', error => errors.push(error.message))
  await p.route('**/*', route => {
    const r = route.request()
    if (r.method() !== 'GET') writes.push(r.method())
    return new URL(r.url()).origin === base && r.method() === 'GET' ? route.continue() : route.abort()
  })
  await p.exposeFunction('recordGuide', (name, params) => name === 'guide_scene_view' || name === 'guide_journey_start' ? views.push({name,...params}) : events.push({ name, ...params }))
  await p.addInitScript(block => {
    window.exits = []
    navigator.share = async data => { window.shared = data.url }
    window.gtag = (_, name, params) => {
      if(['guide_share','guide_action_click','guide_text_view'].includes(name)) window.exits.push({name, params})
      if (['guide_journey_step', 'guide_complete', 'guide_scene_view', 'guide_journey_start'].includes(name)) window.recordGuide(name, params)
    }
    if (block) for (const key of ['getItem', 'setItem']) Storage.prototype[key] = () => { throw new Error('blocked') }
  }, blocked)
  const btn = name => p.getByRole('button', { name, exact: true })
  const click = name => btn(name).click()
  const see = selector => p.locator(selector).waitFor()
  async function roundTrip(selector) {
    await see(selector)
    await click('文字版')
    assert(await p.evaluate(()=>window.exits.some(e=>e.name==='guide_text_view')))
    await click('互動版')
    await see(selector)
    if (!blocked) {
      await p.reload()
      await see(selector)
    }
  }
  const burst = async selector => {
    const node = p.locator(selector)
    await node.waitFor()
    const box = await node.boundingBox()
    for (let i = 0; i < 6; ++i) await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  }
  await p.goto(base + '/guide/start?from=island_share&view=demo')
  if (!reduced) {
    await click('點亮那顆星')
    await roundTrip('.buddy-water')
    await click('跟牠打招呼')
    await roundTrip('.buddy-wake')
    await click('好，帶我去')
    await click('月島廚房')
    await roundTrip('[data-place=kitchen]')
    await click('一起上島')
  } else await click('略過，直接登島')
  await click('想安靜一下')
  await click('有點累了')
  await roundTrip('[data-mood=tired]')
  assert.equal(events.length, 0)
  await click('帶它上島')
  await roundTrip('.cloche')
  await click('掀開蓋子')
  await roundTrip('.island-photo[alt="經典烤布丁"]')
  await p.goBack()
  await see('.cloche')
  await p.goForward()
  await see('.island-photo')
  await p.goBack()
  await click('掀開蓋子')
  await click('收下這一味')
  await roundTrip('.play-knob')
  await click('轉動金色旋鈕')
  await see('.slip')
  if (!reduced) {
    // 在下一步即將出現的區域連點，仍要留在本幕。
    await burst('.journey-foot')
    assert.equal(await btn('收下祝福').count(), 0)
    assert.equal(await p.locator('.slip').count(), 1)
  }
  await see('.journey-foot .play-next:not(:disabled)')
  assert.equal(await p.locator('.slip').evaluate(el => getComputedStyle(el).opacity), '1')
  await burst('.journey-foot .play-next')
  await roundTrip('.pass-stamp-target')
  await burst('.pass-stamp-target:not(:disabled)')
  await roundTrip('span.island-seal')
  await click('看我的登島證')
  await see('.journey-end')
  await p.goBack()
  await see('span.island-seal')
  await p.goBack()
  await see('.pass-stamp-target')
  await p.locator('.pass-stamp-target').click()
  await click('看我的登島證')
  await see('.journey-end')
  // 入口會移除追蹤參數，普通參數應保留。
  assert.equal(new URL(p.url()).search, '?view=demo')
  assert.deepEqual(events.map(e => e.step || e.name), [1, 2, 3, 4, 'guide_complete'])
  assert.deepEqual(events.slice(0, 4).map(e => e.name), ['心情', '甜點', '祝福', '印章'])
  assert.equal(events.at(-1).mood, 'tired')
  assert.equal(events.at(-1).guide, 'start')
  await p.locator('.journey-share').click()
  assert.equal(await p.evaluate(()=>window.shared),'https://passport.kiwimu.com/guide/start?from=island_share')
  await p.locator('.wishes a').evaluateAll(links=>links.forEach(a=>{
    a.addEventListener('click',e=>e.preventDefault(),{once:true})
    a.click()
  }))
  const exits = await p.evaluate(()=>window.exits)
  assert.equal(exits.filter(e=>e.name==='guide_action_click').length,4)
  assert.equal(exits.filter(e=>e.name==='guide_share').length,1)

  await click('換個心情再走一次')
  await click('帶它上島')
  await see('.cloche')
  assert.equal(events.at(-1).step, 1)
  assert.deepEqual(views.filter(v=>v.entry).map(v=>v.entry), ['first','return'])
  const scenes = views.filter(v=>v.scene).map(v=>v.scene)
  assert.deepEqual(scenes.slice(-10), ['mood','dessert','photo','machine','blessing','paper','stamped','end','mood','dessert'])
  assert.equal(new Set(scenes.slice(0,-2)).size, scenes.length-2)
  assert(views.every(v=>v.site_id==='passport' && Object.keys(v).every(k=>['name','entry','guide','scene','site_id'].includes(k))))
  assert.deepEqual(errors, [])
  assert.deepEqual(writes, [])
  console.log('PASS', { reduced, blocked, events: events.length, writes: writes.length })
  await p.close()
}
try { await Promise.all([check(false, false), check(true, true)]) }
finally { await browser.close() }
