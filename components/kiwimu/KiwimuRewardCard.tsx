import React from 'react';
import {
  CakeSlice,
  CupSoda,
  Gift,
  type LucideIcon,
} from 'lucide-react';
import { RedeemableItem } from '../../types';
import type { RewardBalanceStatus } from './KiwimuRewardBalanceCard';

interface KiwimuRewardCardProps {
  reward: RedeemableItem;
  /** 伺服器端可兌換點數；status 非 ready 時為 null。 */
  userPoints: number | null;
  status: RewardBalanceStatus;
  /** 本月已達兌換上限 */
  limitReached?: boolean;
  onRedeem: (reward: RedeemableItem) => void;
}

const REWARD_ICON_MAP: Record<string, LucideIcon> = {
  drink_hundred: CupSoda,
  pudding_classic: CakeSlice,
  crepe_slice: CakeSlice,
};

export const KiwimuRewardCard: React.FC<KiwimuRewardCardProps> = ({
  reward,
  userPoints,
  status,
  limitReached = false,
  onRedeem,
}) => {
  const isGuest = status === 'guest';
  const hasPoints = status === 'ready' && userPoints !== null && userPoints >= reward.pointsCost;
  // 訪客可以點「登入後兌換」；讀取中／讀取失敗時不得讓人兌換
  const isClickable = (hasPoints && !limitReached) || isGuest;
  const buttonLabel = isGuest
    ? '登入後兌換'
    : status === 'loading'
      ? '讀取點數中…'
      : status === 'error'
        ? '暫時無法兌換'
        : !hasPoints
          ? `還需 ${reward.pointsCost - (userPoints ?? 0)} 點`
          : limitReached
            ? '本月已換滿'
            : '立即兌換';
  const RewardIcon = REWARD_ICON_MAP[reward.id] ?? Gift;

  return (
    <article className="reward-card">
      <span className="member-icon"><RewardIcon size={24} aria-hidden="true" /></span>
      <div className="reward-card-copy">
        <h3>{reward.name}</h3>
        <p>{reward.description}</p>
      </div>
      <strong className="reward-card-cost">{reward.pointsCost} 點</strong>
      <button type="button" className="member-button member-button-dark" onClick={() => onRedeem(reward)} disabled={!isClickable}>
        {buttonLabel}
      </button>
    </article>
  );
};
