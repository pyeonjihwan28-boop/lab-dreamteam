# 연구실 드림팀 (Lab Dream Team) — build spec

Read this whole file before writing code. It is the single source of truth. If something is
ambiguous, choose the simplest reading that keeps the contracts below intact, and report it.

## 0. What we are making and the hard limits

A browser squad-draft game for the user's real inter-lab football tournament
("연구실 대항 축구대회 / LAB FOOTBALL CUP"). The user first showed a Roblox squad-builder game
(spin a nation + year, pick one of four player cards, fill a formation, team rating, coins, shop,
collection) and then gave us their tournament poster. We keep the genre mechanics, but the
players are the tournament's 28 real lab members, the "nation + year" spin becomes
"연구실 + 경기" (lab + match edition), ratings come from the real results (goals, MOM, wins), and
the look follows the user's poster: neon green #64f957, near-black #0e100f, paper #fbf8ee,
heavy italic display type, halftone/brush-stroke texture.

Hard limits:
- The 28 players are real colleagues of the user. Be warm and respectful: no jokes at anyone's
  expense, no negative labels, minimum rating 70. Positions and ratings are "for fun, from the
  tournament record"; say so once in small text where ratings are explained (album header and
  odds modal): "포지션과 능력치는 대회 기록(골·MOM·결과)을 바탕으로 재미로 정한 값이에요."
- Card art never draws faces or tries to look like a real person: players are shown as
  halftone silhouette poses by position (see §5).
- Use names exactly as written in §3.4 (these come from the poster). Never invent players.
- No real money anywhere. Everything is bought with in-game coins. No ads.
- UI text is Korean (plus the poster-style English labels listed in §5). Code identifiers and
  comments in English. No emoji anywhere in the UI; icons are SVG from `art.js`.
- Static ES modules (no build step, no npm packages, no CDN JS libraries).

## 1. Files and ownership

Root = the folder that contains this SPEC.md. `package.json` there says `"type":"module"`, so
`node tests/x.test.js` can import `../game/*.js`.

| File | Owner |
|---|---|
| `game/data.js`, `game/logic.js`, `game/store.js`, `tests/data.test.js`, `tests/logic.test.js` | core agent |
| `game/art.js`, `game/components.js`, `game/components.css`, `tests/art-preview.html` | art agent |
| `game/index.html`, `game/base.css`, `game/app.js` | shell agent |
| `game/draft.js`, `game/draft.css` | draft agent |
| `game/meta.js`, `game/meta.css` | meta agent |
| `game/sim.js`, `tests/sim.test.js` | the match engine (§4.9). The 9경기 cup functions are still in it and still tested, but no screen calls them since 2026-12-19 |
| `game/league-data.js`, `game/league.js`, `tests/league.test.js` | the 경기장 리그 rules: tables + save schema, then the rules (§3.19, §4.10; DEC-0016). No DOM |
| `game/stadium.js`, `game/stadium.css` | the 경기장 리그 screen (§4.10; classes `st-`). Took the place of `cup.js` / `cup.css`, which are gone |
| `game/first.js`, `tests/first.test.js` | 첫 경기: the short match with a borrowed team before the first draft (beside **인트로** in §3) |
| `game/lobby.js`, `game/lobby.css` | the game-style lobby (§4.6b; classes `lob-`; DEC-0017). app.js keeps the view and the dialogs |
| `game/faces.js`, `game/faces-list.js`, `game/faces/`, `tests/faces.test.js` | the 3D faces of the players (the user's "일단 지금 한 6명 게임에 적용해봐", 2026-12-23): who has one shows it in the round picture of an account, in the close-up of the entrance and on the man before his card, and after his goal; who has none is drawn as before. The list and the pictures are written by a tool outside the repo, a picture's name carries a mark of its bytes |
| `game/man.js`, `game/avatar.js`, `tests/avatar.test.js` | one player outside a match: the standing 대표 선수 and the heads (`man.js`), and the round picture of every account (`avatar.js`; 2026-12-23 at the end) |
| `tests/e2e.py`, any cross-module fix | integration agent |
| `game/hero.webp` (876×585, the poster's kicking-player art on green), `tests/shoot.py` | already there; do not modify |
| `game/trade-net.js`, `tests/trade.test.js`, `tests/fake-db.js` | the 거래소 protocol (card trading, §3.20, §4.11; DEC-0011): no DOM, everything injected, tested alone. The approved rules live in `docs/02-systems/card-trading.md` |
| `game/day-data.js`, `game/day-rules.js`, `game/day-lines.js`, `game/day-story.js`, `game/day.js`, `game/day.css`, `tests/day-rules.test.js`, `tests/day-lines.test.js`, `tests/day.test.js` | 오늘의 드래프트: what is stored and shared, the rules (no DOM), the three lines a match is decided by (no DOM), what a match and a day were like in words (no DOM), the screen (classes `td-`) and its styles (the section at the end of this file) |
| `game/away-data.js`, `game/away.js`, `tests/away.test.js`, `tests/away-match.test.js`, `tests/away-store.test.js`, `tests/tools/page.mjs` | 한 판: what is kept, shared and refused, and the words (no DOM); the ways in, the rows, the lobby's word (the last section of this file; classes `aw-` in day.css); a page for tests that go through a screen |
| `game/trade.js`, `game/trade.css` | the 거래소 screen, its lobby tile and the background settle (§3.20, §4.11; classes `trd-`) |
| `tools/build-single.mjs` → `dist/lab-dreamteam.html`, `tests/single_smoke.py` | the one-file build (below) |

One-file build (the user's phones open a single HTML file): `node tools/build-single.mjs` bundles `game/` into
`dist/lab-dreamteam.html`: every local stylesheet of index.html inlined into one `<style>`, every ES module turned
into a factory function in one classic `<script>` (imports become lazy requires, `import('./x.js')` a promise of
the same module), `hero.webp` a data: URI; the Google Fonts link stays (offline: system fonts). A `<noscript>`
panel tells HTML viewers without JavaScript to open the file in Chrome. It runs from `file://` or any static host.
What the bundler accepts (it fails loudly otherwise): single-line `import { a, b as c } from './x.js'` and
`import * as X from './x.js'` (a trailing `//` comment is fine), `export const|function|async function|class NAME`;
no `export let`, `export default`, `export { … }`, top-level `await` or `import.meta`. Opened from disk there is no
`window.claude`: the save stays in that browser's localStorage, the 거래소 shows its "claude.ai 전용" state (§3.20)
and everything else works (the recorded sounds of `game/sfx/` are not in the file: the game's own voices take their
place). The Firebase project pasted into `game/firebase-config.js` is left out (pass-1 fix, 2026-12-22): a file on a disk
has no shared store and must not reach the players' data. `node tools/build-single.mjs --with-firebase` puts it in, for
a web host only (opened from a disk even that file loads no Firebase); the tool prints which it built and stops when a
project is not between the two marked lines. `game/` stays the source of truth: rebuild after every change and check it
with `python -I tests/single_smoke.py dist/lab-dreamteam.html <out dir> [w h] [--motion]` (the first visit, a draft, a
경기장 match, the start of a hand-played one, every screen and dialog, and a reload, from the file:// URL with the
network refused; prints `errors: none` and ends with 0, else 1; Chrome, or the Playwright channel named in the
environment variable `LDT_BROWSER`).

Write ONLY your own files during the build. Other modules are written in parallel against the
contracts in §4: import them by these exact names and signatures even before they exist. If you
need a dependency to run something and it does not exist yet, wait for it (check every 60 s,
up to ~20 min) instead of stubbing it inside `game/`.

`tests/shoot.py` serves the root on localhost and screenshots a page with the system Edge:
`python -I tests/shoot.py game/index.html tests/shots/x.png --w 390 --h 844`
(see its docstring: `--eval` runs JS after load, `--full` takes the full page, `--clear` clears
localStorage first). Read the PNG to look at your work. Put screenshots in `tests/shots/`.

## 2. Platform rules (the page runs in a sandboxed iframe on claude.ai, under a CSP)

- `index.html`: `<!DOCTYPE html>`, `<html lang="ko">`, `<meta charset="utf-8">`,
  `<meta name="viewport" content="width=device-width, initial-scale=1">`,
  `<title>연구실 드림팀</title>` immediately followed by
  `<meta name="claude:search" content="...">` (text in §4.6).
- Fonts: one Google Fonts stylesheet link (fonts.googleapis.com) for `Black Han Sans`,
  `Barlow Condensed` (ital,wght@0,700;0,800;1,700;1,800;1,900) and `Gothic A1` (400;700;800;900).
  Stacks: Korean display `'Black Han Sans','Gothic A1',system-ui,sans-serif`; English labels and
  numbers `'Barlow Condensed','Arial Narrow',system-ui,sans-serif`; body
  `'Gothic A1',system-ui,-apple-system,'Malgun Gothic','Apple SD Gothic Neo',sans-serif`.
- Our own CSS/JS/images load by relative path. `<script type="module" src="app.js"></script>`
  is the last element in `<body>`. No other hosts: no fetch/XHR/WebSocket, no remote images.
- Forbidden (refused by the frame): `alert`, `confirm`, `prompt`, `window.open`, `window.print`,
  downloads (`<a download>`), clipboard reads. Use in-page `<dialog>`s.
  `navigator.clipboard.writeText` only inside a click handler, in try/catch, with a fallback
  (show the text selected in a readonly textarea and say "복사가 막혔어요. 직접 복사해 주세요").
- WebAudio only after a user gesture; wrap in try/catch.
- `localStorage` may be missing or throw: always try/catch. `window.claude` may be undefined
  (local testing): always `window.claude?.use?.(...)`, `window.claude?.hot`.
- Theme: the viewer may set `data-theme="dark"`, `"light"` or nothing on `<html>`. This page has
  a named mood (the poster), so it uses ONE fixed palette in all three cases: set
  `:root{color-scheme:dark}` (also for `[data-theme=light]`), explicit body background
  `#0e100f`. It must look identical and read well whatever the attribute says.
- Must work at 360–400 px wide, ~700 px (beside a chat) and wide desktop with NO sideways page
  scroll: `*{box-sizing:border-box;min-width:0}`, body margin 0, `overflow-x:clip`, side gutters
  ≥ 16 px. One-screen app: `html,body{height:100%}` (never `100vh` for the shell); a view scrolls
  inside itself when it is taller than the screen.
- Controls: real `<button type="button">`s, ≥ 44 px targets, visible `:focus-visible` ring
  (2 px #64f957 outline + 2 px offset; on green surfaces use #0e100f), inputs ≥ 16 px font,
  stable `id`s on form controls. No text under 13 px.
- `prefers-reduced-motion: reduce` → no spin/flip/fly/confetti/shimmer/pulse; state changes are
  instant. Animate only `transform` and `opacity`; never animate an element that has a CSS
  `filter` or `mix-blend-mode`. No SVG filters (feTurbulence etc.) on repeated cards: use
  pattern fills for halftone.
- Every dynamic string put into HTML goes through `esc()` (components.js).
- One error must not blank the app: the shell wraps every view render in try/catch and shows an
  error panel with a "로비로" button (and `console.error`s it).

## 3. Game design

### 3.1 Loop
Lobby → "드림팀 드래프트" → choose a 7-a-side formation → 7 rounds of: SPIN (the reel lands on a
lab + an edition, e.g. "강승환·현지우 연구실 · 01경기 6:0 승") → 4 player cards from that squad
are revealed → pick one that fits an open position → it is placed on the pitch and one copy of it
goes into the 도감 at once. After the 7th pick the team is scored (average OVR + chemistry bonus)
→ rewards (coins, record, the 베스트 XI when it rates higher) → optional free penalty kick that can
double the draft coins → copy-to-share text → lobby or draft again.
Meta: the 도감 of all 84 cards (the permanent collection: every card drawn - draft picks, card packs,
오늘의 스카우트 - with copies, §3.12), 선수 강화 that turns spare copies + coins into stars (§3.12c), 카드 선택권
that brings in the card the player chooses and 거래소에 팔기 for spare copies (§3.12d), the 베스트 XI built from it with goals up to 평점 119
and a formation the player can change (§3.12b), shop, records, daily
missions + achievements, daily login reward, codes, odds table, the 9경기 시뮬레이션 (§3.19),
settings with backup/restore/reset. The lobby also shows the real tournament status (standings,
results with MOM, top scorers, next matches) in the poster's style.

### 3.2 Positions, fit, formations
Positions `GK DF MF FW` = 골키퍼, 수비수, 미드필더, 공격수. Fit: `player.pos === slot.pos` only.

Formations (7 slots). `x`,`y` are % of the pitch box, `y = 0` is the attacking end (top).
Order in the picker = `FORMATION_IDS = ['321','312','231','222']`; default `'321'` (every real lab
plays 1 GK + 3 DF, see §3.4; 3-1-2 fits the labs with two forwards).
3-2-1 (`'321'`, default):
```
0 FW 50,13
1 MF 32,44   2 MF 68,44
3 DF 16,72   4 DF 50,75   5 DF 84,72
6 GK 50,90
edges: [0,1][0,2][1,2][1,3][1,4][2,4][2,5][3,4][4,5][3,6][4,6][5,6]
```
3-1-2 (`'312'`):
```
0 FW 32,14   1 FW 68,14
2 MF 50,44
3 DF 16,72   4 DF 50,75   5 DF 84,72
6 GK 50,90
edges: [0,1][0,2][1,2][2,3][2,4][2,5][3,4][4,5][3,6][4,6][5,6]
```
2-3-1 (`'231'`):
```
0 FW 50,13
1 MF 17,42   2 MF 50,46   3 MF 83,42
4 DF 30,72   5 DF 70,72
6 GK 50,90
edges: [0,1][0,2][0,3][1,2][2,3][1,4][2,4][2,5][3,5][4,5][4,6][5,6]
```
2-2-2 (`'222'`):
```
0 FW 32,14   1 FW 68,14
2 MF 30,44   3 MF 70,44
4 DF 30,72   5 DF 70,72
6 GK 50,90
edges: [0,1][0,2][1,3][2,3][2,4][3,5][4,5][4,6][5,6]
```

### 3.3 Tiers (OVR 70–99)
Boundaries were moved on 2026-12-17 so that 루키 is the most common grade (the user's request);
always read them from `TIERS` in data.js, never hard-code them.
| id | name | OVR | card style (poster palette) |
|---|---|---|---|
| `rook` | 루키 | 70–80 | charcoal `#2b302c`, ink `#f4f2ea` |
| `reg` | 주전 | 81–85 | paper `#fbf8ee`, ink `#0e100f` |
| `ace` | 에이스 | 86–88 | neon green `#64f957`, ink `#0e100f` |
| `star` | 스타 | 89–92 | black `#0e100f` with a 2 px `#64f957` frame, numbers in green, name in paper |
| `leg` | 레전드 | 93–99 | foil: gradient `#64f957 → #e6ff4a`, moving light band, ink `#0e100f` |
MOM cards (the MOM of that match edition) additionally carry a "MOM" badge (black box, green
italic letters, like the poster) whatever their tier.

### 3.4 Tournament data (from the poster — copy exactly)
Tournament: 연구실 대항 축구대회 · LAB FOOTBALL CUP · 4개 팀 / 28명 / 9경기 ·
"포스터 기준 · 12/15(화) 경기까지". Points: 승 3 · 무 1 · 패 0, 동점 시 골득실 순.

Labs (code, name, short, emblem text, colour) and members in poster order (the order fixes the
member idx, which is part of every saved id — never reorder) with each player's REAL position,
as given by the user on 2026-12-17 (every lab: 1 GK + 3 DF + 3 FW/MF):
| code | name | short | mark | colour | members (idx 0–6) |
|---|---|---|---|---|---|
| KH | 강승환·현지우 연구실 | 강승환·현지우 | 강현 | #64f957 | 천서준 FW, 이석진 MF, 신모수 GK, 박준현 DF, 김건우 MF, 남경모 DF, 김신우 DF |
| SY | 신동호·육민정 연구실 | 신동호·육민정 | 신육 | #ffd23f | 전종우 MF, 김규승 DF, 김주영 FW, 이지환 GK, 김승수 DF, 오창윤 DF, 이동엽 FW |
| KL | 김광호·이상문 연구실 | 김광호·이상문 | 김이 | #ff6b3d | 김현빈 FW, 편지환 FW, 문준혁 GK, 김성국 DF, 이백호 DF, 김태경 DF, 권은찬 MF |
| PP | 박재현·박남규 연구실 | 박재현·박남규 | 박박 | #5cc8ff | 조우성 DF, 정하람 MF, 김지우 MF, 이민수 DF, 민길현 FW, 하다빈 DF, 윤지환 GK |
Person id = lab code + idx (`KH0` = 천서준). Ratings stay formula-based (§3.5): the user removed
hand-set ratings from their message, so never hard-code a rating for anyone.

Matches (schedule order; `goals` per team):
| no | date | time | teams | goals | MOM |
|---|---|---|---|---|---|
| 01 | 12/14(월) | 5:10–5:40 | KH vs KL | KH 6, KL 0 | 천서준 (KH0) |
| 02 | 12/14(월) | 6:20–6:50 | PP vs SY | PP 1, SY 2 | 김규승 (SY1) |
| 03 | 12/15(화) | 12:20–12:50 | SY vs KH | SY 1, KH 1 | 남경모 (KH5) |
| 04 | 12/15(화) | 6:20–6:50 | PP vs KL | PP 2, KL 5 | 편지환 (KL1) |
| 05 | 미정 | | KH vs PP | — | — |
| 06 | 미정 | | KL vs SY | — | — |
Knockout (all 미정): 3·4위전, 2·3위전, 결승전.
Top scorers: 천서준 4골 (1위), 이석진 3골 · 김현빈 3골 (공동 2위), 편지환 2골 (3위).
Standings (computed from the results; must equal the poster):
1 강승환·현지우 2경기 1승 1무 0패 7득 1실 +6 4점 · 2 신동호·육민정 2 1 1 0 3 2 +1 4 ·
3 김광호·이상문 2 1 0 1 5 8 −3 3 · 4 박재현·박남규 2 0 0 2 3 7 −4 0.

### 3.5 Squads, cards, ratings
A squad = one lab in one edition. Editions: `B` (기본, every lab) plus each played match of that
lab: KH {B, 01, 03}, SY {B, 02, 03}, KL {B, 01, 04}, PP {B, 02, 04} → 12 squads × 7 = 84 cards.
Squad id = lab + edition (`KHB`, `KH01`), card id = squad id + `-` + member idx (`KH01-0`).
These ids are saved by players forever: never change the scheme. New matches later only add
squads (`KH05`, …).

Ratings (deterministic; integers; recompute from data every load):
```
base(person) = clamp(73 + (hashStr(personId + ':b') % 5) + 2*goals + 2*momCount + rankBonus(lab), 70, 99)
  rankBonus: standings rank 1 → +2, rank 2 → +1, else 0
ovr(card, edition B) = base(person)
ovr(card, match m)   = clamp(base + {W:3, D:1, L:0}[result] + (cleanSheet && pos in {GK,DF} ? 2 : 0)
                       + (person is MOM of m ? MOM_BONUS : 0) + ((hashStr(cardId + ':j') % 3) - 1), 70, 99)
  MOM_BONUS = 4 (exported from data.js; it was 8 until the user found it too strong)
  base also adds OVR_ADJUST[personId] (exported from data.js): the user's hand-tuned buffs,
  currently 천서준 (KH0) +3, 이석진 (KH1) +3, 신모수 (KH2) +5, 박준현 (KH3) +10, 김신우 (KH6) −5,
  전종우 (SY0) +10, 김규승 (SY1) +15, 김주영 (SY2) +10, 오창윤 (SY5) +5, 이동엽 (SY6) +5,
  김현빈 (KL0) +5, 편지환 (KL1) +5,
  김성국 (KL3) +10, 조우성 (PP0) +10, 정하람 (PP1) +10, 김지우 (PP2) +15, 민길현 (PP4) +10. No assist bonus (the user dropped it). The user may keep tuning these and MOM_BONUS:
  tests must derive expected OVRs from data.js, never hard-code a player's rating.
```
`squad.strength` = mean OVR of its 7 cards. Edition label: `기본` or `01경기`; result text for a
match edition: `6:0 승`, `1:1 무`, `2:5 패` (this lab's goals first).

### 3.6 Draft rules
- `startDraft(formation, now)`: `current = { formation, slots: Array(7).fill(null), freeRerolls: 1,
  charm, roll: null, spins: 0, spinSpent: 0, startedAt: now ms, sawLegend: false, freshIds: [] }`. If
  `inv.charm > 0`: `charm = true`, `inv.charm -= 1`. `spinSpent` = the coins this draft's spins have
  cost so far (see "Spin price" below). `startedAt` / `sawLegend` are playtest data
  (§3.13b): a draft saved by an older build has neither key, `migrate` keeps them only when stored
  and valid, and such a draft is finished normally (just not timed). `freshIds` = the picked cards
  that were new to the 도감 (§3.12; placed cards only, each once).
- `spin({ mom })`: only when `roll === null` and the team is incomplete. Squad choice:
  normal = uniform over the 12 squads; charm = weight `exp((strength − 78) / 2)`; MOM ticket = one
  of the 4 squads that have a MOM (KH01, SY02, KH03, KL04): the squads whose MOM card fits an open
  slot are shuffled and tried first (all 4 when none fits), then the others; the first squad that
  yields a pack (with the fit guarantee below) is used, so a ticket is never wasted on a MOM card
  that cannot be placed when another one can (when none can, the draft screen holds the MOM button back
  and the ticket stays, §4.7, pass-1 fix, 2026-12-22; `spin` itself keeps the all-4 fallback). It
  consumes `inv.mom` 1, is not allowed without one,
  and that squad's MOM card is always among the cards. Cards: up to 4 distinct cards
  from the squad (no card twice in one pack), drawn by a WEIGHTED draw without replacement with
  `TIER_WEIGHT` from data.js (rook 1, reg 0.25, ace 0.07, star 0.02, leg 0.005 since 2026-12-18): the
  user asked that higher grades come up less often, then "더 낮게", then "카드 등급별 확률 더 낮게"
  (was 0.4 / 0.15 / 0.05 / 0.015). Base spin per card ≈ 루키 66 % · 주전 25 % · 에이스 6.9 % ·
  스타 1.3 % · 레전드 0.2 %. The user may keep tuning TIER_WEIGHT: tests
  must read it from data.js and compare oddsTable with real spins, never hard-code the numbers. The SAME CARD (and the same person in another
  edition) MAY be used several times in one team — the user's rule from 2026-12-17 ("동일 카드
  여러번 쓸 수 있어"): nothing already on the team is excluded from a spin, from `openSlotsFor` or
  from `pick`; finished teams with repeated cards are valid records.
  Fit guarantee: if no card fits an open slot, replace the last card with a card of the squad
  that fits; if the squad has none, choose another squad (≤ 50 tries), finally any fitting card
  from the whole DB. A spin can never soft-lock the draft.
  `roll = { squad, cards: [ids], mom: boolean }`, `spins += 1`. Saved: a reload shows the same cards.
- **Spins are free since 2026-12-20 (the user's "스핀할떄 돈 안들게"): `SPIN_COST = 0`.** `spinCost` answers
  `{ cost: 0, short: false }` for everything, `spin` takes no coins, and no screen names a price (the draft's
  button, the lobby line and the formation picker all hide it for a price of 0). A draft begun while spins cost
  coins keeps what it paid in `spinSpent` (migrate allows up to 10 a spin) and its result still shows it. What
  follows is the rule as it stood before, kept for the history and for the day the price comes back.
- Spin price (the user's rule of 2026-12-18, "스핀한번 하는데도 코인들게", DEC-0012): `SPIN_COST = 10`
  coins (logic.js, a balance knob: tests read it, never copy it) per spin of the reel. Every `spin()`
  pays it, a MOM-ticket spin too (the ticket and the coins); `reroll()` never costs coins (the free
  reroll or a 리롤 티켓 is its price).
  **Changed 2026-12-19 (the user's "이거 무료 하지마"): a spin is never free.** `spinCost(save)` → `{ cost: SPIN_COST,
  short }`, `short` = `save.coins < SPIN_COST` (junk coins read as short; never throws); `spin` then returns null and
  changes nothing (a MOM ticket is kept). The draft waits until coins come from 출석, 미션, 쿠폰 or a stadium win. The spin
  button stays, dimmed (`#dr-spin.is-short`, `aria-disabled`), with the line `p#dr-free.dr-short` "코인이 10개 있어야 스핀할 수
  있어요…"; pressing it only says so. The formation picker says "스핀 1번에 10코인 · 한 판 70코인" and, with fewer than 70
  coins, "(지금 코인으로는 스핀 n번)". The lobby line reads "스핀 1번에 10코인 · 지금은 코인이 모자라요". Wherever the text
  below or later sections still describe a free spin ("무료 스핀", `free`, `.is-free`), this paragraph replaces it.
  Before that date: No dead end: `spinCost(save)` → `{ cost: SPIN_COST, free }`,
  `free` = `save.coins < SPIN_COST` (junk coins read as free; never throws); a free spin deducts
  nothing, so a draft can never stop for lack of coins, and the UI says so (§4.7). The price is set on
  the coins before the spin and paid only when the spin returns a roll (a refused spin changes nothing);
  paying never touches the draw (same rng calls, same odds). What a spin paid is added to
  `current.spinSpent` and `metrics.spinCoins` (§3.13b). `abandonDraft` refunds nothing. A draft of 7
  paid spins costs 70 and pays ≈ 174 on average (§3.8), so drafting stays worth it.
- `reroll()`: only while a roll is showing; uses `freeRerolls` first, then `inv.reroll`; spins
  again (normal or charm, never MOM), with no coin price. Counts `stats.rerolls` and the reroll mission.
- `pick(cardId, slot)`: card in the roll, slot empty, fits → place; `roll = null`. The picked card -
  only it, not the other cards shown - goes into the 도감 at once as one more copy (`addCopy`, §3.12);
  a card new to the 도감 is added to `current.freshIds`. Returns `{ ok, complete, isNew, copies }`.
- After 7 picks the UI calls `finishDraft`. `abandonDraft` clears `current` with no rewards; the cards
  already picked stay in the 도감, and the coins already paid for spins are not returned.

### 3.7 Chemistry and team rating
For each formation edge with both ends filled: same squad 3, else same lab 2, else same match
edition (both from match `03`, say) 1, else 0. `chem = min(100, round(100 × Σ / (2 × edges)))`.
`chemBonus`: chem ≥ 80 → 3, ≥ 50 → 2, ≥ 25 → 1, else 0. `avg` = mean OVR of filled slots.
`rating = min(99, round(avg) + chemBonus)` for a complete team. Live during the draft: rounded
avg, chem so far (same formula, all edges in the denominator) and the bonus it would give.

### 3.8 Rewards (`finishDraft`)
`base 40` + `rating: max(0, rating − 72) × 6` + `chem: chemBonus × 10` + `fresh: newCards × 6`
+ `record: 100` if `rating > best.rating` (or no best yet). The cards are in the 도감 already (each
pick added its copy); `newCards` = the different cards that were new to the 도감 in this draft
(`current.freshIds`), each paid once whatever reloads happened, listed in slot order in
`result.newIds`. A team card that is somehow still missing from the 도감 (a draft object filled
without `pick`) gets its copy here and counts as fresh. History
`unshift({ rating, avg, chem, formation, ids, at })`, keep 12. Best replaced only on a strictly
higher rating. The team becomes the 베스트 XI when it rates strictly higher than the current one
(§3.12b): `result.bestXI = true` and `result.bestXIFrom` = the 베스트 XI rating it replaced (0 when
there was none). Stats: drafts, ratingSum, moms (MOM cards drafted), coinsEarned, bestChem.
Missions tracked. `save.lastResult = result` (persisted: reload shows it; penalty not retryable).
`result.spinSpent` (the result's last key) = `current.spinSpent`: the coins this draft's spins cost
(§3.6; an integer ≥ 0, 0 when every spin was free). It is NOT part of `coins` / `total` (the reward):
`stats.coinsEarned` and the penalty bonus (§3.9) come from the reward alone. The result screen lists it
in the coin ledger (§4.7): the reward rows, "보상 합계" (reward + a penalty goal), "스핀 비용 −spinSpent"
and "이번 판" (보상 합계 − spinSpent, signed: what the draft left in the wallet); a result with no spin
cost keeps the plain "합계" row.
Expected: median rating ≈ 80–83, coins per draft ≈ 120–220 (tests/logic.test.js prints both; with
the 2026-12-18 ratings the plain-draft median is 85 and the mean reward ≈ 174). Spin cost per draft:
70 when every spin is paid (net ≈ 105), less for a player who runs short (tests/logic.test.js prints
reward / spin cost / net).

### 3.9 Penalty bonus (once per result)
Aim 0 왼쪽 / 1 가운데 / 2 오른쪽. Keeper dives 0/1/2 with 0.32/0.36/0.32 (pass-1 fix, 2026-12-22;
0.36/0.28/0.36 until then: 가운데 scored 72 % against 60 %, so it was always the answer); with the
wide corner shots every aim scores about 64 %. Corner shots (0, 2)
miss wide 6 % of the time. Goal when not missed and dive ≠ aim. Goal → bonus =
`total − coins.record` (the spin cost, `result.spinSpent`, does not change it). Stats penTaken / penGoals.

### 3.10 Share text
`shareText(result)` (logic) builds plain text for a "결과 복사" button: a title line, one line per
line of the formation (FW, MF, DF, GK; the cards grouped by the slot they stand in, `name OVR`, a MOM
card with `(01경기 MOM)`), then `/// LAB FOOTBALL CUP`. Illustrative example (a 3-2-1 of 강승환·현지우
cards, numbers from data.js on 2026-12-18; they change whenever the user retunes data.js, so tests
always derive them):
```
[연구실 드림팀] 팀 평점 89 · 평균 86 · 케미 100 (+3)
FW 천서준 94 (01경기 MOM)
MF 이석진 92 · 김건우 81
DF 박준현 89 · 남경모 85 (03경기 MOM) · 김신우 77
GK 신모수 87
/// LAB FOOTBALL CUP
```

### 3.11 Shop (coins only)
| id | name | effect | price |
|---|---|---|---|
| reroll1 | 리롤 티켓 | +1 `inv.reroll` | 150 |
| reroll5 | 리롤 티켓 5장 | +5 `inv.reroll` | 600 |
| charm | 행운 부적 | +3 `inv.charm` (each draft started uses one; strong squads come more often) | 450 |
| mom | MOM 티켓 | +1 `inv.mom` (one spin from a MOM match squad, MOM card included) | 1500 |
| pack1 | 루키 팩 | 3 different cards from all 84, weighted by `TIER_WEIGHT` | 300 |
| pack2 | 주전 팩 | 1 card 주전+ guaranteed, the other 2 루키+ | 800 |
| pack3 | 에이스 팩 | 1 card 에이스+ guaranteed, the other 2 주전+ | 2000 |
| pack4 | 스타 팩 | 1 card 스타+ guaranteed, the other 2 에이스+ | 5000 |
| pack5 | 레전드 팩 | 1 레전드 guaranteed, the other 2 스타+ | 12000 |

Pack prices: the user asked to raise them per grade on 2026-12-18 ("등급 당 팩 가격 더 올려"): 150 / 400 / 1000 / 2500 / 6000 → doubled to 300 / 800 / 2000 / 5000 / 12000 (`PACK_PRICES` in logic.js).
MOM 티켓 price (DEC-0014, the user's "1·2·3·5 적용" of 2026-12-18): 400 → 1,500 coins (`SHOP_ITEMS` in logic.js, a balance
constant: tests read it). At 400 a ticket's 레전드 copy cost 410-547 coins, 18-24 times less than a 레전드 팩's - the hidden
shortcut to the peak (docs/05-balance/peak-and-fun.md). The shop's MOM 티켓 row shows "보유 n" (`inv.mom`) and the link
"MOM 티켓 확률 보기" (`.mt-item-odds[data-odds-mode="mom"]`, 44 px) that opens the odds modal on MOM 티켓 (§3.17;
pillar P3, no hidden odds). The 4 items are coins only; the 카드 선택권 (§3.12d) is not sold.
Packs (the user asked for five graded packs named after the grades, 2026-12-18; the single
300-coin 스카우트 팩 is gone): `logic.drawPack(grade, rng)` draws 3 different cards by `TIER_WEIGHT`
within each floor (the guaranteed card first, from grade g−1 or better; then two from grade g−2 or
better, any card if that pool ran out; then shuffled). Every card goes into the 도감 as one more copy
(§3.12): a duplicate is kept as a copy and **no coins come back** (the user's rule of 2026-12-18; the
refunds by grade are gone). `buy` returns `{ ok, pack: [{ id, isNew, copies }], grade }` (copies =
that card's count after the pack). Every pack counts for `stats.packs`, `metrics.packsByGrade` and the
`sp` mission. The shop shows them in their own "카드 팩 PACKS" section as tiles with grade bars (meta.js
packHTML) and the line "뽑은 카드는 모두 도감에 쌓이고, 이미 있는 카드는 사본으로 한 장 더 쌓여요";
each tile has a 44 px "확률" button (`[data-odds-pack="1..5"]`) that opens the 카드 팩 확률 dialog
(§3.17).
Pack reveal (meta.js `revealDialog`): a card new to the 도감 wears NEW (note "새 카드"), a card it had
already the "×N" sticker (N = its copies now; note "한 장 더 · ×N"); the summary says "새 카드 n장이 모두
도감에 들어갔어요." / "새 카드 n장 · m장은 도감에 한 장 더 쌓였어요." / "3장 모두 도감에 있던 카드라서 한
장씩 더 쌓였어요."; "한 팩 더 (price)" while affordable.
Rarity flourish in the reveal (pillar P3, packs and 오늘의 스카우트): a 스타 or 레전드 card gets a label
("스타!" / "레전드!", a black or foil sticker just above the card's top edge, never over the OVR) and a ring burst
as it flips (a 레전드 two rings and a glow, and the sequence waits a moment after it);
`app.sfx('fanfare')` plays once when a pack holds a 레전드 (instead of that card's 'reveal'). Transform /
opacity only; under reduced motion or 빠른 공개 the cards are shown at once (instant flip), the label is
static and nothing bursts.
One payment per press (pass-1 fix, 2026-12-22): a player's press within 450 ms of a purchase, or of any dialog
closing (`app.recentlyClosed`), does nothing on the shop's buttons, in the pack / scout reveal and in the card
detail (meta.js `pressHeld`), so a double press on 한 팩 더 or 확인 buys one pack and its reveal stays. A script's
click (`isTrusted` false) always counts.
오늘의 스카우트: 3 cards with OVR ≥ 85 and 3 different persons (top cards by OVR if fewer exist),
chosen by an RNG seeded with the local date key; price = round to 50 of `1500 × 1.18^(ovr − 85)`.
Buying adds one copy to the 도감 - also for a card already there - and each featured card can be
bought once per local date (`save.scout = { date, ids }`; `buyFeatured` refuses with "오늘 이미
데려왔어요"). `logic.featuredStatus(save, now)` → `[{ id, price, bought, copies, affordable }]`: each card
shows "도감 ×N" or "새 카드"; a card bought today wears the badge "오늘 데려옴" and its button reads
"영입 완료" (disabled); else "코인 부족" when unaffordable. The confirm says "도감에 새 카드로 들어가요." or
"도감에 한 장 더 쌓여요 (지금 n장)."; the reveal note is "새 카드 · 도감에 들어갔어요" or "도감 ×N · 한 장 더".

### 3.12 도감 (collection) = the permanent card collection
**Added 2026-12-20 (the user's "도감에서 카드별 강화 등급도 뜨게"):** under every card of the grid, below "보유 N장", a
second line says its 강화 단계: `p.mt-alb-enh` "강화 ★0" … "강화 ★5" (`.is-on` from ★1, in gold); a card not owned keeps
an empty line of the same height (`.is-none`).
**Changed 2026-12-20 (the user's "도감에서도 다르게 분류하게 해"):** the two lines tell the 강화한 card and the plain
copies apart, as the 거래소 does: first `p.mt-alb-enh` "강화 ★k 1장" (★0: "강화 ★0", no count), then `p.mt-alb-own`
"일반 M장" (M = the copies without the 강화한 one; `.is-zero` at 0). A switch "강화만" (`#alb-enh`) beside "보유만"
keeps only the cards with stars.

The user's rule of 2026-12-18 ("팩에서 뽑은거 + roll 해서 뽑은거 다 도감에 한장다 여러개 저장되게 즉
영구 소유 카드를 도감으로", DEC-0010): the 도감 IS the collection the player owns for good; there is no
separate "영구 소유" (vault) any more. Every card the player gets is kept, duplicates as extra copies:
- a draft pick adds one copy of the picked card at the moment it is picked (only that card, not the
  other cards shown; `pick`, §3.6);
- every card of a card pack adds one copy (no coins back for duplicates, §3.11);
- a 오늘의 스카우트 purchase adds one copy (once per card per day, §3.11).
Copies never limit anything: the same card may stand in several slots of a draft. (Until 2026-12-20 also of the
베스트 XI; since then the 베스트 XI is automatic and holds each card id once, §3.12b.)
Save: `save.owned = { [squadId]: bitmask7 }` (0–127: which cards are in the 도감, the key every build
reads) and `save.copies = { [cardId]: n }` (1..`COPIES_MAX` 999: how many of each); `addCopy` and
`migrate` keep them in step (every owned card has an entry). Distinct cards (`ownedCount`) drive the
progress and the alb30 / alb60 / albAll achievements. Cards new to the 도감 go to `save.newIds` (NEW
badge) until the 도감 view is left or that card's detail opens. `migrate` of older saves: the cards of
`owned` and of the old `vault` key (round-1 builds) each get at least 1 copy (stored counts kept and
clamped, junk dropped; the save keeps no vault key); a draft in progress saved before picks added
copies (no `freshIds`) has each placed card counted once at load.
View: the band "수집 n/84 · p%" with the line "카드 총 m장 · 같은 카드 사본 k장 포함", the line
"드래프트에서 뽑은 카드, 카드 팩, 오늘의 스카우트 카드가 모두 도감에 쌓이고, 베스트 XI에 넣을 수 있어요."
+ "같은 카드는 사본으로 쌓이고, 카드마다 아래에 보유 2장처럼 가진 장수가 보여요. 아직 없는 카드는
미보유예요.", filters (연구실, 에디션, 포지션, 등급, 보유만, 이름 검색), sort (OVR desc default, 연구실,
에디션), all 84 fit in 2 pages of 48. Copies on every card (the user's request of 2026-12-18, "보유 장수도
도감에서 바로 표시되게 각 카드별"): each grid card has a caption right under it, `.mt-alb-own` "보유 N장"
for a card in the 도감 (N ≥ 1, 1 included; 2+ as a green `.is-multi` pill) and "미보유" (`.is-none`) for
the rest; one line (≥ 13 px), level across a row; aria-hidden, since the card's aria-label says the same
(an owned card's label ends ", 도감에 N장"; an unowned one starts "미보유 카드"). The grid has no "×N"
corner sticker; the card detail and the pack / 스카우트 reveal keep theirs (`.mt-copies`). 보유만 lists
exactly the 도감 cards. Unowned = silhouette with "?" plus lab
emblem, edition and position (no name/OVR). Detail: big card (with its ×N), name, 연구실, 에디션 + result,
포지션, 등급, OVR, the person's real stats line ("대회 4골 · MOM 1회"), "도감 n장 · 베스트 XI에 넣을 수
있어요", the 선수 강화 panel (§3.12c), the 카드 선택권 panel and 거래소에 팔기 (§3.12d) and the person's other editions
(owned/unowned) as xs cards. An unowned card's detail ("미보유 카드": silhouette, 연구실, 에디션, how it comes in) has the
카드 선택권 panel too (nothing to sell); once the card comes in through it the detail redraws as an owned card with NEW
(title "선수 카드"; its 상점 가기 action `#cd-shop` goes).
A card with 강화 stars (§3.12c) shows them and its enhanced OVR on the grid card, the detail and the edition
cards; "OVR 높은 순" sorts by the OVR each card shows (the 등급 filter keeps the base grade); the band's slanted
line adds "강화 n" (cards with stars) when there are any.

### 3.12c 선수 강화 (enhancement; the user's requests of 2026-12-18)
"선수 강화도 넣어 (5강 까지 있고 강화등급은 별로 표시)", then "99넘어도 되고 카드 등급 마다 강화시 OVR 상승
(레전드 : 강화 시 OVR+5) 그리고 각 단계마다 강화 성공률 20% 감소, 처음 100%". Balance constants in logic.js
(tests read them; only the user's own numbers - 5 stars, 100 % then 20 points less, 레전드 +5 - are pinned):
- Per card id in the 도감: stars 0..`ENH_MAX` (5), `save.enh = { [cardId]: 1..5 }` (absent = 0). The attempt
  from n to n+1 stars costs `ENH_COPIES[n]` = [1, 2, 3, 4, 5] copies of that card AND `ENH_COINS[n]` =
  [200, 400, 600, 800, 1000] coins; the card keeps at least 1 copy (it needs `ENH_COPIES[n] + 1` copies).
- Success chance `ENH_RATE[n]` = [1.0, 0.8, 0.6, 0.4, 0.2] (100 % first, 20 points less each step), rolled
  with an injectable rng (`rng() < ENH_RATE[n]`, one call per attempt). A failure spends the same copies and
  coins and keeps the stars: no downgrade, the card is never lost. On average ★0 → ★5 costs 43.5 copies and
  8,700 coins (tests/logic.test.js prints the table).
- OVR per star by the card's grade (its base tier, which never changes): `ENH_OVR_BY_TIER` = { rook 1, reg 2,
  ace 3, star 4, leg 5 } (레전드 +5 is the user's; the rest is the lead's ladder). Enhanced OVR = base + stars ×
  gain, with NO 99 cap (a 레전드 at ★5 = base + 25).
- Scope: the enhanced OVR counts ONLY in the 베스트 XI (§3.12b: its rating and 평균 - which may pass 99 -,
  the 베스트 XI goals bx85 … bx119, the swap candidates, the formation change's rebuild, 베스트 XI 복사) and when the 베스트 XI plays the 9경기
  (§3.19). Drafts, results, records (best / history, 도감 베스트 7), odds, packs, tiers and the cup with
  drafted teams keep the base OVR (drafts keep the 99 cap). A card used in two 베스트 XI slots has its stars
  in both.
- Refusals (Korean, ready to show): "도감에 없는 카드예요" · "최대 강화예요" · "강화할 사본이 부족해요 (n장 더
  필요)" (n = what is missing) · "코인이 부족해요", checked in that order; a refused attempt changes nothing.
- Where: the 도감 card detail's "선수 강화 ENHANCE" panel (`.mt-enh`): the stars now (5 slots, "★n / 5"),
  "OVR base → enhanced +k" (or "아직 강화 전이에요"), "<grade> 카드는 별 하나에 OVR +g · 99를 넘어도 돼요",
  "다음 ★n+1 · OVR x +g", 비용 "사본 3장 + 600 코인" with 보유 (what the player holds; a shortfall in red),
  성공률 "60%" with a meter, `#enh-go` "강화하기 ★2 → ★3" (`[data-act="enhance"]`; disabled with the reason
  in `#enh-why` when it cannot be done), "최대 강화 · 별 5개를 모두 채웠어요" at ★5, and the note "실패해도
  별은 그대로예요. 대신 쓴 사본과 코인은 돌아오지 않아요. 카드 1장은 늘 남아요. 강화한 OVR은 베스트 XI와 그
  9경기에서만 쓰여요." The hero shows the enhanced OVR with "기본 91 · 강화 +15". The 베스트 XI's swap dialog
  has a "강화" button (`[data-bx-enh]`) for the card in that slot: it closes the swap dialog, opens that card's
  detail and redraws the band when it closes.
- Feedback: success → the new star pops in on the big card and in the panel (transform / opacity; static
  under reduced motion), `app.sfx('record')`, toast "천서준 01경기 ★3 강화 성공! · OVR 103 → 108"; failure →
  the star rows shake (transform only; none under reduced motion), `app.sfx('miss')`, toast "강화 실패 · 사본
  3장과 600 코인을 썼어요 (★2 유지)". The header coins and the copies count update at once (`app.commit`,
  the detail redraws); focus goes to the new 강화하기 button (or the panel). A click within 450 ms of the last
  attempt is ignored (no accidental double payment).
- Display ("별로 표시"): 5 small star slots, n filled (gold on a black tab; `components.starsHTML`) on every
  card with stars - the 도감 grid card and the card detail (a row above the name with "+k" where it fits),
  the 베스트 XI pitch cards and the cup's 베스트 XI setup pitch (a tab at the bottom-right of the art, above the
  name plate), the swap dialog rows (thumb + next to the name), the 베스트 XI squad in the cup (under the name),
  "★n" after the OVR in the 베스트 XI lineup list and share text. Nothing on cards without stars, except the
  card detail (☆☆☆☆☆ on the big card and in the panel). Those cards show the enhanced OVR; 3 digits fit at
  every size without touching the position, NEW sticker, MOM box, emblem, stars or name. aria-labels say e.g.
  "레전드 FW 천서준, 강승환·현지우 연구실 01경기 MOM, 강화 3단계, OVR 106 (기본 91)" (a pitch slot: "FW 천서준,
  강화 3단계, OVR 106 (기본 91)").
- Playtest data: `metrics.enhTries` / `metrics.enhWins` (§3.13b).

### 3.12d 카드 선택권 (DEC-0014, the user's "1·2·3·5 적용" of 2026-12-18) and 거래소에 팔기 (2026-12-19)
The 카드 선택권 is the way to the card the player wants, so a 레전드 no longer comes only through MOM 티켓
(docs/05-balance/peak-and-fun.md). DEC-0014's second way, **사본 교환** (spare copies of other cards of the same grade
for one copy of a chosen card, a 레전드 once a day), was **removed by the user's decision of 2026-12-19** ("아니 카드
교환 말고 카드를 코인 가격에 파는걸로", then "거래소에 팔기 (추천)") and replaced by **거래소에 팔기**: spare copies are
sold for coins at an asking price in the 거래소 (§3.20). logic.js has no exchange API any more (`EXCHANGE_NEED`,
`EXCHANGE_LEG_DAILY`, `exchangeInfo`, `exchange` are gone), an older save's `exch` key is dropped by `migrate` (§4.4), and
no exchange panel, confirm or toast is left.
- **카드 선택권** (`save.inv.pick`, an integer ≥ 0; from the 베스트 XI goals bx105 / bx115 / bx119, §3.12b - not sold, no
  code): `logic.usePick(save, cardId)` spends one for one copy of ANY card the player chooses - all 84, 레전드 included
  → `{ ok, isNew, copies, reason }` (copies = that card's count now). It adds the copy like any other source (`addCopy`:
  NEW for a card new to the 도감), costs no coins, refuses a card already at `COPIES_MAX` (the copy would be lost) and
  changes nothing when it refuses; refusals '알 수 없는 카드예요' · '카드 선택권이 없어요' · '이 카드는 더 모을 수 없어요
  (최대 999장)', in that order (ready to show).
- Where (the 도감 card detail, owned or not, under the 선수 강화 panel; meta.js): `section.mt-pick` while `inv.pick > 0` -
  `#pick-go` `[data-act="use-pick"]` "카드 선택권으로 받기 (n장 보유)" and "선택권 1장으로 이 카드를 바로 받아요. 레전드도
  받을 수 있어요." ("한 장 더" for a card in the 도감). It asks first (`app.confirm`): "카드 선택권 1장으로 천서준 (01경기 ·
  레전드 · OVR 94) 카드를 받을까요? 도감에 새 카드로 들어가요. 남는 선택권 0장." (선택권 쓰기; names and OVRs illustrative,
  from data.js on 2026-12-18); then `app.commit()` (header coins / chips), the detail redraws (a card new to the 도감
  wears NEW and "새 카드 · 도감에 들어갔어요"; the title becomes "선수 카드"), `app.sfx('fanfare')` for a 레전드 else
  'reveal', toast "카드 선택권으로 천서준 01경기 카드를 받았어요 · 새 카드" ("· 도감 2장" for one more); the 도감 grid
  redraws when the detail closes. The header shows the 카드 선택권 count as a chip (§4.6).
- **거래소에 팔기** (the user's decision of 2026-12-19): in an OWNED card's detail, where the 사본 교환 panel was (under the
  카드 선택권 panel), `section.mt-sell` with the mini head "거래소에 팔기" SELL (`#mt-sell-h`), built from
  `logic.tradeSellInfo(save, cardId)`, which classifies the card as the user decided ("강화한 카드는 다르게 분류해서
  해결해"): its 강화 카드 (one copy carrying the stars) and its 일반 사본 (the other copies) are items of their own.
  - When the card has stars (`starred` not null), the item **강화 카드** (`.mt-sell-item.is-enh`): the star row like the
    도감 card (★★☆☆☆ +2: `.mt-sell-st`, "+k" = the OVR the stars add), "1장 · OVR <ovr>" (the OVR with the stars), "팔면
    ★<level>도 함께 넘어가요" and `#sell-enh-go` "강화 카드 팔기" `[data-act="sell-market"][data-enh="<level>"]`.
  - The plain copies (`.mt-sell-item.is-plain`): "일반 사본 <count>장" (`plain.count`: the copies less the 강화 카드), "별
    없이 넘어가요 · 내 ★n은 그대로예요" while they can be sold, and `#sell-plain-go` "일반 사본 팔기"; at ★0 "사본
    <copies>장" and "사본 팔기"; `[data-act="sell-market"][data-enh="0"]`.
  - A button the bank refuses (`ok` false, or a count of 0) is disabled with logic's reason under it (`#sell-enh-why` /
    `#sell-plain-why`, the button's `aria-describedby`): e.g. "베스트 XI에 있는 카드의 마지막 한 장은 거래할 수 없어요" (the
    last copy of a 베스트 XI card), "강화한 카드의 마지막 한 장은 사본만 팔 수 없어요" (a 강화 card's only copy as a 일반
    사본).
  - One line `.mt-sell-line`: "요구 금액은 거래소에서 정해요. 다른 사람이 그 값에 사면 코인이 들어와요."
  - A card not in the 도감 has no section. No animation of its own (only the shared button hover of fx.css, none under
    reduced motion), text ≥ 13 px, buttons ≥ 44 px; one column on phones, the two items side by side where the detail is
    wide enough; no sideways scroll at 360-1366 px.
  - **The contract with the 거래소** (§3.20): a click checks the item again with `tradeSellInfo` (a refused one only shows
    its reason in a toast), closes the card detail, then calls `app.go('trade', { sell: { card: <cardId>, enh: <the
    level for the 강화 카드, 0 for a 일반 사본> } })` - `params.sell`. trade.js opens its sell dialog with that item chosen
    (enh > 0 = the 강화 카드, posted as give `{ card, coins: 0, enh }`; enh 0 = a 일반 사본, give `{ card, coins: 0 }`) when the
    bank still allows it, and the player sets the asking price (요구 금액) there; another player who buys at that price pays
    the coins. Nothing leaves the save before the listing is posted; the 거래소's own states (claude.ai 전용, 오프라인, 권한
    없음, …) apply as usual.

### 3.12b 베스트 XI from the 도감 (the user's rules, 2026-12-18)
**Changed 2026-12-20 (DEC-0018; the user's "베스트 11은 자동으로 정해지게", one 강화한 card in two slots was "문제",
"같은 카드라는건 말그대로 카드의 고유 ID가 같다는 말이야", and the answer "일반 사본도 넣기"):** the lineup is AUTOMATIC and
counts COPIES. Of a card's copies one is the 강화한 card (its stars) and the others are plain. For the formation the
베스트 XI has, the lineup is the strongest the 도감 gives (`logic.autoBestXISlots`: the best copies of each position,
then single changes while one gives a higher rating, then a higher average + chemistry bonus, then more chemistry). A
card id stands in as many slots as there are copies of it; the first slot that holds it carries the stars and plays
with the enhanced OVR, every other one is a plain copy with the base OVR and no stars (`logic.slotStars`,
`logic.autoXIStats`; the stadium uses the same rule for every team, `league.teamPower`). A card stands more often than
its copies only when the 도감 has too few cards of that position. The shell keeps `save.bestXI` there, marked
`auto: true` (`logic.syncBestXI` before every commit and before every screen), so a new card, a 강화 or a sold card
changes it at once and an older save is put right when it loads; `bestXIView` rates a marked lineup with
`autoXIStats` and an unmarked one with the older `bestXIStats` (stars in every slot). The player still chooses the
formation (`autoBestXIPreview` / `setAutoBestXIFormation`); a player on the pitch opens its card detail (강화), there
is no swap dialog. Everything below about swapping by hand and `replaceBestXI` / `bestXIFormationPreview` /
`setBestXIFormation` describes the older rules; those functions stay in logic.js for their tests and are no longer
called by the game. With every card at ★5 and copies to spare the strongest 베스트 XI is now 117 (3-1-2; was 121): so the user
lowered the last goal from 119 to 117 on 2026-12-20 ("117로 낮추기"; the achievement keeps its id `bx119`, its title
and its 카드 선택권 3장). Where the text below says 119, read 117.

- `save.bestXI = { formation, slots[7], at }`: the highest-rated team among every draft so far (any
  formation). `finishDraft` replaces it when the new team's rating is strictly higher than the
  current 베스트 XI's (with its swaps): `result.bestXI = true`, `result.bestXIFrom` = the rating it
  replaced (0 = there was none; migrate keeps it only together with bestXI true, results saved before
  it keep none). 선수 강화 (§3.12c): every 베스트 XI number uses each card's enhanced OVR - `bestXIView(save).stats`
  = `logic.bestXIStats` (teamStats' shape, chemistry as for a draft, avg of the enhanced OVRs, rating =
  round(avg) + chemBonus with NO 99 cap; without stars it equals teamStats) - and the auto-replace compares
  like with like on the screen: a new draft (base OVRs, cap 99: the rating its result shows) replaces the
  베스트 XI only when that rating is strictly higher than the 베스트 XI's rating as shown, stars included. So
  "베스트 XI 갱신! 평점 A → B" always rises (A = the enhanced rating replaced, at most 98), and a 베스트 XI that
  강화 lifted to 99+ stays until the player swaps it. Any slot can be swapped for any 도감 card of the slot's position, from any source
  (`logic.replaceBestXI`; copies never limit how many slots one card fills; putting in the card that
  is already in the slot is an ok no-op and not counted). `logic.bestXICandidates(save, slot)` lists
  every such card except the one in that slot - a card standing in another slot included - as
  `[{ id, ovr, rating, delta, copies }]` (ovr = its 베스트 XI OVR with stars), best team rating first. Refusals: "아직 베스트 XI가 없어요.
  드래프트를 먼저 완성해 주세요." · "없는 자리예요" · "도감에 있는 카드만 넣을 수 있어요" · "포지션이 맞지
  않아요". Saves from before start with `bestXI = best`. Its formation can be changed to any of the 4 (포메이션 바꾸기,
  below; DEC-0014).
- Where it shows: the draft result of a team that became it (`#dr-bx`: "베스트 XI 갱신! 평점 A → B",
  or "새 베스트 XI! 평점 B" for the first, with `#dr-bestxi` "베스트 XI 보기"; slides in once after the
  count-up, static under reduced motion); the top of 기록실 (§3.13); its own screen from the first
  lobby tile `#tile-bestxi` (team rating + "도감 카드 n장", and the earned 칭호 badge) → view `bestxi` (meta.js `bestxiView`, in
  app.js VIEW_IDS): the same band, then the "도감 카드 COLLECTION" section (`.mt-bxc`: 수집 n/84 · 카드
  총 m장, FW/MF/DF/GK counts, how many slots a 도감 card could raise now, `[data-act="album"]` 도감 보기,
  `[data-act="shop"]` 상점 가기).
- The band (`.mt-bx`, meta.js bestXIHTML): "/// BEST XI" with the earned 칭호 (below), rating / 평균 / 케미 / formation
  with 포메이션 바꾸기 (below), the next goal and the goal ladder, the
  lineup, the pitch whose players are `[data-slot]` buttons (swap dialog: every candidate as a
  `[data-bx-pick]` row with its team rating and change, "×N" for 2+ copies, "다른 자리에도 있어요"),
  `.mt-cup-go[data-cup="-1"]` "베스트 XI로 9경기" (the 베스트 XI's practice 9경기, §3.19), `#bx-copy`
  "베스트 XI 복사", the note "9경기는 연습 경기라 코인이 없어요" and "최고 드래프트 기록 N" (+ " · 9경기
  공식 기록 우승" once the best draft has played its official cup; that draft's own 9경기 button is on
  its 최근 드래프트 row).
- Milestones (pillar P4, the meta-loop "endgame" question; added 2026-12-18 and extended to the peak by DEC-0014, the
  user's "1·2·3·5 적용" of 2026-12-18): the achievements of `logic.BEST_XI_GOAL_IDS` (§3.14), computed from the CURRENT
  베스트 XI team rating with its 강화 stars (`bestXIView(save).stats.rating`, so a swap or a formation change that lowers
  it can un-reach one that was not claimed yet; a claimed one stays claimed), claimed once like the others:

  | id | goal | reward |
  |---|---|---|
  | `bx85` | 베스트 XI 평점 85 달성 | +300 코인 |
  | `bx90` | 베스트 XI 평점 90 달성 | +800 코인 |
  | `bx95` | 베스트 XI 평점 95 달성 | +2,000 코인 |
  | `bx97` | 베스트 XI 평점 97 달성 | MOM 티켓 1장 |
  | `bx100` | 베스트 XI 평점 100 달성 | MOM 티켓 2장 |
  | `bx105` | 베스트 XI 평점 105 달성 | 카드 선택권 1장 |
  | `bx110` | 베스트 XI 평점 110 달성 | MOM 티켓 3장 |
  | `bx115` | 베스트 XI 평점 115 달성 | 카드 선택권 2장 |
  | `bx119` | 베스트 XI 평점 119 달성 | 카드 선택권 3장 · 칭호 "정점의 감독" |

  From 97 on the rewards are items, not coins (coins already pile up): MOM 티켓 into `inv.mom`, 카드 선택권 into
  `inv.pick` (§3.12d), the 칭호 into `save.titles`; bx85 / bx90 / bx95 keep their coins. The rewards are balance constants
  of logic.js (`ACHIEVEMENT_DEFS`: `reward` coins, or `rewardItems: { mom?, pick? }` and `rewardTitle`; tests read
  them). 119 is the peak of 3-2-1 and 2-2-2 with every card at ★5 (3-1-2 reaches 121, 2-3-1 117; derived numbers of
  2026-12-18, docs/05-balance/peak-and-fun.md); the formation change below lets every 베스트 XI aim for it. Saves from
  before keep their claims; the new goals start unclaimed.
  `logic.bestXIGoals(save)` → `{ rating, goals, next }` (`goals` = those 9 rows of `achievementList` in that order, each
  with its reward fields and `rewardText`; `next` = the first not reached or null). The band shows under the 평균/케미
  line "다음 목표: 평점 110 · MOM 티켓 3장" (the goal's `rewardText`) with a meter from the previous milestone (70 for
  the first) and "n점 남음", or "모든 목표 달성"; then the goal ladder `ol.mt-bxl` (3 × 3 tiles `.mt-bxl-i`: "평점 N" and
  the reward with icons - received ✓ `.is-got`, reached "달성" `.is-ready`, the next one dashed "다음" `.is-next`, the
  rest with a lock `.is-locked`; each tile's screen-reader line "평점 N, <rewardText>, <state>"; every reward on one
  line at 360-1366 px, a 칭호 as its crown alone (pass-1 fix, 2026-12-22)). Reached but unclaimed milestones also get a "달성 보상 받기" button (`[data-act="bx-claim"]`,
  showing what they give together - coins, "MOM n장", "선택권 n장", "칭호" - with the aria-label "베스트 XI 목표 4개
  달성 보상 받기: 2,000 코인 · MOM 티켓 3장 · 카드 선택권 1장"): it claims them all, `app.commit()` (header coins and
  chips), toast "베스트 XI 목표 보상 +2,000 코인 · MOM 티켓 3장 · 카드 선택권 1장" and, for a new 칭호, `app.sfx('fanfare')`
  and the toast "칭호 획득! 정점의 감독".
- 칭호 (DEC-0014): `save.titles` = the titles earned (each once, in the order earned); `logic.titleOf(save)` = the best one
  (the later achievement's) or ''. Shown as a badge (`components.titleBadgeHTML`: a black slanted tab, gold crown,
  "칭호 정점의 감독") on the band's top row (`.mt-bx-title`), on the lobby tile `#tile-bestxi` (`.lb-title-badge`) and
  in 미션's 업적 line (`.mt-mis-title`).
- 포메이션 바꾸기 (DEC-0014: the formations' peaks differ, and a 베스트 XI used to keep the formation of its draft for good):
  the band's `#bx-form` "포메이션 바꾸기" (`[data-act="bx-form"]`, next to the 평균/케미 line) opens the dialog "베스트 XI
  포메이션" FORMATION - the lead "포메이션을 바꾸면 포지션이 맞는 지금 선수는 그대로 두고, 빈 자리는 도감에서 가장 좋은
  카드로 채워요. 강화한 카드는 강화한 OVR 그대로예요.", the 4 formations (`#bxf-<id>[data-bxf]`, FORMATION_IDS order,
  aria-pressed; 2 × 2 on phones, one row from 600 px), each with its line-up ("FW 2 · MF 1 · DF 3") and the rating it
  would give (`logic.bestXIFormationPreview`: "평점 118 −1"; the current one "지금 · 평점 119"; one the 도감 cannot fill
  "카드 부족"), the best other formation chosen first (ties: FORMATION_IDS order), and the chosen one's preview `#bxf-prev`:
  its lineup on a pitch (the cards that come in lit), "팀 평점 119 → 118 −1", 평균 · 케미 · line-up, "지금 선수 n명은 맞는
  자리에 그대로 서요.", "새로 들어오는 카드 …" and the lineup list; a refused one says why (`#bxf-why`, logic's reason).
  Actions `#bxf-cancel` 취소 and `#bxf-go` "<name>로 바꾸기" (disabled on the current formation - "지금 포메이션이에요" - and
  on a refused one) → `logic.setBestXIFormation`, `app.commit()`, the band redraws, sfx 'record' when the rating rises
  else 'place', toast "베스트 XI 포메이션 2-3-1 · 평점 119 → 116".
  The rebuild (logic.js; the user's rule): 1. keep - the current cards go into the new formation's slots of their own
  position (when a position has more cards than slots, the best 베스트 XI OVR with stars stay, ties by the earlier slot),
  in their old slot order; 2. fill - every open slot gets the 도감 card of its position with the best 베스트 XI OVR (ties:
  the best team rating, then chemistry, then card order; copies never limit it, a card may fill several slots); 3. refuse
  when a position has no 도감 card: "도감에 미드필더 카드가 없어요" (`POS_NAME`; only an odd save can get there: a 베스트 XI
  card always keeps its last copy). Stars belong to the cards, so the 베스트 XI keeps its 강화; `at`, the claims and the 칭호
  stay; it is not a swap (`metrics.bestXISwaps` unchanged) and does not touch `settings.formation` (the draft picker's).
  Choosing the formation it has is an ok no-op; the auto-replace by a better draft is unchanged.
- Share (pillar P5): `logic.shareBestXIText(save)` returns plain text like `shareText` (§3.10), '' without
  a 베스트 XI:
  ```
  [연구실 드림팀] 베스트 XI 팀 평점 89 · 평균 86 · 케미 100 (+3) · 3-2-1
  FW 천서준 94 (01경기 MOM)
  MF 이석진 92 · 김건우 81
  DF 박준현 89 · 남경모 85 (03경기 MOM) · 김신우 77
  GK 신모수 87
  /// LAB FOOTBALL CUP
  ```
  (illustrative: the §3.10 team as a 베스트 XI, numbers of 2026-12-18 - every OVR comes from data.js;
  one line per line of the formation, grouped by the slot each card stands in, cards as in §3.10;
  평균 = the exact average rounded; a card with 강화 stars reads "천서준 108 ★3 (01경기 MOM)" with its
  enhanced OVR, and the header has the 베스트 XI's numbers, which may pass 99). The band's
  `#bx-copy` "베스트 XI 복사" (`[data-act="bx-copy"]`) calls `app.copy(text)` inside the click
  handler (clipboard fallback per §2).
  **2026-12-20 ("이거 대신에 이미지로 저장으로"):** the button is now `#bx-save` "이미지로 저장" (`[data-act="bx-save"]`).
  `share-image.js` paints the 베스트 XI on a 1080 x 1350 canvas with the 2D API only (`bestXIPicture(save, now)` is
  the plain data, `drawBestXI(ctx, model)` the painter) and `saveBestXIImage(app)` saves the PNG: on a claude.ai
  page through the platform's `downloads` capability (declared on the artifact; the frame refuses `<a download>`),
  elsewhere with `<a download>`, and when neither works the picture opens in a dialog to save by hand. On the picture
  each card stands on its line (FW 11.7, MF 36.1, DF 60.6, GK 85 % of the pitch height, x as in the formation), so no
  card, MOM tab or star row covers another in any formation (`cardBox`; tests/share-image.test.js; pass-1 fix,
  2026-12-22).
  `logic.shareBestXIText` stays (tests) but no button calls it.

### 3.13 Records
Top: the 베스트 XI band (§3.12b: team on a pitch with chem links + rating/avg/chem, 포메이션 바꾸기, 다음 목표 and the
goal ladder, the 칭호, "베스트 XI로 9경기" `[data-cup="-1"]`, 베스트 XI 복사, the best draft record line); a save with a best
team but no 베스트 XI shows that best team instead (with its own `[data-cup="<at>"]` 9경기 button), an
empty save a designed empty state. Then recent drafts as rows with a bar (width = rating %), each
with its "9경기" button `.mt-hist-cup[data-cup="<at>"]` showing the stored official place ("우승",
"2위" …) once played; stats (드래프트, 평균 평점, MOM 카드 영입, 도감 수집률, 누적 코인, 페널티
성공률); "도감 베스트 7" for 3-2-1 built greedily from owned cards (scarcest slots first, highest OVR
that fits, no person twice) with its rating. Last, full width: "플레이 데이터" PLAYTEST (§3.13b).

### 3.13b 플레이 데이터 (playtest metrics, added 2026-12-18)
The design docs (`docs/00-overview/design-pillars.md`, `docs/01-gameplay/core-loop.md`,
`docs/01-gameplay/meta-loop.md`) list hypotheses H1-H8 to measure. `save.metrics` counts what the game
can see, in logic.js where each event happens, since the save started tracking (older saves start at
0; keys are permanent; `migrate` coerces every counter to an integer ≥ 0 (missing → 0), `packsByGrade`
to 5 counts, `lastDay` to a 'YYYY-MM-DD' key or null, and keeps parts ≤ their whole). Updating them
never throws (a save without `metrics` gets a fresh one):

| key | counted in | meaning |
|---|---|---|
| `picks`, `nonTopPicks` | `pick` | picks; those whose card's OVR is lower than the highest OVR among the pack's cards that fit an open slot at that moment (H1) |
| `drafts` | `finishDraft` | drafts finished since tracking began |
| `timedDrafts`, `draftMs` | `finishDraft` | drafts with a known, sane duration (`at − current.startedAt` within 0..2 h) and their total ms (H3) |
| `draftsSawLegend` | `finishDraft` | drafts in which any shown pack had a 레전드 card (`current.sawLegend`, set by every spin / reroll and by `pick`) (H4) |
| `bestXISwaps` | `replaceBestXI` (ok) | 베스트 XI swaps (H5); a formation change (`setBestXIFormation`, §3.12b) is not a swap and is not counted |
| `activeDays`, `lastDay` | `startDraft`, `finishDraft`, pack `buy` | distinct local dates with a draft or a pack: a date ≠ `lastDay` counts one more (H5) |
| `packsByGrade` | pack `buy` | `[루키, 주전, 에이스, 스타, 레전드]` packs bought (H6) |
| `cupOfficial`, `cupPractice` | `logic.noteCupRun(save, official)` | 9경기 runs: cup.js reports each new run it starts, once: official = the paid first run of a drafted team (`sim.cupOfficial` with `stored: false`); practice = every other new run (real-lab modes, the 베스트 XI, "다시 시뮬레이션", another lab than the stored one); replaying a stored official record is not counted. The official count is committed with the official run; a practice count stays in memory until the next commit (practice runs write nothing) (H7) |
| `spinCoins` | `spin` | coins paid for spins (`SPIN_COST` each, a free spin 0; added 2026-12-18 with the spin price, §3.6): next to `picks` it shows how often players spin for free. Saved and copied with backups, not shown as a tile or in `metricsText` yet (add both together) |
| `enhTries`, `enhWins` | `enhance` | 선수 강화 attempts made (paid) and those that added a star (§3.12c; `enhWins ≤ enhTries`). Saved and copied with backups, not shown as a tile or in `metricsText` yet |

Rerolls stay in `stats.rerolls` (one source). H2 (repeats on/off) and H8 (real results) need other
sources and are not shown.
기록실 section "플레이 데이터" (English label "PLAYTEST"): one tile per hypothesis, plain Korean, with a
short note on what it tells the designer — H1 고민한 픽 비율 (`nonTopPicks / picks`, plus 리롤 판당
`stats.rerolls / stats.drafts`), H3 평균 한 판 시간 (`draftMs / timedDrafts` as "m분 s초"), H4 레전드를
본 판 비율 (`draftsSawLegend / drafts`), H5 베스트 XI 교체 횟수 · 플레이한 날, H6 팩 구매 (등급별, 5 small
bars), H7 9경기 실행 (공식/연습; 공식 = max(`cupOfficial`, `stats.cups`) since sim.js already counts paid
runs) — "–" and a short line while there is no data — then `#play-copy` "플레이 데이터 복사"
(`[data-act="play-copy"]`: `app.copy(logic.metricsText(save, now))` inside the click handler) and the
small line "이 기기에서 플레이한 기록으로, 게임 기획 검증용이에요. 복사해서 보내 주면 게임을 다듬는 데
써요.". `metricsText` = the title line `[연구실 드림팀] 플레이 데이터 · YYYY-MM-DD`, one line per row with
the same numbers and words as the tiles (e.g. `H4 레전드를 본 판 비율: 100% (1판 중 1판)`, `H6 팩 구매
(등급별): 1팩 (루키 1 · 주전 0 · 에이스 0 · 스타 0 · 레전드 0)`), then `/// 연구실 드림팀 플레이 데이터`;
never undefined / NaN.

### 3.14 Missions and achievements
Daily: 3 distinct missions per local date (date-seeded RNG) from:
`d1` 드래프트 1회 완료 (1, 80) · `d3` 드래프트 3회 완료 (3, 200) · `r82` 팀 평점 82 이상으로 드래프트
완료 (1, 150) · `c50` 케미 50 이상으로 드래프트 완료 (1, 150) · `s2` 스타 등급 이상 카드 2장 영입
(2, 120) · `m1` MOM 카드 영입 (1, 200) · `rr` 리롤 사용 (1, 60) · `pk` 페널티킥 성공 (1, 100) ·
`sp` 카드 팩 구매 (아무 등급) (1, 100) · `l4` 한 연구실 선수 4명 이상으로 팀 완성 (1, 150).
`s2` counts the finished team's cards whose grade (the tier bands of data.js) is 스타 or 레전드 - never an
OVR number (it used OVR ≥ 85 before the bands moved).
`save.missions = { date, ids, prog: {id: n}, claimed: [] }`; rolls over when the date changes.
Achievements (claim once; 20): `first` 첫 드래프트 완료 100 · `r82` 팀 평점 82 달성 200 · `r86` 팀 평점 86
달성 500 · `r90` 팀 평점 90 달성 1000 · `chem100` 케미 100 달성 500 · `alb30` 도감 30장 200 ·
`alb60` 도감 60장 500 · `albAll` 도감 완성 1500 · `mom4` MOM 카드 4장 모두 수집 800 · `squad7` 한
스쿼드 7장 모두 수집 300 · `cupWin` 드림팀으로 우승 300 (§3.19) · `bx85` 베스트 XI 평점 85 달성 300 ·
`bx90` 베스트 XI 평점 90 달성 800 · `bx95` 베스트 XI 평점 95 달성 2000 · `bx97` 베스트 XI 평점 97 달성 MOM 티켓 1장 ·
`bx100` 베스트 XI 평점 100 달성 MOM 티켓 2장 · `bx105` 베스트 XI 평점 105 달성 카드 선택권 1장 · `bx110` 베스트 XI 평점
110 달성 MOM 티켓 3장 · `bx115` 베스트 XI 평점 115 달성 카드 선택권 2장 · `bx119` 베스트 XI 평점 119 달성 카드 선택권 3장
+ 칭호 "정점의 감독" (§3.12b, DEC-0014), in this order.
A reward is coins (`reward`, earned: `stats.coinsEarned` too) or, from bx97 on, items (`rewardItems`: MOM 티켓 into
`inv.mom`, 카드 선택권 into `inv.pick`) and a 칭호 (`rewardTitle`, into `save.titles`). Every `achievementList` row carries
`reward` (0 for an item reward), `rewardItems: { mom, pick }`, `rewardTitle` ('' for none) and `rewardText`, the Korean
line every screen shows ("+300 코인", "MOM 티켓 2장", "카드 선택권 3장 · 칭호 정점의 감독"); `claimAchievement` applies
all of it and returns `{ ok, reward, rewardItems, rewardTitle, rewardText }`. The 미션 rows show the reward (coins, or
the items and the 칭호 with icons, `.mt-mis.has-items`), "n / 25 달성" (every achievement reached, its reward taken or
not; pass-1 fix, 2026-12-22) and the earned 칭호 badge (`.mt-mis-title`); "모두 받기" and its toast sum everything ("보상 3개 · 2,000 코인 · MOM 티켓 3장 · 카드 선택권 1장을 받았어요", then "칭호 획득!
…"). Done-ness is computed from best/history/stats/도감, and for `bx*` from the current 베스트 XI team
rating (with its 강화 stars, §3.12c: 강화 alone can reach them); `ach.claimed` keeps every known id through `migrate`
(older saves keep their claims; the new goals start unclaimed).

### 3.15 Daily reward
Rewards `[100,150,200,250,300,400,600]`. `save.daily = { last, streak }`. Claimable when
`last !== today` (local date). `last === yesterday` → streak + 1, else streak = 1. Day =
`((streak − 1) % 7) + 1`.

### 3.16 Codes (trimmed, case-insensitive, once each)
`LABCUP` +500 coins · `HATTRICK` +3 리롤 티켓 · `MOM` +1 MOM 티켓. Modal hint: "처음이라면 LABCUP
을 입력해 보세요". Unknown → "없는 코드예요". Used → "이미 사용한 코드예요".

### 3.17 Odds
Per-card tier probability (bars, one decimal %) for 기본 / 행운 부적 / MOM 티켓, computed exactly
from the DB: squad weights × each card's exact chance to be among the 4 shown under the weighted
draw (§3.6), enumerated over all ordered draws. It must match the grade share of real spins. Notes
(updated 2026-12-18): "카드 한 장이 각 등급일 확률이에요. 첫 스핀 기준이에요. 진행 보장 때문에 마지막
한두 픽은 높은 등급이 조금 더 나올 수 있어요." (the fit guarantee, §3.6, ignored by the table), "카드
4장은 뽑힌 스쿼드 7명 중에서 나오고, 등급이 높을수록 덜 나와요. 한 번에 같은 카드가 두 장 나오지는
않아요." plus the §0 line, and a `[data-act="pack-odds"]` "카드 팩 확률 보기" button. The modal opens on 기본 from the
lobby / the draft, and on MOM 티켓 (`#odds-mom` checked) from the shop's "MOM 티켓 확률 보기" (§3.11, DEC-0014).
카드 팩 확률 (pillar P3: no hidden odds; meta.js `modals.packOdds(app, grade)`, also from each pack
tile's "확률" button): segmented 루키 / 주전 / 에이스 / 스타 / 레전드 (`#pack-odds-1..5`), the pack's name,
price and description, and a table 등급 × "확정 1장" / "나머지 2장" from `logic.packOdds(grade)` →
`{ guaranteed: [{ tier, name, p, pct }], others: [...] }` (rows 루키 → 레전드, each list sums to 1;
guaranteed = the guaranteed card's grade, others = each of the other two cards), computed exactly from
the same pools, weights and no-repeat rule as `drawPack` (a card's weight depends only on its grade,
so the three draws are enumerated by grade with whole card counts). Cells: one decimal %, "<0.1%" for
a tiny non-zero chance, "–" (screen readers: 0%) for zero; grades that never come out of that pack are
left out.

### 3.18 Settings
**Changed 2026-12-20 (the user's "이거 3개는 없애", with a screenshot of the dialog): the settings dialog no longer has
백업 코드 (`#set-backup-text`, `#set-backup-copy`), 백업 불러오기 (`#set-restore-text`, `#set-restore-btn`) or 처음부터 다시
(`#set-reset`).** It keeps 소리 and 저장 상태 (빠른 공개 left it on 2026-12-20: the user's "빠른 공개 없애"). `logic.exportCode` / `importCode` / `newSave` stay in logic.js
(tested, unused by the screen). So a save in a browser cannot be moved to another browser any more, and there is no
restart; the claude.ai page still saves to the signed-in account. Wherever the text below or §4.6 / §7 still lists
those controls, this paragraph replaces it.

소리 on/off · save status (계정에 저장됨 / 이 기기에 저장됨 /
저장되지 않음) · 백업 코드 복사 · 백업 불러오기 (textarea → confirm → replace) · 처음부터 다시
(danger, two confirmations).
Starting save: coins 300, inv all 0 (리롤 티켓, 행운 부적, MOM 티켓, 카드 선택권), no 칭호, settings `{ sound: true, fast: false,
formation: '321' }`.

### 3.19 경기장 리그 (the user's decisions of 2026-12-19; DEC-0016). It replaced the whole 9경기 시뮬레이션
The user's words: "이걸 게임 디자인대로 한다음에 기존의 9경기를 이걸로 대체, 승격하는 식으로", "스폐셜 경기장 이것도",
"토너먼트 이것도", "코인 량은 저거랑 똑같게". Tables live in `league-data.js`, rules in `league.js`, the screen in
`stadium.js`. Everything below marked **(call)** was decided while building and is open to retuning.

**Added 2026-12-20 (DEC-0018; the user's "요거 베스트 XI도 되게", "단 보상은 반으로 줄어듬"):** the 베스트 XI plays too.
`league.entryTeams` = the drafted teams that have not played (newest first), then the 베스트 XI (`at` −1,
`league.BESTXI_AT`); the team picker lists it last as "베스트 XI · 평점 N · 경기력 P · 보상 절반". It is never used up.
A win with it gives half the prize coins and half the 트로피 (`halfPrize`, rounded up; with the user's table the prize
is twice the fee, so a win gives the fee back and no more coins); a draw gives the fee back, a loss costs the fee and
that many 트로피 as always; a won stadium match still brings its one 승리 팩. In a tournament its prizes have half the
count (at least one) and half of each 트로피 milestone (`cupOffers(id, n, true)`; the run is stored with `bx: true`).
The stadium cards, the confirm dialogs and the result say "절반". With no drafted team waiting the team section shows
the 베스트 XI and keeps a "드래프트하러 가기" button.

**Added 2026-12-20 (the user's "이거 승부차기 자동으로 되는데 직접 하게", then "차는것만 만들어 막는건 괜찮음"):** a knockout
match that is level after normal time - every tournament round and the 무승부 없음 special - is no longer decided by
the simulation: the player takes the 승부차기. `playStadium` / `playCupRound` then return the match unsettled
(`shootout: true`, `league.pendingMatch`) and store it in `save.league.pk` (`{ k, id, at, formation, ids, seed, opp,
gf, ga, fee, my, op }`, + `bx`); at a special the fee is paid and the team used at kick-off. `league.shootoutKick(save,
aim 0 | 1 | 2)` plays the player's kick and, unless it decided the shootout, the opponent's kick of the pair by
itself; five each, then one each until a pair separates them (at 30 each the match seed decides). The odds are the
bonus penalty's (keeper and opposing kicker left / centre / right 32 / 36 / 32 %, a side kick 6 % wide; 36 / 28 / 36 %
until the pass-1 fix of 2026-12-22, when a kick to the centre scored 72 % and one to a side 60 %), so every aim and
both sides score about 64 % and the shootout is a guessing game. The last kick settles the match as usual (prize,
트로피, run, log with `pk: [mine, theirs]`). While one waits, no other match or tournament starts ("승부차기를 먼저
끝내 주세요") and the stadium screen opens straight at it (`#st-pk-box`: the kicks of both sides as dots, the goal of
the bonus penalty, `#st-pk-0/1/2` 왼쪽 / 가운데 / 오른쪽); every kick is stored before it is shown, so a reload keeps it.

**직접 하는 경기 (2026-12-23; this paragraph stands over everything said elsewhere of 주요 장면 and reveals).** The owner: "그리고 일반
경기도 기존의 정해진 2D 영상 말고 이걸로 ㄱㄱ". Later that day: "그리고 일반 리그는 직접하기 전처럼 걍 없게" - **a stadium or special match is
automatic again**: one question (취소 / 출전), `playStadium`, then its 주요 장면 in the match's own picture (`view/reel.js`, `Screen.film`),
결과 바로 보기 (`#st-skip`) skips them; one that waits in a save from before is still finished by hand as below. And then: "토너먼트도
직접플레이하지마" - **a tournament's round is automatic too** (`#st-cup-next`, `playCupRound`, its 주요 장면; the 승부차기 of a level round is still
kicked by the player; the 온라인 토너먼트 of four people stays by hand). A 친선 경기 with a friend who is not there is
played by hand on the match screen (`live.js`, `go('live', { hand: true, open: true })`) against a computer that leads the opponent's
real seven in its colours, on the stadium's own ground. **The played score is the result.** The dialog has two ways: 직접 하기
(primary) and 자동 경기 (`playFriendly` as before, the result at once, no film).
- **The save.** At the kick-off (`startHandMatch`) the fee is paid, the team used, the 베스트 VII's match of the day counted, and the match
  waits in `league.lm` (`{ k, id, at, formation, ids, seed, fee, t, n, c, e, g }`, + `bx`; only while one waits). `finishHandMatch` books
  it through `settleStadium` / `settleCup`, once. While it waits no other match or tournament starts ("진행 중인 경기를 먼저 끝내 주세요").
- **Leaving** (back, logo, another screen) asks first and is a 0:3 defeat (`forfeitHandMatch`). **A reload or a crash**: the 경기장 screen
  offers 이어서 하기 (`#st-hand-go`) once, with the goals and the clock of where it broke off (`handPlace`: every goal, every 10 s and when the page
  goes), the ball to the opponent; or 경기 포기. A second break, or one in the 승부차기, is a 0:3 defeat. A waiting match can not become an 자동 경기.
  While another tab plays it nothing is offered or booked: the beat of `live.js` is written before the save of the kick-off or of 이어서
  하기 (`claimMatch`) and taken away after the result is stored; 경기 포기 and the forfeit of a broken match look at it first.
- **An older version in another tab** drops `league.lm` with whatever it stores. The screen that plays holds the match (`handKept`) and puts
  it back before it notes or books anything (`handBack`), as long as the log shows no match of its kind and place since the kick-off and
  what the kick-off did still stands; else it is not booked and a message says so. Never twice (`tests/two-windows.test.js`).
  A window that slept while another one took 이어서 하기 (`lm.n` is higher by then) has lost the match too: it books nothing and leaves the
  other's beat alone.
- **At the whistle** nothing on the result can be pressed by a hand that still plays (`ui.js calmHands`): the result has the focus, not
  its first button, and presses are dropped until Space, Enter and a gamepad's A have been still for 0.6 s (a click only for the first
  0.6 s). The same for the end of a 연습 and of a match between two people. With `{ still: true }` a finger or the mouse has to rest too:
  for a single button that comes up under a hand that is already pressing (2026-12-26).
- **How strong the computer is** (`handEdge`): both teams play some points above or below their cards, so that a bot with an average hand
  gets out of a match what the 예상 승률 says (`HAND_WIN`, measured). Fewer matches end level by hand, so wins and defeats are weighed
  together. Prices and prizes are unchanged. Teams under 80 or over 100 play as if they had that mean.
  Measured with real pairs of teams, mean 90, win / draw / loss % (shown → played, 160 matches): 4 points below 4/37/59 → 13/14/73, level
  24/51/25 → 31/27/43, 4 above 58/37/5 → 67/15/18, 8 above 87/12/0 → 89/6/5; with a winner needed (100 matches) 29 → 31, 49 → 51, 76 → 83. The
  hand matters more than the cards: level teams, the bot 'novice' 0/5/95, 'skilled' 74/13/14 (80 matches each).
  Against the best seven of somebody who is not there the difference between the cards counts half (`AWAY_GAP`, 2026-12-27; **한 판** at the end of this file).
- **Twists.** 5 대 5: the two of each team who do not play stand at the touchline (`createMatch({ bench })`). 케미 2배: in my men's OVR. 무승부 없음 and
  every tournament round: 연장전, then the 승부차기 of the match itself (`decide`). A save with a waiting `league.pk` still finishes it as before.

**The hand-played 온라인 대전 (2026-12-20; this paragraph stands over what is said of the 온라인 대전 below).** The user:
"온라인 대전에서는 진짜 상대도 나도 온라인 일때만 되게하고 직접 캐릭터 컨트롤 하게", and to the question how: "두 사람이 동시에
조작". An 온라인 대전 is now a real-time 7-a-side match that both players steer by hand.
- **Asking.** 상대 찾기 picks a rival who is in the game now (as before), the confirm says what the match is, and
  `live.js inviteDuel` sends an invitation through the 우편함 (`inbox.js` kind `duel`, body = `live-net.js cleanCall`).
  The rival's game shows a dialog (수락 / 거절, 20 s; not while it is hidden, in a match, or without a 베스트 XI). The
  one who is asked always plays with the 베스트 XI (half the prize, never used up); the one who asks plays with the
  team chosen on the 경기장 screen. No answer in 25 s, a 거절, or 신청 취소 ends the call and costs nothing.
- **Calls from accounts that are no friends** (pass-1 fix, 2026-12-22, `hub.js`). One question a minute per account and
  four accounts a minute; the friend code beside the name; 이 사람 숨기기 among the answers (declines and hides). Over a
  draft, a running match, the tutorial or another dialog there is no question but a toast that says who calls and when
  it opens (up to 40 s, else the caller hears 'busy'); calls during a hand-played match are told after it. A call rings
  in every tab of the browser and stops in all of them once one has answered (localStorage `lab-dreamteam:calls`).
  Friends' calls are asked as before. (`hub.js` wraps `app.dialog` for exactly the call in which `live.js incoming` and
  `cup4.js invited` open their question: no `await` may come before that dialog.)
- **The line.** The store only carries the handshake (`inv`, `acc` with the WebRTC offer, `ans` with the answer,
  `no`, `bye`); the match travels over a WebRTC data channel between the two browsers (`live-net.js`; STUN:
  Google's public server). The asker is the host: its browser runs `live-sim.js` 30 times a second and sends a
  picture about 15 times a second; the other sends its input. No Firestore rule and no page capability changed.
  Where no direct line can be made (no WebRTC, or a network that lets none through), the asker is offered the
  former automatic match against the rival's 베스트 XI (`league.playDuel`) instead.
- **The match** (`live-sim.js`): pitch 105 x 68, `MATCH_SECONDS` 150 on the clock (stops after goals not counted),
  each side steers one player (the one on the ball, else the one nearest to it; the game switches), the other six
  hold the formation and one closes the ball down, the keepers play by themselves. With the ball: 패스 (to the
  team-mate the stick points at) and 슛 (the stick picks the corner); without it both buttons tackle. No throw-ins
  or corners: the ball comes back off the boards. OVR makes a player a little faster, his shot harder and truer,
  his tackle and his keeping surer. Keys: 방향키 / W A S D to run and **space for everything else** (the user's "패스
  슈팅 다 스페이스로", "그리고 수비도 스페이스", 2026-12-20): with the ball a short press passes and a press held for
  `HOLD_MS` (220 ms) shoots; without the ball a press tackles. J / Z and K / X still work as 패스·태클 and 슛·태클.
  Touch: a stick and two buttons (shown for coarse pointers).
- **What counts.** From the kick-off the match is noted in the save (`league.dl`, `league.startLiveDuel`). Full time
  settles it like the former 대전 (`league.finishLiveDuel`: 승 coins 100 and 트로피 15, 패 트로피 −10, half for the
  베스트 XI, a drafted team used up; a draw changes nothing) and the result shows on the 경기장 screen
  (`go('stadium', { tab: 'online', shown })`). Leaving in the middle (the back button, another screen) is a defeat
  by at least 0:3 and a win for the other; a line that breaks ends the match at the score so far; a game closed in
  the middle finds the match settled as a 0:3 defeat the next time it opens (`league.forfeitLiveDuel`). (Since
  2026-12-21 matches between two people do not touch the league; what leaving, closing and a second tab do now is in the
  2026-12-22 pass-1 entry at the end of §7.)
- **Smoothness** (the user's "렉이 좀 걸림", "움직임 더 부드럽게", 2026-12-20): the host sends a picture every tick (30 a
  second; every second tick at first), asks its timer twice per tick, and the guest sends a new direction at once.
  The screen (`live.js`) is two SVG layers (the pitch, painted once; the players and the ball, painted every frame),
  shows each picture at the time its tick says (not when it arrived), runs 40 ms (host) / 70 ms (guest) behind the
  newest one and carries the movement on a little (`AHEAD`) when the next picture is late.
- **Steady players** (the user's "선수 자체가 흔들리네", 2026-12-20): in `live-sim.js` a player turns at most `TURN` a
  tick, looks the way he runs and, standing or strolling, at the ball, and stops within 0.45 m of his spot. A
  picture carries positions in centimetres (`SNAP_K` 100) and each player's heading (`h`), which the screen eases
  into instead of guessing it from the movement; the screen runs 60 ms (host) / 95 ms (guest) behind and carries a
  late picture on by at most a fifth. `LIVE_VERSION` 2: two browsers on different versions do not start a match and
  are told to reload.
- **Defence and the ball** (the user's "수비 자동으로 압박하게(뒷공간이 텅빔)" and "선수의 공 잡히는 범위 더 넓히고 공 잡았을떄도
  속도 똑같게", 2026-12-20): of the defending side's players the game moves, the nearest goes right at the player with
  the ball and tackles by himself (0.7 of a pressed tackle's chance, at most every 1.2 s), a second stands 7 m
  behind him on the way to the goal; the defenders never stand in front of the ball or of the other side's deepest
  forward, stay beside the forward on their wing and sprint back when out of place; midfielders drop behind the
  ball. An outfield player takes a ball meant for him or rolling slowly from 1.7 m (1.05 before; a hard ball meant
  for somebody else from 1.1 m), and runs as fast with the ball as without it. Shots are harder ("슛 더 쎄게": 30 to
  37.5 m/s by OVR, 24 to 29.5 before); the keeper's catch is judged from the new speeds.
- **Later the same day** (the user: "선수 더빠르게 움직이게 하고, 스루 패스도 되게 하고 자책골 감지도 하게 하고 상황별 글자도 뜨게
  (예 : Miss)", then "컨트롤 하는 선수만 빼고 나머지 다 AI로직 적용"): players run 7.8 to 9.5 m/s by OVR (keepers 7.0). A
  pass with the stick forward at a team-mate who is ahead, with free space in front of him, is a 스루 패스 into
  that space (event `through`). A goal belongs to whoever played the ball on purpose last (`ball.kick`: a shot that
  comes off a defender or the keeper stays the shooter's); when that was a player of the conceding side it is an
  own goal (event `own`, goal slot = -(his slot + 1), listed as "자책골 이름"). A shot that passes the goal is a
  `miss`. The screen shows a word for a moment (`#lv-pop`: Through pass, Shoot!, Save!, Miss, Tackle!, Goal!, Own
  goal; English like the user's example). The player a side steers is moved by hand only (the one exception: a pass on
  its way to him, see 받는 선수 in the 2026-12-22 pass-1 entry at the end of §7); every other player is moved by the
  game: pressing
  and covering as above, and the nearest of them goes for a loose ball. `LIVE_VERSION` 3.
- **Shots, later still (the user's "슛 정확도 보정이 잇게 & 상대 수비랑 매우 가까울떄 슛하면 상대수비 관통하게").** The aim is
  corrected: half the old spread, and from inside `AIM_RANGE` (30 m) the line of a shot always crosses between the
  posts (0.5 m inside each); from further out it can still be a `miss`. A shot taken with opposing outfield players
  within `PIERCE_R` (2.6 m) of the shooter goes through them: `ball.thru` (a bit per player) keeps them from
  touching that ball for `PIERCE_S` (0.45 s). The keeper is never pierced, and a defender further away blocks as
  before. The two sides also take turns at acting first within a tick (the home side used to be a tick ahead and won
  about 59% of the decided computer-against-computer matches; now about 54%, inside the noise of 400 matches). Only
  the host's simulation changed, so `LIVE_VERSION` stays 3.
- **The dribble (the user's "그리고 드리블도 존재해서 관통할수 있게 수비수").** A third press, `c` in the input (Shift, or
  L / C; on touch the 드리블 button `#lv-c`): only the player with the ball, never the keeper. For `DRIBBLE_S` (0.6 s)
  he runs `DRIBBLE_K` (1.3) times as fast, the way the stick points or else the way he looks; an outfield opponent's
  tackle goes into nothing (the tackler stumbles 0.45 s), nobody nicks the ball off his foot, and outfield opponents do
  not stand in his way (no pushing apart). Then `DRIBBLE_CD` (2.5 s) before the next. Event `dribble` (last in
  EVENTS), word "Dribble!". The computer dribbles a quarter of the times a defender is within 2.8 m in front of
  it. `LIVE_VERSION` 4.
- **The gauges (the user's "슛 게이지하고드리블 게이지 보이게", then "게이지 소유 선수 에 뜨게").** `#lv-gauges`: two small
  bars without words right under my player who has the ball, moving with him (hidden while I do not have the ball;
  bottom left of the pitch at first). 슛
  (`#lv-g-shot`): with the ball, holding Space fills it over `CHARGE_MS` (900 ms); a mark at `HOLD_MS` shows where a
  pass becomes a shot; letting go later is a shot whose power (`p` 0..100 in the input) is how far past the mark it
  was, and a full gauge shoots by itself. K / X and the 슛 button charge the same way without the pass part. The
  speed of a shot is 0.88 (power 0) to 1.05 (power 100) times the player's own; a shot without a power (the
  computer's) has `SHOT_POWER` 70, the speed of before. 드리블 (`#lv-g-drb`): the wait for the next dribble, full and
  green when ready; the picture carries it as `d` [home, away] in ticks. `LIVE_VERSION` 5.
- **The look (the user's "그리고 매치도 일반 경기에서 보여주는 시뮬레이션 처럼 고퀄로").** The hand-played pitch is drawn like
  the 2D scenes of the other matches (highlight.js): sunlight and a dark edge over the grass, penalty and corner arcs,
  boards along both touchlines, goals with a mesh, posts and a frame (`.lv-net`) that bulges where the ball went in
  and swings back, with one flash of the pitch (none with reduced motion). Players swing boots and hands with the
  ground they cover and rest when they stand; the keepers wear black and gloves (drawn at the start, when the teams
  are known); the ball rolls (`.lv-ball-in`) and a hard one leaves a streak (`.lv-trail`). Still two layers: the
  pitch is painted once, only the actors' layer every frame; a limb is only touched when its swing changed.
- **플레이스타일 (the user: "선수별 플레이스타일을 만들고 구현하고 사용할거야", then the groups, a list of what each style
  is known for, and the list of who has which; "아 + 하고 기본 개념은 없애": no grades of a style; "게임 체인저 뺴"; "롱
  스로 없애").** `game/playstyle.js`: fourteen styles in six groups (득점: 감아차기, 데드 볼, 칩 슛, 파워 슛 · 패스: 긴 패스,
  예리한 패스 · 볼 컨트롤: 래피드, 테크니컬 · 수비: 가로채기, 견제 · 피지컬: 끈기와 인내, 브루저, 퀵 스텝 · 골키퍼: 긴 스로우).
  `BY_PERSON` is the user's own list (13 of the 28 players; some have several, the others none; 가로채기 and 견제
  are nobody's yet). The one-line `desc` of a style is written for this game (what it does here), not taken from
  the user's pasted wording, which reads like another game's text. A live team's player carries `ps`, a list (from
  the card's person, or as sent; cleaned, at most 6). In the hand-played match (`PS` in live-sim.js has every
  number): 감아차기 aims 0.9 m inside the post with 0.3 of the spread, and the keeper reaches 0.45 m less far to
  it; 데드 볼: for 6 s after a kick-off his pass flies and his shot is x1.1 and on target from anywhere; 칩 슛 lifts
  the ball when the keeper is within 14 m (softer; half the times it clears him for good); 파워 슛 x1.15 speed
  from outside the box (x1.04 inside); 긴 패스 flies from 18 m on, up to 58 m (nobody but the receiver touches it
  for 80% of the way, and it is chosen over a through ball); 예리한 패스 x1.15 speed, 0.4 of the spread, a through
  ball needs 2.4 m of space instead of 3.5; 래피드 x1.06 with the ball and a dribble at 1.42; 테크니컬 dribbles
  0.85 s, again after 1.8 s, is tackled less (-0.12) and robbed less; 가로채기 reaches the other side's passes
  from 2.1 m and holds them more often; 견제 tackles better (+0.12), robs more from close up and recovers sooner
  from a miss; 끈기와 인내 runs x1.07 without the ball, halves his time down and tackles again sooner; 브루저
  tackles a little better, holds the ball, is not pushed aside and leaves his man down 0.9 s; 퀵 스텝 closes 0.55
  of the gap to his top speed every tick (0.3 for the others) and is x1.03 at the top; 긴 스로우 is the keeper's
  pass through the air up to 62 m. (롱 스로 and the throw-ins that came with it are gone again: a ball over a
  touchline comes back off the boards.) The ball in the air is in the picture as `a` (0..100) and drawn bigger
  with its shadow apart. Words: Finesse shot!, Chip shot!, Power shot!, Long pass, Long throw.
  **Logos, not names (the user's "이름 말고 로고").** `styleLogoSVG(id)`: a round badge drawn for this game, the ring
  in the colour of the style's group (득점 yellow, 패스 blue, 볼 컨트롤 green, 수비 orange, 피지컬 purple, 골키퍼
  white), a white sign inside. They stand on the card's face (`.card-styles`, down the right edge under the
  position; not on a card that is not collected), in the card's detail (logo, name and what it does), beside the
  name over my player in the match, and **beside any player whose style is at work** (`.lv-fx`, 1.5 s; the user's
  "경기 내에서 플레이스타일 발동시 그 선수 옆에 뜨게"): the match notes it (`st.px`, in the picture as `x`: the last three
  [counter, player, [style numbers]]) on a shot (감아차기, 칩 슛, 파워 슛 from outside the box, 데드 볼), a pass (긴
  패스, 예리한 패스, 긴 스로우, 데드 볼), a dribble (래피드, 테크니컬), a tackle won (견제, 브루저) or survived (테크니컬,
  브루저), a ball nicked (견제) or cut off (가로채기), going down (끈기와 인내) and a burst from a stand by the
  steered player (퀵 스텝). In 연습 the computer's players have my players' styles. `LIVE_VERSION` 8. The automatic
  matches (sim.js) do not use styles.
- **친선 경기 1대1** (2026-12-20, the user's "친선 경기도 자동으로 1대1로 하게"): 친구 창의 친선 경기 버튼 → 경기장의 친구 줄에서 누르면, 친구가 접속 중(`profile.onlineState`)이고 베스트 XI가 있을 때 `inviteDuel(app, { rival, at, friendly: true })`로 직접 조작 경기를 바로 신청한다. 신청(`inv`)에는 `f: 1`이 실리고(`cleanCall`은 1/true만 1로 읽는다), 받는 쪽은 "친선 경기 신청" 대화 상자를 본다. 경기 화면은 `live` 뷰의 `friendly` 매개변수(제목 친선 경기)로, `startLiveDuel`을 부르지 않으므로 코인·트로피·기록·팀 출전 어느 것도 바뀌지 않고, 중간에 나가도 패배가 없다. 끝나면 `#lv-end`에 점수와 "친구 목록으로"가 뜬다. 친구가 접속해 있지 않거나, 응답이 없거나(timeout), 직접 연결이 안 되면(nolink, send) 알림 한 줄 뒤에 예전처럼 `G.playFriendly` 자동 경기로 간다. 거절·취소·통화 중이면 거기서 끝난다. 경기 프로토콜은 그대로라 `LIVE_VERSION`은 8.
- **연결 실패의 이유** (2026-12-20, the user's "상대와 연결하는 중이에요 뜨고 연결 안되는 문제"): a call that ends `nolink` carries `why`: `nortc`/`rtc`/`nocand` (this browser cannot make the line, code A1), `peer`/`peercand` (the other cannot, A2), `nostun` (one side has no public address: a STUN server was not reached, N1), `noroute` (both have one and still no way through: needs a relay, N2), `store` (the handshake line was not stored, S1), `silent` (no answer line came, S2). `live-net.js` `candidatesOf(sdp)` / `linkWhy(mine, theirs)` read it from the two descriptions; `live.js` `linkFailText(why)` gives the words and the code. The asked side sees a dialog that stays ("연결하지 못했어요" + 오류 코드), the caller sees the reason in the automatic-match offer. `ICE_SERVERS` names three public STUN servers (no relay: a TURN server needs an account that is the owner's to open), and a description without a public address waits `iceMoreMs` (2.5 s) longer before it goes out.
- **베스트 XI 직접 바꾸기** (2026-12-20, the user's "자동으로 설정되긴 하는데 원하면 선수 바꿀수 있게도 지원하게"): the lineup is still automatic (`syncBestXI`) until the player changes a slot. A player on the 베스트 XI pitch opens the 교체 dialog: the card in the slot with 카드 정보 · 강화, then `logic.bestXISwapList(save, slot)`, the 도감 cards of that position that may stand there (a card stands as often as the 도감 has copies; stars count in one slot, `autoXIStats`), best team rating first. `logic.swapBestXI` marks the lineup `manual: true` (kept in the save beside `auto: true`); `syncBestXI` then leaves it alone, and a better draft does not replace it. It ends with 자동 편성 on the band (`resetBestXIAuto`), a formation change, or a card of it leaving the 도감 (`bestXILineupOk` false). The older `bestXICandidates` / `replaceBestXI` stay for their tests and are not called.
- **경기 화면** (2026-12-20): the leave button of the live match is the round back button of every other screen; the opponent who has the ball wears his name (and 플레이스타일 logos) in a red tag `#lv-tag-opp`, as my steered player does in `#lv-tag`.
- **선물** (2026-12-20, the owner's "TSPS2Y 이 코드의 계정의 편지환 가장 높은 오버롤 카드를 없으면 있게하고 5성으로 해"): `logic.GIFTS` lists gifts of the game's owner, each for ONE account by its friend code (`{ id, code, card, stars }`). A save lives in its player's browser, so the account's own game takes the gift (`logic.takeGifts(save, friendCode(uid))`, called by `hub.js` as soon as the account id is known): the card joins the 도감 when it is not there, its stars rise to the gift's (never fall), once (`save.gifts`), with a toast. A gift with `set: true` leaves the card with exactly its stars (a way to take stars back; none in the list). A gift with `reset: true` names no card: the account starts again from a new save (cards, stars, coins, items, drafts, 베스트 XI, records, missions, league and 트로피 all go; the name and friends, the settings, the 거래소 journal and the gifts already taken stay), and the game goes to the lobby with a toast. Gifts are taken in the order of the list. Now for TSPS2Y: 편지환 04경기 (OVR 95) ★5, then (the owner's "TSPS2Y 이 계정 전체를 강화 5 지급 전으로 되돌려", "그냥 초기화", "확실하니까 진행" the same evening) the reset. It cannot be undone: a save lives in its player's browser and no earlier copy exists.
- **능력치의 차이** (2026-12-20, the user's "능력치에 따라 차이 더 크게"): `live-sim.js` `OVR_FX` holds how much a player's OVR counts in the hand-played match; every slope is about 1.6 to 1.8 times the one before: top speed 7.3 (OVR 60) .. 10.2 m/s (OVR 124), aiming error of passes and shots shrinking up to OVR 110 (100 before), shot speed, tackle chance per point of difference, foot steals, a keeper's saves, the first touch. Between two computer teams 10 points of OVR now win about nine matches in ten (three in four before). The automatic matches (`sim.js`) are unchanged.
- **킥오프** (2026-12-20, the user's "킥오프시 무조건 뒤로 보내게" and "시작 킥오프를 진짜 랜덤으로 정하게"): every kick-off of the hand-played match goes back by itself: `KO_BACK_T` (0.2 s) after the whistle `live-sim.js` `kickBack` passes the ball to a team-mate behind the kicker (a midfielder about ten metres away when there is one), who is the player that side steers from then on; nothing pressed before that plays the ball. A 데드 볼 player who receives it has the special first kick the kicker had before. The side that kicks off at the start is a coin toss on the host (`live-net.js` `kickSide`: the browser's `crypto.getRandomValues`, else `Math.random`; the caller's side always did before); after a goal the side that conceded kicks off, as before.
- **컴퓨터와 연습** (the user's "다른 플레이어가 없으면 컴퓨터랑 연습하기도 지원하게", 2026-12-20): the 온라인 대전 card has a
  second button (`#st-practice`), and 상대 찾기 offers it when nobody is there to play. `go('live', { practice: true,
  at })` runs the same match in this browser alone (`live-net.js createPractice`), the away side played by the
  game with my own formation and OVRs. Nothing is counted, used up or stored (`league.practiceTeam` takes any team,
  also one that already played, else the 베스트 XI); the end shows the score with 다시 연습 and 온라인 대전으로.
- New view id `live` (`app.js VIEW_IDS`), new files `live-sim.js`, `live-net.js`, `live.js`, `live.css`,
  `tests/live.test.js`. Nobody has seen the match in a real browser or over a real network yet: the simulation, the
  protocol and the screen were run in node and jsdom with a stand-in for WebRTC.

**Changed again on 2026-12-20, after the user saw the first version (this paragraph stands over everything under it).**
The user's words: "이거 더 크세\" (on a screenshot of the 2D pitch) · "그리고 경기 데이터 그냥 없애고 모든 경기에 저거 보여줘 2D" ·
"선택 뺴" / "선택하는거 하지마" · "그리고 경기중 채팅 뺴" · "이거 제거" (on the 기록실's 플레이 데이터 복사 row) · "그리고 카드 가치 1/4 그냥
둬" · "그리고 노래 새로고침해도 바로 나오게해".
- (Retired 2026-12-23, see 직접 하는 경기.) **Every match shows its 주요 장면 in 2D** (`Screen.wantsHighlight()` is true for every match): stadiums and specials
  too. The pitch is larger (`.hl` max-width 1040 px, 620 before).
- **경기 데이터 is gone**: no `#st-data`, no `match-stats.js` (the module and its test were removed).
- **No choices in scenes and no chat during a match**: both were asked for and called off the same day; nothing of
  them is in the game.
- **기록실**: the 플레이 데이터 복사 button (`#play-copy`) and its line were removed.
- **거래소 card value** stays at a quarter (`TRADE_PRICE.value` 0.25).
- **배경음** is tried the moment the page opens, not only after a press (`bgm.js` calls `sync()` at start); a browser
  that refuses sound before a press is asked again at the first press, tap or key (a finger counts for the browser only
  when it is lifted: `pointerup`, `touchend`; pass-1 fix, 2026-12-22).
- **채팅: reactions and replies** (the user's "디스코드 처럼 그 채팅 자체에 이모티콘 달수 있게&채팅에 답글 달수 잇게"): a + beside each
  message opens a row of eight emoji (`inbox.REACTIONS`) and 답글; a reaction is an inbox item `{ k: 'rx', from, peer,
  mf, mt, e, on, t }` (the message is named by its sender and time; the newest per reactor, message and emoji wins;
  stored in both boxes like a message; no unread count, no 우편함 row), shown as chips with counts under the message
  (`hub.toggleReaction`); a reply is a message with `re: { f, t, x }` (the answered message and its first 60
  letters), shown as a quote above the bubble that scrolls to the original (`hub.sendChat(app, peer, text, { re })`).
  The published Firestore rules and the claude.ai `inbox` rule fit as they are (docs/02-systems/firebase.md).
- **OVR ceiling 124** (the user's "오버롤 99 김규승 기준으로 강화 최대시 만점이 124이니까 최대를 124로 오버롤"): `data.OVR_MAX` =
  124, the best card (99) with every 강화 star (5 × +5). It replaces every 99 ceiling: a player in a match has card OVR
  + chemistry bonus + star bonus, at most 124 (before: the chemistry bonus stopped at 99 and the stars came on top); a
  drafted team's rating is min(124, rounded mean + chemistry bonus) (99 before); the 베스트 XI's rating stops at 124
  too; saved ratings are read up to 124. Wherever this document still says "cap 99", read 124.
- The 2D pitch fills the match view's width (the user's "여기서 경기화면 훨씬 더 키워"): `.st-hl` stretches, and `.hl` is
  as wide as the window's height lets the whole pitch be seen (at most 1040 px).
- **실시간 접속자 수, more exact** (the user's "그리고 실시간 인원수 정확하게 뜨게"): a heartbeat every 30 s
  (`PRESENCE_BEAT_MS`, 60 before) counted for 75 s (`PRESENCE_FRESH_MS`, 150 before), so the number follows within about
  half a minute; a tab that is hidden takes its heartbeat away at once and writes again when shown; on the Firebase
  store every device stamps and compares with the store's own clock (`db.now()`), so a device with a wrong clock counts
  like the others. It still counts open browsers of one store: the claude.ai page and the GitHub page count separately.
- **온라인 대전 only against accounts that are there now** (the user's "온라인 대전에서는 진짜 상대도 나도 온라인 일때만 되게"):
  the rival is drawn only from the profiles written in the last 75 s (`profiles.online()` since 2026-12-26, "온라인: 접속자 수와 읽기" at the end);
  with none, "지금 접속 중인 상대가 없어요. 잠시 뒤에 다시 찾아 주세요" and nothing starts. The match is still played by the two
  teams in the player's own browser; controlling the players by hand, asked for in the same message, is not built.
- **친구 접속 표시** (the user's "그리고 친구 온라인 표시도"): while its tab is shown, an open game writes its own profile
  again every `profile.SEEN_BEAT_MS` (2 minutes), so the profile's `t` says when the account was last there. A friend
  row shows `profile.onlineState(profile, now)`: a green dot and "접속 중" for a profile written in the last
  `ONLINE_MS` (5 minutes), else "N분 전 접속" / "N시간 전 접속" / "N일 전 접속" (`.so-on`, `.is-on`). No new store rule: it is
  the profile document every account already writes.

**Changed later on 2026-12-20 (this paragraph stands where it differs from the one under it).** The user's words, in
order: "여기 밑에 온라인 대전 버튼 만들고 거기 안에 온라인 토너먼트하고 친선경기 넣어" (on a screenshot of the lobby's 스페셜 경기장 /
토너먼트 / 경기장 tiles), then "아 친선경기 뺴고 온라인 대전, 온라인 토너먼트 만들고 친선경기는 친구 창에서 요청"; "그리고 경기별 추천
오버롤도 넣어"; "주요 장면 2D로 보여주는건 토너먼트 모든 경기, 대전 경기, 친선경기로 하고 주요장면 사이는 경기 데이터 보여줘"; "그리고 빠른
공개 없애".
- **Tabs** of the stadium screen: 경기장, 스페셜, 토너먼트, **온라인 대전** (`#st-tab-online`; two rows of two under 480 px).
  The lobby's right column (`.lob-right`: 스페셜 경기장 with two shares of the height, 토너먼트, 경기장) has a fourth tile under
  경기장, **온라인 대전** (`#tile-online`, art `menuArtSVG('online')`), which opens that tab. The tab holds two cards side by
  side: 온라인 대전 and 온라인 토너먼트 (its run, when one is in progress, stands under them).
- **온라인 대전** (`league-data.DUEL`: no fee; a win gives 100 코인 and 15 트로피, a draw nothing, a loss costs 10 트로피, never
  under 0 and never a relegation; the 베스트 XI wins and loses half; these amounts are the game's own, the user named none):
  `#st-duel-go` 상대 찾기 reads the other accounts' profiles (since 2026-12-26 those who are here now, `profiles.online()`),
  `league.duelRival(pool, myPower, rng)` draws one of the five accounts whose 베스트 XI is nearest to the chosen team's 경기력,
  a confirm names the rival and both 경기력, and `league.playDuel(save, at, rival, rng, now)` plays one match (a draw
  stays a draw) and settles it in the save: a drafted team is used up, the log row has `k: 'd'`. Without the shared
  store nothing starts ("지금은 다른 플레이어를 불러올 수 없어요…"); without any other 베스트 XI "대전할 다른 플레이어의 베스트 XI가 아직
  없어요". The opponent is the other account's team as its profile shows it, not a person who is online.
- **친선 경기** is no tab any more: the friends window has a "친선 경기" button on every friend row and on a friend's profile
  (`data-act="friendly"`), which opens `go('stadium', { friendly: <friend id> })`: the stadium screen with the team
  picker and that one friend's row (the list of the paragraph below); the match itself is unchanged. After it,
  `#st-list` reads "친구 목록" and goes back to the friends window.
- **추천 오버롤, made to fit** (the user's "경기장 별 추천 오버롤을 더 잘맞게", 2026-12-21; this replaces the rule of
  the next bullet, opponent + 5 everywhere). `league-data.js WIN_CURVES` holds the win and loss rates by margin
  (the team's 경기력 minus the opponent's strength, −8..+12), measured with the real engine by
  `tools/measure-rec.mjs` (6,000 matches a point, `league.trialMatch`), one curve per kind of match: plain, ko
  (a tournament round, 무승부 없음), five (5 대 5), chem2 (케미 2배). `league.recOvr(def)` = the lowest 경기력 that
  wins there at least `REC_WIN` 70 % of the time: opponent + 4 at a plain stadium (72 % wins, 27 % draws, 1 %
  losses), + 5 at 5 대 5, + 3 at 무승부 없음, + 4 at 케미 2배. `league.cupRec(def)` = the lowest 경기력 that wins all
  three rounds at least `CUP_REC_WIN` 50 % of the time (86 / 88 / 90 / 92 / 94 / 95; it was the final's opponent
  + 5). With a team chosen every stadium and special card also shows that team's own chance (`.st-odds`: "내 팀
  예상 승률 72% 무 27% · 패 1%", `league.winOdds`; the three shares always add up to 100: the draw is what the rounded
  win and loss leave, pass-1 fix, 2026-12-22), and every tournament card "내 팀 우승 확률 57%"
  (`.st-odds-in`, `league.cupOdds`). tests/league.test.js measures a few points again and fails when the stored
  curves no longer say what the engine does.
- **추천 오버롤** (`league.recOvr(opp)` = the opponent's strength + `REC_MARGIN` 5): on every stadium and special card
  (`.st-rec` in the card's list: "추천 오버롤 84 이상") and on every tournament card for its final (`.st-rec-in`), green when
  the chosen team's 경기력 reaches it, amber when not. Measured with the low-spread goals: a team 5 above its opponent
  wins about 88 % of its matches, draws the rest and practically never loses.
- **주요 장면 in 2D** (`highlight.js`, styles `highlight.css`, 3.19.2 below) play in every tournament round (토너먼트 and
  온라인 토너먼트), every 온라인 대전 and every 친선 경기; a stadium or special match keeps the short reveal. Between the scenes
  the **경기 데이터** (`match-stats.js`) follow the clock.
- **빠른 공개 is gone**: the switch left 설정 (`#set-fast`) and the draft screen (`#dr-fast`). `save.settings.fast` stays in
  the save's shape but is not read; `app.fast` is true only with the play-through tests' key
  (`localStorage['lab-dreamteam.dev-fast'] = '1'`), so every player sees the reveals (reduced motion still skips them).

**3.19.2 주요 장면 and 경기 데이터 (no screen plays them since 2026-12-23, see 직접 하는 경기 in 3.19; 2026-12-20; the user: "모든 경기의 주요장면을 2D 그래픽으로 보여주는걸 할거야 ... 퀄리티 높아야되").**
`highlight.buildScenes({ scorers, home, away, seed, extras })` turns a match's scorers into scripted scenes, pure and
deterministic: one `goal` scene per goal (eight patterns: 스루패스, 크로스, 컷백, 중거리 슛, 단독 돌파, 리바운드, 역습, 원투 패스, each
mirrored at random) and up to two chances (`save` 선방, `post` 골대, `wide` 빗나감) at minutes without a goal; the chances
never change the score. `highlight.mountHighlight(box, { home, away, reducedMotion, onCue })` draws a top-down pitch
(the attacked goal at the top; the attacking side always plays upwards) and `play(scene, { speed })` runs one scene on
its own requestAnimationFrame timeline: players who run, turn and shoot, a ball with a shadow that leaves the ground
on lofted passes, the keeper's dive, the net, slow motion at the shot, name tags for the passer, the shooter and the
keeper, and a caption (minute, 골! / 선방 / 골대 / 빗나감, scorer and 도움). The stadium screen (`Screen.playHighlights`)
mounts it in `#st-hl` above the goal list and plays the scenes in order: the clock runs to the scene's minute
(`#st-data`: 경기 데이터 with a clock bar and five rows, 점유율 / 슈팅 / 유효 슈팅 / 코너킥 / 파울, home left, away right), the
scene plays, a goal is then added to the list and the score; after the last scene the data stand at 경기 종료 and the
result follows. "결과 바로 보기", leaving the screen or reduced motion end the scenes at once (the pitch is removed, the
data show full time). `match-stats.buildStats({ scorers, scenes, home, away, seed })` draws the data from the match's
own seed so that they agree with it: every goal and every 선방 is a shot on target, every 골대 / 빗나감 a shot, counts
only grow with the minute, possession follows the two teams' mean OVR. Tests: `tests/highlight.test.js` (the scripts:
everyone stays on the pitch, passes arrive, the ball ends where the scene's kind says), `tests/match-stats.test.js`.
Still to come, asked for on the same day and not built yet: choices in some scenes (10 seconds, a random pick after
that, an outcome that follows the positions on the pitch), emoticons and chat while a match plays, reactions and
replies on chat messages.

**Added 2026-12-20 (the user's "여기에 온라인 토너먼트 하고 친선 경기도 추가해", on a screenshot of the 경기장 / 스페셜 / 토너먼트
tabs):** two more tabs, in this order: 경기장, 스페셜, 토너먼트, **온라인 토너먼트**, **친선 경기**. Both play against other
accounts' 베스트 XI as their profiles show it (`profiles/<account id>`.xi: formation, the seven card ids, each slot's
stars). The opposing team is built on this device from those cards (`league.xiTeam`: OVR + the team's chemistry bonus,
cap 99, + the stars' bonus), never from a number the other account wrote, and the match is simulated here like every
other match: the other player need not be online and there is no live two-player match **(call: the game has no
server for one)**.
- **친선 경기** (`league.playFriendly(save, at, friend, rng)`): the tab lists the save's friends with what their profile
  shows (league, 트로피, 베스트 XI 평점, 경기력; `app.profiles.getMany`, "불러오는 중" while it loads, "지금은 프로필을 불러올 수
  없어요" without the shared store, `#st-fr-reload` 새로 고침). A friend with a 베스트 XI has a "친선 경기" button
  (`[data-act="friendly"][data-id]`); it plays the chosen team (any team that can play) against that 베스트 XI at once.
  **Nothing is at stake and nothing is written**: no fee, no coins, no 트로피, no log row, and the team is not used up
  (the save is byte-for-byte the same; played by hand since 2026-12-27 it is a 한 판, which writes `save.away` and nothing else). A draw stays a draw (no 승부차기). The result says "친선 경기라서 코인과 트로피는
  그대로예요" and offers "친선 경기 목록" instead of "다시 드래프트". No friends: "아직 친구가 없어요" and `#st-fr-add` to the
  친구 screen.
- **온라인 토너먼트** (`league-data.ONLINE`: fee 100 코인; winning the 8강 / 4강 / 결승 gives 100 / 200 / 400 코인 and 10 / 20 /
  40 트로피 **(call: the user gave no amounts)**; the 베스트 XI pays and wins half, as everywhere). Entering
  (`#st-on-go`, `data-act="online"`, after `app.confirm`) reads the two rankings once (`app.profiles.top('tr')` and
  `top('r')`, without the player's own account) and `league.startOnline(save, at, pool, rng, now)` seats seven other
  teams (`onlineSeats`): accounts with a 베스트 XI that plays, drawn from the 14 nearest in 경기력 to the entering team;
  a seat no account fills goes to a lab squad shifted to within 3 OVR of the player's 경기력 (the screen says
  "연구실 팀", and a toast says how many seats they took). When the shared store cannot be read at all the game refuses
  ("지금은 다른 플레이어를 불러올 수 없어요. 잠시 뒤에 다시 해 주세요") rather than fill every seat with lab squads. The fee is
  paid once and a drafted team is used up by entering. The run lives in `save.league.on`
  (`{ at, formation, ids, won, seed, fee, opps: [7 seats], bx? }`; a seat is `{ u, n, f, ids, st }` - the account's
  team as it was then - or `{ b: squad id, sh: OVR shift }`), so the bracket never changes under the player and later
  rounds need no network. Bracket: 8강 나–seat 0, 1–2, 3–4, 5–6; the ties the player is not in are decided by knockout
  simulations from the run's seed (always the same), and a round's winners are shown once the player has won that
  round. `league.playOnlineRound` plays the next round (`#st-on-next`, `data-act="oround"`): a win gives that round's
  coins and 트로피 (promotion as usual), a loss ends the run and costs no 트로피; level after normal time is the player's
  own 승부차기 (`save.league.pk` with `k: 'o'`), like every knockout match. The log row has `k: 'o'` and the round; the
  기록실 calls the opponent "다른 플레이어" (or the lab squad). A tournament (`league.run`) may run beside it.
  `normalizeLeague` keeps a stored run strictly (exactly seven valid seats, else the whole run is dropped) and
  `league.onlineRun` returns null for a run it cannot rebuild (an unknown squad), after which a new one may start.

**Changed 2026-12-20 (the user's "그리고 경기 별 기복이 거의 없게"):** a side's goals are no longer a Poisson draw around
its expected goals λ. They are λ rounded down, plus one more goal with the chance of λ's fraction (`sim.goalsFor`: one
rng draw, the same mean, capped at 9). So luck moves a score by at most one goal a side: the same two teams end within
a goal of the same score every time, a clearly stronger team (about 4 OVR and more) no longer loses, and teams of
equal strength draw often (a draw gives the fee back at a stadium; a knockout goes to the 승부차기). This holds for
every match of the game (stadiums, specials, tournaments, the online tournament, friendlies, the retired lab cup).
`GOAL_SCALE` went from 24 to 26 to keep the lab cup's measured title share in its band (63.7 % for typical teams;
at 24 it measured 65.6 %). The stadiums' opponent strengths and every prize are unchanged, but what they mean
changed: measured with each of the twelve lab squads as the drafted team (경기력 82-89, no stars, 300 matches each),
win / draw / loss is 90 / 10 / 0 % at the first stadium (opponent 79), 63 / 31 / 6 % at the second (82), 40 / 43 / 17 %
at the third (84), 21 / 43 / 36 % at the fifth (86), 4 / 28 / 68 % at the seventh (89) and 1 / 6 / 93 % at the last (92).
So the "17 % of the last" measured under the old draw (in the list below) no longer holds: a team clearly under a
stadium's strength now loses there nearly every time, and a team clearly over it wins nearly every time.

> **Amounts in this section are those of 2026-12-19.** Fees and prizes are ten times as big since 2026-12-21, and the 트로피 are
> counted in another unit since 2026-12-23 (section 7, "트로피 단위", [DEC-0022](docs/99-decisions/DEC-0022-trophy-unit.md)): what a
> match gives and takes there now is in `league-data.js` (`trophies`, `lose`, `miles`).

- **One 출전 per draft.** A finished drafted team (the latest result, then `save.history`) may enter ONE stadium match or
  ONE tournament; `league.used` remembers the teams that went (by `at`, the newest `USED_MAX` 40). The 베스트 XI does not
  play here. The team plays with its cards' 강화 stars **(call)**.
- **A stadium match** (`playStadium`): pay the fee, one match against a random real-lab squad shifted to the stadium's
  strength (`opp`, mean OVR). Win: the prize coins and the same number of 트로피 (so coins net = prize − fee). Draw: the
  fee comes back, nothing else. Loss: the fee is gone and min(트로피, fee) 트로피 too **(call)**. The first stadium is free
  when the player has fewer than 25 coins, so nobody is locked out **(call)**.
- **Stadiums: fee → prize coins + 트로피, exactly the user's numbers.** League 1: 25 → 50, 250 → 500. League 2: 1,000 →
  2,000, 2,000 → 4,000. League 3: 4,000 → 8,000, 8,000 → 16,000. League 4: 16,000 → 32,000, 25,000 → 50,000. League 5:
  32,000 → 64,000. A stadium opens at its league. The last two also want a 베스트 XI rating (90, 95) **(call)**.
  Opponent strengths 79, 82, 84, 85, 86, 88, 89, 90, 92 **(call, measured: an unstarred drafted team wins about 59 % of
  the first and 17 % of the last; +8 OVR from 강화 wins about 40 % of the last)**.
- **Leagues, promotion and relegation.** 루키 0, 주전 1,000, 에이스 10,000, 스타 60,000, 레전드 250,000 트로피 **(call)**.
  Reaching the next league's line promotes at once and protects from relegation for `PROMO_SHIELD` 3 matches. A loss that
  leaves the 트로피 under `RELEGATION_SHARE` 80 % of the current league's line relegates one league (never while
  protected) **(call)**. The screen states the rule as it is checked, after the loss ("패배 후 40 미만이면 강등"). The
  출전 question says what a loss would take (`league.lossAt`): the fee, the 트로피 (from a free entry too: "지면 트로피
  1 손실, 코인은 그대로") and, when it would relegate, "이번에 지면 루키 리그로 강등" with the 출전 button in the danger
  colour (pass-1 fix, 2026-12-22). `league.peak` keeps the highest league reached.
- **스페셜 경기장.** One at a time, each open `SPECIAL_DAYS` 2 days in a fixed rotation by date, with a countdown **(call)**.
  The user's four: two at league 4 with 10,000 → 20,000; league 5 with 26,000 → 52,000; league 5 with 30,000 → 90,000
  트로피 only. Each has one rule twist **(call)**: `five` (the top five of the seven play), `nodraw` (a draw goes to
  penalties), `chem2` (chemistry counts double), `glory` (트로피 only).
- **토너먼트.** Six cups; the fee is paid once, then three knockout rounds (8강, 4강, 결승; a draw goes to penalties)
  **(call)**. Each round won gives that round's prize and lifts the run's 트로피 to its milestone; a cup's rows show what
  the round adds (`gain`, 새내기 컵 +3 / +1 / +4), not the milestone (pass-1 fix, 2026-12-22); a loss ends the run
  and costs no 트로피.
  Fees and milestones, the user's numbers: 100 → 50 / 75 / 150; 2,500 → 1,250 / 1,875 / 3,750; 10,000 → 5,000 / 7,500 /
  15,000; 100,000 → 50,000 / 75,000 / 150,000. The two gem cups of the reference became coin cups (the game has no
  gems): 150,000 → 75,000 / 100,000 / 225,000 and 200,000 → 100,000 / 125,000 / 250,000 **(call)**. The three prizes of a
  cup are card copies ×N, a pack and an item, fixed by `(cupId, n)`; 갱신 draws the next set: free once a local day, then
  `CUP_REFRESH_SHARE` 10 % of the fee **(call)**, asked first with its price ("총장배 보상 3개를 새로 뽑기 · 100,000코인";
  pass-1 fix, 2026-12-22). The top cups are locked by league and 베스트 XI rating.
- **승리 팩 보관함** (the user's request of 2026-12-19: "매치 마다 팩 보상 얻는데 그 팩 모아놓는거 (각 등급마다 기다려야
  열리는데 높은 등급일수록 더 오래 기다려야되고 이게 꽉차면 팩 더 못받음 매치 이겨도)"). `PACK_SLOTS` 4 slots, shown in the
  lobby's bottom centre. A won stadium or special match puts one pack there (`addWinPack`); with every slot taken the win
  brings no pack (the result says so). A pack opens after its grade's wait and gives three cards like a shop pack
  (`openWinPack`, `logic.drawPack`). **(calls)**: the pack's grade is the stadium's league (league 1 → 루키 팩 … league 5 →
  레전드 팩); waits `PACK_WAIT_MIN` 10 분, 30 분, 2 시간, 6 시간, 12 시간; every pack's wait runs from its win, all at once;
  tournament rounds bring no 보관함 pack (they have their own prizes); a draw or a loss brings none.
- **Save.** `save.league = { v, lv, peak, tr, shield, used, stat: { p, w, d, l, up, down, cp, cw, won, paid }, log, run,
  cups, freeRefresh, packs: [{ g, at, open }] }` (`newLeague`, `normalizeLeague`; `logic.migrate` adds it to old saves). The 9경기's old fields
  (`stats.cups / cupWins`, `history[i].cup`, `best.cup`) stay as stored and are only read (the 토너먼트 우승 achievement
  still counts an old win).
- **Missions and achievements** (`logic.noteLeagueMatch`): daily `st1` 경기장 경기 출전 100, `sw1` 경기장 경기 승리 150;
  `lgWin` 100, `lgReg` 300, `lgAce` 1,000, `lgStar` 3,000, `lgLeg` 10,000; `cupWin` is now "토너먼트 우승" (same id).
- **Entry points.** Lobby `#tile-stadium`, `#tile-special`, `#tile-tour`, `#lob-league`, `#lob-track`; the draft result
  `#dr-stadium` "이 팀으로 경기장 출전"; 기록실 and 베스트 XI `[data-stadium="<at>"]` / `[data-act="stadium"]`. All do
  `app.go('stadium', { tab?, at? })`. With an `id` (of a ground, special or cup: `goal-rules.js placeOf`, so the 다음 line and 랩) that card is brought
  into the window (2026-12-27; it was the second card, under the edge of a phone).
- **Not done yet.** The coin economy as a whole was not retuned for these stakes (leagues 3-5 need far more coins than a
  draft pays: about 150 a draft against fees of 4,000 and up).

### 3.19x 9경기 시뮬레이션 (retired 2026-12-19: no screen runs it; the text below is history and the engine's contract)
The user asked to simulate the tournament's 9 matches "with that team". The poster's format:
4 teams, 9 matches = 6 group matches (round robin) + a 3-match stepladder knockout:
3·4위전 (group 3rd vs 4th) → 2·3위전 (group 2nd vs the 3·4위전 winner) → 결승전 (group 1st vs
the 2·3위전 winner). Final places: 1 final winner, 2 final loser, 3 the 2·3위전 loser, 4 the
3·4위전 loser. Group pairings as on the poster: 01 KH–KL, 02 PP–SY, 03 SY–KH, 04 PP–KL,
05 KH–PP, 06 KL–SY.

Modes:
- `rest` 남은 경기 예측: the 4 real labs; 01–04 keep their real score and MOM (no scorer list,
  tagged "실제 결과"); 05, 06 and the knockout are simulated.
- `all` 9경기 새로: the 4 real labs; all 9 simulated.
- `dream` 드림팀 출전: a finished 7-card dream team takes one lab's place (the player picks which;
  default = the lab with the most cards in the team, ties → current standings order); that lab's
  code becomes `DT` in the pairings; all 9 simulated. Players picked for the dream team still play
  for their own lab too (small note in the setup: "드림팀 선수도 자기 연구실 경기에는 그대로 뛰어요").
  The 베스트 XI (§3.12b, DEC-0009) can play too: it is the finished team with `at = -1` (its current
  lineup with the swaps, its own chemBonus), named "베스트 XI" with a paper "XI" badge everywhere on
  the screen, and it is always a practice run (no coins, nothing stored).

Teams: `{ code, name, short, mark, color, players: [{ id, person, name, pos, ovr, lab }] }`. A real
lab fields its 7 members with their 기본 card OVR (`<LAB>B-<idx>`). The dream team fields its 7
cards with their OVR + the team's chemBonus (cap 99); name/short "드림팀", mark "드림", colour
`#fbf8ee` (paper badge with a black ring). The 베스트 XI (at -1) also plays with its 강화 stars
(§3.12c): each player = min(99, OVR + chemBonus) + that card's star bonus (`logic.enhBonus` = stars × OVR
per star), so a starred player may pass 99 (a card in two slots has its stars in both); without stars it
plays exactly as before. Its chemBonus is the lineup's own, as before; drafted teams (practice and
official) and the labs never have stars. Every strength formula takes OVRs past 99 (weighted means; λ,
the PK chance and the scorer weights are clamped or floored as below).
Strength: `atk` = weighted mean OVR with weights FW 3, MF 2, DF 1, GK 0; `def` = weighted mean
with GK 3, DF 2, MF 1, FW 0.
Goals of A vs B: `λ = clamp(2.2 × exp((atk_A − def_B) / GOAL_SCALE), 0.25, 6.5)` with `GOAL_SCALE = 26`
in sim.js (it was 12; with the 2026-12-17 ratings 12 gave 65–75 % dream titles and 3.0–3.1 goals per
team per match, outside the targets of §7, so the cup agent doubled it to 24; 26 since 2026-12-20, see below;
sim.test.js prints the shares); goals = ⌊λ⌋ + 1 with probability λ − ⌊λ⌋ (one rng draw), capped at 9. Until
2026-12-20 this was Poisson(λ); the user's "경기 별 기복이 거의 없게" replaced it with the draw of the smallest spread
that keeps the mean (§3.19). Measured after the change: typical dream teams (rating 82–86) win 63.7 % of their cups
(82: 30 %, 84: 63 %, 86: 87 %), 2.54 goals per team per match, 40 % of matches drawn, 45 % of knockout matches to
penalties; the weakest lab wins about 1 % of the real-lab cups.
Scorers: each goal goes to a player of the scoring team with weight `posW × max(1, ovr − 65)`,
posW FW 6 · MF 3 · DF 1 · GK 0.05; minute uniform 1–30, listed in minute order.
MOM: from the winning team (both teams on a draw): highest `3 × goals + (ovr − 70) / 4 + rng()`,
+2 for the GK/DFs of a team that kept a clean sheet.
Knockout draw → 승부차기: 5 kicks each, then sudden death (max 10 rounds, then a coin flip); a
kick scores with `p = clamp(0.78 − (keeperOvr − 75) × 0.01, 0.55, 0.9)`; shown "2:2 (PK 4:3)".
Group table: 승 3 · 무 1 · 패 0; ties → goal difference, goals for, head-to-head, then the rng.
Deterministic: everything is drawn from `mulberry32(seed)` in a fixed order, so the same inputs
and seed always give the same cup.

Rewards (dream mode only, once per drafted team): the first dream simulation of a finished team
that is still in `save.history` (matched by its `at`) is official: it is stored on that history
entry as `cup: { seed, replaced, place }`, pays `CUP_PRIZES = { 1: 250, 2: 150, 3: 100, 4: 60 }`
coins, and counts `stats.cups` (+ `stats.cupWins` on a win). Opening it again replays the same
stored cup (no coins). "다시 시뮬레이션", real-lab modes, the 베스트 XI and teams no longer in history
are practice runs: new seed, nothing stored, no coins (`sim.cupOfficial` is null for any `at < 0`).
New achievement `cupWin` 드림팀으로 우승 300 (done when `stats.cupWins ≥ 1`). Every new run started is
reported once to `logic.noteCupRun` (playtest H7, §3.13b; a replay of a stored record is not).

Screen (§4.10): setup (mode; for dream: which finished team — the latest result, the best team, the
베스트 XI or a recent draft; default = the latest drafted team, the 베스트 XI only when it is the only
team — and which lab it replaces; the 베스트 XI shows the status "베스트 XI 출전 · 도감 카드로 바꾼 선수
그대로 나가요. 연습 경기라 코인은 없어요." and the start label "베스트 XI로 연습 시작") → run: the 9
matches revealed one by one (~0.7 s each, "결과 바로 보기" skips; reduced motion = all at once) in the
poster's results style (no., teams with emblems, big italic score, PK note, black MOM box + name, small
scorer line), the 리그 순위 table updating after every group match, the knockout ladder, the
simulation's 득점 순위, and a final banner ("우승 강승환·현지우", "드림팀 우승!" or "베스트 XI 우승!", the
dream team's place and coins or "연습 경기 · 코인 없음") with `#cup-copy` "결과 복사" (pillar P5; only once
the banner is up, never during the reveal): `app.copy(sim.cupShareText(cup, { kind, bestXI, record }))`,
5 plain lines - e.g. `[연구실 드림팀] 9경기 시뮬레이션 · 드림팀 우승 (강승환·현지우 자리) · 공식 기록` (the
베스트 XI: `베스트 XI … · 연습 경기`; real-lab modes: `남은 경기 예측 · 신동호·육민정 우승`), `최종 순위 1위 …
· 4위 …`, `결승전 <champion> a:b (PK x:y) <opponent> · MOM <name>`, the top scorer line (`[공동 ]득점 1위
<name> (<team>) N골`, `… 외 n명` past 3, ` · 시뮬레이션 경기만` in `rest`, or `득점 순위: 골 없음`), `/// LAB
FOOTBALL CUP`.
Entry points: lobby `#tile-cup` "9경기 시뮬레이션" (plus a link in the 대회 현황 panel), the draft
result `#dr-cup` "이 팀으로 9경기 시뮬레이션", records `[data-cup="<at>"]` on each recent draft row (and
on the best team when there is no 베스트 XI), and the 베스트 XI band's `[data-cup="-1"]` "베스트 XI로
9경기" (기록실 and the 베스트 XI screen); every one does `app.go('cup', { mode: 'dream', at })`.

### 3.20 카드 거래 (거래소; the user's requests of 2026-12-18 and 2026-12-19, DEC-0011, DEC-0015)
"WIFI있을떄 되는 카드 거래도 만들어 (코인또는 카드로 교환, 예 : A카드 = B카드 +5000코인)", narrowed the same evening to
one card for an asking price ("거래를 정확히는 코인으로 즉 요구 금액"), with the 강화 stars shown and going with the card
("이것도 거래에 보이게 즉(강화 등급도 보이게)", "별도 함께 넘어감") and an enhanced card classified apart ("강화한 카드는
다르게 분류해서 해결해"); on 2026-12-19 the 도감's 거래소에 팔기 took the place of 사본 교환 ("아니 카드 교환 말고 카드를 코인
가격에 파는걸로", §3.12d). The rules the user approved are in `docs/02-systems/card-trading.md` (the source; do not
restate them differently here), DEC-0011 and DEC-0015; this section says how the game carries them out. Protocol:
`trade-net.js`; save side: `logic.tradeBank` / `tradeSellInfo` / `tradeReceiveInfo` / `tradeLedger` (§4.4); screen:
`trade.js` (§4.11).
- **Online only, with write access** (platform requirement): trading needs `window.claude` (db + user with a viewer
  id), a connection and write access to the game's shared data (`user.can('data.write')`; refused writes decide when
  the platform does not say). Other players get write access from the owner (Share: editor, or participant on a
  team plan). Otherwise the 거래소 shows why and stays closed; the rest of the game works offline and without the
  platform. The lead declares capabilities `{ db: {}, user: { scopes: ['profile'] } }` before publishing.
- **GitHub Pages (Firebase)** (the user's "깃허브에서도 실시간 인원 이거 보이게 하고 거래소도 되게", "Firebase 만들기",
  2026-12-20; docs/02-systems/firebase.md). Without the platform, `app.js` awaits
  `installFirebaseCloud()` (`game/cloud-firebase.js`) before `store.connect`: when the owner has pasted a Firebase
  project into `game/firebase-config.js` (`FIREBASE_CONFIG`, else null: nothing is loaded), the browser signs in
  anonymously and a stand-in `window.claude` (`firebase: true`) answers `use('db')` with an adapter over Cloud
  Firestore that keeps the platform db's contract (documents, `acquire` leases as `market_leases/<id>` documents in
  a transaction on the store's clock, queries, `onSnapshot`, plus `count()`), and `use('user')` with the anonymous
  uid. `market`, `presence`, `profiles`, `inbox` and `chat` exist there (plus the adapter's own `market_leases` and
  `clocks`); the save stays in localStorage. Who may write what is in the Firestore Rules of
  docs/02-systems/firebase.md (pass-1 fix, 2026-12-22: only the seller changes or deletes a 판매, one buyer may take an
  open one, a running lease of somebody else is not written over, nothing is dated more than a few minutes ahead of the
  server's clock); the owner publishes them by hand. The 거래소 and the visitor count
  then work as on claude.ai, without names ("동료"). Claude never types the config: the owner pastes it.
  When the project does not start or refuses, the page names the cause (`firebaseProblem()` /
  `firebaseProblemText()`: Anonymous sign-in off, Rules, Firestore missing, the config, the network): a
  "연결 안 됨" notice in the lobby where the count would be (press: the explanation and 다시 연결), and the same
  title on the 거래소 tile and screen. A failed start is tried again when the 거래소 opens, on 다시 연결 and with
  the count's rounds (`retryFirebaseCloud`). A start that outlasts its 8 s still finishes (pass-1 fix, 2026-12-22): the
  page gets the event `ldt:cloud` on window (`CLOUD_EVENT`), on which the 거래소 settles, the 우편함 opens, the count runs
  and an open 순위표 / 친구 / 프로필 / 채팅 screen loads. Until then 순위표, 친구, 프로필 and 우편함 name the cause with
  다시 연결, as the 거래소 does. Details: `docs/02-systems/firebase.md`.
- **One device (`solo`, pass-1 fix, 2026-12-22).** On the Firebase copy the account is the browser, so an offer of mine
  that was deleted, cancelled or given another seller without this save was changed by somebody else: the escrow comes
  back once (event `refund`, reason `tampered`: "사라진 판매를 되찾았어요 · …") and one marked as sold is paid. On
  claude.ai another device may have done it: the journal entry is only closed, as before. A lease whose end is more than
  600 s ahead holds nothing.
- **자동 새로 고침** (the user's "깃허브에 언제 적용되", "안 보여요", then "자동 새로 고침 만들기", 2026-12-20). GitHub Pages
  lets a browser keep files for about ten minutes, so an open page showed the old game after an update.
  `tools/stamp-version.mjs` writes `game/version.js` (`VERSION`, a hash of the files in `game/`) and
  `game/version.json` (`{ v, files }`); run it after the last change to `game/` (`tests/update.test.js` fails on a
  stale stamp). `update.js` `startUpdates`: on a web page without the claude.ai platform the game fetches
  `version.json` past the browser's memory when it starts, every five minutes and when the tab is shown again;
  a different version makes it fetch every listed file fresh (`cache: 'reload'`) and reload. The files take seconds, so
  `canReload()` (app.js) is asked right before the reload as well, at the start too (pass-1 fix, 2026-12-22): only from
  the lobby, with no dialog, 랩 or 전체 채팅 open, no field in use, no call and no tournament under way. Otherwise it
  waits 30 s and asks again; that version's files are not fetched twice. One attempt per version and tab
  (`sessionStorage`), then a toast
  says how to reload by hand. `index.html` carries a small inline rescue for a game that does not start at all
  (a mix of old and new files): once per tab it fetches the files fresh and reloads, unless the game has started by
  then. The one-file build and the
  claude.ai page are not touched by either.
- **계정 (accounts)** (the user's "왼쪽 남는 공간에 계정 표시 넣어(계정에 들어가는 정보는 계정 이름, 베스트 XI, 계정 도감, 계정
  거래소 매물 같은거), 즉 친추되게 하고 계정 끼리 거래소에도 계정 프로필 뜨게" and "거래소를 한칸 위로 올리고 그 밑에 친구
  버튼 추가", 2026-12-20; how it is built is our call).
  - Save: `save.social = { name, friends: [{ id, name, at }] }` (`logic.cleanName` one line of at most `NAME_MAX` 12
    letters; `setProfileName`, `addFriend` / `removeFriend` / `isFriend` / `friendList`, at most `FRIENDS_MAX` 30,
    `normalizeSocial` in `migrate`). 친구 추가 was one-way and immediate at first; since the user's "바로 친추 요청
    보낼수 있게" it is a request the other account accepts (see 순위표, 우편함 below).
  - Shared store: `profiles/<account id>` = `{ v, name, title, lv, tr, xi: { f, ids, st, r } | null, dex: { cardId:
    stars }, code, t }`, written by that account's own game (`profile.js`: `buildProfile`, `createProfiles().publish`
    a few seconds after a commit when something shown changed, writes at least 15 s apart; a new name at once).
    `readProfile` keeps only what the game could have written (known cards and formations, numbers in range, a
    cleaned name, a known 칭호) and derives the friend code from the document id (`friendCode`: six letters of
    `A-Z2-9` without I, O, 0, 1). claude.ai: db rules `profiles` read view / write owner, `profiles/{self}` write
    interact. GitHub Pages: the `profiles` line of the Firestore Rules (docs/02-systems/firebase.md); the account
    there is that browser's anonymous Firebase user.
  - Lobby: `#lob-me` at the top bar's left end (avatar = the first letter of the name, the name, the best 칭호 or
    "내 프로필"; a row of its own on a phone, the avatar alone from 700 px, with the name from 1500 px) opens
    `go('profile')`. `#tile-trade` stands one row higher on the hero's left edge and `#tile-friends` (친구, the
    number of friends) under it opens `go('friends')`.
  - `profileView` (`social.js`, `go('profile', { uid?, from? })`): the account card (name, 친구 / 나 tag, league and
    트로피, 칭호, friend code; mine: 이름 바꾸기 / 코드 복사; another's: 친구 추가 / 친구 삭제 with a confirm), 베스트 XI on
    its pitch with the rating, 거래소 매물 (`trade.salesOf`: that account's open 판매, with the 하한선 tag), 도감 (count,
    bar, every card as a mini card with its stars). Mine is drawn from the save at once (no store needed).
  - `friendsView` (`go('friends')`): my friend code with 코드 복사, 친구 추가 by code (`#so-add`), the list (name,
    league, 트로피, 평점, 도감) whose rows open the profile. Without the shared store it says so.
  - 거래소: a seller's name is a button (`.trd-who-btn`, `data-act="who"`) that opens their profile; names come from
    the profiles first (`loadNicks`), then the platform's, then "동료".
- **순위표, 친구 요청, 우편함, 채팅, 공지** (the user's "여기 위에 플레이어 순위표 보는 버튼 만들기 & 거래소랑 플레이어 순위표
  등에서 계정 볼수 있게하고 바로 친추 요청 보낼수 있게" and "친구랑 채팅도 되게 하고 그 채팅 알림이나 공지등을 여기 옆에 이메일
  버튼 만들어서 전달되게", 2026-12-20; how it is built is our call).
  - Save: `save.social` also holds `sent: [{ id, at }]` (requests I sent), `chatSeen: { uid: t }` and `noticeSeen:
    [id]` (`noteRequestSent`, `isRequested`, `clearRequest`, `chatSeenAt`, `markChatSeen`, `isNoticeSeen`,
    `markNoticesSeen`). A save that begins now (`store.js beginSave`: a first visit, or 새로 시작하기 after a broken save) has every 공지 of that
    version as read: they were written before it and are not counted; all can be read in the 우편함 (2026-12-27). A stored save counts as before.
    Profiles carry `r` (베스트 XI 평점) and `n` (도감 수) so the store can order by them.
  - 순위표: `#lob-rank` ("플레이어 순위표") above the 대표 선수 box opens `rankView` (`go('rank')`): tabs 트로피 (`tr`) /
    베스트 XI 평점 (`r`) / 도감 (`n`), `createProfiles().top(field, { limit })`, rows open the profile and carry a
    quick 친구 요청 button (`friendBtnHTML`: 친구 요청 / 요청 수락 / 요청 보냄). The profile screen has the same button.
  - Box: `inbox/<account id>/items/<id>` (`inbox.js`). Items `{ k: 'req' | 'acc', from, name, t }` and `{ k: 'msg',
    from, peer, text, t }` (a message is written to the receiver's box and, as a copy with `peer` = the receiver,
    to the sender's own; `cleanText`: one line of at most `TEXT_MAX` 200 letters). `createInbox().watch` listens to
    the newest `ITEMS_MAX` 150 of my box; `readItem` keeps only what the game could have written.
  - `hub.js` (`startHub(app)` after the count starts; `hubState(save)` -> requests, chat threads, notices, unread
    counts): a request by code, from a profile or the 순위표 drops a 'req' in the other box; 수락 adds the friend on
    my side and answers with 'acc', which adds me on theirs (handled when their game next runs); 거절 deletes it.
    Requests that cross, or come from someone already a friend, settle by themselves. `sendChat`: friends only,
    one message per 400 ms. New requests (one toast per sender) and messages show a toast. From 110 items on the box
    makes room: documents that are no items, chat of accounts that are no friends, all but the newest request of one
    sender and requests beyond the 20 newest go first; only a box full of friends' own talk loses its 40 oldest. Items
    dated more than a day ahead are not asked for (`inbox.watchDays`, asked anew every half day). A tab out of sight
    changes nothing in the save: an 'acc' or a crossing request waits until it is shown; a tab in sight takes another
    tab's newer save first (`hub.takeNewest`, `app.syncFromOtherTab`). A request row shows the friend code (pass-1 fix,
    2026-12-22).
  - 우편함: `#lob-mail` beside 설정 and 출석 with the unread count ("새 소식 N개") opens `mailView` (`go('mail')`):
    친구 요청 (수락 / 거절), 채팅 (one row per friend with the last line and an unread mark), 한 판 (since 2026-12-27, the last section of this file), 공지 (`notices.js`
    `NOTICES`, newest first, NEW until read). `chatView` (`go('chat', { uid, from })`): the log, a field and 보내기;
    친구 rows have a 채팅 button. Under the field `chatNote()` says who can see the messages on this host.
  - Who can read a chat. GitHub Pages: only the box's owner (Firestore Rules: create with `from` = own id, read /
    change / delete by the owner), and the project's owner in the Firebase console. claude.ai: the platform refuses
    a rule that lets others write and only the owner read ("read must not require a higher level than write"), so
    `inbox` is read interact / write interact: contributors to the page could read a box with their own code, and
    `from` cannot be proved there. The game says so in the chat screen and holds nothing but friend requests and
    chat lines there.
  - First screen (the user's "새로고침 하면 요거말고 메인화면 뜨게", 2026-12-20): the game always opens on the lobby.
    A draft in progress or a waiting result no longer takes the first screen; the 플레이 button reads 이어하기 (n/7)
    or 결과 보기 and opens it. This replaces every earlier line that says the app boots into the draft.
  - 닉네임, 이름 요청, 별명, 채팅 삭제 (2026-12-20).
    - "친구대신 닉네임으로 표시": `hub.friendLabel(save, id)` is what a friend is called everywhere (chat list,
      chat head, friend rows, toasts): my 별명 for them, else the nickname they set, else "플레이어 " and their
      friend code (two nameless friends are told apart). `hub.refreshFriendNames(app)` reads my friends'
      profiles (at most once a minute: when the hub first answers and when the 우편함 or a chat opens) and keeps
      the names they have now (`logic.noteFriendName`).
    - "게임 열때마다 이름 설정 요청띄워": `app.js greet()`, the first time the lobby shows in a tab's session
      (`sessionStorage['lab-dreamteam.greeted']` is set once its dialogs are through: a reload after that does not
      ask again, a reload in the middle of them does, and so does a new tab or window; pass-1 fix, 2026-12-22): the
      튜토리얼 for a new player, then, while the account has no name, the dialog "이름을 정해
      주세요" (`renameMe(app, { first: true })`, with 나중에).
    - "나만 보이는 친구 이름도 커스텀": 별명. `friends[].alias` in my save only (absent when none;
      `logic.setFriendAlias` / `friendAlias`, one line of at most `NAME_MAX`); the friend's profile has 별명 정하기 /
      별명 바꾸기 and shows "별명 … 나에게만 보여요"; friend rows show the 별명 with their own name beside it. It is
      never written to a profile or an item.
    - "채팅 삭제도 지원": `hub.deleteThread(app, peer)` takes the whole talk with one friend out of MY box (their
      messages and my own copies). 대화 지우기 in the chat (`#so-chat-clear`) and 삭제 on the 우편함's chat rows, each
      behind a confirm that says the other side keeps theirs and that it cannot be undone.
  - 튜토리얼 (the user's "튜토리얼도 나오게" and "메일에서 기존 플레이어도 튜토리얼 다시보게 할수 있게 해", 2026-12-20):
    `tutorial.js`, one dialog (`.tut-dlg`) of six steps (hello, draft, stadium, album, coins, people: a picture, a
    title, two or three lines, the dots, 이전 / 다음 / 시작하기). It opens by itself once for a new player
    (`tutorialDue`: `settings.tutorial` false and no finished draft), from the 우편함's 공지 "튜토리얼이 생겼어요"
    (a notice with `act: 'tutorial'` draws a 튜토리얼 보기 button) and from 설정 (`#set-tutorial`). Closing it any way
    sets `settings.tutorial`. A player with a finished draft is never shown it unasked.
    Made again at the user's "튜토리얼 더 고퀄리티로 제작" (2026-12-20): ten steps (hello, draft, stadium, album,
    bestxi, live, styles, coins, people, ready), each `{ id, title, en, scene, lines (2), tip }`. Every step draws
    its own scene (`.tut-scene`) from the game's own pieces, never a lone icon: three real cards in a fan, four
    offered cards with one picked and seven round pips, the stadium picture with reward chips, a card before and
    after its five stars, the 베스트 XI picture, a small moving pitch with the key guide (방향키 or W A S D, Space
    짧게 패스 길게 슛, Shift 드리블), the fourteen 플레이스타일 logos, five 승리 팩, the 거래소 and 친구 pictures,
    three first goals. Above it a bar and "3 / 10"; under the two lines a tip (`.tut-tip`). 건너뛰기
    (`data-tut="skip"`, on every step but the last), 이전, 다음 / 시작하기; ← and → turn the pages. The scenes move
    only inside `prefers-reduced-motion: no-preference`. Opening and closing rules are unchanged.
  - 이모티콘 in the chat (the user's "채팅에 이모티콘도 되게", 2026-12-20; the one place where the game shows emoji,
    which §2 keeps out of its own texts): `#so-emo-btn` beside the field opens the tray `#so-emo` (28 of them,
    44 px buttons); a press puts one into the message at the caret, typed ones work the same. They are plain
    characters of the message (`cleanText` keeps U+200D so a joined one stays whole; each counts toward the 200).
    A message of one to three emoticons and nothing else is drawn large without a bubble (`.so-msg.is-emo`).
  - Old profiles on the 순위표 (the user's "이거 버그계정인거 같애 베스트 11엔 없음 순위표", 2026-12-20): a profile
    written before `r` / `n` existed has no field to order by, and Firestore leaves such a document out of an
    ordered query (claude.ai sorts it last), so that account stood on the 트로피 tab only. `top('r' | 'n')` now
    also reads the 트로피 order, merges both answers and ranks them by what the profile itself shows (its 베스트
    XI's rating, its 도감), then cuts to the limit. The profile gets its `r` and `n` the next time its game runs.
  - 요청 취소 (the user's "친구 요청 취소도 되게", 2026-12-20): a request I sent shows a 요청 취소 button (profile,
    순위표 row, and the 보낸 요청 list on the 친구 screen). `hub.cancelRequest` sends a `'can'` item to the other
    box (only its owner may delete from it) and forgets the request in my save; the other game hides that
    sender's requests up to the note's time and drops both. An answer already on its way is dropped on my side.
  - 공지 are part of the game's files (`notices.js`): a new one ships with an update; there is no admin screen.
- **직접 해 보는 튜토리얼** (the user's "튜토리얼을 직접 화면과 상호 작용하는 튜토리얼로 업그레이드" and "튜토리얼에서 한
  드래프트 다 진행하고 베스트 11 로 경기하는 법도 넣어", 2026-12-21). `coach.js`: a coach beside the real game. A
  card (`#coach-card` in the layer `#coach`: 튜토리얼, "3 / 13", a bar, a title, a line, 끝내기) says what to do
  now, a ring (`#coach-ring`) marks the thing to press on the real screen, and the next step comes when the
  game's own state says the player did it. The coach presses nothing and changes nothing in the save: the draft,
  its coins and the match are the player's own, by the ordinary rules. `COACH_STEPS` (13): play (플레이) ·
  formation · spin · pick · fill ("2 / 7" until the seventh pick finishes the draft) · result · penalty · bestxi
  (three steps that only show something on the result screen: a 다음 button; away from the draft screen they offer 이어
  하기, also after a reload; they are passed when the result is left; pass-1 fix, 2026-12-22) · tostadium (이 팀으로 경기장 출전) · pickxi (the team picker set to the 베스트 XI) · enter (출전 and its
  confirm dialog) · watch (the match, a shootout included) · end (마치기). A step whose `done()` already holds is
  passed at once, so a player in the middle of a draft starts in the middle. Away from a step's screen the card
  says "…에서 이어져요" with 이어 하기 (`app.go`). The layer takes no presses itself (`pointer-events: none`, the card
  excepted) and moves into the topmost open dialog while one is open (everything outside a modal dialog is inert). A
  dialog the step does not point into (the bonus penalty's, a card that comes out alone, a question) has the screen to
  itself: the coach is away (`.is-aside`) until it closes. A target cut by the screen edge, or lying under something (the
  result's sticky buttons), is scrolled into view once per step (all three: pass-1 fix, 2026-12-22). Where it stands is
  kept per
  tab (`sessionStorage` `lab-dreamteam.coach`: `{ at, base }`), so the automatic update's reload goes on with it
  (`resumeCoach` at boot). It starts from the 튜토리얼 dialog: its first step has the box "직접 해 보며 배울 수
  있어요" with 직접 해 보기 (`#tut-coach`), and the last step's button is 직접 해 보기 too (닫기 beside it);
  `openTutorial` then resolves 'coach' and calls `app.startCoach()`.
- **랩, the helper** (the user's "랩 이라는 AI를 만들어서 사용자가 궁금한게 잇으면 알려주게", "크레딧 사용은 최소로", "오른쪽
  아래에 뜨게 랩 AI", 2026-12-21). `game/lab.js`. A button at the lower right of every screen (`#lab-fab`; away in the
  hand-played match, while the hands-on tutorial runs and, on a phone, in a talk with a friend, where it lay on 보내기;
  the last: pass-1 fix, 2026-12-22) opens a panel (`#lab-panel`: the talk `#lab-log`, a box
  `#lab-in` of at most `LAB_INPUT_MAX` letters, 보내기). 랩 answers from the game itself, so a question costs no
  credit, is sent nowhere and works on every copy: `answer(text, save)` compares the question (lower case, no
  spaces or marks) with each topic's key words (`LAB_TOPICS`, the longer the word the more it counts; a
  one-letter key only as the whole question), and before those with every playstyle's and every player's name,
  which are answered from `playstyle.js` and `data.js`. Numbers in answers are read from the game's constants
  and the save (coins, league, trophies, 베스트 XI power). An answer may carry one button that opens the screen it
  speaks of (`go`). What 랩 does not know it says, with the three nearest topics to press. Typed text is always
  shown escaped. The talk is kept only while the page is open (`LAB_LOG_MAX` lines). It is not a language model
  and says so when asked. 공지 `n-20261221-lab` tells of it (the user's "이메일 공지로 업데이트 (랩 AI) 한것도 보내"), with
  a "랩에게 물어보기" button (`act: 'lab'`).
- **인트로** (the user's "완전 처음 들어갈떄 인트로 재생 하게(인트로 초고퀄리티로 새로 만들어)", 2026-12-21).
  `game/intro.js`, styles in base.css (`.intro`, `.in-*`). A full-screen `<dialog id="intro">` drawn by the page
  itself (no video or picture files): five scenes (`INTRO_SCENES`: lights - the floodlights and a pitch that draws
  its own lines; cards - five real cards fan out, `introCards`; team - seven players take their places, the links
  light up, the rating counts up; goal - a shot into the net; title - "연구실 드림팀" and 시작하기), about eleven
  seconds, with a caption (`#in-cap`) and progress marks. A press anywhere or Enter / Space / → goes to the next
  scene, 건너뛰기 or Esc ends it, the title ends by itself after `INTRO_TITLE_MS`. It plays once per browser
  (`localStorage lab-dreamteam:intro`) for a player who has not drafted and not seen the tutorial (`introDue`),
  first thing in the lobby's greeting, before the name request and the hands-on tutorial; 설정 > 인트로 보기 plays it
  again. With reduced motion only the title scene shows, still. Every animated element's own style is its last
  state, so nothing is lost where animations do not run.
- **첫 경기** (2026-12-26, the owner's "플러스로 작업하나해봐": from the link to the first ball it took a newcomer two minutes, because
  every match needs a drafted team). `game/first.js`, styles in base.css (`.in-play`) and live.css (`.lv-word`, `.lv-end.is-first`). On the
  very first visit (`greet()` calls `playIntro(app, { play: true })`) every scene of the intro carries **바로 한 경기** (`#in-play`);
  건너뛰기 and the title's button (there 팀부터 뽑기) lead on as ever: name, lobby, tutorial, draft. With the button on it the title waits
  for a press. `OFFER_KEY` (localStorage) says 'open' from then on and 'done' once the card at the end was reached: while it is open and no
  draft has begun (`offerDue`), the next greeting shows the title alone with the same two ways - after the match was left, a reload, a new
  tab. A save from before has no mark and never sees it. 바로 한 경기 opens
  `go('live', { first: true })`: the ordinary match by hand with the ordinary way in, 빌린 팀 (the two lab squads of the intro's goal,
  `introTeams`) against another lab, the computer on 쉬움 and the title says so, no 조작법 card (asked for, the match stands still under it).
  `Guide` says one thing at a time over the pitch and lights its control (달리기, 오른쪽 골대로, 슛, 패스, 태클) until it was done once
  (`LEARNT`), for keys, fingers or a gamepad. It ends (`firstDone`) when the story of my goal is over; a first goal before `FIRST_LEAST` = 25 s
  of the clock lets it go on until my next one, or while I lead until `FIRST_MORE` = 40 s with the ball away from the goals; at the latest after
  `FIRST_S` = 75 s (a last attack is played out as in every match). A goal against ends nothing and is told short: the joy, no replay, the
  kick-off (`AGAINST_S`: 건너뛰기 pressed for him; 5 s instead of 15). My goal keeps its whole story, and the card comes in the cut after it,
  not over a kick-off. The card: the score as it is, "이제 내 팀을 뽑아요", the man who scored (without a goal the best of the borrowed seven by
  활약) and that the draft has him, 내 팀 뽑기 (the draft, with the tutorial beside it) or 한 번 더 뛰기. The name is asked when the lobby shows
  the next time.
  Nothing of it is kept: no coins, trophies, cards, records, not even the plan chosen in it. `firstOpen`: a save that has
  drafted, or stands in a draft, never gets it. Tests: `tests/first.test.js`.
- (Since 2026-12-27 it no longer starts by itself, see 처음 온 사람 at the end.) **A new player's tutorial is the hands-on one** (the user's "처음 사용자한테는 그 화면 튜토리얼 자동으로 하게",
  2026-12-21; this stands over "the tutorial dialog opens once for a new player"). In the lobby's greeting
  (`app.js greet`) a new player (`tutorialDue`: never seen, no draft yet) is first asked for a name, then the
  coach (`coach.js`) starts by itself at its first step and the save remembers the tutorial as seen. 끝내기 ends
  it. The ten-scene explanation is no longer shown unasked; it stays in 설정 and in the 우편함's 공지, with its
  직접 해 보기 buttons.
- **베스트 VII** (the user's "베스트 XI를 베스트 VII로", 2026-12-21): the team of seven is called 베스트 VII (BEST VII)
  on every screen, in 랩's answers, the tutorial and the share image. Only the name changed: ids, file and
  function names keep `bestxi` / `bestXI`, and this document's older paragraphs still say 베스트 XI. A label saved
  in an old match record keeps the old name.
- **전체 채팅** (the user's "여기 위 빈공간에 전체 실시간 채팅도", 2026-12-21). `game/world.js`. In the lobby's hero,
  above the 순위표 button: a bar (`#lob-chat-bar`) with the newest line; pressed, the talk opens in its place
  (`#lob-chat-panel`: `#lob-chat-log`, `#lob-chat-in` of at most `WORLD_TEXT_MAX` = 80 letters, 보내기, 접기), and
  stays open across screens until it is folded (접기, or Escape wherever the focus is unless a dialog, 더 보기 or 랩 is open over
  it; the focus goes into the talk as it opens and back to the bar). While the store is asked the bar says "연결하는 중이에요",
  and "연결 안 됨" once it has refused or did not answer (`firebaseProblem()`, or the quick tries are over). The store: one document per account, `chat/<uid>` = `{ name, t,
  lines }` with that account's last `WORLD_LINES` (5) lines, written only by its owner (claude.ai: `chat` +
  `chat/{self}`; Firebase: the `chat` rule in docs/02-systems/firebase.md, which the project's owner adds), so
  nobody writes in another's name. The talk is the lines of the `WORLD_SPEAKERS` (30) accounts that spoke last,
  merged by time, the newest `WORLD_SHOWN` (40) (what is read of them: "온라인: 접속자 수와 읽기" at the end; a line more than `WORLD_AHEAD_MS`,
  5 minutes, ahead of the store's clock is left out; pass-1 fix, 2026-12-22), watched live only while the lobby is up.
  One line per
  `WORLD_GAP_MS` (3 s) from a browser. Lines are plain text, shown escaped, never links. A press on my own line
  asks to take it back; on another's: the text, the friend code, 프로필 보기 or 이 사람 숨기기 (kept in this browser,
  `lab-dreamteam:world-hide`; the same list silences that account's match calls and friend requests; 숨김 해제 on its
  profile takes it back). Where two accounts in the talk wear one name, or somebody wears mine or a friend's, the friend
  code stands beside it (`world.doubtful`; both: pass-1 fix, 2026-12-22).
  Over the first line of each day stands the day, as in a friend's chat (`world.js dayText`, `.so-chat-day`; 2026-12-27: a line of five days ago
  said only its hour); a chat's row in the 우편함 says the hour of today's last message and the day of an older one (`social.js whenText`).
  The talk says at its top that everybody in the game reads it and that private details do not belong there.
  With no store, or a store that refuses the path, the watch asks again by itself (every `WORLD_RETRY_QUICK_MS`
  for the first `WORLD_QUICK_TRIES` times: "연결하는 중이에요"; then every `WORLD_RETRY_MS`: "아직 연결되지 않았어요"),
  so the talk opens the moment the store answers; until then the box is closed. The lines are written, and their speakers' pictures
  read, only while the talk is open.
  (2026-12-21, after the user's screenshot of "아직 연결되지 않았어요": the first version asked once, before the page had its store, and the
  Firebase adapter's `ALLOWED` did not have `chat`.)
- **The keys show above the pitch** (the user's "경기에서 스페이스나 shift누르면 뜨게위에 표시", 2026-12-21): in the
  hand-played match a tag at the top centre of the pitch (`#lv-keysig`, live.js `keySig`) shows 스페이스 with what
  it does now ("패스 · 길게 누르면 슛", then "슛 모으는 중" from `HOLD_MS` on, "태클" without the ball; let go: "패스" or
  "슛") and Shift with 드리블, while the key is down and for `KEY_SIG_MS` after.
- **상대 고르기** (the user's "여기서 접속자수 여러명이면 선택하게", 2026-12-21): 상대 찾기 with two or more accounts in
  the game opens a list (`stadium.js chooseRival`, `G.duelRivals`: nearest 경기력 first, at most 12, name and 경기력;
  "아무나" draws one of the five nearest as before); with one account it asks about that one at once. The "…님과
  대전할까요?" question follows as before.
- **접속자 수, 더 감지잘하게** (the user's "실시간 인원수 ... 더 감지잘하게", 2026-12-21; this stands over "a hidden tab
  leaves at once" of 2026-12-20). `presence.js`: a tab that is hidden keeps its heartbeat for `PRESENCE_HIDDEN_MS`
  (3 minutes: a look at another window is not leaving), then its heartbeat goes and it comes back the moment the
  tab is shown. From then on the tab asks and writes nothing at all (pass-1 fix, 2026-12-22: tabs left open used up the
  Firebase plan); within the 3 minutes it writes its heartbeat but does not count. Heartbeats dated more than
  `PRESENCE_FRESH_MS` ahead of the store's clock are not counted, ones an hour ahead are swept like old ones. Between the 30 s heartbeats the count alone is asked every `PRESENCE_LOOK_MS` (10 s, the owner's "더 감지잘하게" of 2026-12-21, and since 2026-12-26 only where the number is seen) where the
  store counts by itself (the Firebase copy: one aggregate read, nothing written; never from a hidden tab), and a
  whole round runs at once when the tab is shown, the window gets the keyboard or the network comes back. So a
  player who has just come shows within about ten seconds instead of thirty.
- **Music plays on in a hidden tab** (the user's "탭을 다른 창으로 바꿔도 음악 계속 나오게", 2026-12-21): `bgm.js` no
  longer pauses when the page is hidden; only 설정 > 배경음, my own open microphone (`app.holdMusic`) and another tab of
  the game stop it (설정 > 소리 is for the effect sounds). With the game open in two tabs only one plays (pass-1 fix,
  2026-12-22): the tabs talk over a BroadcastChannel `lab-dreamteam-bgm` (`{ k: 'play', at, front }`, sent when a tab
  takes the music). The tab in front comes before a hidden one, then the tab that took it last; the other falls silent
  until it is shown or used.
- **The hand-played match fills the screen** (the user's "요거 경기화면 거의 화면 꽉차게 해줘", 2026-12-21): the pitch's
  width comes from the height the view has left (`--lv-w` in live.css: `(100cqh - --lv-chrome) * 115 / 74`, `.lv-view`
  is a size container; never wider than the view), so the whole pitch is in sight with nothing to scroll. The head
  row is one compact line as wide as the pitch: back, title, the keys in one line (`.lv-keys`, away on a touch or
  narrow screen), the voice buttons (`#lv-voice`, a row of their own on a narrow screen), the English label. The
  whole help text stays under the pitch. The result panel (`#lv-end`) is on the pitch itself. On a wide screen the
  song tag sits in the top bar during such a match (the pitch reaches the lower corners).
- **From the lobby the 베스트 XI is the team chosen first** (the user's "이거 눌러서 들어갈 경우(메인화면에서) 베스트 XI를
  기본으로 하게", 2026-12-21): the lobby's 경기장 tile (and the league strip beside it) passes `at: BESTXI_AT` (the 스페셜, 토너먼트 and 온라인 tiles
  do not); with no 베스트 XI the first drafted team
  is chosen as before, and "이 팀으로 경기장 출전" after a draft still chooses that team.
- **마이크 in a match between two people** (the user's "온라인 1대1 대전 마이크도 되게", 2026-12-21): 온라인 대전 and
  친선 경기 played by hand, not a 연습. The line of the match carries one sound line from the start
  (`live-net.js createPeer`: the offering side `addTransceiver('audio', sendrecv)`, the answering side opens the
  one it finds; `bundlePolicy: 'max-bundle'`; `SDP_MAX` 16000) that sends nothing. A player's own press of 마이크
  (`#lv-mic` in the bar `#lv-voice` above the pitch, or the M key) asks the browser for the microphone
  (`link.voice.on()`: getUserMedia with echo cancelling, then `replaceTrack`, no new handshake) and tells the
  other side (`session.mic(on)` -> their `onMic`: "상대가 마이크를 켰어요" and a toast). A second press, the end of
  the match or leaving the screen switches it off and lets the microphone go (`voice.off()`, `voiceDown`). 상대
  소리 (`#lv-spk`) mutes the other's voice here. Nothing is sent before that press; the sound goes between the
  two browsers only, encrypted by WebRTC, and nothing of it is kept. A refused or missing microphone is said in
  a toast. Not tried with real microphones (the tests use stand-ins); echo from loudspeakers is the browser's
  echo cancelling's to deal with.
- **지금 나오는 노래, always up** (the user's "이거 항상 떠있게", 2026-12-21): the tag `#bgm-now` no longer goes
  away after five seconds. It is up for as long as music plays (one song too), flashes once when the next song
  starts (`.is-new`), and is away whenever no song sounds here (`onTrack(null)`; pass-1 fix, 2026-12-22): 설정 > 배경음
  off, no song, no network, my microphone on, or the music in another tab. In the hand-played match on a
  narrow screen it stands under the controls (2026-12-23; before that it lay on the match head), on a tablet held sideways left of the
  stick; where there is no room for it (under 640 px of height, a phone held sideways) it is away, and so it is while the 조작법 card is
  up (its 확인 is there; not on a wide screen with a mouse, where the tag stands in the top bar).
  On every other screen but the lobby it stands in the top row too, as one line between the logo and the coins, wherever 170 px are
  free there (`app.js fitHeader`: `body.has-tagbar`, `--tag-l`, `--tag-w`; 2026-12-26): a PC, a tablet, a phone held sideways. It lay on
  the cards and prices of the draft, the 거래소 and the 경기장 before. A phone held upright keeps it at the bottom, and the pages end above
  it. The 랩 button is the round face alone on a phone held sideways as well (`max-height: 500px`).
- **직접 해 보는 튜토리얼, 보완** (the user's "튜토리얼 더 보완", 2026-12-21). 24 steps: after the 베스트 XI match
  (matchdone) the coach leads home (the logo `#btn-home`), shows the 승리 팩 보관함, 도감 (강화), 베스트 XI and
  친구 / 거래소 on the lobby (four steps with 다음), then the hand-played match: tolive (온라인 대전 > 컴퓨터와 연습,
  which costs and records nothing), move (four presses of a direction key or the stick), pass (a short Space),
  shoot (a long Space), dribble (Shift), end. The coach counts those presses with its own listeners
  (`onKey`, `onPointer`; the keys reach the game as always); a 연습 that ended or was left passes those steps
  (`skip`). To make the thing to press plainer: a pointer `#coach-tag` ("여기를 눌러요", or the step's `tag`) above
  the ring, and on steps with `dim` the rest of the screen a little darker (`#coach-dim`). In the hand-played
  match the card is small and keeps to the lower right corner (`corner`; the top on a narrow screen). A press on
  the card's buttons gives the focus back, so the next Space is the game's.
- **재생 목록, no limit** (the user's "노래 개수 제한 없게", 2026-12-21): `TRACKS_MAX` is Infinity (it was 60), and a
  song's file may have any name (`cleanFile` refuses only a backslash, a control character, a hidden name or a
  path outside `music/`; every part is encoded for its address). A song is named by its file name; a track number
  in front ("012 - ") is left out and such a name is shown whole; `tools/make-playlist.mjs` reads the ID3 tag only
  for a name that says nothing ("bgm.mp3", "track 3.mp3"), because tags often carry an uploader's name.
- **재생 목록** (the user's "이제 FC 27 처럼 여러 노래 넣으면 나오게 하게", 2026-12-21). `bgm.js` plays every sound
  file the owner puts beside the game: `game/bgm.mp3`, and any name in `game/music/` (or loose in `game/`; mp3,
  m4a, ogg, wav and the like). With two or more songs they play one after another in a shuffled order (every song
  once a round, never the same twice in a row; a file the server does not have, or that fails twice at once, is left out
  for that page; when the network is gone nothing is left out: the song is asked for again when the browser says it is
  back, at a press, when the tab is shown, or every 15 s (`RETRY_MS`), and goes on from where it broke off; pass-1 fix,
  2026-12-22); with one
  song it loops as before. As a song starts, a small tag at the lower left (`#bgm-now`, `app.js showTrack`) names
  it for about five seconds: the title and the artist, from the file's ID3 tag or its name ("가수 - 제목.mp3").
  설정 shows the song that plays ("제목 · 가수 (2 / 5)") with 이전 곡, 다음 곡 and 노래 목록 새로 고침.
  Which songs there are (`findTracks`): `game/playlist.json` (`{ tracks: [{ file, title, artist }] }`, written by
  `tools/make-playlist.mjs`, run before every stamp; a name written into it by hand is kept), and on a github.io
  page the repo's own file list (`api.github.com/repos/<owner>/<repo>/git/trees/HEAD?recursive=1`, owner and repo
  read from the page's address), so a song the owner uploads plays without anybody rewriting the list. GitHub's
  list wins where it answers; it is asked at most every 30 minutes per browser, whether it answers or not
  (`LIST_EVERY_MS`, `tried` in the kept list, pass-1 fix, 2026-12-22; the unsigned
  limit is 60 asks an hour per network), or at once by 노래 목록 새로 고침, and the answer is kept in
  localStorage (`lab-dreamteam:bgm-list`) so the next page starts with the whole list. A first visit starts with
  playlist.json's songs without waiting for GitHub; only where there is no list is the one `bgm.mp3` tried. A browser
  GitHub never answered goes by the playlist.json of now (pass-1 fix, 2026-12-22). File names are checked (`cleanFile`: only `x.ext` or `music/x.ext`, no `..`, no
  other site) and shown through `esc()`. `playlist.json` and the songs are left out of the version stamp and are
  not copied to the claude.ai page, which has no songs. The songs stay the owner's to upload (music they may use).
- **배경음** (the user's "이거 노래 배경음으로 나오게", 2026-12-20). `bgm.js` `startBgm`: on a web page it plays
  `game/bgm.mp3` on a loop at a low volume after the first press, follows 설정 > 배경음 (`settings.music`, on by
  default); without the file it stays silent. The file is NOT in the repo:
  the owner uploads their own (music they may use) into `game/`. Media files are left out of the version stamp
  and of the fresh fetch (`tools/stamp-version.mjs` `MEDIA_RE`). The player tries `bgm.mp3`, then `bgm.mp3.mp3`
  (`BGM_FILES`; the user's "노래 안나오는 문제", 2026-12-20: a Windows upload carried the double ending, and
  renaming it on GitHub's website left a 2-byte `bgm.mp3`), so the song plays under either name. Levels (the user's "전체 소리 더 크게
  들리게", 2026-12-20): the music plays at `BGM_VOLUME` 0.26 and the synth master is `SFX_MASTER` 0.38
  (0.3 and 0.45 at first, 0.6 and 0.9 after "더 크게", 0.45 and 0.65 at the user's "소리 좀 줄여", 0.35 and 0.5 at "좀만 더줄여 소리", then this at "더 줄이기" the same day; the compressor after the master keeps overlapping voices from clipping). The one-file build and the claude.ai page have
  no music file.
- **카드 가치 4분의 1** (the user's "카드의 가치 측정을 너무 높게 하는 경향이 잇어", 2026-12-20: first half, our call;
  then their "더 낮추기" to our question: a quarter, our call again): `TRADE_PRICE.value = 0.25`, the 기준가 of
  the 거래소 is a quarter of the scout price (times the star copies), so every 하한선 and 상한선 is a quarter of what
  the next paragraph says. The 오늘의 스카우트 shop price is unchanged. Offers already on
  the market keep their price.
- **베스트 XI 출전: 입장료도 절반** (the user's "베스트 XI 출전시 보상을 절반으로 하면 남는게 없는 문제", 2026-12-20;
  the fix is our call). A prize is twice its fee, so half a prize for a whole fee left 0 coins after a win.
  `league.feeOf(def, half)`: the 베스트 XI pays half the fee (rounded up) at a stadium, a special and a
  tournament; a win then nets half of what a drafted team nets, and a loss takes half the fee in coins and the
  same number of 트로피 (was the whole fee). `stadiumList(save, half)`, `specialNow(save, now, half)` and
  `cupList(save, now, half)` give the fee the chosen team pays; the screen's texts say "입장료와 보상은 절반".
  The lowest stadium is still free for a player who cannot pay its (half) fee. 보상 갱신 costs what it did.
- **자동 판매** (the user's "카드 자동 판매 되는데 가격은 8분의 1이야", then "정확히는 하한가의 2분의 1에 바로 팔게",
  then "아 아니다 하한가와 상한가의 중간의 2분의 1로", 2026-12-20; the last one stands). The game itself buys one
  copy at once: `logic.autoSellPrice(cardId, enh)` = half (`TRADE_PRICE.auto`) of the middle between the card's
  하한선 and 상한선, in steps of 5, at least 5, never above the 하한선 (OVR 85: 300..550 -> 215). `logic.autoSell(save,
  items)` -> `{ ok, card, enh, coins }` takes the copy by the rules of a 판매 (`tradeBank.has`: the last copy in the
  베스트 XI or a draft stays; a 강화 카드 goes with its stars, for the range of its stars) and adds the coins, all or
  nothing. Screen: the sell dialog of the 거래소 has a 자동 판매 button (`#trd-auto-go`) between 취소 and 판매 올리기,
  with the price on it; the first press arms it ("한 번 더 누르면 21,400에 팔려요", the line above says it cannot be undone),
  the second sells, and the dialog goes back to the picker. The armed button stands where the finger still is, so it takes
  no press until the hand has rested for 0.7 s (`calmHands(button, 700, { still: true })`, 2026-12-26: a double tap had sold
  a card). On a narrow screen it has a row of its own above 취소 | 판매 올리기. It needs no buyer and no connection to the market.
- **요구 금액의 하한선과 상한선** (the user's "거래소에서 요구 금액 카드별로 하한선과 상한선 설정되게", 2026-12-20;
  the numbers are our call). `logic.tradePriceRange(cardId, enh)` -> `{ min, max, base }`: the card's 기준가 is its
  오늘의 스카우트 price (`featuredPrice(ovr)`: OVR 85 = 1,500, x1.18 a point) times the copies its stars stand for when
  sold as a 강화 카드 (★0..★5 = 1, 2, 4, 7, 11, 16); 하한선 = three quarters, 상한선 = one and a half times (first
  half and three times; the user's "범위를 더 좁게" the same day), in steps of 50, the 상한선 at most 99,999 and the
  하한선 at most 50,000 (`TRADE_PRICE`). Examples for a 일반 사본: OVR 71 100~250, OVR 80 500~1,000, OVR 86
  1,300~2,650, OVR 92 3,600~7,200, OVR 95 5,900~11,800. The sell dialog shows the range
  ("하한선 n · 상한선 m 코인"), has 하한선 / 상한선 buttons beside +100 / +1,000 / +10,000, never adds past the
  상한선 and names the reason ("하한선보다 낮아요 · 이 카드는 n 코인부터 올릴 수 있어요" / "상한선보다 높아요 · …까지
  올릴 수 있어요"); trade-net's `postOffer` refuses a sale outside it (`opts.priceRange`, `REASONS.priceRange`).
  Listings already on the market keep their price and can still be bought.
  A 판매 whose 요구 금액 equals its card's 하한선 wears a "하한선" tag (the user's "요구 금액에서 하한선에 팔면 하한선 표시
  뜨게", 2026-12-20): beside the price in the market, beside the state in 내 판매, and as "(하한선)" in the form's
  summary and the 구매 button's label (`atFloor` in `trade.js`).
- **A listing (판매)** = ONE card for an asking price (요구 금액): trade-net give `{ card, coins: 0, enh? }` for want
  `{ card: null, coins: 1..COIN_CAP }` (99,999), the only shape the screen posts; e.g. "김건우 03경기 ★1 → 5,000 코인".
  The buyer pays exactly that price. At most `MAX_OPEN` (5) open listings per player ("열린 판매는 최대 5개까지예요"); a
  listing is open for `OFFER_TTL_MS` (3 days); no fee.
- **강화 카드 and 일반 사본** (`logic.tradeSellInfo`; "강화한 카드는 다르게 분류해서 해결해"): a card at ★L > 0 is ONE 강화
  카드 (one copy carrying the stars) plus copies − 1 일반 사본; a card at ★0 has 일반 사본 only. They are separate items
  everywhere: the sell picker's two sections, the market's tabs, the 도감's two buttons (§3.12d).
  - A 강화 카드 is posted with `enh` = L and its stars go with it: escrowed while it is listed (the seller's level for
    that card is ★0 meanwhile, the copies left are plain), given back by a cancel or an expiry (the level becomes the
    higher of the level then and L); the buyer's level becomes the higher of its own and L (a card new to its 도감
    comes in at ★L): "받으면 ★2가 돼요" / "내 ★4가 더 높아서 그대로예요". The only copy may go this way (the card then
    leaves the 도감).
  - A 일반 사본 is posted without `enh`: a plain copy goes, the seller keeps ★L and the buyer's stars do not change
    ("받으면 사본 +1 · 다음 ★3까지 사본 1장 더"). The only copy of a 강화-ed card never goes as a 일반 사본.
  - Wherever the 거래소 shows a card (the market, 내 판매, 최근 거래, the picker, the dialogs) it is drawn like the 도감
    card with the stars it carries (the star row, the enhanced OVR, "+k") and wears the chip "강화 카드 ★2" (gold) or
    "일반 카드" ("일반 사본" in the sell dialog).
- **Escrow**: posting takes the copy - with its stars for a 강화 카드 - out of the save at once (the 도감 copy count
  drops; the last copy leaves the 도감); 거두기 (cancel) or expiry returns exactly that.
- **Buy (구매)**: anyone but the seller who has the coins; the buyer gets the card at once and pays the price. One buyer
  per listing: of simultaneous buys one wins, the loser sees "이미 다른 사람이 샀어요" (card-trading.md's "이미 거래됐어요" =
  trade-net `REASONS.taken`, worded for a 판매) and nothing left their save. An expired listing cannot be bought ("기한이
  지난 판매예요", decided by the store's clock). 구매 is disabled, with the reason on the row, for too few coins ("코인이
  부족해요"), the player's own listing ("내가 올린 판매예요") and a card already at `COPIES_MAX` ("이 카드는 더 모을 수 없어요
  (최대 999장)").
- **Settle**: the seller is paid, or refunded after expiry, exactly once (also with several devices): at once while
  the game is open on the 거래소 or the seller has an open listing (the market watch runs off the screen too), else at
  the next boot (background reconcile + settle, `bootTrade`) or 거래소 entry. A refund after expiry made while the
  game is open on another screen comes at the next boot / entry.
- **Protected** (interpretation; the bank refuses with the reason, and the picker row, the 도감 button and 판매 올리기 are
  disabled with it): the last copy of a card in the 베스트 XI ("베스트 XI에 있는 카드의 마지막 한 장은 거래할 수 없어요", the
  documented rule) or in the draft in progress ("드래프트 중인 팀에 있는 카드의 마지막 한 장은 거래할 수 없어요"; a placed card
  always stays in the 도감), stars or not; the only copy of a 강화-ed card as a 일반 사본 ("강화한 카드의 마지막 한 장은 사본만
  팔 수 없어요"; it goes as its 강화 카드); a 강화 카드 whose level is not the one on screen any more ("★2를 함께 팔려면 지금 강화
  단계가 ★2여야 해요"). A 베스트 XI card's 강화 카드 that is not its last copy may go; the price step warns "베스트 XI에 있는
  카드예요. 별이 함께 넘어가서 베스트 XI에서는 ★0이 돼요."
- **Received**: a card is one more 도감 copy (NEW badge when new) and may go into the 베스트 XI; trade coins are
  moved, not earned (`stats.coinsEarned` unchanged). A payout past `COPIES_MAX` (999) copies or 1e9 coins stays
  pending until there is room.
- **Older card ⇄ card documents** (the first design, e.g. "천서준 01경기 ⇄ 김규승 03경기 + 5,000 코인"): the screen makes
  none any more, but every valid one in the market is still shown - two-sided ("<이름>님의 제안" with the chip 교환 제안,
  내놓는 것 ⇄ 원하는 것, "수락 가능" or the bank's reason), under 전체 and 일반 카드 (강화 카드 when its give card carries
  stars) - and can be accepted (수락; the confirm 거래 수락 ACCEPT); their rows, confirms and toasts keep the 제안 words.
- **Document versions**: a listing whose card carries stars is written with `v: 2`, any other with `v: 1`; this build
  reads both, a build from before stars reads `v: 1` only and so skips a 강화 카드 instead of buying it without its stars.
- **Offer states** (the shared document `market/<offerId>`): open → taken (the buyer has it; the seller waits) →
  done; open → cancelled (taken back, refunded); open past its 3 days → expired (it cannot be bought) → cancelled with
  reason 'expired' once the seller's settle refunds it.
- **How exactly-once works** (trade-net.js header): every state change is a lease claim on the offer's document;
  each save keeps a journal (`save.trade`, written and committed before every network step), so a crash or a lost
  answer is finished by `reconcile()`; a payment or refund is claimed on the document once. Documents hold ids only.
- **One tab trades**: in one browser only one tab holds the 거래소 (a localStorage lease, `store.tradeLock`); another
  tab shows "다른 탭에서 거래소가 열려 있어요" with no trade buttons and "이 탭에서 거래하기" (takes it over; the first
  tab switches to that state, and gets it back when the other tab lets go).
- **Names**: the seller's / buyer's name comes from `user.profiles(ids)` at render, in memory only, through `esc()`;
  never stored, never read from a document; "동료" when unknown.
- **Phases** (the chip on the lobby tile and the band; closed panels say why, end with "나머지 게임은 그대로 할 수
  있어요." and offer the one action that can help): 온라인 · 연결 중 (at most 10 s, then 오프라인 with "10초 동안 거래소에
  연결하지 못했어요…" and 다시 연결) · 오프라인 ("오프라인이에요" / "인터넷에 연결되면 거래할 수 있어요.", 다시 연결;
  `navigator.onLine` and the online/offline events) · 권한 없음 ("거래할 권한이 없어요" / "이 게임 링크에 쓰기 권한이
  있어야 거래할 수 있어요. 게임 주인에게 편집 권한을 받아 주세요.", 권한 다시 확인) · claude.ai 전용 (no platform:
  the one-file build, a local preview; "claude.ai에서 열어야 거래할 수 있어요") · 연결 안 됨 · 로그인 필요 · 다른 탭에서
  사용 중 (이 탭에서 거래하기) · 저장 불가 (no localStorage).
- **Screen** (`trade`, from `#tile-trade`; header 카드 거래 TRADE): green band 거래소, one low row (since
  2026-12-26: a whole sale is in the first window at 1366x768, the first 구매 at 390x844; the example and the description
  are gone, they looked like a sale and said what the page shows): 거래소, the chip, `#trd-album` "도감 n/84 · 카드 m장" (a
  second line on a phone) | 카드 팔기 when online; 내 판매 MY SALES ("열린 판매 n / 5"
  (when not online "… · 연결되면 거둘 수 있어요" or the like); each listing drawn as listed, with its chip and state: "판매
  중 · 5,000 코인" + time left + 거두기 · "올리는 중 · 5,000 코인" · 거두는 중 · "<이름>님이 구매 · 정산 중" · "기한 지남 · 곧
  돌려받아요" · 구매 처리 중; none: one dashed line in the same place, "내 판매
  올린 판매 없음 · 한 번에 5개까지"; escrow of another
  account that signed in on this browser only as a count); 시장 MARKET (online only): the tabs 전체 / 강화 카드 / 일반 카드
  with their counts, "판매 n개 · 구매 가능 m개", a "구매 가능만" switch, "강화 카드는 별도 함께 넘어와요" when a 강화 카드 is in the list, then the listings,
  newest first, 30 at a time + 더 보기 - each with its card as listed (the stars and the OVR the buyer gets), the chip, time
  left, the name and "01경기 · FW · OVR 104", what it does to my own card (`tradeReceiveInfo`: "내 ★1 · 받으면 ★2가 돼요",
  "받으면 사본 +1 · 다음 ★3까지 사본 1장 더", "처음 받는 카드예요 · 다음 ★1까지 사본 1장 더"), "<이름>님의 판매" (or "내
  판매": the player's own listings are in the market too), 요구 금액 and 구매 (enabled only when the bank allows paying,
  else the reason) - or "아직 올라온 판매가 없어요" (with 카드 팔기), "강화 카드 판매가 없어요" / "일반 카드 판매가 없어요", "지금
  살 수 있는 판매가 없어요"; 최근 거래 HISTORY (the 12 newest finished journal entries; a 판매 with its card as listed:
  "판매 완료 · +5,000 코인", "구매 완료 · −5,000 코인", 거둠 / 기한 만료 / 돌려받음 with "카드와 ★1이 돌아왔어요 · 김지우
  04경기", 구매 못 함 with "5,000 코인이 돌아왔어요 · …", 정리됨 with "… · 다른 기기에서 끝난 판매예요"); the rules line (1~99,999
  코인, 5개, 3일; a 강화 카드's stars go with it, a 일반 사본's stay; the buyer's higher level; the protected last copies;
  escrow; no fee). Phones: one column; from 960 px 시장 on the left, 내 판매 + 최근 거래 on the right.
- **Sell dialog** 카드 팔기 SELL (from 카드 팔기, or from the 도감 below), in two steps. (1) "팔 카드 고르기": the sections 강화
  카드 (★) / 일반 카드 with their counts (카드 팔기 opens on 강화 카드 when the player has one), each with its own name search,
  position and grade filters, and a hint ("별도 함께 넘어가고 내 카드는 ★0" / "내 별은 유지, 사는 사람은 별 없는 사본"); a row is the card as it would be
  listed with "한 장 · 별도 함께 넘어가요" / "일반 사본 n장 · 내 ★L 유지" / "사본 n장" (the number stands once), OVR first; a
  refused row is disabled with the bank's reason and stands below the ones that can be sold. In a window up to 600 px high
  the search scrolls away with the list (two rows show at 750x342, three at 320x568). (2) The price: 팔 카드 (the item with its chip and what selling it does: "★2가 이 카드와
  함께 넘어가요. 남은 사본 1장은 ★0이 돼요." / "… 마지막 한 장이라 도감에서 빠져요." / "내 ★3은 그대로예요. 사는 사람은 별
  없는 사본을 받아요." / "사본 n장 중 한 장을 팔아요."; 다른 카드 고르기 → step 1 on that item's section, with 돌아가기 - Esc
  there goes back to the price too), 요구 금액 (a digits field; +100 / +1,000 / +10,000 / 지우기; "1~99,999 코인 · 사는 사람이
  이 금액을 그대로 내요", 보유 n), "올리면 카드 한 장이 바로 빠져 판매에 보관돼요. 거두거나 3일이 지나면 돌아와요." ("카드 한
  장과 별이" for a 강화 카드), then pinned: the summary "김건우 03경기 ★1 (강화 카드) → 5,000 코인에 팔기", why it cannot go up
  yet ("팔 카드를 골라 주세요" · "고른 카드가 바뀌었어요. 다시 골라 주세요" · the bank's reason · "금액을 정해 주세요
  (하한선~상한선)" · "요구 금액은 1~99,999 코인 사이의 정수여야 해요" · "열린 판매는 최대 5개까지예요"; else "사는 동료가 요구
  금액을 내면 카드가 넘어가고, 코인이 들어와요.") and 취소 / 자동 판매 / 판매 올리기. 하한선, the + buttons and 상한선 are on
  screen without dragging at 360x740 and 750x342 (a phone on its side: card | price, the summary beside the buttons).
- **From the 도감** (거래소에 팔기, the user's decision of 2026-12-19; §3.12d): the card detail's 강화 카드 팔기 / 일반 사본
  팔기 closes the detail and opens this screen with `params.sell = { card: <cardId>, enh: <the card's level for its 강화
  카드, 0 for a 일반 사본> }`. trade.js honours it once per navigation (`app.setSave()` re-renders the view with the same
  params object and the lobby tile passes `{}`: neither opens anything, and nothing reopens the dialog once it is closed):
  - online: checked again with `tradeSellInfo`. The item as the 도감 showed it → the sell dialog straight on the price
    step with it chosen (the price field focused; 다른 카드 고르기 shows that item's section). Otherwise - an unknown or
    unowned card, the bank's refusal, stars that changed since - step 1 on that item's section, its search filled with
    the card's name, with one line saying why (`#trd-pick-from`, e.g. "천서준 01경기 ★2 (강화 카드) · 강화 단계가
    바뀌었어요 (지금 ★3)"; "도감에서 고른 카드를 찾을 수 없어요. 팔 카드를 골라 주세요." for an unknown card).
  - 연결 중: it waits until the market is online, or the player leaves the 거래소.
  - closed (오프라인, 권한 없음, 다른 탭에서 사용 중, claude.ai 전용, …): the panel as always plus "도감에서 고른 천서준 01경기
    ★2 카드는 거래소가 열리면 팔 수 있어요" (`#trd-from`) and no dialog; the intent is dropped, and the line goes once the
    market is open.
  - the listing limit reached: no dialog; under 카드 팔기 "도감에서 고른 천서준 01경기 ★2 카드를 올릴 수 없어요 · 열린 판매는
    최대 5개까지예요" (`#trd-from`, while the limit holds).
  The asking price is set there; nothing leaves the save before 판매 올리기.
- **Confirms**: 구매 → 카드 구매 BUY (the card as listed with its chip, "5,000 코인을 내고 천서준 01경기 ★2 1장을 받아요",
  "<이름>님의 판매", my stars before → after with the `tradeReceiveInfo` line, the before → after line "코인 8,000 → 3,000 ·
  천서준 01경기 1장 → 2장 · 강화 ★1 → ★2", "구매하면 바로 바뀌고, 되돌릴 수 없어요.", 취소 / 구매하기); an older offer's 수락
  → 거래 수락 ACCEPT (both sides, the same lines, "수락하면 바로 바뀌고, 되돌릴 수 없어요.", 수락하기); 거두기 → 판매 거두기
  CANCEL ("이 판매를 거둘까요? 카드와 별이 바로 돌아와요." ("카드가" for a 일반 사본), the card, "요구 금액 5,000 코인", for a 강화
  카드 "돌아오면 천서준 01경기의 강화 단계는 ★2가 돼요.", 그대로 두기 / 거두기; an older offer: 제안 거두기).
- **Feedback**: toasts "판매를 올렸어요 · 천서준 01경기 ★2 → 5,000 코인", "구매 완료 · 받은 것: 천서준 01경기 ★2 · 내 카드
  ★2" (the last part for a 강화 카드 only), "판매 완료 · 천서준 01경기 ★2 → +5,000 코인" (the seller, once settled), "이미 다른
  사람이 샀어요", "판매를 거뒀어요 · 김지우 04경기 카드와 ★1이 돌아왔어요" ("… 카드가 돌아왔어요" for a 일반 사본), "기한이
  지나 판매가 닫혔어요 · 천서준 01경기 카드와 ★2가 돌아왔어요", "그 사이에 동료가 샀어요. 곧 정산돼요" (a 거두기 that lost to a
  buyer), "이미 다른 사람이 샀어요 · 5,000 코인이 돌아왔어요" / "구매하지 못했어요 · 5,000 코인이 돌아왔어요" (a buy decided
  later by reconcile), "거래 소식 n개 · 거래소의 최근 거래에서 확인해 보세요" (more than two at once); older offers keep "거래
  완료 · 받은 것: …", "이미 다른 사람이 거래했어요", "제안을 거뒀어요 · 돌려받은 것: …", "기한이 지나 제안이 닫혔어요 · 돌려받은
  것: …". A bought card flies to `#trd-album` (an older offer's coins to `#hdr-coins`; instant under reduced motion). News
  settled off the screen also puts a badge on the lobby tile (a count in localStorage `lab-dreamteam-trade-news-v1`, no
  names) until the 거래소 opens.
- **Known limits** (accepted or reported; as of the pass-1 fixes, 2026-12-22): on claude.ai a player with write access
  can tamper with the market (card-trading.md); on GitHub Pages the Rules of 2026-12-22 prevent it once the owner has
  published them, and the escrow comes back even without them; every player can still change the coins and cards of their
  own save; exactly-once
  rests on writes landing within about 2 × the 6 s call limit; the tabs of one browser follow the newest save (§4.6).
  Only two tabs that store in the very same moment can lose the one action of one of them; two devices of one account
  share one cloud save that is read
  once at boot; finished documents are deleted
  by the seller's settle after 7 days (30 while another device or the buyer may still need them) and count toward the
  shared-data limits until then.

## 4. Module contracts (exact)

### 4.1 `data.js` (no DOM access at module level)
```js
export const POSITIONS          // ['GK','DF','MF','FW']
export const POS_NAME           // { GK:'골키퍼', DF:'수비수', MF:'미드필더', FW:'공격수' }
export function fits(playerPos, slotPos)
export const FORMATIONS         // { '321': { id, name:'3-2-1', slots:[{pos,x,y}×7], edges }, '312', '231', '222' }
export const FORMATION_IDS      // ['321','312','231','222']
export const DEFAULT_FORMATION  // '321'
export const TIERS              // [{ id, name, min, max, bg, ink }] rook → leg (§3.3)
export function tierOf(ovr)     // TIERS entry
export const TOURNAMENT         // { name:'연구실 대항 축구대회', eng:'LAB FOOTBALL CUP', teams:4, players:28, matches:9, asOf:'포스터 기준 · 12/15(화) 경기까지' }
export const LABS               // [{ code, name, short, mark, color, members:[{ name, pos }×7] }] (§3.4 order: KH, SY, KL, PP)
export const LAB                // { [code]: lab }
export const MATCHES            // [{ no:'01', date, time, teams:['KH','KL'], goals:{KH:6,KL:0} | null, mom:'KH0' | null, played:boolean }] (01–06)
export const KNOCKOUT           // [{ name:'3·4위전', date:'미정' }, { name:'2·3위전', ... }, { name:'결승전', ... }]
export const SCORERS            // [{ person:'KH0', goals:4 }, { person:'KH1', goals:3 }, { person:'KL0', goals:3 }, { person:'KL1', goals:2 }]
export function standings()     // [{ code, rank, played, w, d, l, gf, ga, gd, pts }] sorted (pts, then gd)
export function hashStr(str)    // deterministic 32-bit unsigned
export function mulberry32(seed)// () => [0,1)
export function buildDB()       // memoized
export const TIER_WEIGHT        // { rook, reg, ace, star, leg }: draw weight per grade (§3.6), tuned by the user
export const MOM_BONUS, OVR_ADJUST // the rating knobs of §3.5 (tests read them, never copy them)
// DB = { persons, personById, squads, squadById, cards, byId, total /* 84 */ }
// Examples below are illustrative: OVRs / base values come from the formula of §3.5 and change
// whenever the user retunes data.js (values of 2026-12-18 shown).
// Person = { id:'KH0', lab:'KH', idx:0, name:'천서준', pos:'FW', goals:4, moms:1, base:88, cardIds:['KHB-0','KH01-0','KH03-0'] }
// Squad  = { id:'KH01', lab:'KH', edition:'01', label:'01경기', result:'W'|'D'|'L'|null, score:'6:0'|null,
//            resultText:'6:0 승'|'' , opp:'KL'|null, mom:'KH0'|null, strength, cardIds:[7] }
// Card   = { id:'KH01-0', squad:'KH01', lab:'KH', person:'KH0', edition:'01', label:'01경기',
//            pos:'FW', ovr:94, tier:'leg', name:'천서준', mom:true }
```

### 4.2 `art.js` (pure functions returning SVG markup strings; may import from data.js)
```js
export function emblemSVG(labCode, { size = 28 } = {})   // round badge in the lab colour with the 2-char mark (Black Han Sans), black ring; role="img" aria-label=<lab name>
export function poseSVG(card, { size = 120, man = '', near = false } = {})        // halftone silhouette pose by card.pos: GK diving save, DF sliding tackle, MF dribbling, FW volley (like the poster's kicker);
                                                          // black figure with a lab-colour shirt panel, brush streaks + halftone dot pattern behind; mirror by hashStr(card.person) % 2; NO face details
                                                          // { man: 'big' | 'small' } puts the player himself in front at the left, head to chest in his lab's shirt (card-men.js, pictures game/men/*.webp,
                                                          // list card-men-list.js), the figure smaller at the right; near: only the player, closer (pitch cards). The user, 2026-12-25: "기존 카드에서 왼쪽에
                                                          // 선수 얼굴하고 상체 조금 보이게", "잘리지말고", "좀만 더 짧게", "어깨 좀만 넓게". Not on unowned cards nor on the share image. No picture = as before
export function silhouetteSVG({ size = 120 } = {})        // unknown card ("?")
export function cardBackSVG()                             // card back: black with green "///" slashes and "LAB CUP" type
export function icon(name, { size = 24 } = {})            // currentColor; 'coin' is gold #ffd23f with dark rim
//   names: coin ticket charm mom pack album shop trophy mission calendar code odds settings sound mute
//          back spin reroll check lock close star plus copy info chev-left chev-right play home flash share
export function brushSVG({ w = 600, h = 200, color = '#0e100f' } = {}) // decorative diagonal brush-stroke streaks like the poster (for section backgrounds)
export function pitchSVG()      // top-down 7-a-side pitch, viewBox 0 0 100 120, preserveAspectRatio none, attack end at top:
                                // near-black #101410 with faint darker mowing stripes, neon green #64f957 chalk lines (touchlines, halfway, centre circle, both boxes, spots)
export function goalSceneSVG()  // penalty: goal + net + pitch, <g id="pk-keeper"> and <g id="pk-ball"> to move by CSS transform; viewBox 0 0 300 200; poster palette
```
Unique `<defs>` ids per call (counter prefix) if you use any.

### 4.3 `components.js` + `components.css` (art agent)
```js
export function esc(s)                       // escape & < > " '
export function fmt(n)                       // ko-KR number formatting
export function coinHTML(amount)             // coin icon + formatted number
export function tierBadgeHTML(tierId)
export function labChipHTML(labCode)         // emblem + short lab name
export function cardHTML(card, o = {})
//  o.size 'xs'|'sm'|'md'|'lg' (default 'md'); o.owned (default true); o.back (default false);
//  o.state ''|'disabled'|'selected'|'new'; o.badge text (e.g. '자리 없음', 'NEW', '평점 86', '오늘 데려옴');
//  o.button (render <button type="button" data-id>); o.cls extra classes;
//  o.flip (flip container with front+back faces, starts face-down; add 'is-revealed' to show the front)
//  Layout: tier background (§3.3), OVR big top-left (Barlow Condensed 900 italic), position top-right,
//  poseSVG art in the middle, name (Gothic A1 900) + lab emblem + edition label at the bottom,
//  MOM badge when card.mom. owned:false → silhouette, '?' for OVR, emblem/edition/position only.
//  aria-label like "98 레전드 FW 천서준, 강승환·현지우 연구실 01경기 MOM".
//  Cards fill their container width (aspect-ratio 5/7); size changes type scale and detail.
//  o.enh { level, ovr, base, always? } (선수 강화, §3.12c; owned cards): with stars the card shows the enhanced OVR, its
//  star row (5 slots, n filled, "+k" where it fits) at the top of the foot, class card--enh, and the aria-label
//  "<tier> <pos> <name>, <lab> <edition>[ MOM], 강화 n단계, OVR x (기본 y)"; `always` shows the empty slots too (card
//  detail). A 3-digit OVR gets card--ovr3 (a touch smaller). The tier style stays the base one.
export function starsHTML(level, o = {})     // 5 star slots (logic.ENH_MAX), `level` filled: <span class="stars" data-level role="img"
                                             // aria-label="강화 n단계 (최대 5단계)">; o.cls extra classes; o.label text, or false (aria-hidden)
export function iconHTML(name, o = {})       // art.icon plus the DEC-0014 glyphs art.js does not draw: 'pick' (카드 선택권), 'crown' (칭호),
                                             // 'formation' (포메이션 바꾸기); same markup (svg.icon.icon-<name>, aria-hidden, currentColor)
export function titleBadgeHTML(title, o = {}) // an earned 칭호 (DEC-0014): <span class="title-badge [o.cls]"> crown + "칭호" + the title
                                             // (black slanted tab, gold type); '' for no title. The header chips and meta.js use iconHTML
export function miniCardHTML(card, enh = null) // compact card for a pitch slot: OVR, pos, name, emblem, and the card's poseSVG art
                                             // on the right above the name plate (the user asked for it, 2026-12-18); scales with the slot.
                                             // enh { level, ovr, base }: the enhanced OVR (mini--ovr3 for 3 digits) and the stars on a
                                             // black tab at the bottom-right of the art, above the name plate
export function pitchHTML(formationId, slotIds, o = {})
//  slotIds: (cardId|null)[7]; o.db (required); o.interactive (slots are <button>s); o.highlight [slot indices];
//  o.links (array from logic.teamStats().links; chem lines: .link-3 same squad, .link-2 same lab, .link-1 same match);
//  o.compact; o.enh: 7 × ({ level, ovr, base } | null), the 베스트 XI's stars per slot (a starred slot button says
//  "FW 천서준, 강화 3단계, OVR 106 (기본 91)"). Markup: <div class="pitch" data-formation="231"> pitchSVG background,
//  <svg class="pitch-links" viewBox="0 0 100 120">,
//  and 7 × <button|div class="slot [is-filled] [is-hl]" data-slot="i" style="--x:50%;--y:13%">:
//  empty → dashed green ring + position label; filled → miniCardHTML. Aspect-ratio 100/120, fits its container.
```
components.js imports `ENH_MAX` from logic.js (the number of star slots). The star feedback classes live in
components.css: `.stars > i.is-pop` (a new star pops in) and `.stars.is-shake` (a failed attempt), both off
under reduced motion.
`components.css` owns: palette tokens for tiers and labs, `.card*`, `.mini*`, `.pitch*`, `.slot*`,
`.link-*`, flip (`.flip`, `.is-revealed`), legend shimmer, slot pulse, NEW and MOM badges, lab chip, the 칭호 badge
(`.title-badge`, static).
Legibility: md name ≥ 13 px and OVR ≥ 24 px at an 85 px card width.

### 4.4 `logic.js` (no DOM; `rng` defaults to Math.random, `now` to new Date())
```js
export const SAVE_VERSION = 1
export function newSave(now)
export function migrate(raw)                 // coerce/validate every field, drop unknown ids/keys, fill defaults; null if not an object; never throws
export function todayKey(now); export function yesterdayKey(now)   // 'YYYY-MM-DD' local
// 도감 = the permanent collection (§3.12): which cards (owned bitmasks) and how many copies of each
export const COPIES_MAX                                              // 999
export function isOwned(save, cardId)                                // the card is in the 도감 (has() is the same function)
export function has(save, cardId)
export function copiesOf(save, cardId)                               // integer >= 0 (0 = not in the 도감)
export function totalCopies(save)                                    // every copy together
export function addCopy(save, cardId)                                // { isNew, copies }: one more copy; a new card also goes to save.newIds; unknown id → { isNew:false, copies:0 }
export function addOwned(save, cardId)                               // = addCopy(...).isNew
export function ownedCount(save); export function ownedIds(save); export function squadOwnedCount(save, squadId)   // distinct cards
// 선수 강화 (§3.12c): stars per 도감 card; balance knobs (tests read them)
export const ENH_MAX                                                 // 5
export const ENH_COPIES, ENH_COINS, ENH_RATE                         // [1,2,3,4,5] · [200,400,600,800,1000] · [1,.8,.6,.4,.2] (index = stars now)
export const ENH_OVR_BY_TIER                                         // { rook:1, reg:2, ace:3, star:4, leg:5 } OVR a star by the base grade
export function enhLevel(save, cardId)                               // 0..ENH_MAX (0 for a card not in the 도감 / unknown id / junk)
export function enhGain(cardId); export function enhBonus(save, cardId); export function enhancedOvr(save, cardId)  // per star · stars × per star · base + bonus (no cap)
export function enhanceInfo(save, cardId)                            // { level, max, gain, rate|null, next:{copies,coins}|null, have:{copies,coins}, can, reason, base, ovr, nextOvr|null }
export function enhance(save, cardId, rng, now)                      // { ok:true, success, level, ovr, from, before, spent:{copies,coins}, copies } | { ok:false, success:false, level, ovr, reason }
// 카드 선택권 (§3.12d, DEC-0014); a refusal changes nothing. DEC-0014's 사본 교환 (EXCHANGE_NEED, EXCHANGE_LEG_DAILY,
// exchangeInfo, exchange) was removed by the user's decision of 2026-12-19 (거래소에 팔기 instead): nothing may call them
export function usePick(save, cardId)                                // { ok, isNew, copies, reason }: one save.inv.pick for one copy of any card (레전드 too);
                                                                     // reasons '알 수 없는 카드예요' · '카드 선택권이 없어요' · '이 카드는 더 모을 수 없어요 (최대 999장)'
export function clearNewIds(save, cardId?)                           // drop one NEW badge, or all
export function setSetting(save, key, value)                         // 'sound' | 'fast' booleans, 'formation' id → true if applied
export function startDraft(save, formationId, now)                   // current.spinSpent 0, startedAt = now ms, sawLegend false, freshIds [] (§3.6, §3.13b)
export const SPIN_COST                                               // 0 since 2026-12-20 (was 10): coins one spin of the reel costs (§3.6; a balance knob, tests read it)
export function spinCost(save)                                       // { cost: SPIN_COST, short }: short = save.coins < SPIN_COST (then spin() returns null; never free since 2026-12-19); never throws
export function spin(save, { mom = false } = {}, rng)                // Roll | null; a roll has paid SPIN_COST from save.coins unless free (MOM spins too)
                                                                     // and added it to current.spinSpent; a refused spin (null) changes nothing
export function canReroll(save); export function reroll(save, rng, now)  // Roll | null; never costs coins
export function openSlotsFor(save, cardId)                           // open fitting slot indices
export function pick(save, cardId, slotIndex)                        // { ok:true, complete, isNew, copies } | { ok:false, complete:false, reason }: the picked card is in the 도감 at once
export function teamStats(formationId, slotIds)                      // { filled, avg, avgRounded, chem, chemBonus, rating, links:[{a,b,score}] }
export function finishDraft(save, now)                               // Result; sets save.lastResult, clears save.current; adds no copies (the picks did);
                                                                     // result.spinSpent = current.spinSpent (not part of coins / total)
export function abandonDraft(save)                                   // the picked cards stay in the 도감; no coins back for the spins
export function penalty(save, aim, rng, now)                         // { goal, dive, miss, bonus } | null
export function clearResult(save)
export function shareText(result)                                    // §3.10
export const SHOP_ITEMS                                              // [{ id, name, desc, price, icon, pack? }] §3.11: reroll1 reroll5 charm mom pack1..pack5 (pack: grade 1-5);
                                                                     // mom 1500 since DEC-0014 (was 400)
export function buy(save, itemId, rng, now)                          // { ok:true } | packs { ok:true, pack:[{ id, isNew, copies }], grade } | { ok:false, reason }
export function drawPack(grade, rng)                                 // 3 different card ids (§3.11)
export function packOdds(grade)                                      // { guaranteed:[{ tier, name, p, pct }], others:[…] } rook → leg (§3.17)
export function featured(now)                                        // [{ id, price }] ×3
export function featuredStatus(save, now)                            // [{ id, price, bought, copies, affordable }] in featured order
export function buyFeatured(save, cardId, now)                       // { ok:true, isNew, copies } | { ok:false, reason }: '오늘의 스카우트 카드가 아니에요' | '오늘 이미 데려왔어요' | '코인이 부족해요'
export const DAILY_REWARDS
export function dailyStatus(save, now)                               // { canClaim, day, reward, streak }
export function claimDaily(save, now)                                // { ok, reward, day }
export function missionsToday(save, now)                             // [{ id, text, target, prog, reward, done, claimed }] (rolls over)
export function claimMission(save, id, now)                          // { ok, reward }
export const ACHIEVEMENT_DEFS                                        // [{ id, text, target, reward? (coins) | rewardItems?:{ mom?, pick? }, rewardTitle? }] §3.14 order
export function achievementList(save)                                // [{ id, text, target, prog, reward, rewardItems:{ mom, pick }, rewardTitle, rewardText, done, claimed }]
                                                                     // reward = coins (0 for an item reward), rewardTitle '' for none, rewardText "+300 코인" /
                                                                     // "MOM 티켓 2장" / "카드 선택권 3장 · 칭호 정점의 감독" (DEC-0014)
export function claimAchievement(save, id)                           // { ok:true, reward, rewardItems, rewardTitle, rewardText } | { ok:false, reward:0, reason }: applies the
                                                                     // coins (earned), the items (save.inv.mom / pick) and the title (save.titles, once)
export function titleOf(save)                                        // the best 칭호 earned (the later achievement's) or '' (DEC-0014)
export function redeemCode(save, code)                               // { ok, msg }
export function oddsTable(mode)                                      // 'base'|'charm'|'mom' → [{ tier, name, p }]
export function albumBestTeam(save, formationId = '321')             // { slots, rating, avg, chem, … }
export function claimableCount(save, now); export function claimableBreakdown(save, now)   // { daily, missions, achievements, week, total }
export function exportCode(save)                                     // 'LDT1.' + base64url(utf-8 JSON)
export function importCode(str)                                      // Save | null
// 베스트 XI from the 도감 (§3.12b); the vault functions of round 1 (inVault, addVault, vaultIds,
// PACK_REFUND_BY_TIER) are gone and nothing may call them
export function bestXIStats(save, formationId, slotIds)              // teamStats' shape with each card's enhancedOvr and no 99 cap (§3.12b)
export function bestXIView(save)                                     // { formation, slots, at, stats:bestXIStats } | null (= teamStats without stars)
export function bestXICandidates(save, slotIndex)                    // 도감 cards that fit: [{ id, ovr (enhanced), rating, delta, copies }] best first
export function replaceBestXI(save, slotIndex, cardId)               // { ok, reason?, before, after }
export function bestXIFormationPreview(save, formationId)            // { ok, formation, slots, stats, reason }: the rebuilt lineup in that formation (§3.12b,
                                                                     // DEC-0014), changing nothing; stats = bestXIStats; the formation it has: its lineup as it is;
                                                                     // refusals (formation null for an unknown id) '아직 베스트 XI가 없어요. 드래프트를 먼저 완성해
                                                                     // 주세요.' · '없는 포메이션이에요' · '도감에 <포지션> 카드가 없어요'
export function setBestXIFormation(save, formationId)                // { ok, before, after, reason }: applies the preview (stars, at, claims kept; not a swap);
                                                                     // the formation it has = ok no-op; a refusal changes nothing (after = before)
export const BEST_XI_GOAL_IDS                                        // ['bx85','bx90','bx95','bx97','bx100','bx105','bx110','bx115','bx119'] (DEC-0014)
export function bestXIGoals(save)                                    // { rating, goals:[achievementList rows, with rewardText], next: row | null }
export function shareBestXIText(save)                                // plain text (§3.12b), '' without a 베스트 XI
// playtest data (§3.13b)
export function noteCupRun(save, official)                           // cup.js: once per new 9경기 run it starts (H7)
export function metricsText(save, now)                               // the 플레이 데이터 copy text
// 거래소 (§3.20, §4.11): the save side only; the protocol is trade-net.js (logic.js imports its emptyLedger / normalizeLedger).
// items = { card: cardId|null, coins: int >= 0, enh?: 0..ENH_MAX } (trade-net's items: enh only with a card; absent / null = 0 = a
// plain copy). A card at ★L is ONE 강화 카드 (one copy carrying the stars: enh = L) plus copies - 1 일반 사본 (enh 0).
export const tradeBank                                               // frozen { has, take, give, isCard }: trade-net's `bank` (+ `isCard`) option
//   has(save, items)  -> { ok:true } | { ok:false, reason }: may `items` leave the save now? Checked in this order: the items
//                        ('거래할 수 없는 항목이에요' for junk items or coins, '알 수 없는 카드예요', '강화 단계는 카드 한 장에 0~5 사이의
//                        정수여야 해요' for an enh that is not 0..5 or comes without a card), a junk save ('거래할 수 없는 항목이에요'),
//                        '코인이 부족해요', '도감에 없는 카드예요', '★2를 함께 팔려면 지금 강화 단계가 ★2여야 해요' (enh = L but the card is
//                        not at exactly ★L: a stale screen), then for the card's LAST copy only: '베스트 XI에 있는 카드의 마지막 한 장은
//                        거래할 수 없어요' · '드래프트 중인 팀에 있는 카드의 마지막 한 장은 거래할 수 없어요' (stars or not) · '강화한 카드의
//                        마지막 한 장은 사본만 팔 수 없어요' (enh 0 at ★1+). The screens show them as they are
//   take(save, items) -> undo   out of the save (escrow / a payment): with enh = L the copy leaves with its stars (the card's level
//                        becomes 0; its last copy may go so), with enh 0 a plain copy leaves and the stars stay; throws when has() refuses
//   give(save, items) -> undo   into the save: a received card = addCopy (the NEW badge when new) and, with enh = L, the card's level
//                        becomes the higher of the save's and L (a card new to the 도감 gets exactly L) - the buyer, and the refund of a
//                        cancelled or expired listing; coins (a payment, a refund). Throws for junk items, a save without a coin count,
//                        a full count (COPIES_MAX) or coins past 1e9 BEFORE anything moves (the payout stays pending)
//   undo()               puts coins and the 도감 (owned, copies, newIds, enh; key order included) back exactly as before that move,
//                        once; it throws and changes nothing when those parts changed since the move or it already ran (trade-net runs
//                        it when the step's commit fails)
//   every move is all-or-nothing (a write that throws halfway puts coins and the 도감 maps back); the last copy leaving the 도감
//   drops its owned bit / copies entry / NEW badge / stars as migrate would; giving that card back later in the same turn (a
//   caller without the undo) puts its NEW badge back where it was; trade coins never count in stats.coinsEarned. Of the bank,
//   screens call has() only (and tradeSellInfo / tradeReceiveInfo below); take / give are trade-net's.
export function tradeSellInfo(save, cardId)                          // a 도감 card in the 거래소's terms (the sell picker, the 도감's 거래소에 팔기, §3.12d);
                                                                     // never throws; null for an unknown id, else { card, level, copies, base, gain,
                                                                     // ovr (= base + level × gain), starred, plain }: starred = the 강화 카드 - null at ★0,
                                                                     // else { items: { card, coins:0, enh: level }, ok, reason }; plain = the 일반 사본
                                                                     // { items: { card, coins:0 }, ok, reason, count } (count = copies, less the 강화 카드
                                                                     // when the card has stars); ok / reason = has() for those items (reason '' when ok)
export function tradeReceiveInfo(save, items)                        // what receiving a listing's card does to this save (never throws): null without a
                                                                     // card or for junk, else { card, stars, base, gain, listedOvr, level, after, ovr,
                                                                     // afterOvr, copies, afterCopies, isNew, full, next: { level, copies, coins, more } |
                                                                     // null, note }: after = the higher level; full = already COPIES_MAX (nothing would come
                                                                     // in); next = the 강화 attempt after that (more = copies still missing); note '받으면
                                                                     // ★3이 돼요' · '내 ★4가 더 높아서 그대로예요' · '내 ★3과 같아서 그대로예요' · '받으면 사본
                                                                     // +1 · 다음 ★3까지 사본 1장 더' · '받으면 사본 +1 · ★3 강화할 사본이 충분해요' · '받으면
                                                                     // 사본 +1 · 최대 강화예요' · '처음 받는 카드예요 · 다음 ★1까지 사본 1장 더' · '이 카드는
                                                                     // 더 모을 수 없어요 (최대 999장)'
export function tradeLedger(save)                                    // save.trade (trade-net's `ledger` option): a missing one is created,
                                                                     // a broken one gives null (trade-net then refuses: '거래 기록을 읽을 수 없어요')
```
For the cup (§3.19) logic.js only owns the save schema: `stats` also has `cups` and `cupWins`;
`history[i].cup` is `{ seed, replaced, place } | undefined` (kept by `migrate` when valid, also
when the entry is `best`); achievement `cupWin` 드림팀으로 우승 300 (done when `stats.cupWins ≥ 1`).
The save-level cup functions live in sim.js (§4.9), which imports logic.js; logic.js never
imports sim.js.
`reason`/`msg` are short Korean messages ready to show ("코인이 부족해요").

Save (JSON; keys are permanent — later versions must still load it; key order as below):
```js
{ v:1, rev:0, savedAt:0, coins:300,
  inv:{ reroll:0, charm:0, mom:0, pick:0 },   // pick = 카드 선택권 (§3.12d, DEC-0014)
  owned:{},                            // 도감: { [squadId]: bitmask7 } (§3.12)
  copies:{},                           // 도감: { [cardId]: 1..999 }, an entry for every owned card (§3.12)
  enh:{},                              // 선수 강화: { [cardId]: 1..5 } stars of 도감 cards, absent = 0 (§3.12c)
  newIds:[],
  current:null | { formation, slots:[7], freeRerolls, charm, roll:null|{ squad, cards, mom }, spins,
                   spinSpent,              // coins paid for this draft's spins so far (§3.6), integer 0..spins × SPIN_COST
                   startedAt, sawLegend,   // playtest data, absent in older saves (§3.13b)
                   freshIds },             // picked cards new to the 도감 (§3.6, §3.12)
  lastResult:null | Result,
  best:null | { rating, avg, chem, formation, ids, at, cup? },
  bestXI:null | { formation, slots:[7], at },
  history:[],                          // ≤ 12, newest first; entries as best
  stats:{ drafts:0, ratingSum:0, moms:0, coinsEarned:0, penTaken:0, penGoals:0, packs:0, rerolls:0, bestChem:0, cups:0, cupWins:0 },
  daily:{ last:null, streak:0 },
  missions:{ date:null, ids:[], prog:{}, claimed:[] },
  scout:{ date:null, ids:[] },         // 오늘의 스카우트 bought on that local date (once per card per day, §3.11)
  ach:{ claimed:[] }, codes:[],
  titles:[],                           // 칭호 earned from achievements, each once, in the order earned (§3.12b, DEC-0014)
  settings:{ sound:true, fast:false, formation:'321' },
  metrics:{ picks:0, nonTopPicks:0, drafts:0, timedDrafts:0, draftMs:0, draftsSawLegend:0,
            bestXISwaps:0, activeDays:0, lastDay:null, packsByGrade:[0,0,0,0,0],
            cupOfficial:0, cupPractice:0, spinCoins:0, enhTries:0, enhWins:0 },   // §3.13b
  trade:{ v:1, entries:[] } }          // 거래소 journal (§3.20, §4.11), the last key: trade-net's normalizeLedger form; each entry
                                       // { id, role:'sell'|'buy', state, give, want, seller, by (the account), token, post, at, upd };
                                       // give / want = items: { card, coins }, or { card, coins, enh } for a card that goes with its stars
Result = { formation, ids, rating, avg, chem, chemBonus,
           coins:{ base, rating, chem, fresh, record }, total, newIds, isBest, prevBest, moms, at,
           penalty:null | { aim, dive, goal, miss, bonus }, bestXI, bestXIFrom?, spinSpent? }
           // bestXI: kept by migrate when stored; bestXIFrom (0..99) only with bestXI true;
           // spinSpent: the coins its spins cost (§3.8), the last key; not part of coins / total
```
Older saves load as follows (`migrate`, idempotent and byte-identical on round trips): `owned` and the
round-1 `vault` key are merged into the 도감 (no `vault` key is written back), every 도감 card has at
least 1 copy, stored copies keep their key order and are clamped to 1..999 (0 / junk / unknown ids
dropped); a draft in progress without `freshIds` (saved before picks added copies) gets one copy per
placed slot at load, once (the cards new to the 도감 become its `freshIds`, which is stored from then
on); a newer draft only gets a copy for a placed card missing from the 도감; `scout` is kept only with
a valid date key. `current.spinSpent` is always written (right after `spins`): an integer clamped to
0..`spins × SPIN_COST`, 0 for a draft saved before spins cost coins or for junk. `lastResult.spinSpent`
is kept only when stored as a number ≥ 0 (floored, at most 1e7); results saved before keep none.
`metrics.spinCoins` follows the metrics rules of §3.13b (missing / junk → 0).
`enh` (§3.12c): stored key order kept; each level a whole number clamped to 1..ENH_MAX; 0 / junk / unknown
ids / prototype keys dropped, and so is the level of a card that is not in the 도감; saves from before start
with `{}`. `metrics.enhTries` / `enhWins` as the other counters, `enhWins ≤ enhTries`.
`trade` (§3.20): `normalizeLedger(raw.trade)` (trade-net.js: strict, idempotent, never throws): saves from before
and junk get `{ v: 1, entries: [] }`, valid entries are kept in canonical key order (entries that still hold escrow are
never dropped), so a save with a journal survives `migrate`, reloads and backup codes byte for byte.
DEC-0014 fields (saves from before get the defaults; idempotent, byte-identical round trips, kept by backup codes):
`inv.pick` an integer clamped to 0..99,999 like the other tickets (missing / junk → 0); `exch` (DEC-0014's 사본 교환 day
count; 사본 교환 was removed on 2026-12-19, §3.12d) is no longer a save key: an older save's `exch` - any value - is
dropped like every unknown key, idempotent and byte-identical from then on (backup codes too); `titles` = known titles
only (those of `ACHIEVEMENT_DEFS`), each once, stored order kept (junk → []), and a claimed achievement always leaves its
title (a save whose `ach.claimed` has `bx119` but no "정점의 감독" gets it back; a save written by the game never changes);
`ach.claimed` keeps every known id, so the new goals start unclaimed and old claims stay.

### 4.5 `store.js` (core agent)
```js
export const SAVE_KEY                              // 'lab-dreamteam-save-v1'
export const BACKUP_ID                             // the untouched copy is made once per id: give it a new one before the next large
                                                   // change to the save
export function createStore({ key = SAVE_KEY, version = '', backupId = BACKUP_ID, debounceMs = 1200, timeoutMs = 10000, lockTtlMs = 8000, lockBeatMs = 2000 } = {})
                                                   // version: the game's, noted beside the backup; backupId and the rest are for tests
export const LOCK_REASONS                          // { otherTab: '다른 탭에서 거래소가 열려 있어요', noStorage: '이 브라우저에 저장할 수 없어서 거래할 수 없어요' }
// store.load()            sync: localStorage → migrate → else beginSave() (newSave with the 공지 of the version read). (pass-1 fixes, 2026-12-22:) Before anything is written the
//                         stored text is copied untouched to <key>:backup:<BACKUP_ID> (<key>:backup-info:<BACKUP_ID> = { id, version, at,
//                         rev }), once per BACKUP_ID; the copy of the builds up to 2026-12-22 (<key>:backup) stays beside it. A text that cannot be read stays where it is and is copied to <key>:unreadable; unreadable() is
//                         then true and save() stores nothing until startOver(), or until a readable save comes from the account or
//                         another tab
// store.save(save)        save.rev += 1; save.savedAt = Date.now(); write logic.storedSave(save) to localStorage now (try/catch);
//                         if connected, debounce 1200 ms then write the cloud doc; one write in flight, latest wins. Returns whether
//                         it is stored. Refused (false, nothing written) when another tab has stored a save with a higher rev that
//                         this tab has not taken over: onNewer(cb) hears it (pass-1 fix, 2026-12-22)
// store.connect(onRemote) async: const db = await window.claude?.use?.('db'), user = await window.claude?.use?.('user'),
//                         id = await user.id(); doc = db.doc(`data/users/${id}/save`); get() with a 10 s timeout.
//                         Remote exists and (remote.rev > local.rev or remote.savedAt > local.savedAt) → onRemote(migrate(remote)).
//                         Doc missing and !snap.metadata?.fromCache → write local. Any failure → stay local.
//                         Never write the cloud before this first read has answered.
// store.status()          'cloud' | 'local' | 'none'
// store.flush()           write pending cloud data now (visibilitychange → hidden)
// 거래소 (§3.20, §4.11), beside the save sync and without changing it:
// store.cloud()           async → { db, user, uid, canWrite } | null: the same claude.use('db') / use('user') handles and time
//                         limits as connect() (one lookup in flight, kept once found, tried again after a failure); uid =
//                         user.id() (a non-empty string, cached); canWrite = user.can('data.write') true | false | null (asked
//                         on every call: the owner may grant access meanwhile). Waits for connect()'s first cloud read, so a
//                         newer cloud save replaced the app's save before any trade. null = no platform / db / user / id. Never rejects.
// store.tradeLock         one tab of this browser trades at a time (tabs hold separate in-memory saves of one localStorage key):
//                         a lease `<key>:trade-lock` = { tab, until } (lockTtlMs, renewed every lockBeatMs while held; other tabs
//                         notice through the storage event and the heartbeat; given back on pagehide)
//   .acquire({ force = false }) → { ok:true, newer: Save|null } | { ok:false, reason (LOCK_REASONS) }: takes or renews it; newer =
//                         otherTabSave(), adopt it (app.setSave) before trading; force takes it from another tab
//   .held() → boolean (renews) · .release() · .watch(cb({ held, busy })) → unsubscribe · .state() → { held, busy } · .tabId
// store.tradeCommit(save) trade-net's `commit`: writes now like save() or THROWS (trade-net then undoes the step) unless this
//                         tab holds the lock, no other tab wrote the save since this tab last read / wrote it, and the write worked
// store.otherTabSave()    the newer save another tab wrote since this tab last read / wrote it (migrated; its rev above everything
//                         this tab has held), or null
// store.adoptOtherTab()   takes that save over and returns it, or null; writes nothing (a write fires the storage event in the other
//                         window, and two windows would answer each other for ever)
// store.onNewer(cb) · store.unreadable() → boolean · store.backup() → { save, at } | null · store.startOver(save)
```
`snap.exists` is a boolean, fields are in `snap.data()` (frozen — copy it). `set` replaces the
whole doc. Wrap every db call in try/catch.

### 4.6 `app.js` + `index.html` + `base.css` (shell agent)
`claude:search` content (use as is):
"연구실 드림팀은 연구실 대항 축구대회 4개 연구실 선수 28명으로 7인 드림팀을 뽑는 축구 드래프트 게임입니다.
연구실과 경기를 스핀해 나온 카드 4장 중 하나를 골라 포메이션을 채우고, 같은 연구실끼리 이으면 케미
보너스가 붙습니다. 형광 초록과 검정의 대회 포스터 스타일로 그렸고 리그 순위와 득점 순위도 보여 줍니다.
스쿼드 빌더, 카드 수집 게임과 비슷합니다."

The shell builds one `app` object and passes it to every view/modal:
```js
app.db                         // buildDB()
app.save                       // getter: the current Save (mutate only through logic.js, then commit)
app.setSave(save)              // replace (import / remote / reset) and re-render the current view
app.commit()                   // store.save, refresh header (coins, inventory chips, claimable badge),
                               // toast newly completed missions/achievements ("미션 완료: …")
app.go(viewId, params = {})    // 'lobby'|'draft'|'album'|'shop'|'records'|'missions'|'stadium'|'bestxi'|'trade'; old view's leave(app),
                               // clears #view, scrolls to top, render(root, params, app) inside try/catch
app.viewId
app.openModal(name, ...args)   // 'formation'|'daily'|'codes'|'odds'|'packOdds'|'card'|'settings'
app.dialog({ title, en, body, actions:[{ label, kind:'primary'|'ghost'|'danger', value, id?, disabled? }], wide, onOpen })
                               // <dialog>; en = the English italic label; body = HTML string or Node; an action's `id` goes on
                               // its button (e.g. #bxf-go); onOpen(dialogEl, close); resolves the clicked value, or null on Esc/close.
                               // A player's click inside or beside a new dialog counts only 420 ms after it opened, and a double
                               // click never closes it (the second press of a double press); a script's click() counts at once
                               // (pass-1 fix, 2026-12-22)
app.recentlyClosed(ms = 450)   // whether a dialog closed just now: a screen ignores the click that was meant for it
app.syncFromOtherTab()         // takes over a newer save of another tab without writing and draws the screen again (not a running
                               // match); true when it did
app.confirm({ title, text, ok = '확인', cancel = '취소', danger = false })   // Promise<boolean>
app.toast(text, { kind = 'info'|'good'|'bad', icon } = {})   // icon: an icon name (components.iconHTML) or ready SVG markup
app.sfx(name)                  // 'click','tick','spin','stop','reveal','place','fanfare','record','goal','save','miss','coin','buy','error'
app.reducedMotion              // live boolean
app.fly(fromEl, toEl)          // Promise: animate a clone of fromEl to toEl's rect (FLIP); instant under reduced motion
app.copy(text)                 // clipboard write with the §2 fallback dialog; call from a click handler
app.now()                      // new Date()
app.store                      // the store (§4.5): trade.js uses cloud(), tradeLock, tradeCommit, otherTabSave
app.refreshLobby()             // redraws the lobby's CTA and tiles while the lobby is shown: state that changes outside a
                               // commit (the 거래소 connection chip, its news badge)
```
- Header = `<claude-header id="hdr">` (the platform appends Share/Comment/People after our
  tools when offered; style it yourself: black flex row, 56 px, thin green bottom rule).
  Contents: brand button `#btn-home` ("///" slashes + "연구실 드림팀"; to the lobby; on the match screen it asks like the
  match's back button, `live.js askLeave`, and in the room of an 온라인 토너먼트 it presses the room's own 나가기;
  pass-1 fix, 2026-12-22), coin pill `#hdr-coins`,
  inventory chips `[data-inv="reroll|charm|mom|pick"]` (리롤 / 부적 / MOM / 카드 선택권 counts - the last one DEC-0014's,
  with the 'pick' glyph -, hidden at 0, aria-label "카드 선택권 n장"; on a header too tight for them all of them hide,
  `#hdr.is-tight`), sound toggle `#btn-sound` (aria-pressed), settings `#btn-settings`.
- Lobby (shell), like the poster's top half: a full-width green `#64f957` band with
  `hero.webp` on the right (object-fit cover, anchored right; on narrow screens it sits behind
  or above the text, never covering it), and on the left: "/// LAB FOOTBALL CUP" (Barlow
  Condensed 900 italic), the title "연구실 드림팀" (Black Han Sans, 44–72 px, slight italic skew,
  black), one line "대회 선수 28명으로 나만의 7인 드림팀을 뽑으세요.", a black slanted stats band
  "4개 연구실 / 28명 / 카드 84장" in green italic, and the primary CTA `#btn-start`
  ("드림팀 드래프트", "이어하기 (3/7)" with a draft in progress, "결과 보기" with a pending result),
  with the line `.lb-cta-sub` beside it (outside the button, so its text stays exact): "스핀 1번에
  10코인", or "코인 10 미만 · 스핀 무료" while spins are free (`logic.spinCost`, §3.6); hidden with a
  pending result; refreshed after every commit.
  Below, on black: tiles (`#tile-bestxi` 베스트 XI first: team rating + "도감 카드 n장" and, once earned, the 칭호 badge
  (`logic.titleOf`, `components.titleBadgeHTML`, `.lb-title-badge`, its own row; DEC-0014) → `app.go('bestxi')`,
  `#tile-album` 도감 n/84 + bar, `#tile-trade` 카드 거래 TRADE (wide, right after 도감: the 거래소 phase chip
  `.trd-chip.is-on|is-off|is-warn|is-wait` "온라인" / "오프라인" / "권한 없음" / "연결 중" / "claude.ai 전용" / …, the line "열린
  판매 n개 · 내 판매 m개" when online (n = other players' open documents; "· 내 판매 m개" only with listings of mine), "claude.ai에서
  동료와 거래" without the platform, else "동료와 카드 사고팔기",
  and the news badge `.trd-news .badge` + sr-only "새 거래 소식 n개"; all from `trade.tradeTile(app)` → `app.go('trade')`; if
  trade.js failed to load: "거래소를 불러오지 못했어요"), `#tile-shop` 상점 "카드 팩 · 오늘의 스카우트 · 아이템",
  `#tile-records` 기록실 + best rating, `#tile-missions` 미션 + claimable badge, `#tile-daily` 출석 보상 + dot,
  `#tile-codes` 쿠폰, `#tile-odds` 확률표, `#tile-cup` 9경기 시뮬레이션 → `app.go('cup')`) and the
  "대회 현황" panel in poster style (with a "9경기 시뮬레이션" link to the cup view): 리그 순위
  STANDINGS (rank, team, 경기, 승, 무, 패, 득실, 승점 — on phones keep rank/team/경기/득실/승점),
  경기 결과 RESULTS (01–04 with score and a black "MOM" box + name), 득점 순위 (top scorers),
  다음 경기 (05, 06 미정 and the knockout rows), and the small line `TOURNAMENT.asOf`.
  Section heads like the poster: Korean heavy italic title left, English italic label right in
  green, a 3 px green rule below.
- Settings modal (shell), §3.18. ids: `#set-sound #set-fast #set-backup-copy #set-backup-text
  #set-restore-text #set-restore-btn #set-reset`.
- Boot: `store.load()`; `window.claude?.hot?.snapshot(() => ({ save }))` and
  `window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {})`;
  in `start(d)` use `d.save` (through migrate) when its rev ≥ local rev. First view: always the lobby
  (since 2026-12-20). Then `store.connect(remote => {
  app.setSave(remote); app.toast('계정에 저장된 진행 상황을 불러왔어요') })`, then `trade.bootTrade(app)` (the background
  reconcile + settle, §3.20: 1.5 s later and again on every `online` event; without a shared store at the start it waits
  for one (`ldt:cloud`, and a look every 5 s) and settles then (pass-1 fix, 2026-12-22); `store.cloud()` waits for
  connect's first read). trade.js loads with draft / meta / cup in one `Promise.allSettled` and registers `views.trade`; a load failure
  is logged and leaves the rest of the app working. `visibilitychange` hidden → `store.flush()`. Tabs of one browser
  (pass-1 fixes, 2026-12-22): the save with the highest rev counts. When another tab has stored one (the `storage` event
  for exactly `SAVE_KEY`, coming back into view, or a refused `store.save()`), `syncFromOtherTab()` takes it over in
  memory, writes nothing and draws the screen again: the lobby in place, the 경기장 at its open tab with the chosen team
  (`stadiumView.place`), a hidden tab when it is shown, a running match not at all (what it settles lands on the newer
  save). It says "다른 탭에서 저장한 진행 상황을 불러왔어요" at most once a minute, and "다른 탭에서 먼저 저장했어요 · 방금 한
  것은 저장되지 않았어요" when a save was refused. A save that cannot be read: before the lobby a dialog "저장을 읽지
  못했어요" (`#save-again` 다시 읽기, `#save-new` 새로 시작하기, `#save-backup` 백업으로 이어 하기 when there is a copy). On
  claude.ai the account's save is taken first. Errors nobody caught are logged and said in one line at most once a
  minute, never for the network or Firebase.
- `index.html` links the stylesheets in this order: base, components, draft, meta, cup, trade, fx (fx.css last: its
  hover / press effects layer over every view, trade buttons included).
- Sound: tiny WebAudio synth in app.js (oscillator/noise envelopes, low volume), created lazily on
  the first pointerdown, muted when `save.settings.sound === false`.
- `base.css` owns tokens and shared classes every view uses: `.btn .btn-primary` (green fill,
  black text, black 3 px bottom edge that shortens on press) `.btn-dark` (black fill, green text,
  for use on green bands) `.btn-ghost` (transparent, 1.5 px paper border) `.btn-danger` `.btn-lg`
  `.btn-sm` `.btn-block`, `.panel` (black #15181a with a 1 px #262b28 border), `.wrap` (max-width
  1240 px, gutters), `.view` (scroll container that fills #view), `.view-head` (back button
  `[data-act="home"]` + Korean heavy italic `h1` + English italic label in green on the right +
  green rule), `.sec-head` (same pattern for sections), `.bar > i` (progress, width %), `.chip`,
  `.badge`, `.dot`, `.mom-box` (black box, green italic "MOM"), `.switch`
  (`<label class="switch"><input type="checkbox" id=…><span>…</span></label>`), `.seg`
  (segmented radio group), `.muted`, `.num` (Barlow Condensed 800 italic), `.table` (poster-style
  rows with thin separators, `.table-wrap` with overflow-x:auto), dialog styles (`dialog.dlg`,
  `.dlg-head`, `.dlg-body`, `.dlg-actions`), toasts (`.toasts`, `.toast`). In `.dlg-actions` a label that does not
  fit its share of the row takes the next one (2026-12-26). In a low
  window (under 800 px on a PC, under 500 px on a phone held sideways) `.view-head` and the dialogs' rows are lower.
- Focus (2026-12-26, `ui.js installFocus`, `holdFocus`): a press after which the screen draws itself again, and a dialog
  whose opener was drawn again meanwhile, give the focus to the button that now stands in its place (same id, or same
  `data-act` with the same data), without scrolling.

View modules export objects with `render(root, params, app)` and optional `leave(app)`. Bind
events by assigning `root.onclick`/`root.oninput`/`root.onchange` (delegation with
`data-act` attributes) so re-renders never stack listeners; remove any `document`/`window`
listener in `leave`. Never import app.js from a view (no cycles): use the `app` argument.

### 4.6b `lobby.js` + `lobby.css` (the game-style lobby; classes `lob-`; the user's "메인화면을 이런식으로 디자인", 2026-12-19, DEC-0017)
This replaced the lobby layout described in §4.6 and §6 (the green band with tiles under it). app.js still owns the
`lobby` view, the dialogs and `app.refreshLobby()`; it hands lobby.js a context `x` (CTA state, trade tile, mission
numbers, openers).
```js
export function lobbyHTML(app, x)          // the whole screen
export function refreshLobby(root, app, x) // redraws the parts that change (coins, league, badges, CTA)
export function tickLobby(root, app, x)    // the special stadium's countdown (app.js calls it every 20 s; cleared in leave)
export function onLobbyClick(e, app, x)    // the view's click handler
```
A real click within 450 ms after a dialog closed is ignored (`app.recentlyClosed`; pass-1 fix, 2026-12-22): the second
tap on a dialog's button was not meant for the tile under it.
`#lob-day` (2026-12-26) opens 오늘의 드래프트 (its section at the end of this file); `tickLobby` draws it anew at 0 o'clock.
The lobby fills the screen from edge to edge, with no max width (the user's "옆에 까지 채우게", 2026-12-19).
Layout: the buttons sit where the user's reference screenshot has them (their second request of 2026-12-19, "버튼
배치 이거랑 똑같게"), with our own buttons and look.
- Top: left `#lob-league` (league badge, name, the 트로피 bar "n / next" → 경기장), `#lob-set` 설정 (hidden on a phone,
  where the header's 설정 is right above), `#tile-daily` 출석 (a badge when it can be claimed); right `#lob-scout` 오늘의
  스카우트 (from 700 px; → 상점) and `#lob-coins` (coins and + → 상점).
- Stage (`.lob-stage`, a 4-column, 4-row grid; the buttons are its direct children in this order): left
  `#tile-records` 기록실, `#tile-shop` 상점, `#tile-bestxi` 베스트 XI stacked, then `#tile-album` 도감 and `#tile-trade`
  거래소 side by side (거래소 lies on the hero's bottom left); centre the title and the poster art, which stands smaller at the hero's bottom right (half its height on a phone,
  64 % from 700 px; the user's "얼굴 사진 더 작게"), and `#lob-star` 대표
  선수 at the bottom right (→ 베스트 XI; on a phone the card alone); right `#tile-special` (the special stadium open now
  with its countdown, two rows tall), `#tile-tour` 토너먼트, `#tile-stadium` 경기장.
- Bottom: left `#tile-rewards` 보상 (wide; 출석, 미션, 업적 waiting) with `#tile-missions` 미션 beside it; centre
  `#lob-slots`, the 승리 팩 보관함 (§3.19): four slots, a held pack is `button.lob-slot#lob-slot-N[data-slot]` (its name
  and the time left, or "열기" with `.is-ready`; a ready one opens into a dialog `.lob-pk` with its three cards, a waiting
  one only says how long), a free one `.lob-slot.is-empty`; right `#lob-track`, the five leagues
  with the current one marked (→ 경기장), above the big `#btn-start` 플레이 (starts or continues a draft) and `#lob-sub`.
  On a phone these three stack in that order; from 900 px they share one row.
- Small links `#tile-codes`, `#tile-odds`, `#tile-status` (대회 현황, a dialog): they have no place in the reference.
- **Added 2026-12-20 (the user's "여기 가운데에 베스트 11뜨게 해"):** the 베스트 XI stands on its pitch in the middle of the
  hero: `#lob-xi.lob-xi` (a `components.pitchHTML` of `logic.bestXIView`, with links and 강화 stars; hidden before the
  first draft). Pressing it opens the 베스트 XI screen. `.lob-center` is a size container (`lobhero`) so the pitch is
  sized from the hero's own width and height; the title uses `vw` for that reason.
- **Sizes and places since 2026-12-23** (the user's "아 그냥 디자인은 기존 유지하고 수정본의 버튼크기나 이런거만 반영하게"; the
  widths named above and below are older than this and give way to it): the look, pictures and words stay, only sizes and
  places changed. Every size is a share of the 1920x1080 lobby (`--u`) with a smallest value, so 플레이 stands whole in the
  first screen of every window and nothing scrolls. Three arrangements, by media queries at the end of `lobby.css`: wide,
  a phone lying down (height under 520 px), upright (width under 900 px). On the two phone ones `#lob-more` 더 보기 opens
  `#lob-links` (a popover) with 쿠폰, 확률표, 대회 현황, 오늘의 스카우트 (`#lob-scout-m`) and the items (`#lob-inv-m`), and
  the 대표 선수 shows as a small card. The song `#bgm-now` and 랩 `#lab-fab` stand in the lobby's foot and cover nothing.
  The pictures of the menu buttons are shown whole (`wholeArt`).
- **Tidied 2026-12-26** (the look, pictures and names are as they were):
  - Upright, the field's lower rows are 거래소 | 순위표 and 친구 | 아레나 | 대표 선수, in thirds of the field (`--third`, never wider
    than the side buttons): nothing lies on another tile. Under 340 px width the 대표 선수 tile is left out (the pitch above it
    opens the same screen). On a phone lying down 거래소 stands over 친구 | 아레나 in the room left of the pitch (`--half`).
  - The packs (`#lob-slots`) are at least half in the first window. Upright and under 780 px height the league line
    `#lob-track` gives way (the league stands in the top bar), under 720 px the rows are lower, under 650 px 보상, 미션 and the
    four packs share one row and "LAB FOOTBALL CUP" is left out. 플레이 stays where it is.
  - A pack's time stands in two lines where its box is narrow (a phone lying down, the shared row).
  - `#tile-stadium` has no count and no badge of waiting teams: the 베스트 VII is the team that plays there.
  - Each item in the top bar (`#lob-inv .lob-chip`) has a `title`, "리롤 티켓 3장". Only the shield of a locked league is dimmed, its
    number is not. On a PC separate buttons stand at least 8 px apart.
  - The daily reward dialog has 받기 (`#daily-claim`) in its button row, right of 닫기; once taken, the focus is on 닫기.
  - Under 380 px width `#lob-online-off` is its amber light alone (the account's name needs the room).
- Not taken from the reference: gems, mail, friends, chest contents, its names and art. `#lob-enter` (출전하기) is gone. The old `#tile-cup`, `.lb-hero` and `.lb-tile` are gone.

**Shell additions 2026-12-20 (the user's requests):**
- **실시간 접속자 수** ("여기에 실시간 접속자 수도", the header): `#hdr-online` beside the brand, "● N명 접속 중"
  (`game/presence.js`). Only with the shared cloud (claude.ai): every open game writes `presence/<random browser id>`
  = `{ t }` once a minute while its tab is visible and counts the heartbeats of the last 150 s, itself always once;
  a viewer who may not write counts as others + 1; leaving removes the heartbeat, hour-old ones are swept. The id is
  random per browser, not the account id. Without the cloud (one-file build, github.io) the chip stays hidden.
- **Pictures on the menu buttons** ("이런식으로 다른 메인 메뉴 버튼도 텍스트랑이미지 공존하게", 2026-12-20): 기록실, 상점,
  베스트 XI, 도감, 거래소, 토너먼트 and 경기장 carry a picture over their words like the special stadium's banner
  (`.lob-btn.has-pic` > `.lob-pic` + `.lob-nm` + `.lob-meta`; `art.menuArtSVG(kind)` for records / shop / bestxi /
  album / trade / tour, `stadiumArtSVG('bowl')` for 경기장). The picture takes the height the words leave.
- **The top row** (2026-12-20). The user had the header bar removed ("이거 삭제" on `#hdr` and its 설정 button, "다른
  화면도 지우기"), then, the same day, reported the floating coins lying over a screen ("이렇게 겹침") and asked for the
  logo back ("전 처럼 이 전체화면 맨위에 로고 누르면 언제든지 어떤 메뉴에 잇든 메인화면으로 돌아가게 다시해줘"). So: in the
  lobby `claude-header.is-lobby { display: none }` (its own bar carries the coins, 설정 `#lob-set` and the visitor
  count `#lob-online`, painted by app.js's `showOnline`; the row was shown in the lobby too for a moment, "메인 화면에서도
  이거 위에 있게", and taken back at once, "아 그냥 메인화면에 그거는 하지마"); on every other screen `<claude-header>` is
  a slim row of its own (`--hdr-h: 44px` on every width, black, never over the screen under it): the logo `#btn-home`
  on the left goes to the lobby from anywhere, the wallet (`#hdr-coins`, the ticket chips) and what the platform adds
  on the right. The header's visitor count, 소리 and 설정 are not shown (소리 is in 설정).
- **The lobby's shape**: the lobby fills the view's whole width ("옆에 까지 채우게", 2026-12-19). A box of 1.41 to 1
  with black sides ("이정도 비율로", "나머지 가로는 검은 색으로", 2026-12-20) was built and taken back the same day
  ("그 전체화면 가로 비율 다시 수정 전으로"). `lobbyHTML` still wraps `.lob` in `.lob-fit`; the layout steps are
  container queries on it (`lobbox`), and it is as wide as the view.
- Draft: the four cards always stand in one row (the user's "이거 가로로 4개 나열되게", 2026-12-20; a two-by-two
  layout for tall panels, tried for "요 공간 활용해" on the draft's main area, was taken back the same day; which
  space that comment means is still open). 상점: the 오늘의 스카우트 row is at most 660 px wide ("이거 좀 작게").
- The lobby bar's free space carries the tickets (`#lob-inv`: 리롤 티켓, 행운 부적, MOM 티켓, 카드 선택권 with their
  counts; one button to the shop; from 900 px); 보상 and 미션 carry pictures too (`menuArtSVG('gift' | 'mission')`);
  the special stadium's picture takes the free height of its banner; the hero's big title is for screen readers only.
- 도감: the two explanation lines under the band are gone; 상점: 아이템 stands above 오늘의 스카우트 on every width;
  draft: the panel's parts spread over the column's height (the user's page comments of 2026-12-20).
- The 상점 button has no line under its name, and the special stadium's banner no longer names its twist
  (only "… 리그부터 열려요" while it is locked); the user's page comments of 2026-12-20.
- **The line under 플레이** (`#lob-sub`) no longer says the spin price; it shows only when the coins are short.
- **승리 팩 보관함's label** is for screen readers only (`.lob-slots-k.sr-only`; the user's "이거 삭제" on that line,
  2026-12-20). The four slots stay.
- **Select lists** ("요거 밑에 선택하는 항목 박스 재디자인"): every `<select>` opens the game's own list
  (`game/select-menu.js`, `#sel-menu.sel-menu[role=listbox]` with `.sel-opt[role=option]` rows of 44 px, the chosen
  one green with a check) instead of the browser's, on a mouse press or Enter / Space / arrows; choosing fires the
  select's `input` and `change`. Finger-only devices keep their own picker.

### 4.7 `draft.js` + `draft.css` (draft agent; prefix classes `dr-`)
**Changed 2026-12-20 (the user's requests; where the text below differs, this paragraph holds).**
- One press places a card: "DF 가 3자리 남앗으면 가각 자리를 선택해서 넣는데 그냥 자동으로 넣게 해 누르면", "다른 포지션도
  마찬가지". `onCard` no longer selects a card with several open slots: it places it at once in the best one - the
  highest team rating, then the highest chemistry, then the first open slot (`pickImpact(save, id).best`). The
  "놓을 자리를 고르세요" bar and the glowing slots are not shown any more (their code is still there, unused). The hint
  reads "카드를 누르면 가장 좋은 자리에 바로 들어가요."
- An offered card that is not in the 도감 yet wears a NEW tab (`.dr-newtag`, once the card is face up;
  `.dr-cs.is-fresh`): "여기서도 새로운 카든엔 NEW표시 뜨게". It stands on the middle of the card's upper edge (`.dr-tabs`; until
  2026-12-26 on the right corner, where it hid the position), beside "스타!" / "레전드!" where the card has one.

**Changed 2026-12-26 (the four screens made easier; nothing of the look, the rules or the prices; where the text below
differs, this paragraph holds).**
- 리롤 comes up where 스핀 was pressed: it takes a finger or the mouse only after they have rested for 0.7 s
  (`REROLL_REST_MS`, `ui.js calmHands` still; `[data-calm]` until then), each time it comes up, the one with a ticket too.
  Before, tapping while the reel turned used the free reroll and then a ticket. The key R is as before.
  Where the page has moved up for the cards (a low window) a card lies where 스핀 was: it asks for the same rest (`resting`),
  or the finger that taps while waiting would pick it unseen. Keys are not held up by this.
- The four cards and the 평균 / 케미 under them stand in the window as they turn over. An upright phone gives them the
  room (the pitch is lower, never under 246 px wide); a lower window moves up once a spin, just so far, above the song's
  tag and 랩 (`showCards`, `bringUp`; at once under reduced motion). The smallest phones begin where 스핀 can be pressed.
- A press on an empty place or a closed card (or 1-4) before the spin says "스핀을 누르면 카드가 나와요" in the hint's place;
  where that place is out of the window, as a toast (`flashHint`, also for its other lines).
- 확률표, 로비로 and 드래프트 포기 stand in one row on every width (the narrowest and the larger letters without pictures).
  포기 stays filled red.
- The result always opens at its top. On a phone, upright or on its side, 이 팀으로 경기장 출전 stands right under the 평점
  (`#dr-go`, `placeGo`), and at 390 x 844 the pitch is so low that the
  보너스 페널티킥 ends above the song's tag; in two columns it is in the row that stays below, as before. The 보너스 페널티킥 stands above
  코인 보상, so that row no longer cuts it; then 드래프트 대회 and 새로 모은 카드. 로비로 is not under the 랩 button.
- A phone on its side: the penalty's three directions stand beside the goal, in sight without scrolling; the tutorial's card
  stands over the pitch, not on 스핀.
- 드래프트 대회: "★+1 · 값" is an outlined button (it was black on black and read as text).
- 드래프트 대회 in its play-offs, left or reloaded: 플레이 opens the draft screen, where its next match waits (`league.js draftCupWaits`, 2026-12-28). Only the
  picker came up before, so the way back cost a whole draft and its 티켓. In the 예선, which wants a new draft for every match, the picker comes as always.

```js
export const draftView = { id: 'draft', render(root, params, app), leave(app) }
export function openFormationPicker(app)   // modal with the 4 formations (FORMATION_IDS order, `#dr-f-321` …): each a
                                           // compact empty pitch, its name and line-up ("FW 1 · MF 2 · DF 3"); 3-2-1 always
                                           // tagged "추천", the last one used (a draft given up counts) "지난번" and
                                           // pre-selected, both on 3-2-1 = "추천 · 지난번" (pass-1 fix, 2026-12-22);
                                           // one row of 4 when there is
                                           // room (≥ 600 px), 2 × 2 on phones; on choose → logic.startDraft,
                                           // save.settings.formation, commit, app.go('draft'). Under the options the
                                           // spin price, said once: `.dr-fpick-cost` "스핀 1번에 10코인 · 한 판 70코인
                                           // (코인이 모자라면 무료)" (SPIN_COST and 7 × SPIN_COST)
```
- No `current` and no `lastResult` → open the formation picker (or go to the lobby).
- Drafting: strip with the formation name, round "3 / 7", live "평균 81 · 케미 42 (+1)"; the
  pitch (`pitchHTML`, interactive, with links) as the picture; the panel: the reel machine in
  the poster's "다음 경기" style (a paper band with a slanted black label; two windows: emblem +
  lab name, and edition + result text) → `#dr-spin` (primary, big) with the price of the next spin
  (`logic.spinCost`, §3.6): "스핀 · [coin] 10" (`.dr-spin-t` + `.dr-cost`; screen readers "스핀 10코인"),
  or "무료 스핀" (`.is-free`) when the player has fewer coins than SPIN_COST, with the line `p#dr-free`
  "코인이 10 미만이라 이번 스핀은 무료예요" under the buttons (the button's `aria-describedby`; shown
  only while the spin button is idle, so the cards never move during a spin or a fly); "스핀 중" while
  the reel turns. The header coins drop by the price the moment the spin starts (`app.commit` after
  `logic.spin`). While cards show: `#dr-reroll` ("리롤 · 무료 1" / "리롤 · 티켓 3", disabled when none;
  no coin price - rerolls are free of coins); `#dr-mom` "MOM 스핀 (n)" when `inv.mom > 0` and no roll
  is showing, with the same price on a second line (`.dr-mom-c`: "[coin] 10" or "무료"), and while no MOM card fits an
  open slot (`db.momCardIds` x `openSlotsFor`, e.g. only MF / GK left) it is `aria-disabled` and dimmed, its second line
  reads "MOM 카드 자리 없음", and a press only says why (toast "MOM 카드(FW·DF) 자리가 없어요 · 티켓은 그대로"): the ticket
  stays (pass-1 fix, 2026-12-22); `#dr-fast`
  (no 빠른 공개 switch since 2026-12-20); `[data-act="odds"]` 확률표; `[data-act="home"]` 로비로 (keeps progress);
  `#dr-abandon` 드래프트 포기 (confirm). All ids and `data-act` values are as before.
- Spin: reel strips scroll by transform ~1.1 s (fast 0.25 s, reduced motion 0) with tick
  sounds, land on the result, then 4 cards appear face-down and flip in sequence (140 ms stagger;
  fast or reduced = shown at once). A card with no fitting open slot: state 'disabled' + badge
  '자리 없음', not clickable. A MOM card reveal gets a short extra flourish (not under reduced motion).
  Rarity flourish (pillar P3): a 스타 / 레전드 card wears "스타!" / "레전드!" (`.dr-tier`, inside its card
  button, on the top edge) and, as it turns, a ring burst with sparks (`.dr-burst`, ~1.5 s; a 레전드
  also trembles face down a moment first and plays the fanfare, once per pack); under reduced motion
  or 빠른 공개 only the static label (and the sound) - nothing bursts.
- Pick-impact preview (pillar P2): under every card that has an open slot, two chips (`.dr-imp`):
  "평균" (the rounded team average if placed in its best slot: absolute on the first pick, else the
  change) and "케미" (the chemistry change), signed "+1" / "−2" / "±0"; the best slot = highest team
  rating, then highest chemistry, then the first in `openSlotsFor` order; all from
  `logic.teamStats`. On the last pick the card itself wears "평점 N" (the final team rating, a green
  band, `.dr-cs.is-final`). A selected card's highlighted slots are labelled with their own
  chemistry change (`.dr-sgain`).
- Picking: click a card → one candidate slot → place; several → card 'selected', candidate
  slots highlighted, hint "놓을 자리를 고르세요"; click a highlighted slot to place; click the
  card again or Esc to cancel. Place: `app.fly(card, slot)`, sfx 'place', re-render the pitch,
  links update. The "케미 +N" that floats up from the slot is the change of `teamStats().chem`, the number on the card's
  chip (pass-1 fix, 2026-12-22). Keys: 1–4 select a card, S spin, R reroll, Esc cancel (listener removed in leave).
  A placed card that was new to the 도감 (`current.freshIds`) wears a small paper "NEW" tab on its
  slot (`.dr-fresh`, static); clicking a filled slot opens that card's 도감 detail.
- After the 7th pick → `finishDraft` → commit → result state: big rating (count-up from avg),
  the 베스트 XI notice when the team became it (`#dr-bx`, §3.12b, with `#dr-bestxi` "베스트 XI 보기" →
  `app.go('bestxi')`), rows 평균 OVR / 케미 (+bonus) / coin breakdown `.dr-ledger` (기본, 평점 보너스,
  케미 보너스, 새 카드 n장, 최고 기록 보너스, 페널티킥 보너스 after a goal) / total `.is-total` (its
  `.coin-n` = reward + a penalty goal). With `result.spinSpent > 0` (§3.8) the list gets `.has-cost`
  and reads like a receipt: "보상 합계 [coin] 236", "스핀 비용 −70" (`li.is-cost`), "이번 판 [coin] +166"
  (`li.is-net`: 보상 합계 − spinSpent, "−" when negative); with no spin cost (0 or a result saved before
  spins cost coins) the total row is the plain "합계" and there are no cost rows. From 600 px, where the
  panel scrolls under its sticky result buttons, the `.has-cost` receipt is set tighter, and every receipt in a
  window up to 800 px high, so its total stands above those buttons at 1366×768. The penalty box's
  "성공하면 +N" stays `total − coins.record`; "새 최고 기록!" banner + light confetti in green/paper
  (transform only, none under reduced motion); "새로 모은 카드 n장" as xs cards ("이번에는 새 카드가
  없어요. 고른 카드는 모두 도감에 한 장씩 더 쌓였어요." when none); buttons `#dr-penalty` "보너스
  페널티킥" (until used), (`#dr-share` "결과 복사" was taken out on the user's "이거 빼", 2026-12-20; `logic.shareText` stays), `#dr-cup`
  "이 팀으로 9경기 시뮬레이션" (`app.go('cup', { mode: 'dream', at: result.at })`), `#dr-again`
  "다시 드래프트" (formation picker), `[data-act="home"]` "로비로". Leaving the result state calls
  `logic.clearResult`.
- `#dr-abandon` confirm: "지금까지 고른 카드는 도감에 그대로 남지만, 이 팀은 기록되지 않고 코인 보상도
  받지 않아요. 스핀에 쓴 코인과 이미 쓴 행운 부적·티켓은 돌아오지 않아요." (포기하기 / 계속하기).
- 보너스 페널티킥, the rule since the user's "이거 실패하면 보상 0.5배되게" (2026-12-21): a goal doubles the draft's
  coins as before (bonus = total − coins.record); a kick that is saved or goes wide halves them: `loss` = half of
  that same sum, rounded down, taken back out of the wallet (never more than it holds; `stats.coinsEarned` stays).
  `result.penalty = { aim, dive, goal, miss, bonus, loss }` (older results migrate to `loss: 0`). Not kicking
  (나중에) changes nothing. The box and the dialog say both sums ("성공하면 +112 · 실패하면 −56"), the ledger
  shows "페널티킥 실패 −56" and the total after it.
- 팁 in the draft (the user's "여기 밑에 빈공간에 여러 TIP도 바뀌면서 나오게", 2026-12-21): under the in-draft
  panel's button row a box `#dr-tip` (a button: TIP, the hint `#dr-tip-t`, "3 / 16") shows one of
  `draft.js DRAFT_TIPS` at a time, starting at a random one, the next every `DRAFT_TIP_MS` (4 s: 7 s at first, 3 s at the user's
  "7초보다 훨씬 짧게", 4 s at "TIP 시간 조금만 더 길게") and at a press. It stands out (the user's "더 잘보이게"): a green frame and
  tint, 17 px bold words, a bar under them that runs out as the next tip comes. Its accessible name is the tip itself
  ("팁: …, 누르면 다음 팁"; pass-1 fix, 2026-12-22).
  Every tip states something the game really does; change a tip when its rule changes.
- Penalty (`app.dialog` with `goalSceneSVG`): "골을 넣으면 이번 드래프트 코인이 2배, 실패하면 절반!"; buttons
  `#pk-0 #pk-1 #pk-2` 왼쪽 / 가운데 / 오른쪽 → `logic.penalty` → ball and keeper move (~0.9 s) →
  "골!" / "막혔어요" / "빗나갔어요" + coins; sfx; "확인". When the dialog closes, the focus goes to `#dr-penalty` while the
  kick is still open, else to `#dr-stadium`; the view moves only when that button is out of sight. From 600 x 650 px the
  keyboard's focus stays clear of the sticky result buttons (`.dr-res` scroll-padding; both: pass-1 fix, 2026-12-22).

### 4.8 `meta.js` + `meta.css` (meta agent; prefix classes `mt-`)
```js
export const albumView    = { id: 'album',    render, leave }   // leave clears save.newIds + commit
export const shopView     = { id: 'shop',     render }
export const recordsView  = { id: 'records',  render }
export const missionsView = { id: 'missions', render }
export const bestxiView   = { id: 'bestxi',   render }                // §3.12b
export const modals = { daily(app), codes(app), odds(app, mode = 'base'), packOdds(app, grade = 1), card(app, cardId) }
```
- 도감 ids: `#alb-lab #alb-edition #alb-pos #alb-tier #alb-q #alb-owned #alb-enh #alb-sort #alb-prev #alb-next`; under
  1040 px the switches 보유만 / 강화만 and 초기화 have a row of their own (pass-1 fix, 2026-12-22);
  the band `#mt-alb-band` (수집 n/84, 카드 총 m장); the grid `#mt-alb-grid` of `.mt-alb-cell`s, each the
  card plus its caption `p.mt-alb-own` (aria-hidden): "보유 N장" (`.is-multi` for 2+) or "미보유"
  (`.is-none`); an owned card's aria-label ends ", 도감에 N장" (§3.12). `.mt-copies` "×N" (2+ copies)
  stays on the card detail (big card, other editions) and the pack / scout reveal; never in the grid.
- 선수 강화 (§3.12c): cards with stars get `enh` (cardHTML / pitchHTML) in the 도감 grid, the card detail (its
  big card always, with the empty slots), the edition cards, the 베스트 XI pitch and lineup ("★n" after the
  OVR), and the swap dialog (thumb + `.mt-swap-st` next to the name; aria-label "OVR x (강화 n단계, 기본 y)").
  The card detail's panel `section.mt-enh` (`#mt-enh-h` "선수 강화", `#enh-go` `[data-act="enhance"]`,
  `#enh-why`) calls `logic.enhance(app.save, id, Math.random, app.now())`, then `app.commit()` and redraws the
  detail; `.mt-cd-copies` stays "N장". The swap dialog's `.mt-swap-enh[data-bx-enh="<cardId>"]` "강화" opens
  `modals.card` for the card in that slot, then the band redraws.
- Shop: the 카드 팩 section first (5 pack tiles, `[data-buy="pack1"]` … `[data-buy="pack5"]`, each with
  `[data-odds-pack="<grade>"]` 확률), then the items grid (reroll1, reroll5, charm, mom: icon, name, desc,
  price button `[data-buy="<id>"]`, disabled with "코인 부족" when unaffordable) and 오늘의 스카우트 (3
  cards, `[data-feat="<cardId>"]`, "도감 ×N" / "새 카드", confirm before buying, "영입 완료" + "오늘
  데려옴" once bought today); the pack / scout result modal reveals the cards (flip) with NEW or ×N
  (§3.11; no refunds); 스타 / 레전드 cards get the rarity flourish of §3.11 (`.mt-reveal-burst` label,
  `.mt-reveal-ring` bursts, fanfare once).
- 베스트 XI band (`.mt-bx`, in 기록실 and on the 베스트 XI screen): players are `[data-slot]` buttons
  (swap dialog, `[data-bx-pick="<cardId>"]`), `.mt-bx-goal` "다음 목표" / "모든 목표 달성",
  `[data-act="bx-claim"]` 달성 보상 받기, `.mt-cup-go[data-cup="-1"]` 베스트 XI로 9경기, `#bx-copy` 베스트
  XI 복사 (§3.12b). The 베스트 XI screen adds the `.mt-bxc` 도감 카드 section.
  DEC-0014 (§3.12b): the top row `.mt-bx-top` with the 칭호 badge `.title-badge.mt-bx-title`; the 평균/케미 line
  `.mt-bx-line` with `#bx-form` `[data-act="bx-form"]` 포메이션 바꾸기; the goal ladder `ol.mt-bxl` > `li.mt-bxl-i`
  `.is-got|is-ready|is-next|is-locked` (`.mt-bxl-t` 평점 N, `.mt-bxl-r` the reward, `.mt-sr` the spoken line, laid out
  by the goal box's own width: container queries); the claim button's rewards `.mt-bx-claim-r`; reward chips `.mt-rw
  .is-coin|is-mom|is-pick|is-title`. The formation dialog `.mt-bxf`: options `#bxf-<id>[data-bxf="<id>"]` (aria-pressed;
  `.is-cur` the current one, `.is-no` one the 도감 cannot fill), the preview `#bxf-prev` (`.mt-bxf-pitch` pitch,
  `.mt-bxf-h`, `.mt-bxf-rate` with `.mt-bxf-to`, `.mt-bxf-in` the cards coming in; a refusal `.mt-bxf-prev.is-no` with
  `#bxf-why`), actions `#bxf-cancel` / `#bxf-go`.
- 카드 선택권 in the card detail (§3.12d): `section.mt-pick` with `#pick-go` `[data-act="use-pick"]` and `.mt-pick-note`;
  a card that just came in wears NEW and `.mt-cd-new` "새 카드 · 도감에 들어갔어요". It calls `logic.usePick` after an
  `app.confirm`, then `app.commit()` and redraws the detail. (DEC-0014's 사본 교환 panel `.mt-xch` is gone, 2026-12-19.)
- 거래소에 팔기 in an owned card's detail (§3.12d, the user's decision of 2026-12-19): `section.mt-sell` (`#mt-sell-h`)
  from `logic.tradeSellInfo` - `.mt-sell-item.is-enh` (the 강화 카드: `.mt-sell-st` star row with "+k", `.mt-sell-n`,
  `.mt-sell-note`, `#sell-enh-go`) when the card has stars, `.mt-sell-item.is-plain` (`#sell-plain-go`), each button
  `[data-act="sell-market"][data-enh]` disabled with `#sell-enh-why` / `#sell-plain-why` when refused, and `.mt-sell-line`;
  none for an unowned card. A click re-checks the item, closes the detail, then `app.go('trade', { sell: { card, enh } })`
  (enh = the 강화 카드's level, 0 for a 일반 사본): the contract with trade.js (§3.20).
- Shop: the MOM 티켓 row's `.mt-item-odds[data-odds-mode="mom"]` "MOM 티켓 확률 보기" (opens `modals.odds(app, 'mom')`,
  44 px). 미션: rows with item rewards `.mt-mis.has-items` (the rewards stack under the row below 560 px), the 칭호 badge
  `.title-badge.mt-mis-title` in the 업적 line.
- 기록실 ends with `.mt-play-sec` 플레이 데이터 PLAYTEST: `.mt-play-row` × 6 (H1, H3-H7, §3.13b) and
  `#play-copy` 플레이 데이터 복사.
- Records, missions (`[data-claim-m="<id>"]`, `[data-claim-a="<id>"]`), daily (7-day strip,
  `#daily-claim`), codes (`#code-input`, `#code-go`), odds (segmented 기본 / 행운 부적 / MOM 티켓).
- Each view has a `.view-head` with a back button to the lobby and the poster-style English
  label (도감 COLLECTION, 상점 SHOP, 기록실 RECORDS, 미션 MISSIONS).
- Records: `.mt-hist-cup[data-cup="<at>"]` "9경기" on each recent draft row (on the best team too when
  there is no 베스트 XI) and the band's `[data-cup="-1"]` → `app.go('cup', { mode: 'dream', at })`; a row
  whose history entry has `cup` shows its place ("우승", "2위" …).

### 4.9 `sim.js` (cup agent; no DOM; imports data.js and logic.js — never the other way round)
```js
// save-level functions (mutate the save; the UI then calls app.commit())
export function finishedTeams(save)                     // [{ key, label, at, formation, ids, rating, inHistory, cup, bestXI }]: the latest result
                                                        // first, then best, then the 베스트 XI, then history (deduped by `at`). The 베스트 XI entry
                                                        // (only when bestXIView gives 7 known cards): { key:'bestxi', label:'베스트 XI · 평점 N', at:-1,
                                                        // formation, ids (current lineup incl. swaps), rating (bestXIView now: with its 강화 stars, may
                                                        // pass 99), inHistory:false, cup:null, bestXI:true }; drafted teams have bestXI:false; at -1 is
                                                        // never a drafted team
export function cupOfficial(save, at, replaced, rng)    // { cup, coins, stored } | null: first call for a history entry → new seed, simulate, store entry.cup (and on best if same `at`), pay CUP_PRIZES, stats.cups/cupWins; later calls replay the stored cup (coins 0, stored true); null if `at` is not in history, and for any at < 0 (the 베스트 XI)
export function cupPractice(save, { mode, at = null, replaced = null }, rng)   // { cup }: new seed, nothing stored, no coins; at -1 = the 베스트 XI (its own chemBonus
                                                        // and its 강화 stars: boosts = logic.enhBonus per slot)
export function cupShareText(cup, info = { kind: 'official'|'replay'|'practice', bestXI, record })   // 결과 복사: 5 plain lines (§3.19), '' for anything that is not a CupResult
// pure engine
export const CUP_GROUP      // [{ no:'01', teams:['KH','KL'] }, { no:'02', teams:['PP','SY'] }, ... '06'] (§3.19)
export const CUP_KO         // ['3·4위전', '2·3위전', '결승전']
export const CUP_PRIZES     // { 1: 250, 2: 150, 3: 100, 4: 60 }
export const CUP_MODES      // [{ id:'rest', name:'남은 경기 예측' }, { id:'all', name:'9경기 새로' }, { id:'dream', name:'드림팀 출전' }]
export function labTeam(labCode, db)                       // Team (§3.19), 기본 card OVRs
export function dreamTeam(cardIds, db, { chemBonus = 0, boosts = null } = {})   // Team with code 'DT': min(99, OVR + chemBonus) + boosts[i]
                                                           // (the 베스트 XI's star bonus per slot; junk → 0; none = as before)
export function strength(team)                             // { atk, def }
export function defaultReplaced(cardIds, db)               // lab code
export function simulateCup({ mode, dream = null, replaced = null, seed }, db)
// CupResult = { mode, replaced, seed,
//   teams: { [code]: Team },                     // the 4 teams taking part
//   matches: [{ no:'01'..'06'|'34'|'23'|'F', stage:'group'|'ko', label:'01'|…|'3·4위전'|'2·3위전'|'결승전',
//               teams:[a,b], goals:{[a]:n,[b]:n}, pk:null|{[a]:n,[b]:n}, winner:code|null,
//               scorers:[{ team, id, name, minute }], mom:{ team, id, name }|null, real:boolean }],   // 9, in play order
//   table: [{ code, rank, played, w, d, l, gf, ga, gd, pts }],   // after the 6 group matches
//   places: [c1, c2, c3, c4], champion: c1,
//   scorers: [{ id, name, team, goals }],        // goals desc, then name; real matches add none
//   dreamPlace: 1..4 | null }
```
`dream` is the 7 card ids (with `chemBonus` from the caller), required in mode `dream`; `replaced`
is required in mode `dream` and ignored otherwise. Throw on invalid input (logic validates first).
`simulateCup` also takes `boosts` (top level, or `dream: { ids, chemBonus, boosts }`): the 베스트 XI's star
bonus per slot (§3.12c, §3.19), passed to dreamTeam; only cupPractice at -1 passes them.

### 4.10 `league-data.js` + `league.js` (rules, no DOM) and `stadium.js` + `stadium.css` (the screen; classes `st-`)
`league-data.js` imports nothing (logic.js imports it for the save schema). `league.js` imports data.js, logic.js,
sim.js and league-data.js. sim.js gained two helpers for it: `squadTeam(squadId, db, { shift })` and
`simulateMatch(home, away, seed, { ko })`.
```js
// league.js (every function takes app.save; the ones that play mutate it - the screen then stores and commits)
export function leagueInfo(save)            // { lv, name, trophies, next, toNext, share, line, shield, peak, ... } for the header and the lobby
export function relegationLine(lv)          // 트로피 under which a loss relegates from league lv (0 at league 1)
export function finishedTeams(save)         // drafted teams, newest first: { at, formation, ids, rating, used }
export function openTeam(save)              // the newest team that has not played yet, or null
export function openTeamCount(save)
export function teamPower(save, formation, ids, twist = '')   // the strength the engine uses (with 강화 stars and the twist)
export function stadiumList(save)           // the nine stadiums with { open, why } for this save
export function lossAt(save, id, half = false)   // what a loss at a stadium / special would take now: { trophies, down: the league it drops to | null } (pass-1 fix, 2026-12-22)
export function specialNow(save, now)       // the special stadium open now: { def, open, why, endsAt, left }
export function currentSpecial(now)         // its definition only
export function countdownText(ms)           // the two largest units of 일/시간/분/초: "1일 6시간", "6시간 10분", "9분 30초", "45초"; a zero second unit is left out (the user's rule of 2026-12-20). The lobby and the stadium tick once a second (the stadium: the special's card and its tab, whichever tab is open; it draws again when the next special opens; pass-1 fix, 2026-12-22)
export function playStadium(save, at, id, rng = Math.random, now)   // { ok:false, why } or { ok:true, ...the whole result }
export function cupList(save, now)          // the six cups with offers, lock, refresh price
export function cupOffers(cupId, n = 0)     // the three prizes of set n, each with `mile` (the run's 트로피 total after that round) and `gain` (what winning it adds: the number on the row; pass-1 fix, 2026-12-22)
export function refreshCup(save, cupId, now)
export function startCup(save, at, cupId, rng = Math.random, now)   // pays the fee, stores league.run
export function playCupRound(save, rng = Math.random, now)          // one knockout round of league.run
export function startHandMatch(save, at, id = null, rng, now)       // 직접 하는 경기: kick-off at a stadium / special, or (id null) of the run's next round; handMatch() or a refusal
export function handMatch(save)             // the hand-played match that waits (league.lm), for the screens, or null
export function handPlace(save, { clock, et, pens, goals })         // notes where it stands
export function handKept(save)  /  handBack(save, kept)             // held by the screen that plays; true = that match waits in the save (put back when an older version dropped it)
export function resumeHandMatch(save)       // 이어서 하기, once
export function finishHandMatch(save, live, now)                    // books it with { gf, ga, pk, scorers, mom }, once; playStadium's / playCupRound's result with hand: true
export function forfeitHandMatch(save, now) // 0:3
export function handFriendly(save, at, friend)  /  finishHandFriendly(save, at, friend, live)   // 친선 경기 and 한 판: no reward; what is kept is away-data.js
export const AWAY_GAP = 0.5                 // so much of the difference between the cards counts there, and only there
export function handEdge(mine, opp, ko, part = 1)   // [mine, theirs]: points above the cards
export function cupRun(save)                // the run in progress, or null
export function xiTeam(xi)                  // a profile's 베스트 XI { formation, ids, stars } as { team, power }, or null
export function playFriendly(save, at, friend, rng = Math.random)   // 친선 경기: friend = { uid, name, xi }; changes nothing in the save; result kind 'f', friendly: true
export function onlineSeats(pool, myPower, rng = Math.random)       // the seven seats of a new 온라인 토너먼트 from other accounts' profiles (+ lab squads)
export function onlineOffer(save, half = false)                     // { fee, canPay, prizes: [{ coins, trophies }] }
export function startOnline(save, at, pool, rng = Math.random, now) // pays the fee, stores league.on: { ok, run, players }
export function onlineRun(save)             // the 온라인 토너먼트 in progress (seats, bracket, path, next, prizes), or null; ONLINE_ME = -1 marks the player in the bracket
export function playOnlineRound(save, rng = Math.random, now)       // one knockout round of league.on: result with online: true, round, won, coins, trophies, done, champion
export function addWinPack(save, grade, now) // { got, grade, name, wait } | { got:false, full:true, grade, name } (playStadium calls it on a win; result.pack)
export function packSlots(save, now)        // PACK_SLOTS entries: { i, grade, name, openAt, ready, msLeft, left } | null
export function openWinPack(save, i, rng = Math.random, now) // { ok:false, reason } | { ok:true, grade, name, pack:[{ id, isNew, copies }] }
export function packWaitText(grade)
export function leagueSummary(save)         // the numbers for 기록실
export function matchShareText(res)         // the 결과 복사 text

// stadium.js
export const stadiumView = { id: 'stadium', render(root, params, app), place(), leave(app) }   // place(): the open tab and the chosen team as params, for app.js redraw (pass-1 fix, 2026-12-22)
// params: { tab?: 'stadium'|'special'|'cup'|'online'|'friendly', at?: <team's at> }
```
The screen: `.view-head` "경기장 리그" / "LEAGUE"; `.st-top` = the league header and the team bar, side by side from 600 px,
under each other on a phone (the team in one line there: name, 경기력, today's matches). The 베스트 VII plays; the select
`#st-team-sel` is hidden since 2026-12-26 and only the draft's own "이 팀으로 경기장 출전" brings a drafted team; `#st-draft`
when no team waits. Tabs 경기장 / 스페셜 / 토너먼트 / 연구실 대회 / 온라인 대전 (`#st-tab-<id>`; two rows, 3 + 2, under 480 px).
The list (2026-12-26, "four screens made easier"): `listOrder` puts the open stadiums first, from the player's own league
down, those that can be paid before those that can not, and the locked ones behind them, the next league first
(`.st-list-low`: low cards, picture beside name, reason, 상금, 입장료, 추천 오버롤). The 입장료 of an open one stands on its
button only, and as a line where it is free. Without a team `.st-noteam` over a dead button says why and leads to the draft.
The special is one card in two columns from 600 px. `backToList`: 경기장 목록 after a match brings the list back to where it
stood, the played card in the window and focused (not its button: a held Enter must not open the next match); at the top
after a promotion or relegation, and while a tournament is under way. For the first 0.4 s (`LIST_REST_MS`, `ui.js calmHands`) a finger,
the mouse or Enter does nothing there, nor on the other screens this button leads back to (친구, 드래프트, 오늘의 드래프트): the second half of a
double press on 경기장 목록 changed a level or opened the question of a match (2026-12-27). 로비로 under a result rests the same way: 플레이
of the lobby comes up in its place. So does the next round opened from a result: 결과 바로 보기 comes up under the button that started it. The same rest stands on a result that 건너뛰기 or the end
of the film has just shown (`finishReveal`): the second press neither leaves it unseen nor takes a kick. `seeResult`: a result is scrolled so that its first
button is in the window, clear of the song's name and the 랩 button; where 로비로 reaches into the 랩 button's corner (320 px wide) it is
clear of it too, if the result still fits (2026-12-27; `seeResult` measures from `.st-res`, which slides in). A note longer than its box (`.is-note`) wraps. Also:
cards with `[data-act="play"][data-id]`; the online tab's `#st-on-go` (`data-act="online"`), its bracket
(`.st-br`, `.st-br-tie`) and `#st-on-next` (`data-act="oround"`); the friendly tab's `#st-fr-list` rows
(`.st-fr-row[data-id]`, `[data-act="friendly"]`), `#st-fr-reload`, `#st-fr-add` (`data-act="friends"`); cups with `[data-act="refresh"]`
and `[data-act="cup"]`; a running cup's `#st-cup-next` (`data-act="round"`). A cup's three rewards
(`ol.st-offers`) stand side by side, each a picture with its count on the corner and its words under it (the user's
"요거 각 보상 이미지로", 2026-12-20): the card itself (`miniCardHTML`), a pack picture in its grade's colours
(`art.packArtSVG(grade)`: 40 x 54, crimped edges, the "///" mark, one dot per grade, no text), or the item's icon
(`offerPicHTML`). The lobby's 승리 팩 slots show a held pack with the same picture over its name and time (the user's
"이것도 이미지에 보이게" on a slot, 2026-12-20, read as "show the pack as a picture"); the slots are a little taller
("이거 세로로 조금만 늘려", then "이거 세로로 더 늘려": 84 px, 120 px from 900 px). Paying always goes through
`app.confirm`, a paid 갱신 too; a press within `REFRESH_GAP` 0.5 s of a 갱신 is taken for a double click's second and
dropped (pass-1 fix, 2026-12-22).
A match is settled in the save and stored with `app.store.save(app.save)` BEFORE it is shown, so closing or reloading
cannot undo a loss; the header coins and the toasts wait for the reveal's end (`app.commit()` there, on `#st-skip`, and
in `leave`). After the result: `#st-again` 새 드래프트 (`#st-copy` 결과 복사 was taken out with the draft's, 2026-12-20), `#st-list` 경기장 목록. Every timer ends in
`leave`. Reduced motion or 빠른 진행 shows the result at once.

### 4.11 `trade-net.js` (the protocol) + `trade.js` / `trade.css` (the 거래소 screen; prefix classes `trd-`)
`trade-net.js` has no DOM and no imports; its header comment is the full model. Everything is injected:
```js
export function createTradeNet({ db, uid, now, mono, bank, ledger, commit, timeoutMs, tabId, rng, isCard, canWrite, solo, sleep })
//   solo: true where this browser's save is the account's only one (the Firebase copy; trade.js passes window.claude.firebase === true;
//   pass-1 fix, 2026-12-22)
// -> frozen net; every method resolves and never throws: failures are { ok:false, reason (Korean, show as is), status?, pending?, code? }
//   items (one side; the same form in documents, the journal, events, escrow and results) = { card: cardId|null, coins: 0..COIN_CAP },
//   or { card, coins, enh: 1..ENH_CAP } when the card goes WITH its 강화 stars (no enh = a plain copy); keys in that order, enh only
//   when > 0. The protocol never interprets enh: it hands the items to bank.has / take / give exactly as they were escrowed
//   net.reconcile(save)             -> { ok, events, pending }   finish journal steps left by a crash / lost answer (run first)
//   net.settle(save)                -> { ok, events, pending }   reconcile + the seller's side: taken -> paid once, open past its
//                                                                 time -> refunded once, finished elsewhere -> journal closed, pruning
//   net.postOffer(save, give, want) -> { ok, offer } | { ok:false, reason, pending? }   any valid offer (trade.js posts listings only)
//   net.acceptOffer(save, offerId)  -> { ok, offer, got, paid } | { ok:false, reason, pending? }
//   net.cancelOffer(save, offerId)  -> { ok, refunded, offer } | { ok:false, reason, pending? }
//   net.listOpen() / net.listMine() -> { ok, offers, fromCache }  validated offers (open + unexpired by the store's clock / mine)
//   net.watch(onChange)             -> unsubscribe; onChange({ open, mine, fromCache, stale?, error? }) (one market subscription)
//   net.status()                    -> 'online' | 'offline' | 'readonly' | 'unavailable'
//   net.escrow(save) -> [{ offerId, role, state, items, mine }];  net.pendingCount(save) -> journal steps still undecided
//   events: { type: 'sold'|'bought'|'refund'|'buyRefund'|'closed', offerId, role, items, give, want, reason } ('refund' may have the
//   reason 'tampered': solo, §3.20)
//   documents: `v: 2` when an item carries stars, else `v: 1` (readable by builds from before stars, which skip v 2); both are read.
//   bank.take / bank.give may return undo(): when a step's commit fails it runs to put the save back exactly (else the inverse
//   move); a move whose undo throws keeps its journal entry
export function emptyLedger(); export function normalizeLedger(raw)   // the save's journal (logic.js newSave / migrate)
export function validOffer(id, raw, isCard); export function normItems(raw, isCard)   // untrusted documents -> frozen offer | null; items -> canonical | null
export function escrowOf(entry)                                       // the items a journal entry holds out of the save now (sell posting / open /
                                                                      // cancelling: give; buy claiming: want), else null
export const isCardId, isUid, isOfferId, isActiveEntry, REASONS, STATUSES
export const MAX_OPEN = 5, OFFER_TTL_MS = 3 days, COIN_CAP = 99999, ENH_CAP = 5, PRUNE_MS = 7 days, LEASE_MS = 20000,
             TIMEOUT_MS = 6000, LIST_LIMIT = 200, LEDGER_MAX = 200, LEDGER_KEEP_MS = 30 days, MARKET = 'market'
```
Wiring rules (trade.js does exactly this): `bank: logic.tradeBank`, `isCard: logic.tradeBank.isCard`, `ledger:
logic.tradeLedger`, `db` / `uid` / `canWrite` from `store.cloud()` (`canWrite:false` when `user.can('data.write')` is
false), `tabId: store.tradeLock.tabId`, and a `commit` that THROWS unless `app.save` is still the save the step
started on and `store.tradeCommit(save)` wrote it. Every operation goes through one queue (`run`): take or renew the
trade lock (refused → the 다른 탭 state), adopt `newer` with `app.setSave`, run the operation on `app.save`, then
`app.commit()`. Online, in this order: `reconcile` → `settle` → `watch`. Only journal entries made by this account
(`by`) are shown as mine. Documents hold ids only: names come from `user.profiles(ids)` at render. trade.js posts
listings only - give `{ card, coins: 0, enh? }` (enh = the card's level for a 강화 카드, from `logic.tradeSellInfo`) for want
`{ card: null, coins: 1..COIN_CAP }` - and shows and accepts every valid offer (older card ⇄ card documents included).

`trade.js` exports:
```js
export const tradeView = { id: 'trade', render(root, params, app), leave(app) }   // leave defers its teardown by one tick: a
                                                   // re-render of the same view (app.setSave) keeps the session, the watch and the lock.
                                                   // params.sell = { card, enh } (the 도감's 거래소에 팔기, §3.12d / §3.20) is honoured once
                                                   // per params object (a WeakSet): the sell dialog on the price step with that item, or
                                                   // on the picker saying why; kept while 연결 중, dropped with one line when the market is
                                                   // closed or the listing limit is reached, and when the player leaves the view
export function tradeTile(app)                     // { meta, flag } HTML for the lobby tile (§4.6); flag '' (the badge is in meta)
export function bootTrade(app)                     // once, from app.js boot: background reconcile + settle (BOOT_DELAY_MS 1.5 s, and
                                                   // on 'online'); without the platform it only marks the tile 'claude.ai 전용'
```
Timing: 연결 중 at most `CONNECT_MS` 10 s; settles triggered by market snapshots at most every 3 s, retried after 3 s
while they leave something pending (a buyer's claim lease is let go within seconds) and every 30 s after 3 such
retries in a row; time-left labels and expiry re-checked every 30 s. Off the screen the trade lock is held only while
an operation runs, and the market watch keeps running only while this player has an open listing. The 도감's sale waits
(retried every 300 ms) while another dialog or a trade operation is in the way.
Selectors (e2e): lobby `#tile-trade` `.trd-chip.is-on|is-off|is-warn|is-wait`, `.trd-news .badge`; screen `.trd-view`,
band `.trd-band-st` (the chip), `#trd-album` (the fly target), `.trd-band [data-act="new"]` (카드 팔기, online only),
`#trd-from` (the 도감's line: `.trd-band-from` under 카드 팔기, `.trd-state-from` in a closed panel); closed states
`.trd-state` (`.trd-state-t` title) with `[data-act="retry"]` (다시 연결 / 권한 다시 확인) or `[data-act="force"]` (이 탭에서
거래하기); 내 판매 `.trd-mine #trd-mine-list` rows `[data-mine="<offerId>"]` (a listing `.trd-sale[data-kind="enh|plain"]`, its
state `.trd-st`), `[data-act="cancel"][data-id]`; 시장 `.trd-market`: tabs (on a phone held sideways they end left of 랩) `.trd-kinds [data-act="kind"][data-kind="all|enh|
plain"]` (`aria-pressed`; `.trd-tab-n` the count), `#trd-okonly` (구매 가능만), `#trd-market-list` rows
`.trd-offer[data-offer="<offerId>"][data-kind="enh|plain"]` - a listing `.trd-sale` (`.is-own` mine; `.trd-kind` the chip,
the card's `.stars[data-level]` / `.card-ovr` / `.card-plus`, `.trd-sale-me` my card's line, `.trd-who`, `.trd-price`) or an
older offer `.is-generic` (`.trd-side[data-side]`, `.trd-tag.is-ok` "수락 가능") - with `[data-act="accept"][data-id]` (구매 /
수락) and `.trd-why` (the reason), `[data-act="more"]`; 최근 거래 `.trd-hist .trd-h[data-hist]` (`.trd-h-sale` a listing).
Sell dialog `dialog.trd-dlg` (`.is-pick` on step 1) `.trd-post`: step 1 `.trd-pick[data-tab="enh|plain"]` with
`[data-act="tab"][data-tab]`, `#trd-pick-from` (the 도감's reason), `#trd-q`, `.trd-pos [data-pos]`, `#trd-tier`,
`#trd-pick-count`, `#trd-pick-list .trd-pick-row[data-id][data-kind]` (`.is-on` the chosen item; a refused row is disabled,
its reason in `.trd-pick-why`), `[data-act="back"]` (돌아가기); step 2 `.trd-post-form` with `.trd-item` (`.trd-kind`,
`.trd-item-note`, `.trd-item-warn`), `[data-act="pick-give"]` (다른 카드 고르기), `#trd-price`, `[data-act="add"][data-n]`,
`[data-act="zero"]`, `#trd-post-sum`, `#trd-post-why`, `[data-act="close"]`, `#trd-post-go`. Confirms `.trd-confirm`
(`.trd-buy` for a listing); their OK button is `[data-dlg-i="1"]` (`data-ui-sound="late"`).
`trade.css`: all text ≥ 13 px, controls ≥ 44 px; the only motion is the 연결 중 bar and the waiting chip's dot (opacity /
transform, none under reduced motion); no entrance animation (the lists redraw on every snapshot).

> **Draft screen, the user's page comments of 2026-12-20:** removed the hint before a spin ("스핀해서 ... 뽑으세요"),
> the keyboard line ("단축키 ...", the keys still work) and the 케미 연결 legend under the footer of the drafting
> panel (the start screen keeps its legend). Made to stand out more: `#dr-top` (taller, larger figures, a shadow),
> `#dr-live` (larger pill and numbers), `#dr-reel` (taller, a green ring, larger type), `#dr-cards` (a lit panel
> behind the row, brighter closed packs), `.dr-foot` (a panel bar with filled buttons) and `#dr-abandon` (a filled
> red pill). On two columns the pitch stands at the top of its column, level with the panel (it used
> to sit in the middle). On the stadium screen "보상은 절반" in the team note is a gold pill.

## 5. Visual design (follow the user's poster)

> **2026-12-20 (DEC-0019, the user's "메인에 올리기"):** the user pasted a design guide (near-black
> achromatic surfaces, one functional green, pill buttons, upright bold type, shadows instead of borders). The
> palette is now `--green:#1ed760; --green-hi:#3be477; --black:#121212; --paper:#ffffff; --ink:#ffffff;
> --panel:#181818; --panel-2:#1f1f1f; --line:#272727; --sep:#2a2a2a; --muted:#b3b3b3; --danger:#f3727f`
> (gold and the SY / KL / PP lab colours unchanged; KH and the ace / star / legend greens follow `--green`);
> titles are Gothic A1 900, upright (no Black Han Sans, no italic, no skew); `.btn` is a pill with no bottom edge;
> fields are pills with an inset border shadow; panels and dialogs have no border, 8 px corners and
> `rgba(0,0,0,.5) 0 8px 24px` on dialogs and menus; section heads are white with a silver English label and no
> green rule. Text stays >= 13 px. The big green bands stay green. Where the text below still describes the poster look (colours, italic or slanted type, green rules), this note wins.

Palette (fixed, all themes): `--green:#64f957; --black:#0e100f; --paper:#fbf8ee; --ink:#f4f2ea;
--panel:#15181a; --panel-2:#1d2120; --line:#262b28; --muted:#a3aba5; --gold:#ffd23f;
--danger:#ff5a3d`. Labs: KH #64f957, SY #ffd23f, KL #ff6b3d, PP #5cc8ff.
Type: Korean titles Black Han Sans with a slight italic skew (`transform: skewX(-8deg)` on the
text box, or `font-style: italic`); English labels and all numbers Barlow Condensed 800/900
italic ("01", "VS", "6 : 0", OVR); names and body Gothic A1 (names 800–900). Titles 32–72 px,
line-height 1.0–1.05.
Motifs from the poster: green bands with black heavy type; black sections with green Korean
titles and a green English italic label on the right; 3 px green rules under section heads; thin
#2a2f2c row separators; slanted black bands ("4개 팀 / 28명 / 9경기"); black "MOM" boxes; diagonal
brush-stroke streaks and halftone dot texture (SVG patterns, not filters); "///" slashes.
Cards: rounded 10 px, tier styles from §3.3, a soft drop shadow, a subtle halftone dot texture in
the art area; the pose art is black with a lab-colour shirt panel. Legend foil: a diagonal light
band that sweeps by transform (off under reduced motion).
Pitch: black tactics-board with faint dark-green stripes and neon green chalk lines; empty slots =
dashed green ring + position label; highlighted slots pulse with a green ring; chem lines: same
squad solid green 1.2 units, same lab solid paper 0.8, same match dashed paper 0.6.
Motion: UI 150–300 ms; spin ~1.1 s; all off under reduced motion.

## 6. Layout

- Shell: header 56 px; `#view` fills the rest; views scroll inside.
- Lobby: green hero band (≥ 900 px: text left 45 %, art right 55 %, band height ~48 % of the
  view; narrower: art on top at ~40 % height with the text below it still on green), then the black
  part: ≥ 900 px two columns (tiles | 대회 현황), narrower stacked (tiles in a 2-column grid, then
  대회 현황).
- Draft: ≥ 900 px pitch column (fits the height) + panel column (min 340 px); 600–900 px side by
  side 55/45; < 600 px stacked: pitch (what the four cards leave of the window, 246 px wide at least) then the panel;
  the 4 cards always in one row (`grid-template-columns: repeat(4, minmax(0, 1fr))`).
- 도감 / shop / records / missions: `.wrap` content, grids with `minmax(0,1fr)` tracks; 도감 cards
  `repeat(auto-fill, minmax(104px, 1fr))` (132 px on desktop).

## 7. Tests

**2026-12-19, 경기장 리그 + new lobby (DEC-0016, DEC-0017):** data 17, logic 82/82, sim 23/23, trade 63 and the new
`node tests/league.test.js` 18/18 pass, and the one-file build was played through in jsdom (lobby buttons, a stadium
match, a special, a whole tournament, an old save). **Not run: `tests/e2e.py`, `tests/single_smoke.py` and
`tests/ui_sound_check.py`** - they need a real browser, and e2e.py still walks the 9경기 screen and the old lobby ids
(`#tile-cup`, `#dr-cup`, `.lb-tile`). Rewrite those steps for `#tile-stadium` / `#dr-stadium` / `.st-` / `.lob-` before
trusting e2e again. The test list below is as it stood before this change. (2026-12-22: `tests/single_smoke.py` walks
today's screens again; `tests/e2e.py` still does not.)

Run them all before calling a change done (2026-12-18, after DEC-0014: data 17/17, logic 84/84 (80 + the 거래소 강화-star
tests), sim 23/23, trade 63; 2026-12-19, 사본 교환 removed for 거래소에 팔기: logic 82/82),
ui_sound_check --game all ok, e2e all passes ok, and after `node tools/build-single.mjs` the one-file smoke at 390×844
and 1366×860 `--motion`: errors none). Tests never hard-code a player's rating, a grade share or a price that data.js /
logic.js own: they read TIERS, TIER_WEIGHT, MOM_BONUS, OVR_ADJUST, SHOP_ITEMS, SPIN_COST, packOdds,
ENH_COPIES / ENH_COINS / ENH_RATE / ENH_OVR_BY_TIER, tradeSellInfo, the achievement rows'
rewards … and recompute (logic.test.js pins `SPIN_COST === 10`
once, like the pack price table: retune it there; it pins only the user's own 강화 numbers: ENH_MAX 5,
ENH_RATE 100 % then 20 points less a step, 레전드 +5 a star; and DEC-0014's decided goal rewards and
MOM 티켓 1,500 in its DEC-0014 section).

- `node tests/data.test.js` (17 tests): 4 labs × 7 = 28 persons with the exact §3.4 names/positions
  (assert the full list), 12 squads, 84 cards, unique ids, every squad 1 GK/3 DF/3 FW+MF, OVR 70–99,
  standings() equals §3.4 exactly, MOM cards flagged (4), scorer goals, the rating formula with
  MOM_BONUS / OVR_ADJUST, determinism (two builds deep-equal); prints a table of every card's OVR,
  the tier counts and the draw weights.
- `node tests/logic.test.js` (82 tests, ~11 s): ≥ 3,000 bot drafts over all formations and modes
  (normal, charm, MOM ticket): no soft-lock, repeated cards allowed (and actually happen), rewards =
  formula, every pick adds one copy of the picked card at once, `bestXI` / `bestXIFrom`,
  byte-identical reloads; the spin price on every spin (careers that start drafts with plenty of
  coins, with 0 and with 0–69: each spin's charge, `spinCost`, free rerolls, `result.spinSpent` =
  SPIN_COST × the paid spins, coins = before − spinSpent + total, `metrics.spinCoins`); prints the
  rating distribution (median target 80–83) and mean coins per draft (120–220) with reward / spin cost /
  net; the spin price on its own (the pin, `spinCost` boundaries and junk, refused spins change nothing,
  rerolls free, free below SPIN_COST, MOM-ticket spins paid or free, a whole draft identical with 300 or
  0 coins on one rng, paid → free → paid after a daily claim, abandon refunds nothing, `migrate` of
  `current.spinSpent` / `lastResult.spinSpent`); chemistry cases; daily streak across dates; mission rollover (s2 by grade);
  achievements (20, incl. `cupWin`, `bx85` … `bx119` from the current 베스트 XI rating);
  codes once; buy with too few coins (the MOM 티켓 at 1,500); the 5 graded packs (floors, copies, no refunds); `packOdds`
  against an independent per-card enumeration and a Monte Carlo of `drawPack`; 오늘의 스카우트 (stable
  per date, one copy, once per card per day, `featuredStatus`); MOM ticket guarantee; the 도감 API
  (`isOwned` / `copiesOf` / `totalCopies` / `addCopy`, fresh cards paid once, abandon keeps the
  picks); the 베스트 XI (candidates from the whole 도감, swaps, `bestXIGoals`, `shareBestXIText` next to
  an unchanged `shareText`); 선수 강화 (§3.12c: every step's cost from the exported constants, a forced roll
  below / at / above ENH_RATE[n] - success adds a star, failure keeps it and still pays -, the refusals with
  the "n장 더 필요" count and nothing changed, one card of every grade to ★5 incl. 레전드 +5 a star past 99,
  20,000 attempts per step within 1 point of ENH_RATE, the 베스트 XI rating with stars incl. a card used twice
  and past 99, candidates / swaps / share text, bx goals reached by 강화 alone, drafts / results / records with
  base OVRs and the auto-replace rule, `migrate` of `enh` - junk, unknown ids, cards not in the 도감,
  byte-identical round trips, backup codes); `save.metrics` (§3.13b) and `metricsText`; `migrate()` on garbage /
  partial saves, old `owned` + `vault` saves, a draft saved before picks added copies, clamped copies,
  `history[].cup` / `stats.cups` / `stats.cupWins`, old records whose cards no longer fit their slot
  after the 2026-12-17 position change (best / history / lastResult survive; a draft in progress
  with a misfit card is dropped); export/import round trip; penalty once; store.js with fake
  localStorage and a fake `window.claude` db (remote newer, doc missing → write, cache-only miss → no
  write, errors → local, debounce + single write in flight). 거래소 (§3.20, §4.4, §4.5): `tradeBank` (every refusal,
  the 베스트 XI / draft / 강화 last-copy rules, the NEW badge, an exact same-turn undo, `give` throwing on an unknown
  card / a full count / the coin cap before anything moves, a frozen save rolled back), its 강화 stars (강화째 팔기 needs
  exactly ★L and leaves ★0, 사본만 팔기 keeps the stars, the buyer gets the higher level, a refund restores max(now, L),
  the 베스트 XI / draft last copies with and without stars, exact undo) and a fuzz of 2,000 seeded has / take / give /
  undo steps against a plain model of the rules; `tradeSellInfo` / `tradeReceiveInfo` (the 강화 카드 / 일반 사본 split
  with the bank's verdicts, the notes and their particles, agreeing with `give`); the `trade` ledger in `newSave` /
  `migrate` (old saves, junk, valid entries, idempotent, backup codes); trade-net end to end with the real bank and
  ledger and two real stores' `tradeCommit` over `tests/fake-db.js` ("A for B + 5000" - an older card ⇄ card offer -
  posted, accepted and settled; a ★2 강화 카드 sold for 3,000 coins: the seller at ★0, the buyer at ★2, paid once, a
  failed commit putting the stars back byte for byte, a cancel restoring card and stars; every card and coin
  conserved; byte-identical reloads; the 베스트 XI refusal; a lost lock undoing the step exactly; a full copy count left
  pending, then paid), `store.cloud()`, `tradeLock` / `tradeCommit` / `otherTabSave`.
  정점 재조정 (DEC-0014, 8 tests; prints the goal rewards together, the strongest 베스트 XI at ★5 and the
  formation-change tally): the decided goal rows (exact thresholds from real 베스트 XIs with stars built from data.js,
  items / 칭호 claimed once into `inv` / `titles`, `titleOf`, the next-goal row, everything at the peak), older saves
  (claims kept, the new goals unclaimed then claimable, the bx119 title given back), `usePick` (all 84, 레전드 too, NEW,
  refusal order, nothing spent on a refusal), the formation change in all 4 formations
  (hand-derived lineups, stars and `at` kept, the auto-replace unchanged), its refusals per missing position (the user's
  "도감에 미드필더 카드가 없어요"), 600 random 도감s × 16 formation pairs against an independent model, `migrate` of
  `inv.pick` / `titles` (defaults, junk, idempotent, byte-identical reloads and backup codes, throwing getters), and the
  사본 교환's removal (2026-12-19): no exchange API exported, an older save's `exch` - used, unused, junk, a proxy or a
  throwing getter - dropped by `migrate`, the played older save = today's save without it, byte for byte through
  reloads and old / new backup codes.
- `node tests/sim.test.js` (23 tests): determinism per seed, 9 matches in the right order and
  pairings for every mode and every replaced lab, real 01–04 kept in `rest`, standings/places
  consistent with the scores, stepladder logic, PK only on knockout draws, scorer goals sum to
  team goals; ≥ 5,000 cups: average goals per team per match ≈ 1.8–2.8, how often a typical dream
  team (rating 82–86) wins the cup (print it; aim 35–65 %), real-lab champion shares (print);
  `finishedTeams` (order last, best, 베스트 XI, history; the 베스트 XI entry at -1), `cupOfficial`
  (pays once, replays the stored seed, null for an unknown `at` and for -1), `cupPractice` (incl. the
  베스트 XI with its swaps and its own chemBonus), `cupShareText` (240 seeds × every mode and lab,
  exact lines, broken inputs → ''); 선수 강화: dreamTeam boosts (after the 99 cap, junk → 0, none = as
  before), the 베스트 XI at -1 fielding min(99, OVR + chemBonus) + its star bonus (past 99) while drafted teams
  (practice and official) and the labs keep their OVRs, and a 베스트 XI with every card at ★5 playing 400 valid
  cups (goals capped, more titles than without stars; printed).
- `tests/art-preview.html`: every emblem, every pose (×4 positions × 4 labs, mirrored), every
  icon, `cardHTML` per tier × size (+ unowned + back + MOM), `pitchHTML` per formation (one with
  links), brushSVG, goalSceneSVG; screenshot it at 1400 wide (`--full`) and 390 wide.
- `python -I tests/e2e.py` (integration, ~10 min; `--only 390|720|1366|motion|fuzz|themes|cup|cup390|
  cup720|cup1366|trade|trade390|trade720|trade1366|peak|peak390|peak720|peak1366`): serves the root, Edge headless; fails on any console error /
  page error / native dialog / popup / download, on sideways overflow (`scrollWidth > innerWidth`, view or dialog
  content wider than its box) and duplicate ids; screenshots to `tests/shots/e2e-<step>-<w>.png`.
  - Reduced-motion full passes at 390×844 (light), 720×900 (dark), 1366×860 (none): lobby (대회 현황
    numbers, tiles incl. `#tile-bestxi` and `#tile-trade`), the 거래소 without the platform (these passes have no
    `window.claude`: the "claude.ai 전용" chip and panel, no trade controls, the journal stays empty), daily, codes,
    odds (recomputed from the DB; the first-spin
    note; the 카드 팩 확률 dialog = `packOdds`), the formation picker, a full draft (the first spin
    forced through the real logic with a seeded `Math.random` so its pack holds a 레전드: the static
    "레전드!" / "스타!" labels; the pick-impact chips of every pack recomputed from `teamStats`; "평점
    N" on the last pick; the same card placed twice; every pick adds one copy of the picked card only;
    NEW tabs; a placed card's 도감 detail; the spin price from `logic.SPIN_COST`: the lobby line, the
    picker's note, "스핀 · 10" and the MOM button's price, every spin lowers the header and saved coins
    by SPIN_COST at once and adds it to `current.spinSpent`, the free reroll and a ticket reroll (motion
    pass) cost none), result (rewards, "새 베스트 XI!", copies = the team's card counts, ×N on the
    detail; `result.spinSpent` = 7 × SPIN_COST, coins = start − spinSpent + total, the ledger's 보상 합계 /
    스핀 비용 / 이번 판, again after the penalty), 결과 복사 (clipboard fallback), penalty, 다시 드래프트
    + a paid MOM spin (the abandon confirm says the spin coins are not returned), 도감 (filters, pages,
    수집 / 카드 총, "보유 N장" / "미보유" under every card of both pages and of 보유만 = the 도감's copies,
    the aria-labels, no ×N sticker in the grid, captions level in a row, NEW badges), shop (4 items +
    pack1..pack5, every price, label and disabled state = `SHOP_ITEMS` - the MOM 티켓's 1,500 too -, the MOM 티켓 row's
    보유 count and odds link, the pack odds
    dialog, a seeded 루키 팩 holding a card already in the 도감 and a 스타/레전드: price paid, nothing back,
    NEW / ×N, labels), 기록실 (the 베스트 XI band first: goal line with the goal's `rewardText`, the goal ladder's
    states, the claim button's summed rewards, 베스트 XI 복사 = `shareBestXIText`;
    플레이 데이터 = counts kept by the test itself, its copy = `metricsText`), the 베스트 XI screen (swap a
    slot with a drafted card through the dialog = `bestXICandidates`; 베스트 XI로 9경기 → the cup with
    the 베스트 XI selected, a seeded practice run = `cupPractice` at -1, 결과 복사 = `cupShareText`,
    nothing stored), the 대회 현황 cup link, missions (3 + the 20 achievements of `achievementList` in order, each row's
    reward = its `rewardText`, the 칭호 line), settings
    (backup incl. copies, bad code, restore), reload, a free spin (one pick, then the save given
    SPIN_COST − 1 coins: "무료 스핀" + `#dr-free`, the coins and spinSpent stay, the lobby line "코인 10
    미만 · 스핀 무료"), abandon, reset, 오늘의 스카우트 (a new card and a
    card already in the 도감 → ×2, once per card per day across a reload), and a prepared draft that
    beats a weak 베스트 XI ("베스트 XI 갱신! 평점 A → B", the plain "합계" ledger of a result with no spin
    cost, 베스트 XI 보기, the goal rewards claimed: coins / items / 칭호 = the claimed rows' rewards, the toast).
  - Cup passes with normal motion at the same 3 sizes: setup, 남은 경기 예측 revealed then skipped (a
    seeded run: the screen and 결과 복사 = `cupPractice` / `cupShareText`; no 결과 복사 during the
    reveal), 9경기 새로, a draft → `#dr-cup` official run (paid once, stored, its 결과 복사), 다시
    시뮬레이션, records replay (its 결과 복사), the 기록실 band's 베스트 XI로 9경기 (practice, never
    official), leaving mid-reveal.
  - A normal-motion pass at 1366×860 (its reroll ticket and second MOM 티켓 bought at `SHOP_ITEMS` prices; the save is
    given the MOM 티켓's price first): reel, flips, MOM flourish, a seeded spin with a 레전드 (the ring
    burst, then the label stays), skips, keys, rerolls and reloads at every awkward moment, the result
    count-up / confetti / 베스트 XI notice, the penalty animation, a seeded animated pack reveal (a
    레전드 and a copy), the same card as the 7th pick; a seeded fuzz pass of random actions with the
    reel / cards / saved roll agreement checked at rest; a pixel comparison of lobby, picker and draft
    under data-theme none / light / dark at 390, 720 and 1366.
  - 거래소 passes (§3.20) at 390×844 (light), 720×900 (dark) and 1366×860 (none), each with reduced and with normal
    motion: three players A, B, C - separate browser contexts, so separate saves and trade locks - plus single-purpose
    viewers over ONE fake store held in Python (`TradeCloud`: get / set / update / delete, leases, queries,
    onSnapshot by polling, per-viewer modes ok / hang / readonly, a movable store clock) behind a `window.claude`
    shim (an init script + a Playwright binding; `user.can('data.write')`, `user.profiles`). Saves are seeded with
    logic.js (A: 천서준 01경기 ×2 at ★2, 김건우 03경기 ×3 at ★3, the last 김지우 04경기 at ★1, a 3-2-1 베스트 XI of one-copy
    cards except one ×2 at ★2; B: 천서준 01경기 ×1 at ★1). Walk (steps lobby … no-platform): both lobby tiles go 연결 중 →
    온라인 after the background settle; the empty market; 거래소에 팔기 from the 도감 (from-album: 강화 카드 팔기 → the sell
    dialog on the price step with the ★2 강화 카드, the price field focused, 다른 카드 고르기 / 돌아가기 → posted: the listing
    under the 강화 카드 tab, A at ★0; a re-render with the same params opens nothing; 일반 사본 팔기 of the ★3 card → the
    price step with the 일반 사본 (a re-render while it is open opens no second one) → posted: A keeps ★3; the last copy of
    a 베스트 XI card at ★0 and at ★1: its buttons disabled with logic's reason; both listings taken back; stars changed by
    another tab since →
    the picker on 강화 카드, searched for the card, saying what changed; offline → the panel plus "도감에서 고른 … 카드는
    거래소가 열리면 팔 수 있어요" and no dialog, none back online, none from the lobby tile); A sells its ★2 강화 카드 for
    5,000 coins through 카드 팔기 (the picker's two sections with their own search: one item per starred card with its
    stars and enhanced OVR, the plain copies counted per card, the 베스트 XI's last copies refused with the bank's reason;
    a 베스트 XI card's 강화 카드 warns; the price bounds and quick buttons; the exact summary; the copy and its stars
    escrowed, A at ★0, a v 2 document with ids only, A's own listing in its market with 구매 off) and one 일반 사본 of the ★3
    card for 800 (v 1, no stars; A keeps ★3); B's market (the tabs filter; the 강화 카드 drawn with its stars and the OVR B
    would get, "요구 금액 5,000 코인", A's name, "내 ★1 · 받으면 ★2가 돼요") - B buys it (the confirm's lines) and is at ★2;
    A, on the screen, is paid through the watch (5,000 once; coins and copies conserved; A's level 0, B's ★2); an older
    card ⇄ card document still shown two-sided under 전체 and 일반 카드 and accepted by B; a cancel of A's last ★1 card
    ("카드와 ★1이 돌아왔어요", exactly); a lost race (C buys first, B confirms second: "이미 다른 사람이 샀어요", B
    unchanged); a second tab of A (다른 탭 state with no trade buttons, 이 탭에서 거래하기 takes over and the first tab
    switches; a listing escrowed in the second tab survives the first tab's next ordinary commit once that tab is back in
    view; the first tab gets the 거래소 back when the second closes); a listing C cannot pay (구매 disabled with 코인이
    부족해요, hidden by 구매 가능만) bought by B while A's game is closed: A is paid at boot in the lobby (toast, badge until
    the 거래소 opens), a reload pays nothing more, and A keeps its ★3; expiry with the clock moved 3 days + 2 min (the
    store's clock, then A's page clock via Playwright): B, whose device clock is behind, cannot buy it ("기한이 지난
    판매예요", nothing paid), A is refunded once at boot (기한 만료 in 최근 거래) and the listing leaves B's market. States:
    read-only (권한 없음 chip and panel, no trade buttons, nothing written), offline (the tile, the panel, back online by
    itself), a store that never answers (연결 중 - its bar moving only with motion allowed -, the offline panel within
    ~10 s, 다시 연결), no platform. Every screenshot (`tests/shots/e2e-trade-<step>-<w>[-rm].png`) is checked for sideways
    overflow, duplicate ids, text under 13 px and controls under 44 px in the 거래소, its dialogs and its tile, and under
    reduced motion for running animations there.
  - 정점 재조정 passes (DEC-0014; §3.11, §3.12b, §3.12d, §3.14) at 390×844 (light), 720×900 (dark) and 1366×860 (none),
    each with reduced and with normal motion, on saves built with logic.js in the page (`JS_PEAK_SEED`; nothing typed in:
    the 베스트 XI = per position the card with the highest OVR at ★ENH_MAX in the formation whose all-★ENH_MAX lineup rates
    highest, stars added one at a time until it reaches bx105's target, its cards one copy each; every other card once in
    the 도감 except a 루키 and two 레전드; another 루키 at ★2 with 3 copies; no `exch` key). Walk: the lobby (the 베스트 XI
    tile = logic's rating, no 칭호, the MOM / 카드 선택권 chips hidden at 0); the band's goal ladder and "다음 목표"
    (`rewardText`), 달성 보상 받기 = the ready rows' rewards (coins earned only from the coin goal; MOM 티켓 / 카드 선택권
    into `inv` and the chips; the toast); the shop (prices = `SHOP_ITEMS`, "MOM 티켓 확률 보기" opens the odds on MOM 티켓 =
    `oddsTable('mom')`, a MOM 티켓 bought for exactly its price); a 레전드 not in the 도감 brought in with the 카드 선택권
    (its unowned detail without any exchange or sell section; the confirm, one ticket, one copy, no coins, NEW, the chip;
    then its 거래소에 팔기 = `tradeSellInfo`: 사본 1장, 사본 팔기 enabled; still there after a reload); 거래소에 팔기
    (§3.12d; the step peak-sell, `tests/shots/e2e-peak-sell[-rm]-<w>.png`): the ★2 card with 3 copies shows its 강화 카드
    (the star row, "+k", "1장 · OVR x", "팔면 ★2도 함께 넘어가요") and "일반 사본 2장", both enabled, = `tradeSellInfo`;
    강화 카드 팔기 closes the detail and shows the 거래소 view (no error panel, nothing sold, `e2e-peak-sell-trade`); the
    last copy of a 베스트 XI card: its buttons disabled with logic's reason (`aria-describedby`); a card not in the 도감:
    no section; logic exports no exchange API and no `.mt-xch` is drawn; the peak (★ENH_MAX
    written through logic): the last goals claimed, the 칭호 on the band, the lobby tile and 미션; 포메이션 바꾸기 (every
    option = `bestXIFormationPreview`, the best other one chosen first, the preview pitch, the current formation not
    appliable, apply = `setBestXIFormation`: exactly the previewed lineup and rating, stars / `at` / claims / 칭호 /
    settings / swap count unchanged, the toast); 미션 (the 20 rows of `achievementList` with their rewards, every 베스트
    XI goal received - also bx119 after the change lowered the rating); a save without midfielders in the 도감 (the
    formations needing more are refused: "도감에 미드필더 카드가 없어요", 바꾸기 disabled, nothing changes). Every screen
    (`tests/shots/e2e-peak-<step>[-rm]-<w>.png`) is checked for sideways overflow and duplicate ids, and the new parts
    (band top row / line / goals, the formation dialog, the 카드 선택권 panel and 거래소에 팔기, the MOM odds link, 칭호 badges,
    the 베스트 XI tile, 미션 item rows) for text under 13 px, controls under 44 px and, under reduced motion, running
    animations.
- `node tests/small-mends.test.js` (6 tests; 2026-12-27): the day in 전체 채팅 and in the 우편함's chats, the 공지 of a new save, the frame of
  아레나, a double press on 경기장 목록 and on 로비로, the result on a narrow phone.
- `node tests/world.test.js` (4 tests, with `tests/fake-db.js`): 전체 채팅's documents and merge, two accounts
  talking live, lines taken back, a viewer who may not write, no store.
- `node tests/online-hardening.test.js` (24 tests, with `tests/fake-db.js`; pass-1 fix, 2026-12-22): reads the Firestore
  Rules out of docs/02-systems/firebase.md with a small reader of the rules language, runs every write of the game
  through them (market, leases, chat, count, profiles, clock, 우편함, match and tournament lines) and refuses what a
  stranger's code could write; tampered sales, flooded boxes, future dates, hidden tabs, two tabs, strangers' calls, a
  store that comes late. There is no emulator: Google's own reading of the Rules is not checked.
- `node tests/two-windows.test.js` (11): a match by hand with the game open in two windows, an older version among them, and the hands at
  the whistle. `node tests/avatar.test.js` (3): the round picture of an account.
- `node tests/store.test.js` (13; pass-1 fix, 2026-12-22): two and three tabs on one localStorage (no loop, no rollback,
  newest rev wins, late events, tradeCommit), the untouched copy, an unreadable save, the account's copy on claude.ai.
- `node tests/update.test.js` (10): the version stamp and the automatic update; also a dialog opened while the files
  come, the inline rescue of index.html, the coach's result steps after a reload.
- `node tests/league.test.js` has 27 tests (pass 1 added: `lossAt` against real losses; the three shootout aims within 1
  point; odds of 100 in all; what each cup round adds), `tests/league-balance.test.js` 6.
- `node tests/lab.test.js` (6 tests): 랩's answers: every topic by its own question and by everyday wordings,
  every playstyle and player by name, numbers from the save, unknown questions, odd input.
- `node tests/trade-screen.test.js`: the 거래소 screen's source keeps what was mended on 2026-12-26 (§3.20).
- `node tests/trade.test.js` (63 tests, with `tests/fake-db.js`): the 거래소 protocol alone (`game/trade-net.js`):
  every operation and refusal, validOffer on hostile documents (ids only; an old `sellerName` is never passed on),
  races of two buyers, crashes and lost answers at every step finished by reconcile, exactly-once settle and refund
  across two devices of one seller, expiry by the store's clock, read-only and offline viewers, pruning, a chaos
  run, and every journal entry already in `normalizeLedger` form.
- `python -I tests/single_smoke.py dist/lab-dreamteam.html <out dir> [w h] [--motion]` (after `node
  tools/build-single.mjs`; written anew 2026-12-22): opens the one-file build from `file://` as a new player: intro,
  name, tutorial, a full draft, a 경기장 match (a shootout too), the start of a 컴퓨터와 연습, 12 more screens - the 거래소
  must show "claude.ai 전용" and no trade controls - five dialogs and a reload (the save stays). The network is refused;
  any request but the fonts, a Firebase project in the file, broken text or sideways scrolling is an error. Prints
  `errors: none` and ends with 0. `LDT_BROWSER` names another browser channel.
- `node tests/ui-jsdom.mjs <repo root>` (27 checks; jsdom is not part of the repo: name its folder in `NODE_PATH`): the
  play-through of the one-file build without a real browser. Friends in its fixtures: a stranger's call carries the
  friend code and comes once a minute.

- **Explanation lines removed (2026-12-21, the user's 16 "이거 삭제" comments on the preview page).** These texts are
  no longer drawn, and earlier bullets that describe them are superseded: in the card's 선수 강화 box "아직 강화 전이에요",
  the "별 하나에 OVR +g · 99를 넘어도 돼요" line and the closing note about a failed try; the three paragraphs under the
  bars of the 확률표; the lobby tiles' sub lines when there is nothing to count (베스트 VII, 기록실, 토너먼트, 온라인 대전)
  and the lock line on the 스페셜 tile; in the stadium screen the closing hint of the 경기장, 토너먼트, 온라인 and 스페셜
  tabs, the twist's sentence under its name, and the note under 컴퓨터와 연습; the offline line at the top of the 우편함.
  Locks, prices and halved rewards are still shown by the cards themselves.

- **마이크: why it fails, and the other's sound (2026-12-21, the user's "1대1에서 마이크 안되는 문제").** A page that is
  not allowed the microphone (a frame without that permission, read from the document's permissions policy, or a
  refusal inside a frame where no policy can be read) answers `why: 'blocked'` without asking the browser; the toast says
  "이 페이지 안에서는 마이크가 막혀 있어요. GitHub 주소로 열어 주세요" and the voice line reads "여기서는 듣기만 돼요".
  `voice.blocked` tells it beforehand. The other player's sound plays from an `<audio>` element that is in the page,
  and a held-back start is tried again on the next key press, on 상대 소리 and when the other switches the microphone on.

- **Shorter wording, first pass (2026-12-21, the user's "문구가 너무 AI같애").** The hints and empty-state lines of
  the lobby, the stadium screen (team note, run hints, friendly foot, 상대 고르기, shoot-out hint, result lines), the
  friends window, the mailbox, the profile and the 전체 채팅 are short phrases now (noun endings, a middle dot between
  facts, no second explaining sentence), e.g. "출전 무제한 · 입장료와 보상은 절반", "탈락 · 받은 보상은 그대로",
  "친구 없음 · 코드 입력이나 순위표·거래소의 계정에서 요청". Earlier bullets that quote the long forms are superseded.
  Dialog texts, toasts elsewhere, the draft, 도감, 거래소, the tutorial and 랩's answers keep their wording until the
  user says to go on.

- **Starting coins 1,000 (2026-12-21, the user's "처음에 코인주어지는거 더 주어지게").** `logic.START_COINS` = 1000
  (300 before); `newSave` and a migrated save without a coin count use it. Accounts that already exist keep what they
  have. Supersedes "Starting save: coins 300".
- **Shorter wording, second pass (2026-12-21, the user's "나머지도 바꾸기").** The same short phrasing as the first
  pass now covers the draft (tips, set-up, pick hints, result), the match confirm dialogs and their win/draw/lose
  lines, the live match's notices and connection failures, the album, best team, records, shop, daily reward and odds
  notes, and the market's states, lists and notes. Earlier bullets that quote the long forms are superseded.

- **The long reveal of a 스타 / 레전드 out of a pack (2026-12-21, the user's "팩 깔때 희귀한 카드면 … 학년, 포지션, 팀
  순으로 보여주게", "스타하고 레전드만").** `game/walkout.js`: when a shop pack or a 승리 팩 holds a 스타 or 레전드 card,
  its best one (`walkoutPick`: 레전드 first, then OVR) comes out first, alone, in a full-screen scene (dialog `#walkout`,
  class `is-star` / `is-leg`): moving lights, then one clue at a time - 학년, 포지션, 팀 (the 연구실, in its colour) -
  each large in the middle and then kept small on top, then the card with a flash, rings and a shine, its name, grade
  and OVR. A press moves on (clues -> card -> close); it also goes on by itself (`WALKOUT_MS`). After it the pack's
  usual reveal opens. Nothing plays with reduced motion or 빠른 공개. 학년 comes from `PLAYER_YEARS` (name -> year),
  which is empty until the owner gives the list; a player not in it has no 학년 clue. The scene is the page's own
  drawing (CSS in base.css, `.wo-*`); it copies no other game's pictures. 스카우트 and 카드 선택권 keep their reveal.
  **Superseded 2026-12-23** by "선수 등장" at the end of this file: no 학년, no turning card, every grade.

- **따라오는 상대 (2026-12-21, the user's "어느순간부터 레전드 리그까지 가는게 너무 쉬워지는 문제").** A 베스트 VII with 강화
  stars stood far above every listed strength and won every match. From the 에이스 리그 up the opponent of a stadium,
  a special and a tournament round is never more than `league.RIVAL_GAP[league]` (에이스 4, 스타 2, 레전드 1) below
  the 경기력 of the team that comes (`oppFor`, `cupOppFor`; in a tournament the 8강 and 4강 stay 2 and 1 further
  below). A team at or under the listed strength meets the listed one as before, so drafted teams feel no change.
  By the measured curves the best a team can do is about 72 % wins at an 에이스 stadium, 44 % (8 % losses) at a 스타
  one and 31 % (16 % losses) at a 레전드 one. The stadium card shows the raised 상대 전력 with "내 팀에 맞춰 상승"; 예상
  승률 uses it; 추천 오버롤 there is the listed strength + the gap (the 경기력 that gets the best odds). League
  thresholds, fees and prizes are unchanged; 온라인 대전, 온라인 토너먼트 and 친선 경기 are unchanged.

- **강화한 상대 (2026-12-21, the user's "리그에도 상대에강화선수 잇게").** The players of a stadium, special or tournament
  opponent carry 강화 stars (`player.stars`, `league.rivalStars`): the OVR by which the lab squad is lifted to the
  match's strength reads as stars at the card's own gain per star, up to `RIVAL_STARS` of the match's league (주전 1,
  에이스 2, 스타 3, 레전드 4; none in the 루키 리그) and up to five when the opponent was raised to keep up with a
  strong team. The OVR is the same as before; the result screen's lineup shows "★n" beside the name.

- **강화 재료 (2026-12-21, the user's "강화할떄 강화 재료 넣어서 강화 확률 올려주는 것도(최대 20% 상승)", "5명").** Up to
  `logic.ENH_MAT_MAX` (5) other cards go into one 강화 attempt; each adds `ENH_MAT_RATE` (4 points) to its success
  chance, never past 100 % (`enhRateWith(level, n)`). A material is one spare copy of another 도감 card: the card's
  last copy always stays, and the copy must be free to leave by the 거래소's rules (`enhMaterialList(save, cardId,
  chosen)` lists what can still go in, weakest first). `enhance(save, cardId, rng, now, mats)` takes the materials
  first, all or none ('강화 재료는 5장까지예요', '재료로 쓸 수 없는 카드가 있어요'), and uses them up whether the attempt
  succeeds or fails; with materials its answer also carries `rate` and `spent.mats`. In the card detail's 선수 강화
  panel (`#enh-mat`, not shown for the first star, which is certain): five places, a card in a place comes out on a
  press (`data-act="mat-out"`), "재료 넣기" opens the list (`data-act="mat-in"`), the 성공률 shows the raised chance
  and "재료 +n%". The places are empty again after an attempt and when another edition is opened.

- **The user's league balance (2026-12-21).** (1) "경기장 9개니까 올라갈수록 … 추천 OVR 5씩 증가하게", "아 75": the nine
  stadiums' 추천 오버롤 is 75, 80, 85, 90, 95, 100, 105, 110, 115 (opponent strength 71 ... 111, four under it); the
  specials are 101, 101, 109, 111 and the tournaments' rounds [70, 73, 76] · [80, 83, 86] · [90, 93, 96] ·
  [100, 103, 106] · [106, 109, 111] · [108, 111, 113]. 따라오는 상대 is switched off (`RIVAL_GAP = {}`): the listed
  strength is the strength. (2) "입장료, 승패 시 얻는 트로피, 리그 구간 트로피 등등 … 각각, 10배로 (단 기존 플레이어의
  트로피는 그대로 유지)": `league-data.AMOUNT_SCALE` = 10 multiplies every fee, prize (coins and 트로피: a win still pays
  twice the fee), tournament milestone, the 온라인 토너먼트 and 온라인 대전 amounts and the league lines (주전 10,000 ·
  에이스 100,000 · 스타 600,000 · 레전드 2,500,000). No save is changed: a player keeps the 트로피 number and stands
  lower against the new lines (the league follows by the usual relegation rule as matches are played). Supersedes the
  amounts and strengths written earlier in this file. tests/league.test.js and the page play-through keep the first
  tables through `globalThis.__LAB_LEAGUE_LEGACY__` (their fixtures are pairings and amounts of those tables);
  tests/league-balance.test.js checks the tables the game plays with.

- **강화 재료: OVR rule and green places (2026-12-21).** "강화 재료는 강화 하려는 선수의 현재 OVR-5보단 같거나 커야지 사용
  가능": a material's card OVR must be at least the OVR the card has now, stars included, minus `logic.ENH_MAT_GAP`
  (5) (`enhMatMinOvr`); weaker cards are not listed and `enhance` refuses them. The panel's note names that OVR. A
  card with many stars therefore has few or no materials (a 레전드 at ★2 stands above every plain card + 5).
  "강화칸 초록색으로 표시(거의 안보임)": the five places have a green dashed border, a faint green fill and a "+" when
  empty, and a solid green border and fill when a card is in.

- **강화 재료: the gauge by OVR (2026-12-21).** "강화 게이지는 (각각의 강화재료 OVR-강화하려는 선수의 현재 OVR)+5만큼 강화재료
  별로 게이지 채워지게", "5를 뺀값보다 크게(같게 X)": each material fills `enhMatPoints(ovrNow, matOvr)` = (its
  card OVR − the OVR the card has now, stars included) + 5 points of success chance (same OVR 5, a stronger card
  more); only a card that fills at least 1 may go in (OVR above now − 5). The gauge of up to five materials is
  `enhMatBonus`, `ENH_MAT_BONUS_MAX` (20) at most; `enhRateWith(level, points)`. This replaces the flat 4 points a
  card. The panel shows the gauge ("게이지 +n% / 20%" and a meter), "+n%" on each listed card and each filled place.
- **자동 판매 stands out (2026-12-21, "요것도 강조").** The button is gold with a soft ring until it is armed (red, as before).
- **League ranked again once (2026-12-21, "트로피 60만이면 레전드 리그는 아닌데 레전드 리그로 표시되는 문제").** A save
  from before the lines moved kept its league. `normalizeLeague` now marks a league with `rb` = the AMOUNT_SCALE it was
  ranked by; a league without the mark takes, once, the league its 트로피 reach by the new lines if that is lower
  (promotion protection ends, the peak stays, nobody is moved up). An account's league on the 순위표 follows when
  that account next opens the game.
- 2026-12-21 상점 가격 10배 (the user's "그냥 상점의 모든 상품 가격 *10", "살떄마다 아니고 한번 갱신하는거야", "20% 오르는거 그냥 하지마"): 상점의 모든 가격이 한 번 10배가 됐다 (`logic.SHOP_SCALE`): 리롤 티켓 1,500, 5장 6,000, 행운 부적 4,500, MOM 티켓 15,000, 카드 팩 3,000 ~ 120,000, 오늘의 스카우트 카드도 10배. 살 때마다 20% 오르는 규칙은 만들었다가 같은 날 뺐다. 거래소의 카드 가치와 강화 비용은 그대로다.
- 2026-12-21 문구 (the user's "나머지도 바꾸기"): 튜토리얼 (tutorial.js, coach.js), 랩의 답 (lab.js), 공지 (notices.js)도 짧은 말투로 바꿨다. 랩의 강화 답과 튜토리얼의 강화 장면은 강화 재료를 말한다.
- 2026-12-21 강화 재료 넣는 창 (the user's "그냥 초록색 누르면 넣는 창 뜨게"): 재료 목록은 칸 아래에 늘 있지 않고, 빈 초록 칸을 누르면 뜨는 창 (`#enh-mat-win`)에 있다. 넣는 동안 떠 있고, 다섯 칸이 차거나 닫기, 창 밖을 누르면 닫힌다.
- 2026-12-21 로비의 코인 옆 + (the user's "+누르면 상점 말고 경기장 메뉴 가게"): 상점이 아니라 경기장 (경기장 탭, 베스트 VII)으로 간다.
- 2026-12-21 다른 계정의 리그 표시 (the user's "이건 언제 패치되"): 프로필을 읽을 때 리그는 트로피가 닿는 리그를 넘지 않는다 (`profile.leagueByTrophies`). 리그 구간이 10배가 되기 전에 쓰인 프로필도 그 계정이 다시 접속하기 전에 바로 맞게 보인다.
- 2026-12-21 다른 창에 있는 상대에게 대전 신청 (the user's "나간게 아니라 다른 창에 있기만 해도 그 플레이어에게 대전 신청 안되는 문제"): 탭이 가려져 있어도 신청 창이 뜨고, 2초마다 소리가 나며 탭 제목이 신청자 이름으로 바뀐다 (`live.js ring`). 신청 창은 40초, 신청한 쪽은 45초 기다린다. 가려진 탭은 3분 동안 프로필 시간을 계속 쓰고(그 뒤 100초까지 접속 중으로 보임), 그 뒤에는 아무것도 쓰지 않다가 다시 보이면 바로 접속 중이 된다 (1차 수정 2026-12-22, Firebase 무료 한도; 전에는 게임이 열려 있는 동안 계속 썼다).
- 2026-12-21 코인 10배 (the user's "이런거 같은 모든 것도 10배증가하게", then "전체 게임 밸런스 황금밸런스로 최대한 조정"): 게임이 주는 코인이 모두 10배가 됐다 (`logic.COIN_SCALE`): 드래프트 보상의 모든 줄, 시작 코인 (10,000), 출석, 미션, 업적, 코인 쿠폰. 같은 비율을 지키려고 강화 비용 (2,000 ~ 10,000)과 거래소의 카드 가치 (하한선, 상한선, 자동 판매가, 한쪽 최대 999,999)도 10배다. 이미 가진 코인은 그대로다. 규칙 테스트는 처음 금액으로 돈다 (`tests/coin-legacy.js`); 실제 금액은 `tests/coin-scale.test.js`가 본다.
- 2026-12-21 MOM 티켓 확률표 (the user's "루키 MOM이 없어서 다른 높은 등급이 저것보다 훨씬 자주 나오는 문제"): 네 장을 섞은 등급 평균 대신 확정으로 나오는 MOM 카드의 등급 확률을 보여 주고 (`oddsTable('momCard')`), 나머지 3장의 등급은 그 아래에 따로 보여 준다 (`'momRest'`). 티켓의 규칙 자체는 그대로다 (MOM 카드는 늘 4장 안에 있다).
- 2026-12-21 밸런스 점검 (the user's "전체 게임 밸런스 황금밸런스로 최대한 조정"; 숫자는 `/home/user/tools/balance.mjs`로 뽑음): 경기장, 상점, 드래프트, 강화, 거래소가 모두 같은 10배 기준에 있다. 어긋나 있던 곳은 온라인 대전과 온라인 토너먼트 (리그와 상관없이 코인 1,000, 트로피 150)여서 리그별로 바꿨다 (`league-data.js duelDef / onlineDef`): 온라인 대전 승리 = 그 리그 마지막 경기장의 상금만큼 코인과 트로피 (5,000 / 40,000 / 160,000 / 500,000 / 640,000), 패배 = 그 4분의 1 트로피. 온라인 토너먼트 입장료 = 그 5분의 1, 라운드 보상 = 입장료의 1, 2, 4배 코인과 그 절반 트로피. 진행 중이던 온라인 토너먼트는 들어갈 때 금액 그대로다. 사용자가 정한 값 (추천 오버롤 75 ~ 115, 금액 10배, 베스트 VII 절반, 카드 가치 4분의 1, 무료 스핀, 경기 기복 적게)은 건드리지 않았다.
- (2026-12-27: 하루 제한은 없어졌다. 아래 `티켓`) 2026-12-21 베스트 VII 하루 10경기 (the user's "제한하기"): 베스트 VII는 경기장 경기 (스페셜 포함)에 하루 10번까지 나간다 (`league-data.js BESTXI_DAY_MAX`, `league.js bestXIDay`, `save.league.bxd`). 날짜가 바뀌면 다시 0부터. 토너먼트, 온라인 대전, 온라인 토너먼트, 친선 경기는 세지 않는다. 드래프트 팀은 전처럼 한 번씩.
- 2026-12-21 상점 아이템 2배 (the user's "이거 4개 가격 2배로"): 리롤 티켓 3,000, 5장 12,000, 행운 부적 9,000, MOM 티켓 30,000 (`logic.ITEM_SCALE`). 카드 선택권은 팔지 않는다. 카드 팩과 오늘의 스카우트 가격은 그대로.
- 2026-12-21 승리 팩 대기 시간 (the user's "팩 시간 훨씬 짧게"): 루키 1분, 주전 5분, 에이스 15분, 스타 30분, 레전드 1시간 (전에는 10분, 30분, 2시간, 6시간, 12시간). 이미 기다리던 팩도 새 시간보다 오래 기다리지 않는다.
- 2026-12-21 리그 보너스 (the user's "플레이어 티어에 따라 드래프트에서 좋은거 뜰 확률 약간 증가하게"): 드래프트 스핀에서 에이스 이상 카드의 추첨 가중치가 리그에 따라 곱해진다 (`logic.DRAFT_LUCK`: 루키 리그 1, 주전 1.15, 에이스 1.3, 스타 1.45, 레전드 1.6). 카드 한 장이 에이스 이상일 확률이 8.4%에서 레전드 리그 11.2%까지 오른다. 확률표는 내 리그의 확률을 보여 준다. 카드 팩 확률은 그대로다.
- 2026-12-21 드래프트 스핀의 카드 공개 (the user's "드래프트에서도 스타나 레전드 뜨면 팩처럼 애니메이션 나오게"): 스핀이나 리롤로 나온 네 장에 스타나 레전드가 있으면, 릴이 멈춘 뒤 그 카드가 팩에서처럼 먼저 혼자 공개되고 (`walkout.js`), 이어서 네 장이 나온다. 빠른 모드와 움직임 줄이기에서는 건너뛴다. (2026-12-23부터는 새 카드도: 이 파일 끝의 "선수 등장")
- 2026-12-21 경기장 화면의 "오늘 n / 10경기" (the user's "이거 더 잘보이게"): 초록 테두리 배지로 크게, 10경기를 다 쓰면 빨간색.
- 2026-12-21 조작법 카드 (the user's "경기 처음할떄 조작법 사람들이 잘모르는 문재"): 직접 조작하는 경기 (온라인 대전, 친선 경기, 컴퓨터와 연습)가 시작되면 경기장 가운데에 조작법 카드가 뜬다 (`live.js howHTML / showHow`): 이동, 패스, 슛, 태클, 드리블과 키. 처음 3경기는 15초, 그 뒤는 6초 뒤에 사라지고 확인으로 바로 닫는다. 머리줄의 조작법 버튼으로 언제든 다시 본다. 경기는 카드 아래에서 그대로 진행된다. (1차 수정 2026-12-22: 가운데 목록만 스크롤되고 확인은 항상 보인다. 휴대폰·태블릿과 760 px 이하 창에서는 화면 아래쪽 시트로 뜨고, 터치 화면은 키 설명 대신 터치 설명을 보여 준다. 시트가 떠 있는 동안 알림은 확인을 가리지 않게 위쪽에 뜬다.)
- 2026-12-21 프로필의 버튼 줄 (the user's "이거 나란히 않있는 문제"): 채팅, 친선 경기, 별명 정하기, 친구 삭제가 아이콘이 있든 없든 한 줄에 같은 높이로 선다 (`.so-card-act` flex).
- 2026-12-21 거래소 오프라인 화면 (the user's picture of it): 저장소가 제한 시간 안에 답하지 않으면 뜨는 화면이다 (연결 코드는 그날 바꾸지 않았다). 화면이 떠 있는 동안 15초마다 스스로 다시 연결한다 (8번까지, `trade.js autoRetry`); 다시 연결 버튼은 그대로 있다.
- 2026-12-21 팩의 강화 카드 (the user's "팩깡할떄 낮은 확률로 강화 카드도 최대 5성까지 뜨는데 확률 매우 낮게 5성은"): 팩에서 나오는 카드 한 장마다 낮은 확률로 강화된 채 나온다 (`logic.js PACK_STAR_ODDS`: ★1 20% · ★2 8% · ★3 3.5% · ★4 1.2% · ★5 0.3%, 같은 날 사용자의 "이거 확률 올려", "이거 더올려", "좀 더"로 3 / 1 / 0.4 / 0.1 / 0.02%에서 세 번 올림; `packStars`, `addPackCard`). 그 카드의 강화가 지금보다 높을 때만 올라가고, 사본은 평소처럼 한 장 는다. 상점 팩, 승리 팩, 컵 상품 팩 모두. 공개 화면에 "★n 강화 카드", 팩 확률표 아래에 이 확률이 적힌다. 확률은 사용자가 정한 숫자가 아니다 (바꾸려면 `PACK_STAR_ODDS`).
- 2026-12-21 두 사람의 확인 뒤 킥오프 (the user's "이거 두다 확인 누르면 시작하고 이 사실을 알게 표시"): 직접 조작하는 경기는 두 사람이 모두 조작법 카드의 확인을 눌러야 시작한다 (`live-net.js` wait, 메시지 `ok` / `w` / `k`, `OK_WAIT_MS` 30초가 지나면 그대로 시작; `LIVE_VERSION` 9). 카드에 "두 사람 모두 확인하면 경기 시작"과 나 / 상대의 확인 상태가 뜨고, 내가 누르면 버튼이 "확인 완료"가 된다. 컴퓨터와 연습은 내 확인으로 시작한다. 기다리는 동안 카드는 닫히지 않는다. 테스트 (`app.fast`)에서는 기다리지 않는다.
- 2026-12-21 온라인 대전의 베스트 VII (the user's "베스트 VII, 온라인 대전에선 스쿼드 선택에서 항상 활성화 하고 횟수제한 없게"): 온라인 대전과 친선 경기 탭을 열면 출전할 팀이 베스트 VII로 골라진다 (드래프트 팀으로 바꿀 수는 있다). 하루 10경기 제한은 경기장과 스페셜에만 있고, "오늘 n / 10경기" 배지도 그 두 탭에서만 보인다. 다른 탭에서는 "출전 무제한".
- 2026-12-21 팩 가격 절반 (the user's "팩 비용 2배 낮춰"): 상점의 카드 팩 다섯 가지가 1,500 / 4,000 / 10,000 / 25,000 / 60,000 코인 (`logic.js PACK_SCALE` 0.5). 아이템과 오늘의 스카우트 가격은 그대로.
- 2026-12-21 MOM 티켓의 MOM 카드 (the user's "이거 레전드를 20%로 나머지는 주전 남경모"): MOM 스쿼드 넷 가운데 MOM 카드가 레전드인 셋 (천서준, 김규승, 편지환)이 합쳐 20%, 주전인 남경모가 80% (`logic.js MOM_LEG_SHARE`, `momWeights`, `momOrder`). 전에는 넷이 같은 확률이라 레전드 75% / 주전 25%였다. MOM 카드를 놓을 자리가 없는 스쿼드는 전처럼 뒤로 밀린다. 확률표도 같은 값으로 나온다.
- 2026-12-21 드래프트의 팁 자리 (the user's "이걸 두 번쨰 이미지의 밑에 빈공간으로 이동"): 넓은 화면 (600 px 이상의 두 칸 배치)에서는 팁이 경기장 바로 아래, 경기장과 같은 너비로 선다 (`draft.js placeTip`, `.dr-pcol.has-tip`). 휴대폰에서는 전처럼 패널 끝에 있다.
- 2026-12-21 강화 재료 넣기 창의 카드 그림 (the user's "이렇게 텍스트 말고 카드 사진 나오게"): 넣을 수 있는 카드가 글자 줄 대신 카드 그림으로 나란히 선다 (`.mt-mat-list.is-cards`); 카드 아래에 게이지 몫 (+n%)과 남는 사본 수.
- 2026-12-21 태클 범위와 공 잡는 범위 (the user's "온라인 대전에서 수비 태클 범위 노란색 원으로하고, 공잡는 범위도 노란색 원"): 직접 조작하는 경기에서 내가 조종하는 선수 둘레에 노란 원이 뜬다. 상대가 공을 가졌을 때는 태클이 닿는 범위 (`live-sim.js TACKLE_R` 2.3 m, 채운 원), 아무도 공을 갖지 않았을 때는 공이 잡히는 범위 (`CATCH_R` 1.7 m, 점선 원). 내 팀이 공을 가졌을 때는 뜨지 않는다. 조작법 카드에 한 줄로 적혀 있다. 범위 값 자체는 바꾸지 않았다.
- 2026-12-21 큰 필드 (the user's "필드 가로, 세로 1.5배, 골대 세로 1.5배로"): 직접 조작하는 경기의 필드가 157.5 x 102 m, 골대가 18 m (`live-sim.js FIELD_K` 1.5; 전에는 105 x 68 m, 골대 12 m). 페널티 박스와 선들도 같은 비율로 커졌다. 선수의 크기와 속도는 그대로다. 함께 맞춘 것: 포메이션의 깊이와 수비 위치 한계 (x 1.5), 수비하는 쪽이 공 쪽으로 좁히는 정도 (선수 사이 간격이 전과 같게), 압박하는 선수가 공 가진 선수의 앞길로 뛰는 것, 골키퍼가 막는 범위 (골대 대비 전과 같게 x 1.5). 컴퓨터끼리 8경기: 경기당 골 6.1 -> 5.0, 슛 21.6 -> 7.8, 태클 24.9 -> 14.8. `LIVE_VERSION` 10.
- 2026-12-21 카메라 (the user's "필드가 한 화면에 다 안담기는데 그게 맞아", "경기시 사용하는 카메라 클로즈업도 여기에 긁어와서 사용"): 화면은 전과 같은 넓이 (115 x 74 m)만 보여 주고 공을 따라간다 (`live.js` `.lv-world`를 옮긴다: `camFor`, `camMove`, `camFollow`; 공이 가는 쪽으로 조금 앞서고 부드럽게). 골문 34 m 안에서는 일반 경기 장면처럼 가까이 당긴다 (`CAM_ZOOM` 0.84; 움직임 줄이기에서는 당기지 않는다). 이름표, 게이지, 플레이스타일 로고는 필드와 함께 움직인다.
- 2026-12-21 화면 밖의 우리 팀 (the user's "화면 내에 없는 우리팀 선수는 화살표로 표시 이름이랑 같이"): 화면에 없는 우리 팀 선수마다 화면 가장자리에 그 선수 쪽을 가리키는 노란 화살표와 이름이 뜬다 (`offMark`, `paintOffs`, `.lv-off`). 화면에 들어오면 사라진다.
- 2026-12-21 일시정지 (the user's "경기 중에 일시정지 추가"): 직접 조작하는 경기에서 머리줄의 일시정지 버튼이나 P로 경기를 멈춘다. 두 사람 경기에서는 두 화면이 함께 멈추고 누가 멈췄는지 뜬다 (`live-net.js pause`, 메시지 `pz`, `PAUSE_MAX` 한 경기에 한 사람 3번, `PAUSE_MS` 30초 뒤 자동으로 계속; 멈춘 사람만 계속할 수 있다). 컴퓨터와 연습은 원하는 만큼 멈춘다. `LIVE_VERSION` 11.
- 2026-12-21 목소리 세기 표시 (the user's "아직도 마이크 안됨"): 연결 코드에서는 잘못을 찾지 못했다. claude.ai 페이지 안에서는 브라우저가 마이크를 막으므로 (프레임 권한) GitHub 주소의 게임에서만 말할 수 있고, 안내 문구가 그렇게 말한다. 마이크 버튼과 상대 소리 버튼에 지금의 소리 세기 막대가 붙었고 (`live.js voiceLevels`), 상대가 마이크를 켰는데 소리가 오지 않으면 "아직 소리가 오지 않음"이라고 뜬다: 어느 쪽에서 끊기는지 보인다.
- 2026-12-21 리그별 보너스 표시 (the user's "드래프트랑 상점에서 산 팩 티어 따라 확률 좋아지는데 옆에 티어 각각 표시하게"): 드래프트 확률표 아래에 리그 다섯 개 (루키 ~ 레전드)의 리그 보너스 배수와 그 리그에서 에이스 이상이 나올 확률이 나란히 뜨고, 내 리그에 표시가 붙는다 (`meta.js #mt-odds-lg`). 상점 팩의 확률은 리그에 따라 달라지지 않는다 (팩 등급에 따라 다르다): 팩에도 리그 보너스를 넣을지는 사용자에게 물었다.
- 2026-12-21 랩의 말풍선 (the user's "랩이 가끔씩 말풍선으로 말하게"): 랩의 버튼 위로 가끔 (처음 25초 뒤, 그 뒤 70~130초마다) 한 줄짜리 말풍선이 7초 동안 뜬다 (`lab.js LAB_SAYS`, `pickSay`, `labSay`). 팁이거나, 저장 데이터에 맞는 한마디 (살 수 있는 팩, 오늘 남은 출전)다. 누르면 랩이 열리고 그 말에 딸린 질문의 답이 나온다. 랩이 열려 있을 때, 창이 떠 있을 때, 직접 조작하는 경기와 튜토리얼에서는 뜨지 않는다. 폰에서는 경기 결과가 떠 있을 때와 드래프트에서 네 장을 고를 때도 안 보인다 ('경기장 목록'과 카드가 그 자리라서, 2026-12-26).
- 2026-12-21 친구 접속 표시를 빠르게 (the user's "친구 목록도 온라인 인지 오프라인인지 빠르게 업뎃 되게"): 프로필 갱신 40초마다 (2분이었다), 마지막 갱신 뒤 100초까지 접속 중 (5분이었다), 게임을 닫으면 그 자리에서 "나감"으로 쓴다 (`profile.js publish` 의 `away`: 시간을 ONLINE_MS 만큼 앞당겨 쓴다. 브라우저가 쓰기를 끊을 수 있어 최선의 노력). 열려 있는 친구 화면은 15초마다 친구들의 프로필을 새로 읽고 바뀐 사람이 있으면 다시 그린다 (`social.js lookFriends`, `FRIEND_LOOK_MS`).
- 2026-12-21 마이크 소리 전달 (the user's "상대 마이크도 켜졌는데 소리 전달 안되"): 마이크를 켜면 소리 줄에 트랙을 바꿔 넣는 것에 더해, 열려 있는 데이터 채널로 연결 설명을 새로 주고받는다 (`live-net.js renegotiate`, 채널의 `\u0001rtc` 로 시작하는 말: 경기 쪽에는 전해지지 않는다. 둘이 동시에 하면 첫 offer 를 만든 쪽이 양보). 선이 스스로 세는 값 (`voice.stats()`: 보낸 소리 패킷, 받은 소리 패킷, 받은 소리 크기)을 1초마다 읽어, 상대 마이크가 켜졌는데 3초 넘게 아무것도 오지 않으면 연결 설명을 다시 주고받고 (4초 간격, 3번까지), 버튼 아래 줄에 어디서 멈췄는지 쓴다: "상대 소리가 도착하지 않음 · 다시 연결하는 중", "상대 소리 도착 · 재생이 막힘 · 화면을 한 번 클릭", "상대 소리 도착 · 소리가 매우 작음 · 상대 마이크 확인", "내 소리가 나가지 않음". 상대 소리 막대는 이제 그 값으로 그린다 (스트림에 두 번째 청취자를 붙이지 않는다). 상대가 마이크를 켜면 스피커 요소를 새로 붙인다. `LIVE_VERSION` 12. 실제 브라우저에서 확인하지 못했다.
- 2026-12-21 코인 내기 (the user's "동일한 코인 내기도 할수 있게", "그 경기할떄 돈은 선택해서 걸게 요청한 사람이", "트로피는 안걸게", "안거는거 0원도 지원하게", "코인 내기시 안끝나면 연장전", "연장전 끝나면 페널티킥 하는데 막는것도 할수 잇게 방향 선택해서 시간 준다음에", "3초정도 둘중에 한명 선택못하면 무조건 가운데로 날라가거나 서잇게"): 직접 조작하는 1대1 (온라인 대전 탭의 신청, 친구의 친선 경기)을 신청하는 사람이 신청 창에서 금액을 고른다 (`live-net.js BET_CHOICES`: 내기 없음 · 1,000 · 5,000 · 10,000 · 50,000 · 100,000, 내 코인보다 큰 금액은 고를 수 없다, `live.js askBet`). 게임 코인만이고 실제 돈은 없다. 금액은 신청 (`inv.b`)에 실려 가고, 받는 쪽은 금액을 보고 수락하거나 거절한다 (코인이 모자라면 자동 거절 `why: 'poor'`). 두 브라우저는 연결할 때 금액이 같은지 확인한다 (`hi`/`go` 의 `b`, 다르면 `reason: 'bet'`).
  - 내기 경기 (금액 > 0)는 친선 경기처럼 기록과 트로피가 없다 (드래프트 팀의 출전도 쓰지 않는다). 킥오프 때 각자 금액을 낸다 (`save.coins -= bet`, 경기 중에 게임을 닫으면 낸 코인은 돌아오지 않는다 = 패배). 끝나면 이긴 쪽이 두 몫을 받는다 (+금액), 진 쪽은 받지 않는다 (-금액). 상대가 나가면 승리, 내가 나가면 패배, 연결이 끊기면 그때 점수 (동점이면 돌려받는다). 각 브라우저가 자기 저장만 고친다.
  - 내기 0 은 지금까지와 같다 (온라인 대전: 코인과 트로피 보상, 친선: 변동 없음). 직접 연결이 안 될 때의 자동 경기는 내기 경기에는 없다.
  - 승부가 나야 하는 경기 (`live-sim.js createMatch({ decide })`): 정규 시간이 동점으로 끝나면 연장전 `ET_SECONDS` 90초 (먼저 넣는 쪽이 승리, 처음 킥오프하지 않은 쪽이 킥오프), 그래도 동점이면 승부차기 (`phase: 'pens'`). 킥마다 찰 쪽과 막을 쪽이 동시에 위 / 가운데 / 아래를 고른다 (W·↑ / 스페이스 / S·↓ 또는 화면 버튼, `PK_PICK_S` 3초, 그 앞에 차례를 읽을 1.2초). 둘 다 고르면 바로 찬다. 못 고르면 가운데 (공도 가운데로, 키퍼도 가운데에). 방향이 같으면 막힘, 다르면 골. 5번씩, 그 뒤는 한 번씩 (앞선 쪽이 승리), 10번씩 차도 동점이면 추첨 (아무도 고르지 않는 두 사람을 위한 끝). 고른 방향은 킥이 보일 때까지 상대 화면에 가지 않는다 (`pkSnap`). 입력은 `{ k: 1..3, kn: 킥 번호 }` (다른 킥의 입력은 받지 않는다). 결과는 `onEnd` 의 `win` (이긴 쪽) 과 `pk` (승부차기 점수).
  - 화면: 헤더 "코인 내기 N", 시계 자리에 "연장" / "PK", 승부차기 판 `#lv-pk` (점수, 지금까지의 킥 ● ×, 차례와 남은 초, 버튼 셋). 실제 브라우저에서 보지 못했다. 금액 목록, 연장 90초, 10번 뒤 추첨은 내가 정한 값이다.
- 2026-12-21 마이크 상태를 경기장 위에 (the user's "여전히 안되", "아무것도 안뜸"): 버튼 옆 줄은 좁은 헤더에서 잘려 보이지 않았다. 마이크가 하나라도 켜져 있는 동안 경기장 왼쪽 위에 `#lv-vnote` 가 뜬다: "내 마이크 켜짐 · 보낸 소리 N / 상대 마이크 켜짐 · 받은 소리 N / (멈춘 곳)". 숫자는 선이 센 소리 패킷 수다. 실제 브라우저에서 확인하지 못했다.
- 2026-12-21 상대 소리 자동으로 키우기, 마이크를 켠 동안 내 노래 끄기 (the user's "아 소리가 매우 작아", "일단 소리가 매우 작음 문제 해결", "참고로 소리 갈떄 노래 소리는 안가게"): 상대 소리는 오디오 그래프 (`live.js voiceGraph`: 분석기, 게인, 리미터)를 거쳐 나온다. 최근 최고 크기가 `VOICE_PEAK` 0.35 가 되도록 1배에서 `VOICE_GAIN_MAX` 12배까지 키운다. 그래프에 소리가 실제로 보일 때부터 그래프가 재생하고 스피커 요소는 소리를 끈 채 붙여 둔다 (그래프가 조용한 브라우저에서는 요소가 그대로 재생). 키운 배수는 경기장 위 표시에 뜬다. 내 마이크가 5초 넘게 거의 조용하면 표시에 "내 마이크에 소리가 거의 안 들어옴 · (장치 이름) · 윈도우 소리 설정의 입력 장치와 음량 확인". 마이크를 켠 동안 내 쪽 배경음은 꺼진다 (`app.holdMusic`): 스피커에서 나온 노래가 마이크로 들어가 목소리와 함께 가지 않게. 끄면 다시 나온다. 실제 브라우저에서 확인하지 못했다.
- 2026-12-21 경기장 위 마이크 상태 표시를 뺐다 (the user's "이거 안뜨게" → "경기장 위 마이크 상태 표시"): `#lv-vnote` 와 그 글을 지웠다. 소리가 멈춘 곳을 말하는 문구는 버튼 옆 줄 `#lv-vsay` 에만 남는다 (좁은 헤더에서는 잘린다). 상대 소리 자동 키우기와 마이크를 켠 동안의 노래 끄기는 그대로다.
- 2026-12-21 선물: 트로피 (the owner's "J4Q622여기에 50만트로피 추가"): `logic.GIFTS` 의 선물이 카드 대신 `trophies` 를 가질 수 있다. 그 계정의 게임이 로그인된 채로 열릴 때 한 번, 가진 트로피에 더해진다 (`gift-20261221-1`: J4Q622 에 500,000). 알림 "선물이 도착했어요: 트로피 +500,000".
- 2026-12-21 베스트 VII 하루 출전 15경기 (the user's "베스트 XI 하루 10에서 15회 출전 가능으로"): `league-data.js BESTXI_DAY_MAX` 10 → 15, 화면의 "하루 10경기" 문구도 15 로.
- 2026-12-21 경기 장면의 골키퍼가 늘어나지 않는다 (the user's "왜 이렇게 골키퍼가 길어져;;" on a picture of a keeper drawn twice as long): 자동 경기의 장면 (`highlight.js`)에서 다이빙하는 골키퍼의 몸을 진행 방향으로 1.6배 늘려 그렸는데, 선수가 커지는 것처럼 보였다. 몸은 그대로 두고 두 장갑이 몸 앞으로 모이며 뻗는다 (`GK_REACH_X`, `GK_REACH_Y`). 헤더 때 슈터가 잠깐 고르게 커지는 것은 그대로다.
- 2026-12-21 튜토리얼 창 끌어서 옮기기 (the user's "마우스로 드래그 해서 위치 이동할수 있게"): `#coach-card` follows the
  pointer when it is held anywhere but on its buttons (after `COACH_DRAG_START` 4 px, so a click moves nothing), kept
  `COACH_DRAG_EDGE` 6 px inside the window (`coachDragPos`), and stays where it is let go for the rest of that
  tutorial (class `is-moved`, inline left/top; `is-drag` while held). A new tutorial starts at its usual place.
- 2026-12-21 칭호 시스템 (the user's "칭호 시스템 활성화 시키기"): until now the only 칭호 was the last 베스트 VII goal's
  (정점의 감독), which next to nobody reaches. `logic.TITLE_DEFS` = eleven titles, each tied to one achievement, lowest
  first: 새내기 감독 (first) · 수집가 (alb30) · 케미 장인 (chem100) · 우승 감독 (cupWin) · 주전 감독 (lgReg) · 에이스 감독
  (lgAce) · MOM 수집가 (mom4) · 도감 박사 (albAll) · 스타 감독 (lgStar) · 레전드 감독 (lgLeg) · 정점의 감독 (bx119). A title
  is had once its achievement's reward was taken (`save.ach.claimed`) or it is in `save.titles` (`titlesOf`), so
  rewards taken earlier count at once and no save is rewritten. The reward rows and toasts in 미션 name it (meta.js
  `rewardOf` falls back to `logic.achTitle`; "칭호 획득! …" with the fanfare). Which one is worn: `save.social.title`
  (absent = the best one, `TITLE_NONE` '-' = none shown, or a title I have; `setTitle`, `titleChoice`, `titleList`);
  `titleOf` = the one worn, and everything that showed the 칭호 before (lobby chip and tile, 베스트 VII band, profile,
  share image, the published profile) shows that. 내 프로필 has "칭호 고르기" (`[data-act="title"]`, social.js
  `chooseTitle`: rows `.so-ttl[data-ttl]`, the ones not earned locked with their achievement's text). The names and
  the choice of achievements are mine; the user has not confirmed them.
- 2026-12-22 보내 준 스킬 묶음에서 적용 (the user sent two packs of Claude Code skills by other developers,
- 2026-12-22 "관중 함성도 있으면 쓰고 아이콘도": (1) `sfx/crowd-cheer.wav` (the same pack, CC0) plays once when **I** score in a hand-played match (`app.js SAMPLES.cheer`, `live.js` after the net sound); it is one short cheer, not the running crowd noise that was taken out on 12-21, and nothing plays when the rival scores. (2) `game/tabler.js` holds the pack's 24 Tabler icons (MIT, `game/TABLER-LICENSE.txt`), written by a tool from the path numbers only; `tabler(name, size)` draws one. Used on the match screen (일시정지 / 계속하기, 조작법, the clock, the three touch buttons, 다시 연습) and on the 온라인 토너먼트 screen (the line under the title, the prize line). The lobby tiles, logos and playstyle marks stay the game's own drawings.
- 2026-12-22 third pack (Claude-Game-Quality-Addon: 13 audit skills by other authors, read as notes only; nothing of it is in the repository and nothing of it was run). From its checklists: (1) **골대**: a shot that crosses the goal line within `POST_R` (0.6 × `FIELD_K`) outside a post is the event `post`, not `miss` (`live-sim.js postAt`, `POST_BOUNCE` 0.72, the ball leaves away from the goal mouth); the screen says "Post!", `sfx/metal-clang.wav` (the second pack, CC0) plays, and the camera shakes at half a goal's strength. An older build that receives `post` shows nothing for it, so `LIVE_VERSION` stays. (2) **화면 흔들림과 번쩍임** has its own switch on the 조작법 card (`#lv-fx`, `settings.shake`, kept only as `false`; `LiveScreen.fxOn()` = the switch and not the system's reduce-motion): it turns off the camera shake and the white flash at a goal.
  "저기서 적용할거 적용", "이것도"; the packs are reference only, kept outside the repo, nothing in them is run). Read
  against the hand-played match: the fixed step, the swept ball, the eased camera with its look-ahead and bounds were
  already as those notes ask. Changed: (1) helper roles keep their player (`live-sim.keepRole`, `ROLE_KEEP` 2.5 m,
  `st.hp`): the presser, the cover and the one who goes for a loose ball no longer swap between two players about as
  far away, tick by tick. (2) a press kept for a pass on its way (`FIRST_TIME_S` 0.5 s, `st.buf`): a pass or shot
  pressed while a pass is still coming to my player is played the tick he has the ball; any other press without the
  ball is the tackle it was. (3) the stretch the ball covers in a tick ends at a goal line: a keeper beside its way
  behind the line no longer takes a ball that is already in. (4) the picture shakes a little at a goal, a save and a
  power shot (`SHAKE`, `SHAKE_MS` 420, `SHAKE_M` 0.9 m, `shakeAt`; the camera only, off with motion reduced).
  (5) three recorded effects from the second pack (`game/sfx/ball-kick.wav`, `net-swish.wav`, `whistle.wav`: CC0,
  plinkfx; `sfx/SOUNDS-LICENSE.txt`): `app.js SAMPLES` plays `kick` (a shot), `kickSoft` (a pass), `net` (a goal, with
  the old jingle), `whistle` (kick-off and full time) through the same master and 소리 switch, quietly; where the file
  is not there (the one-file version) the old effect plays. `app.sfxWarm()` loads them when a match opens. These three
  files are the only audio I have put into the repo and the pages, at the user's word; the pack's crowd cheer is not
  used (the user took every crowd sound out on 2026-12-21), nor its other sounds or its icons (the game draws its
  own). Never heard by me: the volumes are set low from the files' measured peaks.
- 2026-12-21 이름과 패배 시 코인 (the user): "여기서 왼쪽 이름을 오른쪽으로 바꾸고 오른쪽은 제거" on a picture of the two
  cards: the four-player tournament is called 온라인 토너먼트 everywhere the player reads it (card, room, invitations,
  match title, 랩), and the automatic 온라인 토너먼트's card (`onlineIntroHTML`, `#st-on-go`) is no longer drawn. A run
  entered before can still be played to its end (its section is headed "이전 토너먼트 (자동 경기)"); league.js keeps
  the rules. "경기장 1~3은 패배시 건거의 1배, 4~6은 건거의 2배, 7~9는 건거의 3배 잃게 돈" was built the same day and
  taken out again an hour later on the user's "아 그냥 1,2,3 배 하지마": a defeat costs the fee, as before.
- 2026-12-21 온라인 4강 토너먼트 (the user's "4명이서 온라인으로 4강 토너먼트도 할수 있게"): four people in the game
  right now play 준결승 1, 준결승 2 and the 결승, every match a hand-played live match that must have a winner
  (`createSession({ decide: true })`: 연장전, 승부차기). `game/cup4-net.js` (no DOM): the lines `{ y: 'inv' | 'yes' |
  'no' | 'go' | 'off' | 'res' }` (`cleanCup`), the bracket (`createCup`, `pairOf`, `applyRes`, `myNext`, `champion`),
  `tossWinner`, `matchOutcome`. The lines travel as call lines through the 우편함 (kind 'duel', `{ y: 'cup', m: t, c }`;
  `cleanCall` keeps them, `createCalls` hands them to `onCup` and sends them with `sendCup`); a tournament match's
  call carries the tournament id (`t`) and is answered by the room without a question. `game/cup4.js`: the
  경기장's 온라인 대전 tab has the card `.st-cup4` / `#st-cup4-go` → the host ticks three of the accounts in the game
  (`.c4-pk`, `#c4-pick-go`) → each is asked (rings like a 대전 신청) → all three yes within `CUP_JOIN_MS`: the host
  draws the bracket and sends it → view `cup4` (the room: `#c4-say`, `.c4-tie[data-r]`, `.c4-side`) → in every pair
  the first one calls after `CUP_CALL_DELAY_MS` (`cupCall`), tries again for `CUP_RETRY_FOR_MS` while the rival's
  last match is still on the screen → both tell the result to the other three (a result is taken from one of that
  match's two players, the first one heard) → the two winners play the 결승. Leaving the match or the room = out
  (the rival goes through, 부전승); a rival who does not come within `CUP_RIVAL_MS` loses; two browsers that cannot
  be connected draw lots (the same on both sides); a match that never began is set up again `CUP_REPLAYS` times.
  참가비 (the user's "우승 보상 넣기", 2026-12-21; a free prize could be farmed by four accounts leaving on purpose, so
  the prize is the fees): the host chooses `CUP_FEES` 0 / 1,000 / 5,000 / 10,000 / 50,000 / 100,000 in the chooser
  (`[data-fee]`, only what they can pay); the invitation names it (`b`; an invited player who cannot pay answers
  'poor'); each of the four pays on entering the room and the champion's browser adds `cupPrize` = four fees.
  Leaving gives nothing back, and the player is told so. No 트로피, no record. The amounts and the winner-takes-all rule
  are mine. The tournament lives in the page: a reload, or leaving the room or a match for any other screen, leaves it
  (also while the next match is being connected: the call is taken back and the rival goes through at once), and the
  next start of the game says what it cost (pass-1 fix, 2026-12-22). In a tournament no other invitation is taken. 랩 answers "4강". Tests:
  `tests/cup4.test.js`, the four-browser check in the play-through, a `decide` session in live.test.js.
- 2026-12-21 온라인 대전은 트로피가 걸리지 않는다 (the user's "그리고 코인을 내기한는거지 트로피 내기 아니야", 승리 코인 +500,000 · 트로피 +500,000 이 보이는 화면과 함께 "만 코인 걸었는데 왜 이래" → "천코인"): 직접 조작하는 1대1 은 내기 금액이 0 이어도 리그에 기록되지 않고 코인 보상과 트로피 변동이 없다 (`live.js`: 사람끼리의 모든 경기가 `friendly`, `fromFriends` 가 어느 화면에서 왔는지 말한다; `G.startLiveDuel` / `finishLiveDuel` 은 더 불리지 않는다). 오가는 것은 건 코인뿐이다. 위 코인 내기 항목의 "내기 0 은 지금까지와 같다 (온라인 대전: 코인과 트로피 보상)" 은 이것으로 바뀌었다. 온라인 대전 카드는 "코인 내기: 신청할 때 금액 선택 · 내기 없음 가능 / 승리: 건 코인을 모두 가져감 / 트로피: 변동 없음" 을 보여 준다. 직접 연결이 안 될 때 대신 하던 자동 경기 (`G.playDuel`, 코인과 트로피 보상)는 화면에서 뺐다: 이유와 오류 코드만 알린다. 경기가 끝나면 점수는 경기 화면에 남고 "온라인 대전으로" 로 돌아간다. 온라인 토너먼트는 그대로다.
- 2026-12-21 관중 소리: 같은 날 합성음으로 넣었다가 ("응원 효과음도"), 주인이 넣는 파일 재생으로 바꿨다가 ("관중 소리 뺴", "내가 넣게"), 사용자의 "그냥 관중 소리 기능 뺴"로 기능을 모두 뺐다. 게임에 관중 소리는 없다. 다시 넣지 않는다. (사용자가 올린 `game/sfx/crowd.mp3`는 쓰이지 않는 채 저장소에 남아 있다: 사용자의 파일이라 지우지 않았다.)
- 2026-12-21 베스트 VII의 절반 규칙 삭제 (the user's "이거 삭제, 즉 반으로 하지마", "입장료와 보상은 절반" 배지 아래): 베스트 VII도 입장료를 전부 내고 상금, 트로피, 컵 보상을 전부 받는다 (`league-data.js BESTXI_HALF` false, `league.js halfPrize / halfCount`가 그대로 돌려준다). 경기장, 스페셜, 토너먼트, 온라인 대전, 온라인 토너먼트 모두. 절반을 말하던 배지와 문구는 사라졌다. 하루 10경기 제한 (경기장, 스페셜)은 그대로. 규칙 테스트는 옛 절반 규칙으로 돈다 (`__LAB_LEAGUE_LEGACY__`).
- 2026-12-22 1차 수정 (pass 1 of the overhaul: bug fixes; ours, not the owner's words). Every place above marked "pass-1 fix, 2026-12-22" belongs to it. No save field was added or changed. New localStorage keys: `lab-dreamteam-save-v1:backup`, `lab-dreamteam-save-v1:backup-info`, `lab-dreamteam.live-beat`, `lab-dreamteam:calls`.
  - **드래프트.** 보너스 페널티킥과 승부차기의 키퍼 방향 확률을 0.32 / 0.36 / 0.32로 바꿔 세 방향 모두 성공률이 약 64%다 (`logic.js`, `league.js` `PK_DIVE`). 놓을 수 있는 MOM 카드가 없으면 MOM 스핀 버튼이 기다리고 티켓은 그대로다. 카드를 놓을 때 뜨는 "케미 +N"은 카드 아래 숫자와 같은 팀 케미 변화다. 포메이션 창에서 3-2-1은 늘 "추천", 마지막에 쓴 것은 "지난번". 페널티킥 창을 닫으면 포커스가 페널티킥 또는 경기장 출전 버튼으로 간다.
  - **직접 조작 경기.** `LIVE_VERSION` stays 12.
    - 보는 방향: a player is drawn with `live.js faceDeg(h)` = h × 2 + 90 (all fourteen ran backwards). At an outfield player's feet the ball is drawn `BALL_AHEAD` 0.85 m further ahead than the match has it, and the name tags `TAG_UP` 1.1 m higher (drawing only).
    - 받는 선수 (`live-sim.js` `RECEIVE_S` 0.9 s, `meeting`, `receive`; ball state `rcv`, `into`): while a pass is on its way to the steered player he runs to where he meets the ball soonest (a through ball: into its space as before) and the stick only says where he goes from his first touch. The hand has him back at the touch, after 0.9 s (a long pass: 0.3 s after the ball should have been with him), or when the stick is turned right round since the pass and does not point at the ball; from then on a team-mate goes for the ball too.
    - 머리줄: the buttons never shrink; in a short row the keys line, the mode's name and the words of the voice buttons go (picture and level stay), on a phone 일시정지 and 조작법 are pictures. On a tall phone the tutorial's card stands under the touch controls during such a match, clear of the pitch and of the leave button.
    - 나가기: the back button and the logo ask the same question (`liveBusy()`, `askLeave()`); it closes by itself when the match ends. Every way out settles the stake, tells the tournament's room and says what it cost. Closing or reloading the page sends the leave (`pagehide`): the rival wins at once and the next start says "지난 코인 내기를 중간에 나가서 패배 · 코인 -N" once. A running match between two people writes localStorage `lab-dreamteam.live-beat` every 2 s (`{ t, k: 'bet' | 'cup' | '', n, left }`); while that is younger than 10 s, another tab neither forfeits the match nor speaks of it. Stakes, 참가비 and prizes move on the newest save (`moveCoins`). A match screen that cannot be built counts as leaving, so a tournament never waits for it.
    - 상대 팀 확인: before the start the host looks up the guest's team (`fairTeam`: names and styles from the cards, no more OVR than the card can have with five stars, the mean at most 1.5 above the invited 경기력). No real line-up: the word `{ y: 'team' }`, then `bye`; nothing starts and nothing is taken.
    - 경기 끝: the guest believes `end` only after an 'over' picture and when its own clock is within `END_EARLY_MS` (3 s) of a whole match, else the match is void: the stake comes back, a tournament match is played again. `MATCH_SECONDS` is therefore part of what two browsers must agree on (a change needs a new `LIVE_VERSION`). After the end the picture stands still and the keys belong to the page again.
  - **온라인.** New exports: `cloud-firebase.js` `LEASE_TTL_MAX`, `CLOUD_EVENT`; `profile.js` `codedName`, `createProfiles().useNewest`; `inbox.js` `watchDays`; `world.js` `hiddenAccounts`, `hideAccount`, `HIDDEN_TEXT`, `doubtful`, `WORLD_DOCS`, `WORLD_AHEAD_MS`; `hub.js` `takeNewest`, `keepFriendNames`. The new Firestore Rules in docs/02-systems/firebase.md count only once the owner has published them; the game works under the old and the new ones.
- 2026-12-22 성장 곡선 (the owner's "내말은 고점에 도달하기 너무 쉬워 어느 순간부터", then "6~8주로 해", "훨씬 더 많이 하는걸로 하루 기준",
  "베스트 VII는 게임 규칙이잖아 15번 제한은 그걸 왜 바꿔"): a player who drafts about 20 times a day (each team its one match) and plays
  the 15 베스트 VII matches reaches the 레전드 리그 in 6 to 8 weeks; one who plays 3 drafts + 10 matches is in the 스타 리그
  within two months and moves on every week. Fees, prizes, 추천 오버롤, pack prices and odds, 승리 팩 waits, the 15 matches, the
  강화 chances and copies and the starting coins are the owner's and stay. This stands over the parts of the 2026-12-21
  entries it names. The owner's answers of the same day: 도감 "그대로 두고 별 도감 추가", the opponents "조금씩 달라지게", the same
  tournament again "강해지게", the numbers "'1억 8,400만'처럼 표시". Everything else below is ours.
  - **리그 기준선** (`league-data.js LINES`): 주전 10,000 (as before) · 에이스 1,000,000 · 스타 30,000,000 · 레전드 170,000,000, in the unit of that day; 50 · 5,000 · 150,000 ·
    850,000 since 2026-12-23 (next entry) (100,000 /
    600,000 / 2,500,000 on 12-21, `LINES_1221`). What a match pays in 트로피 is unchanged. Most of it comes from the 15 베스트 VII
    matches, so somebody who plays those and drafts little is hardly later at the top (about 8 weeks): drafts are for
    cards and stars. The 레전드 line was 200,000,000 for a day; since 2026-12-23 it is 170,000,000, so that the careful player and the
    one who opens packs all day are there within eight weeks too (the owner's "6~8주로 해").
  - **트로피 표시**: "1억 8,400만" and the like for a day; whole numbers since 2026-12-23 (next entry).
  - **기존 저장**: `rebase` (`normalizeLeague`) moves the 트로피 of a save onto the new lines once, with the same league and the
    same share of the way to the next one; above the old 레전드 line the surplus stays the same number, under a line (the
    80 % buffer) the same share of it. `league.ln` = 22 marked a save that was moved (23 since the next day). A profile in the
    shared store carries `b` = 22; one without it is shown moved. Gifts of 트로피 (`GIFTS`) are worth what they were on the day they were promised
    (`addGiftTrophies`).
  - **An older build in another tab** takes the newest save over, drops the keys it does not know and promotes by its own,
    lower lines. So the save keeps a note where every build since 12-20 keeps it, as one more id in `social.noticeSeen`:
    `ln22-l<league>-p<highest league>-s<highest season rank>-g<별 도감 goals taken>` (`logic.js writeNote / readNote`). A save
    that comes back without `ln` but with the note is counted on today's lines, is in the league it had (or in a higher
    one that its 트로피 reach there), and has its season rank and its claimed goals. No 공지 may be named like it.
  - **상대의 그날 전력** (`OPP_FORM` 5; it stands over "경기 별 기복이 거의 없게" of 2026-12-20): the opponent of a stadium, special or
    tournament stands up to 5 above or below the listed strength, drawn with the match, so results vary more than
    before: at one's own level about one match in ten is lost. The card shows the range (`league.oppRange`, "상대 전력
    102~112"). How goals fall between two given strengths is unchanged.
  - **따라오는 상대, back in a softer form** (`RIVAL_FROM` 2, `RIVAL_FOLLOW` 0.8; it was off since 12-21): up to the 추천 오버롤 a
    team meets the listed strength; above it, from the 주전 리그's stadiums up, the opponent takes back four fifths of the
    lead. What it follows is what the team is worth on the pitch (`league.js worth`): the 경기력 of the typical team
    (`WIN_CURVES`) that wins as often against the same opponent. So a team's chance hangs on its worth alone and every
    star raises it, by about a point (in 5 대 5 a star may change who plays); two weak cards on the bench of 5 대 5 win
    nothing. The nine 추천 오버롤 stay 75 ... 115 and those of the specials and tournaments stay too: at them a team wins
    about 75 % in the first two leagues, 67 % in the 에이스 리그 and 58 % above (`REC_WINS`; 72 % everywhere before), so
    the opponents stand 5, 4 and 3 under them.
  - **예상 승률 of the very team** (`league.teamOdds`, `teamCupOdds`, `sim.matchOdds`): worked out from the goals' own odds over every
    squad and every form, for the chosen team's lines, chemistry and stars, in 5 대 5 and 케미 2배 too.
  - **강화 비용** (`logic.enhCoins`, `ENH_STEP_COINS`): ★1 2,000 and ★2 4,000 as before; from ★3 on by the OVR a star brings:
    레전드 200,000 / 1,000,000 / 2,500,000, 스타 160,000 / 800,000 / 2,000,000, 에이스 120,000 / 600,000 / 1,500,000, 주전 80,000 /
    400,000 / 1,000,000, 루키 40,000 / 200,000 / 500,000 (6,000 / 8,000 / 10,000 for every card before). The 거래소's 상한선 did not
    move, so a ★4 or ★5 sells there for far less than making it costs.
  - **자동 베스트 VII**: the search for the lineup no longer takes one that is not better than the automatic lineup that
    stands (`syncBestXI`); before, a star could lower the 평점.
  - **토너먼트를 하루에 여러 번** (`CUP_DAY_STEP` 3, `league.cupDay`, `save.league.cd`, `run.up`): still no limit; every further run at the
    same cup on one day, with whatever team, meets opponents 3 stronger, the next day starts again. The tab and the
    card say so, and the card's 추천 오버롤 and 우승 확률 count it. A run keeps its opponents past midnight.
  - **날짜** (`league.js turnDay`): the 베스트 VII's 15 matches and the tournament runs are counted per date and the last 40
    dates are kept, so a device whose date is moved to and fro has 15 matches for each date once.
  - **레전드 시즌** (`SEASON`, `league.syncSeason / seasonInfo / seasonLog`, `save.league.sn`): one calendar month in Korean time, January
    2027 the first (what is played before counts for it). It counts from the 15th match of the month on; a month with
    fewer changes nothing. The rank is the most 트로피 above the 레전드 line in the month: 브론즈 0 · 실버 250,000 · 골드
    600,000 · 다이아 1,100,000 · 챔피언 1,750,000 (a 200th of the numbers of 12-22, see the next entry). When it is over, half of what stands above the line stays (never
    under it; nothing else is touched), once however long the player was away. Ranks are kept (the last 24; the 기록실
    shows 12 with their 트로피), 골드, 다이아 and 챔피언 leave a 칭호 for good (`TITLE_DEFS` `season`). The stadium screen says "매달 1일 새
    시즌 · 레전드 기준을 넘은 트로피만 절반으로"; at 챔피언 it names the way to one's own best season. The end is told in a toast, or
    in the result of the match that found the month over (`seasonEnd`). A clock that is wrong for a moment costs
    nothing: one that shows a time before the game had seasons is not believed, and a season closed by one that ran
    ahead is opened again (`sn.u`). Profiles carry the season they are due for (`s`), so somebody who stays away does
    not stand above the others after it.
  - **별 도감** (`logic.totalStars`, `st100 / st200 / st300 / st360 / stAll`): the 84 cards come together in days for somebody who
    plays this much, their 420 stars take months. Five goals with MOM 티켓 and 카드 선택권, the last with the 칭호 별 도감 박사;
    the 도감 band shows "별 n/420".
  - Tests: `league-balance.test.js` (tables, odds against the engine, stars, saves), `season.test.js`, `growth.test.js`
    (simulated players, `growth-bot.js`). `tools/measure-rec.mjs` measures the curves (96,000 matches a point were used).
- 2026-12-23 트로피 단위 (the owner's "현재 트로피에서 얻는거 모든 수단의 트로피양과 잃는 모든 거의 트로피 양 /10 왜냐하면 1억대로 가면 보기 좀 그렇고 숫자
  전체 표시하게", then "아 1/100", "숫자만 100/1", "트로피 거기서 또 1/2로"; [DEC-0022](docs/99-decisions/DEC-0022-trophy-unit.md)): a new unit, not a new
  balance. Every 트로피 amount is a 200th of what it was (`league-data.js TROPHY_UNIT`); coins, fees, chances, packs and the 15 matches stay.
  - **Lines** 0 · 50 · 5,000 · 150,000 · 850,000 (`LINES`; a league is lost under 80 %: 40, 4,000, 120,000, 680,000). **Season ranks** 0 ·
    250,000 · 600,000 · 1,100,000 · 1,750,000 above the 레전드 line.
  - **A match**: win / loss at the nine stadiums 3/1, 25/12, 100/50, 200/100, 400/200, 800/400, 1,600/800, 2,500/1,250, 3,200/1,600; the four
    specials 1,000/500, 1,000/500, 2,600/1,300, 4,500/1,500 (`trophies`, and `lose` for what a loss takes: the fee's worth).
    Tournaments, the run's total after each round: 3/4/8, 63/94/188, 250/375/750, 2,500/3,750/7,500, 3,750/5,000/11,250, 5,000/6,250/12,500.
    온라인 토너먼트 by league: 3/5/10, 20/40/80, 80/160/320, 250/500/1,000, 320/640/1,280.
  - **Whole numbers**: a win is rounded up, a loss down but never under 1, a total down. Only the first two stadiums, the first two
    tournaments and the 온라인 modes of the 루키 리그 are touched by it.
  - **Shown** (`trophyText`, `trophyChange`) as the whole number everywhere: "850,000", "+3,200", "−800"; never 만 or 억. 받은 상금 in the 기록실 too.
  - **What people own** is divided too, so everybody keeps the league and the way made in it. Only the 레전드 line moved besides (200,000,000
    would be 1,000,000): in the 레전드 리그 the surplus above the line stays, under it (the 80 % buffer) the share of the line; who stands
    between the two lines is in the 레전드 리그 after the next win (a stadium match promotes only when it is won). `league.ln` = 23 marks the
    unit in the running game. `rebase` is one chain: first amounts →
    lines of 12-21 → lines of 12-22 → this unit; the log's rows and the season's numbers are divided with it.
  - **The stored save** (localStorage, the cloud copy, a backup code) stays in the numbers of 2026-12-22 with `ln` = 22: `logic.storedSave`
    → `league-data.storedLeague` multiplies the 트로피, the log's rows and the season's numbers on writing, `migrate` divides them on
    reading, and every total comes back exactly. So a tab with an older build finds a save of its own kind and wins, loses, closes a
    season, takes a gift and writes its profile rightly; nothing can be divided twice, and going back to an older build costs nothing.
  - **Profiles** (`profiles/<account>`) keep the numbers of 2026-12-22 and `b` = 22 (`SHARED_BASIS`, `sharedTrophies`), whatever build writes
    them: older builds read them as before, and the 순위표's `orderBy('tr')` has one unit. `readProfile` shows the new one. No change of
    the Firestore Rules.
- 2026-12-23 선수 등장 (the owner's "스타, 레전드 선수 뜰떄 애니메이션 더 개선", "드래프트에서 스핀할떄마다 기존에 없는 새로운 카드가 1장이상
  나올씨 그 선수 애니메이션 나오게", "여러개 나오면 오버롤 가장 높은거 하나만 보여줘", "기존의 스타, 레전드 카드 등장 애니메이션을 이걸로 대치하고 등급별로 더
  화려하게", "카드 대신 선수 애니메이션 경기 만들떄 사용한 애니메이션 활용", "뒤에 선수 카드 잇고 앞에 선수 서있게", "포지션 => 연구실 => 선수 얼굴 이순으로",
  "나이 뺴"). One entrance for all five grades (`game/walkout.js`, dialog `#walkout`, class `is-<tier>`); it replaces the long reveal of
  12-21, whose 학년 clue and `PLAYER_YEARS` are gone.
  - **Whose.** A spin or a reroll: of its four cards those that are not in the 도감 yet and every 스타 / 레전드, of these the one with the highest OVR
    (level: the higher grade, then one the team has a place for, then the first; `rollPick`). None: no entrance. A new card says "새 카드", and
    "자리 없음" beside it when the team has no free place for him: he comes all the same, the user's rule is the highest OVR of the new ones. A
    루키 to 에이스 who came in already in this draft and was not taken lets the others go first. Shop packs and 승리 팩 as before: the best
    스타 or 레전드 (`walkoutPick`). The save is written before it plays. 스카우트 and 카드 선택권 keep their reveal.
  - **What.** 포지션, 연구실 (its mark in its colour; both names on plates, and the 포지션 stays on its plate while the 연구실 stands there, at
    least 0.35 s), his face close up as the light comes over it, and he stands before the right edge of his large card. He covers less than a
    fifth of it: OVR, name, playstyles and result can be read there, so beside the card stand only the grade and "새 카드". While the clues stand
    he is a shape against the light and plays: every position has two movements in every grade (`PLAYS`; by the card's id, but never the same one
    twice running: `moveOf`), such as a shot or a curled one into the net before us, a slide or a header, a dive or a punch. The gap between the
    letters stands where his head is, the camera goes with him, and on an upright window all of him stays in the picture. With the 연구실 the light
    finds his kit. Where he is shown from somewhere else (`cut`) a slanted slab shuts the picture and opens it again; who lay on the grass is glad
    on his knees. He is the man of the hand-played match (`game/walkout-man.js` moves the bodies of `view/actors.js`, `view/figure.js` draws them):
    same kit and number, no face, as everywhere. His look goes by the person (`lookKey`), so his three cards show one man; the match still asks by
    card and place and takes the same key when `face.js` comes.
  - **One length for every grade** (2026-12-25, the owner's "팩이나 드래프트에서 선수 등장 애니메이션이 레전드급으로 나머지 카드도 다 길게"; before it
    only a 레전드 had all of it, and a 루키 was before his card after 1.5 s). `WALKOUT_MS`: floodlights strike one by one, he comes out of the tunnel
    with 포지션 and 연구실, a beat of dark and silence, light through a crack, his great moment slowed down, he is glad, his face, his card: 6.5 s
    until the last picture, 5.2 s more until it closes by itself (0.7 s while the guide of the first draft is up); a pack is slower by `PACK_PACE`.
    There is no short entrance any more, also not for him who came in already or has no free place. What a grade has more of is `MEANS` and `SOUND`:
    lamps, a fuller stand, sparks, rays, haze, flashes, louder sounds, its colour; the gold rain and the fountains only for a 레전드. 루키 to 에이스 play
    the movements of `PLAYS.mid`, 스타 and 레전드 those of `PLAYS.top`.
  - **Presses.** It cannot be skipped (the user's "그리고 스킵 안되게"): no press, key or 뒤로 does anything until he has stood before his card for
    0.4 s (`closes`, "눌러서 계속"); then one closes it. A press while the reel turns (바로 공개, a key, the reel) ends only the turning: whoever is due
    comes in all the same, so every 스타 and 레전드 does, owned or not (`due`, draft.js). After the entrance the player's presses do nothing in
    the draft for 0.45 s, and 0.3 s longer with each more (`hold`, draft.js), a press while the cards turn only opens them, and the focus goes to the
    box of the cards, not to 리롤: a pick and a reroll cannot be undone. Nothing plays with reduced motion or 빠른 공개.
  - **A pack** lays the card that had its entrance open from the start, without a second fanfare; the others turn over.
  - **How.** One clock and a plan of steps with cues (`walkoutPlan`, `filmAt`), two canvases with the words and the card between them
    (`game/walkout-stage.js`; `layoutOf` has the places for every window). Its sounds are voices of `snd/synth.js` (`MADE` in `snd/sounds.js`), the ball's
    are the match's. `warmWalkout` paints a small one out of sight when the draft screen opens, and once the card and the words at their real size,
    because the first ones cost a graphics card half a second. The sweep of light over the card is drawn on the front canvas.
- 2026-12-23 로비와 계정의 선수 사진. The 베스트 VII board stands in the hero's middle and the photo at its right. A 대표 선수 drawn before the
  photo stood there for an afternoon and was taken out ("그냥 로비 캐릭터는 삭제"). Every account shows the head of a player as its round picture
  (`avatar.js`, `man.js headPicture`) in the 순위표, 친구, 우편함, 채팅, 프로필, 거래소 and the rival lists: the player chosen in 프로필 선수
  (`save.social.face`, a person I have a card of), else the 대표 선수 (`logic.starCard`); the profile document carries it as `fc` (a card id), and an
  older profile shows the strongest card of its 베스트 VII. No cards: the first letter. No change of the Firestore Rules.
- 2026-12-23 **A copy served by this computer never signs in to the players' store** (`cloud-firebase.js onThisPC`: localhost, 127.*, ::1): the
  game's own tests had left accounts in the 순위표. `profile.js top` leaves those out by their name and all seven cards.
- 2026-12-23 로비의 대표 선수와 프로필 선수 (places and other accounts: the entry after this one stands over it; the user's "포메이션 왼쪽 옆으로 하고 그 옆에 서있는 대표선수 넣기" and "프로필 대표 선수
  얼굴로 설정되게 또는 직접 바꿀수 있게"). The 베스트 VII board stands at the hero's left, beside 거래소 and 친구 (`--xi-l`); between it
  and the right side stands the 대표 선수 (`logic.starCard`, canvas `#lob-man`, `man.js standIn`): drawn by the match's own `view/figure.js`
  in my kit with the shirt number and hair they have on the pitch, breathing, a foot on the ball (a keeper holds it), still with reduced
  motion, thirty pictures a second only while the lobby is up. A press opens 베스트 VII. An upright phone has no room for them. The ball
  and the leg of hero.webp fade out behind them. My round picture (lobby chip, my profile) shows a player's head instead of the first
  letter: the 대표 선수, or the one chosen in 프로필 선수 (the picture on my profile; `save.social.face` = a person id, only of a person I
  have a card of, absent = the 대표 선수). Other accounts keep the letter: the choice is not written to `profiles/`.
- 2026-12-23 포메이션 다시 가운데, 계정마다 선수 사진 (the user's "뒤에 선수 보내고 포메이션 다시 가운데로 로비", "뒤쪽 사진 선수 안빼고 선수 3D뒤로
  가게" and "순위표나 이런거 같은 계정 프로필을 볼수 잇는 곳도 다 선수 사진으로"). The 베스트 VII board is in the middle of the hero again. The
  대표 선수 (`#lob-man`) stands at its right, above 전체 채팅 and 순위표, in front of the photo, which is whole again. Before the first draft
  one of the squad without a number stands there. An upright phone, and one held sideways that is under 340 px high, has no room for them.
  `game/avatar.js` draws the round picture of every account: 순위표, 친구, 우편함, 전체 채팅, 거래소, 친선 경기, 온라인 토너먼트.
  `accountHTML(uid, name, { size, friend })` gives the head where the profile is known and else the first letter with `data-av`;
  `watchFaces(app)` (app.js, once) reads the missing profiles together, each account at most once a minute, and puts the heads in;
  `avatarHTML(name, { face })` is the badge alone, `myHTML(app)` mine. The profile document has the field `fc` = the card of that player
  (`logic.faceCard`, '' without one). `readProfile().face`: `fc` when the account has that card, else (a profile of an older build) the
  strongest card of its 베스트 VII. A phone held sideways under 800 px wide leaves out in the lobby what does not fit: the 전체 채팅 icon,
  the small line of 플레이, and the 트로피 amounts of the league steps but the one I am in.
- 2026-12-23 Match screen, sizes (`live.css`): fingers on a screen wider than high (a tablet) have the controls whole on the first screen, also
  with the row of the voice buttons (`--lv-pads`, `--lv-talk`), without the help line; the help line names no keys on a touch screen; the
  box of the 승부차기 is as wide as what it holds, on an upright phone up to 340 px with its three buttons sharing the width.
- 2026-12-23 A phone held sideways (`live.css`, max-height 519 px, landscape, coarse pointer or no hover): the pitch is the whole screen; the
  scoreboard, 뒤로, 일시정지, 조작법, the stick and the buttons lie on it, and step aside for the help card, the pause, 승부차기 and the end.
- 2026-12-23 가로채기 also works for the man a hand steers: 0.4 m past his white circle he takes a pass of the other side (`PS.cutHand`). Men the
  game leads are as before.
- 2026-12-23 3D heads in the match (the user's "경기 자체에 선수 얼굴 넣어", "모든 애니메이션에 얼굴 나오는 선수"): every man of a match wears the head of his
  player, seen from 360 sides, every single degree (the user's "360방향", 2026-12-23), and in joy, and his skin on arms and legs (`view/heads.js`, pictures and `faces-list.js` in `game/faces`; `turnBig` is
  fetched for a near view only). Heads are as large as the drawn ones ("머리 키우지마").
  A sheet (`turn`, 9 x 8 cells, 1152 x 1024) holds 71 really drawn views: calm every 5 degrees while the face is seen and every 10 behind (54; both sides drawn, nothing mirrored),
  joy every 10 from 80 left to 80 right (17). The degrees between are made from their two neighbours on the graphics card (`view/between.js`), pushed along the ways in
  `faces/<ID>-ways` (16 x 16 points a cell; its blue holds the edge of each head). At most three new small ones in one picture; without a card the drawn views alone. No face stands alone on the picture any more: near the
  camera it is the man himself. After a goal the picture goes near twice: first the scorer and his mates, his back and his number to us ("골시 뒷모습 보이게"), then (GOAL_S.face, since
  2026-12-24 again: "득점시 2차 카메라 확대도 다시 넣어") to his head and shoulders while he turns round to us (`actors.js TURNS_S`).
- **The close-up must not stop the picture** (2026-12-24, the user's "얼굴 확대할떄 렉"): the large face of the scorer is asked for at the goal itself (`show.js` begin → `match-view.js` soon → `heads.js` sharpHead
  with the size the camera ends at), not when the camera is there. The file is fetched and unpacked row by row off the page's own time (`rowsOf`), never cut from an `Image` or from the whole unpacked sheet: the first held the
  picture up for 0.8 to 1.5 s, the second for 0.1 s. His views of the turn are made ahead (`TURN`). A page opened from the disk (one-file build) keeps the old way.
- 2026-12-25 Eyes (`view/gaze.js`, the user's "실제 축구처럼 플레이할때 자연스럽게 고개회전하고", and before it "이동방향을 바라봤다가 공방향 바라봤다가 반복"): every man looks
  somewhere at every moment (`SEES`), as a footballer does. Picture only: the match does not know of it, and nothing in it is changed.
  - Without the ball: at the ball most of the time; once in 2.6 to 3.9 s (`ROUND`, every man his own) over the shoulder the ball is not on, in the middle nearly
    every time, or at the opponent he marks; when he runs a look along his way; under a high ball that is not for him at the place where it falls. Who gets a pass looks
    once at the man he may play it on to, or over his shoulder, and has the ball in his eyes again long before it is there. Who goes for the ball sees nothing else.
  - With the ball: down at it on the touch (at full speed on every other touch), up between: at a free mate (for a hand: the man its pass would find, `next`), the goal within 46 m,
    who stands in his way, his way. A leg drawn back: first the goal, then the ball. At the kick the head is over the ball until 0.18 s after the contact, then it follows. A
    match does not say beforehand that a kick comes (its wind-up is 0.07 s): a replay does (`ahead`, `aheadOf` in `tape.js`), there he sees the goal or his man 0.95 to 0.36 s before it.
  - The keeper has the ball in his eyes always, but when he holds it: then he looks for a mate. After a chance missed (`chanceOf`: near miss, wood, save) he who had it sees the goal, then the
    ground, his mates look at him; after a goal all look at the scorer, the beaten ones at the ball in the net, the ground, each other. `stare` (the scorer turns round to us) and `chin` go before all.
  - The neck (`NECK`): a quick start and a soft landing, 60 degrees at about 290 a second, never by itself over 510 (over 573 not even when the chest takes the head along); what it looks at it holds 0.25 s at least; what moves less than 7
    degrees is followed by the eyes alone; 74 degrees from the middle of the chest at most, then the chest comes along (`twist`), and in a sharp turn the head goes first (`actors.js SETS_OFF`, `OWL`).
    Header and dive keep their own tilt (`moves.js` nod). All follows from the ticks of the frames, never from the clock on the wall.
- **How the men move** (2026-12-25, the user asked for the movement of the big football games; the principle only, all numbers and code are ours). `view/gait.js` says where the feet are, `view/motion.js` how the body goes
  over them, `view/motion-data.js` holds the numbers (8 KB; fitted by us to open motion capture, credits in `game/MOTION-CREDITS.txt`), `view/actors.js` joins them, `view/moves.js` keeps the acts. Picture only: the match does not
  know of it, the same seed gives the same match, and a command is seen in the next picture as before.
  - Steps: eight measured gaits from a stroll to a sprint and backwards, mixed by speed (a body does at v / 1.5 what a real one does at v: the pitch is 1.5 times as large) and by the angle between his way and his chest. A foot
    that is down keeps its spot of the grass; one that comes down has no speed left against it. With the ball his better foot reaches out for it.
  - Weight: the lean is made by where the feet are put (`m.put`): outside of a curve, before him when he stops, behind him when he sets off; short quick steps and lower hips then. Trunk and hips go on springs that are worked out, not
    added up, so 60 and 144 pictures a second show the same. The hips stay where the match has him.
  - Acts: what he was runs out into the act with the speed it had (`goOver`), legs first, trunk and arms later. The leg that strikes goes one way from where it is to the ball and is there at the contact (`strike`); how far it goes on
    follows from the speed of the ball and its direction (`through`), and he lands on it.
  - A kick with less than 0.1 s to its contact has no swing back: leg and arms go straight there (`strike`, `armsOn`). With more time the leg goes back first, as in the entrance of a player (`walkout-man.js`).
  - The hips do not sit down for a leg in the air: a foot that is too far comes nearer (`Body.reach`), and for a foot that stands they sink at 2.8 m/s at the most (`SINKS`).
  - A jump (`leap`): his feet are his own steps until he takes off; one leg trails, the other knee goes up, after the contact both come forward under him, and his own steps take over when he lands (`flies`).
  - Contact: shoulders that meet (nearer than 1.35 m, closing at over 2.4 m/s) throw both men away from each other by speed and build; beside each other they feel for each other with an arm.
  - Everybody has his own way (`ownWay`): between two of eleven measured runners by a hash of his id, his build and OVR; small lasting differences. Late in the match all run a little heavier (`m.worn`), a good one less.
  - Who waits shifts his weight, moves his arms and now and then a foot. "Reduce motion" makes the swaying smaller; whom the picture does not show keeps his arms still, his feet go on.
- **Four mends** (2026-12-25, the user's words in brackets), all on top of the entries below:
  - ("리플레이때 웃다가 표정 기본 표정으로 바뀌어서") Who has been glad after a goal or at the end stays so until the match goes on, also when his arms are down (`m.glad`, view/actors.js; `Mien.go` wants joy for `glad` and `mood`).
  - ("득점시 얼굴 클로즈업시 화질 깨짐") The large sheet of the man the camera is on its way to is kept for 10 s (`HOLD_MS`, view/heads.js); three of them at once, two on a small device; its rows in joy come first.
  - ("목에 있는 초록색 선", "이상한 이 원형 모양 이거 삭제해") Nothing round is laid on the neck or the shoulder: no ring, no hole, no collar. The neck of the picture goes into the shirt, cut off at the edge of the cloth and never above the chin (`neckline`, view/figure.js, `underChin`, view/heads.js); the sleeve's dark edge begins at nothing below the shoulder (`edgeOf`).
  - ("얼굴 실제 비율에 맞게 좀만 더 작게", 2026-12-25) The head is 0.37 m of his body high, hair to chin (`HEAD_H`; 0.43 before). Its height to its width is the photo's own (measured: four men, 1 % apart on average).
  - ("머리나 몸에 이렇게 테두리 없게") No black round heads and bodies; the edge of a tilted head has the soft alpha of the drawn one (`rim`, view/between.js).
- **One browser, one account** (2026-12-25, "똑같은 계정이 2개인 문제"): cloud-firebase.js remembers its uid in `lab-dreamteam-account-v1`. When the browser's store of the sign-in cannot be read, it looks again and then waits (problem `away`)
  instead of signing up anew; the ranking hides the older double of the viewer's own profile (`once`, profile.js). Nothing is deleted on the server.
- **Faces that act** (2026-12-25, the user's "슈팅할떄나 이럴때 얼굴 애니메이션 퀄리티 높게 만들어"): `view/faces-act.js` says for every man of the match which expressions he wears and how strongly (`Mien`,
  `j.mien` = effort, shout, regret, lids, joy, 0..1): a shot = brows gather, whole effort from before the contact to 0.1 s after it, then breath, then hope; headers, tackles, dives, falls, sprints, penalties, goals
  (joy and shouts by turns, regret of the others), what an event does to a man (`Actors.hear`: missed, post, saved, ball lost, penalty), a call for the ball, a blink every 2 to 6 s whether he stands, walks or runs, and about every second time he throws his head round. It goes by the time of the match, so a
  replay in slow motion shows the same face slower; at most 0.25 of an expression in one picture; two expressions at most, together one face; no two men in step. "Less motion" (움직임 줄이기): weaker, no turns of joy and shout.
  Picture only: the match does not know of it.
  Pictures of a player for it (`faces-list.js`, all or none; `actBig` may be missing): `act` (9 x 8 cells of 128 px: effort, shout, regret, shut lids x 17 views, 80 left to 80 right; cell = 17e + k), `actBig` (384 px),
  `actWays` (between the views, as `ways`), `actMove` (32 points a cell, 16 to 64 allowed: the way of every point from the calm face to that expression, (value - 128) / 7 units, read in the middle of the way; blue = when that
  point changes from one picture to the other; a 9th and 10th row, if there, the same for joy). The card pushes the points and lays the pictures over each other afterwards (`between.js` FLAT_FACE), so a mouth opens and lids come down;
  from 68 to 80 degrees round it fades to the calm face. They come after all the calm heads, one man after the other, in small pieces; each man has one picture of his own for it (at most 4 made anew in one picture), large
  cells only for the men sharpHead asked for, and only of the expressions they wear. Without a card: the drawn view of the strongest expression over the calm one. A player without these pictures is drawn as before.
- 2026-12-23 Eyes (`actors.js watch`, the user's "이동방향을 바라봤다가 공방향 바라봤다가 반복"): who runs looks along his way (0.55-1.1 s) and at the ball
  (0.7-1.5 s) by turns, the man with the ball ahead and down to it; who stands, acts, or has the ball coming at him watches the ball. The head turns
  through every angle between, first the head and then the body, never further than 1.45 rad from the chest we see, and does not swing with the shoulders.
  Whose pass it is (`ball.to`) keeps his eyes on it. Picture only: the match does not know of it.
- 2026-12-23 Replay (`show.js replay`, the user's "리플레이 골대가 반대로 나오는 문제"): every replay is seen from the side of the match, so the ball goes
  into the same goal again. The picture from the stand opposite is gone; the three pictures are close beside the ball, wide with the goal in it, at the goal mouth.
- 2026-12-23 Packs (`walkout.js packPick`): shop packs and 승리 팩 have the entrance of a draft spin: the new card with the highest OVR, and every 스타 and
  레전드 also when owned; packs opened one after the other show 루키 and 주전 short from the second on. In packs as in the draft he wears his own
  3D head, and turns it through every angle: to both sides as he comes out, round to us when the light meets his face, to his card and back while he
  stands (`walkLook`, `faceLook`, `standLook`; the user's "팩에서도 고개 자연스럽게 회전시킬수 있으면 다시 얼굴 써", which ends the plain head of the same day). The
  first picture waits in the dark for his head, 2.5 s at most (`HEAD_WAIT`), so that he has it from his first step on; the entrance of a pack goes at 0.74 of the
  speed of the draft (`PACK_PACE`, the user's "팩 애니메이션 좀 느리게").
- 2026-12-23 The men of the computer (친선 경기 against 컴퓨터) have the heads and the names of seven players who are not in my team (`faces.js cpuFaces`, id `cpu2:KH3`): the user's "상대 얼굴도 경기시에 되게". Other rivals are cards and have their own.
- 2026-12-25 The players on the cards keep the mouth shut (the user's "선수 카드 사진은 입을 다물고 있게"): `men/` drawn again, nothing else of the cards changed.
- 2026-12-25 The user: "키퍼아닌 애가 키퍼하는 듯 상대 AI가 포지션 경계가 없는 문제". `cpuFaces` now picks by position (a keeper in goal and only there, the others in their own line while there are enough). `live-shape.js` SHAPE: `mouth`/`mouthW` (the ground in front of our goal is the keeper's, but for a man who has his opponent there), `lane`/`laneBy`/`follow` (pressing, covering and marking go to the man of that lane; a marker hands his man over), the man who waits up front stays on his side. Measured over 12 matches of the computer against itself: outfield men in the goal mouth 1.4 % -> 0.3 % of a defender's time, wide midfielders on the wrong side 16 % -> 7 %, goals a match 3.5 -> 3.4.
- 2026-12-23 Shift and the dribble (the user's "shift 누르는거 처리되는데 드리블 안되는 경우"): the press of the run key is one dribble and waits (`live-move.js
  GO_KEPT_S`): while the key is down and 0.35 s after, it begins as soon as an opponent is there to be passed, the wait of the last dribble is over
  and he has the ball under control. A kick or the lost ball ends the waiting. Before, it counted only in the very tick of the press.
- 2026-12-25 The broadcast (`view/direct.js`, the user's "실제 축구 중계 처럼 선수 얼굴이나 경기화면 보여주고 클로즈업"): one director says what is seen while the ball rests:
  a face (head and chest), a man from the knees up, two men, the stand, a slow piece of the match again; hard cuts between them, a slow push in inside them, a strap with name and
  what he did. Whoever is shown stands three quarters to us, with room over his head and where he looks to, and nobody else is cut by the edge. `WAYS` has the ways to tell a moment; never the
  same twice running.
  - Played by hand (연습, 친선 against 컴퓨터, 경기장): while the ball is played the picture stays the match, always. After a great save, a big chance missed or the wood (`worthOf` >= `GREAT`) the match
    waits when within 8 s a keeper has the ball in his hands: at most 1.75 s of story and 0.7 s of the wide picture, which runs up to the point where it waits. Not oftener than every 25 s of the
    match, 5 times at most, not in its first 4 s nor its last 16 s, and not when a key went down in the last 0.3 s or a kick is being gathered. Any key, a direction too, any finger or button ends it at
    once; the ball is live 0.4 s later. `createPractice().hold(ms)`: no step is made meanwhile, 2.7 s at the longest whatever the picture does; the same seed stays the same match.
  - Two people: nothing waits. Told only in stops that are there anyway: 연장전 (1.3 s the main man, or he who made it level; then wide), 승부차기 (after each kick whom it belongs to, from 0.5 s after
    it until it is shown; never over the choice).
  - Scenes that play by themselves (`reel.js`): every other build-up begins near the man on the ball (1.3 s, wide again at least 2 s before the moment, or at once when the ball gets away); after a save, a miss
    or the wood one or two shots; now and then the other side of a goal; between the halves the stand with the score. A touch or a key goes on.
  - A save or a miss is looked for whose rebound does not go in while the scene still runs (`reel.js search`): a goal the stored match knows nothing of was seen before.
  - The end of a match against the computer (연습, a 친선 경기 with a friend who is not there, a waiting match of the 경기장): 2.3 s the winners and one of the beaten, 3.2 s the best man, then the result (`live.js lastStory`; until this day the
    match screen never asked for that scene). Booked is before it, any key or touch goes to the result at once. Between two people the result comes as soon as before: there is no such scene.
  - The game has no throw-in, corner, foul, free kick, half time or substitution: nothing is told of them.
  - With the eyes (`gaze.js`): who is seen from near looks where the story wants and not at the ball; in regret his chin is down first and comes up from it (`looks[].up`), and when the match
    is back he looks as any man of it. No close-up is shown before the large face of its man is here (`MatchView.sharp(i)`): it is waited for up to 0.8 s of the keeper's rest, then the slow piece is
    shown instead, or nothing. Two men are one picture only beside each other and near enough. At the end nobody stands before the best man, and the ball lies on the grass.
- 2026-12-25 Close-ups from drawn sheets (the user's "표정 클로즈업 안좋음 화질이", "온라인 경기도 화질 좋고 자연스럽게 하면 상관없어", "리플레이처럼 화면 넘어가는 효과도 넣어 클로즈업시", "갑자기 보여주지 말고 리플레이처럼 점점 확대하게"):
  - Since 2026-12-25 a man's expression is shown by the camera of the match itself, as after a goal: `view/direct.js` nears() goes to him from where the picture is (`GO`), whoever stands before him steps aside, and in a match that waits leave() goes back without a cut (`held`: actors.js goes on from where it stood). Behind the blade only out of a replay, across more than GO.reach metres, or between a slow piece and a man. When the camera has reached him (`PICTURE.after`) his close-up from `closeups/` fades in over the match in the same place and size and goes on nearer (`frame.near.a`); on the way back it fades into the match again. Without a picture that is ready the camera alone shows him. More often since 2026-12-25 (this replaces the older numbers of `HELD`, `HOLD_MOST_MS` and "a keeper has the ball in his hands"): a 연습 waits up to 2.9 s (3 s at the longest), every 9 s at the most and 12 times, from a chance of `HELD.worth` on, whenever `isCalm(f)`; a key held for running neither prevents it nor ends it before `HELD.keep` s, a pass or a shot that is gathered ends it at once. After every goal the close-up of the scorer follows the second zoom (`GOAL_S.pic`) until the replay.
  - Goal reactions (2026-12-25). The second push begins at 1.62 s or later for a longer celebration and follows the scorer's head from its position on the pitch. At 2.32 s or when both the routine and photo are ready, the portrait takes over the projected position, height, lean and facing. The background is the same pitch and players, defocused without the scorer. The clock of the replay and restart is unchanged. On slow connections the on-pitch arms continue if the portrait misses its window.
  - `goalGesture` selects the action from the scoring history. 역전골 and 결승골 get two clenched fists, 만회골 gets two beckoning pulls with a focused face, 동점골 one pumping fist, 선제골 one index finger, 멀티골 two fingers, 해트트릭 three, 추가골 a wave. The score takes priority over milestones when behind, equalising or turning the match around. `view/goal-hands.js` uses the card player's rig rendered into six strips of eight poses. No new sheet per player. Own goals and reduced motion keep their previous behaviour.
  - `view/closeup.js` shows `game/closeups/<person>-<mood>-<hash>.webp` (moods joy, regret, focus; the list is `closeups-list.js`, written by the maker's `pack.py`; 'hope' takes joy). One sheet serves 'face' and
    'half'. The grey shirt is dyed with the kit through the mask (red cloth, green trim) with its pattern. The man stands on the upper third with room before him; the shot begins far and goes nearer over 1.15 s (`NEARER`).
  - Between two pictures of a sheet (15 a second) nothing is faded over a standing one, that showed two rows of teeth and two pairs of brows: `view/closeup-step.js` pushes both to where every point is at this very moment
    and mixes them then, on the graphics card, as `between.js` does for the heads. How everything goes from picture to picture lies beside each sheet (`<person>-<mood>-f-<hash>.webp`, `move` and `reach` in the list, 32 x 32 places a
    step), measured by the maker's `flow.py`, which runs after `pack.py`. Without a graphics card: one picture after the other with a very short fade.
  - A white shirt stands under white where the light is as usual, so that its folds are seen (`dye`, `pale`); stripes go a little with the folds. The number in the strap has the colour of the shirt he wears, a keeper's too.
  - Where the score lies over the stage (a phone held sideways) he is framed in what is free below it (`cover` of the match view, `top` in `placeOf`).
  - The pictures of a story that is told or on its way are not let go, however long the match is stopped (`show.js keep`); a shot whose pictures are gone all the same is left out: never the little man of the match drawn
    large. A file that did not come is asked for again after 15 s (`AGAIN`), not in every picture. In a short shot (after a penalty) he is near sooner.
  - A key in the end scene ends all of it: no blade and no best man behind the result.
  - Behind him: this ground, painted small once per shot, softened and darkened by the canvas itself. A sheet is unpacked in a worker and let go some seconds after it was seen; at most three are kept.
  - The replay's blade covers every change of picture, to the close-up and back, in the matches one plays and in the scenes; with motion reduced there is a plain cut. Without a sheet there is no close-up of that man.
  - A match that waits (played by hand) is told by one shot of 1.6 s; the way with two faces of 0.8 s each is gone: he was cut off before the picture had come near. On a phone held sideways the stick and the
    buttons are not seen while a shot is on (`live.css`): they lay over his name; a finger on them ends the shot as before.
  - First use: the graphics card makes a program for each new way of painting, up to a tenth of a second each. So blade, strap and drawing are rehearsed unseen before the whistle (`Closeups.warm`, `show.js rehearse`).
  - `tools/build-single.mjs` takes the sheets into the one-file game only up to 10 MB of growth; above that the list is empty there and nobody is shown from near.
- 2026-12-25 The one-file game did not start ("Cannot read properties of undefined (reading 'length')"): of `export const A = .., B = ..` the build passed on only the first name. `declared()` reads them all; a test compares the names of every module.
- 2026-12-25 The large word of a replay (the owner's "리플레이 할떄 작은 다시보기 텍스트 대신 리플레이 글자 크게 잇는 템플릿만들어서 적용 HYPERLAB도 마찬가지"), `view/title.js` with `.sh-title` and `.sh-sign` in `highlight.css`:
  - One template: `TITLES` = { replay: 리플레이, hyperlab: HYPERLAB }. The blade of the cut stands over the stage and carries the word (two thirds of the stage's width, between two green cuts of the blade's slant), then
    it leaves and the replay is seen; meanwhile the same word stands as a sign in the upper left corner (28 to 42 px, the pill "다시 보기" had 13 to 15 and is gone from the match). An optional small second line: whose eyes these are.
  - `FORMS`: `full` before the replay of a goal, 0.6 s standing, taken from the end of the joy and the fast run-up; `short` before a slow piece of a chance, no earlier than a plain cut, gone before the ball is struck.
    `STOPS` and what is played on are as before. With motion reduced it fades where it stands, before a chance too.
  - Used at every replay: `show.titled(at, kind, { form, small })` = a cut with a word, `show.title.sign(kind, small)` = the sign ('' takes it away); a shot of the director brings its own (`titleOf`: 'slow' = 리플레이, or `title`, `small` of the shot).
  - Prepared before the whistle with blade and strap (`rehearse`); only transform and opacity move. The hint to skip lies under the blade. On a phone held sideways the sign stands under the way back.

### HYPERLAB과 득점 세리머니 (2026-12-25)

- 경기와 자동 진행에서 같은 리플레이 테이프를 사용한다. 득점자와 마지막 슈팅 선수가 일치하고 슛 전후 기록이 충분할 때만 일반 리플레이에서 HYPERLAB으로 전환한다. 선방 및 빗나간 슛의 슬로 모션은 조건이 맞는 장면마다 번갈아 골키퍼 또는 슈팅 선수의 시점을 쓴다. 자책골, 모션 줄이기, 기록 부족 시 기존 연출을 유지한다.
- 화면 왼쪽 위에 HYPERLAB과 선수 시점을 표시한다. **세리머니 이름은 하단이나 선수 아래에 표시하지 않는다.** 골 정보와 선수 이름은 유지한다.
- view/cele-list.js의 28명 개인 동작은 팩과 드래프트에서도 같다. 경기에서는 득점 기록과 선수 ID로 개인 11종과 단체 5종 중 동작을 정한다. 동점, 만회, 역전, 막판 리드, 대승, 해트트릭에 맞춰 강도와 동료 합류가 달라진다. 동료가 제시간에 닿지 못하면 개인 동작으로 이어진다.
- 포지션, 연구실, 동작, 얼굴, 카드 공개 순서를 유지한다. 선수별 동작이 있으면 등장 구간이 780ms 길어진다. 기존 빠른 공개와 모션 줄이기 설정을 따른다.
- 회귀 테스트는 tests/view-pov.test.js, tests/view-show.test.js, tests/view-cele.test.js, tests/walkout.test.js에서 확인한다.

### 폰: 이야기를 보여 주는 동안 조작부는 물러난다 (2026-12-26)

- 터치 화면에서 골(세리머니, 리플레이, HYPERLAB), 경기 전 등장, 연장전 알림, 경기 끝을 보여 주는 동안 스틱과 버튼을 숨긴다(0.14초). 가로와 세로 모두. `view/show.js hands()`가 무대에 `data-hands="away"`를 두고 `live.css`가 따른다.
  공이 살아나기 전에 다시 나온다: 골 뒤에는 `준비`와 함께, 첫 휘슬과 연장전은 늦어도 `HANDS_S` 0.45초 전.
- 숨은 동안 버튼은 눌리지 않는다. 스틱은 보이지 않아도 손가락을 느끼므로, 미리 얹어 둔 엄지가 휘슬과 함께 바로 듣는다. 경기 중 클로즈업(`cut`)은 전처럼 아무 곳이나 누르면 끝난다.
- 건너뛰기는 손가락 화면에서 96 x 44 px 이상이다. 왼손 배치에서 보이지 않는 스틱 밑에 있어도 눌린다(`live-input.js onSkip`).
- 골 뒤의 이음새(2026-12-27, 사용자의 "세레머니랑 리플레이, 하이퍼랩이 들어갈때를 좀만 더 개선해줘"). 순서와 길이는 그대로다. `view/show.js SEAM`:
  - HYPERLAB 앞에서는 공이 골망에 닿은 뒤 화면이 넣은 선수에게 다가간다(칼날이 마지막에 덮는 왼쪽에 선다). 다음이 누구 눈인지 보인다. 공이 아직 오는 중이면 HYPERLAB은 고개를 든 채 시작해 공으로 내려간다(`view/pov.js GAZE.open`).
  - 공을 짧게 몰고 넣은 골도 HYPERLAB이 끝까지 움직인다. 시간이 남으면 넣고 달려가는 모습을 더 보여 준다(`POV_NET.most`).
  - 이야기가 끝날 때도 칼날이 들어온다(`Director.remains`). 전에는 이름이 겹쳐 검은 화면으로 툭 끊겼다. 스틱과 버튼은 칼날이 지나간 뒤에 나온다(`UNDER_S`).
  - HYPERLAB 글꼴도 첫 휘슬 전에 미리 부른다.
  - HYPERLAB이 없는 골의 두 번째 리플레이는 전과 똑같다. 골 뒤를 더 오래 담는 만큼 테이프도 길다(`TAPE_S`).
  - 선방이나 빗나간 슛의 느린 다시보기는 칼날이 들어오기 시작하기 `SAVE_S` 0.1초 전에 그 순간에 닿는다. 장갑이 공에 닿는 것이 칼날에 덮이지 않는다. 길이는 그대로이고, 빨라져도 `LAB_RATE.shot`까지다.
- 리플레이와 HYPERLAB 표지는 화면이 바뀌기 `SIGN_OUT_S` 0.56초 전에 스스로 빠져나가고, 건너뛰면 화면과 함께 바로 사라진다. 다음 장면(킥오프) 위에 남지 않는다.

### 경기 시작: 두 팀이 걸어 나와 나란히 선다 (2026-12-26)

- 사용자: "처음 등장할때 경기장에 나란히 서는 것도 추가", "걸어나와서 나란히 서게". 첫 킥오프 앞에만 있다(직접 하는 경기, 온라인, 자동 경기). 골 뒤, 연장전, 승부차기 앞에는 없다.
- `STOPS.start` 8.5초(전에는 1.6). 위쪽 터치라인 한가운데 터널에서 두 줄로 나와(주장, 골키퍼, 나머지) 하프라인 좌우로 퍼져 14명이 한 줄로 서고, 카메라가 줄을 따라가며 한 사람씩 발밑에 포지션과 이름을 보여 준다(`names`, `match-view.js row()`; 좁으면 이름만). 휘슬 0.7초 전에 화면이 넘어가고 선수들은 킥오프 자리에 `준비`와 함께 선다.
- 명단은 줄 아래 잔디 위에만 뜬다(`underRow`). 얼굴도 몸도 가리지 않는다.
- `view/lineup.js`는 시간을 받아 자리, 방향, 시선, 카메라를 주는 순수 모듈이고 `view/show.js enter()`가 부른다. `view/tunnel.js`는 터널을 그린다. 걸음은 경기와 같은 `gait.js`다(`stroll`: 그려진 몸 크기에 맞춘 걸음).
- 그림일 뿐이다. 스텝 번호는 휘슬이 언제나 전과 같은 번호(`WHISTLE_AT`)가 되게 음수에서 시작하므로 같은 시드는 전과 같은 경기다. 그림에는 `soon`(휘슬 0.45초 안)이 하나 늘었고 `LIVE_VERSION`은 20이다.
- 건너뛰기, Enter, 패드 Back으로 바로 넘긴다. 온라인은 둘 다 눌러야 한다. 모션 줄이기에서는 걷지 않고 킥오프 자리에서 명단만 3.4초 보이고 스스로 건너뛰기를 누른다.
- 얼굴은 모두가 이미 받은 시트의 앞쪽 칸을 원래 크기로 쓴다(`heads.js frontHeads`). 14명의 큰 시트를 받지 않는다.
- 첫 그림은 화면 넘김 판이 걷히며 열린다. 14명 얼굴이 다 올 때까지 판이 덮고 있고, 길어도 `COVER_S` 0.9초다. 그래서 얼굴 없는 머리나 멈춰 선 첫 자세가 보이지 않는다.
- 열네 명은 첫 그림에서 이미 걷는 중이고 저마다 걸음의 다른 때에 있다(`gait.js underWay`). 터널 안에 있는 사람은 입구에서 멀수록 어둡다(`tunnelShade`).
- 스텝 번호는 휘슬 뒤에도 0보다 작을 수 있다(등장을 건너뛴 경기). 번호로 나머지를 셈할 때는 음수도 맞게 한다(`live-shape.js think`, `live-eyes.js viewOf`). 자동 경기의 장면(`reel.js attack`)은 0에서 센다.
- 이어서 하는 경기(`from`에 시계나 골이 있음)에는 등장이 없고 1.6초 뒤 휘슬이다. 늦게 열린 화면은 `START_TICK`부터 세어 상대와 같은 순간을 본다.
- 줄을 따라가는 동안 건너뛰기는 이름 아래(오른쪽 아래)에 있고, 작은 무대에서는 머리 위(오른쪽 위)에 있다.
- 자동 경기의 작은 무대(폰)에서는 명단이 두 줄로 줄어 줄 아래에 다 들어간다. 게임을 처음 켤 때의 소개 필름(`intro.js`)은 시간이 없어 등장 없이 시작한다(`reel.play way: false`).
- 관중은 `lineup` 소리로 맞이한다. 새 녹음은 없다. 테스트: `tests/view-lineup.test.js`. 경기만 보는 테스트는 `tests/tools/way-in.mjs short()`로 등장을 줄인다.

### 골대 기둥에 걸린 공 (2026-12-27)

- 몰고 가던 공이 기둥에 걸리면 공은 그 자리에 있고 선수만 달려 나갔다. 공의 임자가 그대로라 멀리 가도 아무도 찰 수 없었고, 경기가 끝날 때까지 그런 적도 있다. 이제 선수가 공에서 2.3 m(`live-ball.js LEFT_R`)보다 멀어지면 임자 없는 공이 되어 누구나 잡는다. 공은 옮기지 않는다.
- 더 가까이(1.35~2.3 m) 서서 킥을 누른 선수는 기둥 너머의 공을 기다리며 다리를 든 채 끝없이 서 있을 수 있었다(그동안 공은 아무도 못 뺏음). 이제 0.5초(`live-ball.js LATE_S`)를 기다려도 안 오면 킥은 없던 일이 되고 공은 임자가 없다.
- 직접 하는 경기에만 있던 일이다. 골, 슛 세기, 골키퍼는 손대지 않았다. 경기는 여는 쪽 브라우저가 셈하고 상대는 그림을 받으므로 `LIVE_VERSION`은 20 그대로다(옛 판이 경기를 열면 그 경기에는 옛 흠이 남는다).
- 시험: `tests/live-ball.test.js`(두 골대, 네 기둥).

### 온라인: 접속자 수와 읽기 (2026-12-26)

목표 "동시 접속자 20명 이상"에서 나온 것. 저장소의 무료 한도(하루 읽기 50,000, 쓰기 20,000)를 아끼고, 로비의 숫자가 거짓이 되지 않게 한다. Firestore 규칙은 바꾸지 않는다.

- **숫자는 맞거나 없다** (`presence.js`). 세는 창은 75초 그대로. 저장소가 75초(`PRESENCE_FRESH_MS`) 동안 답하지 않으면, 세기든 내 신호 쓰기든, 로비의 "명 접속 중"을 숨기고 답이 오면 다시 보인다. 전에는 한도가 끝나면 마지막 숫자가
  몇 시간이고 남았다. 기다림은 10초(`PRESENCE_WAIT_MS`)까지. 내 신호가 전해지지 않는 동안에는 세지 않는다(남들의 신호도 끊기는 중이라 숫자가 거짓으로 줄어든다). 세기에 답이 없을 때 문서를 대신 읽지 않는다.
- 답 없는 쓰기가 있으면 같은 문서를 또 보내지 않는다(`patientWriter`: 75초 뒤, 그다음은 두 배씩, 길어도 10분마다 한 번). 프로필 쓰기도 같다. 한도가 끝난 저녁의 신호가 쌓였다가 다음 날 한도를 한꺼번에 쓰지 않게 한다.
- 숫자는 보이는 곳(로비)에서만 10초마다, 돌아오면 바로 묻는다. 신호는 어느 화면에서나 30초마다 쓴다. 신호가 도는 세기와 겹치면 2초 뒤에 다시 보낸다. 지금 숫자는 `app.online`(모르면 null).
- **지금 있는 사람** (`profiles.online()`): 최근 75초 안에 쓴 프로필을 한 번에 묻는다(최대 100명, 20초 동안 다시 씀, 나도 들어 있음). 아레나, 온라인 대전, 온라인 4강이 쓴다. 온라인 토너먼트는 상대가 접속해 있지 않아도 되므로 순위표 그대로.
  프로필의 시각 `t`는 저장소의 시계로 찍는다: 기기 시계가 틀린 사람도 접속 중으로 보인다.
- **아레나 상대**는 추천 OVR에 가까운 다섯 명(`arena.js NEAR`) 중 한 명을 뽑는다. 가장 가까운 한 명이면 스무 명이 같은 사람을 불렀다. 라운드마다 지금 있는 사람을 다시 확인한다.
- **전체 채팅**: 접힌 줄은 마지막에 말한 세 사람(`WORLD_BAR`), 펼치면 서른 사람. 읽은 것은 10분(`WORLD_KEEP_MS`) 동안 기억하고 다시 펼치면 새 말만 묻는다. 남이 지운 말은 새 답에 없으면 사라지고, 오래된 말이면 10분 안에 사라진다. 내가 지운 말은 바로.
  답의 절반 넘게 보일 것이 없으면(빈 문서, 내가 숨긴 사람) 30개, 60개로 넓혀 묻는다.
- 재어 본 값(25명, 바쁘게, 흉내 저장소): 보고 있는 한 시간에 읽기 3,010 → 약 1,060(목록이 짧을 때), 5,396 → 약 1,890(가득일 때). 쓰기는 약 270 그대로. 시험: `tests/presence.test.js`, `profile.test.js`, `world.test.js`, `arena.test.js`.

### 오늘의 드래프트 (2026-12-26)

주인의 목표 "그 20명이 매일 접속하는 걸 목표로 하는거야"(2026-12-26)에서 나온 것. 하루에 한 번, 모두 같은 카드로 일곱 번 고르고, 그날 한 모두의 팀과 저절로 한 번씩 붙는다. 약 1분. 코인도 카드도 주지 않고 `save.day` 말고는 아무것도 바꾸지 않는다.

- **하루** (`day-data.js kstDay`): 한국 시각 0시에 바뀐다. 기기의 시간대와 상관없다. 0시 뒤 10분(`DAY_GRACE_MS`)까지 끝낸 전날 것은 그날 것으로 친다. 그때 그날의 순위가 최종이 된다.
- **카드** (`day-rules.js dayBoard(d)`): 포메이션은 날마다 돌고, 라운드 일곱 번에 카드 넷씩, OVR 합계 한도 하나, 조건 하나. 모두 날짜에서만 나오므로 서버가 필요 없다. 어떤 길로 골라도 끝까지 갈 수 있게 `roomOf`가 이번에 넣을 수 있는 최고 OVR을 준다(400일 확인).
- **오늘의 조건** (`TWISTS`, `twistOf(d)`): 일곱 가지가 일주일에 한 번씩 섞인 순서로 돈다. 이틀 잇달아 같은 것은 없다: 없음, 한 연구실은 셋까지, 같은 선수는 한 번만, 네 연구실 모두 한 명 이상, 한 연구실에서 넷 이상, 90 이상은 한 장까지, 80 미만을 두 장 이상.
  어떤 길로 골라도 한도와 조건을 함께 지켜 끝까지 갈 수 있는 카드만 열린다(`opens`; 700일 확인). 닫힌 카드는 까닭을 말한다(`whyCard`: "한도 초과" 또는 조건). 조건이 없는 날과 있는 날의 이기는 고르기가 다르다. 같은 선수를 두 번 넣는 것은 "한 번만"인 날 말고는 된다(베스트 VII와 같다).
- **팀 하나** = 숫자 일곱 자리(`'0312012'`). 이름, 번호, OVR은 나르지 않는다: 읽는 쪽이 카드를 다시 만들고 규칙에 맞는지 본다(`isTeam`).
- **경기와 표** (`meet`, `dayTable`): 두 팀은 한 번 붙고, 어느 기기에서나 같은 점수다(`playDay`, 씨앗 `day|날|팀|팀`). 승점 3·1·0, 골득실, 다득점, 케미. 다 같으면 같은 순위. 사람이 몇 명이든 연구실 네 팀(`labTeams`, "컴퓨터")이 함께 있다. 
  점수는 이 화면만의 셈이다(2026-12-26). 경기장의 엔진(`sim.js`, 그대로)은 힘이 비슷한 팀끼리 열에 아홉 번 2:2, 3:2, 2:3, 3:3을 내는데, 여기서는 팀들이 늘 비슷하다. 그래서 골의 수는 그날 운과 공격에서 상대 수비를 뺀 값에서, 누구의 골인지는 두 팀의 공격+수비에서 나온다. 한 팀 최대 5골, 골 넣는 선수의 비중은 엔진과 같다.
  60일 9명: 가장 흔한 네 점수가 92 % → 28 %, 하루에 보는 점수 3.7가지 → 7.7가지, 비기는 경기 약 절반 → 넷에 하나, 공격+수비가 높은 팀이 위에 선 것 78 % → 80 %. 고르는 버릇 넷 가운데 늘 이기는 것은 없다(열네 팀에서 평균 5.7~6.7위).
  최종 순위도 뒤늦게 움직일 수 있다: 폰이 꺼져 있던 사람의 팀이 나중에 실리면 표에 들어간다. 프로필은 본인이 쓰므로 고친 사람도 막지 못한다. 상이 없어서 그대로 둔다. `save.day`에 적힌 순위는 처음 본 것 그대로.
- **세 줄** (`day-lines.js`, `LINES_FROM`부터, 2026-12-27; 주인: "OVR 한계 한도가 정해져잇으면 전략싸움이 되어야되"): 카드마다 그날 힘을 보태는 줄이 하나 있다(공격, 중앙, 수비; 날짜 씨앗, 라운드마다 세 줄이 다 나온다). 힘은 `OVR - 70`과 케미 보너스. 내 공격은 상대 수비와, 중앙은 중앙과, 내 수비는 상대 공격과 붙고, 두 줄을 이기면 거의 이긴다(85 %, 짐 1 %).
  한도가 있어 한 줄에 몰면 다른 줄이 빈다. 누가 오든 가장 좋은 팀이 같은 날 83 % → 0 %(흉내 60일). 연구실 네 팀은 날마다 다른 작전이고, 시작 전에 어디가 약한지 보인다(`planWord`).
  새 규칙은 **날에서** 시작한다. `LINES_FROM` 앞의 날은 공개된 판과 도장(`2-ccetg1`)도 표도 같다. 그날부터 도장은 `stampOf(d)`이고, 옛 화면이 적은 줄도 읽는다(`reads`). 옛 화면은 새 화면 사람을 못 본다(연구실 팀과 옛 화면 사람만). **올리는 날보다 뒤여야 한다**: 올라가기 전에는 `tests/day-lines.test.js`가 오늘보다 뒤인지 보고 어긋나면 떨어진다. 그때는 `LINES_FROM`만 옮긴다(도장은 안 바뀐다).
- **고르는 동안의 세 줄** (`linesHTML`): 막대 셋, 연구실 네 팀의 맞서는 줄이 금으로, 이긴 팀은 로고가 켜진다. 앞선 것이 `NEAR`(3)까지면 반만 켜진다: 그만큼은 비긴 줄과 비슷하다(두 줄을 이겨도 하나가 1~3 차이면 42 %만 이겼다, 799경기). 맨 아래 줄 "두 줄 앞선 팀"은 두 줄에서 완전히 켜진 팀에 표시를 하고, 판 어디를 눌러도(`규칙`) 규칙과 막대 읽는 법이 나온다(`showRules`). 카드에는 그 카드가 보태는 줄과 값("수비 +29"), 아래에 다음 카드 넷이 작게(`soonHTML`). 끝난 뒤 표의 줄과 팀 창은 그 경기의 줄로 까닭을 말한다(`whyOf`): 골이 줄과 어긋나면 어긋난 대로. 누구의 줄인지 언제나 말한다("내 공격이 막혔고": 상대 이름 아래에서 상대 이야기로 읽혔다). 표에서 같은 문장이 두 번째로 나올 때는 가장 크게 갈린 줄을 숫자로 말한다(`whysOf`: "61 대 20, 내 공격이 뚫었어요").
- **까닭이 보이게, `LINES_FROM` 앞의 날** (`powerOf`, `dayTable`의 `str`): 경기가 정말로 쓰는 공격과 수비를 고르는 동안에도, 표에도, 팀 창에도 보인다. 9명이 하는 60일에서 공격+수비가 높은 쪽이 위에 선 것이 80 %, 평점으로는 68 %였다.
- **규칙 도장** (`dayStamp()`): 카드의 OVR, 카드 나누기, 연구실 팀, 경기 엔진에서 나온다. 도장이 다른 팀끼리는 표에 함께 나오지 않는다. 하루 가운데 판이 바뀌면 그날 한 번 더 할 수 있다. 카드나 점수 셈을 바꾸면 저절로 바뀐다.
- **저장** (`save.day` = `{ v, run, got, n, top, seen, met }`): `run` 하고 있는 것 하나, `got` 최근 8일, `n` 한 날 수, `top` 1위로 끝난 날 수, `seen` 마지막으로 최종 순위를 본 날(오늘이거나 앞날이면 시계가 앞서갔던 것이므로 없는 것으로 친다, `seenTo`), `met` 이 화면을 한 번이라도 열었는지. 옛 저장에는 없고, 빈 값으로 열린다. 깨진 칸은 그 칸만 버린다.
- **나누기**: 제때 한 날만 프로필에 실린다(`sharedDay` → `dn`, `dd`). 화면은 `app.profiles.dailyCount(d)`(시작 전 숫자 하나), `app.profiles.dailyEntries(from, { fresh })`(표)만 쓴다. 둘이 없거나 답이 없으면 연구실 네 팀과만 견주고 그렇게 말한다. 고르는 동안에는 아무것도 묻지 않는다. 남의 팀은 내가 그날 것을 끝낸 뒤에만 보인다.
- **지난 7일**: 빠진 날도 해 볼 수 있다. 나만 보고("했다면 3위") 남의 표에는 나오지 않는다. 8일 넘게 쉬었으면 "다시 반가워요 · 오늘 것부터 해요". 연속 기록, 남은 시간, 놓친 것, 꼴찌라는 말은 없다: 아래 절반은 "함께한 팀" 아래에 이름 순서로, 나를 맨 앞에, 순위와 승점 없이 선다(`halves`). 머리글은 거기서도 "2무 6패"까지다. 지난 7일은 내 첫날부터 보인다.
- **순위 적기** (`notePlace`): 받은 목록이 시작하는 날보다 앞선 날은 적지 않는다. 목록이 어제부터이면 그제의 표는 다 모인 것이 아니다.
- **경기 이야기** (`day-story.js`): 점수만으로는 무슨 일이 있었는지 모른다. 그래서 줄마다 있었던 일 하나를 적는다: "27분 남경모 결승골", "2골 뒤지다 역전승", "나와 똑같은 일곱 장". 하루 안에서 되도록 겹치지 않게 고른다(9명 60일: 상대 12팀에 점수 7.7가지, 줄 10.9가지).
  오늘의 경기 하나(`matchOfDay`; 골이 난 사람과의 경기가 있으면 컴퓨터보다 먼저, 진 경기는 다른 것이 없을 때만 그리고 가장 아쉬운 것), 위쪽 팀과의 차이 한 줄(`lesson`, 차이가 있을 때만), 내일의 조건(없는 날은 "내일은 조건 없이 자유롭게 골라요"). 팀을 누르면 골, 내 공격과 상대 수비, 내 수비와 상대 공격, 최근 맞대결, 같은 카드 수. 그 아래 한 줄(`duels`)은 점수와 함께 읽어도 참이다: 공격+수비가 더 높은데 졌으면 "더 강했지만 운이 없었어요", 비겼으면 "더 강했지만 비겼어요", 약한데 이겼으면 "상대가 더 강했지만 이겼어요", 같았으면 "힘은 똑같았어요".
- **두 번 누르기**: 마지막 `넣기` 자리에 `바로 보기`가 온다. 그래서 0.5초 동안은 안 눌린다(`T.quietTo`; 두 번 누르면 경기가 통째로 넘어갔다).
- **경기를 보여 주는 화면** (`startShow`, `tvHTML`, 클래스 `tv-`, 2026-12-27; 주인: "경기화면이 전체적으로 잘 표현되거나 보이지 않는 느낌이 있어"): 일곱 번째 카드 뒤에 경기 그림이 창을 채운다(창의 절반쯤). 점수는 그 위에 한 번, 세 줄과 까닭 한 줄과 모두의 결과는 아래(넓은 창과 눕힌 폰은 옆). 결과가 하나씩 다 들어온 뒤(모두 합쳐 2초까지) 경기 셋까지 한 순간씩 보인다(`matchesToShow`: 진 경기 하나, 이기거나 비긴 경기 하나, 마지막에 오늘의 경기).
  한 순간(`momentOf`)은 승부를 정한 골이다. 같은 쪽 골을 이미 보였고 줄이 정말 그랬으면 막은 슛을 대신 보인다(기록에 없는 순간이지만 점수는 그대로; 다른 경기의 아쉬운 장면과 같다). "공격이 뚫었어요!" 같은 말은 그 줄을 정말 이기거나 졌을 때만 나오고, 아니면 "골이에요!". 넣은 사람의 카드가 돕는 줄이 정말 이겼으면 그 줄로 말한다.
  그림은 저녁 내내 하나다: `view/reel.js`의 `short`(사람 키, 공 가진 사람의 이름, 넣은 사람은 머리부터 발까지, 리플레이와 HYPERLAB 없음, 만지거나 Enter로 안 넘어감)와 `ahead` / `change`(다음 상대로 갈아입기). 이 값들은 이 화면만 켠다. 막은 뒤에는 2.4초 동안 상대가 골문 앞에서 다시 공을 잡지 않는 장면만, 골은 슛 순간 공 둘레 7 m에 셋까지만 있는 장면을 고른다(`search` `calm`, `OPEN`; 넷 넘게 뭉친 장면 60에 11 → 2). 막은 뒤 그림은 공을 따라가지 않고 키퍼에게 머문다(`STAY`).
  `바로 보기`는 처음부터 끝까지 같은 자리에 있고 한 번에 표로 간다. 그릴 수 없거나 준비가 늦으면 글만. 움직임 줄이기나 빠른 진행이면 바로 표. 연구실 팀부터 나오므로 저장소를 기다리지 않는다. 그 뒤 2.6초 넘게 답이 없으면 연구실 팀의 표와 "다른 팀을 불러와요". 팀 창의 `장면 보기`는 그 경기 한 순간만 다시 보인다(`again`).
  잰 값(숨은 브라우저, 창마다 한 번): 표까지 8명 16.4~16.7초, 3명 12.5초, `바로 보기`를 누르면 0.1~0.2초, 가장 긴 멈춤 0.27~0.46초(준비하는 동안, 멈춰 있는 그림 위). 골 뒤에는 어느 쪽 골이든 넣은 사람을 보인다(다른 경기에서는 내 골키퍼).
  상대 옷(`day-rules.js kitLab`): 연구실 팀은 자기 배지 색, 사람은 일곱 장 가운데 가장 많은 연구실의 옷. 사람에게는 강현의 초록을 쓰지 않고 그다음 연구실로 간다(내 색, 내 골키퍼, 잔디와 같다). 그릴 수 없는 곳에서는 글만. `바로 보기`로 언제나 건너뛴다. 움직임 줄이기나 빠른 진행이면 바로 표. 연구실 팀부터 나오므로 저장소를 기다리지 않는다. 1.5초 넘게 답이 없으면 연구실 팀의 표와 "다른 팀을 불러와요".
- **화면** (`day.js`, 보기 id `day`): 처음(`open`), 고르기(`pick`), 표(`table`). 카드를 한 번 누르면 경기장과 숫자에 미리 보이고, 다시 누르거나 아래 단추로 넣는다. 키보드: 1~4, 좌우 화살표, Enter. 열어 둔 채 0시가 지나면 15초 안에, 또는 다음 누름에 새 날로 바뀐다. 고르던 것은 그대로 둔다.
- **나중에 온 사람** (`cameLater`, `sawPeople`, 2026-12-27): 표를 본 뒤에 끝낸 사람은 다음에 열 때 한 번 말한다: "그 뒤 2명이 더 했어요 나 3 : 2 하준"(표와 "어제 결과" 카드). 표에는 `새 경기 보기`(둘까지, 저절로 시작하지 않음). 내 순위가 내려갔다는 말은 없다. 누구를 봤는지는 `got[].m`(짧은 표시, 99명까지), 그때 저장소가 센 수는 `got[].c`: 가장 새 두 날에만, 프로필에는 안 간다. 옛 화면은 둘을 버리고, 그러면 이 말만 덜 나온다.
  로비의 아랫줄도 "완료" 대신 "그 뒤 2명이 더 했어요"가 된다: 오늘 것을 끝낸 사람에게만, 저장소에 숫자 하나를 10분에 한 번까지 묻는다(`lobby.js askToday`). 점은 없다.
- **로비 단추** `#lob-day`: 윗줄은 언제나 "오늘의 드래프트", 아랫줄은 "모두 같은 카드"(아직 안 해 본 사람) → 오늘의 조건 → "3 / 7" → "완료". 새 최종 순위가 있으면 "어제 결과 나왔어요"와 초록 점. 첫 경기를 치렀는데 아직 열어 보지 않은 사람에게도 점이 한 번 있고, 열면 사라진다.
  세운 폰에서는 초록 칸 위에 두 줄, 높이 44 px.
- **가리는 것**: 이 화면에서는 튜토리얼 카드가 비켜 있고(`coach.js aside`), 폰에서는 노래 이름표와 랩 단추도 없다. 랩의 말풍선은 어느 크기에서도 나오지 않고, 게임의 알림(`.toasts`)은 이 화면에서만 맨 윗줄에 나온다(아래에서는 넣기 단추를 덮었다). 눕힌 폰에서는 시작 단추가 글 옆에 선다. 노래 이름표는 1600 px보다 좁은 화면의 처음과 표에서도 없다.
- 재어 본 값(숨은 브라우저, 옮긴 시계, 30일 가운데 19일): 하루에 누르기 16번, 저장소에 묻기 1~2번(2026-12-27부터 다 고른 뒤 숫자를 하나 더 묻고, 끝낸 날에는 로비가 10분에 한 번까지 하나 더). 시험: `tests/day-rules.test.js`, `tests/day-lines.test.js`, `tests/day.test.js`.
- **저장소** (`profile.js`): 새 모음도 새 규칙도 없다. 프로필에 `dn`(제때 끝낸 마지막 날), `dd`(최근 8일, `'20814.<도장>.0312310'`)가 얹히고 모든 쓰기에 실린다. 저장소의 오늘보다 앞선 날은 싣지 않는다. 0시 직후의 마지막 쓰기(`away`)는 시각만 어제로 돌리고 날은 그대로 둔다.
  `dailyEntries(from)`은 `dn >= from`인 프로필을 새 날부터 최대 100명(`DAILY_MAX`) 한 번에 읽어 60초 기억하고, 함께 물으면 물음 하나를 나눠 쓴다. 저장소가 답하지 않으면 앞서 받은 목록을 `stale: true`로 준다. 그 목록으로는 최종 순위를 적지 않는다. 100명이 다 차서 온 답은 `cut: true`: 가장 오래된 날은 다 모인 것이 아니므로 역시 적지 않는다.
- 비용(진짜 모듈, 흉내 저장소, 하루 전체, 목록 가득): 20명이 두 번 오면 하루 읽기 약 2,700(무료의 5 %), 쓰기 약 970(5 %). 40명이 두 번이면 약 7,650(15 %)과 1,900(10 %), 세 번이면 약 10,750(22 %)과 2,800(14 %). 표가 읽기의 절반에서 3분의 2이고, 사람 수의 제곱으로 는다. 시험: `tests/day-store.test.js`(1, 3, 30명이 이틀).

### 이번 주 도전을 받는 곳, 하루에 온 계정 (2026-12-26)

- **고장이었던 것**: 이번 주 도전(`goal-data.js`, `goal-rules.js weekStatus`)을 다 깨도 `logic.claimWeek`를 부르는 화면이 없어 상을 못 받고, 새 도전도 오지 않았다. 로비의 받을 보상 숫자는 켜진 채 남았다.
- **미션 화면** (`goals.js weekHTML`, `.mt-week`): 출석 줄 아래에 목표 셋(글, `2 / 3`, 막대), `기한 없음`, MOM 티켓 1장, `받기`(`data-act="claim-week"`). 받은 뒤 `새 도전 · 다음 주 월요일`. "받을 보상"과 `모두 받기`에도 들어간다. 옛 세이브에 다 깬 채 남은 도전도 바로 받는다. 상은 전부터 정해진 그대로(일주일에 티켓 1장, 상점 값 30,000코인).
- 같은 화면의 출석은 `n번째 출석`이다. 쉬어도 이어지므로 "연속"이 아니다.
- **하루에 온 계정** (기록실 > 플레이 데이터, `records.js cameHTML`, `#mt-came`): `세어 보기`를 누를 때만 묻는다(`profiles.visitDays(14)`: 세기 15번 = 읽기 15). 최근 14일의 계정 수, `20명 이상 이어진 날`(`daysInRow`; 오늘은 아직 안 끝났으니 20명이 안 돼도 끊긴 것이 아니다), 지금까지 연 계정.
- **온 날** `vd`: 프로필에 최근 온 날 14개. 저장소의 시계로 그날 게임을 열었거나 화면이나 키를 누른 날만 센다. 켜 둔 채 자정을 넘긴 창과 스스로 새로 고친 창은 누르기 전에는 세지 않는다. 브라우저의 `lab-dreamteam:visits`에 두어 새로 고침, 마지막 쓰기, 다른 탭에도 남고 세이브에는 넣지 않는다. 쓰기는 늘지 않는다(이미 쓰는 프로필에 얹음). 한 쪽을 연 뒤 첫 쓰기 앞에 내 프로필을 한 번 읽어 거기 있던 날과 합친다(읽기 1): 브라우저 저장이 막혔거나 지워졌거나 옛 판이 프로필을 덮어도 앞서 온 날이 사라지지 않는다.
- **셀 수 없는 것**: 사람이 아니라 계정이다(기기를 바꾸거나 브라우저 기록을 지우면 둘). 옛 판을 켜 둔 사람과 프로필을 못 쓰는 사람은 빠진다. 그래서 많을 수도 적을 수도 있고, 지난 날의 수도 조금 바뀔 수 있다(화면의 말도 그렇다). 세지 못하는 저장소에서는 `연결된 곳에서만 셀 수 있어요`.
- 시험: `tests/profile.test.js`, `tests/goals.test.js`.
- **직접 조작 연습이 세어진다** (2026-12-27): 목표 "직접 조작 연습 1경기", "보통 이상 연습 2승", "어려움 연습 1승"을 세는 `goal-rules.js noteHand`를 부르는 화면이 없어 끝낼 수 없었다. 이제 연습이 끝까지 가면(`live.js countPractice`, 나가면 아님) 세고 저장하며, 도전이 움직였으면 끝 화면이 "보상과 기록 없음" 대신 "이번 주 도전 1 / 1"이라고 한다. 감독 수첩의 "어려움 연습"과 "연습 과제", 그 칭호 둘도 이때부터 오른다. 코인과 트로피는 없다. 시험: `tests/practice-week.test.js`(화면을 여는 길 그대로).

### 한 판: 없는 사람의 베스트 VII와 직접 하는 경기 (2026-12-27)

내 베스트 VII를 내가 움직여, 지금 없는 사람의 베스트 VII(컴퓨터가 움직임)와 한다. 그 사람은 다음에 열 때 결과를 읽고 되갚을 수 있다. 세 명만 있어도 된다. 코인, 트로피, 카드, 하루 횟수는 없고 `save.away` 말고는 아무것도 바꾸지 않는다. 친구와의 "친선 경기 > 직접 하기"도 같은 경기다("자동 경기"는 전과 같고 기록이 없다).

- **차이를 반만** (`league.js AWAY_GAP = 0.5`, 주인의 답 "2번으로 할게"): 카드 차이가 경기 안에서 하는 일(`handEdge`의 점수)이 같은 힘일 때에서 벗어난 만큼의 반. 카드 숫자에 곱하면 5점만 벌어져도 표의 끝에 닿아 거의 안 줄어든다. 쓰는 곳은 `handFriendly` 하나. 다른 경기는 끝자리까지 그대로(`tests/hand-match.test.js`).
  잰 것(같은 시드, 승/무/패 %). 컴퓨터끼리 400판: 103 대 103 18/24/59 그대로, 103 대 108 4/11/85 → 8/17/75, 108 대 103 65/22/14 → 34/29/38, 83 대 108 0/5/96 → 4/8/88. 보통 손(흉내) 200판: 103 대 108 9/15/77 → 22/14/64, 108 대 103 96/3/1 → 73/16/12, 83 대 108 4/10/87 → 15/13/73. 서툰 손은 보통에서 카드와 상관없이 거의 못 이긴다: 그래서 쉬움이 있다.
- **시작 전**: 조작법 카드에 "경기력 나 103 · 하준 108", "카드 차이는 반만 셈해요", "결과와 난이도는 하준 님도 볼 수 있어요"(`live.js gapHTML`). 확인을 누를 때까지 기다린다: 기다리는 사람이 없으므로 30초 뒤 저절로 시작하지 않는다(`live-net.js createPractice`의 `patient`; 연습과 온라인은 전과 같이 30초).
- **난이도** (`live.js drawLevel`, 2026-12-27; 주인: "온라인(실제 플레이어랑 하는거) 빼고 다"): 컴퓨터가 상대를 움직이므로 고른다. 어느 문으로 와도 지나는 조작법 카드에 쉬움, 보통, 어려움 세 칸이 있고 확인을 누를 때까지 바꿀 수 있다(`live-net.js createPractice`의 `level`). 연습, 친선과 같은 선택 하나(`settings.level`)라 어디서 고르든 이어진다. 누르는 수는 늘지 않는다. 제목이 "친선 경기 · 쉬움"이라고 말한다. "카드 차이는 반만"은 세 난이도에서 같다: 난이도는 상대의 머리(`MINDS`)만, 반은 카드의 점수만 바꾼다.
  흉내 낸 손 200판씩, 내가 이긴 비율 % (쉬움 / 보통 / 어려움; ±7까지, 진짜 사람 아님):

  | 나 대 상대 | 서툰 손 | 보통 손 | 잘하는 손 |
  |---|---|---|---|
  | 103 대 108 | 33 / 0 / 0 | 93 / 22 / 1 | 100 / 68 / 23 |
  | 103 대 103 | 56 / 1 / 0 | 98 / 42 / 4 | 100 / 86 / 36 |
  | 108 대 103 | 72 / 2 / 0 | 100 / 73 / 18 | 100 / 100 / 74 |

- **티켓은 들지도 나오지도 않는다**: `tickets.js`의 친선 규칙 그대로. 드래프트 티켓이 3장보다 적어도 한 판은 티켓을 주지 않는다. 주는 것은 경기장, 스페셜, 토너먼트처럼 기록에 남는 경기(`league.js booked`)뿐이다. 그래서 티켓이 없을 때의 말은 "경기장에서 1경기 하면 드래프트 티켓 1장"이다("경기 한 판"이라고 하면 이 경기로 읽힌다). 티켓이 하나도 없어도 한 판은 할 수 있다.
- **들어가는 곳** (`away.js`): 오늘의 드래프트 화면의 "한 판" 자리(처음과 표). 새 소식 먼저, 그다음 힘이 가까운 순으로 셋, "다른 팀 보기"로 열까지. 셋 밖에 새 소식이 있으면 그 단추가 "새 소식 2개 더 보기"라고 한다. 낮은 창(600 아래)에 소식이 있으면 한 줄만 먼저. 그런 창에서 오늘 것을 아직 안 했으면 오늘의 카드가 먼저 서고 한 판은 그 아래다: 320x568과 844x390에서 "시작"이 첫 화면을 벗어났다. 초록 테두리는 되갚을 줄에만, 없으면 첫 소식에만. 이미 아는 새 소식은 맨 위, 화면을 연 뒤에 온 것은 아래(누르려던 것이 움직이지 않게), 막 끝낸 드래프트의 결과 위에는 오지 않는다. 곁문 둘: 표에서 사람을 누른 창과 친구가 아닌 사람의 프로필의 "베스트 VII로 한 판".
  내 베스트 VII가 없거나, 연결이 없거나, 나뿐이면 자리 자체가 없다. 이 브라우저에서 숨긴 사람은 어디에도 없다. 내 이름, 친구 이름, 다른 줄과 같은 이름에는 친구 코드가 붙는다.
- **셈** (`away-data.js`): 끝까지 뛴 판은 한 번 센다. 지다가 나가면 그때 점수로 진 것이고 먼저 묻는다("지금 나가면 63분 0 : 1 패배로 남고 하준 님도 볼 수 있어요"). 이기다 나가면 "지금 나가면 이 경기는 남지 않아요", 비기고 있으면 묻지 않는다. 둘 다 아무것도 안 남는다. 새로 고침이나 닫힘도 같다: 골마다 `away.run`에 적고 다음에 열 때 `lastMatch`가 정리하며 말한다. `fin`이 같은 판을 두 번 세지 않게 한다. 다른 탭에서 경기 중이면 시작하지 않는다.
- **저장** `save.away` = `{ v, out, run, seen, fin }`: `out` 상대마다 한 줄(스물까지), `run` 하고 있는 판, `seen` 읽은 소식, `fin` 정리한 판 여덟. `out`과 `run`의 `l`은 난이도(0 쉬움, 2 어려움; 없으면 보통). 옛 저장은 빈 것으로 열리고 깨진 줄은 그 줄만 버린다.
- **나누기** (`profile.js`): 내 프로필에 `vs`(상대 계정)와 `vm`(한 줄씩), 14일, 여덟 상대. 보통이 아닌 것이 있으면 `vl`(줄마다 난이도 0, 1, 2): 따로 두어 이것을 모르는 판도 줄을 전처럼 읽는다. 없거나 지어낸 값은 보통으로 읽는다. 남의 문서에는 아무것도 쓰지 않는다. 새 모음도 새 규칙도 없다. `rivals()`가 `vs`에 내가 있는 사람과 최근에 온 사람을 묻는다(물음 둘, 1분 기억, 로비는 10분에 한 번). 드래프트를 안 한 사람에게도 닿는다. 읽는 쪽이 모양, 날, 점수, 카드를 확인하고 어긋나면 버린다. 고친 게임이 거짓 점수를 쓰는 것은 막지 못한다: 걸린 것이 없다. 도구로 저장소를 읽는 사람은 누가 누구와 언제 몇 대 몇이었는지 볼 수 있다.
- **읽는 말** (`newsText`): "하준 님이 1 : 0으로 이겼어요", "내 팀이 2 : 1로 이겼어요 · 전종우 2골", "하준 님과 3판 · 내 팀 2승 1패", 나간 판은 "하준 님이 63분에 나가서 내 팀이 이겼어요"(쉬움이면 "하준 님이 쉬움에서 63분에 나가서 …"). 난이도는 쉬움과 어려움만 말한다: "하준 님이 쉬움에서 2 : 1로 이겼어요", 여러 판이면 끝에 "마지막은 쉬움". 보통에는 말이 없다(줄이 짧게; 늘 있던 난이도다). 석 골부터는 누가 이겼는지만. 마지막에 졌으면 "되갚기"(읽은 뒤에도 내가 아직 안 했으면 조용한 단추로 그대로). 화면에 보이면 읽은 것이고 다음부터는 "맞대결 2승 1패"(성적에는 난이도가 없다). 자리 위의 한 줄은 "컴퓨터가 맡은 내 팀에 다른 사람이 도전했어요". 알림도, 며칠째도, 순위도 없다.
- **로비**: `#lob-day` 아랫줄이 "내 팀이 한 판 했어요"와 초록 점("어제 결과 나왔어요"가 먼저). 좁은 폰(320)에는 점만.
- **우편함에도** (주인의 말 "메일로도 오게 해줘", 2026-12-27; 진짜 이메일은 아니다): `mailView`에 "한 판" 자리(`away.js awayMailHTML`). 내 팀과 한 사람마다 한 줄, 14일: 이름, 날(오늘, 어제, 12/24), 두 경기력, 어떻게 끝났나, "되갚기"나 "한 판", 안 읽은 것에는 NEW. 읽은 줄은 남아서 마지막 판을 말한다. 그 뒤에 내가 그 사람과 했으면(같은 날이면 순서를 모르므로 한 것으로 침) 오늘의 드래프트와 같은 말 "맞대결 1승 1패", 둘 중 늦은 날, "한 판". 여기서 연 경기, 프로필, 채팅에서 돌아오면 자리와 다른 줄의 NEW가 떠날 때 그대로다(`go('mail', { back: true })`). 안 읽은 것이 있을 때 열면 맨 위, 아니면 채팅 아래; 연 뒤에 온 것도 채팅 아래(누르려던 것이 움직이지 않게). 셋까지, 나머지는 "새 소식 2개 더 보기"나 "지난 소식 더 보기". 아무도 안 했으면 자리가 없다.
  읽은 것은 하나로 센다(`save.away.seen`): 오늘의 드래프트에서든 우편함에서든 줄이 창 안에 들어오면 로비의 글, 우편함 숫자(`social.js mailCount`: 사람마다 1), 오늘의 드래프트의 새 소식에서 모두 빠진다. 저장소의 `inbox`에는 아무것도 쓰지 않고 이미 읽는 프로필에서 만든다. 로비의 읽기는 늘지 않고, 우편함은 마지막 대답이 10분이 넘었거나 아직 없을 때만 묻는다(`mailAway`, 물음 둘). 옛 판의 창이 `save.away`를 지워도 이 페이지에서는 다시 새 소식이 되지 않는다(`A.read`); 새로 고친 뒤에는 14일 안의 것이 한 번 더 새 소식이 될 수 있다. 우편함에서 시작한 경기는 우편함으로 돌아온다.
- **결과 화면** (`stadium.js`): "… 님이 다음에 열면 볼 수 있어요"(연결이 없으면 "연결되면 … 전해져요"), 비기거나 지면 "다음에는: …"(`match-facts.js handReport`), "한 번 더", 온 곳으로 "돌아가기". 내 이름은 경기 때와 같이 "나래 (나)", 골과 MOM 앞에는 그 팀 옷의 색 점(두 팀에 같은 선수가 있을 수 있음). 리그 줄과 겹치는 제목은 없다. 낮은 창(700 아래)이나 골이 넷부터는 결과와 단추가 골 목록보다 먼저 온다.
- 시험: `tests/away.test.js`(셈과 거짓 줄), `tests/away-match.test.js`(경기 화면의 길 그대로), `tests/away-store.test.js`(세 사람의 오감, 적힌 규칙의 흉내 저장소, 우편함).

### 난이도: 쉬움, 보통, 어려움 (2026-12-27)

주인: "그 난이도는 방금처럼 쉬움, 보통, 어려움 있게하고 각 경기장별로 다 있게", "난이도별로 차이 많이 크게", "경기장 1 보통은 경기장 2랑 난이도 같게 그리고 어려움은 경기장 3".

- **자동 경기** (`league.js atLevel(def, k)`, 한 곳): 쉬움(0)은 그 경기장 그대로, 같은 객체다. 보통(1)은 다음 경기장의 상대, 어려움(2)은 그다음 경기장의 상대. 이름, 입장료, 특별 규칙, 팩의 등급은 그 경기장의 것이다. 추천 오버롤, 상대 전력, 예상 승률, 진짜 경기가 모두 이것을 읽으므로 보이는 숫자와 결과가 같다.
  스페셜과 토너먼트의 세 라운드는 같은 계단(+5, +10)으로 오르고, 마지막 경기장의 힘(112) 위에서는 한 계단이 3이다(`LEVEL_TOP_STEP`; 가장 센 팀이 117이라 5면 아무도 못 이긴다).
- **강한 팀에게도 남는 차이** (`LEVEL_KEEP` 0.4): 상대가 추천보다 강한 팀을 80 % 따라오므로 다음 경기장의 상대만 쓰면 강한 팀에게는 1점만 어렵다. 그래서 어떤 팀에게든 한 계단의 40 %(보통 2점, 어려움 4점)는 남긴다. 대가로 경기장 2부터 추천 오버롤이 다음 경기장보다 조금 높다.
  쉬움/보통/어려움 추천: 75/80/85, 80/85/92, 85/92/99, 90/95/104, 95/102/111, 100/106/116, 105/114/124, 110/119/125, 115/120/126.
- **난이도가 없는 곳**: 온라인 대전, 1대1, 온라인 토너먼트(사람과 사람), 그리고 상대를 제 규칙으로 정하는 연구실 대회, 드래프트 대회, 아레나. 첫 경기는 늘 쉬움.
- **화면** (`stadium.js levelsHTML`, `.st-lv`): 추천 숫자와 출전 단추 사이에 세 칸(`.seg`). 지난번에 고른 것이 눌려 있고(경기장, 스페셜, 컵마다 따로: `settings.lv`, `logic.js groundLevel`), 처음은 쉬움이다. 다른 칸을 누르면 카드의 숫자가 그 자리에서 바뀐다. 출전은 전처럼 두 번 누르기. 예상 승률 20 % 아래면 묻는 창에 "지금 팀으로는 이기기 어려워요". 컵은 참가할 때 고른 난이도로 결승까지 간다.
- **연습과 친선 경기의 직접 하기**: 같은 세 칸(`settings.level`), 한 판도 같다. 고른 적이 없으면 마지막에 직접 한 난이도(연습, 다음은 한 판), 그것도 없으면 새 사람은 쉬움, 리그 경기를 10번 넘게 한 사람은 전과 같은 보통(`logic.js settingLevel`, `NEWCOMER`). 무엇이 다른지는 MATCH_CONTRACT.md 15장(`MINDS`): 머리만 다르고 빠르기, 능력치, 공의 주사위는 같다.
- **저장**: 기다리는 승부차기 `pk`, 직접 하는 경기 `lm`, 컵 `run`, 기록 줄 `log`에 `v` 1 또는 2. 없으면 쉬움. 옛 판은 `v`를 지우므로 그때는 쉬움으로 이어진다(상금도 쉬움).
- **목표와 기록**: 경기장의 승리는 어느 난이도든 1승이다. "어려움"이라고 적힌 목표와 기록은 직접 하는 연습만 센다. 주간 "어려움 연습 1승"은 어려움을 이겨 본 사람에게만 나온다.
- 시험: `tests/levels.test.js`.

### 티켓: 쉬움, 보통, 어려움, 드래프트 (2026-12-27)

주인: "이제 횟수 제한이나 이런걸 두지말고 쉬움, 보통, 어려움 티켓있", "팩이나 드래프트 보상등등 보상을 받을수잇는 곳에서 티켓이 나오게", "드래프트 티켓도 만들어", "24시간 계속 끊어지지 않고 할수있게". 베스트 VII의 하루 50경기 제한(`BESTXI_DAY_MAX`, `bestXIDay`)은 없어졌다.

- **숫자는 모두 `game/tickets.js`의 표 `T` 하나**. 규칙만 있고 화면은 `ticket-view.js`.
- **쓰는 곳**: 베스트 VII의 경기장, 스페셜 경기 = 그 난이도의 티켓 1장(차는 순간, 한 번; 승부차기와 이어서 하기는 더 안 든다). 연구실 대회 = 시작할 때 쉬움 1장. 드림팀 드래프트 = 첫 스핀에 드래프트 티켓 1장(리롤, 남은 스핀, 이어하기는 안 든다).
- **안 드는 곳**: 드래프트한 팀의 경기, 토너먼트(제한이 없던 곳이고 입장료와 "같은 날 다시 하면 상대 +3"이 이미 있다), 드래프트 대회와 그 이어지는 드래프트(`dc.f`; 공짜로 뽑은 팀으로 대회를 새로 시작하면 그 대회에는 공짜 드래프트가 없다), 아레나, 온라인, 친선, 연습, 오늘의 드래프트. 처음 드래프트 3번(끝낸 것으로 셈; 스핀하고 그만둔 것까지 모두 6번까지, `tries`). 베스트 VII도 드래프트 티켓도 없는 사람은 할 수 있는 것이 없으므로 늘 그냥 한다(`freeDraft`).
- **안 하게 된 것은 그대로**: 스핀 전에 나가면 티켓은 그대로다. 스핀한 뒤에는 돌아오지 않는다(첫 카드를 거저 보는 길이 된다). 입장료가 모자라거나 거절된 경기는 티켓도 그대로.
- **받는 곳**: 매일(쉬움 50, 보통 2, 어려움 1, 드래프트 3; 쉬었으면 3일치까지), 승리 팩과 토너먼트 팩(등급마다), 상점 팩(드래프트 3 %뿐), 끝낸 드래프트(보통 15 %, 어려움 4 %), 출석, 미션마다, 이번 주 도전, 토너먼트 우승(컵마다 하루 한 번: `tk.c`; 컵의 "같은 날 +3"도 서버의 날짜로 센다, `cupDate`). 쿠폰과 오늘의 드래프트는 주지 않는다(쿠폰은 한 번뿐이라 뜻이 없고, 오늘의 드래프트는 모두 같은 카드로 겨루는 곳). 상점에서 팔지 않는다.
- **끊기지 않는 까닭** (`low`): 드래프트 티켓이 3장보다 적으면 경기마다(져도) 1장, 쉬움이 30장보다 적으면 끝낸 드래프트마다 10장. 첫 경기장은 입장료가 없으면 무료이고 드래프트에는 코인이 안 든다. 드래프트를 포기해서 둘 다 0이면 쉬움 2장(`again`). 끝없이 받을 수 있는 것은 쉬움과 드래프트뿐이고 그것도 적을 때만이다. 보통과 어려움은 끝낸 드래프트(15 %, 4 %)와 이긴 팩에서 드물게만 나오므로 많이 해도 천천히만 모이고, 그래서 무엇을 할지를 정한다.
- **확률**: 티켓은 카드를 다 뽑은 다음에 따로 굴린다. 카드의 확률은 그대로이고, 확률표와 팩 확률에 한 줄로 적혀 있다(`ticketChances`).
- **저장**: `save.tk` = { e, n, h, d, day, o, a, m, w, c(오늘 티켓을 받은 컵), b(티켓 없이 시작한 드래프트) }. 옛 판이 지우므로 읽은 공지 옆에 쪽지 `gt1-…` 한 줄로도 적는다(`noteOf`). 티켓 전의 저장은 한 번 쉬움 100, 보통 7, 어려움 3, 드래프트 23으로 시작한다. 새 사람은 70, 4, 2, 8.
- **날**: 서버의 날짜(`version.json` 답의 Date, `update.js onTime`)로 센다. 기기 시계만으로는 하루치까지 주고, 서버가 그 날을 인정할 때까지 더 주지 않는다(`o`). 시계를 앞으로 돌리면 내일 것을 오늘 받을 뿐 내일은 없다. 뒤로 돌리면 아무것도 없다.
- **화면**: 가진 것은 경기장 머리의 한 줄(네 가지), 난이도 단추에는 그 티켓 수. 고른 난이도의 티켓이 없으면 아래 난이도로 내려가 있고, 쉬움도 없으면 단추가 "드래프트하고 쉬움 티켓 10장 받기". 티켓이 없는 보통, 어려움을 누르면 어디서 나오는지 한 줄(`tickets.js sources`)과 [쉬움으로 하기]. 드래프트에서 받은 티켓은 결과의 맨 위(`.dr-hero-tk`)에도, 상점 팩의 티켓은 카드 아래에 큰 그림으로. 드래프트 티켓이 없으면 "경기장에서 1경기 하면 드래프트 티켓 1장"과 [경기장 가기].
- **서버가 없는 게임** (한 파일 게임, `tickets.js setServed`): 날마다의 티켓은 서버가 날짜를 말해야 이어지므로 처음 것 말고는 안 온다. 그래서 거기서는 어떤 글도 "매일"이라고 하지 않고 "승리 팩, 드래프트"라고만 한다.
- **두 창에서 마지막 한 장**: 늦은 창의 "출전"은 아무것도 쓰지 않고 "다른 탭에서 진행 상황이 바뀌었어요 · 경기장을 다시 골라 주세요"라고 말한다.
- **그림** (주인: "티켓을 이미지로 표현하면 좋을것 같아", "아까 말했듯이 티켓이 아이콘으로 표시되게"): 표 모양의 그림 넷(`ticket-view.js ticketIcon` 작은 것, `ticketPic` 큰 것). 쉬움 초록과 빗금 하나, 보통 하양과 둘, 어려움 빨강과 셋, 드래프트 노랑과 카드. 티켓 이름이 나오는 문장에는 이름 앞에 그림이 붙는다(`withTickets`). 출석 칸은 그림과 수만. 리롤, MOM 티켓은 전처럼 선 그림.
- 시험: `tests/tickets.test.js`.

**난이도의 상금** (`T.prize` 한 줄, `league.js atLevel`이 읽는다): 이기면 쉬움 1배(전과 같음), 보통 1.5배, 어려움 3배의 코인과 트로피. 입장료, 비길 때, 질 때 잃는 것은 세 난이도가 같다. 토너먼트는 라운드마다의 트로피에 곱하고 상품의 개수는 그대로다. 카드와 묻는 창의 상금이 곱한 값이다.
- **알림의 자리** (`base.css`, `lobby.css`, `tests/messages.test.js`): 티켓 알림은 맨 위, 다른 알림(한 판의 패배, 출석 코인)은 아래. 둘이 다 위에 서는 화면(오늘의 드래프트, 낮은 창의 조작법 카드)에서는 티켓 알림도 차례대로 줄을 선다. 티켓 알림 둘은 한 자리라서 새 것만 보인다. 320x568의 로비에서는 한 줄 알림이 플레이 아래에 선다.

### 로비가 부르는 순서 (2026-12-27)

One call for one thing, one message at a time. From the most important down; what stands higher silences what would lead to the same place:

1. **플레이**, always whole and in sight at 320x568, 390x844, 844x390, 1366x768: its small line says what comes ("첫 드림팀 뽑기", "이어하기", "결과 보기", "드림팀 드래프트").
2. **The line under 플레이** (`#lob-sub`): no 드래프트 티켓 (and where the next one comes from), or too few coins for a spin. Without a 드래프트 티켓 there is no 다음 line.
3. **The 오늘의 드래프트 button**, its one line (`lobby.js dayOf`): the results of a day ("어제 결과 나왔어요") > "내 팀이 한 판 했어요" > a draft under way (n / 7) > "완료" or who came after me > what the day asks.
   The first two are news (`dayNews`): then the 다음 line leads neither to 오늘의 드래프트 nor to a 한 판.
4. **The 다음 line** (newcomers only, below). While it leads to 오늘의 드래프트 the button there has no green dot of its own.

Counts on 보상, 출석, 우편함, 도감 and a pack that can be opened are numbers on their own buttons and stay. The tickets of the day are told by one message at the top that goes by itself; the lobby has no row of them.
Tests: `tests/next-line.test.js`, `tests/away-store.test.js` (every door of a 한 판 leads to the card with the 난이도).

### 처음 온 사람 (2026-12-27)

The owner: "전체적으로 부족한 느낌이야 뭔가 초심자에겐", "처음오는 사람들이 게임 기능을 효율적으로 이해하면 좋겠어". Nothing here changes a rule, a price, a chance or a reward.

- **선호 연구실 as cards** ("각 연구실 대표를 카드로 보여줘서 연구실 선택하게"): the question after the formation (`draft.js askFav`, `.dr-lpick`) shows every lab of
  `data.LABS` as its highest card (`data.js topCard(code)`: the highest OVR, of equals the first of `db.cards`), a card of the game as it is, the lab's name under it.
  The rule reads the data; no name stands in the code and nobody is called the head of a lab. One press on a card starts the draft (as many presses as before),
  고르지 않기 and X start it without one. The words promise only what the draw does ("★ 카드가 두 배로" = 1 / `DRAFT_STAR_K`); the card shown comes no
  sooner than any other. Two rows of two, four in a row from 600 px and on a phone lying down; no scrolling at 375x553, 320x640, 360x640, 390x664, 390x844, 844x390, 1440x900.
- The last choice ("지난번", focused) is `settings.favLab`; `migrate` keeps it (it was lost with every reload) and drops a code that is no lab.
- When the 선호 연구실 comes in a spin, its emblem on the reel has a green ring (`.dr-reel.is-fav`). The small line `#dr-fav` under the cards is gone.
- Tests: `tests/lab-pick.test.js`.
- **A team that gets stronger says so** (`team-gain.js`: `lineup(save)`, `gain(before, after)`, `gainWith(save, id, stars)`, `gainWords`, `gainHTML`). The 베스트 VII sets itself
  (`syncBestXI`), so a new card used to change it in silence. Where cards come in, the line that said how many went into the 도감 now says
  "내 베스트 VII가 세졌어요 / 김태경 77 → 이백호 80 / 팀 86 → 87": the 승리 팩 (`shop.js winPackModal`), the shop's packs and 오늘의 스카우트 (`revealDialog`, once every card
  lies open), and the band at the end of a draft (`draft.js bestXINoticeHTML`; the team before stands in `save.current.was`, `pack` / `unpack`, so that a draft that was loaded again knows it too). The two men are
  the greatest change ("외 1명" for more; a 티켓 of the same pack stands under it, on a phone lying down small beside it); the 평점 stands there only when it rose. Nothing stronger, no team yet, a line-up set by hand: the lines are as before. No dialog and no press more.
- **What a card of the 거래소 is good for**: a listing that would play for me says so in the place of the line about copies (`trade.js meLine`, `.trd-sale-me.is-team`, also in the
  question before buying and in the message after it): "내 팀에서 · 김현빈 85 → 천서준 88", and "· 팀 88 → 89" only when the 평점 rises. It is asked with `gainWith`, the
  same rule that sets the 베스트 VII, for the rows that are drawn, and remembered while cards and team stay the same. Every other listing reads as before.
  Tests: `tests/team-gain.test.js` (for every card: what is said is what buying does).
- **The first draft is free of the tutorial** (`coach.js COACH_BY_ITSELF = false`). The hands-on tutorial used to start by itself (the owner's wish of 2026-12-21); its card lay
  over the pitch and the buttons of the first draft and led past "드림팀 완성". It stands in 설정, in the 우편함's 공지 and with 랩 as before (its step `pickxi` goes on with 다음: nobody can choose a team there since 2026-12-26, and it waited for ever); `COACH_BY_ITSELF = true` brings
  the old start back. In its place the draft says two things, each at the place where it is needed and never both at once (`draft.js firstEver`: not one card owned, no
  tutorial open): 스핀 glows until it is pressed, and beside 리롤 stands "숫자가 클수록 잘해요" until the first card is picked. Whoever owns a card never sees them.
- 랩's speech bubble does not come up during a draft and on its result (`lab.js labSay`), nor in the shop: it lay over the buttons and the packs' names.
- **다음, the lobby's line for somebody new** (`next-line.js`, tested in `tests/next-line.test.js`). In the place of the five leagues above 플레이 (`#lob-track.is-next`; on the low
  upright phones, where the leagues are hidden, left of 플레이 in the same row, as on a phone lying down, so that nothing above it is covered; `tests/screens.py` lobby-next) stands one thing of the game he has not done yet, with its reason in one short line; a press goes
  there. In this order: 첫 드림팀, the first match (ground and reason from `advice.js stepOf`), the first 승리 팩 once it is ready, the next goal of the 베스트 VII's 평점 up to 90,
  a listing of the 거래소 that would make his team stronger and that he can buy now (`trade.js bestBuy`; none, no word of it), the first tournament with a fair chance, a match by
  hand (not to whoever has played 바로 한 경기 to its end), 난이도 보통 (once he has won, has a 보통 티켓 and a ground where its chance is fair; `advice.js level`), 오늘의 드래프트 from the second day on,
  a 한 판 (second day, once somebody is there to be played; its rows are brought into the window), the first 강화, and at last "더 궁금하면 랩" (after two matches, and once 오늘의 드래프트 was
  shown). When nothing is left, the 평점 up to 90 stands there again until it is reached.
  - Never to a match without its 티켓, never to a ground that is shut. The line for the first team is not drawn: 플레이 says "첫 드림팀 뽑기" itself.
  - A line is gone for good once the thing is done, once it was opened, or after two visits of the lobby without a press (`LOOKS`); 첫 드림팀 alone waits as long as it takes. What
    stands there does not change by itself. The listings of the 거래소 are read once (again after ten minutes at the earliest) while its line may still come (`buyDue`, `trade.js glance`);
    before that it came only to somebody who had been in the 거래소. Nobody else's lobby reads anything more.
    A press goes where the drawn words say, also when the store has answered since; for the first 0.4 s the screen that comes takes no press (`calmHands`, for every way out of the
    lobby that opens a screen: the second half of a double press had set the ground's 난이도 to 보통, 2026-12-27; on 플레이 with a draft under way it took a card of the draft on
    phones up to 375 wide, 2026-12-28). The way back rests the same way (`app.js go`): the second half of a double press on the back arrow opened 기록실 or 경기장.
    "난이도 보통 도전" chooses 보통 on the ground it names (`setGroundLevel`), as a press on 보통 there would; it had left 쉬움 chosen, and 출전 played that.
    Pressed, the listing it names stands on top of the market for this visit (`params.first`). Rewards are not named, the 보상 button says them. No count of days, nothing that runs out.
  - Up to 8 teams and 30 matches (`FEW_DRAFTS`, `FEW_MATCHES`), or until all is known; then, and for every save that is past that, the lobby is as it always was.
  - It is kept in `save.tips` { at, n, seen } (`logic.cleanTips`), a field that only a save that had such a line has. A new thing of the game is one more row in `STEPS`.
