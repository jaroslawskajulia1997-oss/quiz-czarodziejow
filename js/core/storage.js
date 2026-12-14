// Warstwa przechowywania danych (klucz → wartość JSON).
//
// Etap 1: dane trzymane lokalnie (localStorage), z zapasem w pamięci,
// gdy przeglądarka blokuje localStorage.
// Etap 2: ten sam asynchroniczny interfejs (get / set / remove) zostanie
// zaimplementowany przez adapter serwerowy, więc reszta kodu się nie zmieni.

const PREFIX = 'hpquiz.v1.';
const memory = new Map();

function readRaw(key) {
  try {
    const v = localStorage.getItem(PREFIX + key);
    if (v !== null) return v;
  } catch { /* localStorage niedostępny */ }
  return memory.has(key) ? memory.get(key) : null;
}

function writeRaw(key, raw) {
  memory.set(key, raw);
  try { localStorage.setItem(PREFIX + key, raw); } catch { /* zostaje w pamięci */ }
}

function removeRaw(key) {
  memory.delete(key);
  try { localStorage.removeItem(PREFIX + key); } catch { /* ignoruj */ }
}

export const storage = {
  async get(key, fallback = null) {
    const raw = readRaw(key);
    if (raw === null) return fallback;
    try { return JSON.parse(raw); } catch { return fallback; }
  },
  async set(key, value) {
    writeRaw(key, JSON.stringify(value));
  },
  async remove(key) {
    removeRaw(key);
  },
};
