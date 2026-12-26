// node tests/online-hardening.test.js - what strangers, old tabs and slow lines can do to the online parts of the game.
//
// 1. The Firestore Rules of docs/02-systems/firebase.md, as the owner pastes them, read by tests/fake-db.js (parseRules):
//    everything the game itself writes passes them (the real modules run over cloud-firebase.js on a store that asks
//    the Rules at every call), and what a stranger's own code might write does not. A new field or a new kind of write
//    that the Rules would refuse shows here first: change the Rules with it, and tell the owner to paste them again.
// 2. The game without those Rules (a project that still has the old ones): tampered sales, a flooded 우편함, a talk and a
//    count held by times that are not here yet.
// 3. Several tabs of one browser: a tab out of sight changes nothing, writes nothing old and costs nothing; a call for a
//    match is answered once. Calls from somebody who is not a friend.
// 4. A store that comes late, and one whose clock is learned late.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as F from '../game/cloud-firebase.js';
import * as T from '../game/trade-net.js';
import * as L from '../game/logic.js';
import * as I from '../game/inbox.js';
import * as H from '../game/hub.js';
import * as H2 from '../game/hub.js?tab=2';   // the same module once more: a second tab of the same browser
import * as W from '../game/world.js';
import * as P from '../game/presence.js';
import * as PF from '../game/profile.js';
import * as D from '../game/data.js';
import { createCalls, SDP_MAX } from '../game/live-net.js';
import { startLive } from '../game/live.js';
import { bootTrade } from '../game/trade.js';
import { parseRules, rulesAllow, createFakeFirestore, createFakeDb } from './fake-db.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000, what = 'it') => { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) assert.fail(`timed out: ${what}`); await tick(5); } };
const clone = (x) => JSON.parse(JSON.stringify(x));

const RULES_TEXT = /```\n(rules_version[\s\S]*?)```/.exec(readFileSync(new URL('../docs/02-systems/firebase.md', import.meta.url), 'utf8').replace(/\r/g, ''))[1];
const RULES = parseRules(RULES_TEXT);
const OLD_RULES = null;       // a project from before: every signed-in browser may write nearly everything

const ALICE = 'aliceUid00000000000000000001';
const BOB = 'bobUid0000000000000000000001';
const CAROL = 'carolUid00000000000000000001';
const MALLORY = 'malloryUid000000000000000001';
const CARD = 'KH01-0';
const dbFor = (pr, uid, off = 0) => F.createFirestoreDb({ sdk: pr.forUser(uid), fs: pr.fs, serverNow: () => pr.clock.t + off });

// ---- a page: what hub.js, live.js and trade.js read of the browser ----------------------------------------------
const page = { visible: true, dialog: false, match: false, on: new Map(), store: new Map() };
const fire = (name, e = {}) => { for (const fn of [...(page.on.get(name) || [])]) fn({ key: null, ...e }); };
const target = {
  addEventListener: (name, fn) => { if (!page.on.has(name)) page.on.set(name, new Set()); page.on.get(name).add(fn); },
  removeEventListener: (name, fn) => { if (page.on.has(name)) page.on.get(name).delete(fn); },
};
const localStorage = {
  getItem: (k) => (page.store.has(k) ? page.store.get(k) : null),
  setItem: (k, v) => { page.store.set(k, String(v)); setImmediate(() => fire('storage', { key: k })); }, // the other tabs hear it
  removeItem: (k) => { page.store.delete(k); },
};
globalThis.window = { ...target, localStorage, dispatchEvent: (e) => fire(e.type), RTCPeerConnection: function none() {} };
globalThis.document = {
  ...target, title: '연구실 드림팀',
  get visibilityState() { return page.visible ? 'visible' : 'hidden'; },
  querySelector: (sel) => (sel === 'dialog[open]' ? page.dialog || null : sel === '.st-match' ? page.match || null : sel === '#coach' ? page.coach || null : null),
};
const show = (on) => { page.visible = on; fire('visibilitychange'); };
const freshPage = () => { page.visible = true; page.dialog = false; page.match = false; page.coach = false; page.store.clear(); W.resetWorld(); H.resetHub(); H2.resetHub(); };

/** The part of app.js that hub.js and live.js use. o = { uid, db, save }; `newer` = the save another tab has stored. */
function appOf({ uid, db, save = L.newSave(), name = '' }) {
  if (name) L.setProfileName(save, name);
  const app = {
    save, toasts: [], commits: 0, synced: 0, newer: null, viewId: 'lobby', questions: [], published: 0,
    db: D.buildDB(),
    store: { cloud: async () => ({ db, uid, canWrite: true }), otherTabSave: () => app.newer },
    syncFromOtherTab() { app.synced += 1; if (!app.newer) return false; app.save = app.newer; app.newer = null; return true; },
    commit() { app.commits += 1; app.save.rev += 1; },
    toast: (text) => { app.toasts.push(text); }, sfx() {}, refreshLobby() {}, go(id) { app.viewId = id; }, now: () => new Date(),
    dialog(o) {
      let done; const p = new Promise((r) => { done = r; });
      const q = { title: o.title, actions: (o.actions || []).map((a) => a.label), open: true, press: (label) => { const a = o.actions.find((x) => x.label === label); assert.ok(a, `${label} in ${q.actions}`); p.close(a.value); } };
      p.close = (v) => { if (!q.open) return; q.open = false; done(v === undefined ? null : v); };
      app.questions.push(q);
      return p;
    },
  };
  return app;
}
const openQuestions = (app) => app.questions.filter((q) => q.open);

// =================================================================================================================
// 1. the Rules
// =================================================================================================================

test('the Rules are read whole: every collection the game keeps, nobody signed out, no other path', () => {
  const now = 1_800_000_000_000;
  for (const c of [...F.ALLOWED.filter((x) => x !== 'inbox'), `market${F.LEASE_SUFFIX}`]) {
    assert.equal(rulesAllow(RULES, { op: 'list', path: `${c}/x`, uid: BOB, now }), true, `${c} is read by a signed-in player`);
    for (const op of ['get', 'list', 'create', 'update', 'delete']) assert.equal(rulesAllow(RULES, { op, path: `${c}/x`, uid: null, before: {}, after: { t: now }, now, lenient: true }), false, `${op} ${c} signed out`);
  }
  assert.equal(rulesAllow(RULES, { op: 'get', path: `${F.CLOCK_COLLECTION}/${BOB}`, uid: BOB, now }), true);
  for (const path of ['data/x', 'secrets/x', `inbox/${BOB}`, `profiles/${BOB}/more/x`]) for (const op of ['get', 'create']) assert.equal(rulesAllow(RULES, { op, path, uid: BOB, after: { t: now }, now, lenient: true }), false, `${op} ${path}`);
  assert.throws(() => parseRules(RULES_TEXT.replace('allow read', 'allow raed')), SyntaxError, 'a slip in the text is noticed');
});

/** A player of the real 거래소: trade-net.js + logic.tradeBank over the adapter, one copy of CARD at ★stars. */
function trader(pr, uid, { coins = 100000, stars = 0, copies = 1, solo = true } = {}) {
  const save = L.newSave();
  save.coins = coins;
  for (let i = 0; i < copies; i++) L.tradeBank.give(save, i === 0 && stars > 0 ? { card: CARD, coins: 0, enh: stars } : { card: CARD, coins: 0 });
  const net = T.createTradeNet({
    db: dbFor(pr, uid), uid, now: () => pr.clock.t, mono: () => pr.clock.t, bank: L.tradeBank, isCard: L.tradeBank.isCard, priceRange: L.tradePriceRange,
    ledger: L.tradeLedger, commit: () => {}, timeoutMs: 400, tabId: uid.slice(0, 4), solo,
    sleep: async (ms) => { pr.clock.t += ms; await new Promise((r) => setImmediate(r)); },
  });
  const has = () => [L.copiesOf(save, CARD), L.enhLevel(save, CARD)];
  const entry = (id) => (save.trade.entries.find((e) => e.id === id) || {}).state;
  const list = async (enh = stars) => { const r = await net.postOffer(save, enh ? { card: CARD, coins: 0, enh } : { card: CARD, coins: 0 }, { card: null, coins: L.tradePriceRange(CARD, enh).min }); assert.ok(r.ok, r.reason); return r.offer; };
  return { uid, save, net, has, entry, list };
}
const HOUR = 3600000;

