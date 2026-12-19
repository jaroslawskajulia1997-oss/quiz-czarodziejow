// Adapter bazy Firebase Firestore – używany przy własnym hostingu (GitHub Pages).
// Gracze nie muszą się nigdzie logować; dostęp chronią reguły w firestore.rules.
// Ten sam interfejs co claudeDb.js i localDb.js: get / set / remove / query / transform / watch.

export const FIREBASE_SDK_VERSION = '10.12.2';

/** Limity czasu, żeby aplikacja nigdy nie „wisiała”, gdy baza nie odpowiada. */
const PROBE_MS = 7000;
const OP_MS = 12000;
const TX_MS = 20000;

const clean = (v) => JSON.parse(JSON.stringify(v)); // Firestore nie przyjmuje wartości undefined

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error('Baza nie odpowiada'), { code: 'timeout' })), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

async function loadSdk() {
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
  try {
    const [app, fs] = await Promise.all([import(`${base}/firebase-app.js`), import(`${base}/firebase-firestore.js`)]);
    return { app, fs };
  } catch (e) {
    throw Object.assign(new Error('Nie udało się pobrać biblioteki Firebase'), { code: 'sdk-load' });
  }
}

/**
 * Szuka bazy: najpierw podanej w config.databaseId, potem standardowej „(default)”,
 * potem nazwanej „default” (tak nazywa ją czasem nowa konsola Firebase).
 * Rzuca błąd z kodem, gdy żadna nie odpowiada albo reguły blokują dostęp.
 */
const REMEMBER_KEY = 'hpquiz.v1.firestoreDb';

function remembered() {
  try { return localStorage.getItem(REMEMBER_KEY); } catch { return null; }
}

async function connect(app, fs, config) {
  const ids = [...new Set([config.databaseId, remembered(), '(default)', 'default'].filter(Boolean))];
  let lastError = null;
  for (const id of ids) {
    const db = id === '(default)' ? fs.getFirestore(app) : fs.getFirestore(app, id);
    try {
      await withTimeout(fs.getDocs(fs.query(fs.collection(db, 'players'), fs.limit(1))), PROBE_MS);
      try { localStorage.setItem(REMEMBER_KEY, id); } catch { /* bez zapamiętania */ }
      return { db, id };
    } catch (e) {
      // Brak uprawnień = baza istnieje, ale reguły (zakładka Security) blokują dostęp.
      if (e && e.code === 'permission-denied') throw Object.assign(new Error('Reguły bazy blokują dostęp'), { code: 'permission-denied', databaseId: id });
      lastError = e;
    }
  }
  throw Object.assign(new Error('Nie znaleziono bazy Firestore'), { code: (lastError && lastError.code) || 'unavailable' });
}

/**
 * @param {object} config – obiekt firebaseConfig z konsoli Firebase (opcjonalnie z databaseId)
 * @param {object} [sdk] – podmiana SDK (tylko w testach)
 */
export async function createFirebaseBackend(config, sdk) {
  const { app, fs } = sdk || (await loadSdk());
  const firebaseApp = app.initializeApp(config);
  const { db, id } = await connect(firebaseApp, fs, config);

  return {
    kind: 'shared',
    label: `Firebase · ${config.projectId} · ${id}`,

    async get(path) {
      const snap = await withTimeout(fs.getDoc(fs.doc(db, path)), OP_MS);
      return snap.exists() ? clean(snap.data()) : null;
    },

    async set(path, data) {
      await withTimeout(fs.setDoc(fs.doc(db, path), clean(data)), OP_MS);
    },

    async remove(path) {
      await withTimeout(fs.deleteDoc(fs.doc(db, path)), OP_MS);
    },

    /** filters: [[pole, operator, wartość], …] */
    async query(collection, filters = []) {
      const q = fs.query(fs.collection(db, collection), ...filters.map(([f, op, v]) => fs.where(f, op, v)));
      const snap = await withTimeout(fs.getDocs(q), OP_MS);
      return snap.docs.map((d) => ({ id: d.id, data: clean(d.data()) }));
    },

    /** Obserwowanie dokumentu na żywo (gra na osobnych telefonach). Zwraca funkcję wyłączającą. */
    watch(path, onData, onError) {
      return fs.onSnapshot(
        fs.doc(db, path),
        (snap) => onData(snap.exists() ? clean(snap.data()) : null),
        (err) => onError && onError(err),
      );
    },

    /**
     * Odczyt-zmiana-zapis jednego dokumentu w transakcji: gdy dwie osoby
     * kończą grę w tej samej chwili, żadne punkty nie przepadną.
     * `change` dostaje aktualne dane (albo null) i zwraca nowe.
     */
    async transform(path, change) {
      const ref = fs.doc(db, path);
      return withTimeout(fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const result = change(snap.exists() ? clean(snap.data()) : null);
        if (result == null) return null; // nic do zapisania
        const next = clean(result);
        tx.set(ref, next);
        return next;
      }), TX_MS);
    },
  };
}
