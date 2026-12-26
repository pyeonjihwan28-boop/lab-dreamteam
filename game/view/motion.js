// view/motion.js - the weight of a man of the match: how his trunk, his hips and his arms go over his steps (gait.js), and where his weight wants the next tread.
// His body is carried as real runners carry theirs at that speed (motion-data.js) and in his own way; it leans by where his feet are put, into a curve, back when
// he stops, forward when he sets off; a shoulder that meets him throws him off his line and he catches himself; who waits shifts his weight. For the eye only:
// nothing of this goes back to the match, his hips stay where the match has him, and what is anybody's own follows from his id, so it is the same on every screen.

import { AT as A, POSE, hash, poseOf } from './figure.js';
import { REAL, STANDS, fade, hermite, wavesAt } from './gait.js';
import { RUNNER, RUNNERS, WAVES } from './motion-data.js';
import { clamp, lay, smooth } from './moves.js';

const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t, part = (dt, s) => 1 - Math.exp(-dt / s);
const W = Object.fromEntries(WAVES.map((k, i) => [k, i * 3])), B = new Float64Array(WAVES.length * 3);

/* ------------------------------------------------------------------ his own way */

/**
 * How this man moves: between two of the eleven runners of motion-data.js, by a hash of his id; a tall man steps longer, a broad one sits a little deeper with
 * his arms further out, a good one (ovr) runs quieter. Small lasting differences, never a caricature. step = his length of step against the usual one.
 */
export function ownWay(key, look, ovr = 80) {
  const h = hash(`way${key}`), r = (n) => (hash(`${n}:${key}`) % 1000) / 1000, a = RUNNERS[h % RUNNERS.length], b = RUNNERS[(h >>> 8) % RUNNERS.length], t = 0.25 + 0.5 * r('mix'), d = {}, good = clamp((ovr - 80) / 20, -1, 1), broad = (look.wide - 1) * 10;
  RUNNER.forEach((k, i) => { d[k] = lerp(a[i], b[i], t); });
  const of = (n, most) => (r(n) * 2 - 1) * most;
  return {
    step: clamp(1 - 0.09 * d.cad + of('step', 0.025), 0.92, 1.08) * look.tall, lean: clamp(d.lean * 0.8 + of('lean', 0.035), -0.09, 0.11) - 0.015 * good, bounce: clamp(1 + d.bounce * 14 + of('bounce', 0.12) - 0.1 * good - 0.05 * broad, 0.65, 1.4),
    arm: clamp(1 + d.arm * 1.2 + of('arm', 0.14), 0.7, 1.35), armAt: clamp(d.armAt * 0.8 + of('armAt', 0.05), -0.2, 0.2), elbow: clamp(d.elbow * 1.1 + of('elbow', 0.16), -0.36, 0.36), hinge: clamp(1 + d.elbowMove * 1.6, 0.6, 1.5), out: clamp(d.out * 0.8 + 0.03 * broad + of('out', 0.05), -0.1, 0.16),
    turn: clamp(1 + d.turn * 2.4 + of('turn', 0.12), 0.65, 1.4), hips: clamp(1 + d.hips * 3 + of('hips', 0.2), 0.6, 1.5), up: clamp(1 + d.kick * 1.6 + of('up', 0.12), 0.76, 1.28), heel: clamp(1 + d.heel * 0.6 + of('heel', 0.05), 0.85, 1.18), kick: r('kick'),
    lane: clamp(d.lane * 0.35, -0.025, 0.03), toe: clamp(d.toe * 0.8 + of('toe', 0.1), -0.14, 0.22), wide: of('wide', 0.03) + 0.008 * broad, sit: 0.012 * r('sit') + 0.008 * Math.max(0, broad), lame: of('lame', 0.05), lasts: clamp(0.65 - 0.4 * good, 0.3, 1),
    // standing: how his arms hang, how his weight goes from leg to leg (s), how often he steps on the spot (s)
    hang: [of('ha', 0.2), of('hb', 0.2), of('hc', 0.28) + 0.1, of('hd', 0.28) + 0.1, of('he', 0.07), of('hf', 0.06)], sway: 3.6 + 2.8 * r('sway'), at: r('at') * 9, fidget: 3.6 + 4.5 * r('fidget'), leg: r('leg') < 0.5 ? -1 : 1,
  };
}

