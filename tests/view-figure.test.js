// The footballers of the match (view/figure.js, view/moves.js, view/actors.js) and the canvas they stand on (view/match-view.js),
// without a browser: a context that only counts. node tests/view-figure.test.js
import assert from 'node:assert/strict';
import { FIELD, N } from '../game/live-sim.js';
import { INK, LAB, PAPER } from '../game/palette.js';
import { Actors, share, stride } from '../game/view/actors.js';
import { SEES } from '../game/view/gaze.js';
import { BALL_PX, BALL_R, JOINT, KIT, KY, KZ, MAN, drawMan, inksOf, joints, lookOf, poseOf, solve } from '../game/view/figure.js';
import { createMatchView } from '../game/view/match-view.js';
import { SHOW_NAMES, MOVE_NAMES, lay } from '../game/view/moves.js';
import { demoFeed } from './tools/demo-feed.mjs';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

const HZ = 60, feed = demoFeed(), KICKS = ['pass', 'long', 'shot', 'finesse', 'volley'];
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** A frame in which only man 1 does something: he stands at (x, y) and goes with (vx, vy). */
const frame = (tick, set = {}, more = {}) => ({
  tick, phase: 'play', ctl: [0, N], next: [-1, -1], drb: [1, 1], goals: [], score: [0, 0], events: [], story: 0,
  ball: { x: 78, y: 95, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1 },
  players: Array.from({ length: 2 * N }, (_, i) => ({ x: 12 + (i % N) * 21, y: i < N ? 8 : 96, vx: 0, vy: 0, dir: i < N ? 0 : Math.PI, run: 1, act: null, ...(set[i] || {}) })), ...more,
});
/** Man 1 goes his way: at(t) = [x, y, vx, vy, dir]; every picture is given to `each`. */
function walk(seconds, at, each) {
  const A = new Actors(); A.setTeams(feed.teams);
  for (let i = 0; i <= seconds * HZ; i++) { const [x, y, vx, vy, dir] = at(i / HZ); A.update(frame(i, { 1: { x, y, vx, vy, dir } }), (i * 1000) / HZ); each(A, A.men[1], i / HZ); }
  return A;
}
const leapOf = (a, b) => { let d = 0; for (let k = 0; k < a.x.length; k++) d = Math.max(d, Math.hypot(b.x[k] - a.x[k] - (b.mx - a.mx), b.y[k] - a.y[k] - (b.my - a.my))); return d; };
const still = (m) => ({ x: Array.from(m.j.x), y: Array.from(m.j.y), mx: m.x, my: m.y });

/* ------------------------------------------------------------------ who looks how */

test('a colleague looks the same in every match; in a team there are several cuts of hair and builds', () => {
  assert.deepEqual(lookOf('p12', 3, false), lookOf('p12', 3, false));
  for (const team of [0, 1, 2, 3, 4, 5]) {
    const men = Array.from({ length: N }, (_, i) => lookOf(`c${team * 31 + i * 7}`, i, i === N - 1));
    assert.ok(new Set(men.map((m) => m.hair)).size >= 3, `hair: ${men.map((m) => m.hair)}`);
  }
  const builds = new Set(Array.from({ length: 60 }, (_, i) => { const l = lookOf(`x${i}`, i % 6, false); return `${l.tall}/${l.wide}`; }));
  assert.ok(builds.size >= 3);
  for (let i = 0; i < 60; i++) { const l = lookOf(`x${i}`, i % 6, false); assert.ok(l.tall * MAN > 6 && l.tall * MAN < 6.8 && l.wide > 0.9 && l.wide < 1.15); }
});

