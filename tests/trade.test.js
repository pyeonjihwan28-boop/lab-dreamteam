// node tests/trade.test.js - the 거래소 protocol (game/trade-net.js) over tests/fake-db.js.
// Covers every acceptance criterion of docs/02-systems/card-trading.md with simulated players
// whose saves are plain { coins, cards: {id: n}, bestXI: [ids], enh: {id: stars}, trade: ledger }.
// Items may carry 강화 stars (enh) that travel with the card; the stand-in bank below follows the
// user's rules for them, and the starred scenarios run through every crash and fault test too.
// The second half ("ADVERSARIAL TESTS") attacks it: the fake db's own fidelity, reads that prove
// nothing (latency compensation, caches), leases running out mid-operation at production time
// limits, stale answers, cancel-vs-accept races, every crash point and every "died while waiting"
// point, clock skew and clocks set back, duplicate ids, hostile documents, viewers with no id,
// two accounts on one browser, pruning, and a seeded chaos run (TRADE_CHAOS=n seeds, default 40).
// Every scenario ends with everyone back online and checks that every card and coin still exists
// exactly once (all saves + what open offers hold).
import assert from 'node:assert/strict';
import './coin-legacy.js'; // before the game's modules: this file's amounts of coins are the first ones (COIN_SCALE 1)
import * as T from '../game/trade-net.js';
import { createFakeDb } from './fake-db.js';

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (e) {
    console.error(`FAIL ${name}`);
    console.error(e);
    process.exitCode = 1;
    throw e;
  }
}

const clone = (x) => JSON.parse(JSON.stringify(x));
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// The test bank: the save-side moves logic.js will provide (도감 copies + coins, 베스트 VII guard) and
// the 강화 stars that travel with a card (the user's decisions of 2026-12-18: "이것도 거래에 보이게 즉(강화
// 등급도 보이게)", "별도 함께 넘어감"). save.enh = { [card]: 1..5 } (absent = ★0); items may carry enh:
// - enh = L > 0 ("강화째 팔기 ★L 함께"): the card goes WITH its stars. The save must hold it at exactly ★L
//   (a stale listing is refused); one copy leaves and the card's level goes to 0. Its last copy may go.
// - no enh ("사본만 팔기"): a plain copy; the stars stay - so the last copy of a starred card may not go.
// - give: one more copy, and the level becomes the higher of the save's and L ("받으면 ★3이 돼요" /
//   "내 ★4가 더 높아서 그대로예요").
// - the last copy of a 베스트 VII card never goes, stars or not.
// take / give return an exact undo (the "higher level" give has no exact inverse move); inverseBank is
// the same bank without one, so the protocol undoes with the inverse move.
// ---------------------------------------------------------------------------

/** The card's stars in a save (0 = none). */
const lvl = (save, c) => (save && save.enh && save.enh[c]) || 0;
function setLvl(save, c, n) {
  if (n > 0) {
    if (!save.enh) save.enh = {};
    save.enh[c] = n;
  } else if (save.enh) delete save.enh[c];
}
/** What a move touches, to put it back exactly (nothing else changes the save inside one step). */
function mark(save, it) {
  return { coins: save.coins, n: it.card ? save.cards[it.card] : undefined, lv: it.card ? lvl(save, it.card) : 0, hadEnh: 'enh' in save };
}
function restore(save, it, m) {
  save.coins = m.coins;
  if (!it.card) return;
  if (m.n === undefined) delete save.cards[it.card];
  else save.cards[it.card] = m.n;
  setLvl(save, it.card, m.lv);
  if (!m.hadEnh && save.enh && !Object.keys(save.enh).length) delete save.enh;
}
const bank = {
  has(save, it) {
    if (it.coins > save.coins) return { ok: false, reason: '코인이 부족해요' };
    if (it.card) {
      const n = save.cards[it.card] || 0;
      const L = it.enh || 0;
      if (n < 1) return { ok: false, reason: '카드가 없어요' };
      if (L > 0 && lvl(save, it.card) !== L) return { ok: false, reason: '강화 단계가 바뀌었어요' };
      if (n === 1 && save.bestXI.includes(it.card)) return { ok: false, reason: '베스트 VII 카드의 마지막 한 장은 줄 수 없어요' };
      if (n === 1 && L === 0 && lvl(save, it.card) > 0) return { ok: false, reason: '강화한 카드의 마지막 한 장은 별과 함께만 줄 수 있어요' };
    }
    return { ok: true };
  },
  take(save, it) {
    const h = bank.has(save, it);
    if (!h.ok) throw new Error(`bank.take refused: ${h.reason}`);
    const m = mark(save, it);
    save.coins -= it.coins;
    if (it.card) {
      save.cards[it.card] -= 1;
      if (!save.cards[it.card]) delete save.cards[it.card];
      if (it.enh) setLvl(save, it.card, 0); // the stars leave with the card (escrow)
    }
    return () => restore(save, it, m);
  },
  give(save, it) {
    const m = mark(save, it);
    save.coins += it.coins;
    if (it.card) {
      save.cards[it.card] = (save.cards[it.card] || 0) + 1;
      if (it.enh) setLvl(save, it.card, Math.max(lvl(save, it.card), it.enh)); // the higher one
    }
    return () => restore(save, it, m);
  },
};
/** The same rules without undo functions: the protocol undoes a move with the inverse move. */
const inverseBank = {
  has: (save, it) => bank.has(save, it),
  take: (save, it) => { bank.take(save, it); },
  give: (save, it) => { bank.give(save, it); },
};

// ---------------------------------------------------------------------------
// Worlds and players. A player is one device: its own save, its own trade net. commit() copies
// the save to `persisted` (localStorage); crashAt makes the n-th commit throw, either before or
// after writing (the process dies there: every later commit fails too). restart() boots the
// device again from what was persisted.
// ---------------------------------------------------------------------------

const A = 'KH01-0';   // alice's card
const B = 'SY02-1';   // bob's / carol's card
const X = 'KHB-3';    // alice's 베스트 VII card (one copy)
let seedN = 1;

function world() {
  const fake = createFakeDb();
  const w = { fake, players: [] };
  w.add = (uid, opts = {}) => makePlayer(w, uid, opts);
  return w;
}

/** A db whose every call goes silent once `p.killed` (a dead process sends nothing more). */
function killable(db, p) {
  const NEVER = () => new Promise(() => {});
  const VERBS = new Set(['get', 'set', 'update', 'delete', 'acquire']);
  const wrap = (x) => {
    const out = {};
    for (const k of Object.keys(x)) {
      const v = x[k];
      if (typeof v !== 'function') { out[k] = v; continue; }
      out[k] = (...args) => {
        if (p.killed && VERBS.has(k)) return NEVER();
        if (p.killed && k === 'onSnapshot') return () => {};
        const r = v.apply(x, args);
        return r && typeof r === 'object' && typeof r.then !== 'function' ? wrap(r) : r;
      };
    }
    return Object.freeze(out);
  };
  return wrap(db);
}

function makePlayer(w, uid, opts = {}) {
  const {
    coins = 10000, cards = {}, enh = {}, bestXI = [], tab = 'a', level = 'interact', save = null, canWrite, bank: bk = bank, isCard,
    latency = false, skew = 0, timeoutMs = 40, rng = null, onCommit = null, acquire = 'refuse',
  } = opts;
  const p = {
    uid, tab, level, opts,
    save: save || { coins, cards: { ...cards }, bestXI: bestXI.slice(), enh: { ...enh }, trade: T.emptyLedger() },
    crashAt: null, commits: 0, dead: false, failCommits: 0, failAt: 0, killed: false,
  };
  p.persisted = clone(p.save);
  p.commit = () => {
    p.commits += 1;
    if (p.dead) throw new Error('process is dead');
    if (onCommit) onCommit(p);
    if (p.failCommits > 0) { p.failCommits -= 1; throw new Error('storage full'); } // the app keeps running
    if (p.failAt && p.commits === p.failAt) { p.failAt = 0; throw new Error('storage full'); } // that one commit only
    if (p.crashAt && p.commits === p.crashAt.n) {
      if (p.crashAt.mode === 'after') p.persisted = clone(p.save);
      p.dead = true;
      throw new Error('simulated crash');
    }
    p.persisted = clone(p.save);
  };
  const wall = typeof skew === 'function' ? skew : () => skew; // this device's clock error
  p.net = T.createTradeNet({
    db: killable(w.fake.forViewer(uid, { level, latency, acquire }), p), uid,
    now: () => w.fake.clock.now() + wall(), mono: w.fake.clock.now, bank: bk, isCard,
    ledger: (s) => s.trade, commit: () => p.commit(), timeoutMs, tabId: tab,
    rng: rng || mulberry32((seedN += 1)), canWrite,
    // waiting moves the fake clock (the db's lease clock) instead of real time
    sleep: async (ms) => { w.fake.clock.advance(ms); await new Promise((r) => setImmediate(r)); },
  });
  p.crash = (n, mode) => { p.crashAt = { n: p.commits + n, mode }; };
  p.restart = () => {
    p.dead = true;
    p.killed = true; // the old process is gone: whatever it still awaited never reaches the store
    const s = clone(p.persisted);
    s.trade = T.normalizeLedger(s.trade); // what logic.migrate does on load
    const q = makePlayer(w, uid, { ...opts, save: s });
    w.players.splice(w.players.indexOf(q), 1);
    w.players[w.players.indexOf(p)] = q;
    return q;
  };
  w.players.push(p);
  return p;
}

const openDocs = (w) => w.fake.paths('market/').map((p) => T.validOffer(p.split('/')[1], w.fake.peek(p))).filter((o) => o && o.status === 'open');
const docOf = (w, id) => T.validOffer(id, w.fake.peek(`market/${id}`));
/** The ledger as the protocol keeps it in memory is already normalizeLedger's form, byte for byte
 *  (key order included): a save holding it survives logic.migrate unchanged. */
const canonical = (L) => JSON.stringify(T.normalizeLedger(clone(L))) === JSON.stringify(L);

/**
 * Everything that exists: every save + what open offers hold (coins, copies and 강화 stars). Only
 * meaningful when quiet. Stars are summed per card: a listing's stars exist exactly once (in the
 * seller's save, in escrow, or in the buyer's save), so the sum never changes as long as no save
 * receives stars on a card it already has stars on (then the higher level wins and they merge -
 * the tests that need that check it on their own). Stars counted twice would show here.
 */
function inventory(w) {
  const inv = { coins: 0, cards: {}, stars: {} };
  const add = (it) => {
    inv.coins += it.coins;
    if (it.card) inv.cards[it.card] = (inv.cards[it.card] || 0) + 1;
    if (it.enh) inv.stars[it.card] = (inv.stars[it.card] || 0) + it.enh;
  };
  for (const p of w.players) {
    inv.coins += p.save.coins;
    for (const [c, n] of Object.entries(p.save.cards)) inv.cards[c] = (inv.cards[c] || 0) + n;
    for (const [c, n] of Object.entries(p.save.enh || {})) inv.stars[c] = (inv.stars[c] || 0) + n;
  }
  for (const o of openDocs(w)) add(o.give);
  for (const k of Object.keys(inv.cards)) if (!inv.cards[k]) delete inv.cards[k];
  for (const k of Object.keys(inv.stars)) if (!inv.stars[k]) delete inv.stars[k];
  return inv;
}

/** Everyone comes back online after the leases ran out: reconcile + settle until nothing is left. */
async function quiesce(w) {
  w.fake.clearFaults();
  w.fake.releaseDelayed();
  w.fake.dropPending(); // writes a page never heard back about are given up (or the page reloaded)
  w.fake.clock.advance(T.LEASE_MS + 5000);
  for (let round = 0; round < 3; round++) {
    for (const p of [...w.players]) {
      const q = p.dead ? p.restart() : p;
      await q.net.reconcile(q.save);
      await q.net.settle(q.save);
    }
  }
  for (const p of w.players) {
    assert.equal(p.net.pendingCount(p.save), 0, `${p.uid}/${p.tab} still has steps in flight`);
    assert.ok(canonical(p.save.trade), `${p.uid}/${p.tab}: the ledger is in normalizeLedger's form`);
    // every escrow in a ledger is backed by an open offer of that seller, and the other way round
    const held = p.save.trade.entries.filter((e) => T.escrowOf(e));
    for (const e of held) {
      const o = docOf(w, e.id);
      assert.ok(o && o.status === 'open' && o.seller === p.uid, `escrow ${e.id} of ${p.uid} without an open offer`);
      assert.deepEqual(T.escrowOf(e), o.give, `escrow ${e.id} of ${p.uid} holds what the offer lists (stars included)`);
    }
  }
  for (const o of openDocs(w)) {
    const owners = w.players.filter((p) => p.uid === o.seller && p.save.trade.entries.some((e) => e.id === o.id && e.state === 'open'));
    assert.ok(owners.length >= 1, `open offer ${o.id} without an escrow entry`);
  }
}

// ---------------------------------------------------------------------------
// Shapes: offers, ledgers
// ---------------------------------------------------------------------------

const goodDoc = (over = {}) => ({
  v: 1, seller: 'alice', sellerName: '앨리스', give: { card: A, coins: 0 }, want: { card: B, coins: 5000 },
  status: 'open', buyer: null, createdAt: 1_800_000_000_000, expiresAt: 1_800_000_000_000 + T.OFFER_TTL_MS,
  takenAt: 0, doneAt: 0, cancelledAt: 0, reason: '', postTok: 'a.tok.1.abcdefgh', claimTok: null, doneTok: null, refundTok: null,
  ...over,
});
const OID = 'o-abc123-defghijk12';

await test('validOffer: accepts a well-formed offer and rejects broken shared data', () => {
  const o = T.validOffer(OID, goodDoc());
  assert.ok(o && Object.isFrozen(o) && Object.isFrozen(o.give));
  assert.deepEqual([o.give, o.want, o.status, o.seller], [{ card: A, coins: 0 }, { card: B, coins: 5000 }, 'open', 'alice']);
  const bad = [
    null, [], 'x', { ...goodDoc(), v: 3 }, { ...goodDoc(), v: '1' }, { ...goodDoc(), v: 0 }, goodDoc({ seller: '' }), goodDoc({ seller: 'a b' }), goodDoc({ give: null }),
    goodDoc({ give: { card: null, coins: 0 } }), goodDoc({ give: { card: null, coins: 5 }, want: { card: null, coins: 9 } }),
    goodDoc({ want: { card: B, coins: 100000 } }), goodDoc({ want: { card: B, coins: 1.5 } }), goodDoc({ want: { card: B, coins: -1 } }),
    goodDoc({ want: { card: B, coins: '5' } }), goodDoc({ give: { card: '<img>', coins: 0 } }), goodDoc({ want: { card: A, coins: 0 } }),
    goodDoc({ status: 'weird' }), goodDoc({ createdAt: 'yesterday' }), goodDoc({ expiresAt: 1 }),
    goodDoc({ expiresAt: 1_800_000_000_000 + 30 * T.OFFER_TTL_MS }), goodDoc({ buyer: 'bob' }),
    goodDoc({ status: 'taken', buyer: null, claimTok: 'b.tok.1.abcdefgh' }), goodDoc({ status: 'taken', buyer: 'alice', claimTok: 'b.tok.1.abcdefgh' }),
    goodDoc({ status: 'done', buyer: 'bob', claimTok: 'b.tok.1.abcdefgh' }), goodDoc({ claimTok: 'x' }), goodDoc({ reason: 'because' }),
    goodDoc({ takenAt: -5 }),
  ];
  for (const raw of bad) assert.equal(T.validOffer(OID, raw), null, JSON.stringify(raw));
  assert.equal(T.validOffer('../x', goodDoc()), null);
  assert.equal(T.validOffer('o-x', goodDoc()), null);
  const hostile = { get v() { throw new Error('boom'); } };
  assert.equal(T.validOffer(OID, hostile), null);
  assert.ok(T.validOffer(OID, goodDoc({ status: 'taken', buyer: 'bob', claimTok: 'b.tok.1.abcdefgh', takenAt: 5 })));
  assert.ok(T.validOffer(OID, goodDoc({ status: 'cancelled', reason: 'expired', refundTok: 'a.tok.2.abcdefgh' })));
  assert.equal(T.validOffer(OID, goodDoc({ v: 2 })).v, 2, 'v: 2 (items that may carry stars) is read too');
  assert.equal(o.v, 1);
  // documents hold ids only: an older document's display name is read past and never passed on
  const named = T.validOffer(OID, goodDoc({ sellerName: 'x'.repeat(99) }));
  assert.ok(named, 'an older document with a sellerName is still a valid offer');
  assert.equal('sellerName' in named, false, 'the name is never passed on (names are resolved at render from ids)');
  assert.deepEqual(named, T.validOffer(OID, (({ sellerName, ...rest }) => rest)(goodDoc())));
});

await test('normalizeLedger: strict, idempotent, keeps every entry that holds escrow', () => {
  assert.deepEqual(T.emptyLedger(), { v: 1, entries: [] });
  for (const raw of [undefined, null, 5, 'x', [], { entries: 'x' }, { entries: [null, 1, {}] }]) assert.deepEqual(T.normalizeLedger(raw), T.emptyLedger());
  const e = (id, role, state, at, extra = {}) => ({ id, role, state, give: { card: A, coins: 0 }, want: { card: B, coins: 10 }, seller: 'alice', token: 'a.tok.1.abcdefgh', at, upd: at, ...extra });
  const raw = { v: 7, entries: [
    e('o-aaaa-bbbbbbbbbb', 'sell', 'open', 30),
    e('o-aaaa-bbbbbbbbbb', 'sell', 'done', 40),                // duplicate key: the active one wins
    e('o-cccc-dddddddddd', 'buy', 'claiming', 10),
    e('o-cccc-dddddddddd', 'buy', 'claiming', 5, { token: '' }), // in flight without a token: dropped
    e('o-eeee-ffffffffff', 'buy', 'open', 1),                  // not a buy state
    e('o-gggg-hhhhhhhhhh', 'sell', 'posting', 20, { give: { card: A, coins: 1e9 } }),
    e('bad id', 'sell', 'open', 1),
    { ...e('o-iiii-jjjjjjjjjj', 'sell', 'refunded', 2), extra: 'dropped', seller: 'not ok!' },
  ] };
  const n = T.normalizeLedger(raw);
  assert.deepEqual(n.entries.map((x) => `${x.role}:${x.id}:${x.state}`), [
    'sell:o-iiii-jjjjjjjjjj:refunded', 'buy:o-cccc-dddddddddd:claiming', 'sell:o-aaaa-bbbbbbbbbb:open',
  ]);
  assert.equal(n.entries[0].seller, '');
  assert.equal('extra' in n.entries[0], false);
  assert.deepEqual(T.normalizeLedger(n), n);
  assert.deepEqual(T.normalizeLedger(clone(n)), n);
  // over LEDGER_MAX: the oldest finished entries go, active ones stay
  const many = { entries: [] };
  for (let i = 0; i < T.LEDGER_MAX + 30; i++) many.entries.push(e(`o-k${String(i).padStart(4, '0')}-zzzzzzzzzz`, 'sell', i % 10 === 0 ? 'open' : 'done', i));
  const m = T.normalizeLedger(many);
  assert.equal(m.entries.length, T.LEDGER_MAX);
  assert.equal(m.entries.filter((x) => x.state === 'open').length, Math.ceil((T.LEDGER_MAX + 30) / 10));
  assert.deepEqual(T.normalizeLedger(m), m);
});

// ---------------------------------------------------------------------------
// Posting, cancelling, refunds
// ---------------------------------------------------------------------------

await test('post: the card and coins leave at once into escrow; cancel gives exactly them back once', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 3000, cards: { [A]: 2 } });
  const before = clone(alice.save);
  const r = await alice.net.postOffer(alice.save, { card: A, coins: 1000 }, { card: B, coins: 5000 });
  assert.equal(r.ok, true, r.reason);
  assert.equal(alice.net.status(), 'online');
  assert.deepEqual([alice.save.coins, alice.save.cards[A]], [2000, 1]);
  assert.deepEqual(alice.persisted.coins, 2000, 'escrow committed');
  const doc = docOf(w, r.offer.id);
  assert.deepEqual([doc.status, doc.seller, doc.give, doc.want], ['open', 'alice', { card: A, coins: 1000 }, { card: B, coins: 5000 }]);
  assert.equal(doc.expiresAt - doc.createdAt, T.OFFER_TTL_MS);
  assert.deepEqual(alice.net.escrow(alice.save), [{ offerId: r.offer.id, role: 'sell', state: 'open', items: { card: A, coins: 1000 }, mine: true }]);
  const listed = await alice.net.listOpen();
  assert.deepEqual(listed.offers.map((o) => o.id), [r.offer.id]);
  const mine = await alice.net.listMine();
  assert.deepEqual(mine.offers.map((o) => o.id), [r.offer.id]);

  const [c1, c2] = await Promise.all([alice.net.cancelOffer(alice.save, r.offer.id), alice.net.cancelOffer(alice.save, r.offer.id)]);
  assert.equal(c1.ok, true, c1.reason);
  assert.deepEqual(c1.refunded, { card: A, coins: 1000 });
  assert.equal(c2.ok, false);
  assert.equal(c2.reason, T.REASONS.notOpen);
  assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards }, { coins: before.coins, cards: before.cards });
  assert.equal(docOf(w, r.offer.id).status, 'cancelled');
  const s = await alice.net.settle(alice.save);
  assert.equal(s.ok, true);
  assert.deepEqual(s.events, []);
  assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards }, { coins: before.coins, cards: before.cards });
  assert.deepEqual((await alice.net.listOpen()).offers, []);
});

await test('post: a sale outside the card\'s price range is refused before anything leaves (opts.priceRange)', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 0, cards: { [A]: 2 }, enh: { [A]: 2 } });
  const seen = [];
  const net = T.createTradeNet({
    db: w.fake.forViewer('alice', { level: 'interact', latency: false, acquire: 'refuse' }), uid: 'alice',
    now: w.fake.clock.now, mono: w.fake.clock.now, bank, ledger: (s) => s.trade, commit: () => alice.commit(), timeoutMs: 40,
    priceRange: (card, enh) => { seen.push([card, enh]); return { min: 500, max: 2000 }; },
  });
  const before = clone(alice.save);
  for (const coins of [499, 2001]) {
    const r = await net.postOffer(alice.save, { card: A, coins: 0 }, { card: null, coins });
    assert.deepEqual([r.ok, r.reason], [false, T.REASONS.priceRange]);
  }
  assert.deepEqual(alice.save, before, 'nothing left the save');
  assert.deepEqual(seen, [[A, 0], [A, 0]]);
  const ok = await net.postOffer(alice.save, { card: A, coins: 0, enh: 2 }, { card: null, coins: 2000 });
  assert.equal(ok.ok, true, ok.reason);
  assert.deepEqual(seen[seen.length - 1], [A, 2], 'the range is asked for the stars the card goes with');
  assert.equal(docOf(w, ok.offer.id).want.coins, 2000);
});

