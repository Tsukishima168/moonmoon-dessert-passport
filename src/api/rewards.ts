import { supabase } from '../lib/supabase';

export type RewardCategory = 'drink' | 'dessert' | 'merch';

export interface RewardRedemption {
  id: string;
  reward_id: string;
  reward_name: string;
  reward_category: RewardCategory;
  points_cost: number;
  redemption_code: string;
  status: 'issued' | 'fulfilled' | 'cancelled' | 'expired';
  issued_at: string;
  expires_at: string;
  fulfilled_at?: string | null;
}

interface RewardRedeemRpcResult {
  ok: boolean;
  error?: string;
  balance?: number;
  points_cost?: number;
  redemption?: RewardRedemption;
}

export async function redeemRewardItem(params: {
  rewardId: string;
  expectedPointsCost: number;
  requestId: string;
}): Promise<{ data: { balance: number; redemption: RewardRedemption } | null; error: Error | null }> {
  if (!supabase) {
    return { data: null, error: new Error('Supabase not configured') };
  }

  const { data, error } = await supabase.rpc('redeem_reward_item_v2', {
    p_reward_id: params.rewardId,
    p_expected_points_cost: params.expectedPointsCost,
    p_request_id: params.requestId,
  });

  if (error) {
    return { data: null, error: error as Error };
  }

  const result = data as RewardRedeemRpcResult;
  if (!result.ok || typeof result.balance !== 'number' || !result.redemption) {
    return { data: null, error: new Error(result.error || 'reward_redeem_failed') };
  }

  return {
    data: {
      balance: result.balance,
      redemption: result.redemption,
    },
    error: null,
  };
}

export async function fulfillRewardRedemptionStaff(params: {
  redemptionCode: string;
  staffPassword: string;
  confirm?: boolean;
}): Promise<{ data: RewardRedemption | null; error: Error | null }> {
  if (!supabase) {
    return { data: null, error: new Error('Supabase not configured') };
  }

  const { data, error } = await supabase.rpc(params.confirm ? 'fulfill_reward_redemption_staff_v2' : 'inspect_reward_redemption_staff', {
    p_redemption_code: params.redemptionCode,
    p_staff_password: params.staffPassword,
    ...(params.confirm ? { p_purchase_confirmed: true, p_no_other_discount: true } : {}),
  });

  if (error) {
    return { data: null, error: error as Error };
  }

  const result = data as RewardRedeemRpcResult;
  if (!result.ok || !result.redemption) {
    return { data: null, error: new Error(result.error || 'reward_fulfill_failed') };
  }

  return { data: result.redemption, error: null };
}

/** 目前開放兌換的品項；RLS 只讓客戶端看到啟用中的列。讀不到回 null。 */
export async function getActiveRewardIds(): Promise<string[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('reward_items').select('reward_id').eq('is_active', true);
  return error || !data ? null : data.map((row) => row.reward_id as string);
}

export const MONTHLY_REDEEM_LIMIT = 2;

/** 台灣時間本月已兌換幾次；上限由伺服器把關，這裡只用來提早說明。 */
export function countThisMonth(redemptions: RewardRedemption[], now = Date.now()): number {
  const month = (time: number) => new Date(time + 8 * 3_600_000).toISOString().slice(0, 7);
  return redemptions.filter((row) => row.status !== 'cancelled' && month(Date.parse(row.issued_at)) === month(now)).length;
}

/** 兌換券目前的狀態：過期由到期時間判斷（資料庫的 status 不會自動改成 expired）。 */
export function couponState(row: RewardRedemption, now = Date.now()): 'usable' | 'used' | 'expired' | 'cancelled' {
  if (row.status === 'fulfilled') return 'used';
  if (row.status === 'cancelled') return 'cancelled';
  return row.status === 'expired' || Date.parse(row.expires_at) <= now ? 'expired' : 'usable';
}

export async function getMyRewardRedemptions(userId: string): Promise<{ data: RewardRedemption[]; error: Error | null }> {
  if (!supabase) {
    return { data: [], error: new Error('Supabase not configured') };
  }

  const { data, error } = await supabase
    .from('reward_redemptions')
    .select('id,reward_id,reward_name,reward_category,points_cost,redemption_code,status,issued_at,expires_at,fulfilled_at')
    .eq('user_id', userId)
    .order('issued_at', { ascending: false })
    .limit(20);

  if (error) {
    return { data: [], error: error as Error };
  }

  return { data: (data as RewardRedemption[]) || [], error: null };
}
