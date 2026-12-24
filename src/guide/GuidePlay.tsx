import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react'
import { LinkArrow } from './LinkArrow'
import { trackEventWhenReady } from '../../analytics'
import { GUIDES, type Guide } from './content'
import { markDone, readDone, resolveGuideCompletion } from './progress'
import { SCENES } from './scenes'
import './play.css'

const cover = (slug: string) => slug === 'member'
  ? '/assets/member-green/kiwimu-welcome-841d2d20d0.webp'
  : `/assets/guide/${slug}.webp`

/** step：-1 開場、0…n-1 每一步、n 過關。 */
export default function GuidePlay({ guide, onText }: { guide: Guide; onText: () => void }) {
  const visited = useRef(new Set<number>())
  const interacted = useRef(new Set<number>())
  const total = guide.steps.length
  const [step, setStep] = useState(-1)
  const [acted, setActed] = useState<number[]>([])
  const next = useRef<HTMLButtonElement>(null)
  const finished = step === total
  const current = guide.steps[step]
  const done = acted.includes(step)
  const Scene = current && SCENES[guide.slug][step]
  const playableSlugs = GUIDES.filter((item) => item.slug !== 'start').map((item) => item.slug)
  const { allDone, nextSlug } = finished
    ? resolveGuideCompletion(playableSlugs, guide.slug, readDone())
    : { allDone: false, nextSlug: null }

  useEffect(() => {
    if (!finished) return
    markDone(guide.slug)
    trackEventWhenReady('guide_complete', { guide: guide.slug })
  }, [finished, guide.slug])

  const go = (to: number) => {
    if (to >= 0 && to < total && !visited.current.has(to)) {
      if (!visited.current.size) trackEventWhenReady('guide_start', { guide: guide.slug })
      visited.current.add(to)
      trackEventWhenReady('guide_step_view', { guide: guide.slug, step: to + 1 })
    }
    setStep(to)
  }
  const act = () => {
    if (done || step < 0 || interacted.current.has(step)) return
    interacted.current.add(step)
    trackEventWhenReady('guide_step_action', { guide: guide.slug, step: step + 1 })
    setActed((list) => [...list, step])
    // 點過之後，鍵盤與讀屏使用者直接接到「下一步」。
    requestAnimationFrame(() => next.current?.focus({ preventScroll: true }))
  }

  const line = step === -1
    ? guide.hello
    : finished
      ? (allDone ? '五個玩法都學會了！去月島逛逛，或回說明頁挑一個開始玩。' : guide.bye)
      : done ? current.reply : current.say
  const action = (className: string, label = guide.action.label) => (
    <a className={className} href={guide.action.href} onClick={() => trackEventWhenReady('guide_action_click', { guide: guide.slug, link_name: guide.action.label, step })}>
      {label}<LinkArrow href={guide.action.href} />
    </a>
  )

  return (
    <section className="play" aria-label={guide.title}>
      <header className="play-top">
        <Link to="/guide" aria-label="離開，回全部說明"><X size={22} aria-hidden="true" /></Link>
        <ol className="play-steps" aria-label={`進度：${Math.min(Math.max(step + 1, 0), total)} / ${total}`}>
          {guide.steps.map((item, i) => <li key={item.title} data-state={i < step ? 'past' : i === step ? 'now' : undefined} />)}
        </ol>
        <button type="button" onClick={onText}>文字版</button>
      </header>

      <div className="play-stage" data-cover={!Scene || undefined}>
        {Scene
          ? <div className="play-scene" key={step}><Scene done={done} act={act} /></div>
          : <img className="play-cover" data-contain={guide.slug === 'member' || undefined} src={cover(guide.slug)} alt="Kiwimu" />}
        {finished && <span className="play-clear"><Check size={34} aria-hidden="true" />{allDone ? '全部完成' : '完成'}</span>}
      </div>

      <div className="play-dialog">
        <img src="/assets/guide/face.webp" alt="" width="200" height="200" />
        <div className="play-line" key={`${step}-${done}`}>
          {step === -1 ? <h1>{guide.intent}</h1> : finished ? <h1>{allDone ? '五關試玩全部完成' : guide.intent}</h1> : <h2>{current.title}</h2>}
          <p aria-live="polite">{line}</p>
        </div>
        <div className="play-actions">
          {step === -1 && <>
            {action('play-skip', '略過教學')}
            <button type="button" className="play-next is-ready" onClick={() => go(0)}>開始<ArrowRight size={18} aria-hidden="true" /></button>
          </>}
          {current && <>
            <button type="button" className="play-prev" aria-label="上一步" onClick={() => go(step - 1)}><ArrowLeft size={20} aria-hidden="true" /></button>
            <button type="button" ref={next} className={done ? 'play-next is-ready' : 'play-next'} onClick={() => go(step + 1)}>{step === total - 1 ? '完成' : '下一步'}<ArrowRight size={18} aria-hidden="true" /></button>
          </>}
          {finished && (allDone ? <>
            <Link className="play-skip" to="/guide">回全部說明</Link>
            <Link className="play-next is-ready" to="/guide/island" onClick={() => trackEventWhenReady('guide_action_click', { guide: guide.slug, link_name: '逛月島', step })}>
              打開月島導覽<ArrowRight size={18} aria-hidden="true" />
            </Link>
          </> : <>
            <Link className="play-skip" to={nextSlug ? `/guide/${nextSlug}` : '/guide'}>下一關</Link>
            {action('play-next is-ready')}
          </>)}
        </div>
      </div>
    </section>
  )
}
