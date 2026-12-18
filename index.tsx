import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import App from './App';
import PassportPage from './src/pages/PassportPage';
import JoinPage from './src/pages/JoinPage';
import RedeemPage from './src/pages/RedeemPage';
import GuidePage from './src/pages/GuidePage';
import KiwimuUniverseRail, { readSupabaseLoginStatus } from './components/KiwimuUniverseRail';
import { trackEvent } from './analytics';
import { supabase } from './src/lib/supabase';
import './styles/kiwimu-universe.css';

const Island = React.lazy(() => import('./src/guide/annan/Island'))
const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

import { LiffProvider } from './src/contexts/LiffContext';
import { SupabaseAuthProvider } from './src/contexts/SupabaseAuthContext';

// Read-only login probe for the shared rail (null client => 'unknown'); no auth side effects.
const getRailLoginStatus = () => readSupabaseLoginStatus(supabase);

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <SupabaseAuthProvider>
      <LiffProvider>
        <BrowserRouter>
          <KiwimuUniverseRail currentSite="passport" onTrack={trackEvent} getLoginStatus={getRailLoginStatus} />
          <Routes>
            <Route path="/passport/:id" element={<PassportPage />} />
            <Route path="/join/:passportId" element={<JoinPage />} />
            <Route path="/redeem" element={<RedeemPage />} />
            <Route path="/guide/island" element={<React.Suspense fallback={<p>走進月島…</p>}><Island /></React.Suspense>} />
            <Route path="/guide" element={<GuidePage />} />
            <Route path="/guide/:slug" element={<GuidePage />} />
            <Route path="*" element={<App />} />
          </Routes>
        </BrowserRouter>
      </LiffProvider>
    </SupabaseAuthProvider>
  </React.StrictMode>
);
