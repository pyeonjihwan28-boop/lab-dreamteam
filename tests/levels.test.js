// node tests/levels.test.js - 난이도 (2026-12-27, the owner's "쉬움, 보통, 어려움 있게 … 각 경기장별로 다 있게", "경기장 1 보통은 경기장 2랑 난이도 같게
// 그리고 어려움은 경기장 3"): 쉬움 is the ground as it was, to the last digit; 보통 the next one, 어려움 the one after; the step stays for strong teams.
process.env.TZ = 'Asia/Seoul';

import assert from 'node:assert/strict';
import * as D from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import * as T from '../game/league-data.js';
import { createMatch, step } from '../game/live-sim.js';
import { mindOf } from '../game/live-eyes.js';
import { LEVELS, MATES, MINDS } from '../game/live-tactics.js';

const tests = [], test = (name, fn) => tests.push([name, fn]);
const NOW = new Date(2026, 11, 27, 10), clone = (x) => JSON.parse(JSON.stringify(x)), rng = (n) => D.mulberry32(n);
const digest = (x) => D.hashStr(JSON.stringify(x)).toString(16);
const st = (id) => T.STADIUMS.find((d) => d.id === id);

/** A save in league `lv` with a 베스트 VII of cards with `stars` stars. */
function ready(lv = 5, stars = 2) {
  const s = L.newSave(NOW), cards = D.buildDB().cards.slice().sort((a, b) => b.ovr - a.ovr).slice(20, 90);
  for (const c of cards) { L.addCopy(s, c.id); if (stars) s.enh[c.id] = stars; }
  s.bestXI = { formation: '321', slots: L.autoBestXISlots(s, '321'), at: 1, auto: true };
  s.coins = 1e8; s.league.lv = lv; s.league.peak = lv; s.league.tr = T.LEAGUES[lv - 1].min + 100000;
  return s;
}
const TEAMS = [ready(5, 0), ready(5, 2), ready(5, 5)];
const xiOf = (s) => ({ formation: s.bestXI.formation, ids: s.bestXI.slots });

test('쉬움 plays as before 2026-12-27: the same opponents, goals, coins and 트로피 for the same dice', () => {
  const book = (x) => ({ ...x.league, bxd: undefined }), noTk = (p) => p && { ...p, tickets: undefined };   // (the count of a day is gone, a pack may have a ticket on top)
  const out = [], sp = G.currentSpecial(NOW).def.id;
  for (const [k, base] of TEAMS.entries()) for (const id of [...T.STADIUMS.map((d) => d.id), sp]) for (let n = 0; n < 6; n++) {
    const s = clone(base);
    let r = G.playStadium(s, G.BESTXI_AT, id, rng(1000 * k + n), NOW);
    if (!r.ok) { out.push([id, r.reason]); continue; }
    if (r.shootout) r = G.autoShootout(s, rng(n), NOW);
    out.push([id, r.opp.squad, r.opp.power, r.match, r.result, r.coins, r.trophies, s.coins, book(s)]);
  }
  for (const c of T.CUPS) { const s = clone(TEAMS[1]); s.league.lv = 5; G.startCup(s, G.BESTXI_AT, c.id, rng(5), NOW); for (let n = 0; G.cupRun(s); n++) { let r = G.playCupRound(s, rng(n), NOW); if (r.shootout) r = G.autoShootout(s, rng(n), NOW); out.push([c.id, r.opp.power, r.match, noTk(r.prize), r.trophies]); } out.push(book(s)); }
  for (const s of TEAMS) out.push([...T.STADIUMS, ...T.SPECIALS].map((d) => [G.teamOdds(s, d, xiOf(s)), G.oppRange(s, d, xiOf(s)), G.recOvr(d)]), T.CUPS.map((d) => [G.teamCupOdds(s, d, xiOf(s)), G.cupRec(d)]));
  assert.ok(out.filter((x) => x[2] !== undefined).length > 150);
  assert.equal(digest(out), '285e3993');   // (made with the version of before, 159c09bb6c80)
});

