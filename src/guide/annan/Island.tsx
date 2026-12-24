import {useEffect,useRef,useState} from 'react'
import {Link,useLocation} from 'react-router-dom'
import {trackEventWhenReady as track} from '../../../analytics'
import {supabase} from '../../lib/supabase'
import {useSupabaseAuth} from '../../contexts/SupabaseAuthContext'
import {bringToLife} from './life'
import './island.css'

type Place={key:string,label:string,x:number,y:number,line:string,cta:string,href:string,more?:{label:string,to:string}}
const hello={line:'這裡是月島。想先去哪裡？點一個地方，我們走過去。',cta:'看甜點菜單',href:'https://map.kiwimu.com/menu?from=passport_guide',more:{label:'預訂教學',to:'/guide/order'}}
const places:Place[]=[
 {key:'shop',label:'甜點店',x:23,y:51,line:'跟我去甜點店，挑一個喜歡的口味吧。',cta:'看甜點菜單',href:'https://map.kiwimu.com/menu?from=passport_guide',more:{label:'預訂教學',to:'/guide/order'}},
 {key:'quiz',label:'觀景台',x:76,y:21,line:'風有點大。想看看哪一片風景最像你嗎？',cta:'找我的風景',href:'https://kiwimu.com/read/quiz?from=passport_guide',more:{label:'測驗怎麼玩',to:'/guide/quiz'}},
 {key:'door',label:'到店取貨',x:78,y:56,line:'到店說訂購人的名字，就能帶甜點回家。',cta:'看怎麼去店裡',href:'https://map.kiwimu.com/?from=passport_guide',more:{label:'查我的訂單',to:'/?tab=hub'}},
 {key:'pass',label:'護照',x:20,y:72,line:'訂單、報告和集章，都收在這一本裡。',cta:'開啟會員護照',href:'/?tab=hub',more:{label:'會員說明',to:'/guide/member'}}
]
const portraits: Record<string,string> = {
 shop:'Kiwimu 在甜點店打發鮮奶油',
 quiz:'Kiwimu 在觀景台用望遠鏡看水道',
 door:'Kiwimu 在取貨窗口捧著甜點盒',
 pass:'Kiwimu 翻開月島護照，旁邊放著印章'
}
const hour=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',hourCycle:'h23',hour:'2-digit'})
function taipei():keyof typeof names{
 const h=Number(hour.format(new Date()))
 return h>=5&&h<11?'morning':h>=11&&h<18?'noon':'night'
}
const names={morning:'早晨',noon:'午間',night:'夜晚'}
type Wallet={enabled:boolean,balance:number,rate:number|null,goods:{label:string,sku:string,available:boolean,cost:number}[],code?:string,expires:string,sku:string,history:{kind:string,points:number,occurred_at:string}[]}

