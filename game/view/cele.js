// view/cele.js - the common form of a celebration, for the match (actors.js) and for the entrance (walkout-man.js): what he does with his body, where he goes on the
// ground, how he leaves it and turns in the air, what flies and is heard, what his mates do, and from when on the picture may go near his face. A plan() is made
// once, at the goal; from then on everything is a function of the time alone, so it is the same at every speed of a screen. Nothing here draws, and nobody is known by name.
//
// THE CLOCK of a celebration: t = 0 is the beginning of the act (the knees go down, the foot leaves the grass); the run-up lies before it (t < 0), as long as run.s says.
// ANGLES of the ground (head, spin.to, face): 0 = to the side of the picture he runs to, + = towards us, - = away from us. Everything is written for the right side of the
// picture, right foot, right arm; on the left it is the same in a mirror. LENGTHS of the body are metres of his body (figure.js POSE), of the ground metres of the pitch.

import { FIELD, N } from '../live-sim.js';
import { AT, POSE } from './figure.js';
import { clamp, compile, layOn, smooth } from './moves.js';

const lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU), G = 9.8;

/* ------------------------------------------------------------------ the form */

const FOOT = new Set(['lf', 'lr', 'lz', 'lh', 'ly', 'rf', 'rr', 'rz', 'rh', 'ry']);
/** What a mark may be: turf = the grass flies off, land = he comes down, slide = he begins to slide, clap = hands meet, hit = bodies meet. */
export const MARKS = Object.freeze(['turf', 'land', 'slide', 'clap', 'hit']);
/** How a man can be at the end of his act. */
export const ENDS = Object.freeze(['stands', 'knees', 'seat', 'belly']);
/** The times (s): the run-up and the time until the picture may go near him; the run-up and the whole act. show.js cuts to the replay at 3.75. */
export const TIMES = Object.freeze({ near: 2.8, all: 3.7, most: 3.75 });

/** One man's part: see work/celebrate/progress.md for every word. */
function part(o, len, where) {
  const bad = (s) => { throw new Error(`celebration ${where}: ${s}`); };
  if (o.show) return Object.freeze({ show: o.show, every: o.every || 1, from: -9, tracks: null, feet: o.feet || [], leaps: [], spin: o.spin || null, way: o.way || [[0, 0]], bend: [], slides: o.slides || [], grass: [], marks: o.marks || [], loop: null });
  const keys = o.keys || []; if (!keys.length) bad('no keys');
  keys.forEach(([t, p], i) => { if (i && !(t > keys[i - 1][0])) bad(`the keys are not in order at ${t}`); for (const [k, v] of Object.entries(p)) { if (!(k in AT)) bad(`"${k}" is no number of a POSE`); if (k === 'air') bad('"air" comes from leaps'); if (!Number.isFinite(v)) bad(`${k} at ${t}`); } });
  const named = keys.filter(([, p]) => Object.keys(p).some((k) => FOOT.has(k))), feet = o.feet || (named.length ? [[named[0][0], 99]] : []);
  for (const m of o.marks || []) if (!MARKS.includes(m.do)) bad(`no such mark: ${m.do}`);
  if (o.spin && !(o.spin.keys && Number.isFinite(o.spin.to))) bad('spin needs keys and to');
  return Object.freeze({ show: '', from: keys[0][0], tracks: compile(keys), looks: keys.some(([, p]) => 'look' in p), feet, leaps: (o.leaps || []).map((l) => ({ ...l, s: 2 * Math.sqrt((2 * l.h) / G) })), spin: o.spin || null, way: o.way || [[0, 0]], bend: o.bend || [], slides: o.slides || [], grass: o.grass || [], marks: o.marks || [], loop: o.loop || null });
}
/**
 * Makes a celebration out of what a module writes down, and says at once what is wrong with it. { no, id, name, group ('ground' | 'air' | 'team' | 'old'), run { s, v }, head, len, near, end, me, cast, join, alone }.
 */
