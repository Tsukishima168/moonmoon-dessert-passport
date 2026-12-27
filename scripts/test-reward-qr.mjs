import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { renderToStaticMarkup } from 'react-dom/server'
import React from 'react'
import ts from 'typescript'

const require = createRequire(import.meta.url)
function load(relativePath, stubs = {}) {
  const source = fs.readFileSync(new URL(relativePath, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2022 } })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', outputText)(name => Object.hasOwn(stubs, name) ? stubs[name] : require(name), module, module.exports)
  return module.exports
}

const qr = load('../src/lib/rewardQr.ts')
const { RewardCouponQr } = load('../components/RewardCouponQr.tsx', { '../src/lib/rewardQr': qr })
const rewards = load('../src/api/rewards.ts', { '../lib/supabase': { supabase: null } })
const { RewardCouponList } = load('../components/RewardCouponList.tsx', { './RewardCouponQr': { RewardCouponQr }, '../src/api/rewards': rewards })
const { KiwimuRewardSuccessDialog } = load('../components/kiwimu/KiwimuRewardSuccessDialog.tsx', {
  '../RewardCouponQr': { RewardCouponQr }, './KiwimuDialog': { KiwimuDialog: ({ children }) => React.createElement('div', null, children) },
})
const code = 'ABCDEF123456'
assert.equal(qr.parseRewardQr(qr.rewardQrPayload(code)), code)
assert.equal(qr.parseRewardQr('abcdef123456'), code)
for (const value of ['https://example.com/ABCDEF123456', 'KIWIMU:REWARD:123', 'KIWIMU:OTHER:ABCDEF123456', 'KIWIMU:REWARD:ABCDEF123456\nother']) {
  assert.equal(qr.parseRewardQr(value), null)
}
export function couponSvg(value = code) {
  const markup = renderToStaticMarkup(React.createElement(RewardCouponQr, { code: value }))
  return markup.match(/<svg[\s\S]*<\/svg>/)?.[0]
}
assert(couponSvg())
assert.equal(couponSvg('legacy-code'), undefined)
const issued = { id: '1', reward_name: '測試飲品', redemption_code: code, status: 'issued', expires_at: '2099-01-01T00:00:00Z' }
const list = rows => renderToStaticMarkup(React.createElement(RewardCouponList, { coupons: rows }))
assert(list([issued]).includes('<svg'))
assert(list([issued]).includes(code))
for (const status of ['fulfilled', 'expired', 'cancelled']) {
  assert(!list([{ ...issued, status }]).includes('<svg'))
}
assert(!list([{ ...issued, expires_at: '2000-01-01T00:00:00Z' }]).includes('<svg'))
const success = renderToStaticMarkup(React.createElement(KiwimuRewardSuccessDialog, { rewardName: '測試飲品', redemptionCode: code, onClose() {} }))
assert(success.includes('<svg') && success.includes(code))
const sw = fs.readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8')
assert(sw.includes('denylist:[/\\?/]'))
const allowlist = sw.match(/allowlist:\[([^\]]+)\]/)?.[1] ?? ''
assert(!allowlist.includes('redeem'), 'staff route must never receive cached home HTML')
assert(/redeem.*NetworkOnly/.test(sw), 'staff navigation must use network-only')
console.log('PASS coupon QR encoding, strict parse, legacy/manual fallback, used/expired states, success dialog and staff SW route')
