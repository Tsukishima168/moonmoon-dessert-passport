// 每日簽到與點數兌換的前端規則：真正的 checkinService＋rewards，假資料庫，不連外。
// 伺服器端規則（連續天數、一天一次、每月上限）由 scripts/regression-checkin.sql 在隔離資料庫測。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const read = (path) => fs.readFileSync(new URL(path, root), 'utf8')
process.env.TZ = 'America/Los_Angeles' // 客人的手機不一定在台灣時區

// 訂單時間固定顯示台灣時間：執行 ShopOrderHistory 真正的 formatDateTime
const ts = createRequire(new URL('package.json', root))('typescript')
const fn = read('components/ShopOrderHistory.tsx').match(/function formatDateTime[\s\S]*?\n}/)[0]
const formatDateTime = new Function(`${ts.transpileModule(fn, {}).outputText}; return formatDateTime`)()
assert.match(formatDateTime('2026-12-24T17:30:00Z'), /^2026\/12\/25\s0?1:30:00$/)

const redeem = read('src/pages/RedeemPage.tsx')
assert.equal(redeem.match(/too_many_attempts_locked: '[^']*請稍後再試/g)?.length, 2, '兩種核銷都要有鎖定說明')
assert.ok(redeem.includes('客人這次有消費') && redeem.includes('每筆消費用一張'), '店員核銷前要看到使用規則')

let reply
const events = []
globalThis.__SB__ = { rpc: async (name) => reply(name), from: () => ({}) }
globalThis.window = { gtag: (...args) => events.push(args) }
const { rolldown } = await import('rolldown')
const load = async (path) => {
  const bundle = await rolldown({
    input: fileURLToPath(new URL(path, root)), platform: 'node', logLevel: 'silent',
    plugins: [{ name: 'stub', resolveId: (id) => (/\/supabase$/.test(id) ? '\0sb' : null), load: (id) => (id === '\0sb' ? 'export const supabase = globalThis.__SB__' : null) }],
  })
  const code = (await bundle.generate({ format: 'esm' })).output[0].code
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
}

// 規則：7 天一輪，第 3 天 1 點、第 7 天 2 點；畫面寫的要和資料庫一致
const checkin = await load('src/lib/checkinService.ts')
assert.deepEqual(Array.from({ length: 15 }, (_, i) => checkin.checkinPoints(i + 1)), [0, 0, 1, 0, 0, 0, 2, 0, 0, 1, 0, 0, 0, 2, 0])
assert.equal(checkin.checkinPoints(0), 0)
const migration = fs.readdirSync(new URL('supabase/migrations/', root)).find((name) => name.endsWith('_member_checkin_and_redeem_limit.sql'))
const sql = read(`supabase/migrations/${migration}`)
const sqlRule = sql.match(/case \(v_streak - 1\) % (\d+) \+ 1 when (\d+) then (\d+) when (\d+) then (\d+) else 0 end/).slice(1).map(Number)
assert.deepEqual(sqlRule, [checkin.CHECKIN_CYCLE_DAYS, ...Object.entries(checkin.CHECKIN_REWARDS).flat().map(Number)])
assert.ok(checkin.CHECKIN_RULE_TEXT.includes('第 3 天 1 點、第 7 天 2 點'))
for (let streak = 0; streak <= 30; streak++) {
  const next = checkin.nextCheckinReward(streak)
  assert.equal(checkin.checkinPoints(streak + next.days), next.points, `連續 ${streak} 天的下一次`)
  for (let day = 1; day < next.days; day++) assert.equal(checkin.checkinPoints(streak + day), 0)
}

// 簽到：點數以伺服器為準；重複簽到不再送追蹤；失敗回 null
reply = () => ({ data: { ok: true, already: false, points: 1, streak: 3, balance: 11 }, error: null })
assert.deepEqual(await checkin.performDailyCheckin(), { already: false, points: 1, streak: 3, balance: 11 })
reply = () => ({ data: { ok: true, already: true, points: 0, streak: 3, balance: 11 }, error: null })
assert.equal((await checkin.performDailyCheckin()).already, true)
assert.equal(events.length, 1)
for (const bad of [() => ({ data: null, error: { message: 'x' } }), () => ({ data: { ok: false, error: 'auth_required' }, error: null }), () => { throw new Error('offline') }]) {
  reply = bad
  assert.equal(await checkin.performDailyCheckin(), null)
  assert.equal(await checkin.fetchCheckinStatus(), null, '讀不到不能當成沒簽到')
}
reply = () => ({ data: { ok: true, today: '2026-12-24', checked_today: true, streak: 2, month_days: [23, 24] }, error: null })
assert.deepEqual(await checkin.fetchCheckinStatus(), { today: '2026-12-24', checkedToday: true, streak: 2, monthDays: [23, 24] })

const taipei = await load('src/lib/taipeiDate.ts')
assert.equal(taipei.msUntilTaipeiMidnight(Date.parse('2026-12-24T23:59:00+08:00')), 60_000)
assert.equal(taipei.taipeiDateKey(Date.parse('2026-12-24T16:00:00Z')), '2026-12-25')

// 兌換券：過期看到期時間；每月次數用台灣月份、取消的不算
const rewards = await load('src/api/rewards.ts')
const now = Date.parse('2027-01-01T00:30:00+08:00')
const row = (issued_at, status = 'issued', expires_at = '2027-01-20T00:00:00Z') => ({ issued_at, status, expires_at })
assert.equal(rewards.countThisMonth([row('2026-12-31T23:59:00+08:00'), row('2027-01-01T00:01:00+08:00'), row('2027-01-01T00:02:00+08:00', 'cancelled')], now), 1)
assert.equal(rewards.couponState(row('2026-12-31T00:00:00Z'), now), 'usable')
assert.equal(rewards.couponState(row('2026-11-01T00:00:00Z', 'issued', '2026-12-01T00:00:00Z'), now), 'expired')
assert.equal(rewards.couponState(row('2026-12-31T00:00:00Z', 'fulfilled'), now), 'used')
assert.match(sql, new RegExp(`\\) >= ${rewards.MONTHLY_REDEEM_LIMIT} THEN`), '畫面的每月上限要和資料庫一致')
console.log('check-in and rewards: server-owned points, 7-day cycle, coupon states and monthly limit passed')
