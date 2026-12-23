// node tests/league-balance.test.js - the league tables the game plays with (game/league-data.js without the
// LEGACY switch of tests/league.test.js): the user's balance of 2026-12-21 and the growth curve of 2026-12-22 (the
// opponents, the league lines and the saves moved onto them, the price of the upper stars, repeated tournaments).
import assert from 'node:assert/strict';
import * as D from '../game/data.js';
import * as T from '../game/league-data.js';
import * as G from '../game/league.js';
import * as L from '../game/logic.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const clone = (x) => JSON.parse(JSON.stringify(x));

test('추천 오버롤 of the nine stadiums: 75, 80, ... 115 ("75에서 시작해서 추천 OVR 5씩 증가하게")', () => {
  assert.equal(T.STADIUMS.length, 9);
  assert.deepEqual(T.STADIUMS.map((d) => G.recOvr(d)), [75, 80, 85, 90, 95, 100, 105, 110, 115]);
  assert.deepEqual(T.STADIUMS.map((d) => d.opp), [70, 75, 80, 85, 91, 96, 102, 107, 112]);
  // the specials and the tournaments ask for what they asked before the opponents changed (2026-12-22)
  assert.deepEqual(T.SPECIALS.map((d) => G.recOvr(d)), [106, 104, 113, 115]);
  assert.deepEqual(T.CUPS.map((d) => G.cupRec(d)), [77, 87, 97, 107, 113, 115]);
  // the lowest 경기력 that wins as often as its league asks: seven in ten below, a real contest in the upper leagues
  assert.deepEqual(T.REC_WINS, { 1: 70, 2: 70, 3: 60, 4: 55, 5: 55 });
  for (const d of [...T.STADIUMS, ...T.SPECIALS]) {
    const at = G.winOdds(d, G.recOvr(d)), under = G.winOdds(d, G.recOvr(d) - 1);
    assert.ok(at.win >= T.REC_WINS[d.lv] && under.win < at.win, `${d.id}: ${at.win} at, ${under.win} under`);
    assert.ok(at.win <= 75, `${d.id}: never a sure thing at the 추천 오버롤`);
  }
  for (const c of T.CUPS) {
    assert.ok(c.opp[0] <= c.opp[1] && c.opp[1] <= c.opp[2], c.id);
    assert.ok(G.cupOdds(c, G.cupRec(c)) >= G.CUP_REC_WIN && G.cupOdds(c, G.cupRec(c) - 1) < G.CUP_REC_WIN, c.id);
  }
});

test('따라오는 상대: above the 추천 오버롤 the opponent takes back four fifths, so the odds rise a little and never settle near 100', () => {
  assert.deepEqual([T.RIVAL_FROM, T.RIVAL_FOLLOW], [2, 0.8]);
  for (const d of [...T.STADIUMS, ...T.SPECIALS]) {
    const rec = G.recOvr(d);
    for (let p = 60; p <= rec; p++) assert.equal(G.oppFor(d, p), d.opp, `${d.id}: a team up to the 추천 오버롤 meets the listed strength`);
    let last = 0;
    for (let p = rec - 15; p <= 124; p++) { const w = G.winOdds(d, p).win; assert.ok(w >= last, `${d.id} at ${p}: a better team never wins less often`); last = w; }
    if (d.lv === 1) { assert.equal(G.oppFor(d, 124), d.opp, 'the 루키 리그 does not follow: a first win comes at once'); continue; }
    assert.ok(Math.abs(G.oppFor(d, rec + 10) - (d.opp + 8)) < 1e-9);
    // where players of the league stand (up to a stadium above the 추천 오버롤)
    if (d.lv >= 4) assert.ok(G.winOdds(d, rec + 5).win <= 75 && G.winOdds(d, rec + 5).win > G.winOdds(d, rec).win, d.id);
  }
  // the best 베스트 VII there is (117) in the last leagues: ahead, not unbeatable
  for (const id of ['s7', 's8', 's9']) assert.ok(G.winOdds(T.STADIUMS.find((d) => d.id === id), 117).win <= 80, id);
  // a clearly weaker team still wins now and then
  for (const d of T.STADIUMS) { const w = G.winOdds(d, G.recOvr(d) - 5).win; assert.ok(w >= 15 && w <= 35, `${d.id}: five under wins ${w}%`); assert.ok(G.winOdds(d, G.recOvr(d) - 8).win >= 3, d.id); }
  // the sums of a card's three numbers, and a tournament that follows a strong team too
  for (let p = 70; p <= 124; p++) for (const d of T.STADIUMS) { const o = G.winOdds(d, p); assert.ok(o.win + o.draw + o.loss >= 99 && o.win + o.draw + o.loss <= 101); }
  const t4 = T.CUPS.find((c) => c.id === 't4');
  assert.deepEqual(G.cupOppFor(t4, G.cupRec(t4)), t4.opp);
  assert.ok(G.cupOdds(t4, 117) <= 80 && G.cupOdds(t4, 117) > G.cupOdds(t4, G.cupRec(t4)));
});

