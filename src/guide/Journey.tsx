import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, Share2, X, Footprints, Leaf, Moon, CakeSlice, Feather, Cake, Shell, Stamp } from 'lucide-react'
import { LinkArrow } from './LinkArrow'
import { trackEventWhenReady } from '../../analytics'
import { ENDING, MOODS, STOPS, WISHES, findMood, type Mood } from './journeyContent'
import { useJourney } from './useJourney'
import { Companion } from './Companion'
import { IslandPaper } from './IslandPaper'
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
          <a href={href} onClick={() => trackEventWhenReady('guide_action_click', { guide: place, link_name: want })}>
            <img src={image} alt="" width="200" height="200" loading="lazy" />
            <strong>{want}</strong><span>{get}</span><LinkArrow href={href} size={20} />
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
    trackEventWhenReady('guide_share', { mood: mood.id })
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
  const journey = useJourney()
  const { frame: { mood: moodId, scene, date }, intro, stop, got, locked, select, go, back } = journey
  const firstHeading = useRef<HTMLHeadingElement>(null)
  const slip = useRef<HTMLSpanElement>(null)
  const [revealed, setRevealed] = useState(false)
  useEffect(() => {
    if (scene === 'mood') firstHeading.current?.focus({ preventScroll: true })
    if (scene !== 'blessing') { setRevealed(false); return }
    // 等紙條真正顯示再開放下一步。減少動態時沒有動畫可等。
    let active = true
    const animations = slip.current?.getAnimations() ?? []
    Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
      if (active) setRevealed(true)
    })
    return () => { active = false }
  }, [scene])
  const next = useRef<HTMLButtonElement>(null)
  const ending = useRef<HTMLHeadingElement>(null)
  const mood = findMood(moodId)!
  const ended = stop === STOPS.length

  useEffect(() => {
    if (!ended) return
    window.scrollTo(0, 0)
    ending.current?.focus({ preventScroll: true })
  }, [ended])

  useEffect(() => {
    if (intro) return
    const src = stop === 0 ? mood.tasteImage : stop === 2 ? '/assets/guide/island/sunrise.webp' : null
    if (!src) return
    const image = new Image()
    image.fetchPriority = 'low'
    image.src = src
  }, [stop, mood, intro])

  useEffect(() => {
    if (got && !locked && (stop !== 2 || revealed)) next.current?.focus({ preventScroll: true })
  }, [got, locked, stop, revealed])

  if (stop === -1) {
    return <Companion journey={journey} onText={onText} nextImage={mood.image} />
  }

  const take = () => go(stop === 1 ? 'photo' : 'blessing')
  const restart = () => go('mood', true)

  const bag = (
    <ol className="bag" aria-label={`已收集 ${ended ? 4 : stop + Number(got)} / ${STOPS.length}`}>
      {STOPS.map(({ name }, i) => {
        const has = i < stop || (i === stop && got)
        const image = reward(mood, i)
        return <li key={name} data-has={has || undefined} data-now={(i === stop && !got) || undefined}><i>{has && (image ? <img src={image} alt="" width="80" height="80" /> : <Check size={20} aria-hidden="true" />)}</i>{name}</li>
      })}
    </ol>
  )

  if (ended) {
    return (
      <div className="journey-end">
        <div className="journey-end-in">
          <header>
            <h1 ref={ending} tabIndex={-1}>{ENDING.title}</h1>
            <p>{ENDING.line}</p>
          </header>
          <div className="journey-card">
            <div className="buddy-keepsake"><IslandPaper mood={mood} date={date} /></div>
            <ShareButton mood={mood} />
          </div>
          <section aria-labelledby="journey-next">
            <h2 id="journey-next">接下來，你想要什麼？</h2>
            <Wishes place="journey_end" />
            <p className="journey-links"><Link to="/guide/island" onClick={()=>trackEventWhenReady("guide_action_click",{guide:"journey_end",link_name:"逛月島"})}>月島導覽</Link><button type="button" disabled={locked} onClick={restart}>換個心情再走一次</button><button type="button" disabled={locked} onClick={back}>上一步</button><Link to="/guide">回說明首頁</Link></p>
          </section>
        </div>
      </div>
    )
  }

  const advance = () => go((['dessert', 'machine', 'paper', 'end'] as const)[stop])
  const current = STOPS[stop]
  const line = !got ? current.say : stop === 2 ? '這句話，送給今天的你。' : '蓋好了。歡迎你，月島的新島民。'
  const landscape = stop === 0
  const photo = stop === 1 && got
  const paper = stop === 3
  if (landscape || photo || paper) {
    const night = photo || paper || mood.id === 'tired'
    const icons = [Footprints, Leaf, Moon, CakeSlice]
    return (
      <section className="island-stage" aria-label="登上月島" data-night={night || undefined}
        data-view={landscape ? 'land' : photo ? 'photo' : 'paper'} data-mood={mood.id}>
        {landscape && <img className="island-land" key={mood.id} src={mood.image} alt={`Kiwimu · ${mood.label}`} />}
        {photo && <img className="island-photo" src={mood.tasteImage} alt={mood.taste} />}
        <header className="island-top">
          <Link to="/guide" aria-label="離開，回說明首頁"><X size={20} /></Link>
          <ol aria-label={`已收集 ${stop + Number(got)} / 4`}>
            {STOPS.map(({name},i) => {
              const Icon = [Feather, Cake, Shell, Stamp][i]
              return <li key={name} aria-label={name} aria-current={stop === i ? 'step' : undefined} data-collected={i < stop + Number(got) || undefined}>
                <Icon size={16} strokeWidth={1.7} aria-hidden="true" />
              </li>
            })}
          </ol>
          <button type="button" onClick={onText}>文字版</button>
        </header>
        {landscape && <>
          <div className="island-title">
            <h1 tabIndex={-1} ref={firstHeading}>今天的心情像什麼？</h1>
            <p aria-live="polite"><span className="buddy-speaker">Kiwimu</span>{mood.meet}</p>
          </div>
          <div className="island-options" role="group" aria-label="選擇今天的心情">
            {MOODS.map(({id,label},i) => {
              const Icon = icons[i]
              return <button type="button" key={id} aria-pressed={id === moodId} onClick={() => select({ mood: id })}>
                <i><Icon size={24} strokeWidth={1.6} aria-hidden="true" /></i>{label}
              </button>
            })}
          </div>
        </>}
        {photo && <div className="island-title"><h1>{mood.taste}</h1><p>{mood.why}</p></div>}
        {paper && <>
          <div className="island-desk"><IslandPaper mood={mood} date={date} onStamp={() => go('stamped')} locked={locked} /></div>
          <h1 className="desk-line" aria-live="polite">{line}</h1>
        </>}
        <footer className="island-foot">
          <p>{current.real}</p>
          <div className="island-actions">
            <button type="button" className="play-prev" aria-label="上一步" disabled={locked} onClick={back}><ArrowLeft size={20} aria-hidden="true" /></button>
            {(landscape || got) && <button className="play-next" type="button" ref={next} disabled={locked} onClick={advance}>
              {current.next}<ArrowRight size={19} aria-hidden="true" />
            </button>}
          </div>
        </footer>
      </section>
    )
  }

  return (
    <section className="play journey" aria-label="登上月島">
      <header className="play-top">
        <Link to="/guide" aria-label="離開，回說明首頁"><X size={22} aria-hidden="true" /></Link>
        {bag}
        <button type="button" onClick={onText}>文字版</button>
      </header>

      <div className="play-stage">
        <div className="play-scene" key={stop}>
          {stop === 1 && (
            <button type="button" className="cloche" data-open={got || undefined} aria-label={got ? mood!.taste : '掀開蓋子'} disabled={locked || got} onClick={take}>
              <figure className="reveal"><img src={mood!.tasteImage} alt="" width="640" height="640" /><figcaption>{got ? mood!.taste : ''}</figcaption></figure>
              <span className="cloche-lid" aria-hidden="true"><i /></span>
            </button>
          )}
          {stop === 2 && (
            <div className="play-machine" data-done={got || undefined}>
              <img src="/assets/guide/gacha.webp" alt="Kiwimu 守著金色扭蛋機" width="900" height="900" />
              <button type="button" className="play-tap play-knob" data-done={got || undefined} aria-label="轉動金色旋鈕" disabled={locked || got} onClick={take}><i /></button>
              {got && <span className="play-capsule" aria-hidden="true" />}
              {got && <span className="slip" ref={slip} role="status">{mood!.blessing}</span>}
            </div>
          )}

        </div>
      </div>

      <div className="play-dialog">
        <img src="/assets/guide/face.webp" alt="" width="200" height="200" />
        <div className="play-line" key={`${stop}-${got}`}>
          <h1>{got ? [mood!.label, mood!.taste, current.title, current.title][stop] : current.title}</h1>
          <p aria-live="polite">{line}</p>
        </div>
        <div className="journey-foot">
          {got && revealed
            ? <><p>{current.real}</p><div className="journey-row"><button type="button" className="play-prev" aria-label="上一步" disabled={locked} onClick={back}><ArrowLeft size={20} aria-hidden="true" /></button><button type="button" ref={next} className="play-next is-ready" disabled={locked} onClick={advance}>{current.next}<ArrowRight size={18} aria-hidden="true" /></button></div></>
            : <div className="journey-row"><button type="button" className="play-prev" aria-label="上一步" disabled={locked} onClick={back}><ArrowLeft size={20} aria-hidden="true" /></button>{got ? <p role="status">祝福來了…</p> : <p>{`再拿 ${STOPS.length - stop} 樣，就能完成登島證。`}</p>}</div>}
        </div>
      </div>
    </section>
  )
}
