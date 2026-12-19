// Zapasowy adapter: ta sama mini-baza dokumentów, ale w pamięci przeglądarki.
// Używany, gdy wspólna baza jest niedostępna (np. testy na komputerze
// albo przyszła aplikacja natywna przed podłączeniem serwera).

const KEY = 'hpquiz.v1.localdb';
let memory = null;

function load() {
  // Zawsze świeży odczyt: inne karty tej samej przeglądarki też mogą zapisywać.
  try { memory = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { memory = memory || {}; }
  return memory;
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch { /* zostaje w pamięci */ }
}

const clone = (v) => (v === undefined || v === null ? null : JSON.parse(JSON.stringify(v)));

function matches(value, op, target) {
  switch (op) {
    case '==': return value === target;
    case '!=': return value !== target;
    case '<': return value < target;
    case '<=': return value <= target;
    case '>': return value > target;
    case '>=': return value >= target;
    case 'in': return target.includes(value);
    case 'array-contains': return Array.isArray(value) && value.includes(target);
    default: return false;
  }
}

export function createLocalBackend() {
  return {
    kind: 'local',

    async get(path) {
      return clone(load()[path]);
    },

    async set(path, data) {
      load()[path] = clone(data);
      save();
    },

    async remove(path) {
      delete load()[path];
      save();
    },

    async query(collection, filters = []) {
      const prefix = collection + '/';
      const all = load();
      return Object.keys(all)
        .filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes('/'))
        .map((p) => ({ id: p.slice(prefix.length), data: clone(all[p]) }))
        .filter((d) => filters.every(([f, op, v]) => matches(d.data[f], op, v)));
    },

    /** Obserwowanie dokumentu (tu: sprawdzanie co 700 ms). Zwraca funkcję wyłączającą. */
    watch(path, onData) {
      let last;
      const tick = () => {
        const raw = JSON.stringify(load()[path] ?? null);
        if (raw !== last) { last = raw; onData(JSON.parse(raw)); }
      };
      tick();
      const timer = setInterval(tick, 700);
      return () => clearInterval(timer);
    },

    async transform(path, change) {
      const next = change(clone(load()[path]));
      if (next == null) return null; // nic do zapisania
      load()[path] = clone(next);
      save();
      return clone(next);
    },
  };
}
