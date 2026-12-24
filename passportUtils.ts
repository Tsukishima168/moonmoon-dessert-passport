import { PassportState, Achievement, PointTransaction, RedeemableItem } from './types';
import { ACHIEVEMENTS, STAMPS, REDEEMABLE_ITEMS } from './constants';
import { supabase } from './src/lib/supabase';
import { passportKey } from './src/lib/accountStorage';
import { processIncomingPointsSync, stripPointsSyncParams, type IncomingPointsSyncResult } from './src/lib/pointsSyncGuard';

const DEVICE_ID_KEY = 'moonmoon_device_id';

function getJourneyStamps() {
    return STAMPS.filter(stamp => !stamp.isSecret);
}

function getUnlockedJourneyStampCountFromState(state: PassportState): number {
    const journeyStampIds = new Set(getJourneyStamps().map(stamp => stamp.id));
    return state.unlockedStamps.filter(stampId => journeyStampIds.has(stampId)).length;
}

// ─── Device ID（持久化 UUID，跨模組共用）───
export function getDeviceId(): string {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
        id = crypto.randomUUID();
        try { localStorage.setItem(DEVICE_ID_KEY, id); } catch (e) { /* ignore */ }
    }
    return id;
}

/** Set Device ID (used when migrating to LINE userId) */
export function setDeviceId(newId: string): void {
    try {
        localStorage.setItem(DEVICE_ID_KEY, newId);
    } catch (e) {
        console.error('Error setting device id:', e);
    }
}

const MIGRATED_KEY = 'moonmoon_passport_migrated_to_supabase';

export function getIsMigratedToSupabase(): boolean {
    return localStorage.getItem(MIGRATED_KEY) === 'true';
}

export function markMigratedToSupabase(): void {
    try {
        localStorage.setItem(MIGRATED_KEY, 'true');
    } catch (e) {
        console.error('Error marking as migrated:', e);
    }
}

function safeSetItem(key: string, value: string) {
    try {
        localStorage.setItem(key, value);
    } catch (error) {
        console.error('Error writing passport state:', error);
    }
}

function dispatchPointsUpdated(balance: number, delta: number, reason: string) {
    document.dispatchEvent(new CustomEvent('passport-points-updated', {
        detail: { balance, delta, reason, timestamp: Date.now() }
    }));
}

export function getPassportState(requireReadable = false): PassportState {
    try {
        const stored = localStorage.getItem(passportKey());
        if (stored) {
            const parsed = JSON.parse(stored);
            // Migration & Defaults
            return {
                unlockedStamps: parsed.unlockedStamps || [],
                unlockedAchievements: parsed.unlockedAchievements || [],
                redeemedRewards: parsed.redeemedRewards || [],
                visitedSites: parsed.visitedSites || [],
                lastCheckinAt: parsed.lastCheckinAt || 0,
                points: parsed.points || 0,
                pointsHistory: parsed.pointsHistory || [],
                createdAt: parsed.createdAt || Date.now(),
                lastUpdatedAt: parsed.lastUpdatedAt || Date.now(),
                ...(parsed.mergedFrom ? { mergedFrom: parsed.mergedFrom } : {})
            };
        }
    } catch (error) {
        if (requireReadable) throw error;
        console.error('Error reading passport state:', error);
    }

    return {
        unlockedStamps: [],
        unlockedAchievements: [],
        redeemedRewards: [],
        visitedSites: [],
        lastCheckinAt: 0,
        points: 0,
        pointsHistory: [],
        createdAt: Date.now(),
        lastUpdatedAt: Date.now()
    };
}

// Achievement logic: stamp count
function checkAchievements(state: PassportState): string[] {
    const newUnlockedIds: string[] = [];
    const currentStampCount = getUnlockedJourneyStampCountFromState(state);

    ACHIEVEMENTS.forEach(achievement => {
        if (state.unlockedAchievements.includes(achievement.id)) return;
        if (currentStampCount >= achievement.condition.target) {
            state.unlockedAchievements.push(achievement.id);
            newUnlockedIds.push(achievement.id);
        }
    });

    return newUnlockedIds;
}

