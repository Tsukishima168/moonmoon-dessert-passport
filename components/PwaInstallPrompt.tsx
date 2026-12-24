import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Plus, RefreshCw, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

type InstallMode = 'native' | 'ios' | 'desktopSafari';

const DISMISS_KEY = 'kiwimu_passport_pwa_install_dismissed_at';
const DISMISS_COOLDOWN_MS = 1000 * 60 * 60 * 24 * 7;
const VISITED_KEY = 'kiwimu_passport_visited';
const FIRST_VISIT_SESSION_KEY = 'kiwimu_passport_first_visit';

const safeStorage = {
  get(key: string) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage failures in private browsing modes.
    }
  },
  remove(key: string) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage failures in private browsing modes.
    }
  },
};

const isStandaloneDisplay = () => {
  if (typeof window === 'undefined') {
    return false;
  }

  const navigatorWithStandalone = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || navigatorWithStandalone.standalone === true;
};

const getInstallEnvironment = () => {
  if (typeof window === 'undefined') {
    return { isIos: false, isDesktopSafari: false };
  }

  const userAgent = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(userAgent) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const isSafari = /Safari/i.test(userAgent) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR/i.test(userAgent);

  return {
    isIos,
    isDesktopSafari: !isIos && isSafari,
  };
};

const wasRecentlyDismissed = () => {
  if (typeof window === 'undefined') {
    return true;
  }

  const dismissedAt = Number(safeStorage.get(DISMISS_KEY) || 0);
  return dismissedAt > 0 && Date.now() - dismissedAt < DISMISS_COOLDOWN_MS;
};

/**
 * 之前來過嗎？第一次來還沒看到內容，先不要請人加到主畫面（已登入的會員例外，見下方顯示條件）。
 * 同一個分頁裡重新整理或登入跳轉回來，仍算第一次（用 sessionStorage 記著）。
 * 讀不到儲存空間（無痕模式）時當作第一次。
 */
const checkReturningVisitor = () => {
  if (typeof window === 'undefined') {
    return false;
  }

  try {
    if (window.localStorage.getItem(VISITED_KEY)) {
      return window.sessionStorage.getItem(FIRST_VISIT_SESSION_KEY) === null;
    }
    window.sessionStorage.setItem(FIRST_VISIT_SESSION_KEY, '1');
    window.localStorage.setItem(VISITED_KEY, '1');
  } catch {
    // 無痕模式可能不給寫入，下次仍當第一次。
  }
  return false;
};

