// Etap 4: Pomoc Hermiony (solo, jeden telefon, online), kategorie, propozycje.
import fs from 'fs';
import { setJsonLoader, localize, findQuestion, loadLevel, countInCategory } from '../js/core/questionBank.js';
import { setBackend } from '../js/core/backend.js';
import { createLocalBackend } from '../js/core/backends/localDb.js';
import * as solo from '../js/core/soloGame.js';
import * as multi from '../js/core/multiGame.js';
import * as online from '../js/core/onlineGame.js';
import * as repo from '../js/core/repository.js';

const root = new URL('../', import.meta.url).pathname;
setJsonLoader(async (p) => JSON.parse(fs.readFileSync(root + p)));
setBackend(createLocalBackend());
let fail = 0;
const check = (n, c) => { if (!c) { fail++; console.log('FAIL', n); } };

// --- solo: kategoria + podpowiedź ---
const n = await countInCategory('easy', 'spells');
const g = await solo.createSoloGame({ nick: 'Hermiona', house: 'gryffindor', level: 'easy', category: 'spells' });
const easy = await loadLevel('easy');
check(`kategoria: same zaklęcia (${g.questionIds.length}/${n})`, g.questionIds.length === Math.min(10, n) && g.questionIds.every((id) => easy.find((q) => q.id === id).category === 'spells'));
check('podpowiedź dostępna', solo.hintAvailable(g));
await solo.useHint(g);
check('podpowiedź aktywna przy tym pytaniu', solo.hintActive(g));
let q = localize(await findQuestion('easy', solo.currentQuestionId(g)), 'pl');
let grade = solo.proposeGrade(q, q.answer, solo.hintActive(g));
check('połowa punktów: ' + grade.points, grade.points === 0.5 && grade.hintUsed);
check('nie można podwyższyć mimo podpowiedzi', solo.gradeFromVerdict(q, 'correct', grade.hintUsed, grade).points === 0.5);
await solo.commitAnswer(g, q, q.answer, grade);
check('drugi raz niedostępna', !solo.hintAvailable(g) && !solo.hintActive(g));
q = localize(await findQuestion('easy', solo.currentQuestionId(g)), 'pl');
check('następne pytanie za pełne punkty', solo.proposeGrade(q, q.answer, solo.hintActive(g)).points === 1);
check('wynik zapisany z flagą', g.results[0].hintUsed === true);

// --- jeden telefon: raz na grę dla każdego gracza ---
const mg = await multi.createMultiGame({ players: [{ nick: 'Ron', house: 'gryffindor' }, { nick: 'Luna', house: 'ravenclaw' }], level: 'medium', ownerNick: 'Ron' });
check('Ron może', multi.hintAvailable(mg));
multi.useHint(mg);
check('aktywna w turze 1', multi.hintActive(mg));
let mq = localize(await findQuestion('medium', multi.currentTurn(mg).qid), 'pl');
let mgr = multi.gradeByAsker(mq, mq.type === 'multi' ? { found: mq.items.map(() => true) } : { verdict: 'correct' }, multi.hintActive(mg));
check('połowa w turze z pomocą', mgr.points === (mq.type === 'multi' ? 1.5 : 1));
await multi.commitTurn(mg, mq, mgr);
check('Luna może (inny gracz)', multi.hintAvailable(mg) && !multi.hintActive(mg));
mq = localize(await findQuestion('medium', multi.currentTurn(mg).qid), 'pl');
await multi.commitTurn(mg, mq, multi.gradeByAsker(mq, { verdict: 'wrong', found: mq.items.map(() => false) }));
check('Ron już nie może', !multi.hintAvailable(mg));

// --- online: prośba o pomoc zapisana w pokoju ---
const room = await online.createRoom({ host: { nick: 'Ginny', house: 'gryffindor' }, size: 2, level: 'hard', category: 'film_vs_book' });
await online.joinRoom(room.id, { nick: 'Dean', house: 'gryffindor' });
const og = await online.startRoom(room.id);
const hard = await loadLevel('hard');
check('pokój z kategorią', og.turns.every((t) => hard.find((x) => x.id === t.qid).category === 'film_vs_book'));
await online.requestHint(room.id, 0);
await online.requestHint(room.id, 0);
const after = await repo.loadGame(room.id);
check('pomoc online aktywna', multi.hintActive(after) && after.players[0].hintUsed);
await online.requestHint(room.id, 5);
check('prośba o starą turę ignorowana', (await repo.loadGame(room.id)).hintTurn === 0);

// --- propozycje ---
await repo.addProposal({ question: 'Jak ma na imię sowa Rona?', answer: 'Świstoświnka', level: 'medium', category: 'creatures', source: 'Więzień Azkabanu', lang: 'pl', nick: 'Ginny', house: 'gryffindor' });
const list = await repo.listProposals();
check('propozycja zapisana', list.length === 1 && list[0].answer === 'Świstoświnka' && list[0].createdAt);
console.log(fail ? fail + ' failures' : 'stage 4: all passed');
process.exit(0);
