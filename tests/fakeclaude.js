// Symulacja capability "db" i "user" Claude – dane w localStorage pod kluczem fakedb.
(() => {
  const KEY = 'fakedb';
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const save = (d) => localStorage.setItem(KEY, JSON.stringify(d));
  const freeze = (o) => Object.freeze(JSON.parse(JSON.stringify(o)));
  const meta = { fromCache: false, hasPendingWrites: false };
  const snapDoc = (path) => { const d = load()[path]; return { id: path.split('/').pop(), exists: !!d, data: () => d ? freeze(d) : undefined, metadata: meta }; };
  const segs = (p) => p.split('/').length;
  function docRef(path) {
    if (segs(path) % 2) throw new TypeError('odd doc path ' + path);
    return {
      id: path.split('/').pop(), path,
      get: async () => snapDoc(path),
      set: async (v) => { const d = load(); d[path] = v; save(d); },
      update: async (v) => { const d = load(); if (!d[path]) throw { code: 'invalid_argument' }; d[path] = { ...d[path], ...v }; save(d); },
      delete: async () => { const d = load(); delete d[path]; save(d); },
      acquire: async ({ holder }) => ({ acquired: true, holder }),
      onSnapshot: (next) => { setTimeout(() => next(snapDoc(path)), 5); return () => {}; },
      collection: (c) => colRef(path + '/' + c),
    };
  }
  function colRef(path, filters = []) {
    if (segs(path) % 2 === 0) throw new TypeError('even col path ' + path);
    const run = () => {
      const d = load(); const pre = path + '/';
      const docs = Object.keys(d).filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/'))
        .filter((k) => filters.every(([f, op, v]) => op === '==' ? d[k][f] === v : true))
        .map((k) => snapDoc(k));
      return { docs, size: docs.length, empty: !docs.length, metadata: meta, docChanges: () => [] };
    };
    return {
      path,
      where: (f, op, v) => colRef(path, [...filters, [f, op, v]]),
      orderBy: () => colRef(path, filters), limit: () => colRef(path, filters),
      get: async () => run(),
      onSnapshot: (next) => { setTimeout(() => next(run()), 5); return () => {}; },
      doc: (id) => docRef(path + '/' + (id || Math.random().toString(36).slice(2))),
    };
  }
  const db = Object.freeze({ doc: docRef, collection: (p) => colRef(p) });
  const user = Object.freeze({ id: async () => 'u-' + (sessionStorage.getItem('uid') || 'a'), can: async () => true });
  window.claude = { use: (n) => new Promise((r) => setTimeout(() => r(n === 'db' ? db : n === 'user' ? user : null), 30)) };
})();