test('거래소 passes the Rules from the posting to the cleaning up: a sale, a race, taking back, running out, a buyer who says "received"', async () => {
  const pr = createFakeFirestore({ rules: RULES });
  const alice = trader(pr, ALICE, { stars: 3, copies: 3, coins: 0 });
  const bob = trader(pr, BOB, { copies: 0 });
  const carol = trader(pr, CAROL, { copies: 0 });
  // a 강화 카드 is posted; two buyers at once, one gets it
  const o = await alice.list(3);
  assert.equal((await alice.net.acceptOffer(alice.save, o.id)).reason, T.REASONS.own);
  const both = await Promise.all([bob.net.acceptOffer(bob.save, o.id), carol.net.acceptOffer(carol.save, o.id)]);
  await bob.net.reconcile(bob.save); await carol.net.reconcile(carol.save);
  assert.equal(both.filter((r) => r.ok).length, 1, both.map((r) => r.reason).join(' / '));
  await tick();
  const doc = () => pr.docs.get(`market/${o.id}`);
  assert.equal(doc().ack, doc().claimTok, 'the buyer has said "received"');
  assert.deepEqual((await alice.net.settle(alice.save)).events.map((e) => e.type), ['sold']);
  assert.equal(alice.save.coins, o.want.coins);
  // one is taken back, one runs out
  const p2 = await alice.list(0);
  assert.equal((await alice.net.cancelOffer(alice.save, p2.id)).ok, true);
  const p3 = await alice.list(0);
  pr.clock.t += T.OFFER_TTL_MS + 1000;
  assert.deepEqual((await alice.net.settle(alice.save)).events.map((e) => `${e.type}:${e.reason}`), ['refund:expired']);
  assert.deepEqual(alice.has(), [2, 0]);
  // a week later the finished documents are cleaned up by their seller
  pr.clock.t += T.PRUNE_MS + HOUR;
  await alice.net.settle(alice.save);
  assert.deepEqual([o, p2, p3].map((x) => pr.docs.has(`market/${x.id}`)), [false, false, false]);
  assert.deepEqual(pr.refused, [], 'nothing the game does was refused');
  assert.ok(pr.log.filter(([c]) => c === 'runTransaction').length > 8, 'leases were taken all along');
});

test('a claim whose answer is lost and is sent again still passes the Rules', async () => {
  const pr = createFakeFirestore({ rules: RULES });
  const alice = trader(pr, ALICE);
  const o = await alice.list();
  const claim = { status: 'taken', buyer: BOB, claimTok: 'bob.claim.1.abcdefgh', takenAt: pr.clock.t };
  const sdk = pr.forUser(BOB);
  const ref = sdk.doc(pr.fs, `market/${o.id}`);
  await sdk.updateDoc(ref, claim);
  await sdk.updateDoc(ref, claim); // the retry: nothing changes any more
  await sdk.updateDoc(ref, { ack: claim.claimTok });
  await sdk.updateDoc(ref, { ack: claim.claimTok });
  assert.deepEqual(pr.refused, []);
  assert.equal((await alice.net.settle(alice.save)).events[0].type, 'sold');
  await sdk.updateDoc(ref, { ack: claim.claimTok }); // also after the seller was paid
  assert.deepEqual(pr.refused, []);
});

test('전체 채팅, 접속자 수, profiles and the store\'s clock pass the Rules', async () => {
  const pr = createFakeFirestore({ rules: RULES });
  const world = (uid) => W.createWorld({ cloud: async () => ({ db: dbFor(pr, uid), uid, canWrite: true }), now: () => pr.clock.t, name: () => '가람' });
  const a = world(ALICE);
  let seen = null;
  const stop = a.watch((x) => { seen = x; });
  const lines = [];
  for (let i = 0; i < 7; i++) { pr.clock.t += W.WORLD_GAP_MS; const r = await a.say(`${'가나다라마바사아자차'.repeat(12)}${i}`, '열두글자이름입니다열두'); assert.ok(r.ok, r.reason); lines.push(r.line.t); }
  pr.clock.t += W.WORLD_GAP_MS;
  assert.ok((await a.say('🎉'.repeat(200), '👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧')).ok, 'emoticons count more than once');
  await tick(5);
  assert.equal(seen.docs[0].lines.length, W.WORLD_LINES);
  for (const l of seen.docs[0].lines) assert.equal(await a.unsay(l.t), true, 'every line can be taken back, the last one with the document');
  assert.equal(pr.docs.has(`chat/${ALICE}`), false);
  stop();
  // heartbeats: written, counted, an old one swept, taken away at the end
  pr.put('presence/pold0000000000', { t: pr.clock.t - 2 * P.PRESENCE_STALE_MS });
  let n = 0;
  const pres = P.startPresence({ cloud: async () => ({ db: dbFor(pr, ALICE), canWrite: true }), onCount: (x) => { n = x; }, now: () => pr.clock.t, beatMs: 1e9 });
  await tick(5);
  assert.equal(n, 1);
  assert.equal(pr.docs.has('presence/pold0000000000'), false);
  pres.stop();
  await tick(5);
  assert.equal([...pr.docs.keys()].some((k) => k.startsWith('presence/')), false);
  // the profile, also when the game is closed; read, by the friend code and in the ranking
  const ps = PF.createProfiles({ cloud: async () => ({ db: dbFor(pr, ALICE), uid: ALICE, canWrite: true }), now: () => pr.clock.t, doc: null });
  const save = L.newSave();
  L.setProfileName(save, '가람');
  assert.equal(await ps.publish(save), 'ok');
  assert.equal(await ps.publish(save, { force: true, away: true }), 'ok');
  const other = PF.createProfiles({ cloud: async () => ({ db: dbFor(pr, BOB), uid: BOB, canWrite: true }), now: () => pr.clock.t, doc: null });
  assert.equal((await other.findByCode(PF.friendCode(ALICE))).profiles[0].name, '가람');
  assert.equal((await other.top('r')).profiles.length, 1);
  // the store's clock
  pr.clock.t += 7000;
  assert.equal(await F.learnOffset({ sdk: pr.forUser(ALICE), fs: pr.fs, uid: ALICE, now: () => pr.clock.t - 7000 }), 7000);
  assert.deepEqual(pr.refused, []);
});

