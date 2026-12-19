// Pokoje online: tworzenie, dołączanie, start, zatwierdzanie tur, ochrona przed podwójnym zapisem.
import fs from 'fs';
import { setJsonLoader, localize, findQuestion } from '../js/core/questionBank.js';
import { setBackend } from '../js/core/backend.js';
import { createLocalBackend } from '../js/core/backends/localDb.js';
import * as online from '../js/core/onlineGame.js';
import * as multi from '../js/core/multiGame.js';
import * as repo from '../js/core/repository.js';

const root = new URL('../', import.meta.url).pathname;
setJsonLoader(async (p) => JSON.parse(fs.readFileSync(root + p)));
setBackend(createLocalBackend());
let fail = 0;
const check = (n, c) => { if (!c) { fail++; console.log('FAIL', n); } };
const err = async (fn) => { try { await fn(); return null; } catch (e) { return e.code; } };

const A = { nick: 'Lunatyk', house: 'ravenclaw' }, B = { nick: 'Łapa', house: 'gryffindor' }, C = { nick: 'Rogacz', house: 'gryffindor' };
const room = await online.createRoom({ host: A, size: 2, level: 'hard' });
check('kod 5 znaków ' + room.id, /^[A-Z2-9]{5}$/.test(room.id));
check('nieistniejący pokój', (await err(() => online.joinRoom('ZZZZZ', B))) === 'not-found');
await online.joinRoom(room.id, B);
check('ponowne dołączenie tej samej osoby', (await err(() => online.joinRoom(room.id, { nick: 'łapa', house: 'gryffindor' }))) === null);
check('pokój pełny', (await err(() => online.joinRoom(room.id, C))) === 'full');
const lobby = await repo.loadGame(room.id);
check('2 graczy w poczekalni', lobby.players.length === 2 && lobby.status === 'lobby');

const game = await online.startRoom(room.id);
check('gra wystartowała', game.status === 'active' && game.turns.length === 20 && game.transport === 'online');
check('dołączenie po starcie odrzucone', (await err(() => online.joinRoom(room.id, C))) === 'started');
check('powrót uczestnika po starcie OK', (await err(() => online.joinRoom(room.id, B))) === null);
check('pokój na liście niedokończonych u gościa', (await repo.listUnfinished('Łapa')).some((g) => g.id === room.id));

let g = await repo.loadGame(room.id);
// podwójne zatwierdzenie tej samej tury liczy się raz
const q0 = localize(await findQuestion('hard', g.turns[0].qid), 'pl');
const grade0 = multi.gradeByAsker(q0, q0.type === 'multi' ? { found: q0.items.map(() => true) } : { verdict: 'correct' });
await online.commitOnlineTurn(room.id, 0, q0, grade0);
await online.commitOnlineTurn(room.id, 0, q0, grade0);
g = await repo.loadGame(room.id);
check('podwójne zatwierdzenie = jedna tura', g.turnIndex === 1 && g.results.length === 1);
check('punkty Lunatyka', g.players[0].score === grade0.points);

while (g.turnIndex < g.turns.length) {
  const q = localize(await findQuestion('hard', g.turns[g.turnIndex].qid), 'pl');
  const gr = multi.gradeByAsker(q, q.type === 'multi' ? { found: q.items.map(() => false) } : { verdict: 'wrong' });
  g = await online.commitOnlineTurn(room.id, g.turnIndex, q, gr);
}
g = await repo.loadGame(room.id);
check('gra zakończona i zapisana', g.status === 'finished' && g.recorded);
const lun = await repo.getPlayer('Lunatyk');
check('wygrana Lunatyka w rankingu 2', lun.multi['2'].wins === 1);
check('punkty w Pucharze Domów', lun.housePoints.ravenclaw === g.players[0].score);

// obserwowanie dokumentu
let seen = null;
const stop = repo.watchGame(room.id, (d) => { seen = d; });
await new Promise((r) => setTimeout(r, 50));
stop();
check('watch zwraca stan pokoju', seen && seen.id === room.id);
console.log(fail ? fail + ' failures' : 'online rooms: all passed');
process.exit(0);
