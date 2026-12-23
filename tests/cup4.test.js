// cup4.test.js - 온라인 4강 토너먼트: the lines and the bracket (cup4-net.js) and their way through the calls (live-net.js).
// Run: node tests/cup4.test.js
import assert from 'node:assert/strict';
import {
  CUP_YS, CUP_SIZE, CUP_JOIN_MS, CUP_RIVAL_MS, ROUND_NAMES, CUP_FEES, CUP_FEE_MAX, cleanFee, cupPrize, isCupId, cleanCup, newCupId, drawBracket, createCup, pairOf,
  applyRes, champion, myNext, tossWinner, matchOutcome,
} from '../game/cup4-net.js';
import { cleanCall, createCalls, createPeer, CALL_WAIT_MS } from '../game/live-net.js';
import { startCup4, resetCup4, cup4Busy, cup4View } from '../game/cup4.js';
import { startLive, resetLive, liveBusy, callBusy, askLeave, liveView } from '../game/live.js';
import * as H from '../game/hub.js';
import * as L from '../game/logic.js';
import { buildDB } from '../game/data.js';
import { createFakeDb } from './fake-db.js';

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed += 1; console.log(`ok - ${name}`); } catch (err) { failed += 1; console.error(`FAIL - ${name}\n  ${err && err.stack ? err.stack : err}`); }
}
const PS = [{ id: 'acct-a', name: '가', pw: 90 }, { id: 'acct-b', name: '나', pw: 88 }, { id: 'acct-c', name: '다', pw: 85 }, { id: 'acct-d', name: '라', pw: 80 }];
const T = 'abcdefgh012345';

await test('the lines: only known shapes, sizes capped', () => {
  assert.deepEqual([...CUP_YS], ['inv', 'yes', 'no', 'go', 'off', 'res']);
  assert.equal(CUP_SIZE, 4);
  assert.ok(CUP_RIVAL_MS > CALL_WAIT_MS, 'the one who waits for the call waits longer than a call does');
  assert.ok(CUP_JOIN_MS >= 30000);
  assert.deepEqual([...ROUND_NAMES], ['준결승 1', '준결승 2', '결승']);
  for (const junk of [null, 5, 'x', [], {}, { y: 'nope' }, { y: 'go' }, { y: 'go', ps: PS.slice(0, 3) }, { y: 'go', ps: [...PS.slice(0, 3), PS[0]] },
    { y: 'go', ps: [...PS.slice(0, 3), { id: 'bad id!', name: 'x' }] }, { y: 'res', r: 3, w: 0 }, { y: 'res', r: 0, w: 4 }, { y: 'res', r: '0', w: 0 }]) {
    assert.equal(cleanCup(junk), null, JSON.stringify(junk));
  }
  assert.deepEqual(cleanCup({ y: 'inv', name: '  지환  ', extra: 1 }), { y: 'inv', name: '지환', b: 0 });
  assert.deepEqual(cleanCup({ y: 'inv', name: '지환', b: 5000.9 }), { y: 'inv', name: '지환', b: 5000 });
  assert.deepEqual(cleanCup({ y: 'no', why: 'poor' }), { y: 'no', why: 'poor' });
  // 참가비: whole coins, never under 0, capped; the champion takes the four
  assert.deepEqual([...CUP_FEES], [0, 1000, 5000, 10000, 50000, 100000]);
  assert.deepEqual([0, 1000, 999.9, -1, 'a', 9e9].map(cleanFee), [0, 1000, 999, 0, 0, CUP_FEE_MAX]);
  assert.deepEqual([cupPrize(0), cupPrize(1000), cupPrize(-5)], [0, 4000, 0]);
  assert.deepEqual(cleanCup({ y: 'yes', name: '상대', pw: 1234.4 }), { y: 'yes', name: '상대', pw: 999 });
  assert.deepEqual(cleanCup({ y: 'no', why: 'busy' }), { y: 'no', why: 'busy' });
  assert.deepEqual(cleanCup({ y: 'no', why: 'anything' }), { y: 'no', why: '' });
  assert.deepEqual(cleanCup({ y: 'off', x: 1 }), { y: 'off' });
  assert.deepEqual(cleanCup({ y: 'go', ps: PS.map((p) => ({ ...p, more: 1 })) }), { y: 'go', ps: PS, b: 0 });
  assert.equal(cleanCup({ y: 'go', ps: PS, b: 10000 }).b, 10000);
  assert.equal(cleanCup({ y: 'go', ps: [{ id: 'acct-a', name: '', pw: -3 }, ...PS.slice(1)] }).ps[0].name, '플레이어');
  assert.deepEqual(cleanCup({ y: 'res', r: 2, w: 3, s: [120, -1], x: true }), { y: 'res', r: 2, w: 3, s: [99, 0], x: 1 });
  assert.deepEqual(cleanCup({ y: 'res', r: 0, w: 1 }), { y: 'res', r: 0, w: 1, s: [0, 0], x: 0 });
  assert.ok(isCupId(newCupId()) && newCupId() !== newCupId());
  for (const bad of ['', 'short', 'UPPERCASE12', 'has space 12', 5, null]) assert.equal(isCupId(bad), false, String(bad));
});

