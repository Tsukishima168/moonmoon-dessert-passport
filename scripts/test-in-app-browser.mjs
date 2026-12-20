import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const sourcePath = path.resolve('src/lib/inAppBrowser.ts');
const sourceCode = fs.readFileSync(sourcePath, 'utf8');
const transpiled = ts.transpileModule(sourceCode, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;

const mod = await import(`data:text/javascript;base64,${Buffer.from(transpiled).toString('base64')}`);
const { detectInAppBrowser, buildExternalBrowserLoginUrl, hasPendingRewardClaimInSearch } = mod;

// 1. In-app browser detection
assert.deepEqual(
  detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.18.0'),
  { id: 'line', name: 'LINE', supportsLineExternalParam: true },
);
assert.deepEqual(
  detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Barcelona 340.0.0.21.109'),
  { id: 'threads', name: 'Threads', supportsLineExternalParam: false },
);
assert.deepEqual(
  detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22A3354 Instagram 350.0.0.22.90'),
  { id: 'instagram', name: 'Instagram', supportsLineExternalParam: false },
);
assert.deepEqual(
  detectInAppBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) [FBAN/FBIOS;FBAV/480.0.0.50.107]'),
  { id: 'facebook', name: 'Facebook', supportsLineExternalParam: false },
);
assert.deepEqual(
  detectInAppBrowser('Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/128.0.0.0 Mobile Safari/537.36'),
  { id: 'webview', name: 'App', supportsLineExternalParam: false },
);

// Normal browsers must return null
for (const ua of [
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
  '',
  null,
]) {
  assert.equal(detectInAppBrowser(ua), null, `normal UA should not trigger guide: ${ua}`);
}

// 2. External browser URL builder: strips sensitive/transient params, preserves safe redirect_to, blocks open redirect
assert.equal(
  buildExternalBrowserLoginUrl(
    'https://passport.kiwimu.com/?code=abc&state=xyz&email=a@b.c&claim=123&sso_mode=redirect&unlock=secret_spot#frag',
    'https://kiwimu.com/read/INFJ-T?from=v2',
  ),
  'https://passport.kiwimu.com/?unlock=secret_spot&redirect_to=https%3A%2F%2Fkiwimu.com%2Fread%2FINFJ-T%3Ffrom%3Dv2',
);

// LINE adds openExternalBrowser=1
assert.equal(
  buildExternalBrowserLoginUrl(
    'https://passport.kiwimu.com/?sso_mode=redirect',
    'https://shop.kiwimu.com/checkout',
    { forLine: true },
  ),
  'https://passport.kiwimu.com/?redirect_to=https%3A%2F%2Fshop.kiwimu.com%2Fcheckout&openExternalBrowser=1',
);

// Rejects external open redirect & self passport redirect
assert.equal(
  buildExternalBrowserLoginUrl('https://passport.kiwimu.com/', 'https://evil.example.com/phish'),
  'https://passport.kiwimu.com/',
);
assert.equal(
  buildExternalBrowserLoginUrl('https://passport.kiwimu.com/', 'https://passport.kiwimu.com/?tab=hub'),
  'https://passport.kiwimu.com/',
);
assert.equal(
  buildExternalBrowserLoginUrl('javascript:alert(1)', 'https://kiwimu.com/'),
  'https://passport.kiwimu.com/',
);

// 3. Pending reward claim detection (reminds users to re-tap claim after switching browsers)
assert.equal(hasPendingRewardClaimInSearch('?claim_code=ABC123&reward=map_store_badge&from=map_store_badge'), true);
assert.equal(hasPendingRewardClaimInSearch('reward=egg_master_2026_q1'), true);
assert.equal(hasPendingRewardClaimInSearch('?tab=hub&from=map_hero_checkin'), false);
assert.equal(hasPendingRewardClaimInSearch(''), false);

console.log('in-app browser login guard: 19 checks passed');