export function cele(o) {
  const bad = (s) => { throw new Error(`celebration ${o.id}: ${s}`); };
  for (const k of ['no', 'id', 'name', 'group', 'run', 'len', 'near', 'me']) if (o[k] === undefined) bad(`"${k}" is missing`);
  if (o.end && !ENDS.includes(o.end)) bad(`no such end: ${o.end}`);
  if (o.run.s + o.near > TIMES.near + 1e-9) bad(`the picture cannot go near before ${(o.run.s + o.near).toFixed(2)} s (${TIMES.near})`);
  if (o.run.s + o.len > TIMES.all + 1e-9) bad(`it ends at ${(o.run.s + o.len).toFixed(2)} s (${TIMES.all})`);
  const cast = (o.cast || []).map((r, i) => Object.freeze({ spot: r.spot, face: r.face === undefined ? 'him' : r.face, at: r.at || 0, sync: !!r.sync, ride: !!r.ride, must: !!r.must, mirror: !!r.mirror, part: part(r.part || {}, o.len, `${o.id}, mate ${i + 1}`), low: r.low ? part(r.low, o.len, `${o.id}, mate ${i + 1}, low`) : null }));
  return Object.freeze({ head: 0.3, end: 'stands', alone: '', ...o, run: Object.freeze({ ...o.run }), me: part(o.me, o.len, o.id), join: o.join ? part(o.join, o.len, `${o.id}, join`) : null, cast: Object.freeze(cast) });
}

/* ------------------------------------------------------------------ reading it */

/** A line through [[t, v], ...] at t; before its first and after its last point it stays. */
const lineAt = (l, t) => { const n = l.length; if (!n) return 0; if (t <= l[0][0]) return l[0][1]; for (let i = 1; i < n; i++) if (t < l[i][0]) { const [t0, a] = l[i - 1], [t1, b] = l[i]; return a + ((b - a) * (t - t0)) / (t1 - t0); } return l[n - 1][1]; };
const softAt = (l, t) => { const n = l.length; if (!n || t <= l[0][0]) return n ? l[0][1] : 0; for (let i = 1; i < n; i++) if (t < l[i][0]) { const [t0, a] = l[i - 1], [t1, b] = l[i]; return a + (b - a) * smooth((t - t0) / (t1 - t0)); } return l[n - 1][1]; };
/** The ground covered from t = 0 to t at the speeds [[t, v], ...]. */
export function gone(l, t) { let d = 0; if (t <= 0) return l[0][1] * t; for (let i = 0; i < l.length; i++) { const [t0, a] = l[i], next = l[i + 1], t1 = next ? next[0] : Infinity; if (t <= t0) break; const e = Math.min(t, t1), b = next ? lineAt(l, e) : a; d += ((a + b) / 2) * (e - Math.max(0, t0)); } return d; }
const within = (l, t) => { for (const [a, b] of l) if (t >= a && t <= b) return true; return false; };
/** The time in his keys: a dance goes round and round from loop.from on, loop.s long. */
const turnOf = (p, t) => (p.loop && t > p.loop.from ? p.loop.from + ((t - p.loop.from) % p.loop.s) : t);
/** How high he is off the grass (m of his body): the way of a thrown body. power 0 .. 1 makes a leap a little lower or higher. */
export function airOf(p, t, power = 0.7) { const u = turnOf(p, t); for (const l of p.leaps) if (u > l.t && u < l.t + l.s) { const x = (u - l.t) / l.s; return 4 * l.h * (0.86 + 0.2 * power) * x * (1 - x); } return 0; }
/** Has the act his feet now? Else they are his steps' (gait.js). */
export const hasFeet = (p, t) => within(p.feet, p.loop ? turnOf(p, t) : t);
export const slidesAt = (p, t) => within(p.slides, t);
/** Does his whole body turn just now? */
export const turnsAt = (p, t) => !!p.spin && t > p.spin.keys[0][0] && t < p.spin.keys[p.spin.keys.length - 1][0];
/** Is what is lowest of him laid on the grass now (a cartwheel on his hands)? */
export const onGrass = (p, t) => within(p.grass, t);
/** Lays his part at the time t over the attitude q: everything the part names. He breathes hard when it is done. */
export function layPart(p, t, q, left, power = 0.7, len = 9) {
  if (!p.tracks) return q;
  layOn(p.tracks, turnOf(p, t), q, { left }); q[AT.air] = airOf(p, t, power);
  const rest = clamp((t - len) / 0.5, 0, 1); if (rest) { const b = Math.sin(t * 7.4) * rest; q[AT.lean] += 0.022 * b; q[AT.lo] += 0.02 * b; q[AT.ro] += 0.02 * b; }
  return q;
}
/** Where he looks (rad from the way he faces), if his part says so. */
const LOOK = new Float64Array(POSE.length);
export function lookOfPart(p, t, left) { if (!p.looks) return null; LOOK.fill(0); layOn(p.tracks, turnOf(p, t), LOOK, { left }); return LOOK[AT.look]; }

