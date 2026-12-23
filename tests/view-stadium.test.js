// What the stadium promises (view/ground.js, goal.js, stands.js, places.js, fx.js): grounds on which ball and kits stand out,
// markings in the sizes of Law 1, a net that gives way where it is hit and comes to rest, people who answer what happens, effects
// that stay few and keep still with reduced motion, pictures that stay small. node tests/view-stadium.test.js
import assert from 'node:assert/strict';
import { FIELD } from '../game/live-sim.js';
import { INK, LAB, PAPER } from '../game/palette.js';
import { Fx } from '../game/view/fx.js';
import { FRAME, drawGoal, netHit, netPush, ring } from '../game/view/goal.js';
import { WORLD, clouds, pitchLines } from '../game/view/ground.js';
import { placeOf } from '../game/view/places.js';
import { GRADES, createScenery } from '../game/view/scenery.js';
import { Crowd } from '../game/view/stands.js';
import { VENUES } from '../game/view/venues.js';

let n = 0, bad = 0;
const all = [];
function test(name, fn) { all.push([name, fn]); }

/** A 2d context that notes what is asked of it. */
function paper() {
  const said = [], ctx = new Proxy({}, {
    get: (o, k) => (k in o ? o[k] : (...a) => { said.push([k, ...a]); }),
    set: (o, k, v) => { o[k] = v; if (k === 'globalAlpha' || k === 'fillStyle') said.push([`=${k}`, v]); return true; },
  });
  return { ctx, said, count: (k) => said.filter((c) => c[0] === k).length };
}
const canvases = () => { const made = []; return { made, canvas: (w, h) => { const p = paper(), c = { width: w, height: h, p, getContext: () => p.ctx }; made.push(c); return c; } }; };
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const x = lum(a) + 0.05, y = lum(b) + 0.05; return Math.max(x, y) / Math.min(x, y); };
const man = (x, y, o = {}) => ({ x, y, vx: 0, vy: 0, dir: 0, run: 0, act: null, ...o });
const frame = (o = {}) => ({ phase: 'play', score: [0, 0], win: -1, danger: 0, ball: { x: 80, y: 50, z: 0, vx: 0, vy: 0, vz: 0, owner: -1 }, players: Array.from({ length: 14 }, (_, i) => man(20 + i * 8, 40)), ...o });
const CAM = { x: -17, y: -16, w: WORLD.w, h: WORLD.h };

test('every ground is two clean stripes and clear lines; ball, lines and the black outline of every man stand out from it', () => {
  for (const [key, v] of Object.entries(VENUES)) {
    assert.ok(v.flat && v.wear === 0, `${key} is clean`);
    for (const ink of [v.a, v.b, v.two].filter(Boolean)) {
      assert.ok(ratio(PAPER, ink) >= 3.5, `ball on ${key} ${ink}: ${ratio(PAPER, ink).toFixed(2)}`);
      assert.ok(ratio(v.line, ink) >= 3, `lines on ${key} ${ink}: ${ratio(v.line, ink).toFixed(2)}`);
      if (lum(ink) < 0.1) for (const [who, kit] of Object.entries(LAB)) assert.ok(ratio(kit, ink) >= 3, `${who} on ${key} ${ink}: ${ratio(kit, ink).toFixed(2)}`);   // where the outline fades, the shirts shine
      else assert.ok(ratio(INK, ink) >= 3, `outlines on ${key} ${ink}: ${ratio(INK, ink).toFixed(2)}`);
    }
    assert.ok(['grass', 'dirt', 'turf', 'paint', 'court', 'floor'].includes(v.ground) && ['dugout', 'tent'].includes(v.bench) && v.sky.length >= 1);
  }
  const green = Object.entries(VENUES).filter(([, v]) => v.a === '#2b8e45' && v.b === '#25803d' && v.shade === '#1b6a31').map(([k]) => k);
  assert.deepEqual(green, ['lawn', 'cage', 'turf', 'track', 'stand', 'bowl', 'final', 'night', 'derby'], 'grass is the published game\'s green');
  const fx = new Fx({ v: VENUES.night, inks: [PAPER, LAB.KL] }), g = paper(); fx.fit(g.ctx);
  play(fx, 1000, 2400, (ms) => { const back = ms > 1200, f = frame(); f.players[4] = man(back ? 60 - (ms - 1200) * 0.01 : 48 + ms * 0.01, 40, { vx: back ? -10 : 10, run: 1 }); return f; });
  assert.equal(fx.scuffs.length, 0, 'running leaves it clean');
});

