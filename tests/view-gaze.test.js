// Where the men of the match look (view/gaze.js) and how a neck gets there: quick, soft, never out over the own back, no two in step, the same in a replay.
// node tests/view-gaze.test.js
import assert from 'node:assert/strict';
import { FIELD, N, TICK_HZ, createMatch, frameOf, liveTeam, step } from '../game/live-sim.js';
import { Actors } from '../game/view/actors.js';
import { NECK, SEES, aheadOf, chanceOf } from '../game/view/gaze.js';
import { Tape } from '../game/view/tape.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), headOf = (m) => Math.atan2(m.j.hy, m.j.hx), S = SEES;
const team = (c) => liveTeam({ name: c, formation: '231', players: Array.from({ length: N }, (_, i) => ({ id: `${c}01-${i}`, name: `${c}${i}`, pos: 'MF', ovr: 86 })) });
const TEAMS = [team('KH'), team('SY')];
const frame = (tick, set = {}, ball = {}, more = {}) => ({
  tick, phase: 'play', ctl: [0, N], next: [-1, -1], drb: [1, 1], goals: [], score: [0, 0], events: [], story: 0,
  ball: { x: 78, y: 95, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1, ...ball },
  players: Array.from({ length: 2 * N }, (_, i) => ({ x: 12 + (i % N) * 21, y: i < N ? 8 : 96, vx: 0, vy: 0, dir: i < N ? 0 : Math.PI, run: 1, act: null, ...(set[i] || {}) })), ...more,
});
/** A film of s seconds, at(t) = the frame's [men, ball, more]; each(A, t) after every picture. */
function film(s, at, each, hz = 60) { const A = new Actors(); A.setTeams(TEAMS); for (let i = 0; i <= Math.round(s * hz); i++) { const t = i / hz; A.update(frame(t * 60, ...at(t)), 7 * i); each(A, t, i); } return A; }
/** Real matches, computer against computer. */
function play(seed, s, each) {
  const st = createMatch({ home: TEAMS[0], away: TEAMS[1], seed, ai: [true, true] }), A = new Actors(); A.setTeams(TEAMS); let ph = '';
  for (let i = 0; i < s * TICK_HZ; i++) { step(st, []); const f = frameOf(st), cut = f.phase === 'ready' && ph !== 'ready'; ph = f.phase; A.update(f, 0); each(A, f, cut); }
}

test('in two matches: no neck is quicker than a neck, nobody looks out over his own back, a look is held, no head trembles', () => {
  let all = 0, quick = 0, back = 0, early = 0, looks = 0, shakes = 0, most = 0;
  for (const seed of [4, 17]) {
    const was = [];
    play(seed, 60, (A, f, cut) => A.men.forEach((m, k) => {
      const h = headOf(m), g = m.eyes, o = was[k], q = was[k] = { h, sees: g.sees, who: g.who, since: g.since, x: m.x, y: m.y, turns: o && !cut ? o.turns : [], v: 0 };
      assert.ok(Number.isFinite(h + m.see + g.twist)); if (!o || cut || Math.hypot(m.x - o.x, m.y - o.y) > 2) return;
      const d = wrap(h - o.h), v = d * TICK_HZ; q.v = v; all += 1; most = Math.max(most, Math.abs(v)); if (Math.abs(v) > NECK.top + 0.6) quick += 1;
      if (!m.lies && m.rise >= 9 && Math.abs(wrap(h - m.j.chest)) > 1.65) back += 1;
      if (g.sees !== o.sees || g.who !== o.who) { looks += 1; if (o.since < NECK.holds - 0.02 && !m.act && !m.gk) early += 1; }
      // (a head that goes to and fro: three quick turns, each the other way, in .6 s. The men of the match turn on the spot: before gaze.js it was five a minute, with half as many looks)
      const T = q.turns; if (Math.abs(v) > 1 && (!T.length || T[T.length - 1].s !== Math.sign(v))) { T.push({ s: Math.sign(v), t: f.tick, d: 0 }); if (T.length > 4) T.shift(); } if (T.length) T[T.length - 1].d += Math.abs(d);
      if (T.length === 4 && !T[3].told && T[3].d > 0.12) { T[3].told = 1; if (T[1].d > 0.12 && T[2].d > 0.12 && f.tick - T[1].t < 0.6 * TICK_HZ) shakes += 1; }
    }));
  }
  const min = all / TICK_HZ / 60; assert.ok(most < 10.05, `${most} rad/s`); assert.ok(quick / all < 0.02, `quicker than by itself ${quick / all}`); assert.ok(back / all < 0.015, `over his back ${back / all}`);
  assert.ok(early / looks < 0.06, `${early} of ${looks} looks cut short`); assert.ok(shakes / min < 7, `${(shakes / min).toFixed(1)} shakes a minute`);
});