/** His third goal: the arm that is up shows three fingers, the other hand stays where it is. And a finger that points at him. Over whatever the body does. */
const THREE = compile([[0, { ra: 2.55, ro: 0.42, re: 0.5 }]]), POINTS = compile([[0, { ra: 1.5, ro: 0.12, re: 0.08 }]]);
export function layExtra(q, o) { if (o.three > 0) layOn(THREE, 0, q, { w: o.three }); if (o.points > 0) layOn(POINTS, 0, q, { w: o.points }); return q; }

/* ------------------------------------------------------------------ up again */

/** How he gets up from where his act has left him: u = 0 .. 1 over `s` seconds. For the entrance, and for a celebration that goes on. */
export const RISES = Object.freeze({
  knees: { s: 0.62, tracks: compile([
    [0, { hz: 0.46, hf: -0.04, lean: 0, lf: -0.5, lr: -0.14, lz: 0.03, lh: 2.3, ly: 0.1, rf: -0.5, rr: 0.14, rz: 0.03, rh: 2.3, ry: 0.1 }],
    [0.3, { hz: 0.5, hf: 0, lean: 0.34, lf: -0.42, lr: -0.13, lz: 0.03, lh: 1.7, rf: 0.06, rr: 0.15, rz: 0.12, rh: 0.1 }],
    [0.5, { hz: 0.56, hf: 0.06, lean: 0.46, lf: -0.38, lr: -0.12, lz: 0.02, lh: 1.4, rf: 0.24, rr: 0.15, rz: 0, rh: 0 }],
    [0.78, { hz: 0.78, hf: 0.08, lean: 0.26, lf: -0.2, lr: -0.12, lz: 0.05, lh: 0.9, rf: 0.2, rr: 0.14, rz: 0, rh: 0 }],
    [1, { hz: 0.89, hf: 0.02, lean: 0.03, lf: 0.05, lr: -0.14, lz: 0, lh: 0, ly: 0.2, rf: 0.12, rr: 0.14, rz: 0, rh: 0, ry: 0.2 }]]) },
  seat: { s: 0.75, tracks: compile([
    [0, { hz: 0.3, hf: -0.2, lean: -0.1, lf: -0.5, lr: -0.14, lz: 0.03, lh: 2.4, rf: -0.5, rr: 0.14, rz: 0.03, rh: 2.4 }],
    [0.3, { hz: 0.46, hf: -0.02, lean: 0.3, lf: -0.48, lr: -0.13, lz: 0.03, lh: 2, rf: -0.4, rr: 0.14, rz: 0.04, rh: 1.8 }],
    [0.52, { hz: 0.55, hf: 0.05, lean: 0.46, lf: -0.38, lr: -0.12, lz: 0.02, lh: 1.4, rf: 0.22, rr: 0.15, rz: 0.02, rh: 0 }],
    [0.8, { hz: 0.78, hf: 0.08, lean: 0.26, lf: -0.2, lr: -0.12, lz: 0.05, lh: 0.9, rf: 0.2, rr: 0.14, rz: 0, rh: 0 }],
    [1, { hz: 0.89, hf: 0.02, lean: 0.03, lf: 0.05, lr: -0.14, lz: 0, lh: 0, ly: 0.2, rf: 0.12, rr: 0.14, rz: 0, rh: 0, ry: 0.2 }]]) },
  belly: { s: 0.8, tracks: compile([
    [0, { hz: 0.16, hf: 0.05, lean: 1.42, la: 1.9, lo: 0.4, le: 1.2, ra: 1.9, ro: 0.4, re: 1.2, nod: -0.3, lf: -0.7, lz: 0.03, lh: 1.6, lr: -0.12, rf: -0.7, rz: 0.03, rh: 1.6, rr: 0.12 }],
    [0.35, { hz: 0.46, hf: 0, lean: 1, la: 1.35, lo: 0.25, le: 0.1, ra: 1.35, ro: 0.25, re: 0.1, nod: -0.3, lf: -0.46, lz: 0.03, lh: 1.3, rf: -0.2, rz: 0.03, rh: 1.1 }],
    [0.68, { hz: 0.62, hf: 0.04, lean: 0.6, la: 0.7, lo: 0.3, le: 0.4, ra: 0.9, ro: 0.2, re: 0.7, nod: -0.1, lf: -0.3, lz: 0.02, lh: 1.1, rf: 0.16, rz: 0, rh: 0 }],
    [1, { hz: 0.89, hf: 0.02, lean: 0.03, la: 0.05, lo: 0.2, le: 0.4, ra: 0.05, ro: 0.2, re: 0.4, nod: 0, lf: 0.05, lr: -0.14, lz: 0, lh: 0, ly: 0.2, rf: 0.12, rr: 0.14, rz: 0, rh: 0, ry: 0.2 }]]) },
});

