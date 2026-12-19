// Panel „Zaproponuj pytanie” oraz lista propozycji z eksportem (do analizy przez autorkę).
// Propozycje NIE trafiają do gry – zapisują się na osobnej liście w bazie.

import { t, lang } from '../core/i18n.js';
import * as repo from '../core/repository.js';
import * as bank from '../core/questionBank.js';
import { esc, $ } from './dom.js';
import { render, topBar, loading, formatDate, categorySelect, categoryName } from './common.js';
import { voiceControl } from './voice.js';

let app = null;
const draft = { level: 'medium', lang: null };

export function init(appApi) {
  app = appApi;
}

function seg(action, value, current, label) {
  return `<button type="button" class="btn" data-action="${action}" data-v="${value}" aria-pressed="${current === value}">${esc(label)}</button>`;
}

function readForm() {
  return {
    question: $('#p-q')?.value || '',
    answer: $('#p-a')?.value || '',
    category: $('#p-cat')?.value || 'all',
    source: $('#p-src')?.value || '',
  };
}

export function showPropose(keep = null) {
  if (!draft.lang) draft.lang = lang();
  const v = keep || { question: '', answer: '', category: 'all', source: '' };
  render(`
    ${topBar({ title: t('proposals.title'), back: 'menu' })}
    <p class="muted small" style="margin-bottom:16px">${esc(t('proposals.intro'))}</p>
    <div class="stack">
      <label class="field">${esc(t('proposals.question'))}
        <textarea id="p-q" maxlength="500" placeholder="${esc(t('proposals.questionPh'))}">${esc(v.question)}</textarea>
      </label>
      ${voiceControl('p-q')}
      <label class="field">${esc(t('proposals.answer'))}
        <textarea id="p-a" maxlength="500" style="min-height:80px" placeholder="${esc(t('proposals.answerPh'))}">${esc(v.answer)}</textarea>
      </label>
      ${voiceControl('p-a')}
      <div class="field"><b>${esc(t('proposals.level'))}</b></div>
      <div class="seg three">${bank.LEVELS.map((lv) => seg('p-level', lv, draft.level, t('level.' + lv))).join('')}</div>
      <label class="field">${esc(t('proposals.category'))}
        ${categorySelect('p-cat', v.category)}
      </label>
      <label class="field">${esc(t('proposals.source'))}
        <input type="text" id="p-src" maxlength="300" placeholder="${esc(t('proposals.sourcePh'))}" value="${esc(v.source)}">
      </label>
      <div class="field"><b>${esc(t('proposals.lang'))}</b></div>
      <div class="seg">${seg('p-lang', 'pl', draft.lang, 'Polski')}${seg('p-lang', 'en', draft.lang, 'English')}</div>
      <p class="form-error" id="p-error" role="alert"></p>
      <button class="btn primary" data-action="p-send">${esc(t('proposals.send'))}</button>
    </div>`);
}

async function send() {
  const f = readForm();
  const err = $('#p-error');
  if (f.question.trim().length < 5) { err.textContent = t('proposals.errQuestion'); return; }
  if (!f.answer.trim()) { err.textContent = t('proposals.errAnswer'); return; }
  const btn = $('[data-action=p-send]');
  btn.disabled = true;
  btn.textContent = t('profile.saving');
  try {
    const me = app.getProfile();
    await repo.addProposal({ ...f, level: draft.level, lang: draft.lang, nick: me.nick, house: me.house });
    render(`
      ${topBar({ title: t('proposals.title'), back: 'menu' })}
      <div class="score-hero"><p class="grade">${esc(t('proposals.thanks'))}</p><p class="muted" style="margin-top:8px">${esc(t('proposals.thanksNote'))}</p></div>
      <div class="stack">
        <button class="btn primary" data-action="propose">${esc(t('proposals.another'))}</button>
        <button class="btn ghost" data-action="menu">${esc(t('summary.menu'))}</button>
      </div>`);
  } catch (e) {
    console.error(e);
    btn.disabled = false;
    btn.textContent = t('proposals.send');
    err.textContent = t('proposals.errSave');
  }
}

// ---------- lista propozycji z eksportem ----------

let listCache = [];

const COLUMNS = ['createdAt', 'nick', 'house', 'lang', 'level', 'category', 'question', 'answer', 'source'];

function toCsv(rows) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return '\ufeff' + [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(','))].join('\r\n');
}

function download(name, text, type) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  } catch (e) {
    console.error(e);
  }
}

async function copy(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = t('online.copied');
  } catch {
    btn.textContent = t('proposals.copyFailed');
  }
}

export async function showProposals() {
  loading();
  try {
    listCache = await repo.listProposals();
  } catch (e) {
    console.error(e);
    render(`${topBar({ title: t('proposals.listTitle'), back: 'settings' })}<p class="notice">${esc(t('app.loadError'))}</p>`);
    return;
  }
  const stamp = new Date().toISOString().slice(0, 10);
  const cards = listCache.map((p) => `
    <li class="panel proposal">
      <p class="muted small">${esc(t('level.' + p.level))} · ${esc(p.lang.toUpperCase())} · ${esc(categoryName(p.category))} · ${esc(p.nick)} · ${esc(formatDate(p.createdAt))}</p>
      <p class="pq">${esc(p.question)}</p>
      <p><b>${esc(t('proposals.answer'))}:</b> ${esc(p.answer)}</p>
      ${p.source ? `<p class="muted small"><b>${esc(t('result.source'))}:</b> ${esc(p.source)}</p>` : ''}
    </li>`).join('');
  render(`
    ${topBar({ title: t('proposals.listTitle'), back: 'settings' })}
    <p class="muted small" style="margin-bottom:12px">${esc(t('proposals.listNote', { n: listCache.length }))}</p>
    ${listCache.length ? `
    <div class="export-row">
      <button class="btn" data-action="p-csv" data-name="propozycje-${stamp}.csv">${esc(t('proposals.downloadCsv'))}</button>
      <button class="btn" data-action="p-json" data-name="propozycje-${stamp}.json">${esc(t('proposals.downloadJson'))}</button>
      <button class="btn ghost" data-action="p-copy">${esc(t('proposals.copyCsv'))}</button>
    </div>
    <ul class="plain stack" style="margin-top:14px">${cards}</ul>` : `<p class="empty">${esc(t('proposals.empty'))}</p>`}`);
}

export const actions = {
  'propose': () => showPropose(),
  'proposals': () => showProposals(),
  'p-level': (el) => { const f = readForm(); draft.level = el.dataset.v; showPropose(f); },
  'p-lang': (el) => { const f = readForm(); draft.lang = el.dataset.v; showPropose(f); },
  'p-send': () => send(),
  'p-csv': (el) => download(el.dataset.name, toCsv(listCache), 'text/csv;charset=utf-8'),
  'p-json': (el) => download(el.dataset.name, JSON.stringify(listCache, null, 2), 'application/json'),
  'p-copy': (el) => copy(toCsv(listCache).replace(/^\ufeff/, ''), el),
};