test('the 우편함 passes the Rules: requests and answers, chat, 답글, 이모티콘, a match\'s handshake and a tournament\'s lines, deleting', async () => {
  freshPage();
  const pr = createFakeFirestore({ rules: RULES, clock: { get t() { return Date.now(); } } });
  const a = appOf({ uid: ALICE, db: dbFor(pr, ALICE), name: '가람' });
  const b = appOf({ uid: BOB, db: dbFor(pr, BOB), name: '나래' });
  H.startHub(a); H2.startHub(b);
  await tick(20);
  assert.equal((await H.sendFriendRequest(a, { uid: BOB, name: '나래' })).ok, true);
  assert.equal((await H.cancelRequest(a, BOB)).ok, true);
  await tick(20);
  assert.equal((await H.sendFriendRequest(a, { uid: BOB, name: '나래' })).ok, true);
  await until(() => H2.hasRequestFrom(ALICE), 2000, 'the request arrives');
  assert.equal((await H2.acceptRequest(b, ALICE)).ok, true);
  await until(() => L.isFriend(a.save, BOB), 2000, 'both are friends');
  assert.equal((await H.sendChat(a, BOB, '가'.repeat(400))).ok, true);
  await until(() => H2.threadWith(ALICE).length === 1, 2000, 'the line arrives');
  assert.equal((await H2.sendChat(b, ALICE, '🔥'.repeat(300), { re: H2.threadWith(ALICE)[0] })).ok, true);
  assert.equal((await H2.toggleReaction(b, ALICE, H2.threadWith(ALICE)[0], '👍')).ok, true);
  await until(() => H.threadWith(BOB).length === 2 && H.threadWith(BOB)[0].rx.length === 1, 2000, 'the answer and the 이모티콘');
  // every line of the handshake, with the largest description a browser may send
  const m = 'call0000000001';
  const sdp = `v=0\r\n${'a=candidate:1 1 udp 2122260223 192.168.0.2 5000 typ host\r\n'.repeat(400)}`.slice(0, SDP_MAX);
  const ps = ['a', 'b', 'c', 'd'].map((x) => ({ id: `${x}Uid0000000000000000000000001`, name: '열여섯글자까지되는이름입니다요', pw: 120 }));
  const said = [
    { y: 'inv', m, name: '열여섯글자까지되는이름입니다요', pw: 120, f: 0, b: 100000, t: 'cup00000000001' }, { y: 'acc', m, sdp }, { y: 'ans', m, sdp }, { y: 'no', m, why: 'busy' }, { y: 'bye', m },
    ...[{ y: 'inv', name: '가람', b: 100000 }, { y: 'yes', name: '나래', pw: 99 }, { y: 'no', why: 'poor' }, { y: 'go', ps, b: 100000 }, { y: 'off' }, { y: 'res', r: 2, w: 3, s: [9, 8], x: 1 }].map((c) => ({ y: 'cup', m: 'cup00000000001', c })),
  ];
  const got = [];
  H2.onDuelLine((from, d) => got.push(d.y === 'cup' ? `cup:${d.c.y}` : d.y));
  // (the second tab of this test stands for another player: what this one holds is not kept from it)
  for (const d of said) { page.store.clear(); assert.equal(await H.sendDuelLine(BOB, d), true, JSON.stringify(d).slice(0, 80)); page.store.clear(); await tick(5); }
  await until(() => got.length >= said.length - 1, 3000, `the lines arrive (${got})`);
  assert.equal((await H.deleteThread(a, BOB)).ok, true);
  await tick(30);
  assert.deepEqual(pr.refused, []);
  H2.onDuelLine(null);
  freshPage();
});

test('what the Rules refuse: other people\'s sales, leases, boxes, lines and times', async () => {
  const pr = createFakeFirestore({ rules: RULES });
  const alice = trader(pr, ALICE, { stars: 3 });
  const o = await alice.list();
  const now = pr.clock.t;
  const doc = pr.docs.get(`market/${o.id}`);
  const lease = pr.docs.get(`market_leases/${o.id}`);
  const no = (what, q) => assert.equal(rulesAllow(RULES, { now, uid: MALLORY, lenient: true, ...q }), false, what);
  const sale = (what, change, q = {}) => no(what, { op: 'update', path: `market/${o.id}`, before: doc, after: { ...doc, ...change }, ...q });
  no('deleting a sale', { op: 'delete', path: `market/${o.id}`, before: doc });
  sale('cancelling it', { status: 'cancelled', refundTok: 'zz.forged.1.abcdefgh', reason: 'cancelled', cancelledAt: now });
  sale('marking it sold and paid', { status: 'done', buyer: MALLORY, claimTok: 'zz.forged.1.abcdefgh', doneTok: 'zz.forged.2.abcdefgh' });
  sale('taking the seller\'s place', { seller: MALLORY });
  sale('taking it with another price', { status: 'taken', buyer: MALLORY, claimTok: 'zz.forged.1.abcdefgh', takenAt: now, want: { card: null, coins: 1 } });
  sale('taking it for somebody else', { status: 'taken', buyer: BOB, claimTok: 'zz.forged.1.abcdefgh', takenAt: now });
  sale('taking one that is taken', { buyer: MALLORY, claimTok: 'zz.forged.1.abcdefgh' }, { before: { ...doc, status: 'taken', buyer: BOB, claimTok: 'bob.claim.1.abcdefgh' }, after: { ...doc, status: 'taken', buyer: MALLORY, claimTok: 'zz.forged.1.abcdefgh' } });
  sale('a seller who hands it to another', { seller: MALLORY }, { uid: ALICE });
  no('a sale in another\'s name', { op: 'create', path: 'market/o-aaaa0001-bbbb0001', after: { ...doc, status: 'open' } });
  // leases
  const later = (p) => ({ holder: `${MALLORY}|t|1`, expiresAt: now + 20000, ...p });
  no('a lease that never ends', { op: 'create', path: 'market_leases/x', after: later({ expiresAt: 9e15 }) });
  no('a lease in another\'s name', { op: 'create', path: 'market_leases/x', after: later({ holder: `${ALICE}|t|1` }) });
  no('a lease with more in it', { op: 'create', path: 'market_leases/x', after: later({ more: 'x' }) });
  assert.ok(lease.holder.startsWith(`${ALICE}|`));
  no('a lease that still runs', { op: 'update', path: `market_leases/${o.id}`, before: { ...lease, expiresAt: now + 15000 }, after: later() });
  // (what may be taken over: a finished one, one whose end is years away or no time at all, my own)
  for (const [what, before] of [['over', { ...lease, expiresAt: now - 1 }], ['frozen', { holder: 'x', expiresAt: 9e15 }], ['junk', { holder: 7, expiresAt: 'x' }], ['empty', {}], ['my own', { holder: `${MALLORY}|other|1`, expiresAt: now + 15000 }]]) {
    assert.equal(rulesAllow(RULES, { op: 'update', path: 'market_leases/x', uid: MALLORY, before, after: later(), now }), true, `a lease that is ${what} is free`);
  }
  // the count, the talk, the boxes, the profiles
  no('a heartbeat from the future', { op: 'create', path: 'presence/p1', after: { t: 8e15 } });
  no('a heartbeat with a load', { op: 'create', path: 'presence/p1', after: { t: now, x: 'x' } });
  const talk = (p) => ({ name: '공지', t: now, lines: [{ t: now, text: 'x' }], ...p });
  no('a line in another\'s name', { op: 'create', path: `chat/${ALICE}`, after: talk() });
  no('somebody\'s lines taken away', { op: 'delete', path: `chat/${ALICE}`, before: talk() });
  for (const [what, p] of [['a document pinned to next year', { t: now + 3e10 }], ['a line pinned to next year', { lines: [{ t: now, text: 'x' }, { t: now + 3e10, text: 'x' }] }], ['no line at all', { lines: [] }], ['six lines', { lines: Array(6).fill({ t: now, text: 'x' }) }],
    ['a very long line', { lines: [{ t: now, text: 'x'.repeat(1000) }] }], ['a line with a load', { lines: [{ t: now, text: 'x', more: 'x' }] }], ['a very long name', { name: 'x'.repeat(500) }], ['more fields', { more: 'x' }]]) {
    no(what, { op: 'update', path: `chat/${MALLORY}`, before: talk(), after: talk(p) });
  }
  const item = (p) => ({ k: 'msg', from: MALLORY, peer: ALICE, text: 'x', t: now, ...p });
  const box = (what, p, q = {}) => no(what, { op: 'create', path: `inbox/${ALICE}/items/abcdefgh0001`, after: item(p), ...q });
  assert.equal(rulesAllow(RULES, { op: 'create', path: `inbox/${ALICE}/items/abcdefgh0001`, uid: MALLORY, after: item(), now }), true, 'anybody may write to anybody');
  box('an item under another\'s id', { from: BOB });
  box('an item of no known kind', { k: 'zzz' });
  box('an item from the future', { t: 8e15 });
  box('an item from last week', { t: now - 7 * 24 * HOUR });
  box('a very long text', { text: 'x'.repeat(5000) });
  box('a very long name', { k: 'req', name: 'x'.repeat(5000) });
  box('a very long description', { k: 'duel', d: { y: 'acc', m: 'call0000000001', sdp: 'x'.repeat(50000) } });
  no('reading another\'s box', { op: 'list', path: `inbox/${ALICE}/items/x` });
  no('deleting from another\'s box', { op: 'delete', path: `inbox/${ALICE}/items/abcdefgh0001`, before: item() });
  no('changing an item in another\'s box', { op: 'update', path: `inbox/${ALICE}/items/abcdefgh0001`, before: item(), after: item() });
  no('another\'s profile', { op: 'update', path: `profiles/${ALICE}`, before: {}, after: { name: 'x' } });
  no('another\'s clock', { op: 'create', path: `clocks/${ALICE}`, after: { t: now } });
});

