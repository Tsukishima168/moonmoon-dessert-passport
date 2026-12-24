// 登入返回網址、錯誤提示、網址清理：執行 SupabaseAuthContext 真正的 effect，搭配真的 supabase-js、authStorage、oauthSafety。
// 不連外，也不讀 .env；fetch、瀏覽器儲存與網址都是記憶體替身。
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';

const ts = createRequire(new URL('../package.json', import.meta.url))('typescript');
const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const target = ts.ScriptTarget.ES2022;

const tree = ts.createSourceFile('a.tsx', read('../src/contexts/SupabaseAuthContext.tsx'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let effect;
(function walk(node) {
  if (ts.isCallExpression(node) && node.expression.getText(tree) === 'useEffect') effect = node.arguments[0];
  ts.forEachChild(node, walk);
})(tree);
assert(effect, 'SupabaseAuthProvider effect is required');
const effectCode = ts.transpileModule(`(${effect.getText(tree)})`, { compilerOptions: { target } }).outputText;

// 兩個真正的工具檔，改用測試的 window／sessionStorage。
function helpers(context, path) {
  const code = ts.transpileModule(read(path).replaceAll('import.meta.env', '({})'), {
    compilerOptions: { target, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { ...context, exports });
  return exports;
}

const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const user = { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', email: 'guest@example.invalid' };
const session = expires => ({ access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: user.id, exp: expires })}.c2ln`,
  refresh_token: 'r', expires_at: expires, expires_in: 3600, token_type: 'bearer', user });
const reply = (status, body) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const back = 'https://shop.kiwimu.com/checkout';

async function visit({ href = `https://passport.kiwimu.com/?redirect_to=${encodeURIComponent(back)}`, saved, fetch = reply(200, {}), sessionError }) {
  const url = new URL(href);
  const store = new Map();
  const left = [];
  const location = {
    get href() { return url.href; }, set href(value) { left.push(value); },
    get search() { return url.search; }, get pathname() { return url.pathname; }, get hash() { return url.hash; },
    origin: url.origin, hostname: url.hostname, protocol: url.protocol,
  };
  const window = { location, history: { replaceState(_s, _t, next) { url.href = new URL(next, url).href; } } };
  const sessionStorage = {
    getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key),
  };
  const globals = { window, sessionStorage, URL, URLSearchParams, document: { cookie: '' } };
  const storage = helpers(globals, '../src/lib/authStorage.ts');
  const safety = helpers(globals, '../src/lib/oauthSafety.ts');
  const memory = saved ? { auth: JSON.stringify(saved) } : {};
  const client = createClient('https://auth.example.invalid', 'key', {
    global: { fetch },
    auth: { storageKey: 'auth', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'pkce', storage: {
      getItem: async key => memory[key] ?? null,
      setItem: async (key, value) => { memory[key] = value; },
      removeItem: async key => { delete memory[key]; },
    } },
  });
  client.rpc = async () => ({ error: null });
  if (sessionError) {
    // 套件斷線時會重試約 25 秒才回報；保留原本的事件順序，只換掉結果。
    const original = client.auth.getSession.bind(client.auth);
    client.auth.getSession = async () => { await original(); return { data: { session: null }, error: sessionError }; };
  }
  const state = { user: undefined, error: null };
  const accounts = [];
  const unmount = vm.runInNewContext(effectCode, {
    ...globals, ...storage, ...safety, supabase: client, localStorage: { removeItem() {} },
    console: { ...console, error() {}, warn() {} }, Promise, setTimeout, Date, Number, Math,
    getIncomingSsoMode: () => null, saveSsoBrokerMode() {}, removeSsoBrokerParams() {}, notifySsoBrokerComplete: () => false,
    trackAuthConversion() {}, registerPendingDelivery() {}, runAfterPendingDelivery: run => run(), setDeviceId() {},
    forgetVisitedSites() {}, startStampSync: () => () => {}, syncStamps: async () => true,
    switchAccount: id => { accounts.push(id); },
    setUser: value => {
      assert.equal(accounts.at(-1), value?.id ?? null, '畫面換人之前，本機護照要先切到同一個帳號');
      state.user = value;
    }, setLoading() {}, setError: value => { state.error = value; },
  })();
  // 等到 getSession 的後續處理跑完（過期 session 會先嘗試更新）。
  await client.auth.getSession();
  await new Promise(resolve => setTimeout(resolve, 50));
  return { state, accounts, left, url, client, pending: () => storage.getPendingRedirectTo(), storage, unmount };
}

const rejected = reply(400, { error: 'invalid_grant', message: 'Invalid Refresh Token' });
// 套件會把被拒絕的更新印到 console，這是預期中的情境。
const original = console.error;
console.error = () => {};
const expired = await visit({ saved: session(now - 10), fetch: rejected });
console.error = original;
assert.equal(expired.state.user, null);
assert.equal(expired.pending(), back, '舊登入失效時，返回網址必須留到重新登入之後');
assert.deepEqual(expired.left, []);

const guest = await visit({});
assert.equal(guest.pending(), back, '未登入的客人保留返回網址');

const member = await visit({ saved: session(now + 3600) });
assert.deepEqual(member.left, [back], '已登入的會員直接回原站，只導向一次');

const leaving = await visit({ href: 'https://passport.kiwimu.com/', saved: session(now + 3600) });
leaving.storage.saveRedirectTo(back);
await leaving.client.auth.signOut();
assert.equal(leaving.state.user, null);
assert.deepEqual(leaving.accounts.filter((id, i, all) => id !== all[i - 1]), [user.id, null], '登出後本機護照要切回訪客');
assert.equal(leaving.pending(), null, '登入中的人主動登出要清掉返回網址');

const residue = await visit({ href: 'https://passport.kiwimu.com/?code=bad&state=used&tab=hub' });
assert.equal(residue.url.search, '?tab=hub', '登入交換失敗後要清掉網址上的 code/state');

const offline = await visit({ sessionError: new Error('Failed to fetch') });
assert.match(offline.state.error ?? '', /無法確認登入狀態/, '斷線無法確認登入時要提示客人');
assert.equal(offline.pending(), back);
console.log('PASS Passport return URL, stale session, sign-out, callback cleanup, offline notice (real supabase-js)');
process.exit(0);
