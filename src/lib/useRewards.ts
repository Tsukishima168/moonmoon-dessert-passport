import { useCallback, useEffect, useRef, useState } from 'react';
import { REDEEMABLE_ITEMS } from '../../constants';
import type { RedeemableItem } from '../../types';
import { getActiveRewardIds, getMyRewardRedemptions, type RewardRedemption } from '../api/rewards';

/**
 * 兌換開不開放由資料庫決定（reward_items.is_active），前端不寫死日期：
 * 沒有啟用的品項就維持「尚未開放」；已經拿到的兌換券不受影響，一直看得到。
 */
export function useRewards(userId: string | null) {
  const [items, setItems] = useState<RedeemableItem[]>([]);
  const [owned, setOwned] = useState<{ owner: string; coupons: RewardRedemption[] | null } | null>(null);
  const version = useRef(0);

  const reload = useCallback(async () => {
    const request = ++version.current;
    const [active, coupons] = await Promise.all([
      getActiveRewardIds(),
      userId ? getMyRewardRedemptions(userId) : null,
    ]);
    if (request !== version.current) return;
    // 讀不到就維持原本畫面，不要把已開放的清單閃掉
    if (active) setItems(REDEEMABLE_ITEMS.filter((item) => active.includes(item.id)));
    setOwned(userId && coupons ? { owner: userId, coupons: coupons.error ? null : coupons.data } : null);
  }, [userId]);

  useEffect(() => {
    void reload();
    return () => { version.current++; };
  }, [reload]);

  return {
    items,
    open: items.length > 0,
    /** undefined = 未登入或讀取中，null = 讀不到 */
    coupons: owned && owned.owner === userId ? owned.coupons : undefined,
    reload,
  };
}
