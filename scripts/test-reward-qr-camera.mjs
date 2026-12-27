// Actual getUserMedia API through Chromium's synthetic camera device.
// No real camera or member records are accessed. Requires ffmpeg and Playwright.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { couponSvg } from './test-reward-qr.mjs'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const base = process.env.PASSPORT_QR_BASE_URL || 'http://localhost:' + (process.env.PREVIEW_PORT || 5204)
const folder = mkdtempSync(join(tmpdir(), 'passport-camera-'))
const code = 'ABCDEF123456'
const png = join(folder, 'qr.png'), video = join(folder, 'qr.y4m')
let browser
try {
  browser = await chromium.launch({ channel: 'chrome' })
  const render = await browser.newPage({ viewport: { width: 640, height: 480 } })
  await render.setContent('<body style="margin:0;display:grid;place-items:center;width:640px;height:480px;background:#fff">' +
    couponSvg(code).replace('width="200"', 'width="360"').replace('height="200"', 'height="360"') + '</body>')
  await render.screenshot({ path: png })
  await browser.close()
  browser = undefined
  execFileSync('ffmpeg', ['-loglevel','error','-loop','1','-i',png,'-t','2','-r','15','-pix_fmt','yuv420p','-f','yuv4mpegpipe',video], { stdio: 'ignore' })
  browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + video] })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', permissions: ['camera'] })
  page.setDefaultTimeout(12000)
  await page.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    return request.method() === 'GET' && (url.origin === base || ['image','font'].includes(request.resourceType())) ? route.continue() : route.abort()
  })
  await page.goto(base + '/redeem')
  if (base.startsWith('https:')) {
    assert(await page.evaluate(() => document.featurePolicy?.allowsFeature('camera') ?? true))
  }
  await page.getByRole('button', { name: '掃描兌換券 QR Code' }).click()
  await page.getByText('已讀取 QR Code，請查詢兌換券。').waitFor()
  assert.equal(await page.getByLabel('兌換碼 CODE').inputValue(), code)
  assert.equal(await page.locator('video').count(), 0)
  console.log('PASS actual getUserMedia, synthetic hardware camera, real QR frame decode and camera closure')
} finally {
  await browser?.close()
  rmSync(folder, { recursive: true, force: true })
}