await test('post: validation (cards, coins, sides, 5 open offers, funds) and the 베스트 VII last copy', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 3000, cards: { [A]: 9, [X]: 1 }, bestXI: [X] });
  const before = clone(alice.save);
  const cases = [
    [{ card: null, coins: 10 }, { card: null, coins: 20 }, T.REASONS.needCard],
    [{ card: A, coins: 0 }, { card: null, coins: 0 }, T.REASONS.emptySide],
    [{ card: null, coins: 0 }, { card: B, coins: 0 }, T.REASONS.emptySide],
    [{ card: A, coins: 0 }, { card: A, coins: 50 }, T.REASONS.sameCard],
    [{ card: A, coins: 0 }, { card: B, coins: 100000 }, T.REASONS.badCoins],
    [{ card: A, coins: 1.5 }, { card: B, coins: 0 }, T.REASONS.badCoins],
    [{ card: A, coins: -1 }, { card: B, coins: 0 }, T.REASONS.badCoins],
    [{ card: A, coins: '5' }, { card: B, coins: 0 }, T.REASONS.badCoins],
    [{ card: 'no such/card', coins: 0 }, { card: B, coins: 0 }, T.REASONS.badCard],
    [null, { card: B, coins: 0 }, T.REASONS.emptySide],
    [{ card: A, coins: 5000 }, { card: B, coins: 0 }, '코인이 부족해요'],
    [{ card: B, coins: 0 }, { card: A, coins: 0 }, '카드가 없어요'],
    [{ card: X, coins: 0 }, { card: B, coins: 0 }, '베스트 VII 카드의 마지막 한 장은 줄 수 없어요'],
  ];
  for (const [give, want, reason] of cases) {
    const r = await alice.net.postOffer(alice.save, give, want);
    assert.equal(r.ok, false, JSON.stringify([give, want]));
    assert.equal(r.reason, reason, JSON.stringify([give, want]));
    assert.deepEqual(alice.save, before);
  }
  assert.equal(w.fake.paths('market/').length, 0);
  // coin caps are inclusive; a second copy of a 베스트 VII card may go
  alice.save.cards[X] = 2;
  assert.equal((await alice.net.postOffer(alice.save, { card: X, coins: 0 }, { card: B, coins: T.COIN_CAP })).ok, true);
  for (let i = 0; i < T.MAX_OPEN - 1; i++) {
    const r = await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: B, coins: i });
    assert.equal(r.ok, true, r.reason);
  }
  const sixth = await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: B, coins: 99 });
  assert.deepEqual([sixth.ok, sixth.reason], [false, T.REASONS.maxOpen]);
  assert.equal(openDocs(w).length, T.MAX_OPEN);
  assert.equal(alice.save.cards[X], 1);
  // with room again, the last copy left of the 베스트 VII card is still protected
  const id = openDocs(w).find((o) => o.give.card === A).id;
  assert.equal((await alice.net.cancelOffer(alice.save, id)).ok, true);
  const snap = clone(alice.save);
  const again = await alice.net.postOffer(alice.save, { card: X, coins: 0 }, { card: B, coins: 1 });
  assert.deepEqual([again.ok, again.reason], [false, '베스트 VII 카드의 마지막 한 장은 줄 수 없어요']);
  assert.deepEqual(alice.save, snap);
});

// ---------------------------------------------------------------------------
// Accepting and settling
// ---------------------------------------------------------------------------

/** alice offers A ⇄ B + 5,000 coins (the user's example "A카드 = B카드 +5000코인"). */
async function aliceOffers(w, alice, give = { card: A, coins: 0 }, want = { card: B, coins: 5000 }) {
  const r = await alice.net.postOffer(alice.save, give, want);
  assert.equal(r.ok, true, r.reason);
  return r.offer.id;
}

await test('accept: the buyer gets the card at once; the seller gets paid exactly once when online', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 2 } });
  const bob = w.add('bob', { coins: 20000, cards: { [B]: 1 } });
  const total = inventory(w);
  const id = await aliceOffers(w, alice);
  const r = await bob.net.acceptOffer(bob.save, id);
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual([r.got, r.paid], [{ card: A, coins: 0 }, { card: B, coins: 5000 }]);
  assert.deepEqual({ coins: bob.save.coins, cards: bob.save.cards }, { coins: 15000, cards: { [A]: 1 } });
  assert.deepEqual(bob.persisted.cards, { [A]: 1 }, 'committed at once');
  assert.deepEqual(bob.save.trade.entries.map((e) => [e.role, e.state]), [['buy', 'done']]);
  let doc = docOf(w, id);
  assert.deepEqual([doc.status, doc.buyer], ['taken', 'bob']);
  assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards }, { coins: 1000, cards: { [A]: 1 } }, 'seller not paid yet');
  assert.deepEqual((await bob.net.listOpen()).offers, [], 'a taken offer is not listed');

  const s1 = await alice.net.settle(alice.save);
  assert.equal(s1.ok, true, s1.reason);
  assert.deepEqual(s1.events.map((e) => [e.type, e.items]), [['sold', { card: B, coins: 5000 }]]);
  assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards }, { coins: 6000, cards: { [A]: 1, [B]: 1 } });
  doc = docOf(w, id);
  assert.equal(doc.status, 'done');
  for (let i = 0; i < 3; i++) {
    const again = await alice.net.settle(alice.save);
    assert.deepEqual(again.events, []);
  }
  assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards }, { coins: 6000, cards: { [A]: 1, [B]: 1 } });
  assert.deepEqual(inventory(w), total);
  // the received card is an ordinary 도감 copy: it can go into the 베스트 VII, and then its last copy is protected
  bob.save.bestXI.push(A);
  const post = await bob.net.postOffer(bob.save, { card: A, coins: 0 }, { card: null, coins: 10 });
  assert.deepEqual([post.ok, post.reason], [false, '베스트 VII 카드의 마지막 한 장은 줄 수 없어요']);
});

await test('accept: own offers, missing offers, unaffordable wants and the 베스트 VII last copy are refused, nothing moves', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
  const bob = w.add('bob', { coins: 100, cards: { [B]: 1 }, bestXI: [B] });
  const id = await aliceOffers(w, alice);
  const snapA = clone(alice.save);
  const snapB = clone(bob.save);
  assert.deepEqual(await alice.net.acceptOffer(alice.save, id).then((r) => [r.ok, r.reason]), [false, T.REASONS.own]);
  assert.deepEqual(await bob.net.acceptOffer(bob.save, 'o-nothing-here000').then((r) => [r.ok, r.reason]), [false, T.REASONS.notFound]);
  assert.deepEqual(await bob.net.acceptOffer(bob.save, '../../x').then((r) => [r.ok, r.reason]), [false, T.REASONS.notFound]);
  assert.deepEqual(await bob.net.acceptOffer(bob.save, id).then((r) => [r.ok, r.reason]), [false, '코인이 부족해요']);
  bob.save.coins = 9000;
  snapB.coins = 9000;
  assert.deepEqual(await bob.net.acceptOffer(bob.save, id).then((r) => [r.ok, r.reason]), [false, '베스트 VII 카드의 마지막 한 장은 줄 수 없어요']);
  assert.deepEqual(alice.save, snapA);
  assert.deepEqual(bob.save, snapB);
  assert.equal(docOf(w, id).status, 'open');
  bob.save.cards[B] = 2; // a second copy may be paid
  assert.equal((await bob.net.acceptOffer(bob.save, id)).ok, true);
  assert.deepEqual(bob.save.cards, { [A]: 1, [B]: 1 });
});

await test('two buyers accept the same offer at the same moment: exactly one wins, the loser keeps everything', async () => {
  for (let round = 0; round < 6; round++) {
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 1 } });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
    const carol = w.add('carol', { coins: 9000, cards: { [B]: 1 } });
    const total = inventory(w);
    const id = await aliceOffers(w, alice);
    const snaps = { bob: clone(bob.save), carol: clone(carol.save) };
    const order = round % 2 ? [carol, bob] : [bob, carol];
    if (round >= 4) w.fake.inject({ mode: 'slow', ms: 300, verbs: 'get', viewer: order[0].uid }); // a slow first claimant
    const rs = await Promise.all(order.map((p) => p.net.acceptOffer(p.save, id)));
    const winners = rs.filter((r) => r.ok);
    assert.equal(winners.length, 1, JSON.stringify(rs.map((r) => r.reason)));
    const loser = order[rs.findIndex((r) => !r.ok)];
    const lost = rs.find((r) => !r.ok);
    assert.equal(lost.reason, T.REASONS.taken, '진 사람에게는 "이미 거래됐어요"');
    assert.deepEqual(loser.save, snaps[loser.uid], 'the loser\'s 도감 and coins are untouched');
    assert.equal(docOf(w, id).buyer, order[rs.findIndex((r) => r.ok)].uid);
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
    assert.equal(alice.save.cards[B], 1);
    assert.equal(alice.save.coins, 5000);
  }
});

await test('a claimant too slow for its lease writes nothing; the next buyer can win cleanly', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 0, cards: { [A]: 1 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
  const carol = w.add('carol', { coins: 9000, cards: { [B]: 1 } });
  const total = inventory(w);
  const id = await aliceOffers(w, alice);
  const snapB = clone(bob.save);
  w.fake.inject({ mode: 'slow', ms: T.LEASE_MS, verbs: 'get', viewer: 'bob' }); // bob's read outlives his lease
  const rb = await bob.net.acceptOffer(bob.save, id);
  assert.equal(rb.ok, false);
  assert.deepEqual(bob.save, snapB);
  assert.equal(docOf(w, id).status, 'open');
  const rc = await carol.net.acceptOffer(carol.save, id);
  assert.equal(rc.ok, true, rc.reason);
  await quiesce(w);
  assert.deepEqual(inventory(w), total);
  assert.deepEqual(bob.save, snapB);
});

await test('the seller on two devices settling at the same time is paid exactly once', async () => {
  for (const kind of ['taken', 'expired']) {
    const w = world();
    const alice1 = w.add('alice', { coins: 1000, cards: { [A]: 1 }, tab: 'pc' });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
    const id = await aliceOffers(w, alice1);
    // the phone has a synced copy of the save (same ledger), then both come online together
    const alice2 = w.add('alice', { tab: 'phone', save: clone(alice1.save) });
    if (kind === 'taken') assert.equal((await bob.net.acceptOffer(bob.save, id)).ok, true);
    else w.fake.clock.advance(T.OFFER_TTL_MS + 1);
    const base = alice1.save.coins + alice2.save.coins;
    const [s1, s2] = await Promise.all([alice1.net.settle(alice1.save), alice2.net.settle(alice2.save)]);
    await quiesce(w);
    const paidEvents = [...s1.events, ...s2.events].filter((e) => e.type === 'sold' || e.type === 'refund');
    assert.ok(paidEvents.length <= 1, 'at most one device reports the payment / refund');
    const coins = alice1.save.coins + alice2.save.coins - base;
    const bs = (alice1.save.cards[B] || 0) + (alice2.save.cards[B] || 0);
    const as = (alice1.save.cards[A] || 0) + (alice2.save.cards[A] || 0);
    if (kind === 'taken') assert.deepEqual([coins, bs, as], [5000, 1, 0], 'paid once in total');
    else assert.deepEqual([coins, bs, as], [0, 0, 1], 'refunded once in total');
    const states = [alice1, alice2].map((p) => p.save.trade.entries.find((e) => e.id === id).state).sort();
    assert.deepEqual(states, kind === 'taken' ? ['closed', 'done'] : ['closed', 'refunded']);
  }
});

await test('expiry: an expired offer is not listed, cannot be accepted, and is refunded exactly once', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
  const total = inventory(w);
  const id = await aliceOffers(w, alice, { card: A, coins: 700 }, { card: B, coins: 0 });
  w.fake.clock.advance(T.OFFER_TTL_MS - 1000);
  assert.deepEqual((await bob.net.listOpen()).offers.map((o) => o.id), [id]);
  w.fake.clock.advance(1000);
  assert.deepEqual((await bob.net.listOpen()).offers, []);
  const snapB = clone(bob.save);
  assert.deepEqual(await bob.net.acceptOffer(bob.save, id).then((r) => [r.ok, r.reason]), [false, T.REASONS.expired]);
  assert.deepEqual(bob.save, snapB);
  const s = await alice.net.settle(alice.save);
  assert.deepEqual(s.events.map((e) => [e.type, e.reason, e.items]), [['refund', 'expired', { card: A, coins: 700 }]]);
  assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards }, { coins: 1000, cards: { [A]: 1 } });
  const doc = docOf(w, id);
  assert.deepEqual([doc.status, doc.reason], ['cancelled', 'expired']);
  for (let i = 0; i < 3; i++) assert.deepEqual((await alice.net.settle(alice.save)).events, []);
  assert.deepEqual(inventory(w), total);
});

// ---------------------------------------------------------------------------
// Crashes and a bad network never duplicate or lose a card or a coin
// ---------------------------------------------------------------------------

// A starred listing, the shape the screen posts since 2026-12-18 ("거래를 정확히는 코인으로 즉 요구 금액",
// "별도 함께 넘어감"): alice's LAST copy of A at ★3, sold with its stars for an asking price.
const STARS = 3;
const PRICE = 5000;
const starGive = { card: A, coins: 0, enh: STARS };
const priceWant = { card: null, coins: PRICE };
/** Before the count: alice holds A once, at ★3 (so the card can only go with its stars). */
function starSetup(P) {
  P.alice.save.cards[A] = 1;
  P.alice.save.enh[A] = STARS;
  P.alice.persisted = clone(P.alice.save);
}
/** The starred listing's outcome is whole: the card and its ★3 are in exactly one place - with alice
 *  (never listed, or taken back), in escrow (open), or with the one buyer (sold, alice paid once). */
function starWhole(w, P) {
  const docs = w.fake.paths('market/').map((p) => docOf(w, p.split('/')[1])).filter(Boolean);
  assert.ok(docs.length <= 1, 'one listing at most');
  const doc = docs[0] || null;
  const status = doc ? doc.status : 'none';
  assert.ok(['none', 'open', 'cancelled', 'done'].includes(status), `settled: ${status}`);
  if (doc) assert.deepEqual(doc.give, starGive, 'the listing carries the stars');
  const buyer = status === 'done' ? doc.buyer : null;
  const hold = (p) => [p.save.cards[A] || 0, lvl(p.save, A), p.save.coins];
  const alice = { done: [0, 0, 1000 + PRICE], open: [0, 0, 1000] }[status] || [1, STARS, 1000];
  assert.deepEqual(hold(P.alice), alice, `alice (${status}): copies of A, ★, coins`);
  for (const k of ['bob', 'carol']) {
    assert.deepEqual(hold(P[k]), k === buyer ? [1, STARS, 9000 - PRICE] : [0, 0, 9000], `${k} (${status}): copies of A, ★, coins`);
  }
}
/** The outcome of a plain trade is whole: bob has A and alice was paid, or neither. */
function tradeWhole(w, P) {
  const doc = P.id ? docOf(w, P.id) : null;
  if (doc && doc.status === 'done') {
    assert.equal(P[doc.buyer].save.cards[A], 1, 'the buyer has the card');
    assert.equal(P.alice.save.cards[B], 1, 'the seller was paid');
  }
}
/** P with every player swapped for its running instance (restart() replaces it in w.players). */
function current(w, P) {
  const out = { ...P };
  for (const [k, v] of Object.entries(P)) {
    if (v && typeof v === 'object' && v.net && v.uid) out[k] = w.players.find((p) => p.uid === v.uid && p.tab === v.tab) || v;
  }
  return out;
}

/** A scenario: the players, the steps before, and the one operation that gets hurt
 *  (setup: changes before the count; whole: the outcome check once everyone is back). */
const SCENARIOS = {
  post: {
    victim: 'alice',
    pre: async () => {},
    op: (P) => P.alice.net.postOffer(P.alice.save, { card: A, coins: 300 }, { card: B, coins: 5000 }),
  },
  accept: {
    victim: 'bob',
    pre: async (w, P) => { P.id = await aliceOffers(w, P.alice, { card: A, coins: 300 }); },
    op: (P) => P.bob.net.acceptOffer(P.bob.save, P.id),
  },
  cancel: {
    victim: 'alice',
    pre: async (w, P) => { P.id = await aliceOffers(w, P.alice, { card: A, coins: 300 }); },
    op: (P) => P.alice.net.cancelOffer(P.alice.save, P.id),
  },
  settle: {
    victim: 'alice',
    pre: async (w, P) => {
      P.id = await aliceOffers(w, P.alice, { card: A, coins: 300 });
      assert.equal((await P.bob.net.acceptOffer(P.bob.save, P.id)).ok, true);
    },
    op: (P) => P.alice.net.settle(P.alice.save),
  },
  expire: {
    victim: 'alice',
    pre: async (w, P) => {
      P.id = await aliceOffers(w, P.alice, { card: A, coins: 300 });
      w.fake.clock.advance(T.OFFER_TTL_MS);
    },
    op: (P) => P.alice.net.settle(P.alice.save),
  },
  // the same five operations on a starred listing (A at ★3 for 5,000 coins)
  postStar: {
    victim: 'alice', setup: starSetup, whole: starWhole,
    pre: async () => {},
    op: (P) => P.alice.net.postOffer(P.alice.save, starGive, priceWant),
  },
  acceptStar: {
    victim: 'bob', setup: starSetup, whole: starWhole,
    pre: async (w, P) => { P.id = await aliceOffers(w, P.alice, starGive, priceWant); },
    op: (P) => P.bob.net.acceptOffer(P.bob.save, P.id),
  },
  cancelStar: {
    victim: 'alice', setup: starSetup, whole: starWhole,
    pre: async (w, P) => { P.id = await aliceOffers(w, P.alice, starGive, priceWant); },
    op: (P) => P.alice.net.cancelOffer(P.alice.save, P.id),
  },
  settleStar: {
    victim: 'alice', setup: starSetup, whole: starWhole,
    pre: async (w, P) => {
      P.id = await aliceOffers(w, P.alice, starGive, priceWant);
      assert.equal((await P.bob.net.acceptOffer(P.bob.save, P.id)).ok, true);
    },
    op: (P) => P.alice.net.settle(P.alice.save),
  },
  expireStar: {
    victim: 'alice', setup: starSetup, whole: starWhole,
    pre: async (w, P) => {
      P.id = await aliceOffers(w, P.alice, starGive, priceWant);
      w.fake.clock.advance(T.OFFER_TTL_MS);
    },
    op: (P) => P.alice.net.settle(P.alice.save),
  },
};

function cast(w) {
  return {
    alice: w.add('alice', { coins: 1000, cards: { [A]: 2 } }),
    bob: w.add('bob', { coins: 9000, cards: { [B]: 1 } }),
    carol: w.add('carol', { coins: 9000, cards: { [B]: 1 } }),
  };
}

/** Runs a scenario with `hurt(w, P, victim)` applied just before the operation; checks it never
 *  throws and that, once everyone is back online, everything that existed still exists once. */
async function survives(name, hurt) {
  const sc = SCENARIOS[name];
  const w = world();
  const P = cast(w);
  if (sc.setup) sc.setup(P);
  const total = inventory(w);
  await sc.pre(w, P);
  w.fake.clock.advance(T.LEASE_MS); // earlier leases are over
  hurt(w, P, P[sc.victim]);
  let r;
  try {
    r = await sc.op(P);
  } catch (e) {
    assert.fail(`${name}: the operation threw ${e && e.message}`);
  }
  assert.equal(typeof r.ok, 'boolean');
  if (!r.ok) assert.equal(typeof r.reason, 'string');
  const left = w.fake.faultsLeft();
  const crashed = !!P[sc.victim].dead;
  const right = { save: clone(P[sc.victim].save), status: P[sc.victim].net.status() };
  for (const k of Object.keys(P)) if (P[k] && P[k].dead) P[k] = P[k].restart();
  await quiesce(w);
  assert.deepEqual(inventory(w), total, `${name}: conservation`);
  (sc.whole || tradeWhole)(w, current(w, P));
  return { w, P, r, left, crashed, right, total };
}

await test('crash at every commit of every operation (before / after the write): reconcile + settle restore everything', async () => {
  let runs = 0;
  let crashes = 0;
  for (const name of Object.keys(SCENARIOS)) {
    for (let n = 1; n <= 3; n++) {
      for (const mode of ['before', 'after']) {
        try {
          const { crashed } = await survives(name, (w, P, victim) => victim.crash(n, mode));
          runs += 1;
          crashes += crashed ? 1 : 0;
          if (n <= 2) assert.ok(crashed, `${name}: commit ${n} happens and crashes`);
        } catch (e) {
          e.message = `[${name} / commit ${n} ${mode}] ${e.message}`;
          throw e;
        }
      }
    }
  }
  assert.equal(runs, Object.keys(SCENARIOS).length * 6);
  assert.ok(crashes >= runs * 2 / 3, `${crashes} real crashes`);
});

/** Faults on the victim's calls. The lease read is its first 'get'; the read-back its second. */
const FAULTS = {
  'acquire hangs': (w, v) => w.fake.inject({ mode: 'hang', verbs: 'acquire', viewer: v.uid }),
  'acquire unavailable twice': (w, v) => w.fake.inject({ mode: 'reject', verbs: 'acquire', viewer: v.uid, times: 2 }),
  'lease read hangs': (w, v) => w.fake.inject({ mode: 'hang', verbs: 'get', viewer: v.uid }),
  'write hangs (lost)': (w, v) => w.fake.inject({ mode: 'hang', verbs: ['set', 'update'], viewer: v.uid }),
  'write rejected twice (not applied)': (w, v) => w.fake.inject({ mode: 'reject', verbs: ['set', 'update'], viewer: v.uid, times: 2 }),
  'write applied, answer lost once': (w, v) => w.fake.inject({ mode: 'applyReject', verbs: ['set', 'update'], viewer: v.uid }),
  'write applied, answer lost twice': (w, v) => w.fake.inject({ mode: 'applyReject', verbs: ['set', 'update'], viewer: v.uid, times: 2 }),
  'write applied, then silence': (w, v) => {
    w.fake.inject({ mode: 'applyHang', verbs: ['set', 'update'], viewer: v.uid });
    w.fake.inject({ mode: 'hang', verbs: 'get', viewer: v.uid, skip: 1 });
  },
  'write lands late (inside the lease)': (w, v) => w.fake.inject({ mode: 'delay', verbs: ['set', 'update'], viewer: v.uid }),
  'read-back hangs': (w, v) => w.fake.inject({ mode: 'hang', verbs: 'get', viewer: v.uid, skip: 1 }),
  'everything hangs (offline)': (w, v) => w.fake.inject({ mode: 'hang', viewer: v.uid, times: 1000 }),
  'quota full': (w, v) => w.fake.inject({ mode: 'reject', code: 'quota_exceeded', verbs: ['set', 'update'], viewer: v.uid }),
};

await test('timeouts, lost answers, late writes and refusals on every operation: nothing duplicated or lost', async () => {
  let runs = 0;
  for (const name of Object.keys(SCENARIOS)) {
    for (const [label, fault] of Object.entries(FAULTS)) {
      try {
        const { left } = await survives(name, (w, P, victim) => fault(w, victim));
        if (label !== 'everything hangs (offline)') assert.equal(left, 0, 'the fault fired');
      } catch (e) {
        e.message = `[${name} / ${label}] ${e.message}`;
        throw e;
      }
      runs += 1;
    }
  }
  assert.equal(runs, Object.keys(SCENARIOS).length * Object.keys(FAULTS).length);
});

