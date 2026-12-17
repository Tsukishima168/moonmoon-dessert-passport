// 訂單取貨時間的顯示：執行真正的 src/lib/orderLabels.ts，不連外。
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const ts = createRequire(new URL('../package.json', import.meta.url))('typescript');
const source = fs.readFileSync(new URL('../src/lib/orderLabels.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { formatPickupTime } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

for (const [checkout_site, pickup_time, expected] of [
  ['shop', '2026-12-25 16:00-17:00', '2026/12/25 16:00–17:00'], // 舊寫法會顯示成 12/26 17:00
  ['map', '2026-12-25 13:00-14:00', '2026/12/25 13:00–14:00'],
  ['map', '2026-12-25 18:00', '2026/12/25 18:00'],
  ['map', '2026-12-25 13:00', '2026/12/25（時間以門市約定為準）'],
  ['shop', '2026-12-25 13:00', '2026/12/25 13:00'],
  ['map', '2026-12-05', '2026/12/5（時間以門市約定為準）'],
  ['map', '', '請向門市確認'],
]) assert.equal(formatPickupTime({ checkout_site, pickup_time }), expected);
console.log('pickup time label: ok');