test('a turn begins quickly and lands softly; a small one is slower than a large one', () => {
  const peak = (y) => { const v = []; let h = null; film(2.4, (t) => [{ 1: { x: 60, y: 50, dir: Math.PI / 2 } }, t < 1.2 ? { x: 60, y: 56 } : { x: 60 + y, y: 56 }], (A) => { const a = headOf(A.men[1]); if (h !== null) v.push(Math.abs(wrap(a - h)) * 60); h = a; }); const l = v.slice(72), top = Math.max(...l); return { top, at: l.indexOf(top), end: l.findIndex((x, i) => i > l.indexOf(top) && x < 0.1 * top) }; };
  const small = peak(3), large = peak(12); assert.ok(small.top < 0.6 * large.top && large.top > 2.2 && large.top < 9, `${small.top} ${large.top}`); assert.ok(large.at < large.end - large.at, `quickest at ${large.at}, still at ${large.end}`);
});

test('without the ball: his eyes are on it most of the time, over his shoulder every 2 to 5 seconds, and the men do not do it in step', () => {
  const first = Array.from({ length: 2 * N }, () => []), on = Array(2 * N).fill(0), was = []; let k = 0;
  film(40, () => [{}, { x: 78, y: 52, owner: 6 }], (A, t) => { k += 1; A.men.forEach((m, i) => { const s = m.eyes.sees; if (s === S.BALL) on[i] += 1; if ((s === S.BACK || s === S.FOE) && was[i] !== s && was[i] !== S.BACK) first[i].push(t); was[i] = s; }); });
  for (let i = 0; i < 2 * N; i++) if (i % N !== N - 1) { assert.ok(on[i] / k > 0.5 && on[i] / k < 0.95, `man ${i}: ${on[i] / k}`); assert.ok(first[i].length >= 7 && first[i].length <= 22, `man ${i}: ${first[i].length} looks in 40 s`); }
  const all = first.flat().sort((a, b) => a - b); let most = 0; for (const t of all) most = Math.max(most, all.filter((q) => q >= t && q < t + 0.1).length); assert.ok(most <= 4, `${most} at once`);
});

test('the keeper has the ball in his eyes all the time, in a dive too', () => {
  let all = 0, off = 0, dives = 0; play(9, 75, (A, f) => { if (f.phase !== 'play') return; for (const i of [N - 1, 2 * N - 1]) { const m = A.men[i], B = A.ball, x = B.x - m.x, y = (B.y - m.y) / 0.5; if (f.ball.owner === i) continue; assert.equal(m.eyes.sees, S.BALL); if (m.act && m.act.kind === 'dive') dives += 1; if (m.act || m.lies || m.rise < 9 || Math.hypot(x, y) < 5) continue; all += 1; if (Math.abs(wrap(headOf(m) - Math.atan2(y, x))) > 0.5) off += 1; } });
  assert.ok(all > 5000 && off / all < 0.04, `${off} of ${all}`); assert.ok(dives >= 0);
});

test('with the ball: down at it on the touch, up between; the man a hand would pass to is looked at; the head is down at the kick and goes after the ball then', () => {
  const seen = new Set(), who = new Set(); let down = 0, k = 0;
  film(12, (t) => [{ 1: { x: 20 + 6 * t, y: 50, vx: 6, dir: 0 }, 3: { x: 40 + 6 * t, y: 30, vx: 6, dir: 0 } }, { x: 21 + 6 * t, y: 50, vx: 6, owner: 1 }, { ctl: [1, N], next: [3, -1] }], (A, t) => { if (t < 1) return; const g = A.men[1].eyes; k += 1; seen.add(g.sees); if (g.sees === S.MATE) who.add(g.who); if (g.sees === S.FEET) down += 1; });
  assert.ok(down / k > 0.25 && down / k < 0.6, `down ${down / k}`); assert.ok(seen.has(S.MATE) && who.has(3), [...seen].join()); 
  const at = {}; film(2, (t) => { const s = t - 1.2, act = s >= 0 && s < 0.45 ? { kind: 'shot', t: s, len: 0.45, hit: 0.083, dir: 0, v: 0 } : null, gone = Math.max(0, s - 0.083); return [{ 1: { x: 60, y: 50, dir: 0, act } }, gone ? { x: 61 + 30 * gone, y: 50, vx: 30, z: 5 * gone } : { x: 61, y: 50, owner: 1 }]; }, (A, t) => { const m = A.men[1]; at[t.toFixed(2)] = [m.eyes.sees, m.j.pitch]; });
  assert.equal(at['1.28'][0], S.FEET); assert.equal(at['1.38'][0], S.FEET); assert.ok(at['1.38'][1] < -0.12, `${at['1.38'][1]}`); assert.equal(at['1.60'][0], S.BALL); assert.ok(at['2.00'][1] > at['1.38'][1] + 0.1, 'up after the flight');
});