test('the markings have the sizes of Law 1 on a pitch of 105 m, within 1 %', () => {
  const l = pitchLines(), k = 105 / FIELD.w, xs = (p) => p.map((q) => q[0]), ys = (p) => p.map((q) => q[1]), size = (a) => (Math.max(...a) - Math.min(...a)) * k;
  const near = (got, want, what) => assert.ok(Math.abs(got - want) / want < 0.01, `${what}: ${got.toFixed(2)} instead of ${want}`);
  near(size(xs(l.centre_circle[0])), 18.3, 'centre circle');
  for (const b of l.penalty_areas) { near(size(xs(b)), 16.5, 'depth of the penalty area'); near(size(ys(b)), 40.32, 'width of the penalty area'); }
  for (const b of l.goal_areas) { near(size(xs(b)), 5.5, 'depth of the goal area'); near(size(ys(b)), 18.32, 'width of the goal area'); }
  l.penalty_marks.forEach((m, i) => near(Math.abs(m[0][0] - (i ? FIELD.w : 0)) * k, 11, 'penalty mark'));
  for (const a of l.corner_arcs) near(size(xs(a)), 1, 'corner arc');
  for (const [a, x] of [[l.penalty_arcs[0], 11], [l.penalty_arcs[1], 94]]) for (const p of a) near(Math.hypot(p[0] * k - x, (p[1] - FIELD.h / 2) * k), 9.15, 'arc at the box');
});

test('a ball that crosses the line meets the back of the net, from the wing a side, from below the roof', () => {
  const at = (y, z) => ({ x: FIELD.w, y, z });
  assert.equal(netHit(at(51, 1), { vx: 30, vy: 2, vz: 0 }).on, 'back');
  const side = netHit(at(57, 0.5), { vx: 14, vy: 26, vz: 0 });
  assert.ok(side.on === 'side' && side.y === FIELD.gy1 && side.deep > 0.5 && side.deep < FIELD.net);
  assert.equal(netHit(at(51, 2.2), { vx: 9, vy: 0, vz: 7 }).on, 'roof');
  const left = netHit({ x: 0, y: 45, z: 0.4 }, { vx: -22, vy: -3, vz: 0 });
  assert.ok(left.on === 'back' && left.y < 45 && left.y >= FIELD.gy0);
});

test('the net is pushed out where it is hit, a wave runs from there, and it comes to rest; so does a post', () => {
  const h = (t, power = 0.8) => ({ y: 51, z: 1, power, t });
  assert.equal(netPush(h(-0.1), 0), 0);
  assert.ok(netPush(h(0.05), 0) > 1.2 && netPush(h(0.05), 0) < 3, `${netPush(h(0.05), 0)} m`);
  assert.ok(netPush(h(0.05), 0) > 4 * Math.abs(netPush(h(0.05), 5)), 'far cords do not know yet');
  assert.ok(netPush(h(0.05, 1), 0) > netPush(h(0.05, 0.2), 0) + 0.8, 'a hard shot pushes further');
  const swing = Array.from({ length: 160 }, (_, i) => netPush(h(i / 60), 0));
  assert.ok(Math.min(...swing) < -0.1, 'it swings back over its place');
  for (let t = 2.4; t < 6; t += 0.1) assert.ok(Math.abs(netPush(h(t), 0)) < 0.02, `still moving at ${t.toFixed(1)} s`);
  const r = (t) => Math.abs(ring({ power: 1, t }));
  assert.ok(Math.max(...Array.from({ length: 30 }, (_, i) => r(i / 200))) > 0.12 && r(0.9) < 1e-9 && r(3) === 0);
});

