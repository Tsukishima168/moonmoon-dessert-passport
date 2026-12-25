import React, { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Play } from 'lucide-react'
import { trackEventWhenReady } from '../../analytics'
import { FAQS, GUIDES, GUIDE_INDEX, LINE_URL, STORE_GACHA_URL, findGuide, type Guide, type GuideLink } from '../guide/content'
import { LinkArrow } from '../guide/LinkArrow'
import GuidePlay from '../guide/GuidePlay'
import Journey, { Wishes } from '../guide/Journey'
import { findMood, readPass } from '../guide/journeyContent'
import { readDone } from '../guide/progress'
import '../guide/guide.css'

/** 站內換頁時更新標題與 canonical。直接打開網址時，build 產生的 HTML 已經寫好。 */
function useGuideMeta(title: string, path: string) {
  useEffect(() => {
    document.title = `${title}｜月島甜點`
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', `https://passport.kiwimu.com${path}`)
  }, [title, path])
}

function Action({ link, guide, className }: { link: GuideLink; guide: string; className: string }) {
  return (
    <a className={className} href={link.href} onClick={() => trackEventWhenReady('guide_action_click', { guide, link_name: link.label })}>
      {link.label}
      <LinkArrow href={link.href} />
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
  const done = readDone()
  const howTos = GUIDES.filter((guide) => guide.slug !== 'start')
  useGuideMeta(GUIDE_INDEX.title, '/guide')
  return (
    <>
      <section className="guide-hero">
        <div>
          <h1><span>月島，一座</span><span>可以玩的甜點島</span></h1>
          <p>跟著 Kiwimu 走四站：做測驗、挑甜點、到店取貨、開護照。<span className="guide-nowrap">不用先登入。</span></p>
          <div className="guide-hero-actions">
            <Link className="member-button member-button-gold" to="/guide/island" onClick={() => trackEventWhenReady('guide_action_click', { guide: 'index', link_name: '逛月島' })}>第一次來，從這裡開始<ArrowRight size={18} aria-hidden="true" /></Link>
            <Action className="guide-hero-link" guide="in_store" link={{ label: '我在店裡，要抽扭蛋', href: STORE_GACHA_URL }} />
          </div>
        </div>
        <img src="/assets/guide/island/green-welcome.webp" alt="Kiwimu 在月島拱門前揮手" width="622" height="622" />
      </section>

      <section className="guide-wishes" aria-labelledby="guide-wishes-title">
        <h2 id="guide-wishes-title">今天，你想要什麼？</h2>
        <Wishes place="index" />
      </section>

      <nav className="guide-howto" aria-labelledby="guide-howto-title">
        <h2 id="guide-howto-title">第一次用，先試玩一遍</h2>
        <div>
          {howTos.map((guide) => (
            <Link key={guide.slug} to={`/guide/${guide.slug}`}>
              {done.includes(guide.slug) ? <Check size={18} aria-label="試玩過" /> : <Play size={16} aria-hidden="true" />}{guide.intent}
            </Link>
          ))}
        </div>
        {/* 登島證是遊戲，不是第二個起點，所以放在這裡、不放首屏。 */}
        <p className="guide-howto-more"><Link className="member-link" to="/guide/start" onClick={() => trackEventWhenReady('guide_action_click', { guide: 'index', link_name: '登島證' })}>玩一分鐘，拿一張登島證<ArrowRight size={16} aria-hidden="true" /></Link></p>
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
        {/* 「第一次來月島」的起點只有月島導覽，不再另外帶去登島證。 */}
        <div>{others.map((item) => <Link key={item.slug} to={item.slug === 'start' ? '/guide/island' : `/guide/${item.slug}`}>{item.intent}</Link>)}</div>
      </nav>
      <Contact />
    </>
  )
}

function Shell({ children, mainRef }: { children: React.ReactNode; mainRef: React.RefObject<HTMLElement | null> }) {
  return (
    <div className="guide ku-passport-route-shell">
      <header className="guide-top">
        <Link to="/guide">月島新手指南</Link>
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
  const openText = () => { trackEventWhenReady('guide_text_view', { guide: guide.slug }); show(true) }
  return text
    ? <Shell mainRef={mainRef}><GuideText slug={guide.slug} onPlay={() => show(false)} /></Shell>
    : (
      <main ref={mainRef} tabIndex={-1} className="guide-play-main">
        {guide.slug === 'start' ? <Journey onText={openText} /> : <GuidePlay guide={guide} onText={openText} />}
      </main>
    )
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
