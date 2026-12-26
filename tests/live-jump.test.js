// 점프 헤딩 (live-kick.js jump, 2026-12-23, the user's "헤딩도 되게하고 수비시 스페이스바 누르면 점프되게 (단 공중볼 일때만)") and the keeper who
// gives the ball to nobody who is marked (live-carry.js unmarked). node tests/live-jump.test.js
import assert from 'node:assert/strict';
import { FIELD, N, TICK_HZ, createMatch as createWhole, step } from '../game/live-sim.js';
import { short } from './tools/way-in.mjs';

const createMatch = (o) => short(createWhole(o));

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const team = () => ({ name: 'T', formation: '231', players: Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, name: `선수${i}`, ovr: 85 })) });
const MY = FIELD.h / 2, W = FIELD.w, hyp = Math.hypot;
/** Everybody is out of the way but those in `at` { place: [x, y] }; I steer man 0. */
function lab(at, seed = 3) {
  const st = createMatch({ home: team(), away: team(), seed });
  for (let i = 0; i < 400 && !(st.phase === 'play' && st.ko <= 0); i++) step(st, []);
  st.players.forEach((p, i) => { const a = at[i]; Object.assign(p, a ? { x: a[0], y: a[1], stun: 0 } : { x: 3 + i, y: i < N ? 98 : 4, stun: 1e8 }, { vx: 0, vy: 0, act: null }); });
  Object.assign(st.ball, { owner: -1, to: -1, x: 80, y: 50, z: 0, vx: 0, vy: 0, vz: 0, no: -1, noT: 0, held: 0, safe: 0, shot: -1 });
  st.ctl = [0, 7]; st.swT = [1e8, 1e8]; st.koTo = -1; st.buf = [null, null];
  step(st, [{ a: 0 }, {}]);
  return st;
}
/** A ball played by the other side that comes over (x, y) at height z in `t` s, along the pitch at v m/s. */
function high(st, x, y, z, t, v = -14) { Object.assign(st.ball, { owner: -1, to: -1, last: 8, kick: 8, no: 8, noT: 10, x: x - v * t, y, z: 1, vx: v, vy: 0, vz: (z - 1 + 4.9 * t * t) / t, born: st.tick - 60 }); }
/** Space `early` s before the ball is there. */
function press(st, t, early, stick = {}) {
  let up = 0;
  for (let i = 1; i < 120; i++) {
    const now = i >= Math.round((t - early) * TICK_HZ);
    step(st, [now ? { ...stick, a: 1 } : { a: 0 }, {}]);
    const a = st.players[0].act;
    if (a && a.kind === 'header') up = 1;
    if (st.ball.kick === 0 || st.ball.owner >= 0) break;
  }
  return up;
}

test('Space under a high ball: he jumps and heads it, pressed early or late', () => {
  for (const early of [0.2, 0.3, 0.45, 0.6]) for (let s = 0; s < 6; s++) {
    const st = lab({ 0: [70, MY] }, 5 + s);
    high(st, 70 + (s % 3 - 1) * 0.8, MY + (s % 2) * 0.8, 1.7 + s * 0.16, 0.9);
    assert.equal(press(st, 0.9, early), 1, 'he goes up');
    assert.ok(st.ball.kick === 0 && st.ball.owner < 0, `${early} s before, ball ${s}: his head`);
  }
});

test('where the stick points; before his own goal without a stick away from it; at theirs a shot', () => {
  let st = lab({ 0: [70, MY], 1: [80, MY + 14] }); high(st, 70, MY, 2.1, 0.8); press(st, 0.8, 0.3, { mx: 0.58, my: 0.81 });
  assert.equal(st.ball.to, 1);
  st = lab({ 0: [12, MY + 5] }); high(st, 12, MY + 5, 2.1, 0.8); press(st, 0.8, 0.3);
  assert.ok(st.ball.vx > 5 && hyp(st.ball.vx, st.ball.vy) > 11, 'cleared');
  st = lab({ 0: [W - 9, MY + 4], 13: [W - 1, MY] }); high(st, W - 9, MY + 4, 2, 0.8); press(st, 0.8, 0.3);
  assert.ok(st.ball.shot === 0 && st.ball.vx > 10, 'a header at the goal');
});

