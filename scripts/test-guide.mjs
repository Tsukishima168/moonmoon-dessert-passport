// 檢查 build 出來的說明頁：每篇都有自己的標題與網址、列在 sitemap、連結只到月島自己的站。
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { MOODS, STOPS, WISHES, ENDING, SCENE_BEFORE } from '../src/guide/journeyContent.ts';
import { GUIDES, FAQS, GUIDE_INDEX, LINE_URL, STORE_GACHA_URL } from '../src/guide/content.ts';
import { resolveGuideCompletion } from '../src/guide/progress.ts';

const sitemap = readFileSync('public/sitemap.xml', 'utf8');
const pages = [{ path: '/guide', title: GUIDE_INDEX.title }, ...GUIDES.map((g) => ({ path: `/guide/${g.slug}`, title: g.title }))];

assert.equal(new Set(GUIDES.map((g) => g.slug)).size, GUIDES.length, 'slug 重複');
assert.equal([...sitemap.matchAll(/\/guide/g)].length, pages.length, 'sitemap 的說明頁數量不符');
for (const { path, title } of pages) {
  assert.ok(sitemap.includes(`<loc>https://passport.kiwimu.com${path}</loc>`), `sitemap 缺 ${path}`);
  if (!existsSync('dist/index.html')) continue;
  const html = readFileSync(`dist${path}/index.html`, 'utf8');
  assert.ok(html.includes(`<title>${title}｜月島甜點</title>`), `${path} 標題不對`);
  assert.ok(html.includes(`<link rel="canonical" href="https://passport.kiwimu.com${path}"`), `${path} canonical 不對`);
  assert.ok(html.includes(`<h1>${title}</h1>`) && !html.includes('<h1>月島甜點會員中心</h1>'), `${path} 缺文字版`);
  assert.ok(html.includes('"@type":"BreadcrumbList"'), `${path} 缺 BreadcrumbList`);
  if (path === '/guide') {
    assert.ok(html.includes('"@type":"FAQPage"'), '/guide 缺 FAQPage');
    assert.ok(html.includes('Kiwimu Passport 是什麼？'), '/guide 文字版缺 FAQ');
  }
}

const hosts = new Set(['kiwimu.com', 'map.kiwimu.com', 'shop.kiwimu.com', 'gacha.kiwimu.com', 'passport.kiwimu.com', 'line.me']);
const links = [...WISHES.map((w) => w.href), LINE_URL, STORE_GACHA_URL, ...GUIDES.flatMap((g) => [g.action, ...(g.more ?? []), ...g.steps.flatMap((s) => s.link ?? [])].map((l) => l.href))];
for (const href of links) {
  const url = new URL(href, 'https://passport.kiwimu.com');
  assert.ok(url.protocol === 'https:' && hosts.has(url.hostname), `不該連到 ${href}`);
  // line.me 只准連月島官方帳號，避免誤連到別的活動頁。
  assert.ok(url.hostname !== 'line.me' || url.pathname === '/R/ti/p/@kiwimu', `LINE 連結不是月島官方帳號：${href}`);
}
// 新客人的測驗入口一律走免費的 V1，不能又連回要付費才看得完的 V2。
const quizLinks = [...links, ...readFileSync('src/guide/annan/Island.tsx', 'utf8').matchAll(/https:\/\/kiwimu\.com[^'"]*/g)].map(String);
assert.ok(!quizLinks.some((href) => href.includes('/read/quiz')), '新手說明的測驗要連到 V1（/quiz）');
assert.equal(GUIDES.find((g) => g.slug === 'quiz').action.href, 'https://kiwimu.com/quiz?from=passport_guide');
for (const { slug } of FAQS) assert.ok(!slug || GUIDES.some((g) => g.slug === slug), `FAQ 連到不存在的 ${slug}`);

// 每一步都要有一個互動畫面，而且對話不能太長（手機對話框最多三行）。
const scenes = readFileSync('src/guide/scenes.tsx', 'utf8').split('export const SCENES')[1];
for (const { slug, steps, hello, bye } of GUIDES.filter((g) => g.slug !== 'start')) {
  const list = scenes.match(new RegExp(`\\b${slug}: \\[([^\\]]+)\\]`))?.[1];
  const count = list?.replace(/\([^)]*\)/g, '').split(',').filter((item) => item.trim()).length;
  assert.equal(count, steps.length, `${slug} 的步驟和互動畫面數量不同`);
  for (const line of [hello, bye, ...steps.flatMap((s) => [s.say, s.reply])]) assert.ok(line && line.length <= 34, `對話太長：${line}`);
}

// 登島主線：每種心情的圖都要在，甜點照和對話都不能缺。
for (const mood of MOODS) for (const file of [mood.image, mood.tasteImage]) assert.ok(existsSync(`public${file}`), `缺圖 ${file}`);
assert.equal(STOPS.length, 4);
// 新手旅程每一幕（除了第一幕）都要有「上一步」，且一路退得回 orbit、不繞圈。
const journeyScenes = ['orbit', 'water', 'hello', 'trail', 'mood', 'dessert', 'photo', 'machine', 'blessing', 'paper', 'stamped', 'end'];
for (const scene of journeyScenes.slice(1)) {
  const seen = new Set();
  let at = scene;
  while (SCENE_BEFORE[at]) { assert.ok(!seen.has(at), `${scene} 的上一步繞圈`); seen.add(at); at = SCENE_BEFORE[at]; }
  assert.equal(at, 'orbit', `${scene} 退不回第一幕`);
}
assert.equal(SCENE_BEFORE.orbit, undefined, '第一幕不該有上一步');

// 活動日期、獎項與機率以扭蛋活動頁為準，說明頁不能另外寫一份。
assert.doesNotMatch(JSON.stringify([GUIDES, MOODS, STOPS, WISHES, ENDING]), /20(26|27)|\d+(\.\d+)?%|NT\$/, '說明頁不該寫死日期、機率或價格');
// 互動五關通關判斷：最後一關完成當下（即使尚未重讀 storage）即為全完成，且下一關絕不回指 /guide/start。
const playable = GUIDES.filter((g) => g.slug !== 'start').map((g) => g.slug);
assert.equal(playable.length, 5, '互動教學應為 5 關');
assert.deepEqual(resolveGuideCompletion(playable, 'quiz', []), { allDone: false, nextSlug: 'order' });
assert.deepEqual(resolveGuideCompletion(playable, 'privacy', ['quiz', 'order', 'gacha', 'member']), { allDone: true, nextSlug: null });
assert.deepEqual(resolveGuideCompletion(playable, 'privacy', ['quiz', 'member']), { allDone: false, nextSlug: 'order' });
assert.notEqual(resolveGuideCompletion(playable, 'privacy', []).nextSlug, 'start');

console.log(`Guide: ${pages.length} pages, ${links.length} links passed.`);
