// firebase-config.js - the Firebase project of the GitHub Pages copy (the user's "깃허브에서도 실시간 인원 이거 보이게
// 하고 거래소도 되게", 2026-12-20). Only the game's owner edits this file.
//
// On claude.ai the visitor count and the 거래소 use the page's own shared store. Anywhere else (github.io) they
// need a Firebase project. Paste the web app's config from the Firebase console between the two marked lines
// below, exactly as the console shows it (Project settings > Your apps > SDK setup and configuration > Config):
//
//   const firebaseConfig = {
//     apiKey: "...",
//     authDomain: "...",
//     projectId: "...",
//     storageBucket: "...",
//     messagingSenderId: "...",
//     appId: "..."
//   };
//
// These values identify the project; Firebase calls them non-secret identifiers. What protects the data is the
// project's Firestore Rules (docs/02-systems/firebase.md has the rules to paste) and Anonymous sign-in being
// enabled under Authentication. While nothing is pasted, nothing is loaded from Firebase and the game works
// as before.

// ↓↓↓ 이 줄 아래에 Firebase 콘솔의 "const firebaseConfig = { ... };" 를 그대로 붙여 넣으세요 ↓↓↓
const firebaseConfig = {
  apiKey: "AIzaSyA6YHiiXkZOW-4DcMkwbu1KV4OWExtO0YQ",
  authDomain: "lab-dreamteam.firebaseapp.com",
  projectId: "lab-dreamteam",
  storageBucket: "lab-dreamteam.firebasestorage.app",
  messagingSenderId: "103311252573",
  appId: "1:103311252573:web:9a46e9537a42e03bfc81b4",
  measurementId: "G-EQB0YWG01S"
};
// ↑↑↑ 이 줄 위에 붙여 넣으세요 ↑↑↑

export const FIREBASE_CONFIG = typeof firebaseConfig === 'undefined' ? null : firebaseConfig;