function Wallet({account}:{account:string}){
 const [result,set]=useState<Wallet>()
 const [busy,lock]=useState(false)
 const [error,fail]=useState(false)
 const active=useRef(false)
 async function sync(op='read',product?:string){
  if(active.current||!supabase)return
  active.current=true;lock(true);fail(false)
  try{
   const {data:{session}}=await supabase.auth.getSession()
   if(session?.user.id!==account)throw Error()
   const {data,error}=await supabase.rpc('pickup_wallet',{op,product:product??null})
   if(error||!data)throw Error()
   set(data)
   if(op!=='read')track('pickup_wallet_action',{action:op})
  }catch{set(undefined);fail(true)}
  finally{active.current=false;lock(false)}
 }
 useEffect(()=>{void sync()},[])
 useEffect(()=>{
  if(!result?.code)return
  const ms=Date.parse(result.expires)-Date.now()
  if(ms<=0)return
  const timer=setTimeout(()=>void sync(),ms+500)
  return ()=>clearTimeout(timer)
 },[result])
 if(!account||!supabase)return <a href="/?tab=hub">前往會員中心登入</a>
 return <section aria-live="polite">
 {error&&<p>目前無法確認，請重新整理餘額，或向門市確認。</p>}
 {result&&!result.enabled&&<p>消費點數尚未開放。</p>}
 {result?.enabled&&<>
 <h2>可用 {Math.max(0,result.balance)} 點</h2>
 <p>{result.rate?'會員自取每滿 NT$'+result.rate+' 得 1 點，門市核款並交付後入帳。':'目前暫停累點。'}與探索積分分開。</p>
 {result.balance<0&&<p>退款後尚有 {-result.balance} 點待抵扣。</p>}
 {result.code?<><p>請向店員出示，核銷時才扣點，不保留庫存。</p>
 <strong>{result.goods.find(g=>g.sku===result.sku)?.label} · {Date.parse(result.expires)>Date.now()?result.code:'已逾時，請重整'}</strong>
 <button disabled={busy} onClick={()=>sync('cancel',result.code)}>取消這組代碼</button></>:
 result.goods.map(g=><button key={g.sku} disabled={busy||!g.available||result.balance<g.cost} onClick={()=>sync('issue',g.sku)}>{g.label} · {g.cost} 點 {g.available?'取得三分鐘兌換碼':'今日暫缺'}</button>)}
 <details><summary>最近的點數異動</summary>{result.history.filter(e=>e.points).map((e,i)=><p key={i}>{new Date(e.occurred_at).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'})} · {e.kind==='pickup'?'取貨':e.kind==='refund'?'退款':'兌換'} {e.points} 點</p>)}</details>
 </>}
 <button disabled={busy} onClick={()=>sync()}>{busy?'確認中…':'重新整理餘額'}</button>
 </section>
}

export default function Island(){
 const {user}=useSupabaseAuth()
 const chart=useRef<HTMLDivElement>(null)
 const wallet=useRef<HTMLDialogElement>(null)
 const [time,setTime]=useState(taipei)
 const [picked,choose]=useState<Place|null>(null)
 const [arrived,arrive]=useState('')
 const [loaded,ready]=useState('')
 const portrait=picked?'/assets/guide/island/green-'+picked.key+(time==='noon'?'':'-'+time)+'.webp':''
 const closeUp=!!picked&&picked.key===arrived&&loaded===portrait
 const reported=useRef(false)
 useEffect(()=>{
  if(closeUp&&!reported.current){
   reported.current=true
   track('island_place_arrive',{place:arrived,period:time})
  }
 },[closeUp,arrived,time])
 const place=picked??hello
 const lastButton=useRef<HTMLButtonElement|null>(null)
 function backToMap(){
  arrive('')
  choose(null)
  lastButton.current?.focus({preventScroll:true})
 }
 const life=useRef<ReturnType<typeof bringToLife>>(null)
 const {hash,search}=useLocation()
 const source=new URLSearchParams(search).get('from')
 const walletOrigin=useRef(hash==='#wallet'?(source==='map_order'?'map':source==='shop_order'?'shop':'direct'):'island')
 const visible=import.meta.env.VITE_PICKUP_WALLET==='true'
 const [opened,open]=useState(visible&&hash==='#wallet')
 useEffect(()=>{
  const update=()=>setTime(taipei())
  const timer=setInterval(update,30000)
  document.addEventListener('visibilitychange',update)
  document.title='月島導覽｜月島甜點'
  life.current=bringToLife(chart.current!,arrive)
  return ()=>{life.current?.stop();clearInterval(timer);document.removeEventListener('visibilitychange',update)}
 },[])
 const sent=useRef(false)
 useEffect(()=>{if(!sent.current){sent.current=true;track('island_view',{period:time})}},[time])
 useEffect(()=>{if(opened&&wallet.current&&!wallet.current.open){
   wallet.current.showModal()
   track('pickup_wallet_open',{source:walletOrigin.current})
  }},[opened])
 return <div className="annan-game" data-sky={time}><main>
 <div id="stage" data-inside={closeUp||undefined} onKeyDown={e=>{if(closeUp&&e.key==='Escape')backToMap()}}><div id="art" className="route"><div className="chart" ref={chart}>
 <div className="garden" aria-hidden="true">
 <i className="ripple"/><i className="leaves"/><i className="mist"/><i className="glow"/><i className="fireflies"/>
 <div className="walker"><canvas width="300" height="350"/></div>
 </div>
 {picked&&<div className="visit" aria-hidden={!closeUp} key={picked.key}>
  <img alt={portraits[picked.key]} src={portrait}
   onLoad={()=>ready(portrait)} onError={()=>ready('')}/>
 </div>}
 {places.map(p=><button key={p.key} data-place={p.key} style={{left:p.x+'%',top:p.y+'%'}} aria-pressed={picked===p} onClick={e=>{
  if(closeUp&&picked===p){backToMap();return}
  reported.current=false
  lastButton.current=e.currentTarget
  arrive('')
  if(picked!==p)ready('')
  choose(p)
  life.current?.go(p.key)
  track('island_place_select',{place:p.key,period:time})}}><span>{p.label}</span></button>)}
 </div></div>
 <header>{closeUp?<button type="button" onClick={backToMap}>‹ 回地圖</button>:<Link to="/guide">說明首頁</Link>}<h1>月島 · {names[time]}</h1></header></div>
 <section id="talk"><div id="name"><b>Kiwimu</b></div><div id="voice" aria-live="polite"><span key={place.line}>{place.line}</span></div>
 <div id="answers">{place.more&&<Link to={place.more.to}>{place.more.label}</Link>}<a href={place.href} onClick={()=>track('guide_action_click',{guide:'island',link_name:place.cta})}>{place.cta}</a></div>
 <nav><a href="/?tab=hub">我的護照</a><a href="https://gacha.kiwimu.com/store?from=passport_island" onClick={()=>track('guide_action_click',{guide:'island',link_name:'來店扭蛋'})}>來店扭蛋</a><Link to="/guide">全部說明</Link>{visible&&<button onClick={()=>{walletOrigin.current='island';open(true)}}>消費點數</button>}</nav>
 </section></main>
 {visible&&<dialog ref={wallet} aria-label="會員消費點數" onClose={()=>open(false)}><button onClick={()=>wallet.current?.close()}>關閉</button>{opened&&<Wallet key={user?.id} account={user?.id||''}/>}</dialog>}
 </div>
}
