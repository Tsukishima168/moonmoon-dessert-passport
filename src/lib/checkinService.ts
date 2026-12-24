/**
 * checkinService.ts — 每日簽到
 *
 * 能不能簽、連續幾天、給幾點，全部由伺服器決定（member_daily_checkin／member_checkin_status）。
 * 這裡的規則只用來顯示「再簽幾天可以拿幾點」，要和
 * supabase/migrations/*_member_checkin_and_redeem_limit.sql 一致（scripts/test-checkin.mjs 會比對）。
 */

import { supabase } from './supabase';

export const CHECKIN_CYCLE_DAYS = 7;
export const CHECKIN_REWARDS: Record<number, number> = { 3: 1, 7: 2 };
export const CHECKIN_RULE_TEXT = '連續簽到第 3 天 1 點、第 7 天 2 點，每 7 天重新開始；中斷就從第 1 天算起。';

/** 連續第幾天 → 這一輪的第幾天（1–7；還沒簽到為 0） */
export const checkinCycleDay = (streak: number): number =>
    streak > 0 ? ((streak - 1) % CHECKIN_CYCLE_DAYS) + 1 : 0;

export const checkinPoints = (streak: number): number => CHECKIN_REWARDS[checkinCycleDay(streak)] ?? 0;

/** 從目前的連續天數起，再簽幾天可以拿到下一次點數 */
export function nextCheckinReward(streak: number): { days: number; points: number } {
    const done = checkinCycleDay(streak) % CHECKIN_CYCLE_DAYS;
    const rewardDay = done < 3 ? 3 : 7;
    return { days: rewardDay - done, points: CHECKIN_REWARDS[rewardDay] };
}

export interface CheckinStatus {
    /** 台灣日期 YYYY-MM-DD */
    today: string;
    checkedToday: boolean;
    streak: number;
    /** 本月簽到過的日子（1–31） */
    monthDays: number[];
}

export interface CheckinResult {
    /** 今天已經簽過（例如在另一台手機） */
    already: boolean;
    points: number;
    streak: number;
    balance: number;
}

/** 讀不到時回 null，畫面要當成「不知道」，不能當成沒簽到。 */
export async function fetchCheckinStatus(): Promise<CheckinStatus | null> {
    if (!supabase) return null;
    try {
        const { data, error } = await supabase.rpc('member_checkin_status');
        if (error || !data?.ok) return null;
        return {
            today: data.today,
            checkedToday: Boolean(data.checked_today),
            streak: data.streak,
            monthDays: data.month_days ?? [],
        };
    } catch {
        return null;
    }
}

/** 簽到。失敗回 null（伺服器一天只算一次，重試是安全的）。 */
export async function performDailyCheckin(): Promise<CheckinResult | null> {
    if (!supabase) return null;
    try {
        const { data, error } = await supabase.rpc('member_daily_checkin');
        if (error || !data?.ok) return null;
        if (!data.already) {
            // GA4 passport_checkin：每日簽到只在這裡送一次。
            window.gtag?.('event', 'passport_checkin', {
                site_id: 'passport',
                checkin_type: 'daily',
                location: 'daily_online',
                streak_count: data.streak,
                points_awarded: data.points,
                is_bonus_day: data.points > 0,
            });
        }
        return { already: data.already, points: data.points, streak: data.streak, balance: data.balance };
    } catch {
        return null;
    }
}
