import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { trackEventWhenReady } from '../../analytics'
import { findMood, MOODS, readPass, SCENE_BEFORE, savePass, STOPS } from './journeyContent'
import { markDone } from './progress'

const stops = {
  orbit: -1, water: -1, hello: -1, trail: -1,
  mood: 0, dessert: 1, photo: 1, machine: 2, blessing: 2,
  paper: 3, stamped: 3, end: 4,
} as const
type Scene = keyof typeof stops
type Frame = { run: string; scene: Scene; mood: string; place: number; date?: string }

function initial(scene: 'orbit' | 'trail' | 'mood'): Frame {
  return { run: Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''), scene, mood: MOODS[0].id, place: -1 }
}

function valid(value: Partial<Frame> | null): value is Frame {
  return !!value && typeof value.run === 'string' && /^[a-f0-9]{32}$/.test(value.run)
    && !!value.scene && typeof value.scene === 'string' && Object.prototype.hasOwnProperty.call(stops, value.scene) && !!findMood(value.mood)
    && typeof value.place === 'number' && Number.isInteger(value.place) && value.place >= -1 && value.place < 4
    && (value.scene === 'stamped' || value.scene === 'end'
      ? typeof value.date === 'string' && /^\d{4}\/\d{1,2}\/\d{1,2}$/.test(value.date)
      : value.date === undefined)
}

// 歷史紀錄保留每幕快照。統計另記本次已走過的最遠一步，返回不會倒扣。
// 僅在本機以 run 去重，不把隨機識別碼傳給分析服務。
const viewed = new Set<string>()
function recordScene(run: string, scene: Scene) {
  const key = 'kiwimu_island_views:' + run
  let scenes: string[] = []
  try { scenes = (sessionStorage.getItem(key) || '').split(',').filter(Boolean) } catch {}
  if (viewed.has(key + scene) || scenes.includes(scene)) return
  if (!scenes.length && !viewed.has(key)) {
    trackEventWhenReady('guide_journey_start', { entry: scene === 'mood' || readPass() ? 'return' : 'first' })
  }
  viewed.add(key)
  viewed.add(key + scene)
  try { sessionStorage.setItem(key, [...scenes, scene].join(',')) } catch {}
  trackEventWhenReady('guide_scene_view', { guide: 'start', scene })
}

const sent = new Map<string, number>()
function record(run: string, step: number, mood: string) {
  const key = 'kiwimu_island_progress:' + run
  let last = sent.get(run) ?? 0
  try {
    const cached = sessionStorage.getItem(key)
    if (cached && /^[1-4]$/.test(cached)) last = Math.max(last, Number(cached))
  } catch { /* 禁止儲存時仍可在本頁去重 */ }
  if (last >= step) return
  sent.set(run, step)
  try { sessionStorage.setItem(key, String(step)) } catch { /* 使用記憶體 */ }
  trackEventWhenReady('guide_journey_step', { step, name: STOPS[step - 1].name })
  if (step === 4) trackEventWhenReady('guide_complete', { guide: 'start', mood })
}

export function useJourney() {
  const location = useLocation()
  const navigate = useNavigate()
  const [first] = useState(() => initial(readPass() ? 'trail' : 'orbit'))
  const saved = location.state?.island
  const frame = valid(saved) ? saved : first
  const { scene, mood, run } = frame
  useEffect(() => {
    if (valid(saved)) recordScene(run, scene)
  }, [saved, run, scene])
  const lock = useRef(false)

  const [locked, setLocked] = useState(false)
  useEffect(() => {
    if (!locked) return
    const timer = window.setTimeout(() => { lock.current = false; setLocked(false) }, 400)
    return () => clearTimeout(timer)
  }, [locked])

  function write(island: Frame, replace = false) {
    const { pathname, search, hash, state } = location
    navigate({ pathname, search, hash }, { replace, state: { ...state, island } })
  }

  useEffect(() => {
    // 首幕也要能返回，且不能把下一幕當成第一次進入。
    if (!valid(saved)) write(first, true)
  }, [location.key])

  function go(to: Scene, restart = false) {
    if (lock.current) return
    lock.current = true
    setLocked(true)
    const next = restart ? initial('mood') : { ...frame, scene: to, place: -1 }
    if (to === 'stamped') {
      next.date = savePass(mood).date
      markDone('start')
    }
    write(next)
    const step = ['dessert', 'photo', 'blessing', 'stamped'].indexOf(to) + 1
    if (step) record(run, step, mood)
  }

  // 返回只換幕：不重算登島證、不補發紀錄，統計與完成狀態維持原樣。
  function back() {
    const to = SCENE_BEFORE[scene] as Scene | undefined
    if (!to || lock.current) return
    lock.current = true
    setLocked(true)
    const { date, ...rest } = frame
    write({ ...rest, scene: to, place: -1, ...(to === 'stamped' ? { date } : {}) })
  }

  const stop = stops[scene]
  return {
    frame, go, locked, back, canBack: scene in SCENE_BEFORE,
    intro: stop < 0, stop,
    got: ['photo', 'blessing', 'stamped'].includes(scene),
    select: (change: Partial<Pick<Frame, 'mood' | 'place'>>) => write({ ...frame, ...change }, true),
  }
}