export type StampResult =
    | { status: 'added'; achievements: string[] }
    | { status: 'duplicate' | 'unsaved' };

export const STAMP_UNSAVED = '這次沒能儲存印章。請確認瀏覽器允許儲存資料，再試一次。';
export const STAMP_DUPLICATE = '這枚印章已在你的護照裡。';

export function unlockStamp(stampId: string): StampResult {
    let achievements: string[];
    try {
        // A failed read must not overwrite the existing passport with an empty one.
        const state = getPassportState(true);
        if (state.unlockedStamps.includes(stampId)) return { status: 'duplicate' };
        state.unlockedStamps.push(stampId);
        state.lastUpdatedAt = Date.now();
        achievements = checkAchievements(state);
        localStorage.setItem(passportKey(), JSON.stringify(state));
    } catch {
        return { status: 'unsaved' };
    }
    emitStampUnlockedEvent(stampId);
    return { status: 'added', achievements };
}

/** 併入雲端的印章（只增不減，不觸發蓋章慶祝）。回傳本機是否有變動。 */
export function restoreStamps(stampIds: string[]): boolean {
    try {
        const state = getPassportState(true);
        const missing = stampIds.filter(id => typeof id === 'string' && !state.unlockedStamps.includes(id));
        state.unlockedStamps.push(...missing);
        // 訪客與會員的印章合併後章數會變多，沒有新章也要補算徽章
        if (checkAchievements(state).length === 0 && missing.length === 0) return false;
        state.lastUpdatedAt = Date.now();
        localStorage.setItem(passportKey(), JSON.stringify(state));
        return true;
    } catch {
        return false;
    }
}

export function markRewardRedeemed(tierId: string): void {
    const state = getPassportState();
    if (!state.redeemedRewards.includes(tierId)) {
        state.redeemedRewards.push(tierId);
        state.lastUpdatedAt = Date.now();
        safeSetItem(passportKey(), JSON.stringify(state));
    }
}

// ─── Gamification: Level & Points ───

/**
 * Calculate user "Experience Level" based on stamps and activities
 * This is a visual-only gamification metric
 */
export function calculateUserLevel(): number {
    const state = getPassportState();
    const stampPoints = getUnlockedJourneyStampCountFromState(state) * 50;
    const achievementPoints = state.unlockedAchievements.length * 100;
    const sitePoints = state.visitedSites.length * 20;

    const totalXp = stampPoints + achievementPoints + sitePoints;

    // Simple level formula: Level 1 = 0, Level 2 = 100, Level 3 = 300, etc.
    if (totalXp < 100) return 1;
    if (totalXp < 300) return 2;
    if (totalXp < 700) return 3;
    if (totalXp < 1200) return 4;
    return 5; // Max level for now
}

export function isStampUnlocked(stampId: string): boolean {
    const state = getPassportState();
    return state.unlockedStamps.includes(stampId);
}

export function getUnlockedStampCount(): number {
    const state = getPassportState();
    return getUnlockedJourneyStampCountFromState(state);
}

export function getUnlockedAchievements(): string[] {
    const state = getPassportState();
    return state.unlockedAchievements || [];
}

export function markSiteVisited(siteId: string): void {
    const state = getPassportState();
    if (!state.visitedSites.includes(siteId)) {
        state.visitedSites.push(siteId);
        state.lastUpdatedAt = Date.now();
        safeSetItem(passportKey(), JSON.stringify(state));
    }
}

export function getVisitedSites(): string[] {
    const state = getPassportState();
    return state.visitedSites || [];
}

/**
 * 登出時只忘記「造訪足跡」：足跡會寫回雲端，留著會混進下一位登入者的帳號。
 * 印章另有雲端備份（src/lib/stampSync.ts），但徽章、遊戲積分與已兌換紀錄只存在這台裝置，不能跟著清掉。
 */
