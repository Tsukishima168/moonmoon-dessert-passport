import React, { useEffect, useState } from 'react';
import { supabase } from '../src/lib/supabase';

type History = {
  enabled: boolean; linked: boolean; code?: string; expires?: string;
  items: { at: string; site: string; action: string }[];
};
const sites: Record<string, string> = { passport: 'Passport', kiwimu: 'MBTI', shop: '預訂', map: '地圖', gacha: '來店扭蛋' };
const labels: Record<string, string> = {
  login_success: '登入', session_restored: '恢復登入', quiz_completed: '完成測驗',
  map_checkin: '到店打卡', order_placed: '建立訂單', draw: '參加扭蛋',
  redeemed: '完成兌換', birthday: '領取生日禮', site_visited: '造訪',
};
const time = (s: string) => new Date(s).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });

function PairCode({ code, expires }: { code: string; expires: string }) {
  const remaining = () => Math.max(0, Math.ceil((Date.parse(expires) - Date.now()) / 1000));
  const [seconds, setSeconds] = useState(remaining);
  useEffect(() => {
    const update = () => setSeconds(remaining());
    const timer = window.setInterval(update, 1000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [expires]);
  return seconds > 0 ? <div className="bg-brand-bg p-3 text-brand-black">
    配對碼 <strong className="block text-2xl font-mono tracking-widest">{code}</strong>
    <div role="timer">剩餘 {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</div>
    <progress className="w-full h-1 accent-brand-green" aria-label="配對剩餘秒數" max={300} value={seconds} />
  </div> : null;
}

function Timeline({ items }: Pick<History, 'items'>) {
  const [site, setSite] = useState('');
  const rows = items.filter(item => !site || item.site === site);
  return <>
    <label className="flex flex-wrap gap-2 items-center justify-between">
      最近 50 筆 · 台灣時間
      <select className="border p-2 bg-white" aria-label="篩選站別" value={site} onChange={e => setSite(e.target.value)}>
        <option value="">全部站別</option>
        {Object.entries(sites).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    <p role="status">{rows.length ? '顯示 ' + rows.length + ' 筆' : '尚無紀錄。'}</p>
    {rows.length > 0 && <ol key={site} tabIndex={0} aria-label="跨站紀錄" className="member-timeline max-h-80 overflow-y-auto">
      {rows.map((item, i) => <li key={i} style={{ animationDelay: Math.min(i, 5) * 40 + 'ms' }}>
        <strong>{sites[item.site] ?? '月島'}</strong> · {labels[item.action] ?? '活動紀錄'}
        <time dateTime={item.at} className="block text-xs">{time(item.at)}</time>
      </li>)}
    </ol>}
  </>;
}

export function ActivityHistory({ account }: { account: string }) {
  const [data, setData] = useState<History>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!data?.expires) return;
    const timer = setTimeout(() => setData({ ...data, code: undefined, expires: undefined }),
      Math.max(0, Date.parse(data.expires) - Date.now()));
    return () => clearTimeout(timer);
  }, [data]);
  async function request(action: string) {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (!supabase) throw Error();
      const { data: history, error } = await supabase.rpc('passport_activity', {
        p_action: action, p_account: account,
      });
      if (error || !history) throw Error();
      setData(history);
      if (action === 'disable') setMessage('已停止整合並解除來店連結，原始訂單與兌獎紀錄仍保留。');
    } catch {
      setData(undefined);
      setMessage('連線未完成，請重新確認登入狀態後再試。');
    } finally { setBusy(false); }
  }
  const button = (label: string, action: string) => <button type="button" className="member-button" disabled={busy}
    onClick={() => void request(action)}>{label}</button>;
  return <section className="border border-brand-black/20 bg-white p-4 space-y-3 text-sm">
    <h2 className="font-bold">我的跨站紀錄</h2>
    <p>自願開啟後，整合這個帳號在 Passport、MBTI、預訂和地圖的登入、造訪、測驗、下單與打卡紀錄。可隨時關閉，參加扭蛋不受影響。</p>
    {button(data ? '重新整理' : '查看設定', 'read')}
    {!busy && data && (!data.enabled ? button('同意整合並查看', 'enable') : <>
      {data.linked ? <p>已連結來店扭蛋。</p> : <>
        <p>如已同意月島行銷與跨站整合，可請店員核對本人資料並連結抽獎和兌換紀錄。配對碼限本人在櫃檯出示。</p>
        {data.code && data.expires ? <PairCode code={data.code} expires={data.expires} />
          : button('產生 5 分鐘配對碼', 'pair')}
      </>}
      <Timeline items={data.items} />
      {button('關閉整合並解除來店連結', 'disable')}
    </>)}
    <p role="status">{busy ? '處理中…' : message}</p>
  </section>;
}
