// 선호 연구실과 드래프트의 강화 카드 (logic.js startDraft opts.fav, FAV_LUCK, DRAFT_STAR_K; 2026-12-26, the owner: "선호 연구실 선택하는데 선택한 그 연구실은 좋은 카드 뜰 확률 더
// 높아짐, 그리고 드래프트에서도 강화된 카드뜰수 잇게 팩 처럼(연구실 선택 여기에도 적용되)"). node tests/draft-fav.test.js
import assert from 'node:assert/strict';
import { buildDB } from '../game/data.js';
import * as L from '../game/logic.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const DB = buildDB(), NOW = new Date(2027, 0, 5, 12), GOOD = new Set(['ace', 'star', 'leg']);
const rngOf = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function run(fav, drafts = 300) {
  const rng = rngOf(11), o = { cards: 0, fav: 0, favGood: 0, favStars: 0, otherStars: 0, raised: 0, kept: true };
  for (let k = 0; k < drafts; k++) {
    const s = L.newSave(); s.coins = 1e9;
    L.startDraft(s, '321', NOW, { fav });
    assert.equal(s.current.fav, fav || undefined);
    for (let g = 0; g < 40; g++) {
      const r = L.spin(s, false, rng);
      if (!r) break;
      if (r.stars) { assert.equal(r.stars.length, r.cards.length); assert.deepEqual(L.migrate(JSON.parse(JSON.stringify(s))).current.roll.stars, r.stars, 'the stars of a roll are kept over a reload'); }
      r.cards.forEach((id, i) => { const c = DB.byId[id], f = c.lab === 'KH', st = r.stars ? r.stars[i] : 0; o.cards += 1; if (f) { o.fav += 1; if (GOOD.has(c.tier)) o.favGood += 1; if (st) o.favStars += 1; } else if (st) o.otherStars += 1; });
      const id = r.cards.find((x) => L.openSlotsFor(s, x).length), i = r.cards.indexOf(id), came = r.stars ? r.stars[i] : 0, had = L.enhLevel(s, id);
      const p = L.pick(s, id, L.openSlotsFor(s, id)[0]);
      assert.equal(p.ok, true);
      if (came) { assert.equal(p.stars, came); assert.equal(L.enhLevel(s, id), Math.max(had, came), 'the 도감 card has the higher of both'); if (p.raised) o.raised += 1; } else assert.equal(L.enhLevel(s, id), had);
      if (p.complete) break;
    }
  }
  return o;
}

test('without a favourite lab every card comes with stars half as often as in a pack; with one, its cards as often as in a pack and its good cards more often', () => {
  const pack = L.PACK_STAR_ODDS.reduce((a, b) => a + b, 0), none = run(null), kh = run('KH');
  assert.ok(pack > 0.2);
  const near = (x, want, tol, what) => assert.ok(Math.abs(x - want) < tol, `${what}: ${x.toFixed(3)} for ${want.toFixed(3)}`);
  near((none.favStars + none.otherStars) / none.cards, pack * L.DRAFT_STAR_K, 0.03, 'stars without a favourite');
  near(kh.favStars / kh.fav, pack, 0.05, 'stars of the favourite lab');
  near(kh.otherStars / (kh.cards - kh.fav), pack * L.DRAFT_STAR_K, 0.03, 'stars of the others');
  assert.ok(kh.favGood / kh.fav > (none.favGood / none.fav) * 1.1, `good cards of the lab: ${(kh.favGood / kh.fav).toFixed(3)} with, ${(none.favGood / none.fav).toFixed(3)} without`);
  assert.ok(none.raised > 0 && kh.raised > none.raised);
});

test('a lab that does not exist is no favourite', () => {
  const s = L.newSave();
  L.startDraft(s, '321', NOW, { fav: 'ZZ' }); assert.equal(s.current.fav, undefined);
  L.startDraft(s, '321', NOW); assert.equal(s.current.fav, undefined);
});

console.log(`\ndraft-fav.test: ${n - bad}/${n} passed`);
if (bad) process.exit(1);
