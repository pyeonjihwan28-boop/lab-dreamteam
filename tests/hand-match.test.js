// node tests/hand-match.test.js - 직접 하는 경기 (league.js handMatch, live-sim.js edge / bench / from): a stadium or tournament match
// played by hand is settled once with its score, given up it is lost, broken off it may be gone on with once; 자동 경기 as before.
process.env.TZ = 'Asia/Seoul';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import * as T from '../game/league-data.js';
import * as S from '../game/live-sim.js';
import { matchOdds, strength } from '../game/sim.js';
import { lineOf } from '../game/view/reel.js';

const db = D.buildDB(), tests = [], test = (name, fn) => tests.push([name, fn]);
const NOW = new Date(2026, 11, 23, 10), clone = (x) => JSON.parse(JSON.stringify(x)), rng = (n) => D.mulberry32(n);
const TEAM = ['KH01-0', 'KH01-1', 'KH01-4', 'KH01-3', 'KH01-5', 'KH01-6', 'KH01-2'];

/** A save with a finished draft and coins, in league `lv`. */
function ready(lv = 1) {
  const save = L.newSave(NOW), f = D.FORMATIONS['321'], left = TEAM.slice();
  L.startDraft(save, '321', NOW);
  save.current.slots = f.slots.map((s) => { const k = left.findIndex((id) => db.byId[id].pos === s.pos); return k >= 0 ? left.splice(k, 1)[0] : null; }).map((x) => x || left.shift());
  assert.ok(L.finishDraft(save, NOW));
  save.coins = 1e6; save.league.lv = lv; save.league.peak = lv; save.league.tr = 5000;
  return save;
}
const reload = (save) => L.migrate(clone(save), NOW);
const at = (save) => G.finishedTeams(save)[0].at;
const goal = (team, minute = 10) => ({ team, id: 'KH01-0', name: '선수', minute });
const paid = T.STADIUMS.find((s) => s.fee > 0 && s.lv === 1) || T.STADIUMS.find((s) => s.fee > 0);

test('the kick-off pays, uses the team and waits in the save; the played score is settled once', () => {
  const save = ready(paid.lv), coins = save.coins, a = at(save);
  const h = G.startHandMatch(save, a, paid.id, rng(1), NOW);
  assert.ok(h.ok && h.hand, h.reason);
  assert.equal(save.coins, coins - h.def.fee);
  assert.ok(G.finishedTeams(save)[0].used);
  assert.equal(h.team.players.length, 7); assert.equal(h.opp.players.length, 7);
  assert.equal(save.league.stat.p, 0);
  for (const r of [G.playStadium(save, a, 's1', rng(2), NOW), G.startHandMatch(save, a, 's1', rng(2), NOW), G.startCup(save, a, T.CUPS[0].id, rng(2), NOW), G.playDuel(save, a, null, rng(2), NOW), G.liveDuelTeam(save, a)]) assert.equal(r.reason, '진행 중인 경기를 먼저 끝내 주세요');
  const mom = { team: 'DT', id: 'KH01-0', name: '선수' };
  const res = G.finishHandMatch(save, { gf: 2, ga: 1, scorers: [goal('DT'), goal('OP', 20), goal('DT', 80)], mom }, NOW);
  assert.ok(res.ok && res.hand);
  assert.deepEqual([res.result, res.match.gf, res.match.ga, res.match.scorers.length, res.match.mom, res.opp.squad], ['W', 2, 1, 3, mom, h.opp.squad]);
  assert.equal(save.coins, coins - paid.fee + paid.coins);
  assert.equal(save.league.stat.p, 1); assert.equal(save.league.log.length, 1);
  const after = clone(save);
  assert.equal(G.finishHandMatch(save, { gf: 9, ga: 0 }, NOW).ok, false);
  assert.equal(G.forfeitHandMatch(save, NOW).ok, false);
  assert.deepEqual(clone(save), after);
  assert.ok(!('lm' in save.league));
});

test('the same amounts as 자동 경기 for a win, a draw and a loss', () => {
  const seen = {};
  for (let i = 0; i < 400 && Object.keys(seen).length < 3; i++) {
    const def = T.STADIUMS[i % T.STADIUMS.length], a = ready(5), b = clone(a), x = G.playStadium(a, at(a), def.id, rng(i), NOW);
    if (!x.ok || seen[x.result]) continue;
    seen[x.result] = 1;
    G.startHandMatch(b, at(b), def.id, rng(i), NOW);
    const y = G.finishHandMatch(b, { gf: x.match.gf, ga: x.match.ga, scorers: x.match.scorers, mom: x.match.mom }, NOW);
    assert.deepEqual([y.result, y.coins, y.trophies, y.fee], [x.result, x.coins, x.trophies, x.fee]);
    assert.equal(a.coins, b.coins); assert.deepEqual(a.league.stat, b.league.stat);
  }
  assert.deepEqual(Object.keys(seen).sort(), ['D', 'L', 'W']);
});

