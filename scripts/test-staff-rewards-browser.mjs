// Local preview only; mock the staff RPCs and block all external requests.
import assert from 'node:assert/strict'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const base = 'http://localhost:' + (process.env.PREVIEW_PORT || 5204)
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
  const calls = []
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const redemption = {
    id: 'qa', reward_id: 'drink_hundred', reward_name: 'NT$100 飲品一杯', reward_category: 'drink',
    points_cost: 10, redemption_code: 'ABCDEF123456', status: 'issued',
    issued_at: '2027-03-01T00:00:00+08:00', expires_at: '2027-03-31T00:00:00+08:00',
  }
  let issued = true
  await page.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === base && req.method() === 'GET') return route.continue()
    const rpc = url.pathname.split('/').at(-1)
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': '*' } })
    if (!['inspect_reward_redemption_staff', 'fulfill_reward_redemption_staff_v2'].includes(rpc)) return route.abort()
    const body = req.postDataJSON()
    calls.push({ rpc, body })
    let result
    if (body.p_staff_password !== 'mock-staff') result = { ok: false, error: 'invalid_password' }
    else if (!issued) result = { ok: false, error: 'already_fulfilled' }
    else if (rpc === 'inspect_reward_redemption_staff') result = { ok: true, redemption }
    else {
      assert.equal(body.p_purchase_confirmed, true)
      assert.equal(body.p_no_other_discount, true)
      issued = false
      result = { ok: true, redemption: { ...redemption, status: 'fulfilled' } }
    }
    return route.fulfill({ json: result, headers: { 'access-control-allow-origin': '*' } })
  })
  await page.goto(base + '/redeem')
  await page.getByLabel('店員密碼').fill('bad')
  await page.getByLabel('兌換碼 CODE').fill(redemption.redemption_code)
  await page.getByRole('button', { name: '查詢兌換券' }).click()
  await page.getByRole('alert').getByText('密碼錯誤').waitFor()
  await page.getByLabel('店員密碼').fill('mock-staff')
  await page.getByRole('button', { name: '查詢兌換券' }).click()
  await page.getByText('NT$100 飲品一杯 · 10 點').waitFor()
  const confirm = page.getByRole('button', { name: '確認核銷' })
  assert(await confirm.isDisabled())
  await page.getByLabel('已確認本筆消費且只使用一張券').check()
  assert(await confirm.isDisabled())
  await page.getByLabel('已確認無其他優惠併用').check()
  assert(await confirm.isEnabled())
  assert.equal(calls.filter(c => c.rpc === 'fulfill_reward_redemption_staff_v2').length, 0)
  await confirm.click()
  await page.getByText('✓ 核銷完成').waitFor()
  await page.getByRole('button', { name: '核銷下一張' }).click()
  await page.getByLabel('兌換碼 CODE').fill(redemption.redemption_code)
  await page.getByRole('button', { name: '查詢兌換券' }).click()
  await page.getByText('這組兌換碼已經核銷過，無法重複使用').waitFor()
  assert.equal(calls.filter(c => c.rpc === 'fulfill_reward_redemption_staff_v2').length, 1)
  assert.deepEqual(errors, [])
  console.log('PASS mobile staff preview, wrong password, two confirmations, fulfillment and duplicate rejection')
} finally {
  await browser.close()
}