/* ------------------------------------------------------------------ weight */

/** A spring s = [where, how fast] on its way to `to`: w = how stiff (rad/s), z = how damped (under 1 it goes a little past). Worked out, so it is the same on every screen. */
export function spring(s, to, w, z, dt) {
  const x = s[0] - to, q = Math.sqrt(1 - z * z) * w, e = Math.exp(-z * w * dt), c = Math.cos(q * dt), n = Math.sin(q * dt), b = (s[1] + z * w * x) / q, y = e * (x * c + b * n);
  s[0] = to + y; s[1] = e * (b * q * c - x * q * n) - z * w * y;
}

/** So far (rad) a body lies into a pull at the most: to a side, setting off, stopping; half of it comes at `half` m/s2 of the match. */
const LIES = { side: 0.34, off: 0.26, stop: 0.27, half: 21 }, HIP = 0.87;
/** The shove of a shoulder: the trunk goes so far (rad) with a hard one, on a spring this stiff. */
const SHOVE = { far: 0.46, stiff: 10.5, damp: 0.62, hard: 8 };

/** What a body remembers of its weight. */
export class Motion {
  constructor() { this.lean = new Float64Array(2); this.tilt = new Float64Array(2); this.sink = new Float64Array(2); this.pf = new Float64Array(2); this.pr = new Float64Array(2); this.pw = new Float64Array(2); this.o = new Float64Array(POSE.length); this.w = new Float64Array(POSE.length); this.was = new Float64Array(POSE.length); this.v = new Float64Array(POSE.length); this.q1 = new Float64Array(POSE.length); this.kept = new Float64Array(POSE.length); this.hid = false; this.place(); }
  /** He stands here at once. */
  place() { for (const a of [this.lean, this.tilt, this.sink, this.pf, this.pr, this.pw, this.o, this.w, this.was, this.v]) a.fill(0); this.t = 0; this.spot = 0; this.side = 0; this.near = 0; this.nearR = 0; this.push = 0; this.next = 0; this.late = 0; this.fix = false; this.fresh = true; this.hard = 0; this.kick = null; this.off = 0; this.pull = 0; this.hid = false; }
}

/** What pulls at him, once in a picture, before his steps: sets m.put (where his weight wants the next tread), m.haste, m.short (gait.js). calm = "reduce motion". */
export function weigh(m, dt, calm) {
  const M = m.mo, af = m.ca * m.ax + m.sa * m.ay, ar = -m.sa * m.ax + m.ca * m.ay, going = m.v > STANDS || Math.hypot(m.vx, m.vy) > STANDS ? 1 : 0, live = going * lerp(0.3, 1, smooth((m.pacing - 1) / 4.5)), all = Math.hypot(af, ar), k = part(dt, 0.028);
  // the lean is made by the feet: they come down on the other side of him than the one he is pulled to
  const side = LIES.side * Math.tanh(ar / LIES.half), fore = af > 0 ? LIES.off * Math.tanh(af / LIES.half) : LIES.stop * Math.tanh(af / LIES.half);
  m.put[0] += (-HIP * Math.tan(fore) * live + 0.3 * M.pf[0] - m.put[0]) * k; m.put[1] += (-HIP * Math.tan(side) * live + 0.34 * M.pr[0] - m.put[1]) * k;
  m.haste = going * smooth((Math.max(Math.abs(ar), -af) - 15) / 20); m.short += (going * clamp((Math.abs(af) - 6) / 26, 0, 1) - m.short) * part(dt, 0.05);
  spring(M.pf, 0, SHOVE.stiff, SHOVE.damp, dt); spring(M.pr, 0, SHOVE.stiff, SHOVE.damp, dt); M.push = Math.hypot(M.pf[0], M.pr[0]); M.all = all; M.calm = calm;
}

/** A shoulder meets him: he is pushed the way (x, y) of the pitch goes; much = how fast they closed (m/s), heavy = the other one against him (1 = the same). */
export function shove(m, x, y, much, heavy = 1) {
  const l = Math.hypot(x, y) || 1, f = (m.ca * x + m.sa * y) / l, r = (-m.sa * x + m.ca * y) / l, v = SHOVE.far * clamp(much / SHOVE.hard, 0.25, 1.25) * clamp(heavy, 0.75, 1.3) * SHOVE.stiff * 1.75, M = m.mo;
  M.pf[1] += f * v * 0.8; M.pr[1] += r * v;
}

