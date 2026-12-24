import React from 'react';
import { KiwimuDialog } from './KiwimuDialog';

interface KiwimuRewardConfirmDialogProps {
  rewardName: string;
  pointsCost: number;
  isSubmitting?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const KiwimuRewardConfirmDialog: React.FC<KiwimuRewardConfirmDialogProps> = ({
  rewardName,
  pointsCost,
  isSubmitting = false,
  onConfirm,
  onCancel,
}) => (
  <KiwimuDialog labelledBy="reward-confirm-title" onClose={onCancel}>
    <h2 id="reward-confirm-title">兌換「{rewardName}」？</h2>
    <p>會扣 <strong>{pointsCost} 點</strong>，換一張 30 天內有效的兌換券。兌換後不能取消，逾期點數不退回。</p>
    <div className="member-dialog-actions">
      <button type="button" className="member-button" onClick={onCancel} disabled={isSubmitting}>先不要</button>
      <button type="button" className="member-button member-button-dark" onClick={onConfirm} disabled={isSubmitting}>
        {isSubmitting ? '兌換中…' : '確認兌換'}
      </button>
    </div>
  </KiwimuDialog>
);
