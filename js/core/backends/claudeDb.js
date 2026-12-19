// Adapter wspólnej bazy Claude (capability „db”).
// Udostępnia ten sam mały interfejs co localDb.js i firebaseDb.js, więc w przyszłości
// można go zastąpić np. adapterem Firebase bez zmian w reszcie kodu.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/**
 * Czeka na odczyt potwierdzony przez serwer (fromCache: false),
 * żeby nie liczyć punktów na nieaktualnej kopii z pamięci podręcznej.
 */
function freshRead(target, ms = 10000) {
  return new Promise((resolve, reject) => {
    let last = null;
    let done = false;
    let unsub = () => {};
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { unsub(); } catch { /* ignoruj */ }
      fn(v);
    };
    const timer = setTimeout(() => {
      if (last) finish(resolve, last);
      else finish(reject, { code: 'timeout', message: 'Baza nie odpowiada' });
    }, ms);
    unsub = target.onSnapshot(
      (snap) => {
        last = snap;
        if (!snap.metadata.fromCache) finish(resolve, snap);
      },
      (err) => finish(reject, err),
    );
  });
}

async function withRetry(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e && (e.code === 'unavailable' || e.code === 'timeout')) {
      await sleep(400 + Math.random() * 800);
      return fn();
    }
    throw e;
  }
}

export function createClaudeBackend(db) {
  return {
    kind: 'shared',

    async get(path) {
      const snap = await withRetry(() => freshRead(db.doc(path)));
      return snap.exists ? clone(snap.data()) : null;
    },

    async set(path, data) {
      await withRetry(() => db.doc(path).set(clone(data)));
    },

    async remove(path) {
      await withRetry(() => db.doc(path).delete());
    },

    /** filters: [[pole, operator, wartość], …] */
    async query(collection, filters = []) {
      let q = db.collection(collection);
      for (const [field, op, value] of filters) q = q.where(field, op, value);
      const snap = await withRetry(() => freshRead(q));
      return snap.docs.map((d) => ({ id: d.id, data: clone(d.data()) }));
    },

    /**
     * Krótka blokada, żeby dwa urządzenia nie nadpisały sobie nawzajem
     * sum punktów (baza nie ma transakcji ani atomowych liczników).
     */
    async withLock(lockPath, holder, fn) {
      for (let i = 0; i < 10; i++) {
        let r;
        try {
          r = await db.doc(lockPath).acquire({ holder, ttlMs: 15000 });
        } catch {
          break; // blokada niedostępna – zapisujemy bez niej
        }
        if (r && r.acquired) break;
        await sleep(500 + Math.random() * 700);
      }
      return fn();
    },

    /** Obserwowanie dokumentu na żywo. Zwraca funkcję wyłączającą. */
    watch(path, onData, onError) {
      return db.doc(path).onSnapshot(
        (snap) => onData(snap.exists ? clone(snap.data()) : null),
        (err) => onError && onError(err),
      );
    },

    /** Odczyt-zmiana-zapis jednego dokumentu (pod krótką blokadą). */
    async transform(path, change) {
      return this.withLock('locks/' + path.replace(/\//g, '-'), 't' + Date.now() + Math.random(), async () => {
        const next = change(await this.get(path));
        if (next == null) return null; // nic do zapisania
        await this.set(path, next);
        return next;
      });
    },
  };
}
