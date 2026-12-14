import fs from 'fs';
import { gradeSingle, gradeMulti } from '../js/core/matcher.js';
import { scoreMulti, scoreSingle } from '../js/core/scoring.js';
let fail = 0;
const check = (name, cond) => { if (!cond) { fail++; console.log('FAIL', name); } };
// 1) każda odpowiedź wzorcowa musi być oceniona jako poprawna
for (const lvl of ['easy','medium','hard']) {
  const d = JSON.parse(fs.readFileSync(`${new URL('../data/questions/', import.meta.url).pathname}${lvl}.json`));
  for (const q of d.questions) for (const lang of ['pl','en']) {
    const L = q[lang];
    if (q.type === 'multi') {
      const r = gradeMulti(L.answer, L.items);
      check(`${q.id}/${lang} model multi ${r.found}`, r.found.every(Boolean));
      const lab = gradeMulti(L.items.map(i=>i.label).join(', '), L.items);
      check(`${q.id}/${lang} labels`, lab.found.every(Boolean));
      check(`${q.id}/${lang} empty`, gradeMulti('', L.items).found.every(f=>!f));
      check(`${q.id}/${lang} junk`, gradeMulti('nie wiem zupełnie', L.items).found.every(f=>!f));
    } else {
      check(`${q.id}/${lang} model`, gradeSingle(L.answer, [L.answer, ...L.accept]).verdict === 'correct');
      for (const a of L.accept) check(`${q.id}/${lang} accept ${a}`, gradeSingle(a, [L.answer, ...L.accept]).verdict === 'correct');
      check(`${q.id}/${lang} junk`, gradeSingle('nie mam pojęcia', [L.answer, ...L.accept]).verdict === 'wrong');
    }
  }
}
// 2) literówki, odmiana, liczby
const cases = [
  ['Gryfindorr', ['Gryffindor'], 'correct'],
  ['do gryffindoru', ['Gryffindor'], 'correct'],
  ['szesc', ['6'], 'correct'],
  ['sześć horkruksów', ['6'], 'correct'],
  ['7', ['6','sześć'], 'wrong'],
  ['Zgredka', ['Zgredek'], 'correct'],
  ['Expeliarmus', ['Expelliarmus'], 'correct'],
  ['Tom Riddle', ['Tom Marvolo Riddle'], 'partial'],
  ['peron 9 3/4', ['9 i 3/4'], 'correct'],
  ['dziewiec i trzy czwarte', ['9 i 3/4', '9 3/4'], 'correct'],
  ['Snape', ['Severus Snape'], 'partial'],
  ['Slytherin', ['Gryffindor'], 'wrong'],
  ['Hufflepuff', ['Gryffindor'], 'wrong'],
  ['Ravenclaw', ['Gryffindor'], 'wrong'],
];
for (const [a, v, exp] of cases) { const r = gradeSingle(a, v); check(`case ${a} → ${r.verdict} (${r.similarity.toFixed(2)})`, r.verdict === exp); }
const items = [{label:'Dziennik Toma Riddle\'a',accept:['dziennik','pamiętnik']},{label:'Pierścień',accept:['pierścień']},{label:'Medalion',accept:['medalion']},{label:'Puchar',accept:['puchar','czara']},{label:'Diadem',accept:['diadem']},{label:'Nagini',accept:['wąż','węża','nagini']}];
const r = gradeMulti('pamiętnik, pierscien, medalionu, czarę Hufflepuff i węża', items);
check('multi inflection '+r.found, r.found.join() === 'true,true,true,true,false,true');
// 3) punktacja
check('multi 5/6 medium', scoreMulti('medium',5,6) === 1.7);
check('multi full medium', scoreMulti('medium',6,6) === 3);
check('single partial hard', scoreSingle('hard','partial') === 1.5);
check('hint', scoreSingle('easy','correct',true) === 0.5);
console.log(fail ? `${fail} failures` : 'all passed');