await test('a disconnect while accepting: nothing is lost; the trade completes only if the claim landed', async () => {
  // the claim landed but bob never heard: he keeps his payment in escrow, then gets the card
  let { w, P, r } = await survives('accept', (w2, P2, v) => FAULTS['write applied, then silence'](w2, v));
  assert.deepEqual([r.ok, r.pending], [false, true]);
  assert.equal(P.bob.save.cards[A], 1);
  assert.equal(P.bob.save.coins, 9000 - 5000 + 300);
  // the claim never landed: bob gets his payment back, the offer stays open for others
  ({ w, P, r } = await survives('accept', (w2, P2, v) => FAULTS['write hangs (lost)'](w2, v)));
  assert.equal(r.ok, false);
  assert.deepEqual({ coins: P.bob.save.coins, cards: P.bob.save.cards }, { coins: 9000, cards: { [B]: 1 } });
  assert.equal(docOf(w, P.id).status, 'open');
  // while undecided the payment is held (not lost) and reconcile waits for the lease to end
  const w3 = world();
  const Q = cast(w3);
  Q.id = await aliceOffers(w3, Q.alice);
  FAULTS['write applied, then silence'](w3, Q.bob);
  const pend = await Q.bob.net.acceptOffer(Q.bob.save, Q.id);
  assert.equal(pend.pending, true);
  assert.equal(Q.bob.net.status(), 'offline');
  assert.deepEqual(Q.bob.net.escrow(Q.bob.save).map((e) => [e.role, e.state, e.items]), [['buy', 'claiming', { card: B, coins: 5000 }]]);
  const early = await Q.bob.net.reconcile(Q.bob.save);
  assert.deepEqual([early.ok, early.pending], [true, 1], 'the old lease still runs: undecided');
  w3.fake.clock.advance(T.LEASE_MS);
  const late = await Q.bob.net.reconcile(Q.bob.save);
  assert.deepEqual([late.pending, late.events.map((e) => e.type)], [0, ['bought']]);
  assert.equal(Q.bob.save.cards[A], 1);
  assert.equal(Q.bob.net.status(), 'online');
});

await test('what the player hears right away for each network fault (accept and post)', async () => {
  const R = T.REASONS;
  const expect = {
    'acquire hangs': [false, R.offline, 'unchanged'],
    'acquire unavailable twice': [false, R.unavailable, 'unchanged'],
    'lease read hangs': [false, R.offline, 'unchanged'],
    'write hangs (lost)': [false, R.pending, 'held'],
    'write rejected twice (not applied)': [false, R.pending, 'held'],
    'write applied, answer lost once': [true, undefined, 'done'],
    'write applied, answer lost twice': [true, undefined, 'done'],
    'write applied, then silence': [false, R.pending, 'held'],
    'write lands late (inside the lease)': [false, R.pending, 'held'],
    'read-back hangs': [false, R.pending, 'held'],
    'everything hangs (offline)': [false, R.offline, 'unchanged'],
    'quota full': [false, R.quota, 'unchanged'],
  };
  for (const name of ['accept', 'post']) {
    for (const [label, [ok, reason, what]] of Object.entries(expect)) {
      const { r, right, total } = await survives(name, (w, P, v) => FAULTS[label](w, v));
      const tag = `[${name} / ${label}]`;
      assert.deepEqual([r.ok, r.reason], [ok, reason], tag);
      assert.equal(!!r.pending, reason === R.pending, tag);
      const start = name === 'accept' ? { coins: 9000, cards: { [B]: 1 } } : { coins: 1000, cards: { [A]: 2 } };
      const now = { coins: right.save.coins, cards: right.save.cards };
      if (what === 'unchanged') assert.deepEqual(now, start, tag);
      if (what === 'held') {
        // the payment / the offered items are out of the save but held in the ledger (escrow)
        const held = right.save.trade.entries.filter((e) => T.escrowOf(e));
        assert.equal(held.length, 1, tag);
        assert.notDeepEqual(now, start, tag);
      }
      if (what === 'done') assert.equal(right.save.trade.entries.filter((e) => T.escrowOf(e) && e.role === 'buy').length, 0, tag);
      assert.ok(total, tag);
      if (label.includes('hangs') && !label.includes('read-back') && !label.startsWith('write')) assert.equal(right.status, 'offline', tag);
    }
  }
});

// ---------------------------------------------------------------------------
// Access, status, untrusted data
// ---------------------------------------------------------------------------

await test('a viewer who may not write: status readonly, the reason is shown, nothing changes anywhere', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
  const dave = w.add('dave', { coins: 9000, cards: { [B]: 1, [A]: 1 }, level: 'view' });
  const id = await aliceOffers(w, alice);
  const docBefore = w.fake.peek(`market/${id}`);
  const snap = clone(dave.save);
  assert.equal((await dave.net.listOpen()).offers.length, 1, 'reading the market still works');
  assert.equal(dave.net.status(), 'online');
  const post = await dave.net.postOffer(dave.save, { card: A, coins: 0 }, { card: B, coins: 1 });
  assert.deepEqual([post.ok, post.reason, post.status], [false, T.REASONS.readonly, 'readonly']);
  assert.equal(dave.net.status(), 'readonly');
  const acc = await dave.net.acceptOffer(dave.save, id);
  assert.deepEqual([acc.ok, acc.reason], [false, T.REASONS.readonly]);
  assert.deepEqual((await dave.net.settle(dave.save)).reason, T.REASONS.readonly);
  assert.deepEqual(dave.save, snap);
  assert.deepEqual(dave.persisted, snap);
  assert.deepEqual(w.fake.peek(`market/${id}`), docBefore);
  assert.deepEqual(w.fake.paths('market/'), [`market/${id}`]);
  // if the platform grants the lease but refuses the write itself, the same: refunded at once, readonly
  const fay = w.add('fay', { coins: 9000, cards: { [B]: 1 } });
  const fsnap = clone(fay.save);
  w.fake.inject({ mode: 'reject', code: 'invalid_argument', verbs: ['set', 'update'], viewer: 'fay', times: 10 });
  const fr = await fay.net.acceptOffer(fay.save, id);
  assert.deepEqual([fr.ok, fr.reason, fay.net.status()], [false, T.REASONS.readonly, 'readonly']);
  assert.deepEqual({ coins: fay.save.coins, cards: fay.save.cards }, { coins: fsnap.coins, cards: fsnap.cards });
  assert.deepEqual(fay.save.trade.entries.map((e) => [e.role, e.state]), [['buy', 'refunded']]);
  assert.equal(docOf(w, id).status, 'open');
  w.fake.clearFaults();
  // told up front (user.can('data.write') === false): no write is even tried
  const erin = w.add('erin', { coins: 9000, cards: { [B]: 1 }, level: 'view', canWrite: false });
  assert.equal(erin.net.status(), 'readonly');
  const calls = w.fake.log.length;
  assert.equal((await erin.net.acceptOffer(erin.save, id)).reason, T.REASONS.readonly);
  assert.equal(w.fake.log.length, calls);
});

await test('status: offline until the store answers, unavailable without db / user / after revoked', async () => {
  const w = world();
  const p = w.add('alice', { coins: 100, cards: { [A]: 1 } });
  assert.equal(p.net.status(), 'offline');
  await p.net.listOpen();
  assert.equal(p.net.status(), 'online');
  w.fake.inject({ mode: 'hang', viewer: 'alice', times: 100 });
  const r = await p.net.listOpen();
  assert.deepEqual([r.ok, r.reason, p.net.status()], [false, T.REASONS.offline, 'offline']);
  w.fake.clearFaults();
  await p.net.listOpen();
  assert.equal(p.net.status(), 'online');
  w.fake.inject({ mode: 'reject', code: 'revoked', viewer: 'alice', times: 100 });
  await p.net.listOpen();
  assert.equal(p.net.status(), 'unavailable');
  w.fake.clearFaults();
  assert.equal((await p.net.postOffer(p.save, { card: A, coins: 0 }, { card: B, coins: 0 })).reason, T.REASONS.unavailable);
  const noDb = T.createTradeNet({ db: null, uid: 'x', bank, ledger: (s) => s.trade });
  assert.equal(noDb.status(), 'unavailable');
  assert.equal((await noDb.acceptOffer(p.save, 'o-abcd-efghijklmn')).reason, T.REASONS.unavailable);
  const noUser = T.createTradeNet({ db: w.fake.forViewer('x'), uid: null, bank, ledger: (s) => s.trade });
  assert.equal(noUser.status(), 'unavailable');
  assert.equal((await noUser.postOffer(p.save, { card: A, coins: 0 }, { card: B, coins: 0 })).reason, T.REASONS.noUser);
  const noLedger = T.createTradeNet({ db: w.fake.forViewer('x'), uid: 'x', bank, ledger: () => null });
  assert.equal((await noLedger.postOffer(p.save, { card: A, coins: 0 }, { card: B, coins: 0 })).reason, T.REASONS.ledger);
  // nothing ever throws, whatever comes in
  const junk = [undefined, null, 5, 'x', {}, { card: A }, { coins: NaN }];
  for (const j of junk) {
    assert.equal((await p.net.postOffer(p.save, j, j)).ok, false);
    assert.equal((await p.net.acceptOffer(p.save, j)).ok, false);
    assert.equal((await p.net.cancelOffer(p.save, j)).ok, false);
  }
});

await test('malformed market documents are ignored everywhere', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 2 } });
  const good = await aliceOffers(w, alice);
  const t = w.fake.clock.now();
  const base = goodDoc({ createdAt: t, expiresAt: t + T.OFFER_TTL_MS });
  const broken = {
    'o-bad1-aaaaaaaaaa': { ...base, give: { card: A, coins: 1e12 } },
    'o-bad2-aaaaaaaaaa': { ...base, status: 'open', buyer: 'mallory', claimTok: 'm.tok.1.abcdefgh' },
    'o-bad3-aaaaaaaaaa': { ...base, v: undefined },
    'o-bad4-aaaaaaaaaa': { ...base, give: { card: '<script>', coins: 0 } },
    'o-bad5-aaaaaaaaaa': { ...base, expiresAt: t + 100 * T.OFFER_TTL_MS },
    'o-bad6-aaaaaaaaaa': { hello: 'world' },
    'o-bad7-aaaaaaaaaa': { ...base, seller: 'alice', want: { card: null, coins: 0 } },
    'not-an-offer-id': { ...base },
  };
  for (const [id, body] of Object.entries(broken)) w.fake.put(`market/${id}`, body);
  assert.deepEqual((await bob.net.listOpen()).offers.map((o) => o.id), [good]);
  assert.deepEqual((await alice.net.listMine()).offers.map((o) => o.id), [good]);
  const snap = clone(bob.save);
  for (const id of Object.keys(broken)) {
    const r = await bob.net.acceptOffer(bob.save, id);
    assert.deepEqual([r.ok, r.reason], [false, T.REASONS.notFound], id);
  }
  assert.deepEqual(bob.save, snap);
  const s = await alice.net.settle(alice.save);
  assert.deepEqual([s.ok, s.events], [true, []]);
  let seen = null;
  const stop = bob.net.watch((v) => { seen = v; });
  await w.fake.idle();
  assert.deepEqual(seen.open.map((o) => o.id), [good]);
  stop();
});

// ---------------------------------------------------------------------------
// Devices, resets, housekeeping, live updates
// ---------------------------------------------------------------------------

await test('cancelled on one device: refunded there once; the other device only closes its entry', async () => {
  const w = world();
  const pc = w.add('alice', { coins: 1000, cards: { [A]: 1 }, tab: 'pc' });
  const id = await aliceOffers(w, pc, { card: A, coins: 400 }, { card: B, coins: 0 });
  const phone = w.add('alice', { tab: 'phone', save: clone(pc.save) }); // synced copy, same escrow entry
  const c = await phone.net.cancelOffer(phone.save, id);
  assert.equal(c.ok, true, c.reason);
  assert.deepEqual({ coins: phone.save.coins, cards: phone.save.cards }, { coins: 1000, cards: { [A]: 1 } });
  const s = await pc.net.settle(pc.save);
  assert.deepEqual(s.events.map((e) => [e.type, e.reason]), [['closed', 'elsewhere']]);
  assert.deepEqual({ coins: pc.save.coins, cards: pc.save.cards }, { coins: 600, cards: {} }, 'no second refund');
  assert.deepEqual(pc.net.escrow(pc.save), []);
  assert.deepEqual((await pc.net.settle(pc.save)).events, []);
});

await test('a reset save still receives what its offers earn, exactly once', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
  const sold = await aliceOffers(w, alice);
  const stale = await aliceOffers(w, alice, { card: null, coins: 900 }, { card: B, coins: 0 });
  assert.equal((await bob.net.acceptOffer(bob.save, sold)).ok, true);
  // 저장 초기화: a brand-new save and ledger on the same account
  alice.save = { coins: 300, cards: {}, bestXI: [], trade: T.emptyLedger() };
  const s = await alice.net.settle(alice.save);
  assert.deepEqual(s.events.map((e) => e.type), ['sold']);
  assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards }, { coins: 5300, cards: { [B]: 1 } });
  w.fake.clock.advance(T.OFFER_TTL_MS);
  const s2 = await alice.net.settle(alice.save);
  assert.deepEqual(s2.events.map((e) => [e.type, e.reason]), [['refund', 'expired']]);
  assert.equal(alice.save.coins, 6200);
  assert.deepEqual((await alice.net.settle(alice.save)).events, []);
  assert.equal(docOf(w, stale).status, 'cancelled');
});

await test('finished offers are deleted after 7 days; open and taken ones never are', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 3 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
  const done = await aliceOffers(w, alice);
  const cancelled = await aliceOffers(w, alice, { card: A, coins: 0 }, { card: null, coins: 5 });
  assert.equal((await bob.net.acceptOffer(bob.save, done)).ok, true);
  await alice.net.settle(alice.save);
  assert.equal((await alice.net.cancelOffer(alice.save, cancelled)).ok, true);
  const taken = await aliceOffers(w, alice, { card: A, coins: 0 }, { card: null, coins: 7 });
  assert.equal((await bob.net.acceptOffer(bob.save, taken)).ok, true);
  w.fake.clock.advance(T.PRUNE_MS - 60000);
  await bob.net.settle(bob.save); // only a seller prunes, and only her own
  assert.equal(w.fake.paths('market/').length, 3);
  w.fake.clock.advance(120000);
  const s = await alice.net.settle(alice.save); // pays the taken one, prunes the two old ones
  assert.deepEqual(s.events.map((e) => e.type), ['sold']);
  assert.deepEqual(w.fake.paths('market/'), [`market/${taken}`]);
  assert.equal(docOf(w, taken).status, 'done');
});

await test('watch: one subscription delivers validated open / mine lists live, until unsubscribed', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 3 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
  const seen = [];
  const stop = bob.net.watch((v) => seen.push(v));
  await w.fake.idle();
  assert.deepEqual(seen.map((v) => [v.open.length, v.mine.length, v.fromCache]), [[0, 0, false]]);
  const id = await aliceOffers(w, alice);
  await w.fake.idle();
  assert.deepEqual(seen.at(-1).open.map((o) => o.id), [id]);
  assert.equal(w.fake.log.filter((c) => c.viewer === 'bob' && c.verb === 'listen').length, 1);
  assert.equal((await bob.net.acceptOffer(bob.save, id)).ok, true);
  await w.fake.idle();
  assert.deepEqual(seen.at(-1).open, []);
  const mineSeen = [];
  const stopA = alice.net.watch((v) => mineSeen.push(v));
  await w.fake.idle();
  assert.deepEqual(mineSeen.at(-1).mine.map((o) => [o.id, o.status]), [[id, 'taken']]);
  stop();
  stopA();
  stop(); // idempotent
  const n = seen.length;
  await aliceOffers(w, alice);
  await w.fake.idle();
  assert.equal(seen.length, n, 'nothing after unsubscribe');
  // a subscription that dies reports a reason and keeps the last lists
  const dead = [];
  w.fake.inject({ mode: 'reject', code: 'resource_exhausted', verbs: 'listen', viewer: 'bob' });
  bob.net.watch((v) => dead.push(v));
  await w.fake.idle();
  assert.equal(dead.at(-1).error, T.REASONS.unavailable);
  // no answer at all within the time limit: stale + offline
  const quiet = [];
  w.fake.inject({ mode: 'hang', verbs: 'listen', viewer: 'bob' });
  const stopQ = bob.net.watch((v) => quiet.push(v));
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual([quiet.at(-1).stale, bob.net.status()], [true, 'offline']);
  stopQ();
});

await test('leases: released at once after a clean step, kept for the full time after an uncertain one', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 2 } });
  const bob = w.add('bob', { coins: 20000, cards: { [B]: 2 } });
  const id1 = await aliceOffers(w, alice);
  assert.equal((await bob.net.acceptOffer(bob.save, id1)).ok, true);
  const l1 = w.fake.lease(`market/${id1}`);
  assert.ok(!l1 || l1.expiresAt - w.fake.clock.now() <= 1000, 'shortened to the platform minimum');
  // the claim only went through on the retry: the first attempt might still land, so the lease runs on
  const id2 = await aliceOffers(w, alice, { card: A, coins: 0 }, { card: B, coins: 100 });
  w.fake.inject({ mode: 'applyReject', verbs: 'update', viewer: 'bob' });
  assert.equal((await bob.net.acceptOffer(bob.save, id2)).ok, true);
  const l2 = w.fake.lease(`market/${id2}`);
  assert.ok(l2 && l2.expiresAt - w.fake.clock.now() > 10000, 'still held');
  const early = await alice.net.settle(alice.save); // pays id1, waits on id2
  assert.deepEqual([early.events.map((e) => e.offerId), early.pending], [[id1], 1]);
  w.fake.clock.advance(T.LEASE_MS);
  const late = await alice.net.settle(alice.save);
  assert.deepEqual([late.events.map((e) => e.offerId), late.pending], [[id2], 0]);
  assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards }, { coins: 6100, cards: { [B]: 2 } });
});

await test('post re-checks the save under the lease; injected callbacks that throw never escape', async () => {
  const w = world();
  let calls = 0;
  const sneaky = { ...bank, has(save, it) { calls += 1; const r = bank.has(save, it); if (calls === 1) save.coins = 0; return r; } };
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 }, bank: sneaky });
  const r = await alice.net.postOffer(alice.save, { card: A, coins: 500 }, { card: B, coins: 0 });
  assert.deepEqual([r.ok, r.reason], [false, '코인이 부족해요']);
  assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards, entries: alice.save.trade.entries }, { coins: 0, cards: { [A]: 1 }, entries: [] });
  assert.deepEqual(w.fake.paths('market/'), []);
  const boom = () => { throw new Error('boom'); };
  const broken = w.add('bob', { coins: 1000, cards: { [B]: 1 }, bank: { has: boom, take: boom, give: boom }, isCard: boom });
  for (const op of [
    () => broken.net.postOffer(broken.save, { card: B, coins: 0 }, { card: null, coins: 5 }),
    () => broken.net.postOffer(broken.save, { card: null, coins: 5 }, { card: B, coins: 0 }),
    () => broken.net.settle(broken.save),
    () => broken.net.reconcile(broken.save),
  ]) {
    const x = await op();
    assert.equal(typeof x.ok, 'boolean');
  }
  const carol = w.add('carol', { coins: 1000, cards: { [B]: 1 }, bank: { ...bank, give: boom } });
  const id = await aliceOffers(w, w.add('dan', { coins: 0, cards: { [A]: 1 } }), { card: A, coins: 0 }, { card: null, coins: 10 });
  const y = await carol.net.acceptOffer(carol.save, id); // won, but the card cannot be handed over: kept for reconcile
  assert.deepEqual([y.ok, y.pending], [false, true]);
  assert.equal(carol.save.trade.entries[0].state, 'claiming');
});

await test('an isCard filter hides offers and refuses to accept them, but never blocks a payout', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
  const id = await aliceOffers(w, alice);
  assert.equal((await bob.net.acceptOffer(bob.save, id)).ok, true);
  const id2 = await aliceOffers(w, w.add('dan', { coins: 0, cards: { [A]: 1 } }), { card: A, coins: 0 }, { card: null, coins: 1 });
  // a newer game without card A: alice (same account, new device) still settles what A earned
  const alice2 = w.add('alice', { tab: 'new', save: clone(alice.save), isCard: (c) => c !== A });
  assert.deepEqual((await alice2.net.listOpen()).offers, []);
  const eve = w.add('eve', { coins: 9000, isCard: (c) => c !== A });
  assert.deepEqual(await eve.net.acceptOffer(eve.save, id2).then((r) => [r.ok, r.reason]), [false, T.REASONS.badCard]);
  const s = await alice2.net.settle(alice2.save);
  assert.deepEqual(s.events.map((e) => [e.type, e.items]), [['sold', { card: B, coins: 5000 }]]);
});

await test('a save that fails to persist (the app keeps running) leaves everything as it was (the bank\'s undo, or the inverse move)', async () => {
  for (const bk of [bank, inverseBank]) await failsToPersist(bk);
});
async function failsToPersist(bk) {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 2 }, bank: bk });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 }, bank: bk });
  const total = inventory(w);
  let snap = clone(alice.save);
  alice.failCommits = 1;
  const p1 = await alice.net.postOffer(alice.save, { card: A, coins: 100 }, { card: B, coins: 0 });
  assert.deepEqual([p1.ok, p1.reason], [false, T.REASONS.saveFailed]);
  assert.deepEqual(alice.save, snap);
  assert.deepEqual(w.fake.paths('market/'), []);
  const id = await aliceOffers(w, alice, { card: A, coins: 100 }, { card: B, coins: 0 });
  snap = clone(bob.save);
  bob.failCommits = 1;
  const a1 = await bob.net.acceptOffer(bob.save, id);
  assert.deepEqual([a1.ok, a1.reason], [false, T.REASONS.saveFailed]);
  assert.deepEqual(bob.save, snap);
  assert.equal(docOf(w, id).status, 'open');
  snap = clone(alice.save);
  alice.failCommits = 1;
  const c1 = await alice.net.cancelOffer(alice.save, id);
  assert.deepEqual([c1.ok, c1.reason], [false, T.REASONS.saveFailed]);
  assert.deepEqual(alice.save, snap);
  assert.equal(docOf(w, id).status, 'open');
  assert.equal((await bob.net.acceptOffer(bob.save, id)).ok, true, 'nothing stuck: the lease was let go');
  snap = clone(alice.save);
  alice.failCommits = 1;
  const s1 = await alice.net.settle(alice.save);
  assert.deepEqual([s1.events, s1.pending], [[], 1]);
  assert.deepEqual(alice.save, snap);
  const s2 = await alice.net.settle(alice.save);
  assert.deepEqual(s2.events.map((e) => e.type), ['sold']);
  await quiesce(w);
  assert.deepEqual(inventory(w), total);
}