/** Who is so near an opponent that shoulders meet: men = all bodies, P(i) = where the match has man i. Once in a picture. */
export function meet(men, f, dt) {
  const half = men.length / 2; if (half < 1) return;
  for (const m of men) { m.mo.next -= dt; m.mo.near *= Math.exp(-dt / 0.12); }
  if (f.phase !== 'play') return;
  for (let i = 0; i < half; i++) for (let k = half; k < men.length; k++) {
    const a = f.players[i], b = f.players[k], dx = b.x - a.x, dy = b.y - a.y; if (dx > 2.6 || dx < -2.6 || dy > 2.6 || dy < -2.6) continue;
    const d = Math.hypot(dx, dy) || 1e-3, A1 = men[i], B1 = men[k]; if (d > 2.6) continue;
    // beside each other: they feel for each other with their arms and lean against each other
    const w = smooth((2.6 - d) / 1.2); for (const [m, s] of [[A1, 1], [B1, -1]]) if (w > m.mo.near) { m.mo.near = w; m.mo.nearR = (s * (-m.sa * dx + m.ca * dy)) / d; }
    const close = -((b.vx - a.vx) * dx + (b.vy - a.vy) * dy) / d; if (d > 1.35 || close < 2.4 || A1.mo.next > 0 || B1.mo.next > 0) continue;
    const heavy = (B1.look.wide * B1.look.tall) / (A1.look.wide * A1.look.tall); A1.mo.next = B1.mo.next = 0.45;
    shove(A1, -dx, -dy, close, heavy); shove(B1, dx, dy, close, 1 / heavy);
  }
}

/* ------------------------------------------------------------------ the body over his steps */

const FEET = new Set(['lf', 'lr', 'lz', 'lh', 'ly', 'rf', 'rr', 'rz', 'rh', 'ry'].map((k) => A[k])), V0 = (w) => lerp(0.9, 0.86, clamp(w / 6, 0, 1));
const IDLE_HIPS = [[A.la, -0.5], [A.ra, -0.5], [A.lo, 0.72], [A.ro, 0.72], [A.le, 1.75], [A.re, 1.75]];

