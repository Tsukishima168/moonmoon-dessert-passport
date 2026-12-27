const PREFIX = 'KIWIMU:REWARD:';
const CODE = /^[A-F0-9]{12}$/;

/** The QR carries only the coupon code, never a URL or member details. */
export function rewardQrPayload(code: string): string {
  return PREFIX + code.trim().toUpperCase();
}

export function parseRewardQr(value: string): string | null {
  const normalized = value.trim().toUpperCase();
  const code = normalized.startsWith(PREFIX) ? normalized.slice(PREFIX.length) : normalized;
  return CODE.test(code) ? code : null;
}
