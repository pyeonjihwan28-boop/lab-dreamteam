// 선호 연구실 as cards (draft.js askFav, data.js topCard; 2026-12-27, the owner: "선호 연구실에서 각 연구실 대표를 카드로 보여줘서 연구실 선택하게"). node tests/lab-pick.test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LABS, buildDB, topCard } from '../game/data.js';
import * as L from '../game/logic.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const DB = buildDB(), clone = (x) => JSON.parse(JSON.stringify(x));

test('every lab stands there as its highest card', () => {
  for (const lab of LABS) {
    const c = topCard(lab.code), all = DB.cards.filter((x) => x.lab === lab.code);
    assert.equal(c.lab, lab.code);
    assert.equal(c.ovr, Math.max(...all.map((x) => x.ovr)), lab.code);
    assert.equal(c, all.find((x) => x.ovr === c.ovr), 'of equals the first');
  }
});

test('with other data it is another card: the rule reads the data, no name stands in the code', () => {
  const cards = clone(DB.cards), was = topCard('PP', cards), other = cards.find((c) => c.lab === 'PP' && c.name !== was.name);
  other.ovr = was.ovr + 1;
  assert.equal(topCard('PP', cards), other, 'whoever is highest now');
  assert.equal(topCard('KH', cards).id, topCard('KH').id, 'the other labs stay');
  was.ovr = other.ovr;
  assert.equal(topCard('PP', cards), cards.indexOf(was) < cards.indexOf(other) ? was : other, 'equals: the first of the cards');
  assert.equal(topCard('NEW', cards), null);
  cards.push({ id: 'NEW1-0', lab: 'NEW', ovr: 60 });
  assert.equal(topCard('NEW', cards).id, 'NEW1-0', 'a new lab has its card by itself');
  const src = fs.readFileSync(new URL('../game/draft.js', import.meta.url), 'utf8'), ask = src.slice(src.indexOf('async function askFav'), src.indexOf('function startWith'));
  for (const p of DB.persons) assert.ok(!ask.includes(p.name), p.name);
  assert.ok(!ask.includes('대표'), 'nobody is called the head of a lab');
});

test('"두 배" is what the draw does', () => { assert.equal(1 / L.DRAFT_STAR_K, 2); assert.ok(L.FAV_LUCK > 1); });

test('the lab of the last draft is kept over a reload; an unknown one, and a save without one, lose nothing', () => {
  const s = L.newSave();
  s.settings.favLab = 'SY';
  assert.equal(L.migrate(clone(s)).settings.favLab, 'SY');
  for (const x of ['ZZ', '', 5, null, {}, 'constructor']) assert.equal('favLab' in L.migrate({ ...clone(s), settings: { ...s.settings, favLab: x } }).settings, false);
  const old = L.newSave(); old.coins = 777; old.settings.formation = '222';
  assert.deepEqual(L.migrate(clone(old)).settings, old.settings);
  assert.equal(L.migrate(clone(old)).coins, 777);
});

console.log(`\nlab-pick.test: ${n - bad}/${n} passed`);
if (bad) process.exit(1);
