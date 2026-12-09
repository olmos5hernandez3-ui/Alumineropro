import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary';
import './index.css';

declare global {
  interface Window {
    __alumineroHideLoader?: () => void;
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary isRoot title="Aluminero Pro encontró un error inesperado">
    <App />
  </ErrorBoundary>
);

if (typeof window !== 'undefined') {
  window.requestAnimationFrame(() => {
    window.__alumineroHideLoader?.();
  });
  window.setTimeout(() => {
    window.__alumineroHideLoader?.();
  }, 3000);
}
