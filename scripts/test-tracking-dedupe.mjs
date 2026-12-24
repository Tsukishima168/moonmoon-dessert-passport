// 追蹤去重：sign_up 同帳號只記一次、login 30 分鐘內只記一次；每日簽到只送一次 passport_checkin。
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const ts = createRequire(new URL('../package.json', import.meta.url))('typescript');
const load = async (path) => {
  const source = fs.readFileSync(new URL(path, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
};
const { decideAuthConversion } = await load('../src/lib/authConversionGuard.ts');

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const T = 1_800_000_000_000;
const MIN = 60_000;

// 新帳號：第一次是 sign_up，重新整理／回到登入連結不再算
{
  const storage = memory();
  const user = { userId: 'u1', createdAt: T, lastSignInAt: T + 2000, storage };
  assert.equal(decideAuthConversion({ ...user, now: T + 3000 }), 'sign_up');
  assert.equal(decideAuthConversion({ ...user, now: T + 60_000 }), null);
  assert.equal(decideAuthConversion({ ...user, now: T + 20 * MIN }), null);
  // 31 分鐘後再登入：算 login，不是 sign_up
  assert.equal(decideAuthConversion({ ...user, lastSignInAt: T + 31 * MIN, now: T + 31 * MIN }), 'login');
}
// 舊帳號很久之後第一次在這台裝置登入，就算 created_at 與 last_sign_in_at 很近也不算新註冊
{
  const storage = memory();
  assert.equal(decideAuthConversion({ userId: 'u2', createdAt: T, lastSignInAt: T + 1000, now: T + 3 * 24 * 60 * MIN, storage }), 'login');
}
// 回訪者：30 分鐘內只記一次 login
{
  const storage = memory();
  const user = { userId: 'u3', createdAt: T - 90 * 24 * 60 * MIN, lastSignInAt: T, storage };
  assert.equal(decideAuthConversion({ ...user, now: T }), 'login');
  assert.equal(decideAuthConversion({ ...user, now: T + 10 * MIN }), null);
  assert.equal(decideAuthConversion({ ...user, now: T + 40 * MIN }), 'login');
}
// 無法寫入（無痕模式）時照常送
assert.equal(decideAuthConversion({ userId: 'u4', createdAt: T, lastSignInAt: T, now: T, storage: null }), 'sign_up');

// 每日簽到：全站只有 checkinService 送 passport_checkin（GPS 門市打卡另計）
const count = (path) => (fs.readFileSync(new URL(path, import.meta.url), 'utf8').match(/'passport_checkin'/g) || []).length;
assert.equal(count('../passportUtils.ts'), 0);
assert.equal(count('../components/CheckinModal.tsx'), 0);
assert.equal(count('../src/lib/checkinService.ts'), 1);

// GA4 page_location 帶回原始 utm
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.ok(html.includes("page_location: pageLocation.toString()"), 'GA4 config 要帶原始 utm 的 page_location');
assert.ok(html.includes("'client_error'"), '要收集手機上的錯誤');
console.log('tracking dedupe: sign_up once per account, login once per 30 min, one passport_checkin per tap, utm restored for GA4');
