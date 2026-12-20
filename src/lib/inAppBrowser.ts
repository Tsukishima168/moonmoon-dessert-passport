/**
 * App 內建瀏覽器偵測與外開登入網址組裝（純函式、零 DOM／React 依賴）。
 *
 * 背景：Threads／Instagram／Facebook／LINE 的 App 內建瀏覽器（WebView）會被 Google OAuth
 * 以 `403 disallowed_useragent` 封鎖。偵測到時先引導客人改用 Safari／Chrome 開啟，
 * 並保留已驗證的跨站 `redirect_to`（不含敏感參數），避免換瀏覽器後遺失回跳目標。
 */

export type InAppBrowserId = 'line' | 'threads' | 'instagram' | 'facebook' | 'webview';

export interface InAppBrowserInfo {
  id: InAppBrowserId;
  name: string;
  /** LINE 內建瀏覽器支援 `?openExternalBrowser=1` 一鍵呼叫外部瀏覽器 */
  supportsLineExternalParam: boolean;
}

const SENSITIVE_OR_TRANSIENT_PARAMS = new Set([
  'code',
  'state',
  'error',
  'error_description',
  'email',
  'claim',
  'claim_code',
  'reward',
  'sso_mode',
  'sso_return',
  'amount',
  'device_id',
  'ts',
  'action',
  'openExternalBrowser',
]);

const PASSPORT_SELF_HOSTS = new Set([
  'passport.kiwimu.com',
  'moonmoon-dessert-passport.vercel.app',
]);

function isAllowedKiwimuRedirect(candidate: string): string | null {
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'kiwimu.com' && !host.endsWith('.kiwimu.com')) return null;
    if (PASSPORT_SELF_HOSTS.has(host)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * 依 User-Agent 判斷是否處於會被 Google OAuth 封鎖的 App 內建瀏覽器。
 * 一般 Safari、Chrome、Firefox、Edge、PWA 皆回傳 null。
 */
export function detectInAppBrowser(userAgent: string | null | undefined): InAppBrowserInfo | null {
  if (typeof userAgent !== 'string' || !userAgent.trim()) return null;

  if (/\bLine\//i.test(userAgent)) {
    return { id: 'line', name: 'LINE', supportsLineExternalParam: true };
  }
  if (/\bBarcelona\b|\bThreads\b/i.test(userAgent)) {
    return { id: 'threads', name: 'Threads', supportsLineExternalParam: false };
  }
  if (/\bInstagram\b/i.test(userAgent)) {
    return { id: 'instagram', name: 'Instagram', supportsLineExternalParam: false };
  }
  if (/\bFBAN\b|\bFBAV\b|\bFB_IAB\b/i.test(userAgent)) {
    return { id: 'facebook', name: 'Facebook', supportsLineExternalParam: false };
  }
  if (/;\s*wv\)/i.test(userAgent)) {
    return { id: 'webview', name: 'App', supportsLineExternalParam: false };
  }

  return null;
}

/** 偵測原始進站查詢參數是否帶有需登入後才可領取的印章／彩蛋兌換碼。 */
export function hasPendingRewardClaimInSearch(search: string | null | undefined): boolean {
  if (typeof search !== 'string' || !search.trim()) return false;
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  return Boolean(params.get('claim_code') || params.get('claim') || params.get('reward'));
}

/**
 * 產生給「外開到 Safari／Chrome」或「複製連結」使用的安全登入網址：
 * - 移除 OAuth callback、個資、兌換碼等敏感／一次性參數與 `#hash`；
 * - 若有合法的跨站 `redirect_to`（僅限 `https://*.kiwimu.com` 且非 passport 本站），補回 query，
 *   讓客人換到外部瀏覽器完成登入後，仍會自動回到原本的測驗報告或商城頁；
 * - LINE 內建瀏覽器另外加上 `openExternalBrowser=1` 觸發跳出系統瀏覽器。
 */
export function buildExternalBrowserLoginUrl(
  currentHref: string,
  pendingRedirectTo?: string | null,
  options?: { forLine?: boolean },
): string {
  try {
    const parsed = new URL(currentHref);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return 'https://passport.kiwimu.com/';
    }

    parsed.hash = '';
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (SENSITIVE_OR_TRANSIENT_PARAMS.has(key)) {
        parsed.searchParams.delete(key);
      }
    }

    const safeRedirect =
      typeof pendingRedirectTo === 'string' && pendingRedirectTo
        ? isAllowedKiwimuRedirect(pendingRedirectTo)
        : null;
    if (safeRedirect) {
      parsed.searchParams.set('redirect_to', safeRedirect);
    } else {
      parsed.searchParams.delete('redirect_to');
    }

    if (options?.forLine) {
      parsed.searchParams.set('openExternalBrowser', '1');
    }

    return parsed.toString();
  } catch {
    return 'https://passport.kiwimu.com/';
  }
}