test('given up it is a 0:3 defeat', () => {
  const save = ready(paid.lv), coins = save.coins;
  G.startHandMatch(save, at(save), paid.id, rng(3), NOW);
  G.handPlace(save, { clock: 100, goals: [{ side: 0, slot: 0, minute: 5 }] });
  const res = G.forfeitHandMatch(save, NOW);
  assert.deepEqual([res.result, res.match.gf, res.match.ga, res.forfeit], ['L', 0, 3, 'loss']);
  assert.equal(save.coins, coins - paid.fee);
});

test('a reload: once more with the goals and the clock as they were, then a defeat', () => {
  let save = ready(paid.lv);
  const h0 = G.startHandMatch(save, at(save), paid.id, rng(4), NOW), goals = [{ side: 1, slot: 2, minute: 12 }, { side: 0, slot: -3, minute: 40 }];
  G.handPlace(save, { clock: 71.6, goals });
  G.handPlace(save, { clock: 3, goals: [] });   // never back
  save = reload(save);
  const h = G.handMatch(save);
  assert.deepEqual([h.left, h.broken, h.place.clock, h.place.goals], [1, false, 71, goals]);
  assert.deepEqual([h.opp.squad, h.opp.players, h.edge], [h0.opp.squad, h0.opp.players, h0.edge]);
  assert.ok(G.resumeHandMatch(save).ok);
  save = reload(save);
  assert.equal(G.handMatch(save).left, 0);
  assert.equal(G.resumeHandMatch(save).ok, false);
  assert.equal(G.forfeitHandMatch(save, NOW).result, 'L');
  assert.equal(G.handMatch(save), null);
});

test('a break in the 승부차기 can not be gone on with', () => {
  const save = ready(1);
  assert.ok(G.startCup(save, at(save), T.CUPS.find((c) => c.lv <= 1).id, rng(5), NOW).ok);
  assert.ok(G.startHandMatch(save, null, null, rng(5), NOW).ok);
  G.handPlace(save, { clock: 200, et: true, pens: true, goals: [] });
  assert.equal(G.resumeHandMatch(reload(save)).ok, false);
});

test('a tournament by hand: the three rounds, a winner every time, the prizes of 자동 경기', () => {
  const save = ready(1), cup = T.CUPS.find((c) => c.lv <= 1);
  assert.ok(G.startCup(save, at(save), cup.id, rng(6), NOW).ok);
  for (let k = 0; k < 3; k++) {
    const h = G.startHandMatch(save, null, null, rng(60 + k), NOW);
    assert.deepEqual([h.kind, h.ko, h.round, h.last], ['c', true, k + 1, k === 2]);
    assert.equal(G.playCupRound(save, rng(1), NOW).ok, false);
    const r = G.finishHandMatch(save, k === 1 ? { gf: 1, ga: 1, pk: [4, 3], scorers: [goal('DT'), goal('OP')] } : { gf: 1, ga: 0, pk: null, scorers: [goal('DT')] }, NOW);
    assert.ok(r.won && r.prize); assert.deepEqual(r.match.pk, k === 1 ? [4, 3] : null);
  }
  assert.equal(G.cupRun(save), null); assert.equal(save.league.stat.cw, 1);
  const lost = ready(1);
  G.startCup(lost, at(lost), cup.id, rng(6), NOW); G.startHandMatch(lost, null, null, rng(7), NOW);
  const r = G.finishHandMatch(lost, { gf: 1, ga: 1, pk: [2, 3], scorers: [] }, NOW);
  assert.equal(r.won, false); assert.equal(G.cupRun(lost), null);
});