/** How high, how it leans, how the arms go: fills m.q but for the feet, the head and what an act does. */
export function carry(m, dt) {
  const q = m.q, M = m.mo, own = m.way, run = m.run, e = m.effort, v = m.v, going = v > STANDS, g = m.guard * (1 - run) * (1 - m.hold), al = m.alert * (1 - run) * (1 - m.guard);
  const w = Math.max(0, m.pacing) / REAL, go = smooth(m.pacing / 1.6), fwd = lerp(0.45, 1, Math.max(0, m.ahead)) * go, tired = m.tired * (1 - 0.6 * run), worn = Math.max(m.worn || 0, m.tired) * run, walk = go * (1 - run);
  const deep = (1 - walk) * (1 - run) * (1 + 1.4 * tired), breath = deep * Math.sin(m.lungs += dt * (1.7 + 4.5 * m.tired)); m.breath = breath; M.t += dt;
  // (whom nobody sees keeps the attitude he had: his feet and his place go on, his arms need not; when he comes into the picture it goes over softly)
  if (m.unseen && !m.act && !M.fresh) { if (!M.hid) { M.kept.set(m.p); M.hid = true; } for (let k = 0; k < q.length; k++) if (!FEET.has(k)) q[k] = M.kept[k]; q[A.hz] = lerp(0.912, V0(w), go); m.swung = 0; m.bobs = 0; return; }
  if (M.hid) { M.hid = false; m.cut = true; m.tau = 0.07; }
  const V = wavesAt(w, m.pace, B);
  // what pulls at him: forward, and to his right
  const k = part(dt, 0.03); m.fx += (m.ca * m.ax + m.sa * m.ay - m.fx) * k; m.fy += (-m.sa * m.ax + m.ca * m.ay - m.fy) * k; const af = m.fx, ar = m.fy, hard = Math.hypot(af, ar), quiet = M.calm ? 0.5 : 1;
  // (on legs that stand aslant he is lower, and he sits down into a hard turn and a hard stop)
  spring(M.sink, 0.085 * Math.tanh(Math.max(0, hard - 7) / 24) * (going ? 1 : 0.4) + 0.14 * Math.min(0.5, M.push), 15, 0.7, dt);
  const bob = V[W.hz + 1] * fwd * own.bounce * (1 + 0.15 * worn) * (M.calm ? 0.75 : 1);
  q[A.hz] = lerp(0.912, V[W.hz], go) + bob - own.sit - 0.13 * g - 0.045 * al + 0.013 * (breath - deep) - M.sink[0] - 0.03 * m.sideways * go - 0.018 * worn - m.set * (0.05 - 0.09 * Math.sin(Math.PI * clamp(m.hop, 0, 1)));
  q[A.hf] = 0.01 + 0.02 * run;
  q[A.hr] = V[W.hr + 1] * fwd * 0.8 + 0.05 * clamp(M.pr[0], -0.6, 0.6);
  // the trunk goes with the body and comes a moment after it, with a little too much of it
  spring(M.lean, clamp(af > 0 ? af * 0.0135 : af * 0.0235, -0.55, 0.42) * smooth((m.pacing + 1.5) / 4), 19, 0.66, dt); spring(M.tilt, 0.37 * Math.tanh(ar / 22) * go * lerp(0.35, 1, smooth((m.pacing - 1.2) / 4.5)), 22, 0.7, dt);     // (he who goes slowly has nothing to lean against)
  q[A.lean] = lerp(0.03 + own.hang[5] * 0.5, V[W.lean] * Math.max(0, m.ahead) + 0.06 * (1 - Math.max(0, m.ahead)) + own.lean * run, go) + V[W.lean + 1] * fwd + M.lean[0] + 0.27 * g + 0.12 * al + 0.16 * tired + 0.07 * worn + M.pf[0];
  q[A.tilt] = M.tilt[0] + V[W.tilt + 1] * fwd * quiet + own.lame * 0.5 * run * Math.sin(TAU * m.pace) + M.pr[0] + 0.1 * M.near * M.nearR * go;
  // into a turn the hips go first, the shoulders come after them
  M.side += (clamp(m.turning, -9, 9) - M.side) * part(dt, 0.045); const late = clamp(m.turning * 0.022, -0.2, 0.2), after = clamp(M.side * 0.042, -0.34, 0.34);
  q[A.hips] = V[W.hips + 1] * fwd * own.hips + late;
  m.swung = V[W.turn + 1] * fwd * own.turn; q[A.turn] = m.swung - after - 0.35 * M.pr[0];
  // the arms: the swing of a runner in his own measure; they go out to the sides when he has to keep his balance
  const arm = fwd * own.arm * (1 - 0.12 * worn) * (1 - 0.3 * M.push), bias = lerp(0.05, V[W.la] + own.armAt, go) + 0.42 * g + 0.22 * al, bent = lerp(0.32, V[W.le] + own.elbow, go) - 0.14 * worn + 0.65 * g + 0.6 * al, off = (M.off += (Math.tanh(Math.max(0, hard - 8) / 26) - M.off) * part(dt, 0.07)), pull = (M.pull += (clamp(ar / 30, -1, 1) - M.pull) * part(dt, 0.06)), wide = lerp(0.12, V[W.lo] + own.out, go) + 0.5 * g + 0.22 * al + 0.3 * off + 0.12 * m.sideways * go + 0.04 * breath + 0.3 * m.set + 1.1 * M.push;
  for (let s = 0; s < 2; s++) {
    const a = s ? A.ra : A.la, o = s ? A.ro : A.lo, x = s ? A.re : A.le, sign = s ? 1 : -1, inner = pull * sign * go, near = M.near * Math.max(0, M.nearR * sign) * go;
    q[a] = bias + V[W.la + 1 + s] * arm + own.lame * sign * run - 0.5 * M.pf[0] - 0.12 * near; q[o] = wide + V[W.lo + 1 + s] * arm - 0.16 * inner - 0.5 * M.pr[0] * sign + 0.4 * near;
    q[x] = Math.max(0.1, bent + V[W.le + 1 + s] * fwd * own.hinge - 0.5 * M.push - 0.25 * off + 0.15 * near);
  }
  m.bobs = bob;
  if (go < 0.99) waits(m, dt, q, 1 - go, g, al);
}

