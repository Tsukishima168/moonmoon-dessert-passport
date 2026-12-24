// 換帳號不混印章、舊資料不遺失、雲端同步：執行真正的 accountStorage／passportUtils／stampSync，
// 瀏覽器儲存與 Supabase 都是記憶體替身，不連外。
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { rolldown } from 'rolldown'

const root = new URL('../', import.meta.url)
const A = 'aaaaaaaa-1111-4111-8111-111111111111'
const B = 'bbbbbbbb-2222-4222-8222-222222222222'

let store = new Map()
let failRemove = false
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => { if (failRemove) throw new Error('interrupted'); store.delete(k) },
  key: (i) => [...store.keys()][i] ?? null, get length() { return store.size },
}
globalThis.document = new EventTarget()
globalThis.window = Object.assign(new EventTarget(), { location: { hostname: 'localhost', search: '', href: 'http://localhost/' }, localStorage })
console.warn = () => {}
console.error = () => {}

let sessionId = null
let cloud = {}
let offline = false
let beforeReply = null
let stampCalls = 0
globalThis.__SB__ = {
  auth: { getSession: async () => ({ data: { session: sessionId ? { user: { id: sessionId } } : null } }) },
  rpc: async (name, args) => {
    if (name !== 'sync_my_passport_stamps') return { error: null, data: null }
    stampCalls += 1
    if (offline) return { error: new Error('offline'), data: null }
    const mine = cloud[sessionId] ??= []
    for (const id of args.p_stamps) if (!mine.includes(id)) mine.push(id)
    const data = [...mine]
    beforeReply?.()
    return { error: null, data }
  },
}