/* ------------------------------------------------------------------ ways on the ground */

/** From p0 with the speed v0 to p1 with the speed v1 in T seconds: x, y at t (before and after it he goes straight on). */
function leg(p0, v0, p1, v1, T) {
  return (t, o) => {
    if (t <= 0) { o.x = p0.x; o.y = p0.y; return o; }
    if (t >= T) { o.x = p1.x + v1.x * (t - T); o.y = p1.y + v1.y * (t - T); return o; }
    const x = t / T, x2 = x * x, x3 = x2 * x, a = 2 * x3 - 3 * x2 + 1, b = (x3 - 2 * x2 + x) * T, c = 3 * x2 - 2 * x3, d = (x3 - x2) * T;
    o.x = a * p0.x + b * v0.x + c * p1.x + d * v1.x; o.y = a * p0.y + b * v0.y + c * p1.y + d * v1.y; return o;
  };
}
/** So long (s) a man needs to be at full speed, and to stand again. */
const SETS_OFF = 0.45, STOPS = 0.4;
/** From p0 to p1 at V m/s at the most, from the time t0 on: he sets off, runs, stops. The time he is there: .there. */
function dash(p0, p1, V, t0, soonest = 0) {
  const dx = p1.x - p0.x, dy = p1.y - p0.y, L = Math.hypot(dx, dy) || 1e-6, ends = (SETS_OFF + STOPS) / 2;
  // (who has time does not sprint)
  let v = V, T = L / v + ends; if (L < v * ends) { v = L / ends; T = SETS_OFF + STOPS; }
  if (t0 + T < soonest) { v = Math.max(Math.min(4.5, v), L / Math.max(ends + 0.05, soonest - t0 - ends)); T = L / v + ends; if (L < v * ends) { v = L / ends; T = SETS_OFF + STOPS; } }
  const f = (t, o) => {
    const u = clamp(t - t0, 0, T), a = Math.min(u, SETS_OFF), c = clamp(u - (T - STOPS), 0, STOPS), d = (v * a * a) / (2 * SETS_OFF) + v * clamp(u - SETS_OFF, 0, T - SETS_OFF - STOPS) + v * (c - (c * c) / (2 * STOPS));
    o.x = p0.x + (dx * d) / L; o.y = p0.y + (dy * d) / L; return o;
  };
  f.there = t0 + T; return f;
}

/** No man goes nearer to the edge of the pitch than this (m): the boards and the stand begin there, and he is drawn taller than he is. */
export const ROOM = Object.freeze({ x0: 4, x1: FIELD.w - 4, y0: 9, y1: FIELD.h - 5 });
/** So much faster a run-up and a slide are with more power. */
const fast = (power) => 0.86 + 0.24 * power;
/** How fast he is in the middle of a run-up that begins at u and ends at w (m/s), when the form says v. */
const pace = (u, v, w) => 0.15 * u + 0.6 * v + 0.2 * w;
const outside = (x, y) => Math.max(0, ROOM.x0 - x, x - ROOM.x1) + Math.max(0, ROOM.y0 - y, y - ROOM.y1);
/** The run-ups that are thought of: which way first (as `head`), how far of what he could run, how much the act itself is turned. */
const FIRST = [-1, -0.7, -1.35, -0.4, -0.1, 0.3, 0.8, 1.2], FAR = [1, 0.8, 0.55, 0.3], TURNED = [0, -0.35, 0.35, 0.8, -0.8];

