import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import App from './App';
import KiwimuUniverseRail, { readSupabaseLoginStatus } from './components/KiwimuUniverseRail';
import { trackEvent, trackEntranceSource, trackUtmLanding } from './analytics';
import { syncAttributionFromUrl } from './src/lib/attribution';
import { supabase } from './src/lib/supabase';
import './styles/kiwimu-universe.css';

// 非首頁路由（護照專頁、邀請頁、店員核銷頁、導覽頁）全部懶載入，避免一般客人進首頁時下載用不到的頁面。
const PassportPage = React.lazy(() => import('./src/pages/PassportPage'));
const JoinPage = React.lazy(() => import('./src/pages/JoinPage'));
const RedeemPage = React.lazy(() => import('./src/pages/RedeemPage'));
const GuidePage = React.lazy(() => import('./src/pages/GuidePage'));
const Island = React.lazy(() => import('./src/guide/annan/Island'));
const RouteFallback = <p className="ku-passport-route-shell flex items-center justify-center bg-brand-cream text-sm font-bold text-brand-black/65">載入中…</p>;
const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

import { LiffProvider } from './src/contexts/LiffContext';
import { SupabaseAuthProvider } from './src/contexts/SupabaseAuthContext';

// Read-only login probe for the shared rail (null client => 'unknown'); no auth side effects.
const getRailLoginStatus = () => readSupabaseLoginStatus(supabase);

// Capture the original landing once per document, before the router mounts.
// Only a plain door QR can change routes. Explicit tabs, callbacks and claims take precedence.
const entrySearch = window.__PASSPORT_INITIAL_SEARCH__ ?? window.location.search;
const entry = new URLSearchParams(entrySearch);
const source = entry.get('utm_source');
const isQr = entry.get('utm_medium') === 'qr';
const qrLocations = new Set(['door', 'counter', 'table', 'poster', 'store_a', 'secret1', 'secret2', 'pickup']);
if (isQr && source === 'door' && location.pathname === '/' && !location.hash &&
    Array.from(entry.keys()).every(key => key.startsWith('utm_'))) {
  history.replaceState(history.state, '', '/guide/island');
}
syncAttributionFromUrl(entrySearch);
trackUtmLanding(entrySearch);
if (isQr && source && qrLocations.has(source)) {
  trackEntranceSource(source, 'qr', entry.get('utm_campaign') || undefined);
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <SupabaseAuthProvider>
      <LiffProvider>
        <BrowserRouter>
          <KiwimuUniverseRail currentSite="passport" onTrack={trackEvent} getLoginStatus={getRailLoginStatus} />
          <Routes>
            <Route path="/passport/:id" element={<React.Suspense fallback={RouteFallback}><PassportPage /></React.Suspense>} />
            <Route path="/join/:passportId" element={<React.Suspense fallback={RouteFallback}><JoinPage /></React.Suspense>} />
            <Route path="/redeem" element={<React.Suspense fallback={RouteFallback}><RedeemPage /></React.Suspense>} />
            <Route path="/guide/island" element={<React.Suspense fallback={<p>走進月島…</p>}><Island /></React.Suspense>} />
            <Route path="/guide" element={<React.Suspense fallback={RouteFallback}><GuidePage /></React.Suspense>} />
            <Route path="/guide/:slug" element={<React.Suspense fallback={RouteFallback}><GuidePage /></React.Suspense>} />
            <Route path="*" element={<App />} />
          </Routes>
        </BrowserRouter>
      </LiffProvider>
    </SupabaseAuthProvider>
  </React.StrictMode>
);
