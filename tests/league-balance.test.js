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
  delete s.league.rb;   // a save from before the lines moved has no mark
  const m = L.migrate(JSON.parse(JSON.stringify(s)));
  assert.equal(m.league.tr, 300000);
  // ... and takes the league its 트로피 reach by the new lines, once ("트로피 60만이면 레전드 리그는 아닌데")
  assert.deepEqual([m.league.lv, m.league.peak, m.league.rb], [3, 5, 10], '300,000 is the 에이스 리그 now; the peak stays');
  const at = (tr, lv, shield = 0) => { const x = L.newSave(); x.league.tr = tr; x.league.lv = lv; x.league.peak = lv; x.league.shield = shield; delete x.league.rb; return L.migrate(JSON.parse(JSON.stringify(x))).league; };
  assert.deepEqual([at(600000, 5).lv, at(599999, 5).lv, at(2500000, 5).lv, at(0, 5).lv, at(9999, 2).lv, at(10000, 2).lv], [4, 3, 5, 1, 1, 2]);
  assert.equal(at(600000, 5, 3).shield, 0, 'no promotion protection is left on a league that was taken down');
  assert.equal(at(50000, 1).lv, 1, 'nobody is moved up by it');
  // once: a league ranked by these lines is left alone afterwards (a protected player under the line stays)
  const kept = L.newSave(); kept.league.tr = 100; kept.league.lv = 2; kept.league.peak = 2; kept.league.shield = 2;
  const again = L.migrate(JSON.parse(JSON.stringify(kept))).league;
  assert.deepEqual([again.lv, again.shield, again.rb], [2, 2, 10]);
  assert.deepEqual(L.migrate(JSON.parse(JSON.stringify(m))).league, m.league, 'idempotent');
  assert.equal(L.newSave().league.rb, 10);
  assert.ok(L.START_COINS >= T.STADIUMS[0].fee, 'the starting coins pay the first fee');
  const list = G.stadiumList(L.newSave());
  assert.equal(list[0].open, true);
  assert.equal(list[2].open, false);
});

test('온라인 대전 and 온라인 토너먼트 pay by the league, on the scale of its stadiums', () => {
  const lastPrize = (lv) => T.STADIUMS.filter((x) => x.lv === lv).reduce((m, x) => Math.max(m, x.coins), 0);
  for (let lv = 1; lv <= 5; lv++) {
    const d = T.duelDef(lv);
    assert.deepEqual([d.coins, d.trophies, d.lose], [lastPrize(lv), lastPrize(lv), lastPrize(lv) / 4], `duel of league ${lv}`);
    const o = T.onlineDef(lv);
    assert.equal(o.fee, lastPrize(lv) / 5);
    assert.deepEqual([...o.coins], [o.fee, o.fee * 2, o.fee * 4]);
    assert.deepEqual([...o.trophies], [o.fee / 2, o.fee, o.fee * 2]);
    for (const n of [d.lose, o.fee, ...o.trophies]) assert.ok(Number.isInteger(n) && n > 0);
  }
  assert.equal(T.duelDef(0), T.DUEL);
  assert.equal(T.onlineDef(9), T.ONLINE);
  const s = L.newSave();
  assert.deepEqual(G.duelOffer(false, s), { coins: 5000, trophies: 5000, lose: 1250 });
  // the 베스트 VII pays and wins in full (the user's "이거 삭제, 즉 반으로 하지마", 2026-12-21)
  assert.equal(T.BESTXI_HALF, false);
  assert.deepEqual(G.duelOffer(true, s), { coins: 5000, trophies: 5000, lose: 1250 });
  assert.deepEqual(G.stadiumList(s, true).map((x) => [x.fee, x.coins, x.trophies]), G.stadiumList(s, false).map((x) => [x.fee, x.coins, x.trophies]));
  assert.equal(G.halfPrize(777), 777);
  s.league.lv = 4; s.league.tr = 700000;
  assert.deepEqual(G.duelOffer(false, s), { coins: 500000, trophies: 500000, lose: 125000 });
  const off = G.onlineOffer(s, false);
  assert.equal(off.fee, 100000);
  assert.deepEqual(off.prizes, [{ coins: 100000, trophies: 50000 }, { coins: 200000, trophies: 100000 }, { coins: 400000, trophies: 200000 }]);
});

