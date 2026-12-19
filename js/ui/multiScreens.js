// Ekrany gry dla 2–3 osób na jednym telefonie.
// Przebieg tury: ekran „Przekaż telefon” → zadający widzi pytanie i odpowiedź,
// czyta pytanie na głos, ocenia odpowiedź przeciwnika → następna tura.
// Logika gry jest w js/core/multiGame.js.

import { t, lang, formatPoints } from '../core/i18n.js';
import * as profiles from '../core/profile.js';
import * as bank from '../core/questionBank.js';
import * as multi from '../core/multiGame.js';
import { storage } from '../core/storage.js';
import { LEVEL_POINTS, maxPoints, QUESTIONS_PER_ROUND } from '../core/scoring.js';
import { esc, $, $$ } from './dom.js';
import { crest, HOUSE_COLORS } from './art.js';
import { render, topBar, showError, loading, categoryLabel } from './common.js';

let app = null; // { getProfile, showMenu, showRankings } – przekazywane z app.js

const ms = {
  draft: null,     // ustawienia przed startem: { count, level, players: [{nick, house}] }
  recent: [],      // ostatni współgracze (zapamiętani na tym urządzeniu)
  game: null,
  question: null,
  grade: null,
  saveFailed: false,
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
    ms.draft = { count: 2, level: 'easy', players: [{ nick: me.nick, house: me.house }, { nick: '', house: '' }, { nick: '', house: '' }] };
  }
  ms.draft.players[0] = { nick: me.nick, house: me.house };
  renderSetup();
}

function syncDraft() {
  for (let i = 1; i < 3; i++) {
    const input = $(`#m-nick-${i}`);
    if (input) ms.draft.players[i].nick = input.value;
  }
}

function renderSetup(error = '') {
  const d = ms.draft;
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
        <button class="btn mode-card" aria-pressed="true"><span>${esc(t('multi.onePhone'))}</span><small>${esc(t('multi.onePhoneDesc'))}</small></button>
        <button class="btn mode-card" disabled><span>${esc(t('multi.ownPhones'))}</span><small>${esc(t('multi.ownPhonesDesc'))}</small></button>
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
    </section>
    <section>
      <h3>${esc(t('multi.who'))}</h3>
      <div class="stack">${Array.from({ length: d.count }, (_, i) => slot(i)).join('')}</div>
      ${recent}
    </section>
    <p class="muted small" style="margin-top:18px">${esc(t('multi.rules', { n: QUESTIONS_PER_ROUND }))}</p>
    <p class="form-error" id="m-error" role="alert">${esc(error)}</p>
    <button class="btn primary" data-action="m-start">${esc(t('multi.start'))}</button>`);
}

function validate() {
  const players = ms.draft.players.slice(0, ms.draft.count).map((p) => ({ nick: profiles.cleanNick(p.nick), house: p.house }));
  if (players.some((p) => p.nick.length < 2)) return { error: t('multi.errNick') };
  if (players.some((p) => !profiles.HOUSES.includes(p.house))) return { error: t('multi.errHouse') };
  const keys = players.map((p) => profiles.nickKey(p.nick));
  if (new Set(keys).size !== keys.length) return { error: t('multi.errDup') };
  return { players };
}

async function startGame(players, level) {
  loading();
  try {
    ms.saveFailed = false;
    ms.game = await multi.createMultiGame({ players, level, ownerNick: app.getProfile().nick });
    // zapamiętaj współgraczy na tym urządzeniu
    const me = profiles.nickKey(app.getProfile().nick);
    const others = players.filter((p) => profiles.nickKey(p.nick) !== me);
    const merged = [...others, ...ms.recent.filter((r) => !others.some((o) => profiles.nickKey(o.nick) === profiles.nickKey(r.nick)))].slice(0, 8);
    await storage.set('recentPlayers', merged);
    showHandover();
  } catch (e) {
    console.error(e);
    showError('multi');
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
  ms.grade = q.type === 'multi' ? multi.gradeByAsker(q, { found: q.items.map(() => false) }) : null;
  const answerer = g.players[turn.answerer];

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

  render(`
    <div class="hud">
      <span class="progress">${esc(t('multi.turn', { n: g.turnIndex + 1, total: g.turns.length }))}</span>
      <span class="chip" style="background:color-mix(in srgb, ${color(answerer.house)} 22%, transparent);color:var(--ink);border:1px solid ${color(answerer.house)}">${esc(t('multi.questionFor', { nick: answerer.nick }))}</span>
    </div>
    <article class="parchment">
      <div class="meta"><span>${esc(t('level.' + q.level))}</span><span>${esc(categoryLabel(q))}</span><span>${esc(t('game.maxPts', { n: formatPoints(maxPoints(q)) }))}</span></div>
      <p class="q">${esc(q.question)}</p>
      ${q.type === 'multi' ? `<p class="note">${esc(t('game.multi'))}</p>` : ''}
    </article>
    <p class="muted small" style="margin:-4px 0 14px">${esc(t('multi.readAloud', { nick: answerer.nick }))}</p>
    ${gradeBlock}
    <div class="panel">
      <h3>${esc(t('result.explanation'))}</h3>
      <p>${esc(q.explanation)}</p>
      <p class="source" style="margin-top:12px"><b>${esc(t('result.source'))}:</b> ${esc(q.source)}</p>
    </div>
    <p class="form-error" id="m-grade-error" role="alert"></p>
    <button class="btn primary" data-action="m-confirm">${esc(t('multi.confirm'))}</button>`);
}

function updatePts() {
  $('#pts').textContent = t('result.points', { p: formatPoints(ms.grade.points) });
  const err = $('#m-grade-error');
  if (err) err.textContent = '';
}

function setVerdict(v) {
  ms.grade = multi.gradeByAsker(ms.question, { verdict: v });
  $$('.verdict button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  updatePts();
}

function toggleItem() {
  ms.grade = multi.gradeByAsker(ms.question, { found: $$('.items input').map((i) => i.checked) });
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
      <button class="btn primary" data-action="m-again">${esc(t('multi.again'))}</button>
      <button class="btn" data-action="rankings">${esc(t('summary.rankings'))}</button>
      <button class="btn ghost" data-action="menu">${esc(t('summary.menu'))}</button>
    </div>`);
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
  'm-again': () => startGame(ms.game.players.map((p) => ({ nick: p.nick, house: p.house })), ms.game.level),
};
