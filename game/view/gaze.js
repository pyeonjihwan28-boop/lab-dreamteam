// view/gaze.js - where every man of a match looks, and how his head gets there (the user's "실제 축구처럼 플레이할때 자연스럽게 고개회전하고", 2026-12-25).
// First a choice, as a footballer makes it: the ball most of the time, his way, a glance over the shoulder, the man he will play to, the goal, his direct
// opponent, the scorer, the ground (choose). Then the neck: a quick start and a soft landing, never past its end; what is missing the chest gives (turn).
// It is picture only and knows nothing of the wall clock: all follows from the frames, so a replay looks as the match did, slowly or not, and no man keeps
// the time of another. actors.js calls look() for each man before his body is built; acts that hold the head themselves (moves.js nod) keep the last word.

import { FIELD, N, SHOTS } from '../live-sim.js';
import { UP } from './camera.js';
import { AT, KY, KZ, opened } from './figure.js';
import { clamp } from './moves.js';

const TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU), lerp = (a, b, t) => a + (b - a) * t, part = (dt, s) => 1 - Math.exp(-dt / s), frac = (v) => v - Math.floor(v);
/** What there is to look at. */
export const SEES = Object.freeze({ BALL: 1, WAY: 2, FEET: 3, MATE: 4, GOAL: 5, BACK: 6, FOE: 7, DROP: 8, MAN: 9, GROUND: 10, US: 11 });
const { BALL, WAY, FEET, MATE, GOAL, BACK, FOE, DROP, MAN, GROUND, US } = SEES;

/**
 * The neck. far = so far from the middle of the chest the head turns (rad, 74 degrees; running so much less, the shoulders swing under it); holds = so long he
 * stays with what he looks at (s); still = so little (rad) his eyes alone follow, his head rests; top = never quicker (rad/s, 480 degrees); quick = how briskly he turns to each thing: the quickest moment of a turn is at 0.27 of
 * it a second for each radian, so 60 degrees come at 290 a second and 20 at 100. chest = so much of a look the shoulders go along with, and as much more as the neck lacks.
 */
export const NECK = Object.freeze({ far: 1.29, runs: 0.28, holds: 0.25, still: 0.12, top: 8.4, chest: 0.16, lends: 0.5 });
const QUICK = []; QUICK[BALL] = 16; QUICK[WAY] = 14; QUICK[FEET] = 20; QUICK[MATE] = 17; QUICK[GOAL] = 18; QUICK[BACK] = 19; QUICK[FOE] = 16; QUICK[DROP] = 14; QUICK[MAN] = 12; QUICK[GROUND] = 9; QUICK[US] = 34;
/**
 * Up and down (rad, up is more): high, low = as far as a head goes; feet = at the ball at his own feet; ahead = between two touches; ground = after a chance that was missed;
 * still = so little the ball may rise or fall before he follows, or he would nod whenever it hops.
 */
export const TILT = Object.freeze({ high: 0.5, low: -0.46, feet: -0.34, ahead: -0.04, ground: -0.36, still: 0.09 });
/** Without the ball: a round of his looks takes so long (s, from .. to; every man his own), the look over the shoulder and the look along his way or at his man so long. */
const ROUND = { from: 2.6, to: 3.9, back: [0.44, 0.62], way: [0.5, 0.9], man: [0.5, 0.85] };
/** How often a round has a look over the shoulder: behind, in the middle, in front. */
const SCANS = [0.78, 0.95, 0.78];
/** A look over the shoulder before a pass comes: so long before it at the least (s), and so long it takes (s). */
const GLANCE = { before: 1.05, takes: 0.46 };
/** With the ball: his eyes drop to it so long before a touch, and stay so long after it (s); a touch sooner than this after the last one (s) he does not look at. */
const TOUCH = { before: 0.27, after: 0.17, soon: 0.8 };
/** So near the goal (m of the pitch) he looks at it; so long he looks there when the leg goes back (s); so long after the contact his head stays over the ball (s). */
const SHOOTS = { near: 46, look: 0.36, after: 0.18 };
/** So long he looks after a ball he has played (s): a shot, a pass. */
const AFTER = { shot: 1.3, pass: 0.7 };
/** So long a missed chance is in their heads (s). */
const REGRET = 2.3;