await test('a claim is mine only when my own token reads back (a foreign write in between is never taken for mine)', async () => {
  for (const name of ['accept', 'cancel', 'settle']) {
    const w = world();
    const P = cast(w);
    await SCENARIOS[name].pre(w, P);
    const path = `market/${P.id}`;
    const victim = P[SCENARIOS[name].victim];
    const before = clone(victim.save);
    const tok = 'zz.foreign.1.abcdefgh';
    const foreign = {
      accept: (d) => ({ ...d, buyer: 'carol', claimTok: tok }),
      cancel: (d) => ({ ...d, refundTok: tok }),
      settle: (d) => ({ ...d, doneTok: tok }),
    }[name];
    w.fake.inject({ mode: 'tap', verbs: 'update', viewer: victim.uid, fn: () => w.fake.put(path, foreign(w.fake.peek(path))) });
    const r = await SCENARIOS[name].op(P);
    const tag = `[${name}]`;
    if (name === 'settle') assert.deepEqual([r.events, r.pending], [[], 1], tag);
    else assert.deepEqual([r.ok, r.pending], [false, true], tag);
    w.fake.clock.advance(T.LEASE_MS);
    await victim.net.reconcile(victim.save);
    // nothing was handed out on someone else's claim
    assert.deepEqual({ coins: victim.save.coins, cards: victim.save.cards }, { coins: before.coins, cards: before.cards }, tag);
    assert.equal(victim.net.pendingCount(victim.save), 0, tag);
  }
});

await test('no claim is written once the lease is too old to be sure the write lands inside it', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
  const id = await aliceOffers(w, alice);
  const budget = bob.net.leaseMs - 2 * bob.net.timeoutMs - 1000;
  const snap = clone(bob.save);
  w.fake.inject({ mode: 'slow', ms: budget + 20, verbs: 'get', viewer: 'bob' }); // the read itself is still in time
  const r = await bob.net.acceptOffer(bob.save, id);
  assert.deepEqual([r.ok, r.reason], [false, T.REASONS.offline]);
  assert.deepEqual(bob.save, snap);
  assert.equal(docOf(w, id).status, 'open');
  assert.equal(w.fake.log.filter((c) => c.viewer === 'bob' && c.verb === 'update').length, 0);
});

await test('write access revoked while a step was in flight: reconcile still decides once the old lease is over', async () => {
  for (const landed of [true, false]) {
    const w = world();
    const P = cast(w);
    const total = inventory(w);
    P.id = await aliceOffers(w, P.alice);
    FAULTS[landed ? 'write applied, then silence' : 'write hangs (lost)'](w, P.bob);
    assert.equal((await P.bob.net.acceptOffer(P.bob.save, P.id)).pending, true);
    w.fake.clearFaults();
    // the owner takes bob's write access away: every lease and write is refused from now on
    w.fake.inject({ mode: 'reject', code: 'invalid_argument', verbs: ['acquire', 'set', 'update', 'delete'], viewer: 'bob', times: 1000 });
    const early = await P.bob.net.reconcile(P.bob.save);
    assert.equal(early.pending, 1, 'too early to be sure: undecided');
    w.fake.clock.advance(T.LEASE_MS + 2000);
    const r = await P.bob.net.reconcile(P.bob.save);
    assert.deepEqual([r.pending, r.events.map((e) => e.type)], [0, [landed ? 'bought' : 'buyRefund']]);
    assert.equal(P.bob.net.status(), 'readonly');
    w.fake.clearFaults();
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
  }
});

// ===========================================================================
// ADVERSARIAL TESTS (second pass): the fake itself, then the protocol under attack
// ===========================================================================

await test('fake db: refs are pure, last writer wins, update needs the document, snapshots are frozen, keys are data', async () => {
  const f = createFakeDb();
  const a = f.forViewer('a');
  const b = f.forViewer('b');
  for (const bad of ['market', 'market/x/y', 'market//x', 'market/../x', 'market/a b', '', `market/${'x'.repeat(201)}`]) {
    assert.throws(() => a.doc(bad), TypeError, bad);
  }
  assert.throws(() => a.collection('market/x'), TypeError);
  const n = f.log.length;
  a.doc('market/x');
  a.collection('market').where('a', '==', 1).orderBy('a').limit(3);
  assert.equal(f.log.length, n, 'building refs and queries makes no call');
  await assert.rejects(a.doc('market/x').update({ s: 1 }), (e) => e.code === 'invalid_argument');
  // two writers at once: the later one wins whole (set replaces)
  await Promise.all([a.doc('market/x').set({ by: 'a', only: 'a' }), b.doc('market/x').set({ by: 'b' })]);
  assert.deepEqual(f.peek('market/x'), { by: 'b' });
  // update merges nested objects and replaces arrays
  await a.doc('market/x').set({ give: { card: 'A', coins: 1 }, list: [1, 2] });
  await b.doc('market/x').update({ give: { coins: 5 }, list: [3] });
  assert.deepEqual(f.peek('market/x'), { give: { card: 'A', coins: 5 }, list: [3] });
  const s = await a.doc('market/x').get();
  assert.equal(s.exists, true);
  assert.ok(Object.isFrozen(s) && Object.isFrozen(s.data()) && Object.isFrozen(s.data().give));
  assert.throws(() => { s.data().give.coins = 99; }, TypeError);
  assert.deepEqual({ ...s.metadata }, { fromCache: false, hasPendingWrites: false });
  const m = await a.doc('market/none').get();
  assert.deepEqual([m.exists, m.data()], [false, undefined]);
  await a.doc('market/x').delete();
  await a.doc('market/x').delete(); // idempotent
  assert.equal(f.peek('market/x'), undefined);
  // "__proto__" in a body is a field, never a prototype
  await a.doc('market/p').set(JSON.parse('{"__proto__": {"status": "open"}, "v": 1}'));
  await a.doc('market/p').update(JSON.parse('{"__proto__": {"x": 1}}'));
  const pd = (await a.doc('market/p').get()).data();
  assert.equal(Object.getPrototypeOf(pd), Object.prototype);
  assert.equal(pd.status, undefined);
  assert.deepEqual(Object.keys(pd).sort(), ['__proto__', 'v']);
  // a view-only viewer reads but never writes
  const v = f.forViewer('v', { level: 'view' });
  assert.equal((await v.doc('market/p').get()).exists, true);
  await assert.rejects(v.doc('market/p').set({}), (e) => e.code === 'invalid_argument');
  await assert.rejects(v.doc('market/p').acquire({ holder: 'h' }), (e) => e.code === 'invalid_argument');
  const vg = f.forViewer('vg', { level: 'view', acquire: 'grant' });
  assert.equal((await vg.doc('market/p').acquire({ holder: 'h' })).acquired, true);
  await assert.rejects(vg.doc('market/p').update({ v: 2 }), (e) => e.code === 'invalid_argument');
});

await test('fake db: leases are set-if-not-busy, renewed by the same holder, clamped, expire on the clock; bad queries fail when run', async () => {
  const f = createFakeDb();
  const a = f.forViewer('a');
  const b = f.forViewer('b');
  const t0 = f.clock.now();
  const iso = (t) => new Date(t).toISOString();
  assert.deepEqual(await a.doc('market/l').acquire({ holder: 'A', ttlMs: 5000 }), { acquired: true, version: 0, expiresAt: iso(t0 + 5000), holder: 'A' });
  assert.deepEqual(await b.doc('market/l').acquire({ holder: 'B', ttlMs: 5000 }), { acquired: false, expiresAt: iso(t0 + 5000) });
  assert.equal(f.peek('market/l'), undefined, 'a lease alone creates no document');
  f.clock.advance(3000);
  assert.equal((await a.doc('market/l').acquire({ holder: 'A', ttlMs: 5000 })).acquired, true, 'the same holder renews');
  f.clock.advance(4000);
  assert.equal((await b.doc('market/l').acquire({ holder: 'B' })).acquired, false, 'still busy after the renewal');
  f.clock.advance(1000);
  const g = await b.doc('market/l').acquire({ holder: 'B', ttlMs: 1, data: { owner: 'B' } });
  assert.deepEqual([g.acquired, g.expiresAt], [true, iso(f.clock.now() + 1000)], 'ttl clamped up to 1 s');
  assert.deepEqual(f.peek('market/l'), { owner: 'B' }, '`data` merges on a grant');
  assert.equal((await a.doc('market/l2').acquire({ holder: 'A', ttlMs: 1e9 })).expiresAt, iso(f.clock.now() + 600000));
  assert.equal((await a.doc('market/l3').acquire({ holder: 'A' })).expiresAt, iso(f.clock.now() + 30000));
  await assert.rejects(a.doc('market/l4').acquire({ holder: '' }), (e) => e.code === 'invalid_argument');
  for (const [id, body] of [['q1', { s: 'open', n: 2 }], ['q2', { s: 'open', n: 9 }], ['q3', { s: 'done', n: 5 }], ['q4', { s: 'open' }]]) await a.doc(`market/${id}`).set(body);
  const q = await a.collection('market').where('s', '==', 'open').orderBy('n', 'desc').limit(2).get();
  assert.deepEqual(q.docs.map((d) => d.id), ['q2', 'q1']);
  const all = await a.collection('market').where('s', '==', 'open').orderBy('n', 'desc').get();
  assert.deepEqual(all.docs.map((d) => d.id), ['q2', 'q1', 'q4'], 'a missing field sorts last');
  const badQ = a.collection('market').limit(0);
  await assert.rejects(badQ.get(), (e) => e.code === 'invalid_argument');
  const errs = [];
  badQ.onSnapshot(() => errs.push('next'), (e) => errs.push(e.code));
  await f.idle();
  assert.deepEqual(errs, ['invalid_argument']);
  let q11 = a.collection('market');
  for (let i = 0; i < 11; i++) q11 = q11.where('n', '!=', i);
  await assert.rejects(q11.get(), (e) => e.code === 'invalid_argument');
});

await test('fake db: own unanswered writes show with hasPendingWrites; cached reads, late landings and held answers', async () => {
  const f = createFakeDb();
  const me = f.forViewer('me', { latency: true });
  const other = f.forViewer('other');
  await other.doc('market/d').set({ s: 'open' });
  f.inject({ mode: 'hang', verbs: 'update', viewer: 'me' });
  me.doc('market/d').update({ s: 'taken' }); // never answered, never applied
  await f.idle();
  const mine = await me.doc('market/d').get();
  assert.deepEqual([mine.data().s, mine.metadata.hasPendingWrites, mine.metadata.fromCache], ['taken', true, false]);
  const theirs = await other.doc('market/d').get();
  assert.deepEqual([theirs.data().s, theirs.metadata.hasPendingWrites], ['open', false]);
  const q = await me.collection('market').where('s', '==', 'taken').get();
  assert.deepEqual([q.size, q.metadata.hasPendingWrites], [1, true]);
  f.dropPending('me');
  assert.equal((await me.doc('market/d').get()).data().s, 'open');
  f.inject({ mode: 'reject', verbs: 'set', viewer: 'me' });
  await assert.rejects(me.doc('market/d').set({ s: 'x' }));
  assert.equal((await me.doc('market/d').get()).metadata.hasPendingWrites, false, 'a refused write leaves the view');
  f.inject({ mode: 'cached', verbs: 'get', viewer: 'me', body: { s: 'stale' } });
  const c = await me.doc('market/d').get();
  assert.deepEqual([c.data().s, c.metadata.fromCache], ['stale', true]);
  f.inject({ mode: 'rejectLate', verbs: 'update', viewer: 'other' });
  await assert.rejects(other.doc('market/d').update({ s: 'late' }), (e) => e.code === 'unavailable');
  assert.equal(f.peek('market/d').s, 'open');
  assert.equal(f.releaseDelayed(), 1);
  assert.equal(f.peek('market/d').s, 'late', 'told "unavailable", landed anyway');
  const h1 = f.inject({ mode: 'hold', verbs: 'get', viewer: 'other' });
  const stale = other.doc('market/d').get();
  await f.idle();
  await other.doc('market/d').update({ s: 'newer' });
  h1.open();
  assert.equal((await stale).data().s, 'late', 'a held answer carries what was read when it was served');
  const h2 = f.inject({ mode: 'hold', apply: 'late', verbs: 'update', viewer: 'other' });
  const w2 = other.doc('market/d').update({ s: 'held' });
  await f.idle();
  assert.equal(f.peek('market/d').s, 'newer');
  h2.open();
  await w2;
  assert.equal(f.peek('market/d').s, 'held');
});

// ---------------------------------------------------------------------------
// Reads that prove nothing: latency compensation and caches
// ---------------------------------------------------------------------------

await test('a read showing my own unconfirmed write (latency compensation) never counts as winning', async () => {
  for (const landed of [false, true]) {
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 1 } });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 }, latency: true });
    const carol = w.add('carol', { coins: 9000, cards: { [B]: 1 } });
    const total = inventory(w);
    const id = await aliceOffers(w, alice);
    // bob's claim: lost on the way (or applied) with no answer; his own view shows it either way
    w.fake.inject({ mode: landed ? 'applyHang' : 'hang', verbs: 'update', viewer: 'bob' });
    const rb = await bob.net.acceptOffer(bob.save, id);
    assert.deepEqual([rb.ok, rb.pending], [false, true], 'bob is not told he won');
    assert.equal(bob.save.cards[A], undefined, 'bob did not get the card on a read of his own write');
    w.fake.clock.advance(T.LEASE_MS + 1000);
    const early = await bob.net.reconcile(bob.save);
    assert.equal(early.pending, 1, 'still undecided while his own write is unconfirmed in his view');
    w.fake.clock.advance(T.LEASE_MS + 1000); // that reconcile kept its lease: his write might still land
    const rc = await carol.net.acceptOffer(carol.save, id);
    assert.equal(rc.ok, !landed, `carol can buy it only if bob's claim never landed (${rc.reason})`);
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
    assert.equal((bob.save.cards[A] || 0) + (carol.save.cards[A] || 0), 1, 'one card, one buyer');
    assert.equal(bob.save.cards[A] || 0, landed ? 1 : 0);
  }
});

await test('a cached read is never proof: a stale lease read writes nothing, a stale reconcile read decides nothing', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 0, cards: { [A]: 1 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
  const carol = w.add('carol', { coins: 9000, cards: { [B]: 1 } });
  const dan = w.add('dan', { coins: 0, cards: { [A]: 1 } });
  const total = inventory(w);
  const id = await aliceOffers(w, alice);
  const openBody = w.fake.peek(`market/${id}`);
  assert.equal((await bob.net.acceptOffer(bob.save, id)).ok, true);
  w.fake.clock.advance(2000);
  // carol's lease read comes from a cache that still shows the offer open: asked again, the store
  // says it is taken; and if the cache answers twice, she is offline - nothing is written either way
  const snapC = clone(carol.save);
  w.fake.inject({ mode: 'cached', verbs: 'get', viewer: 'carol', body: openBody });
  const rc0 = await carol.net.acceptOffer(carol.save, id);
  assert.deepEqual([rc0.ok, rc0.reason], [false, T.REASONS.taken]);
  w.fake.clock.advance(2000);
  w.fake.inject({ mode: 'cached', verbs: 'get', viewer: 'carol', body: openBody, times: 2 });
  const rc = await carol.net.acceptOffer(carol.save, id);
  assert.deepEqual([rc.ok, rc.reason, carol.net.status()], [false, T.REASONS.offline, 'offline']);
  assert.deepEqual(carol.save, snapC);
  assert.equal(docOf(w, id).buyer, 'bob', 'bob\'s claim is untouched');
  assert.equal(w.fake.log.filter((c) => c.viewer === 'carol' && c.verb === 'update').length, 0);
  // listOpen from a cache is shown, flagged
  w.fake.inject({ mode: 'cached', verbs: 'query', viewer: 'carol' });
  const lo = await carol.net.listOpen();
  assert.deepEqual([lo.ok, lo.fromCache], [true, true]);
  // a claim that landed unheard; the reconcile read comes from a stale cache: undecided, not refunded
  const id2 = await aliceOffers(w, dan);
  w.fake.inject({ mode: 'applyHang', verbs: 'update', viewer: 'carol' });
  w.fake.inject({ mode: 'hang', verbs: 'get', viewer: 'carol', skip: 1 });
  assert.equal((await carol.net.acceptOffer(carol.save, id2)).pending, true);
  w.fake.clock.advance(T.LEASE_MS + 1000);
  w.fake.inject({ mode: 'cached', verbs: 'get', viewer: 'carol', body: { ...openBody, seller: 'dan' }, times: 2 });
  const r1 = await carol.net.reconcile(carol.save);
  assert.deepEqual([r1.pending, r1.events], [1, []]);
  w.fake.clock.advance(T.LEASE_MS + 1000);
  const r2 = await carol.net.reconcile(carol.save);
  assert.deepEqual([r2.pending, r2.events.map((e) => e.type)], [0, ['bought']]);
  await quiesce(w);
  assert.deepEqual(inventory(w), total);
});

// ---------------------------------------------------------------------------
// Leases running out mid-operation, at production time limits (6 s per call, 20 s lease)
// ---------------------------------------------------------------------------

await test('production time limits: no write, retry included, leaves once the lease has no room for it; a slow local step sends nothing', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 0, cards: { [A]: 1 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 }, timeoutMs: 6000 });
  const carol = w.add('carol', { coins: 9000, cards: { [B]: 1 } });
  const total = inventory(w);
  const id = await aliceOffers(w, alice);
  w.fake.clock.advance(T.LEASE_MS);
  const budget = bob.net.leaseMs - 2 * bob.net.timeoutMs - 1000;
  w.fake.inject({ mode: 'slow', ms: budget - 100, verbs: 'get', viewer: 'bob' }); // the lease read answers just in time
  w.fake.inject({ mode: 'reject', ms: 5900, verbs: 'update', viewer: 'bob' });    // the claim fails after 5.9 s
  w.fake.inject({ mode: 'rejectLate', verbs: 'update', viewer: 'bob' });         // a retry would land late
  const t0 = w.fake.clock.now();
  const rb = await bob.net.acceptOffer(bob.save, id);
  const sent = w.fake.log.filter((c) => c.viewer === 'bob' && c.verb === 'update').map((c) => c.t - t0);
  assert.deepEqual(sent, [budget - 100], 'one claim, sent inside the budget, and no retry past it');
  assert.deepEqual([rb.ok, rb.pending], [false, true]);
  w.fake.clock.set(t0 + bob.net.leaseMs + 200);
  assert.equal((await carol.net.acceptOffer(carol.save, id)).ok, true);
  w.fake.releaseDelayed();
  await quiesce(w);
  assert.deepEqual(inventory(w), total);
  assert.deepEqual([bob.save.cards[A] || 0, carol.save.cards[A] || 0], [0, 1]);
  // the local step (the commit) takes so long that the claim could land after the lease: nothing is sent
  const w2 = world();
  const al = w2.add('alice', { coins: 0, cards: { [A]: 1 } });
  let slow = false;
  const bo = w2.add('bob', { coins: 9000, cards: { [B]: 1 }, timeoutMs: 6000, onCommit: () => { if (slow) { slow = false; w2.fake.clock.advance(9000); } } });
  const id2 = await aliceOffers(w2, al);
  w2.fake.clock.advance(T.LEASE_MS);
  const snap = clone(bo.save);
  slow = true;
  const r2 = await bo.net.acceptOffer(bo.save, id2);
  assert.deepEqual([r2.ok, r2.reason], [false, T.REASONS.failed]);
  assert.equal(w2.fake.log.filter((c) => c.viewer === 'bob' && c.verb === 'update').length, 0);
  assert.deepEqual({ coins: bo.save.coins, cards: bo.save.cards }, { coins: snap.coins, cards: snap.cards });
  assert.deepEqual(bo.save.trade.entries.map((e) => [e.role, e.state]), [['buy', 'refunded']]);
  assert.equal(docOf(w2, id2).status, 'open');
  const l = w2.fake.lease(`market/${id2}`);
  assert.ok(!l || l.expiresAt - w2.fake.clock.now() <= 1000, 'let go at once: nothing of mine is in flight');
});

await test('a lease read answered after the lease ended (a stale answer) writes nothing, for a seller and for a buyer', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 0, cards: { [A]: 2 }, timeoutMs: 3000 });
  const bob = w.add('bob', { coins: 20000, cards: { [B]: 2 } });
  const carol = w.add('carol', { coins: 9000, cards: { [B]: 1 }, timeoutMs: 3000 });
  const total = inventory(w);
  const id = await aliceOffers(w, alice);
  w.fake.clock.advance(T.LEASE_MS);
  // alice cancels: her lease read is served while the offer is open, but the answer comes after her lease
  const gate = w.fake.inject({ mode: 'hold', verbs: 'get', viewer: 'alice' });
  const pc = alice.net.cancelOffer(alice.save, id);
  await w.fake.idle(10);
  w.fake.clock.advance(alice.net.leaseMs + 10);
  const rb = await bob.net.acceptOffer(bob.save, id); // bob takes it meanwhile
  assert.equal(rb.ok, true, rb.reason);
  gate.open();
  const rc = await pc;
  assert.deepEqual([rc.ok, rc.reason], [false, T.REASONS.offline]);
  assert.equal(w.fake.log.filter((c) => c.viewer === 'alice' && c.verb === 'update').length, 0, 'alice wrote nothing');
  assert.deepEqual([docOf(w, id).status, docOf(w, id).buyer], ['taken', 'bob']);
  // carol accepts another offer: her stale read (open) arrives after her lease, bob took it meanwhile
  const id2 = await aliceOffers(w, alice);
  w.fake.clock.advance(T.LEASE_MS);
  const snapC = clone(carol.save);
  const gate2 = w.fake.inject({ mode: 'hold', verbs: 'get', viewer: 'carol' });
  const pa = carol.net.acceptOffer(carol.save, id2);
  await w.fake.idle(10);
  w.fake.clock.advance(carol.net.leaseMs + 10);
  assert.equal((await bob.net.acceptOffer(bob.save, id2)).ok, true);
  gate2.open();
  const ra = await pa;
  assert.equal(ra.ok, false);
  assert.deepEqual(carol.save, snapC);
  assert.equal(docOf(w, id2).buyer, 'bob');
  await quiesce(w);
  assert.deepEqual(inventory(w), total);
  assert.deepEqual([alice.save.cards[B], bob.save.cards[A], carol.save.cards[A] || 0], [2, 2, 0]);
});

