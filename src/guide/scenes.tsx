import React from 'react'
import {
  BookOpen, CalendarDays, Check, Compass, Copy, DoorOpen, Gamepad2, Link2, MapPin, MessageCircle,
  Pause, ReceiptText, ScanLine, Send, Settings, ShoppingBag, Stamp, Ticket,
} from 'lucide-react'

/**
 * 每一步的示範畫面。只模擬樣子：不呼叫 API、不登入、不送出任何資料。
 * done＝客人已經點過亮起來的地方。
 */
export interface SceneProps {
  done: boolean
  act: () => void
}

const ASSET = '/assets/guide'

function Tap({ done, act, children, className = '', label }: SceneProps & { children: React.ReactNode; className?: string; label?: string }) {
  return (
    <button type="button" className={`play-tap ${className}`} data-done={done || undefined} aria-label={label} onClick={act}>
      {children}
    </button>
  )
}

function Screen({ title, icon, children }: { title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="play-screen">
      <div className="play-screen-bar">{icon}<span>{title}</span><small>示範</small></div>
      <div className="play-screen-body">{children}</div>
    </div>
  )
}

const STOPS = [
  { name: 'MBTI', Icon: Compass, x: 20, y: 84 },
  { name: '島嶼地圖', Icon: MapPin, x: 66, y: 70 },
  { name: '甜點預訂', Icon: ShoppingBag, x: 30, y: 49 },
  { name: '遊戲中心', Icon: Gamepad2, x: 74, y: 34 },
  { name: '會員護照', Icon: BookOpen, x: 36, y: 14 },
]

const trail = (index: number) => function Trail({ done, act }: SceneProps) {
  // Kiwimu 先站在前一站，點了才走到這一站。
  const at = STOPS[done ? index : Math.max(0, index - 1)]
  const waiting = !done && index === 0
  return (
    <div className="play-island">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path d="M20 84 C42 92 58 82 66 70 S44 58 30 49 S62 44 74 34 S54 16 36 14" />
      </svg>
      {STOPS.map(({ name, Icon, x, y }, i) => {
        const state = i < index || (i === index && done) ? 'visited' : i === index ? 'now' : 'later'
        const inner = <><Icon size={22} aria-hidden="true" /><span>{name}</span></>
        return state === 'now'
          ? <button key={name} type="button" className="play-stop play-tap" data-state="now" style={{ left: `${x}%`, top: `${y}%` }} onClick={act}>{inner}</button>
          : <div key={name} className="play-stop" data-state={state} style={{ left: `${x}%`, top: `${y}%` }}>{inner}</div>
      })}
      {!waiting && <img className="play-walker" src={`${ASSET}/face.webp`} alt="" width="200" height="200" style={{ left: `${at.x}%`, top: `${at.y}%` }} />}
    </div>
  )
}

function QuizStart({ done, act }: SceneProps) {
  return (
    <Screen title="Kiwimu MBTI">
      <p className="play-big">40 個生活情境</p>
      <p>選最近比較像你的反應。</p>
      <Tap done={done} act={act}>{done ? <><Check size={18} aria-hidden="true" />出發</> : '開始測驗'}</Tap>
    </Screen>
  )
}

function QuizAnswer({ done, act }: SceneProps) {
  const [picked, setPicked] = React.useState(-1)
  return (
    <Screen title="第 1 / 40 題">
      <div className="play-bar"><i style={{ width: done ? '8%' : '2%' }} /></div>
      <p className="play-big">朋友臨時約你吃甜點，你會？</p>
      {['馬上出門，路上再想吃什麼', '先看看今天的行程'].map((text, i) => (
        <button key={text} type="button" className="play-tap play-option" data-done={done || undefined} aria-pressed={picked === i} onClick={() => { setPicked(i); act() }}>{text}</button>
      ))}
    </Screen>
  )
}

function QuizPause({ done, act }: SceneProps) {
  return (
    <Screen title="第 18 / 40 題">
      <div className="play-bar"><i style={{ width: '45%' }} /></div>
      <p className="play-big">{done ? '先休息，喝杯茶。' : '已完成 17 題'}</p>
      <p>{done ? '回來時，從第 18 題繼續。' : '不用一次做完。'}</p>
      <Tap done={done} act={act}>{done ? <><Check size={18} aria-hidden="true" />進度已保留</> : <><Pause size={18} aria-hidden="true" />暫停作答</>}</Tap>
    </Screen>
  )
}