export function forgetVisitedSites(): void {
    const state = getPassportState();
    if (state.visitedSites.length === 0) return;
    state.visitedSites = [];
    state.lastUpdatedAt = Date.now();
    safeSetItem(passportKey(), JSON.stringify(state));
}

export function resetPassport(): void {
    localStorage.removeItem(passportKey());
}

export function emitStampUnlockedEvent(stampId: string) {
    const event = new CustomEvent('stamp-unlocked', {
        detail: { stampId, timestamp: Date.now() }
    });
    document.dispatchEvent(event);
}

export function getNextStampInJourney(): typeof STAMPS[number] | null {
    const state = getPassportState();
    return getJourneyStamps().find(stamp => !state.unlockedStamps.includes(stamp.id)) || null;
}

// ─── Points System ───

/** upsert_point_transaction 自動帶入 auth.uid()，只留行為紀錄，不影響可兌換點數 */
async function recordPointTransaction(deviceId: string, points: number, action: string, description: string): Promise<void> {
    if (!supabase) return;
    try {
        const { error } = await supabase.rpc('upsert_point_transaction', {
            p_device_id: deviceId,
            p_points: points,
            p_action: action,
            p_description: description,
            p_source: 'passport',
        });
        if (error) console.warn('[passport] point_tx failed:', error.message);
    } catch (e) {
        console.warn('[passport] point_tx exception:', e);
    }
}

/**
 * Add points to the passport balance（localStorage + Supabase 雙寫）
 * 
 * - localStorage 即時更新（主要 UI 來源）
 * - Supabase point_transactions async 寫入（持久化備份）
 * - 每日簽到不走這裡：由伺服器計點（src/lib/checkinService.ts）
 */
export function addPassportPoints(
    amount: number,
    type: PointTransaction['type'],
    description: string
): number {
    const state = getPassportState();
    state.points = (state.points || 0) + amount;
    state.lastUpdatedAt = Date.now();

    const tx: PointTransaction = {
        id: crypto.randomUUID(),
        type,
        amount,
        description,
        timestamp: Date.now(),
    };

    if (!state.pointsHistory) state.pointsHistory = [];
    state.pointsHistory.push(tx);
    if (state.pointsHistory.length > 200) {
        state.pointsHistory.splice(0, state.pointsHistory.length - 200);
    }

    safeSetItem(passportKey(), JSON.stringify(state));
    dispatchPointsUpdated(state.points, amount, type);

    // Async 寫入 Supabase（失敗不影響本機）
    void recordPointTransaction(getDeviceId(), amount, type, description);

    return state.points;
}

/**
 * Get current points balance
 */
export function getPassportPointsBalance(): number {
    const state = getPassportState();
    return state.points || 0;
}

/**
 * Redeem an item from the points store
 */
export function redeemItem(itemId: string): { success: boolean; newBalance: number; error?: string } {
    const item = REDEEMABLE_ITEMS.find(i => i.id === itemId);
    if (!item) return { success: false, newBalance: getPassportPointsBalance(), error: '找不到此商品' };
    if (!item.available) return { success: false, newBalance: getPassportPointsBalance(), error: '此商品暫時無法兌換' };

    const state = getPassportState();
    const currentPoints = state.points || 0;

    if (currentPoints < item.pointsCost) {
        return { success: false, newBalance: currentPoints, error: '積分不足' };
    }

    // Deduct points
    state.points = currentPoints - item.pointsCost;
    state.lastUpdatedAt = Date.now();

    const tx: PointTransaction = {
        id: crypto.randomUUID(),
        type: 'redeem_spend',
        amount: -item.pointsCost,
        description: `兌換 ${item.name}`,
        timestamp: Date.now(),
    };

    if (!state.pointsHistory) state.pointsHistory = [];
    state.pointsHistory.push(tx);
    if (state.pointsHistory.length > 200) {
        state.pointsHistory.splice(0, state.pointsHistory.length - 200);
    }

    safeSetItem(passportKey(), JSON.stringify(state));
    dispatchPointsUpdated(state.points, -item.pointsCost, `redeem:${item.id}`);
    return { success: true, newBalance: state.points };
}