const PAY = [1, 1.5, 3];   // tickets.js T.prize
test('보통 of a stadium is the next one, 어려움 the one after it; the last three go on above it; specials and tournaments by the same steps', () => {
  for (const [i, d] of T.STADIUMS.entries()) {
    assert.equal(G.atLevel(d, 0), d, '쉬움 is the very same object');
    for (const k of [1, 2]) {
      const n = T.STADIUMS[i + k], at = G.atLevel(d, k);
      assert.deepEqual([at.like.lv, at.like.opp], n ? [n.lv, n.opp] : [5, 112 + 3 * (i + k - 8)], `${d.id} ${k}`);
      assert.deepEqual([at.id, at.name, at.fee, at.lv, at.opp, at.coins, at.trophies], [d.id, d.name, d.fee, d.lv, d.opp, Math.round(d.coins * PAY[k]), Math.round(d.trophies * PAY[k])], 'the ground itself stays, a win there pays more'); assert.equal(at.lose, d.lose);
    }
  }
  // stadium 1: exactly the numbers of 2 and 3, for every team up to where 2 and 3 begin to follow
  for (let p = 60; p <= 85; p++) { assert.deepEqual(G.winOdds(G.atLevel(st('s1'), 1), p), G.winOdds({ ...st('s2'), still: p > 80 }, p)); if (p <= 80) assert.deepEqual(G.winOdds(G.atLevel(st('s1'), 2), p), G.winOdds(st('s3'), p)); }
  assert.deepEqual(T.STADIUMS.map((d) => [0, 1, 2].map((k) => G.recOvr(G.atLevel(d, k)))), [[75, 80, 85], [80, 85, 92], [85, 92, 99], [90, 95, 104], [95, 102, 111], [100, 106, 116], [105, 114, 124], [110, 119, 125], [115, 120, 126]]);
  assert.deepEqual(T.SPECIALS.map((d) => [0, 1, 2].map((k) => G.recOvr(G.atLevel(d, k)))), [[106, 112, 122], [104, 113, 122], [113, 120, 126], [115, 120, 126]]);
  assert.deepEqual(T.CUPS.map((d) => [0, 1, 2].map((k) => G.cupRec(G.atLevel(d, k)))), [[77, 82, 87], [87, 95, 105], [97, 105, 115], [107, 115, 124], [113, 121, 127], [115, 122, 128]]);
  // a weak team meets the very same strength as in the next stadium
  const weak = ready(5, 0);
  for (const i of [0, 1, 2, 3, 4, 5, 6]) for (const k of [1, 2]) {
    const a = G.atLevel(T.STADIUMS[i], k), b = T.STADIUMS[i + k];
    if (G.bestXITeam(weak).power < G.recOvr(T.STADIUMS[i])) assert.deepEqual([G.teamOdds(weak, a, xiOf(weak)), G.oppRange(weak, a, xiOf(weak))], [G.teamOdds(weak, b, xiOf(weak)), G.oppRange(weak, b, xiOf(weak))], `${a.id} ${k}`);
  }
});

test('the step stays felt for a strong team although the opponents follow it, and no level is easier than the one below', () => {
  for (const s of TEAMS) for (const d of [...T.STADIUMS, ...T.SPECIALS]) {
    const w = [0, 1, 2].map((k) => G.teamOdds(s, G.atLevel(d, k), xiOf(s))), o = [0, 1, 2].map((k) => { const r = G.oppRange(s, G.atLevel(d, k), xiOf(s)); return (r.lo + r.hi) / 2; });
    assert.ok(w[0].win >= w[1].win && w[1].win >= w[2].win, `${d.id}: ${w.map((x) => x.win)}`);
    // at least 0.4 of what lies between two stadiums (the shown numbers are rounded)
    const step = d.opp >= 107 ? 3 : 5;
    for (const k of [1, 2]) assert.ok(o[k] - o[k - 1] >= T.LEVEL_KEEP * step - 1.01, `${d.id} ${k}: ${o}`);
  }
  for (const d of T.STADIUMS) for (const p of [90, 105, 117]) for (const k of [1, 2]) assert.ok(G.oppFor(G.atLevel(d, k), p) - G.oppFor(G.atLevel(d, k - 1), p) >= T.LEVEL_KEEP * T.LEVEL_TOP_STEP - 1e-9);
  // the shown numbers of a cup fall with the level too, and today's further runs count on top
  for (const c of T.CUPS) { const w = [0, 1, 2].map((k) => G.teamCupOdds(TEAMS[1], G.atLevel(c, k), xiOf(TEAMS[1]))); assert.ok(w[0] >= w[1] && w[1] >= w[2], `${c.id} ${w}`); assert.ok(G.cupOppFor(G.atLevel({ ...c, up: 3 }, 1), 60)[0] === G.cupOppFor(G.atLevel(c, 1), 60)[0] + 3); }
});