/** A way that bends is walked through once, in small steps, as it is to the right (1/60 s each), and read from there. */
const STEP = 1 / 60, STEPS = 420, BENT = new WeakMap();
function bent(p) {
  if (BENT.has(p)) return BENT.get(p);
  const X = [0], Y = [0], A = [softAt(p.bend, 0)]; for (let i = 1; i <= STEPS; i++) { const a = softAt(p.bend, (i - 0.5) * STEP), d = gone(p.way, i * STEP) - gone(p.way, (i - 1) * STEP); X.push(X[i - 1] + Math.cos(a) * d); Y.push(Y[i - 1] + Math.sin(a) * d); A.push(softAt(p.bend, i * STEP)); }
  const o = { X, Y, A }; BENT.set(p, o); return o;
}
/** His way through the act from S (pitch), facing dir (rad on the plan) at t = 0: x, y at t, and the way he goes; k = how much faster. */
function glide(p, S, dir, s, k) {
  const c = Math.cos(dir), n = Math.sin(dir);
  if (!p.bend.length) return (t, o) => { const d = gone(p.way, t) * k; o.x = S.x + c * d; o.y = S.y + n * d; o.dir = dir; return o; };
  const { X, Y, A } = bent(p), a0 = A[0];
  return (t, o) => {
    if (t < 0) { const d = gone(p.way, t) * k, a = dir + s * a0; o.x = S.x + Math.cos(a) * d; o.y = S.y + Math.sin(a) * d; o.dir = a; return o; }
    const u = Math.min(STEPS, t / STEP), i = Math.min(STEPS - 1, Math.floor(u)), f = u - i, x = k * lerp(X[i], X[i + 1], f), y = k * s * lerp(Y[i], Y[i + 1], f); o.x = S.x + c * x - n * y; o.y = S.y + n * x + c * y; o.dir = dir + s * lerp(A[i], A[i + 1], f); return o;
  };
}

/* ------------------------------------------------------------------ the plan of a goal */

/** Where the mates stand who come to a man who celebrates alone: [to his side, towards us] (m), nobody between him and us. */
const RING = [[4.4, -0.6], [-4.4, -0.6], [3.2, -3.4], [-3.2, -3.4], [0.4, -4.8], [6.4, -2.4]];
const OUT = () => ({ x: 0, y: 0, vx: 0, vy: 0, dir: 0, a: NaN, part: null, t: -9, left: false, power: 0.7, len: 9, firm: false, three: 0, points: 0 });
const PROBE = { x: 0, y: 0, dir: 0 };

/**
 * Everybody's way after a goal: c = the celebration, who = the scorer (0 .. 13), men = where all fourteen are: [{ x, y, vx, vy, dir }], power 0 .. 1, mates = how many come to him, keeper = his too,
 * crowd = the celebration of a team whose cast falls on him when he is done (or null), along = he runs further, along the stand, hurry = nobody stays: they turn round and go back, calm = "reduce motion".
 * three = his third goal: he shows it with his fingers when his act is done, and they point at him.
 * -> { c, act (s after the goal when t = 0), near (from when the picture may go near), at(i, t s after the goal, out) }: x y vx vy dir, and for him who has a part: part, t (its time), a (which way his body faces on the picture, or NaN), left.
 */
