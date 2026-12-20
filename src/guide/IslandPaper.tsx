import React, { useId } from 'react'
import type { Mood } from './journeyContent'

/** 線刻月島，讓雙圈和島嶼一起吃到同一層油墨紋理。 */
function Seal() {
  const grain = useId()
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label="月島，登島完成">
      <filter id={grain} x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency=".47" numOctaves="3" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.25" xChannelSelector="R" yChannelSelector="G" result="ink" />
        <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 6 -1.55" />
        <feComposite in="ink" operator="in" />
      </filter>
      <g filter={`url(#${grain})`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="60" cy="60" r="56" strokeWidth="3.6" />
        <circle cx="60" cy="60" r="50.5" strokeWidth="1.2" />
        <path d="M67 37a13 13 0 1 1-14-17 11 11 0 0 0 14 17Z" fill="currentColor"/>
        <path d="m31 47 5-2 4 2m31-17 4-2 4 2M23 65h74M30 65l15-12q5-4 11 0l4 3 10-11q3-3 6 0l16 20M51 65l9-9m3 9 11-13m-2 13 6-7"/>
        {[71,78].map(y => <path key={y} d={`M26 ${y} q6 4 12 0t12 0t12 0t12 0t12 0t9 0`} />)}
        <text x="60" y="96" textAnchor="middle" letterSpacing="1.5" fontSize="13.8" fontWeight="800" fill="currentColor" stroke="none">登島完成</text>
      </g>
    </svg>
  )
}

export function IslandPaper({ mood, date, onStamp, locked }: { mood: Mood; date?: string; onStamp?: () => void; locked?: boolean }) {
  return (
    <article className="island-paper" aria-label="月島登島證">
      <header>
        <strong>月島登島證</strong>
        <svg viewBox="0 0 44 22" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
          <path d="M13 12a9 9 0 0 1 18 0M1 13q4 3 8 0t8 0t8 0t8 0t8 0M6 18q4 3 8 0t8 0t8 0t8 0"/>
        </svg>
        <small>MOON ISLAND</small>
      </header>
      <img className="paper-land" src={mood.image} alt={mood.label} />
      <div className="paper-caption"><b>{mood.label}</b><span className="paper-friend">與 Kiwimu 同行</span><time>{date || '今天'}</time></div>
      <div className="paper-rip" />
      <div className="paper-taste">
        <img src={mood.tasteImage} alt="" />
        <div><small>今天這一味</small><b>{mood.taste}</b></div>
      </div>
      <p>{mood.blessing}</p>
      {date ? <span className="island-seal"><Seal /></span>
        : <button className="island-seal pass-stamp-target" type="button" disabled={locked} onClick={onStamp}>在這裡<br />蓋章</button>}
    </article>
  )
}
