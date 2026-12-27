// view/pov.js and its parts (HYPERLAB): what one man of the match sees. The place in metres on the picture of his eyes, how his head goes, where he looks, his body at the ball,
// and the whole drawer over a goal of a real match with a brush that only counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIELD, SHOTS, createMatch, frameOf, liveTeam, step } from '../game/live-sim.js';
import { KIT } from '../game/view/figure.js';
import { Eye, HEAD, NEAR, PITCH, PovHead, U, follow, lensOf } from '../game/view/pov-eye.js';

// a brush that takes everything, and remembers where it was told to go
const strokes = { on: false, bad: 0, n: 0, pics: 0 }, grad = { addColorStop() {} };
const brush = (cv) => new Proxy({ canvas: cv }, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 300 }) : /^create(Linear|Radial)Gradient$/.test(k) ? () => grad : k === 'createPattern' ? () => ({}) : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }) : (...a) => { if (!strokes.on) return; strokes.n += 1; if (k === 'drawImage') strokes.pics += 1; if (a.some((v) => typeof v === 'number' && !Number.isFinite(v))) strokes.bad += 1; }), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = { createElement: () => { const cv = { width: 1, height: 1 }; cv.getContext = (kind) => (kind === 'webgl' ? null : (cv.b = cv.b || brush(cv))); return cv; } };
globalThis.Path2D = class { constructor() { return new Proxy(this, { get: () => () => {} }); } };
globalThis.ImageData = class { constructor(w, h) { this.width = w; this.height = h; this.data = new Uint8ClampedArray(4 * w * h); } };
const { GAZE, createPov, gazeOf, upAt } = await import('../game/view/pov.js'), { Men, PovActors, CLOSE, BALL } = await import('../game/view/pov-men.js');

const W = 1366, H = 768, eyeAt = (x, y, a, p = 0, r = 0) => new Eye().set(x, y, 1.7, a, p, r, lensOf(W, H), W, H), near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const teams = ['KH1,SY1,KL0,PP3,KH4,SY3,KL6', 'PP0,KL2,KH0,SY6,PP5,KL4,SY0'].map((l) => { const t = liveTeam(null); l.split(',').forEach((p, i) => { t.players[i].id = `${p.slice(0, 2)}01-${p[2]}`; }); return t; }), kits = [{ id: 'DT', shirt: KIT.DT.shirt }, { id: 'KL', shirt: KIT.KL.shirt }];
/** A goal of a match the computer plays: its frames and events, who struck it when. */
const goal = (() => {
  for (let seed = 3; ; seed++) {
    const st = createMatch({ seed, ai: [true, true] }), frames = [], evs = []; let told = 0;
    while (st.phase !== 'over' && st.tick < 9000) {
      step(st, []); const f = frameOf(st); frames.push(f); for (const e of f.events) if (e.n > told) { told = e.n; evs.push(e); }
      if (st.phase === 'goal') { const g = st.goals.at(-1), who = g.side * 7 + g.slot, s = evs.findLast((e) => SHOTS.includes(e.name) && e.actor === who); if (!s || s.name === 'header') break; for (let i = 0; i < 60; i++) { step(st, []); const q = frameOf(st); frames.push(q); for (const e of q.events) if (e.n > told) { told = e.n; evs.push(e); } } return { frames: frames.filter((q) => q.tick >= s.tick - 100), evs, who, side: g.side === 0 ? 1 : 0, strike: s.tick }; }
    }
  }
})();