test('two sides are told apart by brightness alone, each number reads on its shirt, shorts are not the shirt', () => {
  // (as the eye sees a shirt from afar: its cloth and its print together, and the shorts under it)
  const INKED = { stripes: 0.4, hoops: 0.41, sash: 0.3, halves: 0.5 }, grey = (id) => { const k = KIT[id], p = INKED[k.pat] || 0; return (lum(k.shirt) * (1 - p) + lum(k.ink) * p) * 0.72 + lum(k.shorts) * 0.28; };
  for (const id of ['KH', 'SY', 'KL', 'PP']) {
    const r = (grey('DT') + 0.05) / (grey(id) + 0.05); assert.ok(r > 1.6, `${id} beside mine: ${r.toFixed(2)}`); assert.equal(KIT[id].shirt, LAB[id]);
    assert.ok(ratio(KIT[id].shorts, KIT[id].shirt) > 2.5);
    assert.equal(KIT[id].rim, INK, 'a paper number on a coloured shirt has a black rim');
  }
  assert.ok(ratio(KIT.DT.num, KIT.DT.shirt) > 7 && ratio(KIT.GKme.num, KIT.GKme.shirt) > 4.5 && ratio(KIT.GKopp.num, KIT.GKopp.shirt) > 4.5);
  assert.equal(new Set(['DT', 'KH', 'SY', 'KL', 'PP'].map((id) => KIT[id].pat)).size, 5, 'five labs, five patterns');
  // a keeper is nobody else: his own shirt, and gloves
  const shirts = ['DT', 'KH', 'SY', 'KL', 'PP'].map((id) => KIT[id].shirt);
  for (const id of ['GKme', 'GKopp']) { assert.ok(KIT[id].gloves && !shirts.includes(KIT[id].shirt)); assert.ok(shirts.every((s) => s !== KIT[id].shirt)); }
  assert.notEqual(KIT.GKme.shirt, KIT.GKopp.shirt);
  // a shirt of another colour keeps the lab's pattern, and its own socks go with it
  assert.equal(inksOf('KH', '#2f6fbd').pat, 'stripes'); assert.equal(inksOf('KH', '#2f6fbd').socks[0], '#2f6fbd');
});

/* ------------------------------------------------------------------ steps */

test('a foot that is down stays on its blade of grass: at any speed at least half of the pictures have one', () => {
  for (const v of [4.5, 6, 8, 11, 13]) for (const dir of [0, 0.7, -1.4, 2.6]) {
    let yes = 0, all = 0, last = null;
    walk(3, (t) => [30 + v * Math.cos(dir) * t, 51 + v * Math.sin(dir) * t, v * Math.cos(dir), v * Math.sin(dir), dir], (A, m, t) => {
      const now = A.footprints(1); if (last && t > 0.6) { all += 1; if (now.some((q, s) => Math.hypot(q[0] - last[s][0], q[1] - last[s][1]) * HZ < 0.2 * v)) yes += 1; } last = now;
    });
    assert.ok(yes / all >= 0.6, `${v} m/s, ${dir} rad: ${Math.round((100 * yes) / all)} %`);
  }
});

test('steps come from the ground he covers, not from the clock', () => {
  let own = 1;   // (every man has a length of step of his own)
  const count = (v, metres) => { let steps = 0, was = [true, true]; walk(metres / v, (t) => [20 + v * t, 51, v, 0, 0], (A, m) => { own = m.way.step; m.feet.forEach((ft, s) => { if (ft.on && !was[s]) steps += 1; was[s] = ft.on; }); }); return steps; };
  for (const v of [5, 9, 13]) { const got = count(v, 60), want = (2 * 60) / (stride(v) * own); assert.ok(Math.abs(got - want) <= 2, `${v} m/s: ${got} steps for ${want.toFixed(1)}`); }
  assert.ok(stride(13) > 2 * stride(3) && share(3) > 0.5 && share(13) < 0.35);
  // who stands does not step at all
  let steps = 0; walk(3, () => [60, 51, 0, 0, 0.4], (A, m, t) => { if (t > 0.5 && m.feet.some((ft) => !ft.on)) steps += 1; });
  assert.equal(steps, 0);
});

