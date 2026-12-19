// Przycisk dyktowania odpowiedzi głosem (używany w trybie solo i w propozycjach pytań).
import { t, lang } from '../core/i18n.js';
import { speechSupported, listen } from '../platform/speech.js';
import { esc, $ } from './dom.js';

let stop = null;     // funkcja kończąca bieżące słuchanie
let activeBtn = null;

const MIC = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';

/** HTML przycisku mikrofonu dla pola tekstowego o danym id. */
export function voiceControl(targetId) {
  if (!speechSupported) return `<p class="muted small voice-note">${esc(t('voice.unsupported'))}</p>`;
  return `<div class="voice">
    <button type="button" class="btn ghost mic" data-action="mic" data-target="${esc(targetId)}">${MIC}<span>${esc(t('voice.start'))}</span></button>
    <p class="muted small voice-msg" id="mic-msg-${esc(targetId)}" role="status"></p>
  </div>`;
}

/** Wyłącza słuchanie (np. przy zmianie ekranu). */
export function stopVoice() {
  if (stop) { stop(); stop = null; }
  if (activeBtn) { activeBtn.classList.remove('listening'); activeBtn = null; }
}

function setLabel(btn, key) {
  const span = btn.querySelector('span');
  if (span) span.textContent = t(key);
}

/** Obsługa kliknięcia przycisku mikrofonu. */
export function toggleVoice(btn) {
  if (activeBtn === btn) { stopVoice(); setLabel(btn, 'voice.start'); return; }
  stopVoice();
  const field = $('#' + btn.dataset.target);
  const msg = $('#mic-msg-' + btn.dataset.target);
  if (!field) return;
  const base = field.value.trim();
  activeBtn = btn;
  btn.classList.add('listening');
  setLabel(btn, 'voice.listening');
  if (msg) msg.textContent = '';
  stop = listen({
    lang: lang(),
    onText: (finalText, interim) => {
      field.value = [base, (finalText + ' ' + interim).trim()].filter(Boolean).join(' ');
    },
    onEnd: () => {
      if (activeBtn === btn) { btn.classList.remove('listening'); activeBtn = null; stop = null; }
      setLabel(btn, 'voice.start');
    },
    onError: (code) => {
      if (msg) msg.textContent = t(code === 'not-allowed' || code === 'service-not-allowed' ? 'voice.denied' : code === 'no-speech' ? 'voice.noSpeech' : 'voice.error');
    },
  });
}