/** A number 0..1 for man i, his k-th choice: always the same one, in the match and when it is shown again. */
const dice = (i, k, n = 0) => { let h = Math.imul(i + 17, 0x9e3779b1) ^ Math.imul((k | 0) + 101, 0x85ebca6b) ^ Math.imul(n + 7, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

/**
 * Takes s = [where, how fast, how much faster] on towards `to` in dt seconds: soft at the beginning, quick soon after it, soft at the end, and never past it.
 * (Worked out, not added up: it is the same on a screen with 60 pictures a second, with 144, and in a replay that runs slowly.)
 */
export function ease(s, to, w, dt) {
  const c0 = s[0] - to, c1 = s[1] + w * c0, c2 = (s[2] + 2 * w * s[1] + w * w * c0) / 2, e = Math.exp(-w * dt), x = c0 + (c1 + c2 * dt) * dt, v = c1 + 2 * c2 * dt;
  s[0] = to + x * e; s[1] = (v - w * x) * e; s[2] = (2 * c2 - 2 * w * v + w * w * x) * e;
}

/** What one man looks at: sees (SEES), who (a man, or -1), since (s). */
export class Gaze {
  constructor(i, seed) { this.i = i; this.seed = seed; this.head = new Float64Array(3); this.round = lerp(ROUND.from, ROUND.to, frac(seed * 5.71)); this.role = i % N < 2 ? 0 : i % N < 5 ? 1 : 2; this.place(0); }
  /** A kick-off, a cut: he looks where he looks. */
  place(a) {
    this.sees = 0; this.who = -1; this.since = 9; this.at = a; this.aim = NaN; this.head.fill(0); this.snap = true; this.turning = 0; this.trunk = 0; this.twist = 0; this.lift = 0; this.far = NaN;
    this.side = 1; this.over = 0; this.told = false; this.own = false; this.glance = 0; this.after = 0; this.guess = -1; this.guessed = NaN; this.w = 16;
    this.want = 0; this.whom = -1;
  }
  /** The way `to` (rad) his head points in the end, acts and all, as far as the neck of man m goes. */
  reach(m, to) { const d = wrap(to - m.a), most = NECK.far - NECK.runs * m.run + 0.06; return m.a + clamp(d, Math.min(this.trunk - most, 0), Math.max(this.trunk + most, 0)); }
}

/* ------------------------------------------------------------------ whom, and what */

const want = (g, sees, who = -1) => { g.want = sees; g.whom = who; return false; };
const must = (g, sees, who = -1) => { g.want = sees; g.whom = who; return true; };

/** The mate he would play to, as far as the picture tells: free, ahead of him, not far, not behind his back. nth = 1: the second best. (It is the man of the next pass every other time, the second one time in four.) */
function mateOf(m, f, nth) {
  const s = m.side, me = f.players[m.i], way = s ? -1 : 1; let a = -1, b = -1, va = -9, vb = -9;
  for (let k = s * N; k < s * N + N - 1; k++) {
    const p = f.players[k]; if (k === m.i || !p) continue;
    const dx = p.x - me.x, dy = p.y - me.y, d = Math.hypot(dx, dy) || 1; let open = 9;
    for (let o = (1 - s) * N; o < (2 - s) * N; o++) { const q = f.players[o]; if (q) open = Math.min(open, Math.hypot(q.x - p.x, q.y - p.y)); }
    const v = open * 0.12 + (0.9 * dx * way) / d - Math.abs(d - 18) / 22 - 0.45 * Math.abs(wrap(Math.atan2(dy, dx) - me.dir));
    if (v > va) { b = a; vb = va; a = k; va = v; } else if (v > vb) { b = k; vb = v; }
  }
  return nth && b >= 0 ? b : a;
}
/** The opponent (but not the one with the ball) who is nearest to him, no further than `far`; ahead = only one in front of him. */
function foeOf(m, f, far, ahead) {
  let best = -1; const me = f.players[m.i];
  for (let k = (1 - m.side) * N; k < (2 - m.side) * N - (ahead ? 0 : 1); k++) {
    const p = f.players[k]; if (!p || k === f.ball.owner) continue; const dx = p.x - me.x, dy = p.y - me.y, d = Math.hypot(dx, dy);
    if (d < far && !(ahead && Math.abs(wrap(Math.atan2(dy, dx) - me.dir)) > 1)) { far = d; best = k; }
  }
  return best;
}
/** The mate who is nearest to him. */
function nearOf(m, f) { let best = -1, far = 40; const me = f.players[m.i]; for (let k = m.side * N; k < m.side * N + N; k++) { const p = f.players[k]; if (!p || k === m.i) continue; const d = Math.hypot(p.x - me.x, p.y - me.y); if (d < far) { far = d; best = k; } } return best; }
/** Thought of once, at the beginning of a look: `key` says which look it is. */
const once = (g, key, find) => { if (g.guessed !== key) { g.guessed = key; g.guess = find(); } return g.guess; };

const KICKS = new Set(['pass', 'long', 'shot', 'finesse', 'volley', 'punt']), AT_BALL = new Set(['header', 'trap', 'tackle', 'slide', 'block', 'dive', 'catch', 'parry', 'punch']);
const goalX = (m) => (m.side ? 0 : FIELD.w);

/** With the ball at his feet: down at it on the touch, up between the touches - at a mate, the goal, who stands in his way, his way. */
function carries(g, m, A, f, t) {
  const me = f.players[m.i], v = m.v, pace = v / (1.25 + 0.37 * v), toGoal = Math.hypot(goalX(m) - me.x, FIELD.h / 2 - me.y); let n, at, all;
  if (v > 1.2) { const each = 1 / pace > TOUCH.soon ? 1 : 2, p = (m.ph + 0.06 + (m.look.left ? 0 : 0.5)) / each; n = Math.floor(p); all = each / pace; at = (p - n) * all; } else { all = 1.25 + 0.5 * m.seed; n = Math.floor(t / all + m.seed); at = frac(t / all + m.seed) * all; }
  if (at < TOUCH.after || at > all - TOUCH.before) return want(g, FEET);
  const r = dice(m.i, n), next = f.ctl && f.ctl[m.side] === m.i && f.next ? f.next[m.side] : -1;
  if (toGoal < SHOOTS.near && (r < 0.5 || toGoal < 26)) return want(g, GOAL);
  if (next >= 0 && next !== m.i && r < 0.75) return want(g, MATE, next);
  if (r > 0.86) { const foe = once(g, 4 * n + 1, () => foeOf(m, f, 11, true)); if (foe >= 0) return want(g, FOE, foe); }
  if (r < 0.7) { const k = once(g, 4 * n, () => mateOf(m, f, r > 0.42 ? 1 : 0)); if (k >= 0) return want(g, MATE, k); }
  return want(g, WAY);
}

/** Without the ball. */
function waits(g, m, A, f, t, to, far, closing) {
  const b = f.ball, me = f.players[m.i], p = t / g.round + m.seed * 13, k = Math.floor(p), at = (p - k) * g.round, r = dice(m.i, k), ours = b.owner >= 0 && Math.floor(b.owner / N) === m.side, theirs = b.owner >= 0 && !ours;
  // it comes to him: once to the man he may play it on to, or over the shoulder, as long as there is time for it, and his eyes are on the ball again long before it is there
  const his = b.to === m.i && b.owner < 0;
  if (!his) g.told = false; else if (!g.told && far > 9 && closing > 5) { g.told = true; if (far / closing > GLANCE.before) { g.glance = GLANCE.takes; const k = mateOf(m, f, 0), p = k >= 0 && A.men[k], a = p ? wrap(Math.atan2((p.y - m.y) / KY, p.x - m.x) - m.a) : 9; g.over = m.a + (p && Math.abs(a) < 1.6 && Math.abs(wrap(a - to)) > 0.6 ? a : (to < 0 ? 1 : to > 0 ? -1 : -g.side) * 1.15); } }
  if (g.glance > 0) return must(g, BACK);
  if ((his && far < 18) || (closing > 7 && far < 30)) return want(g, BALL);
  // who goes for the man with the ball, or for a ball nobody has, has eyes for nothing else
  if ((far < 7 && theirs) || (far < 13 && b.owner < 0)) return want(g, BALL);
  const start = 0.1 + 0.35 * dice(m.i, k, 1), back = lerp(ROUND.back[0], ROUND.back[1], dice(m.i, k, 2)), second = start + back + 0.55 + 0.3 * dice(m.i, k, 3);
  if (at >= start && at < start + back && r < SCANS[g.role]) {
    // whoever marks a man looks for him, anybody else over the shoulder the ball is not on
    const man = theirs && g.role < 2 ? once(g, 4 * k + 2, () => foeOf(m, f, 13, false)) : -1; if (man >= 0) return want(g, FOE, man);
    if (g.sees !== BACK) g.over = m.a + (Math.abs(to) > 0.25 ? -Math.sign(to) : dice(m.i, k, 4) < 0.5 ? 1 : -1) * (0.75 + 0.45 * dice(m.i, k, 5)); return want(g, BACK);
  }
  const runs = m.v > 1.6, long = runs ? lerp(ROUND.way[0], ROUND.way[1], clamp((m.v - 2) / 6, 0, 1)) : lerp(ROUND.man[0], ROUND.man[1], dice(m.i, k, 6));
  if (at >= second && at < second + long) {
    if (b.owner < 0 && b.z > 2.2 && b.vz < 3 && b.to !== m.i && Math.hypot(b.x - me.x, b.y - me.y) > 8) return want(g, DROP);
    if (runs) return want(g, WAY);
    if (theirs) { const foe = once(g, 4 * k + 3, () => foeOf(m, f, 16, false)); if (foe >= 0) return want(g, FOE, foe); }
    if (r > 0.55) return want(g, MATE, once(g, 4 * k + 3, () => nearOf(m, f)));
  }
  return want(g, BALL);
}

/** What man m of A looks at now: in g.want and g.whom. true: at once, whatever he looked at. */
function choose(g, m, A, f, t, kind, to, far, closing) {
  const act = m.act, b = f.ball, own = b.owner === m.i, last = f.goals && f.goals[f.goals.length - 1], ahead = f.ahead && f.ahead.i === m.i ? f.ahead : null;
  if (m.stare !== null) return must(g, US);
  if (kind === 'cheer' || kind === 'sad') {
    const party = A.party && A.party.who >= 0 ? A.party.who : last && last.slot >= 0 ? last.side * N + last.slot : -1, p = act.t / g.round + m.seed, k = Math.floor(p), at = (p - k) * g.round;
    if (kind === 'cheer') { if (party >= 0 && party !== m.i) return want(g, m.v > 4 && dice(m.i, k) < 0.4 && at < 0.6 ? WAY : MAN, party); return at > 0.7 && at < 1.7 ? want(g, MAN, once(g, k, () => nearOf(m, f))) : want(g, WAY); }
    // (the beaten ones see the ball in their net, then the ground, and now and then each other)
    if (act.t < 0.45 + 0.6 * m.seed) return want(g, BALL); return at > 0.4 && at < 1.15 && dice(m.i, k) < 0.6 ? want(g, MAN, once(g, k, () => nearOf(m, f))) : want(g, GROUND);
  }
  if (m.gk) {
    if (!own) return must(g, BALL); if (kind === 'throw') return must(g, MATE, once(g, -5, () => mateOf(m, f, 0))); if (KICKS.has(kind)) return must(g, BALL);
    const p = t / 1.1 + m.seed, k = Math.floor(p); return dice(m.i, k) < 0.3 ? want(g, WAY) : want(g, MATE, once(g, k, () => mateOf(m, f, k & 1)));
  }
  // the head is over the ball until it has gone, and still; then it follows
  if (KICKS.has(kind) || kind === 'header') g.after = kind === 'pass' || kind === 'long' ? AFTER.pass : AFTER.shot;
  if (KICKS.has(kind)) return act.t < act.hit + SHOOTS.after ? must(g, FEET) : want(g, BALL);
  if (kind === 'charge') return act.t < SHOOTS.look && own ? want(g, GOAL) : want(g, FEET);
  if (AT_BALL.has(kind)) return must(g, BALL); if (kind === 'skill') return want(g, FEET);
  // (a replay knows what he will do: before a shot he sees the goal, before a pass his man, and then the ball)
  if (ahead && ahead.s < 0.95 && (own || (ahead.s > 0.4 && b.owner < 0))) return ahead.s < 0.36 ? want(g, FEET) : ahead.shot ? want(g, GOAL) : ahead.to >= 0 ? want(g, MATE, ahead.to) : want(g, WAY);
  if (own) { g.after = 0; return carries(g, m, A, f, t); }
  const o = A.chance;
  if (o && b.to !== m.i && (far > 13 || b.owner >= 0)) {
    // a chance was missed: he who had it sees the goal, then the ground; his mates look at him
    const s = o.t - 0.1 - 0.25 * m.seed;
    if (o.who === m.i) { if (s < 0.55) return want(g, GOAL); if (s < 1.6) return want(g, GROUND); } else if (o.who >= 0 && s > 0.3 && s < 1.25 && Math.floor(o.who / N) === m.side && far > 12 && m.seed > 0.25) return want(g, MAN, o.who);
  }
  if (g.after > 0) return want(g, BALL);
  if (f.phase === 'play' && A.men.length > 1) return waits(g, m, A, f, t, to, far, closing);
  if (f.phase === 'ready' || f.phase === 'over' || f.phase === 'goal') { const p = t / g.round + m.seed * 13, k = Math.floor(p), at = (p - k) * g.round, r = dice(m.i, k); if (at < 0.9 && r < 0.7 && A.men.length > 1) return r < 0.4 ? want(g, MAN, once(g, k, () => nearOf(m, f))) : m.v > 1.6 ? want(g, WAY) : want(g, MAN, once(g, k, () => foeOf(m, f, 40, false))); return m.v > 1.6 && at > 1.6 ? want(g, WAY) : want(g, BALL); }
  // (at the penalties who stands over the ball looks at the goal and down again; alone on a stage: his way and the ball by turns, or the ball)
  if (f.phase === 'pens' && far < 9 && frac(t / 2.3 + m.seed) < 0.4) return want(g, GOAL);
  if (m.v > 1.6 && far > 18 && frac(t / g.round + m.seed) < 0.4) return want(g, WAY); return want(g, BALL);
}

/* ------------------------------------------------------------------ the neck */

/**
 * Where man m looks after dt more seconds: sets m.see (rad from the way he faces), m.lift (the tilt he is after), m.nod, and m.eyes.twist (what the chest gives). A = all of them (actors.js Actors),
 * f = the frame, kind = his act.
 */
export function look(m, A, f, dt, kind) {
  // (who lies has his head somewhere else than where he stands)
  const g = m.eyes, B = A.ball, t = f.tick / 60, down = kind === 'dive' || m.lies, X = down ? m.j.x[3] : m.x, Y = down ? m.j.y[3] + KZ * m.j.u * m.j.z[3] : m.y, bx = B.x - X, by = (B.y - Y) / KY, far = Math.hypot(bx, by), closing = dt > 0 ? (g.far - far) / dt : 0, own = g.own = f.ball.owner === m.i; g.far = far; g.since += dt; if (g.glance > 0) g.glance -= dt; if (g.after > 0) g.after -= dt;
  const angle = (x, y) => Math.atan2((y - Y) / KY, x - X), to = far > 0.6 ? wrap(Math.atan2(by, bx) - m.a) : wrap(g.at - m.a);
  // (into another direction he looks first, unless what he watches is seen from there as well: then his head stays where it is and the body turns under it)
  const me = f.players[m.i], way = Math.atan2(Math.sin(me.dir) / KY, Math.cos(me.dir));
  let now = choose(g, m, A, f, t, kind, to, far, closing); if (!now && !kind && m.v > 1.6 && Math.abs(wrap(way - m.a)) > 0.9 && Math.abs(wrap(g.at - way)) > 1.2) now = must(g, WAY);
  if ((g.want !== g.sees || g.whom !== g.who) && (now || g.snap || g.since >= NECK.holds)) { g.sees = g.want; g.who = g.whom; g.since = 0; g.aim = NaN; g.w = QUICK[g.sees] * (0.92 + 0.16 * dice(m.i, Math.floor(t * 4), 8)); }
  // the angle to it (from the way his body faces), and how high it is
  const s = g.sees, p = g.who >= 0 ? A.men[g.who] : null, b = f.ball; let a = to, lift = 0, nod = 0.02;
  if (s === US) a = m.stare; else if (s === WAY || s === GROUND) a = s === WAY ? wrap(way - m.a) + (m.v > 1.6 ? clamp(wrap(Math.atan2(m.vy / KY, m.vx) - m.a), -0.7, 0.7) * 0.6 : 0) : 0;
  else if (s === GOAL) a = wrap(angle(goalX(m), FIELD.h / 2) - m.a); else if (s === BACK) a = wrap(g.over - m.a); else if (p) a = wrap(angle(p.x, p.y) - m.a); else if (s === MATE || s === FOE || s === MAN) a = 0;
  else if (s === DROP) { const fall = (b.vz + Math.sqrt(Math.max(0, b.vz * b.vz + 19.6 * b.z))) / 9.8; a = wrap(angle(b.x + b.vx * fall, b.y + b.vy * fall) - m.a); }
  // (at his own feet it lies to one side and the other of him with every step: his head goes down to it, not round)
  if ((s === FEET || s === BALL) && far < 3.6 && !m.gk) a = clamp(a, -1, 1) * 0.7;
  // up at a ball that is higher on the picture than his head, down at one that lies near his feet (or hops there: he does not hop with it)
  if (s === BALL) { const steep = Math.atan2(Math.max(0, (B.z || 0) - 0.8) * UP - 5, Math.max(2.2, far)); lift = steep > 0 ? Math.min(TILT.high, 1.7 * steep) : Math.max(-0.4, 0.62 * Math.min(0, steep + 0.45)); if (far < 4) nod = 0.22; }
  else if (s === FEET) { lift = TILT.feet; nod = 0.3; } else if (s === GROUND) lift = TILT.ground; else if (own && !m.gk) { lift = TILT.ahead; nod = 0.1; }
  if (kind === 'cheer' || kind === 'sad') lift = 0;
  // (in a close-up the story says how high he looks, direct.js)
  if (s === US) lift = m.tip || 0;
  if (m.chin !== null) lift = m.chin;
  // (right behind him: over the shoulder he looks over already, not round to the other and back)
  if (Math.abs(a) > 2.2) a = g.side * Math.abs(a); else if (Math.abs(a) > 0.2) g.side = Math.sign(a);
  // so far the neck goes from the chest as it is seen (its swing at each step left out); the chest gives a part of every look, later than the head, and what the neck lacks
  const turn = g.snap ? 0 : m.p[AT.turn] - m.swung, chest = turn + opened(m.a + turn * 0.5); g.trunk += (clamp(chest, -1.4, 1.4) - g.trunk) * (g.snap ? 1 : part(dt, 0.05));
  const most = NECK.far - NECK.runs * m.run, lo = Math.min(g.trunk - most, 0), hi = Math.max(g.trunk + most, 0), still = s === US || m.gk ? 0.03 : NECK.still; let goes = s === US ? clamp(a, -1.35, 1.35) : clamp(a, lo, hi); const lacks = clamp(a, -2.2, 2.2) - goes;
  const gives = s === US ? 0.16 * goes : clamp(NECK.chest * goes + 0.7 * lacks, -NECK.lends, NECK.lends) * (1 - 0.45 * m.run); g.twist += (gives - g.twist) * (g.snap ? 1 : part(dt, 0.16));
  // (what moves a little is followed with the eyes: his head rests)
  const off = wrap(m.a + goes - g.aim); g.aim = off === off && Math.abs(off) < 2 ? g.aim + Math.sign(off) * Math.max(0, Math.abs(off) - still) : m.a + goes; if (s !== US) goes = clamp(wrap(g.aim - m.a), lo - still, hi + still);
  // his eyes keep to a place on the pitch, not to his chest: into a turn the head goes first and the body comes after it, and what he watches stays in his eyes while he
  // turns under them. From one side to the other always past the front, as a neck does it
  const h = g.head, had = wrap(g.at - m.a), at = clamp(had, lo - 0.16, hi + 0.16), top = NECK.top; h[0] = at; if (at !== had) { h[1] = m.turning; h[2] = 0; }
  ease(h, goes, s === WAY && Math.abs(m.turning) > 2 ? 21 : g.w, dt); if (g.snap) { h[0] = goes; h[1] = h[2] = 0; }
  if (Math.abs(h[0] - at) > top * dt && !g.snap) { h[0] = at + Math.sign(h[0] - at) * top * dt; h[1] = clamp(h[1], -top, top); h[2] = 0; }
  m.see = h[0]; g.at = m.a + h[0];
  if (m.chin !== null || g.snap) m.lift = lift; else m.lift += Math.sign(lift - m.lift) * Math.max(0, Math.abs(lift - m.lift) - (s === BALL ? TILT.still : 0));
  m.nod += (nod - m.nod) * part(dt, 0.11); g.snap = false;
}

/** The last missed chance: { who had it, t: how long ago (s) }, or null. A shot past the goal, one the wood or the keeper stopped. */
export function chanceOf(f) {
  let o = null; if (f.phase !== 'play') return o;
  for (const e of f.events) { const t = (f.tick - e.tick) / 60; if (t < 0 || t > REGRET) continue; const who = (e.name === 'miss' && e.extra < 45) || e.name === 'post' || e.name === 'bar' ? e.actor : (e.name === 'catch' || e.name === 'parry') && e.extra === 1 ? e.other : -1; if (who >= 0) o = { who, t }; }
  return o;
}
/** What comes next in a replay (tape.js), out of what was told of the match: { i: who kicks, s: in how many seconds, shot, to: who gets it }, or null. */
export function aheadOf(events, tick) {
  const k = events.findIndex((e) => e.tick > tick && e.actor >= 0 && KICKED.has(e.name)); if (k < 0) return null;
  const e = events[k], got = events.slice(k + 1).find((q) => q.actor >= 0 && q.actor !== e.actor && Math.floor(q.actor / N) === Math.floor(e.actor / N)); return { i: e.actor, s: (e.tick - tick) / 60, shot: SHOTS.includes(e.name), to: got ? got.actor : -1 };
}
const KICKED = new Set(['pass', 'through', 'lob', 'long', ...SHOTS]);