export function plan({ c, who, men, power = 0.7, mates = 3, keeper = false, crowd = null, along = false, hurry = false, calm = false, three = false }) {
  const side = Math.floor(who / N), k = fast(power), more = along && !calm ? clamp(TIMES.near - c.near - c.run.s, 0, 0.4) : 0, R = calm ? 0.01 : c.run.s + more, p0 = men[who], wild = Math.hypot(p0.vx || 0, p0.vy || 0), slow = wild > 7 ? 7 / wild : 1, v0 = calm ? { x: 0, y: 0 } : { x: (p0.vx || 0) * slow, y: (p0.vy || 0) * slow };
  const run = c.me.way[0][1] * k, foes = men.filter((m, i) => Math.floor(i / N) !== side);
  // the place for it: his whole way stays on the pitch and goes round those who stand there, his back is seen as he runs, and the corner of this goal is the usual end
  let best = null, least = Infinity; const outer = p0.x > FIELD.w / 2 ? 1 : -1;
  for (const s of [outer, -outer]) for (const first of FIRST) for (const far of FAR) for (const turned of TURNED) {
    if (calm && (first !== FIRST[0] || far !== 1 || turned)) continue;
    const head = hurry ? (p0.x > FIELD.w/2 ? (s > 0 ? Math.PI : 0) : (s > 0 ? 0 : Math.PI)) : c.head + turned, dir = s > 0 ? head : Math.PI - head, a = s > 0 ? first : Math.PI - first, D = calm ? 0 : R * pace(Math.hypot(v0.x, v0.y), c.run.v * k, run) * far, S = { x: p0.x + Math.cos(a) * D, y: p0.y + Math.sin(a) * D }, V1 = { x: Math.cos(dir) * run, y: Math.sin(dir) * run }, up = leg(p0, v0, S, V1, R), on = glide(c.me, S, dir, s, k);
    let cost = (s === outer ? 0 : 3) + 2.2 * Math.abs(first + 0.95) + 4 * (1 - far) + 3.2 * Math.abs(turned) + (along ? 0.12 * Math.max(0, S.y - 20) : 0), hot = 0, lx = p0.x, ly = p0.y;
    for (let i = 1; i <= 14; i++) {
      const t = (i / 14) * (R + c.len), q = t < R ? up(t, PROBE) : on(t - R, PROBE), v = Math.hypot(q.x - lx, q.y - ly) / ((R + c.len) / 14); lx = q.x; ly = q.y; if (t < R) hot = Math.max(hot, v); cost += 9 * outside(q.x, q.y);
      for (const m of foes) { const d = Math.hypot(q.x - m.x, (q.y - m.y) * 1.1); if (d < 3.6) cost += (3.6 - d) * 1.6; }
    }
    cost += 3 * Math.max(0, hot - 13.5);
    if (cost < least) { least = cost; best = { s, dir, S, V1, up, on }; }
  }
  const { s, up, on } = best, spun = c.me.spin, turns = spun ? spinOf(spun, best.dir, s) : 0, near = R + (calm ? 0 : c.near), E = on(c.near, { x: 0, y: 0, dir: 0 }), end = { x: E.x, y: E.y };

  // the others
  const own = []; for (let i = side * N; i < side * N + N; i++) if (i !== who && (i % N !== N - 1 || keeper)) own.push(i);
  const ways = new Array(men.length).fill(null), cast = calm || hurry ? [] : c.cast.length ? c.cast : crowd ? crowd.cast : [], low = c.end !== 'stands', V = lerp(8.6, 13, power), gap = (i, x, y) => Math.hypot(men[i].x - x, men[i].y - y), left = own.slice();
  const place = (r, t) => { const o = r.ride || r.sync ? on(t, { x: 0, y: 0, dir: 0 }) : end; return { x: clamp(o.x + s * r.spot[0], ROOM.x0 - 1, ROOM.x1 + 1), y: clamp(o.y + r.spot[1], ROOM.y0 - 1.5, ROOM.y1 + 2) }; };
  const nearest = (P) => { let b = -1, d = Infinity; for (const i of left) { const e = gap(i, P.x, P.y); if (e < d) { d = e; b = i; } } if (b >= 0) left.splice(left.indexOf(b), 1); return b; };
  let fails = false;
  cast.slice(0, c.cast.length ? cast.length : keeper ? own.length : Math.max(mates, 0)).forEach((r, n) => {
    const P = place(r, r.at), i = nearest(P); if (i < 0) { if (r.must) fails = true; return; }
    const p = low && r.low ? r.low : r.part, m = men[i], t0 = 0.1 + 0.05 * (n % 4) + 0.03 * n, face = r.face === 'him' ? NaN : r.face, dir = Number.isFinite(face) ? (s > 0 ? face : Math.PI - face) : Math.atan2(end.y - P.y, end.x - P.x);
    if (r.sync) {
      // all to one clock: he is there when it begins, as fast as it goes there
      const T = R + r.at, q = r.ride ? on(r.at + 0.01, { x: 0, y: 0, dir: 0 }) : null, w = p.way[0][1] * k, vv = r.ride ? { x: (q.x - on(r.at, PROBE).x) / 0.01, y: (q.y - on(r.at, PROBE).y) / 0.01 } : { x: Math.cos(dir) * w, y: Math.sin(dir) * w }, d = gap(i, P.x, P.y); if (d / T > 11.5) { fails = fails || r.must; }
      const come = leg(m, { x: 0, y: 0 }, P, vv, T), go = r.ride ? null : glide(p, P, dir, s, k), S0 = on(r.at, { x: 0, y: 0, dir: 0 });
      ways[i] = { role: r, part: p, dir, there: T, at0: R, left: (s < 0) !== r.mirror, xy: (t, o) => { if (t < T) return come(t, o); if (go) return go(t - R - r.at, o); on(t - R, o); o.x += P.x - S0.x; o.y += P.y - S0.y; return o; } };
    } else {
      const xy = dash(m, P, V * (i % N === N - 1 ? 1.06 : 1), t0, c.cast.length ? R + r.at : near + 0.04 * n); ways[i] = { role: r, part: p, dir, there: xy.there, at0: xy.there - 0.12, left: (s < 0) !== r.mirror, xy };
    }
  });
  if (fails && !calm) return null;
  // (those who have no part: some come and stand round him, the others go a few steps and lift their arms)
  const spots = RING.map(([x, y]) => ({ x: end.x + s * x, y: end.y + y })).filter((q) => !outside(q.x, q.y + 1.5)); let come = calm || hurry || cast.length ? 0 : mates;
  while (come-- > 0 && left.length && spots.length) {
    // (the nearest man takes the place that is nearest to him)
    let b = null; for (const i of left) for (const q of spots) { const d = gap(i, q.x, q.y); if (!b || d < b.d) b = { d, i, q }; }
    left.splice(left.indexOf(b.i), 1); spots.splice(spots.indexOf(b.q), 1); const n = b.i % N; ways[b.i] = { role: null, part: null, dir: Math.atan2(end.y - b.q.y, end.x - b.q.x), there: 0, at0: 0, left: false, xy: dash(men[b.i], b.q, calm ? 0.1 : V + 7.5, 0.06 + 0.025 * n, near * 0.84 + 0.03 * n) };
  }
  const home = side ? 1 : -1;
  for (const i of left) { const m = men[i], n = i % N, dx = end.x - m.x, dy = end.y - m.y, L = Math.hypot(dx, dy) || 1, far = calm ? 0 : Math.min(9 + 30 * power, Math.max(0, L - 7)), q = hurry ? { x: clamp(m.x + home * (26 + 3 * n), 6, FIELD.w - 6), y: lerp(m.y, FIELD.h / 2, 0.2) } : { x: m.x + (dx / L) * far, y: m.y + (dy / L) * far }; ways[i] = { role: null, part: null, dir: hurry ? (home > 0 ? 0 : Math.PI) : Math.atan2(dy, dx), there: 0, at0: 0, left: false, xy: dash(m, q, hurry ? 9.5 : 8 + 9 * power, (hurry ? 0.5 : 0.08) + 0.04 * n) }; }
  // (and of the beaten ones a few turn away)
  foes.forEach((m, n) => { const i = men.indexOf(m); if (n % 3 === 0 && n < N - 1 && !calm) ways[i] = { role: null, part: null, dir: NaN, there: 0, at0: 0, left: false, xy: dash(m, { x: m.x + (m.x < FIELD.w / 2 ? 3 : -3), y: m.y }, 1.4, 0.7) }; });

  // (they fall on him who has just celebrated alone and stands: his arms go round them)
  const joins = crowd && crowd.join && c.end === 'stands' && !calm && !hurry && !c.cast.length ? Math.max(near + 0.1, Math.min(...ways.filter((w) => w && w.role).map((w) => w.there), 9) - 0.3) : Infinity;
  const shows = near + 0.35;
  const P1 = OUT(), pos = (i, t, o) => { if (i === who) { if (calm) { o.x = p0.x; o.y = p0.y; o.dir = Math.PI / 2; } else if (t < R) up(t, o); else on(t - R, o); } else if (ways[i]) ways[i].xy(t, o); else { o.x = men[i].x; o.y = men[i].y; } return o; }, H = 1 / 120;
  return {
    c, who, s, power, act: R, near, end, joins, crowd, hurry, calm, cast: ways.map((w) => !!(w && w.role)),
    /** Where man i is t seconds after the goal. */
    at(i, t, o = OUT()) {
      pos(i, Math.max(0, t - H), P1); const x = P1.x, y = P1.y; pos(i, t, o); o.vx = t > H ? (o.x - x) / H : 0; o.vy = t > H ? (o.y - y) / H : 0;
      const w = i === who ? null : ways[i], v = Math.hypot(o.vx, o.vy); o.a = NaN; o.part = null; o.t = -9; o.power = power; o.len = c.len; o.firm = false; o.three = 0; o.points = 0; o.left = false;
      if (i === who) {
        o.t = t - R; o.part = calm ? null : c.me; o.left = s < 0; o.firm = true; o.dir = o.t < 0 ? (v > 0.7 ? Math.atan2(o.vy, o.vx) : p0.dir) : o.dir;
        if (o.t >= -0.05 && !calm) o.a = onPicture(o.t < 0 ? best.dir : o.dir) + (spun ? turns * softAt(spun.keys, o.t) : 0);
        if (t >= joins) { o.part = crowd.join; o.t = t - joins; }
        if (three) o.three = smooth((t - shows) / 0.3);
        if (calm) o.dir = Math.PI / 2;
      } else if (w) {
        // (he looks where he runs, and to his man when he is there)
        const there = t - w.there; o.dir = w.part && (w.role.sync ? there >= -0.02 : there > -0.2) ? w.dir : v > 0.7 ? Math.atan2(o.vy, o.vx) : Number.isNaN(w.dir) ? men[i].dir : w.dir;
        if (three && !w.part && i !== who && Math.floor(i / N) === side && v < 2) o.points = smooth((t - shows - 0.05 * (i % N)) / 0.3);
        if (w.part) { o.t = t - w.at0; o.left = w.left; o.firm = there > -0.3 || w.role.sync; if (o.t >= w.part.from && (w.role.sync || there > -0.12)) { o.part = w.part; const sp = w.part.spin; if (w.role.sync) o.a = onPicture(w.dir) + (sp ? spinOf(sp, w.dir, s) * softAt(sp.keys, o.t) : 0); } }
      } else o.dir = men[i].dir;
      return o;
    },
  };
}
/** The way on the plan and the way he faces on the picture are two things (actors.js facing()). */
const onPicture = (dir) => Math.atan2(Math.sin(dir) / 0.5, Math.cos(dir));
/** How far a spin goes in all (rad): from the way he faces to `to`, round the longer way (or the shorter one: way 'short'), and `more` whole turns. */
function spinOf(sp, dir, s) { const to = s > 0 ? sp.to : Math.PI - sp.to, d = wrap(to - onPicture(dir)), short = sp.way === 'short', e = short || Math.abs(d) >= Math.PI - 0.01 ? d : d - Math.sign(d || 1) * TAU; return e + Math.sign(e) * TAU * (sp.more || 0); }

