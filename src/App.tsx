import { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Shell } from './components/Shell';
import { SiteAnalytics } from './components/SiteAnalytics';
import { DataGate } from './lib/data';
import Home from './pages/Home';

const PersonPage = lazy(() => import('./pages/Person'));
const Predictions = lazy(() => import('./pages/Predictions'));
const How = lazy(() => import('./pages/How'));
const NotFound = lazy(() => import('./pages/NotFound'));

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => { if (!hash) window.scrollTo({ top: 0, behavior: 'instant' }); }, [pathname, hash]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ScrollToTop />
      <Shell>
        <DataGate>
          <Suspense fallback={null}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/person/:id" element={<PersonPage />} />
              <Route path="/predictions" element={<Predictions />} />
              <Route path="/how" element={<How />} />
              <Route path="/about" element={<Navigate to="/how" replace />} />
              <Route path="/sipp/:id" element={<Navigate to="/" replace />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </DataGate>
      </Shell>
      <SiteAnalytics />
    </BrowserRouter>
  );
}
