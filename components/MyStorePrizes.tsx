import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '../src/lib/supabase';
import { useSupabaseAuth } from '../src/contexts/SupabaseAuthContext';
import { useLiff } from '../src/contexts/LiffContext';
import { KiwimuPanel } from './kiwimu/KiwimuPanel';

type Prize = { play_id: string; prize_label: string; played_on: string; redeem_from: string | null; expires_on: string | null; redeemed_at: string | null; raffle_tickets: number };
type Wallet = { items: Prize[]; grants: { eligible_on: string; consumed_at: string | null }[]; today: string };
const claimKey = 'passport.store.claim';
const destination = 'https://gacha.kiwimu.com/api/store/passport-prizes';
const returnUrl = '/?screen=passport&tab=prizes';
function pendingClaim() { try { return sessionStorage.getItem(claimKey) || ''; } catch { return ''; } }
const errors: Record<string,string> = {
    claim_not_found: '找不到這次抽獎，請核對保存碼。',
    claim_in_use: '這張獎券已保存到其他帳號，請洽店員。',
    line_friend_required: '尚未確認月島 LINE@ 好友，請加入後再驗證。',
    line_identity_in_use: '這個 LINE 帳號已連結其他護照。',
    line_base_required: '請先完成今日基本抽獎並存入護照。',
    line_grant_in_use: '今日回訪資格已由其他關聯帳號取得。',
    event_closed: '目前活動尚未開放或已結束。',
    too_many_attempts: '操作次數過多，請稍後再試。',
};

