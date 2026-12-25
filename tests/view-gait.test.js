// How the men of the match move (view/gait.js, view/motion.js, view/motion-data.js): feet that hold the grass, a body with a weight, everybody in his own
// way, acts that begin without a jolt - and a match that knows nothing of it. Without a browser. node tests/view-gait.test.js
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { N, createMatch, frameOf, liveTeam, step } from '../game/live-sim.js';
import { Actors } from '../game/view/actors.js';
import { BALL_R, JOINT as J, KY, KZ, AT } from '../game/view/figure.js';
import { fade, share, stride } from '../game/view/gait.js';
import { ownWay, spring } from '../game/view/motion.js';
import { lookOf } from '../game/view/figure.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

const frame = (tick, set = {}, more = {}) => ({
  tick, phase: 'play', ctl: [-1, -1], next: [-1, -1], drb: [1, 1], goals: [], score: [0, 0], events: [], story: 0,
  ball: { x: 78, y: 95, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1 },
  players: Array.from({ length: 2 * N }, (_, i) => ({ x: 12 + (i % N) * 21, y: i < N ? 8 : 96, vx: 0, vy: 0, dir: i < N ? 0 : Math.PI, run: 1, act: null, ...(set[i] || {}) })), ...more,
});
/** Man 1 goes his way: at(t) = { x, y, vx, vy, dir, act }; hz pictures a second. */
function walk(seconds, at, each, { hz = 60, A = new Actors(), more = () => ({}), set = () => ({}) } = {}) {
  for (let k = 0; k <= seconds * hz + 1e-6; k++) { const t = k / hz; A.update(frame(t * 60, { 1: at(t), ...set(t) }, more(t)), t * 1000); each(A, A.men[1], t); } return A;
}
const straight = (v) => (t) => ({ x: 20 + v * t, y: 51, vx: v, vy: 0, dir: 0 });
/** Round and round to his right (on the plan, y down) at v with the pull a. */
const circle = (v, a) => { const r = (v * v) / a, w = v / r; return (t) => ({ x: 78 + r * Math.sin(w * t), y: 51 - r * Math.cos(w * t), vx: v * Math.cos(w * t), vy: v * Math.sin(w * t), dir: w * t }); };
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
const team = (name, k) => liveTeam({ name, formation: '231', players: Array.from({ length: N }, (_, i) => ({ id: `${name}${i}-${k}`, name: `${name}${i}`, ovr: 78 + ((i * 7) % 18) })) });
const TEAMS = [team('A', 1), team('B', 2)];

test('a foot that is down does not slide, and one that comes down has no speed left against the grass', () => {
  for (const v of [2.1, 5, 9, 13]) {
    let was = null, slip = 0; const lands = [];
    walk(4, straight(v), (A, m, t) => {
      const now = m.feet.map((f, s) => ({ on: f.on, x: m.j.x[s ? J.RB : J.LB], X: f.X }));
      if (was && t > 1) now.forEach((o, s) => { if (o.on && was[s].on && o.X === was[s].X) slip = Math.max(slip, Math.abs(o.x - was[s].x) / m.u); else if (o.on && !was[s].on) lands.push(Math.abs(o.x - was[s].x) / m.u); }); was = now;
    });
    assert.ok(slip < 0.03, `${v} m/s: a standing foot goes ${(slip * 100).toFixed(1)} cm of his body in a picture`);
    assert.ok(mean(lands) < 0.07, `${v} m/s: it comes down with ${(mean(lands) * 100).toFixed(1)} cm a picture (the body goes ${((v / 60 / 3.9) * 100).toFixed(1)})`);
  }
});

test('the length of a step fits the ground he covers at every speed, and the time on the ground gets shorter', () => {
  for (let v = 1; v < 15; v += 0.5) { assert.ok(stride(v + 0.5) > stride(v), `${v}`); assert.ok(share(v + 0.5) <= share(v), `${v}`); assert.ok((2 * v) / stride(v) < 4.7 && (2 * v) / stride(v) > 1.4, `${v}: ${((2 * v) / stride(v)).toFixed(2)} steps a second`); }
});

