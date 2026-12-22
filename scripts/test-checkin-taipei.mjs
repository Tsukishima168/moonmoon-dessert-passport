// 每日簽到以台灣日期為準：真正的 passportUtils＋checkinService，假資料庫與假時鐘，不連外。
// 用法：node scripts/test-checkin-taipei.mjs（會自己在四個裝置時區各跑一次）
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
if (!process.env.CHECKIN_TZ_CHILD) {
  for (const TZ of ['Asia/Taipei', 'UTC', 'America/Los_Angeles', 'Pacific/Auckland']) {
    const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, TZ, CHECKIN_TZ_CHILD: '1' }, stdio: 'inherit' })
    assert.equal(run.status, 0, `裝置時區 ${TZ} 失敗`)
  }
  // 訂單時間固定顯示台灣時間：執行 ShopOrderHistory 真正的 formatDateTime
  const ts = createRequire(new URL('package.json', root))('typescript')
  const orderSource = fs.readFileSync(new URL('components/ShopOrderHistory.tsx', root), 'utf8')
  const fn = orderSource.match(/function formatDateTime[\s\S]*?\n}/)[0]
  process.env.TZ = 'America/Los_Angeles'
  const formatDateTime = new Function(`${ts.transpileModule(fn, {}).outputText}; return formatDateTime`)()
  assert.match(formatDateTime('2026-12-24T17:30:00Z'), /^2026\/12\/25\s0?1:30:00$/)
  // 兩種核銷都要看得懂「試太多次」
  const redeem = fs.readFileSync(new URL('src/pages/RedeemPage.tsx', root), 'utf8')
  assert.equal(redeem.match(/too_many_attempts_locked: '[^']*請稍後再試/g)?.length, 2, '兩種核銷都要有鎖定說明')
  console.log('check-in Taipei day: 4 device timezones, legacy rows, offline, order time and lockout copy passed')
  process.exit(0)
}

let db = { rows: [], points: 0, fail: false, onRead: null }
const query = () => {
  const o = {
    select: () => o, eq: () => o, order: () => o,
    limit: async (n) => {
      db.onRead?.()
      if (db.fail) return { data: null, error: { message: 'offline' } }
      return { data: [...db.rows].sort((a, b) => b.checked_in_at.localeCompare(a.checked_in_at)).slice(0, n), error: null }
    },
    upsert: async (row) => {
      if (db.fail || db.rows.some((r) => r.checked_in_at === row.checked_in_at)) return { error: { message: 'rejected' } }
      db.rows.push(row)
      return { error: null }
    },
  }
  return o
}
globalThis.__SB__ = { from: query, rpc: async () => { db.points += 1; return { error: null } } }
const store = new Map()
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
globalThis.document = new EventTarget()
globalThis.window = { location: { hostname: 'localhost', search: '', href: 'http://localhost/' } }
console.warn = () => {}

const { rolldown } = await import('rolldown')
const bundle = await rolldown({
  input: fileURLToPath(new URL('passportUtils.ts', root)), platform: 'node', logLevel: 'silent',
  plugins: [{ name: 'stub', resolveId: (id) => (/\/supabase$/.test(id) ? '\0sb' : null), load: (id) => (id === '\0sb' ? 'export const supabase = globalThis.__SB__' : null) }],
})
const code = (await bundle.generate({ format: 'esm' })).output[0].code

const RealDate = Date
let now = 0
globalThis.Date = class extends RealDate {
  constructor(...args) { if (args.length) super(...args); else super(now) }
  static now() { return now }
}
const at = (taipei) => { now = RealDate.parse(`${taipei}:00+08:00`) }
const passport = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
let last = null
document.addEventListener('daily-checkin', (e) => { last = e.detail })
const reset = () => { store.clear(); db = { rows: [], points: 0, fail: false, onRead: null } }
const checkin = async (taipei) => {
  at(taipei)
  assert.equal(passport.canCheckinToday(), true, `${taipei} 應可簽到`)
  passport.performDailyCheckin()
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(last.source, 'server')
  return last
}
const days = (time) => Array.from({ length: 7 }, (_, i) => `2026-12-${14 + i} ${time}`.replace(' ', 'T'))

// 每天 07:30 或 20:00，連簽 7 天都是 1+1+2+2+3+3+5 = 17
for (const time of ['07:30', '20:00']) {
  reset()
  let result
  for (const day of days(time)) result = await checkin(day)
  assert.equal(result.streakCount, 7, `${time} 連簽 7 天`)
  assert.equal(result.balance, 17, `${time} 積分`)
  assert.deepEqual(db.rows.map((r) => r.checked_in_at), days(time).map((d) => d.slice(0, 10)), `${time} 寫入台灣日期`)
}

// 23:59 → 00:01 算兩天，同一天不能重複簽
reset()
await checkin('2026-12-22T23:59')
assert.equal(passport.canCheckinToday(), false)
assert.equal((await checkin('2026-12-23T00:01')).streakCount, 2)
at('2026-12-23T23:59')
assert.equal(passport.canCheckinToday(), false, '同一個台灣日不能再簽')
assert.equal(passport.performDailyCheckin().pointsAwarded, 0)

// 跨年
reset()
await checkin('2026-12-31T07:30')
assert.equal((await checkin('2027-01-01T07:30')).streakCount, 2)
assert.deepEqual(db.rows.map((r) => r.checked_in_at), ['2026-12-31', '2027-01-01'])

// 等資料庫回應時跨過午夜，仍記在按下的那一天
reset()
db.onRead = () => at('2026-12-23T00:01')
await checkin('2026-12-22T23:59')
assert.equal(db.rows[0].checked_in_at, '2026-12-22')

// 上線前的舊資料：早上簽到被記成前一天。不能重複簽、不能斷連續、不能倒扣。
reset()
for (const day of ['19', '20', '21', '22']) await checkin(`2026-12-${day}T07:30`)
db.rows = [18, 19, 20, 21].map((d) => ({ checked_in_at: `2026-12-${d}`, streak_count: 1 }))
at('2026-12-22T20:00')
assert.equal(passport.canCheckinToday(), false, '上線當天早上簽過，晚上不能再簽')
const beforeLegacy = passport.getPassportPointsBalance()
const legacy = await checkin('2026-12-23T07:30')
assert.equal(legacy.streakCount, 5)
assert.equal(legacy.balance, beforeLegacy + 3)

// 查不到或沒有伺服器資料：沿用本機天數，不倒扣
for (const broken of ['fail', 'empty']) {
  reset()
  for (const day of ['19', '20', '21']) await checkin(`2026-12-${day}T20:00`)
  if (broken === 'fail') db.fail = true
  else db.rows = []
  const before = passport.getPassportPointsBalance()
  const result = await checkin('2026-12-22T20:00')
  assert.equal(result.streakCount, 4, broken)
  assert.equal(result.balance, before + 2, broken)
}

// 換裝置（本機沒有紀錄）：接續伺服器的連續天數；今天已在別處簽過就不再多寫，也不重複加本機點數
reset()
db.rows = [{ checked_in_at: '2026-12-21', streak_count: 4 }]
assert.equal((await checkin('2026-12-22T07:30')).streakCount, 5)
store.clear()
db.points = 0
const duplicate = await checkin('2026-12-22T21:00')
assert.equal(duplicate.streakCount, 5)
assert.equal(duplicate.points, 0, '今日已簽過不重複給點')
assert.equal(duplicate.balance, 0, '本機暫存點數回沖，不重複顯示')
assert.equal(db.rows.length, 2)
assert.equal(db.points, 0, '伺服器紀錄不重複給點')
