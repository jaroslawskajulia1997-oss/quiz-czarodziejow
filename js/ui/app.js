// Warstwa wyglądu: ekrany aplikacji. Cała logika gry i zapis danych są w js/core/.
// Każdy ekran to funkcja show…(), która rysuje HTML w #app.
// Kliknięcia obsługuje jeden nasłuchiwacz: przyciski mają atrybut data-action.

import { loadLanguage, t, lang, formatPoints } from '../core/i18n.js';
import * as profiles from '../core/profile.js';
import * as bank from '../core/questionBank.js';
import * as solo from '../core/soloGame.js';
import * as repo from '../core/repository.js';
import { initBackend, getBackend } from '../core/backend.js';
import { LEVEL_POINTS, maxPoints } from '../core/scoring.js';
import { esc, $, $$ } from './dom.js';
import { crest, castle, hourglass, icons } from './art.js';
import { render, topBar, showError, loading, formatDate, categoryLabel, setCategories, categorySelect, ALL_CATEGORY_KEYS, hintPanel } from './common.js';
import { voiceControl, toggleVoice } from './voice.js';
import * as proposalsUi from './proposalScreens.js';
import * as multiUi from './multiScreens.js';

const root = document.getElementById('app');

const state = {
  profile: null,
  categories: null,
  game: null,
  question: null,   // bieżące pytanie (zlokalizowane)
  answer: '',
  grade: null,      // { verdict, found, points, max }
  proposal: null,   // automatyczna ocena – w solo nie można jej podwyższyć
  saveFailed: false,
  settingsReturn: false,
  nickWarned: '',   // nick, dla którego pokazano już ostrzeżenie „zajęty”
  board: 'easy',    // wybrana zakładka rankingu
  category: 'all',  // wybrana kategoria pytań (solo)
  players: null,    // gracze wczytani na ekran rankingu
};

// ---------- narzędzia ----------

function applyHouse() {
  document.body.dataset.house = state.profile ? state.profile.house : '';
}

// ---------- start ----------

proposalsUi.init({ getProfile: () => state.profile });

multiUi.init({
  getProfile: () => state.profile,
  showMenu: () => showMenu(),
  showRankings: () => showRankings(),
});

export async function start() {
  try {
    const savedLang = await profiles.getLanguage();
    await loadLanguage(savedLang || 'pl');
    loading(savedLang ? t('app.connecting') : 'Łączenie… / Connecting…');
    await initBackend();
    if (!savedLang) return showLanguage();
    document.title = t('app.name');
    state.categories = await bank.loadCategories();
    setCategories(state.categories);
    state.profile = await profiles.getProfile();
    applyHouse();
    if (!state.profile) return showProfile();
    showMenu();
  } catch (e) {
    console.error(e);
    showError('restart');
  }
}

// ---------- wybór języka ----------

function showLanguage() {
  render(`
    <div class="hero">
      ${castle()}
      <h1>Wybierz język<br><span class="muted" style="font-size:.7em">Choose language</span></h1>
    </div>
    <div class="stack">
      <button class="btn lang-btn" data-action="set-lang" data-lang="pl">Polski<small>Nazwy z przekładu Andrzeja Polkowskiego</small></button>
      <button class="btn lang-btn" data-action="set-lang" data-lang="en">English<small>Original English names</small></button>
    </div>`);
}

async function setLang(code) {
  await profiles.setLanguage(code);
  await loadLanguage(code);
  document.title = t('app.name');
  if (!state.categories) { state.categories = await bank.loadCategories(); setCategories(state.categories); }
  if (state.settingsReturn) return showSettings();
  state.profile = await profiles.getProfile();
  applyHouse();
  state.profile ? showMenu() : showProfile();
}

// ---------- profil: nick + dom ----------