// =================================================================================================================
// 2. without the Rules
// =================================================================================================================

test('F43: a sale somebody takes away, cancels, hands on or breaks comes back with its stars, once; one marked as sold is paid; claude.ai (several devices) only closes it', async () => {
  const raw = (pr) => ({ sdk: pr.forUser(MALLORY), at: (id) => pr.forUser(MALLORY).doc(pr.fs, `market/${id}`) });
  const attacks = {
    'taken away': async (pr, id) => raw(pr).sdk.deleteDoc(raw(pr).at(id)),
    cancelled: async (pr, id) => raw(pr).sdk.updateDoc(raw(pr).at(id), { status: 'cancelled', reason: 'cancelled', cancelledAt: pr.clock.t, refundTok: 'zz.forged.1.abcdefgh' }),
    'handed on': async (pr, id) => raw(pr).sdk.updateDoc(raw(pr).at(id), { seller: MALLORY }),
    broken: async (pr, id) => raw(pr).sdk.setDoc(raw(pr).at(id), { v: 1, junk: true }),
    sold: async (pr, id) => raw(pr).sdk.updateDoc(raw(pr).at(id), { status: 'done', buyer: MALLORY, claimTok: 'zz.forged.1.abcdefgh', doneTok: 'zz.forged.2.abcdefgh', takenAt: pr.clock.t, doneAt: pr.clock.t }),
  };
  for (const [name, attack] of Object.entries(attacks)) {
    for (const by of ['settle', 'cancel']) {
      const pr = createFakeFirestore({ rules: OLD_RULES });
      const alice = trader(pr, ALICE, { stars: 3, coins: 0 });
      const o = await alice.list();
      assert.deepEqual(alice.has(), [0, 0], 'in escrow');
      await attack(pr, o.id);
      if (by === 'cancel') {
        // her 거두기 press: the card at once (a sold one: "somebody bought it", and it is paid)
        const c = await alice.net.cancelOffer(alice.save, o.id);
        if (name === 'sold') assert.equal(c.reason, T.REASONS.taken); else assert.deepEqual([c.ok, c.refunded], [true, { card: CARD, coins: 0, enh: 3 }], `${name}: ${c.reason}`);
      }
      const s = await alice.net.settle(alice.save);
      const again = await alice.net.settle(alice.save);
      if (name === 'sold') assert.deepEqual([s.events.map((e) => e.type), alice.save.coins, alice.has(), alice.entry(o.id)], [['sold'], o.want.coins, [0, 0], 'done'], `${name}, ${by}`);
      else assert.deepEqual([s.events.map((e) => `${e.type}:${e.reason}`), alice.save.coins, alice.has(), alice.entry(o.id)], [by === 'settle' ? ['refund:tampered'] : [], 0, [1, 3], 'refunded'], `${name}, ${by}`);
      assert.deepEqual([again.events, again.pending, alice.net.escrow(alice.save)], [[], 0, []], 'once');
      if (name === 'handed on' || name === 'broken') assert.equal(pr.docs.has(`market/${o.id}`), false, 'nobody buys it there as well');
    }
    // two devices of one account share one save on claude.ai: the other one took the refund
    const pr = createFakeFirestore({ rules: OLD_RULES });
    const phone = trader(pr, ALICE, { stars: 3, coins: 0, solo: false });
    const o = await phone.list();
    await attack(pr, o.id);
    await phone.net.settle(phone.save);
    assert.deepEqual([phone.has(), phone.save.coins], [[0, 0], 0], `${name}: not given twice there`);
  }
});

test('F43: a step under way when a stranger changes the document is decided in the seller\'s favour, once; a document of a newer game is left alone', async () => {
  for (const [state, change, want] of [
    ['cancelling', null, 'card'], ['cancelling', { status: 'cancelled', refundTok: 'zz.forged.1.abcdefgh' }, 'card'], ['cancelling', { status: 'done', buyer: MALLORY, claimTok: 'zz.forged.1.abcdefgh', doneTok: 'zz.forged.2.abcdefgh' }, 'coins'],
    ['settling', null, 'coins'], ['settling', { status: 'done', buyer: BOB, claimTok: 'bob.claim.1.abcdefgh', doneTok: 'zz.forged.2.abcdefgh' }, 'coins'],
  ]) {
    const pr = createFakeFirestore({ rules: OLD_RULES });
    const alice = trader(pr, ALICE, { stars: 2, coins: 0 });
    const o = await alice.list();
    Object.assign(alice.save.trade.entries[0], { state, token: 'alic.step.9.abcdefgh' }); // the game was closed in the middle of this step
    if (change) pr.put(`market/${o.id}`, { ...pr.docs.get(`market/${o.id}`), ...change }); else pr.docs.delete(`market/${o.id}`);
    for (let i = 0; i < 3; i++) await alice.net.settle(alice.save);
    assert.deepEqual([alice.has(), alice.save.coins], want === 'card' ? [[1, 2], 0] : [[0, 0], o.want.coins], `${state} ${JSON.stringify(change)}`);
  }
  const pr = createFakeFirestore({ rules: OLD_RULES });
  const alice = trader(pr, ALICE, { stars: 2 });
  const o = await alice.list();
  pr.put(`market/${o.id}`, { ...pr.docs.get(`market/${o.id}`), v: 3, bundle: ['x'] });
  assert.deepEqual((await alice.net.settle(alice.save)).events, []);
  assert.deepEqual([alice.has(), alice.entry(o.id), pr.docs.has(`market/${o.id}`)], [[0, 0], 'open', true]);
});

test('F43: a lease with an end years ahead does not freeze a sale; one the server still counts is busy, not "no write access"', async () => {
  const pr = createFakeFirestore({ rules: OLD_RULES });
  const alice = trader(pr, ALICE, { stars: 3 });
  const o = await alice.list();
  pr.put(`market_leases/${o.id}`, { holder: 'mallory', expiresAt: 9e15 });
  assert.equal((await alice.net.cancelOffer(alice.save, o.id)).ok, true);
  assert.deepEqual(alice.has(), [1, 3]);
  // bob's clock runs six seconds ahead: he takes alice's running lease for finished, the Rules do not
  const strict = createFakeFirestore({ rules: RULES });
  strict.put('market_leases/o1', { holder: `${ALICE}|t|1`, expiresAt: strict.clock.t + 5000 });
  const r = await dbFor(strict, BOB, 6000).doc('market/o1').acquire({ holder: `${BOB}|t|1`, ttlMs: 20000 });
  assert.deepEqual([r.acquired, Date.parse(r.expiresAt)], [false, strict.clock.t + 7000]);
  assert.equal(strict.refused.length, 1);
  // somebody the Rules do not let write at all hears that
  await assert.rejects(dbFor(strict, BOB).doc('market/o2').acquire({ holder: 'not-his-id|t|1', ttlMs: 20000 }), (e) => e.code === 'invalid_argument');
});