test('into a curve he lies with his whole body: his feet come down outside of it, the more the harder it is', () => {
  const inside = (a) => { const l = [], b = []; walk(2.4, circle(9, a), (A, m, t) => { if (t < 0.8) return; b.push(m.p[AT.tilt]); m.feet.forEach((f) => { if (f.on) l.push(-f.r); }); }); return [mean(l), mean(b)]; };
  const none = inside(0.5), some = inside(12), hard = inside(28);
  assert.ok(some[0] > none[0] + 0.07 && hard[0] > some[0] + 0.05, `feet outside: ${[none, some, hard].map((x) => x[0].toFixed(3))}`); assert.ok(some[1] > 0.1 && hard[1] > some[1] + 0.08, `trunk: ${[none, some, hard].map((x) => x[1].toFixed(3))}`);
});

test('he stops over feet that are before him, with short steps, and is lower then', () => {
  const v = (t) => (t < 1 ? 11 : Math.max(0, 11 - 30 * (t - 1))), x = (t) => (t < 1 ? 11 * t : 11 + 11 * Math.min(t - 1, 0.367) - 15 * Math.min(t - 1, 0.367) ** 2); let low = 9, even = 0, k = 0, ahead = -9;
  walk(1.5, (t) => ({ x: 20 + x(t), y: 51, vx: v(t), vy: 0, dir: 0 }), (A, m, t) => { if (t > 0.5 && t < 1) { even += m.p[AT.hz]; k += 1; } if (t > 1.05 && t < 1.36) { low = Math.min(low, m.p[AT.hz]); m.feet.forEach((f) => { if (f.on) ahead = Math.max(ahead, f.f); }); } });
  assert.ok(low < even / k - 0.05, `hips ${low.toFixed(3)} against ${(even / k).toFixed(3)}`); assert.ok(ahead > 0.3, `a foot ${ahead.toFixed(2)} before him`);
});

test('a shoulder that meets him throws his trunk away from it, a harder one further, and he comes back', () => {
  const push = (v) => { let most = 0, after = 0; const A = new Actors(); for (let k = 0; k < 90; k++) { const t = k / 60, d = Math.max(1.1, 5 - v * t); A.update(frame(k, { 1: { x: 60, y: 51, dir: 0 }, 8: { x: 60, y: 51 + d, vy: d > 1.1 ? -v : 0, dir: -Math.PI / 2 } }), t * 1000); const s = -A.men[1].p[AT.tilt]; most = Math.max(most, s); if (k > 85) after = Math.abs(s); } return [most, after]; };
  const soft = push(3.5), hard = push(9); assert.ok(soft[0] > 0.06 && hard[0] > soft[0] + 0.08 && hard[0] < 0.75, `${soft[0].toFixed(2)}, ${hard[0].toFixed(2)}`); assert.ok(hard[1] < 0.12, `still ${hard[1].toFixed(2)}`);
});

test('everybody has his own way to run, it is always the same, and no caricature', () => {
  const ways = Array.from({ length: 60 }, (_, i) => ownWay(`KH0${i % 9}-${i}`, lookOf(`KH0${i % 9}-${i}`, i % 14, false), 70 + (i % 30))), sd = (k) => { const l = ways.map((w) => w[k]), m = mean(l); return Math.sqrt(mean(l.map((x) => (x - m) ** 2))); };
  assert.deepEqual(ownWay('SY01-2', lookOf('SY01-2', 3, false), 88), ownWay('SY01-2', lookOf('SY01-2', 3, false), 88));
  assert.ok(sd('step') > 0.02 && sd('elbow') > 0.1 && sd('arm') > 0.05 && sd('lean') > 0.02, `${['step', 'elbow', 'arm', 'lean'].map((k) => sd(k).toFixed(3))}`);
  for (const w of ways) { assert.ok(w.step > 0.84 && w.step < 1.17, `step ${w.step}`); assert.ok(Math.abs(w.lean) < 0.13 && w.arm <= 1.35 && w.arm >= 0.7); }
});

test('who waits is alive: he shifts his weight, no two alike; with "reduce motion" there is less of it', () => {
  const life = (calm) => { const A = new Actors({ reduced: () => calm }); A.setTeams(TEAMS); let go = 0; const P = []; for (let k = 0; k < 900; k++) { A.update(frame(k, {}, { phase: 'over' }), k * 16.7); if (k === 600) for (const m of A.men) P.push(Array.from(m.p)); if (k > 300) go += Math.abs(A.men[2].j.x[J.CHEST] - A.last || 0); A.last = A.men[2].j.x[J.CHEST]; } return [go, P]; };
  const [much, P] = life(false), [less] = life(true); assert.ok(much > 0.25, `his chest goes ${much.toFixed(2)} m in ten seconds`); assert.ok(less < much * 0.75, `${less.toFixed(2)} of ${much.toFixed(2)}`);
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) assert.ok(P[a].some((x, k) => Math.abs(x - P[b][k]) > 0.05), `${a} and ${b} stand alike`);
});