/** Who stands: nobody is a picture. His weight goes from leg to leg, he settles his shoulders, his arms hang as his arms hang; a keeper and a defender stay on their toes. */
function waits(m, dt, q, w, g, al) {
  const M = m.mo, own = m.way, t = M.t + own.at, calm = M.calm ? 0.35 : 1, tense = clamp(g + al, 0, 1), s1 = Math.sin((TAU * t) / own.sway), shift = own.leg * Math.tanh(1.9 * s1) * w * calm, s2 = Math.sin(t * 0.83 + own.at * 2), s3 = Math.sin(t * 1.37 + own.at), s4 = Math.sin(t * 2.21 + own.at * 3), easy = w * (1 - tense);
  q[A.hr] += 0.026 * shift * (1 - 0.5 * tense); q[A.tilt] -= 0.072 * shift * (1 - 0.6 * tense); q[A.hz] -= 0.008 * shift * shift; q[A.hips] += (0.07 * shift + 0.03 * s2 * calm) * (1 - tense); q[A.turn] += 0.055 * s2 * easy * calm; q[A.lean] += 0.025 * s3 * easy * calm;
  const h = own.hang; q[A.la] += (h[0] + 0.09 * s3 * calm) * easy; q[A.ra] += (h[1] - 0.08 * s4 * calm) * easy; q[A.le] += (Math.max(-0.15, h[2]) + 0.1 * s4 * calm) * easy; q[A.re] += (Math.max(-0.15, h[3]) + 0.11 * s2 * calm) * easy; q[A.lo] += (h[4] + 0.03 * s2 * calm) * easy; q[A.ro] += (h[4] - 0.03 * s3 * calm) * easy;
  // on his toes: small quick give in the knees, hands that are ready
  if (tense > 0.01) { const n = Math.sin(TAU * 1.55 * t) * tense * w * calm; q[A.hz] -= 0.011 * (1 + n); q[A.la] += (0.07 * s4 + 0.02 * n) * tense * w * calm; q[A.ra] += (0.07 * s3 - 0.02 * n) * tense * w * calm; q[A.lo] += 0.05 * s2 * tense * w * calm; q[A.ro] -= 0.05 * s2 * tense * w * calm; q[A.tilt] += 0.03 * s2 * tense * w * calm; }
  // nobody waits like the man beside him: hands on the hips, a shake of the legs, or he just stands
  if (m.idle > 0.01) {
    const i = m.idle * w, way = Math.floor(m.seed * 997) % 4;
    if (way === 0) { for (const [k, to] of IDLE_HIPS) q[k] = lerp(q[k], to + (k === A.la || k === A.ra ? 0.3 * h[0] : 0.4 * h[4]) + 0.04 * s3 * calm, i); q[A.tilt] += 0.05 * i; } else if (way === 1) {
      const b = Math.sin(M.t * 11 + m.seed * 7) * (0.5 + 0.5 * Math.sin(t * 0.6)) * calm; q[A.hz] += (0.012 * b - 0.03) * i; q[A.la] += 0.25 * b * i; q[A.ra] -= 0.25 * b * i; q[A.le] = lerp(q[A.le], 0.9 + h[2], i); q[A.re] = lerp(q[A.re], 0.9 + h[3], i); q[A.lean] += 0.06 * i;
    } else if (way === 2) { q[A.tilt] -= 0.06 * i; q[A.hr] += 0.03 * i; q[A.lo] += 0.08 * i; }
  }
  // now and then he puts a foot somewhere else (gait.js finds that it stands badly)
  if (!M.calm && w > 0.9 && !tense) { M.late += dt; if (M.late > own.fidget) { M.late = 0; M.spot = (M.spot || 0) + 1; } } else M.late = Math.min(M.late, own.fidget * 0.3);
}
/** Where a foot of his likes to stand beside the usual place, for now: [forward, outwards, turned out]. */
export const spotOf = (m, s) => { const n = m.mo.spot || 0; if (!n || (n + s) % 2) return NOTHING; const h = hash(`spot${n}${m.i}`); SPOT[0] = ((h % 100) / 100 - 0.4) * 0.2; SPOT[1] = (((h >>> 8) % 100) / 100) * 0.1; SPOT[2] = (((h >>> 16) % 100) / 100 - 0.4) * 0.5; return SPOT; };
const NOTHING = [0, 0, 0], SPOT = [0, 0, 0];

