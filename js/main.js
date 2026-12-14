// Punkt wejścia aplikacji.
import { start } from './ui/app.js';

start();

// PWA: service worker działa tylko przy własnym hostingu (w podglądzie Claude jest blokowany).
if ('serviceWorker' in navigator) {
  try {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch { /* brak wsparcia – aplikacja działa normalnie */ }
}