test('F44: strangers cannot push a friend\'s talk or a new request out of the 우편함, and their items go first when it fills up', async () => {
  freshPage();
  const pr = createFakeFirestore({ rules: OLD_RULES });
  const boxOf = (uid) => I.createInbox({ cloud: async () => ({ db: dbFor(pr, uid), uid, canWrite: true }) });
  const app = appOf({ uid: ALICE, db: dbFor(pr, ALICE) });
  L.addFriend(app.save, BOB, '나래', 1, ALICE);
  const bob = boxOf(BOB);
  for (let i = 0; i < 24; i++) { pr.clock.t += 60000; await bob.send(ALICE, 'msg', { text: `말 ${i}` }); }
  H.startHub(app);
  await until(() => H.threadWith(BOB).length === 24, 2000, 'the talk');
  const put = (id, body) => pr.put(`inbox/${ALICE}/items/${id}`, body);
  // 150 items dated years ahead hold no place
  for (let i = 0; i < I.ITEMS_MAX; i++) put(`far${String(i).padStart(9, '0')}`, { k: 'msg', from: MALLORY, peer: ALICE, text: '', t: 8e15 - i });
  // junk of an hour ahead, chat of a stranger, and a hundred requests of one account
  for (let i = 0; i < 130; i++) put(`junk${String(i).padStart(8, '0')}`, { k: 'msg', from: MALLORY, peer: ALICE, text: '', t: pr.clock.t + HOUR + i });
  for (let i = 0; i < 200; i++) { pr.clock.t += 10; put(`spam${String(i).padStart(8, '0')}`, { k: 'msg', from: MALLORY, peer: ALICE, text: '.', t: pr.clock.t }); if (i % 20 === 0) await tick(5); }
  for (let i = 0; i < 100; i++) put(`ask${String(i).padStart(9, '0')}`, { k: 'req', from: MALLORY, name: '편지환', t: pr.clock.t + i });
  await until(() => !pr.docs.has(`inbox/${ALICE}/items/spam00000199`) && H.threadWith(BOB).length === 24, 4000, 'room is made');
  pr.clock.t += 60000;
  await bob.send(ALICE, 'msg', { text: '들려?' });
  await boxOf(CAROL).send(ALICE, 'req', { name: '다온' });
  await until(() => H.threadWith(BOB).length === 25 && H.hasRequestFrom(CAROL), 3000, 'the friend\'s line and the new request');
  assert.equal([...pr.docs.entries()].filter(([k, d]) => k.startsWith(`inbox/${ALICE}/`) && d.from === BOB).length, 25, 'no line of the friend was deleted');
  assert.equal(app.toasts.filter((t) => /친구 요청/.test(t) && /편지환/.test(t)).length, 1, 'one toast for one sender');
  assert.deepEqual(H.hubState(app.save).requests.map((r) => r.name).sort(), ['다온', '편지환']);
  // a talk that fills the box by itself: its oldest lines go, as before
  freshPage();
  const app2 = appOf({ uid: CAROL, db: dbFor(pr, CAROL) });
  L.addFriend(app2.save, BOB, '나래', 1, CAROL);
  for (let i = 0; i < I.ITEMS_MAX + 5; i++) pr.docs.set(`inbox/${CAROL}/items/talk${String(i).padStart(8, '0')}`, { k: 'msg', from: BOB, peer: CAROL, text: `${i}`, t: 1000 + i });
  H.startHub(app2);
  await until(() => [...pr.docs.keys()].filter((k) => k.startsWith(`inbox/${CAROL}/`)).length < I.ITEMS_MAX, 3000, 'the oldest go');
  assert.equal(pr.docs.has(`inbox/${CAROL}/items/talk${String(I.ITEMS_MAX + 4).padStart(8, '0')}`), true);
  freshPage();
});

test('F44: items carry the store\'s time; a document of the box that is no item is named, an item is never lost for a hidden or behind tab', async () => {
  freshPage();
  const pr = createFakeFirestore({ rules: RULES });
  // this device's clock is two hours ahead: with its own time the Rules would refuse the message
  const box = I.createInbox({ cloud: async () => ({ db: dbFor(pr, ALICE), uid: ALICE, canWrite: true }), now: () => pr.clock.t + 2 * HOUR });
  const r = await box.send(BOB, 'msg', { text: '안녕' });
  assert.deepEqual([r.ok, r.item.t, pr.refused], [true, pr.clock.t, []]);
  pr.put(`inbox/${ALICE}/items/broken000001`, { k: 'msg', from: BOB, t: 5 });
  let seen = null;
  const stop = box.watch((s) => { seen = s; });
  await until(() => seen, 1000, 'the box');
  assert.deepEqual([seen.junk, seen.items.length, seen.full], [['broken000001'], 1, false]);
  stop();
  // a friend made in another tab: this tab's save does not know them yet, so their lines are nobody's to delete here
  const app = appOf({ uid: ALICE, db: dbFor(pr, ALICE) });
  app.newer = L.newSave();
  app.newer.rev = 9;
  L.addFriend(app.newer, CAROL, '다온', 1, ALICE);
  for (let i = 0; i < 130; i++) pr.docs.set(`inbox/${ALICE}/items/new${String(i).padStart(9, '0')}`, { k: 'msg', from: CAROL, peer: ALICE, text: `${i}`, t: pr.clock.t - i });
  H.startHub(app);
  await tick(40);
  assert.equal([...pr.docs.values()].filter((d) => d.from === CAROL).length, 130);
  freshPage();
});

test('a live query keeps up with the time: it is asked anew after half a day, the old one ends after that', () => {
  const real = [globalThis.setInterval, globalThis.clearInterval];
  let turn = null;
  globalThis.setInterval = (fn) => { turn = fn; return 7; };
  globalThis.clearInterval = (t) => { if (t === 7) turn = null; };
  try {
    let t = 1000;
    const log = [];
    const stop = I.watchDays(() => t, (until) => { log.push(`ask ${until}`); return () => log.push(`end ${until}`); });
    t += 11 * HOUR; turn();
    assert.deepEqual(log, [`ask ${1000 + 24 * HOUR}`]);
    t += 2 * HOUR; turn(); // (a device that slept: the wall clock counts)
    assert.deepEqual(log.slice(1), [`ask ${t + 24 * HOUR}`, `end ${1000 + 24 * HOUR}`]);
    stop();
    assert.equal(log.length, 4);
    assert.equal(turn, null);
  } finally { [globalThis.setInterval, globalThis.clearInterval] = real; }
});

test('F45: lines and documents from the future hold neither the bottom of the 전체 채팅 nor the places of its speakers; a wrong clock is put right', async () => {
  const pr = createFakeFirestore({ rules: OLD_RULES });
  const world = (uid, off = 0) => W.createWorld({ cloud: async () => ({ db: dbFor(pr, uid, off), uid, canWrite: true }), now: () => pr.clock.t });
  let last = null;
  const stop = world(ALICE).watch((x) => { last = x; });
  const bob = world(BOB);
  await bob.say('안녕', '나래');
  const year = pr.clock.t + 365 * 24 * HOUR;
  pr.put(`chat/${MALLORY}`, { name: '공지', t: year, lines: [1, 2, 3].map((i) => ({ t: year + i, text: `고정 ${i}` })) });
  pr.put('chat/mallory2', { name: '공지', t: pr.clock.t + HOUR, lines: [{ t: pr.clock.t + HOUR, text: '한 시간 뒤' }, { t: pr.clock.t, text: '지금' }] });
  for (let i = 0; i < 40; i++) pr.put(`chat/empty${i}`, { name: 'x', t: pr.clock.t + 1000 + i, lines: [] });
  pr.clock.t += 4000;
  assert.equal((await bob.say('보여요?', '나래')).ok, true);
  await tick(10);
  const talk = () => W.mergeLines(last.docs).map((l) => l.text);
  assert.deepEqual(talk(), ['안녕', '지금', '보여요?']);
  // bob's old game wrote a line with a clock three days ahead: his next line is said now, not after that one
  pr.put(`chat/${BOB}`, { name: '나래', t: pr.clock.t + 72 * HOUR, lines: [{ t: pr.clock.t + 72 * HOUR, text: '사흘 뒤' }] });
  const again = world(BOB);
  pr.clock.t += 4000;
  const r = await again.say('이제 됐다', '나래');
  assert.deepEqual([r.ok, r.line.t], [true, pr.clock.t]);
  assert.deepEqual(pr.docs.get(`chat/${BOB}`).lines.map((l) => l.text), ['이제 됐다']);
  stop();
  // claude.ai has no clock of its own: a reader whose device runs slow still sees what is said now
  assert.equal(W.readDoc({ lines: [{ t: 50, text: 'a' }, { t: 90, text: 'b' }] }, 'a-1', 60).lines.length, 1);
  const fake = createFakeDb({ start: 1_800_000_000_000 });
  const slow = W.createWorld({ cloud: async () => ({ db: fake.forViewer('acct-a'), uid: 'acct-a', canWrite: true }), now: () => 1_800_000_000_000 - 20 * 60000 });
  fake.put('chat/acct-b', { name: 'b', t: 1_800_000_000_000, lines: [{ t: 1_800_000_000_000, text: '지금' }] });
  let seen = null;
  const off = slow.watch((x) => { seen = x; });
  await until(() => seen && seen.ok, 1000, 'the talk');
  assert.equal(seen.docs.length, 1);
  off();
});

