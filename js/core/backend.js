// Wybór miejsca przechowywania wspólnych danych:
// 1) Firebase – gdy w js/config.js jest konfiguracja (wersja na GitHub Pages, bez logowania),
// 2) baza Claude – gdy aplikacja działa pod linkiem Claude (wersja testowa),
// 3) baza lokalna – tylko to urządzenie (zapas, testy).

import { firebaseConfig } from '../config.js';
import { createFirebaseBackend } from './backends/firebaseDb.js';
import { createClaudeBackend } from './backends/claudeDb.js';
import { createLocalBackend } from './backends/localDb.js';

let backend = null;

const timeout = (p, ms) => Promise.race([p, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

async function tryClaude() {
  const host = typeof window !== 'undefined' ? window.claude : null;
  if (!host || typeof host.use !== 'function') return null;
  const db = await timeout(host.use('db'), 20000);
  if (!db) return null;
  const be = createClaudeBackend(db);
  const user = await timeout(host.use('user'), 5000).catch(() => null);
  be.userId = user && user.id ? await user.id().catch(() => null) : null;
  be.canWrite = user && user.can ? await user.can('data.write').catch(() => null) : null;
  return be;
}

export async function initBackend() {
  if (backend) return backend;
  const inClaude = typeof window !== 'undefined' && window.claude;
  let error = null;
  try {
    if (inClaude) backend = await tryClaude();
    else if (firebaseConfig) {
      backend = await createFirebaseBackend(firebaseConfig);
      backend.userId = null;
      backend.canWrite = true;
    }
  } catch (e) {
    console.warn('Wspólna baza niedostępna, tryb lokalny', e);
    error = { code: (e && e.code) || 'unknown', message: String((e && e.message) || e) };
    backend = null;
  }
  if (!backend) {
    backend = createLocalBackend();
    backend.userId = null;
    backend.canWrite = true;
    backend.label = 'lokalna (to urządzenie)';
    backend.error = error; // powód, dla którego nie ma wspólnej bazy (pokazywany w menu)
  }
  if (inClaude && backend.kind === 'shared') backend.label = 'Claude';
  return backend;
}

export function getBackend() {
  if (!backend) throw new Error('initBackend() nie zostało wywołane');
  return backend;
}

/** Tylko do testów: podmiana backendu. */
export function setBackend(b) {
  backend = b;
}