test('the twists: five play in 5 대 5, 케미 2배 counts, 무승부 없음 has a winner', () => {
  for (const def of T.SPECIALS) {
    const save = ready(5), day = [...Array(40).keys()].map((d) => new Date(2026, 11, 1 + d, 10)).find((d) => G.currentSpecial(d).def.id === def.id);
    L.migrate(save, day);
    if (G.lockText(save, def)) save.league.lv = 5;
    const h = G.startHandMatch(save, at(save), def.id, rng(8), day);
    if (!h.ok) { assert.match(h.reason, /평점|베스트/); continue; }
    assert.equal(h.ko, def.twist === 'nodraw');
    const on = (l) => l.filter((p) => !p.bench);
    assert.equal(on(h.team.players).length, def.twist === 'five' ? 5 : 7); assert.equal(on(h.opp.players).length, def.twist === 'five' ? 5 : 7);
    assert.ok(on(h.opp.players).some((p) => p.pos === 'GK'));
    if (def.twist === 'chem2') assert.equal(h.team.power, G.teamPower(save, h.team.formation, h.team.ids, 'chem2').power);
    assert.equal(G.finishHandMatch(save, { gf: 1, ga: 1, scorers: [] }, day).result, def.twist === 'nodraw' ? 'L' : 'D');
  }
});

test('the engine: a match with a bench, a head start and an edge runs to its end', () => {
  for (const [i, bench] of [[[], []], [[1, 4], [2, 5]]].entries()) {
    const f = D.FORMATIONS['231'], side = (o) => ({ name: 't', ...lineOf(f.slots.map((s, k) => ({ id: `p${k}`, name: `p${k}`, pos: s.pos, ovr: o })), '231') });
    const st = S.createMatch({ home: side(85), away: side(85), seed: 5 + i, ai: [true, true], seconds: 40, extra: 5, decide: true, edge: [2.5, -4], bench, from: { clock: 20, goals: [{ side: 1, slot: 0, minute: 9 }] } });
    assert.deepEqual([st.score, st.players[0].ovr, st.players[7].ovr], [[0, 1], 87.5, 81]);
    let touched = false;
    for (let n = 0; n < 60 * 200 && st.phase !== 'over'; n++) {
      S.step(st, []);
      for (const [s, l] of bench.entries()) for (const k of l) { const b = st.ball; if ([b.owner, b.to].includes(s * 7 + k) || st.ctl[s] === s * 7 + k) touched = true; }
    }
    assert.equal(st.phase, 'over'); assert.equal(touched, false); assert.ok(st.win >= 0); assert.ok(st.goals.length >= 1);
    for (const [s, l] of bench.entries()) for (const k of l) assert.ok(st.players[s * 7 + k].y < 0);
  }
});

test('how strong the computer plays: the better my chance, the further below mine its team plays', () => {
  const team = (o) => ({ players: D.FORMATIONS['321'].slots.map((s, i) => ({ id: `${i}`, pos: s.pos, ovr: o })) });
  for (const mine of [72, 90, 112]) for (const ko of [false, true]) {
    let last = -Infinity;
    for (let m = -14; m <= 14; m += 1) {
      const [a, b] = G.handEdge(team(mine), team(mine - m), ko), gap = mine + a - (mine - m + b);
      assert.ok(gap >= last - 0.11 && gap >= -22.1 && gap <= 14.1, `${mine} ${m}: ${gap} after ${last}`);
      assert.ok(mine + a >= 79.9 && mine + a <= 100.1);
      last = gap;
    }
  }
});

