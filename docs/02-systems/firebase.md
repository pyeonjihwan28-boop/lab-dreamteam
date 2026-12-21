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
    match /profiles/{uid} { allow read: if signedIn(); allow write: if signedIn() && request.auth.uid == uid; }
    match /chat/{uid} { allow read: if signedIn(); allow write: if signedIn() && request.auth.uid == uid; }
    match /inbox/{uid}/items/{id} {
      allow create: if signedIn() && request.resource.data.from == request.auth.uid;
      allow read, update, delete: if signedIn() && request.auth.uid == uid;
    }
  }
}
```

The `profiles` line came with the accounts (계정, 2026-12-20): a project set up before that needs it added and
published, else names, friends and other accounts' profiles stay closed on the GitHub Pages copy (the rest
works as before).

The `chat` line came with the lobby's 전체 채팅 (2026-12-21): one document per account, `chat/<uid>` =
`{ name, t, lines: [{ t, text }] }` (that account's last five lines), which only its owner may write. Without the
line the lobby's bar says "아직 연결되지 않았어요" and nothing else changes. To take somebody's lines away, delete
their document in the console (Firestore Database > chat). On claude.ai the same path is declared as `chat`
(read view / write owner) with `chat/{self}` (read view / write interact).

The `inbox` block came with the 우편함 (friend requests and chat, 2026-12-20): without it requests and chat stay
closed on the GitHub Pages copy (the 순위표, 공지 and everything else work). It lets a signed-in browser drop an
item into any box only under its own id as `from`, and only the box's owner read or delete it. The project's
owner can still read every box in the Firebase console.

이모티콘 on a message and 답글 (2026-12-20) need no change to these rules: an 이모티콘 is one more item in a box
(`k: 'rx'`), written under the sender's own id as `from` like a chat line (one in the other's box, one copy in
their own), and a 답글 is a chat line with one more field (`re`). The rules above already allow exactly that,
and deleting an item (the housekeeping of a box, 대화 지우기) is still only its owner's. On claude.ai the page's
`inbox` rule (read interact / write interact) is unchanged too.

The hand-played 온라인 대전 (2026-12-20) needs no change either: its handshake is a few more items in a box
(`k: 'duel'`, written under the sender's own id as `from`, read and deleted by the box's owner at once), and the
match itself goes over a WebRTC data channel between the two browsers, not through Firestore.

## What is stored

| collection | document | what |
|---|---|---|
| `market` | one per 판매 | the offer as trade-net writes it (seller uid, the card, the price, status, tokens) |
| `market_leases` | one per offer that was ever claimed | `{ holder, expiresAt }`: the lease of `acquire()` |
| `presence` | one per open browser | `{ t }`: the heartbeat, a random id from localStorage (not the viewer) |
| `clocks` | one per viewer | `{ t: server time }`: written once a page load to learn the store's clock |
| `profiles` | one per viewer | the account's profile (`profile.js`): name, 칭호, league, 베스트 XI, 도감, friend code |
| `inbox/<uid>/items` | one per request, answer, chat line, 이모티콘 or line of a live match's handshake (`{ k: 'duel', from, d, t }`, deleted when read) | `inbox.js`: `{ k: 'req' | 'acc' | 'can', from, name, t }`, `{ k: 'msg', from, peer, text, t }` (a 답글 also has `re: { f, t, x }`: the answered message's sender, its time and its first 60 letters) or `{ k: 'rx', from, peer, mf, mt, e, on, t }` (an 이모티콘 on the message sent by `mf` at `mt`; `e` is one of eight, `on` true or false); at most 150 kept a box |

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

## When it does not start

The page says why, where the player looks (the user's "접속자수 안보임", 2026-12-20: Anonymous sign-in was off and
the page showed nothing). `firebaseStatus()` keeps the step reached (`sdk`, `signin`, `store`, `done`) and the
error code; `firebaseProblem()` turns it into a kind and `firebaseProblemText()` into words:

| kind | what the page says | what the owner looks at |
|---|---|---|
| `anon-off` | Firebase 익명 로그인이 꺼져 있어요 | Authentication > Sign-in method > Anonymous |
| `rules` | Firestore 규칙이 막고 있어요 | Firestore Database > Rules (the rules above, published) |
| `store` | Firestore가 대답하지 않아요 | whether the Firestore database exists |
| `key` | Firebase 설정값이 맞지 않아요 | the paste in `game/firebase-config.js` |
| `sdk`, `timeout`, `other` | Firebase를 불러오지 못했어요 / 너무 오래 걸려요 / 연결하지 못했어요 | the network, an ad blocker |

- Lobby: a "연결 안 됨" notice stands where the visitor count would be; pressing it opens the explanation with
  다시 연결. The 거래소 tile and screen show the same title instead of "claude.ai 전용".
- A failed start is tried again when the 거래소 is opened, on 다시 연결, and with the visitor count's rounds (at
  most every three minutes), so a page left open recovers once the owner has changed the setting.
- The first Firestore write (the clock) is held to four seconds: a store that never answers no longer fails
  the whole start.

## Checks

`node tests/cloud-firebase.test.js` runs the adapter against a stand-in of the Firestore functions, then the real
거래소 protocol and the visitor count through it.

Against the owner's real project (2026-12-20, from the build environment, over Firebase's REST API, the same
steps a visitor's browser takes): anonymous sign-up, a read and a write of `presence`, the count query, a
write of `clocks/<uid>`, a read of `market`, a write of `market_leases`; all answered, and the test entries and
the test account were removed afterwards. Before the owner enabled Anonymous sign-in the sign-up was refused
(`ADMIN_ONLY_OPERATION`). Not checked: the page itself in a browser with Google's SDK files (the build
environment cannot open the Pages host or load those files).