await test('the lines travel as call lines: cleanCall keeps a tournament line and a call\'s tournament id', () => {
  assert.deepEqual(cleanCall({ y: 'cup', m: T, c: { y: 'inv', name: '지환' } }), { y: 'cup', m: T, c: { y: 'inv', name: '지환', b: 0 } });
  assert.equal(cleanCall({ y: 'cup', m: T, c: { y: 'nope' } }), null);
  assert.equal(cleanCall({ y: 'cup', m: T }), null);
  assert.equal(cleanCall({ y: 'inv', m: T, name: 'x', pw: 80, t: T }).t, T);
  assert.ok(!('t' in cleanCall({ y: 'inv', m: T, name: 'x', pw: 80, t: 'BAD' })));
  assert.ok(!('t' in cleanCall({ y: 'inv', m: T, name: 'x', pw: 80 })), 'an ordinary call carries none');
});

await test('createCalls: a tournament line goes to onCup (never to onInvite), sendCup wraps it; an invitation shows its tournament id', async () => {
  const sent = [];
  const calls = createCalls({ send: async (to, body) => { sent.push([to, body]); return true; }, makePeer: () => null });
  const got = [];
  const invs = [];
  calls.onCup = (from, t, c) => got.push([from, t, c]);
  calls.onInvite = (inv) => invs.push(inv);
  assert.equal(await calls.sendCup('acct-b', T, { y: 'off' }), true);
  assert.deepEqual(sent, [['acct-b', { y: 'cup', m: T, c: { y: 'off' } }]]);
  calls.receive('acct-b', { y: 'cup', m: T, c: { y: 'yes', name: '나', pw: 88 } });
  calls.receive('acct-b', { y: 'cup', m: T, c: { y: 'junk' } });
  assert.deepEqual(got, [['acct-b', T, { y: 'yes', name: '나', pw: 88 }]]);
  assert.equal(invs.length, 0);
  assert.equal(calls.busy(), false, 'a tournament line is no call');
  calls.receive('acct-b', { y: 'inv', m: 'callcallcall01', name: '나', pw: 88, t: T });
  assert.equal(invs.length, 1);
  assert.equal(invs[0].t, T);
  invs[0].decline('busy');
  calls.receive('acct-c', { y: 'inv', m: 'callcallcall02', name: '다', pw: 85 });
  assert.equal(invs[1].t, '', 'an ordinary invitation');
  invs[1].decline('');
});

await test('the bracket: the draw keeps the four, the pairs, what each one does next', () => {
  const seq = [0.9, 0.1, 0.5];
  let i = 0;
  const drawn = drawBracket(PS, () => seq[i++ % seq.length]);
  assert.deepEqual(drawn.map((p) => p.id).sort(), PS.map((p) => p.id).sort());
  assert.notEqual(drawn, PS);
  const cup = createCup(T, PS, 'acct-c');
  assert.deepEqual([cup.t, cup.me, cup.fee, cup.res], [T, 2, 0, [null, null, null]]);
  assert.equal(createCup(T, PS, 'acct-c', 5000).fee, 5000);
  assert.deepEqual([pairOf(cup, 0), pairOf(cup, 1), pairOf(cup, 2)], [[0, 1], [2, 3], null]);
  // who calls: the first of the pair
  assert.deepEqual(myNext(createCup(T, PS, 'acct-a')), { r: 0, rival: 1, caller: true });
  assert.deepEqual(myNext(createCup(T, PS, 'acct-b')), { r: 0, rival: 0, caller: false });
  assert.deepEqual(myNext(cup), { r: 1, rival: 3, caller: true });
  assert.deepEqual(myNext(createCup(T, PS, 'acct-d')), { r: 1, rival: 2, caller: false });
  assert.equal(champion(cup), -1);
});