/** 베스트 VII as players have them: lineups the game arranges itself, from a 도감 with `stars` stars spread over its better cards. */
function strongSaves(n, seed) {
  let sd = seed;
  const rnd = () => { sd = (sd + 0x6d2b79f5) >>> 0; let t = sd; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const cards = D.buildDB().cards.slice().sort((a, b) => b.ovr - a.ovr);
  return Array.from({ length: n }, (_, k) => {
    const s = L.newSave(), fid = D.FORMATION_IDS[k % 4];
    for (const c of cards) if (rnd() < 0.8) for (let i = 1 + Math.floor(rnd() * 3); i > 0; i--) L.addCopy(s, c.id);
    for (const pos of ['GK', 'DF', 'MF', 'FW']) L.addCopy(s, cards.find((c) => c.pos === pos).id);
    for (let left = 10 + Math.floor(rnd() * 60); left > 0; left--) { const c = cards[Math.floor(rnd() * rnd() * 30)]; if (s.copies[c.id]) s.enh[c.id] = Math.min(5, (s.enh[c.id] || 0) + 1); }
    s.bestXI = { formation: fid, slots: L.autoBestXISlots(s, fid), at: 1, auto: true };
    return s;
  });
}

test('a star never lowers the chance of the 베스트 VII, at any stadium or tournament, nor its 평점; easy matches stay below certain', () => {
  const saves = strongSaves(24, 77);
  const ratings = saves.map((s) => G.bestXITeam(s).rating);
  assert.ok(Math.min(...ratings) <= 100 && Math.max(...ratings) >= 110, `teams from ${Math.min(...ratings)} to ${Math.max(...ratings)}`);
  // in 5 대 5 a star may change which four play beside the goalkeeper: left out here
  const places = [...T.STADIUMS, ...T.SPECIALS].filter((d) => d.twist !== 'five');
  let stars = 0, up = 0;
  for (const s of saves) {
    const xi = s.bestXI, team = { formation: xi.formation, ids: xi.slots };
    const odds = (sv) => [...places.map((d) => G.teamOdds(sv, d, team).win), ...T.CUPS.map((c) => G.teamCupOdds(sv, { ...c, up: 3 }, team))];
    const was = odds(s);
    for (const id of new Set(xi.slots)) {
      if ((s.enh[id] || 0) >= 5) continue;
      const t = { ...s, enh: { ...s.enh, [id]: (s.enh[id] || 0) + 1 } }, now = odds(t);
      stars += 1;
      now.forEach((w, i) => assert.ok(w >= was[i], `${id} ★${t.enh[id]} at ${i < places.length ? places[i].id : T.CUPS[i - places.length].id}: ${was[i]}% -> ${w}%`));
      if (now.some((w, i) => w > was[i])) up += 1;
      // the lineup is arranged again after it: never to a lower 평점
      const c = clone(t); L.syncBestXI(c);
      assert.ok(L.bestXIView(c).stats.rating >= L.bestXIView(s).stats.rating, `${id}: the automatic lineup got weaker`);
    }
  }
  assert.ok(stars >= 100 && up === stars, `${up} of ${stars} stars raise a chance somewhere`);
});

test('5 대 5: weak cards in the two places that do not play change neither the opponent nor the odds', () => {
  const x1 = T.SPECIALS.find((d) => d.twist === 'five');
  const db = D.buildDB();
  let tried = 0;
  for (const s of strongSaves(24, 4242)) {
    const xi = s.bestXI, team = { formation: xi.formation, ids: xi.slots.slice() };
    if (G.bestXITeam(s).power <= G.recOvr(x1) || new Set(team.ids).size < 7) continue;
    // the two outfielders with the lowest OVR sit out; a card of the same chemistry-neutral kind and position takes a place
    const five = new Set(G.teamPower(s, team.formation, team.ids, 'five').team.players.map((p) => p.id));
    const i = team.ids.findIndex((id) => !five.has(id));
    const c = db.byId[team.ids[i]];
    const weak = db.cards.filter((x) => x.pos === c.pos && x.ovr < c.ovr - 3 && !team.ids.includes(x.id))
      .find((x) => { const ids = team.ids.slice(); ids[i] = x.id; return L.teamStats(team.formation, ids).chemBonus === L.teamStats(team.formation, team.ids).chemBonus; });
    if (!weak) continue;
    const ids = team.ids.slice(); ids[i] = weak.id;
    tried += 1;
    assert.ok(G.teamPower(s, team.formation, ids).power <= G.bestXITeam(s).power);
    assert.deepEqual(G.teamOdds(s, x1, { formation: team.formation, ids }), G.teamOdds(s, x1, team));
    assert.deepEqual(G.oppRange(s, x1, { formation: team.formation, ids }), G.oppRange(s, x1, team));
  }
  assert.ok(tried >= 3, `${tried} lineups`);
});

test('상대 전력 on a card: every opponent that comes stands in the range shown, and both ends of it come', () => {
  const now = new Date(2027, 5, 1, 12);
  let seed = 99;
  const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const [s] = strongSaves(6, 5).filter((x) => G.bestXITeam(x).power >= 104);
  Object.assign(s.league, { lv: 5, peak: 5 });
  assert.deepEqual(G.oppRange(s, T.STADIUMS[8]), { lo: 107, hi: 117, up: false }, 'without a team: 5 to each side of the listed strength');
  for (const id of ['s2', 's5', 's7', 's9']) {
    const def = T.STADIUMS.find((d) => d.id === id), said = G.oppRange(s, def, G.bestXITeam(s)), seen = new Set();
    for (let i = 0; i < 2500; i++) { delete s.league.bxd; s.league.tr = 3e8; s.league.lv = 5; s.coins = 1e8; seen.add(G.playStadium(s, G.BESTXI_AT, id, rnd, now).opp.power); }
    assert.ok(Math.min(...seen) >= said.lo && Math.max(...seen) <= said.hi, `${id}: ${said.lo}~${said.hi}, came ${Math.min(...seen)}~${Math.max(...seen)}`);
    assert.ok(Math.min(...seen) <= said.lo + 1 && Math.max(...seen) >= said.hi - 1, `${id}: the range is not wider than what comes`);
    assert.ok(said.hi - said.lo <= 2 * T.OPP_FORM + 1, 'up to 5 to each side (the owner\'s "조금씩 달라지게")');
  }
});

test('the measured curves (추천 오버롤) are what typical teams get; the odds on the cards are those of the very team, in every kind of match', () => {
  let sd = 20261222;
  const rnd = () => { sd = (sd + 0x6d2b79f5) >>> 0; let t = sd; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const db = D.buildDB();
  const byPos = {};
  for (const c of db.cards.slice().sort((a, b) => b.ovr - a.ovr)) (byPos[c.pos] ||= []).push(c.id);
  /** A drafted-like team whose 경기력 is `want`: stars are put on its cards one by one until it gets there. */
  const teamAt = (want) => {
    for (let k = 0; k < 60; k++) {
      const fid = D.FORMATION_IDS[Math.floor(rnd() * 4)];
      // a strong team is made of the better cards of each position, as a 베스트 VII is
      const ids = D.FORMATIONS[fid].slots.map((sl) => byPos[sl.pos][Math.floor(rnd() * byPos[sl.pos].length * (want >= 95 ? 0.4 : 1))]);
      const save = L.newSave();
      const left = [];
      for (const id of new Set(ids)) { L.addCopy(save, id); for (let n = 0; n < 5; n++) left.push(id); }
      let p = G.teamPower(save, fid, ids).power;
      while (p < want && left.length) { const id = left.splice(Math.floor(rnd() * left.length), 1)[0]; save.enh[id] = (save.enh[id] || 0) + 1; p = G.teamPower(save, fid, ids).power; }
      if (p === want) return { save, fid, ids };
    }
    return null;
  };
  const N = 1400;
  for (const [id, power] of [['s1', 80], ['s4', 85], ['s4', 98], ['s6', 95], ['s6', 101], ['s7', 100], ['s7', 105], ['x1', 104], ['x3', 105]]) {
    const def = [...T.STADIUMS, ...T.SPECIALS].find((d) => d.id === id);
    let w = 0, l = 0, n = 0;
    for (let i = 0; i < N; i++) {
      const t = teamAt(power);
      if (!t) continue;
      n += 1;
      const r = G.trialMatch(def, t.fid, t.ids, Math.floor(rnd() * 4294967296), t.save).result;
      if (r === 'W') w += 1; else if (r === 'L') l += 1;
    }
    assert.ok(n > N * 0.9, `${id} at ${power}: ${n} teams`);
    const o = G.winOdds(def, power), tol = 4 + 100 / Math.sqrt(n);
    assert.ok(Math.abs((100 * w) / n - o.win) <= tol, `${id} at ${power}: ${((100 * w) / n).toFixed(1)}% won, the card says ${o.win}%`);
    assert.ok(Math.abs((100 * l) / n - o.loss) <= tol, `${id} at ${power}: ${((100 * l) / n).toFixed(1)}% lost, the card says ${o.loss}%`);
  }
  // one team at a time: what its card shows (teamOdds) against 2,000 matches of that team
  const M = 2000;
  for (const [id, power] of [['s2', 82], ['s3', 80], ['s4', 90], ['s5', 88], ['s6', 104], ['s7', 104], ['s8', 107], ['s9', 107], ['x1', 104], ['x2', 103], ['x3', 106], ['x4', 107]]) {
    const def = [...T.STADIUMS, ...T.SPECIALS].find((d) => d.id === id), t = teamAt(power);
    const o = G.teamOdds(t.save, def, { formation: t.fid, ids: t.ids });
    let w = 0, l = 0;
    for (let i = 0; i < M; i++) { const r = G.trialMatch(def, t.fid, t.ids, Math.floor(rnd() * 4294967296), t.save).result; if (r === 'W') w += 1; else if (r === 'L') l += 1; }
    assert.equal(o.win + o.draw + o.loss, 100);
    if (def.twist === 'nodraw') assert.equal(o.draw, 0);
    assert.ok(Math.abs((100 * w) / M - o.win) <= 4 && Math.abs((100 * l) / M - o.loss) <= 4, `${id} at ${power}: ${(100 * w) / M} / ${(100 * l) / M}, the card says ${o.win} / ${o.loss}`);
  }
  // and a tournament: the whole way to the cup, also on a further run of the day
  for (const up of [0, 3]) {
    const t = teamAt(98), cup = { ...T.CUPS[2], up }, said = G.teamCupOdds(t.save, cup, { formation: t.fid, ids: t.ids });
    let won = 0;
    for (let i = 0; i < 1500; i++) {
      if (G.cupOppFor(cup, 98).every((opp) => G.trialMatch({ opp }, t.fid, t.ids, Math.floor(rnd() * 4294967296), t.save, true).result === 'W')) won += 1;
    }
    assert.ok(Math.abs((100 * won) / 1500 - said) <= 5, `${cup.id} +${up}: ${((100 * won) / 1500).toFixed(1)}% champions, the card says ${said}%`);
  }
});

test('amounts ten times the first tables: fees, prizes, 트로피 ("각각, 10배로"); the league lines of 2026-12-22', () => {
  assert.equal(T.AMOUNT_SCALE, 10);
  assert.deepEqual(T.LEAGUES.map((l) => l.min), [0, 10000, 1000000, 30000000, 170000000]);
  assert.deepEqual([...T.LINES_1221], [0, 10000, 100000, 600000, 2500000]);
  assert.ok(T.LEAGUES.every((l, i) => l.min >= T.LINES_1221[i]), 'no line went down');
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
  assert.ok(L.START_COINS >= T.STADIUMS[0].fee, 'the starting coins pay the first fee');
  const list = G.stadiumList(L.newSave());
  assert.equal(list[0].open, true);
  assert.equal(list[2].open, false);
});

test('the numbers on the 경기장 screen are the ones the game uses: odds of 100 in all, 트로피 a round adds, what a loss takes', () => {
  for (const d of [...T.STADIUMS, ...T.SPECIALS]) {
    for (let p = 70; p <= 124; p++) {
      const o = G.winOdds(d, p);
      assert.equal(o.win + o.draw + o.loss, 100, `${d.id} at 경기력 ${p}: ${JSON.stringify(o)}`);
    }
  }
  assert.deepEqual(G.cupOffers('t1').map((o) => o.gain), [500, 250, 750], '새내기 컵 (its rows read 500 / 750 / 1,500 before)');
  for (const c of T.CUPS) for (const half of [false, true]) {
    const rows = G.cupOffers(c.id, 0, half);
    assert.ok(rows.every((o) => o.gain > 0), c.id);
    assert.equal(rows.reduce((n, o) => n + o.gain, 0), rows[2].mile, `${c.id}: the three rounds add up to the last milestone`);
  }
  // 주전 리그 (from 10,000 트로피, the line at 8,000): one loss at 체육관 옆 풋살장 takes 10,000
  const s = L.newSave();
  s.coins = 1e6;
  Object.assign(s.league, { lv: 2, peak: 2, shield: 0, tr: 17999 });
  assert.equal(G.leagueInfo(s).relegAt, 8000);
  assert.deepEqual(G.lossAt(s, 's3'), { trophies: 10000, down: T.LEAGUES[0] });
  s.league.tr = 18000;
  assert.deepEqual(G.lossAt(s, 's3'), { trophies: 10000, down: null }, 'exactly on the line stays');
  s.league.tr = 17999; s.league.shield = 1;
  assert.deepEqual(G.lossAt(s, 's3'), { trophies: 10000, down: null }, 'protected after a promotion');
  // the free entry: no coins to lose, the 트로피 of the fee all the same
  const poor = L.newSave();
  poor.coins = 10; poor.league.tr = 3000;
  assert.equal(G.stadiumList(poor)[0].free, true);
  assert.deepEqual(G.lossAt(poor, 's1'), { trophies: 250, down: null });
  poor.league.tr = 0;
  assert.deepEqual(G.lossAt(poor, 's1'), { trophies: 0, down: null });
});

test('강화: the first two stars cost what they did, from ★3 on by what a star is worth; copies and chances are unchanged', () => {
  const db = D.buildDB();
  const cost = (tier) => { const c = db.cards.find((x) => x.tier === tier); return [0, 1, 2, 3, 4].map((n) => L.enhCoins(c.id, n)); };
  assert.deepEqual(cost('leg'), [2000, 4000, 200000, 1000000, 2500000]);
  assert.deepEqual(cost('star'), [2000, 4000, 160000, 800000, 2000000]);
  assert.deepEqual(cost('ace'), [2000, 4000, 120000, 600000, 1500000]);
  assert.deepEqual(cost('reg'), [2000, 4000, 80000, 400000, 1000000]);
  assert.deepEqual(cost('rook'), [2000, 4000, 40000, 200000, 500000]);
  for (const t of ['rook', 'reg', 'ace', 'star', 'leg']) cost(t).forEach((n, i) => assert.ok(n >= L.ENH_COINS[i], 'nothing got cheaper'));
  assert.deepEqual([[...L.ENH_COPIES], [...L.ENH_RATE], L.ENH_OVR_BY_TIER.leg], [[1, 2, 3, 4, 5], [1, 0.8, 0.6, 0.4, 0.2], 5]);
  // the attempt takes exactly what the card says
  const s = L.newSave();
  const id = db.cards.find((x) => x.tier === 'leg').id;
  for (let i = 0; i < 9; i++) L.addCopy(s, id);
  s.enh[id] = 2; s.coins = 210000;
  assert.deepEqual(L.enhanceInfo(s, id).next, { copies: 3, coins: 200000 });
  assert.equal(L.enhance(s, id, () => 0).ok, true);
  assert.deepEqual([s.coins, L.enhLevel(s, id), L.enhanceInfo(s, id).reason], [10000, 3, '코인이 부족해요']);
  assert.equal(L.tradeReceiveInfo(s, { card: id, coins: 0 }).next.coins, 1000000, 'the 거래소 tells the same price');
});

test('토너먼트: the first run of a day as listed, every further one at the same cup meets stronger opponents; the next day starts again', () => {
  const day1 = new Date(2027, 0, 5, 20), day2 = new Date(2027, 0, 6, 8);
  const s = L.newSave();
  s.bestXI = { formation: '321', slots: ['KL04-1', 'SY02-0', 'KH01-1', 'SY02-1', 'SY03-1', 'SYB-1', 'KH01-2'], at: 1, auto: true };
  for (const id of s.bestXI.slots) { L.addCopy(s, id); s.enh[id] = 2; }
  s.coins = 1e8; s.league.lv = 4; s.league.peak = 4; s.league.tr = 60000000;
  const row = (id, now) => G.cupList(s, now).find((c) => c.id === id);
  const power = G.bestXITeam(s).power;
  const odds = [], recs = [];
  let seed = 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let k = 0; k < 4; k++) {
    const c = row('t3', day1);
    assert.deepEqual([c.today, c.up], [k, 3 * k]);
    odds.push(G.cupOdds(c, power)); recs.push(G.cupRec(c));
    assert.equal(G.startCup(s, G.BESTXI_AT, 't3', rnd, day1).ok, true, 'never refused');
    assert.equal(s.league.run.up || 0, 3 * k);
    const back = L.migrate(clone(s));
    assert.deepEqual([back.league.run, back.league.cd], [s.league.run, s.league.cd], 'kept through a reload');
    // the run keeps its opponents past midnight
    assert.deepEqual(G.cupOppFor(G.cupRun(s).def, 0), T.CUPS[2].opp.map((o) => o + 3 * k));
    for (;;) { let r = G.playCupRound(s, rnd, day1); if (r.shootout) r = G.autoShootout(s, rnd, day1); assert.equal(r.ok, true); if (r.done) break; }
  }
  assert.ok(odds.every((o, i) => i === 0 || o < odds[i - 1]), `the chance falls: ${odds}`);
  assert.deepEqual(recs, [97, 100, 103, 106]);
  for (const p of [90, 107, 117]) assert.deepEqual(G.cupOppFor({ ...T.CUPS[3], up: 6 }, p), G.cupOppFor(T.CUPS[3], p).map((o) => o + 6), 'as much stronger as the card says, for every team');
  assert.equal(row('t2', day1).up, 0, 'each cup counts by itself');
  assert.deepEqual([row('t3', day2).up, row('t3', day2).today], [0, 0]);
});

test('"단 기존 플레이어의 트로피는 그대로 유지", then the longer way of 2026-12-22: a save keeps its league and its way in it', () => {
  // a save as the game of 2026-12-21 wrote it (rb 10): every league, its line, its middle, its last 트로피, the 80 % buffer
  const at = (tr, lv, o = {}) => { const s = L.newSave(); Object.assign(s.league, { tr, lv, peak: lv }, o); delete s.league.ln; return L.migrate(clone(s)).league; };
  const O = T.LINES_1221, N = T.LEAGUES.map((l) => l.min);
  for (let lv = 1; lv <= 5; lv++) {
    const i = lv - 1, top = lv < 5 ? O[i + 1] - 1 : 50000000;
    for (const tr of [Math.ceil(O[i] * 0.8), O[i], O[i] + 1, Math.floor((O[i] + top) / 2), top]) {
      const g = at(tr, lv);
      assert.deepEqual([g.lv, g.peak, g.rb, g.ln], [lv, lv, 10, T.RANK_BASIS], `league ${lv} with ${tr}`);
      assert.ok(g.tr >= tr, 'the number never falls');
      if (lv < 5) assert.ok(g.tr < N[i + 1], 'not over the next line');
      if (lv > 1) assert.ok(g.tr >= N[i] * T.RELEGATION_SHARE, 'not under the relegation line');
      const way = (x, L0, L1) => (x - L0) / (L1 - L0);
      if (lv < 5 && tr >= O[i]) assert.ok(Math.abs(way(tr, O[i], O[i + 1]) - way(g.tr, N[i], N[i + 1])) < 1e-3, `league ${lv}: the same share of the way (${tr} -> ${g.tr})`);
      if (lv === 5 && tr >= O[4]) assert.equal(g.tr - N[4], tr - O[4], 'what stood above the 레전드 line is the same number');
    }
  }
  // more 트로피 before is more 트로피 after
  let last = -1;
  for (const tr of [0, 9999, 10000, 99999, 100000, 350000, 599999, 600000, 1550000, 2499999, 2500000, 9000000, 60000000]) { let lv = 1; O.forEach((m, i) => { if (tr >= m) lv = i + 1; }); const g = at(tr, lv); assert.ok(g.tr > last, String(tr)); last = g.tr; }
  // a protected player under the line stays protected, in the league
  const kept = at(100, 2, { shield: 2 });
  assert.deepEqual([kept.lv, kept.shield, kept.tr], [2, 2, 100]);
  assert.deepEqual([at(100, 3, { shield: 1 }).lv, at(100, 3, { shield: 1 }).tr], [3, 1000]);
  // older saves (no mark): first the league their 트로피 reached by the lines of 2026-12-21 ("트로피 60만이면 레전드 리그는 아닌데")
  const old = (tr, lv, shield = 0) => { const s = L.newSave(); Object.assign(s.league, { tr, lv, peak: lv, shield }); delete s.league.rb; delete s.league.ln; return L.migrate(clone(s)).league; };
  assert.deepEqual([old(600000, 5).lv, old(599999, 5).lv, old(2500000, 5).lv, old(0, 5).lv, old(9999, 2).lv, old(10000, 2).lv], [4, 3, 5, 1, 1, 2]);
  assert.deepEqual([old(300000, 5).peak, old(600000, 5, 3).shield, old(50000, 1).lv], [5, 0, 1], 'the peak stays; no protection on a league taken down; nobody is moved up');
  // once: today's own saves are left alone, and so is one an older build kept without the mark
  const s = L.newSave(); Object.assign(s.league, { tr: 87654321, lv: 4, peak: 4 });
  const m = L.migrate(clone(s));
  assert.equal(m.league.tr, 87654321);
  assert.deepEqual(L.migrate(clone(m)).league, m.league, 'idempotent');
  assert.deepEqual([at(87654321, 4).tr, at(5000000, 3).tr, at(170000000, 5).tr, at(230000000, 5).tr], [87654321, 5000000, 170000000, 230000000]);
  assert.deepEqual([L.newSave().league.rb, L.newSave().league.ln], [10, 22]);
});

test('a save of 2026-12-21 with teams, a tournament, a shootout and packs waiting comes over whole; the shootout ends as it stood', () => {
  const now = new Date(2026, 11, 23, 12);
  const s = L.newSave();
  const KH01 = ['KH01-0', 'KH01-1', 'KH01-4', 'KH01-3', 'KH01-5', 'KH01-6', 'KH01-2'];
  for (let k = 0; k < 3; k++) { L.startDraft(s, '321', new Date(2026, 11, 22, 10 + k)); s.current.slots = KH01.slice(); assert.ok(L.finishDraft(s, new Date(2026, 11, 22, 10 + k, 5))); L.clearResult(s); }
  s.enh['KH01-0'] = 5; s.enh['KH01-1'] = 3; s.titles = ['정점의 감독']; s.ach.claimed = ['first', 'lgLeg', 'bx119'];
  s.coins = 7654321;
  delete s.league.ln;
  Object.assign(s.league, { tr: 3000000, lv: 5, peak: 5, used: [s.history[1].at, s.history[2].at], cups: { t4: 3 }, bxd: { d: '2026-12-23', n: 15 } });
  s.league.packs = [{ g: 5, at: now.getTime() - 60000, open: now.getTime() + 3540000 }];
  s.league.run = { cup: 't4', at: s.history[1].at, n: 3, formation: '321', ids: KH01.slice(), won: 1, seed: 99 };
  s.league.pk = { k: 'c', id: 't4', at: s.history[1].at, formation: '321', ids: KH01.slice(), seed: 424242, opp: 'KHB', gf: 2, ga: 2, fee: 0, my: [1, 0], op: [0, 1] };
  const m = L.migrate(clone(s));
  for (const k of ['coins', 'copies', 'owned', 'enh', 'titles', 'ach', 'history', 'inv', 'bestXI']) assert.deepEqual(m[k], s[k], k);
  for (const k of ['lv', 'peak', 'used', 'cups', 'packs', 'run', 'pk', 'stat', 'bxd']) assert.deepEqual(m.league[k], s.league[k], `league.${k}`);
  assert.equal(m.league.tr, 170500000);
  assert.deepEqual([G.openTeamCount(m), G.cupRun(m).round, G.shootout(m).score, G.bestXIDay(m, now).left], [1, 2, [1, 1], 0]);
  assert.equal(G.playStadium(m, m.history[0].at, 's9', Math.random, now).reason, '승부차기를 먼저 끝내 주세요');
  const tr = m.league.tr;
  let seed = 5;
  const done = G.autoShootout(m, () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }, now);
  assert.equal(done.ok, true);
  assert.deepEqual([m.league.pk, m.league.lv], [null, 5]);
  // one that kicks off now is rebuilt after a reload as it was: the same opponent on the same day, the same goals
  const w = L.migrate(clone(s)); w.league.pk = null; w.coins = 1e8;
  let p = null;
  for (let k = 1; k < 400 && !p; k++) { const c = clone(w); const x = G.playCupRound(c, () => ((k * 0.6180339887) % 1), now); if (x.shootout) p = [c, x]; }
  assert.ok(p, 'a level round');
  const kept = L.migrate(clone(p[0]));
  assert.deepEqual(kept.league.pk, p[0].league.pk);
  assert.equal(kept.league.pk.fm, 1);
  assert.deepEqual(clone(G.pendingMatch(kept)), clone(p[1]));
  assert.ok(p[1].match.scorers.length === p[1].match.gf + p[1].match.ga, 'with its scorers');
  assert.equal(m.league.tr, tr + done.trophies);
  // a gift of 트로피 promised in the amounts of that day is worth what it was then
  const g = L.newSave(); Object.assign(g.league, { tr: 100000, lv: 3, peak: 3 }); delete g.league.ln;
  const h = L.migrate(clone(g));
  const got = L.takeGifts(h, 'AAAAAA', [{ id: 'g1', code: 'AAAAAA', trophies: 500000 }]);
  assert.equal(got[0].trophies, h.league.tr - 1000000);
  G.promoteNow(h);
  assert.deepEqual([h.league.lv, h.league.tr], [4, 30000000], '100,000 + 500,000 was the 스타 line');
});