const files = ['passportUtils.ts', 'src/lib/accountStorage.ts', 'src/lib/stampSync.ts']
const bundle = await rolldown({
  input: 'entry', platform: 'node', logLevel: 'silent', transform: { define: { 'import.meta.env': '({})' } },
  plugins: [{
    name: 'stub',
    resolveId: (id) => (/\/supabase$/.test(id) ? '\0sb' : id === 'entry' ? '\0entry' : null),
    load: (id) => (id === '\0sb' ? 'export const supabase = globalThis.__SB__'
      : id === '\0entry' ? files.map((f) => `export * from ${JSON.stringify(fileURLToPath(new URL(f, root)))}`).join('\n') : null),
  }],
})
const code = (await bundle.generate({ format: 'esm' })).output[0].code
let loads = 0
// 每次 load() 等於重新開啟網頁，本機儲存保留
const load = () => import(`data:text/javascript;base64,${Buffer.from(`${code}\n// ${loads += 1}`).toString('base64')}`)
const seed = (entries) => { store = new Map(Object.entries(entries)); failRemove = false; cloud = {}; offline = false; beforeReply = null }
const legacyState = (extra = {}) => JSON.stringify({
  unlockedStamps: ['shop_checkin'], unlockedAchievements: [], redeemedRewards: [], visitedSites: ['moon_map'],
  lastCheckinAt: 1000, points: 12, pointsHistory: [{ id: 't1', type: 'daily_checkin', amount: 12, description: '', timestamp: 1000 }],
  createdAt: 1, lastUpdatedAt: 2, ...extra,
})
const view = (p) => { const s = p.getPassportState(); return { stamps: s.unlockedStamps, points: s.points, sites: s.visitedSites } }
const EMPTY = { stamps: [], points: 0, sites: [] }
const FULL = { stamps: ['shop_checkin'], points: 12, sites: ['moon_map'] }
const login = (p, id) => { sessionId = id; p.switchAccount(id) }

// ── 登出與換帳號 ──
seed({})
let p = await load()
login(p, A)
p.unlockStamp('ig_followed')
p.markSiteVisited('gacha')
p.addPassportPoints(7, 'gacha_earn', 'test')
const ofA = view(p)
assert.deepEqual(ofA, { stamps: ['ig_followed'], points: 7, sites: ['gacha'] })
assert.equal(p.hasStoredMemberPassport(), false, '登入中不提示')
login(p, null)
assert.deepEqual(view(p), EMPTY, '登出後看不到前一人的資料')
assert.equal(p.hasStoredMemberPassport(), true, '登出後提示登入可看到印章')
login(p, B)
assert.deepEqual(view(p), EMPTY, '換帳號後看不到前一人的資料')
p.unlockStamp('line_joined')
login(p, null)
login(p, A)
assert.deepEqual(view(p), ofA, '同一人再登入，資料不遺失')
p = await load()
login(p, A)
assert.deepEqual(view(p), ofA, '重新開啟網頁後仍在')

// ── 訪客第一次登入帶入，只帶一次 ──
seed({ moonmoon_passport: legacyState() })
p = await load()
assert.deepEqual(view(p), FULL, '訪客升級後仍看得到自己的紀錄')
login(p, A)
login(p, A)
assert.deepEqual(view(p), FULL, '帶入一次，不重複加積分')
login(p, null)
assert.deepEqual(view(p), EMPTY)
login(p, B)
assert.deepEqual(view(p), EMPTY, '已帶入 A 的訪客紀錄不能再給 B')

// 搬到一半中斷，而且重開後先蓋了新章：重跑不重複加積分
seed({ moonmoon_passport: legacyState() })
p = await load()
failRemove = true
login(p, A)
failRemove = false
assert.ok(store.has('moonmoon_passport'), '前提：中斷時訪客資料還在')
p.unlockStamp('ig_followed')
p = await load()
login(p, A)
assert.equal(view(p).points, 12, '中斷後重跑，積分只加一次')
assert.deepEqual(view(p).stamps.sort(), ['ig_followed', 'shop_checkin'])
assert.ok(!store.has('moonmoon_passport'))

// ── 舊版資料升級 ──
const synced = (id) => `kiwimu_passport_footprints_synced:${id}`
seed({ moonmoon_passport: legacyState(), [synced(A)]: 'moon_map' })
p = await load()
assert.deepEqual(view(p), EMPTY, '登入過的裝置，升級後訪客看不到會員的舊資料')
login(p, B)
assert.deepEqual(view(p), EMPTY, '舊資料屬於 A，不能帶給 B')
login(p, A)
assert.deepEqual(view(p), FULL, 'A 升級後資料不遺失')
p = await load()
login(p, A)
assert.equal(view(p).points, 12, '遷移可重複執行')

// 兩個人共用過：混在一起的印章各留一份，足跡不分給任何人
seed({ moonmoon_passport: legacyState(), [synced(A)]: 'x', kw_auth_conversion_v1: JSON.stringify({ [B]: { lastAt: 1 } }) })
p = await load()
for (const id of [A, B]) {
  login(p, id)
  assert.deepEqual(view(p), { stamps: ['shop_checkin'], points: 12, sites: [] }, `共用裝置 ${id[0]}`)
}
assert.ok(!store.has('moonmoon_legacy_archive'), '都領回後清掉封存')

// 裝置有 B 的痕跡，升級當下登入中的是 A（只留下裝置編號）：A 的印章不能只判給 B
const deviceA = { moonmoon_passport: legacyState(), [synced(B)]: 'x', moonmoon_device_id: A }
seed(deviceA)
p = await load()
login(p, A)
p.setDeviceId(A)
assert.deepEqual(view(p), { stamps: ['shop_checkin'], points: 12, sites: [] }, '升級當下登入的人拿得回自己的印章')
seed(deviceA)
p = await load()
login(p, B)
p.setDeviceId(B)
p = await load()
login(p, A)
assert.equal(view(p).points, 12, '別人先登入，A 之後仍領得回')
p = await load()
login(p, A)
assert.equal(view(p).points, 12, '只領一次')

// 壞掉的訪客資料不能弄壞帳號資料
seed({ moonmoon_account_storage_v1: '1', moonmoon_passport: '{bad', [`moonmoon_passport:${A}`]: legacyState() })
p = await load()
login(p, A)
assert.deepEqual(view(p), FULL)

// 訪客資料壞掉、會員在本機還沒有資料：登入後仍要能蓋章
seed({ moonmoon_account_storage_v1: '1', moonmoon_passport: '{bad' })
p = await load()
login(p, A)
assert.equal(p.unlockStamp('ig_followed').status, 'added')

// 帳號資料壞掉時，訪客資料不能跟著消失
seed({ moonmoon_account_storage_v1: '1', moonmoon_passport: legacyState(), [`moonmoon_passport:${A}`]: '{bad' })
p = await load()
login(p, A)
assert.deepEqual(view(p), FULL)
assert.equal(store.get(`moonmoon_passport:${A}:broken`), '{bad', '壞掉的原文另存')

// 會員 3 章加訪客 2 章，合併後要補「熟練旅人」
seed({ moonmoon_account_storage_v1: '1', moonmoon_passport: legacyState({ unlockedStamps: ['line_joined', 'ig_followed'] }),
  [`moonmoon_passport:${A}`]: legacyState({ unlockedStamps: ['shop_checkin', 'secret_qr_1', 'secret_qr_2'], unlockedAchievements: ['novice_explorer'], createdAt: 5 }) })
p = await load()
login(p, A)
await p.syncStamps()
assert.deepEqual(p.getUnlockedAchievements(), ['novice_explorer', 'seasoned_traveler'])

// ── 雲端同步 ──
seed({ [`moonmoon_passport:${A}`]: legacyState(), moonmoon_account_storage_v1: '1' })
cloud = { [A]: ['line_joined'], [B]: ['secret_qr_1'] }
p = await load()
login(p, A)
let refreshed = 0
const onRefresh = () => { refreshed += 1 }
document.addEventListener('kiwimu:passport_migrated', onRefresh)
assert.equal(await p.syncStamps(), true)
assert.deepEqual(view(p).stamps, ['shop_checkin', 'line_joined'], '換手機的印章會讀回來')
assert.deepEqual(cloud[A], ['line_joined', 'shop_checkin'], '本機印章會備份')
assert.equal(refreshed, 1)
assert.equal(await p.syncStamps(), true)
assert.equal(refreshed, 1, '沒有變動就不重新整理畫面')
assert.equal(view(p).points, 12, '同步印章不影響積分')
document.removeEventListener('kiwimu:passport_migrated', onRefresh)

// 清空的新裝置不會清掉雲端
store = new Map()
p = await load()
login(p, A)
await p.syncStamps()
assert.deepEqual(view(p).stamps, ['line_joined', 'shop_checkin'])
assert.deepEqual(p.getUnlockedAchievements(), ['novice_explorer'], '徽章依印章數補回')

// 斷線：本機不變，恢復後補上；蓋章會自動觸發
const stop = p.startStampSync()
offline = true
p.unlockStamp('ig_followed')
await new Promise((r) => setTimeout(r, 5))
assert.ok(view(p).stamps.includes('ig_followed') && !cloud[A].includes('ig_followed'))
offline = false
window.dispatchEvent(new Event('online'))
await new Promise((r) => setTimeout(r, 5))
assert.ok(cloud[A].includes('ig_followed'), '恢復連線後補上')
stop()

// 等待期間換人：A 的回覆不能寫進 B
cloud[A].push('secret_qr_2')
beforeReply = () => { beforeReply = null; login(p, B) }
await p.syncStamps()
assert.deepEqual(view(p).stamps, [], 'A 的印章不能寫進 B')

// 別的分頁已換人：這一頁還是 A，不能送進 B
login(p, A)
sessionId = B
const before = stampCalls
assert.equal(await p.syncStamps(), false)
assert.equal(stampCalls, before)
assert.deepEqual(cloud[B], ['secret_qr_1'])

// 訪客不同步
login(p, null)
assert.equal(await p.syncStamps(), false)

console.log('Account storage: sign-out, switch, guest merge, interrupted merge, legacy upgrade, shared device and cloud stamp sync passed')
