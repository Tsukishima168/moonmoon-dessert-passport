import React from 'react';
import { RewardCouponQr } from './RewardCouponQr';
import { couponState, type RewardRedemption } from '../src/api/rewards';

const date = (iso: string) => new Date(iso).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei', year: 'numeric', month: 'numeric', day: 'numeric' });

/** 我的兌換券：關掉兌換成功的畫面後，仍找得到兌換碼。 */
export const RewardCouponList: React.FC<{ coupons: RewardRedemption[] | null | undefined }> = ({ coupons }) => (
  <div className="reward-coupons">
    <h3>我的兌換券</h3>
    {coupons === undefined ? <p>讀取中…</p>
      : coupons === null ? <p>暫時讀不到兌換券，請稍後重新整理。</p>
      : coupons.length === 0 ? <p>還沒有兌換券。</p>
      : <ul>{coupons.map((row) => {
          const state = couponState(row);
          return (
            <li key={row.id} className={state === 'usable' ? 'is-usable' : ''}>
              <div>
                <strong>{row.reward_name}</strong>
                <span>{state === 'usable' ? `${date(row.expires_at)} 前使用`
                  : state === 'used' ? `${row.fulfilled_at ? `${date(row.fulfilled_at)} ` : ''}已使用`
                  : state === 'expired' ? `${date(row.expires_at)} 已過期` : '已取消'}</span>
              </div>
              {state === 'usable' && <><RewardCouponQr code={row.redemption_code} /><code>{row.redemption_code}</code><small>結帳時出示 QR Code 或下方兌換碼給店員。</small></>}
            </li>
          );
        })}</ul>}
  </div>
);
