import { createRoot } from 'react-dom/client';
import { AdminApp } from './admin/AdminApp.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/owner-portal/sw.js', { scope: '/owner-portal' })
      .catch(() =>
        navigator.serviceWorker.register('/owner-portal/sw.js', { scope: '/owner-portal/' })
      )
      .catch((err) => {
        console.warn('Owner App service worker registration skipped:', err);
      });
  });
}

createRoot(document.getElementById('admin-root')!).render(
  <ErrorBoundary>
    <AdminApp />
  </ErrorBoundary>
);