test('only for a ball in the air: on the grass Space is the tackle, and far from the ball nothing', () => {
  const st = lab({ 0: [70, MY], 8: [71.3, MY] });
  Object.assign(st.ball, { owner: 8, x: 70.9, y: MY, last: 8, kick: 8 });
  step(st, [{ a: 1 }, {}]);
  assert.ok(!st.players[0].act || st.players[0].act.kind !== 'header');
  const roll = lab({ 0: [70, MY] }); Object.assign(roll.ball, { x: 78, y: MY, vx: -8, last: 8, kick: 8 });
  step(roll, [{ a: 1 }, {}]); assert.ok(!roll.players[0].act || roll.players[0].act.kind !== 'header', 'a rolling ball');
  const away = lab({ 0: [70, MY] }); high(away, 30, MY, 2, 0.5); step(away, [{ a: 1 }, {}]); assert.equal(away.players[0].act, null);
});

test('up in the air he is not steered, he lands, and nothing is left of it', () => {
  const st = lab({ 0: [70, MY] }); high(st, 70, MY, 4.4, 0.6);   // (too high for anybody)
  for (let i = 0; i < 20; i++) step(st, [{ a: 0 }, {}]);
  step(st, [{ a: 1 }, {}]); const p = st.players[0]; assert.equal(p.act.kind, 'header');
  for (let i = 0; i < 1.2 * TICK_HZ; i++) step(st, [{ a: 1, mx: 0, my: 1 }, {}]);
  assert.ok(!p.act || p.act.kind !== 'header'); assert.ok(hyp(p.vx, p.vy) > 5, 'he runs again');
});

test('with an opponent under the same ball the one who jumps mostly wins it', () => {
  const won = () => { let k = 0; for (let s = 0; s < 80; s++) { const st = lab({ 0: [70, MY], 8: [70.6, MY + 0.6] }, 100 + s); st.ai[1] = true; high(st, 70, MY, 2, 0.8); Object.assign(st.ball, { kick: 9, last: 9, no: 9 }); press(st, 0.8, 0.3); if (st.ball.kick === 0 && st.ball.owner < 0) k += 1; } return k / 80; };
  const up = won();
  assert.ok(up > 0.55, up.toFixed(2));
});

test("the computer's keeper: nothing to a man an opponent is at, nor past one who stands in the way", () => {
  let given = 0;
  for (let s = 0; s < 14; s++) {
    const st = lab({}, 200 + s); st.ai[1] = true;
    const g = [W - 4, MY];
    // his neighbour is marked, the others have room further up
    const at = { 13: g, 12: [W - 14, MY + 8], 11: [W - 30, MY - 24], 10: [W - 48, MY + 20], 9: [W - 60, MY - 10], 8: [W - 62, MY + 6], 7: [W - 75, MY], 0: [W - 17 - (s % 3), MY + 6], 1: [W - 90, MY] };
    st.players.forEach((p, i) => { if (at[i]) Object.assign(p, { x: at[i][0], y: at[i][1], stun: 0, vx: 0, vy: 0, act: null }); });
    Object.assign(st.ball, { owner: 13, x: g[0] - 0.6, y: g[1], z: 1, last: 13, kick: 13, held: 300, safe: 300 });
    for (let i = 0; i < 5 * TICK_HZ && st.ball.owner === 13; i++) {
      const p = st.players[0], q = st.players[12], x = q.x - 3, y = q.y - 1, l = hyp(x - p.x, y - p.y);
      step(st, [{ mx: l > 0.5 ? (x - p.x) / l : 0, my: l > 0.5 ? (y - p.y) / l : 0, a: 0 }, {}]);
    }
    assert.ok(st.ball.owner !== 13, 'he does play it');
    if (st.ball.to === 12) given += 1;
  }
  assert.equal(given, 0, `${given} times to the marked man`);
});

console.log(`${n} passed, ${bad} failed`);
if (bad) process.exit(1);