function showProfile() {
  const p = state.profile || { nick: '', house: '' };
  const houses = profiles.HOUSES.map((h) => `
    <button type="button" class="house-card c-${h}" data-action="pick-house" data-house="${h}" aria-pressed="${p.house === h}">
      ${crest(h)}<span>${esc(t('houses.' + h))}</span><small>${esc(t('houseTraits.' + h))}</small>
    </button>`).join('');

  render(`
    ${topBar({ title: t('profile.title'), back: state.settingsReturn ? 'settings' : null })}
    ${state.settingsReturn ? '' : `<div class="hero" style="padding-top:0">${castle()}<h1>${esc(t('app.name'))}</h1><p>${esc(t('app.tagline'))}</p></div>`}
    <form id="profile-form" class="stack" novalidate>
      <label class="field">${esc(t('profile.nickLabel'))}
        <input type="text" id="nick" maxlength="20" autocomplete="nickname" placeholder="${esc(t('profile.nickPlaceholder'))}" value="${esc(p.nick)}">
        <span class="help">${esc(t('profile.nickHelp'))}</span>
      </label>
      <div class="field"><b>${esc(t('profile.houseLabel'))}</b></div>
      <div class="houses" role="group" aria-label="${esc(t('profile.houseLabel'))}">${houses}</div>
      <p class="form-error" id="form-error" role="alert"></p>
      <button class="btn primary" type="submit">${esc(t('profile.save'))}</button>
    </form>`);

  $('#profile-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const btn = $('#profile-form button[type=submit]');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = t('profile.saving');
    saveProfileForm()
      .catch((e) => { console.error(e); showError('restart'); })
      .finally(() => {
        const b = $('#profile-form button[type=submit]');
        if (b) { b.disabled = false; b.textContent = t('profile.save'); }
      });
  });
}

async function saveProfileForm() {
  const nick = profiles.cleanNick($('#nick').value);
  const picked = $('.house-card[aria-pressed=true]');
  const err = $('#form-error');
  if (nick.length < 2) { err.textContent = t('profile.errNick'); return; }
  if (!picked) { err.textContent = t('profile.errHouse'); return; }
  const house = picked.dataset.house;

  // Ostrzeżenie, gdy ktoś inny używa już tego nicku (wspólne rankingi).
  const mine = state.profile && profiles.nickKey(state.profile.nick) === profiles.nickKey(nick);
  if (!mine && state.nickWarned !== profiles.nickKey(nick)) {
    let existing = null;
    try { existing = await repo.getPlayer(nick); } catch { /* brak połączenia – pomijamy */ }
    if (existing) {
      state.nickWarned = profiles.nickKey(nick);
      err.textContent = t('profile.nickTaken', { nick: existing.nick, house: t('houses.' + existing.house) });
      return;
    }
  }

  state.profile = await profiles.saveProfile({ nick, house });
  applyHouse();
  try { await repo.ensurePlayer(state.profile.nick, house); } catch (e) { console.warn(e); }
  state.settingsReturn ? showSettings() : showMenu();
}

function pickHouse(btn) {
  $$('.house-card').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
  $('#form-error').textContent = '';
}

// ---------- menu ----------

function storageNotice() {
  const be = getBackend();
  if (be.error && be.error.code === 'permission-denied') return `<p class="notice">${esc(t('menu.dbRules'))}</p>`;
  if (be.error) return `<p class="notice">${esc(t('menu.dbError', { code: be.error.code }))}</p>`;
  if (be.kind === 'local') return `<p class="notice">${esc(t('menu.localMode'))}</p>`;
  if (be.canWrite === false) return `<p class="notice">${esc(t('menu.readOnly'))}</p>`;
  return '';
}

function showMenu() {
  multiUi.leave(); // zamyka obserwowanie pokoju online, jeśli było otwarte
  state.settingsReturn = false;
  state.game = null;
  const p = state.profile;
  const soon = (key, stage) => `
    <button class="btn soon" disabled><span>${esc(t(key))}</span><small>${esc(t('menu.soon', { n: stage }))}</small></button>`;
  render(`
    ${topBar({ title: t('app.name'), right: `<button class="icon-btn" data-action="settings" aria-label="${esc(t('menu.settings'))}">${icons.gear}</button>` })}
    <div class="player">${crest(p.house)}
      <div><h2>${esc(t('menu.hello', { nick: p.nick }))}</h2><p class="muted small">${esc(t('houses.' + p.house))} · ${esc(t('houseTraits.' + p.house))}</p></div>
    </div>
    ${storageNotice()}
    <div class="stack">
      <button class="btn primary menu-main" data-action="levels">${esc(t('menu.solo'))}<small>${esc(t('menu.soloDesc'))}</small></button>
      <div id="unfinished-slot"></div>
      <div class="pair">
        <button class="btn tile" data-action="rankings"><span>${esc(t('menu.rankings'))}</span><small>${esc(t('menu.rankingsDesc'))}</small></button>
        <button class="btn tile" data-action="cup"><span>${esc(t('menu.houseCup'))}</span><small>${esc(t('menu.houseCupDesc'))}</small></button>
      </div>
      <button class="btn tile wide" data-action="multi"><span>${esc(t('menu.multi'))}</span><small>${esc(t('menu.multiDesc'))}</small></button>
      <button class="btn tile wide" data-action="propose"><span>${esc(t('menu.propose'))}</span><small>${esc(t('menu.proposeDesc'))}</small></button>
    </div>
    <p class="footer-note">${esc(t('app.version'))}</p>`);

  // Liczba niedokończonych gier doczytuje się w tle.
  repo.listUnfinished(p.nick).then((games) => {
    const slot = $('#unfinished-slot');
    if (!slot || !games.length) return;
    slot.innerHTML = `<button class="btn resume" data-action="unfinished">${esc(t('menu.unfinished', { n: games.length }))}</button>`;
  }).catch((e) => console.warn(e));
}

