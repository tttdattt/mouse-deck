import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { OverlayWindowRoot } from './components/OverlayWindowRoot';
import { I18nProvider } from './i18n';
import './index.css';

const isOverlayMode =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('overlay') === '1';

if (isOverlayMode && typeof document !== 'undefined') {
  document.documentElement.classList.add('overlay-mode');
  document.body.classList.add('overlay-mode');
}

createRoot(document.getElementById('root')!).render(
  <I18nProvider>
    {isOverlayMode ? <OverlayWindowRoot /> : <App />}
  </I18nProvider>
);