test('he leans into a start, against a stop, and turns over several pictures', () => {
  const lean = (at, t0, t1) => { let lo = 9, hi = -9; walk(t1, at, (A, m, t) => { if (t >= t0) { lo = Math.min(lo, m.p[3]); hi = Math.max(hi, m.p[3]); } }); return [lo, hi]; };
  const go = (v0, v1, t0, d) => (t) => { const u = Math.max(0, Math.min(1, (t - t0) / d)), v = v0 + (v1 - v0) * u, x = v0 * Math.min(t, t0) + (t > t0 ? v0 * Math.min(d, t - t0) + ((v1 - v0) * Math.min(d, t - t0) * u) / 2 + v1 * Math.max(0, t - t0 - d) : 0); return [30 + x, 51, v, 0, 0]; };
  const even = lean(go(9, 9, 9, 1), 0.8, 1.6), start = lean(go(0, 12, 0.5, 0.35), 0.5, 0.9), brake = lean(go(12, 0, 0.8, 0.35), 0.8, 1.2);
  assert.ok(start[1] > even[1] + 0.12, `start ${start[1].toFixed(2)} against ${even[1].toFixed(2)}`);
  assert.ok(brake[0] < even[0] - 0.2, `brake ${brake[0].toFixed(2)} against ${even[0].toFixed(2)}`);
  // a half turn at once in the match: more than eight pictures on the way, none of them a flip
  const turn = []; walk(1.4, (t) => [60, 51, 0, 0, t < 0.7 ? 0 : Math.PI], (A, m) => turn.push(m.a));
  const d = turn.slice(1).map((a, i) => Math.abs(a - turn[i])); assert.ok(Math.max(...d) < 0.24 && d.filter((v) => v > 0.02).length >= 8);
});

/* ------------------------------------------------------------------ the acts of the demo feed */

test('at the contact of a kick the boot is at the ball, of a header the head, of a save the gloves', () => {
  const A = new Actors(); A.setTeams(feed.teams); const J = JOINT, met = {};
  for (const f of feed.frames) {
    A.update(f, (f.tick * 1000) / feed.hz);
    f.players.forEach((p, i) => {
      const a = p.act; if (!a || !(a.hit > 0) || Math.abs(a.t - a.hit) > 0.5 / feed.hz) return;
      const m = A.men[i], B = A.ball, at = (k) => Math.hypot(m.j.x[k] - B.X, m.j.y[k] - B.Y), foot = m.left ? [J.LT, J.LB, J.LC] : [J.RT, J.RB, J.RC];
      const d = KICKS.includes(a.kind) || a.kind === 'punt' ? Math.min(...foot.map(at)) : a.kind === 'header' ? at(J.HEAD) : a.kind === 'dive' || a.kind === 'punch' ? Math.min(at(J.LH), at(J.RH)) : -1;
      if (d >= 0) (met[a.kind] = met[a.kind] || []).push(d);
    });
  }
  for (const k of KICKS) assert.ok(met[k] && met[k].length, `the feed has no ${k}`);
  const worst = (k) => Math.max(...met[k]);
  for (const k of KICKS) assert.ok(worst(k) <= BALL_R + 0.75, `${k}: ${worst(k).toFixed(2)} m`);
  assert.ok(worst('header') <= BALL_R + 0.75, `header ${worst('header').toFixed(2)}`);
  assert.ok(Math.min(...met.dive) <= BALL_R + 0.6 && worst('punch') <= BALL_R + 0.8, `dive ${met.dive.map((d) => d.toFixed(2))}, punch ${worst('punch').toFixed(2)}`);
});

test('nothing snaps: no part of a body goes further than an arm can fly between two pictures', () => {
  const A = new Actors(); A.setTeams(feed.teams); let last = null, was = null, all = 0, far = 0, most = 0, calm = 0, at = '';
  for (const f of feed.frames) {
    A.update(f, (f.tick * 1000) / feed.hz); const now = A.men.map(still);
    if (last && f.tick - was.tick < 3 && f.phase === was.phase) now.forEach((s, i) => {
      if (Math.hypot(s.mx - last[i].mx, s.my - last[i].my) > 1.5) return;
      const d = leapOf(last[i], s), m = A.men[i]; all += 1; if (d > 0.7) far += 1; if (d > most) { most = d; at = `${(f.tick / 60).toFixed(2)} s, man ${i} ${m.name}`; }
      if (!f.players[i].act && !was.players[i].act && !m.lies && m.rise >= 9 && !m.guess && f.phase === 'play') calm = Math.max(calm, d);
    });
    last = now; was = { tick: f.tick, phase: f.phase, players: f.players };
  }
  assert.ok(most < 2.3, `${most.toFixed(2)} m at ${at}`); assert.ok(far / all < 0.006, `${((100 * far) / all).toFixed(2)} % of the pictures`);
  assert.ok(calm < 1.6, `running and standing: ${calm.toFixed(2)} m`);
});