// ---------- wybór poziomu ----------

async function showLevels() {
  const counts = {};
  try {
    for (const lv of bank.LEVELS) {
      counts[lv] = {};
      for (const c of ALL_CATEGORY_KEYS()) counts[lv][c] = await bank.countInCategory(lv, c);
    }
  } catch (e) {
    console.error(e);
    return showError('levels');
  }
  // liczby w liście kategorii: suma ze wszystkich poziomów
  const totals = Object.fromEntries(ALL_CATEGORY_KEYS().map((c) => [c, bank.LEVELS.reduce((s, lv) => s + counts[lv][c], 0)]));
  if (!totals[state.category]) state.category = 'all';
  const btn = (lv) => {
    const n = counts[lv][state.category];
    return `
    <button class="btn level-btn" data-action="start" data-level="${lv}" ${n ? '' : 'disabled'}>
      <span class="row"><b>${esc(t('level.' + lv))}</b><span class="pts">${esc(t('level.pts', { n: LEVEL_POINTS[lv] }))}</span></span>
      <small>${esc(t('level.' + lv + 'Desc'))}</small>
      <small>${esc(t(state.category === 'all' ? 'level.count' : 'level.countCat', { n }))}${n && n < 10 ? ' · ' + esc(t('level.short', { n })) : ''}</small>
    </button>`;
  };
  render(`
    ${topBar({ title: t('level.title'), back: 'menu' })}
    <label class="field" style="margin-bottom:16px">${esc(t('category.label'))}
      ${categorySelect('category', state.category, totals)}
    </label>
    <div class="stack">${bank.LEVELS.map(btn).join('')}</div>`);
  $('#category').addEventListener('change', (ev) => { state.category = ev.target.value; showLevels(); });
}

// ---------- rozgrywka ----------

async function startGame(level) {
  loading();
  try {
    state.saveFailed = false;
    state.game = await solo.createSoloGame({ nick: state.profile.nick, house: state.profile.house, level, category: state.category });
    await showQuestion();
  } catch (e) {
    console.error(e);
    showError('levels');
  }
}

async function resumeGame(id) {
  loading();
  try {
    const g = await repo.loadGame(id);
    if (!g || g.status !== 'active') return showUnfinished();
    if (g.mode === 'multi' && g.transport === 'online') return multiUi.openRoom(g.id);
    if (g.mode === 'multi') return multiUi.resume(g);
    state.game = g;
    state.saveFailed = false;
    await showQuestion();
  } catch (e) {
    console.error(e);
    showError('unfinished');
  }
}