test('F45: the friend code stands beside a name that two accounts wear, or that is mine or a friend\'s', () => {
  const save = L.newSave();
  L.setProfileName(save, '편지환');
  L.addFriend(save, BOB, '나래', 1, ALICE);
  L.setFriendAlias(save, BOB, '우리 나래');
  const line = (uid, name) => ({ uid, name, t: 1, text: 'x' });
  const odd = (...lines) => [...W.doubtful(lines, save, ALICE)].sort();
  assert.deepEqual(odd(line(ALICE, '편지환'), line(BOB, '나래'), line(CAROL, '다온')), []);
  assert.deepEqual(odd(line(MALLORY, '편지 환'), line(CAROL, '다온')), [MALLORY], 'my name');
  assert.deepEqual(odd(line(MALLORY, '나래')), [MALLORY], 'a friend\'s');
  assert.deepEqual(odd(line(MALLORY, '우리 나래'), line(BOB, '나래')), [MALLORY], 'what I call them');
  assert.deepEqual(odd(line(MALLORY, '다온'), line(CAROL, '다온')), [CAROL, MALLORY].sort(), 'the same one twice');
  assert.equal(PF.codedName('편지환', MALLORY), `편지환(${PF.friendCode(MALLORY)})`);
  assert.equal(Array.from(PF.codedName('열두글자까지되는이름임', MALLORY, 16)).length, 16);
  assert.match(PF.codedName('', MALLORY, 16), /^플레이어\([A-Z2-9]{6}\)$/);
});

test('F48: heartbeats from the future are not counted and are cleaned up', async () => {
  const pr = createFakeFirestore({ rules: OLD_RULES });
  for (let i = 0; i < 12; i++) pr.put(`presence/pfake${String(i).padStart(9, '0')}`, { t: 8e15 });
  pr.put('presence/pother0000000', { t: pr.clock.t + 20000 }); // a clock a little ahead counts
  const counts = [];
  const p = P.startPresence({ cloud: async () => ({ db: dbFor(pr, ALICE), canWrite: true }), onCount: (n) => counts.push(n), now: () => pr.clock.t, beatMs: 1e9 });
  await tick(5);
  assert.deepEqual(counts, [2]);
  for (let i = 0; i < 70; i++) { pr.clock.t += P.PRESENCE_BEAT_MS; await p.beat(); }
  assert.equal([...pr.docs.keys()].filter((k) => k.startsWith('presence/pfake')).length, 0);
  assert.equal(counts[counts.length - 1], 1);
  assert.ok(pr.log.filter(([c, path]) => c === 'getDocs' && path === 'presence').length <= 8, 'one query for a cleaning');
  p.stop();
});

// =================================================================================================================
// 3. tabs, and calls
// =================================================================================================================

test('F46: a tab out of sight for longer than the grace neither counts nor beats nor writes a profile, and is back at once', async () => {
  freshPage();
  const pr = createFakeFirestore({ rules: RULES });
  const counts = [];
  const p = P.startPresence({ cloud: async () => ({ db: dbFor(pr, ALICE), canWrite: true }), onCount: (n) => counts.push(n), now: () => pr.clock.t, doc: document, beatMs: 1e9 });
  const ps = PF.createProfiles({ cloud: async () => ({ db: dbFor(pr, ALICE), uid: ALICE, canWrite: true }), now: () => pr.clock.t });
  const save = L.newSave();
  await tick(5);
  assert.equal(await ps.publish(save, { force: true }), 'ok');
  show(false);
  // within the grace: still there, but nobody looks at the number
  pr.log.length = 0;
  pr.clock.t += P.PRESENCE_HIDDEN_MS - 1000;
  await p.beat(); await p.look();
  assert.equal(await ps.publish(save, { force: true }), 'ok');
  assert.deepEqual(pr.log.map(([c, path]) => `${c} ${path.split('/')[0]}`), ['setDoc presence', 'setDoc profiles']);
  // past it: the heartbeat goes, and then nothing at all
  pr.clock.t += 1000;
  await p.beat();
  await tick(5);
  assert.equal([...pr.docs.keys()].some((k) => k.startsWith('presence/')), false);
  pr.log.length = 0;
  for (let i = 0; i < 20; i++) { pr.clock.t += 40000; await p.beat(); await p.look(); assert.equal(await ps.publish(save, { force: true }), 'hidden'); }
  assert.equal(await ps.publish(save, { force: true, away: true }), 'hidden', 'closing it says nothing either: it had left long ago');
  assert.deepEqual(pr.log, []);
  const told = counts.length;
  show(true);
  await tick(5);
  assert.equal(counts.length, told + 1);
  assert.equal([...pr.docs.keys()].some((k) => k.startsWith('presence/')), true);
  assert.equal(await ps.publish(save, { force: true }), 'ok');
  p.stop();
});

test('F47: a tab out of sight leaves the save alone; shown again it takes the newest save first and then does what waited', async () => {
  freshPage();
  const pr = createFakeFirestore({ rules: RULES, clock: { get t() { return Date.now(); } } });
  const app = appOf({ uid: ALICE, db: dbFor(pr, ALICE), name: '옛이름' });
  L.noteRequestSent(app.save, BOB, 1, ALICE);
  L.addFriend(app.save, CAROL, '다온', 1, ALICE);
  app.profiles = { getMany: async (ids) => new Map(ids.map((id) => [id, { name: '새 다온' }])), publish: async () => { app.published += 1; return 'ok'; }, useNewest(fn) { app.newestOf = fn; } };
  show(false);
  H.startHub(app);
  await tick(20);
  await I.createInbox({ cloud: async () => ({ db: dbFor(pr, BOB), uid: BOB, canWrite: true }) }).send(ALICE, 'acc', { name: '나래' });
  await tick(30);
  assert.deepEqual([app.commits, L.isFriend(app.save, BOB), H.markNoticesSeen(app)], [0, false, false], 'nothing is changed behind the player\'s back');
  assert.equal([...pr.docs.keys()].some((k) => k.startsWith(`inbox/${ALICE}/`)), true, 'the answer waits in the box');
  // meanwhile another tab went on: coins, a new name
  const newer = clone(app.save);
  newer.rev = 50; newer.coins = 77777;
  L.setProfileName(newer, '새이름');
  app.newer = newer;
  assert.equal(app.newestOf(), newer, 'the profile is written from the newest save');
  show(true);
  await until(() => L.isFriend(app.save, BOB) && L.friendList(app.save).some((f) => f.name === '새 다온'), 2000, 'what waited');
  assert.deepEqual([app.save.coins, L.profileName(app.save), L.isFriend(app.save, CAROL)], [77777, '새이름', true]);
  assert.ok(app.synced >= 1 && app.commits >= 1);
  await until(() => ![...pr.docs.keys()].some((k) => k.startsWith(`inbox/${ALICE}/`)), 1000, 'the box is empty');
  // a change in a tab in sight also starts from the newest save
  app.newer = clone(app.save); app.newer.rev = 90; app.newer.coins = 5;
  assert.equal((await H.sendFriendRequest(app, { uid: MALLORY, name: 'x' })).ok, true);
  assert.deepEqual([app.save.coins, L.isRequested(app.save, MALLORY)], [5, true]);
  freshPage();
});

