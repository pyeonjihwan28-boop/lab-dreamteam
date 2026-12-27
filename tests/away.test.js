// 한 판 (away-data.js): what is kept of a match against somebody who is not there, what others read of it, what is refused. node tests/away.test.js
import assert from 'node:assert/strict';
import * as A from '../game/away-data.js';
import * as L from '../game/logic.js';
import { buildDB } from '../game/data.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok   ${name}`); } catch (e) { bad += 1; console.log(`FAIL ${name}\n  ${e && e.stack}`); } }
const T = 20814, byId = buildDB().byId, clone = (x) => JSON.parse(JSON.stringify(x));
let ids = 0;
/** A match of `save` against `uid`: the scores as they come, then the end ('full') or not. */
function play(save, uid, [a, b], { minute = 90, end = 'full', day = T, card = '', power = [103, 108], level } = {}) {
  const run = A.beginAway(save, { id: `run${1000 + (ids += 1)}`, uid, day, power, level });
  A.noteAway(save, run, { score: [a, b], minute, card });
  return end === 'full' ? A.finishAway(save, run, { score: [a, b], card }, day) : A.leaveAway(save, day);
}
const lineFor = (save, me, today = T) => A.readAway(A.sharedAway(save, today).vm, me, today, byId);

test('a match played to its end is one line, and nothing else of the save has moved', () => {
  const s = L.newSave(), before = clone(s);
  assert.equal(play(s, 'u-hajun', [2, 1], { card: 'KHB-0.1' }), true);
  assert.deepEqual(s.away.out, [{ u: 'u-hajun', d: T, w: [1, 0, 0], s: [2, 1], m: 0, p: [103, 108], c: 'KHB-0.1' }]);
  assert.equal(s.away.run, null);
  delete before.away; const after = clone(s); delete after.away; assert.deepEqual(after, before);
  play(s, 'u-hajun', [1, 1]); play(s, 'u-seoyun', [0, 1]);
  assert.deepEqual(s.away.out.map((r) => [r.u, r.w]), [['u-seoyun', [0, 0, 1]], ['u-hajun', [1, 1, 0]]], 'the newest first, one line an opponent');
});

test('left while behind it is a defeat with that score and minute; level or ahead nothing is kept', () => {
  const s = L.newSave();
  assert.equal(play(s, 'u-a', [0, 1], { minute: 63, end: 'leave' }), 'loss');
  assert.deepEqual([s.away.out[0].w, s.away.out[0].s, s.away.out[0].m], [[0, 0, 1], [0, 1], 63]);
  for (const score of [[0, 0], [1, 1], [2, 0]]) assert.equal(play(s, 'u-b', score, { minute: 40, end: 'leave' }), 'none');
  assert.equal(s.away.out.length, 1); assert.equal(A.leaveAway(s, T), '', 'no match, nothing to leave');
});

test('one match counts once, whichever window comes last', () => {
  const s = L.newSave(), run = A.beginAway(s, { id: 'runx1', uid: 'u-a', day: T, power: [100, 100] });
  A.noteAway(s, run, { score: [0, 1], minute: 30 });
  assert.equal(A.leaveAway(s, T), 'loss');             // another window settled it while this one slept
  assert.equal(A.noteAway(s, run, { score: [1, 1], minute: 50 }), false);
  assert.equal(A.finishAway(s, run, { score: [2, 1] }, T), false);
  assert.deepEqual(s.away.out.map((r) => r.w), [[0, 0, 1]]);
  const t = L.newSave(), r2 = A.beginAway(t, { id: 'runx2', uid: 'u-a', day: T, power: [100, 100] });
  assert.equal(A.finishAway(t, r2, { score: [2, 1] }, T), true); assert.equal(A.finishAway(t, r2, { score: [2, 1] }, T), false);
  assert.equal(A.leaveAway(t, T), ''); assert.deepEqual(t.away.out[0].w, [1, 0, 0]);
});

