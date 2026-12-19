// Baza pytań: wczytywanie plików JSON, wersja językowa pytania
// oraz losowanie bez powtórzeń dla danego gracza.

export const LEVELS = ['easy', 'medium', 'hard'];

const cache = {};
let loadJson = async (path) => {
  const res = await fetch(path);
  if (!res.ok) throw new Error('Nie udało się wczytać ' + path);
  return res.json();
};

/** Pozwala podmienić sposób wczytywania (testy, aplikacja natywna). */
export function setJsonLoader(fn) {
  loadJson = fn;
}

export async function loadLevel(level) {
  if (!cache[level]) {
    const data = await loadJson(`data/questions/${level}.json`);
    cache[level] = data.questions.map((q) => ({ ...q, level }));
  }
  return cache[level];
}

export async function loadCategories() {
  if (!cache.categories) cache.categories = await loadJson('data/categories.json');
  return cache.categories;
}

export async function findQuestion(level, id) {
  const all = await loadLevel(level);
  return all.find((q) => q.id === id) || null;
}

/**
 * Pytanie w wybranym języku, w płaskim kształcie używanym przez UI i ocenianie.
 */
export function localize(q, lang) {
  const L = q[lang] || q.en;
  return {
    id: q.id,
    level: q.level,
    type: q.type,
    category: q.category,
    book: q.book ?? null,
    question: L.question,
    answer: L.answer,
    accept: L.accept || [],
    items: L.items || [],
    hint: L.hint || '',
    explanation: L.explanation,
    source: L.source,
  };
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function matchesCategory(q, category) {
  if (!category || category === 'all') return true;
  if (category.startsWith('book')) return q.book === Number(category.slice(4));
  return q.category === category;
}

/**
 * Losuje `count` pytań, których gracz jeszcze nie widział (czysta funkcja).
 * Gdy niewidzianych zabraknie, pula (dla poziomu i kategorii) się resetuje.
 * @param {string[]} seen – identyfikatory pytań już widzianych przez gracza
 * @param {string[]} exclude – pytania, których nie wolno wylosować (np. wzięte przez innych graczy)
 * @returns {{ids: string[], seen: string[]}} – wylosowane pytania i nowa lista widzianych
 */
export async function drawQuestionIds({ level, category = 'all', count = 10, seen = [], exclude = [] }) {
  // exclude: pytania zajęte już przez innych graczy w tej samej grze
  const taken = new Set(exclude);
  const pool = (await loadLevel(level)).filter((q) => matchesCategory(q, category) && !taken.has(q.id)).map((q) => q.id);
  let seenSet = new Set(seen);
  const unseen = shuffle(pool.filter((id) => !seenSet.has(id)));

  let ids;
  if (unseen.length >= count) {
    ids = unseen.slice(0, count);
  } else {
    // Pula wyczerpana: reszta niewidzianych + reset puli + dobranie brakujących.
    for (const id of pool) seenSet.delete(id);
    const refill = shuffle(pool.filter((id) => !unseen.includes(id)));
    ids = unseen.concat(refill).slice(0, Math.min(count, pool.length));
  }
  for (const id of ids) seenSet.add(id);
  return { ids, seen: [...seenSet] };
}

/** Liczba pytań poziomu w danej kategorii ('all', temat albo 'book1'…'book7'). */
export async function countInCategory(level, category) {
  return (await loadLevel(level)).filter((q) => matchesCategory(q, category)).length;
}