test('every act has an attitude of its own; a pass, a long ball, a shot, a volley and a header differ at sight', () => {
  const at = (name, u) => { const p = poseOf(); lay(name, u, p); return joints() && solve(p, 0, 0, 0, joints()); };
  const apart = (a, b) => { let d = 0; for (let k = 0; k < a.x.length; k++) d = Math.max(d, Math.hypot(a.x[k] - b.x[k], a.y[k] - b.y[k])); return d; };
  const kinds = ['pass', 'long', 'shot', 'volley', 'header'];
  for (let i = 0; i < kinds.length; i++) for (let k = i + 1; k < kinds.length; k++) {
    const d = Math.max(...[-0.45, 0, 0.3].map((u) => apart(at(kinds[i], u), at(kinds[k], u)))); assert.ok(d > 1.1, `${kinds[i]} and ${kinds[k]}: ${d.toFixed(2)} m`);
  }
  assert.ok(MOVE_NAMES.length >= 20 && SHOW_NAMES.length >= 9, `${MOVE_NAMES.length} acts, ${SHOW_NAMES.length} ways to be glad or sad`);
});

/* ------------------------------------------------------------------ where they stand on the picture */

test('a steered man out of breath bends forward and breathes harder; the breath never jumps while it changes', () => {
  // (the match has gone on for minutes: a breath tied to the clock would leap with every change of its speed)
  const run = (left) => {
    const A = new Actors(), m = A.men[0], chest = []; A.setTeams(feed.teams);
    for (let i = 0; i < 7 * HZ; i++) { A.update(frame(i, {}, { ctl: [0, 7], sta: [i < HZ ? 1 : left, 1] }), 200000 + i * 1000 / HZ); chest.push(m.j.y[JOINT.CHEST] - m.y); }
    const late = chest.slice(-4 * HZ), step = Math.max(...chest.slice(HZ / 2).map((v, i, l) => (i ? Math.abs(v - l[i - 1]) : 0)));
    return { step, span: Math.max(...late) - Math.min(...late), bent: m.j.x[JOINT.HEAD] - m.j.x[JOINT.HIPS] };
  };
  const fresh = run(1), spent = run(0);
  assert.ok(fresh.span > 0.03, `who stands breathes: ${fresh.span}`);
  assert.ok(spent.span > 1.8 * fresh.span && spent.bent > fresh.bent + 0.2, `${spent.span} ${fresh.span}, bent ${spent.bent} ${fresh.bent}`);
  assert.ok(spent.step < 0.025, `a step of ${spent.step} m`);
});
test('two men on one spot are drawn apart, never far from where they are; who has the ball stays where he is', () => {
  const run = (owner) => { const A = new Actors(); A.setTeams(feed.teams); for (let i = 0; i < 90; i++) A.update(frame(i, { 1: { x: 60, y: 50 }, 8: { x: 60.4, y: 50.2 } }, { ball: { ...frame(0).ball, x: owner < 0 ? 78 : 61, y: owner < 0 ? 95 : 50, owner } }), i * 16.7); return A; };
  for (const owner of [-1, 1, 8]) {
    const A = run(owner), a = A.men[1], b = A.men[8], d = Math.hypot(a.x - b.x, a.y - b.y);
    assert.ok(d > 2.1, `${d.toFixed(2)} m apart`); assert.ok(Math.hypot(a.ox, a.oy) <= 2.41 && Math.hypot(b.ox, b.oy) <= 2.41);
    if (owner >= 0) assert.ok(Math.hypot(A.men[owner].ox, A.men[owner].oy) < 0.05, 'the man with the ball was moved');
  }
});

