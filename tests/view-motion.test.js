// How the men of the match hold their heads (view/actors.js: up and down, turns like a neck, the small life), and that the light and shade of
// view/figure.js are off in the game, without a browser. node tests/view-motion.test.js
import assert from 'node:assert/strict';
import { FIELD, N, TICK_HZ, createMatch, frameOf, liveTeam, step } from '../game/live-sim.js';
import { Actors, ease } from '../game/view/actors.js';
import { JOINT, SHADOWS, SHADE_W, drawMan, inksOf, joints, lit, lookOf, poseOf, shadeMan, shadowsAt, solve } from '../game/view/figure.js';
import { createMan } from '../game/walkout-man.js';
import { buildDB } from '../game/data.js';
import { demoFeed } from './tools/demo-feed.mjs';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const feed = demoFeed(), wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), looks = (m) => Math.atan2(m.j.hy, m.j.hx);
const frame = (tick, set = {}, ball = {}, more = {}) => ({
  tick, phase: 'play', ctl: [0, N], next: [-1, -1], drb: [1, 1], goals: [], score: [0, 0], events: [], story: 0,
  ball: { x: 78, y: 95, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1, ...ball },
  players: Array.from({ length: 2 * N }, (_, i) => ({ x: 12 + (i % N) * 21, y: i < N ? 8 : 96, vx: 0, vy: 0, dir: i < N ? 0 : Math.PI, run: 1, act: null, ...(set[i] || {}) })), ...more,
});
/** Man 1 over s seconds: at(t) = [what he does, the ball, the rest of the frame]; out: his joints' numbers, picture by picture. */
/* (who stands is turned to us by 0.42 rad, actors.js toUs) */
function film(s, at, hz = 60, still = false) {
  const A = new Actors({ reduced: () => still }), out = []; A.setTeams(feed.teams);
  for (let i = 0; i <= s * hz; i++) { const [m, b, o] = at(i / hz); A.update(frame((i * 60) / hz, { 1: m }, b, o), (i * 1000) / hz); const k = A.men[1], j = k.j; out.push({ t: i / hz, look: looks(k), pitch: j.pitch, roll: j.roll, sway: j.sway, lid: j.lid, see: k.see }); }
  return out;
}

test('a turn begins softly, is quick in the middle and settles without going past, the same at every speed of the screen', () => {
  const go = (hz) => { const s = [0, 0, 0], l = []; for (let i = 0; i <= hz; i++) { l.push(s[0]); ease(s, 1, 20, 1 / hz); } return l; };
  const a = go(60), b = go(144), c = go(12); for (const t of [0.25, 0.5, 0.75]) { assert.ok(Math.abs(a[t * 60] - b[t * 144]) < 1e-9 && Math.abs(a[t * 60] - c[t * 12]) < 1e-9); }
  const v = a.slice(1).map((x, i) => x - a[i]), top = v.indexOf(Math.max(...v)); assert.ok(v.every((x) => x > -1e-12) && Math.max(...a) <= 1, 'never back, never past'); assert.ok(top >= 4 && top <= 9 && v[0] < 0.12 * v[top], `quickest at picture ${top}`);
});

test('his eyes go to a ball that is suddenly on his other side: past the front, softly, the chin a little down on the way, the hair behind', () => {
  const l = film(2, (t) => [{ x: 60, y: 50, dir: 0 }, { x: 62, y: t < 1 ? 30 : 70 }]).slice(58), d = l.slice(1).map((q, i) => wrap(q.look - l[i].look));
  assert.ok(l[0].look < -0.7 && l.at(-1).look > 0.9, `${l[0].look} ${l.at(-1).look}`); assert.ok(d.every((x) => x > -0.01), 'one way'); assert.ok(Math.max(...d) * 60 < 10.1, 'no faster than a neck');
  const acc = d.slice(1).map((x, i) => Math.abs(x - d[i]) * 60); assert.ok(Math.max(...acc) < 3, `${Math.max(...acc)}`);
  assert.ok(Math.min(...l.slice(4, 24).map((q) => q.pitch)) < Math.max(l[0].pitch, l.at(-1).pitch) - 0.02, 'the chin'); assert.ok(Math.max(...l.map((q) => q.sway)) > 0.4 && Math.abs(l.at(-1).sway) < 0.02, 'the hair');
});

