// Logika rozgrywki solo – bez żadnego kodu wyglądu.
// Stan gry to zwykły obiekt JSON zapisywany w bazie po każdej odpowiedzi,
// więc grę można przerwać i wznowić później (także na innym urządzeniu).
import { gradeSingle, gradeMulti } from './matcher.js';
import { scoreSingle, scoreMulti, verdictFromCount, maxPoints, QUESTIONS_PER_ROUND } from './scoring.js';
import { drawQuestionIds } from './questionBank.js';
import * as repo from './repository.js';

export async function createSoloGame({ nick, house, level, category = 'all' }) {
  const seen = await repo.getSeen(nick, level);
  const draw = await drawQuestionIds({ level, category, count: QUESTIONS_PER_ROUND, seen });
  // Pytania oznaczamy jako widziane od razu przy losowaniu –
  // dzięki temu nie wrócą także wtedy, gdy gra zostanie wznowiona gdzie indziej.
  await repo.setSeen(nick, house, level, draw.seen);
  const game = {
    id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    mode: 'solo',
    createdAt: new Date().toISOString(),
    ownerId: repo.playerId(nick),
    level,
    category,
    player: { nick, house },
    questionIds: draw.ids,
    index: 0,
    results: [],      // { id, answer, verdict, found, points, max, hintUsed }
    score: 0,
    status: 'active', // 'active' (w toku / wstrzymana) | 'finished'
  };
  await repo.saveGame(game);
  return game;
}

export function currentQuestionId(game) {
  return game.questionIds[game.index] ?? null;
}

/**
 * Automatyczna propozycja oceny dla zlokalizowanego pytania.
 * Zwraca { verdict, found, points, max }.
 */
export function proposeGrade(question, answer, hintUsed = false) {
  if (question.type === 'multi') {
    const { found } = gradeMulti(answer, question.items);
    return gradeFromFound(question, found, hintUsed);
  }
  const { verdict } = gradeSingle(answer, [question.answer, ...question.accept]);
  return {
    verdict,
    found: null,
    points: scoreSingle(question.level, verdict, hintUsed),
    max: maxPoints(question),
  };
}

/** Przelicza ocenę wieloelementową po ręcznej korekcie zaznaczeń. */
export function gradeFromFound(question, found, hintUsed = false) {
  const count = found.filter(Boolean).length;
  return {
    verdict: verdictFromCount(count, found.length),
    found,
    points: scoreMulti(question.level, count, found.length, hintUsed),
    max: maxPoints(question),
  };
}

/** Przelicza ocenę pojedynczą po ręcznej korekcie werdyktu. */
export function gradeFromVerdict(question, verdict, hintUsed = false) {
  return { verdict, found: null, points: scoreSingle(question.level, verdict, hintUsed), max: maxPoints(question) };
}

/**
 * Zatwierdza ocenę bieżącego pytania, przechodzi dalej i zapisuje stan.
 * Po ostatnim pytaniu dopisuje wynik do rankingu i Pucharu Domów.
 * Zwraca { saved: boolean } – false, gdy zapis w bazie się nie udał.
 */
export async function commitAnswer(game, question, answer, grade, hintUsed = false) {
  game.results.push({
    id: question.id,
    answer,
    verdict: grade.verdict,
    found: grade.found,
    points: grade.points,
    max: grade.max,
    hintUsed,
  });
  game.score = Math.round(game.results.reduce((s, r) => s + r.points, 0) * 10) / 10;
  game.index += 1;
  const finished = game.index >= game.questionIds.length;
  try {
    if (finished) await repo.recordSoloResult(game);
    else await repo.saveGame(game);
    return { saved: true };
  } catch (e) {
    console.error('Zapis gry nie powiódł się', e);
    if (finished) game.status = 'finished';
    return { saved: false };
  }
}

export function isFinished(game) {
  return game.status === 'finished' || game.index >= game.questionIds.length;
}

export function maxScore(game) {
  return Math.round(game.results.reduce((s, r) => s + r.max, 0) * 10) / 10;
}