/* ------------------------------------------------------------------ from one thing into the next */

/** The legs go over first, the hips with them, the trunk and the arms a few pictures later: so much slower than the act says. */
const LATER = POSE.map((k) => ({ lean: 1.35, tilt: 1.35, turn: 1.3, nod: 1.3, hips: 1.05, la: 2, ra: 2, lo: 2, ro: 2, le: 2, re: 2 })[k] || 1);
/**
 * What he was runs out into what he is now, with the speed it had: nothing starts with a jolt. p = his attitude a picture ago, q = what he does now; when
 * something new began (m.cut) the difference and its speed are taken down in m.mo.o and w and die away in about m.tau (s).
 */
export function goOver(m, p, q, dt, cut) {
  const M = m.mo, { o, w, v, q1 } = M;
  if (cut) { o.fill(0); w.fill(0); v.fill(0); M.fix = false; } else if (m.cut) { for (let k = 0; k < o.length; k++) { o[k] = p[k] + v[k] * dt - q[k]; w[k] = v[k]; q1[k] = q[k]; } M.fix = true; } else {
    // (how fast the new thing goes by itself is known a picture later)
    if (M.fix && dt > 0) { for (let k = 0; k < o.length; k++) w[k] -= clamp((q[k] - q1[k]) / dt, -FAST, FAST); M.fix = false; }
    for (let k = 0; k < o.length; k++) fade(o, w, k, 2.1 / (m.tau * (m.mo.arms && LATER[k] === 2 ? 1.3 : LATER[k])), dt);
  }
  m.cut = false;
}
const FAST = 12;
/** How fast his attitude p goes now (most = the fastest muscles can), for the next goOver(). */
export function runsOut(m, p, most, dt) { const { was, v } = m.mo; for (let k = 0; k < p.length; k++) { v[k] = dt > 0 && !m.mo.fresh ? clamp((p[k] - was[k]) / dt, -most[k], most[k]) : 0; was[k] = p[k]; } m.mo.fresh = false; }

const LEGS = [[A.lf, A.lr, A.lz, A.lh, A.ly], [A.rf, A.rr, A.rz, A.rh, A.ry]], AT0 = poseOf();
/**
 * The leg that strikes, up to the contact: from where it was when the act began, as fast as it went, to the ball (m.bf br bz) with the speed of a boot. The match
 * leaves five pictures for it: a leg that is behind him swings through from there, one that is not far enough behind is drawn back first, the heel up, just so far
 * that there is a swing in it.
 */