test('a keeper goes for a shot while it is on its way, to the side it goes', () => {
  for (const [y, side] of [[46.5, -1], [56, 1]]) {
    const A = new Actors(); A.setTeams(feed.teams); const gk = 2 * N - 1, x0 = 118, v = 34; let first = 0, t = 0;
    for (let i = 0; i < 90; i++) {
      t = i / HZ; const x = x0 + v * t; if (x > 154) break;
      A.update(frame(i, { [gk]: { x: 154, y: 51, dir: Math.PI } }, { ball: { ...frame(0).ball, x, y, z: 0.4, vx: v, vy: 0, owner: -1 } }), i * 16.7);
      const m = A.men[gk]; if (m.act && !first) { first = (154 - x) / v; assert.equal(m.act.kind, 'dive'); assert.equal(Math.sign(Math.sin(m.act.dir)), side); }
    }
    assert.ok(first > 0.1 && first < 0.3, `${first.toFixed(2)} s before the ball`);
    const m = A.men[gk]; assert.ok(side * (m.j.y[JOINT.LH] - m.j.y[JOINT.LB]) > 0 || side < 0, 'his hands are on the side of the ball');
  }
});

test('a dive is seen at its length whichever way it goes, and wherever the keeper looked before', () => {
  for (const gk of [N - 1, 2 * N - 1]) for (const deg of [-90, -110, -60, 0, 60, 90, 115]) for (const look of [-60, 0, 50]) for (const v of [2, 12, 20]) {
    const home = gk < N ? 0 : 180, out = home ? 180 - deg : deg, dir = (out * Math.PI) / 180, A = new Actors(); A.setTeams(feed.teams); let long = 0;
    for (let i = 0; i < 40; i++) {
      const t = (i - 6) / HZ, act = t < 0 ? null : { kind: 'dive', t, len: 0.8, hit: 0.3, dir, v }, x = home ? 150 : 8;
      A.update(frame(i, { [gk]: { x, y: 51, dir: ((home ? 180 - look : look) * Math.PI) / 180, act } }), i * 16.7);
      const j = A.men[gk].j, J = JOINT; if (t > 0.45) long = Math.max(long, Math.hypot(j.x[J.HEAD] - (j.x[J.LB] + j.x[J.RB]) / 2, j.y[J.HEAD] - (j.y[J.LB] + j.y[J.RB]) / 2));
    }
    assert.ok(long > 3.1, `keeper ${gk}, way ${deg}, look ${look}, height ${v}: ${long.toFixed(2)} m from head to boots`);
  }
});

test('whose ball is won by a tackle goes down on a knee every other time, and is up again when he may run', () => {
  const low = (n) => { const A = new Actors(); A.setTeams(feed.teams); let least = 9, end = 0; for (let i = 0; i < 60; i++) { const t = (i - 10) / HZ, act = t < 0 || t > 0.55 ? null : { kind: 'stumble', t, len: 0.55, hit: -1, dir: 0, v: 0 }; A.update(frame(i, { 1: { x: 60, y: 50, act } }, { events: [{ n, tick: 10, name: 'steal', actor: 8, other: 1, x: 60, y: 50, z: 0, power: 0.5, extra: 1 }] }), i * 16.7); const h = A.men[1].p[0]; least = Math.min(least, h); end = h; } return [least, end]; };
  const [a, a1] = low(7), [b, b1] = low(8); assert.ok(a < 0.55 && b > 0.65, `${a.toFixed(2)}, ${b.toFixed(2)}`); assert.ok(a1 > 0.84 && b1 > 0.84);
});