function QuizResult({ done, act }: SceneProps) {
  return (
    <Tap done={done} act={act} className="play-flip" label={done ? '示範結果：ENFP-A' : '翻開結果卡'}>
      <span className="play-flip-in">
        <span className="play-flip-front"><Compass size={44} aria-hidden="true" />翻開結果</span>
        <span className="play-flip-back"><img src={`${ASSET}/quiz.webp`} alt="" width="720" height="720" /><b>ENFP-A</b><small>示範結果</small></span>
      </span>
    </Tap>
  )
}

function QuizSave({ done, act }: SceneProps) {
  return (
    <Screen title="我的報告" icon={<BookOpen size={18} aria-hidden="true" />}>
      <div className="play-shelf">
        <i /><i /><i />
        <b data-in={done || undefined}>ENFP-A</b>
        <i />
      </div>
      <Tap done={done} act={act}>{done ? <><Check size={18} aria-hidden="true" />已收進書架</> : '登入，收好報告'}</Tap>
    </Screen>
  )
}

function OrderPick({ done, act }: SceneProps) {
  const [picked, setPicked] = React.useState(-1)
  return (
    <Screen title="甜點菜單" icon={<ShoppingBag size={18} aria-hidden="true" />}>
      <div className="play-cakes">
        {[['cake-pudding', '烤布丁'], ['cake-tiramisu', '提拉米蘇']].map(([src, name], i) => (
          <button key={src} type="button" className="play-tap play-cake" data-done={done || undefined} aria-pressed={picked === i} onClick={() => { setPicked(i); act() }}>
            <img src={`${ASSET}/${src}.webp`} alt="" width="320" height="320" />
            <span>{name}</span>
          </button>
        ))}
      </div>
      <p className="play-cart">購物車 <b key={String(done)}>{done ? 1 : 0}</b></p>
    </Screen>
  )
}

const WEEK = '日一二三四五六'
/** 從台灣時間的今天起排 8 天：前三天與週一不能選。特別店休以正式頁面為準。 */
function pickupDays() {
  const today = new Date(Date.now() + 8 * 3600_000)
  return Array.from({ length: 8 }, (_, i) => {
    const day = new Date(today.getTime() + i * 86400_000)
    const week = day.getUTCDay()
    return { date: day.getUTCDate(), week: WEEK[week], off: i < 3 ? '太近' : week === 1 ? '公休' : '' }
  })
}

function OrderDate({ done, act }: SceneProps) {
  const [picked, setPicked] = React.useState(-1)
  const days = React.useMemo(pickupDays, [])
  return (
    <Screen title="取貨日期" icon={<CalendarDays size={18} aria-hidden="true" />}>
      <div className="play-days">
        {days.map(({ date, week, off }, i) => (
          <button key={i} type="button" disabled={Boolean(off)} className="play-tap play-day" data-done={done || undefined} aria-pressed={picked === i} aria-label={`${date} 日，星期${week}${off && `，${off}`}`} onClick={() => { setPicked(i); act() }}>
            <small>{week}</small><b>{date}</b><small>{off || '可選'}</small>
          </button>
        ))}
      </div>
    </Screen>
  )
}

const Bubble = ({ mine, children }: { mine?: boolean; children: React.ReactNode }) =>
  <p className="play-bubble" data-mine={mine || undefined}>{children}</p>

function OrderSend({ done, act }: SceneProps) {
  return (
    <Screen title="月島甜點 LINE" icon={<MessageCircle size={18} aria-hidden="true" />}>
      <div className="play-chat">{done && <Bubble mine>我要預訂：烤布丁 1 個<br />取貨人：月島旅人</Bubble>}</div>
      <div className="play-input">
        <span>{done ? '輸入訊息' : '我要預訂：烤布丁 1 個…'}</span>
        <Tap done={done} act={act} className="play-round" label="傳送"><Send size={20} aria-hidden="true" /></Tap>
      </div>
    </Screen>
  )
}