test('an older version in another window dropped the run: the next goal brings it back, the end counts', () => {
  const s = L.newSave(), run = A.beginAway(s, { id: 'runy1', uid: 'u-a', day: T, power: [100, 100] });
  delete s.away;
  assert.equal(A.noteAway(s, run, { score: [0, 1], minute: 20 }), true); assert.deepEqual(s.away.run.s, [0, 1]);
  delete s.away; assert.equal(A.finishAway(s, run, { score: [0, 1] }, T), true); assert.deepEqual(s.away.out[0].w, [0, 0, 1]);
});

test('a leftover match is settled before the next begins', () => {
  const s = L.newSave(), a = A.beginAway(s, { id: 'runz1', uid: 'u-a', day: T, power: [100, 100] });
  A.noteAway(s, a, { score: [0, 2], minute: 80 });
  A.beginAway(s, { id: 'runz2', uid: 'u-b', day: T, power: [100, 100] });
  assert.deepEqual(s.away.out.map((r) => [r.u, r.w, r.m]), [['u-a', [0, 0, 1], 80]]); assert.equal(s.away.run.u, 'u-b');
});

test('old saves open empty; a broken save.away loses the broken lines only; a stored one comes back the same', () => {
  const old = L.newSave(); delete old.away; assert.deepEqual(L.migrate(clone(old)).away, A.newAway());
  const s = L.newSave(); play(s, 'u-a', [2, 1], { card: 'KHB-1.1' }); A.sawAway(s, 'u-b', { d: T, w: [1, 0, 0], s: [1, 0] }); A.beginAway(s, { id: 'runk1', uid: 'u-c', day: T, power: [90, 91] });
  assert.deepEqual(L.migrate(clone(s)).away, s.away); assert.deepEqual(L.migrate(L.migrate(clone(s))).away, s.away);
  for (const x of [null, 7, 'x', [], { out: 'x', run: 5, seen: [], fin: {} }]) assert.deepEqual(A.normalizeAway(x), A.newAway());
  const good = s.away.out[0], rows = [{ ...good, u: 'a|b' }, { ...good, w: [0, 0, 0] }, { ...good, s: [31, 0] }, { ...good, d: 3 }, { ...good, p: [0, 5] }, null, good, good];
  assert.deepEqual(A.normalizeAway({ out: rows, seen: { 'u-x': [1, 2], 'u-y': [1, 0, 0, T] } }), { ...A.newAway(), out: [good], seen: { 'u-y': [1, 0, 0, T] } });
  const many = L.newSave(); for (let i = 0; i < 30; i++) play(many, `u-${i}`, [1, 0]);
  assert.equal(many.away.out.length, A.AWAY_KEEP); assert.equal(many.away.out[0].u, 'u-29');
});

test('what others read: my seven, seen from the other side; eight opponents, fourteen days, none to come', () => {
  const s = L.newSave(); play(s, 'u-hajun', [1, 2], { card: 'KHB-0.2', power: [103, 108] });
  const sh = A.sharedAway(s, T); assert.deepEqual(sh, { vs: ['u-hajun'], vm: [`u-hajun|${T}|0.0.1|1.2|0|103.108|KHB-0.2`] });
  assert.deepEqual(A.readAway(sh.vm, 'u-hajun', T, byId), { d: T, w: [1, 0, 0], s: [2, 1], m: 0, p: [108, 103], card: 'KHB-0', goals: 2 });
  assert.equal(A.readAway(sh.vm, 'u-other', T, byId), null, 'only the line about me');
  assert.equal(A.sharedAway(s, T + 13).vs.length, 1); assert.equal(A.sharedAway(s, T + 14).vs.length, 0); assert.equal(A.sharedAway(s, T - 1).vs.length, 0, 'a day still to come is not shown');
  for (let i = 0; i < 12; i++) play(s, `u-${i}`, [1, 0]);
  assert.deepEqual(A.sharedAway(s, T).vs, [11, 10, 9, 8, 7, 6, 5, 4].map((i) => `u-${i}`));
  assert.deepEqual(A.sharedAway(null, T), { vs: [], vm: [] }); assert.ok(!('run' in sh) && !JSON.stringify(A.sharedAway(s, T)).includes('run'));
});