test('the eyes: ahead is the middle, left is left, up is up, further is smaller', () => {
  for (const a of [0, 0.7, 2.4, -1.9, Math.PI]) {
    const e = eyeAt(30, 20, a), c = Math.cos(a), s = Math.sin(a); assert.ok(e.see(30 + 10 * c, 20 + 10 * s, 1.7)); near(e.X, W / 2, 1e-6); near(e.Y, H / 2, 1e-6); near(e.D, 10, 1e-9);
    // (on the plan y goes down: to the left hand of who looks along x is the smaller y)
    e.see(30 + 10 * c + 2 * s, 20 + 10 * s - 2 * c, 1.7); assert.ok(e.X < W / 2 - 50); e.see(30 + 10 * c - 2 * s, 20 + 10 * s + 2 * c, 1.7); assert.ok(e.X > W / 2 + 50);
    e.see(30 + 10 * c, 20 + 10 * s, 2.7); assert.ok(e.Y < H / 2 - 50); e.see(30 + 10 * c, 20 + 10 * s, 0); assert.ok(e.Y > H / 2 + 50);
    const size = (d) => { e.see(30 + d * c, 20 + d * s, 0); const y = e.Y; e.see(30 + d * c, 20 + d * s, 1.8); return y - e.Y; }; assert.ok(size(4) > size(8) && size(8) > size(30)); near(size(4), 2 * size(8), 1e-6);
  }
});
test('the eyes: who looks down sees the grass in the middle, a head laid to the right turns the picture to the left', () => {
  const e = eyeAt(30, 20, 0, -Math.PI / 4); e.see(31.7, 20, 0); near(e.X, W / 2, 1e-6); near(e.Y, H / 2, 1e-6);
  const r = eyeAt(30, 20, 0, 0, 0.2); r.see(40, 20, 3.7); assert.ok(r.X < W / 2); r.see(40, 22, 1.7); assert.ok(r.Y < H / 2);
});
test('the eyes: nothing behind them is on the picture; a shape that goes by under them is cut off cleanly', () => {
  const e = eyeAt(30, 20, 0); assert.equal(e.see(29, 20, 1), false); assert.equal(e.see(30 + NEAR / 2, 20, 1), false);
  const pts = [], c = { moveTo: (x, y) => pts.push([x, y]), lineTo: (x, y) => pts.push([x, y]), closePath() {} }; assert.equal(e.shape(c, [20, 10, 0, 25, 10, 0, 25, 30, 0, 20, 30, 0]), false); assert.equal(pts.length, 0);
  assert.ok(e.shape(c, [20, 10, 0, 60, 10, 0, 60, 30, 0, 20, 30, 0])); assert.ok(pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && y > H / 2)); assert.ok(pts.length === 4);
});
test('the place: a man of 1.8 m stands before a goal of 8 by 2.4', () => { const g = PITCH.y1 - PITCH.y0; assert.ok(g > 7 && g < 9, `${g}`); near(PITCH.w, FIELD.w / U); assert.ok(PITCH.bar > 2.3 && PITCH.bar < 2.6); });

test('the head: springs do not shoot over, and are never faster than told', () => {
  const s = [0, 0]; let most = 0; for (let i = 0; i < 240; i++) { const a = s[0]; follow(s, 1, 9, 1 / 60, 2); most = Math.max(most, (s[0] - a) * 60); assert.ok(s[0] <= 1 + 1e-9); } near(s[0], 1, 1e-3); assert.ok(most <= 2 + 1e-6);
});
test('the head: a man who runs bobs by less than 3 cm, the horizon lies within 3 degrees, and he blinks once', () => {
  const h = new PovHead(), m = { x: 0, y: 0, vx: 6, vy: 0, dir: 0, v: 6, ph: 0, look: { a: 0, p: -0.3, quick: 0, soft: 0 }, z: 1.68, at: null, lay: 0, calm: false }; let lo = 9, hi = 0, shut = 0;
  for (let i = 0; i < 300; i++) { m.x += 0.1; m.ph += 0.025; if (i > 100) m.look.a = Math.sin(i / 25); h.update(m, 1 / 60); if (i > 60) { lo = Math.min(lo, h.z); hi = Math.max(hi, h.z); assert.ok(Math.abs(h.r) < 0.052, `${h.r}`); } if (i === 80 || i === 200) h.blink(); shut += h.lid > 0.5 ? 1 : 0; }
  assert.ok(hi - lo > 0.01 && hi - lo < 0.06, `${hi - lo}`); assert.ok(shut > 2 && shut < 12, `${shut}`); near(h.x, m.x + 0.09, 0.05);
  // with motion reduced it is still
  const q = new PovHead(); m.calm = true; let a = 9, b = 0; for (let i = 0; i < 200; i++) { m.ph += 0.025; q.update(m, 1 / 60); a = Math.min(a, q.z); b = Math.max(b, q.z); } near(a, b, 1e-6);
});
test('the look: up at the goal once before the strike, down at the ball for it, after the ball when it is away', () => {
  const e = { x: 50, y: 20, z: HEAD.tall, a: 0 }, out = {}, shot = { tick: 1000, side: 1 }, way = { x: 5, y: 0 }, f = (s, owner) => ({ tick: 1000 + s * 60, ball: { owner } }), at = (s, b, owner = 3) => ({ ...gazeOf(out, f(s, owner), 3, e, b, way, shot) });
  const run = at(-2, [51, 20, BALL]), up = at(-0.8, [51, 20, BALL]), down = at(-0.05, [50.8, 20, BALL]), gone = at(0.5, [65, 21, 1], -1); assert.ok(up.p > run.p + 0.15 && up.p < 0.1); assert.ok(down.p < -0.6 && down.p >= HEAD.down); assert.ok(gone.p > -0.2 && gone.quick >= 1);
  const ga = Math.atan2(PITCH.mid - 20, PITCH.w - 50); assert.ok(Math.abs(up.a - ga) < 0.25, `${up.a} ${ga}`);
});