test('late in the match everybody is a little heavier, a good one less', () => {
  const at = (clock) => { let m1; walk(1.5, straight(10), (A, m) => { m1 = m; }, { more: () => ({ clock }) }); return m1; };
  assert.equal(at(10).worn, 0); const late = at(149); assert.ok(late.worn > 0.25 && late.worn <= 1, `${late.worn}`); const look = lookOf('a', 1, false); assert.ok(ownWay('a', look, 99).lasts < ownWay('a', look, 72).lasts);
});

/** Man 1 runs at v and strikes the ball away at t0; what each picture shows. */
function strike(kind, v, fast, each, hz = 60) {
  const len = kind === 'pass' ? 0.33 : 0.45, hit = kind === 'pass' ? 0.067 : 0.083, t0 = 1.2, end = 20 + v * t0;
  const x = (t) => 20 + v * Math.min(t, t0 + hit) + v * 0.4 * Math.max(0, Math.min(t - t0 - hit, 0.3));
  walk(2, (t) => ({ x: x(t), y: 51, vx: t < t0 + hit ? v : t < t0 + hit + 0.3 ? v * 0.4 : 0, vy: 0, dir: 0, act: t >= t0 - 1e-6 && t < t0 + len ? { kind, t: t - t0, len, hit, dir: 0, v: 0 } : null }), (A, m, t) => each(A, m, t - t0 - hit),
    { hz, more: (t) => { const u = t - t0 - hit; return { ball: u < 0 ? { x: x(t) + 1, y: 51, z: 0, vx: v, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: 1, to: -1 } : { x: end + v * hit + 1 + fast * u, y: 51, z: 0, vx: fast, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1 } }; } });
}
test('a kick: the other foot stands, the boot is at the ball, the arm of the other side goes with the leg, and he lands on the foot that struck', () => {
  for (const kind of ['pass', 'long', 'shot', 'finesse']) {
    let near = 9, stood = false, high = 0, arm = -9, down = false;
    strike(kind, 7, 24, (A, m, u) => {
      const k = m.left, f = m.feet[k ? 0 : 1], o = m.feet[k ? 1 : 0], B = A.ball; if (Math.abs(u) < 0.5 / 60) { near = Math.min(...(k ? [J.LT, J.LB] : [J.RT, J.RB]).map((q) => Math.hypot(m.j.x[q] - B.X, m.j.y[q] - B.Y))); stood = o.on; }
      if (u > 0 && u < 0.25) { high = Math.max(high, f.z); arm = Math.max(arm, m.p[k ? AT.ra : AT.la]); } if (u > 0.2 && u < 0.5 && f.on) down = true;
    });
    assert.ok(near < BALL_R + 0.75, `${kind}: ${near.toFixed(2)} m from the ball`); assert.ok(stood, `${kind}: no foot under him`); assert.ok(high > (kind === 'pass' ? 0.12 : 0.3), `${kind}: the leg goes up ${high.toFixed(2)}`); assert.ok(arm > 0.2, `${kind}: arm ${arm.toFixed(2)}`); assert.ok(down, `${kind}: he does not land`);
  }
  const leg = (fast) => { let h = 0; strike('shot', 7, fast, (A, m, u) => { if (u > 0 && u < 0.25) h = Math.max(h, m.feet[m.left ? 0 : 1].z); }); return h; };
  assert.ok(leg(30) > leg(13) * 1.15, `hard ${leg(30).toFixed(2)}, soft ${leg(13).toFixed(2)}`);
});

