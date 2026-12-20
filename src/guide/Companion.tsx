import React, { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CakeSlice, Feather, Footprints, Shell, Stamp, X } from 'lucide-react'
import type { useJourney } from './useJourney'
import { readPass } from './journeyContent'
import './companion.css'

const places = [
  { title: '心情原野', scene: 'meadow', sign: Feather, hint: '風把花瓣吹來了。想坐一會兒嗎？' },
  { title: '月島廚房', scene: 'kitchen', sign: CakeSlice, hint: '聽，盤子響了。今天會是哪一味？' },
  { title: '好運森林', scene: 'forest', sign: Shell, hint: '沿著小燈走，樹後藏著一句給你的話。' },
  { title: '登島處', scene: 'pier', sign: Stamp, hint: '最後那枚章，留給你親手蓋。' },
]
const scenes = ['orbit', 'ripples', 'sunrise']
const illustrations = ['Kiwimu 坐在月球上，看著一顆小星星', 'Kiwimu 坐在發亮的水面上', 'Kiwimu 和小星星在山頂看日出']
const art = (step: number) => `/assets/guide/island/${scenes[step]}.webp`

function IslandTrail({selected, onPeek}: {selected:number; onPeek:(index:number) => void}) {
  return <ol className="buddy-trail" aria-label="這趟旅程的四個停靠點">
    {places.map(({title,sign:Sign},i) => (
      <li key={title}>
        <button type="button" aria-pressed={selected === i} onClick={() => onPeek(selected === i ? -1 : i)}>
          <Sign size={20} strokeWidth={1.6} aria-hidden="true" />{title}
        </button>
      </li>
    ))}
  </ol>
}

export function Companion({ journey, onText, nextImage }: {
  journey: ReturnType<typeof useJourney>; onText: () => void; nextImage: string
}) {
  const [returning] = useState(() => Boolean(readPass()))
  const { frame: { scene, place: selected }, go, select, locked, back, canBack } = journey
  const step = scene === 'orbit' ? 0 : scene === 'trail' ? 2 : 1
  const greeted = scene === 'hello'
  const place = places[selected]
  const [broken, setBroken] = useState<string>()
  const failed = broken === (place?.scene || scenes[step])
  const title = useRef<HTMLHeadingElement>(null)
  const previous = useRef(step)
  useEffect(() => {
    if (previous.current !== step) title.current?.focus({preventScroll:true})
    previous.current = step
    const image = new Image()
    image.fetchPriority = 'low'
    image.src = step < 2 ? art(step + 1) : nextImage
  }, [step, nextImage])

  function proceed() {
    go(step === 0 ? 'water' : step === 2 ? 'mood' : greeted ? 'trail' : 'hello')
  }

  const welcome = returning ? '又見面了，一起走走？' : '走吧，跟我來！'
  const heading = step === 0 ? '月亮背面，誰在等你？'
    : step === 1 ? (greeted ? '嗨，我是 Kiwimu！' : '水面上有隻小白鳥。') : welcome
  const message = step === 0 ? '那隻小白鳥，正等你點亮一顆星。'
    : step === 1 ? (greeted ? '今天，我陪你逛月島。' : '碰一下水面，跟牠打個招呼。')
    : place?.hint ?? '點點下方的路標，偷看島上的風景。'

  return <section className="buddy" data-scene={scenes[step]} data-place={place?.scene} aria-label="遇見旅伴 Kiwimu">
    <div className="buddy-view" key={place?.scene || step}>
      <div className="buddy-frame">
        {!failed && <img src={place ? `/assets/guide/island/${place.scene}.webp` : art(step)} alt={place ? `Kiwimu 在${place.title}` : illustrations[step]} onError={() => setBroken(place?.scene || scenes[step])} />}
        {step === 0 && !failed && <button type="button" className="buddy-orb" aria-label="碰一下小星星" disabled={locked} onClick={proceed} />}
        {step === 1 && (greeted
          ? <span className="buddy-wake" aria-hidden="true" />
          : <button type="button" className="buddy-water" aria-label="輕碰水面" disabled={locked} onClick={proceed} />)}
      </div>
    </div>
    <header>
      <Link to="/guide" aria-label="離開，回說明首頁"><X size={21}/></Link>
      <span aria-hidden="true">MOON ISLAND</span>
      <button type="button" onClick={onText}>文字版</button>
    </header>
    <div className="buddy-words">
      <h1 ref={title} tabIndex={-1}>{heading}</h1>
      <p aria-live="polite">{message}</p>
    </div>
    {step === 2 && <IslandTrail selected={selected} onPeek={index => {select({ place: index })}} />}
    <footer>
      <button type="button" className="buddy-action" disabled={locked} onClick={proceed}>
        {step === 0 ? '點亮那顆星' : step === 1 ? (greeted ? '好，帶我去' : '跟牠打招呼') : '一起上島'}
        {step === 2 ? <Footprints size={19} /> : <ArrowRight size={19} />}
      </button>
      <div className="buddy-sub">
        {canBack ? <button type="button" disabled={locked} onClick={back}>上一步</button> : null}
        {step === 2
          ? <button type="button" disabled={locked} onClick={() => go('orbit')}>重看初遇</button>
          : <button type="button" disabled={locked} onClick={() => go('mood')}>略過，直接登島</button>}
      </div>
    </footer>
  </section>
}