await test('results: taken from one of the match\'s two players, the first one heard; the 결승 waits for both 준결승', () => {
  const cup = createCup(T, PS, 'acct-c');
  // not from a player of that match, a winner who is not in it, junk
  assert.equal(applyRes(cup, 'acct-c', { y: 'res', r: 0, w: 0, s: [1, 0] }), false);
  assert.equal(applyRes(cup, 'acct-x', { y: 'res', r: 0, w: 0, s: [1, 0] }), false);
  assert.equal(applyRes(cup, 'acct-a', { y: 'res', r: 0, w: 2, s: [1, 0] }), false);
  assert.equal(applyRes(cup, 'acct-a', { y: 'inv', name: 'x' }), false);
  assert.deepEqual(cup.res, [null, null, null]);
  // a 결승's result before the 준결승 are known waits
  assert.equal(applyRes(cup, 'acct-b', { y: 'res', r: 2, w: 1, s: [0, 2] }), false);
  assert.equal(cup.res[2], null);
  assert.equal(applyRes(cup, 'acct-b', { y: 'res', r: 0, w: 1, s: [0, 2] }), true);
  assert.equal(applyRes(cup, 'acct-a', { y: 'res', r: 0, w: 0, s: [3, 0] }), false, 'the first one heard stands');
  assert.deepEqual(cup.res[0], { w: 1, s: [0, 2], x: 0 });
  assert.deepEqual(myNext(cup), { r: 1, rival: 3, caller: true });
  // my 준결승: I win; the 결승 that waited is taken now (나 v 다: from 나, who was in it)
  assert.equal(applyRes(cup, 'acct-c', { y: 'res', r: 1, w: 2, s: [1, 1], x: 0 }), true);
  assert.deepEqual(pairOf(cup, 2), [1, 2]);
  assert.deepEqual(cup.res[2], { w: 1, s: [0, 2], x: 0 });
  assert.equal(champion(cup), 1);
  assert.deepEqual(myNext(cup), { done: true });
  // the same without the early line: winner waits, loser is out, the 결승's caller is the first 준결승's winner
  const c2 = createCup(T, PS, 'acct-b');
  applyRes(c2, 'acct-a', { y: 'res', r: 0, w: 1, s: [0, 1] });
  assert.deepEqual(myNext(c2), { wait: true });
  assert.deepEqual(myNext(Object.assign(createCup(T, PS, 'acct-a'), { res: c2.res })), { out: true });
  applyRes(c2, 'acct-d', { y: 'res', r: 1, w: 3, s: [0, 0], x: 1 });
  assert.deepEqual(myNext(c2), { r: 2, rival: 3, caller: true });
  assert.deepEqual(myNext(Object.assign(createCup(T, PS, 'acct-d'), { res: c2.res })), { r: 2, rival: 1, caller: false });
  assert.equal(applyRes(c2, 'acct-a', { y: 'res', r: 2, w: 1, s: [1, 0] }), false, 'a loser of a 준결승 cannot say who won the 결승');
  assert.equal(applyRes(c2, 'acct-d', { y: 'res', r: 2, w: 0, s: [1, 0] }), false, 'nor can the 결승 be won by one who is not in it');
  assert.equal(applyRes(c2, 'acct-d', { y: 'res', r: 2, w: 3, s: [0, 1] }), true);
  assert.equal(champion(c2), 3);
});

