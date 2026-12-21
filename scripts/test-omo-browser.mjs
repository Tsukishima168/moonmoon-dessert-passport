// Run against a local production preview. All external requests and writes are blocked.
import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const base = 'http://localhost:' + (process.env.PREVIEW_PORT || 5204)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, serviceWorkers: 'block', reducedMotion: 'reduce' })
  page.setDefaultTimeout(4800)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', route => {
    const req = route.request()
    return req.method() === 'GET' && new URL(req.url()).origin === base ? route.continue() : route.abort()
  })
  await page.addInitScript(() => {
    window.events = []
    window.gtag = (cmd, name, params) => { if (cmd === 'event') window.events.push([name, params]) }
  })
  const count = name => page.evaluate(key => window.events.filter(([n]) => n === key).length, name)
  const visit = async path => {
    await page.goto(base + path)
    await page.locator('.ku-universe-rail__nav').waitFor()
  }
  for (const [path, source] of [
    ['/?utm_source=door&utm_medium=qr', 'door'],
    ['/guide/island?utm_source=door&utm_medium=qr', 'door'],
    ['/?utm_source=counter&utm_medium=qr', 'counter'],
    ['/?utm_source=ig&utm_medium=social', null],
    ['/?utm_source=unknown&utm_medium=qr', null],
    ['/?utm_source=door', null],
  ]) {
    await visit(path)
    if (source === 'door') await page.locator('.annan-game').waitFor()
    assert.equal(await count('entrance_scan'), source ? 1 : 0)
    assert.equal(await count('utm_landing'), 1)
    if (source) assert.equal(await page.evaluate(() => window.events.find(([n]) => n === 'entrance_scan')[1].entrance_source), source)
  }
  const rail = page.locator('.ku-universe-rail__nav')
  const links = await rail.locator('a:visible').evaluateAll(nodes => nodes.map(n => [n.innerText, n.hostname]))
  assert.deepEqual(links, [['人格測驗','kiwimu.com'],['逛月島','map.kiwimu.com'],['直接購買','shop.kiwimu.com'],['我的護照','passport.kiwimu.com']])
  assert(await rail.evaluate(n => n.scrollWidth <= innerWidth && n.offsetHeight <= 50))
  await visit('/?unlock=first_visit&utm_source=door&utm_medium=qr')
  await page.getByText(/成功解鎖印章/).waitFor()
  assert.equal(await count('stamp_unlocked'), 1)
  await page.getByRole('button', { name: '月島首頁' }).click()
  await page.getByRole('button', { name: '開啟會員中心' }).waitFor()
  await visit('/?unlock=first_visit')
  await page.getByText(/已在你的護照/).waitFor()
  assert.equal(await count('stamp_unlocked'), 0)
  await visit('/?stamp=order')
  await page.getByText(/已在你的護照/).waitFor()
  assert.equal(await count('stamp_auto_unlocked'), 0)
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === 'moonmoon_passport') throw new Error('quota')
      return write.call(this, key, value)
    }
  })
  await visit('/?unlock=observer')
  await page.getByText(/沒能儲存印章/).waitFor()
  assert.equal(await count('stamp_unlocked'), 0)
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.moonmoon_passport).unlockedStamps), ['order_with_staff'])
  assert.deepEqual(errors, [])
  console.log('PASS QR entry, attribution, mobile navigation, home, duplicate and failed storage')
} finally {
  await browser.close()
}