test('a replay knows what comes: the goal and then the ball before a shot, his man before a pass', () => {
  const ev = [{ name: 'pass', actor: 2, tick: 100 }, { name: 'touch', actor: 1, tick: 160 }, { name: 'shot', actor: 1, tick: 220 }];
  assert.deepEqual(aheadOf(ev, 70), { i: 2, s: 0.5, shot: false, to: 1 }); assert.deepEqual(aheadOf(ev, 190), { i: 1, s: 0.5, shot: true, to: -1 }); assert.equal(aheadOf(ev, 230), null);
  const saw = []; film(2, (t) => [{ 1: { x: 120, y: 50, dir: 0 } }, { x: 121, y: 50, owner: 1 }, { ahead: { i: 1, s: 1.9 - t, shot: true, to: -1 } }], (A) => { const s = A.men[1].eyes.sees; if (saw[saw.length - 1] !== s) saw.push(s); }); assert.deepEqual(saw.slice(-2), [S.GOAL, S.FEET]);
});

test('after a chance that was missed: he who had it sees the goal, then the ground, his mates look at him', () => {
  const ev = { n: 1, name: 'miss', actor: 1, other: -1, extra: 20, tick: 60 }, saw = [], mates = new Set();
  film(4, (t) => [{ 1: { x: 120, y: 50, dir: 0 } }, t < 1 ? { x: 150, y: 50 } : { x: 157, y: 30 }, { events: t < 1 ? [] : [ev] }], (A, t) => { const s = A.men[1].eyes.sees; if (t > 1.1 && saw[saw.length - 1] !== s) saw.push(s); for (const m of A.men) if (m.eyes.sees === S.MAN && m.eyes.who === 1) mates.add(m.i); });
  assert.ok(saw.indexOf(S.GOAL) >= 0 && saw.indexOf(S.GROUND) === saw.indexOf(S.GOAL) + 1, saw.join()); assert.ok(mates.size >= 2 && [...mates].every((i) => i < N), [...mates].join()); assert.equal(chanceOf(frame(300, {}, {}, { events: [ev] })), null);
});

test('in slow motion and on a quick screen he looks as he did, whatever the clock on the wall says', () => {
  const at = (t) => [{ 1: { x: 30 + 5 * t, y: 50 + 6 * Math.sin(t), vx: 5, vy: 6 * Math.cos(t), dir: Math.atan2(6 * Math.cos(t), 5) }, 8: { x: 60, y: 60, dir: 3 } }, { x: 60 + 20 * Math.sin(t * 0.9), y: 40, vx: 18 * Math.cos(t * 0.9), owner: 4 }];
  const run = (hz) => { const l = []; film(9, at, (A, t, i) => { if (i % (hz / 10) === 0) l.push(A.men.map((m) => [headOf(m), m.j.pitch])); }, hz); return l; };
  const a = run(60), b = run(240); let most = 0, sum = 0, k = 0; a.forEach((l, i) => l.forEach((q, m) => { const d = Math.abs(wrap(q[0] - b[i][m][0])); most = Math.max(most, d); sum += d; k += 1; })); assert.ok(sum / k < 0.02 && most < 0.35, `mean ${sum / k}, most ${most}`);
  const st = createMatch({ home: TEAMS[0], away: TEAMS[1], seed: 5, ai: [true, true] }), tape = new Tape(); for (let i = 0; i < 600; i++) { step(st, []); const f = frameOf(st); if (f.phase === 'play') tape.keep(f); }
  const film2 = (now) => { const A = new Actors(); A.setTeams(TEAMS); for (let t = tape.from; t < tape.to; t += 0.4) A.update(tape.frame(t), now(t)); return A.men.map(headOf); }; assert.deepEqual(film2((t) => t * 40), film2(() => 5));
});

test('the eyes change nothing in the match', () => {
  const go = (draw) => { const st = createMatch({ home: TEAMS[0], away: TEAMS[1], seed: 23, ai: [true, true] }), A = new Actors(); A.setTeams(TEAMS); for (let i = 0; i < 25 * TICK_HZ; i++) { step(st, []); if (draw) { const f = frameOf(st), s = JSON.stringify(f); A.update(f, i); assert.equal(JSON.stringify(f), s); } } return JSON.stringify(st); }; assert.equal(go(true), go(false)); assert.ok(FIELD.w > 0);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