test('a tab that still runs an older build cannot lift a league, lose a rank or give a 별 도감 goal twice', () => {
  // what an older build does with the newest save: it drops the keys it does not know, and its next win promotes by its lines
  const older = (save, win = 0) => {
    const s = clone(save), g = s.league, A = T.LINES_1221;
    for (const k of ['ln', 'sn', 'cd']) delete g[k];
    s.ach.claimed = s.ach.claimed.filter((id) => !/^st\d|^stAll/.test(id)); s.titles = s.titles.filter((t) => t !== '별 도감 박사');
    if (win) { g.tr += win; while (g.lv < 5 && g.tr >= A[g.lv]) { g.lv += 1; g.shield = 3; } g.peak = Math.max(g.peak, g.lv); }
    return s;
  };
  const at = (tr, lv, peak = lv) => { const s = L.newSave(); Object.assign(s.league, { tr, lv, peak }); return L.migrate(clone(s)); };
  // at the lines, under them (the 80 % buffer, 승격 보호), one win under the next, with a higher league behind it
  for (const [tr, lv, peak] of [[0, 2], [50000, 2], [505000, 2], [999000, 2], [400000, 3], [1000000, 3], [15500000, 3], [24500000, 3], [24500000, 4], [24500000, 3, 4], [30000000, 4], [115000000, 4], [152000000, 5], [170000000, 5], [230000000, 5]]) {
    const s = at(tr, lv, peak || lv), back = L.migrate(older(s)).league, won = L.migrate(older(s, 5000)).league;
    assert.deepEqual([back.lv, back.tr, back.peak, back.ln], [lv, tr, peak || lv, 22], `league ${lv} with ${tr}: only opened there`);
    const up = tr === 999000 ? 3 : lv;   // the win that reaches a line of today counts
    assert.deepEqual([won.lv, won.tr, won.peak], [up, tr + 5000, Math.max(peak || lv, up)], `league ${lv} with ${tr}: one win there`);
    assert.deepEqual(L.migrate(clone(L.migrate(older(s, 5000)))), L.migrate(older(s, 5000)), 'and then it stays');
  }
  // the goals of the 별 도감 and their 칭호 stay claimed
  const s = at(300000000, 5);
  for (const c of D.buildDB().cards) { L.addCopy(s, c.id); s.enh[c.id] = 5; }
  for (const id of ['st100', 'st300', 'stAll']) assert.equal(L.claimAchievement(s, id).ok, true);
  const back = L.migrate(older(s, 5000));
  assert.deepEqual(['st100', 'st200', 'st300', 'st360', 'stAll'].map((id) => L.claimAchievement(back, id).ok), [false, true, false, true, false]);
  assert.ok(L.titlesOf(back).includes('별 도감 박사'));
  // the note is no 공지: a new player's save has none, and it never grows
  assert.deepEqual(L.newSave().social.noticeSeen, []);
  assert.equal(back.social.noticeSeen.length, 1);
  L.markNoticesSeen(back, ['n-1']);
  assert.deepEqual([L.isNoticeSeen(back, 'n-1'), L.migrate(clone(back)).social.noticeSeen.filter((x) => /^ln22/.test(x)).length], [true, 1]);
  // a save of 2026-12-21 has no note: it is moved, whatever it holds
  const old = L.newSave(); Object.assign(old.league, { tr: 1550000, lv: 4, peak: 4 }); delete old.league.ln;
  assert.equal(L.migrate(clone(old)).league.tr, 100000000);
});

