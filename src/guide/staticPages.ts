import { FAQS, GUIDES, GUIDE_INDEX } from './content';

const ORIGIN = 'https://passport.kiwimu.com';

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 找不到要換的標籤就中止 build，避免說明頁默默沿用會員中心的標題。 */
const swap = (html: string, pattern: RegExp, value: string) => {
  if (!pattern.test(html)) throw new Error(`guide-static-pages: index.html 找不到 ${pattern}`);
  return html.replace(pattern, (_match, before: string, after: string) => `${before}${escape(value)}${after}`);
};

export function guideStaticPages(template: string) {
  const faqHtml = `<section aria-label="常見問題"><h2>常見問題</h2><dl>${FAQS.map(
    ({ q, a }) => `<dt><strong>${escape(q)}</strong></dt><dd>${escape(a)}</dd>`,
  ).join('')}</dl></section>`;

  const pages = [
    {
      path: '/guide',
      title: GUIDE_INDEX.title,
      description: GUIDE_INDEX.description,
      body: GUIDES.map((guide) => `<li><a href="/guide/${guide.slug}">${escape(guide.intent)}</a>：${escape(guide.summary)}</li>`).join(''),
      extraHtml: faqHtml,
      includeFaqSchema: true,
    },
    ...GUIDES.map((guide) => ({
      path: `/guide/${guide.slug}`,
      title: guide.title,
      description: guide.lead,
      body: [...guide.steps.map((step) => `${step.title}：${step.text}`), ...guide.notes].map((text) => `<li>${escape(text)}</li>`).join(''),
      extraHtml: '',
      includeFaqSchema: false,
    })),
  ];

  return pages.map(({ path, title, description, body, extraHtml, includeFaqSchema }) => {
    const fullTitle = `${title}｜月島甜點`;
    const canonical = ORIGIN + path;
    let html = swap(template, /(<title>)[^<]*(<\/title>)/, fullTitle);
    html = swap(html, /(<link rel="canonical" href=")[^"]*(")/, canonical);
    html = swap(html, /(<meta property="og:url" content=")[^"]*(")/, canonical);
    for (const name of ['name="description"', 'property="og:description"', 'name="twitter:description"']) {
      html = swap(html, new RegExp(`(<meta ${name} content=")[^"]*(")`), description);
    }
    for (const name of ['property="og:title"', 'name="twitter:title"']) {
      html = swap(html, new RegExp(`(<meta ${name} content=")[^"]*(")`), fullTitle);
    }

    const breadcrumbItems = [
      { '@type': 'ListItem', position: 1, name: 'Kiwimu Passport', item: `${ORIGIN}/` },
      { '@type': 'ListItem', position: 2, name: GUIDE_INDEX.title, item: `${ORIGIN}/guide` },
      ...(path === '/guide' ? [] : [{ '@type': 'ListItem', position: 3, name: title, item: canonical }]),
    ];
    const graph: Record<string, unknown>[] = [
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonical}#breadcrumb`,
        itemListElement: breadcrumbItems,
      },
    ];
    if (includeFaqSchema) {
      graph.push({
        '@type': 'FAQPage',
        '@id': `${canonical}#faq`,
        mainEntity: FAQS.map(({ q, a }) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: a },
        })),
      });
    }
    const schemaJson = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
    html = html.replace('</head>', () => `    <script type="application/ld+json" id="guide-schema">${schemaJson}</script>\n</head>`);

    // index.html 的 #root 裡有一段 JavaScript 載入前的文字，換成這一篇的內容。
    const fallback = /(<div id="root">\s*<main[^>]*>)[\s\S]*?(<\/main>)/;
    if (!fallback.test(html)) throw new Error('guide-static-pages: index.html 找不到 #root 的文字版');
    html = html.replace(fallback, (_match, before: string, after: string) =>
      `${before}<h1>${escape(title)}</h1><p>${escape(description)}</p><ul>${body}</ul>${extraHtml}<p><a href="/guide">全部說明</a></p>${after}`);
    return { file: `${path.slice(1)}/index.html`, html };
  });
}
