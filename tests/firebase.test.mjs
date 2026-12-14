// Test adaptera Firebase na atrapie SDK (bez sieci).
import { createFirebaseBackend } from '../js/core/backends/firebaseDb.js';
import { setBackend } from '../js/core/backend.js';
import * as repo from '../js/core/repository.js';

const store = new Map();
let txQueue = Promise.resolve();
const snap = (path) => ({ id: path.split('/').pop(), exists: () => store.has(path), data: () => store.get(path) });
let mode = 'named'; // 'named': działa tylko baza „default”; 'denied': reguły blokują
const fs = {
  getFirestore: (_app, id = '(default)') => ({ id }),
  limit: (n) => ({ limit: n }),
  doc: (_db, path) => ({ path }),
  collection: (db, path) => ({ path, db }),
  where: (f, op, v) => ({ f, op, v }),
  query: (col, ...w) => ({ col: col.path, db: col.db, w: w.filter((x) => x.f) }),
  getDoc: async (ref) => snap(ref.path),
  setDoc: async (ref, d) => { if (JSON.stringify(d).includes('undefined')) throw new Error('undefined'); store.set(ref.path, structuredClone(d)); },
  deleteDoc: async (ref) => { store.delete(ref.path); },
  getDocs: async (q) => {
    if (q.db && q.db.id === '(default)' && mode === 'named') return new Promise(() => {}); // nigdy nie odpowiada
    if (mode === 'denied') throw Object.assign(new Error('denied'), { code: 'permission-denied' });
    return ({ docs: [...store.keys()].filter((k) => k.startsWith(q.col + '/') && k.split('/').length === 2)
    .filter((k) => q.w.every(({ f, op, v }) => op === '==' && store.get(k)[f] === v)).map(snap) });
  },
  // transakcje wykonywane po kolei, jak w Firestore (z ponowieniem przy konflikcie)
  runTransaction: (_db, fn) => (txQueue = txQueue.then(async () => {
    const writes = [];
    const res = await fn({ get: async (ref) => snap(ref.path), set: (ref, d) => writes.push([ref.path, d]) });
    for (const [p, d] of writes) store.set(p, structuredClone(d));
    return res;
  })),
};
let fail = 0;
const check = (n, c) => { if (!c) { fail++; console.log('FAIL', n); } };
const sdk = { app: { initializeApp: () => ({}) }, fs };

mode = 'denied';
try { await createFirebaseBackend({ projectId: 'test' }, sdk); check('denied should throw', false); }
catch (e) { check('denied code ' + e.code, e.code === 'permission-denied'); }

mode = 'named';
const t0 = Date.now();
const be = await createFirebaseBackend({ projectId: 'test' }, sdk);
check('picked named db: ' + be.label, be.label.endsWith('· default'));
console.log('probe took', Date.now() - t0, 'ms');
setBackend(be);

await repo.ensurePlayer('Łapa', 'gryffindor');
await repo.ensurePlayer('Lunatyk', 'ravenclaw');
await repo.setSeen('Łapa', 'gryffindor', 'easy', ['e001', 'e002']);
const mk = (id, nick, house, level, score) => ({ id, mode: 'solo', ownerId: repo.playerId(nick), level, player: { nick, house }, score, status: 'active', questionIds: [], index: 10, results: [] });
// dwie gry kończą się jednocześnie
await Promise.all([repo.recordSoloResult(mk('g1', 'Łapa', 'gryffindor', 'easy', 7)), repo.recordSoloResult(mk('g2', 'Łapa', 'gryffindor', 'easy', 4.5))]);
const g3 = mk('g3', 'Lunatyk', 'ravenclaw', 'hard', 12);
await repo.recordSoloResult(g3);
await repo.recordSoloResult(g3); // ponowne wywołanie nie dubluje
await repo.saveGame(mk('g4', 'Lunatyk', 'ravenclaw', 'medium', 2));
const lapa = await repo.getPlayer('łapa');
check('sum easy ' + lapa.solo.easy.points, lapa.solo.easy.points === 11.5 && lapa.solo.easy.games === 2);
check('seen kept', lapa.seen.easy.length === 2);
const players = await repo.listPlayers();
const cup = repo.houseTotals(players);
check('cup ' + JSON.stringify(cup), cup.gryffindor === 11.5 && cup.ravenclaw === 12);
check('ranking', repo.ranking(players, 'hard')[0].nick === 'Lunatyk');
const unf = await repo.listUnfinished('Lunatyk');
check('unfinished ' + unf.length, unf.length === 1 && unf[0].id === 'g4');
await repo.deleteGame('g4');
check('deleted', (await repo.listUnfinished('Lunatyk')).length === 0);
check('player id', repo.playerId('Łapa') === '~c5~82apa');
console.log(fail ? fail + ' failures' : 'firebase adapter: all passed');