export function strike(m, p, act, name, dt) {
  const M = m.mo, leg = LEGS[m.left ? 0 : 1];
  if (act.t > act.hit) { if (M.kick) { M.kick = null; } return; }
  if (m.bf === undefined || !(act.hit > 0)) return;
  if (act.hit - act.t > SWINGS) return;     // (with time for it the leg goes back first, as the act has it)
  if (!M.kick) M.kick = { t: act.t - dt, at: leg.map((k) => M.was[k]), v: leg.map((k) => M.v[k]) };
  const K = M.kick, T = Math.max(0.02, act.hit - K.t), g = act.t - K.t, S = SWING_OF[name] || SWING_OF.shot; lay(name, 0, AT0, { left: m.left });
  const to = [m.bf, m.br, m.bz, AT0[leg[3]], AT0[leg[4]]], from = m.bf - S.far, lack = clamp((K.at[0] - from) / 0.3, 0, 1), T1 = T * S.back * smooth(lack * 2);
  // (far = the way of the boot, up and heel = how it is at its furthest point behind; back = so much of the time goes into getting there)
  const mid = [Math.min(from, K.at[0]), lerp(K.at[1], m.br, 0.5), Math.max(S.up, K.at[2]), Math.max(S.heel, K.at[3]), K.at[4]], drawn = T1 > 0.008, T2 = drawn ? T - T1 : T, x0 = drawn ? mid[0] : K.at[0], boot = clamp((S.whip * (m.bf - x0)) / T2, 4, BOOT);
  leg.forEach((k, i) => {
    if (drawn && g < T1) p[k] = hermite(K.at[i], K.v[i], mid[i], 0, T1, g);
    else p[k] = hermite(drawn ? mid[i] : K.at[i], drawn ? 0 : K.v[i], to[i], i === 0 ? boot : 0, T2, drawn ? g - T1 : g);
  });
}
const BOOT = 13, SWINGS = 0.1, SWING_OF = { pass: { far: 0.24, up: 0.12, heel: 0.6, back: 0.42, whip: 1.25 }, long: { far: 0.42, up: 0.24, heel: 1.2, back: 0.42, whip: 1.4 }, shot: { far: 0.44, up: 0.27, heel: 1.4, back: 0.42, whip: 1.45 }, finesse: { far: 0.38, up: 0.24, heel: 1.1, back: 0.42, whip: 1.35 }, volley: { far: 0.4, up: 0.4, heel: 1, back: 0.42, whip: 1.4 }, punt: { far: 0.44, up: 0.3, heel: 1.4, back: 0.42, whip: 1.4 } };
/** Which leg strikes: the one that is behind him has the swing in it, and the other one is put down beside the ball; between two that are alike the free one, then his better one. */
export const strikes = (m) => { const at = (s) => m.feet[s].f + (m.feet[s].on ? 0.16 : 0) - ((m.look.left ? 0 : 1) === s ? 0.1 : 0); return at(0) < at(1) ? 0 : 1; };
/**
 * The legs of a man who jumps, air (m of his body) off the ground, t s after the contact (before it: less than 0): off one foot, that leg trails behind him, the
 * knee of the other one goes up; with the head through the ball both come forward under him, and he comes down on them.
 */
export function leap(m, q, t, air) {
  const k = smooth(air / 0.14), snap = smooth((t + 0.03) / 0.13), off = LEGS[m.look.left ? 1 : 0], free = LEGS[m.look.left ? 0 : 1], w = m.look.left ? -1 : 1;
  const set = ([f, r, z, h, y], side, F, Z, H) => { q[f] = F; q[r] = side * w * (0.1 + 0.03 * k); q[z] = air + Z * k; q[h] = H * k; q[y] = 0.15; };
  set(off, -1, lerp(lerp(-0.16, -0.34, k), lerp(-0.08, 0.06, k), snap), lerp(0.2, 0.08, snap), lerp(1.35, 0.35, snap)); set(free, 1, lerp(lerp(0.08, 0.2, k), lerp(0.1, 0.16, k), snap), lerp(0.34, 0.13, snap), lerp(0.55, 0.15, snap));
}
const ARMS = [A.la, A.lo, A.le, A.ra, A.ro, A.re], AT1 = poseOf();
/** A kick that is there in a few pictures: his arms go straight to where they are at the ball, not back first and then forth again. */
export function armsOn(m, name, q, left) { m.mo.arms = true; AT1.set(q); lay(name, 0, AT1, { left }); for (const k of ARMS) q[k] = AT1[k]; }
/** After the contact the leg goes on as hard as he struck it and where he sent it: off = that way against the one he faces (rad), fast = how fast the ball went (m/s). */
export function through(m, q, u, off, fast) {
  if (u <= 0) { m.mo.hard = 0; return; }
  const M = m.mo; if (!M.hard) M.hard = clamp(fast / 26, 0.45, 1.15);
  const h = lerp(1, clamp(0.45 + 0.62 * M.hard, 0.6, 1.12), smooth(u / 0.2)), d = clamp(off, -0.8, 0.8) * smooth(u / 0.25) * (1 - smooth((u - 0.6) / 0.4)), k = m.left ? 0 : 1, z = k ? A.rz : A.lz, r = k ? A.rr : A.lr;
  q[z] *= h; q[k ? A.rf : A.lf] *= lerp(1, h, 0.5); q[A.la] *= h; q[A.ra] *= h; q[A.turn] = q[A.turn] * h + 0.3 * d; q[A.hips] = q[A.hips] * h + 0.22 * d; q[r] += 0.24 * d;
}