test('each side of the net has its own answer; a post or the bar that is hit trembles alone, and strokes fly off the place', () => {
  const pts = (o) => { const p = paper(); drawGoal(p.ctx, 1, 'back', { k: 9, ...o }); drawGoal(p.ctx, 1, 'front', { k: 9, ...o }); return p.said.filter((c) => c[0] === 'lineTo').map((c) => [c[1], c[2]]); };
  const rest = pts({}), hit = (on, y = 51) => pts({ net: { on, y, z: 1, power: 0.9, t: 0.06, deep: 1.4 } });
  const moved = (a) => a.slice(0, rest.length).map((p, i) => [p[0] - rest[i][0], p[1] - rest[i][1]]), max = (l, j, s) => Math.max(...l.map((p) => p[j] * s));
  assert.ok(max(moved(hit('back')), 0, 1) > 1, 'the back goes out');
  assert.ok(max(moved(hit('side', FIELD.gy1)), 1, 1) > 0.5 && max(moved(hit('side', FIELD.gy1)), 0, 1) < 0.2, 'the side goes aside');
  assert.ok(max(moved(hit('roof')), 1, -1) > 0.3, 'the roof goes up');
  const beside = { x: FIELD.w + 1.5, y: FIELD.gy1 + 0.4, z: 0 }, lies = moved(pts({ ball: beside, net: { on: 'side', y: FIELD.gy1, z: 0, power: 0.6, t: 2.5, deep: 1.5 } }));
  assert.ok(max(lies, 1, 1) > 0.5, 'a ball that lies at the side keeps it out'); assert.ok(moved(pts({ ball: beside })).every(([x, y]) => x === 0 && y === 0), 'one that rolls past the post does not touch it');
  const off = (which, t, o = {}) => { const l = pts({ frame: { which, power: 1, t, y: 51, z: 1.2, ...o } }); return { frame: moved(l.slice(0, rest.length)), strokes: l.slice(rest.length) }; };
  const bar = off(2, 0.03).frame.map((p) => Math.abs(p[1])); assert.ok(Math.max(...bar) > 0.08 && Math.max(...bar) < 0.7, `${Math.max(...bar)} m`);
  assert.ok(off(1, 0.1).strokes.length > 0 && off(1, 0.1).strokes.every(([x]) => x < FIELD.w), 'back to where the ball came from');
  assert.equal(off(1, 0.3).strokes.length, 0, 'for a quarter of a second');
  assert.ok(off(2, 0.03, { calm: true }).frame.every(([x, y]) => x === 0 && y === 0), 'with reduced motion it does not tremble');
});

test('the upper post stands behind whoever is in the mouth, the bar and the lower post before them; the ball shows through both', () => {
  const lay = (part, ball) => { const p = paper(); drawGoal(p.ctx, 1, part, { k: 9, ball }); return p; };
  const at = (y, z = 0) => ({ x: FIELD.w + 0.6, y, z }), foot = (p, y) => p.said.some((c) => c[0] === 'arc' && Math.abs(c[1] - FIELD.w) < 1e-9 && Math.abs(c[2] - y) < 1e-9);
  assert.ok(foot(lay('back'), FIELD.gy0 - FRAME) && !foot(lay('front'), FIELD.gy0 - FRAME), 'the upper post');
  assert.ok(foot(lay('front'), FIELD.gy1 + FRAME) && !foot(lay('back'), FIELD.gy1 + FRAME), 'the lower post');
  assert.equal(lay('front').count('clip'), 0, 'without a ball near it the frame is painted once');
  assert.equal(lay('front', { x: 80, y: 51, z: 0 }).count('clip'), 0);
  for (const y of [FIELD.gy0 + 0.2, 46, 51, FIELD.gy1 - 0.2]) {
    const p = lay('front', at(y)), i = p.said.findIndex((c) => c[0] === 'clip' && c[1] === 'nonzero'), thin = p.said.slice(i).find((c) => c[0] === '=globalAlpha');
    assert.ok(i > 0 && thin[1] < 0.35, `a ball that crosses the line at ${y}`);
  }
});