test('up at a high ball, down at one at his feet, his head hangs after a goal against him, else it is level', () => {
  const end = (l) => l.at(-1).pitch, him = { x: 60, y: 50, dir: 0 };
  const high = end(film(1, () => [him, { x: 70, y: 50, z: 6, to: -1 }])), near = end(film(1, () => [him, { x: 62, y: 50 }])), far = end(film(1, () => [him, { x: 90, y: 50 }]));
  assert.ok(high > 0.3 && high <= 0.52, `high ${high}`); assert.ok(near < -0.2 && near >= -0.49, `near ${near}`); assert.ok(Math.abs(far) < 0.05, `far ${far}`);
  const sad = film(1.6, (t) => [{ ...him, act: t < 0.2 ? null : { kind: 'sad', t: t - 0.2, len: 3, hit: -1, dir: 0, v: 0 } }, { x: 90, y: 50 }, t < 0.2 ? {} : { phase: 'goal', goals: [{ side: 1, slot: 0 }] }]); assert.ok(end(sad) < -0.2, `sad ${end(sad)}`);
  const own = film(6, (t) => [{ x: 20 + 7 * t, y: 50, vx: 7, dir: 0 }, { x: 21 + 7 * t, y: 50, vx: 7, owner: 1 }]).slice(30); assert.ok(own.every((q) => q.pitch < 0 && q.pitch > -0.4), 'with the ball a little down');
});

test('he does not nod at every touch: a ball that hops a little moves his head not at all', () => {
  const l = film(4, (t) => [{ x: 60, y: 50, dir: 0 }, { x: 63 + 0.25 * Math.sin(t * 14), y: 50, z: 0.12 * Math.abs(Math.sin(t * 9)) }]).slice(60), p = l.map((q) => q.pitch); assert.ok(Math.max(...p) - Math.min(...p) < 0.06, `${Math.max(...p) - Math.min(...p)}`);
});

test('who waits for a long pass looks over his shoulder once and has his eyes on the ball again before it is there', () => {
  const l = film(2, (t) => [{ x: 60, y: 50, dir: 0 }, { x: 90 - 15 * Math.max(0, t - 0.5), y: 49, vx: t > 0.5 ? -15 : 0, to: t > 0.5 ? 1 : -1, owner: -1 }]), away = l.filter((q) => Math.abs(q.look) > 0.7);
  assert.ok(away.length > 8 && away.length < 45, `${away.length} pictures`); assert.ok(l.filter((q) => q.t > 1.6).every((q) => Math.abs(q.look) < 0.6)); assert.ok(away.every((q) => q.t > 0.5 && q.t < 1.4));
});

test('with "less motion" there is no blink, no hair, no bob; turns and looks stay', () => {
  const l = film(8, (t) => [{ x: 60, y: 50, dir: 0 }, { x: 62, y: Math.floor(t) % 2 ? 30 : 70 }], 60, true); assert.ok(l.every((q) => q.sway === 0 && q.lid === 0)); assert.ok(l.some((q) => q.look > 0.9) && l.some((q) => q.look < -0.7));
  assert.ok(film(8, () => [{ x: 60, y: 50, dir: 0 }, {}]).some((q) => q.lid > 0.9), 'else he blinks');
});

test('in a match between two computers: no head goes past its neck, faster than a neck or up and down all the time, and the match is the same to the last digit', () => {
  const team = (c) => liveTeam({ name: c, formation: '231', players: Array.from({ length: N }, (_, i) => ({ id: `${c}01-${i}`, name: `${c}${i}`, pos: 'MF', ovr: 86 })) });
  const go = (draw) => {
    const st = createMatch({ home: team('KH'), away: team('SY'), seed: 7, ai: [true, true] }), A = draw && new Actors(), was = [], ext = Array.from({ length: 2 * N }, () => [0, 0]); let nods = 0, fast = 0, man = 0; if (A) A.setTeams([team('KH'), team('SY')]);
    for (let i = 0; i < 40 * TICK_HZ; i++) {
      step(st, []); if (!A) continue; const f = frameOf(st), cut = f.phase === 'ready' && was.phase !== 'ready'; A.update(f, (i * 1000) / TICK_HZ); was.phase = f.phase;
      A.men.forEach((m, k) => {
        const j = m.j; assert.ok(Number.isFinite(j.pitch + j.roll + j.sway + j.lid) && Math.abs(m.see) <= 1.35 && j.pitch >= -0.49 && j.pitch <= 0.52 && Math.abs(j.sway) <= 1 && Math.abs(j.roll) < 0.2 && j.lid >= 0 && j.lid <= 1);
        const a = looks(m); if (!cut && was[k] !== undefined) fast = Math.max(fast, Math.abs(wrap(a - was[k]))); was[k] = a; man += 1 / TICK_HZ / 60;
        const e = ext[k]; if (e[1] && e[1] * (j.pitch - e[0]) >= 0) e[0] = j.pitch; else if (Math.abs(j.pitch - e[0]) > 0.1) { if (e[1]) nods += 1; e[1] = Math.sign(j.pitch - e[0]); e[0] = j.pitch; }
      });
    }
    return { state: JSON.stringify(st), nods: nods / man, fast };
  };
  const a = go(true), b = go(false); assert.equal(a.state, b.state); assert.ok(a.fast * TICK_HZ < 10.1, `${a.fast * TICK_HZ} rad/s`); assert.ok(a.nods < 35, `${a.nods.toFixed(1)} a minute`);
});

