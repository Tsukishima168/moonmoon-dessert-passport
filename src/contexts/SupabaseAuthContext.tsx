/**
 * Passport — Supabase Auth Context（跨網域 cookie）
 *
 * 與 LiffContext 並行運作：
 * - LIFF 僅供 LINE profile / 分享功能使用，不作為登入入口
 * - Auth 登入一律走 Google OAuth
 * - Cookie domain = .kiwimu.com → 與 Booking / MBTI / Gacha / Moon Map 共享 session
 */

import React, { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { User } from '@supabase/supabase-js';
import { forgetVisitedSites, setDeviceId } from '../../passportUtils';
import { supabase } from '../lib/supabase';
import { switchAccount } from '../lib/accountStorage';
import { startStampSync, syncStamps } from '../lib/stampSync';
import {
  buildOAuthRedirectUrl,
  clearRedirectState,
  clearPendingRedirectTo,
  ensureRedirectTo,
  getAndClearPendingRedirectTo,
  getAndClearRedirectTo,
  getPendingRedirectTo,
  saveRedirectTo,
} from '../lib/authStorage';
import {
  releaseSameOriginServiceWorkersForOAuth,
  removeOAuthCallbackParamsFromCurrentUrl,
} from '../lib/oauthSafety';
import {
  getIncomingSsoMode,
  notifySsoBrokerComplete,
  removeSsoBrokerParams,
  saveSsoBrokerMode,
} from '../lib/ssoBroker';
import { trackAuthConversion } from '../../analytics';
import { decideAuthConversion } from '../lib/authConversionGuard';
import { registerPendingDelivery, runAfterPendingDelivery } from '../lib/deliveryGate';
import {
  buildExternalBrowserLoginUrl,
  detectInAppBrowser,
  type InAppBrowserInfo,
} from '../lib/inAppBrowser';

// ── Context ───────────────────────────────────────────────────────────────────

interface SupabaseAuthContextType {
  user: User | null;
  loading: boolean;
  error: string | null;
  inAppBrowser: InAppBrowserInfo | null;
  inAppLoginUrl: string | null;
  signInWithGoogle: (returnTo?: string, options?: { force?: boolean }) => Promise<void>;
  dismissInAppLoginPrompt: () => void;
  signOut: () => Promise<void>;
  clearError: () => void;
}

const SupabaseAuthContext = createContext<SupabaseAuthContextType | undefined>(undefined);

export const SupabaseAuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inAppBrowser] = useState<InAppBrowserInfo | null>(() =>
    typeof navigator !== 'undefined' ? detectInAppBrowser(navigator.userAgent) : null,
  );
  const [inAppLoginUrl, setInAppLoginUrl] = useState<string | null>(null);

  useEffect(() => {
    // 跨站 SSO：若 URL 帶有 ?redirect_to=，存到 sessionStorage 再清除 URL
    const params = new URLSearchParams(window.location.search);
    let alive = true;
    let authChanged = false;
    let currentId: string | null = null;
    let oauthReturn = params.has('code') && !params.has('liffClientId') && !params.has('liffRedirectUri');
    const incomingRedirect = params.get('redirect_to');
    const incomingSsoMode = getIncomingSsoMode(params);
    saveSsoBrokerMode(incomingSsoMode);

    if (incomingRedirect) {
      saveRedirectTo(incomingRedirect);
      params.delete('redirect_to');
    } else {
      clearPendingRedirectTo();
    }

    if (incomingSsoMode) {
      removeSsoBrokerParams(params);
    }

    if (incomingRedirect || incomingSsoMode) {
      const newSearch = params.toString();
      const nextUrl = `${window.location.pathname}${newSearch ? `?${newSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }

    const authFlowError =
      params.get('error_description') ||
      params.get('error');
    if (authFlowError) {
      // 只傳顧客文案：原始 error／error_description 只留在本站 console，不跨站 postMessage 給來源站。
      const authFlowCustomerMessage = params.get('error') === 'access_denied'
        ? '這次登入已取消。要查看會員資料，請重新使用 Google 登入。'
        : '登入未完成，請重新使用 Google 登入；若持續發生，請聯繫月島協助。';
      // 先記錄再分流，popup broker 分支也要留 log。
      console.error('[SupabaseAuth] OAuth callback failed:', authFlowError);
      if (notifySsoBrokerComplete(getPendingRedirectTo(), 'error', authFlowCustomerMessage)) {
        return;
      }
      setError(authFlowCustomerMessage);
      removeOAuthCallbackParamsFromCurrentUrl();
    }

    const client = supabase;
    if (!client) {
      switchAccount(null);
      setLoading(false);
      return;
    }

    const handleSignedInUser = (currentUser: User | null) => {
      setUser(currentUser);
      setLoading(false);

      if (!currentUser) {
        return;
      }

      removeOAuthCallbackParamsFromCurrentUrl();

      const pendingRedirect = getAndClearPendingRedirectTo();
      if (pendingRedirect) {
        if (notifySsoBrokerComplete(pendingRedirect)) {
          return;
        }
        // 導頁前先等 sign_up／login 事件送完（最久 1500ms），見 src/lib/deliveryGate.ts。
        runAfterPendingDelivery(() => {
          window.location.href = pendingRedirect;
        });
        return;
      }

      const redirectTo = getAndClearRedirectTo();
      if (redirectTo) {
        if (notifySsoBrokerComplete(redirectTo)) {
          return;
        }
        runAfterPendingDelivery(() => {
          window.location.href = redirectTo;
        });
        return;
      }

      if (window.location.pathname === '/auth/callback') {
        window.history.replaceState({}, '', '/');
      }
    };

    const receive = (currentUser: User | null) => {
      if (!alive) return;
      if (!currentUser) {
        currentId = null;
        switchAccount(null);
        handleSignedInUser(null);
        return;
      }
      if (currentId === currentUser.id) {
        setUser(currentUser);
        return;
      }
      currentId = currentUser.id;
      switchAccount(currentUser.id);
      // 不能在 Supabase 的登入回呼裡直接呼叫 supabase，會互相等待
      setTimeout(() => { if (alive) void syncStamps(); }, 0);
      const freshLogin = oauthReturn;
      oauthReturn = false;
      const type = freshLogin ? 'login_success' : 'session_restored';
      const id = currentUser.id;
      // Release Supabase's callback lock before RPCs. The popup waits at most 1.5s.
      registerPendingDelivery(new Promise<void>(resolve => setTimeout(resolve, 0)).then(async () => {
        if (!alive || currentId !== id) return;
        const record = (name: string) => client.rpc('insert_user_event', {
          p_event_type: name, p_site: 'passport', p_metadata: { source: type },
        });
        const writes = await Promise.all([record(type), record('site_visited'),
          client.rpc('update_last_seen', { p_site: 'passport' })]);
        if (writes.some(r => r.error)) console.warn('[Passport] activity unavailable');
      }));
      // SSO conversion (passport = 5-site identity provider): fire the GA4
      // sign_up/login event only on a real sign-in (not INITIAL_SESSION /
      // TOKEN_REFRESHED), and before handleSignedInUser may redirect away.
      if (freshLogin) {
        const createdAt = Date.parse(currentUser.created_at ?? '');
        const lastSignInAt = currentUser.last_sign_in_at
          ? Date.parse(currentUser.last_sign_in_at)
          : createdAt;
        // 同一帳號 sign_up 只記一次、login 30 分鐘內只記一次（見 authConversionGuard.ts）
        const conversion = decideAuthConversion({ userId: id, createdAt, lastSignInAt });
        if (conversion) {
          const isNewUser = conversion === 'sign_up';
          trackAuthConversion(isNewUser, getPendingRedirectTo() ?? undefined);
        }
      }

      handleSignedInUser(currentUser);

      if (currentUser) {
        setDeviceId(currentUser.id);
        setError(null);
      }
    };

    // 初始取得 session
    client.auth.getSession().then(({ data: { session }, error: sessionError }) => {
      if (!alive) return;
      // Supabase 一定先送 INITIAL_SESSION 才輪到這裡，所以只有「套用登入者」可以略過；
      // 錯誤提示和網址清理每次都要做。
      if (sessionError && !currentId) {
        console.error('[SupabaseAuth] Session check failed:', sessionError);
        setError('無法確認登入狀態，請確認網路後重新整理；若仍無法登入，請再使用 Google 登入。');
      }
      if (!authChanged) receive(session?.user ?? null);
      // 即使 PKCE exchange 默默失敗（無 session、無 error param），URL 仍可能殘留 ?code/state。
      // helper 內部會檢查 hasOAuthCallbackSignal，沒東西清就 no-op，呼叫無副作用。
      removeOAuthCallbackParamsFromCurrentUrl();
    });

    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (!alive) return;
      authChanged = true;
      if (event === 'SIGNED_OUT') {
        oauthReturn = false;
        // 開頁時舊登入已失效也會送 SIGNED_OUT。這時客人正要重新登入，返回網址要留著，
        // 只有本頁登入中的人登出才清掉。
        if (currentId) clearRedirectState();
        // 清除會回寫雲端的本機快取，避免共用手機換人登入後，把前一位會員的資料寫進下一位的帳號。
        // 印章與遊戲積分依帳號分開存（src/lib/accountStorage.ts），換人看不到；登入過期也會走到這裡，
        // 所以只清其中的足跡；同步流水（moonmoon_points_*）要留著，否則登出就能重置每日上限。
        const keysToClear = [
          'moonmoon_device_id',
          'moonmoon_profile_center_mvp',
          'user_mbti_result',
          'user_mbti_variant',
        ];
        try {
          // 先整理護照再刪裝置編號：舊資料要靠它認出是誰的
          forgetVisitedSites();
          for (const key of keysToClear) localStorage.removeItem(key);
        } catch { /* Storage disabled */ }
        // 順手清掉歷史主站曾寫入的明文 Email Cookie
        try {
          document.cookie = 'kiwimu_email=; domain=.kiwimu.com; path=/; max-age=0; SameSite=Lax; Secure';
        } catch { /* ignore */ }
      }
      receive(session?.user ?? null);
    });

    const stopStampSync = startStampSync();
    return () => { alive = false; subscription.unsubscribe(); stopStampSync(); };
  }, []);

  const signInWithGoogle = async (returnTo?: string, options?: { force?: boolean }) => {
    setError(null);
    const resolvedReturnTo =
      typeof returnTo === 'string'
        ? returnTo
        : getPendingRedirectTo() ?? window.location.href;

    // App 內建瀏覽器（Threads／IG／FB／LINE）會被 Google OAuth 擋 403 disallowed_useragent：
    // 預設先顯示改用 Safari／Chrome 開啟的引導（保留合法跨站 redirect_to），並留 force 逃生門。
    // 放於 !client 檢查之前，引導不依賴 Supabase 設定且可在本機無 .env 預覽驗證。
    if (inAppBrowser && !options?.force) {
      setInAppLoginUrl(
        buildExternalBrowserLoginUrl(window.location.href, resolvedReturnTo, {
          forLine: inAppBrowser.supportsLineExternalParam,
        }),
      );
      return;
    }
    setInAppLoginUrl(null);

    const client = supabase;
    if (!client) {
      console.error('[SupabaseAuth] Google sign-in unavailable: missing client configuration.');
      setError('Google 登入暫時無法使用，請稍後再試；若持續發生，請聯繫月島協助。');
      return;
    }

    ensureRedirectTo(resolvedReturnTo);
    await releaseSameOriginServiceWorkersForOAuth();

    const { error: signInError } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: buildOAuthRedirectUrl(resolvedReturnTo),
        queryParams: {
          prompt: 'select_account',
        },
      },
    });

    if (signInError) {
      clearRedirectState();
      console.error('[SupabaseAuth] Google sign-in failed:', signInError);
      setError('無法開啟 Google 登入，請稍後再試；若持續發生，請聯繫月島協助。');
    }
  };

  const handleSignOut = async () => {
    const client = supabase;
    if (!client) return;
    setError(null);
    try {
      const { error: signOutError } = await client.auth.signOut();
      if (signOutError) throw signOutError;
      setUser(null);
    } catch {
      setError('登出尚未完成，請確認網路後再試一次。');
    }
  };

  return (
    <SupabaseAuthContext.Provider
      value={{
        user,
        loading,
        error,
        inAppBrowser,
        inAppLoginUrl,
        signInWithGoogle,
        dismissInAppLoginPrompt: () => setInAppLoginUrl(null),
        signOut: handleSignOut,
        clearError: () => setError(null),
      }}
    >
      {children}
    </SupabaseAuthContext.Provider>
  );
};

export const useSupabaseAuth = () => {
  const context = useContext(SupabaseAuthContext);
  if (context === undefined) {
    throw new Error('useSupabaseAuth must be used within a SupabaseAuthProvider');
  }
  return context;
};
