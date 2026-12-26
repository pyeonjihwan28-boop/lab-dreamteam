// The last attack after the time is up (live-sim.js goesOn), and the mark where a high ball comes down (view/match-view.js fallOf).
// node tests/live-added.test.js
import assert from 'node:assert/strict';
import { ADDED_S, FIELD, N, TICK_HZ, createMatch, frameOf, landing, liveTeam, step } from '../game/live-sim.js';
import { mixFrames } from '../game/live-snap.js';
import { fallOf } from '../game/view/match-view.js';
import { short } from './tools/way-in.mjs';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
/** A match in play whose time is up in the next step: man i has the ball at (x, y), everybody else far from him. */
function last(score, i, x = 60) {
  const st = createMatch({ home: liveTeam(null), away: liveTeam(null), seed: 5, ai: [false, false] });
  while (st.phase !== 'play' || st.ko > 0) step(st, []);
  for (const p of st.players) { p.x = p.pos === 'GK' ? p.x : 20 + p.slot * 3; p.y = 6 + p.side * 4; p.vx = p.vy = 0; }
  Object.assign(st.players[i], { x, y: 45 }); Object.assign(st.ball, { owner: i, x, y: 45, z: 0, vx: 0, vy: 0, vz: 0, last: i, to: -1 });
  st.score = [...score]; st.clock = st.len - 1;
  return st;
}
const give = (st, i) => Object.assign(st.ball, { owner: i, last: i, to: -1, x: st.players[i].x, y: st.players[i].y, z: 0, vx: 0, vy: 0, vz: 0 });
const run = (st, k) => { for (let i = 0; i < k && st.phase === 'play'; i++) step(st, [{ mx: 0, my: 0 }, { mx: 0, my: 0 }]); };

test('one goal behind or level with the ball: the attack goes on, the clock stands', () => {
  for (const score of [[0, 1], [1, 1], [2, 3]]) { const st = last(score, 0); run(st, TICK_HZ * 2); assert.equal(st.phase, 'play', String(score)); assert.equal(st.clock, st.len); }
});
test('two behind, or in front: the whistle goes at once', () => {
  for (const score of [[0, 2], [1, 0]]) { const st = last(score, 0); run(st, 3); assert.equal(st.phase, 'over', String(score)); }
});
test('the ball changes sides: the whistle goes, in my own half too', () => {
  const st = last([1, 1], N, 30); run(st, 30); assert.equal(st.phase, 'play');
  give(st, 4); run(st, 2); assert.equal(st.phase, 'over'); assert.deepEqual(st.score, [1, 1]);
  const pass = last([0, 1], 0); run(pass, 10); give(pass, 2); run(pass, 30); assert.equal(pass.phase, 'play', 'a team-mate has it: it goes on');
});
test('a goal in it counts, and then it is over; nobody holds the ball for ever', () => {
  const st = last([0, 1], 0); run(st, 10);
  Object.assign(st.ball, { owner: -1, x: FIELD.w - 1, y: FIELD.h / 2, vx: 20, vy: 0, last: 0, kick: 0, no: -1 });
  for (let i = 0; i < TICK_HZ * 18 && st.phase !== 'over'; i++) step(st, []);
  assert.equal(st.phase, 'over'); assert.deepEqual(st.score, [1, 1]); assert.equal(st.goals.at(-1).minute, 90);
  const held = last([0, 1], 0); run(held, TICK_HZ * (ADDED_S + 1)); assert.equal(held.phase, 'over');
});
test('every match of the computer ends, by ADDED_S after its time', () => {
  let more = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const st = createMatch({ seed, ai: [true, true], seconds: 40 }); let late = 0;
    for (let i = 0; i < TICK_HZ * 300 && st.phase !== 'over'; i++) { step(st, []); if (st.phase === 'play' && st.clock >= st.len) late += 1; }
    assert.equal(st.phase, 'over'); assert.ok(late <= TICK_HZ * (ADDED_S + 3)); if (late) more += 1;
  }
  assert.ok(more > 0);
});
test('the mark of a high ball stays where it is while the ball flies', () => {
  let flights = 0, most = 0, raw = 0, miss = 0;
  for (const seed of [3, 7, 11]) {
    const st = short(createMatch({ seed, ai: [true, true] })); let a = frameOf(st), land = null, old = null, lastRaw = null;
    for (let i = 0; i < TICK_HZ * 60; i++) {
      step(st, []); const b = frameOf(st), f = mixFrames(a, b, 0.3 + 0.6 * ((i * 7) % 10) / 10); a = b;
      const own = st.ball.owner >= 0 || f.phase !== 'play'; land = own ? null : fallOf(land, f.ball, 1000 / 60);
      if (land && land.n === 2) flights += 1;
      if (land && old && land.n > 12 && old.n > 11) {
        most = Math.max(most, Math.hypot(land.x - old.x, land.y - old.y));
        const q = f.ball, r = landing({ x: q.x, y: q.y, z: q.z, vx: q.vx, vy: q.vy, vz: q.vz, side: q.spin.side, back: q.spin.back }, 0);
        if (lastRaw) raw = Math.max(raw, Math.hypot(r.x - lastRaw.x, r.y - lastRaw.y)); lastRaw = r; miss = Math.max(miss, land.off ? 0 : Math.hypot(r.x - land.x, r.y - land.y));
      } else lastRaw = null;
      old = land;
    }
  }
  console.log(`   ${flights} flights, the mark moves ${most.toFixed(3)} m between two pictures at most (${raw.toFixed(2)} m before), ${miss.toFixed(2)} m from the spot`);
  assert.ok(flights > 5); assert.ok(most < 0.12, `${most}`); assert.ok(miss < 1.6);
});
console.log(`${n} passed, ${bad} failed`); process.exitCode = bad ? 1 : 0;