test('nobody sits down at one blow: on his feet his hips never fall by more than 9 cm of his body in a picture', () => {
  const st = createMatch({ home: TEAMS[0], away: TEAMS[1], seed: 21, ai: [true, true] }), A = new Actors(), was = []; A.setTeams(TEAMS); let worst = 0, at = '';
  for (let k = 0; k < 9000; k++) {
    step(st, []); const f = frameOf(st); A.update(f, k * 16.7);
    A.men.forEach((m, i) => { const kind = f.players[i].act?.kind, ok = f.phase === 'play' && !m.lies && m.name !== 'tumble' && !['dive', 'slide', 'fall', 'getup', 'header'].includes(kind), h = m.p[AT.hz]; if (ok && was[i] > 0 && was[i] - h > worst) { worst = was[i] - h; at = `man ${i} picture ${k} ${kind}`; } was[i] = ok ? h : 0; });
  }
  assert.ok(worst < 0.09, `${worst.toFixed(3)} ${at}`);
});

test('a header: his feet are his own until he takes off, then one knee is up and no foot is on the grass, and he comes down on them', () => {
  const act = (t) => (t >= 0.6 && t < 1.5 ? { kind: 'header', t: t - 0.6, len: 0.9, hit: 0.36, dir: 0, v: 21 } : null), S = [];
  walk(2, (t) => ({ ...straight(3)(t), act: act(t) }), (A, m, t) => S.push([t - 0.6, m.feet[0].on || m.feet[1].on, Math.min(m.p[AT.lz], m.p[AT.rz]), Math.abs(m.p[AT.lf] - m.p[AT.rf]), !!m.flew]), { more: (t) => ({ ball: { x: 20 + 3 * 0.96 + 0.4 + 8 * (0.96 - t), y: 51, z: 2.1, vx: -8, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1 } }) });
  const of = (a, b) => S.filter((s) => s[0] >= a && s[0] <= b);
  assert.ok(of(0, 0.07).every((s) => !s[4]), 'off the ground before he jumps'); assert.ok(of(0.3, 0.4).every((s) => s[4] && s[2] > 0.1), 'not off the ground at the ball'); assert.ok(Math.max(...of(0.2, 0.36).map((s) => s[3])) > 0.2, 'both legs hang'); assert.ok(of(0.75, 1.3).every((s) => !s[4]) && of(0.8, 1.3).some((s) => s[1]), 'he does not land');
});

test('an act begins with the speed he has: no part of him changes its speed at one blow', () => {   // (before 2026-12-25: up to 0.52 for a shot at 12 m/s)
  for (const kind of ['pass', 'long', 'shot', 'finesse']) for (const v of [3, 8, 12]) {
    let a = null, b = null, most = 0, k1 = 0;
    strike(kind, v, 24, (A, m, u) => { const c = Float64Array.from(m.p); if (a && u > -0.09 && u < 0.36) for (const k of ['lean', 'tilt', 'turn', 'hz', 'la', 'ra']) { const d = Math.abs(c[AT[k]] - 2 * b[AT[k]] + a[AT[k]]); if (d > most) { most = d; k1 = k; } } a = b; b = c; });
    assert.ok(most < 0.28, `${kind} at ${v} m/s: ${k1} by ${most.toFixed(2)} from one picture to the next`);
  }
});

test('the same on a screen with 60 and with 144 pictures a second', () => {
  const s = [0.3, 2], q = [0.3, 2]; spring(s, 0.1, 15, 0.62, 0.1); for (let i = 0; i < 10; i++) spring(q, 0.1, 15, 0.62, 0.01); assert.ok(Math.abs(s[0] - q[0]) < 1e-9 && Math.abs(s[1] - q[1]) < 1e-8);
  const o = [0.4], w = [-3], o2 = [0.4], w2 = [-3]; fade(o, w, 0, 20, 0.1); for (let i = 0; i < 10; i++) fade(o2, w2, 0, 20, 0.01); assert.ok(Math.abs(o[0] - o2[0]) < 1e-9);
  const lean = (hz) => { const l = []; walk(2, circle(9, 18), (A, m, t) => { if (t > 0.9) l.push(m.p[AT.tilt]); }, { hz }); return mean(l); }, a = lean(60), b = lean(144); assert.ok(Math.abs(a - b) < 0.03, `${a.toFixed(3)} and ${b.toFixed(3)}`);
});

test('whom nobody sees costs less and has his feet in the same places; he comes back into the picture without a jump', () => {
  const run = (hide) => { const L = []; let was = null, jump = 0; walk(3, circle(8, 9), (A, m, t) => { if (hide) m.unseen = t > 0.8 && t < 2; L.push(m.feet.map((f) => [f.on, f.X, f.Y])); const now = [J.LH, J.RH, J.HEAD, J.CHEST].map((k) => [m.j.x[k] - m.x, m.j.y[k] - m.y]); if (was && t > 2) now.forEach((p, i) => { jump = Math.max(jump, Math.hypot(p[0] - was[i][0], p[1] - was[i][1])); }); was = now; }); return [L, jump]; };
  const [a, j0] = run(false), [b, j1] = run(true); assert.deepEqual(a, b); assert.ok(j1 < j0 + 0.35, `${j1.toFixed(2)} against ${j0.toFixed(2)}`);
});