test('the match is the one that was shown: the engine wins as often as the card says, on every level', () => {
  const s = TEAMS[1], t = G.bestXITeam(s);
  for (const id of ['s3', 's6', 's8']) for (const k of [1, 2]) {
    const d = G.atLevel(st(id), k), odds = G.teamOdds(s, d, xiOf(s));
    let w = 0;
    for (let n = 0; n < 1500; n++) if (G.trialMatch(d, t.formation, t.ids, n * 7919, s).result === 'W') w += 1;
    assert.ok(Math.abs(w / 15 - odds.win) <= 5, `${id} ${k}: ${w / 15} of ${odds.win}`);
  }
});

test('the level goes with the match: into the result, the log, a waiting 승부차기, a cup up to its final, a match by hand; an old save and a strange value are 쉬움', () => {
  const s = clone(TEAMS[2]), r = G.playStadium(s, G.BESTXI_AT, 's2', rng(3), NOW, 2);
  assert.deepEqual([r.v, r.def.level, s.league.log[0].v, G.placeName(r.def)], [2, 2, 2, `${st('s2').name} · 어려움`]);
  assert.equal(L.migrate(clone(s)).league.log[0].v, 2);
  assert.ok(!('v' in G.playStadium(s, G.BESTXI_AT, 's2', rng(3), NOW).after) && !('v' in s.league.log[0]), 'nothing is written for 쉬움');
  for (const bad of [3, -1, '1', 1.5, null, NaN, {}]) { const x = clone(TEAMS[0]), y = G.playStadium(x, G.BESTXI_AT, 's1', rng(1), NOW, bad); assert.equal(y.v, 0); }
  const c = clone(TEAMS[1]);
  assert.ok(G.startCup(c, G.BESTXI_AT, 't2', rng(2), NOW, 1).ok);
  assert.deepEqual([c.league.run.v, G.cupRun(c).v, L.migrate(clone(c)).league.run.v], [1, 1, 1]);
  const old = clone(c); delete old.league.run.v;
  assert.equal(G.cupRun(L.migrate(old)).v, 0, 'an older page drops the level: the cup goes on as 쉬움');
  // 승부차기: the waiting match is rebuilt with the same opponent
  let found = 0;
  for (let n = 0; n < 400 && !found; n++) {
    const x = clone(TEAMS[1]), y = G.startCup(x, G.BESTXI_AT, 't3', rng(n), NOW, 2) && G.playCupRound(x, rng(n), NOW);
    if (!y.shootout) continue;
    found = 1;
    const z = L.migrate(clone(x)), p = G.pendingMatch(z);
    assert.deepEqual([p.opp.power, p.def.level, p.match.scorers.length], [y.opp.power, 2, y.match.scorers.length]);
    assert.equal(G.autoShootout(z, rng(1), NOW).v, 2);
  }
  assert.ok(found);
  const h = clone(TEAMS[1]), hm = G.startHandMatch(h, G.BESTXI_AT, 's4', rng(9), NOW, 1);
  assert.deepEqual([hm.def.level, L.migrate(clone(h)).league.lm.v], [1, 1]);
  assert.equal(G.finishHandMatch(h, { gf: 2, ga: 0 }, NOW).v, 1);
});

