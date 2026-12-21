// node tests/walkout.test.js - the long reveal of a 스타 / 레전드 card out of a pack (game/walkout.js):
// which card of a pack gets it, the clues and their order, and when nothing plays.
import assert from 'node:assert/strict';
import * as W from '../game/walkout.js';
import { LABS } from '../game/data.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const card = (tier, ovr, o = {}) => ({ id: `c-${tier}-${ovr}`, name: o.name || '선수', pos: o.pos || 'FW', lab: o.lab || LABS[0].code, tier, ovr });

test('only a 스타 or a 레전드 gets it: the 레전드 before the 스타, then the higher OVR', () => {
  assert.deepEqual(W.WALKOUT_TIERS, ['star', 'leg']);
  assert.equal(W.walkoutPick([card('rook', 99), card('reg', 80), card('ace', 90)]), null);
  assert.equal(W.walkoutPick([]), null);
  assert.equal(W.walkoutPick(null), null);
  const s1 = card('star', 91), s2 = card('star', 93), l1 = card('leg', 90);
  assert.equal(W.walkoutPick([s1, s2, card('rook', 99)]), s2);
  assert.equal(W.walkoutPick([s2, l1, s1]), l1);
  assert.equal(W.walkoutPick([undefined, null, s1]), s1);
});

test('the clues come in the order 학년, 포지션, 팀; a player whose 학년 is not known has no 학년 clue', () => {
  const lab = LABS[1];
  const c = card('leg', 95, { name: '아무개', pos: 'GK', lab: lab.code });
  assert.deepEqual(W.walkoutClues(c, {}).map((q) => q.k), ['pos', 'lab']);
  const withYear = W.walkoutClues(c, { 아무개: 2 });
  assert.deepEqual(withYear.map((q) => [q.k, q.label, q.big]), [['year', '학년', '2학년'], ['pos', '포지션', 'GK'], ['lab', '팀', lab.mark]]);
  assert.equal(withYear[1].sub, '골키퍼');
  assert.equal(withYear[2].sub, lab.name);
  assert.equal(withYear[2].color, lab.color);
  // a year that is not a whole school year is left out
  for (const bad of [0, 7, 2.5, '둘', null]) assert.deepEqual(W.walkoutClues(c, { 아무개: bad }).map((q) => q.k), ['pos', 'lab']);
  assert.deepEqual(W.walkoutClues(null), []);
});

test('nothing plays without a page, for a lower grade, with reduced motion or 빠른 공개', async () => {
  assert.equal(await W.playWalkout({}, card('leg', 95)), null, 'no document here');
  assert.equal(await W.playWalkout({}, card('ace', 95)), null);
  assert.equal(await W.playWalkout({ reducedMotion: true }, card('leg', 95)), null);
  assert.equal(await W.playWalkout({ fast: true }, card('star', 95)), null);
  assert.equal(W.walkoutUp(), false);
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`walkout.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
