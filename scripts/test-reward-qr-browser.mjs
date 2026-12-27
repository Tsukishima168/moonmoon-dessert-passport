import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { QRCodeSVG } from 'qrcode.react'
import { couponSvg } from './test-reward-qr.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const base = process.env.PASSPORT_QR_BASE_URL || 'http://localhost:' + (process.env.PREVIEW_PORT || 5204)
const browser = await chromium.launch({ channel: 'chrome' })
const code = 'ABCDEF123456'
const invalid = renderToStaticMarkup(React.createElement(QRCodeSVG, { value: 'https://example.com', size: 200, marginSize: 4 }))
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(10000)
  const calls = [], errors = []
  page.on('pageerror', error => errors.push(error.message))
  const response = await page.request.get(base + '/redeem')
  assert.equal(response.status(), 200)
  if (base.startsWith('https:')) {
    const policy = response.headers()['permissions-policy']
    assert(policy.includes('camera=(self)') && !policy.includes('camera=()'), policy)
    const home = await page.request.get(base + '/')
    assert(home.headers()['permissions-policy'].includes('camera=()'))
  }
  await page.addInitScript(({ invalid, valid }) => {
    window.qaCameraMode = 'deny'
    window.qaTracks = []
    window.qaFrame = invalid
    window.qaValid = valid
    navigator.mediaDevices.getUserMedia = async () => {
      if (window.qaCameraMode === 'deny') throw new DOMException('denied', 'NotAllowedError')
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 480
      const ctx = canvas.getContext('2d')
      const stream = canvas.captureStream(15)
      const track = stream.getVideoTracks()[0]
      window.qaTracks.push(track)
      let current = '', image
      const timer = setInterval(() => {
        if (track.readyState === 'ended') { clearInterval(timer); return }
        if (current !== window.qaFrame) {
          current = window.qaFrame
          image = new Image()
          image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(current.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'))
        }
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, 480, 480)
        if (image?.complete && image.naturalWidth) ctx.drawImage(image, 40, 40, 400, 400)
      }, 100)
      return stream
    }
  }, { invalid, valid: couponSvg(code) })
  let issued = true
  const redemption = { id: 'qa', reward_id: 'drink_hundred', reward_name: '測試飲品', reward_category: 'drink', points_cost: 10, redemption_code: code, status: 'issued', expires_at: '2099-01-01T00:00:00Z' }
  await page.route('**/*', async route => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() === 'GET' && (url.origin === base || ['image','font'].includes(req.resourceType()))) return route.continue()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': '*' } })
    const rpc = url.pathname.split('/').at(-1)
    if (!['inspect_reward_redemption_staff', 'fulfill_reward_redemption_staff_v2'].includes(rpc)) return route.abort()
    const body = req.postDataJSON()
    calls.push({ rpc, body })
    assert.equal(body.p_redemption_code, code)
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
  const scan = page.getByRole('button', { name: '掃描兌換券 QR Code' })
  const close = page.getByRole('button', { name: '關閉相機／手動輸入' })
  await scan.click()
  await page.getByText(/相機權限未開啟/).waitFor()
  await close.click()
  await page.getByLabel('店員密碼').fill('bad')
  await page.getByLabel('兌換碼 CODE').fill(code)
  await page.getByRole('button', { name: '查詢兌換券' }).click()
  await page.getByRole('alert').getByText('密碼錯誤').waitFor()
  await page.getByLabel('店員密碼').fill('mock-staff')
  await page.evaluate(() => { window.qaCameraMode = 'allow' })
  await scan.click()
  await page.getByText(/這不是有效的 Passport/).waitFor()
  await close.click()
  assert(await page.evaluate(() => window.qaTracks.every(track => track.readyState === 'ended')))
  await scan.click()
  await page.getByText(/這不是有效的 Passport/).waitFor()
  await page.evaluate(() => { window.qaFrame = window.qaValid })
  await page.getByText('已讀取 QR Code，請查詢兌換券。').waitFor()
  assert.equal(await page.getByLabel('兌換碼 CODE').inputValue(), code)
  assert.equal(calls.length, 1, 'scanning must not send an RPC')
  assert(await page.evaluate(() => window.qaTracks.every(track => track.readyState === 'ended')))
  await page.getByRole('button', { name: '查詢兌換券' }).click()
  await page.getByText('測試飲品 · 10 點').waitFor()
  const confirm = page.getByRole('button', { name: '確認核銷' })
  assert(await confirm.isDisabled())
  await page.getByLabel('已確認本筆消費且只使用一張券').check()
  assert(await confirm.isDisabled())
  await page.getByLabel('已確認無其他優惠併用').check()
  assert(await confirm.isEnabled())
  await confirm.click()
  await page.getByText('✓ 核銷完成').waitFor()
  await page.getByRole('button', { name: '核銷下一張' }).click()
  await page.getByLabel('兌換碼 CODE').fill(code)
  await page.getByRole('button', { name: '查詢兌換券' }).click()
  await page.getByText('這組兌換碼已經核銷過，無法重複使用').waitFor()
  assert.equal(calls.filter(call => call.rpc === 'fulfill_reward_redemption_staff_v2').length, 1)
  assert.deepEqual(errors, [])
  console.log('PASS real QR pixel decoding, permission denial, invalid QR, cancel releases camera, no auto RPC, confirmation, manual fallback and duplicate rejection')
} finally {
  await browser.close()
}
