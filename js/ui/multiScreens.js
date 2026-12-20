// Ekrany gry dla 2–3 osób na jednym telefonie.
// Przebieg tury: ekran „Przekaż telefon” → zadający widzi pytanie i odpowiedź,
// czyta pytanie na głos, ocenia odpowiedź przeciwnika → następna tura.
// Logika gry jest w js/core/multiGame.js.

import { t, lang, formatPoints } from '../core/i18n.js';
import * as profiles from '../core/profile.js';
import * as bank from '../core/questionBank.js';
import * as multi from '../core/multiGame.js';
import * as online from '../core/onlineGame.js';
import * as repo from '../core/repository.js';
import { storage } from '../core/storage.js';
import { LEVEL_POINTS, maxPoints, QUESTIONS_PER_ROUND } from '../core/scoring.js';
import { esc, $, $$ } from './dom.js';
import { crest, HOUSE_COLORS } from './art.js';
import { render, topBar, showError, loading, categoryLabel, categorySelect, ALL_CATEGORY_KEYS, hintPanel } from './common.js';

let app = null; // { getProfile, showMenu, showRankings } – przekazywane z app.js

const ms = {
  draft: null,     // ustawienia przed startem: { count, level, players: [{nick, house}] }
  recent: [],      // ostatni współgracze (zapamiętani na tym urządzeniu)
  game: null,
  question: null,
  grade: null,
  saveFailed: false,
  room: null,      // gra online: { code, unsub, doc, key, timer, question, hintShown }
  hintActive: false, // czy w bieżącej turze odsłonięto Pomoc Hermiony (połowa punktów)
  counts: null,    // liczba pytań: counts[poziom][kategoria]
};

export function init(appApi) {
  app = appApi;
}

const color = (house) => HOUSE_COLORS[house] || 'var(--gold)';
const who = (p) => `<b class="pname" style="--c:${color(p.house)}">${esc(p.nick)}</b>`;

// ---------- konfiguracja gry ----------

export async function showSetup() {
  const me = app.getProfile();
  ms.recent = (await storage.get('recentPlayers', [])).filter((p) => profiles.nickKey(p.nick) !== profiles.nickKey(me.nick));
  if (!ms.draft) {
    ms.draft = { mode: 'local', count: 2, level: 'easy', category: 'all', code: '', players: [{ nick: me.nick, house: me.house }, { nick: '', house: '' }, { nick: '', house: '' }] };
  }
  ms.draft.players[0] = { nick: me.nick, house: me.house };
  if (!ms.counts) {
    ms.counts = {};
    for (const lv of bank.LEVELS) {
      ms.counts[lv] = {};
      for (const c of ALL_CATEGORY_KEYS()) ms.counts[lv][c] = await bank.countInCategory(lv, c);
    }
  }
  renderSetup();
}

function syncDraft() {
  const codeInput = $('#m-code');
  if (codeInput) ms.draft.code = codeInput.value;
  const cat = $('#m-category');
  if (cat) ms.draft.category = cat.value;
  for (let i = 1; i < 3; i++) {
    const input = $(`#m-nick-${i}`);
    if (input) ms.draft.players[i].nick = input.value;
  }
}

