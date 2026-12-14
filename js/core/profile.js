// Ustawienia i profil gracza (nick + dom). Bez zależności od wyglądu.
import { storage } from './storage.js';
import { getBackend } from './backend.js';

export const HOUSES = ['gryffindor', 'slytherin', 'hufflepuff', 'ravenclaw'];
export const LANGUAGES = ['pl', 'en'];

export async function getLanguage() {
  const lang = await storage.get('settings.lang');
  return LANGUAGES.includes(lang) ? lang : null;
}

export async function setLanguage(lang) {
  if (!LANGUAGES.includes(lang)) throw new Error('Nieznany język: ' + lang);
  await storage.set('settings.lang', lang);
}

const valid = (p) => !!(p && p.nick && HOUSES.includes(p.house));

/** Prywatna kopia profilu przypisana do konta Claude (działa na każdym urządzeniu). */
function privatePath() {
  try {
    const id = getBackend().userId;
    return id ? `data/users/${id}/profile` : null;
  } catch {
    return null;
  }
}

export async function getProfile() {
  const p = await storage.get('profile');
  if (valid(p)) return p;
  const path = privatePath();
  if (path) {
    try {
      const remote = await getBackend().get(path);
      if (valid(remote)) {
        await storage.set('profile', { nick: remote.nick, house: remote.house });
        return { nick: remote.nick, house: remote.house };
      }
    } catch { /* brak kopii – gracz poda nick ponownie */ }
  }
  return null;
}

export function cleanNick(nick) {
  return String(nick || '').replace(/\s+/g, ' ').trim().slice(0, 20);
}

export async function saveProfile({ nick, house }) {
  const n = cleanNick(nick);
  if (n.length < 2) throw new Error('nick-too-short');
  if (!HOUSES.includes(house)) throw new Error('house-missing');
  const profile = { nick: n, house };
  await storage.set('profile', profile);
  const path = privatePath();
  if (path) getBackend().set(path, profile).catch(() => {});
  return profile;
}

/** Klucz gracza niezależny od wielkości liter – używany do historii pytań i rankingów. */
export function nickKey(nick) {
  return cleanNick(nick).toLowerCase();
}