await test('the seller cancels while a buyer is mid-claim, and the other way round: one outcome, the right words, nothing lost', async () => {
  { // bob's claim has landed, its answer is held: alice's cancel meets his lease, then hears it was sold
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 1 } });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 }, timeoutMs: 3000 });
    const total = inventory(w);
    const id = await aliceOffers(w, alice);
    w.fake.clock.advance(T.LEASE_MS);
    const gate = w.fake.inject({ mode: 'hold', verbs: 'update', viewer: 'bob' });
    const pb = bob.net.acceptOffer(bob.save, id);
    await w.fake.idle(10);
    const c1 = await alice.net.cancelOffer(alice.save, id);
    assert.deepEqual([c1.ok, c1.reason], [false, T.REASONS.busy]);
    gate.open();
    assert.equal((await pb).ok, true);
    const c2 = await alice.net.cancelOffer(alice.save, id);
    assert.deepEqual([c2.ok, c2.reason], [false, T.REASONS.taken]);
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
    assert.deepEqual([alice.save.cards[B], bob.save.cards[A]], [1, 1]);
  }
  { // alice's cancel has landed, its answer is held: bob hears "이미 끝난 제안이에요", his save untouched
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 1 }, timeoutMs: 3000 });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
    const total = inventory(w);
    const id = await aliceOffers(w, alice);
    w.fake.clock.advance(T.LEASE_MS);
    const gate = w.fake.inject({ mode: 'hold', verbs: 'update', viewer: 'alice' });
    const pc = alice.net.cancelOffer(alice.save, id);
    await w.fake.idle(10);
    const snap = clone(bob.save);
    const rb = await bob.net.acceptOffer(bob.save, id);
    assert.deepEqual([rb.ok, rb.reason], [false, T.REASONS.notOpen]);
    assert.deepEqual(bob.save, snap);
    gate.open();
    assert.equal((await pc).ok, true);
    assert.deepEqual(await bob.net.acceptOffer(bob.save, id).then((r) => [r.ok, r.reason]), [false, T.REASONS.notOpen]);
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
    assert.deepEqual(alice.save.cards, { [A]: 1 });
  }
  { // bob's claim fails twice without landing: his lease runs out before alice may cancel; then both are made whole
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 1 } });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
    const total = inventory(w);
    const id = await aliceOffers(w, alice);
    w.fake.clock.advance(T.LEASE_MS);
    w.fake.inject({ mode: 'reject', verbs: 'update', viewer: 'bob', times: 2 });
    assert.equal((await bob.net.acceptOffer(bob.save, id)).pending, true);
    assert.equal((await alice.net.cancelOffer(alice.save, id)).reason, T.REASONS.busy);
    w.fake.clock.advance(T.LEASE_MS);
    const c = await alice.net.cancelOffer(alice.save, id);
    assert.deepEqual([c.ok, c.refunded], [true, { card: A, coins: 0 }]);
    const r = await bob.net.reconcile(bob.save);
    assert.deepEqual(r.events.map((e) => [e.type, e.reason]), [['buyRefund', 'taken']]);
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
    assert.deepEqual({ coins: bob.save.coins, cards: bob.save.cards }, { coins: 9000, cards: { [B]: 1 } });
  }
});

await test('two devices of the seller settle while one claim answer is held (landed or not yet): paid exactly once', async () => {
  for (const apply of ['now', 'late']) {
    const w = world();
    const pc = w.add('alice', { coins: 1000, cards: { [A]: 1 }, tab: 'pc', timeoutMs: 3000 });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
    const id = await aliceOffers(w, pc);
    const phone = w.add('alice', { tab: 'phone', save: clone(pc.save) }); // a synced copy of the same save
    assert.equal((await bob.net.acceptOffer(bob.save, id)).ok, true);
    w.fake.clock.advance(T.LEASE_MS);
    const base = pc.save.coins + phone.save.coins;
    const gate = w.fake.inject({ mode: 'hold', apply, verbs: 'update', viewer: 'alice' });
    const p1 = pc.net.settle(pc.save);
    await w.fake.idle(10);
    const s2 = await phone.net.settle(phone.save);
    assert.deepEqual(s2.events.filter((e) => e.type === 'sold'), [], `[${apply}] the phone is not paid while the pc holds the claim`);
    gate.open();
    const s1 = await p1;
    assert.deepEqual(s1.events.map((e) => e.type), ['sold']);
    await quiesce(w);
    assert.equal(pc.save.coins + phone.save.coins - base, 5000, `[${apply}] paid once in total`);
    assert.equal((pc.save.cards[B] || 0) + (phone.save.cards[B] || 0), 1);
    assert.deepEqual([pc, phone].map((p) => p.save.trade.entries.find((e) => e.id === id).state).sort(), ['closed', 'done']);
  }
});

// ---------------------------------------------------------------------------
// Every crash point, enumerated
// ---------------------------------------------------------------------------

/** alice settles many offers at once: two taken (bob, carol), one expired, one cancelled on her phone. */
SCENARIOS.settleMany = {
  victim: 'alice',
  setup: (P) => { // before the count: alice has more to offer
    P.alice.save.cards[A] = 6;
    P.alice.persisted = clone(P.alice.save);
  },
  pre: async (w, P) => {
    const o1 = await aliceOffers(w, P.alice, { card: A, coins: 100 }, { card: B, coins: 1000 });
    const o2 = await aliceOffers(w, P.alice, { card: A, coins: 0 }, { card: null, coins: 700 });
    const o3 = await aliceOffers(w, P.alice, { card: A, coins: 50 }, { card: B, coins: 0 });
    assert.equal((await P.bob.net.acceptOffer(P.bob.save, o1)).ok, true);
    assert.equal((await P.carol.net.acceptOffer(P.carol.save, o2)).ok, true);
    w.fake.clock.advance(T.OFFER_TTL_MS); // o3 expires
    P.id = o1;
  },
  op: (P) => P.alice.net.settle(P.alice.save),
};

async function commitsOf(name) {
  const w = world();
  const P = cast(w);
  if (SCENARIOS[name].setup) SCENARIOS[name].setup(P);
  await SCENARIOS[name].pre(w, P);
  w.fake.clock.advance(T.LEASE_MS);
  const v = P[SCENARIOS[name].victim];
  const before = v.commits;
  const r = await SCENARIOS[name].op(P);
  assert.equal(r.ok, true, `${name} runs clean`);
  return v.commits - before;
}

await test('crash at every commit of every operation, then crash again while recovering: nothing duplicated or lost', async () => {
  let runs = 0;
  for (const name of Object.keys(SCENARIOS)) {
    const n = await commitsOf(name);
    assert.ok(n >= 2, `${name}: ${n} commits`);
    for (let k = 1; k <= n; k++) {
      for (const mode of ['before', 'after']) {
        for (const again of [null, 'before', 'after']) {
          const w = world();
          const P = cast(w);
          if (SCENARIOS[name].setup) SCENARIOS[name].setup(P);
          const total = inventory(w);
          await SCENARIOS[name].pre(w, P);
          w.fake.clock.advance(T.LEASE_MS);
          const v = P[SCENARIOS[name].victim];
          v.crash(k, mode);
          const r = await SCENARIOS[name].op(P);
          assert.equal(typeof r.ok, 'boolean');
          assert.ok(v.dead, `${name}: commit ${k} happened`);
          const q = v.restart();
          if (again) q.crash(1, again); // the first commit of the recovery crashes too
          try {
            await quiesce(w);
            assert.deepEqual(inventory(w), total);
            (SCENARIOS[name].whole || tradeWhole)(w, current(w, P));
          } catch (e) {
            console.error(`  in: ${name} / commit ${k} ${mode} / again ${again}`);
            throw e;
          }
          runs += 1;
        }
      }
    }
  }
  assert.ok(runs >= 60, `${runs} runs`);
});

await test('the process dies while waiting for any one of its db calls (landed, landing later, or lost): nothing duplicated or lost', async () => {
  let runs = 0;
  for (const name of Object.keys(SCENARIOS)) {
    // the victim's calls during a clean run of the operation
    const probe = world();
    const PP = cast(probe);
    if (SCENARIOS[name].setup) SCENARIOS[name].setup(PP);
    await SCENARIOS[name].pre(probe, PP);
    probe.fake.clock.advance(T.LEASE_MS);
    const mark = probe.fake.log.length;
    await SCENARIOS[name].op(PP);
    const calls = probe.fake.log.slice(mark).filter((c) => c.viewer === SCENARIOS[name].victim).map((c) => c.verb);
    for (let k = 0; k < calls.length; k++) {
      const verb = calls[k];
      const skip = calls.slice(0, k).filter((x) => x === verb).length;
      for (const fate of ['landed', 'late', 'lost']) {
        const w = world();
        const P = cast(w);
        if (SCENARIOS[name].setup) SCENARIOS[name].setup(P);
        const total = inventory(w);
        await SCENARIOS[name].pre(w, P);
        w.fake.clock.advance(T.LEASE_MS);
        const v = P[SCENARIOS[name].victim];
        const gate = w.fake.inject({ mode: 'hold', apply: fate === 'landed' ? 'now' : 'late', verbs: verb, viewer: v.uid, skip });
        const pending = SCENARIOS[name].op(P); // never awaited: the process dies inside it
        for (let i = 0; i < 50 && !gate.fired; i++) await w.fake.idle(1);
        assert.equal(gate.fired, 1, `[${name}] call ${k} (${verb}) was made`);
        await w.fake.idle(3);
        P[SCENARIOS[name].victim] = v.restart(); // killed: it sends nothing more
        if (fate !== 'lost') gate.open(); // in flight: it lands now, inside the old lease
        await w.fake.idle(3);
        void pending;
        try {
          await quiesce(w);
          assert.deepEqual(inventory(w), total);
          (SCENARIOS[name].whole || tradeWhole)(w, current(w, P));
        } catch (e) {
          console.error(`  in: ${name} / dies awaiting call ${k} (${verb}) / ${fate}`);
          throw e;
        }
        runs += 1;
      }
    }
  }
  assert.ok(runs >= 80, `${runs} runs`);
});

// ---------------------------------------------------------------------------
// Clocks
// ---------------------------------------------------------------------------

await test('clock skew: expiry, offer life and waiting follow the store\'s clock, not the device\'s', async () => {
  const H = 3600_000;
  // a buyer whose clock is an hour behind cannot take an offer that expired 10 minutes ago;
  // one whose clock is an hour ahead can still take one with 10 minutes left
  for (const [skew, after, ok] of [[-H, T.OFFER_TTL_MS + 600_000, false], [H, T.OFFER_TTL_MS - 600_000, true]]) {
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 1 } });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 }, skew });
    const id = await aliceOffers(w, alice);
    w.fake.clock.advance(after);
    const r = await bob.net.acceptOffer(bob.save, id);
    assert.equal(r.ok, ok, `skew ${skew}: ${r.reason}`);
    if (!ok) assert.equal(r.reason, T.REASONS.expired);
  }
  // the deadline is exact on the store's clock, for skewed devices too
  for (const skew of [-5 * H, 0, 7 * H]) {
    for (const [delta, ok] of [[-1, true], [0, false]]) {
      const w = world();
      const alice = w.add('alice', { coins: 0, cards: { [A]: 1 }, skew: -skew });
      const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 }, skew });
      const id = await aliceOffers(w, alice);
      const doc = docOf(w, id);
      assert.equal(doc.createdAt, w.fake.clock.now(), 'createdAt is the store\'s time');
      assert.equal(doc.expiresAt - doc.createdAt, T.OFFER_TTL_MS);
      await bob.net.listOpen();
      w.fake.clock.set(doc.expiresAt + delta);
      const r = await bob.net.acceptOffer(bob.save, id);
      assert.equal(r.ok, ok, `skew ${skew}, ${delta} ms from the deadline: ${r.reason}`);
    }
  }
  // a seller whose clock is two days behind still posts an offer that lives 3 days for everyone, and her
  // settle refunds it when it really expires (not two days late)
  {
    const w = world();
    const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 }, skew: -2 * 24 * H });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
    const total = inventory(w);
    const id = await aliceOffers(w, alice);
    w.fake.clock.advance(25 * H);
    assert.deepEqual((await bob.net.listOpen()).offers.map((o) => o.id), [id], 'still listed a day later');
    w.fake.clock.advance(T.OFFER_TTL_MS - 25 * H);
    const s = await alice.net.settle(alice.save);
    assert.deepEqual(s.events.map((e) => [e.type, e.reason]), [['refund', 'expired']]);
    assert.deepEqual(inventory(w), total);
  }
  // a device whose clock is 14 minutes fast, freshly started (it has not learned the store's clock yet),
  // still waits out a lease another device just let go of, instead of giving up
  {
    const w = world();
    const pc = w.add('alice', { coins: 1000, cards: { [A]: 1 }, tab: 'pc' });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
    const id = await aliceOffers(w, pc);
    const phone = w.add('alice', { tab: 'phone', save: clone(pc.save), skew: 14 * 60_000 });
    assert.equal((await bob.net.acceptOffer(bob.save, id)).ok, true); // bob lets his lease go (1 s)
    const s = await phone.net.settle(phone.save);
    assert.deepEqual([s.events.map((e) => e.type), s.pending], [['sold'], 0]);
  }
});

await test('waiting out a short lease allows for the error of the clock estimate (learned from a slow round trip)', async () => {
  const w = world();
  const pc = w.add('alice', { coins: 1000, cards: { [A]: 1 }, tab: 'pc' });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
  const id = await aliceOffers(w, pc);
  const phone = w.add('alice', { tab: 'phone', save: clone(pc.save) });
  // the phone's first lease comes back after 1.2 s: its estimate of the store's clock is off by up to 0.6 s
  w.fake.inject({ mode: 'slow', ms: 1200, verbs: 'acquire', viewer: 'alice' });
  assert.equal((await phone.net.cancelOffer(phone.save, 'o-none-aaaaaaaaaa')).reason, T.REASONS.notFound);
  assert.equal((await bob.net.acceptOffer(bob.save, id)).ok, true); // bob lets his lease go (1 s)
  const s = await phone.net.settle(phone.save);
  assert.deepEqual([s.events.map((e) => e.type), s.pending], [['sold'], 0], 'it waited long enough, once');
});

await test('a wall clock set back mid-claim does not stretch the lease (lease ages use the monotonic clock)', async () => {
  const w = world();
  let jump = 0;
  const alice = w.add('alice', { coins: 0, cards: { [A]: 1 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 }, skew: () => jump });
  const id = await aliceOffers(w, alice);
  w.fake.clock.advance(T.LEASE_MS);
  const budget = bob.net.leaseMs - 2 * bob.net.timeoutMs - 1000;
  // bob's lease read comes back too late to write, and right then his device clock is set back an hour
  w.fake.inject({ mode: 'tap', ms: budget + 50, verbs: 'get', viewer: 'bob', fn: () => { jump = -3600_000; } });
  const snap = clone(bob.save);
  const r = await bob.net.acceptOffer(bob.save, id);
  assert.deepEqual([r.ok, r.reason], [false, T.REASONS.offline]);
  assert.deepEqual(bob.save, snap);
  assert.equal(w.fake.log.filter((c) => c.viewer === 'bob' && c.verb === 'update').length, 0, 'no claim was sent');
  assert.equal(docOf(w, id).status, 'open');
});

await test('duplicate offer ids from a broken random source never overwrite an offer or a ledger entry', async () => {
  const w = world();
  const fixed = () => 0.5;
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 3 }, rng: fixed });
  const bob = w.add('bob', { coins: 1000, cards: { [B]: 3 }, rng: fixed });
  const total = inventory(w);
  const a1 = await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: B, coins: 1 });
  const a2 = await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: B, coins: 2 });
  assert.ok(a1.ok && a2.ok && a1.offer.id !== a2.offer.id, 'one device, one millisecond: two ids');
  // another device with the same broken random source mints alice's first id: refused, nothing moves
  const snapB = clone(bob.save);
  const b1 = await bob.net.postOffer(bob.save, { card: B, coins: 0 }, { card: A, coins: 1 });
  assert.deepEqual([b1.ok, b1.reason], [false, T.REASONS.failed]);
  assert.deepEqual(bob.save, snapB);
  assert.deepEqual(docOf(w, a1.offer.id).want, { card: B, coins: 1 }, 'alice\'s offer is untouched');
  // an id that is already in the ledger (its document gone) is never minted over it
  w.fake.clock.advance(60_000);
  const dan = w.add('dan', { coins: 1000, cards: { [A]: 2 }, rng: fixed });
  const clash = `o-${w.fake.clock.now().toString(36).padStart(8, '0').slice(-10)}-${'i'.repeat(8)}1`;
  dan.save.coins -= 300;
  dan.save.cards[A] -= 1;
  dan.save.trade.entries.push({ id: clash, role: 'sell', state: 'open', give: { card: A, coins: 300 }, want: { card: B, coins: 0 }, seller: 'dan', by: 'dan', token: 'd.tok.1.abcdefgh', post: 'd.tok.1.abcdefgh', at: 1, upd: 1 });
  const d1 = await dan.net.postOffer(dan.save, { card: A, coins: 0 }, { card: B, coins: 0 });
  assert.equal(d1.ok, true, d1.reason);
  assert.notEqual(d1.offer.id, clash);
  assert.deepEqual(dan.save.trade.entries.find((e) => e.id === clash).give, { card: A, coins: 300 }, 'the old escrow is still recorded');
  assert.deepEqual(inventory(w).coins, total.coins + 1000 - 300, 'only the hand-made escrow is outside the count');
});

// ---------------------------------------------------------------------------
// Hostile data, missing ids, shared saves, housekeeping
// ---------------------------------------------------------------------------

await test('hostile shared documents: mutated fields, prototype names and "__proto__" keys are ignored everywhere', async () => {
  const R = mulberry32(99);
  const junk = [undefined, null, true, false, 0, -1, 1.5, 1e21, NaN, Infinity, '', 'x', 'open', '1', [], [1], {}, { card: 'KH01-0' },
    '__proto__', 'constructor', 'toString', 'KH01-0', 'o-abcd-efghijkl', 'a.b.c.defgh', 'x'.repeat(5000)];
  const fields = ['v', 'seller', 'sellerName', 'give', 'want', 'status', 'buyer', 'createdAt', 'expiresAt', 'takenAt', 'doneAt', 'cancelledAt',
    'reason', 'postTok', 'claimTok', 'doneTok', 'refundTok'];
  let accepted = 0;
  for (let i = 0; i < 3000; i++) {
    const raw = clone(goodDoc(i % 3 === 0 ? { status: 'taken', buyer: 'bob', claimTok: 'b.tok.1.abcdefgh', takenAt: 5 } : {}));
    for (let j = 0, n = 1 + Math.floor(R() * 3); j < n; j++) {
      const f = fields[Math.floor(R() * fields.length)];
      const v = junk[Math.floor(R() * junk.length)];
      if ((f === 'give' || f === 'want') && R() < 0.6) raw[f] = { card: R() < 0.5 ? v : raw[f].card, coins: R() < 0.5 ? v : raw[f].coins };
      else raw[f] = v;
    }
    let o;
    assert.doesNotThrow(() => { o = T.validOffer(OID, raw); });
    if (!o) continue;
    accepted += 1;
    const tag = JSON.stringify(raw).slice(0, 300);
    assert.ok(T.isUid(o.seller) && T.STATUSES.includes(o.status), tag);
    for (const side of [o.give, o.want]) {
      assert.ok(side.card === null || T.isCardId(side.card), tag);
      assert.ok(Number.isInteger(side.coins) && side.coins >= 0 && side.coins <= T.COIN_CAP, tag);
      assert.ok(side.card !== null || side.coins > 0, tag);
    }
    assert.ok((o.give.card !== null || o.want.card !== null) && o.give.card !== o.want.card, tag);
    assert.ok(o.expiresAt > o.createdAt && o.expiresAt - o.createdAt <= T.OFFER_TTL_MS + 60000, tag);
    if (o.status === 'open') assert.ok(o.buyer === null && o.claimTok === null, tag);
    if (o.status !== 'open' && o.status !== 'cancelled') assert.ok(T.isUid(o.buyer) && o.buyer !== o.seller && o.claimTok, tag);
    assert.equal('sellerName' in o, false, tag);
  }
  assert.ok(accepted > 100, `${accepted} harmless mutations accepted`);
  for (const x of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf', '__defineGetter__']) {
    assert.equal(T.isCardId(x), false, x);
    assert.equal(T.isUid(x), false, x);
  }
  assert.equal(T.validOffer(OID, goodDoc({ give: { card: 'constructor', coins: 0 } })), null);
  assert.equal(T.validOffer(OID, goodDoc({ seller: '__proto__' })), null);
  assert.equal(T.validOffer(OID, JSON.parse(`{"__proto__": ${JSON.stringify(goodDoc())}}`)), null, 'fields under "__proto__" are not fields');
  assert.equal(T.normItems({ card: 'toString', coins: 1 }), null);
  assert.deepEqual(T.normalizeLedger({ entries: [{ id: 'o-aaaa-bbbbbbbbbb', role: 'sell', state: 'refunded', give: { card: '__proto__', coins: 0 }, want: { card: B, coins: 0 } }] }), T.emptyLedger());

  const w = world();
  const known = (c) => c !== 'NOPE-9';
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 }, isCard: known });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 2 }, isCard: known });
  const good = await aliceOffers(w, alice);
  const t = w.fake.clock.now();
  const base = goodDoc({ createdAt: t, expiresAt: t + T.OFFER_TTL_MS, seller: 'carol' });
  const hostile = {
    'o-hos1-aaaaaaaaaa': { ...base, give: { card: 'constructor', coins: 0 } },
    'o-hos2-aaaaaaaaaa': { ...base, want: { card: '__proto__', coins: 0 } },
    'o-hos3-aaaaaaaaaa': { ...base, seller: 'constructor' },
    'o-hos4-aaaaaaaaaa': { ...base, give: { card: A, coins: -100 } },
    'o-hos5-aaaaaaaaaa': { ...base, want: { card: B, coins: 1e15 } },
    'o-hos6-aaaaaaaaaa': { ...base, want: { card: B, coins: 0.5 } },
    'o-hos7-aaaaaaaaaa': { ...base, status: ['open'] },
    'o-hos8-aaaaaaaaaa': { ...base, status: 'Open' },
    'o-hos9-aaaaaaaaaa': { ...base, createdAt: t + 0.5 },
    'o-hosa-aaaaaaaaaa': { ...base, give: { card: 'NOPE-9', coins: 0 } }, // a card this game does not know
    // forged on alice's name: would refund 99,999 coins and a "constructor" card into her save
    'o-hosb-aaaaaaaaaa': { ...base, seller: 'alice', status: 'cancelled', give: { card: 'constructor', coins: 99999 } },
  };
  for (const [id, body] of Object.entries(hostile)) w.fake.put(`market/${id}`, body);
  w.fake.putRaw('market/o-hosc-aaaaaaaaaa', JSON.parse(`{"__proto__": ${JSON.stringify(base)}, "v": 1}`));
  const ids = [...Object.keys(hostile), 'o-hosc-aaaaaaaaaa'];
  assert.deepEqual((await bob.net.listOpen()).offers.map((o) => o.id), [good]);
  const snapA = clone(alice.save);
  const snapB = clone(bob.save);
  for (const id of ids) {
    const r = await bob.net.acceptOffer(bob.save, id);
    assert.equal(r.ok, false, id);
    assert.ok([T.REASONS.notFound, T.REASONS.badCard].includes(r.reason), `${id}: ${r.reason}`);
    assert.equal((await alice.net.cancelOffer(alice.save, id)).ok, false, id);
  }
  const s = await alice.net.settle(alice.save);
  assert.deepEqual([s.ok, s.events], [true, []]);
  assert.deepEqual([alice.save, bob.save], [snapA, snapB]);
  assert.deepEqual(Object.keys(bob.save.cards).filter((k) => !T.isCardId(k)), []);
  let seen = null;
  const stop = bob.net.watch((v) => { seen = v; });
  await w.fake.idle();
  assert.deepEqual(seen.open.map((o) => o.id), [good]);
  stop();
});