/** A crowd with one block of home fans left, of away fans right, and what it shows (tile rows by state). */
function crowd(reducedMotion = false) {
  const { canvas } = canvases(), c = new Crowd({ v: VENUES.bowl, inks: [PAPER, LAB.KL], k: 4, make: canvas, sets: [{ kind: 'far', w: 12, rows: 3, step: 1.6, wide: 1.68, at: [[20, -12, 0], [130, -12, 4]] }] });
  c.jobs().forEach((j) => j());
  const s = c.sets[0], name = Object.fromEntries(Object.entries(s.row).map(([k, v]) => [v, k]));
  return { c, look: (now, d = 0) => { const p = paper(); c.draw(p.ctx, CAM, d, now, reducedMotion); return p.said.filter((q) => q[0] === 'drawImage').map((q) => ({ pose: name[q[3] / s.h0].replace('2', ''), raw: name[q[3] / s.h0], y: q[7] })); } };
}
test('people breathe, rise at the end that is attacked, and answer a goal, a near miss and a save each in its own way', () => {
  let t = 1000; const { c, look } = crowd(), run = (ms, d) => { let l; for (const e = t + ms; t < e; t += 50) l = look(t, d); return l; };
  assert.deepEqual(run(500, 0).map((b) => b.pose), ['calm', 'calm']);
  assert.ok(new Set(Array.from({ length: 80 }, () => run(50, 0)[0].raw)).size > 1, 'they do not sit like dolls');
  assert.deepEqual(run(2500, 1).map((b) => b.pose), ['calm', 'up'], 'an attack on the right goal');
  run(6000, 0);
  c.cue('joy', 0, 150, 50, t); assert.deepEqual(run(2500, 0).map((b) => b.pose), ['joyH', 'groan'], 'a goal of the home side');
  c.cue('clap', 1, 150, 50, t); assert.equal(run(200, 0)[0].pose, 'joyH', 'a small thing does not end a great one');
  run(8000, 0);
  c.cue('groan', 0, 150, 50, t); assert.deepEqual(run(2000, 0).map((b) => b.pose), ['groan', 'clap'], 'a shot of the home side goes by');
  run(4000, 0);
  c.cue('clap', 0, 150, 50, t); assert.deepEqual(run(1700, 0).map((b) => b.pose), ['calm', 'calm'].map((p, i) => (i ? p : 'clap')));
});
test('a crowd that has nothing to see for a while claps, one side and then the other, and a wave runs round a great ground', () => {
  const { c, look } = crowd(), seen = [];
  for (let t = 1000; t < 62000; t += 100) { const l = look(t); l.forEach((b, i) => { if (b.pose !== 'calm') seen.push([Math.floor((t - 1000) / 1000), i, b.pose]); }); }
  const at = (from, to) => [...new Set(seen.filter(([s]) => s >= from && s < to).map(([, i, pose]) => `${i} ${pose}`))].sort();
  assert.deepEqual(at(0, 9), [], 'not at once');
  assert.deepEqual(at(9, 22), ['0 clap']); assert.deepEqual(at(22, 35), ['1 clap']);
  assert.deepEqual(at(35, 48), ['0 up', '1 up'], 'the wave');
  const up = (i) => seen.find(([s, who, pose]) => s >= 35 && who === i && pose === 'up')[0]; assert.ok(up(1) > up(0), 'it runs from one end to the other');
  assert.ok(seen.length < 610 * 2 * 0.35, 'most of the time they sit');
  look(62100, 0.9); let l; for (let t = 62200; t < 70000; t += 100) l = look(t); assert.ok(l.every((b) => b.pose === 'calm'), 'an attack ends it');
  c.cue('joy', 0, 150, 50, 72000); for (let t = 72000; t < 73500; t += 100) l = look(t); assert.equal(l[0].pose, 'joyH');
});
test('with reduced motion nobody moves by himself; what happens still shows', () => {
  const { c, look } = crowd(true), first = look(1000);
  for (let t = 1050; t < 50000; t += 50) assert.deepEqual(look(t), first);
  c.cue('joy', 0, 20, 0, 50000);
  const a = look(51500), b = look(52000);
  assert.equal(a[0].pose, 'joyH'); assert.deepEqual(a, b);
});

const shot = (o = {}) => ({ n: 1, tick: 0, name: 'shot', actor: 3, other: -1, x: 80, y: 50, z: 0, power: 0.9, extra: 0, ...o });
const kicked = frame({ ball: { x: 80, y: 50, z: 0, vx: 30, vy: 4, vz: 3, owner: -1 } });
/** Runs an Fx through ms of frames; f(t) = the frame. Gives what the last picture drew. */
function play(fx, from, ms, f, calm) { let p; for (let t = from; t <= from + ms; t += 16) { p = paper(); const fr = typeof f === 'function' ? f(t - from) : f; fx.ground(p.ctx, CAM, fr, t, calm, null, WORLD, 9); fx.air(p.ctx, CAM, fr, t, calm); fx.front(p.ctx, CAM, fr, t, calm); } return p; }
const flying = (ms) => frame({ ball: { x: 80 + ms * 0.03, y: 50, z: 1, vx: 30, vy: 0, vz: 0, owner: -1 } });

