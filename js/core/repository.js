// Wspólne dane gry: gracze (punkty, historia pytań), zapisane gry, Puchar Domów.
// Struktura w bazie:
//   players/<id>  – jeden dokument na nick (sumy punktów, punkty dla domów, widziane pytania)
//   games/<id>    – jedna gra (stan rozgrywki; status 'active' = niedokończona)

import { getBackend } from './backend.js';
import { nickKey, HOUSES } from './profile.js';

const LEVELS = ['easy', 'medium', 'hard'];

/** Bezpieczny identyfikator dokumentu z nicku (bez spacji i polskich znaków). */
export function playerId(nick) {
  const key = nickKey(nick);
  let out = '';
  for (const ch of key) {
    if (/[a-z0-9_-]/.test(ch)) out += ch;
    else for (const b of new TextEncoder().encode(ch)) out += '~' + b.toString(16).padStart(2, '0');
  }
  return out || 'anon';
}

function emptyPlayer(nick, house) {
  const now = new Date().toISOString();
  return {
    nick,
    house,
    createdAt: now,
    updatedAt: now,
    solo: Object.fromEntries(LEVELS.map((l) => [l, { points: 0, games: 0 }])),
    multi: { 2: { wins: 0, points: 0, games: 0 }, 3: { wins: 0, points: 0, games: 0 } },
    housePoints: Object.fromEntries(HOUSES.map((h) => [h, 0])),
    seen: Object.fromEntries(LEVELS.map((l) => [l, []])),
  };
}

/** Uzupełnia brakujące pola (np. dokument z wcześniejszej wersji aplikacji). */
function normalizePlayer(data, nick, house) {
  const base = emptyPlayer(nick, house);
  if (!data || typeof data !== 'object') return base;
  const p = { ...base, ...data };
  p.solo = { ...base.solo, ...(data.solo || {}) };
  p.multi = { ...base.multi, ...(data.multi || {}) };
  p.housePoints = { ...base.housePoints, ...(data.housePoints || {}) };
  p.seen = { ...base.seen, ...(data.seen || {}) };
  if (!p.nick) p.nick = nick;
  if (!HOUSES.includes(p.house)) p.house = house;
  return p;
}

const round1 = (n) => Math.round(n * 10) / 10;
const playerPath = (nick) => `players/${playerId(nick)}`;

/**
 * Odczyt-modyfikacja-zapis dokumentu gracza jako jedna operacja
 * (transakcja w Firebase, blokada w bazie Claude) – punkty się nie gubią.
 * `change` może zostać wywołane ponownie, więc musi zależeć tylko od `p`.
 */
async function updatePlayer(nick, house, change) {
  return getBackend().transform(playerPath(nick), (data) => {
    const p = normalizePlayer(data, nick, house);
    change(p);
    p.updatedAt = new Date().toISOString();
    return p;
  });
}

// ---------- gracze ----------

export async function getPlayer(nick) {
  const data = await getBackend().get(playerPath(nick));
  return data ? normalizePlayer(data, nick, data.house) : null;
}

/** Zakłada gracza albo aktualizuje jego nick (wielkość liter) i dom. */
export async function ensurePlayer(nick, house) {
  return updatePlayer(nick, house, (p) => {
    p.nick = nick;
    p.house = house;
  });
}

export async function listPlayers() {
  const rows = await getBackend().query('players');
  return rows.map((r) => normalizePlayer(r.data, r.data.nick || r.id, r.data.house));
}

// ---------- pytania już widziane (bez powtórzeń per nick) ----------

export async function getSeen(nick, level) {
  const p = await getPlayer(nick);
  return p ? p.seen[level] || [] : [];
}

export async function setSeen(nick, house, level, ids) {
  await updatePlayer(nick, house, (p) => {
    p.seen[level] = [...new Set(ids)];
  });
}

// ---------- gry (pauza / wznawianie) ----------

export async function saveGame(game) {
  game.updatedAt = new Date().toISOString();
  await getBackend().set(`games/${game.id}`, game);
}

export async function loadGame(id) {
  return getBackend().get(`games/${id}`);
}

/** Zmiana stanu gry jako jedna operacja (dwa telefony mogą pisać jednocześnie). */
export async function transformGame(id, change) {
  return getBackend().transform(`games/${id}`, (data) => {
    const next = change(data);
    if (next) next.updatedAt = new Date().toISOString();
    return next;
  });
}

/** Obserwuje grę na żywo; zwraca funkcję wyłączającą. */
export function watchGame(id, onData, onError) {
  return getBackend().watch(`games/${id}`, onData, onError);
}

export async function deleteGame(id) {
  await getBackend().remove(`games/${id}`);
}