await test('a viewer with no usable id: every trade is refused, nothing is written, the market can still be read', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
  const id = await aliceOffers(w, alice);
  for (const bad of [null, undefined, '', 'a b', 'x|y', 42, 'constructor', '__proto__', 'x'.repeat(201), {}]) {
    const save = { coins: 9000, cards: { [B]: 2 }, bestXI: [], trade: T.emptyLedger() };
    const snap = clone(save);
    let commits = 0;
    const net = T.createTradeNet({ db: w.fake.forViewer('nobody'), uid: bad, now: w.fake.clock.now, mono: w.fake.clock.now, bank, ledger: (s) => s.trade, commit: () => { commits += 1; }, timeoutMs: 40 });
    const tag = JSON.stringify(bad);
    assert.deepEqual([net.status(), net.uid], ['unavailable', null], tag);
    const mark = w.fake.log.length;
    const rs = [await net.postOffer(save, { card: B, coins: 0 }, { card: A, coins: 0 }), await net.acceptOffer(save, id), await net.cancelOffer(save, id), await net.settle(save), await net.reconcile(save)];
    for (const r of rs) assert.deepEqual([r.ok, r.reason], [false, T.REASONS.noUser], tag);
    assert.deepEqual(w.fake.log.slice(mark), [], `${tag}: not even a read for a trade`);
    const lo = await net.listOpen();
    assert.deepEqual([lo.ok, lo.offers.map((o) => o.id)], [true, [id]], tag);
    assert.deepEqual(await net.listMine().then((r) => [r.ok, r.reason]), [false, T.REASONS.noUser]);
    let seen = null;
    const stop = net.watch((v) => { seen = v; });
    await w.fake.idle();
    assert.deepEqual([seen.open.map((o) => o.id), seen.mine], [[id], []], tag);
    stop();
    assert.deepEqual([net.escrow(save), net.pendingCount(save), commits], [[], 0, 0], tag);
    assert.deepEqual(save, snap, tag);
    assert.equal(w.fake.log.slice(mark).filter((c) => c.verb !== 'query' && c.verb !== 'listen').length, 0, tag);
  }
});

/** A second account signing in on the same browser: the same save (localStorage) and storage. */
function accountOn(w, p, uid) {
  return T.createTradeNet({
    db: w.fake.forViewer(uid), uid, now: w.fake.clock.now, mono: w.fake.clock.now, bank, ledger: (s) => s.trade,
    commit: () => p.commit(), timeoutMs: 40, tabId: 'x', rng: mulberry32((seedN += 1)),
    sleep: async (ms) => { w.fake.clock.advance(ms); await new Promise((r) => setImmediate(r)); },
  });
}

await test('two accounts on one browser share one save: an unfinished step is decided for the account that took it', async () => {
  { // alice's post landed unheard; bob signs in on the same browser and reconciles it
    const w = world();
    const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
    const carol = w.add('carol', { coins: 9000, cards: { [B]: 1 } });
    const total = inventory(w);
    FAULTS['write applied, then silence'](w, alice);
    assert.equal((await alice.net.postOffer(alice.save, { card: A, coins: 300 }, { card: B, coins: 0 })).pending, true);
    w.fake.clearFaults();
    w.fake.clock.advance(T.LEASE_MS + 1000);
    const bobNet = accountOn(w, alice, 'bob');
    const rec = await bobNet.reconcile(alice.save);
    assert.deepEqual([rec.pending, rec.events], [0, []], 'alice\'s offer stands: no refund on bob\'s word');
    assert.deepEqual(bobNet.escrow(alice.save).map((e) => [e.state, e.mine]), [['open', false]]);
    assert.deepEqual((await bobNet.settle(alice.save)).events, [], 'bob\'s settle leaves alice\'s offer alone');
    const id = w.fake.paths('market/')[0].split('/')[1];
    assert.equal((await carol.net.acceptOffer(carol.save, id)).ok, true);
    await quiesce(w); // alice signs in again and is paid
    assert.deepEqual(inventory(w), total);
    assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards }, { coins: 700, cards: { [B]: 1 } });
  }
  { // alice's claim landed unheard; bob reconciles it on the same save: the card arrives, no refund
    const w = world();
    const dan = w.add('dan', { coins: 0, cards: { [A]: 1 } });
    const alice = w.add('alice', { coins: 9000, cards: { [B]: 1 } });
    const total = inventory(w);
    const id = await aliceOffers(w, dan);
    w.fake.clock.advance(T.LEASE_MS);
    FAULTS['write applied, then silence'](w, alice);
    assert.equal((await alice.net.acceptOffer(alice.save, id)).pending, true);
    w.fake.clearFaults();
    w.fake.clock.advance(T.LEASE_MS + 1000);
    const rec = await accountOn(w, alice, 'bob').reconcile(alice.save);
    assert.deepEqual(rec.events.map((e) => e.type), ['bought']);
    assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards }, { coins: 4000, cards: { [A]: 1 } });
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
  }
  { // alice's five open offers on the shared save do not count against bob's five
    const w = world();
    const alice = w.add('alice', { coins: 1000, cards: { [A]: 6 } });
    for (let i = 0; i < T.MAX_OPEN; i++) await aliceOffers(w, alice, { card: A, coins: 0 }, { card: B, coins: i + 1 });
    assert.equal((await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: B, coins: 99 })).reason, T.REASONS.maxOpen);
    const r = await accountOn(w, alice, 'bob').postOffer(alice.save, { card: A, coins: 0 }, { card: B, coins: 99 });
    assert.equal(r.ok, true, r.reason);
  }
});

await test('pruning never deletes the proof an unfinished step still needs (mine, or another device\'s)', async () => {
  { // my own cancel landed unheard; 8 days on, my reconcile cannot get the lease but my settle runs: kept
    const w = world();
    const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
    const total = inventory(w);
    const id = await aliceOffers(w, alice, { card: A, coins: 300 }, { card: B, coins: 0 });
    w.fake.clock.advance(T.LEASE_MS);
    FAULTS['write applied, then silence'](w, alice);
    assert.equal((await alice.net.cancelOffer(alice.save, id)).pending, true);
    w.fake.clearFaults();
    w.fake.clock.advance(T.PRUNE_MS + T.LEASE_MS);
    w.fake.inject({ mode: 'hang', verbs: 'acquire', viewer: 'alice' });
    await alice.net.settle(alice.save);
    assert.ok(w.fake.peek(`market/${id}`), 'kept while my step on it is undecided');
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
    assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards }, { coins: 1000, cards: { [A]: 1 } });
    assert.equal(w.fake.peek(`market/${id}`), undefined, 'decided, posted and finished here, a week old: pruned');
  }
  { // the phone's cancel landed but the phone died before its refund; the pc settles daily for 9 days
    const w = world();
    const phone = w.add('alice', { coins: 1000, cards: { [A]: 1 }, tab: 'phone' });
    const pc = w.add('alice', { coins: 0, tab: 'pc' });
    const total = inventory(w);
    const id = await aliceOffers(w, phone, { card: A, coins: 300 }, { card: B, coins: 0 });
    w.fake.clock.advance(T.LEASE_MS);
    phone.crash(2, 'before');
    assert.equal((await phone.net.cancelOffer(phone.save, id)).ok, false);
    assert.ok(phone.dead);
    for (let day = 0; day < 9; day++) {
      w.fake.clock.advance(24 * 3600_000);
      await pc.net.settle(pc.save);
    }
    assert.ok(w.fake.peek(`market/${id}`), 'the pc did not post or finish it: kept for LEDGER_KEEP_MS');
    const back = phone.restart();
    assert.deepEqual((await back.net.reconcile(back.save)).events.map((e) => e.type), ['refund']);
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
  }
  { // the phone's post landed but its "open" commit was lost; the pc refunds the expired offer from the
    // document (it never had it in its ledger) and must not prune it while the phone may still decide its post
    const w = world();
    const phone = w.add('alice', { coins: 1000, cards: {}, tab: 'phone' });
    const pc = w.add('alice', { coins: 0, tab: 'pc' });
    const total = inventory(w);
    phone.crash(2, 'before');
    assert.equal((await phone.net.postOffer(phone.save, { card: null, coins: 700 }, { card: B, coins: 0 })).ok, true);
    assert.ok(phone.dead);
    const id = w.fake.paths('market/')[0].split('/')[1];
    w.fake.clock.advance(T.OFFER_TTL_MS);
    assert.deepEqual((await pc.net.settle(pc.save)).events.map((e) => [e.type, e.reason]), [['refund', 'expired']]);
    for (let day = 0; day < 9; day++) {
      w.fake.clock.advance(24 * 3600_000);
      await pc.net.settle(pc.save);
    }
    assert.ok(w.fake.peek(`market/${id}`), 'kept: the pc did not post it');
    const back = phone.restart();
    assert.deepEqual((await back.net.reconcile(back.save)).events, [], 'the post is confirmed, not refunded');
    assert.deepEqual((await back.net.settle(back.save)).events.map((e) => e.type), ['closed']);
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
    w.fake.clock.advance(T.LEDGER_KEEP_MS);
    await w.players[1].net.settle(w.players[1].save);
    assert.equal(w.fake.peek(`market/${id}`), undefined, 'pruned in the end');
  }
});

await test('a view-only viewer whose lease is granted but whose writes are refused: readonly, refunded at once, nothing else moves', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
  const id = await aliceOffers(w, alice);
  const docBefore = w.fake.peek(`market/${id}`);
  const vic = w.add('vic', { coins: 9000, cards: { [B]: 1, [A]: 1 }, level: 'view', acquire: 'grant' });
  const before = { coins: vic.save.coins, cards: clone(vic.save.cards) };
  const acc = await vic.net.acceptOffer(vic.save, id);
  assert.deepEqual([acc.ok, acc.reason, vic.net.status()], [false, T.REASONS.readonly, 'readonly']);
  const post = await vic.net.postOffer(vic.save, { card: A, coins: 0 }, { card: B, coins: 1 });
  assert.deepEqual([post.ok, post.reason], [false, T.REASONS.readonly]);
  assert.deepEqual({ coins: vic.save.coins, cards: vic.save.cards }, before);
  assert.deepEqual({ coins: vic.persisted.coins, cards: vic.persisted.cards }, before);
  assert.deepEqual(vic.save.trade.entries.map((e) => [e.role, e.state]), [['buy', 'refunded']]);
  assert.deepEqual(w.fake.peek(`market/${id}`), docBefore);
  const l = w.fake.lease(`market/${id}`);
  assert.ok(!l || l.expiresAt - w.fake.clock.now() <= 1000, 'the lease is let go');
  assert.equal((await w.add('bob', { coins: 9000, cards: { [B]: 1 } }).net.acceptOffer(w.players.at(-1).save, id)).ok, true);
  // posting first: the refused create says "no write access" too, and gives everything back
  const uma = w.add('uma', { coins: 500, cards: { [A]: 1 }, level: 'view', acquire: 'grant' });
  const p2 = await uma.net.postOffer(uma.save, { card: A, coins: 100 }, { card: B, coins: 0 });
  assert.deepEqual([p2.ok, p2.reason, uma.net.status()], [false, T.REASONS.readonly, 'readonly']);
  assert.deepEqual({ coins: uma.save.coins, cards: uma.save.cards }, { coins: 500, cards: { [A]: 1 } });
  assert.deepEqual(uma.save.trade.entries.map((e) => [e.role, e.state]), [['sell', 'refunded']]);
  assert.equal(w.fake.paths('market/').length, 1, 'no document was created');
});

// ---------------------------------------------------------------------------
// Chaos: random concurrent operations, faults on any call, crashes, clocks, devices, accounts
// ---------------------------------------------------------------------------

/**
 * One seeded run. Devices: alice's pc and phone (separate saves, the phone's clock may be hours
 * off), a browser shared by bob and dave (accounts switch), carol (her view shows her own writes),
 * plus a view-only viewer and one with no id who must never change anything. Faults fire on any
 * verb; processes crash at random commits; hostile documents appear; time jumps past leases,
 * expiry and pruning. Then everyone comes back online: every card and coin must still exist once.
 * 강화 stars: each starred card has its stars in exactly one save at the start (so no save can ever
 * receive stars on a card it already has stars on), and sellers often list such a card WITH its
 * stars - so the stars per card must still add up exactly: never in two saves from one listing.
 * The timing assumption is kept: late writes land before their sender's lease could have run out.
 */
async function chaos(seed, { steps = 30 } = {}) {
  const R = mulberry32(seed);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const fake = createFakeDb();
  const trace = [];
  let gen = 0;
  const CARDS = [A, 'KH01-1', B, 'SY02-2', 'PP04-3'];
  function device(name, accounts, save, opts = {}) {
    const d = { name, accounts, uid: accounts[0], save, persisted: clone(save), dead: false, crashAt: 0, commits: 0, opts };
    d.commit = () => {
      d.commits += 1;
      if (d.dead) throw new Error('dead');
      if (d.crashAt && d.commits >= d.crashAt) {
        if (d.crashMode === 'after') d.persisted = clone(d.save);
        d.dead = true;
        throw new Error('crash');
      }
      d.persisted = clone(d.save);
    };
    d.boot = () => {
      gen += 1;
      d.net = T.createTradeNet({
        db: fake.forViewer(d.uid || 'anon', { latency: !!opts.latency, level: opts.level || 'interact' }),
        uid: d.uid, now: () => fake.clock.now() + (opts.skew || 0), mono: fake.clock.now,
        bank, ledger: (s) => s.trade, commit: () => d.commit(), timeoutMs: 30, tabId: `${name}${gen}`,
        rng: mulberry32(seed * 131 + gen),
        sleep: async (ms) => { fake.clock.advance(ms); await new Promise((r) => setImmediate(r)); },
      });
    };
    d.restart = () => {
      const s = clone(d.persisted);
      s.trade = T.normalizeLedger(s.trade);
      Object.assign(d, { save: s, dead: false, crashAt: 0 });
      d.boot();
    };
    d.switchTo = (uid) => { d.uid = uid; d.boot(); };
    d.boot();
    return d;
  }
  const S = (coins, cards, bestXI = [], enh = {}) => ({ coins, cards, bestXI, enh, trade: T.emptyLedger() });
  // stars: PP04-3 ★2 (apc's only copy: it goes only with them), KH01-1 ★4 (apc's 베스트 VII card: never goes),
  // B ★3 (bob's browser, two copies: a plain copy or one with the stars); nobody else has stars on these
  const devices = [
    device('apc', ['alice'], S(20000, { [A]: 2, 'KH01-1': 1, 'PP04-3': 1 }, ['KH01-1'], { 'PP04-3': 2, 'KH01-1': 4 })),
    device('aph', ['alice'], S(5000, { [A]: 1 }), { skew: R() < 0.5 ? Math.floor((R() - 0.5) * 8 * 3600_000) : 0 }),
    device('bob', ['bob', 'dave'], S(20000, { [B]: 2, 'SY02-2': 1 }, ['SY02-2'], { [B]: 3 }), { skew: R() < 0.5 ? Math.floor((R() - 0.5) * 6 * 3600_000) : 0 }),
    device('car', ['carol'], S(20000, { [B]: 1, 'PP04-3': 1 }), { latency: true }),
  ];
  const outsiders = [device('vic', ['vic'], S(9000, { [B]: 1, [A]: 1 }, [], { [A]: 1 }), { level: 'view' }), device('anon', [null], S(9000, { 'PP04-3': 1 }))];
  const outsiderStart = outsiders.map((d) => clone({ coins: d.save.coins, cards: d.save.cards, enh: d.save.enh }));
  const count = () => {
    const inv = { coins: 0, cards: {}, stars: {} };
    const add = (c, n) => { inv.cards[c] = (inv.cards[c] || 0) + n; };
    const star = (c, n) => { inv.stars[c] = (inv.stars[c] || 0) + n; };
    for (const d of devices) {
      inv.coins += d.save.coins;
      for (const [c, n] of Object.entries(d.save.cards)) add(c, n);
      for (const [c, n] of Object.entries(d.save.enh || {})) star(c, n);
    }
    for (const o of openDocs({ fake })) {
      inv.coins += o.give.coins;
      if (o.give.card) add(o.give.card, 1);
      if (o.give.enh) star(o.give.card, o.give.enh);
    }
    for (const k of Object.keys(inv.cards)) if (!inv.cards[k]) delete inv.cards[k];
    for (const k of Object.keys(inv.stars)) if (!inv.stars[k]) delete inv.stars[k];
    return inv;
  };
  const total = count();
  const FAULT_MODES = ['reject', 'hang', 'applyReject', 'applyHang', 'delay', 'rejectLate', 'slow', 'cached', 'quota'];
  const VERBS = ['acquire', 'get', 'set', 'update', 'query', 'delete'];
  const stats = { starPosts: 0, starBuys: 0 };
  let junkN = 0;
  async function act(d) {
    const kind = pick(['post', 'post', 'accept', 'accept', 'accept', 'cancel', 'settle', 'reconcile']);
    const open = openDocs({ fake });
    if (kind === 'post') {
      const own = Object.keys(d.save.cards);
      const giveCard = R() < 0.8 && own.length ? pick(own) : null;
      const wantCard = R() < 0.6 || !giveCard ? pick(CARDS) : null;
      const give = { card: giveCard, coins: R() < 0.5 ? Math.floor(R() * 3000) : 0 };
      // a starred card: usually WITH its stars (now and then a stale level, which the bank refuses), else a plain copy
      const stars = giveCard ? lvl(d.save, giveCard) : 0;
      if (stars && R() < 0.7) give.enh = R() < 0.9 ? stars : stars + 1;
      const want = { card: wantCard === giveCard ? null : wantCard, coins: R() < 0.5 ? Math.floor(R() * 3000) : 0 };
      const r = await d.net.postOffer(d.save, give, want);
      if (r.ok && r.offer.give.enh) stats.starPosts += 1;
      return `${d.name}/${d.uid} post${give.enh ? ` ★${give.enh}` : ''} -> ${r.ok ? r.offer.id : r.reason}`;
    }
    if (kind === 'accept') {
      const ids = [...open.map((o) => o.id), ...fake.paths('market/o-junk').map((x) => x.split('/')[1])];
      if (!ids.length) return `${d.name} accept: none`;
      const id = pick(ids);
      const r = await d.net.acceptOffer(d.save, id);
      if (r.ok && r.got.enh) stats.starBuys += 1;
      return `${d.name}/${d.uid} accept ${id} -> ${r.ok ? 'ok' : r.reason}`;
    }
    if (kind === 'cancel') {
      const mine = open.filter((o) => o.seller === d.uid);
      const o = mine.length ? pick(mine) : open[0];
      if (!o) return `${d.name} cancel: none`;
      const r = await d.net.cancelOffer(d.save, o.id);
      return `${d.name}/${d.uid} cancel ${o.id} -> ${r.ok ? 'ok' : r.reason}`;
    }
    const r = await d.net[kind](d.save);
    return `${d.name}/${d.uid} ${kind} -> ${r.events.map((e) => e.type)} pending ${r.pending}`;
  }
  const settleAll = async () => {
    for (const d of devices) {
      for (const uid of d.accounts) {
        if (d.dead) d.restart();
        if (d.uid !== uid) d.switchTo(uid);
        await d.net.reconcile(d.save);
        await d.net.settle(d.save);
      }
    }
  };
  for (let s = 0; s < steps; s++) {
    if (R() < 0.08) {
      const t = fake.clock.now();
      const base = { v: 1, seller: pick(['alice', 'bob', 'carol', 'dave']), give: { card: pick(CARDS), coins: 0 }, want: { card: pick(CARDS), coins: 10 }, status: 'open', buyer: null, createdAt: t, expiresAt: t + T.OFFER_TTL_MS, postTok: 'x.tok.1.abcdefgh' };
      const bad = pick([{ give: { card: base.give.card, coins: -5 } }, { want: { card: '__proto__', coins: 0 } }, { status: 'OPEN' }, { v: '1' }, { give: [1] }, { createdAt: 'now' }, { status: 'taken' }, { give: { card: 'constructor', coins: 1e9 } },
        { v: 2, give: { card: base.give.card, coins: 0, enh: 9 } }, { v: 2, give: { card: base.give.card, coins: 0, enh: '2' } }, { v: 2, give: { card: null, coins: 5, enh: 1 } }, { v: 3 }]);
      fake.put(`market/o-junk${String((junkN += 1)).padStart(4, '0')}-${Math.floor(R() * 1e9).toString(36).padStart(6, '0')}`, { ...base, ...bad });
    }
    if (R() < 0.06) devices[2].switchTo(devices[2].uid === 'bob' ? 'dave' : 'bob');
    const actors = [];
    for (let i = 0, n = 1 + Math.floor(R() * 3); i < n; i++) actors.push(R() < 0.1 ? pick(outsiders) : pick(devices));
    for (const a of actors) {
      if (R() < 0.35 && a.uid) {
        const mode = pick(FAULT_MODES);
        fake.inject({ mode: mode === 'quota' ? 'reject' : mode, code: mode === 'quota' ? 'quota_exceeded' : 'unavailable', verbs: mode === 'cached' ? pick(['get', 'query']) : pick(VERBS), viewer: a.uid, times: 1 + Math.floor(R() * 2), skip: Math.floor(R() * 3), ms: mode === 'slow' ? Math.floor(R() * 1500) : 0 });
      }
      if (R() < 0.08) { a.crashAt = a.commits + 1 + Math.floor(R() * 3); a.crashMode = R() < 0.5 ? 'before' : 'after'; }
    }
    trace.push(...(await Promise.all(actors.map((a) => act(a)))));
    fake.clearFaults();
    fake.releaseDelayed();
    for (const d of [...devices, ...outsiders]) { if (d.dead) d.restart(); d.crashAt = 0; }
    const r = R();
    if (r < 0.15) { fake.dropPending(); fake.clock.advance(T.LEASE_MS + 2000); } else if (r < 0.2) { fake.dropPending(); fake.clock.advance(T.OFFER_TTL_MS); } else if (r < 0.23) {
      fake.dropPending();
      fake.clock.advance(T.LEASE_MS + 2000);
      await settleAll();
      fake.clock.advance(T.PRUNE_MS);
    } else fake.clock.advance(Math.floor(R() * 3000));
  }
  fake.clearFaults();
  fake.releaseDelayed();
  fake.dropPending();
  fake.clock.advance(T.LEASE_MS + 5000);
  for (let round = 0; round < 3; round++) await settleAll();
  const problems = [];
  for (const d of devices) {
    if (d.net.pendingCount(d.save)) problems.push(`${d.name}: ${d.net.pendingCount(d.save)} undecided`);
    if (!canonical(d.save.trade)) problems.push(`${d.name}: ledger not in normalizeLedger's form`);
    for (const e of d.save.trade.entries.filter((x) => T.escrowOf(x))) {
      const o = T.validOffer(e.id, fake.peek(`market/${e.id}`));
      if (!(o && o.status === 'open' && o.seller === e.by)) problems.push(`${d.name}: escrow ${e.id} (${e.state}) without its open offer`);
      else if (JSON.stringify(T.escrowOf(e)) !== JSON.stringify(o.give)) problems.push(`${d.name}: escrow ${e.id} holds ${JSON.stringify(T.escrowOf(e))}, the offer lists ${JSON.stringify(o.give)}`);
    }
    for (const [c, n] of Object.entries(d.save.enh || {})) if (!d.save.cards[c] || !(n >= 1 && n <= T.ENH_CAP)) problems.push(`${d.name}: ★${n} on ${c} without the card`);
  }
  for (const o of openDocs({ fake })) {
    if (!devices.some((d) => d.save.trade.entries.some((e) => e.id === o.id && e.state === 'open'))) problems.push(`open offer ${o.id} without escrow`);
  }
  outsiders.forEach((d, i) => {
    if (JSON.stringify({ coins: d.save.coins, cards: d.save.cards, enh: d.save.enh }) !== JSON.stringify(outsiderStart[i]) || d.save.trade.entries.length) problems.push(`${d.name} changed`);
  });
  if (fake.log.some((c) => c.viewer === 'anon' && c.verb !== 'query' && c.verb !== 'listen')) problems.push('the viewer with no id touched a document');
  const inv = count();
  const sorted = (m) => Object.fromEntries(Object.entries(m).sort());
  const norm = (x) => JSON.stringify({ coins: x.coins, cards: sorted(x.cards), stars: sorted(x.stars) });
  if (norm(inv) !== norm(total)) problems.push(`conservation: ${norm(inv)} != ${norm(total)}`);
  return { problems, trace, stats };
}