function renderSetup(error = '') {
  const d = ms.draft;
  if (ms.counts && !ms.counts[d.level][d.category]) d.category = 'all';
  const seg = (action, value, current, label) =>
    `<button class="btn" data-action="${action}" data-v="${value}" aria-pressed="${current === value}">${esc(label)}</button>`;
  const housePicker = (i) => `
    <div class="mini-houses" role="group" aria-label="${esc(t('multi.house'))}">
      ${profiles.HOUSES.map((h) => `
        <button type="button" class="mini-house" data-action="m-house" data-i="${i}" data-house="${h}" aria-pressed="${d.players[i].house === h}" aria-label="${esc(t('houses.' + h))}" style="--c:${color(h)}">${crest(h)}<span>${esc(t('houses.' + h))}</span></button>`).join('')}
    </div>`;
  const slot = (i) => i === 0
    ? `<div class="slot"><div class="slot-head">${crest(d.players[0].house)}<div><b>${esc(d.players[0].nick)}</b> <span class="muted small">${esc(t('multi.you'))}</span></div></div></div>`
    : `<div class="slot">
         <label class="field">${esc(t('multi.playerN', { n: i + 1 }))}
           <input type="text" id="m-nick-${i}" maxlength="20" autocomplete="off" placeholder="${esc(t('multi.nick'))}" value="${esc(d.players[i].nick)}">
         </label>
         ${housePicker(i)}
       </div>`;
  const recent = ms.recent.length
    ? `<p class="muted small" style="margin:4px 0 8px">${esc(t('multi.recent'))}</p>
       <div class="chips">${ms.recent.map((p, k) => `<button class="chip-btn" data-action="m-recent" data-k="${k}" style="--c:${color(p.house)}">${esc(p.nick)}</button>`).join('')}</div>`
    : '';

  render(`
    ${topBar({ title: t('multi.title'), back: 'menu' })}
    <section>
      <h3>${esc(t('multi.how'))}</h3>
      <div class="stack">
        <button class="btn mode-card" data-action="m-mode" data-v="local" aria-pressed="${d.mode === 'local'}"><span>${esc(t('multi.onePhone'))}</span><small>${esc(t('multi.onePhoneDesc'))}</small></button>
        <button class="btn mode-card" data-action="m-mode" data-v="online" aria-pressed="${d.mode === 'online'}"><span>${esc(t('multi.ownPhones'))}</span><small>${esc(t('online.modeDesc'))}</small></button>
      </div>
    </section>
    <section>
      <h3>${esc(t('multi.players'))}</h3>
      <div class="seg">${seg('m-count', 2, d.count, '2')}${seg('m-count', 3, d.count, '3')}</div>
    </section>
    <section>
      <h3>${esc(t('multi.level'))}</h3>
      <div class="seg three">${bank.LEVELS.map((lv) => seg('m-level', lv, d.level, t('level.' + lv))).join('')}</div>
      <p class="muted small" style="margin-top:6px">${esc(t('level.pts', { n: LEVEL_POINTS[d.level] }))}</p>
      <label class="field" style="margin-top:12px">${esc(t('category.label'))}
        ${categorySelect('m-category', d.category, ms.counts ? ms.counts[d.level] : null)}
      </label>
      ${ms.counts && ms.counts[d.level][d.category] < QUESTIONS_PER_ROUND * d.count
        ? `<p class="muted small" style="margin-top:6px">${esc(t('multi.shortCat', { n: ms.counts[d.level][d.category] }))}</p>` : ''}
    </section>
    ${d.mode === 'local' ? `
    <section>
      <h3>${esc(t('multi.who'))}</h3>
      <div class="stack">${Array.from({ length: d.count }, (_, i) => slot(i)).join('')}</div>
      ${recent}
    </section>
    <p class="muted small" style="margin-top:18px">${esc(t('multi.rules', { n: QUESTIONS_PER_ROUND }))}</p>
    <p class="form-error" id="m-error" role="alert">${esc(error)}</p>
    <button class="btn primary" data-action="m-start">${esc(t('multi.start'))}</button>` : `
    <p class="muted small" style="margin-top:18px">${esc(t('online.createNote'))}</p>
    <button class="btn primary" data-action="m-create">${esc(t('online.create'))}</button>
    <section class="join-box">
      <h3>${esc(t('online.haveCode'))}</h3>
      <div class="join-row">
        <input type="text" id="m-code" inputmode="text" autocapitalize="characters" autocomplete="off" maxlength="${online.CODE_LENGTH}" placeholder="${esc(t('online.codePlaceholder'))}" value="${esc(d.code)}">
        <button class="btn" data-action="m-join">${esc(t('online.join'))}</button>
      </div>
      <p class="muted small">${esc(t('online.joinNote', { nick: d.players[0].nick }))}</p>
    </section>
    <p class="form-error" id="m-error" role="alert">${esc(error)}</p>`}`);
  bindSetup();
}