test('트로피 as the owner wants them shown: "1억 8,400만"', () => {
  const as = { 0: '0', 7: '7', 9999: '9,999', 10000: '1만', 23000: '2만 3,000', 640000: '64만', 998500: '99만 8,500', 1000000: '100만', 1250000: '125만', 18400000: '1,840만', 18405500: '1,840만', 99999999: '9,999만', 100000000: '1억', 100003000: '1억', 184000000: '1억 8,400만', 184123456: '1억 8,412만', 1000000000: '10억', 123456789012: '1,234억 5,678만' };
  for (const [n, text] of Object.entries(as)) assert.equal(T.trophyText(Number(n)), text, n);
  assert.deepEqual([500000, -250000, 0, 500].map(T.trophyChange), ['+50만', '−25만', '0', '+500']);
  for (const bad of [null, undefined, NaN, 'x', -5]) assert.equal(T.trophyText(bad), '0');
  assert.deepEqual(T.LEAGUES.map((l) => T.trophyText(l.min)), ['0', '1만', '100만', '3,000만', '1억 7,000만']);
  // the text that is shared after a match says them the same way
  const [s] = strongSaves(1, 8), after = { ...G.leagueInfo(s), name: '스타 리그', trophies: 115250000 };
  s.coins = 1e6;
  const r = { ...G.playStadium(s, G.BESTXI_AT, 's1', () => 0.4, new Date(2027, 0, 5)), result: 'W', coins: 250000, trophies: 500000, after };
  assert.match(G.matchShareText(r), /코인 \+250,000 · 트로피 \+50만 · 스타 리그 1억 1,525만/);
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
  // a device whose date is moved to and fro: every date has its fifteen once, and nobody is locked out on another one
  const day3 = new Date(2026, 11, 30, 9);
  let more = 0;
  for (let k = 0; k < 6; k++) for (const now of [day1, day2]) for (let i = 0; i < 20; i++) if (G.playStadium(back, G.BESTXI_AT, first, Math.random, now).ok) more += 1;
  assert.equal(more, 14, 'what was left of the second day');
  assert.deepEqual([day1, day2, day3].map((d) => G.bestXIDay(L.migrate(JSON.parse(JSON.stringify(back))), d).left), [0, 0, 15]);
  for (let k = 0; k < 60; k++) assert.equal(G.playStadium(back, G.BESTXI_AT, first, Math.random, new Date(2027, 0, 1 + k, 12)).ok, true);
  assert.equal(Object.keys(back.league.bxd.h).length, T.DAYS_KEPT, 'the book stays short');
  assert.deepEqual(L.migrate(JSON.parse(JSON.stringify(back))).league.bxd, back.league.bxd);
  // the runs at a tournament are counted by the date in the same way
  const c = L.migrate(JSON.parse(JSON.stringify(s)));
  Object.assign(c.league, { lv: 3, peak: 3, tr: 2000000 });
  const run = (now) => { assert.equal(G.startCup(c, G.BESTXI_AT, 't1', Math.random, now).ok, true); for (;;) { let r = G.playCupRound(c, Math.random, now); if (r.shootout) r = G.autoShootout(c, Math.random, now); if (r.done) return; } };
  run(day1); run(day1); run(day2);
  assert.deepEqual([G.cupDay(c, 't1', day1).up, G.cupDay(c, 't1', day2).up, G.cupDay(c, 't1', day3).up], [6, 3, 0]);
  assert.deepEqual(L.migrate(JSON.parse(JSON.stringify(c))).league.cd, c.league.cd);
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`league-balance.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