test('no level between real people: 온라인 대전, 온라인 토너먼트', () => {
  const s = clone(TEAMS[1]), xi = { formation: s.bestXI.formation, ids: s.bestXI.slots, stars: Array(7).fill(0) };
  G.playDuel(s, G.BESTXI_AT, { uid: 'u1', name: '가', xi }, rng(1), NOW);
  assert.ok(!('v' in s.league.log[0]));
  assert.ok(!('v' in L.migrate({ ...clone(s), league: { ...clone(s.league), log: [{ ...s.league.log[0], v: 2 }] } }).league.log[0]));
  assert.equal(L.groundLevel({ settings: { lv: { online: 2, duel: 1 } } }, 'online'), 0);
});

test('the choice is remembered for every place by itself, 쉬움 at the beginning; 연습 begins on 쉬움', () => {
  const s = L.newSave(NOW), was = JSON.stringify(L.migrate(clone(s)).settings);
  for (const d of [...T.STADIUMS, ...T.SPECIALS, ...T.CUPS]) assert.equal(L.groundLevel(s, d.id), 0);
  assert.ok(L.setGroundLevel(s, 's3', 2) && L.setGroundLevel(s, 't1', 1));
  const b = L.migrate(clone(s));
  assert.deepEqual(['s3', 't1', 's4'].map((id) => L.groundLevel(b, id)), [2, 1, 0]);
  for (const [id, v] of [['s3', 3], ['s99', 1], ['s3', '1'], ['__proto__', 1], ['s3', undefined]]) assert.equal(L.setGroundLevel(b, id, v), false);
  assert.ok(L.setGroundLevel(b, 's3', 0) && L.setGroundLevel(b, 't1', 0));
  assert.equal(JSON.stringify(b.settings), was, 'back on 쉬움 everywhere: nothing is left of it');
  for (const bad of [null, 7, [], { s1: 9, x: 1, s2: 'x' }]) assert.ok(!('lv' in L.migrate({ settings: { lv: bad } }).settings));
  assert.equal(L.settingLevel(s), 'easy');
  L.noteHandMatch(s, { by: 1, win: true, gf: 1, ga: 0, rank: 1, level: 'normal' }, NOW);
  assert.equal(L.settingLevel(s), 'normal', 'who has played by hand without a choice stays where he was');
});

test('by hand: 보통 is the computer of before, the team-mates of a hand never change with the level, the levels differ only in how they think', () => {
  const cards = D.buildDB().cards.slice(0, 200), team = (k) => ({ name: 'x', formation: '321', players: D.FORMATIONS['321'].slots.map((s, i) => { const c = cards.filter((x) => x.pos === s.pos)[(i + k) % 3]; return { id: `${k}${i}`, person: c.person, name: c.name, pos: s.pos, ovr: 80 + (i % 3) }; }) });
  const run = (level, hand = true) => { const m = createMatch({ home: team(0), away: team(1), seed: 7, ai: [!hand, true], level }); for (let i = 0; i < 2400; i++) step(m, [hand ? { mx: Math.sin(i / 50), my: Math.cos(i / 70), a: Math.floor(i / 90), b: Math.floor(i / 200) } : {}, {}]); return m; };
  const sum = (m) => digest([m.score, m.ball.x, m.ball.y, m.players.map((p) => [p.x, p.y])]);
  assert.equal(sum(run('normal')), '3f5b1709'); assert.equal(sum(run('normal', false)), '8bf90ef3');
  const m = LEVELS.map((l) => createMatch({ home: team(0), away: team(1), seed: 1, ai: [false, true], level: l.id }));
  assert.deepEqual(m.map((x) => mindOf(x, 0)), [MATES, MATES, MATES]);
  assert.deepEqual(m.map((x) => mindOf(x, 1)), [...MINDS]);
  assert.equal(new Set(m.map((x) => JSON.stringify(x.players.map((p) => [p.ovr, p.spd, p.top])))).size, 1, 'no faster and no better men');
  assert.ok(MINDS[0].err > MINDS[1].err * 3 && MINDS[2].err < MINDS[1].err / 3 && MINDS[0].react > MINDS[1].react && MINDS[2].react < MINDS[1].react);
});

for (const [name, fn] of tests) { fn(); console.log(`ok - ${name}`); }
