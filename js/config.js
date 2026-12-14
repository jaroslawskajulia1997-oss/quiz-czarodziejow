// Konfiguracja wspólnej bazy wyników (Firebase).
// Obiekt firebaseConfig z konsoli Firebase (Project settings → Your apps).
// Te dane nie są tajne – trafiają do każdej przeglądarki; bazę chronią reguły z pliku firestore.rules.
// null = brak wspólnej bazy: wyniki zapisują się tylko na danym urządzeniu.

export const firebaseConfig = {
  apiKey: 'AIzaSyBYw9glXbZla8dM1H7t1qUkSp0x11Hm55E',
  authDomain: 'quiz-czarodziejow.firebaseapp.com',
  projectId: 'quiz-czarodziejow',
  storageBucket: 'quiz-czarodziejow.firebasestorage.app',
  messagingSenderId: '981817561937',
  appId: '1:981817561937:web:7c9ad6c6abcf7c60cc3970',
};
