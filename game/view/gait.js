// view/gait.js - where the feet of a man of the match are. A foot that is down stays on its spot of the grass; a foot in the air goes the way a real
// runner's foot goes at that speed (motion-data.js), leaves the grass and comes down again without a speed of its own against it, and comes down where his
// weight asks for it: outside in a curve, before him when he stops, behind him when he sets off (motion.js says how far). The match moves the man, never the feet.

import { KY } from './figure.js';
import { GAITS, STAND, SWING, WAVES } from './motion-data.js';
import { clamp, smooth } from './moves.js';

const TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU), lerp = (a, b, t) => a + (b - a) * t, part = (dt, s) => 1 - Math.exp(-dt / s), frac = (v) => v - Math.floor(v);
/** A straight-line table: at(x) between the points [x, y]. */
const table = (list) => (x) => { let i = 1; while (i < list.length - 1 && list[i][0] < x) i++; const [a, b] = [list[i - 1], list[i]]; return b[1] === a[1] ? a[1] : lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]), 0, 1)); };

/** The pitch is this much larger than a real one (live-base.js FIELD_K), and so are the speeds: what a body does at 9 m/s of the match is what ours does at 6. */
export const REAL = 1.5;
/** How much of a double step a foot is down, by the speed of the match (m/s). */
export const share = table([[0, 0.62], [2, 0.6], [4, 0.44], [7, 0.36], [10, 0.33], [13, 0.31]]);
/** Steps a second: a footballer's at two thirds of the speed (REAL). */
const rate = table([[0, 1.5], [1, 1.6], [2.1, 1.95], [3, 2.35], [4.5, 2.8], [6.5, 3.05], [8.25, 3.3], [10, 3.65], [12.5, 4.15], [16, 4.6]]);
/** How much ground a double step covers (m). He is drawn nearly four times life size on a pitch in its own size, so his strides are shorter for his legs than ours. */
export const stride = (v) => (v > 0.4 ? (2 * v) / rate(v) : 0.55);
/** Below this he stands (m/s), and only puts a foot right that has come to stand badly. */
export const STANDS = 0.45;

const LEFT = 0, RIGHT = 1, NW = SWING.length;
/* ------------------------------------------------------------------ the captured steps, mixed by speed */

const LAST = GAITS.findIndex((g) => g.name === 'sprint'), BACK = GAITS.find((g) => g.name === 'back');
/** What is between two gaits: [the slower one, how much of the next one]. */
const between = (w) => { let i = 1; while (i < LAST && GAITS[i].v < w) i++; return [i - 1, clamp((w - GAITS[i - 1].v) / (GAITS[i].v - GAITS[i - 1].v), 0, 1)]; };
/** Room for the steps at one speed, for one man after the other. */
export const step = { w: -1, i: 0, t: 0, D: 0.3, ext: new Float64Array(NW), lane: new Float64Array(NW), up: new Float64Array(NW), heel: new Float64Array(NW), stand: new Float64Array(STAND.length) };
/** Fills `step` for a speed w of real life; back = how much of it is a run backwards, side = how much to the side. (`ext` is measured along his way.) */
function mix(w, back, side) {
  const [i, t] = between(w), a = GAITS[i], b = GAITS[i + 1]; step.w = w; step.i = i; step.t = t; step.D = lerp(a.D, b.D, t);
  for (const k of ['ext', 'lane', 'up', 'heel', 'stand']) { const o = step[k], x = a[k], y = b[k], z = BACK[k]; for (let n = 0; n < o.length; n++) o[n] = lerp(lerp(x[n], y[n], t), k === 'ext' ? -z[n] : z[n], back) * (k === 'ext' ? 1 - side : 1); }
}
/** The waves of the body (motion-data.js WAVES) at a real speed w and the part ph of a double step, into out; what a wave does beside its mean comes `much` as strong. */
export function wavesAt(w, ph, out) {
  const [i, t] = between(w), A = GAITS[i], B = GAITS[i + 1], C = trig(ph + (lerp(A.D, B.D, t) - share(w * REAL)) / 2, 0), H = trig(ph + 0.5 + (lerp(A.D, B.D, t) - share(w * REAL)) / 2, 6);
  for (let k = 0; k < WAVES.length; k++) { const a = A.wave[k], b = B.wave[k]; let l = 0, r = 0; for (let n = 0; n < 6; n++) { const c = lerp(a[n + 1], b[n + 1], t); l += c * C[n]; r += c * H[n + 6]; } out[k * 3] = lerp(a[0], b[0], t); out[k * 3 + 1] = l; out[k * 3 + 2] = r; }
  return out;
}
const T12 = new Float64Array(12);
function trig(p, at) { const a = TAU * p, c = Math.cos(a), s = Math.sin(a), c2 = c * c - s * s, s2 = 2 * c * s; T12[at] = c; T12[at + 1] = s; T12[at + 2] = c2; T12[at + 3] = s2; T12[at + 4] = c2 * c - s2 * s; T12[at + 5] = s2 * c + c2 * s; return T12; }

