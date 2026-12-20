// Logika gry dla 2–3 osób – bez kodu wyglądu.
// Gracze na zmianę zadają sobie pytania: zadający widzi pytanie i odpowiedź wzorcową,
// czyta pytanie na głos i ocenia odpowiedź przeciwnika (dobrze / częściowo / źle).
// Stan gry to zwykły JSON zapisywany po każdej turze (pauza i wznawianie),
// a w kolejnej wersji posłuży też do gry na osobnych telefonach.
import { QUESTIONS_PER_ROUND, maxPoints } from './scoring.js';
import { drawQuestionIds, countInCategory } from './questionBank.js';
import { gradeFromVerdict, gradeFromFound } from './soloGame.js';
import * as repo from './repository.js';

/**
 * @param {{nick:string, house:string}[]} players – 2 lub 3 graczy, w kolejności tur
 * @param {'local'|'online'} transport – jeden telefon albo osobne telefony
 */
export async function createMultiGame(opts) {
  const game = await buildMultiGame(opts);
  try {
    await repo.saveGame(game);
  } catch (e) {
    // Gra na jednym telefonie działa i bez zapisu – tracimy tylko możliwość wznowienia.
    console.error('Nie udało się zapisać nowej gry', e);
    game.unsaved = true;
  }
  return game;
}

/** Losuje pytania i układa tury, bez zapisu (używane też przez pokoje online). */
export async function buildMultiGame({ players, level, category = 'all', transport = 'local', ownerNick, id }) {
  if (players.length < 2 || players.length > 3) throw new Error('Gra wieloosobowa wymaga 2 lub 3 graczy');
  const n = players.length;
  const poolSize = await countInCategory(level, category);
  if (!poolSize) throw Object.assign(new Error('Brak pytań w tej kategorii'), { code: 'no-questions' });
  // Każdy gracz dostaje tyle samo pytań: 10 albo mniej, gdy kategoria jest mała.
  const count = Math.min(QUESTIONS_PER_ROUND, poolSize);
  const perPlayer = [];
  const taken = [];
  for (const p of players) {
    // Historia pytań jest pomocnicza – błąd bazy nie może zablokować gry.
    let seen = [];
    try { seen = await repo.getSeen(p.nick, level); } catch (e) { console.error('getSeen', e); }
    // Najpierw pytania, których nikt inny w tej grze nie dostał…
    let draw = await drawQuestionIds({ level, category, count, seen, exclude: taken });
    // …a w małej kategorii dobieramy brakujące, nawet jeśli dostał je już ktoś inny.
    if (draw.ids.length < count) {
      const more = await drawQuestionIds({ level, category, count, seen: draw.seen, exclude: draw.ids });
      draw = { ids: [...draw.ids, ...more.ids].slice(0, count), seen: more.seen };
    }
    perPlayer.push(draw.ids);
    taken.push(...draw.ids);
    try { await repo.setSeen(p.nick, p.house, level, draw.seen); } catch (e) { console.error('setSeen', e); }
  }
  // Kolejność tur: A odpowiada (pyta B), B odpowiada (pyta C lub A), …
  const turns = [];
  const rounds = Math.min(...perPlayer.map((ids) => ids.length));
  for (let k = 0; k < rounds; k++) {
    for (let i = 0; i < n; i++) turns.push({ answerer: i, asker: (i + 1) % n, qid: perPlayer[i][k] });
  }
  const game = {
    id: id || 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    mode: 'multi',
    transport,
    createdAt: new Date().toISOString(),
    ownerId: repo.playerId(ownerNick || players[0].nick),
    participantIds: players.map((p) => repo.playerId(p.nick)),
    level,
    category,
    players: players.map((p) => ({ nick: p.nick, house: p.house, score: 0, hintUsed: false })),
    hintTurn: -1,
    turns,
    turnIndex: 0,
    results: [], // { turn, qid, answerer, asker, verdict, found, points, max }
    status: 'active',
  };
  return game;
}

export function currentTurn(game) {
  return game.turns[game.turnIndex] || null;
}

export function isFinished(game) {
  return game.status === 'finished' || game.turnIndex >= game.turns.length;
}

/** Ocena wystawiona przez zadającego (bez ograniczeń – ocenia drugi gracz). */
export function gradeByAsker(question, { verdict, found }, hintUsed = false) {
  if (question.type === 'multi') return gradeFromFound(question, found, hintUsed);
  return gradeFromVerdict(question, verdict, hintUsed);
}

// ---------- Pomoc Hermiony: raz na grę dla każdego gracza, pytanie za połowę punktów ----------

/** Czy odpowiadający w bieżącej turze może jeszcze poprosić o pomoc. */
export function hintAvailable(game) {
  const turn = currentTurn(game);
  return !!turn && !game.players[turn.answerer].hintUsed && game.hintTurn !== game.turnIndex;
}

/** Czy w bieżącej turze podpowiedź jest odsłonięta. */
export function hintActive(game) {
  return game.hintTurn === game.turnIndex;
}

/** Odsłania podpowiedź w bieżącej turze (bez zapisu). Zwraca true, jeśli jest aktywna. */
export function useHint(game) {
  if (hintActive(game)) return true;
  if (!hintAvailable(game)) return false;
  game.players[currentTurn(game).answerer].hintUsed = true;
  game.hintTurn = game.turnIndex;
  return true;
}

/** Dopisuje ocenę bieżącej tury do stanu gry (bez zapisu). */
export function applyTurn(game, question, grade) {
  const turn = currentTurn(game);
  game.results.push({
    turn: game.turnIndex,
    qid: turn.qid,
    answerer: turn.answerer,
    asker: turn.asker,
    verdict: grade.verdict,
    found: grade.found,
    points: grade.points,
    max: grade.max ?? maxPoints(question),
    hintUsed: !!grade.hintUsed,
  });
  game.players.forEach((p, i) => {
    p.score = Math.round(game.results.filter((r) => r.answerer === i).reduce((s, r) => s + r.points, 0) * 10) / 10;
  });
  game.turnIndex += 1;
  return game;
}

/** Zatwierdza ocenę bieżącej tury (jeden telefon), zapisuje stan; po ostatniej turze zapisuje wyniki. */
export async function commitTurn(game, question, grade) {
  applyTurn(game, question, grade);
  try {
    if (game.turnIndex >= game.turns.length) await repo.recordMultiResult(game, winners(game));
    else await repo.saveGame(game);
    return { saved: true };
  } catch (e) {
    console.error('Zapis gry nie powiódł się', e);
    if (game.turnIndex >= game.turns.length) game.status = 'finished';
    return { saved: false };
  }
}

/** Gracze od najlepszego wyniku: [{ index, nick, house, score }]. */
export function standings(game) {
  return game.players
    .map((p, index) => ({ index, ...p }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
}

/** Indeksy graczy z najwyższym wynikiem (więcej niż jeden = remis). */
export function winners(game) {
  const best = Math.max(...game.players.map((p) => p.score));
  return game.players.map((p, i) => (p.score === best ? i : -1)).filter((i) => i >= 0);
}
