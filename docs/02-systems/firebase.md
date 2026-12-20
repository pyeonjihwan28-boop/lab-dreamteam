# Firebase for the GitHub Pages copy

The user's request of 2026-12-20: "깃허브에서도 실시간 인원 이거 보이게 하고 거래소도 되게", then "Firebase 만들기".

On claude.ai the visitor count (`presence.js`) and the 거래소 (`trade-net.js`) use the page's own shared store
(`window.claude`). The copy on GitHub Pages has no such store. `game/cloud-firebase.js` puts a stand-in
`window.claude` in place there, on top of the owner's Firebase project: Anonymous sign-in for the viewer id and
Cloud Firestore for the documents. On claude.ai nothing of Firebase is loaded.

## What the owner sets up (once)

1. A Firebase project, with a Web app registered in it.
2. Authentication > Sign-in method: **Anonymous** enabled.
3. Firestore: a database (Standard edition, production mode), with the rules below.
4. The web app's config pasted into `game/firebase-config.js`, between the two marked lines, as the console
   shows it (`const firebaseConfig = { ... };`). Firebase calls these values non-secret identifiers; the rules
   and the sign-in are what protect the data. Claude does not type them: the owner pastes them.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    match /market/{id} { allow read, write: if signedIn(); }
    match /market_leases/{id} { allow read, write: if signedIn(); }
    match /presence/{id} { allow read, write: if signedIn(); }
    match /clocks/{uid} { allow read, write: if signedIn() && request.auth.uid == uid; }
  }
}
```

## What is stored

| collection | document | what |
|---|---|---|
| `market` | one per 판매 | the offer as trade-net writes it (seller uid, the card, the price, status, tokens) |
| `market_leases` | one per offer that was ever claimed | `{ holder, expiresAt }`: the lease of `acquire()` |
| `presence` | one per open browser | `{ t }`: the heartbeat, a random id from localStorage (not the viewer) |
| `clocks` | one per viewer | `{ t: server time }`: written once a page load to learn the store's clock |

The save itself is NOT stored: `data/...` and every other path is refused by the adapter, so the game keeps
saving to the browser's localStorage there (`store.js`: any failure, stay local).

## How it differs from claude.ai

- The viewer is the anonymous Firebase user of that browser: another browser or a cleared browser is another
  viewer. Escrow of an open 판매 lives in the save of the browser that posted it, as on claude.ai.
- No names: `user.profiles()` answers nothing, so sellers show as "동료".
- Trust is the same as on claude.ai: every signed-in page may write the market (the protocol is cooperative, with
  leases and tokens). Anyone who opens the page is signed in. Fine for a class; not for strangers.
- Reads and writes count against the Firebase free plan. The visitor count asks for one aggregate count a minute
  per open game (`count()`), not for every heartbeat.
- A query with a filter on one field and an order on another is sorted in the page (no composite index to make).

## Checks

`node tests/cloud-firebase.test.js` runs the adapter against a stand-in of the Firestore functions, then the real
거래소 protocol and the visitor count through it. It was not run against a real Firebase project from the
build environment: the first real check is the owner's page after the config is pasted.