/** A curve through the keys (us, vs); s0, s1 = how steep it is at its two ends (left out: as the keys go). */
export function curve(us, vs, u, s0, s1) {
  const n = us.length; let i = 1; while (i < n - 1 && us[i] < u) i++;
  const at = (k) => (k <= 0 ? (s0 === undefined ? (vs[1] - vs[0]) / (us[1] - us[0]) : s0) : k >= n - 1 ? (s1 === undefined ? (vs[n - 1] - vs[n - 2]) / (us[n - 1] - us[n - 2]) : s1) : (vs[k + 1] - vs[k - 1]) / (us[k + 1] - us[k - 1]));
  const d = us[i] - us[i - 1], x = clamp((u - us[i - 1]) / d, 0, 1), x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * vs[i - 1] + (x3 - 2 * x2 + x) * at(i - 1) * d + (3 * x2 - 2 * x3) * vs[i] + (x3 - x2) * at(i) * d;
}

/* ------------------------------------------------------------------ a foot */

/** The five numbers of a foot (figure.js POSE): before him, to his right, up, the heel, how far it points outwards. */
const FIVE = ['f', 'r', 'z', 'h', 'y'], MOST = [9, 7, 7, 22, 14], LEG_V = [12, 10, 11, 26, 18];
/** f r z h y: where it is; X Y yaw: its spot of the grass; v: how fast it goes, seen from his body; o, w: how far it still is from the way of a step, and how fast that changes. */
export const foot = () => ({ on: true, rush: 0, X: 0, Y: 0, yaw: 0, lift: 0, new: false, up: false, low: false, here: false, went: true, f: 0, r: 0, z: 0, h: 0, y: 0, v: new Float64Array(5), was: new Float64Array(5), o: new Float64Array(5), w: new Float64Array(5), soft: 20 });
/** So quickly (1/s) a foot that leaves the grass is on the way of its step: before it is up it goes nowhere, or it would be dragged. */
const OFF = 60;
/** He stands anew: no foot has a speed. */
export function rested(ft) { ft.v.fill(0); ft.o.fill(0); ft.w.fill(0); FIVE.forEach((k, i) => { ft.was[i] = ft[k]; }); }
const P = new Float64Array(5), Q = new Float64Array(5);
/** What is left of a difference x with a speed v after dt, when it dies away softly (as fast as k says): the same at every speed of the screen. */
export const fade = (o, w, i, k, dt) => { const c = w[i] + k * o[i], e = Math.exp(-k * dt); o[i] = (o[i] + c * dt) * e; w[i] = (w[i] - k * c * dt) * e; };

/**
 * One stretch of time dt (s): where the feet of the man m are now (m.feet). moved = the way he was drawn on (m); taken = [left, right]: an act has this
 * foot. m.way (motion.js) = his way to run; m.put = [forward, to his right] how far beside him his weight wants the next tread (m of his body);
 * m.haste 0..1 = how much he needs a foot on the ground at once.
 */
