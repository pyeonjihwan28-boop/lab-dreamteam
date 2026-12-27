// trade.js - the 거래소 screen (view 'trade'). The user's request of 2026-12-18, "WIFI있을떄 되는 카드 거래도
// 만들어 (코인또는 카드로 교환, 예 : A카드 = B카드 +5000코인)", narrowed the same evening: a listing is ONE card for
// an asking price ("거래를 정확히는 코인으로 즉 요구 금액"); the card's 강화 stars are shown like the 도감 card and go
// with it ("이것도 거래에 보이게 즉(강화 등급도 보이게)", "별도 함께 넘어감"); an enhanced card is an item of its own
// ("강화한 카드는 다르게 분류해서 해결해"). Rules: docs/02-systems/card-trading.md and
// docs/99-decisions/DEC-0011-card-trading.md. Classes are prefixed trd- (trade.css).
//
// What the screen posts and shows:
//   판매 (a listing) = give { card, coins: 0, enh? } for want { card: null, coins: 1..COIN_CAP } - the only shape
//     this screen posts. The sell picker classifies the 도감 as logic.tradeSellInfo does: a card at ★L > 0 is ONE
//     강화 카드 (posted with enh = L: its stars go with it, and the seller's level is 0 while it is listed) plus
//     copies - 1 일반 사본 (posted without enh: the seller keeps ★L); a card at ★0 has 일반 사본 only. Two sections,
//     강화 카드 / 일반 카드, each with its own search and filters; a row the bank refuses shows the bank's reason.
//   시장 (market): 전체 / 강화 카드 / 일반 카드 tabs. A listing's card is drawn like the 도감 card with the LISTED stars
//     and the OVR the buyer gets, with the seller, 요구 금액, time left, what it does to my own card
//     (logic.tradeReceiveInfo: "받으면 ★2가 돼요", "받으면 사본 +1 · 다음 ★3까지 사본 1장 더") and 구매, disabled with
//     the reason (coins, my own listing, a full copy count). My own listings are in the market too (구매 disabled).
//   Older card ⇄ card offers (any other valid shape) keep the generic two-sided layout and 수락.
//   내 판매 and 최근 거래 show each card with its listed stars ("판매 중 · 5,000 코인", "판매 완료 · +5,000 코인",
//     "카드와 ★1이 돌아왔어요").
//
// Built on what is already tested, used as it is:
//   trade-net.js  the protocol (shared market documents, leases, the save's journal); never throws
//   logic.js      tradeBank (the save-side moves and the "may this leave the save" answers), tradeLedger,
//                 tradeSellInfo / tradeReceiveInfo (the bank's rules in the screen's terms)
//   store.js      (app.store) cloud() -> { db, user, uid, canWrite }, tradeLock (one tab trades at a time),
//                 tradeCommit(save) (trade-net's commit: throws unless the step is really on disk)
// Exports:
//   tradeView     { id: 'trade', render(root, params, app), leave(app) }; params.sell = { card, enh } comes from
//                 the 도감 card detail's "거래소에 팔기" (the user's decision of 2026-12-19, "카드를 코인 가격에
//                 파는걸로": enh = the card's stars for its 강화 카드, 0 for a plain copy). It is honoured once per
//                 navigation (takeSell): the sell dialog opens on the price step with that item, or on the picker
//                 that shows why not; a closed market says so in one more line instead
//   tradeTile(app) -> { meta, flag } HTML for the lobby tile: a status chip (온라인 / 오프라인 / 권한 없음 /
//                 연결 중 / ...) and the count of trade news not seen yet
//   bootTrade(app) the background reconcile + settle once the game is up (a seller gets paid without opening
//                 the 거래소), and again whenever the connection comes back; never slows the first paint
// Platform rules kept here: no alert / confirm / prompt (in-page dialogs only); names of other viewers come
// from user.profiles(ids) at render time and are never stored (fallback '동료'); every value from shared data
// or another viewer goes through esc(); motion only through app.fly() and trade.css (transform / opacity,
// none under prefers-reduced-motion).

import { createTradeNet, REASONS, MAX_OPEN, COIN_CAP, OFFER_TTL_MS, ENH_CAP } from './trade-net.js';
import { LOCK_REASONS } from './store.js';
import { firebaseProblem, firebaseProblemText, retryFirebaseCloud, CLOUD_EVENT } from './cloud-firebase.js';
import * as L from './logic.js';
import * as C from './components.js';
import * as A from './art.js';
import { accountHTML } from './avatar.js';
import { calmHands } from './ui.js';
import { gain, gainWith, gainWords, lineup } from './team-gain.js';
import { POS_NAME, TIERS, LAB, LABS } from './data.js';

const CONNECT_MS = 10000;     // "연결 중" for at most this long, then the offline state (with 다시 연결)
const CLOUD_MS = 12000;       // store.cloud() answer limit (it has its own per-call limits too)
const BOOT_DELAY_MS = 1500;   // the background settle starts this long after boot (first paint first)
const SETTLE_GAP_MS = 3000;   // snapshot-triggered settles at most this often...
const SETTLE_BACKOFF_MS = 30000; // ...or this often once SETTLE_QUICK settles in a row left something pending
const SETTLE_QUICK = 3;       // pending settles retried after SETTLE_GAP_MS first (a buyer's claim lease is
                              // usually let go within a second or two: the seller is paid at once, not 30 s later)
const TICK_MS = 30000;        // time-left labels refresh
const STORE_LOOK_MS = 5000;   // while the page has no shared store yet: looked for this often (bootTrade)
const PAGE = 30;              // market listings shown before "더 보기"
const UNSEEN_KEY = 'lab-dreamteam-trade-news-v1';
const PRICE_STEPS = [100, 1000, 10000]; // the sell dialog's quick buttons: +100 / +1,000 / +10,000

const esc = (s) => C.esc(s);
const fmt = (n) => C.fmt(n);

function ico(name, size = 20) {
  try { return A.icon(name, { size }) || ''; } catch (err) { console.error('[trade] icon', err); return ''; }
}

function sfx(app, name) {
  try { app.sfx(name); } catch (err) { /* sound is optional */ }
}