const PwaInstallPrompt: React.FC<{ isLoggedIn: boolean }> = ({ isLoggedIn }) => {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    onRegisterError(error) {
      console.error('Passport service worker registration failed:', error);
    },
  });

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installMode, setInstallMode] = useState<InstallMode | null>(null);
  const [isInstallVisible, setIsInstallVisible] = useState(false);
  const [isStandalone, setIsStandalone] = useState(isStandaloneDisplay);
  const [isReturningVisitor, setIsReturningVisitor] = useState(false);
  const [isOffline, setIsOffline] = useState(() => (
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  ));
  const [showOfflineReady, setShowOfflineReady] = useState(false);
  const [offlineReadyLeaving, setOfflineReadyLeaving] = useState(false);

  useEffect(() => {
    setIsReturningVisitor(checkReturningVisitor());
  }, []);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();

      if (isStandaloneDisplay() || wasRecentlyDismissed()) {
        return;
      }

      setInstallPrompt(event as BeforeInstallPromptEvent);
      setInstallMode('native');
      setIsInstallVisible(true);
    };

    const handleAppInstalled = () => {
      setIsStandalone(true);
      setIsInstallVisible(false);
      setInstallPrompt(null);
      safeStorage.remove(DISMISS_KEY);
    };

    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const manualInstallTimer = window.setTimeout(() => {
      if (isStandaloneDisplay() || wasRecentlyDismissed()) {
        return;
      }

      const environment = getInstallEnvironment();
      if (environment.isIos) {
        setInstallMode('ios');
        setIsInstallVisible(true);
      } else if (environment.isDesktopSafari) {
        setInstallMode('desktopSafari');
        setIsInstallVisible(true);
      }
    }, 1600);

    return () => {
      window.clearTimeout(manualInstallTimer);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!offlineReady) {
      return;
    }

    setShowOfflineReady(true);
    setOfflineReadyLeaving(false);
    // The hint is informational only: fade it out over the last 600ms of its 4.2s life.
    // With reduced motion it simply disappears at the end instead of fading.
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fadeTimer = prefersReducedMotion
      ? undefined
      : window.setTimeout(() => setOfflineReadyLeaving(true), 3600);
    const timer = window.setTimeout(() => {
      setShowOfflineReady(false);
      setOfflineReadyLeaving(false);
      setOfflineReady(false);
    }, 4200);

    return () => {
      window.clearTimeout(timer);
      if (fadeTimer !== undefined) {
        window.clearTimeout(fadeTimer);
      }
    };
  }, [offlineReady, setOfflineReady]);

  const dismissInstallPrompt = () => {
    safeStorage.set(DISMISS_KEY, String(Date.now()));
    setIsInstallVisible(false);
  };

  const installApp = async () => {
    if (!installPrompt) {
      return;
    }

    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setIsInstallVisible(false);
      setInstallPrompt(null);
    }
  };

  if (isOffline) {
    return (
      <div className="fixed inset-x-0 bottom-0 z-80 flex justify-center px-4 pointer-events-none" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
        <div className="pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-full border border-[#D8D7C4] bg-brand-black px-4 py-3 text-white shadow-[0_8px_28px_#1F2F1F26]" role="status" aria-live="polite">
          <WifiOff className="h-4 w-4 shrink-0 text-brand-gold" />
          <p className="flex-1 text-xs font-black uppercase tracking-[0.16em]">離線模式</p>
        </div>
      </div>
    );
  }

  if (needRefresh) {
    return (
      <div className="fixed inset-x-0 bottom-0 z-80 flex justify-center px-4 pointer-events-none" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
        <div className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-[24px] border border-[#D8D7C4] bg-white p-2 pl-4 shadow-[0_8px_28px_#1F2F1F26] backdrop-blur-md" role="status" aria-live="polite">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-brand-black bg-brand-gold">
            <RefreshCw className="h-5 w-5 text-brand-black" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-black text-brand-black">Passport 有新版本</p>
            <p className="truncate text-[11px] font-bold text-brand-black/45">更新後繼續使用會員中心</p>
          </div>
          <button
            type="button"
            onClick={() => void updateServiceWorker(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-brand-black bg-brand-black px-4 text-xs font-black uppercase tracking-[0.12em] text-white transition-transform hover:-translate-y-0.5"
          >
            <RefreshCw className="h-3.5 w-3.5 text-brand-gold" />
            更新
          </button>
          <button
            type="button"
            onClick={() => setNeedRefresh(false)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand-black/45 transition-colors hover:bg-brand-gray hover:text-brand-black"
            aria-label="稍後更新"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  if (showOfflineReady) {
    return (
      <div className="fixed inset-x-0 bottom-0 z-80 flex justify-center px-4 pointer-events-none" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)' }}>
        <div className={`pointer-events-none flex w-fit max-w-full items-center gap-2 rounded-full border border-[#D8D7C4] bg-white px-4 py-2 text-brand-black shadow-[0_8px_28px_#1F2F1F26] transition-opacity duration-500 ease-out ${offlineReadyLeaving ? 'opacity-0' : 'opacity-100'}`} role="status" aria-live="polite">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <p className="flex-1 text-xs font-black uppercase tracking-[0.16em]">已可離線開啟</p>
        </div>
      </div>
    );
  }

  if (!isInstallVisible || !installMode || isStandalone || !(isReturningVisitor || isLoggedIn)) {
    return null;
  }

  const isNativeInstall = installMode === 'native';
  const title = isNativeInstall
    ? '安裝 Passport'
    : installMode === 'ios'
      ? '加入 iPhone 主畫面'
      : '加入 Mac Dock';
  const caption = isNativeInstall
    ? '網頁與手機都可獨立開啟'
    : installMode === 'ios'
      ? '點分享，再選加入主畫面'
      : 'Safari 分享選單可加入 Dock';

  // 小螢幕（寬 359 以下或高 620 以下）改放在頁面最下方，不浮在畫面上，才不會蓋住 Google 登入按鈕。
  return (
    <div className="fixed max-[359px]:static [@media(max-height:620px)]:static inset-x-0 bottom-0 z-80 flex justify-center px-4 pointer-events-none" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
      <div className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-[24px] border border-[#D8D7C4] bg-white p-2 pl-4 shadow-[0_8px_28px_#1F2F1F26] backdrop-blur-md">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-brand-black bg-brand-gold">
          {isNativeInstall ? (
            <Smartphone className="h-5 w-5 text-brand-black" />
          ) : (
            <Share className="h-5 w-5 text-brand-black" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-black text-brand-black">{title}</p>
          <p className="text-xs font-bold text-brand-black/75">{caption}</p>
        </div>
        {isNativeInstall ? (
          <button
            type="button"
            onClick={() => void installApp()}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-brand-black bg-brand-black px-4 text-xs font-black uppercase tracking-[0.12em] text-white transition-transform hover:-translate-y-0.5"
          >
            <Download className="h-3.5 w-3.5 text-brand-gold" />
            安裝
          </button>
        ) : (
          <div className="hidden h-10 items-center gap-1.5 rounded-full border border-brand-black/10 bg-brand-gray px-3 text-[11px] font-black text-brand-black sm:inline-flex">
            <Plus className="h-3.5 w-3.5" />
            主畫面
          </div>
        )}
        <button
          type="button"
          onClick={dismissInstallPrompt}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand-black/45 transition-colors hover:bg-brand-gray hover:text-brand-black"
          aria-label="關閉安裝提示"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

export default PwaInstallPrompt;
