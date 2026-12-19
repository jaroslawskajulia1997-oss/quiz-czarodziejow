// Gra dla 2–3 osób na osobnych telefonach – bez kodu wyglądu.
// Pokój to dokument games/<KOD>: najpierw poczekalnia (status 'lobby'),
// potem zwykła gra wieloosobowa (status 'active' → 'finished').
// Każdy telefon obserwuje ten dokument na żywo; ocenę tury zapisuje tylko zadający.

import * as repo from './repository.js';
import * as multi from './multiGame.js';
import { nickKey } from './profile.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // bez 0/O i 1/I – łatwiej podyktować
export const CODE_LENGTH = 5;

export function normalizeCode(text) {
  return String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

function randomCode() {
  let c = '';
  for (let i = 0; i < CODE_LENGTH; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return c;
}

/** Indeks gracza o danym nicku w pokoju albo -1. */
export function playerIndex(game, nick) {
  return (game.players || []).findIndex((p) => nickKey(p.nick) === nickKey(nick));
}

/** Zakłada pokój i zwraca jego dokument. */
export async function createRoom({ host, size, level, category = 'all' }) {
  let code = randomCode();
  for (let i = 0; i < 5 && (await repo.loadGame(code)); i++) code = randomCode();
  const room = {
    id: code,
    mode: 'multi',
    transport: 'online',
    status: 'lobby',
    createdAt: new Date().toISOString(),
    ownerId: repo.playerId(host.nick),
    participantIds: [repo.playerId(host.nick)],
    size,
    level,
    category,
    players: [{ nick: host.nick, house: host.house, score: 0 }],
  };
  await repo.saveGame(room);
  return room;
}

/**
 * Dołącza gracza do pokoju. Ponowne dołączenie tej samej osoby (ten sam nick) jest dozwolone.
 * Błędy: 'not-found' | 'full' | 'started'.
 */
export async function joinRoom(code, me) {
  let error = null;
  const room = await repo.transformGame(code, (data) => {
    if (!data) { error = 'not-found'; return null; }
    if (playerIndex(data, me.nick) >= 0) return data;          // już jest w pokoju
    if (data.status !== 'lobby') { error = 'started'; return data; }
    if (data.players.length >= data.size) { error = 'full'; return data; }
    data.players.push({ nick: me.nick, house: me.house, score: 0 });
    data.participantIds = [...new Set([...(data.participantIds || []), repo.playerId(me.nick)])];
    return data;
  }).catch((e) => {
    if (!error) throw e;
    return null;
  });
  if (error) throw Object.assign(new Error(error), { code: error });
  if (!room) throw Object.assign(new Error('not-found'), { code: 'not-found' });
  return room;
}

/** Gospodarz usuwa gracza z poczekalni (np. gdy ktoś dołączył przez pomyłkę). */
export async function removeFromLobby(code, index) {
  return repo.transformGame(code, (data) => {
    if (!data || data.status !== 'lobby' || index === 0) return data;
    const [gone] = data.players.splice(index, 1);
    if (gone) data.participantIds = (data.participantIds || []).filter((id) => id !== repo.playerId(gone.nick));
    return data;
  });
}

/** Gospodarz rozpoczyna grę, gdy pokój jest pełny: losowanie pytań i ułożenie tur. */
export async function startRoom(code) {
  const room = await repo.loadGame(code);
  if (!room || room.status !== 'lobby') return room;
  if (room.players.length < room.size) throw Object.assign(new Error('not-full'), { code: 'not-full' });
  const game = await multi.buildMultiGame({
    id: code,
    players: room.players.map((p) => ({ nick: p.nick, house: p.house })),
    level: room.level,
    category: room.category || 'all',
    transport: 'online',
    ownerNick: room.players[0].nick,
  });
  game.createdAt = room.createdAt;
  game.size = room.size;
  await repo.saveGame(game);
  return game;
}

/**
 * Zadający zatwierdza ocenę tury. Zapis tylko wtedy, gdy tura nadal jest bieżąca
 * (chroni przed podwójnym zatwierdzeniem). Po ostatniej turze – zapis wyników.
 */
export async function commitOnlineTurn(code, expectedTurn, question, grade) {
  const updated = await repo.transformGame(code, (data) => {
    if (!data || data.status !== 'active' || data.turnIndex !== expectedTurn) return data;
    return multi.applyTurn(data, question, grade);
  });
  if (updated && updated.turnIndex >= updated.turns.length && !updated.recorded) {
    await repo.recordMultiResult(updated, multi.winners(updated));
  }
  return updated;
}

/** Odpowiadający (albo zadający) prosi o Pomoc Hermiony w bieżącej turze. */
export async function requestHint(code, expectedTurn) {
  return repo.transformGame(code, (data) => {
    if (!data || data.status !== 'active' || data.turnIndex !== expectedTurn) return data;
    multi.useHint(data);
    return data;
  });
}