test('after a goal the scorer runs, his team-mates come to him, and the others let their heads hang', () => {
  const A = new Actors(); A.setTeams(feed.teams);
  const who = 1, at = [[120, 50], [138, 47], [112, 30], [104, 70], [70, 40], [66, 62], [5, 51]], act = (i, t) => ({ kind: i < N ? 'cheer' : 'sad', t, len: 2.4, hit: -1, dir: 0, v: i < N ? (i === who ? 0 : 1 + (i % 3)) : 0 });
  const set = (t) => Object.fromEntries(Array.from({ length: 2 * N }, (_, i) => [i, { x: i < N ? at[i][0] : i === 13 ? 154 : 116 + i * 2, y: i < N ? at[i][1] : 24 + (i - N) * 8, act: t < 0 ? null : act(i, t) }]));
  for (let i = 0; i < 160; i++) { const t = (i - 20) / HZ; A.update(frame(i, set(t), t < 0 ? {} : { phase: 'goal', goals: [{ side: 0, slot: who }], ball: { ...frame(0).ball, x: 158.5, y: 50, owner: -1 } }), i * 16.7); }
  const sc = A.men[who], way = A.men.filter((m) => m.side === 0 && m.i !== who && !m.gk).map((m) => [Math.hypot(at[m.i][0] - at[who][0], at[m.i][1] - at[who][1]), Math.hypot(m.x - sc.x, m.y - sc.y)]);
  assert.ok(Math.hypot(sc.x - at[who][0], sc.y - at[who][1]) > 5, 'the scorer stays where he is');
  assert.ok(way.every(([d0, d1]) => d1 < 7 || d1 < d0 - 12) && way.filter((d) => d[1] < 7).length >= 2, way.map((d) => d.map((v) => v.toFixed(0)).join('>')).join(' '));
  for (const m of A.men) if (m.side === 1) assert.equal(m.act.kind, 'sad');
  assert.ok(new Set(A.men.filter((m) => m.side === 0 && !m.gk).map((m) => m.name)).size >= 2, 'all are glad in the same way');
  // the bodies do not lie on each other when they have come together
  const crowd = A.men.filter((m) => m.side === 0 && !m.gk && Math.hypot(m.x - sc.x, m.y - sc.y) < 7); for (const m of crowd) for (const o of crowd) if (m !== o) assert.ok(Math.hypot(m.x - o.x, m.y - o.y) > 1.6, `${m.i} on ${o.i}`);
});

/* ------------------------------------------------------------------ the canvas */

/** A page with canvases that only count what is painted on them. */
function stage(w, h, { brush = true, dpr = 1 } = {}) {
  const log = { paint: 0, text: 0, copies: [] }, el = (tag) => ({
    tag, style: {}, hidden: false, width: 0, height: 0, clientWidth: w, clientHeight: h, children: [], setAttribute() {}, remove() { this.gone = true; }, prepend(...l) { this.children.push(...l); },
    getBoundingClientRect: () => ({ left: 10, top: 20, width: w, height: h }),
    getContext() {
      const own = { canvas: this, measureText: (s) => ({ width: String(s).length * 12 }), getImageData: () => ({ data: new Uint8ClampedArray(4) }), createImageData: (a, b) => ({ data: new Uint8ClampedArray(a * b * 4) }) };
      return this.ctx = this.ctx || new Proxy(own, { get: (o, k) => (k in o ? o[k] : (...a) => { if (k === 'stroke' || k === 'fill' || k === 'fillRect' || k === 'drawImage') log.paint += 1; if (k === 'fillText') log.text += 1; return { addColorStop() {}, setTransform() {} }; }), set: (o, k, v) => { o[k] = v; return true; } });
    },
  });
  const win = { devicePixelRatio: dpr, CanvasRenderingContext2D: brush ? class {} : undefined }, doc = { defaultView: win, createElement: el };
  const box = el('div'); box.ownerDocument = doc; return { box, win, log };
}
globalThis.Path2D = globalThis.Path2D || class { moveTo() {} lineTo() {} quadraticCurveTo() {} ellipse() {} arc() {} rect() {} closePath() {} addPath() {} };

test('without a brush (jsdom) the view stays silent and still says where everybody is', () => {
  const { box, win, log } = stage(1366, 768, { brush: false }), v = createMatchView(box, { me: 0 });
  v.setTeams(feed.teams); for (let i = 0; i < 40; i++) { v.setFrame(feed.frames[200 + i]); v.draw(i * 16.7); }
  const said = win.__ldtView, f = feed.frames[239];
  assert.equal(log.paint, 0); assert.equal(said.drawn().players.length, 2 * N); assert.equal(said.me(), f.ctl[0]);
  said.drawn().players.forEach((p, i) => assert.ok(Math.hypot(p.x - f.players[i].x, p.y - f.players[i].y) < 4.6, `man ${i} is drawn elsewhere`));
  v.destroy(); assert.equal(win.__ldtView, undefined);
});