export function steps(m, dt, moved, taken) {
  // (m.stroll: a walk that is looked at from near, before the match. Then his speed is that of the body as it is drawn, nearly four times life size, and not that of the match: long calm steps, not the quick short ones that suit the pitch)
  const goes = Math.hypot(m.vx, m.vy), v = m.stroll ? Math.hypot(m.vx, m.vy / KY) * (REAL / m.u) : goes, going = v > STANDS, u = m.u, F = m.feet, soft = m.cut ? 1 : part(dt, 0.06), own = m.way, put = m.put;
  const vf = (m.ca * m.vx + (m.sa * m.vy) / KY) / u, vr = (-m.sa * m.vx + (m.ca * m.vy) / KY) / u, vb = Math.hypot(vf, vr) || 1e-6;
  // the way he goes, seen from his body: straight ahead (1, 0), to his right (0, 1), backwards (-1, 0). A man stopped by a shoulder
  // has the legs of a runner for a moment more: the shape of a step follows his speed, it does not jump with it
  m.gf += ((going ? vf / vb : 1) - m.gf) * soft; m.gr += ((going ? vr / vb : 0) - m.gr) * soft;
  const gl = Math.hypot(m.gf, m.gr) || 1, df = m.gf / gl, dr = m.gr / gl;
  m.ahead += ((going ? df : 0) - m.ahead) * soft; const ahead = m.ahead, side = m.sideways = Math.abs(dr);
  m.run += (clamp((v - 2.4) / 3, 0, 1) * Math.max(0, ahead) - m.run) * soft; m.effort += (clamp((v - 2.2) / 7.5, 0, 1) - m.effort) * soft; m.pacing += (v - m.pacing) * soft;
  // (short quick steps when he stops, turns hard or sets off; his own length of step)
  const D = share(v), L = ((m.stroll ? (v > 0.4 ? (1.86 * goes) / rate(v) : 0.9) : stride(v)) * own.step * (1 - 0.24 * m.short) * (1 - 0.05 * (m.worn || 0))) / (1 + 0.5 * Math.max(0, m.tired) * 0.12);
  // a foot comes down this far ahead of him and leaves the ground as far behind him
  m.half += ((going ? Math.min(0.5, (vb * D * L) / (2 * goes)) : 0) - m.half) * soft;
  m.v = v; const run = m.run, half = m.half; mix(Math.max(m.pacing, 0) / REAL, Math.max(0, -ahead), side); m.cadence = L;
  const lane = (s) => (s ? 1 : -1) * lerp(lerp(0.12 + 0.05 * m.alert + 0.08 * m.guard + 0.05 * m.set + own.wide, 0.055 + own.lane, run), 0.17, side * 0.8);
  const phase = (s) => frac(m.ph + s * 0.5), free = (s) => !F[s].on && !taken[s];
  // setting off: the foot that is further behind leaves the ground first
  if (going && !m.went && !free(0) && !free(1)) { const back = (s) => F[s].f * df + F[s].r * dr, first = back(LEFT) < back(RIGHT) ? LEFT : RIGHT; m.ph = frac(D + 0.001 - first * 0.5); }
  m.went = going;
  let dph = going ? moved / L : 0;
  // a leg in the air comes down in time, however slow he has become, and at once when his weight needs it
  if (free(0) || free(1)) dph = Math.max(dph, dt / (going ? 1.05 : m.quick ? 0.46 : 0.72)) + dt * 1.7 * m.haste;
  else if (!going && dt > 0) {
    // standing: a foot that stands badly is put right, one after the other
    let worst = -1, most = 1;
    for (const s of [LEFT, RIGHT]) {
      if (taken[s]) continue;
      const t = m.rest(s), d = Math.hypot(F[s].f - t[0], F[s].r - t[1]) / 0.15 + Math.abs(wrap(F[s].yaw - m.a - (s ? 1 : -1) * t[2])) / 0.62;
      if (d > most) { most = d; worst = s; }
    }
    if (worst >= 0) { m.quick = most > 1.6; m.ph = frac(0.6 - worst * 0.5); m.raise(worst); dph = dt / (m.quick ? 0.46 : 0.72); }
  }
  let hurry = 0; if (m.hurry && (free(0) || free(1))) dph += dt * 2.6;
  const was = m.ph; m.ph += dph; m.dph = dph;
  const every = dph > 0 ? dt / dph : 1;                    // a double step takes this long now (s)
  for (const s of [LEFT, RIGHT]) {
    const ft = F[s], k = lane(s), sign = s ? 1 : -1, down = Math.floor(m.ph + s * 0.5) > Math.floor(was + s * 0.5);
    if (down) m.trod = (m.trod || 0) + 1;
    if (taken[s]) { ft.on = false; ft.rush = 0; continue; }
    if (ft.rush > 0) { // the standing leg of a kick is needed now: beside the ball, before him as far as his weight wants it
      const T = ft.rush, g = Math.min(dt, T); ft.rush -= dt; ft.new = false;
      // (from where it is and as fast as it goes, to stand still on the grass when it is there)
      const to = [0.1 + 0.5 * clamp(put[0], -0.1, 0.2), k, 0, 0, 0.12]; for (let i = 0; i < 5; i++) ft[FIVE[i]] = hermite(ft[FIVE[i]], ft.v[i], to[i], i === 0 ? -vf : i === 1 ? -vr : 0, T, g);
      ft.z = Math.max(0, ft.z);
      if (ft.rush <= 0) m.lock(s, ft.f, ft.r, ft.y);
      continue;
    }
    if (ft.on) {
      // it stays where it is; the heel comes up over the toes as he goes away from it, and off
      ft.f = m.F(ft.X, ft.Y); ft.r = m.R(ft.X, ft.Y); ft.y = clamp(sign * wrap(ft.yaw - m.a), -1.3, 1.5); ft.z = 0;
      const phi = phase(s), fwd = Math.max(0, ahead), roll = going && phi <= D + 0.15 ? curve(STAND, step.stand, clamp(phi / D, 0, 1)) * Math.max(fwd, 1 - side) : 0, behind = going ? smooth((-(ft.f * df + ft.r * dr) - 0.24) / 0.3) * fwd : 0, tip = 0.95 * smooth((Math.hypot(Math.min(0, ft.f), ft.r * 0.8) - 0.3) / 0.24);
      ft.h += (Math.max(roll, behind, tip) - ft.h) * part(dt, going ? 0.02 : 0.06);
      const twist = Math.abs(sign * wrap(ft.yaw - m.a) - 0.1), alone = !F[1 - s].on && !taken[1 - s], away = Math.hypot(ft.f, ft.r * 1.1), left = (away > 0.6 && (!going || ft.f * df + ft.r * dr < 0.3 || away > 0.8)) || (m.haste < 0.15 && -(ft.f * df + ft.r * dr) > 0.45), off = going && !down && phi > D && phi < 0.94 && (D < 0.5 || !alone);
      // (one foot after the other: who does not run has one on the grass, so the one in the air comes down first, quickly)
      const far = left && (!alone || run > 0.6 || away > 0.74); if (left && !far) hurry = 1;
      if (off || far || (twist > 1.15 && !free(1 - s) && F[1 - s].on)) m.raise(s);
    }
    if (ft.on) continue;
    if (ft.went !== going) { ft.went = going; if (!ft.new) { ft.new = true; ft.here = false; } }   // (the step he was in becomes another one: it goes over softly)
    const g = clamp((phase(s) - ft.lift) / Math.max(0.12, 1 - ft.lift), 0, 1);
    const secs = Math.max(0.05, (1 - ft.lift) * every), t = m.rest(s), Z = { m, s, sign, going, run, half, side, df, dr, k, t, own, put, steep: -vb * secs - 2 * half };
    const lands = !ft.new && (down || g >= 0.995); way(Z, lands ? 1 : g, P);
    if (ft.new) {
      // it goes on from where it is, as fast as it goes: the rest runs out before it is down
      ft.new = false; ft.low = !ft.up; const g1 = Math.min(1, g + 0.02); way(Z, g1, Q); ft.soft = clamp(6.5 / (secs * (1 - g) + 0.01), 14, 48);
      for (let i = 0; i < 5; i++) { const now = ft[FIVE[i]] + (ft.here ? 0 : ft.v[i] * dt); ft.o[i] = now - P[i]; ft.w[i] = clamp(ft.v[i] - (Q[i] - P[i]) / ((g1 - g || 1) * secs), -MOST[i], MOST[i]); }
            ft.here = false;
    } else for (let i = 0; i < 5; i++) fade(ft.o, ft.w, i, i === 2 && ft.low ? OFF : ft.soft, dt);
    // (and never faster than a leg can)
    for (let i = 0; i < 5; i++) { const most = LEG_V[i] * dt; ft[FIVE[i]] = clamp(P[i] + ft.o[i], ft.was[i] - most, ft.was[i] + most); }
    if (ft.up && !lands && ft.z < 0.03 && Math.hypot(ft.f, ft.r) > 0.55) { ft.o[2] = 0.03 - P[2]; ft.w[2] = 0; ft.z = 0.03; }
    const touch = !lands && ft.up && ft.z <= 0; ft.z = Math.max(0, ft.z); if (ft.z > 0.022) ft.up = true;
    // (what touches the grass stands: his plan may have changed under him, but a foot is never dragged along; the next step puts it right)
    if (touch) { m.ph = Math.ceil(m.ph + s * 0.5) - s * 0.5; m.lock(s, ft.f, ft.r, ft.y); if (free(1 - s)) { const o = F[1 - s]; o.lift = phase(1 - s); o.new = true; } }
    if (lands) { // (it came down a part of a picture ago, and has stood since then)
      const ago = down ? clamp(frac(m.ph + s * 0.5) * every, 0, dt) : 0; ft.f -= vf * ago; ft.r -= vr * ago; m.lock(s, ft.f, ft.r, ft.y);
    }
  }
  m.hurry = hurry;
  if (dt > 0) for (const ft of F) for (let i = 0; i < 5; i++) { const x = ft[FIVE[i]]; ft.v[i] = clamp((x - ft.was[i]) / dt, -MOST[i], MOST[i]); ft.was[i] = x; }
}
/**
 * He is under way already when the picture opens (lineup.js): he has walked here for a while, so his feet are somewhere in a step and he does not set off with all the others. part = 0 .. 1, how much further in his double step
 * he is than who has 0.
 */
