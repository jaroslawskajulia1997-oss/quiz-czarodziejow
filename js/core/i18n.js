// Teksty interfejsu w PL / EN. Same teksty leżą w data/ui/<język>.json.

let strings = {};
let current = 'pl';

export async function loadLanguage(lang) {
  const res = await fetch(`data/ui/${lang}.json`);
  if (!res.ok) throw new Error('Nie udało się wczytać tekstów: ' + lang);
  strings = await res.json();
  current = lang;
  document.documentElement.lang = lang;
}

export function lang() {
  return current;
}

/** t('menu.solo') albo t('game.progress', { n: 3, total: 10 }) */
export function t(key, vars = {}) {
  const value = key.split('.').reduce((o, k) => (o && o[k] !== undefined ? o[k] : undefined), strings);
  if (typeof value !== 'string') return key;
  return value.replace(/\{(\w+)\}/g, (_, name) => (vars[name] !== undefined ? vars[name] : ''));
}

/** Liczba punktów w formacie języka (np. 2,5 w PL). */
export function formatPoints(n) {
  return new Intl.NumberFormat(current === 'pl' ? 'pl-PL' : 'en-GB', { maximumFractionDigits: 1 }).format(n);
}
