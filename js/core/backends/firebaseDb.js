// Adapter bazy Firebase Firestore – używany przy własnym hostingu (GitHub Pages).
// Gracze nie muszą się nigdzie logować; dostęp chronią reguły w firestore.rules.
// Ten sam interfejs co claudeDb.js i localDb.js: get / set / remove / query / transform.

export const FIREBASE_SDK_VERSION = '10.12.2';

const clean = (v) => JSON.parse(JSON.stringify(v)); // Firestore nie przyjmuje wartości undefined

async function loadSdk() {
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
  const [app, fs] = await Promise.all([import(`${base}/firebase-app.js`), import(`${base}/firebase-firestore.js`)]);
  return { app, fs };
}

/**
 * @param {object} config – obiekt firebaseConfig z konsoli Firebase
 * @param {object} [sdk] – podmiana SDK (tylko w testach)
 */
export async function createFirebaseBackend(config, sdk) {
  const { app, fs } = sdk || (await loadSdk());
  const db = fs.getFirestore(app.initializeApp(config));

  return {
    kind: 'shared',

    async get(path) {
      const snap = await fs.getDoc(fs.doc(db, path));
      return snap.exists() ? clean(snap.data()) : null;
    },

    async set(path, data) {
      await fs.setDoc(fs.doc(db, path), clean(data));
    },

    async remove(path) {
      await fs.deleteDoc(fs.doc(db, path));
    },

    /** filters: [[pole, operator, wartość], …] */
    async query(collection, filters = []) {
      const q = fs.query(fs.collection(db, collection), ...filters.map(([f, op, v]) => fs.where(f, op, v)));
      const snap = await fs.getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, data: clean(d.data()) }));
    },

    /**
     * Odczyt-zmiana-zapis jednego dokumentu w transakcji: gdy dwie osoby
     * kończą grę w tej samej chwili, żadne punkty nie przepadną.
     * `change` dostaje aktualne dane (albo null) i zwraca nowe.
     */
    async transform(path, change) {
      const ref = fs.doc(db, path);
      return fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const next = clean(change(snap.exists() ? clean(snap.data()) : null));
        tx.set(ref, next);
        return next;
      });
    },
  };
}
