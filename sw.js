// Minimalny service worker – wymagany do instalacji PWA.
// Celowo NIE zapisuje plików w pamięci podręcznej (tryb offline nie jest wymagany,
// a podczas testów zawsze chcemy najnowszą wersję).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => { /* zwykłe pobieranie z sieci */ });