test('a hard shot throws turf and draws the brush stroke; both are gone within a second and a half', () => {
  const fx = new Fx({ v: VENUES.lawn, inks: [PAPER, LAB.KL] });
  fx.cue(shot(), kicked, 1000, false);
  const live = play(fx, 1000, 300, flying);
  assert.ok(live.count('fill') >= 8, 'bits and the stroke are there');
  assert.ok(live.said.some((c) => c[0] === '=fillStyle' && c[1] === PAPER), 'in the ink of the shirt');
  fx.cue({ name: 'catch', actor: 13, extra: 1, x: 90, y: 50, z: 1, power: 0.8 }, flying(300), 1300, false);
  assert.equal(play(fx, 1300, 1700, flying(300)).count('fill'), 0, 'nothing is left');
});
test('turf flies the way the ball goes, to both sides of it and behind the men, though the picture of the kick does not know the way yet', () => {
  const fx = new Fx({ v: VENUES.lawn, inks: [PAPER, LAB.KL] }), rests = frame({ ball: { x: 80, y: 50, z: 0, vx: 0, vy: 0, vz: 0, owner: 3 } }), goes = frame({ ball: { x: 79, y: 50, z: 0, vx: -28, vy: 0, vz: 0, owner: -1 } });
  fx.cue(shot(), rests, 1000, false); play(fx, 1000, 16, rests);
  assert.equal(fx.bits.l.filter((b) => b.t0 > 0).length, 0, 'it waits for the ball');
  play(fx, 1032, 32, goes);
  const out = fx.bits.l.filter((b) => b.t0 > 0);
  assert.ok(out.length >= 8 && out.every((b) => b.vx < 0) && out.some((b) => b.vy > 0.3) && out.some((b) => b.vy < -0.3));
  const p = paper(); fx.front(p.ctx, CAM, goes, 1080, false); assert.equal(p.count('fill'), 0, 'no clod hides the ball');
  const never = new Fx({ v: VENUES.lawn, inks: [PAPER, LAB.KL] }); never.cue(shot(), rests, 1000, false); play(never, 1000, 200, rests);
  assert.ok(never.bits.l.some((b) => b.t0 > 0), 'after a moment it flies the way he looks');
});
test('nothing flies on a hard floor, dust rises on earth; the pools do not grow', () => {
  const hall = new Fx({ v: VENUES.hall, inks: [PAPER, LAB.KL] }), dirt = new Fx({ v: VENUES.dirt, inks: [PAPER, LAB.KL] });
  for (const f of [hall, dirt]) for (let i = 0; i < 200; i++) f.cue(shot({ name: i % 2 ? 'long' : 'slide', extra: 1 }), kicked, 1000 + i, false);
  assert.equal(play(hall, 1210, 16, kicked).count('fill'), 0);
  assert.ok(play(dirt, 1210, 16, kicked).count('fill') > 10);
  assert.deepEqual([dirt.bits.l.length, dirt.puffs.l.length], [44, 18]);
  assert.ok(new Fx({ v: VENUES.dirt, inks: [PAPER, PAPER], low: true }).bits.l.length < 20);
});
test('with reduced motion the stroke stays and nothing flies', () => {
  const fx = new Fx({ v: VENUES.lawn, inks: [PAPER, LAB.KL], cup: true });
  fx.cue(shot(), kicked, 1000, true);
  const p = play(fx, 1000, 300, flying, true);
  assert.equal(p.count('fill'), 2, 'the two layers of the stroke');
  fx.cue({ name: 'end', actor: -1, x: 0, y: 0, z: 0, power: 0, extra: 0 }, frame({ score: [2, 1] }), 1400, true);
  fx.stroke.n = 0;
  assert.equal(play(fx, 1400, 300, flying(300), true).count('fill'), 0, 'no paper falls');
});
test('a body that slides leaves a mark that stays, also when the picture is made anew', () => {
  const fx = new Fx({ v: VENUES.stand, inks: [PAPER, LAB.KL] }), ground = paper(), again = paper();
  fx.fit(ground.ctx);
  const sliding = (ms) => { const f = frame(); f.players[9] = man(60 + ms * 0.006, 40, { vx: 6, act: ms < 600 ? { kind: 'slide', t: ms / 1000, len: 0.7, hit: 0.12, dir: 0, v: 0 } : null }); return f; };
  play(fx, 1000, 500, sliding);
  assert.equal(ground.said.length, 0, 'not yet: he is still sliding');
  play(fx, 1516, 300, (ms) => sliding(ms + 516));
  assert.equal(fx.marks.length, 1); assert.ok(ground.count('fill') >= 1);
  assert.ok(Math.hypot(fx.marks[0].x1 - fx.marks[0].x0, fx.marks[0].y1 - fx.marks[0].y0) > 5, 'as long as the way he slid and his body');
  fx.fit(again.ctx); assert.ok(again.count('fill') >= 1);
  for (let i = 0; i < 60; i++) play(fx, 3000 + i * 1000, 800, sliding);
  assert.ok(fx.marks.length <= 40);
});
test('running wears a ground that can be worn: crumbs behind a sprint, a scratch that stays where a man turns hard; still with reduced motion', () => {
  const run = (o, calm, turn, extra = {}) => {
    const fx = new Fx({ v: { ...VENUES.stand, flat: false }, inks: [PAPER, LAB.KL], ...o }), g = paper(); fx.fit(g.ctx); let most = 0;
    play(fx, 1000, 2400, (ms) => { const back = turn && ms > 1200, f = frame(extra); f.players[4] = man(back ? 60 - (ms - 1200) * 0.01 : 48 + ms * 0.01, 40, { vx: back ? -10 : 10, run: 1 }); most = Math.max(most, fx.bits.l.filter((b) => b.t0 > 0).length); return f; }, calm);
    return { fx, g, most };
  };
  const on = run({}, false, false); assert.ok(on.most >= 4 && on.most <= 20, `${on.most} crumbs`); assert.equal(on.fx.scuffs.length, 0, 'straight on nothing is torn'); assert.equal(on.g.said.length, 0);
  const turned = run({}, false, true); assert.equal(turned.fx.scuffs.length, 1); assert.ok(turned.g.count('stroke') >= 1);
  assert.ok(Math.abs(turned.fx.scuffs[0].x - 60) < 1.5 && Math.cos(turned.fx.scuffs[0].a) > 0.9, 'there, and the way he had');
  const again = paper(); turned.fx.fit(again.ctx); assert.ok(again.count('stroke') >= 1, 'also on a new picture');
  const calm = run({}, true, true); assert.equal(calm.most, 0); assert.equal(calm.fx.scuffs.length, 1);
  assert.equal(run({ low: true }, false, false).most, 0, 'a weak machine throws none');
  assert.equal(run({}, false, true, { phase: 'kickoff' }).fx.scuffs.length, 0, 'who is put back to his place tears nothing');
  const many = run({}, false, false).fx; for (let i = 0; i < 300; i++) play(many, 5000 + i * 1000, 640, (ms) => { const f = frame(); f.players[4] = man(60, 40, { vx: ms > 320 ? -9 : 9 }); return f; });
  assert.ok(many.scuffs.length <= 90);
});
test('paper from the roof only when a cup is won, and only for a while', () => {
  const end = { name: 'end', actor: -1, x: 0, y: 0, z: 0, power: 0, extra: 0 }, won = frame({ phase: 'over', score: [2, 1] });
  const falls = (o, f) => { const fx = new Fx({ v: VENUES.lawn, inks: [PAPER, LAB.KL], ...o }); fx.cue(end, f, 1000, false); return [play(fx, 1000, 2500, f).count('fill'), play(fx, 3500, 5000, f).count('fill')]; };
  assert.deepEqual(falls({}, won), [0, 0]);
  assert.deepEqual(falls({ cup: true }, frame({ phase: 'over', score: [1, 1] })), [0, 0], 'nobody has won');
  const [now, later] = falls({ cup: true }, won); assert.ok(now > 40 && now <= 110 && later === 0);
});
test('after my goal the light goes to the scorer, after theirs mine go down; by day neither', () => {
  const goal = (extra) => ({ name: 'goal', actor: extra ? 8 : 2, other: -1, x: extra ? 0 : 157, y: 50, z: 1, power: 1, extra });
  const lit = (venue, me, extra, calm) => { const fx = new Fx({ v: VENUES[venue], inks: [PAPER, LAB.KL], me }); fx.cue(goal(extra), frame({ phase: 'goal' }), 1000, calm); const p = play(fx, 1000, 900, frame({ phase: 'goal' }), calm); return { down: p.count('fillRect'), beam: p.count('ellipse') }; };
  assert.deepEqual(lit('night', 0, 0), { down: 0, beam: 2 });
  assert.deepEqual(lit('night', 0, 1), { down: 1, beam: 0 });
  assert.deepEqual(lit('night', 1, 1), { down: 0, beam: 2 });
  assert.deepEqual(lit('night', -1, 1), { down: 0, beam: 2 }, 'a scene has no side');
  assert.deepEqual(lit('lawn', 0, 0), { down: 0, beam: 0 });
  assert.deepEqual(lit('night', 0, 0, true), { down: 0, beam: 2 }, 'it stands there at once with reduced motion');
});

