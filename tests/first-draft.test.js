// The first draft of somebody new (2026-12-27): no tutorial over it, two short hints that are gone for good once understood. node tests/first-draft.test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../game/logic.js';
import { COACH_BY_ITSELF, COACH_STEPS } from '../game/coach.js';
import { firstEver } from '../game/draft.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const src = (f) => readFileSync(new URL(`../game/${f}`, import.meta.url), 'utf8');

test('the hints are for somebody without a card: the first pick ends them for good, an old save never sees them', () => {
  const s = L.newSave(); s.coins = 1e5;
  assert.equal(firstEver(s), true);
  assert.equal(firstEver(s, true), false, 'the tutorial says it already: one hint at a time');
  L.startDraft(s, '321', new Date()); L.spin(s);
  assert.equal(firstEver(s), true, 'the four cards lie there');
  const id = s.current.roll.cards.find((c) => L.openSlotsFor(s, c).length);
  L.pick(s, id, L.openSlotsFor(s, id)[0]);
  assert.equal(firstEver(s), false);
  assert.equal(firstEver(L.migrate(JSON.parse(JSON.stringify(s)))), false, 'and after a reload');
  for (const f of ['mid', 'late']) assert.equal(firstEver(L.migrate(JSON.parse(readFileSync(new URL(`./saves/${f}.json`, import.meta.url), 'utf8')))), false, f);
});

test('the tutorial does not start by itself, in both places; one switch brings it back; 설정 and 랩 have it', () => {
  assert.equal(COACH_BY_ITSELF, false);
  assert.match(src('app.js'), /if \(COACH_BY_ITSELF && first && !coachActive\(\)\)/);
  assert.match(src('live.js'), /if \(COACH_BY_ITSELF\) \{[^\n]*app\.startCoach\(\)/);
  assert.match(src('app.js'), /set-tutorial/);
  assert.match(src('lab.js'), /modal: 'tutorial'/);
});

test('the tutorial of 설정 does not stop for ever at the team of the 경기장: nobody can choose there any more, so it goes on with 다음', () => {
  const s = COACH_STEPS.find((x) => x.id === 'pickxi');
  assert.equal(s.next, '다음'); assert.equal(typeof s.done, 'undefined'); assert.equal(typeof s.gone, 'function');
});

console.log(`\nfirst-draft.test: ${n}/${n + bad} passed`);
if (bad) process.exit(1);