function bindSetup() {
  const cat = $('#m-category');
  if (cat) cat.addEventListener('change', () => { syncDraft(); renderSetup(); });
}

function validate() {
  const players = ms.draft.players.slice(0, ms.draft.count).map((p) => ({ nick: profiles.cleanNick(p.nick), house: p.house }));
  if (players.some((p) => p.nick.length < 2)) return { error: t('multi.errNick') };
  if (players.some((p) => !profiles.HOUSES.includes(p.house))) return { error: t('multi.errHouse') };
  const keys = players.map((p) => profiles.nickKey(p.nick));
  if (new Set(keys).size !== keys.length) return { error: t('multi.errDup') };
  return { players };
}

async function startGame(players, level, category = ms.draft ? ms.draft.category : 'all') {
  loading();
  try {
    ms.saveFailed = false;
    ms.game = await multi.createMultiGame({ players, level, category, ownerNick: app.getProfile().nick });
    // zapamiętaj współgraczy na tym urządzeniu
    const me = profiles.nickKey(app.getProfile().nick);
    const others = players.filter((p) => profiles.nickKey(p.nick) !== me);
    const merged = [...others, ...ms.recent.filter((r) => !others.some((o) => profiles.nickKey(o.nick) === profiles.nickKey(r.nick)))].slice(0, 8);
    try { await storage.set('recentPlayers', merged); } catch (e) { console.error(e); }
    showHandover();
  } catch (e) {
    console.error(e);
    if (e && e.code === 'no-questions') return renderSetup(t('multi.errNoQuestions'));
    showError('multi', e);
  }
}

// ---------- tura: przekazanie telefonu ----------

function scoreboard(game) {
  return `<ul class="scoreboard">${game.players.map((p) => `
    <li style="--c:${color(p.house)}">${crest(p.house)}<span class="nm">${esc(p.nick)}</span><span class="sc">${esc(formatPoints(p.score))}</span></li>`).join('')}</ul>`;
}

export function resume(game) {
  ms.game = game;
  ms.saveFailed = false;
  showHandover();
}

function showHandover() {
  const g = ms.game;
  const turn = multi.currentTurn(g);
  const asker = g.players[turn.asker];
  const answerer = g.players[turn.answerer];
  render(`
    <div class="hud">
      <span class="progress">${esc(t('multi.turn', { n: g.turnIndex + 1, total: g.turns.length }))}</span>
      <button class="btn ghost small-btn" data-action="m-pause">${esc(t('game.pause'))}</button>
    </div>
    <div class="bar"><i style="width:${(g.turnIndex / g.turns.length) * 100}%;background:${color(asker.house)}"></i></div>
    <div class="hand" style="--c:${color(asker.house)}">
      <p class="muted">${esc(t('multi.handTitle'))}</p>
      ${crest(asker.house)}
      <p class="hand-name">${esc(asker.nick)}</p>
      <p>${esc(t('multi.asks'))} ${who(answerer)}</p>
      <p class="muted small" style="margin-top:10px">${esc(t('multi.noPeek', { nick: answerer.nick }))}</p>
      <button class="btn primary" style="margin-top:18px" data-action="m-show">${esc(t('multi.show', { nick: asker.nick }))}</button>
    </div>
    ${scoreboard(g)}`);
}

// ---------- tura: zadający czyta pytanie i ocenia ----------

async function showAsk() {
  const g = ms.game;
  const turn = multi.currentTurn(g);
  const q = bank.localize(await bank.findQuestion(g.level, turn.qid), lang());
  ms.question = q;
  ms.grade = q.type === 'multi' ? multi.gradeByAsker(q, { found: q.items.map(() => false) }, multi.hintActive(g)) : null;
  const answerer = g.players[turn.answerer];
  ms.hintActive = multi.hintActive(g);
  render(`
    <div class="hud">
      <span class="progress">${esc(t('multi.turn', { n: g.turnIndex + 1, total: g.turns.length }))}</span>
    </div>` + askBody(q, answerer, 'm-confirm', { active: ms.hintActive, available: multi.hintAvailable(g), action: 'm-hint' }));
}