async function showQuestion() {
  const g = state.game;
  const raw = await bank.findQuestion(g.level, solo.currentQuestionId(g));
  const q = bank.localize(raw, lang());
  state.question = q;
  state.answer = '';
  state.grade = null;
  const n = g.index + 1, total = g.questionIds.length;

  render(`
    <div class="hud">
      <span class="progress">${esc(t('game.progress', { n, total }))}</span>
      <span class="chip house">${esc(t('game.score', { score: formatPoints(g.score) }))}</span>
      <button class="btn ghost small-btn" data-action="pause">${esc(t('game.pause'))}</button>
    </div>
    <div class="bar"><i style="width:${((n - 1) / total) * 100}%"></i></div>
    <article class="parchment">
      <div class="meta"><span>${esc(t('level.' + q.level))}</span><span>${esc(categoryLabel(q))}</span><span>${esc(t('game.maxPts', { n: formatPoints(maxPoints(q)) }))}</span></div>
      <p class="q">${esc(q.question)}</p>
      ${q.type === 'multi' ? `<p class="note">${esc(t('game.multi'))}</p>` : ''}
    </article>
    <div id="hint-slot">${solo.hintActive(g) ? hintPanel(q.hint, t('hint.half')) : ''}</div>
    <label class="field">${esc(t('game.answerLabel'))}
      <textarea id="answer" placeholder="${esc(t('game.placeholder'))}" autocomplete="off" autocapitalize="sentences" spellcheck="false"></textarea>
    </label>
    ${voiceControl('answer')}
    ${solo.hintAvailable(g) && q.hint ? `<button class="btn hint-btn" data-action="hint">${esc(t('hint.button'))}<small>${esc(t('hint.soloNote'))}</small></button>` : ''}
    <div class="actions">
      <button class="btn ghost" data-action="dont-know">${esc(t('game.dontKnow'))}</button>
      <button class="btn primary" data-action="check">${esc(t('game.check'))}</button>
    </div>
    <p class="muted small" style="margin-top:14px;text-align:center">${esc(t('game.pauseNote'))}</p>`);

  $('#answer').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) checkAnswer($('#answer').value);
  });
}

function checkAnswer(text) {
  state.answer = String(text || '').trim();
  state.grade = solo.proposeGrade(state.question, state.answer, solo.hintActive(state.game));
  state.proposal = state.grade; // automatyczna ocena = górna granica w trybie solo
  showResult();
}

function showResult() {
  const q = state.question;
  const g = state.grade;
  const last = state.game.index + 1 >= state.game.questionIds.length;

  const gradeBlock = q.type === 'multi'
    ? `<div class="panel model">
         <h3>${esc(t('result.model'))}</h3>
         <p class="small muted">${esc(t('result.itemsNote'))}</p>
         <ul class="items">${q.items.map((it, i) => `
           <li><label class="${g.found[i] ? '' : 'locked'}"><input type="checkbox" data-action="toggle-item" data-i="${i}" ${g.found[i] ? 'checked' : 'disabled'}> <span>${esc(it.label)}</span></label></li>`).join('')}
         </ul>
         <div class="points-line"><span class="muted">${esc(t('result.of', { max: formatPoints(g.max) }))}</span><span class="p" id="pts">${esc(t('result.points', { p: formatPoints(g.points) }))}</span></div>
       </div>`
    : `<div class="panel model">
         <h3>${esc(t('result.model'))}</h3>
         <p class="big">${esc(q.answer)}</p>
       </div>
       <div class="panel">
         <h3>${esc(t('result.grade'))}</h3>
         <p class="small muted">${esc(t('result.autoNote'))}</p>
         <div class="verdict" role="group">
           ${['correct', 'partial', 'wrong'].map((v) => `<button data-action="set-verdict" data-v="${v}" aria-pressed="${g.verdict === v}" ${solo.verdictAllowed(state.proposal, v) ? '' : 'disabled'}>${esc(t('result.' + v))}</button>`).join('')}
         </div>
         <div class="points-line"><span class="muted">${esc(t('result.of', { max: formatPoints(g.max) }))}</span><span class="p" id="pts">${esc(t('result.points', { p: formatPoints(g.points) }))}</span></div>
       </div>`;

  render(`
    <div class="hud">
      <span class="progress">${esc(t('game.progress', { n: state.game.index + 1, total: state.game.questionIds.length }))}</span>
      <span class="chip house">${esc(t('game.score', { score: formatPoints(state.game.score) }))}</span>
    </div>
    <div class="parchment" style="padding:16px 18px"><p class="q" style="font-size:19px">${esc(q.question)}</p></div>
    <div class="panel answer">
      <h3>${esc(t('result.yourAnswer'))}</h3>
      <p>${state.answer ? esc(state.answer) : `<span class="muted">${esc(t('result.noAnswer'))}</span>`}</p>
    </div>
    ${g.hintUsed ? `<p class="notice">${esc(t('hint.usedNote'))}</p>` : ''}
    ${gradeBlock}
    <div class="panel">
      <h3>${esc(t('result.explanation'))}</h3>
      <p>${esc(q.explanation)}</p>
      <p class="source" style="margin-top:12px"><b>${esc(t('result.source'))}:</b> ${esc(q.source)}</p>
    </div>
    <button class="btn primary" data-action="next">${esc(t(last ? 'result.finish' : 'result.next'))}</button>`);
}

