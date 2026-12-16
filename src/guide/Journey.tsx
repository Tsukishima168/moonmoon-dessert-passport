import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, Share2, X } from 'lucide-react'
import { trackEvent } from '../../analytics'
import { ENDING, MOODS, STOPS, WISHES, findMood, savePass, type Mood, type Pass } from './journeyContent'
import { markDone } from './progress'
import './play.css'
import './journey.css'

const reward = (mood: Mood | undefined, index: number) =>
  [mood?.image, mood?.tasteImage, '/assets/guide/capsule.webp', null][index]

/** 登島證：旅程結尾和說明首頁共用。 */
export function IslandPass({ mood, date, stamped = true, onStamp }: { mood: Mood; date: string; stamped?: boolean; onStamp?: () => void }) {
  return (
    <div className="pass">
      <div className="pass-head"><span>月島登島證</span><small>{date}</small></div>
      <div className="pass-photos">
        <img src={mood.image} alt={`今天的 Kiwimu：${mood.label}`} width="600" height="600" />
        <img src={mood.tasteImage} alt={mood.taste} width="640" height="640" />
      </div>
      <dl>
        <div><dt>今天的心情</dt><dd>{mood.label}</dd></div>
        <div><dt>今天這一味</dt><dd>{mood.taste}</dd></div>
      </dl>
      <p>{mood.blessing}</p>
      {stamped
        ? <span className="pass-stamp"><b>月島</b>登島完成</span>
        : <button type="button" className="pass-stamp play-tap" onClick={onStamp}>在這裡<br />蓋章</button>}
    </div>
  )
}

export function Wishes({ place }: { place: string }) {
  return (
    <ul className="wishes">
      {WISHES.map(({ want, get, image, href }) => (
        <li key={want}>
          <a href={href} onClick={() => trackEvent('guide_action_click', { guide: place, link_name: want })}>
            <img src={image} alt="" width="200" height="200" loading="lazy" />
            <strong>{want}</strong><span>{get}</span><ArrowRight size={20} aria-hidden="true" />
          </a>
        </li>
      ))}
    </ul>
  )
}

function ShareButton({ mood }: { mood: Mood }) {
  const [note, setNote] = useState('')
  const share = async () => {
    const url = 'https://passport.kiwimu.com/guide/start?from=island_share'
    const text = `我今天登上月島了。心情：${mood.label}，配到${mood.taste}。你會配到哪一味？`
    trackEvent('guide_share', { mood: mood.id })
    try {
      if (navigator.share) await navigator.share({ title: '月島登島證', text, url })
      else { await navigator.clipboard.writeText(`${text} ${url}`); setNote('已複製，貼給朋友吧') }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setNote('沒有複製成功，請直接截圖分享')
    }
  }
  return (
    <>
      <button type="button" className="journey-share" onClick={share}><Share2 size={18} aria-hidden="true" />問朋友會配到哪一味</button>
      <p className="journey-note" role="status">{note}</p>
    </>
  )
}

