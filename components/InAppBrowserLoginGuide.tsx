import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, X } from 'lucide-react';
import { hasPendingRewardClaimInSearch, type InAppBrowserInfo } from '../src/lib/inAppBrowser';

interface InAppBrowserLoginGuideProps {
  browser: InAppBrowserInfo;
  externalUrl: string;
  variant: 'inline' | 'modal';
  onDismiss?: () => void;
  onTryAnyway: () => void;
}

export const InAppBrowserLoginGuide: React.FC<InAppBrowserLoginGuideProps> = ({
  browser,
  externalUrl,
  variant,
  onDismiss,
  onTryAnyway,
}) => {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (variant !== 'modal' || !onDismiss) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [variant, onDismiss]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(externalUrl);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
  };

  const isLine = browser.supportsLineExternalParam;
  const hasPendingClaim =
    typeof window !== 'undefined' &&
    hasPendingRewardClaimInSearch(
      (window as Window & { __PASSPORT_INITIAL_SEARCH__?: string }).__PASSPORT_INITIAL_SEARCH__ ||
        window.location.search,
    );

  const content = (
    <div className="text-left">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#5F6856]">
            Kiwimu Passport
          </p>
          <h2 id="inapp-login-title" className="mt-1 text-xl font-black leading-snug text-[#1F2F1F]">
            請改用 Safari 或 Chrome 登入
          </h2>
        </div>
        {variant === 'modal' && onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="關閉登入引導"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#5F6856] transition-colors hover:bg-[#1F2F1F]/5 hover:text-[#1F2F1F]"
          >
            <X size={20} aria-hidden="true" />
          </button>
        )}
      </div>

      <p className="mt-3 text-sm leading-7 text-[#5F6856]">
        你目前在 <strong className="text-[#1F2F1F]">{browser.name} 內建瀏覽器</strong>中，Google 安全機制會擋下這裡的登入視窗。換到手機原本的瀏覽器就能順利完成登入。
      </p>

      <ol className="mt-4 space-y-2 rounded-2xl border border-[#D8D7C4] bg-[#F5F0E8] px-4 py-3 text-sm leading-6 text-[#1F2F1F]">
        {isLine ? (
          <>
            <li>1. 點下方「用外部瀏覽器開啟」按鈕，直接跳到 Safari 或 Chrome。</li>
            <li>2. 若畫面沒有自動跳轉，請點右下角「⋯」選「使用預設瀏覽器開啟」。</li>
          </>
        ) : (
          <>
            <li>1. 點右上角「⋯」選單，選擇「在外部瀏覽器中開啟」。</li>
            <li>2. 或點下方「複製登入連結」，貼到 Safari／Chrome 網址列開啟。</li>
          </>
        )}
      </ol>

      {hasPendingClaim && (
        <p className="mt-3 rounded-xl border border-[#D7C678] bg-[#FAF6E4] px-3.5 py-2.5 text-xs leading-6 text-[#1F2F1F]">
          你目前正從地圖或活動連結前來領章；換到外部瀏覽器完成登入後，請再回地圖點一次領取，避免漏章。
        </p>
      )}

      <div className="mt-5 flex flex-col gap-2.5">
        {isLine && (
          <a
            href={externalUrl}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[#1F2F1F] bg-[#1F2F1F] px-5 py-3 text-sm font-bold text-[#F5F0E8] transition-colors hover:bg-[#304F2F]"
          >
            <ExternalLink size={16} aria-hidden="true" />
            用外部瀏覽器開啟
          </a>
        )}

        <button
          type="button"
          onClick={() => void handleCopy()}
          className={
            isLine
              ? 'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[#1F2F1F] bg-white px-5 py-3 text-sm font-bold text-[#1F2F1F] transition-colors hover:bg-[#F5F0E8]'
              : 'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[#1F2F1F] bg-[#1F2F1F] px-5 py-3 text-sm font-bold text-[#F5F0E8] transition-colors hover:bg-[#304F2F]'
          }
        >
          {copyStatus === 'copied' ? (
            <>
              <Check size={16} aria-hidden="true" />
              已複製登入連結
            </>
          ) : (
            <>
              <Copy size={16} aria-hidden="true" />
              複製登入連結
            </>
          )}
        </button>

        <p role="status" aria-live="polite" className="min-h-5 text-center text-xs font-medium text-[#5F6856]">
          {copyStatus === 'copied'
            ? '請開啟 Safari 或 Chrome，貼上網址後就能登入。'
            : copyStatus === 'failed'
              ? '無法自動複製，請直接點右上角「⋯」選擇在瀏覽器中開啟。'
              : ''}
        </p>

        <button
          type="button"
          onClick={onTryAnyway}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-full px-4 py-2 text-xs font-semibold text-[#5F6856] underline underline-offset-4 transition-colors hover:text-[#1F2F1F]"
        >
          仍要嘗試直接用 Google 登入
        </button>
      </div>
    </div>
  );

  if (variant === 'inline') {
    return content;
  }

  return (
    <div
      className="fixed inset-0 z-[220] flex items-center justify-center bg-[#1F2F1F]/60 px-4 py-6"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && onDismiss) {
          onDismiss();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="inapp-login-title"
        className="w-full max-w-sm rounded-[24px] border border-[#D8D7C4] bg-white p-6 shadow-[0_16px_32px_#10211530]"
      >
        {content}
      </div>
    </div>
  );
};
