// Automatyczne porównywanie odpowiedzi gracza z odpowiedzią wzorcową.
//
// Tolerancja:
//  - wielkość liter, polskie znaki, interpunkcja (Ślimak = slimak),
//  - literówki (odległość Levenshteina zależna od długości słowa),
//  - odmiana (wspólny początek słowa: „horkruksów” ≈ „horkruks”),
//  - synonimy i warianty: lista „accept” w danych pytania,
//  - liczby słownie i cyfrą („sześć” = „6”).
// Wynik to tylko PROPOZYCJA oceny – gracz może ją zmienić.
// Moduł nie zależy od przeglądarki (da się go testować w Node).

const STOPWORDS = new Set([
  // PL
  'i', 'oraz', 'a', 'w', 'we', 'z', 'ze', 'na', 'do', 'to', 'jest', 'byl', 'byla', 'bylo', 'o', 'od', 'po',
  'ze', 'za', 'jego', 'jej', 'ich', 'sie', 'czy', 'albo', 'lub', 'tez', 'takze', 'ten', 'ta', 'te', 'tego',
  'tej', 'tym', 'jak', 'co', 'by', 'mu', 'go', 'jako', 'dla', 'przez', 'u', 'nie',
  // EN
  'the', 'of', 'an', 'and', 'in', 'on', 'at', 'to', 'is', 'was', 'he', 'she', 'it', 'his', 'her', 'its',
  'their', 'by', 'for', 'or', 'as', 'with', 'from', 'that', 'this', 'be', 'are', 'were', 'not',
]);

const NUMBER_WORDS = {
  // PL (po usunięciu polskich znaków)
  zero: 0, jeden: 1, jedna: 1, jedno: 1, dwa: 2, dwie: 2, trzy: 3, cztery: 4, piec: 5, szesc: 6, siedem: 7,
  osiem: 8, dziewiec: 9, dziesiec: 10, jedenascie: 11, dwanascie: 12, trzynascie: 13, czternascie: 14,
  pietnascie: 15, szesnascie: 16, siedemnascie: 17, osiemnascie: 18, dziewietnascie: 19, dwadziescia: 20,
  // EN
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20,
  // ułamki („trzy czwarte” = „3/4”)
  czwarte: 4, czwartych: 4, quarter: 4, quarters: 4,
};

export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/¾/g, ' 3/4').replace(/½/g, ' 1/2')
    .replace(/ł/g, 'l')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function tokenize(text) {
  return normalize(text)
    .split(' ')
    .filter(Boolean)
    .map((w) => (NUMBER_WORDS[w] !== undefined ? String(NUMBER_WORDS[w]) : w))
    .filter((w) => !STOPWORDS.has(w));
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

function commonPrefix(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/** Czy dwa słowa można uznać za „to samo” (literówka lub inna forma odmiany). */
export function wordsMatch(a, b) {
  if (a === b) return true;
  const isNumA = /^\d+$/.test(a), isNumB = /^\d+$/.test(b);
  if (isNumA || isNumB) return false;           // liczby muszą się zgadzać dokładnie
  const short = Math.min(a.length, b.length);
  if (short <= 3) return false;                  // krótkie słowa tylko dokładnie
  // odmiana: wspólny rdzeń, różnica w końcówce
  const prefix = commonPrefix(a, b);
  if (prefix >= Math.max(4, short - 2) && Math.abs(a.length - b.length) <= 4) return true;
  // literówki
  const maxDist = short <= 5 ? 1 : 2;
  return levenshtein(a, b) <= maxDist;
}

/**
 * Jaka część słów wariantu odpowiedzi występuje w odpowiedzi gracza (0..1).
 * Kolejność słów nie ma znaczenia.
 */
export function coverage(answerTokens, variantText) {
  const vTokens = tokenize(variantText);
  if (!vTokens.length) return 0;
  let hit = 0;
  for (const v of vTokens) {
    if (answerTokens.some((a) => wordsMatch(a, v))) hit++;
  }
  return hit / vTokens.length;
}

export const THRESHOLDS = {
  correct: 0.8,  // ≥ 80% słów wzorca → „dobrze”
  partial: 0.4,  // ≥ 40% → „częściowo”
  item: 0.75,    // element listy uznany za wymieniony
};

/**
 * Ocena pytania z jedną odpowiedzią.
 * @param {string} answer – odpowiedź gracza
 * @param {string[]} variants – odpowiedź wzorcowa + akceptowane warianty
 * @returns {{verdict: 'correct'|'partial'|'wrong', similarity: number}}
 */
export function gradeSingle(answer, variants) {
  const tokens = tokenize(answer);
  if (!tokens.length) return { verdict: 'wrong', similarity: 0 };
  const similarity = Math.max(0, ...variants.map((v) => coverage(tokens, v)));
  let verdict = 'wrong';
  if (similarity >= THRESHOLDS.correct) verdict = 'correct';
  else if (similarity >= THRESHOLDS.partial) verdict = 'partial';
  return { verdict, similarity };
}

/**
 * Ocena pytania wieloelementowego („wymień wszystkie…”).
 * @param {string} answer
 * @param {{label: string, accept?: string[]}[]} items
 * @returns {{found: boolean[]}}
 */
export function gradeMulti(answer, items) {
  const tokens = tokenize(answer);
  const found = items.map((item) => {
    if (!tokens.length) return false;
    const variants = [item.label, ...(item.accept || [])];
    return variants.some((v) => coverage(tokens, v) >= THRESHOLDS.item);
  });
  return { found };
}
