// Gra wieloosobowa: tury, brak powtórzeń, punktacja, zwycięzca/remis, zapis do rankingu.
import fs from 'fs';
import { setJsonLoader, localize, findQuestion } from '../js/core/questionBank.js';
import { setBackend } from '../js/core/backend.js';
import { createLocalBackend } from '../js/core/backends/localDb.js';
import * as multi from '../js/core/multiGame.js';
import * as repo from '../js/core/repository.js';

const root = new URL('../', import.meta.url).pathname;
setJsonLoader(async (p) => JSON.parse(fs.readFileSync(root + p)));
setBackend(createLocalBackend());
let fail = 0;
const check = (n, c) => { if (!c) { fail++; console.log('FAIL', n); } };

async function play(players, level, gradeFor) {
  const g = await multi.createMultiGame({ players, level, ownerNick: players[0].nick });
  while (!multi.isFinished(g)) {
    const turn = multi.currentTurn(g);
    const q = localize(await findQuestion(level, turn.qid), 'pl');
    const grade = multi.gradeByAsker(q, gradeFor(turn, q));
    await multi.commitTurn(g, q, grade);
  }
  return g;
}

// 3 graczy: A wszystko dobrze, B wszystko źle, C pełne odpowiedzi na wieloelementowe
const P3 = [{ nick: 'Lunatyk', house: 'ravenclaw' }, { nick: 'Łapa', house: 'gryffindor' }, { nick: 'Rogacz', house: 'gryffindor' }];
const g3 = await play(P3, 'medium', (turn, q) => q.type === 'multi'
  ? { found: q.items.map(() => turn.answerer !== 1) }
  : { verdict: turn.answerer === 1 ? 'wrong' : 'correct' });
check('30 tur', g3.turns.length === 30);
check('kolejność zadających', g3.turns.slice(0, 3).map((t) => `${t.answerer}>${t.asker}`).join() === '0>1,1>2,2>0');
check('brak powtórzeń pytań w grze', new Set(g3.turns.map((t) => t.qid)).size === 30);
check('B ma 0 pkt', g3.players[1].score === 0);
check('A ma > 20 pkt: ' + g3.players[0].score, g3.players[0].score >= 20);
const best = Math.max(...g3.players.map((p) => p.score));
check('zwycięzca = najwyższy wynik', multi.winners(g3).every((i) => g3.players[i].score === best));
check('zakończona i zapisana', g3.status === 'finished' && g3.recorded);
const lunatyk = await repo.getPlayer('Lunatyk');
check('gra 3-osobowa policzona', lunatyk.multi['3'].games === 1);
check('punkty w rankingu 3', lunatyk.multi['3'].points === g3.players[0].score);
const cup = repo.houseTotals(await repo.listPlayers());
check('Puchar Domów: ' + JSON.stringify(cup), cup.ravenclaw === g3.players[0].score && cup.gryffindor === g3.players[2].score);
check('widziane pytania zapisane per gracz', lunatyk.seen.medium.length === 10);

// 2 graczy: wygrywa Łapa; przerwanie i wznowienie
const P2 = [{ nick: 'Łapa', house: 'gryffindor' }, { nick: 'Lunatyk', house: 'ravenclaw' }];
const g2 = await multi.createMultiGame({ players: P2, level: 'easy', ownerNick: 'Łapa' });
check('20 tur', g2.turns.length === 20);
for (let i = 0; i < 5; i++) {
  const turn = multi.currentTurn(g2);
  const q = localize(await findQuestion('easy', turn.qid), 'pl');
  await multi.commitTurn(g2, q, multi.gradeByAsker(q, { verdict: turn.answerer === 0 ? 'correct' : 'partial', found: q.items.map(() => true) }));
}
const unf = await repo.listUnfinished('Lunatyk');
check('niedokończona gra widoczna u uczestnika', unf.some((g) => g.id === g2.id));
const resumed = await repo.loadGame(g2.id);
check('wznowienie od tury 6', resumed.turnIndex === 5);
while (!multi.isFinished(resumed)) {
  const turn = multi.currentTurn(resumed);
  const q = localize(await findQuestion('easy', turn.qid), 'pl');
  await multi.commitTurn(resumed, q, multi.gradeByAsker(q, { verdict: turn.answerer === 0 ? 'correct' : 'partial', found: q.items.map(() => true) }));
}
check('wygrywa Łapa', JSON.stringify(multi.winners(resumed)) === '[0]');
const lapa = await repo.getPlayer('Łapa');
check('wygrana w rankingu 2: ' + JSON.stringify(lapa.multi['2']), lapa.multi['2'].wins === 1 && lapa.multi['2'].games === 1);
check('ranking 2 graczy', repo.ranking(await repo.listPlayers(), '2')[0].nick === 'Łapa');
check('po zakończeniu brak na liście', !(await repo.listUnfinished('Lunatyk')).some((g) => g.id === g2.id));
// Remis: obaj 0 pkt – nikt nie dostaje wygranej
const gd = await play([{ nick: 'Neville', house: 'hufflepuff' }, { nick: 'Luna', house: 'ravenclaw' }], 'hard', (t, q) => ({ verdict: 'wrong', found: q.items.map(() => false) }));
check('remis', multi.winners(gd).length === 2);
const nev = await repo.getPlayer('Neville');
check('remis = brak wygranej', nev.multi['2'].wins === 0 && nev.multi['2'].games === 1);
console.log(fail ? fail + ' failures' : 'multiplayer: all passed');