test('men are at least 58 px tall on a PC and 46 px on a phone, the ball is never smaller than its least size', () => {
  for (const [w, h, least] of [[1366, 768, 58], [1920, 1080, 58], [366, 235, 46], [844, 390, 46]]) {
    const { box, win } = stage(w, h), v = createMatchView(box, { me: 0 }); v.setTeams(feed.teams); v.setFrame(feed.frames[120]); v.draw(0);
    const see = win.__ldtView.view(), size = win.__ldtView.sizes(); assert.ok(see.k * MAN >= least, `${w}x${h}: ${(see.k * MAN).toFixed(1)} px`); assert.ok(size.ball * see.k >= BALL_PX - 0.01); v.destroy();
  }
});

test('a short scene (오늘의 드래프트): the men as tall as asked for, the name of whoever has the ball, and another opponent on the same ground', () => {
  for (const [w, h, man] of [[390, 462, 66], [320, 316, 66], [586, 338, 62], [1048, 720, 84]]) {
    const { box, win, log } = stage(w, h), v = createMatchView(box, { me: -1, man, named: true }); v.setTeams(feed.teams); let named = 0, plain = 0;
    feed.frames.forEach((f, i) => { if (i % 6) return; v.setFrame(f); v.draw((f.tick * 1000) / feed.hz); if (f.phase === 'play' && f.ball.owner >= 0) { plain += 1; if (win.__ldtView.hud().length === 1) named += 1; } });
    assert.ok(win.__ldtView.view().k * MAN >= man - 0.01, `${w}x${h}`); assert.ok(plain > 60 && named >= plain * .97, `${named} of ${plain} named`);
    v.dress([{ id: 'DT', shirt: '#f7f7f2' }, { id: 'KH', shirt: LAB.KH.color || '#19a35b' }]); v.setFrame(feed.frames[240]); const n = log.paint; v.draw(1e6); assert.ok(log.paint > n); v.destroy();
  }
});

test('names, gauges and marks never lie on the ball, over the whole feed', () => {
  for (const [w, h] of [[1366, 768], [390, 420]]) {
    const { box, win } = stage(w, h), v = createMatchView(box, { me: 0 }); v.setTeams(feed.teams); let on = 0, all = 0, straps = 0;
    feed.frames.forEach((f, i) => {
      if (i % 2) return; v.setFrame(f); v.draw((f.tick * 1000) / feed.hz); if (f.phase !== 'play' || i % 6) return;
      const said = win.__ldtView, see = said.view(), b = said.drawn().ball, x = see.stage[0] + (b.x - see.x) * see.k, y = see.stage[1] + (b.y - see.y) * see.k; all += 1; straps += said.hud().length;
      if (said.hud().some(([l, t, bw, bh]) => x > l && x < l + bw && y > t && y < t + bh)) on += 1;
    });
    assert.ok(all > 400 && straps > all, `${straps} marks in ${all} pictures`); assert.ok(on / all < 0.004, `${w}x${h}: ${on} of ${all}`); v.destroy();
  }
});

test('a man costs less than eighty strokes and fills, so that fourteen of them fit into a phone', () => {
  const { box, log } = stage(400, 300), c = box.getContext('2d'), most = [];
  for (const id of ['DT', 'KH', 'SY', 'KL', 'PP', 'GKme']) for (let i = 0; i < 6; i++) {
    const look = lookOf(`m${i}`, i, id === 'GKme'), j = joints(); solve(poseOf(), 50, 50, i, j, { tall: look.tall, wide: look.wide });
    log.paint = 0; drawMan(c, j, inksOf(id), look, 10, 12, true); most.push(log.paint);
  }
  assert.ok(Math.max(...most) <= 80 && Math.min(...most) > 25, `${Math.min(...most)} to ${Math.max(...most)}`);
});