await test('a match\'s end as the tournament counts it', () => {
  // I am the pair's second (mine 1) and the live match's guest (me 1)
  const end = (o) => ({ started: true, reason: 'full', me: 1, score: [0, 0], win: -1, ...o });
  assert.deepEqual(matchOutcome(T, 0, 1, end({ score: [1, 3] }), true), { w: 1, s: [1, 3], x: 0 });
  assert.deepEqual(matchOutcome(T, 0, 1, end({ score: [2, 0] }), true), { w: 0, s: [2, 0], x: 0 });
  // the pair's first, the live match's host
  assert.deepEqual(matchOutcome(T, 0, 0, end({ me: 0, score: [2, 0] }), true), { w: 0, s: [2, 0], x: 0 });
  // level: the match's own winner (연장전 / 승부차기)
  assert.deepEqual(matchOutcome(T, 0, 1, end({ score: [1, 1], win: 1 }), true), { w: 1, s: [1, 1], x: 0 });
  assert.deepEqual(matchOutcome(T, 0, 1, end({ score: [1, 1], win: 0 }), true), { w: 0, s: [1, 1], x: 0 });
  // the other one left: mine; I left: theirs, also before the kick-off
  assert.deepEqual(matchOutcome(T, 0, 1, end({ reason: 'left', score: [3, 0] }), true), { w: 1, s: [3, 0], x: 1 });
  assert.deepEqual(matchOutcome(T, 0, 1, end({ reason: 'quit', score: [0, 5] }), true), { w: 0, s: [0, 0], x: 1 });
  assert.deepEqual(matchOutcome(T, 0, 0, { started: false, reason: 'quit', me: 0 }, false), { w: 1, s: [0, 0], x: 1 });
  // never began and nobody gave up: null (played again)
  assert.equal(matchOutcome(T, 0, 1, { started: false, reason: 'nostart', me: 1, score: [0, 0] }, false), null);
  assert.equal(matchOutcome(T, 0, 1, end({}), false), null);
  assert.equal(matchOutcome(T, 0, 1, null, false), null);
  // broken off by the other side where it could not be over: its score counts for nothing, the match is played again
  assert.equal(matchOutcome(T, 0, 1, end({ reason: 'lost', void: true, score: [9, 0] }), true), null);
  // a guest whose team is no real one: the host who looked at it goes through, on both sides' count
  assert.deepEqual(matchOutcome(T, 0, 0, { started: false, reason: 'team', me: 0 }, false), { w: 0, s: [0, 0], x: 1 });
  assert.deepEqual(matchOutcome(T, 0, 1, { started: false, reason: 'team', me: 1 }, false), { w: 0, s: [0, 0], x: 1 });
  // the line broke at a level score: the lot, the same on both sides
  const a = matchOutcome(T, 1, 0, end({ me: 0, reason: 'lost', score: [1, 1] }), true);
  const b = matchOutcome(T, 1, 1, end({ me: 1, reason: 'lost', score: [1, 1] }), true);
  assert.deepEqual(a, b);
  assert.deepEqual([a.w, a.x], [tossWinner(T, 1), 1]);
  // the lot is 0 or 1 and not always the same
  const seen = new Set();
  for (let i = 0; i < 40; i++) { const w = tossWinner(newCupId(), i % 3); assert.ok(w === 0 || w === 1); seen.add(w); }
  assert.equal(seen.size, 2);
});

