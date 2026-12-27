import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { parseRewardQr, rewardQrPayload } from '../src/lib/rewardQr';

export function RewardCouponQr({ code }: { code: string }) {
  // Preserve manual display for any older voucher with a different code format.
  if (!parseRewardQr(code)) return null;
  return (
    <div className="reward-coupon-qr">
      <QRCodeSVG value={rewardQrPayload(code)} size={200} marginSize={4} level="M"
        bgColor="#ffffff" fgColor="#182419" title="店員掃描用兌換券 QR Code" />
    </div>
  );
}
