// trade-net.js - 거래소 (online card trading) protocol over the platform db.
// Design: docs/02-systems/card-trading.md, docs/99-decisions/DEC-0011-card-trading.md.
// No DOM and no imports: the db, the clock, the save-side bank and the ledger are injected,
// so this module is tested alone (tests/trade.test.js over tests/fake-db.js).
//
// MODEL
// - One shared document per offer: market/<offerId>. Shared data is untrusted: every document
//   read goes through validOffer() and broken ones are ignored.
// - The save holds a ledger (a journal). Every local move of cards/coins is recorded in the
//   ledger and committed BEFORE the network step that depends on it, so a crash at any point
//   leaves an entry that reconcile() finishes: posting / claiming / cancelling / settling.
// - Exactly-once (one buyer per offer; one payment or refund per offer, also across the
//   seller's devices) comes from the document, never from a ledger. Every state change is a
//   lease claim, the platform's documented "claim a slot" idiom: acquire the document with a
//   fresh holder, get() it, write a claim carrying a fresh token only if the state still allows
//   it, read it back. Only a caller that reads its own token back while its lease is still held
//   (by its own clock, measured from before the acquire was sent) acts on it.
// - ASSUMPTION (there are no transactions and no fenced writes): a write lands within about
//   2 x timeoutMs of being sent, or never. A write - the retry of one included - is only sent
//   while at least that much lease time is left (measured on a monotonic clock from before the
//   acquire was sent, and again after the local step was committed), so every write lands inside
//   its own lease, and leases never overlap. An unknown outcome stays in the ledger; reconcile()
//   decides it by reading the document under a NEW lease (granting one proves every earlier lease
//   on that document is over, so earlier writes have landed or never will). Without write access
//   any more, a plain read decides once the old lease is over by this device's clock.
// - Only a definitive read decides anything: a snapshot served from a cache (metadata.fromCache)
//   or showing this page's own unconfirmed write (metadata.hasPendingWrites, the platform's
//   latency compensation) proves nothing about the store and counts as no answer.
// - Shared times (createdAt, expiresAt, takenAt, ...) and every expiry decision use the store's
//   clock, learned from each granted lease (its expiresAt minus the ttl asked for), so a device
//   whose clock is wrong can neither accept an expired offer nor post one that ends early or late.
// - Documents hold ids only, never a person's name (the platform rule: names differ per viewer and
//   go stale). The page resolves names at render: user.profiles([offer.seller, ...]). Documents
//   written by an older build may still carry a `sellerName`: it is read past and never passed on.
// - Every ledger entry records the account (`by`) that made it: the save in localStorage is shared
//   by every account that signs in on this browser, and an entry is decided with its own account.
// - There is no release verb. After a step whose writes all answered on their first attempt,
//   the lease is renewed to the platform minimum (1 s) so the next player waits at most that;
//   after an uncertain step it runs its full length. A busy lease ending within 2.5 s is waited for.
// - A finished document is the only proof of how the steps on it ended, so a seller deletes it
//   after PRUNE_MS only when its own save both posted and finished it and, if it was sold, the
//   buyer has acknowledged (ack = its claimTok, written once it has its card); otherwise it waits
//   LEDGER_KEEP_MS, and never while its own ledger still has a step on it to decide.
// - ONE DEVICE (opts.solo: the Firebase copy, where the account IS this browser and its save lies here). On claude.ai
//   an end this save did not write was written by another device of the same account, which took the payment or the
//   refund into the shared save: the entry is only closed. With solo there is no such device. An offer that ended, went
//   away or changed its seller without this save was tampered with, and closing the entry would lose the card: a
//   sold one is paid, any other gives back what was put in.
//
// ITEMS (one side of an offer; the same form in documents, the ledger, events, escrow and results):
//   { card: cardId | null, coins: 0..COIN_CAP }, or { card, coins, enh } when the card goes WITH its
//   강화 stars: enh = 1..ENH_CAP, only with a card. No `enh` = 0 = a plain copy (documents and ledger
//   entries from before stars read that way, byte for byte). Keys always in that order, enh only when
//   > 0: one canonical form, so a ledger survives normalizeLedger unchanged. The protocol never
//   interprets enh: it hands the items to bank.has / take / give exactly as they were escrowed, so the
//   stars travel with the card or not at all (the bank decides what they do to the save).
//   The screen posts one card for an asking price (give { card, coins: 0, enh? }, want { card: null,
//   coins: 1..COIN_CAP }); any valid offer is still accepted, older card ⇄ card documents included.
// - A document whose items carry stars is written with v: 2 (else v: 1, as before); this build reads
//   both. A build from before stars reads v: 1 only, so it skips such an offer instead of buying the
//   card without its stars.
// - bank.take / bank.give may return an undo function: when the step's commit fails, apply() runs it
//   to put the save back exactly. Without one the inverse move undoes it (give after a take, take
//   after a give) - exact for coins and copies, but the stars' "higher level wins" give has no exact
//   inverse, so a bank that moves stars should return one. A move that cannot be undone at all (the
//   undo throws) keeps the step's own journal entry: the journal never says "not done" beside it.
//
// API (each operation resolves, never throws; `reason` is Korean and player-facing):
//   const net = createTradeNet({ db, uid, now, mono, bank, ledger, commit, timeoutMs, tabId, rng, ... })
//   net.reconcile(save)            -> { ok, events, pending }   run first whenever online
//   net.settle(save)               -> { ok, events, pending }   reconcile + the seller's side
//   net.postOffer(save, give, want)-> { ok, offer } | { ok:false, reason, pending? }   give / want: items
//   net.acceptOffer(save, offerId) -> { ok, offer, got, paid } | { ok:false, reason, pending? }
//   net.cancelOffer(save, offerId) -> { ok, refunded, offer } | { ok:false, reason, pending? }
//   net.listOpen()                 -> { ok, offers, fromCache } (validated, open, unexpired, newest first)
//   net.listMine()                 -> { ok, offers } (my offers in every state, newest first)
//   net.watch(onChange)            -> unsubscribe; onChange({ open, mine, fromCache, stale?, error? })
//   net.status()                   -> 'online' | 'offline' | 'readonly' | 'unavailable'
//   net.escrow(save) -> [{ offerId, role, state, items, mine }], net.pendingCount(save)
//   events: { type: 'sold'|'bought'|'refund'|'buyRefund'|'closed', offerId, role, items, give, want, reason }
//   (offer.give / want, got, paid, refunded, escrow items and event items are all items as above)

export const MAX_OPEN = 5;                          // open offers per seller
export const OFFER_TTL_MS = 3 * 24 * 60 * 60 * 1000; // an offer is open for 3 days
// 999,999 since 2026-12-21, when every amount of coins went up ten times (logic.js COIN_SCALE); the tests of the
// rules keep the first cap with the same switch (tests/coin-legacy.js)
const COIN_LEGACY = (() => { try { return globalThis.__LAB_COIN_LEGACY__ === true; } catch { return false; } })();
export const COIN_CAP = COIN_LEGACY ? 99999 : 999999; // coins on one side of an offer
export const ENH_CAP = 5;                           // 강화 stars one item may carry (logic.ENH_MAX)
export const PRUNE_MS = 7 * 24 * 60 * 60 * 1000;    // finished offers are deleted after 7 days
export const LEASE_MS = 20000;                      // claim lease (grows to fit 3 x timeoutMs)
export const TIMEOUT_MS = 6000;                     // default time limit of one db call
export const LIST_LIMIT = 200;                      // offers listed / watched
export const LEDGER_MAX = 200;                      // ledger entries kept (active ones always)
export const LEDGER_KEEP_MS = 30 * 24 * 60 * 60 * 1000; // finished ledger entries kept this long
export const MARKET = 'market';                     // collection of offer documents

const MARGIN_MS = 1000;      // lease-time safety margin (clock rate, scheduling)
const MIN_LEASE_MS = 1000;   // the platform's shortest lease: renewing to it is our 'release'
const SHORT_WAIT_MS = 2500;  // a busy lease ending sooner than this is waited for once
const WATCH_LIMIT = 400;     // documents in the one market subscription

// ---------------------------------------------------------------------------
// Player-facing reasons (Korean)
// ---------------------------------------------------------------------------