test('invented lines are refused', () => {
  const ok = `me|${T}|0.0.1|0.1|63|103.108|KHB-0.1`, read = (x) => A.readAway([x], 'me', T, byId);
  assert.ok(read(ok));
  for (const x of [`me|${T + 1}|0.0.1|0.1|0|103.108|`, `me|${T - 14}|0.0.1|0.1|0|103.108|`, `me|${T}|0.0.1|0.31|0|103.108|`, `me|${T}|0.0.1|0.1|91|103.108|`, `me|${T}|0.0.1|0.1|0|151.108|`, `me|${T}|0.0.1|0.1|0|0.108|`,
    `me|${T}|0.0.0|0.1|0|103.108|`, `me|${T}|1.0.0|0.1|0|103.108|`, `me|${T}|0.0.1|1.1|0|103.108|`, `me|${T}|1.0.1|2.1|40|103.108|`, `me|${T}|0.0.1000|0.1|0|103.108|`, `me|${T}|0.0.1|0.1|0|103.108`, `me|${T}|0.0.1|0.1|0|103.108||`,
    `me|${T}|-1.0.1|0.1|0|103.108|`, `${ok}\n${ok}`, `me|${T}|0.0.1|0.1|0|103.108|${'x'.repeat(400)}`, 7, null, { a: 1 }, ['me']]) assert.equal(read(x), null, String(x).slice(0, 60));
  assert.deepEqual([read(`me|${T}|0.0.1|0.1|0|103.108|KHB-0.2`).card, read(`me|${T}|0.0.1|0.1|0|103.108|<b>.1`).card, read(`me|${T}|0.0.1|0.1|0|103.108|toString.1`).card], ['', '', ''], 'a card that is none, or more goals than there were');
  assert.equal(A.readAway([...Array(16).fill('x'), ok], 'me', T, byId), null, 'only the first lines are looked at');
  for (const x of [null, 'x', {}, 5]) assert.equal(A.readAway(x, 'me', T, byId), null);
});

test('news once: the same result is not told twice, the next one alone is told', () => {
  const he = L.newSave(), me = L.newSave(); play(he, 'me', [1, 0]);
  let l = lineFor(he, 'me'); assert.deepEqual(A.newAwayOf(me, 'he', l), [0, 0, 1]); assert.equal(A.sawAway(me, 'he', l), true);
  assert.equal(A.newAwayOf(me, 'he', l), null); assert.equal(A.sawAway(me, 'he', l), false);
  play(he, 'me', [0, 1]); play(he, 'me', [0, 1]); l = lineFor(he, 'me'); assert.deepEqual(A.newAwayOf(me, 'he', l), [2, 0, 0]);
  A.sawAway(me, 'he', l); assert.deepEqual(L.migrate(clone(me)).away.seen, { he: [2, 0, 1, T] });
  const again = L.newSave(); play(again, 'me', [2, 2]);       // he began a new save on the same day: fewer than before, not news; on a later day it is
  assert.equal(A.newAwayOf(me, 'he', lineFor(again, 'me')), null);
  play(again, 'me', [2, 2], { day: T + 1 }); assert.deepEqual(A.newAwayOf(me, 'he', lineFor(again, 'me', T + 1)), [0, 2, 0]);
  assert.equal(A.newAwayOf(me, 'he', null), null);
});

test('both at once are two matches; together they are 맞대결', () => {
  const he = L.newSave(), me = L.newSave(); play(he, 'me', [1, 0]); play(me, 'he', [2, 0]); play(me, 'he', [1, 1]);
  assert.deepEqual(A.betweenUs(me, 'he', lineFor(he, 'me')), [1, 1, 1]); assert.deepEqual(A.betweenUs(he, 'me', lineFor(me, 'he')), [1, 1, 1]);
  assert.equal(A.betweenUs(me, 'nobody', null), null); assert.equal(A.recordText([3, 0, 2]), '3승 2패');
});

