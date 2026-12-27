import React from 'react';
import { RewardCouponQr } from '../RewardCouponQr';
import { KiwimuDialog } from './KiwimuDialog';

interface KiwimuRewardSuccessDialogProps {
  rewardName: string;
  redemptionCode?: string;
  expiresAt?: string;
  balance?: number;
  onClose: () => void;
}

export const KiwimuRewardSuccessDialog: React.FC<KiwimuRewardSuccessDialogProps> = ({
  rewardName,
  redemptionCode,
  expiresAt,
  balance,
  onClose,
}) => (
  <KiwimuDialog labelledBy="reward-success-title" onClose={onClose}>
    <h2 id="reward-success-title">換到「{rewardName}」了</h2>
    {redemptionCode && (
      <div className="reward-code">
        <span>兌換券 QR Code</span>
        <RewardCouponQr code={redemptionCode} />
        <code>{redemptionCode}</code>
        {expiresAt && <small>{new Date(expiresAt).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric' })} 前使用</small>}
      </div>
    )}
    <p>到店結帳時出示 QR Code 或兌換碼給店員。關掉後，可以在「我的兌換券」找到它。</p>
    {typeof balance === 'number' && <p>剩下 {balance} 點。</p>}
    <div className="member-dialog-actions">
      <button type="button" className="member-button member-button-dark" onClick={onClose}>知道了</button>
    </div>
  </KiwimuDialog>
);