await test('chaos: random concurrent trades (cards sold with their 강화 stars too) with faults on any call, crashes, skewed clocks, two devices, two accounts on one browser', async () => {
  const seeds = Number(process.env.TRADE_CHAOS || 40);
  const seen = { starPosts: 0, starBuys: 0 };
  for (let seed = 1; seed <= seeds; seed++) {
    const { problems, trace, stats } = await chaos(seed);
    if (problems.length) {
      console.error(trace.slice(-25).map((l) => `      ${l}`).join('\n'));
      assert.fail(`seed ${seed}: ${problems.join(' | ')}`);
    }
    seen.starPosts += stats.starPosts;
    seen.starBuys += stats.starBuys;
  }
  // the stars really moved: listed with the card, and bought with it
  assert.ok(seen.starPosts >= seeds / 4 && seen.starBuys >= 1, JSON.stringify(seen));
});

await test('a sold offer is pruned after a week only once its buyer acknowledged; an undecided buyer keeps the proof it needs', async () => {
  { // the buyer acknowledges at once; the seller prunes a week later
    const w = world();
    const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
    const id = await aliceOffers(w, alice);
    assert.equal((await bob.net.acceptOffer(bob.save, id)).ok, true);
    await w.fake.idle(); // the ack is sent after the answer, without holding the buyer up
    const doc = w.fake.peek(`market/${id}`);
    assert.equal(doc.ack, doc.claimTok);
    await alice.net.settle(alice.save);
    w.fake.clock.advance(T.PRUNE_MS + 1000);
    await alice.net.settle(alice.save);
    assert.equal(w.fake.peek(`market/${id}`), undefined);
  }
  { // bob's claim landed, he never heard, and he stays offline for 9 days: alice is paid at once and
    // keeps the document; bob's late reconcile still finds it and gets his card (no refund, no duplicate)
    const w = world();
    const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 } });
    const bob = w.add('bob', { coins: 9000, cards: { [B]: 1 } });
    const total = inventory(w);
    const id = await aliceOffers(w, alice);
    w.fake.clock.advance(T.LEASE_MS);
    FAULTS['write applied, then silence'](w, bob);
    assert.equal((await bob.net.acceptOffer(bob.save, id)).pending, true);
    w.fake.clearFaults();
    w.fake.clock.advance(T.LEASE_MS);
    assert.deepEqual((await alice.net.settle(alice.save)).events.map((e) => e.type), ['sold']);
    for (let day = 0; day < 9; day++) {
      w.fake.clock.advance(24 * 3600_000);
      await alice.net.settle(alice.save);
    }
    assert.ok(w.fake.peek(`market/${id}`), 'kept: the buyer has not acknowledged');
    const r = await bob.net.reconcile(bob.save);
    assert.deepEqual(r.events.map((e) => e.type), ['bought']);
    await w.fake.idle();
    assert.equal(w.fake.peek(`market/${id}`).ack, w.fake.peek(`market/${id}`).claimTok);
    await alice.net.settle(alice.save);
    assert.equal(w.fake.peek(`market/${id}`), undefined, 'acknowledged and over a week old: pruned');
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
  }
  // a junk ack never invalidates the document and never counts as an acknowledgement
  const sold = { status: 'done', buyer: 'bob', claimTok: 'b.tok.1.abcdefgh', doneTok: 'a.tok.2.abcdefgh' };
  for (const ack of ['zz.junk.9.zzzzzzzz', { x: 1 }, 7, 'a.tok.2.abcdefgh']) assert.equal(T.validOffer(OID, goodDoc({ ...sold, ack })).ack, null);
  assert.equal(T.validOffer(OID, goodDoc({ ...sold, ack: 'b.tok.1.abcdefgh' })).ack, 'b.tok.1.abcdefgh');
});

// ---------------------------------------------------------------------------
// Wiring into the game (2026-12-18): documents hold ids only; the ledger keeps the save's form
// ---------------------------------------------------------------------------

await test('documents hold ids only: a posted offer stores no display name; an older document\'s sellerName is read past and never passed on', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 2 } });
  const id = await aliceOffers(w, alice);
  assert.deepEqual(Object.keys(w.fake.peek(`market/${id}`)).sort(), ['buyer', 'cancelledAt', 'claimTok', 'createdAt', 'doneAt', 'doneTok',
    'expiresAt', 'give', 'postTok', 'reason', 'refundTok', 'seller', 'status', 'takenAt', 'v', 'want'], 'ids and items only');
  // a page that still passes the old `name` option stores no name either
  const sleep = async (ms) => { w.fake.clock.advance(ms); await new Promise((r) => setImmediate(r)); };
  const old = T.createTradeNet({ db: w.fake.forViewer('bob'), uid: 'bob', now: w.fake.clock.now, mono: w.fake.clock.now, bank, ledger: (s) => s.trade, commit: () => {}, timeoutMs: 40, name: '밥', sleep });
  const bobSave = { coins: 100, cards: { [B]: 1 }, bestXI: [], trade: T.emptyLedger() };
  const r = await old.postOffer(bobSave, { card: B, coins: 0 }, { card: null, coins: 50 });
  assert.equal(r.ok, true, r.reason);
  assert.equal(JSON.stringify(w.fake.peek(`market/${r.offer.id}`)).includes('밥'), false);
  // a document written by an older build, with a (hostile) name: listed, watched, accepted and settled like
  // any other offer - and no offer object anywhere carries the name
  const t = w.fake.clock.now();
  const legacyId = 'o-legacy1-aaaaaaaaaa';
  w.fake.put(`market/${legacyId}`, goodDoc({ seller: 'carol', sellerName: '<img src=x onerror=alert(1)>', give: { card: 'PP04-3', coins: 0 }, want: { card: null, coins: 10 }, createdAt: t, expiresAt: t + T.OFFER_TTL_MS }));
  const carol = w.add('carol', { coins: 0, cards: {} }); // her card is out in the (hand-made) offer
  const dan = w.add('dan', { coins: 500, cards: {} });
  const shown = [];
  const stop = dan.net.watch((v) => shown.push(...v.open, ...v.mine));
  await w.fake.idle();
  const listed = (await dan.net.listOpen()).offers;
  assert.ok(listed.some((o) => o.id === legacyId), 'the older document is listed');
  const acc = await dan.net.acceptOffer(dan.save, legacyId);
  assert.equal(acc.ok, true, acc.reason);
  const set = await carol.net.settle(carol.save);
  assert.deepEqual(set.events.map((e) => [e.type, e.items]), [['sold', { card: null, coins: 10 }]]);
  stop();
  for (const o of [...shown, ...listed, acc.offer, ...(await carol.net.listMine()).offers]) {
    assert.equal('sellerName' in o, false, o.id);
    assert.equal(JSON.stringify(o).includes('onerror'), false, o.id);
  }
  assert.ok(canonical(carol.save.trade) && canonical(dan.save.trade));
});

await test('every ledger entry the protocol writes is already in normalizeLedger\'s form (key order, post, upd >= at): a save holding a ledger survives logic.migrate byte for byte', async () => {
  const w = world();
  let back = 0; // alice's wall clock, set back an hour half way through
  const alice = w.add('alice', { coins: 5000, cards: { [A]: 3 }, skew: () => back });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 2 } });
  const check = (label) => {
    for (const p of [alice, bob]) {
      assert.ok(canonical(p.save.trade), `${label}: ${p.uid}'s ledger in memory = its normalized form\n${JSON.stringify(p.save.trade)}`);
      assert.ok(canonical(p.persisted.trade), `${label}: ${p.uid}'s committed ledger = its normalized form`);
    }
  };
  const sold = await aliceOffers(w, alice);                                   // sell: posting -> open
  check('post');
  assert.equal((await bob.net.acceptOffer(bob.save, sold)).ok, true);        // buy: claiming -> done
  check('accept');
  assert.deepEqual(bob.save.trade.entries.map((e) => e.post), [''], 'a buy entry carries post: \'\' like a stored one');
  const kept = await aliceOffers(w, alice, { card: A, coins: 100 }, { card: B, coins: 1 });
  const expiring = await aliceOffers(w, alice, { card: A, coins: 200 }, { card: null, coins: 7 });
  // the save is reset (no ledger): settle pays the sold offer and refunds the expired one from the documents
  alice.save.trade = T.emptyLedger();
  w.fake.clock.advance(T.OFFER_TTL_MS + 1);
  const s = await alice.net.settle(alice.save);
  assert.deepEqual(s.events.map((e) => e.type).sort(), ['refund', 'refund', 'sold']);
  check('settle without a ledger (entries built from the documents)');
  const states = Object.fromEntries(alice.save.trade.entries.map((e) => [e.id, e.state]));
  assert.deepEqual([states[sold], states[kept], states[expiring]], ['done', 'refunded', 'refunded']);
  // a refused claim restores the entry it replaced; a clock set back never leaves upd below at
  const again = await aliceOffers(w, alice, { card: A, coins: 0 }, { card: B, coins: 2 });
  back = -3600_000;
  w.fake.clock.advance(2000); // past the post's shortened lease
  w.fake.inject({ mode: 'reject', code: 'quota_exceeded', verbs: 'update', viewer: 'alice' });
  const denied = await alice.net.cancelOffer(alice.save, again);
  assert.deepEqual([denied.ok, denied.reason], [false, T.REASONS.quota]);
  assert.equal(alice.save.trade.entries.find((x) => x.id === again).state, 'open', 'the entry it replaced is back');
  check('a refused cancel');
  w.fake.clock.advance(2000);
  const c = await alice.net.cancelOffer(alice.save, again);
  assert.equal(c.ok, true, c.reason);
  check('cancel with the clock set back');
  const e = alice.save.trade.entries.find((x) => x.id === again);
  assert.ok(e.state === 'refunded' && e.upd >= e.at);
  await quiesce(w);
  check('quiet');
});

// ---------------------------------------------------------------------------
// 강화 stars travel with the card (the user's decisions of 2026-12-18): "거래를 정확히는 코인으로 즉 요구
// 금액" (a listing is one card for an asking price), "이것도 거래에 보이게 즉(강화 등급도 보이게)" and "별도
// 함께 넘어감": items carry enh; listed WITH its stars, a card's stars are escrowed with it; the buyer's
// level becomes the higher one; a cancel or an expiry gives them back. The protocol only carries enh -
// what it does to a save is the bank's (above: the user's rules).
// ---------------------------------------------------------------------------

await test('items with stars: { card, coins, enh } in canonical form (enh only when > 0, only with a card); junk stars make a document invalid; v: 2 documents', () => {
  assert.equal(T.ENH_CAP, 5);
  assert.deepEqual(T.normItems({ card: A, coins: 0, enh: 3 }), { card: A, coins: 0, enh: 3 });
  assert.deepEqual(Object.keys(T.normItems({ enh: 3, coins: 0, card: A })), ['card', 'coins', 'enh'], 'canonical key order');
  for (const none of [0, null, undefined]) {
    const n = T.normItems({ card: A, coins: 5, enh: none });
    assert.deepEqual([n, 'enh' in n], [{ card: A, coins: 5 }, false], `enh ${none}: a plain copy, no key`);
  }
  assert.deepEqual(T.normItems({ card: A, coins: 0, enh: T.ENH_CAP }), { card: A, coins: 0, enh: T.ENH_CAP });
  assert.deepEqual(T.normItems({ card: null, coins: 9, enh: 0 }), { card: null, coins: 9 });
  const junk = [-1, T.ENH_CAP + 1, 1.5, '3', true, false, NaN, Infinity, 1e21, [], [3], {}, '', 'x'];
  for (const enh of junk) assert.equal(T.normItems({ card: A, coins: 0, enh }), null, `enh ${JSON.stringify(enh)}`);
  for (const enh of [1, 3, 5]) assert.equal(T.normItems({ card: null, coins: 10, enh }), null, 'stars need a card');
  // documents
  const starred = goodDoc({ v: 2, give: { card: A, coins: 0, enh: 3 }, want: { card: null, coins: 5000 } });
  const o = T.validOffer(OID, starred);
  assert.ok(o && Object.isFrozen(o.give));
  assert.deepEqual([o.v, o.give, o.want], [2, { card: A, coins: 0, enh: 3 }, { card: null, coins: 5000 }]);
  assert.deepEqual(T.validOffer(OID, { ...starred, v: 1 }).give, { card: A, coins: 0, enh: 3 }, 'stars in a v: 1 document read the same');
  assert.deepEqual(T.validOffer(OID, goodDoc({ give: { card: A, coins: 0, enh: 0 } })).give, { card: A, coins: 0 });
  for (const enh of junk) {
    assert.equal(T.validOffer(OID, { ...starred, give: { card: A, coins: 0, enh } }), null, `give.enh ${JSON.stringify(enh)}`);
    assert.equal(T.validOffer(OID, goodDoc({ want: { card: B, coins: 1, enh } })), null, `want.enh ${JSON.stringify(enh)}`);
  }
  assert.equal(T.validOffer(OID, { ...starred, want: { card: null, coins: 5000, enh: 2 } }), null, 'stars on a price');
  assert.equal(T.validOffer(OID, goodDoc({ give: { card: null, coins: 10, enh: 1 } })), null, 'stars without a card');
  for (const v of [0, 3, '1', '2', 1.5, null, undefined]) assert.equal(T.validOffer(OID, { ...starred, v }), null, `v ${v}`);
  // the protocol is symmetric: a want may carry stars too (the screen never asks for that)
  assert.deepEqual(T.validOffer(OID, goodDoc({ v: 2, want: { card: B, coins: 0, enh: 1 } })).want, { card: B, coins: 0, enh: 1 });
  // a fuzz: whatever comes in, an accepted side is { card, coins } or { card, coins, enh } with a card and enh 1..ENH_CAP
  const R = mulberry32(2026);
  const vals = [undefined, null, 0, 1, 2, 3, 4, 5, 6, -1, 1.5, '2', true, NaN, [], {}];
  let starredSeen = 0;
  for (let i = 0; i < 3000; i++) {
    const raw = clone(goodDoc({ v: R() < 0.5 ? 1 : 2, want: R() < 0.5 ? { card: null, coins: 5000 } : { card: B, coins: 0 } }));
    if (R() < 0.15) raw.give = { card: null, coins: 10 };
    for (const side of ['give', 'want']) {
      const v = vals[Math.floor(R() * vals.length)];
      if (v !== undefined) raw[side].enh = v;
    }
    let off;
    assert.doesNotThrow(() => { off = T.validOffer(OID, raw); });
    if (!off) continue;
    for (const s of [off.give, off.want]) {
      if ('enh' in s) {
        assert.deepEqual(Object.keys(s), ['card', 'coins', 'enh']);
        assert.ok(Number.isInteger(s.enh) && s.enh >= 1 && s.enh <= T.ENH_CAP && s.card !== null, JSON.stringify(raw));
      } else assert.deepEqual(Object.keys(s), ['card', 'coins']);
    }
    if (off.give.enh) starredSeen += 1;
  }
  assert.ok(starredSeen > 200, `${starredSeen} starred documents accepted`);
});

await test('the ledger keeps the stars: give / want in canonical order, a ledger from before stars unchanged byte for byte, junk stars drop the entry; escrowOf carries them', () => {
  const e = (id, role, state, at, give, want) => ({ id, role, state, give, want, seller: 'alice', by: 'alice', token: 'a.tok.1.abcdefgh', post: role === 'sell' ? 'a.tok.1.abcdefgh' : '', at, upd: at });
  const old = { v: 1, entries: [
    e('o-aaaa-bbbbbbbbbb', 'sell', 'open', 10, { card: A, coins: 0 }, { card: B, coins: 5000 }),
    e('o-cccc-dddddddddd', 'buy', 'done', 20, { card: B, coins: 0 }, { card: null, coins: 700 }),
  ] };
  assert.equal(JSON.stringify(T.normalizeLedger(clone(old))), JSON.stringify(old), 'entries from before stars read as ★0, byte for byte');
  const raw = { v: 1, entries: [
    e('o-eeee-ffffffffff', 'sell', 'open', 30, { enh: 3, coins: 0, card: A }, { card: null, coins: 5000 }), // keys out of order
    e('o-gggg-hhhhhhhhhh', 'buy', 'claiming', 40, { card: A, coins: 0, enh: 2 }, { card: null, coins: 900, enh: 0 }),
    e('o-iiii-jjjjjjjjjj', 'sell', 'refunded', 50, { card: A, coins: 0, enh: 0 }, { card: null, coins: 1 }),
    e('o-kkkk-llllllllll', 'sell', 'open', 60, { card: A, coins: 0, enh: 7 }, { card: null, coins: 1 }),     // junk: dropped
    e('o-mmmm-nnnnnnnnnn', 'sell', 'done', 70, { card: A, coins: 0, enh: '3' }, { card: null, coins: 1 }),   // junk: dropped
    e('o-oooo-pppppppppp', 'buy', 'done', 80, { card: A, coins: 0 }, { card: null, coins: 5, enh: 1 }),      // stars without a card
  ] };
  const n = T.normalizeLedger(raw);
  assert.deepEqual(n.entries.map((x) => [x.id, x.give, x.want]), [
    ['o-eeee-ffffffffff', { card: A, coins: 0, enh: 3 }, { card: null, coins: 5000 }],
    ['o-gggg-hhhhhhhhhh', { card: A, coins: 0, enh: 2 }, { card: null, coins: 900 }],
    ['o-iiii-jjjjjjjjjj', { card: A, coins: 0 }, { card: null, coins: 1 }],
  ]);
  assert.deepEqual(Object.keys(n.entries[0].give), ['card', 'coins', 'enh']);
  assert.deepEqual(Object.keys(n.entries[0]), ['id', 'role', 'state', 'give', 'want', 'seller', 'by', 'token', 'post', 'at', 'upd']);
  const text = JSON.stringify(n);
  assert.equal(JSON.stringify(T.normalizeLedger(n)), text, 'idempotent');
  assert.equal(JSON.stringify(T.normalizeLedger(JSON.parse(text))), text, 'stored and loaded: byte for byte');
  assert.deepEqual(T.escrowOf(n.entries[0]), { card: A, coins: 0, enh: 3 }, 'a listing holds the card with its stars');
  assert.deepEqual(T.escrowOf(n.entries[1]), { card: null, coins: 900 }, 'a buyer holds the price');
});

await test('강화째 팔기: the card leaves with its stars (escrowed: ★ -> 0) and the listing shows them (v: 2); 사본만 팔기 keeps them; the last-copy rules; bad stars are refused', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1, [B]: 2, [X]: 1 }, enh: { [A]: 3, [B]: 2, [X]: 4 }, bestXI: [X] });
  const before = clone(alice.save);
  const cases = [
    [{ card: A, coins: 0 }, '강화한 카드의 마지막 한 장은 별과 함께만 줄 수 있어요'], // 사본만 on the last copy
    [{ card: A, coins: 0, enh: 2 }, '강화 단계가 바뀌었어요'],                       // not the stars she has (a stale listing)
    [{ card: X, coins: 0, enh: 4 }, '베스트 VII 카드의 마지막 한 장은 줄 수 없어요'],   // the 베스트 VII's last copy, even with its stars
    [{ card: A, coins: 0, enh: 6 }, T.REASONS.badEnh], [{ card: A, coins: 0, enh: -1 }, T.REASONS.badEnh],
    [{ card: A, coins: 0, enh: 1.5 }, T.REASONS.badEnh], [{ card: A, coins: 0, enh: '3' }, T.REASONS.badEnh],
    [{ card: A, coins: 0, enh: true }, T.REASONS.badEnh], [{ card: null, coins: 10, enh: 1 }, T.REASONS.badEnh],
  ];
  for (const [give, reason] of cases) {
    const r = await alice.net.postOffer(alice.save, give, priceWant);
    assert.deepEqual([r.ok, r.reason], [false, reason], JSON.stringify(give));
  }
  assert.equal((await alice.net.postOffer(alice.save, { card: B, coins: 0 }, { card: null, coins: 1, enh: 1 })).reason, T.REASONS.badEnh, 'stars on a price');
  assert.deepEqual(alice.save, before, 'nothing moved');
  assert.equal(w.fake.paths('market/').length, 0, 'nothing listed');
  // 강화째 팔기: the last copy of A goes with its ★3
  const r = await alice.net.postOffer(alice.save, starGive, priceWant);
  assert.equal(r.ok, true, r.reason);
  assert.deepEqual([alice.save.cards[A], lvl(alice.save, A)], [undefined, 0], 'the card and its stars left her save');
  assert.deepEqual([alice.persisted.cards[A], lvl(alice.persisted, A)], [undefined, 0], 'committed before the listing went up');
  assert.deepEqual([r.offer.v, r.offer.give, r.offer.want], [2, starGive, priceWant]);
  const raw = w.fake.peek(`market/${r.offer.id}`);
  assert.deepEqual([raw.v, raw.give, raw.want], [2, starGive, priceWant], 'the document lists the stars');
  assert.deepEqual(alice.net.escrow(alice.save), [{ offerId: r.offer.id, role: 'sell', state: 'open', items: starGive, mine: true }]);
  assert.deepEqual(alice.save.trade.entries.map((e) => e.give), [starGive]);
  assert.ok(canonical(alice.save.trade) && canonical(alice.persisted.trade));
  const bob = w.add('bob', { coins: 9000 });
  assert.deepEqual((await bob.net.listOpen()).offers.map((o) => [o.id, o.give]), [[r.offer.id, starGive]], 'listed with its stars');
  let seen = null;
  const stop = bob.net.watch((v) => { seen = v; });
  await w.fake.idle();
  assert.deepEqual(seen.open.map((o) => o.give), [starGive], 'watched with its stars');
  stop();
  // 사본만 팔기: a spare copy of B goes plain; she keeps ★2 on the copy she holds (a v: 1 document, as before stars)
  const r2 = await alice.net.postOffer(alice.save, { card: B, coins: 0 }, { card: null, coins: 800 });
  assert.equal(r2.ok, true, r2.reason);
  assert.deepEqual([alice.save.cards[B], lvl(alice.save, B)], [1, 2]);
  const raw2 = w.fake.peek(`market/${r2.offer.id}`);
  assert.deepEqual([raw2.v, raw2.give, 'enh' in raw2.give], [1, { card: B, coins: 0 }, false]);
  // her last B goes only with its stars - and then it may
  const r3 = await alice.net.postOffer(alice.save, { card: B, coins: 0 }, { card: null, coins: 800 });
  assert.deepEqual([r3.ok, r3.reason], [false, '강화한 카드의 마지막 한 장은 별과 함께만 줄 수 있어요']);
  const r4 = await alice.net.postOffer(alice.save, { card: B, coins: 0, enh: 2 }, { card: null, coins: 900 });
  assert.equal(r4.ok, true, r4.reason);
  assert.deepEqual([alice.save.cards[B], lvl(alice.save, B), r4.offer.give], [undefined, 0, { card: B, coins: 0, enh: 2 }]);
  assert.deepEqual(alice.save.enh, { [X]: 4 }, 'only the 베스트 VII card keeps its stars');
  assert.deepEqual(inventory(w).stars, { [A]: 3, [B]: 2, [X]: 4 }, 'every star still exists once: in a save or in escrow');
});

