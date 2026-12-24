import React from 'react';
import { Coins } from 'lucide-react';

/**
 * 兌換畫面的餘額狀態。
 * - ready：已讀到伺服器餘額（points 一定是 number，可為 0）
 * - guest：未登入，沒有伺服器餘額
 * - loading：登入狀態或餘額還在讀取
 * - error：讀不到伺服器餘額（不可當成 0 點讓人誤以為能兌換）
 */
export type RewardBalanceStatus = 'ready' | 'guest' | 'loading' | 'error';

interface KiwimuRewardBalanceCardProps {
  /** 伺服器端「可兌換點數」；非 ready 時為 null。 */
  points: number | null;
  status: RewardBalanceStatus;
  /** 本機遊戲積分（localStorage），僅供參考、不可兌換；0 或未提供時不顯示。 */
  gamePoints?: number;
  onLogin?: () => void;
  onRetry?: () => void;
}

export const KiwimuRewardBalanceCard: React.FC<KiwimuRewardBalanceCardProps> = ({
  points,
  status,
  gamePoints = 0,
  onLogin,
  onRetry,
}) => {
  const display = status === 'ready' && points !== null ? String(points) : status === 'loading' ? '…' : '—';

  return (
    <div className="reward-balance">
      <p className="reward-balance-label"><Coins size={18} aria-hidden="true" />可兌換點數</p>
      <p className="reward-balance-value" data-testid="redeemable-points">{display}</p>

      {status === 'error' ? (
        <div className="reward-balance-row">
          <span>暫時無法取得可兌換點數，請稍後再試。</span>
          {onRetry && <button type="button" className="member-button member-button-gold" onClick={onRetry}>重試</button>}
        </div>
      ) : (
        <p>每日簽到可累積可兌換點數：連續第 3 天 1 點、第 7 天 2 點，每 7 天重新開始。登入後的自取訂單，取貨完成後實付每滿 NT$100 累積 1 點；第一次把主站 V1 經典人格測驗的結果存進帳號，送 5 點。</p>
      )}

      {status === 'guest' && (
        <div className="reward-balance-row">
          <span>請先使用 Google 登入，才能查看並兌換福利。</span>
          {onLogin && <button type="button" className="member-button member-button-gold" onClick={onLogin}>Google 登入</button>}
        </div>
      )}

      {gamePoints > 0 && <p className="reward-balance-game">遊戲積分（不可兌換）：{gamePoints}</p>}
    </div>
  );
};