test('the words: no mocking, no score from three goals on, the particle after the number', () => {
  const say = (score, o = {}, more = null) => { const he = L.newSave(); play(he, 'me', score, o); const l = lineFor(he, 'me'); return A.newsText(l, more || l.w, '하준 님', l.card ? byId[l.card].name : ''); };
  assert.equal(say([1, 0]), '하준 님이 1 : 0으로 이겼어요'); assert.equal(say([2, 1]), '하준 님이 2 : 1로 이겼어요');
  assert.equal(say([1, 2], { card: 'KHB-0.2' }), `내 팀이 2 : 1로 이겼어요 · ${byId['KHB-0'].name} 2골`);
  assert.equal(say([1, 1]), '하준 님과 1 : 1로 비겼어요'); assert.equal(say([4, 1]), '하준 님이 이겼어요'); assert.equal(say([0, 5], { card: 'KHB-0.3' }), '내 팀이 이겼어요');
  assert.equal(say([0, 1], { minute: 63, end: 'leave' }), '하준 님이 63분에 나가서 내 팀이 이겼어요');
  assert.equal(say([1, 0], {}, [2, 0, 1]), '하준 님과 3판 · 내 팀 2승 1패');
  assert.equal(A.scoreRo(3, 3), '3 : 3으로'); assert.equal(A.scoreRo(2, 10), '2 : 10으로'); assert.equal(A.scoreRo(0, 6), '0 : 6으로'); assert.equal(A.scoreRo(5, 4), '5 : 4로');
});

test('난이도: it goes with the result and is said there; 보통 has no word; what is missing or invented is 보통', () => {
  const he = L.newSave(); play(he, 'me', [2, 1], { level: 0 }); play(he, 'other', [1, 0]);
  const sh = A.sharedAway(he, T); assert.deepEqual([sh.vs, sh.vl], [['other', 'me'], [1, 0]]); assert.ok(sh.vm.every((x) => x.split('|').length === 7), 'the lines are those of before');
  const read = (vl) => A.readAway(sh.vm, 'me', T, byId, vl).l;
  assert.equal(read(sh.vl), 0); assert.equal(read([1, 2]), 2);
  for (const x of [undefined, null, 'x', {}, [], [0], [1, 1], [1, 3], [1, -1], [1, '0'], [1, null], [1, '<b>']]) assert.equal(read(x), undefined, JSON.stringify(x));
  assert.deepEqual(A.normalizeAway(clone(he.away)), he.away, 'a stored one comes back the same');
  for (const l of [1, 3, '0', null, 'easy']) assert.ok(!('l' in A.normalizeAway({ out: [{ ...he.away.out[1], l }] }).out[0]));
  const say = (score, level, o = {}, more = null) => { const s = L.newSave(); play(s, 'me', score, { ...o, level }); const x = A.sharedAway(s, T), l = A.readAway(x.vm, 'me', T, byId, x.vl); return A.newsText(l, more || l.w, '나래 님', l.card ? byId[l.card].name : ''); };
  assert.equal(say([2, 1], 0), '나래 님이 쉬움에서 2 : 1로 이겼어요'); assert.equal(say([4, 1], 0), '나래 님이 쉬움에서 이겼어요'); assert.equal(say([1, 1], 0), '나래 님과 쉬움에서 1 : 1로 비겼어요');
  assert.equal(say([1, 2], 2), '내 팀이 어려움에서 2 : 1로 이겼어요'); assert.equal(say([0, 1], 0, { minute: 63, end: 'leave' }), '나래 님이 쉬움에서 63분에 나가서 내 팀이 이겼어요');
  assert.equal(say([1, 0], 2, {}, [2, 0, 1]), '나래 님과 3판 · 내 팀 2승 1패 · 마지막은 어려움'); assert.equal(say([2, 1], 1), '나래 님이 2 : 1로 이겼어요');
  play(he, 'me', [0, 0]); assert.equal(he.away.out[0].l, undefined, 'the line speaks of the last match');
});

test('the card that scored most', () => {
  assert.equal(A.topScorer(['a', 'b', 'b', 'a', 'b']), 'b.3'); assert.equal(A.topScorer(['a', 'b']), 'a.1'); assert.equal(A.topScorer([]), ''); assert.equal(A.topScorer([null, '', undefined]), '');
});

console.log(`\naway.test.js: ${n}/${n + bad} tests passed`);
if (bad) process.exitCode = 1;
