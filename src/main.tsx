import {createRoot} from 'react-dom/client';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import '@fontsource/noto-naskh-arabic/400.css';
import '@fontsource/noto-naskh-arabic/500.css';
import '@fontsource/noto-naskh-arabic/600.css';
import '@fontsource/noto-naskh-arabic/700.css';
import App from './App.tsx';
import {LanguageProvider} from './i18n/LanguageContext';
import {ThemeProvider} from './theme/ThemeContext';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <ThemeProvider>
      <App />
    </ThemeProvider>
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