test('the hand is answered as quickly as before: whoever is told to run is seen to go in the very next picture', () => {
  for (let i = 0; i < 2 * N; i++) for (const wait of [40, 95, 170, 260]) {   // (at any moment of his swaying)
    const A = new Actors(); A.setTeams(TEAMS); let at = 0; const y = i < N ? 8 : 96, x0 = 12 + (i % N) * 21, X = (k) => x0 + (k <= 0 ? 0 : 15 * (k / 60) ** 2);
    for (let k = -wait; k <= 1; k++) { A.update(frame(k + wait, { [i]: { x: X(k), y, vx: k > 0 ? (30 * k) / 60 : 0, vy: 0, dir: 0 } }), (k + wait) * 16.7); const m = A.men[i]; if (k === 0) at = m.x; if (k === 1) assert.ok(m.x - at > 0.8 * (X(1) - x0), `man ${i} after ${wait} pictures`); }
  }
});

test('the match does not know of it: the same seed gives the same match, and no frame is changed by being drawn', () => {
  const play = (draw) => { const st = createMatch({ home: TEAMS[0], away: TEAMS[1], seed: 11, ai: [true, true] }), A = draw ? new Actors() : null; if (A) A.setTeams(TEAMS); for (let k = 0; k < 2400; k++) { step(st, []); if (A) { const f = frameOf(st), was = JSON.stringify(f); A.update(f, k * 16.7); assert.equal(JSON.stringify(f), was, `picture ${k}`); } } return JSON.stringify(st); };
  assert.equal(play(true), play(false));
});

test('in a whole match: head on neck, hips where the match has him, nothing without a number', () => {
  const st = createMatch({ home: TEAMS[0], away: TEAMS[1], seed: 5, ai: [true, true] }), A = new Actors(); A.setTeams(TEAMS); let lo = 9, hi = 0; const off = [];
  for (let k = 0; k < 4000; k++) { step(st, []); const f = frameOf(st); A.update(f, k * 16.7); for (const m of A.men) { const j = m.j, d = Math.hypot((j.x[J.HEAD] - j.x[J.NECK]) / m.u, (j.d ? j.d[J.HEAD] - j.d[J.NECK] : 0), j.z[J.HEAD] - j.z[J.NECK]); assert.ok(m.p.every(Number.isFinite), `man ${m.i} picture ${k}`); lo = Math.min(lo, d); hi = Math.max(hi, d); if (!f.players[m.i].act && f.phase === 'play' && !m.lies && m.rise >= 9) off.push(Math.hypot(j.x[J.HIPS] - m.x, 0)); } }
  assert.ok(lo > 0.17 && hi < 0.27, `neck ${lo.toFixed(3)} to ${hi.toFixed(3)}`); assert.ok(mean(off) < 0.3, `hips ${mean(off).toFixed(2)} m beside him`);
});

test('the numbers of the steps are small, say where they come from, and nothing in the game has a name that is not ours', () => {
  const at = new URL('../game/', import.meta.url), file = new URL('view/motion-data.js', at), text = readFileSync(file, 'utf8'); assert.ok(statSync(file).size < 60000, `${statSync(file).size} bytes`);
  const credit = readFileSync(new URL('MOTION-CREDITS.txt', at), 'utf8'); for (const t of [text, credit]) assert.ok(/mocap\.cs\.cmu\.edu/.test(t) && /EIA-0196217/.test(t) && /100STYLE/.test(t) && /CC BY 4\.0/.test(t));
  const word = new RegExp(['hyper', 'motion'].join('[ -]?'), 'i'); for (const dir of ['', 'view/']) for (const f of readdirSync(new URL(dir || './', at))) if (/\.(js|css|html|txt)$/.test(f)) assert.ok(!word.test(readFileSync(new URL(dir + f, at), 'utf8')), dir + f);
});

console.log(`${n} passed, ${bad} failed`); if (bad) process.exitCode = 1;
