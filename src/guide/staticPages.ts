import { GUIDES, GUIDE_INDEX } from './content';

const ORIGIN = 'https://passport.kiwimu.com';

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 找不到要換的標籤就中止 build，避免說明頁默默沿用會員中心的標題。 */
const swap = (html: string, pattern: RegExp, value: string) => {
  if (!pattern.test(html)) throw new Error(`guide-static-pages: index.html 找不到 ${pattern}`);
  return html.replace(pattern, (_match, before: string, after: string) => `${before}${escape(value)}${after}`);
};

export function guideStaticPages(template: string) {
  const pages = [
    {
      path: '/guide',
      title: GUIDE_INDEX.title,
      description: GUIDE_INDEX.description,
      body: GUIDES.map((guide) => `<li><a href="/guide/${guide.slug}">${escape(guide.intent)}</a>：${escape(guide.summary)}</li>`).join(''),
    },
    ...GUIDES.map((guide) => ({
      path: `/guide/${guide.slug}`,
      title: guide.title,
      description: guide.lead,
      body: [...guide.steps.map((step) => `${step.title}：${step.text}`), ...guide.notes].map((text) => `<li>${escape(text)}</li>`).join(''),
    })),
  ];

  return pages.map(({ path, title, description, body }) => {
    const fullTitle = `${title}｜月島新手說明`;
    let html = swap(template, /(<title>)[^<]*(<\/title>)/, fullTitle);
    html = swap(html, /(<link rel="canonical" href=")[^"]*(")/, ORIGIN + path);
    html = swap(html, /(<meta property="og:url" content=")[^"]*(")/, ORIGIN + path);
    for (const name of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
      html = swap(html, new RegExp(`(<meta ${name} content=")[^"]*(")`), description);
    }
    for (const name of ['property="og:title"', 'name="twitter:title"']) {
      html = swap(html, new RegExp(`(<meta ${name} content=")[^"]*(")`), fullTitle);
    }
    // index.html 的 #root 裡有一段 JavaScript 載入前的文字，換成這一篇的內容。
    const fallback = /(<div id="root">\s*<main[^>]*>)[\s\S]*?(<\/main>)/;
    if (!fallback.test(html)) throw new Error('guide-static-pages: index.html 找不到 #root 的文字版');
    html = html.replace(fallback, (_match, before: string, after: string) =>
      `${before}<h1>${escape(title)}</h1><p>${escape(description)}</p><ul>${body}</ul><p><a href="/guide">全部說明</a></p>${after}`);
    return { file: `${path.slice(1)}/index.html`, html };
  });
}
