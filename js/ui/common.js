// Wspólne narzędzia ekranów (używane przez app.js i multiScreens.js).
import { t, lang } from '../core/i18n.js';
import { esc } from './dom.js';
import { icons } from './art.js';

const root = () => document.getElementById('app');

export function render(html) {
  root().innerHTML = html;
  window.scrollTo(0, 0);
}

export function topBar({ title = '', back = null, right = '' } = {}) {
  const left = back
    ? `<button class="icon-btn" data-action="${back}" aria-label="${esc(t('common.back'))}">${icons.back}</button>`
    : '<span class="spacer"></span>';
  return `<header class="top">${left}<div class="title">${esc(title)}</div>${right || '<span class="spacer"></span>'}</header>`;
}

export function showError(retry) {
  render(`<div class="error"><p>${esc(t('app.loadError'))}</p>
    <button class="btn" data-action="${retry}">${esc(t('app.retry'))}</button></div>`);
}

export function loading(text) {
  render(`<div class="loading">${esc(text || t('app.loading'))}</div>`);
}

export function formatDate(iso) {
  try {
    return new Intl.DateTimeFormat(lang() === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch {
    return '';
  }
}

let categories = null;
export function setCategories(c) { categories = c; }

export function categoryLabel(q) {
  if (!categories) return '';
  const topic = categories.topics[q.category]?.[lang()] || '';
  const book = q.book ? categories.books[String(q.book)]?.[lang()] : '';
  return [book, topic].filter(Boolean).join(' · ');
}