export const REASONS = {
  offline: '오프라인이에요. 인터넷에 연결되면 거래할 수 있어요',
  readonly: '거래소에 쓸 권한이 없어요. 게임 소유자에게 편집 권한을 받아야 해요',
  unavailable: '거래소를 지금 쓸 수 없어요. 잠시 후 다시 해 보세요',
  quota: '거래소가 가득 찼어요. 잠시 후 다시 해 보세요',
  noUser: '로그인해야 거래할 수 있어요',
  pending: '연결이 불안정해요. 다시 연결되면 자동으로 정리돼요',
  busy: '다른 사람이 거래하는 중이에요. 잠시 후 다시 해 보세요',
  taken: '이미 거래됐어요',
  expired: '기한이 지난 제안이에요',
  notFound: '제안을 찾을 수 없어요',
  own: '자기 제안은 수락할 수 없어요',
  notMine: '내 제안이 아니에요',
  notOpen: '이미 끝난 제안이에요',
  maxOpen: `열린 제안은 최대 ${MAX_OPEN}개까지예요`,
  needCard: '카드를 한 장 이상 넣어야 해요',
  emptySide: '내놓는 것과 원하는 것을 모두 정해야 해요',
  sameCard: '같은 카드끼리는 거래할 수 없어요',
  badCoins: `코인은 0~${COIN_CAP.toLocaleString('en-US')} 사이의 정수여야 해요`,
  badCard: '알 수 없는 카드예요',
  priceRange: '요구 금액이 이 카드의 하한선과 상한선 사이가 아니에요',
  badEnh: `강화 단계는 카드 한 장에 0~${ENH_CAP} 사이의 정수여야 해요`,
  saveFailed: '저장하지 못했어요. 다시 해 보세요',
  ledger: '거래 기록을 읽을 수 없어요',
  failed: '거래하지 못했어요. 다시 해 보세요',
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
/** Property read that never throws (getters, proxies, frozen data). */
function get(o, k) {
  try { return o == null ? undefined : o[k]; } catch { return undefined; }
}
const isInt = (x, lo, hi) => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
const MAXT = Number.MAX_SAFE_INTEGER;

// Ids are plain text in a tight alphabet: they become db path segments or compared fields.
const CARD_RE = /^[A-Za-z0-9_.:-]{1,40}$/;          // e.g. 'KH01-3'
const UID_RE = /^[A-Za-z0-9_.~:@+-]{1,200}$/;       // opaque platform user id (a path segment)
const OFFER_ID_RE = /^o-[a-z0-9]{4,16}-[a-z0-9]{4,24}$/; // minted by newOfferId()
const TOKEN_RE = /^[A-Za-z0-9_.-]{6,80}$/;           // claim tokens
// Card ids and user ids end up as object keys in the save (save.copies[id], a map of names):
// never accept a name that every object already has ('__proto__', 'constructor', 'toString', ...).
const PROTO_KEYS = new Set(Object.getOwnPropertyNames(Object.prototype));

export const isCardId = (x) => typeof x === 'string' && CARD_RE.test(x) && !PROTO_KEYS.has(x);
export const isUid = (x) => typeof x === 'string' && UID_RE.test(x) && !PROTO_KEYS.has(x);
export const isOfferId = (x) => typeof x === 'string' && OFFER_ID_RE.test(x);
const isToken = (x) => typeof x === 'string' && TOKEN_RE.test(x);

/** The canonical items object (see ITEMS above): keys card, coins[, enh], enh only when > 0. */
const mkItems = (card, coins, enh) => (enh > 0 ? { card, coins, enh } : { card, coins });

/**
 * Items on one side of an offer (see ITEMS above): { card: cardId|null, coins: 0..COIN_CAP } or
 * { card, coins, enh: 1..ENH_CAP } in canonical form, or null if malformed. An absent / null enh is 0;
 * any other enh must be an integer 0..ENH_CAP, and above 0 only with a card - junk makes the whole
 * side (so the offer or the ledger entry) invalid, never a silently different number of stars.
 */
export function normItems(raw, isCard = isCardId) {
  if (!isObj(raw)) return null;
  const card = get(raw, 'card');
  const coins = get(raw, 'coins');
  const stars = get(raw, 'enh');
  const c = card === null || card === undefined || card === '' ? null : card;
  if (c !== null && !(isCardId(c) && safeIsCard(isCard, c))) return null;
  const n = coins === undefined || coins === null ? 0 : coins;
  if (!isInt(n, 0, COIN_CAP)) return null;
  const e = stars === undefined || stars === null ? 0 : stars;
  if (!isInt(e, 0, ENH_CAP) || (e > 0 && c === null)) return null;
  return mkItems(c, n, e);
}
function safeIsCard(isCard, id) {
  try { return isCard(id) === true; } catch { return false; }
}
const emptySide = (it) => !it || (it.card === null && it.coins === 0);
const starsOf = (it) => (it && isInt(it.enh, 1, ENH_CAP) ? it.enh : 0);
const sameItems = (a, b) => !!a && !!b && a.card === b.card && a.coins === b.coins && starsOf(a) === starsOf(b);
/** A copy of already-normalized items, in canonical form (enh kept when > 0). */
const copyItems = (it) => mkItems(it.card, it.coins, starsOf(it));

// ---------------------------------------------------------------------------
// Offer documents
// ---------------------------------------------------------------------------

export const STATUSES = ['open', 'taken', 'done', 'cancelled'];
/** Document versions this build reads: 1 (items without stars) and 2 (items may carry enh). */
const VERSIONS = [1, 2];
/** The version a document is written with: 2 when an item carries stars, else 1 (readable by older builds). */
const docVersion = (give, want) => (starsOf(give) > 0 || starsOf(want) > 0 ? 2 : 1);

/**
 * Validates one market document (untrusted). Returns a frozen plain offer, or null.
 * offer = { id, v, seller, give, want, status, buyer, createdAt, expiresAt,
 *           takenAt, doneAt, cancelledAt, reason, postTok, claimTok, doneTok, refundTok, ack }
 * give / want are items (see ITEMS: enh only when the card goes with its stars). v is 1 or 2 (see
 * above); a starred item in a v: 1 document is read the same way.
 * Unknown fields are ignored - `sellerName` of documents from an older build included: the offer
 * carries ids only (seller, buyer), and names are resolved at render from those ids.
 */
export function validOffer(id, raw, isCard = isCardId) {
  try {
    if (!isOfferId(id) || !isObj(raw)) return null;
    const v = get(raw, 'v');
    if (!VERSIONS.includes(v)) return null;
    const seller = get(raw, 'seller');
    if (!isUid(seller)) return null;
    const give = normItems(get(raw, 'give'), isCard);
    const want = normItems(get(raw, 'want'), isCard);
    if (!give || !want || emptySide(give) || emptySide(want)) return null;
    if (give.card === null && want.card === null) return null;
    if (give.card !== null && give.card === want.card) return null;
    const status = get(raw, 'status');
    if (!STATUSES.includes(status)) return null;
    const createdAt = get(raw, 'createdAt');
    const expiresAt = get(raw, 'expiresAt');
    if (!isInt(createdAt, 1, MAXT) || !isInt(expiresAt, 1, MAXT)) return null;
    if (expiresAt <= createdAt || expiresAt - createdAt > OFFER_TTL_MS + 60000) return null;
    const time = (k) => {
      const t = get(raw, k);
      return t === undefined || t === null ? 0 : (isInt(t, 0, MAXT) ? t : -1);
    };
    const takenAt = time('takenAt');
    const doneAt = time('doneAt');
    const cancelledAt = time('cancelledAt');
    if (takenAt < 0 || doneAt < 0 || cancelledAt < 0) return null;
    const tok = (k) => {
      const t = get(raw, k);
      return t === undefined || t === null || t === '' ? null : (isToken(t) ? t : false);
    };
    const postTok = tok('postTok');
    const claimTok = tok('claimTok');
    const doneTok = tok('doneTok');
    const refundTok = tok('refundTok');
    if (postTok === false || claimTok === false || doneTok === false || refundTok === false) return null;
    const b = get(raw, 'buyer');
    const buyer = b === undefined || b === null || b === '' ? null : b;
    if (buyer !== null && !isUid(buyer)) return null;
    if (status === 'open' && (buyer !== null || claimTok !== null || doneTok !== null || refundTok !== null)) return null;
    if ((status === 'taken' || status === 'done') && (buyer === null || claimTok === null || buyer === seller)) return null;
    if (status === 'taken' && (doneTok !== null || refundTok !== null)) return null;
    if (status === 'done' && (doneTok === null || refundTok !== null)) return null;
    if (status === 'cancelled' && (claimTok !== null || doneTok !== null)) return null;
    const r = get(raw, 'reason');
    const reason = r === undefined || r === null ? '' : r;
    if (!['', 'cancelled', 'expired'].includes(reason)) return null;
    // ack: the buyer's claimTok, written once the buyer has settled its side (a hint only: junk is ignored)
    const a = get(raw, 'ack');
    const ack = claimTok !== null && a === claimTok ? a : null;
    return Object.freeze({
      id, v, seller,
      give: Object.freeze(give), want: Object.freeze(want),
      status, buyer, createdAt, expiresAt, takenAt, doneAt, cancelledAt, reason,
      postTok, claimTok, doneTok, refundTok, ack,
    });
  } catch {
    return null;
  }
}

/** Reads a snapshot (never throws): { exists, offer|null } (offer null if missing or broken). */
function offerOfSnap(snap, isCard) {
  if (!snap || typeof snap !== 'object') return { exists: false, offer: null, broken: true };
  const exists = get(snap, 'exists') === true;
  if (!exists) return { exists: false, offer: null };
  let data;
  try { data = typeof snap.data === 'function' ? snap.data() : undefined; } catch { data = undefined; }
  const offer = validOffer(get(snap, 'id'), data, isCard);
  // newer: a version this build does not know. It is not broken, only not readable here.
  return { exists: true, offer, broken: !offer, newer: !offer && isInt(get(data, 'v'), Math.max(...VERSIONS) + 1, MAXT) };
}

// ---------------------------------------------------------------------------
// Ledger (stored in the save; logic.migrate runs normalizeLedger over it)
//
// ledger = { v: 1, entries: [entry] }, sorted by (at, role, id), one entry per (role, id):
// entry  = { id: offerId, role: 'sell'|'buy', state, give, want, seller: uid|'',
//            by: uid of the account that made the entry ('' unknown: then the account in use),
//            token: claim token of the step in flight or last done ('' none),
//            post: the offer's postTok when this save posted it ('' otherwise), at: ms first
//            recorded, upd: ms last changed (never below at) }
// Entries are always built in exactly this form (these keys in this order, `post` on buy entries
// too), so a save holding a ledger survives logic.migrate (normalizeLedger) byte for byte.
// give / want are items in canonical form (ITEMS above): { card, coins } or { card, coins, enh };
// an entry from before stars has no enh and reads as 0, unchanged. An entry whose items are junk
// (an enh that is not an integer 0..ENH_CAP, or stars without a card) is dropped like any other
// broken entry - a seller's escrow then still comes back from its document (settle).
// While an entry holds escrow (escrowOf) its items' stars are out of the save with the card.
// sell states: posting (give escrowed, document not confirmed) · open (give escrowed, offer
//   live) · cancelling (give escrowed, cancel claim in flight) · settling (offer taken, payment
//   claim in flight) · done (paid) · refunded (escrow back) · closed (finished on another
//   device or nothing left to do here; no local change)
// buy states: claiming (want escrowed, claim in flight) · done (card received) · refunded
// ---------------------------------------------------------------------------

const SELL_STATES = ['posting', 'open', 'cancelling', 'settling', 'done', 'refunded', 'closed'];
const BUY_STATES = ['claiming', 'done', 'refunded'];
const ACTIVE = new Set(['posting', 'open', 'cancelling', 'settling', 'claiming']);
export const isActiveEntry = (e) => !!e && ACTIVE.has(e.state);

/** What an entry holds out of the save right now: sell posting/open/cancelling hold `give`,
 *  buy claiming holds `want` (items, their enh included); nothing otherwise. */
export function escrowOf(entry) {
  if (!entry) return null;
  if (entry.role === 'sell' && ['posting', 'open', 'cancelling'].includes(entry.state)) return entry.give;
  if (entry.role === 'buy' && entry.state === 'claiming') return entry.want;
  return null;
}

export function emptyLedger() {
  return { v: 1, entries: [] };
}

function normEntry(raw) {
  if (!isObj(raw)) return null;
  const id = get(raw, 'id');
  const role = get(raw, 'role');
  const state = get(raw, 'state');
  if (!isOfferId(id) || (role !== 'sell' && role !== 'buy')) return null;
  if (!(role === 'sell' ? SELL_STATES : BUY_STATES).includes(state)) return null;
  const give = normItems(get(raw, 'give'));
  const want = normItems(get(raw, 'want'));
  if (!give || !want) return null;
  const s = get(raw, 'seller');
  const seller = isUid(s) ? s : '';
  const b = get(raw, 'by');
  const by = isUid(b) ? b : '';
  const t = get(raw, 'token');
  const token = isToken(t) ? t : '';
  const pt = get(raw, 'post');
  const post = role === 'sell' && isToken(pt) ? pt : '';
  const at = isInt(get(raw, 'at'), 0, MAXT) ? get(raw, 'at') : 0;
  const u = get(raw, 'upd');
  const upd = isInt(u, 0, MAXT) ? Math.max(u, at) : at;
  // A step in flight without its token can never be decided against the document.
  if ((state === 'claiming' || state === 'cancelling' || state === 'settling' || state === 'posting') && !token) return null;
  return { id, role, state, give, want, seller, by, token, post, at, upd };
}

const entryKey = (e) => `${e.role}:${e.id}`;
function byAt(a, b) {
  if (a.at !== b.at) return a.at - b.at;
  const ka = entryKey(a), kb = entryKey(b);
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

/** Strict validator / coercer for an untrusted stored ledger. Idempotent; never throws. */
export function normalizeLedger(raw) {
  const out = emptyLedger();
  try {
    const list = isObj(raw) && Array.isArray(get(raw, 'entries')) ? get(raw, 'entries') : [];
    const best = new Map();
    for (let i = 0; i < list.length && i < 5000; i++) {
      const e = normEntry(get(list, i));
      if (!e) continue;
      const k = entryKey(e);
      const prev = best.get(k);
      // one entry per (role, id): an active one (it holds escrow) beats a finished one, then the newer
      if (!prev || (isActiveEntry(e) && !isActiveEntry(prev))
        || (isActiveEntry(e) === isActiveEntry(prev) && (e.upd > prev.upd || (e.upd === prev.upd && e.at > prev.at)))) {
        best.set(k, e);
      }
    }
    const entries = [...best.values()].sort(byAt);
    const extra = entries.length - LEDGER_MAX;
    if (extra > 0) {
      // drop the oldest finished entries first; active entries are never dropped
      let drop = extra;
      out.entries = entries.filter((e) => {
        if (drop > 0 && !isActiveEntry(e)) { drop -= 1; return false; }
        return true;
      });
    } else {
      out.entries = entries;
    }
  } catch {
    return emptyLedger();
  }
  return out;
}

// ---------------------------------------------------------------------------
// The protocol
// ---------------------------------------------------------------------------

const KNOWN_CODES = new Set(['invalid_argument', 'resource_exhausted', 'quota_exceeded', 'unavailable',
  'revoked', 'not_granted', 'capability_disabled', 'capability_removed', 'transform_error']);
const DEAD_CODES = new Set(['revoked', 'not_granted', 'capability_disabled', 'capability_removed']);
// A failed write with one of these codes was NOT applied (the platform refused the call itself).
const REFUSED_CODES = new Set(['invalid_argument', 'transform_error', 'quota_exceeded', 'resource_exhausted']);
const TIMEOUT = Object.freeze({ code: 'timeout', message: 'timeout' });

function codeOf(e) {
  if (e === TIMEOUT) return 'timeout';
  if (e instanceof TypeError) return 'invalid_argument';
  const c = get(e, 'code');
  if (c === 'transform_error') return 'invalid_argument';
  return KNOWN_CODES.has(c) ? c : 'unavailable';
}

/**
 * createTradeNet(opts) -> trade net (see the exported operations at the end).
 * opts = {
 *   db,        the platform db (await claude.use('db')) or tests/fake-db.js
 *   uid,       the viewer id (await user.id()); null -> status 'unavailable'
 *   now,       () => ms wall clock (default Date.now); shared times use the store's clock,
 *              learned from lease grants, so a wrong device clock does no harm
 *   mono,      () => ms monotonic clock for lease ages (default performance.now; a test that
 *              drives a fake clock passes the same function as `now`)
 *   bank,      { has(save, items) -> { ok, reason }, take(save, items) -> undo?, give(save, items) -> undo? }
 *              items exactly as escrowed (ITEMS: enh included); take / give may return a function
 *              that undoes that very move exactly (used when the step's commit fails)
 *   ledger,    (save) => the save's ledger object (normalized), or that object itself
 *   commit,    () => persists the save (may throw: then the step is undone in memory)
 *   timeoutMs, time limit of one db call (default TIMEOUT_MS)
 *   tabId,     short id of this tab / device (part of holders and tokens)
 *   rng,       () => [0, 1) (default Math.random)
 *   isCard,    (cardId) => boolean, optional: only these cards may be traded
 *   canWrite,  optional: false when the platform already said this viewer may not write
 *   solo,      optional: true where this browser's save is the account's only one (ONE DEVICE above)
 *   sleep,     optional (ms) => Promise: how to wait (tests drive a fake clock with it)
 * }
 */
export function createTradeNet(opts = {}) {
  const db = opts.db || null;
  const solo = opts.solo === true;
  const uid = isUid(opts.uid) ? opts.uid : null;
  const now = typeof opts.now === 'function' ? () => {
    try { const t = Number(opts.now()); return Number.isFinite(t) ? Math.floor(t) : Date.now(); } catch { return Date.now(); }
  } : () => Date.now();
  const perf = globalThis.performance;
  const monoFn = typeof opts.mono === 'function' ? opts.mono
    : (perf && typeof perf.now === 'function' ? () => perf.now() : () => Date.now());
  /** Monotonic ms: lease ages are measured on it (a wall clock set back must not stretch a lease). */
  const mono = () => {
    try { const t = Number(monoFn()); return Number.isFinite(t) ? t : Date.now(); } catch { return Date.now(); }
  };
  // The store's clock minus this device's wall clock, learned from every granted lease (its
  // expiresAt is the store's time of the grant plus the ttl asked for). 0 until the first grant.
  let skew = 0;
  let skewKnown = false;
  let skewErr = 0; // how far off that estimate can be: half the round trip it came from
  /** The store's time now (best estimate): every shared time and every expiry decision uses it. */
  const srvNow = () => now() + skew;
  const bank = opts.bank || null;
  // optional: (cardId, enh) -> { min, max } | null, the asking price's range of a card sold for coins
  // (logic.tradePriceRange). Checked when an offer is posted; offers already on the market are not touched.
  const priceRangeFn = typeof opts.priceRange === 'function' ? opts.priceRange : null;
  const commitFn = typeof opts.commit === 'function' ? opts.commit : () => {};
  const timeoutMs = isInt(opts.timeoutMs, 1, 600000) ? opts.timeoutMs : TIMEOUT_MS;
  const leaseMs = Math.min(600000, Math.max(LEASE_MS, 3 * timeoutMs + 2 * MARGIN_MS));
  const writeBudget = leaseMs - 2 * timeoutMs - MARGIN_MS; // latest lease age to send a write
  const tabId = String(opts.tabId == null ? 't' : opts.tabId).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16) || 't';
  const rng = typeof opts.rng === 'function' ? opts.rng : Math.random;
  const isCard = typeof opts.isCard === 'function' ? opts.isCard : () => true;

  let net = 'offline';        // 'online' | 'offline' | 'unavailable' (last answer)
  let readonly = opts.canWrite === false;
  let dead = false;           // revoked / not granted: terminal for this page load
  let seq = 0;
  let queue = Promise.resolve();

  const cardOk = (id) => isCardId(id) && safeIsCard(isCard, id);
  const rand = () => {
    let x;
    try { x = Number(rng()); } catch { x = NaN; }
    return Number.isFinite(x) && x >= 0 && x < 1 ? x : Math.random();
  };
  const r36 = (n) => {
    let s = '';
    while (s.length < n) s += Math.floor(rand() * 36).toString(36);
    return s;
  };
  const newToken = () => `${tabId}.${now().toString(36)}.${(seq += 1).toString(36)}.${r36(8)}`;
  const newHolder = () => `${uid}|${tabId}|${(seq += 1).toString(36)}${r36(6)}`;
  // time (sorts by creation) + random + a per-instance counter (unique here even with a bad rng)
  const newOfferId = () => `o-${Math.max(0, srvNow()).toString(36).padStart(8, '0').slice(-10)}-${r36(8)}${(seq += 1).toString(36).slice(-4)}`;
  const sleep = typeof opts.sleep === 'function'
    ? (ms) => Promise.resolve().then(() => opts.sleep(ms)).catch(() => {})
    : (ms) => new Promise((res) => setTimeout(res, ms));

  /** Runs one op at a time per instance (they share one save and one ledger); never rejects. */
  function serial(fn) {
    const safe = async () => {
      try {
        return await fn();
      } catch {
        return { ok: false, reason: REASONS.failed, status: status(), events: [], pending: 0 };
      }
    };
    const run = queue.then(safe, safe);
    queue = run.then(() => {}, () => {});
    return run;
  }

  function status() {
    if (!db || !uid || dead) return 'unavailable';
    if (readonly) return 'readonly';
    return net;
  }
  function reasonOf(code) {
    if (!db || dead) return REASONS.unavailable;
    if (!uid) return REASONS.noUser;
    if (code === 'readonly' || (code === 'invalid_argument' && readonly)) return REASONS.readonly;
    if (code === 'timeout') return REASONS.offline;
    if (code === 'quota_exceeded') return REASONS.quota;
    if (code === 'slow') return REASONS.failed; // this device took too long: nothing was sent
    if (code === 'pending') return REASONS.pending; // an earlier write of mine is still unconfirmed
    return REASONS.unavailable;
  }
  function note(code) {
    if (code === 'ok') net = 'online';
    else if (code === 'timeout') net = 'offline';
    else if (DEAD_CODES.has(code)) { dead = true; net = 'unavailable'; }
    else if (code !== 'invalid_argument') net = 'unavailable';
  }

  /** Resolves/rejects like fn() (sync throws become rejections), or rejects TIMEOUT after timeoutMs. */
  function withTimeout(fn) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(TIMEOUT), timeoutMs);
      Promise.resolve().then(fn).then(
        (v) => { clearTimeout(t); resolve(v); },
        (e) => { clearTimeout(t); reject(e); },
      );
    });
  }

  /**
   * One time-limited db call: { ok: true, value, ambiguous } | { ok: false, code, ambiguous }.
   * 'unavailable' is retried once after a short random delay when `retry` is true or, as a
   * function, still says yes right before the retry is sent (a claim write passes "my lease
   * still has room for it"); pass retry: false for a write that must not apply twice.
   * ambiguous: an earlier attempt of a write may still land (an attempt failed with something
   * other than a refusal) - also when the retry succeeded.
   */
  async function call(fn, { retry = true } = {}) {
    let ambiguous = false;
    const mayRetry = () => {
      try { return typeof retry === 'function' ? retry() === true : retry === true; } catch { return false; }
    };
    for (let attempt = 0; ; attempt++) {
      try {
        const value = await withTimeout(fn);
        note('ok');
        return { ok: true, value, ambiguous };
      } catch (e) {
        const code = codeOf(e);
        if (!REFUSED_CODES.has(code)) ambiguous = true;
        if (code === 'unavailable' && attempt === 0 && mayRetry()) {
          await sleep(40 + Math.floor(rand() * 160));
          if (mayRetry()) continue;
        }
        note(code);
        return { ok: false, code, ambiguous };
      }
    }
  }

  function docRef(id) {
    try { return db.doc(`${MARKET}/${id}`); } catch { return null; }
  }

  /** Provenance of a snapshot: 'store' (definitive), 'cache' (the store was not reached) or
   *  'pending' (it shows this page's own unconfirmed write). No metadata at all: 'store'. */
  function provenance(snap) {
    const md = get(snap, 'metadata');
    if (!isObj(md)) return 'store';
    if (get(md, 'fromCache') === true) return 'cache';
    if (get(md, 'hasPendingWrites') === true) return 'pending';
    return 'store';
  }

  /**
   * get() of one offer: { ok, exists, offer, code }. Only a definitive snapshot counts: one from
   * a cache is no answer ('timeout': offline), and one showing my own unconfirmed write proves
   * nothing about the store ('pending'). Such an answer is asked again once, after a short wait.
   */
  async function readOffer(ref) {
    for (let attempt = 0; ; attempt++) {
      const r = await call(() => ref.get());
      if (!r.ok) return { ok: false, code: r.code };
      const from = provenance(r.value);
      if (from === 'store') {
        const s = offerOfSnap(r.value, isCardId); // structure only: decisions never hinge on isCard
        return { ok: true, exists: s.exists, offer: s.offer, newer: s.newer === true };
      }
      if (attempt === 0) { await sleep(40 + Math.floor(rand() * 160)); continue; }
      if (from === 'cache') { note('timeout'); return { ok: false, code: 'timeout' }; }
      return { ok: false, code: 'pending' };
    }
  }

  /** Learns the store's clock from a granted lease: its expiry is the grant time + leaseMs. */
  function learnClock(result, sentAt, gotAt) {
    const until = Date.parse(String(get(result, 'expiresAt')));
    if (!Number.isFinite(until)) return;
    const s = (until - leaseMs) - Math.round((sentAt + gotAt) / 2);
    if (Number.isFinite(s) && Math.abs(s) < 3650 * 24 * 60 * 60 * 1000) {
      skew = s;
      skewErr = Math.min(leaseMs, Math.max(0, Math.ceil((gotAt - sentAt) / 2)));
      skewKnown = true;
    }
  }

  /**
   * A fresh lease on `ref` (a new holder: granting it proves every earlier lease on this
   * document is over). Busy with an expiry close by (a lease just shortened by release()):
   * wait for it once. -> { outcome: 'held', holder, t0 } | { outcome: 'busy' } | { outcome: 'error', code }
   * t0 is on the monotonic clock, taken before the acquire was sent.
   */
  async function acquireLease(ref) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const holder = newHolder();
      const t0 = mono();
      const sentAt = now();
      const a = await call(() => ref.acquire({ holder, ttlMs: leaseMs }));
      if (!a.ok) {
        if (a.code === 'invalid_argument') readonly = true; // a well-formed acquire refused: no write access
        return { outcome: 'error', code: a.code };
      }
      if (a.value && get(a.value, 'acquired') === true) {
        learnClock(a.value, sentAt, now());
        return { outcome: 'held', holder, t0 };
      }
      if (attempt === 1) break;
      const until = Date.parse(String(get(a.value, 'expiresAt'))); // the store's clock
      // Until a granted lease has told us the store's clock, this device's clock may be hours
      // off: then wait one shortest lease (a lease just let go by release()) and try once more.
      const wait = !Number.isFinite(until) ? NaN : (skewKnown ? until - srvNow() + skewErr : MIN_LEASE_MS);
      if (!(wait <= SHORT_WAIT_MS)) break; // long or unknown: someone is mid-claim
      await sleep(Math.max(50, wait + 50));
    }
    return { outcome: 'busy' };
  }

  /** There is no release verb: renewing my own lease to the platform minimum is the closest. */
  async function release(ref, holder) {
    await call(() => ref.acquire({ holder, ttlMs: MIN_LEASE_MS }), { retry: false });
  }

  /**
   * Acquires a fresh lease on market/<id> and reads it: { outcome: 'held', ref, holder, t0,
   * exists, offer } | { outcome: 'busy' } | { outcome: 'error', code }.
   */
  async function leaseRead(id) {
    const ref = docRef(id);
    if (!ref) return { outcome: 'error', code: 'invalid_argument' };
    const l = await acquireLease(ref);
    if (l.outcome !== 'held') return l;
    const g = await readOffer(ref);
    if (!g.ok) return { outcome: 'error', code: g.code };
    if (mono() - l.t0 > leaseMs - MARGIN_MS) return { outcome: 'error', code: 'timeout' };
    return { outcome: 'held', ref, holder: l.holder, t0: l.t0, exists: g.exists, offer: g.offer, newer: g.newer };
  }

  /**
   * The lease claim. Steps: leaseRead -> check(held) (a reason string refuses) -> journal()
   * (the local step, committed; false aborts) -> write(ref, held) -> read back -> mine(offer).
   * Outcomes before the journal (nothing changed anywhere): busy | refused | error | aborted.
   * After it: won (my token read back inside my lease) | denied (the write was refused, or never
   * sent because the local step outlasted the write budget: it never landed) | unknown (it may
   * have landed: decide later under a new lease).
   * Writes (the retry included) are only sent while the lease has room for them (writeBudget).
   * The lease is shortened right away when nothing of mine can still be in flight (no write
   * sent, or every write answered on its first attempt); otherwise it runs its full length.
   */
  async function leaseClaim(id, { check, journal, write, mine, creates = false }) {
    const h = await leaseRead(id);
    if (h.outcome !== 'held') return h;
    const why = check(h);
    if (why) {
      await release(h.ref, h.holder);
      return { outcome: 'refused', reason: why, offer: h.offer, exists: h.exists };
    }
    const inBudget = () => mono() - h.t0 <= writeBudget;
    if (!inBudget()) { // too slow: write nothing
      await release(h.ref, h.holder);
      return { outcome: 'error', code: 'timeout' };
    }
    if (journal && !journal(h)) {
      await release(h.ref, h.holder);
      return { outcome: 'aborted' };
    }
    if (!inBudget()) { // the local step (commit) took too long: undo it, send nothing
      await release(h.ref, h.holder);
      return { outcome: 'denied', code: 'slow' };
    }
    const w = await call(() => write(h.ref, h), { retry: inBudget });
    const b = await readOffer(h.ref);
    const inLease = mono() - h.t0 <= leaseMs - MARGIN_MS;
    const settled = !w.ambiguous; // no attempt of mine can land later
    if (b.ok && b.offer && mine(b.offer)) {
      if (!inLease) return { outcome: 'unknown' };
      if (settled) await release(h.ref, h.holder);
      return { outcome: 'won', offer: b.offer };
    }
    if (!w.ok && settled) {
      // A well-formed write refused with invalid_argument: no write access - unless it was an
      // update and the document is gone (a set that creates it has no such excuse).
      if (w.code === 'invalid_argument' && (creates || !(b.ok && !b.exists))) readonly = true;
      await release(h.ref, h.holder);
      return { outcome: 'denied', code: w.code };
    }
    return { outcome: 'unknown' };
  }

  // ---- the save side: ledger + bank, journaled -----------------------------------------

  function ledgerOf(save) {
    let L;
    try { L = typeof opts.ledger === 'function' ? opts.ledger(save) : opts.ledger; } catch { L = null; }
    return isObj(L) && Array.isArray(L.entries) ? L : null;
  }
  const findEntry = (L, role, id) => L.entries.find((e) => e.role === role && e.id === id) || null;
  const cloneEntry = (e) => (e ? { ...e, give: copyItems(e.give), want: copyItems(e.want) } : null);
  /** The account an entry belongs to (entries from before `by` existed: the account in use). */
  const ownerOf = (e) => (e && isUid(e.by) ? e.by : uid);
  const ownedHere = (e) => ownerOf(e) === uid;

  function bankHas(save, items) {
    try {
      const r = bank.has(save, copyItems(items));
      if (r && r.ok === true) return { ok: true };
      return { ok: false, reason: (r && typeof r.reason === 'string' && r.reason) || REASONS.failed };
    } catch {
      return { ok: false, reason: REASONS.failed };
    }
  }

  function putEntry(L, entry) {
    if (!(entry.upd >= entry.at)) entry.upd = entry.at; // a wall clock set back: as normalizeLedger stores it
    const i = L.entries.findIndex((e) => e.role === entry.role && e.id === entry.id);
    if (i >= 0) L.entries.splice(i, 1);
    L.entries.push(entry);
    L.entries.sort(byAt);
  }
  function dropEntry(L, role, id) {
    const i = L.entries.findIndex((e) => e.role === role && e.id === id);
    if (i >= 0) L.entries.splice(i, 1);
  }
  function trimLedger(L) {
    const t = now();
    const old = (e) => !isActiveEntry(e) && e.upd + LEDGER_KEEP_MS < t;
    if (L.entries.some(old)) L.entries = L.entries.filter((e) => !old(e));
    if (L.entries.length > LEDGER_MAX) L.entries = normalizeLedger(L).entries;
  }

  /**
   * One journaled local step: moves items (take: save -> escrow, give: -> save), writes the
   * ledger entry (null `entry` with `drop` removes it) and commits. If anything throws, every
   * part of the step is undone in memory and false is returned (the persisted save is the one
   * before the step, or - if commit threw after writing - one that reconcile() can finish).
   * A move is undone by the undo function the bank returned for it, else by the inverse move. If
   * a move cannot be undone (the undo throws: e.g. the bank refuses to take back a card whose
   * stars were merged), the step's own entry stays instead, so the journal still says what the
   * save in memory holds - never "not done" beside a done move (which would pay it twice).
   */
  function apply(save, L, { entry = null, drop = null, take = null, give = null }) {
    const key = entry || drop;
    const prev = cloneEntry(findEntry(L, key.role, key.id));
    let undoTake = null;
    let undoGive = null;
    try {
      if (take && !emptySide(take)) {
        const u = bank.take(save, copyItems(take));
        undoTake = typeof u === 'function' ? u : () => bank.give(save, copyItems(take));
      }
      if (give && !emptySide(give)) {
        const u = bank.give(save, copyItems(give));
        undoGive = typeof u === 'function' ? u : () => bank.take(save, copyItems(give));
      }
      if (entry) putEntry(L, entry);
      else dropEntry(L, drop.role, drop.id);
      trimLedger(L);
      commitFn();
      return true;
    } catch {
      let undone = true;
      try { if (undoGive) undoGive(); } catch { undone = false; }
      if (undone) {
        try { if (undoTake) undoTake(); } catch { undone = false; }
      }
      try {
        if (!undone) { // the move stays: so does the step's entry (committed with the next save)
          if (entry) putEntry(L, entry);
          else dropEntry(L, drop.role, drop.id);
        } else if (prev) putEntry(L, prev);
        else dropEntry(L, key.role, key.id);
      } catch { /* ignore */ }
      return false;
    }
  }
  const withState = (e, state, extra = {}) => ({ ...cloneEntry(e), state, upd: now(), ...extra });

  function precheck(save, { write = true } = {}) {
    let reason = null;
    if (!db || dead) reason = REASONS.unavailable;
    else if (!uid) reason = REASONS.noUser;
    else if (write && readonly) reason = REASONS.readonly;
    else if (!bank || typeof bank.has !== 'function' || typeof bank.take !== 'function' || typeof bank.give !== 'function') reason = REASONS.failed;
    else if (save !== undefined && !ledgerOf(save)) reason = REASONS.ledger;
    return reason ? { ok: false, reason, status: status() } : null;
  }
  const failWith = (reason, extra = {}) => ({ ok: false, reason, status: status(), ...extra });
  function failOutcome(r) {
    if (r.outcome === 'busy') return failWith(REASONS.busy);
    if (r.outcome === 'refused') return failWith(r.reason);
    if (r.outcome === 'aborted') return failWith(REASONS.saveFailed);
    if (r.outcome === 'unknown') return failWith(REASONS.pending, { pending: true });
    return failWith(reasonOf(r.code), { code: r.code });
  }

  /** One side of a new offer from the page -> { items } (canonical, enh kept) | { reason }. */
  function parseSide(raw) {
    if (!isObj(raw)) return { reason: REASONS.emptySide };
    const coins = get(raw, 'coins') === undefined || get(raw, 'coins') === null ? 0 : get(raw, 'coins');
    if (!isInt(coins, 0, COIN_CAP)) return { reason: REASONS.badCoins };
    const c = get(raw, 'card');
    const card = c === undefined || c === null || c === '' ? null : c;
    if (card !== null && !cardOk(card)) return { reason: REASONS.badCard };
    const e = get(raw, 'enh') === undefined || get(raw, 'enh') === null ? 0 : get(raw, 'enh');
    if (!isInt(e, 0, ENH_CAP) || (e > 0 && card === null)) return { reason: REASONS.badEnh };
    return { items: mkItems(card, coins, e) };
  }

  // ---- operations -----------------------------------------------------------------------

  /** Puts an offer on the market: escrow locally first, then the document. With give.enh the
   *  card's stars are escrowed with it (bank.take gets the items as given) and listed on the offer. */
  function postOffer(save, give, want) {
    return serial(async () => {
      const pre = precheck(save);
      if (pre) return pre;
      const L = ledgerOf(save);
      const g = parseSide(give);
      const w = parseSide(want);
      if (g.reason || w.reason) return failWith(g.reason || w.reason);
      const gi = g.items;
      const wi = w.items;
      if (emptySide(gi) || emptySide(wi)) return failWith(REASONS.emptySide);
      if (gi.card === null && wi.card === null) return failWith(REASONS.needCard);
      if (gi.card !== null && gi.card === wi.card) return failWith(REASONS.sameCard);
      if (priceRangeFn && gi.card !== null && wi.card === null) {
        let pr = null;
        try { pr = priceRangeFn(gi.card, gi.enh || 0); } catch { pr = null; }
        if (pr && Number.isFinite(pr.min) && Number.isFinite(pr.max) && !(wi.coins >= pr.min && wi.coins <= pr.max)) return failWith(REASONS.priceRange);
      }
      const has = bankHas(save, gi);
      if (!has.ok) return failWith(has.reason);
      const mine = await queryMine();
      if (!mine.ok) return failWith(reasonOf(mine.code), { code: mine.code });
      const openDocs = mine.offers.filter((o) => o.status === 'open' && o.expiresAt > srvNow()).map((o) => o.id);
      const openLocal = L.entries.filter((e) => e.role === 'sell' && ownedHere(e) && ['posting', 'open', 'cancelling'].includes(e.state)).map((e) => e.id);
      if (new Set([...openDocs, ...openLocal]).size >= MAX_OPEN) return failWith(REASONS.maxOpen);

      let id = null;
      for (let i = 0; i < 5 && !id; i++) {
        const x = newOfferId();
        if (isOfferId(x) && !L.entries.some((e) => e.id === x)) id = x; // never overwrite an entry of mine
      }
      if (!id) return failWith(REASONS.failed);
      const token = newToken();
      const t = now();
      const entry = { id, role: 'sell', state: 'posting', give: copyItems(gi), want: copyItems(wi), seller: uid, by: uid, token, post: token, at: t, upd: t };
      let body = null;
      const r = await leaseClaim(id, {
        check: (h) => {
          if (h.exists) return REASONS.failed;
          const again = bankHas(save, gi); // the save may have changed while we were waiting
          return again.ok ? null : again.reason;
        },
        journal: () => apply(save, L, { entry, take: gi }),
        write: (ref) => {
          if (!body) {
            const at = srvNow(); // the store's clock, just learned from this lease: the same 3 days for everyone
            body = { // ids only: no display name (resolved at render from `seller`); v: 2 with stars
              v: docVersion(gi, wi), seller: uid, give: copyItems(gi), want: copyItems(wi), status: 'open', buyer: null,
              createdAt: at, expiresAt: at + OFFER_TTL_MS, takenAt: 0, doneAt: 0, cancelledAt: 0, reason: '',
              postTok: token, claimTok: null, doneTok: null, refundTok: null,
            };
          }
          return ref.set(body);
        },
        mine: (o) => o.seller === uid && o.postTok === token,
        creates: true,
      });
      if (r.outcome === 'won') {
        apply(save, L, { entry: withState(entry, 'open') }); // if this commit fails, reconcile() opens it
        return { ok: true, offer: r.offer, status: status() };
      }
      if (r.outcome === 'denied') {
        apply(save, L, { entry: withState(entry, 'refunded'), give: gi }); // never landed: escrow back
        return failWith(reasonOf(r.code), { code: r.code });
      }
      return failOutcome(r);
    });
  }

  /** Takes an open offer: pays `want` (journaled), claims the document, receives `give` at once. */
  function acceptOffer(save, offerId) {
    return serial(async () => {
      const pre = precheck(save);
      if (pre) return pre;
      const L = ledgerOf(save);
      if (!isOfferId(offerId)) return failWith(REASONS.notFound);
      const open = findEntry(L, 'buy', offerId);
      if (open && isActiveEntry(open)) return failWith(REASONS.pending, { pending: true });
      const token = newToken();
      let entry = null;
      let takenAt = 0;
      const r = await leaseClaim(offerId, {
        check: (h) => {
          const o = h.offer;
          if (!h.exists || !o) return REASONS.notFound;
          if (o.seller === uid) return REASONS.own;
          if (o.status !== 'open') return o.status === 'cancelled' ? REASONS.notOpen : REASONS.taken;
          if (srvNow() >= o.expiresAt) return REASONS.expired; // the store's clock, just learned from this lease
          if ((o.give.card !== null && !cardOk(o.give.card)) || (o.want.card !== null && !cardOk(o.want.card))) return REASONS.badCard;
          const has = bankHas(save, o.want);
          return has.ok ? null : has.reason;
        },
        journal: (h) => {
          const t = now();
          entry = { id: offerId, role: 'buy', state: 'claiming', give: copyItems(h.offer.give), want: copyItems(h.offer.want), seller: h.offer.seller, by: uid, token, post: '', at: t, upd: t };
          takenAt = srvNow();
          return apply(save, L, { entry, take: h.offer.want });
        },
        write: (ref) => ref.update({ status: 'taken', buyer: uid, claimTok: token, takenAt }),
        mine: (o) => (o.status === 'taken' || o.status === 'done') && o.buyer === uid && o.claimTok === token,
      });
      if (r.outcome === 'won') {
        if (!apply(save, L, { entry: withState(entry, 'done'), give: entry.give })) {
          return failWith(REASONS.saveFailed, { pending: true }); // won; reconcile() hands the card over
        }
        void ackClaim(offerId, token); // not awaited: the card is already in the save
        return { ok: true, offer: r.offer, got: copyItems(entry.give), paid: copyItems(entry.want), status: status() };
      }
      if (r.outcome === 'denied') {
        apply(save, L, { entry: withState(entry, 'refunded'), give: entry.want });
        return failWith(reasonOf(r.code), { code: r.code });
      }
      if (r.outcome === 'busy') {
        // Someone else is mid-claim: watch the document briefly so the loser hears "이미 거래됐어요".
        const ref = docRef(offerId);
        const gap = Math.min(500, Math.max(10, Math.floor(timeoutMs / 4)));
        for (let i = 0; i < 4 && ref; i++) {
          await sleep(gap);
          const g = await readOffer(ref);
          if (!g.ok) break;
          if (!g.offer) return failWith(REASONS.notFound);
          if (g.offer.status !== 'open') return failWith(g.offer.status === 'cancelled' ? REASONS.notOpen : REASONS.taken);
        }
      }
      return failOutcome(r);
    });
  }

  /**
   * Best effort, after a buyer has settled its side of a claim that landed: ack = its claimTok on
   * the document. Only a hint for the seller's pruning (a document a buyer may still need is kept
   * longer); a field merge, so it never disturbs the seller's own writes; a lost ack costs nothing.
   * Never rejects (call() resolves), so callers may leave it running.
   */
  async function ackClaim(id, token) {
    const ref = docRef(id);
    if (ref) await call(() => ref.update({ ack: token }), { retry: false });
  }

  /** Withdraws my open offer; the escrow comes back exactly once (claimed on the document). */
  function cancelOffer(save, offerId) {
    return serial(async () => {
      const pre = precheck(save);
      if (pre) return pre;
      const L = ledgerOf(save);
      if (!isOfferId(offerId)) return failWith(REASONS.notFound);
      const r = await claimRefund(save, L, offerId, 'cancelled');
      if (r.outcome === 'won') return { ok: true, refunded: copyItems(r.items), offer: r.offer, status: status() };
      if (r.outcome === 'denied') return failWith(reasonOf(r.code), { code: r.code });
      if (r.outcome === 'refused' && solo) {
        const e = findEntry(L, 'sell', offerId);
        const got = e && e.state === 'open' && ownedHere(e) ? await bringBack(save, L, e) : null;
        if (got) return { ok: true, refunded: copyItems(e.give), offer: r.offer || null, status: status() };
      }
      return failOutcome(r);
    });
  }

  /**
   * solo: an offer of mine that should be open. When its document is gone, names another seller, is no offer any more
   * or was cancelled by somebody else, what I put in comes back into this save, once. A document that is no longer mine
   * leaves the market first where the store allows it, so nobody buys the card there as well.
   * Resolves the event; null = the document is as it should be, false = it cannot be decided now (busy, offline).
   */
  async function bringBack(save, L, e) {
    const h = await leaseRead(e.id);
    if (h.outcome !== 'held') return false;
    const o = h.offer;
    const foreign = h.exists && (o ? o.seller !== uid : !h.newer);
    let out = null;
    if (!h.exists || foreign || (o && o.status === 'cancelled' && finished(o))) {
      if (foreign) await call(() => h.ref.delete(), { retry: false });
      out = apply(save, L, { entry: withState(e, 'refunded'), give: e.give }) ? ev('refund', e, e.give, 'tampered') : false;
    }
    await release(h.ref, h.holder);
    return out;
  }

  /**
   * Cancels (reason 'cancelled' | 'expired') or finishes a cancelled offer whose refund was
   * never claimed (reason null), then refunds the escrow into this save once.
   */
  async function claimRefund(save, L, offerId, reason) {
    const token = newToken();
    let entry = null;
    let prev = null;
    let at = 0;
    const r = await leaseClaim(offerId, {
      check: (h) => {
        const o = h.offer;
        if (!h.exists || !o) return REASONS.notFound;
        if (o.seller !== uid) return REASONS.notMine;
        if (reason === null) return o.status === 'cancelled' && o.refundTok === null ? null : REASONS.notOpen;
        if (o.status !== 'open') return o.status === 'taken' || o.status === 'done' ? REASONS.taken : REASONS.notOpen;
        if (reason === 'expired' && srvNow() < o.expiresAt) return REASONS.notOpen;
        return null;
      },
      journal: (h) => {
        prev = cloneEntry(findEntry(L, 'sell', offerId));
        entry = { ...sellBase(prev, h.offer, 'cancelling'), token, upd: now() };
        at = srvNow();
        return apply(save, L, { entry });
      },
      write: (ref) => ref.update(reason === null ? { refundTok: token }
        : { status: 'cancelled', cancelledAt: at, reason, refundTok: token, buyer: null, claimTok: null, doneTok: null }),
      mine: (o) => o.status === 'cancelled' && o.refundTok === token,
    });
    if (r.outcome === 'won') {
      if (!apply(save, L, { entry: withState(entry, 'refunded'), give: entry.give })) return { outcome: 'aborted' };
      return { outcome: 'won', items: entry.give, offer: r.offer };
    }
    if (r.outcome === 'denied') {
      // never landed: back to where it was (no entry before -> none now)
      if (prev) apply(save, L, { entry: { ...prev, upd: now() } });
      else apply(save, L, { drop: entry });
    }
    return r;
  }

  /** The seller's own record wins over the shared document (what was really escrowed / asked);
   *  without one (save reset, another device) the document says what to pay or refund.
   *  Built in the ledger's entry form (normEntry's keys and order), in `state`. */
  function sellBase(prev, offer, state) {
    if (prev) return { ...cloneEntry(prev), state, by: uid };
    const t = now();
    return { id: offer.id, role: 'sell', state, give: copyItems(offer.give), want: copyItems(offer.want), seller: uid, by: uid, token: '', post: '', at: t, upd: t };
  }

  /** The seller's payment for a taken offer, claimed on the document once (any device). */
  async function settleTaken(save, L, offerId) {
    const token = newToken();
    let entry = null;
    let prev = null;
    let at = 0;
    const r = await leaseClaim(offerId, {
      check: (h) => {
        const o = h.offer;
        if (!h.exists || !o) return REASONS.notFound;
        if (o.seller !== uid) return REASONS.notMine;
        return o.status === 'taken' ? null : REASONS.notOpen;
      },
      journal: (h) => {
        prev = cloneEntry(findEntry(L, 'sell', offerId));
        entry = { ...sellBase(prev, h.offer, 'settling'), token, upd: now() };
        at = srvNow();
        return apply(save, L, { entry });
      },
      write: (ref) => ref.update({ status: 'done', doneAt: at, doneTok: token }),
      mine: (o) => o.status === 'done' && o.doneTok === token,
    });
    if (r.outcome === 'won') {
      if (!apply(save, L, { entry: withState(entry, 'done'), give: entry.want })) return { outcome: 'aborted' };
      return { outcome: 'won', items: entry.want, offer: r.offer };
    }
    if (r.outcome === 'denied') {
      if (prev) apply(save, L, { entry: { ...prev, upd: now() } });
      else apply(save, L, { drop: entry });
    }
    return r;
  }

  const ev = (type, entry, items, why = '') => ({
    type, offerId: entry.id, role: entry.role, items: items ? copyItems(items) : null,
    give: copyItems(entry.give), want: copyItems(entry.want), reason: why,
  });

  /**
   * Finishes every ledger step left in flight (crash, timeout, closed tab), each decided by
   * reading its document under a NEW lease. Returns the number still undecided.
   */
  async function reconcileEntries(save, L, events) {
    let pending = 0;
    const todo = L.entries.filter((e) => ['posting', 'claiming', 'cancelling', 'settling'].includes(e.state)).map(cloneEntry);
    for (let i = 0; i < todo.length; i++) {
      const e = todo[i];
      const cur = findEntry(L, e.role, e.id);
      if (!cur || cur.state !== e.state || cur.token !== e.token) continue; // changed meanwhile
      let h = await leaseRead(e.id);
      if (h.outcome === 'error' && h.code === 'invalid_argument' && now() - cur.upd > leaseMs + MARGIN_MS) {
        // No write access any more (so no lease): my own writes for this step went out under a
        // lease that is long over by my clock, so they have landed or never will. A read decides.
        const ref = docRef(e.id);
        const g = ref ? await readOffer(ref) : { ok: false };
        if (g.ok) h = { outcome: 'read', exists: g.exists, offer: g.offer };
      }
      if (h.outcome !== 'held' && h.outcome !== 'read') {
        pending += 1;
        if (h.outcome === 'error' && (h.code === 'timeout' || DEAD_CODES.has(h.code))) {
          pending += todo.length - i - 1; // offline or gone: the rest waits too
          break;
        }
        continue;
      }
      const o = h.offer;
      const who = ownerOf(cur); // the account that made this step (the save is shared by every account on this browser)
      let ok = true;
      if (cur.state === 'posting') {
        if (o && o.seller === who && o.postTok === cur.token) {
          ok = apply(save, L, { entry: withState(cur, 'open') });
        } else {
          // the creation never landed (and, under a new lease, never will): escrow back
          ok = apply(save, L, { entry: withState(cur, 'refunded'), give: cur.give });
          if (ok) events.push(ev('refund', cur, cur.give, 'failed'));
        }
      } else if (cur.state === 'claiming') {
        if (o && (o.status === 'taken' || o.status === 'done') && o.buyer === who && o.claimTok === cur.token) {
          ok = apply(save, L, { entry: withState(cur, 'done'), give: cur.give });
          if (ok) {
            events.push(ev('bought', cur, cur.give));
            if (h.outcome === 'held') void ackClaim(cur.id, cur.token);
          }
        } else {
          ok = apply(save, L, { entry: withState(cur, 'refunded'), give: cur.want });
          if (ok) events.push(ev('buyRefund', cur, cur.want, o && o.status !== 'open' ? 'taken' : 'failed'));
        }
      } else if (cur.state === 'cancelling') {
        if (o && o.status === 'cancelled' && o.refundTok === cur.token) {
          ok = apply(save, L, { entry: withState(cur, 'refunded'), give: cur.give });
          if (ok) events.push(ev('refund', cur, cur.give, o.reason || 'cancelled'));
        } else if (o && o.status !== 'cancelled') {
          ok = apply(save, L, { entry: withState(cur, 'open') }); // the cancel never landed; settle() goes on
        } else if (solo) {
          ok = apply(save, L, { entry: withState(cur, 'refunded'), give: cur.give }); // nobody else can have been refunded
          if (ok) events.push(ev('refund', cur, cur.give, 'cancelled'));
        } else {
          ok = apply(save, L, { entry: withState(cur, 'closed') }); // refunded by another device
          if (ok) events.push(ev('closed', cur, null, 'elsewhere'));
        }
      } else if (cur.state === 'settling') {
        if (o && o.status === 'done' && o.doneTok === cur.token) {
          ok = apply(save, L, { entry: withState(cur, 'done'), give: cur.want });
          if (ok) events.push(ev('sold', cur, cur.want));
        } else if (o && o.status === 'taken') {
          ok = apply(save, L, { entry: withState(cur, 'open') }); // the payment claim never landed: settle() again
        } else if (solo) {
          ok = apply(save, L, { entry: withState(cur, 'done'), give: cur.want }); // it was taken, and nobody else can have been paid
          if (ok) events.push(ev('sold', cur, cur.want));
        } else {
          ok = apply(save, L, { entry: withState(cur, 'closed') }); // paid to another device
          if (ok) events.push(ev('closed', cur, null, 'elsewhere'));
        }
      }
      if (!ok) pending += 1;
      if (h.outcome === 'held') await release(h.ref, h.holder); // decided without writing: let others in
    }
    return pending;
  }

  /** Resolves leftover 'posting' / 'claiming' / 'cancelling' / 'settling' ledger entries. */
  function reconcile(save) {
    return serial(async () => {
      const pre = precheck(save, { write: false });
      if (pre) return { ...pre, events: [], pending: countPending(save) };
      const events = [];
      const pending = await reconcileEntries(save, ledgerOf(save), events);
      return { ok: true, events, pending, status: status() };
    });
  }

  function countPending(save) {
    const L = ledgerOf(save);
    return L ? L.entries.filter((e) => ['posting', 'claiming', 'cancelling', 'settling'].includes(e.state)).length : 0;
  }

  const lastTime = (o) => Math.max(o.createdAt, o.takenAt, o.doneAt, o.cancelledAt);
  const finished = (o) => (o.status === 'done' && o.doneTok !== null) || (o.status === 'cancelled' && o.refundTok !== null);

  /**
   * The seller's side, run whenever online: reconcile, then for each of my documents: taken ->
   * paid once; open but expired -> cancelled 'expired' + refunded once; cancelled with no refund
   * claimed -> refunded once; finished elsewhere -> my ledger entry closed (solo: paid or given
   * back, ONE DEVICE above). Finished documents older than PRUNE_MS are deleted.
   */
  function settle(save) {
    return serial(async () => {
      const pre = precheck(save);
      if (pre) return { ...pre, events: [], pending: countPending(save) };
      const L = ledgerOf(save);
      const events = [];
      let pending = await reconcileEntries(save, L, events);
      const mine = await queryMine();
      if (!mine.ok) return failWith(reasonOf(mine.code), { events, pending, code: mine.code });
      for (const o of mine.offers) {
        const e = findEntry(L, 'sell', o.id);
        if (o.status === 'taken') {
          const r = await settleTaken(save, L, o.id);
          if (r.outcome === 'won') events.push(ev('sold', findEntry(L, 'sell', o.id) || o, r.items));
          else if (r.outcome !== 'refused') pending += 1;
        } else if ((o.status === 'open' && srvNow() >= o.expiresAt) || (o.status === 'cancelled' && o.refundTok === null)) {
          const r = await claimRefund(save, L, o.id, o.status === 'open' ? 'expired' : null);
          if (r.outcome === 'won') events.push(ev('refund', findEntry(L, 'sell', o.id) || o, r.items, o.status === 'open' ? 'expired' : (o.reason || 'cancelled')));
          else if (r.outcome !== 'refused') pending += 1;
        } else if (e && e.state === 'open' && finished(o) && solo) {
          const sold = o.status === 'done';
          const back = sold ? e.want : e.give;
          if (apply(save, L, { entry: withState(e, sold ? 'done' : 'refunded'), give: back })) events.push(ev(sold ? 'sold' : 'refund', e, back, sold ? '' : 'tampered'));
          else pending += 1;
        } else if (e && e.state === 'open' && finished(o)) {
          if (apply(save, L, { entry: withState(e, 'closed') })) events.push(ev('closed', e, null, 'elsewhere'));
          else pending += 1;
        }
        // The document is the only proof of how a step on it ended. Never delete it while this
        // save still has a step on it to decide or escrow to settle. After PRUNE_MS, delete only
        // a document this save both posted and finished (both tokens are mine) and, if it was
        // sold, whose buyer has acknowledged settling its side: any other device of mine that
        // posted or finished it, or a buyer whose claim is still undecided, would read the missing
        // document as "never happened" - so those wait LEDGER_KEEP_MS.
        const left = findEntry(L, 'sell', o.id);
        const madeHere = !!left && !!left.token && !!left.post && left.post === o.postTok
          && (left.token === o.doneTok || left.token === o.refundTok);
        const buyerDone = o.status !== 'done' || o.ack !== null;
        if (finished(o) && !isActiveEntry(left) && lastTime(o) + (madeHere && buyerDone ? PRUNE_MS : LEDGER_KEEP_MS) <= srvNow()) {
          const ref = docRef(o.id);
          if (ref) await call(() => ref.delete(), { retry: false });
        }
      }
      // An open escrow whose document is gone (pruned by another device after it finished there).
      if (mine.complete) {
        const ids = new Set(mine.offers.map((o) => o.id));
        for (const e of L.entries.filter((x) => x.role === 'sell' && ownedHere(x) && x.state === 'open' && !ids.has(x.id))) {
          if (solo) {
            const got = await bringBack(save, L, e);
            if (got) events.push(got); else if (got === false) pending += 1;
            continue;
          }
          const g = await readOffer(docRef(e.id));
          if (g.ok && !g.exists && apply(save, L, { entry: withState(e, 'closed') })) events.push(ev('closed', e, null, 'gone'));
        }
      }
      return { ok: true, events, pending, status: status() };
    });
  }

  // ---- reading the market ---------------------------------------------------------------

  const newestFirst = (a, b) => (b.createdAt - a.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  function offersOf(qs, cardCheck = cardOk) {
    const out = [];
    let docs;
    try { docs = get(qs, 'docs'); } catch { docs = null; }
    if (!Array.isArray(docs)) return out;
    for (const d of docs) {
      const s = offerOfSnap(d, cardCheck);
      if (s.offer) out.push(s.offer);
    }
    return out;
  }
  const openOf = (offers) => offers.filter((o) => o.status === 'open' && o.expiresAt > srvNow()).sort(newestFirst).slice(0, LIST_LIMIT);

  async function queryMine() {
    let q;
    try { q = db.collection(MARKET).where('seller', '==', uid).limit(LIST_LIMIT); } catch { return { ok: false, code: 'invalid_argument' }; }
    const r = await call(() => q.get());
    if (!r.ok) return { ok: false, code: r.code };
    const offers = offersOf(r.value, isCardId).filter((o) => o.seller === uid).sort(newestFirst); // settle pays any card
    let size = 0;
    try { size = Array.isArray(get(r.value, 'docs')) ? get(r.value, 'docs').length : 0; } catch { size = 0; }
    return { ok: true, offers, complete: size < LIST_LIMIT };
  }

  /** Open, unexpired, valid offers, newest first (at most LIST_LIMIT). */
  async function listOpen() {
    if (!db || dead) return failWith(REASONS.unavailable, { offers: [] });
    let q;
    try { q = db.collection(MARKET).where('status', '==', 'open').orderBy('createdAt', 'desc').limit(LIST_LIMIT); } catch { return failWith(REASONS.unavailable, { offers: [] }); }
    const r = await call(() => q.get());
    if (!r.ok) return failWith(reasonOf(r.code), { offers: [], code: r.code });
    const fromCache = provenance(r.value) === 'cache'; // shown, but it may be out of date
    if (fromCache) note('timeout');
    return { ok: true, offers: openOf(offersOf(r.value)), fromCache, status: status() };
  }

  /** My offers in every state, newest first. */
  async function listMine() {
    if (!db || dead) return failWith(REASONS.unavailable, { offers: [] });
    if (!uid) return failWith(REASONS.noUser, { offers: [] });
    const r = await queryMine();
    if (!r.ok) return failWith(reasonOf(r.code), { offers: [], code: r.code });
    return { ok: true, offers: r.offers, status: status() };
  }

  /**
   * One subscription on the market. onChange({ open, mine, fromCache, stale?, error? }) on every
   * delivery; stale when nothing definitive came within timeoutMs; error (a reason) when the
   * subscription died (the last lists are kept). Returns unsubscribe (idempotent).
   */
  function watch(onChange) {
    let stopped = false;
    let unsub = null;
    let last = { open: [], mine: [] };
    let answered = false;
    const emit = (extra) => {
      if (stopped || typeof onChange !== 'function') return;
      try { onChange({ open: last.open, mine: last.mine, ...extra }); } catch { /* the page's problem */ }
    };
    const timer = setTimeout(() => {
      if (!answered && !stopped) { net = 'offline'; emit({ fromCache: true, stale: true }); }
    }, timeoutMs);
    const stop = () => {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      try { if (typeof unsub === 'function') unsub(); } catch { /* ignore */ }
    };
    if (!db || dead) {
      clearTimeout(timer);
      Promise.resolve().then(() => emit({ fromCache: true, error: REASONS.unavailable }));
      return stop;
    }
    try {
      const q = db.collection(MARKET).orderBy('createdAt', 'desc').limit(WATCH_LIMIT);
      unsub = q.onSnapshot((qs) => {
        if (stopped) return;
        let fromCache = false;
        try { fromCache = get(get(qs, 'metadata'), 'fromCache') === true; } catch { fromCache = false; }
        if (!fromCache) { answered = true; clearTimeout(timer); note('ok'); }
        const offers = offersOf(qs);
        last = { open: openOf(offers), mine: offers.filter((o) => o.seller === uid).sort(newestFirst) };
        emit({ fromCache });
      }, (err) => {
        const code = codeOf(err);
        note(code === 'invalid_argument' ? 'unavailable' : code);
        clearTimeout(timer);
        emit({ fromCache: true, error: reasonOf(code) });
      });
    } catch {
      clearTimeout(timer);
      Promise.resolve().then(() => emit({ fromCache: true, error: REASONS.unavailable }));
    }
    return stop;
  }

  /** What this save holds in escrow right now: [{ offerId, role, state, items, mine }]
   *  (mine: false = put there by another account that signed in on this browser). */
  function escrow(save) {
    const L = ledgerOf(save);
    if (!L) return [];
    return L.entries.filter((e) => escrowOf(e)).map((e) => ({ offerId: e.id, role: e.role, state: e.state, items: copyItems(escrowOf(e)), mine: ownedHere(e) }));
  }

  return Object.freeze({
    postOffer, acceptOffer, cancelOffer, settle, reconcile,
    listOpen, listMine, watch, status, escrow,
    pendingCount: countPending,
    uid, leaseMs, timeoutMs,
  });
}
