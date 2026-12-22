/**
 * checkinService.ts — 每日簽到服務（Supabase + localStorage 雙寫）
 * 
 * 設計原則：
 * - localStorage 是「即時 UI」的主要來源（不等網路）
 * - Supabase 是「持久化備份」（async，失敗不影響 UX）
 * - device_id 對應 passportUtils 的 moonmoon_device_id
 * - 日期一律用台灣日期（見 taipeiDate.ts）
 * - streak_count 取 Supabase 與本機較大的一個：跨裝置靠 Supabase；離線、查不到，或 2026-12-22 以前
 *   早上 8 點前的簽到被記成前一天時靠本機，不會因此倒扣已給的積分
 */

import { supabase } from './supabase';
import { shiftDateKey, taipeiDateKey } from './taipeiDate';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CheckinResult {
    success: boolean;
    alreadyCheckedIn?: boolean;
    pointsAwarded: number;
    streakCount: number;
    isBonusDay: boolean;      // Day 7 = 限定貼圖 bonus
    error?: string;
}

// ─── Streak Logic ──────────────────────────────────────────────────────────────

/** 
 * 根據連簽天數計算今日點數
 * Day 1-2 → +1, Day 3-4 → +2, Day 5-6 → +3, Day 7 → +5
 */
export function calcStreakPoints(streakCount: number): number {
    if (streakCount >= 7) return 5;
    if (streakCount >= 5) return 3;
    if (streakCount >= 3) return 2;
    return 1;
}

// ─── Supabase Operations ──────────────────────────────────────────────────────

/** checked_in_at 只取日期部分（寫入時就是 YYYY-MM-DD，欄位是 date 或 timestamptz 都適用） */
const toDateKey = (value: unknown): string => String(value ?? '').slice(0, 10);

/**
 * 從 Supabase 查詢到今天為止的連續天數（跨裝置同步）。
 * 查不到、沒有紀錄或紀錄不連續時 streakCount 為 null，由呼叫端沿用這台裝置算出的天數。
 */
async function getStreakFromSupabase(
    deviceId: string,
    today: string,
): Promise<{ streakCount: number | null; alreadyCheckedIn: boolean }> {
    const unknown = { streakCount: null, alreadyCheckedIn: false };
    if (!supabase) return unknown;
    try {
        const { data, error } = await supabase
            .from('daily_checkins')
            .select('streak_count, checked_in_at')
            .eq('device_id', deviceId)
            .order('checked_in_at', { ascending: false })
            .limit(2);

        if (error || !data || data.length === 0) return unknown;

        const latest = data[0];
        const latestDate = toDateKey(latest.checked_in_at);

        // 今天已在別處簽過 → 沿用那筆的天數，不再多寫一筆
        if (latestDate === today) return { streakCount: latest.streak_count, alreadyCheckedIn: true };
        // 昨天有簽到 → streak 繼續
        if (latestDate === shiftDateKey(today, -1)) return { streakCount: latest.streak_count + 1, alreadyCheckedIn: false };
        return unknown;
    } catch (e) {
        console.warn('[checkinService] getStreak failed, using local streak', e);
        return unknown;
    }
}

/** 寫入 Supabase daily_checkins（fire-and-forget） */
async function writeCheckinToSupabase(
    deviceId: string,
    today: string,
    streakCount: number,
    pointsEarned: number,
): Promise<void> {
    if (!supabase) return;
    try {
        const { error } = await supabase
            .from('daily_checkins')
            .upsert(
                {
                    device_id: deviceId,
                    checked_in_at: today,
                    streak_count: streakCount,
                    points_earned: pointsEarned,
                },
                { onConflict: 'device_id,checked_in_at' } // 防重複
            );
        if (error) console.warn('[checkinService] upsert failed:', error.message);
    } catch (e) {
        console.warn('[checkinService] writeCheckin exception:', e);
    }
}

/** 寫入 point_transactions（fire-and-forget） */
async function writePointTransactionToSupabase(
    deviceId: string,
    points: number,
    action: string,
    description: string,
): Promise<void> {
    if (!supabase) return;
    try {
        // upsert_point_transaction 自動帶入 auth.uid()，讓積分與登入帳號綁定
        const { error } = await supabase.rpc('upsert_point_transaction', {
            p_device_id: deviceId,
            p_points: points,
            p_action: action,
            p_description: description,
            p_source: 'passport',
        });
        if (error) console.warn('[checkinService] point_tx failed:', error.message);
    } catch (e) {
        console.warn('[checkinService] point_tx exception:', e);
    }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * 執行每日簽到（雙寫）
 * 
 * @param deviceId - 來自 localStorage moonmoon_device_id
 * @param localStreak - 這台裝置算出的連續天數（含今天），已依此給過積分
 * @returns CheckinResult
 */
export async function performCheckin(deviceId: string, localStreak: number): Promise<CheckinResult> {
    // 先記下今天：等網路回應時可能剛好跨過午夜
    const today = taipeiDateKey();

    // 1. 從 Supabase 取得正確 streak（async，可能略慢）
    const server = await getStreakFromSupabase(deviceId, today);
    const streakCount = Math.max(localStreak, server.streakCount ?? 0);
    // 今天已在其他裝置簽過：不再重複寫入 Supabase，也不應在本機重複加點
    const pointsAwarded = server.alreadyCheckedIn ? 0 : calcStreakPoints(streakCount);
    const isBonusDay = streakCount % 7 === 0; // 每 7 天倍數是 bonus

    // 2. 寫入 Supabase（async，不 await 阻塞 UI）
    if (!server.alreadyCheckedIn) {
        void writeCheckinToSupabase(deviceId, today, streakCount, pointsAwarded);
        void writePointTransactionToSupabase(
            deviceId,
            pointsAwarded,
            'daily_checkin',
            `第 ${streakCount} 天簽到 +${pointsAwarded} 積分`,
        );
    }

    // passport_checkin 由 passportUtils.performDailyCheckin 統一送出，這裡不再重複送

    return {
        success: true,
        alreadyCheckedIn: server.alreadyCheckedIn,
        pointsAwarded,
        streakCount,
        isBonusDay,
    };
}

/**
 * 向 Supabase 寫入任意行為產生的積分
 * 供 passportUtils 的其他 addPassportPoints 行為呼叫
 */
export async function recordPointTransaction(
    deviceId: string,
    points: number,
    action: string,
    description: string,
): Promise<void> {
    void writePointTransactionToSupabase(deviceId, points, action, description);
}
