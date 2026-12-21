// cup4.test.js - 온라인 4강 토너먼트: the lines and the bracket (cup4-net.js) and their way through the calls (live-net.js).
// Run: node tests/cup4.test.js
import assert from 'node:assert/strict';
import {
  CUP_YS, CUP_SIZE, CUP_JOIN_MS, CUP_RIVAL_MS, ROUND_NAMES, CUP_FEES, CUP_FEE_MAX, cleanFee, cupPrize, isCupId, cleanCup, newCupId, drawBracket, createCup, pairOf,
  applyRes, champion, myNext, tossWinner, matchOutcome,
} from '../game/cup4-net.js';
import { cleanCall, createCalls, CALL_WAIT_MS } from '../game/live-net.js';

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

console.log(`\ncup4.test.js: ${passed}/${passed + failed} tests passed`);
if (failed) process.exit(1);
