# Wielki Quiz Czarodziejów — etap 4 (Firebase + GitHub Pages)

Mobilny quiz dla fanów (PL/EN). Czysty HTML + CSS + JavaScript (moduły ES), bez kroku budowania —
gotowy do opakowania w Capacitor (folder projektu = `webDir`).

## Struktura

```
index.html               szkielet strony
manifest.webmanifest     PWA (instalacja na ekranie głównym przy własnym hostingu)
sw.js                    minimalny service worker (bez cache – zawsze najnowsza wersja)
css/style.css            cały wygląd (kolory w :root, kolory domów na body[data-house])
data/
  questions/easy.json    pytania – poziom łatwy   (1 pkt)
  questions/medium.json  pytania – poziom średni  (2 pkt)
  questions/hard.json    pytania – poziom trudny  (3 pkt)
  categories.json        nazwy kategorii i książek PL/EN
  ui/pl.json, ui/en.json wszystkie teksty interfejsu
js/
  core/                  LOGIKA (bez wyglądu – do przeniesienia 1:1 do React Native)
    storage.js           ustawienia urządzenia (język, profil) w pamięci przeglądarki
    backend.js           wybór bazy: Firebase (js/config.js) → baza Claude → lokalna
    backends/firebaseDb.js adapter Firestore   } ten sam mały interfejs:
    backends/claudeDb.js adapter bazy Claude   } get / set / remove / query / transform
    backends/localDb.js  adapter lokalny       }
    repository.js        gracze, rankingi, Puchar Domów, zapisane gry
    profile.js           język, nick, dom
    i18n.js              teksty PL/EN
    questionBank.js      wczytywanie pytań, losowanie bez powtórzeń per nick
    matcher.js           automatyczne ocenianie (literówki, odmiana, synonimy, liczby)
    scoring.js           WSZYSTKIE zasady punktacji w jednym miejscu
    soloGame.js          przebieg gry solo (stan = zwykły JSON → pauza i wznawianie), Pomoc Hermiony
    multiGame.js         gra 2–3 osób: tury, ocenianie przez zadającego, zwycięzca/remis
    onlineGame.js        pokoje z kodem: dołączanie, start, zatwierdzanie tur, prośba o pomoc
  platform/
    speech.js            zamiana mowy na tekst (przeglądarka: Web Speech API; natywnie: podmienić plik)
  ui/                    WYGLĄD
    app.js               ekrany solo, menu, rankingi, ustawienia; wspólna obsługa przycisków (data-action)
    multiScreens.js      ekrany gry 2–3 osób (jeden telefon i osobne telefony)
    proposalScreens.js   „Zaproponuj pytanie” i lista propozycji z eksportem CSV/JSON
    voice.js             przycisk nagrywania odpowiedzi
    common.js            wspólne elementy ekranów
    art.js               własne grafiki SVG (zamek, tarcze domów, ikony)
    dom.js               pomocnicze funkcje
```

## Format pytania

```json
{
  "id": "m001", "type": "single | multi", "category": "spells", "book": 4,
  "pl": {
    "question": "…", "answer": "odpowiedź wzorcowa",
    "accept": ["warianty uznawane za poprawne (synonimy, inne zapisy)"],
    "items": [{ "label": "element listy", "accept": ["krótkie warianty"] }],
    "hint": "podpowiedź Hermiony (etap 4)",
    "explanation": "wyjaśnienie własnymi słowami",
    "source": "Książka, rozdz. X / Wizarding World / film"
  },
  "en": { … to samo po angielsku … }
}
```
`items` tylko dla `type: "multi"`. `book: null` gdy pytanie nie dotyczy jednej książki.

## Punktacja (js/core/scoring.js)

- łatwy 1 / średni 2 / trudny 3 pkt; „częściowo” = połowa,
- pytania wieloelementowe: proporcjonalnie do trafionych elementów, komplet = punkty × 1,5,
- pomoc Hermiony (etap 4): połowa punktów; brak punktów ujemnych.

## Testy

`node tests/firebase.test.mjs` — adapter Firebase na atrapie SDK (sumy punktów, równoczesne gry, wznawianie).
`node tests/matcher.test.mjs` — sprawdza, że każda odpowiedź wzorcowa i każdy wariant
z bazy jest oceniany jako poprawny, a typowe literówki i odmiany są tolerowane.

## Dane we wspólnej bazie (etap 2)

```
players/<nick>        sumy punktów solo (per poziom) i 2/3 graczy, punkty dla domów,
                      lista widzianych pytań (bez powtórzeń na każdym urządzeniu)
games/<id>            stan gry; status "lobby" (pokój online), "active" (niedokończona), "finished"
proposals/<id>        propozycje pytań od graczy (tylko dopisywanie)
locks/player-<nick>   krótkie blokady przy dopisywaniu punktów
data/users/<konto>/profile   prywatna kopia nicku i domu (przywracana na nowym urządzeniu)
```
Wersja publiczna działa na GitHub Pages z bazą Firebase Firestore (bez logowania graczy).
Konfiguracja: `js/config.js` (obiekt firebaseConfig), reguły bezpieczeństwa: `firestore.rules`
(wklejane w konsoli Firebase → Firestore → Rules). Punkty gracza dopisywane są w transakcji.
