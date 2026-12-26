// 아레나 (league.js playArena, 2026-12-26): a run of rounds with the 베스트 VII, three runs a day and no fee; a win puts twice the stadium's prize into the pot,
// giving up pays the pot, a loss empties it; the opponent is the real player whose 베스트 VII is nearest to the round's 추천 오버롤.
// node tests/arena.test.js
import assert from 'node:assert/strict';
import { buildDB } from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import { STADIUMS } from '../game/league-data.js';
import { drawRival, NEAR } from '../game/arena.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const DB = buildDB();
const clone = (x) => JSON.parse(JSON.stringify(x));
const rngOf = (seed) => () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const NOW = new Date(2027, 0, 5, 12);
function player(lv = 5) {
  const s = L.newSave();
  for (const c of DB.cards) for (let i = 0; i < 3; i++) L.addCopy(s, c.id);
  s.bestXI = { formation: '321', slots: L.autoBestXISlots(s, '321'), at: 1, auto: true };
  for (const id of s.bestXI.slots) s.enh[id] = lv;
  s.coins = 4e6;
  return s;
}
const xiOf = (s) => ({ formation: s.bestXI.formation, ids: s.bestXI.slots.slice(), stars: s.bestXI.slots.map((id) => s.enh[id] || 0) });
const pool = [0, 1, 2, 3, 4, 5].map((lv, i) => ({ uid: `u${i}`, name: `선수${i}`, xi: xiOf(player(lv)) }));

test('the rounds are the nine stadiums: their 추천 오버롤, no fee, twice their prize', () => {
  const r = G.arenaRounds();
  assert.equal(r.length, STADIUMS.length);
  r.forEach((x, i) => { assert.equal(x.no, i + 1); assert.equal(x.fee, 0); assert.equal(x.prize, 2 * STADIUMS[i].coins); assert.equal(x.rec, G.recOvr(STADIUMS[i])); });
  assert.equal(G.arenaRun(L.newSave()), null);
  assert.equal(G.playArena(L.newSave(), null, rngOf(1), NOW).ok, false, 'nobody plays without a 베스트 VII');
});

test('the rival is the account nearest to the round\'s 추천 오버롤, never me, never one met in this run', () => {
  const s = player(), rec = G.arenaInfo(s).next.rec, near = G.duelRivals(pool, rec);
  assert.equal(G.arenaRival(s, pool, '').uid, near[0].uid);
  assert.equal(G.arenaRival(s, pool, near[0].uid).uid, near[1].uid);
  s.league.ar = { k: 0, pot: 0, met: [near[0].uid] };
  assert.equal(G.arenaRival(s, pool, '').uid, near[1].uid);
  assert.equal(G.arenaRival(s, [], ''), null);
});

test('one of the five nearest is drawn: twenty who are here at once do not all ask the same one', () => {
  const here = Array.from({ length: 20 }, (_, i) => ({ uid: `p${String(i).padStart(2, '0')}`, name: `선수${i}`, xi: xiOf(player(i % 6)) }));
  const first = G.arenaInfo(player()).next.rec;
  const asked = new Map(), r = rngOf(7);
  for (let k = 0; k < 40; k++) for (const p of here) { const x = drawRival(player(), here, p.uid, r); assert.notEqual(x.uid, p.uid, 'never me'); asked.set(x.uid, (asked.get(x.uid) || 0) + 1); }
  assert.ok(Math.max(...asked.values()) <= 800 * 0.3, `the most wanted one is asked ${Math.max(...asked.values())} times of 800`);
  // the five are the nearest there are; whoever was met in this run is not among them
  const s = player(), near = G.duelRivals(here, first).slice(0, NEAR).map((x) => x.uid), got = new Set();
  for (let i = 0; i < 200; i++) got.add(drawRival(s, here, '', r).uid);
  assert.deepEqual([...got].sort(), near.sort());
  s.league.ar = { k: 0, pot: 0, met: near.slice(0, 2) };
  for (let i = 0; i < 100; i++) assert.ok(!near.slice(0, 2).includes(drawRival(s, here, '', r).uid));
  // fewer than five, one, nobody
  assert.equal(drawRival(player(), here.slice(0, 1), '', () => 0.999).uid, 'p00');
  assert.ok(drawRival(player(), here.slice(0, 3), '', () => 0.999));
  assert.equal(drawRival(player(), [], ''), null);
  assert.equal(drawRival(player(), here.slice(0, 1), 'p00'), null);
});

test('a run: no fee, a win fills the pot and leads on, giving up pays the pot, a loss empties it', () => {
  let wins = 0, losses = 0, cleared = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const s = player(), r = rngOf(seed);
    for (let k = 0; k < 12; k++) {
      const info = G.arenaInfo(s, NOW), coins = s.coins, rival = G.arenaRival(s, pool, '');
      const res = G.playArena(s, rival, r, NOW);
      assert.equal(res.ok, true, res.reason);
      assert.equal(res.round, info.next.no); assert.equal(res.fee, 0);
      assert.ok(res.match.winner === 'DT' || res.match.winner === 'OP', 'no round ends level');
      assert.equal(res.opp.player, true); assert.equal(res.opp.uid, rival.uid);
      if (res.won && !res.cleared) {
        wins += 1;
        assert.equal(s.coins, coins - res.fee); assert.equal(res.pot, info.pot + info.next.prize);
        assert.deepEqual(G.arenaRun(s), { k: info.k + 1, pot: res.pot, met: [...(info.run ? info.run.met : []), rival.uid] });
        assert.deepEqual(L.migrate(clone(s)).league.ar, s.league.ar, 'the run is kept over a reload');
        if (k === 1 && seed % 3 === 0) { const out = G.arenaCashOut(s); assert.deepEqual([out.ok, out.coins], [true, res.pot]); assert.equal(s.coins, coins - res.fee + res.pot); assert.equal(G.arenaRun(s), null); assert.equal(G.arenaCashOut(s).ok, false); break; }
      } else if (res.cleared) {
        cleared += 1; assert.equal(res.paid, info.pot + info.next.prize); assert.equal(s.coins, coins - res.fee + res.paid); assert.equal(G.arenaRun(s), null); break;
      } else {
        losses += 1; assert.equal(res.lost, info.pot); assert.equal(s.coins, coins - res.fee); assert.equal(G.arenaRun(s), null); break;
      }
    }
  }
  assert.ok(wins > 10 && losses + cleared > 5, `${wins} wins, ${losses} losses, ${cleared} cleared`);
});

