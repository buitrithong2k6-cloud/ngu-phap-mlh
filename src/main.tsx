import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

try {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js').catch(() => {});
    });
  }
} catch {
  // Ignore
}

createRoot(document.getElementById('root')!).render(<App />);

