// node tests/league-balance.test.js - the league tables the game plays with (game/league-data.js without the
// LEGACY switch of tests/league.test.js): the user's balance of 2026-12-21.
import assert from 'node:assert/strict';
import * as T from '../game/league-data.js';
import * as G from '../game/league.js';
import * as L from '../game/logic.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('추천 오버롤 of the nine stadiums: 75, 80, ... 115 ("75에서 시작해서 추천 OVR 5씩 증가하게")', () => {
  assert.equal(T.STADIUMS.length, 9);
  assert.deepEqual(T.STADIUMS.map((d) => G.recOvr(d)), [75, 80, 85, 90, 95, 100, 105, 110, 115]);
  assert.deepEqual(T.STADIUMS.map((d) => d.opp), [71, 76, 81, 86, 91, 96, 101, 106, 111]);
  for (const d of T.STADIUMS) {
    assert.ok(G.winOdds(d, G.recOvr(d)).win >= G.REC_WIN && G.winOdds(d, G.recOvr(d) - 1).win < G.REC_WIN, `${d.id}: the lowest 경기력 that wins seven in ten`);
  }
  // a team with every 강화 star (OVR up to 124) still wins at the top; an unstarred draft does not get past the middle
  assert.equal(G.winOdds(T.STADIUMS[8], 124).win, 100);
  assert.ok(G.winOdds(T.STADIUMS[4], 86).win < 5);
  // the specials and tournaments stand beside the stadiums of their league, each round at or above the one before
  for (const d of T.SPECIALS) {
    const same = T.STADIUMS.filter((s) => s.lv === d.lv).map((s) => s.opp);
    assert.ok(d.opp >= Math.min(...same) - 2 && d.opp <= Math.max(...same), `${d.id} ${d.opp}`);
  }
  for (const c of T.CUPS) {
    assert.ok(c.opp[0] <= c.opp[1] && c.opp[1] <= c.opp[2], c.id);
    const same = T.STADIUMS.filter((s) => s.lv === c.lv).map((s) => s.opp);
    assert.ok(c.opp[2] >= Math.min(...same) - 1 && c.opp[2] <= Math.max(...same) + 2, `${c.id} ${c.opp}: the final beside the league's stadiums`);
  }
  assert.deepEqual(G.RIVAL_GAP, {}, 'no opponent is raised to keep up: the listed strength is the strength');
});

test('amounts ten times the first tables: league lines, fees, prizes, 트로피 ("각각, 10배로")', () => {
  assert.equal(T.AMOUNT_SCALE, 10);
  assert.deepEqual(T.LEAGUES.map((l) => l.min), [0, 10000, 100000, 600000, 2500000]);
  assert.deepEqual(T.STADIUMS.map((d) => d.fee), [250, 2500, 10000, 20000, 40000, 80000, 160000, 250000, 320000]);
  for (const d of [...T.STADIUMS, ...T.SPECIALS.filter((x) => x.twist !== 'glory')]) {
    assert.equal(d.coins, d.fee * 2, `${d.id}: a win pays twice the fee`);
    assert.equal(d.trophies, d.coins, `${d.id}: and as many 트로피`);
  }
  const glory = T.SPECIALS.find((x) => x.twist === 'glory');
  assert.deepEqual([glory.fee, glory.coins, glory.trophies], [300000, 0, 900000]);
  assert.deepEqual(T.CUPS.map((c) => c.fee), [1000, 25000, 100000, 1000000, 1500000, 2000000]);
  for (const c of T.CUPS.slice(0, 4)) assert.deepEqual(c.miles, [c.fee * 0.5, c.fee * 0.75, c.fee * 1.5]);
  assert.deepEqual([T.ONLINE.fee, T.ONLINE.coins, T.ONLINE.trophies], [1000, [1000, 2000, 4000], [100, 200, 400]]);
  assert.deepEqual([T.DUEL.coins, T.DUEL.trophies, T.DUEL.lose], [1000, 150, 100]);
});

test('"단 기존 플레이어의 트로피는 그대로 유지": a save keeps its 트로피 number; a new player can pay the first stadium', () => {
  const s = L.newSave();
  s.league.tr = 300000; s.league.lv = 5; s.league.peak = 5;
  const m = L.migrate(JSON.parse(JSON.stringify(s)));
  assert.equal(m.league.tr, 300000);
  assert.ok(L.START_COINS >= T.STADIUMS[0].fee, 'the starting coins pay the first fee');
  const list = G.stadiumList(L.newSave());
  assert.equal(list[0].open, true);
  assert.equal(list[2].open, false);
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`league-balance.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