export function MyStorePrizes() {
    const { user, loading, signInWithGoogle } = useSupabaseAuth();
    const { liff, isLoggedIn, isReady, login } = useLiff();
    const [wallet, setWallet] = useState<Wallet | null>(null);
    const [proof, setProof] = useState(pendingClaim);
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const auto = useRef('');
    async function reload() {
        if (!supabase || !user) return;
        const { data, error } = await supabase.rpc('passport_store_prizes');
        if (error) throw Error('暫時無法讀取獎品，請稍後再試。');
        setWallet(data as Wallet);
    }
    async function perform(claim: string, lineToken?: string) {
        if (!supabase || !user || busy) return;
        setBusy(true); setMessage('');
        try {
            const { data } = await supabase.auth.getSession();
            const token = data.session?.access_token;
            if (!token) throw Error('請先登入會員護照。');
            async function send(body: object) {
                const res = await fetch(destination, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
                const result = await res.json();
                if (!res.ok || !result.ok) throw Error(errors[result.error] || '暫時無法確認，請稍後再試。');
                return result;
            }
            if (claim) {
                await send({ request_id: claim.trim() });
                try { sessionStorage.removeItem(claimKey); } catch { /* storage unavailable */ }
                setProof(''); setMessage('本次獎品已存入護照。');
            }
            if (lineToken) {
                const result = await send({ line_access_token: lineToken });
                setMessage(result.eligible_on ? '好友驗證成功，回訪加碼日期：' + result.eligible_on : '好友驗證成功，本期已無後續營業日。');
            }
            await reload();
        } catch (err) {
            setMessage(err instanceof Error ? err.message : '連線失敗，請稍後再試。');
            try { await reload(); } catch { /* keep prior wallet */ }
        } finally { setBusy(false); }
    }
    useEffect(() => {
        if (!user) return;
        void reload().catch(err => setMessage(err.message));
    }, [user?.id]);
    useEffect(() => {
        if (!user || !isReady || busy) return;
        const claim = pendingClaim();
        const lineToken = isLoggedIn ? liff?.getAccessToken() : null;
        const key = user.id + ':' + (claim || '') + ':' + (lineToken ? 'line' : 'none');
        if (auto.current === key || (!claim && !lineToken)) return;
        auto.current = key;
        void perform(claim, lineToken || undefined);
    }, [user?.id, isReady, isLoggedIn, liff, busy]);
    return <KiwimuPanel className="space-y-4">
        <h2 className="text-xl font-bold">我的獎品</h2>
        <p className="text-sm">來店扭蛋獎品與回訪加碼資格。點數兌換依三月開放規則。</p>
        {!user ? <button className="member-link" disabled={loading} onClick={() => void signInWithGoogle(returnUrl)}>使用 Google 登入護照</button> : <>
            <section className="space-y-2 border-y border-brand-black/20 py-4">
                <h3 className="font-bold">LINE@ 好友回訪加碼</h3>
                <p className="text-sm">完成今日基本抽獎並保存獎品後，驗證月島 LINE@ 好友，下一營業日自動取得一次加碼。</p>
                {wallet?.grants.map(g => <p key={g.eligible_on} className="font-bold">{g.eligible_on}　{g.consumed_at ? '已使用' : g.eligible_on === wallet.today ? '今日可用' : '等待開放'}</p>)}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {!isLoggedIn ? <button className="member-link" disabled={!isReady || !liff || busy} onClick={login}>登入 LINE 驗證好友</button>
                    : <button className="member-link" disabled={busy || !liff?.getAccessToken()} onClick={() => void perform('', liff?.getAccessToken() || undefined)}>驗證 LINE@ 好友並領取回訪資格</button>}
                <a href="https://line.me/R/ti/p/@kiwimu" target="_blank" rel="noreferrer" className="member-link">加入月島 LINE@</a>
                <a href="https://gacha.kiwimu.com/store" className="member-link">前往扭蛋活動</a>
                </div>
                {isReady && !liff && <p className="text-sm">LINE 登入目前無法使用，已保存的獎品仍可查看。</p>}
            </section>
            <details><summary>輸入原始獎品保存碼</summary><p className="text-sm">從原本抽獎結果頁複製保存碼，用來將該獎品存入目前帳號。</p>
                <input className="w-full border p-2" aria-label="獎品保存碼" value={proof} onChange={e => setProof(e.target.value)} maxLength={36} />
                <button className="member-link" disabled={busy || !/^[0-9a-f-]{36}$/i.test(proof.trim())} onClick={() => void perform(proof, liff?.getAccessToken() || undefined)}>存入獎品</button></details>
            {message && <p role="status" className="text-sm font-bold">{message}</p>}
            <button className="member-link" disabled={busy} onClick={() => void reload().catch(err => setMessage(err.message))}>重新整理獎品</button>
            {!wallet ? <p>讀取中…</p> : !wallet.items.length ? <p>目前沒有已保存的獎品。</p> : <ul className="space-y-4">{wallet.items.map(p => {
                const usable = Boolean(p.redeem_from && p.expires_on && !p.redeemed_at && p.redeem_from <= wallet.today && p.expires_on >= wallet.today);
                const state = p.redeemed_at ? '已核銷' : !p.redeem_from ? '已記錄，無須核銷' : p.expires_on! < wallet.today ? '已過期' : p.redeem_from > wallet.today ? '尚未到使用日' : '可核銷';
                const url = 'https://gacha.kiwimu.com/store/r#' + p.play_id;
                return <li className="border border-brand-black/25 p-4 space-y-2" key={p.play_id}>
                    <strong>{p.prize_label}</strong><p className="text-sm">抽獎日 {p.played_on} · {state}</p>
                    {p.expires_on && <p className="text-sm">有效期間 {p.redeem_from} 至 {p.expires_on}</p>}
                    {p.raffle_tickets > 0 && <p className="text-sm">期末摸彩券 {p.raffle_tickets} 張</p>}
                    {usable && <div className="flex flex-col items-center gap-2"><QRCodeSVG value={url} size={176} level="M" marginSize={4} /><small>請出示 QR Code，由店員確認並核銷</small><a href={url} className="member-link">查看原獎券</a></div>}
                </li>;
            })}</ul>}
        </>}
    </KiwimuPanel>;
}