/**
 * Niedokończone gry, w których gracz bierze udział (solo i wieloosobowe), od najnowszej.
 * Starsze gry solo nie mają listy uczestników, więc szukamy też po właścicielu.
 */
export async function listUnfinished(nick) {
  const id = playerId(nick);
  const be = getBackend();
  const [asParticipant, asOwner] = await Promise.all([
    be.query('games', [['participantIds', 'array-contains', id]]),
    be.query('games', [['ownerId', '==', id]]),
  ]);
  // Filtry po jednym polu nie wymagają dodatkowych indeksów w Firebase; status sprawdzamy tutaj.
  const byId = new Map();
  for (const r of [...asParticipant, ...asOwner]) if (r.data.status === 'active') byId.set(r.id, r.data);
  return [...byId.values()].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

// ---------- wyniki ----------

/**
 * Dopisuje wynik zakończonej gry solo do sum gracza i do puli jego domu.
 * Gra jest oznaczana jako zapisana, więc ponowne wywołanie nic nie dubluje.
 */
export async function recordSoloResult(game) {
  if (game.recorded) return null;
  const { nick, house } = game.player;
  const player = await updatePlayer(nick, house, (p) => {
    if ((p.recordedGames || []).includes(game.id)) return; // już policzona
    const s = p.solo[game.level] || { points: 0, games: 0 };
    s.points = round1(s.points + game.score);
    s.games += 1;
    p.solo[game.level] = s;
    p.housePoints[house] = round1((p.housePoints[house] || 0) + game.score);
    p.recordedGames = [...(p.recordedGames || []), game.id].slice(-50);
  });
  game.recorded = true;
  game.status = 'finished';
  await saveGame(game);
  return player;
}

/**
 * Dopisuje wynik zakończonej gry wieloosobowej: każdemu graczowi punkty i rozegraną grę
 * w rankingu 2 albo 3 graczy, zwycięzcy – wygraną, a domom – punkty graczy.
 * Remis na pierwszym miejscu: nikt nie dostaje wygranej, punkty liczą się normalnie.
 */
export async function recordMultiResult(game, winnerIndexes) {
  if (game.recorded) return;
  const board = String(game.players.length);
  const soleWinner = winnerIndexes.length === 1 ? winnerIndexes[0] : -1;
  for (let i = 0; i < game.players.length; i++) {
    const { nick, house, score } = game.players[i];
    await updatePlayer(nick, house, (p) => {
      if ((p.recordedGames || []).includes(game.id)) return; // już policzona
      const m = p.multi[board] || { wins: 0, points: 0, games: 0 };
      m.games += 1;
      m.points = round1(m.points + score);
      if (i === soleWinner) m.wins += 1;
      p.multi[board] = m;
      p.housePoints[house] = round1((p.housePoints[house] || 0) + score);
      p.recordedGames = [...(p.recordedGames || []), game.id].slice(-50);
    });
  }
  game.recorded = true;
  game.status = 'finished';
  await saveGame(game);
}

// ---------- propozycje pytań od graczy ----------

/** Zapisuje propozycję pytania na liście do sprawdzenia (nie trafia od razu do gry). */
export async function addProposal(p) {
  const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const doc = {
    id,
    question: String(p.question).trim().slice(0, 500),
    answer: String(p.answer).trim().slice(0, 500),
    level: p.level,
    category: p.category,
    source: String(p.source || '').trim().slice(0, 300),
    lang: p.lang,
    nick: p.nick,
    house: p.house,
    createdAt: new Date().toISOString(),
  };
  await getBackend().set(`proposals/${id}`, doc);
  return doc;
}

export async function listProposals() {
  const rows = await getBackend().query('proposals');
  return rows.map((r) => r.data).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

/** Suma punktów każdego domu (Puchar Domów). */
export function houseTotals(players) {
  const totals = Object.fromEntries(HOUSES.map((h) => [h, 0]));
  for (const p of players) for (const h of HOUSES) totals[h] = round1(totals[h] + (Number(p.housePoints[h]) || 0));
  return totals;
}

/** Ranking: 'easy' | 'medium' | 'hard' | '2' | '3'. */
export function ranking(players, board) {
  if (LEVELS.includes(board)) {
    return players
      .map((p) => ({ nick: p.nick, house: p.house, points: p.solo[board].points, games: p.solo[board].games }))
      .filter((r) => r.games > 0)
      .sort((a, b) => b.points - a.points || a.nick.localeCompare(b.nick));
  }
  return players
    .map((p) => ({ nick: p.nick, house: p.house, wins: p.multi[board].wins, points: p.multi[board].points, games: p.multi[board].games }))
    .filter((r) => r.games > 0)
    .sort((a, b) => b.wins - a.wins || b.points - a.points || a.nick.localeCompare(b.nick));
}