function OrderReply({ done, act }: SceneProps) {
  return (
    <Screen title="月島甜點 LINE" icon={<MessageCircle size={18} aria-hidden="true" />}>
      <div className="play-chat">
        <Bubble mine>我要預訂：烤布丁 1 個<br />取貨人：月島旅人</Bubble>
        {done ? <Bubble>收到！這天可以取貨。<br />付款方式也一起傳給你。</Bubble> : <Tap done={done} act={act} className="play-typing" label="看店家回覆"><i /><i /><i /></Tap>}
      </div>
    </Screen>
  )
}

function OrderPickup({ done, act }: SceneProps) {
  return (
    <Tap done={done} act={act} className="play-door" label={done ? '拿到甜點了' : '敲門取貨'}>
      <span className="play-door-in"><img src={`${ASSET}/cake-pudding.webp`} alt="" width="320" height="320" /><b>取貨完成</b></span>
      <span className="play-door-leaf"><DoorOpen size={44} aria-hidden="true" />敲敲門</span>
    </Tap>
  )
}

function GachaTalk({ done, act }: SceneProps) {
  return (
    <div className="play-talk">
      <p className="play-bubble">歡迎光臨！</p>
      {done
        ? <><p className="play-bubble" data-mine>我要扭蛋</p><p className="play-bubble">好的，請掃這個 QR code。</p></>
        : <Tap done={done} act={act}>「我要扭蛋」</Tap>}
    </div>
  )
}

// 固定的裝飾圖樣，掃不出任何網址。
const QR = '1110111101010011110110101110100101101110111010011'
function GachaScan({ done, act }: SceneProps) {
  return done ? (
    <Screen title="第一次參加">
      {[['姓名', '月島旅人'], ['手機', '09xx-xxx-xxx'], ['生日', '1 月 1 日']].map(([label, value]) =>
        <p key={label} className="play-field"><small>{label}</small>{value}</p>)}
    </Screen>
  ) : (
    <Tap done={done} act={act} className="play-qr" label="掃描 QR code">
      <span>{[...QR].map((on, i) => <i key={i} data-on={on === '1' || undefined} />)}</span>
      <b><ScanLine size={20} aria-hidden="true" />掃描</b>
    </Tap>
  )
}

function GachaCode({ done, act }: SceneProps) {
  const [code, setCode] = React.useState(done ? '246810' : '')
  const press = (digit: string) => {
    if (code.length === 6) return
    const next = code + digit
    setCode(next)
    if (next.length === 6) act()
  }
  return (
    <Screen title="今日驗證碼">
      <p>店員說：「今天是 <b>246810</b>」</p>
      <div className="play-code" role="status" aria-label={`已輸入 ${code.length} 碼`}>{Array.from({ length: 6 }, (_, i) => <i key={i} data-on={Boolean(code[i]) || undefined}>{code[i]}</i>)}</div>
      {code.length === 6
        ? <p className="play-ok"><Check size={20} aria-hidden="true" />驗證通過</p>
        : <div className="play-keys">{['2', '4', '6', '8', '1', '0'].map((digit) =>
          <button key={digit} type="button" className={digit === '246810'[code.length] ? 'play-tap' : ''} onClick={() => digit === '246810'[code.length] && press(digit)}>{digit}</button>)}</div>}
    </Screen>
  )
}

function GachaTurn({ done, act }: SceneProps) {
  return (
    <div className="play-machine" data-done={done || undefined}>
      <img src={`${ASSET}/gacha.webp`} alt="Kiwimu 守著金色扭蛋機" width="900" height="900" />
      <Tap done={done} act={act} className="play-knob" label="轉動金色旋鈕"><i /></Tap>
      {done && <span className="play-capsule" aria-hidden="true" />}
    </div>
  )
}

function GachaClaim({ done, act }: SceneProps) {
  return (
    <div className="play-ticket">
      <Ticket size={40} aria-hidden="true" />
      <b>示範兌換券</b>
      <p>下次來店使用</p>
      <Tap done={done} act={act}>{done ? <><Check size={18} aria-hidden="true" />已複製（示範）</> : <><Copy size={18} aria-hidden="true" />複製兌換連結</>}</Tap>
    </div>
  )
}

function MemberLogin({ done, act }: SceneProps) {
  return (
    <div className="play-pass">
      <small>月島會員護照</small>
      <img src={`${ASSET}/face.webp`} alt="" width="200" height="200" />
      <b>{done ? '月島旅人，歡迎' : '訪客'}</b>
      <Tap done={done} act={act}>{done ? <><Check size={18} aria-hidden="true" />已登入（示範）</> : '使用 Google 登入'}</Tap>
    </div>
  )
}