/** fn() within ms, or rejects 'timeout' (sync throws become rejections). */
function withTimeout(fn, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve().then(fn).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

function hasPlatform() {
  try { return !!(window.claude && typeof window.claude.use === 'function'); } catch (err) { return false; }
}

/** The Firebase copy (github.io): the account is this browser and its save lies here, on no second device (trade-net's solo). */
function onFirebase() {
  try { return window.claude.firebase === true; } catch (err) { return false; }
}

/** The Firebase project's problem while this page runs on it or should (github.io), else null. */
function fbProblem() {
  try { return firebaseProblem(); } catch (err) { return null; }
}

function isOnlineHint() {
  try { return typeof navigator === 'undefined' || navigator.onLine !== false; } catch (err) { return true; }
}

// ---------------------------------------------------------------------------
// state (one per page: the screen and the background share the net, the watch and the op queue)
// ---------------------------------------------------------------------------

const S = {
  app: null,
  root: null,          // the view root while the screen is shown
  viewLive: false,     // the 거래소 screen is on screen
  leaveT: 0,           // deferred teardown (a re-render of the same view cancels it)
  gen: 0,              // bumps on every (re)entry: stale async steps check it
  phase: 'idle',       // see PHASES
  reason: '',          // extra detail for the phase (Korean)
  cloud: null,         // { db, user, uid, canWrite }
  net: null,
  netKey: '',
  stopWatch: null,
  lockOff: null,
  open: [],            // open offers (watch), newest first - my own included
  mine: [],            // my offer documents in every state (watch)
  names: new Map(),    // uid -> profile name ('' = unknown: shown as 동료); memory only, never stored
  nicks: new Map(),    // uid -> the account's own name in the game (profile.js); memory only
  nicksAsked: new Set(),
  namesAsked: new Set(),
  queue: Promise.resolve(),
  pendingOps: 0,
  opSave: null,        // the save the running operation works on (trade-net's commit checks it)
  busy: '',            // '' | 'post' | 'accept:<id>' | 'cancel:<id>'
  pinned: new Map(),   // offers kept on screen while I buy them (the card flies from there)
  closedHow: new Map(), // offer id -> 'cancelled' | 'expired' | 'failed': how a refunded listing of mine ended, as
                        // this page saw it (최근 거래 says 거둠 / 기한 만료 before the market snapshot shows the document)
  kind: 'all',         // the market tab: 'all' | 'enh' (강화 카드) | 'plain' (일반 카드)
  first: '',           // the listing the lobby's 다음 line named: on top while he is here
  okOnly: false,
  shown: PAGE,
  unseen: 0,
  settleT: 0,
  settling: false,
  settleAgain: false,
  lastSettle: 0,
  misses: 0,           // settles in a row that failed or left something pending (busy lease, offline)
  backoff: false,
  connectT: 0,
  tickT: 0,
  booted: false,
  sure: false,         // the lists come from the store itself, not from a cache or a time limit that ran out
  lostAsked: new Set(), // open offers of mine the market does not show, settled once for it (needsSettle)
  bgRunning: false,
  postOpen: false,
  sell: null,          // the 도감's "거래소에 팔기" of this visit, { card, enh }: kept while the market connects
  sellSeen: new WeakSet(), // params objects already handled (app.setSave() re-renders with the same object)
  sellNote: null,      // { text, online, limit }: the line said when that sale could not start (see takeSell)
  sellT: 0,            // takeSell again once a dialog or an operation in the way is done
};

const PHASES = {
  idle: { chip: '연결 중', kind: 'wait' },
  connecting: {
    chip: '연결 중', kind: 'wait', icon: 'reroll',
    title: '거래소에 연결하는 중이에요',
    text: '잠시만요. 10초 안에 안 되면 다시 연결할 수 있어요.',
  },
  online: { chip: '온라인', kind: 'on' },
  offline: {
    chip: '오프라인', kind: 'off', icon: 'info', act: 'retry',
    title: '오프라인이에요',
    text: '거래소 응답 없음 · 15초마다 자동으로 다시 연결',
  },
  readonly: {
    chip: '권한 없음', kind: 'warn', icon: 'lock', act: 'retry',
    title: '거래할 권한이 없어요',
    text: '쓰기 권한 필요 · 게임 주인에게 편집 권한을 받으세요',
  },
  none: {
    chip: 'claude.ai 전용', kind: 'off', icon: 'info',
    title: 'claude.ai에서 열어야 거래할 수 있어요',
    text: '온라인으로 연 게임에서만 거래 가능',
  },
  unavailable: {
    chip: '연결 안 됨', kind: 'off', icon: 'info', act: 'retry',
    title: '거래소를 지금 쓸 수 없어요',
    text: '잠시 후 다시 연결해 보세요.',
  },
  // the GitHub Pages copy: its Firebase project did not start or refuses (which setting to look at stands in
  // firebaseProblemText(); it is shown behind 자세히)
  firebase: {
    chip: '연결 안 됨', kind: 'warn', icon: 'info', act: 'retry',
    title: '거래소 연결 안 됨',
    text: '인터넷 연결 확인 · 연결되면 바로 열림',
  },
  nouser: {
    chip: '로그인 필요', kind: 'warn', icon: 'lock', act: 'retry',
    title: '로그인해야 거래할 수 있어요',
    text: '로그인한 계정으로 열면 거래 가능',
  },
  'other-tab': {
    chip: '다른 탭에서 사용 중', kind: 'warn', icon: 'copy', act: 'force',
    title: LOCK_REASONS.otherTab,
    text: '거래는 한 탭에서만 · 그 탭의 거래소를 닫거나 이 탭에서 거래하기를 누르세요',
  },
  nostorage: {
    chip: '저장 불가', kind: 'off', icon: 'info',
    title: LOCK_REASONS.noStorage,
    text: '브라우저 설정에서 이 사이트의 데이터 저장을 허용하세요',
  },
};

/** Why I cannot buy my own listing (the protocol says REASONS.own: '자기 제안은 수락할 수 없어요'). */
const OWN_REASON = '내가 올린 판매예요';

/** The protocol's reasons in the words of a 판매 (the others are shown as they are). */
const SALE_SAY = Object.freeze({
  [REASONS.taken]: '이미 다른 사람이 샀어요',
  [REASONS.expired]: '기한이 지난 판매예요',
  [REASONS.notOpen]: '이미 끝난 판매예요',
  [REASONS.notFound]: '판매를 찾을 수 없어요',
  [REASONS.own]: OWN_REASON,
  [REASONS.maxOpen]: `열린 판매는 최대 ${MAX_OPEN}개까지예요`,
});

/** A protocol reason for the person: a 판매's words, or an older offer's ("이미 다른 사람이 거래했어요"). */
function say(reason, sale = true) {
  const r = reason || REASONS.failed;
  if (!sale) return r === REASONS.taken ? '이미 다른 사람이 거래했어요' : r;
  return SALE_SAY[r] || r;
}

// ---------------------------------------------------------------------------
// small model helpers
// ---------------------------------------------------------------------------

function cardOf(app, id) {
  try { return (id && app.db.byId[id]) || null; } catch (err) { return null; }
}

const cardName = (card) => `${card.name} ${card.label}`;

/** Stars an item carries (trade-net's items.enh, 1..ENH_CAP; 0 = a plain copy). */
function starsOf(items) {
  const n = items ? Number(items.enh) : 0;
  return Number.isInteger(n) && n >= 1 && n <= ENH_CAP ? n : 0;
}

const coinsOf = (items) => Math.max(0, Math.floor(Number(items && items.coins) || 0));

/** A 판매: one card (a 강화 카드 with its stars, or a plain copy) for an asking price - the shape this screen posts. */
function isSale(give, want) {
  return !!(give && want && give.card && !(Number(give.coins) > 0) && !want.card && Number(want.coins) > 0);
}

/** The Korean particle after "★n" (n read 영 일 이 삼 사 오 ...: 0 1 3 6 7 8 end in a consonant). */
const josa = (n, withFinal, without) => ([0, 1, 3, 6, 7, 8].includes(Math.abs(Math.trunc(Number(n) || 0)) % 10) ? withFinal : without);
const starWord = (n, withFinal, without) => `★${n}${josa(n, withFinal, without)}`;

/** The 강화 a card is drawn with (components cardHTML `enh`): `stars` and the OVR they give; null at ★0. */
function enhFor(card, stars) {
  if (!card || !(stars > 0)) return null;
  let gain = 1;
  try { gain = Math.max(0, Number(L.enhGain(card.id)) || 0); } catch (err) { gain = 1; }
  return { level: stars, ovr: card.ovr + stars * gain, base: card.ovr };
}

/** A card drawn like the 도감 card: the stars it carries (listed, or mine) with the enhanced OVR and "+n". */
function cardArt(card, stars, size = 'xs', o = {}) {
  if (!card) return C.cardHTML(null, { size });
  return C.cardHTML(card, { size, enh: enhFor(card, stars), ...o });
}

/** My stars on a card now (0 = none, or not in the 도감). */
function myLevel(app, id) {
  try { return Math.max(0, Math.floor(Number(L.enhLevel(app.save, id)) || 0)); } catch (err) { return 0; }
}

/** "천서준 01경기 ★2" (a card with the stars it carries) / "천서준 01경기". */
function cardText(app, id, stars = 0) {
  const card = cardOf(app, id);
  const name = card ? cardName(card) : '알 수 없는 카드';
  return stars > 0 ? `${name} ★${stars}` : name;
}

/** "천서준 01경기 ★2 + 5,000 코인" / "5,000 코인" / "천서준 01경기". */
function itemsText(app, items) {
  if (!items) return '';
  const parts = [];
  if (items.card) parts.push(cardText(app, items.card, starsOf(items)));
  const coins = coinsOf(items);
  if (coins) parts.push(`${fmt(coins)} 코인`);
  return parts.join(' + ');
}

/** A listing's class in the market (the tabs): "강화 카드 ★2" / "일반 카드". */
const kindText = (stars) => (stars > 0 ? `강화 카드 ★${stars}` : '일반 카드');

function kindChip(stars) {
  return `<span class="trd-kind${stars > 0 ? ' is-enh' : ''}">${esc(kindText(stars))}</span>`;
}

/** What came back with a refunded card: "카드와 ★2가 돌아왔어요" / "카드가 돌아왔어요". */
function backText(items) {
  const s = starsOf(items);
  return s > 0 ? `카드와 ${starWord(s, '이', '가')} 돌아왔어요` : '카드가 돌아왔어요';
}

/** "01경기 · FW · OVR 104" (the OVR with the stars it carries). */
function cardLine(card, stars) {
  const e = enhFor(card, stars);
  return `${card.label} · ${card.pos} · OVR ${e ? e.ovr : card.ovr}`;
}

/** "2일 5시간 남음" until `t` (ms, this device's clock; the protocol decides expiry with the store's). */
function leftText(t) {
  const ms = Number(t) - Date.now();
  if (!(ms > 0)) return '기한 지남';
  const min = Math.floor(ms / 60000);
  if (min < 1) return '곧 끝나요';
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return `${d}일 ${h}시간 남음`;
  if (h > 0) return `${h}시간 ${m}분 남음`;
  return `${m}분 남음`;
}

const two = (n) => String(n).padStart(2, '0');
function fmtAt(t) {
  const n = Number(t);
  if (!(n > 0)) return '';
  const d = new Date(n);
  return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

function ledgerEntries(app) {
  try {
    const lg = L.tradeLedger(app.save);
    return lg && Array.isArray(lg.entries) ? lg.entries : [];
  } catch (err) {
    return [];
  }
}

/** An entry made by the account in use (entries from before `by` existed count as its own; so does
 *  every entry while the viewer id is not known yet - only a known other id is another account). */
function isMine(e) {
  const uid = S.cloud ? S.cloud.uid : null;
  return !e.by || !uid || e.by === uid;
}

const ACTIVE = new Set(['posting', 'open', 'cancelling', 'settling', 'claiming']);

function hasActiveSell(app) {
  return ledgerEntries(app).some((e) => e.role === 'sell' && ['posting', 'open', 'cancelling', 'settling'].includes(e.state) && isMine(e));
}

/** Open offers of mine (ledger + documents), for the MAX_OPEN check before posting. */
function openCount(app) {
  const ids = new Set();
  for (const e of ledgerEntries(app)) {
    if (e.role === 'sell' && isMine(e) && ['posting', 'open', 'cancelling'].includes(e.state)) ids.add(e.id);
  }
  const now = Date.now();
  for (const o of S.mine) if (o.status === 'open' && o.expiresAt > now) ids.add(o.id);
  return ids.size;
}

function nameOf(uid) {
  // the account's own name in the game (its profile, profile.js) first, then the platform's, then 동료
  const n = uid ? (S.nicks.get(uid) || S.names.get(uid)) : '';
  return n || '동료';
}

/** The seller's name as a button that opens their profile (계정, 2026-12-20). */
function whoBtn(uid, name) {
  return `<button type="button" class="trd-name trd-who-btn" data-act="who" data-uid="${esc(uid)}" aria-label="${esc(`${name} 프로필 보기`)}">${esc(name)}</button>`;
}

/** The game names of these accounts, from their profiles (asked once per account and page). */
async function loadNicks(app, ids) {
  const ps = app && app.profiles;
  if (!ps || typeof ps.getMany !== 'function') return;
  const want = [...new Set(ids)].filter((id) => typeof id === 'string' && id && !S.nicksAsked.has(id));
  if (!want.length) return;
  want.forEach((id) => S.nicksAsked.add(id));
  let got = null;
  try { got = await ps.getMany(want); } catch (err) { got = null; }
  if (!got) return;
  let changed = false;
  for (const [id, p] of got) {
    const n = p && typeof p.name === 'string' ? p.name : '';
    if (n && S.nicks.get(id) !== n) { S.nicks.set(id, n); changed = true; }
  }
  if (changed && S.viewLive) draw();
}

function bankHas(app, items) {
  try {
    const r = L.tradeBank.has(app.save, items);
    return r && r.ok ? { ok: true, reason: '' } : { ok: false, reason: (r && r.reason) || REASONS.failed };
  } catch (err) {
    return { ok: false, reason: REASONS.failed };
  }
}

function copies(app, id) {
  try { return Math.max(0, Math.floor(Number(L.copiesOf(app.save, id)) || 0)); } catch (err) { return 0; }
}

/** What receiving `items` (a listing's card) does to my 도감 (logic.tradeReceiveInfo), or null. */
function receiveOf(app, items) {
  try { return items && items.card ? L.tradeReceiveInfo(app.save, items) : null; } catch (err) { return null; }
}

function teamGain(save, id, stars) {
  try { return gainWith(save, id, stars); } catch (err) { console.error('[trade] team', err); return null; }
}
/** What the card would do to my team, "김현빈 85 → 천서준 88 · 팀 88 → 89" (team-gain.js), or ''. */
const teamText = (g) => { const w = g && gainWords({ ...g, more: 0 }); return w ? [w.men, w.team].filter(Boolean).map((t) => t.replace(/ /g, '\u00a0')).join(' · ') : ''; };   // (each half stays on one line)
/**
 * My own side of a listing. A card that would play for me says so (2026-12-27: nothing told a newcomer what a card is good for):
 * "내 팀에서 · 김현빈 85 → 천서준 88"; else my copies: "내 ★1 · 받으면 ★2가 돼요", "받으면 사본 +1 · 다음 ★3까지 사본 1장 더".
 */
function meLine(recv, better = null) {
  if (!recv) return '';
  if (better) return `내 팀에서 · ${teamText(better)}`;
  const note = String(recv.note || '');
  return recv.level > 0 && !note.startsWith('내 ') ? `내 ★${recv.level} · ${note}` : note;
}

// ---------------------------------------------------------------------------
// unseen trade news (the lobby badge "until seen"): a count kept in this browser only
// ---------------------------------------------------------------------------

function loadUnseen() {
  try {
    const n = Number(globalThis.localStorage?.getItem(UNSEEN_KEY));
    return Number.isInteger(n) && n > 0 ? Math.min(n, 99) : 0;
  } catch (err) {
    return 0;
  }
}
function saveUnseen() {
  try {
    if (S.unseen > 0) globalThis.localStorage?.setItem(UNSEEN_KEY, String(S.unseen));
    else globalThis.localStorage?.removeItem(UNSEEN_KEY);
  } catch (err) { /* the badge is a nicety */ }
}
S.unseen = loadUnseen();

// ---------------------------------------------------------------------------
// platform: cloud handles, the net, the op queue
// ---------------------------------------------------------------------------

function lockOf(app) {
  try { return app.store && app.store.tradeLock ? app.store.tradeLock : null; } catch (err) { return null; }
}

/** store.cloud() within CLOUD_MS: the handles, null (no platform / db / user / id) or undefined (no answer). */
function cloudOf(app) {
  return new Promise((resolve) => {
    let done = false;
    const t = setTimeout(() => { if (!done) { done = true; resolve(undefined); } }, CLOUD_MS);
    Promise.resolve()
      .then(() => (app.store && typeof app.store.cloud === 'function' ? app.store.cloud() : null))
      .then((c) => { if (!done) { done = true; clearTimeout(t); resolve(c || null); } },
        () => { if (!done) { done = true; clearTimeout(t); resolve(null); } });
  });
}

/** Why store.cloud() gave nothing: no platform, no db (not served / not granted) or no viewer id. */
async function whyNoCloud() {
  if (!hasPlatform()) return 'none';
  try {
    const db = await withTimeout(() => window.claude.use('db'), 3000);
    if (!db) return 'unavailable';
  } catch (err) {
    return 'unavailable';
  }
  return 'nouser';
}

/** The one trade net of this page (a new one when the viewer or the write permission changed). */
function netFor(app, c) {
  const key = `${c.uid}|${c.canWrite}`;
  if (S.net && S.netKey === key && S.net.status() !== 'unavailable') return S.net;
  stopWatch();
  const lock = lockOf(app);
  S.net = createTradeNet({
    db: c.db,
    uid: c.uid,
    canWrite: c.canWrite,
    tabId: lock ? lock.tabId : 't',
    bank: L.tradeBank,
    isCard: L.tradeBank.isCard,
    priceRange: typeof L.tradePriceRange === 'function' ? L.tradePriceRange : null,
    ledger: L.tradeLedger,
    solo: onFirebase(),
    commit: () => {
      // trade-net journals every step before the network step that depends on it: the step must be on
      // this device's disk, in the save the app holds, or it is undone (store.tradeCommit throws)
      if (!S.opSave || app.save !== S.opSave) throw new Error('save replaced');
      app.store.tradeCommit(S.opSave);
    },
  });
  S.netKey = key;
  return S.net;
}

/**
 * Runs one trade-net operation on the app's save, one at a time: takes (or renews) this tab's trade lock,
 * adopts another tab's newer save first, then app.commit() refreshes the header. Never rejects.
 * Resolves the operation's result, or { ok: false, reason, lock: true } when another tab trades.
 */
function run(app, op) {
  S.pendingOps += 1;
  const p = S.queue.then(async () => {
    const lock = lockOf(app);
    if (!lock) return { ok: false, reason: REASONS.unavailable, events: [], pending: 0 };
    const g = lock.acquire();
    if (!g.ok) return { ok: false, reason: g.reason, events: [], pending: 0, lock: true };
    if (g.newer) app.setSave(g.newer);
    S.opSave = app.save;
    try {
      const r = await op(S.opSave);
      return r && typeof r === 'object' ? r : { ok: false, reason: REASONS.failed, events: [], pending: 0 };
    } catch (err) {
      console.error('[trade] operation', err);
      return { ok: false, reason: REASONS.failed, events: [], pending: 0 };
    } finally {
      S.opSave = null;
      try { app.commit(); } catch (err) { console.error('[trade] commit', err); }
    }
  });
  S.queue = p.then(() => {}, () => {});
  return p.then((r) => {
    S.pendingOps -= 1;
    releaseIfIdle(app);
    return r;
  }, () => {
    S.pendingOps -= 1;
    releaseIfIdle(app);
    return { ok: false, reason: REASONS.failed, events: [], pending: 0 };
  });
}

/** Off the screen, the lock is held only while an operation runs (other tabs may open their 거래소). */
function releaseIfIdle(app) {
  if (S.viewLive || S.pendingOps > 0) return;
  try { const lock = lockOf(app); if (lock) lock.release(); } catch (err) { /* it runs out by itself */ }
}

// ---------------------------------------------------------------------------
// phase, tile, events
// ---------------------------------------------------------------------------

function refreshTile(app) {
  try { if (app && typeof app.refreshLobby === 'function') app.refreshLobby(); } catch (err) { console.error('[trade] tile', err); }
}

/** The screen's phase (also what the lobby tile shows); a 도감 sale waiting for it goes on (takeSell). */
function setPhase(phase, reason = '') {
  // on the Firebase copy "no permission" / "cannot be used" has a cause the owner can fix: name it
  if ((phase === 'readonly' || phase === 'unavailable') && fbProblem()) phase = 'firebase';
  let changed = S.phase !== phase || S.reason !== reason;
  S.phase = phase;
  S.reason = reason;
  if (phase !== 'connecting') clearTimeout(S.connectT);
  // the 도감 line belongs to the state it was said in: "…거래소가 열리면 팔 수 있어요" goes once the market is
  // open, the listing limit's line once it is not
  if (S.sellNote && S.sellNote.online !== (phase === 'online')) {
    S.sellNote = null;
    changed = true;
  }
  if (changed) {
    draw();
    refreshTile(S.app);
  }
  takeSell(S.app);
  autoRetry();
}

// While the screen shows 오프라인 it asks again by itself (the user's picture of the 오프라인 panel, 2026-12-21: the
// store had not answered within the time limit and the screen stayed there until 다시 연결 was pressed). Every
// AUTO_RETRY_MS, AUTO_RETRY_MAX times in a row; a connection that comes back starts the count again.
const AUTO_RETRY_MS = 15000;
const AUTO_RETRY_MAX = 8;
function autoRetry() {
  if (S.phase === 'online') S.autoN = 0;
  if (S.autoT) { clearTimeout(S.autoT); S.autoT = null; }
  if (S.phase !== 'offline' || !S.viewLive || !S.app || (S.autoN | 0) >= AUTO_RETRY_MAX) return;
  S.autoT = setTimeout(() => {
    S.autoT = null;
    if (S.phase !== 'offline' || !S.viewLive || !S.app || !isOnlineHint()) return;
    S.autoN = (S.autoN | 0) + 1;
    retry(S.app);
  }, AUTO_RETRY_MS);
}

/** Phase updates from the background: the screen manages its own phase while it is shown. */
function setPhaseBg(phase, reason = '') {
  if (S.viewLive) return;
  setPhase(phase, reason);
}

function phaseOfNet(net) {
  const st = net ? net.status() : 'unavailable';
  return st === 'online' || st === 'offline' || st === 'readonly' ? st : 'unavailable';
}

function eventText(app, e) {
  if (isSale(e.give, e.want)) {
    const card = cardText(app, e.give.card, starsOf(e.give));
    const plain = cardText(app, e.give.card);
    const price = coinsOf(e.want);
    switch (e.type) {
      case 'sold': return `판매 완료 · ${card} → +${fmt(price)} 코인`;
      case 'bought': return `구매 완료 · 받은 것: ${card}`;
      case 'refund':
        if (e.reason === 'expired') return `기한이 지나 판매가 닫혔어요 · ${plain} ${backText(e.give)}`;
        if (e.reason === 'failed') return `올리지 못한 판매 · ${plain} ${backText(e.give)}`;
        if (e.reason === 'tampered') return `사라진 판매를 되찾았어요 · ${plain} ${backText(e.give)}`;
        return `판매를 거뒀어요 · ${plain} ${backText(e.give)}`;
      case 'buyRefund':
        return e.reason === 'taken'
          ? `이미 다른 사람이 샀어요 · ${fmt(price)} 코인이 돌아왔어요`
          : `구매하지 못했어요 · ${fmt(price)} 코인이 돌아왔어요`;
      default: return '';
    }
  }
  const what = itemsText(app, e.items);
  switch (e.type) {
    case 'sold': return `거래 완료 · 받은 것: ${what}`;
    case 'bought': return `거래 완료 · 받은 것: ${what}`;
    case 'refund':
      if (e.reason === 'expired') return `기한이 지나 제안이 닫혔어요 · 돌려받은 것: ${what}`;
      if (e.reason === 'failed') return `올리지 못한 제안 · 돌려받은 것: ${what}`;
      if (e.reason === 'tampered') return `사라진 제안을 되찾았어요 · 돌려받은 것: ${what}`;
      return `거둔 제안 · 돌려받은 것: ${what}`;
    case 'buyRefund':
      return e.reason === 'taken' ? `이미 다른 사람이 거래했어요 · 돌려받은 것: ${what}` : `수락하지 못했어요 · 돌려받은 것: ${what}`;
    default: return '';
  }
}

/** Toasts for what reconcile / settle finished; a lobby badge for news the 거래소 screen has not shown. */
function handleEvents(app, events) {
  const list = (Array.isArray(events) ? events : []).filter((e) => e && ['sold', 'bought', 'refund', 'buyRefund'].includes(e.type));
  if (!list.length) return;
  for (const e of list) if (e.type === 'refund' && e.offerId && e.reason) S.closedHow.set(e.offerId, e.reason);
  if (!S.viewLive) {
    S.unseen = Math.min(99, S.unseen + list.length);
    saveUnseen();
    refreshTile(app);
  }
  sfx(app, 'coin');
  if (list.length > 2) {
    app.toast(`거래 소식 ${list.length}개 · 거래소의 최근 거래에서 확인해 보세요`, { kind: 'good', icon: 'reroll' });
    return;
  }
  for (const e of list) {
    app.toast(eventText(app, e), { kind: e.type === 'sold' || e.type === 'bought' ? 'good' : 'info', icon: e.type === 'sold' || e.type === 'bought' ? 'check' : 'reroll' });
  }
}

// ---------------------------------------------------------------------------
// the market watch and settling
// ---------------------------------------------------------------------------

function stopWatch() {
  if (!S.stopWatch) return;
  try { S.stopWatch(); } catch (err) { /* ignore */ }
  S.stopWatch = null;
}

function startWatch(app) {
  if (S.stopWatch || !S.net) return;
  const net = S.net;
  S.stopWatch = net.watch((snap) => onSnap(app, net, snap));
}

/** Something of mine on the market waits for this save: a payment, a refund or a journal step. */
function needsSettle(app) {
  try {
    if (S.net && S.net.pendingCount(app.save) > 0) return true;
  } catch (err) { /* fall through */ }
  const now = Date.now();
  const entries = ledgerEntries(app);
  for (const o of S.mine) {
    if (o.status === 'taken') return true;
    if (o.status === 'open' && o.expiresAt <= now) return true;
    if (o.status === 'cancelled' && o.refundTok === null) return true;
    const e = entries.find((x) => x.role === 'sell' && x.id === o.id);
    if (e && e.state === 'open' && ((o.status === 'done' && o.doneTok) || (o.status === 'cancelled' && o.refundTok))) return true;
  }
  // solo: an offer the journal calls open and the market does not show has been taken away: settle looks, once for each
  if (onFirebase() && S.sure) {
    for (const o of S.mine) S.lostAsked.delete(o.id);
    const lost = entries.find((e) => e.role === 'sell' && e.state === 'open' && isMine(e) && !S.lostAsked.has(e.id) && !S.mine.some((o) => o.id === e.id));
    if (lost) { S.lostAsked.add(lost.id); return true; }
  }
  return false;
}

function onSnap(app, net, snap) {
  if (net !== S.net || !snap) return;
  if (snap.error) {
    stopWatch();
    const ph = phaseOfNet(net);
    if (S.viewLive) {
      if (['connecting', 'online', 'offline'].includes(S.phase)) setPhase(ph === 'online' ? 'unavailable' : ph, snap.error);
    } else {
      setPhaseBg(ph === 'online' ? 'unavailable' : ph, snap.error);
    }
    return;
  }
  S.open = Array.isArray(snap.open) ? snap.open : [];
  S.mine = Array.isArray(snap.mine) ? snap.mine : [];
  S.sure = !snap.stale && !snap.fromCache;
  if (snap.stale) {
    // nothing definitive within the time limit: the store is out of reach
    if (['idle', 'connecting', 'online'].includes(S.phase)) {
      if (S.viewLive) setPhase('offline');
      else setPhaseBg('offline');
    }
  } else if (!snap.fromCache) {
    if (S.viewLive) {
      if (['connecting', 'offline', 'online', 'unavailable'].includes(S.phase)) setPhase('online');
    } else if (['idle', 'connecting', 'offline', 'online', 'unavailable'].includes(S.phase)) {
      setPhaseBg('online');
    }
  }
  resolveNames(app, [...S.open.map((o) => o.seller), ...S.mine.map((o) => o.buyer)].filter(Boolean));
  loadNicks(app, [...S.open.map((o) => o.seller), ...S.mine.map((o) => o.buyer)].filter(Boolean));
  if (needsSettle(app)) scheduleSettle(app);
  if (S.viewLive) draw();
  else {
    refreshTile(app);
    if (!hasActiveSell(app) && !needsSettle(app)) stopWatch(); // nothing of mine to watch off the screen
  }
}

function scheduleSettle(app, delay = 250) {
  if (!S.net) return;
  if (S.settling) { S.settleAgain = true; return; }
  const gap = S.backoff ? SETTLE_BACKOFF_MS : SETTLE_GAP_MS;
  const wait = Math.max(delay, S.lastSettle + gap - Date.now());
  clearTimeout(S.settleT);
  S.settleT = setTimeout(() => { S.settleT = 0; settleNow(app); }, wait);
}

/** After every settle: a clean one resets the count; the first SETTLE_QUICK pending ones retry after
 *  SETTLE_GAP_MS (a 'busy' lease ends within seconds), later ones wait SETTLE_BACKOFF_MS (offline). */
function noteSettle(r) {
  S.lastSettle = Date.now();
  S.misses = r && r.ok && !(r.pending > 0) ? 0 : S.misses + 1;
  S.backoff = S.misses > SETTLE_QUICK;
}

async function settleNow(app) {
  const net = S.net;
  if (!net || S.settling) return;
  if (S.phase === 'readonly' || S.phase === 'none' || S.phase === 'firebase' || S.phase === 'other-tab') return;
  S.settling = true;
  try {
    const r = await run(app, (s) => net.settle(s));
    noteSettle(r);
    handleEvents(app, r.events);
    if (S.viewLive) draw();
  } finally {
    S.settling = false;
    // a snapshot asked again meanwhile, or this one left something pending: try again soon
    const again = S.settleAgain || (S.misses > 0 && !S.backoff);
    S.settleAgain = false;
    if (again && needsSettle(app)) scheduleSettle(app, 600);
  }
}

/** Names of other viewers at render time (never stored): user.profiles(ids), '' -> 동료. */
async function resolveNames(app, ids) {
  const user = S.cloud ? S.cloud.user : null;
  if (!user || typeof user.profiles !== 'function') return;
  const want = [...new Set(ids)].filter((id) => typeof id === 'string' && id && !S.names.has(id) && !S.namesAsked.has(id));
  if (!want.length) return;
  want.forEach((id) => S.namesAsked.add(id));
  let ps = null;
  try { ps = await withTimeout(() => user.profiles(want), 6000); } catch (err) { ps = null; }
  let changed = false;
  for (const id of want) {
    let n = '';
    try {
      const p = ps && typeof ps === 'object' ? ps[id] : null;
      n = p && typeof p.name === 'string' ? p.name.trim().slice(0, 40) : '';
    } catch (err) { n = ''; }
    S.names.set(id, n);
    if (n) changed = true;
  }
  if (changed && S.viewLive) draw();
}

// ---------------------------------------------------------------------------
// entering / leaving the screen
// ---------------------------------------------------------------------------

function watchLock(app) {
  if (S.lockOff) return;
  const lock = lockOf(app);
  if (!lock || typeof lock.watch !== 'function') return;
  S.lockOff = lock.watch(({ held, busy }) => {
    if (!S.viewLive) return;
    if (!held && busy && S.phase !== 'other-tab') {
      // another tab took the 거래소 (its "이 탭에서 거래하기"): no trade buttons here any more
      setPhase('other-tab');
    } else if (!held && !busy && S.phase === 'other-tab') {
      enter(app); // the other tab let it go
    }
  });
}

async function enter(app) {
  const gen = ++S.gen;
  const alive = () => S.viewLive && gen === S.gen;
  clearTimeout(S.connectT);
  if (!hasPlatform()) {
    // the GitHub Pages copy: a Firebase start that failed (a setting the owner has changed since, a slow
    // first load) is tried again every time the 거래소 is opened or 다시 연결 is pressed
    let ok = false;
    try {
      const p = retryFirebaseCloud();
      if (fbProblem() || S.phase === 'firebase') setPhase('connecting');
      ok = await p;
    } catch (err) { ok = false; }
    if (!alive()) return;
    if (!ok || !hasPlatform()) { setPhase(fbProblem() ? 'firebase' : 'none'); return; }
  }
  if (!isOnlineHint()) { setPhase('offline'); return; }
  const lock = lockOf(app);
  if (!lock) { setPhase('unavailable'); return; }
  watchLock(app);
  const g = lock.acquire();
  if (!g.ok) {
    setPhase(g.reason === LOCK_REASONS.otherTab ? 'other-tab' : 'nostorage');
    // no trading here, but learn the viewer id so 내 판매 tells this account's entries from others'
    if (!S.cloud) cloudOf(app).then((c) => { if (c && alive() && !S.cloud) { S.cloud = c; draw(); } });
    return;
  }
  if (!(S.phase === 'online' && S.stopWatch)) setPhase('connecting');
  S.connectT = setTimeout(() => {
    if (alive() && S.phase === 'connecting') setPhase('offline', '거래소 연결 실패 · 인터넷 확인 후 다시 연결');
  }, CONNECT_MS);
  if (g.newer) app.setSave(g.newer); // another tab's newer save first (re-renders this view: render() only redraws)
  const c = await cloudOf(app);
  if (!alive()) return;
  if (c === undefined) { setPhase('offline', '거래소 연결 실패 · 인터넷 확인 후 다시 연결'); return; }
  if (!c) { const why = await whyNoCloud(); if (alive()) setPhase(why); return; }
  S.cloud = c;
  const net = netFor(app, c);
  if (c.canWrite === false || net.status() === 'readonly') {
    setPhase('readonly');
    // a step left in flight before access was taken away can still be decided by reading
    try {
      if (net.pendingCount(app.save) > 0) {
        const r = await run(app, (s) => net.reconcile(s));
        handleEvents(app, r.events);
        if (alive()) draw();
      }
    } catch (err) { console.error('[trade] reconcile', err); }
    return;
  }
  // online, in this order: reconcile -> settle -> watch
  const r1 = await run(app, (s) => net.reconcile(s));
  if (!alive()) return;
  if (r1.lock) { setPhase('other-tab'); return; }
  handleEvents(app, r1.events);
  const r2 = await run(app, (s) => net.settle(s));
  if (!alive()) return;
  if (r2.lock) { setPhase('other-tab'); return; }
  noteSettle(r2);
  handleEvents(app, r2.events);
  const st = phaseOfNet(net);
  if (st === 'online') setPhase('online');
  else if (st === 'readonly') { setPhase('readonly'); return; }
  else if (st === 'unavailable') { setPhase('unavailable', r2.reason && r2.reason !== REASONS.unavailable ? r2.reason : ''); return; }
  // offline: keep "연결 중" until the 10 s limit; the watch decides (a definitive snapshot = online)
  startWatch(app);
  draw();
}

function exitView(app) {
  S.viewLive = false;
  S.gen += 1;
  S.root = null;
  clearTimeout(S.connectT);
  clearInterval(S.tickT);
  S.tickT = 0;
  // a 도감 sale waits only while the 거래소 is on screen; its line goes with it
  S.sell = null;
  S.sellNote = null;
  clearTimeout(S.sellT);
  S.sellT = 0;
  if (S.lockOff) { try { S.lockOff(); } catch (err) { /* ignore */ } S.lockOff = null; }
  if (!hasActiveSell(app)) stopWatch();
  releaseIfIdle(app);
  refreshTile(app);
}

function retry(app) {
  stopWatch();
  if (S.net && ['readonly', 'unavailable'].includes(S.net.status())) { S.net = null; S.netKey = ''; }
  setPhase('connecting');
  enter(app);
}

function forceHere(app) {
  const lock = lockOf(app);
  if (!lock) return;
  const g = lock.acquire({ force: true });
  if (!g.ok) {
    setPhase(g.reason === LOCK_REASONS.otherTab ? 'other-tab' : 'nostorage');
    return;
  }
  sfx(app, 'click');
  enter(app);
}

// ---------------------------------------------------------------------------
// rendering
// ---------------------------------------------------------------------------

function chipHTML(phase = S.phase) {
  const p = PHASES[phase] || PHASES.idle;
  return `<span class="trd-chip is-${p.kind}"><span class="trd-dot" aria-hidden="true"></span>${esc(p.chip)}</span>`;
}

/** One side of an older offer (card ⇄ card): the card (with any stars it carries) and coins. */
function sideHTML(app, items, label, key) {
  const card = cardOf(app, items && items.card);
  const stars = starsOf(items);
  const coins = coinsOf(items);
  const thumb = card ? `<span class="trd-thumb" aria-hidden="true">${cardArt(card, stars, 'xs')}</span>` : '';
  const e = card ? enhFor(card, stars) : null;
  const text = card
    ? `<span class="trd-cn"><b>${esc(card.name)}${stars ? ` ★${stars}` : ''}</b><small>${esc(card.label)} · ${esc(card.pos)} ${esc(e ? e.ovr : card.ovr)}</small></span>`
    : (items && items.card ? '<span class="trd-cn"><b>알 수 없는 카드</b></span>' : '');
  const coin = coins
    ? `<span class="trd-coins">${text ? '<i aria-hidden="true">+</i>' : ''}${C.coinHTML(coins)}<span class="sr-only"> 코인</span></span>`
    : '';
  return `<div class="trd-side${card ? '' : ' is-coins'}" data-side="${key}">
    <span class="trd-side-k">${esc(label)}</span>
    <div class="trd-side-b">${thumb}<span class="trd-side-t">${text}${coin}</span></div>
  </div>`;
}

function headHTML() {
  return `<header class="view-head trd-head">
    <button type="button" data-act="home" aria-label="로비로">${ico('back', 22)}</button>
    <h1>카드 거래</h1>
    <span class="en">TRADE</span>
  </header>`;
}

function bandHTML(app) {
  let n = 0;
  let all = 0;
  try { n = L.ownedCount(app.save); all = Math.max(n, L.totalCopies(app.save)); } catch (err) { /* zeros */ }
  const total = app.db.total || 84;
  const canPost = S.phase === 'online';
  // the 도감 card that could not go up because of the listing limit (while that limit still holds)
  const note = S.sellNote;
  const from = canPost && note && note.online && (!note.limit || openCount(app) >= MAX_OPEN)
    ? `<p class="trd-band-from" id="trd-from">${esc(note.text)}</p>`
    : '';
  return `<section class="trd-band on-green" aria-labelledby="trd-band-t">
    <div class="trd-band-txt">
      <h2 class="trd-band-t" id="trd-band-t">거래소</h2>
      <p class="trd-band-st"><span class="sr-only">거래소 상태 </span>${chipHTML()}</p>
      <p class="trd-band-me" id="trd-album">도감 <b class="num">${fmt(n)}</b>/${fmt(total)} · 카드 <b class="num">${fmt(all)}</b>장</p>
    </div>
    ${canPost ? `<button type="button" class="btn btn-dark btn-lg trd-new" data-act="new" data-k="new"${S.busy ? ' disabled' : ''}>${ico('plus', 20)}<span>카드 팔기</span></button>` : ''}
    ${from}
  </section>`;
}

function stateHTML() {
  const p = PHASES[S.phase === 'idle' ? 'connecting' : S.phase] || PHASES.connecting;
  let why = S.reason;
  if (S.phase === 'firebase') {
    const t = firebaseProblemText(fbProblem());
    why = [t.title, t.text, why || t.why].filter(Boolean).join(' ');
  }
  const act = p.act === 'retry'
    ? `<button type="button" class="btn btn-primary" data-act="retry" data-k="retry">${ico('reroll', 20)}<span>${S.phase === 'readonly' ? '권한 다시 확인' : '다시 연결'}</span></button>`
    : p.act === 'force'
      ? `<button type="button" class="btn btn-primary" data-act="force" data-k="force">이 탭에서 거래하기</button>`
      : '';
  return `<section class="trd-state is-${p.kind}${S.phase === 'connecting' || S.phase === 'idle' ? ' is-busy' : ''}" aria-labelledby="trd-state-t">
    <span class="trd-state-ic" aria-hidden="true">${ico(p.icon || 'info', 30)}</span>
    <div class="trd-state-txt">
      <h2 class="trd-state-t" id="trd-state-t">${esc(p.title || '거래소에 연결하는 중이에요')}</h2>
      <p class="trd-state-d">${esc(p.text || '')}</p>
      ${why ? `<details class="more"><summary>자세히</summary><p>${esc(why)}</p></details>` : ''}
      ${S.sellNote && !S.sellNote.online ? `<p class="trd-state-from" id="trd-from">${esc(S.sellNote.text)}</p>` : ''}
      ${S.phase === 'connecting' || S.phase === 'idle' ? '<span class="trd-wait" aria-hidden="true"><i></i></span>' : ''}
      <p class="trd-state-note">나머지 게임은 그대로 할 수 있어요.</p>
      ${act ? `<div class="trd-state-acts">${act}</div>` : ''}
    </div>
  </section>`;
}

/** A market row's model: may I buy it (and why not), what its card does to mine, its class. */
function rowOf(app, o) {
  const uid = S.cloud ? S.cloud.uid : null;
  const own = !!uid && o.seller === uid;
  const sale = isSale(o.give, o.want);
  const stars = starsOf(o.give);
  const recv = receiveOf(app, o.give);
  let has;
  if (own) has = { ok: false, reason: sale ? OWN_REASON : REASONS.own };
  else {
    has = bankHas(app, o.want);
    if (has.ok && recv && recv.full) has = { ok: false, reason: String(recv.note || REASONS.failed) };
  }
  // (asked only for the rows that are drawn)
  return { o, own, sale, stars, kind: stars > 0 ? 'enh' : 'plain', recv, has, get better() { return own || !recv ? null : teamGain(app.save, recv.card, stars); } };
}

/**
 * A 판매 whose 요구 금액 is its card's 하한선, the lowest price logic.tradePriceRange allows (the user's "요구 금액에서
 * 하한선에 팔면 하한선 표시 뜨게", 2026-12-20): it wears a 하한선 tag in the market, in 내 판매 and in the form's summary.
 */
function atFloor(cardId, stars, price) {
  try {
    const r = typeof L.tradePriceRange === 'function' ? L.tradePriceRange(cardId, stars > 0 ? stars : 0) : null;
    return !!r && Number.isInteger(price) && price > 0 && price === r.min;
  } catch (err) {
    return false;
  }
}
const FLOOR_TAG = '<span class="trd-tag is-floor">하한선</span>';

/** A 판매 in the market: the card as listed (stars, the OVR I would get), my side, the seller, 요구 금액, 구매. */
function saleHTML(app, r) {
  const { o, has, own, stars } = r;
  const card = cardOf(app, o.give.card);
  const price = coinsOf(o.want);
  const busy = S.busy === `accept:${o.id}`;
  const can = has.ok && S.phase === 'online' && !S.busy;
  const seller = nameOf(o.seller);
  const me = own || (r.recv && r.recv.full) ? '' : meLine(r.recv, r.better); // a full copy count is the 구매 reason already
  const floor = atFloor(o.give.card, stars, price);
  const label = `구매: ${cardText(app, o.give.card, stars)}, ${kindText(stars)}, 요구 금액 ${fmt(price)} 코인${floor ? ' (하한선)' : ''}, ${own ? '내 판매' : `${seller}님의 판매`}${has.ok ? '' : `, ${has.reason}`}`;
  return `<li class="trd-offer trd-sale is-${r.kind}${has.ok ? ' is-ok' : ''}${busy ? ' is-busy' : ''}${own ? ' is-own' : ''}" data-offer="${esc(o.id)}" data-kind="${r.kind}">
    <div class="trd-sale-card" data-side="give">${cardArt(card, stars, 'sm')}</div>
    <div class="trd-sale-body">
      <p class="trd-sale-top">${kindChip(stars)}<span class="trd-left" data-exp="${esc(o.expiresAt)}">${esc(leftText(o.expiresAt))}</span></p>
      <p class="trd-sale-name"><b>${esc(card ? card.name : '알 수 없는 카드')}</b>${card ? `<span>${esc(cardLine(card, stars))}</span>` : ''}</p>
      ${me ? `<p class="trd-sale-me${r.better ? ' is-team' : ''}">${esc(me)}</p>` : ''}
      <p class="trd-who">${own ? '<b class="trd-name is-me">내 판매</b>' : `${accountHTML(o.seller, seller, { size: 'sm' })}${whoBtn(o.seller, seller)}<span>님의 판매</span>`}</p>
    </div>
    <div class="trd-sale-foot">
      <p class="trd-price${floor ? ' is-floor' : ''}"><span class="trd-price-k">요구 금액</span> ${C.coinHTML(price)} <span class="trd-price-u">코인</span>${floor ? ` ${FLOOR_TAG}` : ''}</p>
      ${has.ok ? '' : `<p class="trd-why">${esc(has.reason)}</p>`}
      <button type="button" class="btn btn-primary btn-sm trd-accept" data-act="accept" data-id="${esc(o.id)}" data-k="accept:${esc(o.id)}"${can ? '' : ' disabled'} aria-label="${esc(label)}">${busy ? '사는 중…' : '구매'}</button>
    </div>
  </li>`;
}

/** An older offer (card ⇄ card, or any shape but a 판매): both sides, as it was posted, and 수락. */
function genericHTML(app, r) {
  const { o, has, own } = r;
  const busy = S.busy === `accept:${o.id}`;
  const name = own ? '나' : nameOf(o.seller);
  const can = has.ok && S.phase === 'online' && !S.busy;
  const me = own || (r.recv && r.recv.full) ? '' : meLine(r.recv, r.better);
  const label = `수락: ${own ? '내' : `${name}님의`} 제안, 받는 것 ${itemsText(app, o.give)}, 주는 것 ${itemsText(app, o.want)}`;
  return `<li class="trd-offer is-generic${has.ok ? ' is-ok' : ''}${busy ? ' is-busy' : ''}${own ? ' is-own' : ''}" data-offer="${esc(o.id)}" data-kind="${r.kind}">
    <div class="trd-offer-top">
      <span class="trd-who">${own ? '<b class="trd-name is-me">내 제안</b>' : `${accountHTML(o.seller, name, { size: 'sm' })}<b class="trd-name">${esc(name)}</b><span>님의 제안</span>`}<span class="trd-kind is-swap">교환 제안</span></span>
      <span class="trd-left" data-exp="${esc(o.expiresAt)}">${esc(leftText(o.expiresAt))}</span>
    </div>
    <div class="trd-offer-mid">
      ${sideHTML(app, o.give, '내놓는 것', 'give')}
      <span class="trd-x" aria-hidden="true">⇄</span>
      ${sideHTML(app, o.want, '원하는 것', 'want')}
    </div>
    ${me ? `<p class="trd-sale-me">${esc(me)}</p>` : ''}
    <div class="trd-offer-foot">
      ${has.ok ? '<span class="trd-tag is-ok">수락 가능</span>' : `<span class="trd-why">${esc(has.reason)}</span>`}
      <button type="button" class="btn btn-primary btn-sm trd-accept" data-act="accept" data-id="${esc(o.id)}" data-k="accept:${esc(o.id)}"${can ? '' : ' disabled'} aria-label="${esc(label)}">${busy ? '거래하는 중…' : '수락'}</button>
    </div>
  </li>`;
}

function marketRows(app) {
  const now = Date.now();
  const list = S.open.filter((o) => o.expiresAt > now);
  for (const [id, o] of S.pinned) if (!list.some((x) => x.id === id)) list.unshift(o);
  const i = S.first ? list.findIndex((o) => o.id === S.first) : -1;
  if (i > 0) list.unshift(...list.splice(i, 1));
  return list.map((o) => rowOf(app, o));
}

const KINDS = [['all', '전체'], ['enh', '강화 카드'], ['plain', '일반 카드']];

function marketHTML(app) {
  const rows = marketRows(app);
  const count = { all: rows.length, enh: 0, plain: 0 };
  rows.forEach((r) => { count[r.kind] += 1; });
  const inTab = S.kind === 'all' ? rows : rows.filter((r) => r.kind === S.kind);
  const okN = inTab.filter((r) => r.has.ok).length;
  const shown = S.okOnly ? inTab.filter((r) => r.has.ok || S.pinned.has(r.o.id)) : inTab;
  const page = shown.slice(0, S.shown);
  let body;
  if (page.length) {
    body = `<ul class="trd-list" id="trd-market-list">${page.map((r) => (r.sale ? saleHTML(app, r) : genericHTML(app, r))).join('')}</ul>`;
  } else if (!rows.length) {
    body = `<div class="trd-empty"><p class="trd-empty-t">아직 올라온 판매가 없어요</p>
      <p class="trd-empty-d">판매 중인 카드 없음 · 먼저 팔아 보세요</p>
      <button type="button" class="btn btn-primary" data-act="new" data-k="new2"${S.busy ? ' disabled' : ''}>${ico('plus', 20)}<span>카드 팔기</span></button></div>`;
  } else if (!inTab.length) {
    body = `<div class="trd-empty trd-empty-sm"><p class="trd-empty-t">${S.kind === 'enh' ? '강화 카드 판매가 없어요' : '일반 카드 판매가 없어요'}</p>
      <p class="trd-empty-d">전체 탭에서 다른 판매를 볼 수 있어요.</p></div>`;
  } else {
    body = `<div class="trd-empty trd-empty-sm"><p class="trd-empty-t">지금 살 수 있는 판매가 없어요</p>
      <p class="trd-empty-d">살 수 있는 카드 없음 · 구매 가능만 보기를 끄면 전체 표시</p></div>`;
  }
  const more = shown.length > page.length
    ? `<button type="button" class="btn btn-ghost btn-block trd-more" data-act="more" data-k="more">더 보기 (${fmt(shown.length - page.length)}개 남음)</button>`
    : '';
  const tabs = KINDS.map(([k, t]) => `<button type="button" data-act="kind" data-kind="${k}" data-k="kind:${k}" aria-pressed="${S.kind === k}"><span>${esc(t)}</span> <span class="trd-tab-n">${fmt(count[k])}</span></button>`).join('');
  return `<section class="trd-sec trd-market" aria-labelledby="trd-market-h">
    <div class="sec-head"><h2 id="trd-market-h">시장</h2><span class="en" aria-hidden="true">MARKET</span></div>
    <div class="seg trd-kinds" role="group" aria-label="판매 종류">${tabs}</div>
    <div class="trd-tools">
      <p class="trd-count">판매 <b class="num">${fmt(inTab.length)}</b>개 · 구매 가능 <b class="num">${fmt(okN)}</b>개</p>
      <label class="switch trd-okonly"><input type="checkbox" id="trd-okonly"${S.okOnly ? ' checked' : ''}><span>구매 가능만</span></label>
    </div>
    ${page.some((r) => r.kind === 'enh') ? '<p class="trd-enh-line"><span class="trd-enh-ic" aria-hidden="true">★</span><span>강화 카드는 별도 함께 넘어와요</span></p>' : ''}
    ${body}
    ${more}
  </section>`;
}

/** My offers that are not finished: the journal (escrow mine:true) plus my documents still open / taken. */
function myRows(app) {
  const rows = new Map();
  for (const e of ledgerEntries(app)) {
    if (!ACTIVE.has(e.state) || !isMine(e)) continue;
    rows.set(`${e.role}:${e.id}`, { id: e.id, role: e.role, give: e.give, want: e.want, local: e.state, doc: null, at: e.at });
  }
  for (const o of S.mine) {
    if (o.status !== 'open' && o.status !== 'taken') continue;
    const k = `sell:${o.id}`;
    const r = rows.get(k) || { id: o.id, role: 'sell', give: o.give, want: o.want, local: null, doc: null, at: o.createdAt };
    r.doc = o;
    rows.set(k, r);
  }
  return [...rows.values()].sort((a, b) => ((b.doc ? b.doc.createdAt : b.at) - (a.doc ? a.doc.createdAt : a.at)));
}

/** Escrow held for another account that signed in on this browser (shown only as a count). */
function otherEscrow(app) {
  return ledgerEntries(app).filter((e) => ACTIVE.has(e.state) && !isMine(e)).length;
}

/** Where one of my offers stands: { chip, kind, left, canCancel }. */
function mineState(r, sale) {
  const o = r.doc;
  const now = Date.now();
  const price = coinsOf(r.want);
  const open = sale ? `판매 중 · ${fmt(price)} 코인` : '열림';
  if (r.role === 'buy') return { chip: sale ? '구매 처리 중' : '수락 처리 중', kind: 'wait' };
  if (r.local === 'posting') return { chip: sale ? `올리는 중 · ${fmt(price)} 코인` : '올리는 중', kind: 'wait' };
  if (r.local === 'cancelling') return { chip: '거두는 중', kind: 'wait' };
  if (r.local === 'settling' || (o && o.status === 'taken')) {
    const who = o && o.buyer ? nameOf(o.buyer) : '';
    return { chip: sale ? (who ? `${who}님이 구매 · 정산 중` : '팔렸어요 · 정산 중') : (who ? `${who}님이 수락 · 정산 중` : '수락됨 · 정산 중'), kind: 'good' };
  }
  if (o && o.status === 'open' && o.expiresAt <= now) return { chip: '기한 지남 · 곧 돌려받아요', kind: 'wait' };
  if (o && o.status === 'open') return { chip: open, kind: 'open', left: leftText(o.expiresAt), canCancel: true };
  if (r.local === 'open') return { chip: open, kind: 'open' }; // the journal says so; the document is not in view
  return { chip: '확인하는 중', kind: 'wait' };
}

function mineRowHTML(app, r) {
  const sale = isSale(r.give, r.want);
  const st = mineState(r, sale);
  const busy = S.busy === `cancel:${r.id}`;
  const online = S.phase === 'online';
  const what = sale ? cardText(app, r.give.card, starsOf(r.give)) : `${itemsText(app, r.give)} ⇄ ${itemsText(app, r.want)}`;
  const btn = st.canCancel && online
    ? `<button type="button" class="btn btn-ghost btn-sm trd-cancel" data-act="cancel" data-id="${esc(r.id)}" data-k="cancel:${esc(r.id)}"${S.busy ? ' disabled' : ''} aria-label="${esc(`${sale ? '판매' : '제안'} 거두기: ${what}`)}">${busy ? '거두는 중…' : '거두기'}</button>`
    : '';
  const left = st.left ? `<span class="trd-left" data-exp="${esc(r.doc.expiresAt)}">${esc(st.left)}</span>` : '';
  if (sale) {
    const stars = starsOf(r.give);
    const card = cardOf(app, r.give.card);
    return `<li class="trd-offer trd-sale trd-mine-row is-${stars > 0 ? 'enh' : 'plain'} is-${st.kind}" data-mine="${esc(r.id)}" data-kind="${stars > 0 ? 'enh' : 'plain'}">
      <div class="trd-sale-card" data-side="give">${cardArt(card, stars, 'sm')}</div>
      <div class="trd-sale-body">
        <p class="trd-sale-top">${kindChip(stars)}${left}</p>
        <p class="trd-sale-name"><b>${esc(card ? card.name : '알 수 없는 카드')}</b>${card ? `<span>${esc(cardLine(card, stars))}</span>` : ''}</p>
        <p class="trd-sale-st"><span class="trd-st is-${st.kind}">${esc(st.chip)}</span>${atFloor(r.give.card, stars, coinsOf(r.want)) ? ` ${FLOOR_TAG}` : ''}</p>
      </div>
      ${btn ? `<div class="trd-sale-foot">${btn}</div>` : ''}
    </li>`;
  }
  return `<li class="trd-offer trd-mine-row is-generic is-${st.kind}" data-mine="${esc(r.id)}">
    <div class="trd-offer-top">
      <span class="trd-st is-${st.kind}">${esc(st.chip)}</span>
      ${left}
    </div>
    <div class="trd-offer-mid">
      ${sideHTML(app, r.give, r.role === 'buy' ? '받을 것' : '내놓은 것', 'give')}
      <span class="trd-x" aria-hidden="true">⇄</span>
      ${sideHTML(app, r.want, r.role === 'buy' ? '낸 것' : '원하는 것', 'want')}
    </div>
    ${btn ? `<div class="trd-offer-foot">${btn}</div>` : ''}
  </li>`;
}

function mineHTML(app) {
  const rows = myRows(app);
  const others = otherEscrow(app);
  const online = S.phase === 'online';
  const open = openCount(app);
  const later = S.phase === 'other-tab' ? '이 탭에서 거래하면 거둘 수 있어요'
    : S.phase === 'readonly' ? '쓰기 권한을 받으면 거둘 수 있어요'
      : S.phase === 'none' ? 'claude.ai에서 열면 정리돼요'
        : '연결되면 거둘 수 있어요';
  const body = rows.length
    ? `<ul class="trd-list" id="trd-mine-list">${rows.map((r) => mineRowHTML(app, r)).join('')}</ul>`
    : `<p class="trd-none">올린 판매 없음 · 한 번에 ${MAX_OPEN}개까지</p>`;
  return `<section class="trd-sec trd-mine${rows.length ? '' : ' is-none'}" aria-labelledby="trd-mine-h">
    <div class="sec-head"><h2 id="trd-mine-h">내 판매</h2><span class="en" aria-hidden="true">MY SALES</span></div>
    ${rows.length ? `<p class="trd-count">열린 판매 <b class="num">${fmt(open)}</b> / ${MAX_OPEN}${online ? '' : ` · ${later}`}</p>` : ''}
    ${body}
    ${others ? `<p class="trd-note">이 브라우저의 다른 계정이 올린 거래 ${fmt(others)}건은 그 계정으로 열면 보여요.</p>` : ''}
  </section>`;
}

/** How a refunded listing of mine ended: 기한 만료 / 거둠 (its document's reason, else what this page saw) / 돌려받음. */
function backLabel(id) {
  const doc = S.mine.find((o) => o.id === id);
  const how = (doc && doc.reason) || S.closedHow.get(id) || '';
  return how === 'expired' ? '기한 만료' : how === 'cancelled' ? '거둠' : '돌려받음';
}

/** A finished 판매 of mine: the card with its listed stars, what happened, when. */
function histSaleHTML(app, e) {
  const stars = starsOf(e.give);
  const price = coinsOf(e.want);
  const card = cardOf(app, e.give.card);
  const name = cardText(app, e.give.card, stars);
  let k;
  let t;
  let kind = 'done';
  if (e.role === 'sell') {
    if (e.state === 'done') {
      k = `판매 완료 · +${fmt(price)} 코인`;
      t = name;
    } else if (e.state === 'refunded') {
      k = backLabel(e.id);
      kind = 'back';
      t = `${backText(e.give)} · ${cardText(app, e.give.card)}`;
    } else {
      k = '정리됨';
      kind = 'back';
      t = `${name} · 다른 기기에서 끝난 판매예요`;
    }
  } else if (e.state === 'done') {
    k = `구매 완료 · −${fmt(price)} 코인`;
    t = name;
  } else {
    k = '구매 못 함';
    kind = 'back';
    t = `${fmt(price)} 코인이 돌아왔어요 · ${name}`;
  }
  return `<li class="trd-h trd-h-sale is-${kind}" data-hist="${esc(e.id)}">
    <span class="trd-h-card" aria-hidden="true">${cardArt(card, stars, 'xs')}</span>
    <span class="trd-h-k">${esc(k)}</span>
    <span class="trd-h-t">${esc(t)}</span>
    <span class="trd-h-at">${esc(fmtAt(e.upd))}</span>
  </li>`;
}

function histRowHTML(app, e) {
  if (isSale(e.give, e.want)) return histSaleHTML(app, e);
  let label = '';
  let kind = 'done';
  let text = '';
  if (e.role === 'sell') {
    if (e.state === 'done') {
      label = '거래 완료';
      text = `받은 것 ${itemsText(app, e.want)} · 준 것 ${itemsText(app, e.give)}`;
    } else if (e.state === 'refunded') {
      label = backLabel(e.id);
      kind = 'back';
      text = `돌려받은 것 ${itemsText(app, e.give)}`;
    } else {
      label = '정리됨';
      kind = 'back';
      text = `${itemsText(app, e.give)} ⇄ ${itemsText(app, e.want)} · 다른 기기에서 끝난 제안이에요`;
    }
  } else if (e.state === 'done') {
    label = '거래 완료';
    text = `받은 것 ${itemsText(app, e.give)} · 준 것 ${itemsText(app, e.want)}`;
  } else {
    label = '수락 못 함';
    kind = 'back';
    text = `돌려받은 것 ${itemsText(app, e.want)}`;
  }
  return `<li class="trd-h is-${kind}" data-hist="${esc(e.id)}"><span class="trd-h-k">${esc(label)}</span><span class="trd-h-t">${esc(text)}</span><span class="trd-h-at">${esc(fmtAt(e.upd))}</span></li>`;
}

function historyHTML(app) {
  const done = ledgerEntries(app)
    .filter((e) => !ACTIVE.has(e.state) && isMine(e))
    .sort((a, b) => b.upd - a.upd)
    .slice(0, 12);
  if (!done.length) return '';
  return `<section class="trd-sec trd-hist" aria-labelledby="trd-hist-h">
    <div class="sec-head"><h2 id="trd-hist-h">최근 거래</h2><span class="en" aria-hidden="true">HISTORY</span></div>
    <ol class="trd-hl">${done.map((e) => histRowHTML(app, e)).join('')}</ol>
  </section>`;
}

function rulesHTML() {
  const days = Math.round(OFFER_TTL_MS / 86400000);
  return `<p class="trd-rules">판매는 카드 한 장에 요구 금액을 정해 올려요. 요구 금액은 카드마다 하한선과 상한선이 있어서 그 사이에서만 정할 수 있어요(카드 등급과 별이 높을수록 높아요). 한 사람당 ${MAX_OPEN}개까지, ${days}일 동안 열려 있어요.
    강화 카드를 팔면 별도 함께 넘어가고, 일반 사본을 팔면 내 별은 그대로예요. 산 사람의 별은 자기 별과 받은 별 중 높은 쪽이 돼요.
    베스트 VII나 드래프트 중인 팀에 있는 카드의 마지막 한 장은 팔 수 없어요. 올린 카드와 별은 판매에 보관되고, 거두거나 기한이 지나면 돌아와요. 거래 수수료는 없어요.</p>`;
}

/** Phones: 내 판매, 시장, 최근 거래 in one column; desktop: 시장 on the left, the other two on the right. */
function viewHTML(app) {
  const online = S.phase === 'online';
  return `<div class="wrap trd-wrap">
    ${headHTML()}
    ${bandHTML(app)}
    ${online ? '' : stateHTML()}
    <div class="trd-grid${online ? '' : ' is-closed'}">
      ${mineHTML(app)}
      ${online ? marketHTML(app) : ''}
      ${historyHTML(app)}
    </div>
    ${rulesHTML()}
  </div>`;
}

/** Redraws the screen in place, keeping the scroll offset and the focused control (data-k). Throws only
 *  from render() (the shell then shows its error panel); later redraws log and keep what is on screen. */
function paint(root, app) {
  const top = root.scrollTop;
  const ae = document.activeElement;
  const key = ae && root.contains(ae) ? (ae.closest('[data-k]') || ae).getAttribute('data-k') || (ae.id ? `#${ae.id}` : '') : '';
  root.innerHTML = viewHTML(app);
  root.scrollTop = top;
  if (!key) return;
  const again = key.startsWith('#') ? root.querySelector(`#${CSS.escape(key.slice(1))}`) : root.querySelector(`[data-k="${CSS.escape(key)}"]`);
  if (again && !again.disabled) {
    try { again.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  } else if (ae && !ae.isConnected) {
    try { root.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  }
}

function draw() {
  const root = S.root;
  const app = S.app;
  if (!root || !root.isConnected || !app || !S.viewLive) return;
  try {
    paint(root, app);
  } catch (err) {
    console.error('[trade] draw', err);
  }
}

/** Time-left labels (and offers that ran out) without a full redraw. */
function tick(app) {
  const root = S.root;
  if (!root || !root.isConnected) return;
  let expired = false;
  root.querySelectorAll('[data-exp]').forEach((el) => {
    const t = Number(el.getAttribute('data-exp'));
    el.textContent = leftText(t);
    if (!(t > Date.now())) expired = true;
  });
  if (needsSettle(app)) scheduleSettle(app);
  if (expired) draw();
}

// ---------------------------------------------------------------------------
// dialogs: buy (accept), cancel, sell (post)
// ---------------------------------------------------------------------------

/** app.dialog with two actions; the OK button's own sound plays after an await (data-ui-sound="late"). */
async function confirmBox(app, { title, en = '', body, ok, cancel = '취소', danger = false }) {
  const v = await app.dialog({
    title,
    en,
    body,
    wide: true,
    actions: [
      { label: cancel, kind: 'ghost', value: false },
      { label: ok, kind: danger ? 'danger' : 'primary', value: true },
    ],
    onOpen: (d) => {
      const b = d.querySelector('[data-dlg-i="1"]');
      if (b) b.setAttribute('data-ui-sound', 'late');
    },
  });
  return v === true;
}

/** "코인 8,000 → 3,000 · 천서준 01경기 1장 → 2장 · 강화 ★1 → ★2" for paying `pay` and getting `get`. */
function afterLine(app, pay, get) {
  const coins = Math.max(0, Number(app.save.coins) || 0);
  const delta = coinsOf(get) - coinsOf(pay);
  const parts = [];
  if (delta) parts.push(`코인 ${fmt(coins)} → ${fmt(coins + delta)}`);
  const payCard = cardOf(app, pay.card);
  if (payCard) parts.push(`${cardName(payCard)} ${fmt(copies(app, payCard.id))}장 → ${fmt(copies(app, payCard.id) - 1)}장`);
  const getCard = cardOf(app, get.card);
  if (getCard) {
    const n = copies(app, getCard.id);
    parts.push(n ? `${cardName(getCard)} ${fmt(n)}장 → ${fmt(n + 1)}장` : `${cardName(getCard)} 도감에 새로 들어와요`);
    const s = starsOf(get);
    const lv = myLevel(app, getCard.id);
    if (s > lv) parts.push(`강화 ★${lv} → ★${s}`);
  }
  return parts.join(' · ');
}

/** The buy confirm of a 판매: what I pay and get, what it does to my stars, no way back. */
function buyBodyHTML(app, r0) {
  const { o, stars, recv, better } = r0;
  const card = cardOf(app, o.give.card);
  const price = coinsOf(o.want);
  const lv = recv
    ? `<p class="trd-buy-lv">${stars > 0 ? `<span class="trd-lv" aria-hidden="true">${C.starsHTML(recv.level, { label: false })}<i>→</i>${C.starsHTML(recv.after, { label: false })}</span>` : ''}<span class="trd-buy-note">${esc(meLine(recv, better))}</span></p>`
    : '';
  return `<div class="trd-confirm trd-buy">
    <div class="trd-buy-top">
      <span class="trd-buy-card" aria-hidden="true">${cardArt(card, stars, 'sm')}</span>
      <div class="trd-buy-txt">
        ${kindChip(stars)}
        <p class="trd-buy-line"><b>${esc(fmt(price))} 코인</b>을 내고 <b>${esc(cardText(app, o.give.card, stars))}</b> 1장을 받아요</p>
        <p class="trd-buy-who"><b>${esc(nameOf(o.seller))}</b>님의 판매</p>
      </div>
    </div>
    ${lv}
    <p class="trd-cf-after">${esc(afterLine(app, o.want, o.give))}</p>
    <p class="trd-cf-warn">${ico('info', 18)}<span>구매 즉시 반영 · 되돌릴 수 없음</span></p>
  </div>`;
}

/** The accept confirm of an older offer: both sides again and the before -> after line. */
function acceptBodyHTML(app, r0) {
  const { o, recv, better } = r0;
  return `<div class="trd-confirm">
    <p class="trd-cf-who"><b>${esc(nameOf(o.seller))}</b>님의 제안을 수락해요.</p>
    <div class="trd-cf-grid">
      <section class="trd-cf is-get">${sideHTML(app, o.give, '내가 받는 것', 'get')}</section>
      <section class="trd-cf is-pay">${sideHTML(app, o.want, '내가 주는 것', 'pay')}</section>
    </div>
    ${recv ? `<p class="trd-buy-lv"><span class="trd-buy-note">${esc(meLine(recv, better))}</span></p>` : ''}
    <p class="trd-cf-after">${esc(afterLine(app, o.want, o.give))}</p>
    <p class="trd-cf-warn">${ico('info', 18)}<span>수락 즉시 반영 · 되돌릴 수 없음</span></p>
  </div>`;
}

async function onAccept(app, id) {
  const o = S.open.find((x) => x.id === id);
  if (!o || S.busy || S.phase !== 'online') return;
  const r0 = rowOf(app, o);
  if (!r0.has.ok) { sfx(app, 'error'); app.toast(r0.has.reason, { kind: 'bad' }); return; }
  sfx(app, 'click');
  const ok = await confirmBox(app, r0.sale
    ? { title: '카드 구매', en: 'BUY', body: buyBodyHTML(app, r0), ok: '구매하기' }
    : { title: '거래 수락', en: 'ACCEPT', body: acceptBodyHTML(app, r0), ok: '수락하기' });
  if (!ok) return;
  if (!S.net || S.busy || S.phase !== 'online') { app.toast(REASONS.offline, { kind: 'bad' }); return; }
  S.busy = `accept:${id}`;
  S.pinned.set(id, o);
  draw();
  const net = S.net;
  const was = lineup(app.save);
  const r = await run(app, (s) => net.acceptOffer(s, id));
  if (r.ok) {
    draw();
    const row = S.root ? S.root.querySelector(`[data-offer="${CSS.escape(id)}"]`) : null;
    const from = row ? (row.querySelector('[data-side="give"] .card') || row.querySelector('[data-side="give"] .coin')) : null;
    const to = r.got && r.got.card ? document.getElementById('trd-album') : document.getElementById('hdr-coins');
    try { await app.fly(from, to); } catch (err) { /* the toast says it anyway */ }
    sfx(app, 'buy');
    const got = itemsText(app, r.got);
    if (r0.sale) {
      const s = starsOf(r.got), team = teamText(gain(was, lineup(app.save)));
      app.toast(team ? `구매 완료 · 내 팀에서 ${team}` : `구매 완료 · 받은 것: ${got}${s && r.got.card ? ` · 내 카드 ★${myLevel(app, r.got.card)}` : ''}`, { kind: 'good', icon: 'check' });
    } else {
      app.toast(`거래 완료 · 받은 것: ${got}`, { kind: 'good', icon: 'check' });
    }
  } else {
    sfx(app, 'error');
    app.toast(say(r.reason, r0.sale), { kind: 'bad' });
    if (r.lock) setPhase('other-tab');
  }
  S.pinned.delete(id);
  S.busy = '';
  draw();
}

async function onCancel(app, id) {
  if (S.busy || S.phase !== 'online') return;
  const r0 = myRows(app).find((r) => r.id === id && r.role === 'sell');
  if (!r0) return;
  sfx(app, 'click');
  const sale = isSale(r0.give, r0.want);
  let body;
  if (sale) {
    const stars = starsOf(r0.give);
    const card = cardOf(app, r0.give.card);
    const lv = card ? myLevel(app, card.id) : 0;
    body = `<div class="trd-confirm trd-buy">
      <p class="trd-cf-who">이 판매를 거둘까요? ${stars ? '카드와 별이' : '카드가'} 바로 돌아와요.</p>
      <div class="trd-buy-top">
        <span class="trd-buy-card" aria-hidden="true">${cardArt(card, stars, 'sm')}</span>
        <div class="trd-buy-txt">
          ${kindChip(stars)}
          <p class="trd-buy-line"><b>${esc(cardText(app, r0.give.card, stars))}</b></p>
          <p class="trd-buy-who">요구 금액 ${esc(fmt(coinsOf(r0.want)))} 코인</p>
        </div>
      </div>
      ${stars && card ? `<p class="trd-cf-after">돌아오면 ${esc(cardName(card))}의 강화 단계는 ★${Math.max(lv, stars)}${josa(Math.max(lv, stars), '이', '가')} 돼요.</p>` : ''}
    </div>`;
  } else {
    body = `<div class="trd-confirm">
      <p class="trd-cf-who">이 제안을 거둘까요? 내놓은 것은 바로 돌아와요.</p>
      <div class="trd-cf-grid">
        <section class="trd-cf is-get">${sideHTML(app, r0.give, '돌려받는 것', 'get')}</section>
        <section class="trd-cf">${sideHTML(app, r0.want, '원했던 것', 'want')}</section>
      </div>
    </div>`;
  }
  const ok = await confirmBox(app, { title: sale ? '판매 거두기' : '제안 거두기', en: 'CANCEL', body, ok: '거두기', cancel: '그대로 두기' });
  if (!ok || !S.net || S.busy) return;
  S.busy = `cancel:${id}`;
  draw();
  const net = S.net;
  const r = await run(app, (s) => net.cancelOffer(s, id));
  S.busy = '';
  if (r.ok) {
    S.closedHow.set(id, 'cancelled');
    sfx(app, 'coin');
    const back = r.refunded || r0.give;
    app.toast(sale
      ? `판매를 거뒀어요 · ${cardText(app, back.card)} ${backText(back)}`
      : `제안을 거뒀어요 · 돌려받은 것: ${itemsText(app, r.refunded)}`, { kind: 'good', icon: 'check' });
  } else if (r.reason === REASONS.taken) {
    app.toast(sale ? '그 사이에 동료가 샀어요. 곧 정산돼요' : '그 사이에 동료가 수락했어요. 곧 정산돼요', { kind: 'info' });
    scheduleSettle(app, 0);
  } else {
    sfx(app, 'error');
    app.toast(say(r.reason, sale), { kind: 'bad' });
    if (r.lock) setPhase('other-tab');
  }
  draw();
}

/** Brings my new listing into view (on a phone 내 판매 may be below the band). */
function showMine(app, id) {
  const root = S.root;
  if (!root || !root.isConnected) return;
  const el = (id && root.querySelector(`[data-mine="${CSS.escape(id)}"]`)) || root.querySelector('#trd-mine-h');
  if (!el || typeof el.scrollIntoView !== 'function') return;
  try { el.scrollIntoView({ block: 'nearest', behavior: app.reducedMotion ? 'auto' : 'smooth' }); } catch (err) { /* ignore */ }
}

// ---- the sell dialog: 1. pick an item (강화 카드 / 일반 카드), 2. the asking price, post ----------------------

const LAB_ORDER = Object.fromEntries(LABS.map((l, i) => [l.code, i]));
const POSITIONS = ['FW', 'MF', 'DF', 'GK'];
const SECTIONS = [['enh', '강화 카드'], ['plain', '일반 카드']];

function parseCoins(v) {
  const s = String(v == null ? '' : v).replace(/[,\s]/g, '');
  if (s === '') return 0;
  if (!/^\d+$/.test(s)) return NaN;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : NaN;
}

function inBestXI(app, id) {
  try {
    const bx = app.save && app.save.bestXI;
    return !!(bx && Array.isArray(bx.slots) && bx.slots.includes(id));
  } catch (err) {
    return false;
  }
}

/**
 * The sell picker's items, classified as logic.tradeSellInfo does ("강화한 카드는 다르게 분류해서 해결해"):
 * { enh: [item], plain: [item] }, item = { c, kind, stars, level, count, ovr, ok, why }:
 *   enh   the 강화 카드 of a card at ★L > 0 - exactly one, posted with enh = L (its stars go with it)
 *   plain the 일반 사본 - copies - 1 of a card with stars (I keep ★L), every copy of a card at ★0; absent at 0
 * ok / why = tradeBank.has for those items (why = the reason a row is disabled). What can be sold first, then OVR, lab, id.
 */
function sellItems(app) {
  const out = { enh: [], plain: [] };
  for (const c of app.db.cards) {
    if (copies(app, c.id) < 1) continue;
    let info = null;
    try { info = L.tradeSellInfo(app.save, c.id); } catch (err) { info = null; }
    if (!info) continue;
    if (info.starred) {
      out.enh.push({
        c, kind: 'enh', stars: info.level, level: info.level, count: 1, ovr: info.ovr,
        ok: !!info.starred.ok, why: info.starred.ok ? '' : String(info.starred.reason || REASONS.failed),
      });
    }
    if (info.plain && info.plain.count > 0) {
      out.plain.push({
        c, kind: 'plain', stars: 0, level: info.level, count: info.plain.count, ovr: c.ovr,
        ok: !!info.plain.ok, why: info.plain.ok ? '' : String(info.plain.reason || REASONS.failed),
      });
    }
  }
  const order = (a, b) => (Number(b.ok) - Number(a.ok)) || (b.ovr - a.ovr) || (LAB_ORDER[a.c.lab] - LAB_ORDER[b.c.lab]) || a.c.id.localeCompare(b.c.id);
  out.enh.sort(order);
  out.plain.sort(order);
  return out;
}

/** The item chosen in the sell dialog as the save has it now (null when it is gone). */
function pickedItem(app, st) {
  if (!st.pick) return null;
  return (sellItems(app)[st.pick.kind] || []).find((it) => it.c.id === st.pick.card) || null;
}

/** The picker's section as filtered by that section's own search / position / grade. */
function pickView(app, st) {
  const items = sellItems(app);
  const f = st.f[st.tab];
  const q = f.q.trim().replace(/\s+/g, '');
  const list = items[st.tab].filter((it) => (!f.pos || it.c.pos === f.pos)
    && (!f.tier || it.c.tier === f.tier)
    && (!q || `${it.c.name}${it.c.label}`.replace(/\s+/g, '').includes(q)));
  return { items, list };
}

function pickCountText(v, st) {
  if (st.tab === 'enh') return `강화 카드 ${fmt(v.list.length)}장`;
  return `카드 ${fmt(v.list.length)}종 · 사본 ${fmt(v.list.reduce((s, it) => s + it.count, 0))}장`;
}

function pickRowHTML(app, st, it) {
  const c = it.c;
  const lab = LAB[c.lab];
  const tier = TIERS.find((t) => t.id === c.tier);
  const on = !!st.pick && st.pick.card === c.id && st.pick.kind === it.kind;
  const head = it.kind === 'enh' ? `${c.name} ★${it.stars}` : c.name;
  const sub = `${lab ? lab.short : ''} · ${c.label} · ${c.pos}`;
  const what = it.kind === 'enh'
    ? '한 장 · 별도 함께 넘어가요'
    : it.level > 0 ? `일반 사본 ${fmt(it.count)}장 · 내 ★${it.level} 유지` : `사본 ${fmt(it.count)}장`;
  const label = `${cardText(app, c.id, it.stars)}, ${it.kind === 'enh' ? '강화 카드' : '일반 사본'}, ${lab ? lab.short : ''}, ${c.pos} ${POS_NAME[c.pos] || ''}, OVR ${it.ovr} ${tier ? tier.name : ''}, ${what}${it.why ? `, ${it.why}` : ''}`;
  return `<li><button type="button" class="trd-pick-row is-${it.kind}${on ? ' is-on' : ''}" data-act="pick" data-id="${esc(c.id)}" data-kind="${it.kind}" data-k="pick:${it.kind}:${esc(c.id)}"${it.ok ? '' : ' disabled'}${on ? ' aria-pressed="true"' : ''} aria-label="${esc(label)}">
    <span class="trd-thumb" aria-hidden="true">${cardArt(c, it.stars, 'xs')}</span>
    <span class="trd-pick-txt" aria-hidden="true"><b>${esc(head)}</b><small>${esc(sub)}</small><small class="trd-pick-what">${esc(what)}</small>${it.why ? `<small class="trd-pick-why">${esc(it.why)}</small>` : ''}</span>
    <span class="trd-pick-r" aria-hidden="true"><b class="num">${esc(it.ovr)}</b>${it.kind === 'enh' ? C.starsHTML(it.stars, { label: false, cls: 'trd-pick-st' }) : C.tierBadgeHTML(c.tier)}</span>
  </button></li>`;
}

function pickRowsHTML(app, st, v) {
  if (!v.list.length) {
    let msg = '조건에 맞는 카드가 없어요';
    if (!v.items[st.tab].length) {
      msg = st.tab === 'enh'
        ? '강화한 카드 없음'
        : (L.ownedCount(app.save) ? '팔 수 있는 일반 사본이 없어요.' : '카드 없음 · 드래프트나 카드 팩으로 모으세요');
    }
    return `<li class="trd-pick-none">${esc(msg)}</li>`;
  }
  return v.list.map((it) => pickRowHTML(app, st, it)).join('');
}

/** Step 1: the two sections (강화 카드 / 일반 카드), each with its own search and filters. */
function pickerHTML(app, st) {
  const v = pickView(app, st);
  const f = st.f[st.tab];
  const tabs = SECTIONS.map(([k, t]) => `<button type="button" data-act="tab" data-tab="${k}" data-k="tab:${k}" aria-pressed="${st.tab === k}">${k === 'enh' ? '<span class="trd-tab-st" aria-hidden="true">★</span>' : ''}<span>${esc(t)}</span> <span class="trd-tab-n">${fmt(v.items[k].length)}</span></button>`).join('');
  const hint = st.tab === 'enh'
    ? '별도 함께 넘어가고 내 카드는 ★0'
    : '내 별은 유지, 사는 사람은 별 없는 사본';
  const posBtns = [['', '전체'], ...POSITIONS.map((p) => [p, p])]
    .map(([val, t]) => `<button type="button" data-act="pos" data-pos="${val}" aria-pressed="${f.pos === val}"${val ? ` aria-label="${esc(`${val} ${POS_NAME[val]}`)}"` : ''}>${esc(t)}</button>`).join('');
  const tierOpts = TIERS.slice().reverse()
    .map((t) => `<option value="${t.id}"${f.tier === t.id ? ' selected' : ''}>${esc(t.name)} ${t.min}+</option>`).join('');
  const sec = st.tab === 'enh' ? '강화 카드' : '일반 카드';
  return `<div class="trd-pick" data-tab="${st.tab}">
    <div class="trd-pick-top">
      <div class="trd-pick-head">
        ${st.pick ? `<button type="button" class="btn btn-ghost btn-sm" data-act="back" data-k="back">${ico('chev-left', 18)}<span>돌아가기</span></button>` : ''}
        <h3 class="trd-pick-t">팔 카드 고르기</h3>
        <p class="trd-pick-count" id="trd-pick-count" aria-live="polite">${esc(pickCountText(v, st))}</p>
      </div>
      <div class="seg trd-tabs" role="group" aria-label="카드 종류">${tabs}</div>
      <p class="trd-pick-hint">${esc(hint)}</p>
      ${st.note && st.note.tab === st.tab ? `<p class="trd-pick-from" id="trd-pick-from">${ico('info', 18)}<span>${esc(st.note.text)}</span></p>` : ''}
      <div class="trd-filters" role="search" aria-label="${esc(`${sec} 찾기`)}">
        <label class="trd-q" for="trd-q"><span class="sr-only">${esc(`${sec} 이름 검색`)}</span>
          <input id="trd-q" class="trd-input" type="search" placeholder="이름 검색" autocomplete="off" spellcheck="false" enterkeyhint="search" value="${esc(f.q)}"></label>
        <div class="seg trd-pos" role="group" aria-label="포지션">${posBtns}</div>
        <label class="trd-sel" for="trd-tier"><span class="sr-only">등급</span>
          <select id="trd-tier" aria-label="등급"><option value="">등급 전체</option>${tierOpts}</select></label>
      </div>
    </div>
    <div class="trd-pick-main"><ul class="trd-pick-list" id="trd-pick-list" aria-label="${esc(sec)}">${pickRowsHTML(app, st, v)}</ul></div>
  </div>`;
}

/** What selling the item does, in one or two sentences. */
function itemNote(app, it) {
  if (it.kind === 'enh') {
    const left = copies(app, it.c.id) - 1;
    return left > 0
      ? `${starWord(it.stars, '이', '가')} 이 카드와 함께 넘어가요. 남은 사본 ${fmt(left)}장은 ★0이 돼요.`
      : `${starWord(it.stars, '이', '가')} 이 카드와 함께 넘어가요. 마지막 한 장이라 도감에서 빠져요.`;
  }
  return it.level > 0
    ? `내 ${starWord(it.level, '은', '는')} 그대로예요. 사는 사람은 별 없는 사본을 받아요.`
    : `사본 ${fmt(it.count)}장 중 한 장을 팔아요.`;
}

/**
 * The asking price's range for the picked item: logic.tradePriceRange (하한선 / 상한선 per card and stars; the user's
 * "거래소에서 요구 금액 카드별로 하한선과 상한선 설정되게", 2026-12-20). { min, max, card }: card is false while no
 * card is picked (then the whole coin range).
 */
function rangeOf(app, st) {
  const it = pickedItem(app, st);
  let r = null;
  if (it && typeof L.tradePriceRange === 'function') {
    try { r = L.tradePriceRange(it.c.id, it.kind === 'enh' ? it.stars : 0); } catch (err) { r = null; }
  }
  const min = r && Number.isInteger(r.min) ? Math.max(1, r.min) : 1;
  const max = r && Number.isInteger(r.max) ? Math.min(COIN_CAP, r.max) : COIN_CAP;
  return { min, max: Math.max(min, max), card: !!r };
}
const priceOk = (n, r) => Number.isInteger(n) && n >= (r ? r.min : 1) && n <= (r ? r.max : COIN_CAP);
const rangeText = (r) => `${fmt(r.min)}~${fmt(r.max)} 코인`;

/** Why the listing cannot go up yet ('' = it can). */
function postProblem(app, st) {
  if (!st.pick) return '팔 카드를 골라 주세요';
  const it = pickedItem(app, st);
  if (!it || it.stars !== st.pick.stars) return '고른 카드가 바뀌었어요. 다시 골라 주세요';
  if (!it.ok) return it.why;
  const r = rangeOf(app, st);
  if (String(st.raw).trim() === '') return `금액을 정해 주세요 (${fmt(r.min)}~${fmt(r.max)})`;
  if (!Number.isInteger(st.price)) return `요구 금액은 ${rangeText(r)} 사이의 정수여야 해요`;
  if (st.price < r.min) return `하한선보다 낮아요 · 이 카드는 ${fmt(r.min)} 코인부터 올릴 수 있어요`;
  if (st.price > r.max) return `상한선보다 높아요 · 이 카드는 ${fmt(r.max)} 코인까지 올릴 수 있어요`;
  if (openCount(app) >= MAX_OPEN) return SALE_SAY[REASONS.maxOpen];
  return '';
}

/** "김건우 03경기 ★1 (강화 카드) → 5,000 코인에 팔기" / "김건우 03경기 (일반 사본) → 800 코인에 팔기". */
function summaryText(app, st) {
  const it = pickedItem(app, st);
  const left = it ? `${cardText(app, it.c.id, it.stars)} (${it.kind === 'enh' ? '강화 카드' : '일반 사본'})` : '팔 카드 …';
  const r = rangeOf(app, st);
  return `${left} → ${priceOk(st.price, r) ? fmt(st.price) : '…'} 코인에 팔기${r.card && st.price === r.min ? ' (하한선)' : ''}`;
}

const READY = '팔리면 카드가 넘어가고 코인 입금';

/**
 * 자동 판매 (the user's "카드 자동 판매 되는데 ...", 2026-12-20): the game buys the picked item at once for
 * logic.autoSellPrice (half of the middle between its 하한선 and 상한선). The button asks for a second press (no dialog over the dialog)
 * that names the price; a double tap does not count as one (calmHands). '' when this logic.js has no 자동 판매.
 */
function autoPriceOf(app, st) {
  const it = pickedItem(app, st);
  if (!it || !it.ok || typeof L.autoSellPrice !== 'function' || typeof L.autoSell !== 'function') return 0;
  try { return Math.max(0, Math.round(Number(L.autoSellPrice(it.c.id, it.kind === 'enh' ? it.stars : 0))) || 0); } catch (err) { return 0; }
}
function autoBtnHTML(app, st) {
  if (typeof L.autoSell !== 'function') return '';
  const price = autoPriceOf(app, st);
  const label = st.arm && price ? `한 번 더 누르면 ${fmt(price)}에 팔려요` : price ? `자동 판매 ${fmt(price)} 코인` : '자동 판매';
  const aria = st.arm && price ? `${label}. 되돌릴 수 없어요` : price ? `자동 판매: 기다리지 않고 지금 ${fmt(price)} 코인에 팔아요. 되돌릴 수 없어요` : '자동 판매: 팔 카드를 먼저 골라 주세요';
  return `<button type="button" class="btn ${st.arm && price ? 'btn-danger' : 'btn-dark'}" id="trd-auto-go" data-act="auto" data-ui-sound="late" aria-label="${esc(aria)}"${price && !st.busy ? '' : ' disabled'}>${esc(label)}</button>`;
}

/** Step 2: the item (drawn like the 도감 card), the asking price, the summary and 판매 올리기. */
function formHTML(app, st) {
  const it = pickedItem(app, st);
  const card = it ? it.c : (st.pick ? cardOf(app, st.pick.card) : null);
  // the item as picked (it is null when it left the save meanwhile: postProblem says to pick again)
  const stars = it ? it.stars : (st.pick ? st.pick.stars : 0);
  const enh = stars > 0;
  const why = st.err || postProblem(app, st);
  const ready = !why;
  const days = Math.round(OFFER_TTL_MS / 86400000);
  const have = Math.max(0, Number(app.save.coins) || 0);
  const range = rangeOf(app, st);
  const warn = enh && card && inBestXI(app, card.id) ? '베스트 VII에 있는 카드예요. 팔면 그 자리는 ★0이 돼요.' : '';
  const item = card
    ? `<div class="trd-item${enh ? ' is-enh' : ''}">
        <span class="trd-item-card" aria-hidden="true">${cardArt(card, stars, 'sm')}</span>
        <div class="trd-item-txt">
          <span class="trd-kind${enh ? ' is-enh' : ''}">${esc(enh ? `강화 카드 ★${stars}` : '일반 사본')}</span>
          <p class="trd-item-name"><b>${esc(card.name)}</b><span>${esc(cardLine(card, stars))}</span></p>
        </div>
        ${it ? `<p class="trd-item-note">${esc(itemNote(app, it))}</p>` : ''}
        <button type="button" class="btn btn-ghost btn-sm trd-item-other" data-act="pick-give" data-k="pick-give" aria-label="${esc(`다른 카드 고르기, 지금 ${cardText(app, card.id, stars)}`)}">다른 카드 고르기</button>
        ${warn ? `<p class="trd-item-warn">${ico('info', 18)}<span>${esc(warn)}</span></p>` : ''}
      </div>`
    : `<button type="button" class="trd-ps-add" data-act="pick-give" data-k="pick-give">
        <span class="trd-ps-plus" aria-hidden="true">${ico('plus', 24)}</span>
        <span><b>팔 카드 고르기</b><small>강화 카드와 일반 카드 중에서 골라요</small></span>
      </button>`;
  return `<div class="trd-post-form">
    <div class="trd-post-main">
      <section class="trd-ps" data-ps="give" aria-labelledby="trd-ps-give">
        <h3 class="trd-ps-h" id="trd-ps-give">팔 카드<span class="en" aria-hidden="true">CARD</span></h3>
        ${item}
      </section>
      <section class="trd-ps" data-ps="price" aria-labelledby="trd-ps-price">
        <h3 class="trd-ps-h" id="trd-ps-price"><label for="trd-price">요구 금액</label><span class="en" aria-hidden="true">PRICE</span></h3>
        <div class="trd-price-in">
          <input id="trd-price" class="trd-input trd-coin-in" type="text" inputmode="numeric" autocomplete="off" spellcheck="false" enterkeyhint="done" maxlength="7" placeholder="0" value="${esc(st.raw)}" aria-describedby="trd-price-k trd-post-why">
          <span class="trd-price-u" aria-hidden="true">코인</span>
        </div>
        <div class="trd-quick" role="group" aria-label="요구 금액 더하기">
          ${range.card ? `<button type="button" class="btn btn-ghost btn-sm" data-act="lo" aria-label="${esc(`하한선 ${fmt(range.min)} 코인으로`)}">하한선</button>` : ''}
          ${PRICE_STEPS.map((n) => `<button type="button" class="btn btn-ghost btn-sm" data-act="add" data-n="${n}">+${fmt(n)}</button>`).join('')}
          ${range.card ? `<button type="button" class="btn btn-ghost btn-sm" data-act="hi" aria-label="${esc(`상한선 ${fmt(range.max)} 코인으로`)}">상한선</button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" data-act="zero">지우기</button>
        </div>
        <p class="trd-ps-k" id="trd-price-k">${range.card ? `<b class="trd-ps-range">하한선 ${fmt(range.min)} · 상한선 ${fmt(range.max)} 코인</b> ` : '카드를 고르면 하한선과 상한선이 나와요 · '}사는 사람이 이 금액을 그대로 내요 <span class="trd-ps-have">보유 ${fmt(have)}</span></p>
      </section>
      <p class="trd-post-note">올리면 카드 한 장${enh ? '과 별' : ''}이 바로 빠져 판매에 보관돼요. 거두거나 ${days}일이 지나면 돌아와요.</p>
    </div>
    <div class="trd-post-foot">
      <div class="trd-post-sum">
        <p class="trd-post-line"><span class="sr-only">올릴 판매: </span><span id="trd-post-sum">${esc(summaryText(app, st))}</span></p>
        <p class="trd-post-why${st.err ? ' is-err' : ''}" id="trd-post-why" role="status">${esc(why || READY)}</p>
      </div>
      <div class="trd-post-acts">
        <button type="button" class="btn btn-ghost" data-act="close">취소</button>
        ${autoBtnHTML(app, st)}
        <button type="button" class="btn btn-primary" id="trd-post-go" data-act="post" data-ui-sound="late"${ready && !st.busy ? '' : ' disabled'}>${st.busy ? '올리는 중…' : '판매 올리기'}</button>
      </div>
    </div>
  </div>`;
}

/**
 * The sell dialog. `preset` (the 도감's "거래소에 팔기", from sellPreset) opens it on the price step with
 * { pick } chosen - "다른 카드 고르기" then shows the picker on that item's tab - or on the picker at
 * { tab, q, note }: that section, searched for the card's name, with why the item is not on the price step.
 */
async function openPost(app, preset = null) {
  if (S.postOpen || S.busy || S.phase !== 'online') return;
  S.postOpen = true;
  if (!preset) sfx(app, 'click'); // the 도감 button played its own
  const st = {
    pick: null,          // { card, kind: 'enh' | 'plain', stars } the item chosen
    price: 0,            // the asking price (NaN while the field holds something else than digits)
    raw: '',             // the price field's text as typed
    mode: 'pick',        // 'pick' (step 1, the picker) | 'form' (step 2, the price)
    tab: 'enh',
    f: { enh: { q: '', pos: '', tier: '' }, plain: { q: '', pos: '', tier: '' } }, // each section's own filters
    busy: false,
    err: '',
    note: null,          // { tab, text }: why the card chosen in the 도감 is not on the price step (on that tab)
    arm: false,          // 자동 판매 was pressed once: the next press sells
  };
  if (preset && preset.pick) {
    st.pick = { card: preset.pick.card, kind: preset.pick.kind === 'enh' ? 'enh' : 'plain', stars: preset.pick.stars };
    st.tab = st.pick.kind;
    st.mode = 'form';
  } else if (preset) {
    st.tab = preset.tab === 'enh' ? 'enh' : 'plain';
    st.f[st.tab].q = String(preset.q || '');
    st.note = preset.note ? { tab: st.tab, text: String(preset.note) } : null;
  } else {
    st.tab = sellItems(app).enh.length ? 'enh' : 'plain';
  }
  const node = document.createElement('div');
  node.className = 'trd-post';
  let dlg = null;
  let closeFn = null;

  const focusSoon = (sel) => {
    requestAnimationFrame(() => {
      const el = node.querySelector(sel);
      if (el && !el.disabled) { try { el.focus({ preventScroll: false }); } catch (err) { /* ignore */ } }
      // a low window: 하한선, + and 상한선 come into view with the price field
      const quick = sel === '#trd-price' ? node.querySelector('.trd-quick') : null;
      if (quick && quick.scrollIntoView) quick.scrollIntoView({ block: 'nearest' });
    });
  };
  const render = (focusSel = null) => {
    node.innerHTML = st.mode === 'pick' ? pickerHTML(app, st) : formHTML(app, st);
    // the picker keeps one height while the list filters (no jumping dialog)
    if (dlg) dlg.classList.toggle('is-pick', st.mode === 'pick');
    if (focusSel) focusSoon(focusSel);
  };
  // live parts of the form, without redrawing the input (keeps the caret)
  const refreshForm = () => {
    const why = st.err || postProblem(app, st);
    const sum = node.querySelector('#trd-post-sum');
    if (sum) sum.textContent = summaryText(app, st);
    const w = node.querySelector('#trd-post-why');
    if (w) {
      w.textContent = why || READY;
      w.classList.toggle('is-err', !!st.err);
    }
    const go = node.querySelector('#trd-post-go');
    if (go) go.disabled = !!why || st.busy;
  };
  const refreshPick = () => {
    const v = pickView(app, st);
    const list = node.querySelector('#trd-pick-list');
    if (list) list.innerHTML = pickRowsHTML(app, st, v);
    const count = node.querySelector('#trd-pick-count');
    if (count) count.textContent = pickCountText(v, st);
    node.querySelectorAll('[data-act="pos"]').forEach((b) => b.setAttribute('aria-pressed', String((b.getAttribute('data-pos') || '') === st.f[st.tab].pos)));
  };
  const toForm = () => {
    st.mode = 'form';
    render('[data-k="pick-give"]');
  };

  const post = async () => {
    if (st.busy) return;
    const why = postProblem(app, st);
    if (why) { st.err = why; refreshForm(); sfx(app, 'error'); return; }
    if (!S.net || S.phase !== 'online') { st.err = REASONS.offline; refreshForm(); sfx(app, 'error'); return; }
    const it = pickedItem(app, st);
    st.busy = true;
    st.err = '';
    S.busy = 'post';
    render();
    draw();
    // a 강화 카드 goes with its stars (enh = L); a 일반 사본 without (the seller keeps them)
    const give = it.kind === 'enh' ? { card: it.c.id, coins: 0, enh: it.stars } : { card: it.c.id, coins: 0 };
    const want = { card: null, coins: st.price };
    const net = S.net;
    const r = await run(app, (s) => net.postOffer(s, give, want));
    S.busy = '';
    st.busy = false;
    if (r.ok) {
      sfx(app, 'place');
      if (closeFn) closeFn('posted');
      app.toast(`판매를 올렸어요 · ${cardText(app, give.card, starsOf(give))} → ${fmt(want.coins)} 코인`, { kind: 'good', icon: 'check' });
      draw();
      showMine(app, r.offer && r.offer.id);
    } else if (r.pending) {
      if (closeFn) closeFn('pending');
      app.toast(r.reason || REASONS.pending, { kind: 'info' });
    } else {
      sfx(app, 'error');
      st.err = say(r.reason);
      if (r.lock) { if (closeFn) closeFn('lock'); setPhase('other-tab'); app.toast(st.err, { kind: 'bad' }); }
      else render('#trd-price');
    }
    draw();
  };

  // 자동 판매: the first press arms the button, the second sells the picked item to the game
  const autoSellNow = async () => {
    if (st.busy) return;
    const it = pickedItem(app, st);
    const price = autoPriceOf(app, st);
    if (!it || !price) { sfx(app, 'error'); return; }
    if (!st.arm) {
      st.arm = true;
      sfx(app, 'click');
      render('#trd-auto-go');
      // the armed button stands where the finger still is: a double tap does not sell, the hand has to rest first
      const armed = node.querySelector('#trd-auto-go');
      if (armed) calmHands(armed, 700, { still: true });
      const w = node.querySelector('#trd-post-why');
      if (w) { w.textContent = `${cardText(app, it.c.id, it.stars)}을(를) ${fmt(price)} 코인에 바로 팔아요. 되돌릴 수 없어요.`; w.classList.remove('is-err'); }
      return;
    }
    st.arm = false;
    st.busy = true;
    st.err = '';
    render();
    const give = it.kind === 'enh' ? { card: it.c.id, coins: 0, enh: it.stars } : { card: it.c.id, coins: 0 };
    const name = cardText(app, it.c.id, it.stars);
    const r = await run(app, async (s) => L.autoSell(s, give));
    st.busy = false;
    if (r.ok) {
      sfx(app, 'place');
      app.toast(`자동 판매했어요 · ${name} → ${fmt(r.coins)} 코인`, { kind: 'good', icon: 'check' });
      // back to the picker: the next card can go the same way
      st.pick = null; st.price = 0; st.raw = '';
      st.mode = 'pick';
      render(`[data-k="tab:${st.tab}"]`);
    } else {
      sfx(app, 'error');
      st.err = say(r.reason);
      if (r.lock) { if (closeFn) closeFn('lock'); setPhase('other-tab'); app.toast(st.err, { kind: 'bad' }); } else render('#trd-auto-go');
    }
    draw();
  };

  const onClick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !node.contains(b) || b.disabled) return;
    const act = b.getAttribute('data-act');
    if (act === 'close') { if (closeFn) closeFn(null); return; }
    if (act === 'post') { st.arm = false; post(); return; }
    if (act === 'auto') { autoSellNow(); return; }
    if (st.busy) return;
    if (st.arm) { st.arm = false; if (st.mode === 'form') { const ab = node.querySelector('#trd-auto-go'); if (ab) ab.outerHTML = autoBtnHTML(app, st); } }
    if (act === 'pick-give') {
      sfx(app, 'click');
      st.mode = 'pick';
      if (st.pick) st.tab = st.pick.kind;
      render(`[data-k="tab:${st.tab}"]`);
      return;
    }
    if (act === 'tab') {
      const t = b.getAttribute('data-tab') === 'enh' ? 'enh' : 'plain';
      if (t === st.tab) return;
      st.tab = t;
      sfx(app, 'tick');
      render(`[data-k="tab:${t}"]`);
      return;
    }
    if (act === 'add' || act === 'zero' || act === 'lo' || act === 'hi') {
      const r = rangeOf(app, st);
      const cur = Number.isInteger(st.price) && st.price > 0 ? Math.min(st.price, r.max) : 0;
      const next = act === 'zero' ? 0 : act === 'lo' ? r.min : act === 'hi' ? r.max : Math.min(r.max, cur + (Number(b.getAttribute('data-n')) || 0));
      st.price = next;
      st.raw = next ? String(next) : '';
      st.err = '';
      const inp = node.querySelector('#trd-price');
      if (inp) inp.value = st.raw;
      sfx(app, 'tick');
      refreshForm();
      return;
    }
    if (act === 'back') {
      sfx(app, 'click');
      toForm();
      return;
    }
    if (act === 'pos') {
      st.f[st.tab].pos = b.getAttribute('data-pos') || '';
      sfx(app, 'tick');
      refreshPick();
      return;
    }
    if (act === 'pick') {
      const id = b.getAttribute('data-id');
      const kind = b.getAttribute('data-kind') === 'enh' ? 'enh' : 'plain';
      const it = (sellItems(app)[kind] || []).find((x) => x.c.id === id);
      if (!it || !it.ok) return;
      sfx(app, 'place');
      st.pick = { card: id, kind, stars: it.stars };
      st.err = '';
      st.note = null;
      st.mode = 'form';
      render(priceOk(st.price, rangeOf(app, st)) ? '#trd-post-go' : '#trd-price');
    }
  };
  const onInput = (e) => {
    const t = e.target;
    if (t.id === 'trd-price') {
      st.raw = t.value;
      st.price = parseCoins(t.value);
      st.err = '';
      refreshForm();
    } else if (t.id === 'trd-q') {
      st.f[st.tab].q = t.value;
      refreshPick();
    }
  };
  const onChange = (e) => {
    if (e.target.id === 'trd-tier') {
      st.f[st.tab].tier = e.target.value || '';
      refreshPick();
    }
  };
  const onKey = (e) => {
    if (e.key === 'Enter' && e.target.id === 'trd-price') {
      e.preventDefault();
      try { e.target.blur(); } catch (err) { /* ignore */ }
    }
  };

  render();
  node.addEventListener('click', onClick);
  node.addEventListener('input', onInput);
  node.addEventListener('change', onChange);
  node.addEventListener('keydown', onKey);
  try {
    await app.dialog({
      title: '카드 팔기',
      en: 'SELL',
      body: node,
      wide: true,
      actions: [],
      onOpen: (d, close) => {
        dlg = d;
        closeFn = close;
        d.classList.add('trd-dlg');
        d.classList.toggle('is-pick', st.mode === 'pick');
        // Esc while choosing a card goes back to the price (once a card is chosen) instead of closing everything
        d.addEventListener('cancel', (e) => {
          if (st.busy) {
            e.preventDefault();
          } else if (st.mode === 'pick' && st.pick) {
            e.preventDefault();
            toForm();
          }
        });
        // straight to the price step (the 도감's item): the price field; else the section in view
        focusSoon(st.mode === 'form' ? '#trd-price' : `[data-k="tab:${st.tab}"]`);
      },
    });
  } finally {
    S.postOpen = false;
    draw();
  }
}

// ---- "거래소에 팔기" from the 도감 card detail (params.sell; the user's decision of 2026-12-19) ----------------

/** params.sell of a navigation not handled yet, as { card, enh } (and marks it handled), else null. */
function wantSell(params) {
  if (!params || typeof params !== 'object' || S.sellSeen.has(params)) return null;
  const s = params.sell;
  if (!s || typeof s !== 'object') return null;
  S.sellSeen.add(params);
  const enh = Number(s.enh);
  return { card: typeof s.card === 'string' ? s.card : '', enh: Number.isInteger(enh) && enh > 0 ? enh : 0 };
}

/**
 * How the sell dialog opens for the 도감's item, checked with logic.tradeSellInfo now: { pick } (the price step)
 * when that item may go up as the 도감 showed it, else { tab, q, note } - the picker on that item's tab, searched
 * for the card's name, saying why (an unknown or unowned card, the bank's reason, stars that changed since).
 */
function sellPreset(app, want) {
  const kind = want.enh > 0 ? 'enh' : 'plain';
  const card = cardOf(app, want.card);
  if (!card) return { tab: kind, q: '', note: '도감에서 고른 카드를 찾을 수 없어요. 팔 카드를 골라 주세요.' };
  let info = null;
  try { info = L.tradeSellInfo(app.save, card.id); } catch (err) { info = null; }
  const what = `${cardText(app, card.id, want.enh)} (${kind === 'enh' ? '강화 카드' : '일반 사본'})`;
  const not = (why) => ({ tab: kind, q: card.name, note: `${what} · ${why || REASONS.failed}` });
  if (!info) return not(REASONS.failed);
  if (!(info.copies > 0)) return not(info.plain && info.plain.reason);
  if (kind === 'enh') {
    if (info.level !== want.enh) return not(`강화 단계가 바뀌었어요 (지금 ★${info.level})`);
    if (!info.starred || !info.starred.ok) return not(info.starred && info.starred.reason);
    return { pick: { card: card.id, kind, stars: want.enh } };
  }
  if (!info.plain || !info.plain.ok || !(info.plain.count > 0)) return not(info.plain && info.plain.reason);
  return { pick: { card: card.id, kind, stars: 0 } };
}

/**
 * The 도감's sale once the market has answered (setPhase calls it, and a render that brings a new one):
 *   connecting       it waits (until the market is online or the player leaves the 거래소)
 *   closed           the panel says why as always, plus "도감에서 고른 … 카드는 거래소가 열리면 팔 수 있어요"; dropped
 *   online, limit    "… 카드를 올릴 수 없어요 · 열린 판매는 최대 5개까지예요" under the band; dropped
 *   online           the sell dialog (sellPreset), once: nothing reopens it after it closes
 * A dialog or an operation in the way (the settings, a buy confirm) puts it off a moment.
 */
function takeSell(app) {
  const want = S.sell;
  if (!want || !app || !S.viewLive) return;
  clearTimeout(S.sellT);
  S.sellT = 0;
  if (S.phase === 'idle' || S.phase === 'connecting') return;
  const card = cardOf(app, want.card);
  const name = card ? `${cardText(app, card.id, want.enh)} ` : '';
  if (S.phase !== 'online') {
    S.sell = null;
    S.sellNote = { text: `도감에서 고른 ${name}카드는 거래소가 열리면 팔 수 있어요`, online: false, limit: false };
    draw();
    return;
  }
  if (openCount(app) >= MAX_OPEN) {
    S.sell = null;
    S.sellNote = { text: `도감에서 고른 ${name}카드를 올릴 수 없어요 · ${SALE_SAY[REASONS.maxOpen]}`, online: true, limit: true };
    draw();
    return;
  }
  if (S.postOpen || S.busy || document.querySelector('dialog[open]')) {
    S.sellT = setTimeout(() => { S.sellT = 0; takeSell(app); }, 300);
    return;
  }
  S.sell = null;
  openPost(app, sellPreset(app, want));
}

// ---------------------------------------------------------------------------
// the view
// ---------------------------------------------------------------------------

function bindRoot(root, app) {
  root.onclick = (e) => {
    if (!S.viewLive || S.root !== root) return;
    const b = e.target.closest('[data-act]');
    if (!b || !root.contains(b) || b.disabled) return;
    const act = b.getAttribute('data-act');
    if (act === 'home') { sfx(app, 'click'); app.go('lobby'); return; }
    if (act === 'retry') { sfx(app, 'click'); retry(app); return; }
    if (act === 'who') { sfx(app, 'click'); app.go('profile', { uid: b.getAttribute('data-uid'), from: 'trade' }); return; }
    if (act === 'force') { forceHere(app); return; }
    if (act === 'new') { openPost(app); return; }
    if (act === 'more') { sfx(app, 'click'); S.shown += PAGE; draw(); return; }
    if (act === 'kind') {
      const k = b.getAttribute('data-kind');
      if (KINDS.some(([x]) => x === k) && k !== S.kind) {
        S.kind = k;
        S.shown = PAGE;
        sfx(app, 'tick');
        draw();
      }
      return;
    }
    if (act === 'accept') { onAccept(app, b.getAttribute('data-id')); return; }
    if (act === 'cancel') { onCancel(app, b.getAttribute('data-id')); }
  };
  root.onchange = (e) => {
    if (!S.viewLive || S.root !== root) return;
    if (e.target && e.target.id === 'trd-okonly') {
      S.okOnly = !!e.target.checked;
      S.shown = PAGE;
      sfx(app, 'toggle');
      draw();
    }
  };
  root.oninput = null;
}

/**
 * The open 판매 of one account, for its profile (계정, 2026-12-20): [{ id, card, stars, price, floor }] from the
 * market as this page sees it (the live list while the 거래소 is online, one read otherwise); null when the
 * market cannot be read.
 */
export async function salesOf(app, uid) {
  try {
    if (typeof uid !== 'string' || !uid) return null;
    let list = S.phase === 'online' && S.stopWatch ? S.open : null;
    if (!list) {
      const c = await cloudOf(app);
      if (!c) return null;
      const r = await netFor(app, c).listOpen();
      if (!r || !r.ok || !Array.isArray(r.offers)) return null;
      list = r.offers;
    }
    const now = Date.now();
    return list
      .filter((o) => o && o.seller === uid && o.expiresAt > now && isSale(o.give, o.want))
      .map((o) => {
        const stars = starsOf(o.give);
        const price = coinsOf(o.want);
        return { id: o.id, card: o.give.card, stars, price, floor: atFloor(o.give.card, stars, price) };
      })
      .sort((a, b) => a.price - b.price);
  } catch (err) {
    return null;
  }
}

export const tradeView = {
  id: 'trade',
  render(root, params, app) {
    clearTimeout(S.leaveT);
    S.leaveT = 0;
    S.app = app;
    S.root = root;
    root.classList.add('trd-view');
    const wasLive = S.viewLive;
    S.viewLive = true;
    S.first = params && typeof params.first === 'string' ? params.first : '';
    if (S.first && !wasLive) S.kind = 'all';
    if (S.unseen) { S.unseen = 0; saveUnseen(); }
    // the 도감's "거래소에 팔기" (params.sell) once per navigation: app.setSave() re-renders this view with the
    // same params object (already handled), the lobby tile passes {}
    const sell = wantSell(params);
    if (sell || !wasLive) {
      S.sell = sell;
      S.sellNote = null;
      clearTimeout(S.sellT);
      S.sellT = 0;
    }
    bindRoot(root, app);
    paint(root, app); // a throw here shows the shell's error panel
    if (!wasLive) {
      clearInterval(S.tickT);
      S.tickT = setInterval(() => tick(app), TICK_MS);
      enter(app); // its phases take the sale on (setPhase -> takeSell)
    } else if (sell) {
      takeSell(app);
    }
  },
  leave(app) {
    // app.setSave() re-renders the same view (leave, then render at once): tear down only if no render follows
    clearTimeout(S.leaveT);
    S.leaveT = setTimeout(() => { S.leaveT = 0; exitView(app); }, 0);
  },
};

// ---------------------------------------------------------------------------
// the lobby tile and the background sync
// ---------------------------------------------------------------------------

const GLANCE_MS = 600000;
let glanced = { t: 0, open: null };
/** The listings for somebody who has not been in the 거래소 since the page opened: one read (answered: the lobby is drawn again), asked again after GLANCE_MS at the earliest. */
function glance(app) {
  const now = Date.now();
  if (now - glanced.t > GLANCE_MS) {
    glanced = { t: now, open: glanced.open };
    (async () => {
      const c = S.cloud || await cloudOf(app), r = c ? await netFor(app, c).listOpen() : null;
      if (r && r.ok && !r.fromCache && Array.isArray(r.offers)) { glanced.open = r.offers; refreshTile(app); }
    })().catch((err) => console.error('[trade] glance', err));
  }
  return glanced.open;
}
/** The listing that would make my team stronger by most and that I can buy now, the cheaper one of equals: { id, name, ovr, out } (the man whose place it takes), or null (also while the 거래소 is not there). */
export function bestBuy(app) {
  const open = S.phase !== 'online' ? null : S.sure ? S.open : glance(app);
  if (!open) return null;
  const now = Date.now(), rows = open.filter((o) => o.expiresAt > now && isSale(o.give, o.want)).map((o) => rowOf(app, o)).filter((r) => !r.own && r.has.ok && r.better);
  const by = (r) => (r.better.to - r.better.from) * 100 + r.better.in.ovr - r.better.out.ovr, price = (r) => Number(r.o.want.coins) || 0;
  const best = rows.sort((a, b) => by(b) - by(a) || price(a) - price(b))[0];
  return best ? { id: best.o.id, name: best.better.in.name, ovr: best.better.in.ovr, out: `${best.better.out.name} ${best.better.out.ovr}` } : null;
}

/** { meta, flag } for the lobby tile (app.js tileInner): the status chip, a short line, the news badge. */
export function tradeTile(app) {
  // the store may have come since the phase was set (bootTrade looks for it)
  const phase = !hasPlatform() ? (fbProblem() ? 'firebase' : 'none') : S.phase === 'none' ? 'idle' : S.phase;
  let line = '동료와 카드 사고팔기';
  try {
    if (phase === 'online') {
      const uid = S.cloud ? S.cloud.uid : null;
      const market = S.open.filter((o) => o.seller !== uid && o.expiresAt > Date.now()).length;
      const mine = app ? openCount(app) : 0;
      line = `열린 판매 ${fmt(market)}개${mine ? ` · 내 판매 ${fmt(mine)}개` : ''}`;
    } else if (phase === 'none') {
      line = 'claude.ai에서 동료와 거래';
    } else if (phase === 'firebase') {
      line = '인터넷 연결 확인';
    }
  } catch (err) { /* the plain line */ }
  const news = S.unseen > 0
    ? `<span class="trd-news"><span class="badge" aria-hidden="true">${fmt(S.unseen)}</span><span class="sr-only">새 거래 소식 ${fmt(S.unseen)}개</span></span>`
    : '';
  return {
    meta: `<span class="trd-tile-st">${chipHTML(phase)}${news}</span><span class="lb-pct trd-tile-line">${esc(line)}</span>`,
    flag: '',
  };
}

async function backgroundSync(app) {
  if (S.viewLive || S.bgRunning || !hasPlatform()) return;
  S.bgRunning = true;
  try {
    if (!isOnlineHint()) { setPhaseBg('offline'); return; }
    if (S.phase !== 'online') setPhaseBg('connecting');
    const c = await cloudOf(app);
    if (S.viewLive) return;
    if (c === undefined) { setPhaseBg('offline'); return; }
    if (!c) { setPhaseBg(await whyNoCloud()); return; }
    S.cloud = c;
    const net = netFor(app, c);
    if (c.canWrite === false) { setPhaseBg('readonly'); return; }
    const lock = lockOf(app);
    if (!lock) { setPhaseBg('unavailable'); return; }
    if (lock.state().busy) { setPhaseBg('other-tab'); return; } // the tab that trades settles too
    const r1 = await run(app, (s) => net.reconcile(s));
    if (r1.lock) { setPhaseBg('other-tab'); return; }
    handleEvents(app, r1.events);
    if (S.viewLive) return;
    const r2 = await run(app, (s) => net.settle(s));
    if (r2.lock) { setPhaseBg('other-tab'); return; }
    noteSettle(r2);
    handleEvents(app, r2.events);
    const ph = phaseOfNet(net);
    setPhaseBg(ph);
    // "열려 있으면 바로" (card-trading.md): while a listing of mine is open, a sale is paid as it happens
    if (ph === 'online' && hasActiveSell(app)) startWatch(app);
  } catch (err) {
    console.error('[trade] background sync', err);
  } finally {
    S.bgRunning = false;
  }
}

/**
 * Called once by app.js after boot: the background reconcile + settle (BOOT_DELAY_MS after the first paint),
 * again when the browser comes back online. Without a shared store it marks the tile and waits for one: on the
 * Firebase copy it may come long after the start (a slow line, a retry that worked), and a seller is paid then too.
 */
export function bootTrade(app) {
  if (S.booted) return;
  S.booted = true;
  S.app = app;
  const G = (window.__ldtTrade = window.__ldtTrade || {});
  if (typeof G.cleanup === 'function') {
    try { G.cleanup(); } catch (err) { /* ignore */ }
  }
  let t = 0;
  let look = 0;
  let seen = false;
  const arrived = () => {
    if (!look || !hasPlatform()) return;
    if (S.viewLive) {
      // the screen stands there closed: it connects now. The background has its turn once the screen is left
      if (!seen && ['none', 'firebase'].includes(S.phase)) retry(app);
      seen = true;
      return;
    }
    clearInterval(look);
    look = 0;
    S.phase = 'idle';
    backgroundSync(app);
  };
  const onOnline = () => {
    if (S.viewLive) {
      if (['offline', 'unavailable'].includes(S.phase)) retry(app);
    } else {
      backgroundSync(app);
    }
  };
  const onOffline = () => {
    if (S.viewLive) { if (['online', 'connecting'].includes(S.phase)) setPhase('offline'); } else setPhaseBg('offline');
  };
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  window.addEventListener(CLOUD_EVENT, arrived);
  if (hasPlatform()) t = setTimeout(() => { backgroundSync(app); }, BOOT_DELAY_MS);
  else {
    S.phase = fbProblem() ? 'firebase' : 'none';
    refreshTile(app);
    look = setInterval(arrived, STORE_LOOK_MS);
  }
  // a hot reload runs a fresh copy of this module: the old one stops listening, watching and ticking,
  // and gives the trade lock back (its store's heartbeat would keep it busy for the new page)
  G.cleanup = () => {
    clearTimeout(t);
    clearInterval(look);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    window.removeEventListener(CLOUD_EVENT, arrived);
    stopWatch();
    clearInterval(S.tickT);
    clearTimeout(S.settleT);
    clearTimeout(S.connectT);
    clearTimeout(S.leaveT);
    clearTimeout(S.sellT);
    S.sell = null;
    if (S.lockOff) { try { S.lockOff(); } catch (err) { /* ignore */ } S.lockOff = null; }
    S.viewLive = false;
    S.gen += 1;
    try { const lock = lockOf(app); if (lock) lock.release(); } catch (err) { /* it runs out by itself */ }
  };
}