/** Ekran zadającego: pytanie, odpowiedź wzorcowa, ocenianie (wspólny dla jednego i wielu telefonów). */
function hintBlock(q, answerer, hint, forAsker) {
  if (!q.hint) return '<div id="hint-slot"></div>';
  if (hint.active) return `<div id="hint-slot">${hintPanel(q.hint, t('hint.halfFor', { nick: answerer.nick }))}</div>`;
  if (!hint.available) return '<div id="hint-slot"></div>';
  return `<div id="hint-slot"><button class="btn hint-btn" data-action="${hint.action}">${esc(t(forAsker ? 'hint.forPlayer' : 'hint.button', { nick: answerer.nick }))}<small>${esc(t('hint.multiNote'))}</small></button></div>`;
}

function askBody(q, answerer, confirmAction, hint = { active: false, available: false }) {
  const gradeBlock = q.type === 'multi'
    ? `<div class="panel model">
         <h3>${esc(t('result.model'))}</h3>
         <p class="small muted">${esc(t('multi.itemsGrade', { nick: answerer.nick }))}</p>
         <ul class="items">${q.items.map((it, i) => `
           <li><label><input type="checkbox" data-action="m-item" data-i="${i}"> <span>${esc(it.label)}</span></label></li>`).join('')}
         </ul>
         <div class="points-line"><span class="muted">${esc(t('result.of', { max: formatPoints(maxPoints(q)) }))}</span><span class="p" id="pts">${esc(t('result.points', { p: formatPoints(0) }))}</span></div>
       </div>`
    : `<div class="panel model">
         <h3>${esc(t('result.model'))}</h3>
         <p class="big">${esc(q.answer)}</p>
       </div>
       <div class="panel">
         <h3>${esc(t('multi.grade', { nick: answerer.nick }))}</h3>
         <div class="verdict" role="group">
           ${['correct', 'partial', 'wrong'].map((v) => `<button data-action="m-verdict" data-v="${v}" aria-pressed="false">${esc(t('result.' + v))}</button>`).join('')}
         </div>
         <div class="points-line"><span class="muted">${esc(t('result.of', { max: formatPoints(maxPoints(q)) }))}</span><span class="p" id="pts">–</span></div>
       </div>`;
  return `
    <div style="margin-bottom:12px"><span class="chip" style="background:color-mix(in srgb, ${color(answerer.house)} 22%, transparent);color:var(--ink);border:1px solid ${color(answerer.house)}">${esc(t('multi.questionFor', { nick: answerer.nick }))}</span></div>
    <article class="parchment">
      <div class="meta"><span>${esc(t('level.' + q.level))}</span><span>${esc(categoryLabel(q))}</span><span>${esc(t('game.maxPts', { n: formatPoints(maxPoints(q)) }))}</span></div>
      <p class="q">${esc(q.question)}</p>
      ${q.type === 'multi' ? `<p class="note">${esc(t('game.multi'))}</p>` : ''}
    </article>
    <p class="muted small" style="margin:-4px 0 14px">${esc(t('multi.readAloud', { nick: answerer.nick }))}</p>
    ${hintBlock(q, answerer, hint, true)}
    ${gradeBlock}
    <div class="panel">
      <h3>${esc(t('result.explanation'))}</h3>
      <p>${esc(q.explanation)}</p>
      <p class="source" style="margin-top:12px"><b>${esc(t('result.source'))}:</b> ${esc(q.source)}</p>
    </div>
    <p class="form-error" id="m-grade-error" role="alert"></p>
    <button class="btn primary" data-action="${confirmAction}">${esc(t('multi.confirm'))}</button>`;
}