test('against the seven of somebody who is not there the difference between the cards counts half; every other match has all of it, to the last digit', () => {
  // handEdge as it was published before 2026-12-27
  const mean = (t) => t.players.reduce((s, p) => s + p.ovr, 0) / t.players.length;
  const gapWas = (mine, opp, ko) => {
    const o = matchOdds(strength(mine), strength(opp)), { at, win, loss } = G.HAND_WIN, want = 100 * (ko ? o.win + o.draw / 2 : o.win - G.HAND_LOSS * o.loss), c = ko ? G.HAND_WIN.ko : win.map((w, k) => w - G.HAND_LOSS * loss[k]);
    let i = 1; while (i < c.length - 1 && c[i] < want) i += 1;
    return Math.max(-22, Math.min(14, at[i - 1] + ((want - c[i - 1]) / (c[i] - c[i - 1])) * (at[i] - at[i - 1])));
  };
  const edgeOf = (mine, opp, gap) => { const a = mean(mine), b = mean(opp), base = Math.max(80, Math.min(100, a)); return [base - a, base - gap + (mine.players.length < 7 ? 3.5 : 0) - b].map((x) => Math.round(x * 10) / 10); };
  const r = D.mulberry32(11), forms = Object.values(D.FORMATIONS);
  const pair = (five) => { const f = forms[Math.floor(r() * forms.length)]; return [0, 1].map(() => { const m = 60 + r() * 60, p = f.slots.map((s, k) => ({ id: String(k), pos: s.pos, ovr: Math.round(m + (r() - 0.5) * 14) })); return { players: five ? p.slice(-5) : p }; }); };
  for (let i = 0; i < 3000; i++) { const [a, b] = pair(i % 7 === 0); for (const ko of [false, true]) assert.deepEqual(G.handEdge(a, b, ko), edgeOf(a, b, gapWas(a, b, ko))); }
  // the real ways in: a stadium and a cup by hand as before, the seven of somebody else with half of what is between them and two equal teams
  assert.equal(G.AWAY_GAP, 0.5);
  const save = ready(1), xi = { formation: '321', ids: G.finishedTeams(save)[0].ids, stars: [0, 0, 0, 0, 0, 0, 0] }, seen = new Set();
  for (const stars of [0, 1, 2, 4]) {
    const h = G.handFriendly(save, at(save), { uid: 'u1', name: '친구', xi: { ...xi, stars: xi.stars.map(() => stars) } }), all = gapWas(h.team, h.opp, false), even = gapWas(h.team, h.team, false);
    assert.deepEqual(h.edge, edgeOf(h.team, h.opp, (all + even) / 2)); seen.add(h.edge[1]);
    if (stars === 0) assert.deepEqual(h.edge, G.handEdge(h.team, h.opp, false), 'equal teams: nothing to halve'); else assert.ok(h.opp.power > h.team.power && all < (all + even) / 2);
  }
  assert.ok(seen.size > 2);
  const s = G.startHandMatch(save, at(save), 's1', () => 0.3, NOW), five = s.twist === 'five'; assert.ok(s.ok && !five);
  assert.deepEqual(s.edge, edgeOf(s.team, s.opp, gapWas(s.team, s.opp, s.ko)));
  // one value, asked for in one place
  const src = fs.readdirSync(new URL('../game/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => [f, fs.readFileSync(new URL(`../game/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')]);
  assert.deepEqual(src.flatMap(([f, t]) => Array.from(t.matchAll(/AWAY_GAP/g), () => f)), ['league.js', 'league.js']);
  assert.match(src.find(([f]) => f === 'league.js')[1], /export function handFriendly[\s\S]{0,700}AWAY_GAP/);
});

test('a 친선 경기 by hand changes nothing', () => {
  const save = ready(1), before = clone(save), xi = { formation: '321', ids: G.finishedTeams(save)[0].ids, stars: [0, 0, 0, 0, 0, 0, 0] };
  const friend = { uid: 'u1', name: '친구', xi }, h = G.handFriendly(save, at(save), friend);
  assert.ok(h.ok && h.friendly && h.edge.length === 2);
  const r = G.finishHandFriendly(save, at(save), friend, { gf: 1, ga: 2, scorers: [goal('OP')] });
  assert.deepEqual([r.result, r.match.winner, r.coins], ['L', 'OP', 0]);
  assert.deepEqual(clone(save), before);
});

test('an old save with a waiting 승부차기 still finishes it, and no hand match begins before', () => {
  const save = L.migrate(JSON.parse(fs.readFileSync(new URL('./saves/pk.json', import.meta.url), 'utf8')), NOW);
  assert.ok(G.shootout(save));
  const t = G.entryTeams(save)[0];
  assert.equal(G.startHandMatch(save, t ? t.at : 1, 's1', rng(1), NOW).reason, '승부차기를 먼저 끝내 주세요');
  assert.ok(G.autoShootout(save, rng(1), NOW).ok);
  assert.equal(G.shootout(save), null); assert.ok(!('lm' in save.league));
});

test('a stored match in progress comes back the same; a broken one is dropped', () => {
  const save = ready(paid.lv);
  G.startHandMatch(save, at(save), paid.id, rng(4), NOW);
  assert.deepEqual(reload(save).league.lm, save.league.lm);
  for (const bad of [{ id: 'nowhere' }, { ids: ['x'] }, { k: 'c' }]) { const s = clone(save); Object.assign(s.league.lm, bad); assert.equal(L.migrate(s, NOW).league.lm, undefined); }
});

let failed = 0;
for (const [name, fn] of tests) { try { fn(); console.log(`ok   ${name}`); } catch (err) { failed += 1; console.error(`FAIL ${name}\n`, err); } }
console.log(`\nhand-match.test.js: ${tests.length - failed}/${tests.length} tests passed`);
process.exitCode = failed ? 1 : 0;