/**
 * The same act for one man on a stage (the entrance): he comes in and is done at (0, 0). s = 1 to the right of the picture, -1 to the left; run = his run-up (s); rise = he gets up after it, so long after its end (s; none: he stays).
 * -> { c, act (= run), len (until he is done, up again if he gets up), at(t, out) }: as plan().at, in metres from the end; t = 0 where the act begins.
 */
export function solo(c, { s = 1, power = 0.8, run = Math.min(0.7, c.run.s), rise = NaN, head = c.head } = {}) {
  const k = fast(power), dir = s > 0 ? head : Math.PI - head, v = c.me.way[0][1] * k, w = c.run.v * k * 0.8, from = glide(c.me, { x: 0, y: 0 }, dir, s, k), Z = from(Math.max(c.len, 6), { x: 0, y: 0, dir: 0 }), S = { x: -Z.x, y: -Z.y }, on = glide(c.me, S, dir, s, k), V = { x: Math.cos(dir) * v, y: Math.sin(dir) * v }, v0 = { x: Math.cos(dir) * w, y: Math.sin(dir) * w }, D = run * pace(w, c.run.v * k, v), p0 = { x: S.x - Math.cos(dir) * D, y: S.y - Math.sin(dir) * D }, up = leg(p0, v0, S, V, run), sp = c.me.spin, turns = sp ? spinOf(sp, dir, s) : 0, how = RISES[c.end], t1 = c.len + rise;
  const pos = (t, o) => (t < 0 ? up(t + run, o) : on(t, o)), P1 = OUT(), H = 1 / 120;
  return {
    c, s, act: run, len: how && rise >= 0 ? t1 + how.s : c.len, from: p0,
    at(t, o = OUT()) {
      pos(t - H, P1); const x = P1.x, y = P1.y; pos(t, o); o.vx = (o.x - x) / H; o.vy = (o.y - y) / H; if (t < 0) o.dir = Math.atan2(o.vy, o.vx) || dir;
      o.t = t; o.part = c.me; o.left = s < 0; o.power = power; o.len = c.len; o.firm = true; o.a = onPicture(t < 0 ? dir : o.dir) + (sp ? turns * softAt(sp.keys, t) : 0);
      o.rise = how && t > t1 ? clamp((t - t1) / how.s, 0, 1) : 0; o.up = how || null; return o;
    },
  };
}
