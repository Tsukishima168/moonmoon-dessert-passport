import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Play } from 'lucide-react'
import { trackEvent, trackEventWhenReady } from '../../analytics'
import { FAQS, GUIDES, GUIDE_INDEX, LINE_URL, STORE_GACHA_URL, findGuide, type Guide, type GuideLink } from '../guide/content'
import GuidePlay from '../guide/GuidePlay'
import { readDone } from '../guide/progress'
import '../guide/guide.css'

/** 站內換頁時更新標題與 canonical。直接打開網址時，build 產生的 HTML 已經寫好。 */
function useGuideMeta(title: string, path: string) {
  useEffect(() => {
    document.title = `${title}｜月島新手說明`
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', `https://passport.kiwimu.com${path}`)
  }, [title, path])
}

function Action({ link, guide, className }: { link: GuideLink; guide: string; className: string }) {
  return (
    <a className={className} href={link.href} onClick={() => trackEvent('guide_action_click', { guide, link_name: link.label })}>
      {link.label}
      <ArrowRight size={18} aria-hidden="true" />
    </a>
  )
}

function Contact() {
  return (
    <section className="guide-contact" aria-labelledby="guide-contact-title">
      <div>
        <h2 id="guide-contact-title">還是找不到答案？</h2>
        <p>用 LINE 告訴我們，也可以打 <a href="tel:062475468">06-247-5468</a>。</p>
      </div>
      <Action className="member-button" guide="contact" link={{ label: '用 LINE 問月島', href: LINE_URL }} />
    </section>
  )
}

function GuideIndex() {
  const done = readDone().filter((slug) => findGuide(slug))
  useGuideMeta(GUIDE_INDEX.title, '/guide')
  return (
    <>
      <section className="guide-hero">
        <div>
          <h1><span>今天想在月島</span><span>做什麼？</span></h1>
          <p>選一關，跟著 Kiwimu 點一點就會了。不用登入，也不用全部玩完。</p>
          <div className="guide-hero-actions">
            <Link className="member-button member-button-gold" to="/guide/start">第一次來，從這裡開始<ArrowRight size={18} aria-hidden="true" /></Link>
            <Action className="guide-hero-link" guide="in_store" link={{ label: '我在店裡，要抽扭蛋', href: STORE_GACHA_URL }} />
          </div>
        </div>
        <img
          src="/assets/guide/start.webp"
          alt="Kiwimu 走上森林裡的階梯"
          width="900"
          height="900"
        />
      </section>

      <nav className="guide-list" aria-label="新手說明">
        {done.length > 0 && <p>已完成 {done.length} / {GUIDES.length} 關</p>}
        {GUIDES.map((guide) => (
          <Link key={guide.slug} to={`/guide/${guide.slug}`}>
            <img src={guide.slug === 'member' ? '/assets/guide/face.webp' : `/assets/guide/${guide.slug}.webp`} alt="" width="200" height="200" loading="lazy" />
            <strong>{guide.intent}</strong>
            <span>{guide.summary}</span>
            {done.includes(guide.slug) ? <i data-done><Check size={20} aria-label="已完成" /></i> : <i><Play size={18} aria-hidden="true" /></i>}
          </Link>
        ))}
      </nav>

      <section className="guide-faq" aria-labelledby="guide-faq-title">
        <h2 id="guide-faq-title">常見問題</h2>
        <div>
          {FAQS.map(({ q, a, slug }) => (
            <details key={q} className="member-disclosure">
              <summary>
                <span className="member-summary-title">{q}</span>
                <ChevronDown size={18} aria-hidden="true" />
              </summary>
              <div className="guide-answer">
                <p>{a}</p>
                {slug && <Link className="member-link" to={`/guide/${slug}`}>看步驟 <ArrowRight size={16} aria-hidden="true" /></Link>}
              </div>
            </details>
          ))}
        </div>
      </section>
      <Contact />
    </>
  )
}

function GuideText({ slug, onPlay }: { slug: string; onPlay: () => void }) {
  const guide = findGuide(slug)!
  const others = GUIDES.filter((item) => item.slug !== slug)
  const Steps = guide.unordered ? 'ul' : 'ol'
  return (
    <>
      <div className="guide-tools">
        <Link className="guide-back" to="/guide"><ArrowLeft size={18} aria-hidden="true" />全部說明</Link>
        <button type="button" className="guide-back" onClick={onPlay}><Play size={16} aria-hidden="true" />互動版</button>
      </div>
      <article className="guide-article">
        <header>
          <h1>{guide.title}</h1>
          <p>{guide.lead}</p>
          <Action className="member-button guide-primary" guide={slug} link={guide.action} />
        </header>
        <Steps className={guide.unordered ? 'guide-steps is-plain' : 'guide-steps'}>
          {guide.steps.map((step) => (
            <li key={step.title}>
              <h2>{step.title}</h2>
              <p>{step.text}</p>
              {step.link && <Action className="member-link" guide={slug} link={step.link} />}
            </li>
          ))}
        </Steps>
        <aside className="guide-notes" aria-labelledby="guide-notes-title">
          <h2 id="guide-notes-title">先知道這些</h2>
          <ul>{guide.notes.map((note) => <li key={note}>{note}</li>)}</ul>
          {guide.more?.map((link) => <Action key={link.href} className="member-link" guide={slug} link={link} />)}
        </aside>
      </article>
      <nav className="guide-others" aria-label="其他說明">
        <h2>其他說明</h2>
        <div>{others.map((item) => <Link key={item.slug} to={`/guide/${item.slug}`}>{item.intent}</Link>)}</div>
      </nav>
      <Contact />
    </>
  )
}

function Shell({ children, mainRef }: { children: React.ReactNode; mainRef: React.RefObject<HTMLElement | null> }) {
  return (
    <div className="guide ku-passport-route-shell">
      <header className="guide-top">
        <Link to="/guide">月島新手說明</Link>
        <a href="/">會員護照</a>
      </header>
      <main ref={mainRef} tabIndex={-1}>{children}</main>
    </div>
  )
}

function GuideDetail({ guide, mainRef }: { guide: Guide; mainRef: React.RefObject<HTMLElement | null> }) {
  const [text, setText] = useState(false)
  useGuideMeta(guide.title, `/guide/${guide.slug}`)
  const show = (value: boolean) => { setText(value); window.scrollTo(0, 0) }
  return text
    ? <Shell mainRef={mainRef}><GuideText slug={guide.slug} onPlay={() => show(false)} /></Shell>
    : <main ref={mainRef} tabIndex={-1} className="guide-play-main"><GuidePlay guide={guide} onText={() => { trackEvent('guide_text_view', { guide: guide.slug }); show(true) }} /></main>
}

export default function GuidePage() {
  const { slug } = useParams<{ slug: string }>()
  const { pathname } = useLocation()
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)
  const guide = findGuide(slug)
  const name = guide?.slug ?? 'index'

  useEffect(() => {
    trackEventWhenReady('guide_view', { guide: name })
    // 站內換頁才移動焦點與捲動，第一次打開不搶焦點。
    if (first.current) { first.current = false; return }
    window.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [pathname, name])

  return guide
    ? <GuideDetail key={guide.slug} guide={guide} mainRef={main} />
    : <Shell mainRef={main}><GuideIndex /></Shell>
}