await test('buying a starred listing: one copy, the buyer\'s level becomes the higher one ("받으면 ★3" / "내 ★4가 더 높아서 그대로"); the seller is paid the price once', async () => {
  for (const [own, after] of [[0, 3], [1, 3], [3, 3], [4, 4]]) {
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 1 }, enh: { [A]: 3 } });
    const bob = w.add('bob', { coins: 9000, cards: own ? { [A]: 1 } : {}, enh: own ? { [A]: own } : {} });
    const total = inventory(w);
    const id = await aliceOffers(w, alice, starGive, priceWant);
    const r = await bob.net.acceptOffer(bob.save, id);
    const tag = `bob at ★${own}`;
    assert.equal(r.ok, true, r.reason);
    assert.deepEqual([r.got, r.paid], [starGive, priceWant], tag);
    assert.deepEqual([bob.save.cards[A], lvl(bob.save, A), bob.save.coins], [own ? 2 : 1, after, 9000 - PRICE], tag);
    assert.deepEqual([bob.persisted.cards[A], lvl(bob.persisted, A)], [own ? 2 : 1, after], `${tag}: committed at once`);
    assert.deepEqual(bob.save.trade.entries.map((e) => [e.role, e.state, e.give, e.want]), [['buy', 'done', starGive, priceWant]], tag);
    const s = await alice.net.settle(alice.save);
    assert.deepEqual(s.events.map((e) => [e.type, e.items, e.give, e.want]), [['sold', priceWant, starGive, priceWant]], tag);
    assert.deepEqual([alice.save.coins, alice.save.cards[A], lvl(alice.save, A)], [PRICE, undefined, 0], tag);
    assert.deepEqual((await alice.net.settle(alice.save)).events, [], `${tag}: paid once`);
    const inv = inventory(w);
    assert.deepEqual({ coins: inv.coins, cards: inv.cards }, { coins: total.coins, cards: total.cards }, tag);
    // with no stars of his own the listing's stars simply moved; with his own the higher level wins (the two merge)
    assert.deepEqual(inv.stars, { [A]: after }, tag);
  }
  // a plain copy of a starred card (사본만): the buyer's own stars stay as they are, the seller keeps hers
  {
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 2 }, enh: { [A]: 3 } });
    const bob = w.add('bob', { coins: 9000, cards: { [A]: 1 }, enh: { [A]: 2 } });
    const id = await aliceOffers(w, alice, { card: A, coins: 0 }, { card: null, coins: 800 });
    const r = await bob.net.acceptOffer(bob.save, id);
    assert.deepEqual([r.ok, r.got, 'enh' in r.got], [true, { card: A, coins: 0 }, false]);
    assert.deepEqual([bob.save.cards[A], lvl(bob.save, A)], [2, 2], '사본 +1, ★ unchanged');
    await alice.net.settle(alice.save);
    assert.deepEqual([alice.save.cards[A], lvl(alice.save, A), alice.save.coins], [1, 3, 800]);
  }
  // the protocol never reads the stars: a want that asks for a starred card works the same way round
  {
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 2 } });
    const bob = w.add('bob', { coins: 0, cards: { [B]: 1 }, enh: { [B]: 2 } });
    const total = inventory(w);
    const want = { card: B, coins: 0, enh: 2 };
    const id = await aliceOffers(w, alice, { card: A, coins: 0 }, want);
    assert.equal(docOf(w, id).v, 2);
    const r = await bob.net.acceptOffer(bob.save, id);
    assert.deepEqual([r.ok, r.paid], [true, want]);
    assert.deepEqual([bob.save.cards[B], lvl(bob.save, B), bob.save.cards[A]], [undefined, 0, 1]);
    const s = await alice.net.settle(alice.save);
    assert.deepEqual(s.events.map((e) => [e.type, e.items]), [['sold', want]]);
    assert.deepEqual([alice.save.cards[B], lvl(alice.save, B)], [1, 2]);
    assert.deepEqual(inventory(w), total);
  }
});

await test('cancel and expiry give the copy back and restore the level to the higher of now and the listing\'s, exactly once; the events list the stars', async () => {
  // a cancel; meanwhile she may have got a new A and enhanced it (to ★1: back to ★3; to ★4: ★4 stays)
  for (const [meanwhile, after] of [[0, 3], [1, 3], [4, 4]]) {
    const w = world();
    const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 }, enh: { [A]: 3 } });
    const id = await aliceOffers(w, alice, starGive, priceWant);
    assert.deepEqual([alice.save.cards[A], lvl(alice.save, A)], [undefined, 0]);
    if (meanwhile) {
      alice.save.cards[A] = 1;
      alice.save.enh[A] = meanwhile;
    }
    const tag = `meanwhile ★${meanwhile}`;
    const c = await alice.net.cancelOffer(alice.save, id);
    assert.deepEqual([c.ok, c.refunded], [true, starGive], tag);
    assert.deepEqual([alice.save.cards[A], lvl(alice.save, A), alice.save.coins], [meanwhile ? 2 : 1, after, 1000], tag);
    assert.deepEqual([alice.persisted.cards[A], lvl(alice.persisted, A)], [meanwhile ? 2 : 1, after], `${tag}: committed`);
    assert.deepEqual((await alice.net.settle(alice.save)).events, [], `${tag}: once`);
    assert.deepEqual([alice.save.cards[A], lvl(alice.save, A)], [meanwhile ? 2 : 1, after], tag);
    assert.equal(docOf(w, id).status, 'cancelled');
    assert.deepEqual(alice.net.escrow(alice.save), []);
  }
  // expiry: not acceptable any more; settle refunds it once, the event lists the stars
  {
    const w = world();
    const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 }, enh: { [A]: 3 } });
    const bob = w.add('bob', { coins: 9000 });
    const total = inventory(w);
    const id = await aliceOffers(w, alice, starGive, priceWant);
    w.fake.clock.advance(T.OFFER_TTL_MS);
    const snapB = clone(bob.save);
    assert.deepEqual(await bob.net.acceptOffer(bob.save, id).then((r) => [r.ok, r.reason]), [false, T.REASONS.expired]);
    assert.deepEqual(bob.save, snapB);
    const s = await alice.net.settle(alice.save);
    assert.deepEqual(s.events.map((e) => [e.type, e.reason, e.items]), [['refund', 'expired', starGive]]);
    assert.deepEqual([alice.save.cards[A], lvl(alice.save, A)], [1, STARS]);
    for (let i = 0; i < 2; i++) assert.deepEqual((await alice.net.settle(alice.save)).events, []);
    assert.deepEqual(inventory(w), total);
  }
  // a reset save (no record of the listing) gets it back from the document, stars included
  {
    const w = world();
    const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 }, enh: { [A]: 3 } });
    await aliceOffers(w, alice, starGive, priceWant);
    alice.save = { coins: 0, cards: {}, bestXI: [], enh: {}, trade: T.emptyLedger() };
    w.fake.clock.advance(T.OFFER_TTL_MS);
    const s = await alice.net.settle(alice.save);
    assert.deepEqual(s.events.map((e) => [e.type, e.items]), [['refund', starGive]]);
    assert.deepEqual([alice.save.cards[A], lvl(alice.save, A)], [1, STARS]);
    assert.ok(canonical(alice.save.trade));
    assert.deepEqual(alice.save.trade.entries.map((e) => [e.state, e.give]), [['refunded', starGive]]);
  }
});

await test('two buyers race for a starred listing: exactly one gets the card and its stars, the loser keeps everything', async () => {
  for (let round = 0; round < 6; round++) {
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 1 }, enh: { [A]: 4 } });
    const bob = w.add('bob', { coins: 9000 });
    const carol = w.add('carol', { coins: 9000 });
    const total = inventory(w);
    const give = { card: A, coins: 0, enh: 4 };
    const id = await aliceOffers(w, alice, give, priceWant);
    const snaps = { bob: clone(bob.save), carol: clone(carol.save) };
    const order = round % 2 ? [carol, bob] : [bob, carol];
    if (round >= 4) w.fake.inject({ mode: 'slow', ms: 300, verbs: 'get', viewer: order[0].uid });
    const rs = await Promise.all(order.map((p) => p.net.acceptOffer(p.save, id)));
    assert.equal(rs.filter((r) => r.ok).length, 1, JSON.stringify(rs.map((r) => r.reason)));
    const winner = order[rs.findIndex((r) => r.ok)];
    const loser = order[rs.findIndex((r) => !r.ok)];
    assert.equal(rs.find((r) => !r.ok).reason, T.REASONS.taken);
    assert.deepEqual(loser.save, snaps[loser.uid], 'the loser\'s 도감, stars and coins are untouched');
    assert.deepEqual([winner.save.cards[A], lvl(winner.save, A)], [1, 4]);
    await quiesce(w);
    assert.deepEqual(inventory(w), total);
    assert.deepEqual([alice, bob, carol].filter((p) => lvl(p.save, A)).map((p) => p.uid), [winner.uid], 'the stars are in one save only');
    assert.equal(alice.save.coins, PRICE);
  }
});

await test('the seller on two devices: a starred listing comes back (expiry, or a cancel on the phone) into one save only, stars included', async () => {
  for (const kind of ['expired', 'cancel']) {
    const w = world();
    const pc = w.add('alice', { coins: 1000, cards: { [A]: 1 }, enh: { [A]: 3 }, tab: 'pc' });
    const id = await aliceOffers(w, pc, starGive, priceWant);
    const phone = w.add('alice', { tab: 'phone', save: clone(pc.save) }); // a synced copy: the same escrow entry
    if (kind === 'expired') {
      w.fake.clock.advance(T.OFFER_TTL_MS + 1);
      await Promise.all([pc.net.settle(pc.save), phone.net.settle(phone.save)]);
    } else {
      assert.equal((await phone.net.cancelOffer(phone.save, id)).ok, true);
      assert.deepEqual((await pc.net.settle(pc.save)).events.map((e) => [e.type, e.reason]), [['closed', 'elsewhere']]);
    }
    await quiesce(w);
    const back = [pc, phone].filter((p) => p.save.cards[A]);
    assert.equal(back.length, 1, `[${kind}] one copy came back`);
    assert.deepEqual([back[0].save.cards[A], lvl(back[0].save, A)], [1, STARS], `[${kind}] with its stars`);
    assert.equal([pc, phone].filter((p) => lvl(p.save, A)).length, 1, `[${kind}] the stars are in one save only`);
    if (kind === 'cancel') assert.equal(back[0], phone);
  }
});

await test('hostile documents with bad stars are ignored everywhere: not listed, not accepted, never refunded or paid', async () => {
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 }, enh: { [A]: 3 } });
  const bob = w.add('bob', { coins: 9000, cards: { [B]: 2 } });
  const good = await aliceOffers(w, alice, starGive, priceWant);
  const t = w.fake.clock.now();
  const base = goodDoc({ v: 2, createdAt: t, expiresAt: t + T.OFFER_TTL_MS, seller: 'carol', give: { card: 'PP04-3', coins: 0, enh: 2 }, want: { card: null, coins: 10 } });
  assert.ok(T.validOffer('o-enh0-aaaaaaaaaa', base), 'the base document itself is fine');
  const hostile = {
    'o-enh1-aaaaaaaaaa': { ...base, give: { card: 'PP04-3', coins: 0, enh: 9 } },
    'o-enh2-aaaaaaaaaa': { ...base, give: { card: 'PP04-3', coins: 0, enh: -2 } },
    'o-enh3-aaaaaaaaaa': { ...base, give: { card: 'PP04-3', coins: 0, enh: 2.5 } },
    'o-enh4-aaaaaaaaaa': { ...base, give: { card: 'PP04-3', coins: 0, enh: '5' } },
    'o-enh5-aaaaaaaaaa': { ...base, give: { card: 'PP04-3', coins: 0, enh: [3] } },
    'o-enh6-aaaaaaaaaa': { ...base, want: { card: null, coins: 10, enh: 1 } },       // stars on a price
    'o-enh7-aaaaaaaaaa': { ...base, give: { card: null, coins: 50, enh: 3 } },        // stars without a card
    'o-enh8-aaaaaaaaaa': { ...base, v: 3 },
    // forged on alice's name, cancelled with no refund claimed: junk stars would be refunded into her save
    'o-enh9-aaaaaaaaaa': { ...base, seller: 'alice', status: 'cancelled', give: { card: A, coins: 0, enh: 99 } },
    // alice's, taken: a payout on a document with junk stars never happens
    'o-enha-aaaaaaaaaa': { ...base, seller: 'alice', status: 'taken', buyer: 'bob', claimTok: 'b.tok.1.abcdefgh', takenAt: t, give: { card: A, coins: 0, enh: true } },
  };
  for (const [id, body] of Object.entries(hostile)) w.fake.put(`market/${id}`, body);
  assert.deepEqual((await bob.net.listOpen()).offers.map((o) => o.id), [good]);
  assert.deepEqual((await alice.net.listMine()).offers.map((o) => o.id), [good]);
  const snapA = clone(alice.save);
  const snapB = clone(bob.save);
  for (const id of Object.keys(hostile)) {
    assert.deepEqual(await bob.net.acceptOffer(bob.save, id).then((r) => [r.ok, r.reason]), [false, T.REASONS.notFound], id);
    assert.equal((await alice.net.cancelOffer(alice.save, id)).ok, false, id);
  }
  const s = await alice.net.settle(alice.save);
  assert.deepEqual([s.ok, s.events], [true, []]);
  assert.deepEqual([alice.save, bob.save], [snapA, snapB]);
  let seen = null;
  const stop = bob.net.watch((v) => { seen = v; });
  await w.fake.idle();
  assert.deepEqual(seen.open.map((o) => o.id), [good]);
  stop();
});

await test('the protocol hands the bank exactly the escrowed items, stars included (it never reads or changes them)', async () => {
  const calls = [];
  const spy = (who) => ({
    has: (s, it) => { calls.push([who, 'has', JSON.stringify(it)]); return bank.has(s, it); },
    take: (s, it) => { calls.push([who, 'take', JSON.stringify(it)]); return bank.take(s, it); },
    give: (s, it) => { calls.push([who, 'give', JSON.stringify(it)]); return bank.give(s, it); },
  });
  const w = world();
  const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 }, enh: { [A]: 3 }, bank: spy('alice') });
  const bob = w.add('bob', { coins: 9000, bank: spy('bob') });
  const G = JSON.stringify(starGive);
  const W = JSON.stringify(priceWant);
  assert.equal(G, '{"card":"KH01-0","coins":0,"enh":3}');
  const id = await aliceOffers(w, alice, { enh: 3, card: A, coins: 0 }, priceWant); // keys in any order in, canonical out
  assert.deepEqual(calls.splice(0), [['alice', 'has', G], ['alice', 'has', G], ['alice', 'take', G]], 'checked, checked again under the lease, escrowed');
  assert.equal((await bob.net.acceptOffer(bob.save, id)).ok, true);
  assert.deepEqual(calls.splice(0), [['bob', 'has', W], ['bob', 'take', W], ['bob', 'give', G]], 'the price checked and paid, the card received with its stars');
  await alice.net.settle(alice.save);
  assert.deepEqual(calls.splice(0), [['alice', 'give', W]], 'the seller paid the price');
  const id2 = await aliceOffers(w, bob, starGive, priceWant); // bob lists it again, with the stars he got
  assert.deepEqual(calls.splice(0).map((c) => c.slice(1)), [['has', G], ['has', G], ['take', G]]);
  assert.equal((await bob.net.cancelOffer(bob.save, id2)).ok, true);
  assert.deepEqual(calls.splice(0), [['bob', 'give', G]], 'taken back with its stars');
  assert.deepEqual([bob.save.cards[A], lvl(bob.save, A)], [1, STARS]);
});

await test('a commit that fails right after stars moved puts the save back exactly (the bank\'s undo); the step finishes once later', async () => {
  { // posting: the card and its stars come back at once, nothing is listed
    const w = world();
    const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 }, enh: { [A]: 3 } });
    const snap = clone(alice.save);
    alice.failCommits = 1;
    const r = await alice.net.postOffer(alice.save, starGive, priceWant);
    assert.deepEqual([r.ok, r.reason], [false, T.REASONS.saveFailed]);
    assert.deepEqual(alice.save, snap);
    assert.deepEqual(w.fake.paths('market/'), []);
  }
  // the buyer holds A at ★4 (above the listing) or ★1 (below); his claim lands, but the commit after the card
  // came fails: his A is back exactly as it was (his own level), the claim is left to decide, reconcile hands it over once
  for (const own of [4, 1]) {
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 1 }, enh: { [A]: 3 } });
    const bob = w.add('bob', { coins: 9000, cards: { [A]: 1 }, enh: { [A]: own } });
    const id = await aliceOffers(w, alice, starGive, priceWant);
    bob.failAt = bob.commits + 2; // the 'claiming' commit goes through, the 'done' one fails
    const r = await bob.net.acceptOffer(bob.save, id);
    const tag = `bob at ★${own}`;
    assert.deepEqual([r.ok, r.reason, r.pending], [false, T.REASONS.saveFailed, true], tag);
    assert.deepEqual([bob.save.cards[A], lvl(bob.save, A), bob.save.coins], [1, own, 9000 - PRICE], `${tag}: as before the card came; the price held`);
    assert.deepEqual(bob.net.escrow(bob.save).map((e) => [e.state, e.items]), [['claiming', priceWant]], tag);
    const rec = await bob.net.reconcile(bob.save);
    assert.deepEqual(rec.events.map((e) => [e.type, e.items]), [['bought', starGive]], tag);
    assert.deepEqual([bob.save.cards[A], lvl(bob.save, A), bob.save.coins], [2, Math.max(own, STARS), 9000 - PRICE], tag);
    assert.deepEqual((await bob.net.reconcile(bob.save)).events, [], `${tag}: once`);
  }
  { // the cancel lands but the commit of the refund fails (she got a new A to ★1 meanwhile): back to that, refunded once later
    const w = world();
    const alice = w.add('alice', { coins: 1000, cards: { [A]: 1 }, enh: { [A]: 3 } });
    const id = await aliceOffers(w, alice, starGive, priceWant);
    alice.save.cards[A] = 1;
    alice.save.enh[A] = 1;
    const snap = clone({ coins: alice.save.coins, cards: alice.save.cards, enh: alice.save.enh });
    alice.failAt = alice.commits + 2;
    const c = await alice.net.cancelOffer(alice.save, id);
    assert.deepEqual([c.ok, c.reason], [false, T.REASONS.saveFailed]);
    assert.deepEqual({ coins: alice.save.coins, cards: alice.save.cards, enh: alice.save.enh }, snap);
    assert.equal(alice.net.pendingCount(alice.save), 1, 'the cancel is left to decide');
    const s = await alice.net.settle(alice.save);
    assert.deepEqual(s.events.map((e) => [e.type, e.items]), [['refund', starGive]]);
    assert.deepEqual([alice.save.cards[A], lvl(alice.save, A)], [2, STARS]);
    assert.deepEqual((await alice.net.settle(alice.save)).events, [], 'once');
  }
});

await test('without the bank\'s undo: a card that cannot be taken back keeps its step (never handed over twice), and the stars still end right', async () => {
  { // bob holds A at ★4; the commit after the ★3 copy came fails; taking it back is refused (his A is at ★4, not ★3):
    // the step stays done in memory - never "not done" beside the card it gave - and nothing is handed over twice
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 1 }, enh: { [A]: 3 } });
    const bob = w.add('bob', { coins: 9000, cards: { [A]: 1 }, enh: { [A]: 4 }, bank: inverseBank });
    const id = await aliceOffers(w, alice, starGive, priceWant);
    bob.failAt = bob.commits + 2;
    const r = await bob.net.acceptOffer(bob.save, id);
    assert.deepEqual([r.ok, r.reason], [false, T.REASONS.saveFailed]);
    assert.deepEqual([bob.save.cards[A], lvl(bob.save, A), bob.net.pendingCount(bob.save)], [2, 4, 0], 'the card and its done step stay together');
    assert.deepEqual(bob.save.trade.entries.map((e) => e.state), ['done']);
    assert.ok(canonical(bob.save.trade));
    assert.deepEqual((await bob.net.reconcile(bob.save)).events, [], 'nothing to hand over again');
    assert.deepEqual([bob.save.cards[A], lvl(bob.save, A)], [2, 4]);
    // what reached the disk is the step before it (the claim in flight): a restart from there ends the same way, once
    const again = bob.restart();
    assert.deepEqual([again.save.cards[A], again.save.trade.entries.map((e) => e.state)], [1, ['claiming']]);
    assert.deepEqual((await again.net.reconcile(again.save)).events.map((e) => e.type), ['bought']);
    assert.deepEqual([again.save.cards[A], lvl(again.save, A), again.save.coins], [2, 4, 9000 - PRICE]);
    assert.deepEqual((await again.net.reconcile(again.save)).events, []);
  }
  { // bob at ★1: taking the ★3 copy back is not exact (★1 -> ★3 -> ★0), but the step is redone once and the higher level wins
    const w = world();
    const alice = w.add('alice', { coins: 0, cards: { [A]: 1 }, enh: { [A]: 3 } });
    const bob = w.add('bob', { coins: 9000, cards: { [A]: 1 }, enh: { [A]: 1 }, bank: inverseBank });
    const id = await aliceOffers(w, alice, starGive, priceWant);
    bob.failAt = bob.commits + 2;
    assert.equal((await bob.net.acceptOffer(bob.save, id)).pending, true);
    assert.equal(bob.net.pendingCount(bob.save), 1);
    assert.deepEqual((await bob.net.reconcile(bob.save)).events.map((e) => e.type), ['bought']);
    assert.deepEqual([bob.save.cards[A], lvl(bob.save, A)], [2, STARS], 'max(★1, ★3)');
  }
});

console.log(`\ntrade.test.js: ${passed} tests passed`);
