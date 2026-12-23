// node tests/face-choice.test.js - the 대표 선수 (logic.starCard) and the player in my round picture (logic.setFace, faceCard).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as L from '../game/logic.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const load = (f) => JSON.parse(fs.readFileSync(new URL(`./saves/${f}.json`, import.meta.url), 'utf8'));

test('the 대표 선수 is the strongest card of the 베스트 VII, with its slot; none before the first draft', () => {
  const s = load('late'), v = L.bestXIView(s), star = L.starCard(s);
  assert.equal(star.ovr, Math.max(...v.slots.map((id) => L.enhancedOvr(s, id))));
  assert.equal(v.slots[star.slot], star.card.id);
  assert.equal(L.starCard(load('new')), null);
});

test('my picture is the 대표 선수 until I choose a player I have; 자동 brings the 대표 선수 back', () => {
  const s = load('late'), star = L.starCard(s).card, rows = L.facesOf(s), other = rows.find((r) => r.person !== star.person);
  assert.equal(L.faceChoice(s), '');
  assert.equal(L.faceCard(s).id, star.id);
  assert.equal(new Set(rows.map((r) => r.person)).size, rows.length, 'every person once');
  assert.deepEqual(L.setFace(s, other.person), { ok: true });
  assert.equal(L.faceCard(s).person, other.person);
  assert.equal(L.normalizeSocial(JSON.parse(JSON.stringify(s.social))).face, other.person, 'it survives saving and loading');
  assert.deepEqual(L.setFace(s, ''), { ok: true });
  assert.equal('face' in s.social, false);
  assert.equal(L.faceCard(s).id, star.id);
});

test('nobody I have no card of, nothing unknown, and an old save without the key stays as it is', () => {
  const s = load('new'), before = JSON.stringify(s.social);
  assert.equal(L.setFace(s, 'KH0').ok, false);
  assert.equal(L.setFace(s, 'nobody').ok, false);
  assert.equal(JSON.stringify(s.social), before);
  assert.equal(L.faceCard(s), null);
  for (const bad of ['nobody', 5, null, {}]) assert.equal('face' in L.normalizeSocial({ name: 'a', face: bad }), false);
});

let pass = 0;
for (const [name, fn] of tests) { try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); } }
console.log(`face-choice.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
