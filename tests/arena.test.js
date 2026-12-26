// 아레나 (league.js playArena, 2026-12-26): a run of rounds with the 베스트 VII, three runs a day and no fee; a win puts twice the stadium's prize into the pot,
// giving up pays the pot, a loss empties it; the opponent is the real player whose 베스트 VII is nearest to the round's 추천 오버롤.
// node tests/arena.test.js
import assert from 'node:assert/strict';
import { buildDB } from '../game/data.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';
import { STADIUMS } from '../game/league-data.js';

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

console.log(`\narena.test: ${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
