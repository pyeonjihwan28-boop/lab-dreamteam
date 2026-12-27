// 드래프트 대회 (league.js startDraftCup, playDraftCup, draftCupEnhance; 2026-12-26): three 예선 matches, each with a team drafted for it, against the three labs that are
// not the 선호 연구실, then the play-offs with the last team; coins per match; 판 안 강화 for coins, for this run alone. node tests/draftcup.test.js
import assert from 'node:assert/strict';
import { buildDB, LAB } from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const DB = buildDB(), clone = (x) => JSON.parse(JSON.stringify(x));
const rngOf = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let clock = new Date(2027, 0, 5, 12).getTime();
/** One whole draft with the favourite lab `fav`: the result stands in save.lastResult. */
function draft(s, rng, fav) {
  L.startDraft(s, '321', new Date(clock += 60000), { fav });
  for (let g = 0; g < 60 && s.current; g++) {
    const r = L.spin(s, false, rng);
    const id = r.cards.find((x) => L.openSlotsFor(s, x).length);
    if (L.pick(s, id, L.openSlotsFor(s, id)[0]).complete) return L.finishDraft(s, new Date(clock += 60000));
  }
  throw new Error('the draft did not end');
}
const fresh = () => { const s = L.newSave(); s.coins = 5e6; return s; };

test('a run begins with a finished draft, against the three labs the favourite is not; every 예선 match wants a new draft, the play-offs go on with the last team', () => {
  const places = [0, 0, 0, 0, 0];
  for (let seed = 1; seed <= 25; seed++) {
    const s = fresh(), rng = rngOf(seed);
    assert.equal(G.startDraftCup(s, rng).ok, false, 'no draft, no run'); assert.equal(G.draftCup(s), null); assert.equal(G.draftCupWaits(s), false);
    const res = draft(s, rng, 'KH');
    assert.equal(res.fav, 'KH'); assert.equal(L.migrate(clone(s)).lastResult.fav, 'KH');
    assert.equal(G.startDraftCup(s, rng).ok, true); assert.equal(G.startDraftCup(s, rng).ok, false, 'one run at a time');
    let v = G.draftCup(s);
    assert.equal(v.fav, 'KH'); assert.ok(v.days.every((d) => d.mine.opp !== LAB.KH.short)); assert.equal(v.team.ids.length, 7); assert.equal(v.needDraft, false);
    assert.deepEqual(L.migrate(clone(s)).league.dc, s.league.dc, 'kept over a reload');
    let played = 0, won = 0;
    for (let k = 0; k < 3; k++) {
      const coins = s.coins, r = G.playDraftCup(s, rng);
      assert.equal(r.ok, true); played += 1; won += r.prize; assert.equal(s.coins, coins + r.prize); assert.equal(r.labcup.draft, true); assert.equal(r.labcup.name, `예선 ${k + 1}차전`);
      v = G.draftCup(s);
      if (k < 2) {
        assert.equal(r.labcup.needDraft, true); assert.equal(v.needDraft, true); assert.equal(v.team, null);
        const again = G.playDraftCup(s, rng); assert.equal(again.ok, false); assert.equal(again.needDraft, true, 'the same draft does not play twice');
        L.clearResult(s); assert.equal(G.playDraftCup(s, rng).ok, false, 'nor without a draft'); assert.equal(G.draftCupWaits(s), false, 'the 예선 wants a new draft: 플레이 brings the picker');
        draft(s, rng, 'KH'); assert.equal(G.draftCup(s).needDraft, false); assert.equal(G.draftCup(s).fresh, true);
      } else assert.equal(r.labcup.needDraft, false);
    }
    const last = s.lastResult.ids.slice();
    L.clearResult(s);   // the play-offs need no draft on the screen
    while (!G.draftCup(s).done) {
      v = G.draftCup(s); assert.deepEqual(v.team.ids, last, 'the last drafted team'); assert.equal(G.draftCupWaits(s), true, '플레이 leads to it (app.js), no 드래프트 티켓 needed');
      const r = G.playDraftCup(s, rng); assert.equal(r.ok, true); played += 1; won += r.prize; assert.notEqual(r.result, 'D');
    }
    v = G.draftCup(s); assert.equal(G.draftCupWaits(s), false, 'over');
    assert.ok(played >= 3 && played <= 6); assert.equal(v.won, won); places[v.place] += 1;
    assert.equal(G.playDraftCup(s, rng).ok, false); assert.equal(G.draftCupEnhance(s, last[0]).ok, false, 'over');
    draft(s, rng, 'SY'); assert.equal(G.startDraftCup(s, rng).ok, true, 'a finished run makes room'); assert.equal(G.draftCup(s).fav, 'SY');
    assert.equal(G.quitDraftCup(s).ok, true); assert.equal(G.draftCup(s), null);
  }
  assert.ok(places[1] + places[2] + places[3] + places[4] === 25 && places[1] >= 1 && places[1] <= 20, `places ${places}`);
});

test('판 안 강화: a star for coins on a card of the team, twice the price for every star of the run, five stars with the 도감\'s at most, and only for this run', () => {
  const s = fresh(), rng = rngOf(77);
  draft(s, rng, null); assert.equal(G.startDraftCup(s, rng).ok, true);
  let v = G.draftCup(s);
  const card = v.team.cards.find((c) => c.stars === 0), base = card.cost, power = v.team.power, album = L.enhLevel(s, card.id);
  assert.ok(base > 0); assert.equal(album, 0);
  let paid = 0;
  for (let k = 0; k < 5; k++) {
    const coins = s.coins, r = G.draftCupEnhance(s, card.id);
    assert.equal(r.ok, true); assert.equal(r.cost, base * 2 ** k); assert.equal(s.coins, coins - r.cost); paid += r.cost;
  }
  v = G.draftCup(s);
  assert.equal(v.team.cards.find((c) => c.id === card.id).stars, 5); assert.equal(v.team.cards.find((c) => c.id === card.id).cost, 0); assert.ok(v.team.power >= power); assert.equal(v.spent, paid);
  assert.equal(G.draftCupEnhance(s, card.id).ok, false, 'no sixth star'); assert.equal(L.enhLevel(s, card.id), album, 'the 도감 card is as it was');
  assert.equal(G.draftCupEnhance(s, 'nobody').ok, false);
  const poor = fresh(); draft(poor, rng, null); G.startDraftCup(poor, rng); poor.coins = 0;
  assert.equal(G.draftCupEnhance(poor, G.draftCup(poor).team.cards[0].id).ok, false);
  const r = G.playDraftCup(s, rng);
  assert.equal(r.team.stars[r.team.ids.indexOf(card.id)], 5, 'the stars play');
  assert.deepEqual(L.migrate(clone(s)).league.dc, s.league.dc);
});

console.log(`\ndraftcup.test: ${n - bad}/${n} passed`);
if (bad) process.exit(1);
