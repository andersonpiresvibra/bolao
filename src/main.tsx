import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { PWAUpdateBanner } from './components/PWAUpdateBanner.tsx';
import { initPWAUpdater } from './utils/pwaUpdater.ts';
import './index.css';

initPWAUpdater();

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <PWAUpdateBanner />
  </>
);
