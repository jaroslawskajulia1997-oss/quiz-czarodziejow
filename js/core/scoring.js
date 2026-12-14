// Zasady punktacji – wszystkie liczby w jednym miejscu, łatwe do zmiany.

export const LEVEL_POINTS = { easy: 1, medium: 2, hard: 3 };

/** Odpowiedź „częściowo” w pytaniu z jedną odpowiedzią = połowa punktów. */
export const PARTIAL_FACTOR = 0.5;

/**
 * Pytania wieloelementowe: punkty proporcjonalne do liczby trafionych elementów,
 * a komplet dostaje bonus. Przy 0.5: poziom średni (2 pkt) → komplet = 3 pkt,
 * 5 z 6 elementów = 1,7 pkt.
 */
export const MULTI_FULL_BONUS = 0.5;

/** Pomoc Hermiony (etap 4): pytanie z podpowiedzią daje połowę punktów. */
export const HINT_FACTOR = 0.5;

/** Liczba pytań w rundzie na gracza. */
export const QUESTIONS_PER_ROUND = 10;

const round1 = (n) => Math.round(n * 10) / 10;

export function maxPoints(question) {
  const base = LEVEL_POINTS[question.level];
  return question.type === 'multi' ? round1(base * (1 + MULTI_FULL_BONUS)) : base;
}

/** verdict: 'correct' | 'partial' | 'wrong' */
export function scoreSingle(level, verdict, hintUsed = false) {
  const base = LEVEL_POINTS[level];
  const factor = verdict === 'correct' ? 1 : verdict === 'partial' ? PARTIAL_FACTOR : 0;
  return round1(base * factor * (hintUsed ? HINT_FACTOR : 1));
}

export function scoreMulti(level, foundCount, total, hintUsed = false) {
  const base = LEVEL_POINTS[level];
  if (!total || foundCount <= 0) return 0;
  let pts = base * (foundCount / total);
  if (foundCount >= total) pts = base * (1 + MULTI_FULL_BONUS);
  return round1(pts * (hintUsed ? HINT_FACTOR : 1));
}

/** Werdykt wynikający z liczby zaznaczonych elementów. */
export function verdictFromCount(foundCount, total) {
  if (foundCount >= total) return 'correct';
  if (foundCount > 0) return 'partial';
  return 'wrong';
}
