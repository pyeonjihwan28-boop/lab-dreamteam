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
    function mine(uid) { return request.auth != null && request.auth.uid == uid; }
    function ms() { return request.time.toMillis(); }

    // 1. market: a sale is written by its seller; one other player may take an open one, and later say "received" (ack)
    match /market/{id} {
      function takes() {
        return resource.data.status == 'open'
          && request.resource.data.status == 'taken'
          && request.resource.data.buyer == request.auth.uid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'buyer', 'claimTok', 'takenAt']);
      }
      function acks() {
        return resource.data.buyer == request.auth.uid
          && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['ack']);
      }
      allow read: if signedIn();
      allow create: if signedIn()
        && request.resource.data.seller == request.auth.uid
        && request.resource.data.status == 'open';
      allow update: if signedIn()
        && request.resource.data.seller == resource.data.seller
        && (resource.data.seller == request.auth.uid || takes() || acks());
      allow delete: if signedIn() && resource.data.seller == request.auth.uid;
    }

    // 2. market_leases: under the writer's own id, at most ten minutes, never over a lease of somebody else that still runs
    match /market_leases/{id} {
      function isMyLease(lease) {
        return lease.keys().hasOnly(['holder', 'expiresAt'])
          && lease.holder.split('[|]')[0] == request.auth.uid
          && lease.expiresAt is number
          && lease.expiresAt <= ms() + 610000;
      }
      function isFree(lease) {
        return !(lease.get('expiresAt', 0) is number)
          || lease.get('expiresAt', 0) < ms() + 3000
          || lease.get('expiresAt', 0) > ms() + 610000
          || lease.get('holder', '').split('[|]')[0] == request.auth.uid;
      }
      allow read: if signedIn();
      allow create: if signedIn() && isMyLease(request.resource.data);
      allow update: if signedIn() && isMyLease(request.resource.data) && isFree(resource.data);
    }

    // 3. presence: only a time, not ahead of the clock (five minutes for devices whose clock is off)
    match /presence/{id} {
      allow read, delete: if signedIn();
      allow create, update: if signedIn()
        && request.resource.data.keys().hasOnly(['t'])
        && request.resource.data.t is number
        && request.resource.data.t <= ms() + 300000;
    }

    // 4. one document per player, written by that player only
    match /clocks/{uid} { allow read, write: if mine(uid); }
    match /profiles/{uid} { allow read: if signedIn(); allow write: if mine(uid); }

    // 5. chat: a player's own last five lines, small, not ahead of the clock
    match /chat/{uid} {
      function lineOk(i) {
        return request.resource.data.lines.size() <= i
          || (request.resource.data.lines[i].keys().hasOnly(['t', 'text'])
            && request.resource.data.lines[i].t <= ms() + 300000
            && request.resource.data.lines[i].text.size() <= 200);
      }
      allow read: if signedIn();
      allow delete: if mine(uid);
      allow create, update: if mine(uid)
        && request.resource.data.keys().hasOnly(['name', 't', 'lines'])
        && request.resource.data.name.size() <= 40
        && request.resource.data.t is number
        && request.resource.data.t <= ms() + 300000
        && request.resource.data.lines.size() >= 1
        && request.resource.data.lines.size() <= 5
        && lineOk(0) && lineOk(1) && lineOk(2) && lineOk(3) && lineOk(4);
    }

    // 6. inbox: anybody may put an item in, under the own id, dated now and small; only the owner reads and deletes
    match /inbox/{uid}/items/{id} {
      allow read, update, delete: if mine(uid);
      allow create: if signedIn()
        && request.resource.data.from == request.auth.uid
        && request.resource.data.k in ['req', 'acc', 'can', 'msg', 'rx', 'duel']
        && request.resource.data.t is number
        && request.resource.data.t > ms() - 600000
        && request.resource.data.t < ms() + 600000
        && request.resource.data.keys().size() <= 12
        && request.resource.data.get('name', '').size() <= 40
        && request.resource.data.get('text', '').size() <= 500
        && request.resource.data.get(['re', 'x'], '').size() <= 200
        && request.resource.data.get(['d', 'sdp'], '').size() <= 20000;
    }
  }
}
```

These rules are of 2026-12-22. Until then every signed-in browser could write nearly everything: any visitor could
delete or freeze another player's 판매, fill a 우편함 or pin a line to the bottom of the 전체 채팅. A project with the
older rules works as before with every version of the game, and the game defends itself as far as a page can
("Without the new rules" below); the rules close the holes for good. Old and new versions of the game write in
the same way, so it does not matter whether the rules or the game are updated first.

### 규칙 붙여 넣기 (게임 주인, 한 번)

1. https://console.firebase.google.com 에서 게임 프로젝트를 연다.
2. 왼쪽 메뉴에서 **Firestore Database**를 열고, 위쪽의 **규칙**(Rules) 탭을 누른다.
3. 지금 있는 규칙을 전부 복사해서 메모장에 저장해 둔다. 되돌릴 때 쓴다.
4. 편집 창을 비우고, 위의 상자 안 글자를 `rules_version`부터 마지막 `}`까지 그대로 붙여 넣는다.
5. **게시**(Publish)를 누른다. 오류가 표시되면 게시하지 말고 3에서 저장한 규칙을 다시 넣는다.
6. 몇 분 뒤(길면 10분) 게임을 새로 고침해서 확인한다: 로비의 접속자 수, 전체 채팅 한마디, 거래소에 카드 한 장 올리고 거두기,
   친구에게 채팅 하나.
7. 하나라도 안 되면 3에서 저장한 규칙을 붙여 넣고 게시한다. 바로 전 상태로 돌아간다.

### What the game writes, and the clause that lets it

Every write there is, and nothing else is written (a write to any other path is refused by the adapter before it
leaves the page: the save, `data/...`, never goes there). `node tests/online-hardening.test.js` reads the rules above
out of this file and runs all of these through them with the game's own modules; a change of a document's shape that
the rules would refuse fails there first.

| written | by whom, where in the code | fields | clause |
|---|---|---|---|
| `market/<offer>` new | the seller: trade-net.js `postOffer` | `v seller give want status:'open' buyer createdAt expiresAt takenAt doneAt cancelledAt reason postTok claimTok doneTok refundTok` | create: my own id as `seller`, `open` |
| the same once more after a lost answer | the seller | the same body | update: `seller` unchanged and me |
| a purchase | one buyer: `acceptOffer` | `status:'taken' buyer claimTok takenAt` | update: `takes()`; sent twice, nothing changes: `acks()` |
| "received" | that buyer: `ackClaim` | `ack` | update: `acks()` |
| taken back, run out | the seller: `claimRefund` | `status:'cancelled' cancelledAt reason refundTok buyer claimTok doneTok`, or `refundTok` alone | update: the seller |
| paid | the seller: `settleTaken` | `status:'done' doneAt doneTok` | update: the seller |
| cleaned up after a week | the seller: `settle` | delete | delete: the seller |
| `market_leases/<offer>` | whoever claims a step on the offer: cloud-firebase.js `acquire` | `holder` = `<account>\|<tab>\|...`, `expiresAt` (20 s ahead, 1 s to let go) | create, update: `isMyLease()`, `isFree()` |
| `presence/<browser>` | every open game: presence.js `beat` | `t` | create, update |
| the same, deleted | the browser itself on leaving; any browser when it is an hour old or an hour ahead (`sweep`) | delete | delete (whose heartbeat it is, nobody knows: it is anonymous) |
| `clocks/<account>` | the account: cloud-firebase.js `learnOffset` | `t` = the server's time | `mine(uid)` |
| `profiles/<account>` | the account: profile.js `publish` | `v name title lv tr xi dex code r n t b s fc`, `dn` and `dd` (the 오늘의 드래프트 finished in time: the last day, and up to eight `day.stamp.picks`), `vs` and `vm` (한 판 by hand against somebody who was not there, the last 14 days: up to eight account ids, and a line each `account\|day\|won.drawn.lost\|mine.theirs\|minute\|power.power\|card.goals`), `vl` (the 난이도 of each of those lines, 0 1 2, only where one is not 보통 = 1), `vd` (the last 14 days the account was here) (`tr` in the numbers of 2026-12-22, `b: 22`: 200 times the 트로피 the game shows, [DEC-0022](../99-decisions/DEC-0022-trophy-unit.md)) | `mine(uid)` |
| `chat/<account>` | the account: world.js `say`, `unsay` | `name t lines: [1..5 x { t text }]` | create, update |
| the same, deleted | the account: `unsay` of the last line | delete | delete |
| `inbox/<other>/items/<id>` | the sender: inbox.js `send` | `k from t` and, by kind: `name` (req, acc, can) · `peer text re?` (msg) · `peer mf mt e on` (rx) · `d` (duel: every line of live-net.js calls and of cup4-net.js, sent by hub.js `sendDuelLine`) | create |
| `inbox/<me>/items/<id>` | my copy of a message or an 이모티콘 | the same | create (`from` is me there too) |
| the same, deleted | the box's owner: `remove` | delete | delete |

Times: `t` of a heartbeat and of a chat line may be five minutes ahead of the server, an item of a box ten minutes to
either side. The game stamps with the server's time (`clocks`), so this only meets a device whose clock is wrong and
could not be put right.

### Without the new rules

What the game does by itself, on any project: a 판매 that somebody else deleted, cancelled or handed on comes back with
its stars, one marked as sold is paid (trade-net.js `solo`: there is no second device on this copy); a lease whose
end is more than ten minutes ahead counts as none; documents dated into the future hold no place in the 우편함, the
전체 채팅 or the count; a box that fills up loses what strangers put there, never a friend's line first.

### What stays possible

Accounts are free to make and nothing limits how often one writes: a script can still use up the free plan's daily
writes, send friend requests from many accounts, or take the short lease of an offer again and again. Against that
only App Check (Firebase console) or a server would help. Coins and cards are counted in each player's own browser,
as before.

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

- The browser also keeps its uid in localStorage (`lab-dreamteam-account-v1`: `{uid, away}`). When a known browser finds no signed-in user it opens the store again three times and
  then says `away` instead of signing up a second account; only after four visits like that does it sign up anew. A profile that was already doubled is hidden from its own owner's ranking (the older one), not deleted.
- The viewer is the anonymous Firebase user of that browser: another browser or a cleared browser is another
  viewer. Escrow of an open 판매 lives in the save of the browser that posted it, as on claude.ai.
- No names: `user.profiles()` answers nothing, so sellers show as "동료".
- Anyone who opens the page is signed in. The rules above say what each account may write; the protocol of the 거래소
  is cooperative (leases and tokens) on top of that.
- One browser is one account and its save lies in that browser: there is no second device that could have finished a
  판매, which is why the 거래소 gives back what somebody else ended (`solo`).
- Reads and writes count against the Firebase free plan (50,000 reads and 20,000 writes a day, the day begins at 17:00 Korean
  time in winter). What an open game costs an hour, measured on a stand-in with the real modules:

  | | reads | writes |
  |---|---|---|
  | in sight, in the lobby | about 372 (one aggregate count every 10 s, a cleaning query every 5 min) | 210 (heartbeat every 30 s, profile every 40 s) |
  | in sight, on another screen | 0 for the count | 210 |
  | hidden | 0 | about 10 in the first three minutes, then none |

  With 25 players for an hour and a half (2026-12-26, every number per hour in sight, "full" = 160 profiles, 60 speakers, 460 offers):

  | 25 busy players | before | now |
  |---|---|---|
  | short lists | 3,010 reads, 268 writes | 1,020 to 1,120 reads, 261 to 271 writes |
  | full lists | 5,396 reads, 260 writes | 1,720 to 2,020 reads, 264 to 274 writes |

  What is asked: opponents for the 아레나, 온라인 대전 and 온라인 4강 with one query of who is here (`profiles.online()`: a read per person,
  kept 20 s); the 전체 채팅 3 documents for the folded bar, 30 when it is opened, then only what is new for ten minutes;
  the 순위표 up to 100 or 200 profiles; an open 친구 screen every friend four times a minute; the 거래소 the newest 400 offers, by far
  the largest part now with full lists. `PRESENCE_LOOK_MS`, `PRESENCE_BEAT_MS` (presence.js) and `SEEN_BEAT_MS` (profile.js) change the rates.
- A whole day of short visits with 오늘의 드래프트 (2026-12-26, five to six minutes each, full lists, `profile.js dailyEntries`: one read per person who
  played yesterday or today, asked on opening, after finishing and in a later visit): 20 people twice a day about 2,700 reads (5 % of the free
  day) and 970 writes (5 %); 40 people twice about 7,650 (15 %) and 1,900 (10 %), three times about 10,750 reads (22 %) and 2,800 writes (14 %).
  한 판 (2026-12-27, `profile.js rivals`) adds two questions, asked for the lobby's line and on the 오늘의 드래프트 screen, kept a minute there and ten in the lobby:
  whose `vs` holds my account (at most 20 documents) and who was here last (at most 12). Counted, not measured on the real project: 20 people twice a
  day with two matches each about 2,500 reads more (5 %: the minute is over after a match, so it is asked again) and 80 writes (0.4 %). A result stands in the profile of the one who played it, never in another's,
  so the rules stay as they are: whoever is signed in reads profiles, everybody writes only his own. Anybody who is signed in can read `vm` with a tool of his own:
  who played against whom on which day, the score and the 난이도.
  One read of each opening is the account's own profile (`publish`: the days in `vd` are joined, not written over). It grows with the square of the
  people and stops at 100 per question. No index has to be made by hand: `dn` alone is filtered and ordered, `vd` is an `array-contains` on one field.
  세어 보기 in 기록실 costs 15 reads a press (`visitDays`).
- When the day's writes or reads are used up, Google's library reports nothing and tries again. The game hides the visitor count after 75 s
  without an answer and sends no second heartbeat or profile while one is unanswered (at most one every ten minutes), so that the evening's
  beats do not all go out when the next day begins.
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
  the whole start. One that was only slow is asked for its time again as soon as it answers.
- A start that outlasts its eight seconds still finishes: the page hears it (`ldt:cloud` on window, `CLOUD_EVENT`) and
  the 거래소 settles, the 우편함 opens, the count runs and an open 순위표, 친구, 프로필 or 채팅 screen loads. Until then
  순위표, 친구, 프로필 and 우편함 name the cause and have 다시 연결, like the 거래소.

## Checks

`node tests/cloud-firebase.test.js` runs the adapter against a stand-in of the Firestore functions, then the real
거래소 protocol and the visitor count through it. `node tests/online-hardening.test.js` reads the rules above with a small
reader of the rules language (tests/fake-db.js: there is no emulator here) and checks both sides: what the game writes
passes, what a stranger's code could write does not. On 2026-12-22 the game itself was played over a local stand-in
with these rules in real browsers: a sale, a purchase and a 거두기, requests, chat, 답글, 이모티콘, the 전체 채팅, a match
over WebRTC with a second tab open, and a tournament of four; nothing was refused. Not checked: Google's own reading of
the text (publishing it in the console does that) and the owner's project.

Against the owner's real project (2026-12-20, from the build environment, over Firebase's REST API, the same
steps a visitor's browser takes): anonymous sign-up, a read and a write of `presence`, the count query, a
write of `clocks/<uid>`, a read of `market`, a write of `market_leases`; all answered, and the test entries and
the test account were removed afterwards. Before the owner enabled Anonymous sign-in the sign-up was refused
(`ADMIN_ONLY_OPERATION`). Not checked: the page itself in a browser with Google's SDK files (the build
environment cannot open the Pages host or load those files).