function updatePoints() {
  $('#pts').textContent = t('result.points', { p: formatPoints(state.grade.points) });
}

function setVerdict(v) {
  state.grade = solo.gradeFromVerdict(state.question, v, state.proposal.hintUsed, state.proposal);
  $$('.verdict button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === state.grade.verdict)));
  updatePoints();
}

function toggleItem() {
  const found = $$('.items input').map((i) => i.checked);
  state.grade = solo.gradeFromFound(state.question, found, state.proposal.hintUsed, state.proposal);
  updatePoints();
}

async function nextQuestion() {
  const btn = $('[data-action=next]');
  if (btn) btn.disabled = true; // bez podwójnego zapisu przy szybkim stuknięciu
  const { saved } = await solo.commitAnswer(state.game, state.question, state.answer, state.grade);
  if (!saved) state.saveFailed = true;
  if (solo.isFinished(state.game)) return showSummary();
  showQuestion();
}

async function showSummary() {
  const g = state.game;
  const max = solo.maxScore(g);
  const ratio = max ? g.score / max : 0;
  const gradeKey = ratio >= 0.85 ? 'great' : ratio >= 0.6 ? 'good' : ratio >= 0.35 ? 'ok' : 'low';
  const rows = [];
  for (const r of g.results) {
    const q = bank.localize(await bank.findQuestion(g.level, r.id), lang());
    rows.push(`<li><span class="dot ${r.verdict}"></span><span class="txt">${esc(q.question)}</span><span class="pts">${esc(formatPoints(r.points))}</span></li>`);
  }
  render(`
    ${topBar({ title: t('summary.title') })}
    <div class="score-hero">
      <p class="muted">${esc(t('level.' + g.level))}</p>
      <p class="big">${esc(formatPoints(g.score))}</p>
      <p class="muted">${esc(t('summary.total', { score: formatPoints(g.score), max: formatPoints(max) }))}</p>
      <p class="grade" style="margin-top:10px">${esc(t('summary.' + gradeKey))}</p>
    </div>
    ${state.saveFailed ? `<p class="notice">${esc(t('summary.saveError'))}</p>` : ''}
    <div class="panel house-gain">${crest(g.player.house)}
      <div><b>${esc(t('summary.house', { house: t('houses.' + g.player.house), score: formatPoints(g.score) }))}</b>
      ${state.saveFailed ? '' : `<p class="small muted">${esc(t('summary.houseNote'))}</p>`}</div>
    </div>
    <div class="panel">
      <h3>${esc(t('summary.list'))}</h3>
      <ul class="recap">${rows.join('')}</ul>
    </div>
    <div class="stack">
      <button class="btn primary" data-action="start" data-level="${g.level}">${esc(t('summary.again'))}</button>
      <button class="btn" data-action="rankings">${esc(t('summary.rankings'))}</button>
      <button class="btn ghost" data-action="menu">${esc(t('summary.menu'))}</button>
    </div>`);
}

// ---------- niedokończone gry ----------

async function showUnfinished() {
  loading();
  let games = [];
  try {
    games = await repo.listUnfinished(state.profile.nick);
  } catch (e) {
    console.error(e);
    return showError('unfinished');
  }
  const item = (g) => `
    <li class="panel game-item" data-id="${esc(g.id)}">
      <div class="row"><b>${esc(g.mode === 'multi' ? t('unfinished.multi', { n: g.players.length }) : t('unfinished.solo'))} · ${esc(t('level.' + g.level))}</b><span class="muted small">${esc(formatDate(g.updatedAt))}</span></div>
      <p class="muted small">${g.mode === 'multi'
        ? esc(g.players.map((p) => `${p.nick} ${formatPoints(p.score)}`).join(' · ') + ' — ' + t('multi.turn', { n: g.turnIndex + 1, total: g.turns.length }))
        : esc(t('unfinished.progress', { n: g.index, total: g.questionIds.length, score: formatPoints(g.score) }))}</p>
      <div class="actions" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr)">
        <button class="btn ghost" data-action="ask-delete" data-id="${esc(g.id)}">${esc(t('unfinished.delete'))}</button>
        <button class="btn primary" data-action="resume" data-id="${esc(g.id)}">${esc(t('unfinished.resume'))}</button>
      </div>
      <div class="confirm-slot"></div>
    </li>`;
  render(`
    ${topBar({ title: t('unfinished.title'), back: 'menu' })}
    ${games.length ? `<ul class="plain">${games.map(item).join('')}</ul>` : `<p class="muted" style="text-align:center;padding:30px 0">${esc(t('unfinished.empty'))}</p>`}`);
}

function askDelete(el) {
  const slot = el.closest('.game-item').querySelector('.confirm-slot');
  slot.innerHTML = `
    <div class="confirm" role="alertdialog">
      <p>${esc(t('unfinished.deleteAsk'))}</p>
      <div class="row">
        <button class="btn" data-action="cancel-delete">${esc(t('unfinished.cancel'))}</button>
        <button class="btn danger" data-action="delete" data-id="${esc(el.dataset.id)}">${esc(t('unfinished.delete'))}</button>
      </div>
    </div>`;
}

async function deleteGame(id) {
  await repo.deleteGame(id);
  showUnfinished();
}

// ---------- rankingi ----------

const BOARDS = ['easy', 'medium', 'hard', '2', '3'];

function boardLabel(b) {
  if (b === '2') return t('rankings.two');
  if (b === '3') return t('rankings.three');
  return t('level.' + b);
}

async function showRankings() {
  render(`
    ${topBar({ title: t('rankings.title'), back: 'menu' })}
    <div class="tabs scroll" role="tablist">
      ${BOARDS.map((b) => `<button class="tab" role="tab" data-action="board" data-board="${b}" aria-selected="${state.board === b}">${esc(boardLabel(b))}</button>`).join('')}
    </div>
    <div id="board">${esc(t('app.loading'))}</div>`);
  try {
    state.players = await repo.listPlayers();
  } catch (e) {
    console.error(e);
    $('#board').innerHTML = `<p class="notice">${esc(t('app.loadError'))}</p>`;
    return;
  }
  renderBoard();
}

function renderBoard() {
  const box = $('#board');
  if (!box || !state.players) return;
  $$('.tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.board === state.board)));
  const rows = repo.ranking(state.players, state.board);
  const isMulti = state.board === '2' || state.board === '3';
  const me = profiles.nickKey(state.profile.nick);
  const note = `<p class="muted small" style="margin:4px 0 12px">${esc(t(isMulti ? 'rankings.multiNote' : 'rankings.soloNote'))}</p>`;
  if (!rows.length) {
    box.innerHTML = note + `<p class="empty">${esc(t('rankings.empty'))}</p>`;
    return;
  }
  box.innerHTML = note + `<ol class="board">${rows.map((r, i) => {
    const mine = profiles.nickKey(r.nick) === me;
    const main = isMulti ? t('rankings.wins', { n: r.wins }) : t('rankings.pts', { n: formatPoints(r.points) });
    const sub = isMulti
      ? `${t('rankings.pts', { n: formatPoints(r.points) })} · ${t('rankings.played', { n: r.games })}`
      : t('rankings.played', { n: r.games });
    return `<li class="${mine ? 'me' : ''}">
      <span class="rank">${i + 1}</span>${crest(r.house)}
      <span class="who"><span class="name"><b>${esc(r.nick)}</b>${mine ? ` <span class="you">${esc(t('rankings.you'))}</span>` : ''}</span><small>${esc(sub)}</small></span>
      <span class="score">${esc(main)}</span>
    </li>`;
  }).join('')}</ol>`;
}

// ---------- Puchar Domów ----------

async function showCup() {
  render(`
    ${topBar({ title: t('cup.title'), back: 'menu' })}
    <div id="cup">${esc(t('app.loading'))}</div>`);
  let totals;
  try {
    totals = repo.houseTotals(await repo.listPlayers());
  } catch (e) {
    console.error(e);
    $('#cup').innerHTML = `<p class="notice">${esc(t('app.loadError'))}</p>`;
    return;
  }
  const max = Math.max(...Object.values(totals));
  const leaders = profiles.HOUSES.filter((h) => totals[h] === max && max > 0);
  const headline = max <= 0
    ? t('cup.none')
    : leaders.length > 1 ? t('cup.tie') : t('cup.leader', { house: t('houses.' + leaders[0]) });
  $('#cup').innerHTML = `
    <p class="cup-head">${esc(headline)}</p>
    <div class="glasses">
      ${profiles.HOUSES.map((h) => `
        <div class="glass ${leaders.includes(h) ? 'lead' : ''}">
          ${hourglass(h, max > 0 ? totals[h] / max : 0)}
          <b>${esc(t('houses.' + h))}</b>
          <span>${esc(t('cup.pts', { n: formatPoints(totals[h]) }))}</span>
        </div>`).join('')}
    </div>
    <p class="muted small" style="text-align:center;margin-top:18px">${esc(t('cup.note'))}</p>`;
}

// ---------- ustawienia ----------

function showSettings() {
  state.settingsReturn = true;
  const p = state.profile;
  const cur = lang();
  render(`
    ${topBar({ title: t('settings.title'), back: 'menu' })}
    <section>
      <h3>${esc(t('settings.language'))}</h3>
      <div class="seg">
        <button class="btn" data-action="set-lang" data-lang="pl" aria-pressed="${cur === 'pl'}">Polski</button>
        <button class="btn" data-action="set-lang" data-lang="en" aria-pressed="${cur === 'en'}">English</button>
      </div>
    </section>
    <section>
      <h3>${esc(t('settings.profile'))}</h3>
      <div class="player" style="margin-bottom:12px">${crest(p.house)}<div><h2>${esc(p.nick)}</h2><p class="muted small">${esc(t('houses.' + p.house))}</p></div></div>
      <button class="btn" data-action="edit-profile">${esc(t('settings.change'))}</button>
    </section>
    <section>
      <h3>${esc(t('proposals.listTitle'))}</h3>
      <button class="btn" data-action="proposals">${esc(t('proposals.openList'))}</button>
    </section>
    <section>
      <h3>${esc(t('settings.about'))}</h3>
      <p class="muted small">${esc(t('settings.aboutText'))}</p>
      <p class="muted small" style="margin-top:8px">${esc(t('app.version'))}</p>
      <p class="muted small" style="margin-top:4px">${esc(t('settings.database', { name: getBackend().label || getBackend().kind }))}${getBackend().error ? ' · ' + esc(getBackend().error.code) : ''}</p>
    </section>`);
}

// ---------- obsługa kliknięć ----------

const actions = {
  ...multiUi.actions,
  ...proposalsUi.actions,
  'mic': (el) => toggleVoice(el),
  'hint': async () => {
    await solo.useHint(state.game);
    $('#hint-slot').innerHTML = hintPanel(state.question.hint, t('hint.half'));
    const b = $('[data-action=hint]');
    if (b) b.remove();
  },
  'restart': () => start(),
  'set-lang': (el) => setLang(el.dataset.lang),
  'pick-house': (el) => pickHouse(el),
  'menu': () => showMenu(),
  'settings': () => showSettings(),
  'edit-profile': () => showProfile(),
  'levels': () => showLevels(),
  'start': (el) => startGame(el.dataset.level),
  'check': () => checkAnswer($('#answer').value),
  'dont-know': () => checkAnswer(''),
  'pause': () => showMenu(),          // stan gry jest już zapisany po ostatniej odpowiedzi
  'set-verdict': (el) => setVerdict(el.dataset.v),
  'toggle-item': () => toggleItem(),
  'next': () => nextQuestion(),
  'unfinished': () => showUnfinished(),
  'resume': (el) => resumeGame(el.dataset.id),
  'ask-delete': (el) => askDelete(el),
  'cancel-delete': (el) => { el.closest('.confirm-slot').innerHTML = ''; },
  'delete': (el) => deleteGame(el.dataset.id),
  'rankings': () => showRankings(),
  'board': (el) => { state.board = el.dataset.board; renderBoard(); },
  'cup': () => showCup(),
};

root.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  if (el.type === 'checkbox') { fn(el); return; } // nie blokujemy zaznaczania
  ev.preventDefault();
  Promise.resolve(fn(el)).catch((e) => { console.error(e); showError('restart', e); });
});
