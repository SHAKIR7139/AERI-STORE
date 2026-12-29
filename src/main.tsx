import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  !window.location.pathname.startsWith('/owner-portal') &&
  window.location.pathname !== '/admin.html'
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/store-sw.js', { scope: '/' })
      .catch((err) => {
        console.warn('Storefront service worker registration skipped:', err);
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