/**
 * 紀錄「這個福利已在伺服器兌換過」。
 *
 * 可兌換點數的唯一真相是伺服器 profiles.points（RPC redeem_reward_item 已扣點並發兌換碼），
 * 本機 localStorage 的 points 現在只是「遊戲積分」，兩者是不同的帳。所以這裡刻意**不**把伺服器餘額
 * 回寫進 state.points、也不在本機流水帳補扣點——否則兌換一次就會把本機遊戲積分蓋成伺服器餘額。
 */
export function recordServerRewardRedemption(itemId: string): void {
    const state = getPassportState();
    if (state.redeemedRewards.includes(itemId)) return;

    state.redeemedRewards.push(itemId);
    state.lastUpdatedAt = Date.now();
    safeSetItem(passportKey(), JSON.stringify(state));
}

/**
 * Get points transaction history
 */
export function getPointsHistory(): PointTransaction[] {
    const state = getPassportState();
    return (state.pointsHistory || []).slice().reverse(); // newest first
}

/**
 * 進站當下的原始 query。
 * index.html 的早期 scrubber 會在 GA4 讀網址前把 amount／ts／device_id／source／action 從網址列
 * 拿掉，所以這裡不能讀 window.location.search（讀得到的是被清過的版本），必須讀 scrubber
 * 事先存好的 window.__PASSPORT_INITIAL_SEARCH__（與 App.tsx 的 getInitialUrlSearch 同一份來源）。
 */
const getInitialUrlSearch = (): string => {
    const initial = (window as Window & { __PASSPORT_INITIAL_SEARCH__?: string }).__PASSPORT_INITIAL_SEARCH__;
    return initial || window.location.search;
};

/**
 * Handle incoming points sync from Gacha (via URL params)
 * Call this on Passport page load to credit points from Gacha redirect.
 *
 * 驗證規則（referrer／金額上限／24 小時總量／重複 ts）全在 src/lib/pointsSyncGuard.ts。
 * 回傳 { credited, capped } = 同步完成（credited 可能被截斷到單次／日額度，甚至為 0；多的作廢，
 * 且已寫 ACK）；{ rejected: reason } = 來源或格式不對被拒（呼叫端送 points_sync_rejected，不寫 ACK）；
 * null = 沒有同步參數，或是已處理過的重複 ts。
 */
export function handleIncomingPointsSync(): IncomingPointsSyncResult {
    try {
        const ACK_COOKIE = 'moonmoon_passport_sync_ack_ts';
        const COOKIE_DOMAIN = '.kiwimu.com';

        return processIncomingPointsSync({
            search: getInitialUrlSearch(),
            referrer: document.referrer,
            now: Date.now(),
            storage: localStorage,
            credit: (amount) => {
                addPassportPoints(amount, 'gacha_earn', `扭蛋同步 +${amount} 積分`);
            },
            writeAck: (ts) => {
                document.cookie = [
                    `${ACK_COOKIE}=${encodeURIComponent(ts)}`,
                    `domain=${COOKIE_DOMAIN}`,
                    'path=/',
                    // Gacha 讀到就會刪掉；給 30 天是為了讓很久才回 Gacha 的人游標也能前進。
                    `max-age=${30 * 24 * 60 * 60}`,
                    'SameSite=Lax',
                    ...(window.location.protocol === 'https:' ? ['Secure'] : []),
                ].join('; ');
            },
            cleanUrl: () => {
                window.history.replaceState({}, '', window.location.pathname);
            },
            clearInitialSearch: () => {
                (window as Window & { __PASSPORT_INITIAL_SEARCH__?: string }).__PASSPORT_INITIAL_SEARCH__ =
                    stripPointsSyncParams(getInitialUrlSearch());
            },
        });
    } catch (e) {
        console.error('Failed to process incoming points sync:', e);
        return null;
    }
}
