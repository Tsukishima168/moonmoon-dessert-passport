/**
 * RewardShop.tsx — 點數兌換與我的兌換券（會員中心「點數兌換」分頁）
 *
 * - 「可兌換點數」只看伺服器 profiles.points；兌換成功後採用 RPC 回傳的 balance。
 * - 本機 localStorage 的點數只是「遊戲積分（不可兌換）」，絕不拿來判斷能不能兌換。
 * - 開放哪些品項由資料庫決定（src/lib/useRewards.ts）；沒有開放時只顯示已拿到的兌換券。
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { getPassportPointsBalance, recordServerRewardRedemption } from '../passportUtils';
import { RedeemableItem } from '../types';
import { MONTHLY_REDEEM_LIMIT, countThisMonth, redeemRewardItem, type RewardRedemption } from '../src/api/rewards';
import { getServerPointsStatus } from '../src/api/points';
import { useSupabaseAuth } from '../src/contexts/SupabaseAuthContext';
import { KiwimuRewardBalanceCard, type RewardBalanceStatus } from './kiwimu/KiwimuRewardBalanceCard';
import { KiwimuRewardCard } from './kiwimu/KiwimuRewardCard';
import { KiwimuRewardConfirmDialog } from './kiwimu/KiwimuRewardConfirmDialog';
import { KiwimuRewardSuccessDialog } from './kiwimu/KiwimuRewardSuccessDialog';
import { RewardCouponList } from './RewardCouponList';

// ─── 型別 ──────────────────────────────────────────────────

interface RewardShopProps {
    /** 目前開放兌換的品項；空陣列代表尚未開放 */
    items: RedeemableItem[];
    /** 我的兌換券；undefined 代表讀取中，null 代表讀不到 */
    coupons: RewardRedemption[] | null | undefined;
    /** 每次兌換後（成功或失敗）重讀兌換券與會員首頁餘額 */
    onRedeemed: () => void;
}

// ─── 主元件 ────────────────────────────────────────────────

const RewardShop: React.FC<RewardShopProps> = (props) => {
    const { user } = useSupabaseAuth();
    return <AccountRewards key={user?.id ?? 'guest'} {...props} />;
};