function revealHint(q, answerer) {
  const slot = $('#hint-slot');
  if (slot) slot.innerHTML = hintPanel(q.hint, t('hint.halfFor', { nick: answerer.nick }));
  ms.hintActive = true;
  if (ms.grade) {
    ms.grade = multi.gradeByAsker(q, { verdict: ms.grade.verdict, found: ms.grade.found }, true);
    const pts = $('#pts');
    if (pts && (q.type === 'multi' || $('.verdict [aria-pressed=true]'))) pts.textContent = t('result.points', { p: formatPoints(ms.grade.points) });
  }
}

async function useHintLocal() {
  const g = ms.game;
  if (!multi.useHint(g)) return;
  try { await repo.saveGame(g); } catch (e) { console.warn(e); }
  revealHint(ms.question, g.players[multi.currentTurn(g).answerer]);
}

function updatePts() {
  $('#pts').textContent = t('result.points', { p: formatPoints(ms.grade.points) });
  const err = $('#m-grade-error');
  if (err) err.textContent = '';
}

function setVerdict(v) {
  ms.grade = multi.gradeByAsker(ms.question, { verdict: v }, ms.hintActive);
  $$('.verdict button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  updatePts();
}

function toggleItem() {
  ms.grade = multi.gradeByAsker(ms.question, { found: $$('.items input').map((i) => i.checked) }, ms.hintActive);
  updatePts();
}

async function confirmTurn() {
  if (!ms.grade) {
    $('#m-grade-error').textContent = t('multi.chooseGrade');
    return;
  }
  const btn = $('[data-action=m-confirm]');
  if (btn) btn.disabled = true;
  const { saved } = await multi.commitTurn(ms.game, ms.question, ms.grade);
  if (!saved) ms.saveFailed = true;
  ms.grade = null;
  if (multi.isFinished(ms.game)) return showSummary();
  showHandover();
}

// ---------- wynik ----------

function showSummary() {
  const g = ms.game;
  const order = multi.standings(g);
  const win = multi.winners(g);
  const headline = win.length === 1
    ? `<div class="winner" style="--c:${color(g.players[win[0]].house)}">${crest(g.players[win[0]].house)}<p class="hand-name">${esc(t('multi.winner', { nick: g.players[win[0]].nick }))}</p></div>`
    : `<div class="winner"><p class="hand-name">${esc(t('multi.draw'))}</p><p class="muted small">${esc(t('multi.drawNote'))}</p></div>`;
  render(`
    ${topBar({ title: t('summary.title') })}
    ${headline}
    ${ms.saveFailed ? `<p class="notice">${esc(t('summary.saveError'))}</p>` : ''}
    <ol class="board podium">${order.map((p, i) => `
      <li style="--c:${color(p.house)}"><span class="rank">${i + 1}</span>${crest(p.house)}
        <span class="who"><span class="name"><b>${esc(p.nick)}</b></span><small>${esc(t('houses.' + p.house))}</small></span>
        <span class="score">${esc(t('rankings.pts', { n: formatPoints(p.score) }))}</span></li>`).join('')}
    </ol>
    <p class="muted small" style="margin:12px 0 20px;text-align:center">${esc(t(ms.saveFailed ? 'summary.saveError' : 'multi.savedNote'))}</p>
    <div class="stack">
      ${g.transport === 'online'
        ? `<button class="btn primary" data-action="m-new-room">${esc(t('online.newRoom'))}</button>`
        : `<button class="btn primary" data-action="m-again">${esc(t('multi.again'))}</button>`}
      <button class="btn" data-action="rankings">${esc(t('summary.rankings'))}</button>
      <button class="btn ghost" data-action="menu">${esc(t('summary.menu'))}</button>
    </div>`);
}

// ---------- gra na osobnych telefonach ----------

const JOIN_ERRORS = { 'not-found': 'online.errNotFound', full: 'online.errFull', started: 'online.errStarted' };

/** Zamyka subskrypcję pokoju (wywoływane przy wyjściu do menu). */
export function leave() {
  if (ms.room) {
    try { ms.room.unsub && ms.room.unsub(); } catch { /* ignoruj */ }
    clearTimeout(ms.room.timer);
  }
  ms.room = null;
}

/** Otwiera pokój (nowy, po dołączeniu albo wznowiony z listy) i obserwuje go na żywo. */
export function openRoom(code) {
  leave();
  loading(t('online.connecting'));
  const room = { code, doc: null, key: null, unsub: null, timer: null };
  ms.room = room;
  room.timer = setTimeout(() => {
    if (ms.room === room && !room.doc) render(`${topBar({ title: t('online.lobby'), back: 'm-leave' })}<p class="notice">${esc(t('online.slow'))}</p>`);
  }, 10000);
  room.unsub = repo.watchGame(code, (doc) => { if (ms.room === room) onRoom(doc); }, (err) => {
    console.error(err);
    if (ms.room === room) render(`${topBar({ title: t('online.lobby'), back: 'm-leave' })}<p class="notice">${esc(t('online.lost'))}</p>`);
  });
}

function onRoom(doc) {
  const room = ms.room;
  if (!doc) {
    clearTimeout(room.timer);
    render(`${topBar({ title: t('online.lobby'), back: 'm-leave' })}<p class="notice">${esc(t('online.errNotFound'))}</p>`);
    return;
  }
  room.doc = doc;
  clearTimeout(room.timer);
  const me = online.playerIndex(doc, app.getProfile().nick);
  if (doc.status === 'lobby') { room.key = null; renderLobby(doc, me); return; }
  const key = doc.status === 'finished' ? 'finished' : 'turn:' + doc.turnIndex;
  if (key === room.key) {
    // ta sama tura – nie rysujemy od nowa (nie kasujemy oceniania); najwyżej odsłaniamy podpowiedź
    if (doc.status === 'active' && multi.hintActive(doc) && !room.hintShown && room.question) {
      room.hintShown = true;
      revealHint(room.question, doc.players[multi.currentTurn(doc).answerer]);
    }
    return;
  }
  room.key = key;
  if (doc.status === 'finished') {
    ms.game = doc;
    ms.saveFailed = false;
    showSummary();
    return;
  }
  renderOnlineTurn(doc, me);
}

function renderLobby(doc, me) {
  const host = me === 0;
  const full = doc.players.length >= doc.size;
  const rows = Array.from({ length: doc.size }, (_, i) => {
    const p = doc.players[i];
    if (!p) return `<li class="waiting"><span class="nm">${esc(t('online.waitingSlot'))}</span></li>`;
    const remove = host && i > 0 ? `<button class="icon-btn small" data-action="m-kick" data-i="${i}" aria-label="${esc(t('online.remove', { nick: p.nick }))}">×</button>` : '';
    return `<li style="--c:${color(p.house)}">${crest(p.house)}<span class="nm">${esc(p.nick)}${i === 0 ? ` <span class="muted small">${esc(t('online.host'))}</span>` : ''}</span>${remove}</li>`;
  }).join('');
  render(`
    ${topBar({ title: t('online.lobby'), back: 'm-leave' })}
    <div class="code-box">
      <p class="muted">${esc(t('online.codeLabel'))}</p>
      <p class="code">${esc(doc.id)}</p>
      <button class="btn ghost small-btn" data-action="m-copy">${esc(t('online.copy'))}</button>
    </div>
    <p class="muted small" style="margin:12px 0 16px">${esc(t('online.shareNote'))}</p>
    <p style="margin-bottom:10px"><b>${esc(t('level.' + doc.level))}</b> · ${esc(t('online.count', { n: doc.players.length, size: doc.size }))}</p>
    <ul class="scoreboard lobby">${rows}</ul>
    <div style="margin-top:20px">
      ${host
        ? `<button class="btn primary" data-action="m-room-start" ${full ? '' : 'disabled'}>${esc(t('multi.start'))}</button>
           ${full ? '' : `<p class="muted small" style="margin-top:8px;text-align:center">${esc(t('online.waitFull'))}</p>`}`
        : `<p class="notice">${esc(t('online.waitHost', { nick: doc.players[0].nick }))}</p>`}
    </div>
    <p class="form-error" id="m-error" role="alert"></p>`);
}

async function renderOnlineTurn(doc, me) {
  const turn = multi.currentTurn(doc);
  const q = bank.localize(await bank.findQuestion(doc.level, turn.qid), lang());
  if (!ms.room || ms.room.doc !== doc) return; // w międzyczasie przyszła nowsza wersja
  ms.room.question = q;
  ms.room.hintShown = multi.hintActive(doc);
  ms.hintActive = ms.room.hintShown;
  const hint = { active: ms.hintActive, available: multi.hintAvailable(doc), action: 'm-online-hint' };
  const asker = doc.players[turn.asker];
  const answerer = doc.players[turn.answerer];

  // Wynik poprzedniej tury – widzą go wszyscy.
  let prev = '';
  const last = doc.results[doc.results.length - 1];
  if (last) {
    const pq = bank.localize(await bank.findQuestion(doc.level, last.qid), lang());
    prev = `<p class="prev small">${esc(t('online.prev', { nick: doc.players[last.answerer].nick, p: formatPoints(last.points), verdict: t('result.' + last.verdict) }))}<br><span class="muted">${esc(t('online.prevAnswer', { a: pq.answer }))}</span></p>`;
  }
  const hud = `
    <div class="hud">
      <span class="progress">${esc(t('multi.turn', { n: doc.turnIndex + 1, total: doc.turns.length }))}</span>
      <button class="btn ghost small-btn" data-action="m-leave">${esc(t('online.leave'))}</button>
    </div>
    <div class="bar"><i style="width:${(doc.turnIndex / doc.turns.length) * 100}%;background:${color(asker.house)}"></i></div>`;

  if (me === turn.asker) {
    ms.game = doc;
    ms.question = q;
    ms.grade = q.type === 'multi' ? multi.gradeByAsker(q, { found: q.items.map(() => false) }, ms.hintActive) : null;
    render(hud + prev + askBody(q, answerer, 'm-online-confirm', hint) + scoreboard(doc));
    return;
  }
  const role = me === turn.answerer
    ? `<div class="hand" style="--c:${color(answerer.house)}">
         <p class="hand-name">${esc(t('online.yourTurn'))}</p>
         <p>${esc(t('online.answerAloud', { nick: asker.nick }))}</p>
       </div>`
    : `<div class="hand" style="--c:${color(asker.house)}">
         <p>${who(asker)} ${esc(t('multi.asks'))} ${who(answerer)}</p>
       </div>`;
  render(`${hud}${prev}${role}
    <article class="parchment">
      <div class="meta"><span>${esc(t('level.' + q.level))}</span><span>${esc(categoryLabel(q))}</span><span>${esc(t('game.maxPts', { n: formatPoints(maxPoints(q)) }))}</span></div>
      <p class="q">${esc(q.question)}</p>
      ${q.type === 'multi' ? `<p class="note">${esc(t('game.multi'))}</p>` : ''}
    </article>
    ${me === turn.answerer ? hintBlock(q, answerer, hint, false) : `<div id="hint-slot">${hint.active && q.hint ? hintPanel(q.hint, t('hint.halfFor', { nick: answerer.nick })) : ''}</div>`}
    <p class="muted small" style="margin:-4px 0 14px;text-align:center">${esc(t('online.waitGrade', { nick: asker.nick }))}</p>
    ${scoreboard(doc)}`);
}

async function confirmOnline() {
  if (!ms.grade) { $('#m-grade-error').textContent = t('multi.chooseGrade'); return; }
  const btn = $('[data-action=m-online-confirm]');
  if (btn) { btn.disabled = true; btn.textContent = t('profile.saving'); }
  const room = ms.room;
  try {
    const updated = await online.commitOnlineTurn(room.code, room.doc.turnIndex, ms.question, ms.grade);
    ms.grade = null;
    if (ms.room === room && updated) onRoom(updated);
  } catch (e) {
    console.error(e);
    if (btn) { btn.disabled = false; btn.textContent = t('multi.confirm'); }
    const err = $('#m-grade-error');
    if (err) err.textContent = t('summary.saveError');
  }
}

async function createRoom() {
  syncDraft();
  loading();
  try {
    const room = await online.createRoom({ host: app.getProfile(), size: ms.draft.count, level: ms.draft.level, category: ms.draft.category });
    openRoom(room.id);
  } catch (e) {
    console.error(e);
    renderSetup(t('summary.saveError'));
  }
}

async function joinRoom() {
  syncDraft();
  const code = online.normalizeCode(ms.draft.code);
  if (code.length !== online.CODE_LENGTH) { $('#m-error').textContent = t('online.errCode'); return; }
  const btn = $('[data-action=m-join]');
  if (btn) btn.disabled = true;
  try {
    await online.joinRoom(code, app.getProfile());
    openRoom(code);
  } catch (e) {
    if (btn) btn.disabled = false;
    $('#m-error').textContent = t(JOIN_ERRORS[e.code] || 'summary.saveError');
  }
}

async function copyCode() {
  const btn = $('[data-action=m-copy]');
  try {
    await navigator.clipboard.writeText(ms.room.code);
    if (btn) btn.textContent = t('online.copied');
  } catch {
    if (btn) btn.textContent = ms.room.code;
  }
}

// ---------- obsługa przycisków (dołączana do wspólnego nasłuchiwacza w app.js) ----------

export const actions = {
  'multi': () => showSetup(),
  'm-count': (el) => { syncDraft(); ms.draft.count = Number(el.dataset.v); renderSetup(); },
  'm-level': (el) => { syncDraft(); ms.draft.level = el.dataset.v; renderSetup(); },
  'm-house': (el) => {
    syncDraft();
    ms.draft.players[Number(el.dataset.i)].house = el.dataset.house;
    $$(`.mini-house[data-i="${el.dataset.i}"]`).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
  },
  'm-recent': (el) => {
    syncDraft();
    const p = ms.recent[Number(el.dataset.k)];
    const slots = ms.draft.players.slice(1, ms.draft.count);
    const free = slots.findIndex((s) => !profiles.cleanNick(s.nick));
    const i = (free >= 0 ? free : slots.length - 1) + 1;
    ms.draft.players[i] = { nick: p.nick, house: p.house };
    renderSetup();
  },
  'm-start': () => {
    syncDraft();
    const v = validate();
    if (v.error) { $('#m-error').textContent = v.error; return; }
    return startGame(v.players, ms.draft.level);
  },
  'm-show': () => showAsk(),
  'm-verdict': (el) => setVerdict(el.dataset.v),
  'm-item': () => toggleItem(),
  'm-confirm': () => confirmTurn(),
  'm-pause': () => { ms.game = null; app.showMenu(); }, // stan zapisany po ostatniej turze
  'm-mode': (el) => { syncDraft(); ms.draft.mode = el.dataset.v; renderSetup(); },
  'm-create': () => createRoom(),
  'm-join': () => joinRoom(),
  'm-copy': () => copyCode(),
  'm-kick': (el) => online.removeFromLobby(ms.room.code, Number(el.dataset.i)),
  'm-room-start': async (el) => {
    el.disabled = true;
    try { await online.startRoom(ms.room.code); } catch (e) { console.error(e); el.disabled = false; $('#m-error').textContent = t('online.waitFull'); }
  },
  'm-online-confirm': () => confirmOnline(),
  'm-hint': () => useHintLocal(),
  'm-online-hint': async (el) => {
    el.disabled = true;
    const room = ms.room;
    const updated = await online.requestHint(room.code, room.doc.turnIndex);
    if (ms.room === room && updated) { room.doc = updated; onRoom(updated); }
  },
  'm-leave': () => { leave(); app.showMenu(); },
  'm-new-room': () => { leave(); ms.draft = null; return showSetup().then(() => { ms.draft.mode = 'online'; renderSetup(); }); },
  'm-again': () => startGame(ms.game.players.map((p) => ({ nick: p.nick, house: p.house })), ms.game.level, ms.game.category || 'all'),
};
