// ── Konfigurasi Firebase untuk Multiplayer ───────────────────────────────
// Config web Firebase memang boleh ada di frontend; keamanan diatur lewat
// firebase/database.rules.json dan Anonymous Authentication.
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCf7e1vJ7w0_hAkr2x9WXI8Z4FkKNlhE60",
  authDomain: "soalin-multiplayer.firebaseapp.com",
  databaseURL: "https://soalin-multiplayer-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "soalin-multiplayer",
  storageBucket: "soalin-multiplayer.firebasestorage.app",
  messagingSenderId: "780278064213",
  appId: "1:780278064213:web:33da29c1f9961335f360dc",
  measurementId: "G-02F45YQ0R6",
};

// Site key publik Firebase App Check (Fraud Defense / reCAPTCHA Enterprise)
const FIREBASE_APPCHECK_SITE_KEY = "6LdHpkwuAAAAADfu7kw3LkTm1ZVgDxWKQPv1_Mwp";