/* a pair of fake RTCPeerConnections that find each other through the sdp text (as in live.test.js) */
const pcs = new Map();
class FakePC {
  constructor() { this.id = `pc${pcs.size + 1}`; pcs.set(this.id, this); this.iceGatheringState = 'new'; this.connectionState = 'new'; this.localDescription = null; this.ch = null; }
  chan() { return { send: (text) => { const o = this.remote.ch; Promise.resolve().then(() => o.onmessage && o.onmessage({ data: text })); }, close: () => {} }; }
  createDataChannel() { this.ch = this.chan(); return this.ch; }
  async createOffer() { return { type: 'offer', sdp: `offer:${this.id}` }; }
  async createAnswer() { return { type: 'answer', sdp: `answer:${this.id}` }; }
  async setLocalDescription(d) { this.localDescription = d; this.iceGatheringState = 'complete'; }
  async setRemoteDescription(d) {
    this.remote = pcs.get(String(d.sdp).split(':')[1]);
    if (d.type === 'offer') { this.ch = this.chan(); Promise.resolve().then(() => this.ondatachannel({ channel: this.ch })); } else Promise.resolve().then(() => { this.remote.ch.onopen(); this.ch.onopen(); });
  }
  close() { this.connectionState = 'closed'; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 4000) { const end = Date.now() + ms; while (!fn()) { if (Date.now() > end) throw new Error(`never: ${what}`); await sleep(10); } }

await test('the room: a match left for another screen, or the room left while the next match is connecting, ends the tournament for me - nothing stays busy, and I am told (2026-12-22)', async () => {
  // before the fix the logo during a match left "I am in a match" behind for ever: every later invitation was refused
  globalThis.RTCPeerConnection = FakePC;
  const fake = createFakeDb({ start: Date.now() });
  const FEE = 1000;
  const save = L.newSave();
  for (const c of buildDB().cards) L.addCopy(save, c.id);
  save.bestXI = { formation: '321', slots: L.autoBestXISlots(save, '321'), at: 0, auto: true };
  save.coins = 10000;
  for (const p of PS) if (p.id !== 'acct-b') L.addFriend(save, p.id, p.name);
  let pressLeave = null, question = null;   // the room's leave button; the open question it asks
  const root = { isConnected: true, innerHTML: '', querySelector: () => null, querySelectorAll: () => [{ addEventListener: (_, fn) => { pressLeave = fn; } }] };
  const toasts = [], went = [];
  const app = {
    save, viewId: 'lobby', reducedMotion: true, now: () => new Date(), sfx() {}, commit() {}, refreshLobby() {},
    toast: (text) => toasts.push(text),
    // an invitation is taken at once; the room's own question stands until it is closed
    dialog({ title }) {
      let close = () => {};
      const d = /나갈까요/.test(title) ? new Promise((r) => { close = r; }) : Promise.resolve(true);
      d.close = (v) => { if (question === d) question = null; close(v); };
      if (/나갈까요/.test(title)) question = d;
      return d;
    },
    store: { save() { return true; }, cloud: async () => ({ db: fake.forViewer('acct-b', { level: 'interact' }), uid: 'acct-b', canWrite: true }) },
    profiles: { myId: async () => 'acct-b' },
    go(id, params) { const old = app.viewId; app.viewId = id; went.push([id, params]); if (old === 'cup4') cup4View.leave(); if (id === 'cup4') cup4View.render(root, {}, app); },
  };
  let n = 0;
  const drop = (from, d) => fake.put(`inbox/acct-b/items/line${String((n += 1)).padStart(8, '0')}`, { k: 'duel', from, d, t: Date.now() });
  const lines = (to) => fake.paths(`inbox/${to}/items/`).map((p) => fake.peek(p).d);
  // the rival's browser: its calls land in my box, my answers in his
  const rival = createCalls({ send: async (to, body) => { drop('acct-a', body); return true; }, makePeer: () => createPeer({ RTC: FakePC }) });
  const seen = new Set();
  let held = false;   // the rival's browser is slow to answer
  const pump = setInterval(() => { if (!held) for (const p of fake.paths('inbox/acct-a/items/')) { if (seen.has(p)) continue; seen.add(p); rival.receive('acct-b', fake.peek(p).d); } }, 10);
  try {
    H.resetHub(); resetLive(); resetCup4();
    H.startHub(app); startLive(app); startCup4(app);
    await sleep(20);
    const join = async (tid) => {
      drop('acct-c', { y: 'cup', m: tid, c: { y: 'inv', name: '다', b: FEE } });
      await until(() => lines('acct-c').some((d) => d.m === tid && d.c.y === 'yes'), 'I said yes');
      drop('acct-c', { y: 'cup', m: tid, c: { y: 'go', ps: PS, b: FEE } });
      await until(() => app.viewId === 'cup4', 'the room');
    };
    // 1. in the match I go to the lobby: that is a defeat and the end of the tournament
    await join('tourneytourney1');
    assert.equal(app.save.coins, 9000, 'the fee is paid');
    assert.equal(cup4Busy(), true);
    let call = rival.invite('acct-b', { name: '가', pw: 90, t: 'tourneytourney1' });
    await until(() => app.viewId === 'live', 'my match opens by itself');
    const cup = went[went.length - 1][1].cup;
    assert.equal((await call.done).ok, true);
    assert.deepEqual([cup.fee, cup.on(), cup.still()], [FEE, true, true]);
    assert.equal(callBusy(app), true, 'a match is on the screen');
    app.viewId = 'lobby';   // as app.go does it: the live screen ends its match on the way out
    cup.done({ started: true, reason: 'quit', me: 1, score: [0, 0], win: -1 }, true);
    await until(() => !cup4Busy(), 'no tournament any more');
    assert.deepEqual([cup.on(), cup.still(), callBusy(app)], [false, false, false]);
    assert.ok(toasts.includes('온라인 토너먼트 탈락 · 참가비 1,000 코인은 돌아오지 않음'), toasts.join(' | '));
    for (const id of ['acct-a', 'acct-c', 'acct-d']) assert.deepEqual(lines(id).filter((d) => d.y === 'cup' && d.c.y === 'res').map((d) => [d.c.r, d.c.w]), [[0, 0]], `${id} hears that the rival goes through, once`);
    assert.equal(app.save.coins, 9000);
    // 2. the next tournament is taken; I leave its room while the match is being connected: I am not pulled into it
    await join('tourneytourney2');
    const lives = went.filter((w) => w[0] === 'live').length;
    held = true;
    call = rival.invite('acct-b', { name: '가', pw: 90, t: 'tourneytourney2' });
    await until(() => lines('acct-a').filter((d) => d.y === 'acc').length === 2, 'I answer the call');
    app.go('lobby');
    await until(() => !cup4Busy(), 'left');
    held = false;
    assert.equal((await call.done).ok, true, 'the line opens all the same');
    await sleep(120);
    assert.equal(app.viewId, 'lobby');
    assert.equal(went.filter((w) => w[0] === 'live').length, lives, 'no match opens over the lobby');
    assert.ok(toasts.includes('온라인 토너먼트에서 나감 · 참가비 1,000 코인은 돌아오지 않음'));
    assert.deepEqual(lines('acct-a').filter((d) => d.y === 'cup' && d.m === 'tourneytourney2' && d.c.y === 'res').map((d) => d.c.w), [0], 'he does not wait for me');
    // 3. a match whose screen could not open is set up again
    await join('tourneytourney3');
    call = rival.invite('acct-b', { name: '가', pw: 90, t: 'tourneytourney3' });
    await until(() => app.viewId === 'live', 'the match');
    went[went.length - 1][1].cup.fail({ ok: false, reason: 'nolink' });
    app.go('cup4');
    await call.done;
    rival.invite('acct-b', { name: '가', pw: 90, t: 'tourneytourney3' });
    await until(() => app.viewId === 'live', 'and its second call is taken');
    // 4. the match opens while the question before leaving the room stands: the question goes, I am still in it
    app.go('cup4'); app.go('lobby');
    await until(() => !cup4Busy(), 'out of the third one');
    await join('tourneytourney4');
    pressLeave();
    assert.ok(question, 'asked');
    call = rival.invite('acct-b', { name: '가', pw: 90, t: 'tourneytourney4' });
    await until(() => app.viewId === 'live', 'the match');
    await sleep(20);
    assert.deepEqual([question, app.viewId, cup4Busy()], [null, 'live', true]);
    // I win it and then the 결승: the four fees go onto the newest save, also when another tab stored one meanwhile
    went[went.length - 1][1].cup.done({ started: true, reason: 'left', me: 1, score: [0, 1], win: -1 }, true);
    await until(() => app.viewId === 'cup4', 'back in the room');
    drop('acct-c', { y: 'cup', m: 'tourneytourney4', c: { y: 'res', r: 1, w: 2, s: [1, 0], x: 0 } });
    await sleep(60);
    const newer = JSON.parse(JSON.stringify(app.save));
    newer.coins += 50000;
    app.syncFromOtherTab = () => { if (app.save === newer) return false; app.save = newer; return true; };
    drop('acct-c', { y: 'cup', m: 'tourneytourney4', c: { y: 'res', r: 2, w: 1, s: [3, 0], x: 0 } });
    await until(() => toasts.includes('온라인 토너먼트 우승! 코인 +4,000'), 'champion');
    assert.deepEqual([app.save === newer, app.save.coins], [true, 10000 - 4 * FEE + 50000 + 4 * FEE]);
    // nothing of a match is on a screen here: nobody is asked before leaving
    assert.deepEqual([liveBusy(), await askLeave()], [false, true]);
    // 5. a match screen that cannot be built: I cannot play it, so he goes through and the room is not "in a match" for ever
    app.go('lobby');
    await until(() => !cup4Busy(), 'out of the fourth one');
    await join('tourneytourney5');
    call = rival.invite('acct-b', { name: '가', pw: 90, t: 'tourneytourney5' });
    await until(() => app.viewId === 'live', 'the match');
    const broken = went[went.length - 1][1];
    assert.throws(() => liveView.render({ isConnected: true }, broken, app), TypeError);   // (a page without a document)
    assert.deepEqual([broken.cup.on(), broken.cup.still(), liveBusy()], [true, false, false]);
    await until(() => app.viewId === 'cup4', 'back in the room');
    assert.deepEqual(lines('acct-a').filter((d) => d.y === 'cup' && d.m === 'tourneytourney5' && d.c.y === 'res').map((d) => [d.c.w, d.c.x]), [[0, 1]], 'he hears that he goes through');
    app.go('lobby');
    await until(() => !cup4Busy(), 'and the next invitation can come');
  } finally {
    clearInterval(pump);
    resetCup4(); resetLive(); H.resetHub();
    delete globalThis.RTCPeerConnection;
  }
});

console.log(`\ncup4.test.js: ${passed}/${passed + failed} tests passed`);
if (failed) process.exit(1);
