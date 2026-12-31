import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {LanguageProvider} from './i18n/LanguageContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <App />
  </LanguageProvider>
);

if (
  typeof window !== 'undefined' &&
  !window.dukaanDesktop?.isDesktop &&
  'serviceWorker' in navigator
) {
  window.addEventListener('load', () => {
    const warmCache = (worker: ServiceWorker | null) => {
      if (!worker || !navigator.onLine) return;
      try {
        const resources = performance
          .getEntriesByType('resource')
          .map((entry) => entry.name)
          .filter((name) => {
            if (!name.startsWith(window.location.origin)) return false;
            const path = name.slice(window.location.origin.length);
            return !path.startsWith('/api/') && path !== '/sw.js';
          });
        const uniqueUrls = Array.from(new Set(resources));
        if (uniqueUrls.length > 0) {
          worker.postMessage({ type: 'CACHE_URLS', urls: uniqueUrls });
        }
      } catch {
        // Ignore performance API restrictions
      }
    };

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        if (reg.active) warmCache(reg.active);
        navigator.serviceWorker.ready
          .then((readyReg) => warmCache(readyReg.active))
          .catch(() => {});
      })
      .catch(() => {
        // Service worker registration optional in restricted preview contexts
      });
  });
}