test('every place can be painted, has people and boards, and its pictures stay under 60 MB on a phone', () => {
  for (const venue of Object.keys(VENUES)) {
    for (const [k, dpr, quality, most] of [[14.4, 2, 'auto', 44], [17.6, 2, 'auto', 59], [40, 3, 'auto', 59], [20, 3, 'low', 20]]) {
      const { made, canvas } = canvases(), s = createScenery({ venue, canvas, quality }), p = paper(), mb = () => made.reduce((q, c) => q + c.width * c.height * 4, 0) / 1e6;
      s.fit(k, dpr);
      let i = 0, peak = 0; while (s.busy && i < 4000) { s.under(p.ctx, CAM, null, (i += 1) * 16); peak = Math.max(peak, mb()); }
      assert.ok(!s.busy, venue);
      assert.ok(made[0].width <= Math.ceil(WORLD.w * 20), 'the still picture has its limit');
      assert.ok(mb() < most, `${venue} at ${k}: ${mb().toFixed(1)} MB`);
      assert.ok(peak < most + 4, `${venue} at ${k}, while it is painted: ${peak.toFixed(1)} MB`);
      assert.ok(made.filter((c) => c.width).length > 2, 'the ground and tiles of people');
      s.destroy();
      assert.equal(mb(), 0, 'nothing is kept');
    }
    const p = paper(), place = placeOf(p.ctx, { venue, k: 9, dpr: 1, make: () => null });
    assert.ok(place.sets.some((s) => s.kind === 'bench') && place.sets.length >= 3 && place.jobs.length >= 2, venue);
    for (const s of place.sets) assert.ok(s.at.every((a) => a.every((q) => q == null || Number.isFinite(q))));
  }
});
test('each grade paints finer and keeps to its share of memory; whatever is unknown is painted like high', () => {
  const load = (quality, k = 60) => { const { made, canvas } = canvases(), s = createScenery({ venue: 'bowl', canvas, quality }), p = paper(); s.fit(k, 2); let i = 0; while (s.busy && i < 4000) s.under(p.ctx, CAM, null, (i += 1) * 16); return { k: made[0].width / WORLD.w, still: made[0].width * made[0].height, mb: made.reduce((q, c) => q + c.width * c.height * 4, 0) / 1e6 }; };
  const got = Object.fromEntries(['low', 'mid', 'high', 'top', 'auto', 'whatever'].map((q) => [q, load(q)]));
  for (const [q, g] of Object.entries(GRADES)) { assert.ok(Math.abs(got[q].k - g.k) < 0.1, `${q}: ${got[q].k}`); assert.ok(got[q].mb <= g.mb + 1, `${q}: ${got[q].mb.toFixed(1)} MB`); assert.ok(got[q].still <= 16777216, 'more a phone cannot hold'); }
  assert.ok(GRADES.low.k < GRADES.mid.k && GRADES.mid.k < GRADES.high.k && GRADES.high.k < GRADES.top.k);
  assert.deepEqual(got.auto, got.high); assert.deepEqual(got.whatever, got.high);
  assert.ok(Math.abs(load('top', 8).k - 8) < 0.1, 'never finer than it is shown');
});
test('clouds drift over an open ground by day, never over the sky, and stand still with reduced motion', () => {
  const real = () => { const { canvas } = canvases(); return (w, h) => { const q = canvas(w, h); Object.assign(q.p.ctx, { createImageData: (a, b) => ({ data: new Uint8ClampedArray(a * b * 4) }), putImageData() {} }); return q; }; }, c = clouds(real(), 3), at = (s, cam = CAM) => { const p = paper(); c.paint(p.ctx, cam, s); return p.said; };
  assert.notDeepEqual(at(10), at(12)); assert.deepEqual(at(10), at(10));
  assert.ok(at(10).find((q) => q[0] === 'rect')[2] >= -1, 'not over what stands behind the pitch');
  for (const s of [0, 77, 1234]) { const d = at(s).filter((q) => q[0] === 'drawImage'), l = Math.min(...d.map((q) => q[6])), r = Math.max(...d.map((q) => q[6] + q[8])); assert.ok(l <= CAM.x && r >= CAM.x + CAM.w && d.length <= 6, 'no gap'); }
  const moves = (venue, o) => { const s = createScenery({ venue, canvas: real(), ...o }); s.fit(9, 1); let i = 0; while (s.busy && i < 4000) s.under(paper().ctx, CAM, null, (i += 1) * 16); const shade = (t) => { const p = paper(); s.under(p.ctx, CAM, null, t); return p.said.filter((q) => q[0] === 'drawImage' && q[8] === 320).map((q) => q[6]); }; return [shade(100000), shade(104000)]; };
  for (const venue of ['lawn', 'night']) assert.equal(moves(venue, {})[0].length, 0, 'the published green stays clean');
});
test('the old size stays until the new one is painted, and a window that is being pulled is painted once', async () => {
  const { made, canvas } = canvases(), s = createScenery({ venue: 'dirt', canvas }), p = paper(), run = () => { let i = 0; while (s.busy && i++ < 4000) s.under(p.ctx, CAM, null, i * 16); };
  const real = performance.now.bind(performance); let extra = 0; performance.now = () => real() + (extra += 3);        // a slow machine: painting takes several pictures
  try {
  s.fit(5, 1); run();
  const first = made[0], n = made.length, shown = () => p.said.filter((c) => c[0] === 'drawImage' && c[2] === WORLD.x && c[3] === WORLD.y).at(-1)[1];
  s.fit(5, 1); assert.ok(!s.busy, 'the same size again is nothing new');
  for (let q = 0; q < 20; q++) { s.fit(6 + q * 0.1, 1); s.under(p.ctx, CAM, null, 5000 + q); }
  assert.equal(made.length, n, 'not while it is being pulled'); assert.equal(shown(), first);
  await new Promise((ok) => { setTimeout(ok, 170); });
  s.under(p.ctx, CAM, null, 6000); assert.equal(shown(), first, 'the old one stands there while the new one is painted');
  run(); assert.equal(shown().width, Math.ceil(WORLD.w * 7.9)); assert.equal(first.width, 0, 'and is given back then');
  } finally { performance.now = real; }
});
test('with reduced motion a place is the same picture at any time while nothing happens; without it something always lives', () => {
  for (const venue of Object.keys(VENUES)) {
    const look = (calm) => {
      const { canvas } = canvases(), s = createScenery({ venue, canvas, me: 0, reduced: () => calm }), at = (t) => { const p = paper(); s.under(p.ctx, CAM, frame(), t); s.over(p.ctx, CAM, frame(), t); return p.said.map((q) => q.map((v) => (typeof v === 'object' ? 0 : v))); };
      s.fit(9, 1); let i = 0; while (s.busy && i < 4000) s.under(paper().ctx, CAM, frame(), (i += 1) * 16);
      return [at(90000), at(95300)];
    };
    const [a, b] = look(true); assert.deepEqual(a, b, venue);
    const [c, d] = look(false); assert.notDeepEqual(c, d, venue);
  }
});
test('what lives in a place is drawn in every picture without a word of complaint, also with nobody watching', () => {
  for (const venue of Object.keys(VENUES)) {
    const { canvas } = canvases(), s = createScenery({ venue, canvas, me: 0 }), p = paper();
    s.fit(9, 1);
    let i = 0; while (s.busy && i < 4000) s.under(p.ctx, CAM, frame(), (i += 1) * 16);
    for (const ev of [shot(), { name: 'post', actor: 3, x: 157, y: 42, z: 1, power: 0.6, extra: 0 }, { name: 'goal', actor: 3, other: 1, x: 157, y: 50, z: 1, power: 1, extra: 0 }, { name: 'net', actor: 3, x: 157, y: 50, z: 1, power: 1, extra: 0 }, { name: 'board', actor: -1, x: 60, y: 0, z: 0, power: 0.7, extra: 2 }, { name: 'late', extra: 15 }, { name: 'end', extra: 0 }, { name: 'something new' }]) {
      s.cue(ev, frame(), 90000 + i * 16);
      for (let q = 0; q < 8; q++) { s.under(p.ctx, CAM, q % 2 ? frame({ phase: 'goal' }) : null, 90000 + (i += 1) * 16); s.over(p.ctx, CAM, frame({ phase: 'over' }), 90000 + i * 16); }
    }
    assert.ok(p.count('drawImage') > 50);
    assert.ok(p.said.every((c) => c.slice(1).every((v) => typeof v !== 'number' || Number.isFinite(v))), `${venue}: a number that is none`);
  }
});

for (const [name, fn] of all) { try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