test('the feet of a standing man are where the match has him, his head as high above it as a man is tall', () => {
  const j = joints(); for (const a of [0, 1, 2, 3, 4, 5]) {
    solve(poseOf(), 70, 50, a, j); const J = JOINT, x = (j.x[J.LB] + j.x[J.RB]) / 2, y = (j.y[J.LB] + j.y[J.RB]) / 2 + KZ * j.u * 0.03;
    assert.ok(Math.hypot(x - 70, (y - 50) / KY) < 0.6, `${x.toFixed(2)}, ${y.toFixed(2)}`); const top = 50 - j.y[J.HEAD]; assert.ok(top > 4.8 && top < 6.2 && FIELD.h > 0, `${top.toFixed(2)}`);
  }
});

test('who runs looks along his way and at the ball by turns, through every angle between; who stands watches it but for a glance, who gets it all the time', () => {
  const deg = (r) => (Math.atan2(Math.sin(r), Math.cos(r)) * 180) / Math.PI;
  const eyes = (v, ball, s = 8) => {
    const A = new Actors(), out = []; A.setTeams(feed.teams);
    for (let i = 0; i <= s * 60; i++) { const x = 15 + (v * i) / 60; A.update(frame(i, { 1: { x, y: 50, vx: v, vy: 0, dir: 0 } }, { ball: { ...frame(0).ball, ...ball(x, i / 60) } }), (i * 1000) / 60); const j = A.men[1].j; out.push(deg(Math.atan2(j.hy, j.hx))); }
    return out.slice(30);
  };
  const beside = eyes(7, (x) => ({ x, y: 75, vx: 7 })); let turns = 0, at = 0, step = 0;
  beside.forEach((a, i) => { const now = a > 55 ? 1 : a < 12 ? -1 : 0; if (now && now !== at) { turns += 1; at = now; } if (i) step = Math.max(step, Math.abs(a - beside[i - 1])); });
  assert.ok(turns >= 5 && turns <= 14, `${turns} looks in 7.5 s`); assert.ok(step < 9, `${step.toFixed(1)} degrees in one picture`);
  assert.ok(beside.filter((a) => a > 12 && a < 55).length > turns * 4, 'the way between is seen');
  const stands = eyes(0, () => ({ x: 15, y: 75 }), 20); assert.ok(stands.filter((a) => a > 55).length > 0.6 * stands.length && stands.some((a) => a < 30), 'standing');
  const comes = eyes(7, (x, t) => ({ x, y: 50 + Math.max(2, 14 - 9 * Math.max(0, t - 1)), vx: 7, vy: -9 }), 2); assert.ok(comes.slice(50, 80).every((a) => a > 45), 'a ball that comes to him');
});

test('the man with the ball looks ahead more than down; whose pass it is keeps his eyes on it; no neck turns past the chest we see', () => {
  const go = (v, ball, s) => { const A = new Actors(), out = []; A.setTeams(feed.teams); for (let i = 0; i <= s * 60; i++) { const x = 15 + (v * i) / 60; A.update(frame(i, { 1: { x, y: 50, vx: v, vy: 0, dir: 0 } }, { ball: { ...frame(0).ball, ...ball(x) } }), (i * 1000) / 60); out.push(A.men[1].eyes.sees); } return out.slice(30); };
  const own = go(7, (x) => ({ x: x + 0.6, y: 50, vx: 7, owner: 1 }), 14), ahead = own.filter((e) => e !== SEES.FEET).length / own.length; assert.ok(ahead > 0.55 && ahead < 0.85, `ahead ${ahead.toFixed(2)}`);
  assert.ok(go(12, (x) => ({ x: x + 1, y: 56, vx: 12, to: 1 }), 5).every((e) => e === SEES.BALL), 'his pass beside him');
  // (S to the right of the chest lies on the picture: the chest looks a quarter of a circle from it)
  const p = poseOf({}), j = joints(); let most = 0;
  for (let a = 0; a < 6.3; a += 0.1) for (const l of [-1.35, 0, 1.35]) { p[8] = l; solve(p, 0, 0, a, j); const chest = Math.atan2(-j.sx, j.sy / KY), d = Math.atan2(j.hy, j.hx) - chest, off = Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); most = Math.max(most, off); }
  assert.ok(most < 1.5, `${most.toFixed(2)} rad`);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
