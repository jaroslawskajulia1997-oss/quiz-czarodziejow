// Zamiana mowy na tekst. W przeglądarce: Web Speech API (Chrome na Androidzie, Safari na iPhonie).
// W aplikacji natywnej (Capacitor) wystarczy podmienić ten plik na wtyczkę rozpoznawania mowy
// o tym samym interfejsie: speechSupported + listen().

const Recognition = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

export const speechSupported = !!Recognition;

const LOCALES = { pl: 'pl-PL', en: 'en-GB' };

/**
 * Rozpoczyna słuchanie. Zwraca funkcję, która je kończy.
 * onText(finalText, interimText) – na bieżąco w trakcie mówienia
 * onEnd(finalText) – po zakończeniu
 * onError(code) – 'not-allowed' | 'no-speech' | 'network' | 'unsupported' | inne
 */
export function listen({ lang = 'pl', onText, onEnd, onError }) {
  if (!Recognition) {
    onError && onError('unsupported');
    return () => {};
  }
  const rec = new Recognition();
  rec.lang = LOCALES[lang] || lang;
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;
  let finalText = '';
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    onText && onText(finalText, interim);
  };
  rec.onerror = (e) => onError && onError(e.error || 'error');
  rec.onend = () => onEnd && onEnd(finalText);
  try {
    rec.start();
  } catch (e) {
    onError && onError('error');
  }
  return () => {
    try { rec.stop(); } catch { /* już zatrzymane */ }
  };
}