test('F47: the owner\'s gift is taken from the newest save, never a second time by an old tab', async () => {
  freshPage();
  const gift = L.GIFTS.find((g) => g.reset);
  // an account id with the gift's friend code
  let uid = '';
  for (let i = 0; !uid; i++) if (PF.friendCode(`gift${i}`) === gift.code || i > 5e6) uid = i > 5e6 ? 'none' : `gift${i}`;
  if (uid === 'none') return; // (none among these ids: nothing to show here)
  const pr = createFakeFirestore({ rules: OLD_RULES });
  const app = appOf({ uid, db: dbFor(pr, uid) });
  app.save.coins = 1;
  const newer = clone(app.save);
  newer.rev = 9; newer.coins = 424242; newer.gifts = L.GIFTS.map((g) => g.id);
  app.newer = newer;
  show(false);
  H.startHub(app);
  await tick(20);
  assert.deepEqual([app.save.coins, app.commits], [1, 0]);
  show(true);
  await tick(30);
  assert.equal(app.save.coins, 424242, 'the account was not started again');
  freshPage();
});

test('an old tab writes neither an old name nor old 트로피 (qa-b#3)', async () => {
  const pr = createFakeFirestore({ rules: RULES });
  const ps = PF.createProfiles({ cloud: async () => ({ db: dbFor(pr, ALICE), uid: ALICE, canWrite: true }), now: () => pr.clock.t, doc: null });
  const old = L.newSave(); old.rev = 5; L.setProfileName(old, '옛이름');
  const now = L.newSave(); now.rev = 8; L.setProfileName(now, '새이름');
  let other = null;
  ps.useNewest(() => other);
  await ps.publish(old, { force: true });
  assert.equal(pr.docs.get(`profiles/${ALICE}`).name, '옛이름');
  other = now;
  await ps.publish(old, { force: true });
  assert.equal(pr.docs.get(`profiles/${ALICE}`).name, '새이름');
  other = { ...clone(old), rev: 2 };   // an older save lying there is not taken for a newer one
  await ps.publish(now, { force: true });
  assert.equal(pr.docs.get(`profiles/${ALICE}`).name, '새이름');
});

/** Two tabs of one browser with live-net's real calls over the 우편함; a question is an app.dialog as in live.js. */
function tabs(pr, uid, save = L.newSave()) {
  return [H, H2].map((hub) => {
    const app = appOf({ uid, db: dbFor(pr, uid), save: clone(save) });
    const calls = createCalls({ send: (to, body) => hub.sendDuelLine(to, body), makePeer: () => ({ link: { open: true, close() {} }, offer: async () => 'v=0 offer', finish: async () => {}, close() {} }) });
    hub.onDuelLine((from, d) => { if (d.y === 'cup') (app.cup = app.cup || []).push(d.c.y); calls.receive(from, d); });
    calls.onInvite = (inv) => {
      const p = app.dialog({ title: `${inv.name} 님의 온라인 대전 신청`, actions: [{ label: '거절', value: false }, { label: '수락', value: true }] });
      inv.onGone(() => p.close(null));
      p.then(async (v) => { app.answer = v; if (v === true) app.link = await inv.accept(); else inv.decline(''); });
    };
    hub.startHub(app);
    return app;
  });
}

test('a call rings in every tab until one answers it: the others stop, and leave its further lines to that tab (qa-b#3)', async () => {
  freshPage();
  const pr = createFakeFirestore({ rules: RULES, clock: { get t() { return Date.now(); } } });
  const save = L.newSave();
  L.addFriend(save, BOB, '나래', 1, ALICE);
  const [a, b] = tabs(pr, ALICE, save);
  await tick(20);
  const bob = I.createInbox({ cloud: async () => ({ db: dbFor(pr, BOB), uid: BOB, canWrite: true }) });
  const lines = () => [...pr.docs.entries()].filter(([k]) => k.startsWith(`inbox/${BOB}/`)).map(([, d]) => (d.d.y === 'cup' ? `cup:${d.d.c.y}` : d.d.y));
  // accepted in the first tab
  await bob.send(ALICE, 'duel', { duel: { y: 'inv', m: 'callaccept0001', name: '나래', pw: 80 } });
  await until(() => openQuestions(a).length === 1 && openQuestions(b).length === 1, 2000, 'both ring');
  assert.deepEqual(a.questions[0].actions, ['거절', '수락'], 'a friend\'s call as it always was');
  assert.match(a.questions[0].title, /^나래 님/);
  a.questions[0].press('수락');
  await until(() => !openQuestions(b).length, 1000, 'the other one stops');
  await until(() => lines().includes('acc'), 1000, 'the answer');
  await bob.send(ALICE, 'duel', { duel: { y: 'ans', m: 'callaccept0001', sdp: 'v=0 answer' } });
  await until(() => a.link, 2000, 'the line of the match is connected');
  assert.equal(a.link.ok, true);
  assert.deepEqual(lines(), ['acc'], 'the other tab did not turn it down');
  // turned down in the second tab
  await bob.send(ALICE, 'duel', { duel: { y: 'inv', m: 'calldecline001', name: '나래', pw: 80 } });
  await until(() => openQuestions(a).length === 1 && openQuestions(b).length === 1, 2000, 'both ring again');
  openQuestions(b)[0].press('거절');
  await until(() => !openQuestions(a).length, 1000, 'the first one stops');
  await tick(30);
  assert.deepEqual(lines().sort(), ['acc', 'no'], 'one answer');
  // a tournament: only the tab that said yes takes its lines
  await H.sendDuelLine(BOB, { y: 'cup', m: 'cuptournament1', c: { y: 'yes', name: '가람', pw: 90 } });
  await bob.send(ALICE, 'duel', { duel: { y: 'cup', m: 'cuptournament1', c: { y: 'off' } } });
  await until(() => a.cup, 1000, 'its line');
  await tick(30);
  assert.deepEqual([a.cup, b.cup], [['off'], undefined]);
  await H2.sendDuelLine(BOB, { y: 'cup', m: 'cuptournament1', c: { y: 'no', why: '' } });
  await tick(20);
  assert.equal(lines().includes('cup:no'), false, 'the other tab\'s question that ran out turns nothing down');
  H.onDuelLine(null); H2.onDuelLine(null);
  freshPage();
});

/** A save with a finished draft, so that live.js has a team to bring. */
function playedSave() {
  const s = L.newSave();
  const db = D.buildDB();
  const left = db.squads[0].cardIds.slice();
  const slots = D.FORMATIONS['321'].slots.map((sl) => { const k = left.findIndex((id) => db.byId[id].pos === sl.pos); return k >= 0 ? left.splice(k, 1)[0] : null; }).map((x) => x || left.shift());
  L.startDraft(s, '321', 1000);
  s.current.slots = slots;
  L.finishDraft(s, 2000);
  L.clearResult(s);
  return s;
}

