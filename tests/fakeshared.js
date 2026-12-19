// Atrapa wspólnej bazy: dane trzyma skrypt testowy (Python), wspólne dla kilku przeglądarek.
(() => {
  const meta = { fromCache: false, hasPendingWrites: false };
  const get = async (p) => { const r = await window.__dbGet(p); return r ? JSON.parse(r) : null; };
  const snap = (p, d) => ({ id: p.split('/').pop(), exists: !!d, data: () => d ? Object.freeze(d) : undefined, metadata: meta });
  function docRef(path) {
    return {
      id: path.split('/').pop(), path,
      get: async () => snap(path, await get(path)),
      set: async (v) => { await window.__dbSet(path, JSON.stringify(v)); },
      delete: async () => { await window.__dbSet(path, ''); },
      acquire: async ({ holder }) => ({ acquired: true, holder }),
      onSnapshot: (next) => {
        let last = '__none__', stop = false;
        const tick = async () => { if (stop) return; const r = await window.__dbGet(path); if (r !== last) { last = r; next(snap(path, r ? JSON.parse(r) : null)); } setTimeout(tick, 250); };
        tick();
        return () => { stop = true; };
      },
    };
  }
  function colRef(path, filters = []) {
    const run = async () => {
      const rows = JSON.parse(await window.__dbList(path));
      const docs = rows.filter(([, d]) => filters.every(([f, op, v]) => op === '==' ? d[f] === v : op === 'array-contains' ? (d[f] || []).includes(v) : true))
        .map(([p, d]) => snap(p, d));
      return { docs, size: docs.length, empty: !docs.length, metadata: meta, docChanges: () => [] };
    };
    return { path, where: (f, op, v) => colRef(path, [...filters, [f, op, v]]), get: run,
      onSnapshot: (next) => { run().then(next); return () => {}; }, doc: (id) => docRef(path + '/' + id) };
  }
  const db = Object.freeze({ doc: docRef, collection: (p) => colRef(p) });
  const user = Object.freeze({ id: async () => window.__uid || 'u', can: async () => true });
  window.claude = { use: (n) => Promise.resolve(n === 'db' ? db : n === 'user' ? user : null) };
})();