test('a defeat costs the fee in stadiums 1-3, twice the fee in 4-6, three times in 7-9 ("패배시 건거의 1배 … 2배 … 3배 잃게 돈"); never more than the player has', () => {
  assert.deepEqual(T.STADIUMS.map((d) => d.loss), [1, 1, 1, 2, 2, 2, 3, 3, 3]);
  assert.ok(T.SPECIALS.every((d) => d.loss === 1), 'the 스페셜 경기장 as before');
  const mk = () => {
    const s = L.newSave();
    assert.ok(L.startDraft(s, '321'));
    for (let guard = 0; guard < 60 && s.current && s.current.slots.some((x) => x === null); guard++) {
      if (!s.current.roll) L.spin(s, {}, Math.random);
      let placed = false;
      for (const id of s.current.roll.cards) { for (let i = 0; i < 7 && !placed; i++) { const r = L.pick(s, id, i); if (r && r.ok) placed = true; } if (placed) break; }
      assert.ok(placed);
    }
    assert.ok(L.finishDraft(s, new Date(2026, 11, 1, 12, 0, 0)));
    s.league.lv = 5; s.league.peak = 5; s.league.tr = 5e6; s.league.shield = 0;
    return s;
  };
  // the first defeat found at a stadium: { fee, coins (net), tr (change), paid (stat) }
  const lose = (id, coins) => {
    for (let day = 1; day < 60; day++) {
      const s = mk();
      const now = new Date(2026, 11, 1 + day, 12, 0, 0);
      for (let k = 0; k < 15; k++) {
        s.coins = coins;
        const paid0 = s.league.stat.paid;
        const tr0 = s.league.tr;
        const r = G.playStadium(s, G.BESTXI_AT, id, Math.random, now);
        if (!r.ok || r.match.pk) break;
        if (r.result === 'L') return { fee: r.fee, coins: r.coins, left: s.coins, tr: s.league.tr - tr0, paid: s.league.stat.paid - paid0 };
      }
    }
    return null;
  };
  for (const [id, n] of [['s3', 1], ['s4', 2], ['s6', 2], ['s7', 3]]) {   // a drafted team does not lose at s1
    const x = lose(id, 1e8);
    assert.ok(x, `a defeat at ${id}`);
    assert.ok(x.fee > 0);
    assert.deepEqual([x.coins, x.left, x.paid], [-x.fee * n, 1e8 - x.fee * n, x.fee * n], `${id}: ${n} fees`);
    assert.equal(x.tr, -x.fee, `${id}: the 트로피 as before`);
  }
  // only a little more than the fee: all of it goes, never under 0
  const fee7 = G.stadiumList(mk(), true).find((d) => d.id === 's7').baseFee;
  const poor = lose('s7', fee7 + 10);
  assert.ok(poor);
  assert.deepEqual([poor.fee, poor.coins, poor.left], [fee7, -(fee7 + 10), 0]);
});

test('베스트 VII: fifteen stadium matches a day, counted with the day; a drafted team is not counted', () => {
  assert.equal(T.BESTXI_DAY_MAX, 15);
  const day1 = new Date(2026, 11, 21, 12, 0, 0);
  const day2 = new Date(2026, 11, 22, 0, 5, 0);
  // a save with a 베스트 VII: one finished draft
  const s = L.newSave();
  assert.ok(L.startDraft(s, '321'));
  for (let guard = 0; guard < 60 && s.current && s.current.slots.some((x) => x === null); guard++) {
    if (!s.current.roll) L.spin(s, {}, Math.random);
    let placed = false;
    for (const id of s.current.roll.cards) { for (let i = 0; i < 7 && !placed; i++) { const r = L.pick(s, id, i); if (r && r.ok) placed = true; } if (placed) break; }
    assert.ok(placed);
  }
  assert.ok(L.finishDraft(s, day1));
  const bx = G.bestXITeam(s);
  assert.ok(bx && bx.bestxi, 'the save has a 베스트 VII');
  s.coins = 1e7;
  assert.deepEqual(G.bestXIDay(s, day1), { max: 15, used: 0, left: 15 });
  const first = T.STADIUMS[0].id;
  let played = 0;
  for (let k = 0; k < 15; k++) {
    let r = G.playStadium(s, G.BESTXI_AT, first, Math.random, day1);
    assert.equal(r.ok, true, `match ${k + 1}: ${r.reason || ''}`);
    while (G.pendingMatch(s) && G.pendingMatch(s).pending) G.autoShootout(s, Math.random, day1);
    played += 1;
  }
  assert.deepEqual(G.bestXIDay(s, day1), { max: 15, used: 15, left: 0 });
  const coins = s.coins;
  const no = G.playStadium(s, G.BESTXI_AT, first, Math.random, day1);
  assert.deepEqual(no, { ok: false, reason: G.BESTXI_DAY_MSG });
  assert.equal(s.coins, coins, 'a refused match costs nothing');
  // the count is kept with the save, and the next day starts again
  const back = L.migrate(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(G.bestXIDay(back, day1), { max: 15, used: 15, left: 0 });
  assert.deepEqual(G.bestXIDay(back, day2), { max: 15, used: 0, left: 15 });
  assert.equal(G.playStadium(back, G.BESTXI_AT, first, Math.random, day2).ok, true);
  assert.equal(G.bestXIDay(back, day2).used, 1);
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`league-balance.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