test('the bodies: nobody is moved, a man stands on the grass, and the boot is at the ball when he strikes it', () => {
  const A = new PovActors({}), men = new Men(A), eye = new Eye().set(goal.side ? 20 : 60, 23, 1.7, goal.side ? 0 : Math.PI, 0, 0, 655, W, H); A.setTeams(teams); A.watch(-1, goal.side ? FIELD.w : 0); let met = 9, i = 0;
  for (const f of goal.frames) {
    A.update(f, i * 16.7); men.roll(1 / 60); men.pose(eye, -1); i += 1;
    f.players.forEach((p, k) => { const m = A.men[k]; if (f.phase === 'play') assert.ok(Math.hypot(A.X(m.x) - p.x / U, A.Y(m.y) - p.y / U) < 0.6, `${k} is ${Math.hypot(A.X(m.x) - p.x / U, A.Y(m.y) - p.y / U)} off`); for (let q = 0; q < 22; q++) assert.ok(m.w[3 * q + 2] >= 0 && m.w[3 * q + 2] < 3.4); });
    if (Math.abs(f.tick - goal.strike) <= 1.5) { const m = A.men[goal.who], T = m.left ? 18 : 19; met = Math.min(met, Math.hypot(m.w[3 * T] - men.at[0], m.w[3 * T + 1] - men.at[1], m.w[3 * T + 2] - men.at[2])); }
  }
  assert.ok(met < 0.32, `${met}`); assert.ok(CLOSE.gone >= 1.2 && CLOSE.full > CLOSE.gone);
});

test('the drawer: a goal through the eyes of its scorer, on every shape of screen; the match is what it was', () => {
  const before = JSON.stringify(goal.frames);
  for (const [w, h] of [[1366, 768], [390, 844], [844, 390]]) {
    const pov = createPov({ venue: 'roof', kits, teams, me: 0 }); pov.begin({ who: goal.who, side: goal.side, strike: goal.strike, from: goal.frames[0].tick }); for (let i = 0; i < 4000 && !pov.warm(50); i++);
    const cv = document.createElement('canvas'), c = cv.getContext('2d'); strokes.on = true; strokes.bad = strokes.pics = 0; let last = goal.frames[0].tick, up = -9, seen = 0;
    for (const f of goal.frames) { for (const e of goal.evs) if (e.tick > last && e.tick <= f.tick) pov.cue(e); last = f.tick; pov.draw(c, w, h, f, 0); assert.ok(Number.isFinite(pov.eye.x + pov.eye.y + pov.eye.z + pov.eye.a + pov.eye.p)); up = Math.max(up, pov.eye.p); const b = pov.men.at; if (pov.eye.see(b[0], b[1], b[2]) && f.tick > goal.strike + 12 && f.tick < goal.strike + 40 && pov.eye.X > 0 && pov.eye.X < w && pov.eye.Y > 0 && pov.eye.Y < h) seen += 1; }
    strokes.on = false; assert.equal(strokes.bad, 0); assert.ok(strokes.pics > 100); assert.ok(up < 0.6); assert.ok(seen > 14, `${w}x${h}: the ball in its flight is seen ${seen} of 27 times`); pov.destroy();
  }
  assert.equal(JSON.stringify(goal.frames), before);
});
test('no name of another maker is anywhere in the game', () => { for (const f of ['pov.js', 'pov-eye.js', 'pov-men.js', 'pov-own.js', 'pov-place.js']) assert.doesNotMatch(readFileSync(new URL(`../game/view/${f}`, import.meta.url), 'utf8'), /hyper ?motion|\bEA\b|\bFC ?\d|adidas|nike/i); });

test('a goal through his eyes begins with his eyes up and they are on the ball in time for the strike', () => {
  assert.equal(upAt(0, 2), 1); assert.equal(upAt(GAZE.open.most, 2), 0); assert.equal(upAt(1.5, 2), 0);
  for (const strike of [0.8, 1.2, 1.6, 2.4]) { let was = upAt(0, strike); for (let t = 0; t <= strike; t += 1 / 60) { const u = upAt(t, strike); assert.ok(u <= was + 1e-9 && was - u < 0.06, `no jump, ${t}`); was = u; if (t >= strike - GAZE.open.free) assert.equal(u, 0); } }
  assert.equal(upAt(0, 0.6), 0, 'no time for it: his eyes are where they were');
});