const AccountRewards: React.FC<RewardShopProps> = ({ items, coupons, onRedeemed }) => {
    const { user, loading: authLoading, signInWithGoogle } = useSupabaseAuth();
    const userId = user?.id ?? null;
    // 可兌換點數 = 伺服器餘額（null = 還沒讀到／讀取失敗／訪客）
    const [serverPoints, setServerPoints] = useState<number | null>(null);
    const [expiresAt, setExpiresAt] = useState<string | null>(null);
    const requestIds = useRef(new Map<string, string>());
    const [serverLoadFailed, setServerLoadFailed] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);
    // 遊戲積分 = 本機 localStorage，僅供參考、不可兌換
    const [gamePoints, setGamePoints] = useState(() => getPassportPointsBalance());
    const [pendingReward, setPendingReward] = useState<RedeemableItem | null>(null);
    const [successReward, setSuccessReward] = useState<RedeemableItem | null>(null);
    const [successRedemption, setSuccessRedemption] = useState<RewardRedemption | null>(null);
    const [redeeming, setRedeeming] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const remaining = coupons ? Math.max(0, MONTHLY_REDEEM_LIMIT - countThisMonth(coupons)) : null;

    // 讀伺服器餘額：登入後、換帳號、按「重試」、兌換失敗後都會重讀
    useEffect(() => {
        if (!userId) {
            setServerPoints(null);
            setServerLoadFailed(false);
            return;
        }

        let active = true;
        setServerPoints(null);
        setServerLoadFailed(false);
        void getServerPointsStatus().then((status) => {
            if (!active) return;
            if (status === null) {
                setServerLoadFailed(true);
                return;
            }
            setServerPoints(status.balance);
            setExpiresAt(status.expiresAt);
        });

        return () => {
            active = false;
        };
    }, [userId, reloadKey]);

    // 本機點數事件只更新「遊戲積分」，絕不動可兌換點數
    useEffect(() => {
        const handler = () => {
            setGamePoints(getPassportPointsBalance());
            setReloadKey((value) => value + 1);
        };

        document.addEventListener('passport-points-updated', handler);
        return () => document.removeEventListener('passport-points-updated', handler);
    }, []);

    const balanceStatus: RewardBalanceStatus = useMemo(() => {
        if (authLoading) return 'loading';
        if (!userId) return 'guest';
        if (serverLoadFailed) return 'error';
        return serverPoints === null ? 'loading' : 'ready';
    }, [authLoading, userId, serverLoadFailed, serverPoints]);

    const handleLogin = useCallback(() => {
        void signInWithGoogle();
    }, [signInWithGoogle]);

    const handleRedeemClick = useCallback((reward: RedeemableItem) => {
        setErrorMessage(null);
        // 訪客：實體福利必須綁定 Google 帳號，直接帶去登入
        if (!userId) {
            handleLogin();
            return;
        }
        setPendingReward(reward);
    }, [handleLogin, userId]);

    const handleConfirm = useCallback(async () => {
        if (!pendingReward || redeeming || balanceStatus !== 'ready' ||
            serverPoints === null || serverPoints < pendingReward.pointsCost) return;

        if (!userId) {
            setErrorMessage('請先登入 Passport 後再兌換，避免點數與兌換紀錄不同步。');
            setPendingReward(null);
            return;
        }

        setRedeeming(true);
        setErrorMessage(null);

        const requestKey = `passport-reward-request:${userId}:${pendingReward.id}`;
        let requestId = requestIds.current.get(requestKey);
        try { requestId ??= sessionStorage.getItem(requestKey) ?? undefined; } catch { /* storage unavailable */ }
        requestId ??= crypto.randomUUID();
        requestIds.current.set(requestKey, requestId);
        try { sessionStorage.setItem(requestKey, requestId); } catch { /* storage unavailable */ }
        const clearRequest = () => {
            requestIds.current.delete(requestKey);
            try { sessionStorage.removeItem(requestKey); } catch { /* storage unavailable */ }
        };
        const { data, error } = await redeemRewardItem({
            requestId,
            rewardId: pendingReward.id,
            expectedPointsCost: pendingReward.pointsCost,
        });

        if (error || !data) {
            const msgMap: Record<string, string> = {
                auth_required: '請先登入 Passport 後再兌換。',
                profile_not_found: '找不到會員資料，請重新登入後再試。',
                reward_not_open: '點數兌換預計三月開放。',
                request_conflict: '兌換資料已更新，請重新確認。',
                reward_unavailable: '此福利目前無法兌換。',
                reward_price_changed: '兌換點數已更新，請重新整理後再試。',
                monthly_limit_reached: '這個月已經兌換 2 次，下個月 1 日再來。',
                insufficient_points: '可兌換點數不足，無法兌換此福利。連續簽到、自取訂單取貨完成都可累積點數。',
            };
            if (Object.hasOwn(msgMap, error?.message || '')) clearRequest();
            setErrorMessage(Object.hasOwn(msgMap, error?.message || '') ? msgMap[error?.message || ''] : '還沒確認有沒有兌換成功。請先看下方「我的兌換券」，沒有新的兌換券再試一次。');
            setRedeeming(false);
            setPendingReward(null);
            // 斷線時伺服器可能已經扣點發券：一律重讀餘額與兌換券，不讓客人看著過期的數字重按
            setReloadKey((key) => key + 1);
            onRedeemed();
            return;
        }

        // 兌換成功：可兌換點數直接採用 RPC 回傳的伺服器餘額；本機遊戲積分不動
        clearRequest();
        recordServerRewardRedemption(pendingReward.id);
        setServerPoints(data.balance);
        setServerLoadFailed(false);
        setSuccessReward(pendingReward);
        setSuccessRedemption(data.redemption);
        setRedeeming(false);
        setPendingReward(null);
        onRedeemed();
    }, [pendingReward, redeeming, userId, balanceStatus, serverPoints, onRedeemed]);

    return (
        <section className="reward-shop" aria-labelledby="reward-shop-title">
            {pendingReward && (
                <KiwimuRewardConfirmDialog
                    rewardName={pendingReward.name}
                    pointsCost={pendingReward.pointsCost}
                    isSubmitting={redeeming}
                    onConfirm={handleConfirm}
                    onCancel={() => {
                        if (!redeeming) setPendingReward(null);
                    }}
                />
            )}
            {successReward && (
                <KiwimuRewardSuccessDialog
                    rewardName={successReward.name}
                    redemptionCode={successRedemption?.redemption_code}
                    expiresAt={successRedemption?.expires_at}
                    balance={serverPoints ?? undefined}
                    onClose={() => {
                        setSuccessReward(null);
                        setSuccessRedemption(null);
                    }}
                />
            )}

            <div className="member-section-heading">
                <div>
                    <p className="member-eyebrow">POINTS</p>
                    <h2 id="reward-shop-title">點數兌換</h2>
                </div>
            </div>

            {errorMessage && (
                <div role="alert" className="member-sync-message is-error reward-error">
                    <span>{errorMessage}</span>
                    <button type="button" onClick={() => setErrorMessage(null)} aria-label="關閉錯誤訊息"><X size={16} aria-hidden="true" /></button>
                </div>
            )}

            {expiresAt && serverPoints !== null && serverPoints > 0 && <p>會員點數有效至 {new Date(expiresAt).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' })}；每次新入點延長一年。</p>}
            {items.length > 0 && <>
                {/* 可兌換點數（伺服器）＋ 遊戲積分（本機、不可兌換） */}
                <KiwimuRewardBalanceCard
                    points={serverPoints}
                    status={balanceStatus}
                    gamePoints={gamePoints}
                    onLogin={handleLogin}
                    onRetry={() => setReloadKey((key) => key + 1)}
                />
                <div className="reward-grid">
                    {items.map(reward => (
                        <KiwimuRewardCard
                            key={reward.id}
                            reward={reward}
                            userPoints={serverPoints}
                            status={balanceStatus}
                            limitReached={remaining === 0}
                            onRedeem={handleRedeemClick}
                        />
                    ))}
                </div>
                <ul className="reward-rules">
                    <li>兌換後會拿到一張兌換券，30 天內到店使用；逾期失效，點數不退回。</li>
                    <li>使用當次要有消費，金額不限；每筆消費用一張。</li>
                    <li>每人每月最多兌換 {MONTHLY_REDEEM_LIMIT} 次{userId && remaining !== null ? `，這個月還可以換 ${remaining} 次` : ''}。</li>
                    <li>不和扭蛋獎品、優惠碼或其他優惠一起用，也不能換現金。</li>
                </ul>
            </>}
            {items.length === 0 && <p className="reward-closed">點數兌換預計三月開放，期間仍可累積會員點數。</p>}

            {userId && <RewardCouponList coupons={coupons} />}
        </section>
    );
};

export default RewardShop;