test('without a real player a team of the round\'s stadium plays; three runs a day, counted when a run begins, and a run under way goes on', () => {
  const s = player();
  const res = G.playArena(s, null, rngOf(3), NOW);
  assert.equal(res.ok, true); assert.ok(!res.opp.player && res.opp.players.length === 7);
  const d = player(); let begun = 0;
  assert.deepEqual(G.arenaDay(d, NOW), { max: 3, used: 0, left: 3 });
  for (let i = 0, r = rngOf(8); i < 400 && begun < 3; i++) { const fresh = !G.arenaRun(d); const x = G.playArena(d, null, r, NOW); assert.equal(x.ok, true, x.reason); if (fresh) begun += 1; assert.equal(G.arenaDay(d, NOW).used, begun); }
  while (G.arenaRun(d)) G.playArena(d, null, rngOf(9), NOW);   // the third run may be played to its end
  assert.deepEqual(G.arenaDay(d, NOW), { max: 3, used: 3, left: 0 });
  assert.deepEqual(G.playArena(d, null, rngOf(3), NOW), { ok: false, reason: G.ARENA_DAY_MSG });
  assert.equal(G.arenaInfo(d, NOW).canPlay, false);
  assert.deepEqual(L.migrate(clone(d)).league.ard, d.league.ard, 'the count is kept over a reload');
  const next = new Date(NOW.getTime() + 24 * 3600 * 1000);
  assert.equal(G.arenaDay(d, next).left, 3); assert.equal(G.playArena(d, null, rngOf(3), next).ok, true);
});

test('a round against a player who is in the game is played by hand: the run learns its kick-off and its end; level is played again; one that never ended is lost', () => {
  const s = player(), prize = G.arenaRounds()[0].prize, coins = s.coins;
  assert.equal(G.arenaLiveEnd(s, { uid: 'u1', name: '가' }, 'W', { gf: 1, ga: 0 }), null, 'nothing was under way');
  assert.equal(G.arenaLiveLost(s), null);
  assert.equal(G.arenaLiveBegin(s, NOW).ok, true);
  assert.deepEqual([G.arenaDay(s, NOW).used, s.league.ar.live, s.league.ar.k], [1, 1, 0]);
  assert.deepEqual(L.migrate(clone(s)).league.ar, s.league.ar, 'the kick-off is kept over a reload');
  const d = G.arenaLiveEnd(s, { uid: 'u1', name: '가' }, 'D', { gf: 2, ga: 2 });
  assert.deepEqual([d.again, d.won, d.pot, d.round, G.arenaRun(s).k], [true, false, 0, 1, 0]);
  assert.equal(s.league.ar.live, undefined);
  assert.equal(G.arenaLiveBegin(s, NOW).ok, true); assert.equal(G.arenaDay(s, NOW).used, 1, 'the run goes on: not counted again');
  const w = G.arenaLiveEnd(s, { uid: 'u1', name: '가' }, 'W', { gf: 3, ga: 1 });
  assert.deepEqual([w.won, w.live, w.prize, w.pot, w.match.gf, w.match.ga, w.opp.player, w.opp.short], [true, true, prize, prize, 3, 1, true, '가']);
  assert.deepEqual(G.arenaRun(s), { k: 1, pot: prize, met: ['u1'] });
  assert.equal(G.arenaLiveBegin(s, NOW).ok, true);
  const l = G.arenaLiveEnd(s, { uid: 'u2', name: '나' }, 'L', { gf: 0, ga: 1 });
  assert.deepEqual([l.won, l.lost, l.pot], [false, prize, 0]); assert.equal(G.arenaRun(s), null); assert.equal(s.coins, coins);
  // closed in the middle: lost when the 아레나 is opened again
  assert.equal(G.arenaLiveBegin(s, NOW).ok, true); G.arenaLiveEnd(s, { uid: 'u3', name: '다' }, 'W', { gf: 1, ga: 0 }); assert.equal(G.arenaLiveBegin(s, NOW).ok, true);
  assert.deepEqual(G.arenaLiveLost(s), { lost: prize }); assert.equal(G.arenaRun(s), null); assert.equal(G.arenaLiveLost(s), null);
  assert.equal(G.arenaDay(s, NOW).used, 2);
  assert.equal(G.arenaLiveBegin(s, NOW).ok, true); G.arenaLiveEnd(s, { uid: 'u4', name: '라' }, 'L', { gf: 0, ga: 2 });
  assert.equal(G.arenaDay(s, NOW).used, 3); assert.equal(G.arenaLiveBegin(s, NOW).ok, false, 'three runs a day here too');
});

console.log(`\narena.test: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