const row = (icon: React.ReactNode, label: string, content: React.ReactNode) => function Row({ done, act }: SceneProps) {
  return (
    <Screen title="會員首頁">
      <Tap done={done} act={act} className="play-row">{icon}<span>{label}</span><b aria-hidden="true">{done ? '−' : '+'}</b></Tap>
      <div className="play-reveal" data-open={done || undefined}>{done && content}</div>
    </Screen>
  )
}

const MemberOrder = row(<ReceiptText size={20} aria-hidden="true" />, '我的訂單',
  <dl className="play-facts"><div><dt>狀態</dt><dd>待取貨</dd></div><div><dt>取貨</dt><dd>星期六 14:00</dd></div><div><dt>品項</dt><dd>烤布丁 1 個</dd></div></dl>)

const MemberReport = row(<BookOpen size={20} aria-hidden="true" />, '我的報告',
  <div className="play-report"><img src={`${ASSET}/quiz.webp`} alt="" width="720" height="720" /><p><b>ENFP-A</b><br />示範報告</p></div>)

function MemberStamp({ done, act }: SceneProps) {
  return (
    <Screen title="我的集章" icon={<Stamp size={18} aria-hidden="true" />}>
      <div className="play-stamps">
        {Array.from({ length: 6 }, (_, i) => i === 0
          ? <button key={i} type="button" className="play-tap" data-done={done || undefined} onClick={act} aria-label={done ? '已領到店印章' : '領取到店印章'}>{done ? <img src={`${ASSET}/face.webp`} alt="" width="200" height="200" /> : <MapPin size={26} aria-hidden="true" />}</button>
          : <span key={i} />)}
      </div>
      <p>{done ? '月島登陸，已蓋章。' : '我在月島甜點店'}</p>
    </Screen>
  )
}

const PrivacyFind = row(<Settings size={20} aria-hidden="true" />, '帳號設定與探索紀錄',
  <p className="play-found"><Link2 size={20} aria-hidden="true" />我的跨站紀錄<b>關閉中</b></p>)

const LOG = ['MBTI：完成測驗', '預訂：建立訂單', 'Passport：登入']
const toggle = (startsOn: boolean, label: string) => function Toggle({ done, act }: SceneProps) {
  const on = startsOn !== done
  return (
    <Screen title="我的跨站紀錄" icon={<Link2 size={18} aria-hidden="true" />}>
      <div className="play-log" data-on={on || undefined}>
        {on ? LOG.map((text) => <p key={text}>{text}</p>) : <p>{startsOn ? '已關閉，不再顯示。' : '尚未開啟'}</p>}
      </div>
      <Tap done={done} act={act}>{done ? <><Check size={18} aria-hidden="true" />{startsOn ? '已關閉' : '已開啟'}（示範）</> : label}</Tap>
    </Screen>
  )
}

function PrivacyPair({ done, act }: SceneProps) {
  return (
    <Screen title="連結來店扭蛋">
      <p className="play-pair" data-on={done || undefined}>{done ? 'K7M2P9' : '· · · · · ·'}</p>
      <p>{done ? '剩餘 5:00，請給店員核對' : '到店後再按'}</p>
      <Tap done={done} act={act}>{done ? <><Check size={18} aria-hidden="true" />示範配對碼</> : '產生 5 分鐘配對碼'}</Tap>
    </Screen>
  )
}

/** 順序要和 content.ts 的 steps 一樣；scripts/test-guide.mjs 會檢查數量。 */
export const SCENES: Record<string, Array<React.ComponentType<SceneProps>>> = {
  start: STOPS.map((_, i) => trail(i)),
  quiz: [QuizStart, QuizAnswer, QuizPause, QuizResult, QuizSave],
  order: [OrderPick, OrderDate, OrderSend, OrderReply, OrderPickup],
  gacha: [GachaTalk, GachaScan, GachaCode, GachaTurn, GachaClaim],
  member: [MemberLogin, MemberOrder, MemberReport, MemberStamp],
  privacy: [PrivacyFind, toggle(false, '同意整合並查看'), PrivacyPair, toggle(true, '關閉整合並解除來店連結')],
}