test('the entrance: he comes with his eyes on the ground and lifts them to us; every joint number is copied', () => {
  const m = createMan(buildDB().cards[0]); m.film('walk', -0.6); const low = m.j.pitch; m.film('walk', 0.5); assert.ok(low < -0.15 && m.j.pitch > low + 0.15, `${low} ${m.j.pitch}`);
  m.stand(1, { up: 0 }); const a = m.j.pitch; m.stand(1.01, { up: 1 }); assert.ok(a < -0.3 && m.j.pitch > -0.05); let last = null; for (let t = 1.1; t < 6; t += 1 / 60) { m.stand(t, { up: 1 }); if (last !== null) assert.ok(Math.abs(m.j.pitch - last) < 0.02); last = m.j.pitch; }
});

/* ------------------------------------------------------------------ light and shade */

globalThis.Path2D = globalThis.Path2D || class { moveTo() {} lineTo() {} quadraticCurveTo() {} ellipse() {} arc() {} closePath() {} };
function brush() {
  const log = { paint: 0, dark: 0, soft: 0, points: 0 }, o = {};
  return [new Proxy(o, { get: (t, k) => (k in t ? t[k] : (...a) => { if (k === 'stroke' || k === 'fill') { log.paint += 1; if (/^rgba/.test(k === 'stroke' ? t.strokeStyle : t.fillStyle)) log.dark += 1; } if (/Gradient$/.test(k)) { log.soft += 1; assert.ok(a.every(Number.isFinite)); return { addColorStop(p, c) { assert.ok(p >= 0 && p <= 1 && /^rgba\([\d.,]+\)$/.test(c), c); } }; } if (k === 'moveTo' || k === 'lineTo') { log.points += 1; assert.ok(a.every(Number.isFinite)); } return undefined; }), set: (t, k, v) => { t[k] = v; return true; } }), log];
}
const print = (px, fine = true, id = 'KH') => { const [c, log] = brush(), look = lookOf('m1', 1, false), j = joints(); solve(poseOf({ lean: 0.3, turn: 0.4 }), 50, 50, 1.2, j, look); drawMan(c, j, inksOf(id), look, 7, px, fine); return log; };
test('light, shade and soft shadows are not in the game: one flat shadow for all, no veil on a body, close by or far off', () => {
  assert.equal(lit.on, false); for (const px of [3, 9, 12, 40, 90]) { assert.equal(print(px).dark + print(px).soft, 0); assert.equal(shadowsAt(px, true), SHADOWS.flat); } assert.deepEqual(SHADOWS.flat, [[1, 0.4, 99]]);
});

test('switched on (lit.on) the body has a lit and a shaded side: veils in match size, soft light close by, nothing far off or on a slow machine', () => {
  lit.on = true; try {
  assert.ok(print(9).dark >= 6 && print(9).soft <= 1); assert.ok(print(40).soft >= 6); assert.equal(print(3).dark + print(3).soft, 0); assert.equal(print(40, false).dark + print(40, false).soft, 0);
  for (const id of ['DT', 'KH', 'SY', 'KL', 'PP', 'GKme']) assert.ok(print(12, true, id).paint <= 80, `${id} ${print(12, true, id).paint}`);
  } finally { lit.on = false; }
});

test('and a shadow is darkest at the feet and pale at the head; who is in the air leaves the dark ones, his shadow parts from him', () => {
  const sum = (l) => 1 - l.reduce((a, [, d]) => a * (1 - d), 1); for (const l of [SHADOWS.far, SHADOWS.near]) { assert.ok(sum(l) < 0.47 && sum(l.filter((q) => q[2] > 2)) < 0.25); for (let i = 1; i < l.length; i++) assert.ok(l[i][0] < l[i - 1][0] && l[i][2] <= l[i - 1][2]); }
  const count = (up, top) => { const [c, log] = brush(), j = joints(); solve(poseOf({ hz: 0.9 + up, lz: up, rz: up }), 50, 50, 1.2, j); shadeMan(c, j, top); return log.points; };
  assert.ok(count(0, 0.24) > 4 && count(0.5, 0.24) === 0 && count(0.5, 99) === count(0, 99)); assert.ok(SHADE_W > 0 && JOINT.HEAD === 3 && FIELD.w > 0);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