export function underWay(m, part) {
  const v = Math.hypot(m.vx, m.vy), x = m.x, y = m.y, trod = m.trod, dt = 1 / 40, n = Math.round((1.2 + (part * 1.86 * m.way.step) / rate(Math.hypot(m.vx, m.vy / KY) * (REAL / m.u))) / dt); if (v < STANDS) return;
  m.x = x - m.vx * n * dt; m.y = y - m.vy * n * dt; for (const s of [LEFT, RIGHT]) { const t = m.rest(s); m.lock(s, t[0], t[1], t[2]); rested(m.feet[s]); }
  for (let k = n - 1; k >= 0; k--) { m.x = x - m.vx * k * dt; m.y = y - m.vy * k * dt; steps(m, dt, v * dt, [false, false]); }
  m.pace = m.ph; m.trod = trod;
}
/** After T seconds at x1 with the speed v1, now at x0 with v0: where it is in g seconds. */
export function hermite(x0, v0, x1, v1, T, g) { const x = clamp(g / T, 0, 1), x2 = x * x, x3 = x2 * x; return (2 * x3 - 3 * x2 + 1) * x0 + (x3 - 2 * x2 + x) * v0 * T + (3 * x2 - 2 * x3) * x1 + (x3 - x2) * v1 * T; }

