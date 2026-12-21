import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Tier 1 Google Maps Platform quota & auth-failure listener (registered before render)
const dispatchGmpQuotaExceeded = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

(window as Window & { gm_authFailure?: () => void }).gm_authFailure = () => {
  dispatchGmpQuotaExceeded();
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    dispatchGmpQuotaExceeded();
  }
};

createRoot(document.getElementById('root')!).render(<App />);