test('calls from somebody who is not a friend (qa-b#5, with the real live.js): the friend code beside the name, one a minute, 이 사람 숨기기, and only a line while the player is busy', async () => {
  freshPage();
  const pr = createFakeFirestore({ rules: RULES, clock: { get t() { return Date.now(); } } });
  const app = appOf({ uid: ALICE, db: dbFor(pr, ALICE), save: playedSave() });
  startLive(app);
  H.startHub(app);
  await tick(20);
  let n = 0;
  const call = (uid, name = '편지환', p = {}) => I.createInbox({ cloud: async () => ({ db: dbFor(pr, uid), uid, canWrite: true }) }).send(ALICE, 'duel', { duel: { y: 'inv', m: `call${String(n += 1).padStart(10, '0')}`, name, pw: 99, ...p } });
  const told = (uid) => [...pr.docs.entries()].filter(([k]) => k.startsWith(`inbox/${uid}/`)).map(([, d]) => `${d.d.y}:${d.d.why || ''}`);
  const code = PF.friendCode(MALLORY);
  // the question names the code; a second call within the minute is turned down without a word, a third is not even answered
  await call(MALLORY);
  await until(() => openQuestions(app).length === 1, 2000, 'the question');
  assert.deepEqual([app.questions[0].title, app.questions[0].actions], [`편지환(${code}) 님의 온라인 대전 신청`, ['이 사람 숨기기', '거절', '수락']]);
  app.questions[0].press('거절');
  await until(() => told(MALLORY).length === 1, 1000, 'the caller hears it');
  await call(MALLORY, '김승수', { b: 1000 }); await call(MALLORY, '관리자'); await call(MALLORY, '공지');
  await tick(60);
  assert.deepEqual([app.questions.length, told(MALLORY)], [1, ['no:', 'no:busy']]);
  // in the middle of something: a line, no question; it opens as the player is free, or goes when the caller gives up
  page.dialog = true;
  await call(BOB, '나래', { f: 1 });
  await until(() => app.toasts.some((t) => t === `나래(${PF.friendCode(BOB)}) 님의 친선 경기 신청 · 창을 닫으면 열려요`), 1000, `the line (${app.toasts})`);
  assert.equal(app.questions.length, 1);
  page.dialog = false;
  await until(() => openQuestions(app).length === 1, 1500, 'it opens');
  assert.match(app.questions[1].title, /^나래\([A-Z2-9]{6}\) 님의 친선 경기 신청$/);
  // 이 사람 숨기기 turns the call down and hears no more of that account, until its profile takes it back
  app.questions[1].press('이 사람 숨기기');
  await until(() => told(BOB).length === 1, 1000, 'turned down');
  assert.deepEqual([W.hiddenAccounts().has(BOB), app.toasts[app.toasts.length - 1]], [true, W.HIDDEN_TEXT]);
  H.resetHub(); H.startHub(app); await tick(20);   // (a new minute)
  await call(BOB, '나래'); await I.createInbox({ cloud: async () => ({ db: dbFor(pr, BOB), uid: BOB, canWrite: true }) }).send(ALICE, 'req', { name: '나래' });
  await tick(60);
  assert.deepEqual([app.questions.length, told(BOB).length, H.hubState(app.save).requests], [2, 1, []]);
  W.hideAccount(BOB, false);
  assert.deepEqual([H.hubState(app.save).requests.map((r) => r.name), W.hiddenAccounts().size], [['나래'], 0]);
  // in a draft; the caller takes it back before it was opened
  app.viewId = 'draft';
  await call(CAROL, '다온');
  await until(() => app.toasts.some((t) => /다온.*대전 신청 · 로비로 가면 열려요/.test(t)), 1000, 'the line in the draft');
  await I.createInbox({ cloud: async () => ({ db: dbFor(pr, CAROL), uid: CAROL, canWrite: true }) }).send(ALICE, 'duel', { duel: { y: 'bye', m: `call${String(n).padStart(10, '0')}` } });
  await tick(40);
  app.viewId = 'lobby';
  await tick(600);
  assert.equal(app.questions.length, 2, 'nothing opens any more');
  // at another window the call is there to bring the player back, whatever was open (the owner's word of 2026-12-21)
  app.viewId = 'draft'; page.visible = false;
  await call(MALLORY);
  await until(() => openQuestions(app).length === 1, 1000, 'it rings');
  openQuestions(app)[0].press('거절');
  page.visible = true;
  // in a match: turned down at once by live.js, and told afterwards
  H.resetHub(); H.startHub(app); await tick(20);
  app.viewId = 'live';
  await call(CAROL, '다온');
  await tick(60);
  assert.equal(openQuestions(app).length, 0);
  assert.equal(told(CAROL).pop(), 'no:busy');
  const quiet = app.toasts.length;
  app.viewId = 'stadium';
  await until(() => app.toasts.length > quiet, 1500, 'after the match');
  assert.equal(app.toasts.pop(), `경기 중에 다온(${PF.friendCode(CAROL)}) 님이 대전을 신청했어요`);
  // and the tutorial (coach.js) is not covered either
  page.coach = true;
  await call(MALLORY, '가온');
  await until(() => app.toasts.some((x) => /^가온.*대전 신청 · 튜토리얼이 끝나면 열려요$/.test(x)), 1000, 'the line in the tutorial');
  assert.equal(openQuestions(app).length, 0);
  page.coach = false;
  await until(() => openQuestions(app).length === 1, 1500, 'it opens after it');
  openQuestions(app)[0].press('거절'); await tick(20);
  // a friend is asked as ever, also over a dialog and twice a minute
  L.addFriend(app.save, CAROL, '다온', 1, ALICE);
  page.dialog = true;
  for (let i = 0; i < 2; i++) { await call(CAROL, '다온'); await until(() => openQuestions(app).length === 1, 1000, 'the friend\'s call'); const q = openQuestions(app)[0]; assert.deepEqual([q.title, q.actions], ['다온 님의 온라인 대전 신청', ['거절', '수락']]); q.press('거절'); await tick(20); }
  H.onDuelLine(null);
  freshPage();
});

// =================================================================================================================
// 4. a store that comes late
// =================================================================================================================

const CONFIG = { apiKey: 'k', projectId: 'p', appId: 'a' };

test('F49: a Firebase start that outlasts its limit tells the page when it is there', async () => {
  const pr = createFakeFirestore({ rules: RULES });
  const told = [];
  let letIn = null;
  const win = { dispatchEvent: (e) => told.push(e.type) };
  const sdk = { ...pr.forUser(ALICE), getAuth: () => ({ currentUser: null }), signInAnonymously: () => new Promise((r) => { letIn = () => r({ user: { uid: ALICE } }); }) };
  assert.equal(await F.installFirebaseCloud({ win, config: CONFIG, sdk, timeoutMs: 20, again: true }), false);
  assert.deepEqual([told, win.claude], [[], undefined]);
  letIn();
  await until(() => win.claude, 1000, 'the store');
  assert.deepEqual(told, [F.CLOUD_EVENT]);
});

test('a store too slow for the first look at its clock is asked again once it answers', async () => {
  const pr = createFakeFirestore({ rules: RULES, clock: { get t() { return Date.now() + 3 * HOUR; } } }); // this device is three hours behind
  const real = pr.forUser(ALICE);
  let slow = true;
  const sdk = { ...real, setDoc: async (...a) => { if (slow) { await tick(60); slow = false; } return real.setDoc(...a); } };
  const win = {};
  assert.equal(await F.installFirebaseCloud({ win, config: CONFIG, sdk, storeMs: 20, again: true }), true);
  const db = await win.claude.use('db');
  assert.ok(Math.abs(db.now() - Date.now()) < 1000, 'this device\'s clock at first');
  assert.deepEqual(F.firebaseProblem(), { kind: 'store', code: 'timeout' });
  await until(() => Math.abs(db.now() - pr.clock.t) < 1000, 2000, 'the store\'s clock');
  assert.equal(F.firebaseProblem(), null);
  assert.equal(pr.log.filter(([c, p]) => c === 'setDoc' && p.startsWith('clocks/')).length, 2);
});

test('F49: the 거래소 pays a seller when the store comes long after the start, without the screen being opened', async () => {
  freshPage();
  const pr = createFakeFirestore({ rules: RULES, clock: { get t() { return Date.now(); } } });
  const seller = trader(pr, ALICE, { coins: 0 });
  const o = await seller.list();
  await tick(1100); // her lease of the posting runs out
  const buyer = trader(pr, BOB, { copies: 0 });
  assert.equal((await buyer.net.acceptOffer(buyer.save, o.id)).ok, true);
  const app = appOf({ uid: ALICE, db: null, save: seller.save });
  let platform = null;
  app.store = {
    cloud: async () => (platform ? { db: dbFor(pr, ALICE), user: {}, uid: ALICE, canWrite: true } : null),
    tradeLock: { tabId: 't1', acquire: () => ({ ok: true, newer: null }), release() {}, state: () => ({ held: false, busy: false }), watch: () => () => {} },
    tradeCommit() {}, otherTabSave: () => null,
  };
  bootTrade(app);
  await tick(30);
  assert.equal(app.save.coins, 0);
  platform = true;
  window.claude = { firebase: true, use: async () => null };
  window.dispatchEvent(new Event(F.CLOUD_EVENT));
  await until(() => app.save.coins === o.want.coins, 6000, 'the payment');
  assert.ok(app.toasts.some((t) => /^판매 완료/.test(t)), String(app.toasts));
  delete window.claude;
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}`);
    console.log(err && err.stack ? err.stack.split('\n').slice(0, 14).join('\n') : err);
  }
}
console.log(`\nonline-hardening.test.js: ${tests.length - failed}/${tests.length} tests passed`);
process.exit(failed ? 1 : 0);