export default function Journey({ onText }: { onText: () => void }) {
  const [stop, setStop] = useState(0)
  const [got, setGot] = useState(false)
  const [moodId, setMoodId] = useState<string>()
  const [pass, setPass] = useState<Pass>()
  const next = useRef<HTMLButtonElement>(null)
  const ending = useRef<HTMLHeadingElement>(null)
  const mood = findMood(moodId)
  const ended = stop === STOPS.length
  const current = STOPS[stop]

  useEffect(() => {
    if (!ended) return
    window.scrollTo(0, 0)
    ending.current?.focus({ preventScroll: true })
  }, [ended])

  const take = () => {
    if (got) return
    setGot(true)
    trackEvent('guide_journey_step', { step: stop + 1, name: STOPS[stop].name })
    requestAnimationFrame(() => next.current?.focus({ preventScroll: true }))
  }
  const choose = (id: string) => { setMoodId(id); take() }
  const stamp = () => {
    setPass(savePass(moodId!))
    markDone('start')
    trackEvent('guide_complete', { guide: 'start', mood: moodId! })
    take()
  }
  const advance = () => { setStop(stop + 1); setGot(false) }
  const restart = () => { setStop(0); setGot(false); setMoodId(undefined); setPass(undefined) }

  const bag = (
    <ol className="bag" aria-label={`已收集 ${ended ? 4 : stop + Number(got)} / ${STOPS.length}`}>
      {STOPS.map(({ name }, i) => {
        const has = i < stop || (i === stop && got)
        const image = reward(mood, i)
        return <li key={name} data-has={has || undefined} data-now={(i === stop && !got) || undefined}><i>{has && (image ? <img src={image} alt="" width="80" height="80" /> : <Check size={20} aria-hidden="true" />)}</i>{name}</li>
      })}
    </ol>
  )

  if (ended && mood && pass) {
    return (
      <div className="journey-end">
        <div className="journey-end-in">
          <header>
            <h1 ref={ending} tabIndex={-1}>{ENDING.title}</h1>
            <p>{ENDING.line}</p>
          </header>
          <div className="journey-card">
            <IslandPass mood={mood} date={pass.date} />
            <ShareButton mood={mood} />
          </div>
          <section aria-labelledby="journey-next">
            <h2 id="journey-next">接下來，你想要什麼？</h2>
            <Wishes place="journey_end" />
            <p className="journey-links"><button type="button" onClick={restart}>換個心情再走一次</button><Link to="/guide">回說明首頁</Link></p>
          </section>
        </div>
      </div>
    )
  }

  const line = !got ? current.say
    : stop === 0 ? mood!.meet
      : stop === 1 ? mood!.why
        : stop === 2 ? '這句話，送給今天的你。'
          : '蓋好了。歡迎你，月島的新島民。'

  return (
    <section className="play journey" aria-label="登上月島">
      <header className="play-top">
        <Link to="/guide" aria-label="離開，回說明首頁"><X size={22} aria-hidden="true" /></Link>
        {bag}
        <button type="button" onClick={onText}>文字版</button>
      </header>

      <div className="play-stage">
        <div className="play-scene" key={stop}>
          {stop === 0 && !got && (
            <div className="moods">
              {MOODS.map(({ id, label, image }) => <button key={id} type="button" onClick={() => choose(id)}><img src={image} alt="" width="600" height="600" /><span>{label}</span></button>)}
            </div>
          )}
          {stop === 0 && got && <figure className="reveal"><img src={mood!.image} alt="今天的 Kiwimu" width="600" height="600" /><figcaption>{mood!.label}</figcaption></figure>}
          {stop === 1 && (
            <button type="button" className="cloche" data-open={got || undefined} aria-label={got ? mood!.taste : '掀開蓋子'} onClick={take}>
              <figure className="reveal"><img src={mood!.tasteImage} alt="" width="640" height="640" /><figcaption>{got ? mood!.taste : ''}</figcaption></figure>
              <span className="cloche-lid" aria-hidden="true"><i /></span>
            </button>
          )}
          {stop === 2 && (
            <div className="play-machine" data-done={got || undefined}>
              <img src="/assets/guide/gacha.webp" alt="Kiwimu 守著金色扭蛋機" width="900" height="900" />
              <button type="button" className="play-tap play-knob" data-done={got || undefined} aria-label="轉動金色旋鈕" onClick={take}><i /></button>
              {got && <span className="play-capsule" aria-hidden="true" />}
              {got && <span className="slip">{mood!.blessing}</span>}
            </div>
          )}
          {stop === 3 && <IslandPass mood={mood!} date={pass?.date ?? '今天'} stamped={got} onStamp={stamp} />}
        </div>
      </div>

      <div className="play-dialog">
        <img src="/assets/guide/face.webp" alt="" width="200" height="200" />
        <div className="play-line" key={`${stop}-${got}`}>
          <h1>{got ? [mood!.label, mood!.taste, current.title, current.title][stop] : current.title}</h1>
          <p aria-live="polite">{line}</p>
        </div>
        <div className="journey-foot">
          {got
            ? <><p>{current.real}</p><button type="button" ref={next} className="play-next is-ready" onClick={advance}>{current.next}<ArrowRight size={18} aria-hidden="true" /></button></>
            : <p>{stop === 0 ? '一分鐘走完，不用登入。' : `再拿 ${STOPS.length - stop} 樣，就能完成登島證。`}</p>}
        </div>
      </div>
    </section>
  )
}
