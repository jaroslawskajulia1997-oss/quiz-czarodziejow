// Wspólne narzędzia ekranów (używane przez app.js i multiScreens.js).
import { t, lang } from '../core/i18n.js';
import { esc } from './dom.js';
import { icons } from './art.js';
import { stopVoice } from './voice.js';

const root = () => document.getElementById('app');

export function render(html) {
  stopVoice();
  root().innerHTML = html;
  window.scrollTo(0, 0);
}

export function topBar({ title = '', back = null, right = '' } = {}) {
  const left = back
    ? `<button class="icon-btn" data-action="${back}" aria-label="${esc(t('common.back'))}">${icons.back}</button>`
    : '<span class="spacer"></span>';
  return `<header class="top">${left}<div class="title">${esc(title)}</div>${right || '<span class="spacer"></span>'}</header>`;
}

/** Ekran błędu. `err` (opcjonalny) – krótki kod techniczny na dole, do zgłoszenia problemu. */
export function showError(retry, err = null) {
  const code = err ? String(err.code || err.name || 'error') + (err.message ? ': ' + err.message : '') : '';
  render(`<div class="error"><p>${esc(t('app.loadError'))}</p>
    <button class="btn" data-action="${retry}">${esc(t('app.retry'))}</button>
    ${code ? `<p class="muted small err-code">${esc(code.slice(0, 160))}</p>` : ''}</div>`);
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

/** Lista wyboru kategorii: Wszystkie, tematy, książki. counts: { kategoria: liczba } (opcjonalnie). */
export function categorySelect(id, current, counts = null) {
  if (!categories) return '';
  const opt = (value, label) => {
    const n = counts ? counts[value] : null;
    const disabled = counts && !n ? ' disabled' : '';
    return `<option value="${esc(value)}"${value === current ? ' selected' : ''}${disabled}>${esc(label)}${n != null ? ` (${n})` : ''}</option>`;
  };
  const topics = Object.entries(categories.topics).map(([k, v]) => opt(k, v[lang()]));
  const books = Object.entries(categories.books).map(([k, v]) => opt('book' + k, v[lang()]));
  return `<select id="${esc(id)}" class="select">
    ${opt('all', t('category.all'))}
    <optgroup label="${esc(t('category.topics'))}">${topics.join('')}</optgroup>
    <optgroup label="${esc(t('category.books'))}">${books.join('')}</optgroup>
  </select>`;
}

export const ALL_CATEGORY_KEYS = () => categories
  ? ['all', ...Object.keys(categories.topics), ...Object.keys(categories.books).map((k) => 'book' + k)]
  : ['all'];

/** Panel z podpowiedzią Hermiony. */
export function hintPanel(hint, note) {
  return `<div class="panel hint"><h3>${esc(t('hint.title'))}</h3><p>${esc(hint)}</p><p class="muted small" style="margin-top:6px">${esc(note)}</p></div>`;
}

/** Czytelna nazwa kategorii ('all', temat albo 'book1'…'book7'). */
export function categoryName(key) {
  if (!key || key === 'all') return t('category.all');
  if (!categories) return key;
  if (key.startsWith('book')) return categories.books[key.slice(4)]?.[lang()] || key;
  return categories.topics[key]?.[lang()] || key;
}