/** So far before him and beside him (m of his body) a foot is put down at the most. */
const AHEAD = 0.52, BESIDE = 0.43;
/** Where a foot in the air belongs at the part g of its way. */
function way(Z, g, out) {
  const { m, sign, going, run, half, side, own, put, t } = Z;
  if (!going) { // he only puts it right
    out[0] = t[0]; out[1] = t[1]; out[2] = 0.085 * Math.sin(Math.PI * g) ** 1.3 * (1 + 0.6 * own.kick); out[3] = 0.3 * Math.sin(Math.PI * g) ** 2; out[4] = t[2]; return;
  }
  const fwd = 1 - side, ends = Z.steep, e = clamp((m.pacing / REAL - 6.2) / 4, 0, 1);
  const along = lerp(-half, half, g) + curve(SWING, step.ext, g, ends, ends), lift = curve(SWING, step.up, g) * lerp(1, own.up, run) * lerp(1, 0.75, side) * (1 + 0.12 * e);
  const lane = lerp(Z.k, sign * Math.abs(curve(SWING, step.lane, g)) + sign * own.lane, run * fwd);
  // (with the ball at his feet the better one reaches out for it before it comes down)
  const x = m.touch > 0 && (m.look.left ? sign < 0 : sign > 0) ? clamp((g - 0.5) / 0.5, 0, 1) : 0, ball = x ? m.touch * fwd * Math.sin(Math.PI * x) ** 2 : 0;
  out[0] = clamp(0.02 + put[0], -0.3, 0.3) + Z.df * along; out[1] = clamp(put[1], -0.3, 0.3) + lane + Z.dr * along;
  if (ball) { out[0] += clamp(m.ballF - 0.1 - out[0], -0.15, 0.4) * ball; out[1] += clamp(m.ballR - out[1], -0.34, 0.34) * ball; }
  // (no further from under him than he can stand on it without going down on his knees)
  out[0] = Math.min(out[0], AHEAD); out[1] = clamp(out[1], -BESIDE, BESIDE);
  out[2] = Math.max(0, lift); out[3] = curve(SWING, step.heel, g) * lerp(1, own.heel, run) * lerp(0.45, 1, fwd) + 0; out[4] = 0.1 + own.toe + sign * clamp(wrap(m.aim - m.a) * 0.6, -0.6, 0.6);
}
