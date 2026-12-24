import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../package.json', import.meta.url));
const ts = require('typescript');
const source = fs.readFileSync(new URL('../components/MemberHub.tsx', import.meta.url), 'utf8');
const root = ts.createSourceFile('MemberHub.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let effect;
function walk(node) {
  if (ts.isCallExpression(node) && node.expression.getText(root) === 'useEffect'
    && node.arguments[0].getText(root).includes('const hydrateFootprints')) {
    effect = node.arguments[0];
  }
  ts.forEachChild(node, walk);
}
walk(root);
assert(effect, 'Actual MemberHub hydration effect is required');
const code = ts.transpileModule(`(${effect.getText(root)})`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

// 用真正的 constants.tsx 取得目前的 STAMPS（google_review 已於 2026-10-28 移除）。
const constantsCode = ts.transpileModule(fs.readFileSync(new URL('../constants.tsx', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
}).outputText;
const { STAMPS } = await import(`data:text/javascript;base64,${Buffer.from(constantsCode).toString('base64')}`);

function harness(unlockedStamps = []) {
  let resolveFootprints, resolveMbti;
  const writes = [];
  const stampCounts = [];
  const stampsState = [...unlockedStamps];
  let activeAuth = 'account-a';
  const context = {
    user: { id: 'account-a' },
    readStoredMbtiResult: () => null,
    setMbtiType: value => writes.push(['state-mbti', value]),
    getPassportState: () => ({ unlockedStamps: [...stampsState] }),
    unlockStamp: id => {
      writes.push(['unlock-stamp', id]);
      if (stampsState.includes(id)) return { status: 'duplicate' };
      stampsState.push(id);
      return { status: 'added', achievements: [] };
    },
    STAMPS,
    setStampCount: count => stampCounts.push(count),
    getVisitedSites: () => [],
    loadCloudFootprints: () => new Promise(resolve => { resolveFootprints = resolve; }),
    loadCloudMbtiResult: () => new Promise(resolve => { resolveMbti = resolve; }),
    saveStoredMbtiResult: result => writes.push(['local-mbti', result.mbtiType]),
    markSiteVisited: id => writes.push(['local-footprint', id]),
    markCloudFootprint: id => writes.push(['cloud-footprint', activeAuth, id]),
    syncLocalFootprintsOnce: (id, sites) => writes.push(['local-sync-key', id, sites]),
    detectIncomingSite: () => 'moon_map',
    window: { __PASSPORT_INITIAL_SEARCH__: '?from=map_return', location: { pathname: '/' } },
    document: { referrer: '' },
    URLSearchParams,
    trackEvent() {},
    setVisitedSites: sites => writes.push(['state-footprints', sites]),
  };
  const callback = vm.runInNewContext(code, context);
  const cleanup = callback();
  return {
    writes,
    stampCounts,
    cleanup,
    switchAccount() { activeAuth = 'account-b'; },
    settle() {
      resolveFootprints(['dessert_booking']);
      resolveMbti({ mbtiType: 'INTJ' });
    },
  };
}
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

const stale = harness();
stale.cleanup();
stale.switchAccount();
stale.settle();
await flush();
assert.equal(stale.writes.length, 0, 'Cancelled account-A hydration must not write local, cloud, sync-key, or UI state after switching to B');

const active = harness();
active.settle();
await flush();
assert(active.writes.some(row => row[0] === 'local-mbti' && row[1] === 'INTJ'));
assert(active.writes.some(row => row[0] === 'unlock-stamp' && row[1] === 'quiz_completed'), 'Cloud MBTI result must auto-award quiz_completed stamp');
assert(active.stampCounts.at(-1) === 1, 'Stamp count must refresh immediately after auto-awarding quiz_completed');
assert(active.writes.some(row => row[0] === 'cloud-footprint' && row[1] === 'account-a' && row[2] === 'moon_map'));
assert(active.writes.some(row => row[0] === 'local-sync-key' && row[1] === 'account-a'));
assert(active.writes.some(row => row[0] === 'state-footprints'));
active.cleanup();

// 店員核銷密碼：先檢查鎖定再比對密碼，而且每個來源各算各的（完整行為見 scripts/test-staff-auth-db.py）
const staffLockSql = fs.readFileSync(new URL('../supabase/migrations/20261224140506_staff_auth_per_source_lock.sql', import.meta.url), 'utf8');
const lockCheck = staffLockSql.indexOf('>= 20 THEN');
assert(lockCheck > 0 && lockCheck < staffLockSql.indexOf('sha256(convert_to(p_staff_password'), 'Lockout check must run before password comparison');
assert(!/->> 'x-(forwarded-for|real-ip)'/.test(staffLockSql), 'Staff lock must not trust spoofable headers');

// 登出（含登入過期）不能刪掉本機的印章與積分（依帳號分開存），只清會回寫雲端的資料
const authContextSource = fs.readFileSync(new URL('../src/contexts/SupabaseAuthContext.tsx', import.meta.url), 'utf8');
const keysToClear = authContextSource.match(/const keysToClear = \[([\s\S]*?)\]/)?.[1] ?? '';
assert(keysToClear.includes("'user_mbti_result'"), 'Sign-out must clear the previous member MBTI cache');
for (const key of ['moonmoon_passport', 'moonmoon_points_last_sync_ts', 'moonmoon_points_sync_ledger']) {
  assert(!keysToClear.includes(`'${key}'`), `Sign-out must keep device-only record ${key}`);
}
assert(authContextSource.includes('forgetVisitedSites();'), 'Sign-out must forget visited sites');
assert(authContextSource.indexOf('forgetVisitedSites();') < authContextSource.indexOf('for (const key of keysToClear)'), 'Legacy passport must be archived before the device id is removed');

// 核銷 RPC 回傳的每個錯誤代碼，核銷頁都要有對應說明
const redeemPageSource = fs.readFileSync(new URL('../src/pages/RedeemPage.tsx', import.meta.url), 'utf8');
const fulfillSql = staffLockSql.slice(staffLockSql.indexOf('FUNCTION public.fulfill_reward_redemption_staff'));
const fulfillErrors = [...fulfillSql.matchAll(/'error', '([a-z_]+)'/g)].map(match => match[1]);
assert(fulfillErrors.length >= 9, 'Fulfilment error codes must be readable from the migration');
for (const code of fulfillErrors) assert(redeemPageSource.includes(`${code}: '`), `RedeemPage must explain ${code}`);

// 「印章收集 N 枚」只算目前印章清單還存在的 id：舊使用者本機留著的 google_review（已移除）不能被算進去，
// 秘密徽章 egg_master_2026_q1 仍在清單內要照算，未知 id 也不計。
const legacy = harness(['shop_checkin', 'quiz_completed', 'google_review', 'egg_master_2026_q1', 'totally_unknown_stamp']);
legacy.cleanup();
assert.deepEqual(legacy.stampCounts, [3], 'Stamp count must ignore removed/unknown ids such as google_review');
const fresh = harness([]);
fresh.cleanup();
assert.deepEqual(fresh.stampCounts, [0], 'Empty passport has zero stamps');

console.log('MemberHub hydration review: 7 actual-effect assertions passed; cancelled account writes prevented, active hydration preserved. All storage/auth/network calls mocked.');
