// live-ball.js - the ball of the hand-played match as a body: it rolls, flies, bends and bounces, meets the round goal
// frame, the boards and the net, runs at a man's foot, comes off a body, and goes to whoever gets to it first. It knows
// where the players are but nobody's intentions: what a keeper's hands and a man's head do with it is handed in by the
// tick (live-keeper.js, live-kick.js), and a goal is only reported - live-sim.js counts it.
//
// The ball has a place { x, y, z } (z = the height of its underside, m), a speed { vx, vy, vz } and a spin { side, back }
// (each -1 .. 1, 1 = the most a kick can give). side + bends it to larger y when it flies to larger x; back + carries it
// and checks it on the bounce. born = the tick its way last changed (a foot, a hand, the frame): eyes need a moment, a
// keeper's a little more or less from one kick to the next (eye: -.5 .. .5).
//
// Everything is worked out inside the fixed step and along the whole way of a tick (a hard shot moves 0.6 m in one, more
// than a post is thick), so nothing is passed through however hard it is hit. Who meets whom:
//   the ball in play     the grass, the frame, the boards, every man but the one who has just played it (no), one who lies
//                        down, and those a shot from close by goes past (thru: live-kick.js PIERCE_R)
//   the ball at a foot   no other man (it is kept beside him), the frame (left behind a post it is nobody's: LEFT_R), the lines
//   the ball in the net  the grass and the cords

import { DT, FIELD, HARD, MID_X, N, OVR_FX, PS, T, busy, clamp, event, goalXOf, has, hyp, inTick, kicking, maxSpeed, psFx, rnd, startAct } from './live-base.js';

/** A football: its radius (m). */
export const BALL_R = 0.11;
/**
 * The goal frame is as thick as it is drawn: posts and bar are round, of this radius (m), and stand right outside the goal's
 * mouth (the posts' middles at gy0 - FRAME_R and gy1 + FRAME_R, the bar's at bar + FRAME_R). Heights and lengths of this
 * pitch have two scales (live-base.js FIELD), a frame thick enough to be seen from above is thick to the ball too.
 */
export const FRAME_R = 0.34;
/** The boards stand this far inside the lines (m) and are this high; above them hangs a slack net: nothing leaves the pitch. */
export const BOARD_IN = 0.3;
export const BOARD_H = 1;

// a football in the air: gravity; 1/2 x density x area / mass; the speed of its skin at spin 1 (nine turns a second)
const G = 9.81, AIR = 0.05304, SKIN = 6.22;
/** What the grass takes off a rolling ball (m/s²). */
const ROLL = 1.0;
/** Below this (m/s) it stops bouncing. */
const REST_V = 0.55;
/** What comes back off a post or the bar, off the boards (straight and along them), out of the slack net above them. */
const FRAME_E = 0.68, BOARD_E = 0.58, BOARD_K = 0.9, SLACK_E = 0.1, SLACK_K = 0.5;
/** A ball that meets the boards or the grass more slowly than this (m/s) does so without a sound. */
const BOARD_V = 3, THUD_V = 1.6;

// from how far an outfield player gets a ball that rolls slowly or is meant for him; live.js draws it as a yellow
// circle round the steered player (the user's "공잡는 범위도 노란색 원", 2026-12-21)
export const CATCH_R = 1.7;
/** The man a person steers: a loose ball that touches the white circle of this radius (m) round him is his, at once (the user's "공 잡는거 범위 동그라미에 닿으면 잡을수 있게 흰색", 2026-12-23). */
export const HAND_R = 2.0;
/** The top of the arc a flying ball was drawn on (m) before it had a height of its own: match-view.js still asks for it. */
export const ARC_H = 3;
/** As near as this (m) it is at his foot: there he takes it, further off only when it comes no nearer. */
const CLOSE = 1.0;
/** Where the ball runs in front of him (m) and how fast it can be drawn there (m/s, on top of his own speed). */
const FOOT = 0.95, DRAW_V = 7.8;
/** A post holds back the ball a man runs with; once he is further from it than this (m: more than he could take it up from) he has lost it. */
const LEFT_R = HAND_R + 0.3;
/** ... and so he has when his kick has waited this long (s) for a ball the post keeps from his foot: he would stand there with his leg drawn back for ever. */
const LATE_S = 0.5;
const waits = (p) => !!(p.act && p.act.job && p.act.job.late > T(LATE_S));
/** It goes round his own legs, not nearer to his middle than this (m); one he has just kicked goes past them when it is faster than this (m/s, seen by him). */
const LEGS = 0.36, PAST_V = 6;
/** In a keeper's hands: how far in front of him, how high (m). */
const HANDS = 0.5, HANDS_Z = 1.05;
/** A ball at a foot stays this far (m) from the middle of any other man. */
const CLEAR = 0.64;
/**
 * A body in the way of a hard ball (m, without the ball): an opponent's, a team-mate's (he makes himself thin). Whom a ball is
 * not meant for needs a moment to see it (s; a 가로채기 player so much less); then a leg goes out to a shot, LEG m at most, and he
 * steps to a pass (m/s). A ball slower than SLOW_V surprises nobody.
 */
const BODY = 0.45, THIN = 0.32, SEES_S = 0.2, CUT_S = 0.08, LEG = 0.6, LEG_V = 3, STEP_V = 4.5, SLOW_V = 5;
/** As high as his chest he controls a ball; between the other two he can head it (m, underside). */
export const CHEST = 1.8;
export const HEAD_LOW = 1.2, HEAD = 2.5;
/**
 * A man a hand sends up for a high ball (live-kick.js jump; the user's "수비시 스페이스바 누르면 점프되게 (단 공중볼 일때만)", 2026-12-23): he
 * gets his head to one this high (m, underside) and this near to him (m), from UP_S before the top of his jump on. Against somebody who
 * only stands under it he wins it this much more often.
 */
export const JUMP_TOP = 2.95, JUMP_R = 1.2;
const UP_S = 0.15, UP_WINS = 0.22;
/** Man p is on his way up for a ball. */
export const jumps = (p) => !!(p.act && p.act.job && p.act.job.jump);
/** Two opponents nearer to each other than this (m) go up for a high ball together. */
const SHOULDER = 1.7;
/** Faster than this (m/s) a ball may come off the man who wants it; a shot of the other side faster than SHOT_V is only ever blocked. */
const SURE_V = 15, SHOT_V = 14;

/* ------------------------------------------------------------------ how it flies and rolls */

/** What the air takes: 0.47 for a slow ball, 0.22 for a fast one (the drag crisis of a ball with seams). */
const dragOf = (v) => (v <= 10 ? 0.47 : v >= 16 ? 0.22 : 0.47 - (v - 10) * (0.25 / 6));
/** What spin s (0..1) does at speed v: a bend that grows with the spin and less than the square of the speed. */
const bendOf = (v, s) => (AIR * v * v) / (2 + v / (SKIN * s));
/** How the side spin of a ball bends its way right now (m/s² to larger x and y). */
export function swerve(b) {
  const vh = hyp(b.vx, b.vy), s = b.spin.side;
  if (!s || vh < 0.5) return { x: 0, y: 0 };
  const k = (Math.sign(s) * bendOf(hyp(vh, b.vz), Math.abs(s))) / vh;
  return { x: -b.vy * k, y: b.vx * k };
}

/** One tick of a ball that nobody touches (b: any object with its place, speed and spin). Returns how hard it hit the grass (m/s), else 0. */
function flight(b) {
  const s = b.spin, vh = Math.sqrt(b.vx * b.vx + b.vy * b.vy), low = b.z <= 0 && b.vz <= 0;
  if (low && vh === 0) { b.z = 0; b.vz = 0; return 0; }
  const v = Math.sqrt(vh * vh + b.vz * b.vz), d = AIR * dragOf(v) * v;
  let ax = -d * b.vx, ay = -d * b.vy, az = -d * b.vz - G;
  if (s.side && vh > 0.5) { const k = (Math.sign(s.side) * bendOf(v, Math.abs(s.side))) / vh; ax -= b.vy * k; ay += b.vx * k; }
  if (low) {
    // it rolls: the grass slows it evenly, and takes the spin
    const k = Math.min(ROLL, vh / DT) / vh;
    ax -= b.vx * k; ay -= b.vy * k;
    let nx = b.vx + ax * DT, ny = b.vy + ay * DT;
    if (nx * b.vx + ny * b.vy <= 0) { nx = 0; ny = 0; }
    b.x += (b.vx + nx) * 0.5 * DT; b.y += (b.vy + ny) * 0.5 * DT;
    b.vx = nx; b.vy = ny; b.z = 0; b.vz = 0;
    s.side *= SIDE_ROLL; s.back *= BACK_ROLL;
    if (Math.abs(s.side) < 0.02) s.side = 0;
    if (Math.abs(s.back) < 0.02) s.back = 0;
    return 0;
  }
  if (s.back && v > 0.5) {
    // back spin lifts it, across its way
    const k = (Math.sign(s.back) * bendOf(v, Math.abs(s.back))) / (v * Math.max(vh, 0.5));
    ax -= b.vz * b.vx * k; ay -= b.vz * b.vy * k; az += vh * vh * k;
  }
  s.side *= SPIN_AIR; s.back *= SPIN_AIR;
  const z = b.z + b.vz * DT + 0.5 * az * DT * DT;
  if (z > 0) {
    b.x += b.vx * DT + 0.5 * ax * DT * DT; b.y += b.vy * DT + 0.5 * ay * DT * DT; b.z = z;
    b.vx += ax * DT; b.vy += ay * DT; b.vz += az * DT;
    return 0;
  }
  // the grass comes up inside this tick: down to it, off it, and on
  const t = b.z > 0 ? (DT * b.z) / (b.z - z) : 0, down = -(b.vz + az * t);
  b.x += b.vx * t; b.y += b.vy * t;
  b.vx += ax * t; b.vy += ay * t; b.z = 0;
  bounce(b, Math.max(0, down));
  const rest = DT - t;
  b.x += b.vx * rest; b.y += b.vy * rest;
  if (b.vz > 0) { b.z = Math.max(0, b.vz * rest - 0.5 * G * rest * rest); b.vz -= G * rest; }
  return down;
}
const SIDE_ROLL = 1 - inTick(0.75, 1), BACK_ROLL = 1 - inTick(0.95, 0.5), SPIN_AIR = 1 - inTick(0.12, 1);

/**
 * It comes down on the grass at `down` m/s: it loses height - the harder, the more -, and the grass holds its skin: as much
 * as the weight of the blow allows, at most until it rolls. A ball that spins backwards bites into the turf.
 */
function bounce(b, down) {
  const s = b.spin, vh = Math.sqrt(b.vx * b.vx + b.vy * b.vy), e = clamp(0.66 - down * 0.008, 0.5, 0.64);
  if (vh > 0) {
    const slip = Math.max(0, vh + SKIN * s.back);
    const loss = Math.min(vh, (0.5 + 0.45 * Math.max(0, s.back)) * (1 + e) * down, 0.4 * slip), k = 1 - loss / vh;
    b.vx *= k; b.vy *= k;
  }
  b.vz = down * e > REST_V ? down * e : 0;
  s.back *= 0.3; s.side *= 0.6;
}

/* ------------------------------------------------------------------ what stands round the pitch */

// what the way of a tick meets first (one object, used again and again: the forecast asks some hundred times a tick)
const NONE = 0, POST = 1, BAR = 2, BOARD = 3, GOAL = 4;
const W = { u: 2, kind: NONE, nx: 0, ny: 0, nz: 0, at: 0, slack: false };
const meet = (u, kind, nx, ny, nz, at, slack = false) => { if (u < W.u) { W.u = u; W.kind = kind; W.nx = nx; W.ny = ny; W.nz = nz; W.at = at; W.slack = slack; } };

/** The way a -> b against a circle of radius r round the origin (all relative to its middle): the share of it at which they touch; 2: they do not. */
function touches(ax, ay, bx, by, r) {
  const dx = bx - ax, dy = by - ay, h = ax * dx + ay * dy;
  if (h >= 0) return 2;                                     // it goes away
  const c = ax * ax + ay * ay - r * r;
  if (c <= 0) return 0;
  const l = dx * dx + dy * dy, q = h * h - l * c;
  if (q < 0) return 2;
  const u = (-h - Math.sqrt(q)) / l;
  return u <= 1 ? u : 2;
}

/** What the ball meets on its way from (px, py, pz) to where b is now: into W. */
function around(b, px, py, pz) {
  W.u = 2; W.kind = NONE;
  // the long sides
  if (b.y < BOARD_IN && b.y < py) meet(clamp((py - BOARD_IN) / (py - b.y), 0, 1), BOARD, 0, 1, 0, 2, pz > BOARD_H);
  else if (b.y > FIELD.h - BOARD_IN && b.y > py) meet(clamp((FIELD.h - BOARD_IN - py) / (b.y - py), 0, 1), BOARD, 0, -1, 0, 3, pz > BOARD_H);
  // a goal line: s = the way out, c = metres in front of it
  const s = b.x < MID_X ? -1 : 1, line = s < 0 ? 0 : FIELD.w;
  const c0 = (line - px) * s, c1 = (line - b.x) * s;
  if (c1 > FRAME_R + BALL_R) return;
  const R = FRAME_R + BALL_R, top = FIELD.bar + 2 * FRAME_R + BALL_R;   // (heights here are the middle of the ball)
  const yAt = (u) => py + (b.y - py) * u, zAt = (u) => pz + (b.z - pz) * u + BALL_R;
  const beside = (y) => y <= FIELD.gy0 - 2 * FRAME_R - BALL_R || y >= FIELD.gy1 + 2 * FRAME_R + BALL_R;
  // the boards beside the goal, the slack net above it
  if (c0 >= BOARD_IN && c1 < BOARD_IN) {
    const u = (c0 - BOARD_IN) / (c0 - c1);
    if (beside(yAt(u)) || zAt(u) >= top) { meet(u, BOARD, -s, 0, 0, s < 0 ? 0 : 1, zAt(u) > BOARD_H + BALL_R); return; }
  }
  // the posts, each a round pillar as high as the frame; the bar, a round beam between them
  for (let k = 0; k < 2; k++) {
    const y = k ? FIELD.gy1 + FRAME_R : FIELD.gy0 - FRAME_R, u = touches(px - line, py - y, b.x - line, b.y - y, R);
    if (u <= 1 && zAt(u) < top) meet(u, POST, (px + (b.x - px) * u - line) / R, (yAt(u) - y) / R, 0, k);
  }
  {
    const h = FIELD.bar + FRAME_R, u = touches(px - line, pz + BALL_R - h, b.x - line, b.z + BALL_R - h, R);
    if (u <= 1 && yAt(u) > FIELD.gy0 - 2 * FRAME_R && yAt(u) < FIELD.gy1 + 2 * FRAME_R) meet(u, BAR, (px + (b.x - px) * u - line) / R, 0, (zAt(u) - h) / R, 0);
  }
  // over the line: between the posts and under the bar it is a goal, anywhere else it goes no further
  if (c1 <= 0 && c0 > c1) {
    const u = clamp(c0 / (c0 - c1), 0, 1), y = yAt(u);
    if (y > FIELD.gy0 && y < FIELD.gy1 && zAt(u) < FIELD.bar + FRAME_R) meet(u, GOAL, 0, 0, 0, s < 0 ? 1 : 0);
    else meet(u, BOARD, -s, 0, 0, s < 0 ? 0 : 1, zAt(u) > BOARD_H + BALL_R);
  }
}

/** The ball b, that would be past it by now, comes off what W says it has met: from there, for the rest of the tick it stays. */
function comeOff(b, px, py, pz) {
  const u = W.u, dot = b.vx * W.nx + b.vy * W.ny + b.vz * W.nz;
  b.x = px + (b.x - px) * u; b.y = py + (b.y - py) * u; b.z = Math.max(0, pz + (b.z - pz) * u);
  if (W.kind === BOARD) {
    if (W.nx) b.x = W.nx > 0 ? Math.max(b.x, 0.02) : Math.min(b.x, FIELD.w - 0.02);
    const e = W.slack ? SLACK_E : BOARD_E, k = W.slack ? SLACK_K : BOARD_K;
    if (W.nx) { b.vx = -b.vx * e; b.vy *= k; } else { b.vy = -b.vy * e; b.vx *= k; }
    b.vz *= W.slack ? 0.5 : 0.8;
    b.spin.side *= 0.3; b.spin.back *= 0.3;
    return;
  }
  if (dot < 0) { b.vx -= (1 + FRAME_E) * dot * W.nx; b.vy -= (1 + FRAME_E) * dot * W.ny; b.vz -= (1 + FRAME_E) * dot * W.nz; }
  b.spin.side *= 0.4; b.spin.back *= 0.4;
}

/* ------------------------------------------------------------------ where it will be */

/** As far ahead as anybody looks (s), and how far a way is worked out at most. */
const LOOK_S = 2.5, AHEAD_S = 4;
/**
 * The way the ball goes on if nobody touches it, tick by tick: x[at(k)] ... = in k ticks. It is worked out by the same
 * steps the ball itself takes, only as far as somebody asks, and kept while the ball keeps to it: so it is the same way
 * whether it was kept or worked out again, and a match goes on the same from a copy of its state.
 */
class Way {
  constructor() {
    const n = T(AHEAD_S) + 2;
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz']) this[k] = new Float64Array(n);
    this.n = 0; this.i = 0; this.goal = -1; this.b = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 } };
  }

  begin(b) {
    const w = this.b;
    w.x = b.x; w.y = b.y; w.z = b.z; w.vx = b.vx; w.vy = b.vy; w.vz = b.vz; w.spin.side = b.spin.side; w.spin.back = b.spin.back;
    this.n = 0; this.i = 0; this.goal = -1;
    this.put();
  }

  put() {
    const w = this.b, n = this.n;
    this.x[n] = w.x; this.y[n] = w.y; this.z[n] = w.z; this.vx[n] = w.vx; this.vy[n] = w.vy; this.vz[n] = w.vz;
    this.n = n + 1;
  }

  /** The place in the lists of the moment k ticks from now (the last one there is, when the ball is in a goal by then; at most LOOK_S ahead). */
  at(k) {
    const j = this.i + Math.min(k, T(LOOK_S));
    while (this.n <= j && this.goal < 0) {
      const w = this.b, px = w.x, py = w.y, pz = w.z;
      flight(w); around(w, px, py, pz);
      if (W.kind === GOAL) this.goal = W.at; else if (W.kind) comeOff(w, px, py, pz);
      this.put();
    }
    return Math.min(j, this.n - 1);
  }

  /** Is this still the ball's way? Then it goes on from where the ball is now. */
  holds(b) {
    for (let j = this.i; j < this.n && j < this.i + 20; j++) {
      if (this.x[j] === b.x && this.y[j] === b.y && this.z[j] === b.z && this.vx[j] === b.vx && this.vy[j] === b.vy && this.vz[j] === b.vz) { this.i = j; return j + T(LOOK_S) < this.x.length; }
    }
    return false;
  }
}
const ways = new WeakMap();
/** The way of a match's ball from now on (see Way). */
export function wayOf(st) {
  let w = ways.get(st);
  if (!w) { w = new Way(); ways.set(st, w); } else if (w.n && w.holds(st.ball)) return w;
  w.begin(st.ball);
  return w;
}

// a ball tried out before it is kicked: with nothing in its way (o = its place, speed and spin; o itself is not touched)
const probe = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 } };
const tryOut = (o) => { probe.x = o.x; probe.y = o.y; probe.z = o.z || 0; probe.vx = o.vx; probe.vy = o.vy; probe.vz = o.vz || 0; probe.spin.side = o.side || 0; probe.spin.back = o.back || 0; };
/** Where such a ball passes the line x (its middle): { y, z, t (s), v }, or null: it never gets there. */
export function crossing(o, x) {
  tryOut(o);
  for (let k = 0; k < T(AHEAD_S); k++) {
    const px = probe.x, py = probe.y, pz = probe.z;
    flight(probe);
    if ((px - x) * (probe.x - x) > 0) { if (probe.x === px) return null; continue; }
    const u = probe.x === px ? 0 : (x - px) / (probe.x - px);
    return { y: py + (probe.y - py) * u, z: Math.max(0, pz + (probe.z - pz) * u), t: (k + u) * DT, v: hyp(probe.vx, probe.vy, probe.vz) };
  }
  return null;
}
/** Its way up to the line x, tick by tick: look(ball, t). */
export function trace(o, x, look) {
  tryOut(o);
  for (let k = 1, s = Math.sign(x - o.x); k < T(AHEAD_S) && (x - probe.x) * s > 0; k++) { flight(probe); look(probe, k * DT); }
}
/** Does such a ball end in the goal on the line x, if nobody touches it - past the posts, under the bar? */
export function scores(o, x) {
  tryOut(o);
  for (let k = 0; k < T(AHEAD_S); k++) {
    const px = probe.x, py = probe.y, pz = probe.z;
    flight(probe); around(probe, px, py, pz);
    if (W.kind) return W.kind === GOAL && (W.at === 0) === (x > 0);
    if (probe.x === px && probe.y === py) return false;
  }
  return false;
}
/** How far it has come (m, as the crow flies) when it is on its way down at height h: { d, t (s), x, y }. */
export function landing(o, h) {
  tryOut(o);
  for (let k = 1; k <= T(AHEAD_S * 1.5); k++) {
    const pz = probe.z, px = probe.x, py = probe.y, down = probe.vz <= 0;
    if (flight(probe) > 0 || (down && probe.z <= h)) {
      const u = pz > h && probe.z < pz ? clamp((pz - h) / (pz - probe.z), 0, 1) : 1, x = px + (probe.x - px) * u, y = py + (probe.y - py) * u;
      return { d: hyp(x - o.x, y - o.y), t: (k - 1 + u) * DT, x, y };
    }
  }
  return { d: hyp(probe.x - o.x, probe.y - o.y), t: AHEAD_S * 1.5, x: probe.x, y: probe.y };
}
/** How high it is after `far` metres (m). */
export function heightAt(o, far) {
  tryOut(o);
  let was = 0;
  for (let k = 0; k < T(AHEAD_S); k++) {
    const pz = probe.z;
    flight(probe);
    const d = hyp(probe.x - o.x, probe.y - o.y);
    if (d >= far) return pz + (probe.z - pz) * ((far - was) / Math.max(1e-6, d - was));
    was = d;
  }
  return 0;
}
/** With what speed a ball must leave to roll `far` metres and have `end` m/s left, and how long it takes: { v, t }. (The way it rolls, worked out backwards.) */
export function rollFor(far, end) {
  let v2 = end * end, t = 0;
  for (let left = far; left > 0; left -= 0.5) {
    const step = Math.min(0.5, left), v = Math.sqrt(v2);
    v2 += 2 * step * (AIR * dragOf(v) * v2 + ROLL);
    t += step / ((v + Math.sqrt(v2)) / 2);
  }
  return { v: Math.sqrt(v2), t };
}

/** Where and in how many ticks player i can first be at a ball that is nobody's: { x, y, t } (at most 2.5 s ahead); one in the air where it comes down to him. */
export function meeting(st, i) {
  const w = wayOf(st), p = st.players[i], sp = maxSpeed(p), s = st.ball.to === i ? st.ball.spot : null;
  let t = 0, j = w.at(0);
  while (t < T(LOOK_S)) {
    t += 1; j = w.at(t);
    // a pass played into the space in front of him: he runs on, the ball comes to him there
    if (s && (s.x - w.x[j]) * w.vx[j] + (s.y - w.y[j]) * w.vy[j] > 2.5 * hyp(w.vx[j], w.vy[j])) continue;
    // within a step of it, a tenth of a second after he sets off
    if (w.z[j] < CHEST && hyp(w.x[j] - p.x, w.y[j] - p.y) - 1.2 <= sp * Math.max(0, t * DT - 0.1)) break;
  }
  return { x: clamp(w.x[j], 0.6, FIELD.w - 0.6), y: clamp(w.y[j], 0.6, FIELD.h - 0.6), t };
}

/** In how many ticks the ball is at player i's foot if both go on as they go now (Infinity: it passes him by). */
export function comesIn(st, i) {
  const w = wayOf(st), p = st.players[i];
  let was = Infinity;
  for (let k = 0; k <= T(1.2); k++) {
    const j = w.at(k), d = hyp(w.x[j] - p.x - p.vx * k * DT, w.y[j] - p.y - p.vy * k * DT);
    if (w.z[j] < HEAD) {
      if (d <= CLOSE) return k;
      if (d >= was && was < CATCH_R) return k - 1;            // no nearer than that
    }
    was = d;
  }
  return Infinity;
}

/* ------------------------------------------------------------------ the men */

// the way of this tick as the men see it
const seg = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, v: 0 };
/** The ball's way has changed: whoever watches it has to look anew. */
const turned = (st) => { st.ball.born = st.tick; };

/** For how long (s) man i has seen where the ball is going now; below 0: not yet, it only finds him in its way. */
const seenFor = (st, i) => (st.tick - st.ball.born) * DT - SEES_S + (st.players[i].ovr - 80) * 0.0012 + (has(st.players[i], 'cut') ? CUT_S : 0);

/** What outfield player i can do with the ball on its way through this tick: { i, u (when), how: 'take' | 'block' | 'head', z, meant, cut }, or null. */
function meets(st, i, heads) {
  const b = st.ball, p = st.players[i];
  // both have moved in this tick: the way as he sees it
  const ax = seg.x0 - p.x + p.vx * DT, ay = seg.y0 - p.y + p.vy * DT, bx = seg.x1 - p.x, by = seg.y1 - p.y;
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, un = l2 > 0 ? clamp(-(ax * dx + ay * dy) / l2, 0, 1) : 0, d = hyp(ax + dx * un, ay + dy * un);
  if (d >= HAND_R + BALL_R + PS.cutHand) return null;
  const zAt = (u) => seg.z0 + (seg.z1 - seg.z0) * u, from = b.kick >= 0 ? st.players[b.kick].side : -1, foe = from >= 0 && from !== p.side;
  if (jumps(p) && p.act.t >= p.act.hit - T(UP_S)) {
    const u = touches(ax, ay, bx, by, JUMP_R);
    if (u <= 1 && zAt(u) > HEAD_LOW && zAt(u) < JUMP_TOP) return { i, u, how: 'head', z: zAt(u), meant: b.to === i, cut: false };
  }
  // a shot is only ever blocked; one of his own side he lets run too, unless he stands right in its way
  // - and so is any ball that has just come his way from close by: he has no time to do more than be there
  const meant = b.to === i, ours = b.to >= 0 && !meant && st.players[b.to].side === p.side, seen = seenFor(st, i);
  // (nor does he take his own pass off the man it is for: he may run along beside it)
  if (ours && i === b.kick && i === b.last && seg.v > SLOW_V) return null;
  if ((b.shot >= 0 && seg.v > (foe ? SHOT_V : b.last === b.kick ? 7 : SHOT_V)) || (seen < 0 && !meant && seg.v > SLOW_V && (st.ai[p.side] || i !== st.ctl[p.side]))) {
    const u = touches(ax, ay, bx, by, BALL_R + (foe ? BODY + clamp(seen * LEG_V, 0, LEG) : THIN));
    return u <= 1 && zAt(u) < CHEST ? { i, u, how: 'block', z: zAt(u), meant: false, cut: false } : null;
  }
  // a hand's man: what touches his circle is his. (Not while a press waits for this ball: that one is met with the foot, first
  // time; and what comes higher than his hip is met below.)
  if (i === st.ctl[p.side] && !st.ai[p.side] && !ours && !(st.buf && st.buf[p.side])) {
    const u = touches(ax, ay, bx, by, HAND_R + BALL_R);
    if (u <= 1 && zAt(u) < HEAD_LOW) return { i, u, how: 'take', z: zAt(u), meant: true, cut: false, sure: true };
    // (a 가로채기 player's leg reaches past the circle to a pass of the other side)
    if (foe && b.to >= 0 && has(p, 'cut')) {
      const r = touches(ax, ay, bx, by, HAND_R + BALL_R + PS.cutHand);
      if (r <= 1 && zAt(r) < HEAD_LOW) return { i, u: r, how: 'take', z: zAt(r), meant: false, cut: true, sure: true };
    }
  }
  // 가로채기: a pass of the other side he reaches from further away
  const cut = foe && has(p, 'cut');
  // a ball that is meant for him or rolls slowly he gets from further away (the user's "공 잡히는 범위 더 넓히고",
  // 2026-12-20); the faster one is that is not, the nearer he must be; a pass to somebody else of his side he lets run
  let reach = ours ? 0.6 : cut ? PS.cutReach : meant || seg.v <= 12 ? CATCH_R : clamp(CATCH_R - (seg.v - 12) * 0.06, CLOSE, CATCH_R);
  if (!meant && seg.v > SLOW_V) reach = Math.min(reach, BODY + BALL_R + seen * STEP_V);
  if (d >= reach) return null;
  const near = Math.min(CLOSE, reach);
  if (d > near && un >= 1) return null;                       // it still comes nearer: he waits for it
  const u = d <= near ? Math.min(un, touches(ax, ay, bx, by, near)) : un, z = zAt(u);
  if (z > HEAD_LOW && z < HEAD && d < CLOSE && !ours && heads(st, i, z, foe)) return { i, u, how: 'head', z, meant, cut };
  return z < CHEST ? { i, u, how: 'take', z, meant, cut } : null;
}

/** The first man the ball meets on its way through this tick, or null. A keeper answers for himself (hands.reach). */
function firstMan(st, hands) {
  const b = st.ball;
  let best = null;
  // (the sides take turns at being asked first)
  for (let k = 0, i = (st.tick & 1) * N; k < 2 * N; k++, i = (i + 1) % (2 * N)) {
    const p = st.players[i];
    if (i === b.no || (b.thru >> i) & 1 || p.stun > 0 || p.out) continue;
    const x = seg.x0 - p.x, y = seg.y0 - p.y, far = seg.v * DT + 4.6;
    if (x > far || x < -far || y > far || y < -far) continue;
    const c = p.pos === 'GK' ? hands.reach(st, i, seg) : meets(st, i, hands.heads);
    if (c && c.u <= W.u && (!best || c.u < best.u)) best = c;
  }
  return best;
}

/** The ball is man i's from now on: from where it is it runs to his foot (or into his hands). */
export function takeBall(st, i) {
  const b = st.ball, p = st.players[i];
  b.owner = i; b.to = -1; b.last = i; b.kick = i; b.shot = -1; b.shotT = 0; b.thru = 0; b.thruT = 0;
  b.vx = p.vx; b.vy = p.vy; b.vz = 0; b.spin.side = 0; b.spin.back = 0;
  turned(st);
  st.ctl[p.side] = i;
}

/**
 * It comes off a body: man i's middle is where the blow goes. e = what comes back of the speed into him, keep = what stays of
 * the rest. lift = how much of the blow goes upwards.
 */
export function offBody(st, i, e, keep, lift) {
  const b = st.ball, p = st.players[i], dx = b.x - p.x, dy = b.y - p.y, d = hyp(dx, dy) || 1, nx = dx / d, ny = dy / d;
  const rx = b.vx - p.vx, ry = b.vy - p.vy, dot = Math.min(0, rx * nx + ry * ny);
  b.vx = (rx - dot * nx) * keep - dot * e * nx + p.vx; b.vy = (ry - dot * ny) * keep - dot * e * ny + p.vy;
  b.vz = b.vz * 0.4 - dot * lift;
  b.no = i; b.noT = T(0.367); b.to = -1; b.last = i;
  b.spin.side *= 0.3; b.spin.back *= 0.3;
  turned(st);
}

/** Man c.i is under a high ball: an opponent at his side goes up with him, and one of the two gets his head to it. */
function upFor(st, c) {
  const p = st.players[c.i];
  let foe = -1, near = SHOULDER;
  for (let o = (1 - p.side) * N; o < (1 - p.side) * N + N; o++) {
    const q = st.players[o], d = hyp(q.x - p.x, q.y - p.y);
    if (d < near && q.pos !== 'GK' && (!busy(q) || jumps(q)) && o !== st.ball.no) { near = d; foe = o; }
  }
  if (foe < 0) return c.i;
  const up = (jumps(p) ? UP_WINS : 0) - (jumps(st.players[foe]) ? UP_WINS : 0);
  return rnd(st) > clamp(0.5 + (p.ovr - st.players[foe].ovr) * 0.012 + (c.meant ? 0.08 : 0) + up, 0.15, 0.85) ? foe : c.i;
}

/** Man c.i has met the ball: it is his, or it comes off him. */
function play(st, c, hands) {
  const b = st.ball, p = st.players[c.i], from = b.kick, power = seg.v / HARD;
  b.x = seg.x0 + (seg.x1 - seg.x0) * c.u; b.y = seg.y0 + (seg.y1 - seg.y0) * c.u; b.z = Math.max(0, seg.z0 + (seg.z1 - seg.z0) * c.u);
  if (c.how === 'hands') { hands.save(st, c.i, c, seg); return; }
  if (c.how === 'head') { hands.head(st, upFor(st, c), c); return; }
  const v = Math.round(clamp(c.z, 0, 3) * 10);
  if (c.how === 'take') {
    const chance = c.sure || seg.v <= SURE_V ? 1 : clamp(0.5 + (p.ovr - 80) * OVR_FX.touch + (c.meant ? 0.42 : 0) + (c.cut ? PS.cutTake : 0), 0.2, 0.98);
    if (chance >= 1 || rnd(st) < chance) {
      takeBall(st, c.i);
      event(st, 'touch', { actor: c.i, other: from, power, extra: c.meant ? 1 : 0 });
      if (!kicking(st, c.i)) startAct(st, c.i, 'trap', { v });   // (a first-time kick is under way already)
      if (c.cut) psFx(st, c.i, 'cut');
      return;
    }
  }
  // a shin, a thigh, a chest: a third of the blow comes back, some of it goes up
  offBody(st, c.i, 0.36, 0.7, c.z < 0.6 ? 0.16 : 0.05);
  if (!kicking(st, c.i)) startAct(st, c.i, 'block', { v, dir: Math.atan2(b.y - p.y, b.x - p.x) });
  event(st, 'touch', { actor: c.i, other: from, power, extra: 2 });
}

/** A ball that lies at the feet of a man who may not play it now is pushed along, never inside him. (One he has just kicked behind himself goes past his own legs, when it is quick.) */
function pushOut(st) {
  const b = st.ball, r = 0.44;
  for (let i = 0; i < st.players.length; i++) {
    const p = st.players[i], dx = b.x - p.x, dy = b.y - p.y;
    if (dx > r || dx < -r || dy > r || dy < -r || b.z > 1.6 || (b.thru >> i) & 1 || (i === b.no && i === b.kick && hyp(b.vx - p.vx, b.vy - p.vy) > PAST_V)) continue;
    const d = hyp(dx, dy);
    if (d >= r || d < 1e-6) continue;
    const nx = dx / d, ny = dy / d, out = Math.min(r - d, DRAW_V * DT), into = (b.vx - p.vx) * nx + (b.vy - p.vy) * ny;
    b.x += nx * out; b.y += ny * out;
    if (into < 0) { b.vx -= into * nx; b.vy -= into * ny; }
  }
}

/* ------------------------------------------------------------------ the ball at a man's foot */

/** Where man i wants the ball: in front of his feet; with somebody standing there, beside that man. */
function footOf(st, i, r) {
  const b = st.ball, p = st.players[i];
  let ux = p.dx, uy = p.dy;
  for (let k = 0; k < st.players.length; k++) {
    if (k === i) continue;
    const q = st.players[k], dx = q.x - p.x, dy = q.y - p.y;
    if (dx > 2 || dx < -2 || dy > 2 || dy < -2) continue;
    const d = hyp(dx, dy);
    if (d >= r + CLEAR || d < 0.05) continue;
    const c = (d * d + r * r - CLEAR * CLEAR) / (2 * d * r);
    if (c >= 1 || (ux * dx + uy * dy) / d <= c) continue;
    // (on the side of him where the ball is already)
    const a = Math.atan2(dy, dx) + (dx * (b.y - p.y) - dy * (b.x - p.x) >= 0 ? 1 : -1) * Math.acos(Math.max(-1, c));
    ux = Math.cos(a); uy = Math.sin(a);
  }
  return { x: p.x + ux * r, y: p.y + uy * r };
}

/** The ball goes with the man who has it: it is drawn to his foot, not put there. Returns the side that has scored, or -1. */
function carry(st) {
  const b = st.ball, i = b.owner, p = st.players[i], v = hyp(p.vx, p.vy), held = b.held > 0, down = busy(p);
  // on the run he pushes it a little ahead, again and again
  const at = footOf(st, i, held ? HANDS : FOOT + 0.1 * Math.min(1, v / 7) * Math.sin(st.tick * DT * 11));
  const gx = at.x - b.x - p.vx * DT, gy = at.y - b.y - p.vy * DT, d = hyp(gx, gy), k = d > 1e-6 ? Math.min(d * STEP_IN, (d > 2 ? 2 : 1) * DRAW_V * DT) / d : 0;   // (one he has only just reached comes quicker)
  const px = b.x, py = b.y, pz = b.z;
  b.x += p.vx * DT + gx * k; b.y += p.vy * DT + gy * k;
  if (!held && hyp(b.x - p.x, b.y - p.y) < LEGS) {
    // he has turned right round: the ball rolls round him to the other side
    const ax = px + p.vx * DT - p.x, ay = py + p.vy * DT - p.y, l = Math.max(hyp(ax, ay), LEGS), to = ax * (at.y - p.y) - ay * (at.x - p.x) >= 0 ? 1 : -1;
    const a = Math.atan2(ay, ax) + (to * DRAW_V * DT) / l, r = Math.max(LEGS, l - DRAW_V * DT);
    b.x = p.x + Math.cos(a) * r; b.y = p.y + Math.sin(a) * r;
  }
  b.vx = p.vx; b.vy = p.vy;                                  // (not how it is nudged about: others run to where it will be)
  const up = (!held ? 0 : down ? 0.25 : p.act && p.act.kind === 'throw' ? 1.9 : HANDS_Z) - b.z;
  b.z += clamp(up, -5 * DT, 5 * DT); b.vz = 0;
  b.last = i; b.kick = i; b.shot = -1;
  around(b, px, py, pz);
  if (W.kind === GOAL && W.at === p.side) return W.at;         // he has walked it in
  b.y = clamp(b.y, 0.4, FIELD.h - 0.4);
  if (W.kind === GOAL || W.kind === BOARD) b.x = clamp(b.x, 0.4, FIELD.w - 0.4);
  else if (W.kind) { b.x = px + (b.x - px) * W.u; b.y = py + (b.y - py) * W.u; }
  return -1;
}
const STEP_IN = inTick(0.64, 1 / 30);

/** An opponent beside the ball may take it off the foot of the man who has it. */
function nick(st) {
  const b = st.ball, p = st.players[b.owner];
  if (b.safe > 0) return;
  for (let o = (1 - p.side) * N; o < (1 - p.side) * N + N; o++) {
    const q = st.players[o];
    if (q.stun > 0 || o === b.no || (p.drb > 0 && q.pos !== 'GK')) continue;   // not off a dribbler's foot
    if (hyp(q.x - b.x, q.y - b.y) < 0.95 && rnd(st) < inTick(clamp(0.035 + (q.ovr - p.ovr) * OVR_FX.steal, 0.005, 0.1) * (has(q, 'jockey') ? PS.jockeySteal : 1) * (has(p, 'tech') ? PS.techSteal : 1) * (has(p, 'bruiser') ? PS.bruiserSteal : 1), 1 / 30)) {
      const lost = b.owner;
      b.no = lost; b.noT = T(0.5);
      b.owner = o; b.last = o; b.kick = o; b.to = -1; b.held = 0;
      event(st, 'steal', { actor: o, other: lost, power: 0.3 });
      psFx(st, o, 'jockey');
      return;
    }
  }
}

/* ------------------------------------------------------------------ one tick of it */

/**
 * The ball moves one tick on. hands = what live-keeper.js and live-kick.js do with it: { reach(st, i, seg) (how keeper i
 * meets it on its way through this tick), save(st, i, contact, seg), smother(st) (has he got it at a man's feet?), heads(st, i, z, foe) (does he go for one that high with his head?),
 * head(st, i, contact) }. Returns the side that has scored, or -1.
 */
export function moveBall(st, hands) {
  const b = st.ball;
  if (b.noT > 0) { b.noT -= 1; if (b.noT <= 0) b.no = -1; }
  if (b.safe > 0) b.safe -= 1;
  if (b.held > 0) b.held -= 1;
  if (b.shotT > 0) { b.shotT -= 1; if (b.shotT <= 0) b.shot = -1; }
  if (b.thruT > 0) { b.thruT -= 1; if (b.thruT <= 0) b.thru = 0; }
  if (b.dead > 0) { b.dead -= 1; if (b.owner !== b.deadBy) { b.dead = 0; b.deadBy = -1; } }
  if (b.owner >= 0) {
    const p = st.players[b.owner];
    if (p.stun <= 0) {
      const side = carry(st);
      if (side >= 0) return side;
      const late = waits(p);
      if (W.kind !== POST || (!late && hyp(b.x - p.x, b.y - p.y) <= LEFT_R)) { if (!hands.smother(st)) nick(st); return -1; }
      // he has run on past a post and the ball lies behind it: anybody's. (It stayed his until 2026-12-27, wherever he was, and nobody could play it.)
      b.vx = 0; b.vy = 0;
      if (late) { b.no = b.owner; b.noT = T(0.5); }          // (he stands near enough to have it back at once)
    } else { b.vx = p.vx * 0.5; b.vy = p.vy * 0.5; }
    b.owner = -1; b.to = -1; b.held = 0;
    turned(st);
  }
  seg.x0 = b.x; seg.y0 = b.y; seg.z0 = b.z;
  const thud = flight(b);
  around(b, seg.x0, seg.y0, seg.z0);
  seg.x1 = b.x; seg.y1 = b.y; seg.z1 = b.z; seg.v = hyp(b.vx, b.vy, b.vz);
  const man = firstMan(st, hands);
  if (man) { play(st, man, hands); return -1; }
  if (thud > THUD_V && !W.kind) event(st, 'bounce', { actor: b.kick, power: thud / HARD, z: 0 });
  if (W.kind === GOAL) return W.at;
  if (W.kind) struck(st);
  pushOut(st);
  return -1;
}

/** The frame or the boards have the ball: it comes off them, and what that was is said. */
function struck(st) {
  const b = st.ball, { kind, at, u, slack } = W, power = seg.v / HARD, shot = b.shot >= 0 && b.shotT > 0 ? b.shot : -1;
  const y = seg.y0 + (seg.y1 - seg.y0) * u, z = seg.z0 + (seg.z1 - seg.z0) * u;
  comeOff(b, seg.x0, seg.y0, seg.z0);
  if (kind === BOARD && at < 2 && shot >= 0 && goalXOf(st.players[shot].side) === (at ? FIELD.w : 0)) {
    // a shot that went past the goal it was meant for: how far past the frame, in tenths of a metre
    const side = Math.max(FIELD.gy0 - y, y - FIELD.gy1, 0), over = Math.max(0, z - FIELD.bar);
    event(st, 'miss', { actor: shot, power, extra: Math.round((side || over) * 10) });
    b.shot = -1;
  } else if (kind === BOARD) {
    if (seg.v > BOARD_V) event(st, 'board', { power: power * (slack ? 0.3 : 1), extra: at });
  } else {
    event(st, kind === POST ? 'post' : 'bar', { actor: b.kick, power, extra: at });
    b.shot = -1;
  }
  b.to = -1;
  turned(st);
}

/* ------------------------------------------------------------------ in the net */

/** Where the cords hang (m behind the goal line, beside its posts), how far they give way, how steeply the roof falls and how fast (m/s) it lets a ball down that has flown into it. */
const NET = Object.freeze({ back: FIELD.net - 0.75, give: 0.7, side: 0.1, sideGive: 0.35, roof: 0.35, roofGive: 0.25, sag: 2, pull: 9, drag: 3, lie: 0.55 });
/** The speed v (m/s, outwards) of a ball that is q m into cords that give way at most `give`. */
const cords = (v, q, give) => (q > 0 && v > 0 ? v * Math.exp((-v * DT) / Math.max(0.01, give - q)) : v) - (q > 0 ? NET.pull * q * DT : 0);

/**
 * A ball nobody plays. After a goal: the net takes it, bulges, swings back and lets it drop. On the pitch (the 승부차기, when
 * the keeper has pushed it away): the grass, the frame and the boards.
 */
export function moveBallFree(st) {
  const b = st.ball, s = b.x < MID_X ? -1 : 1, line = s < 0 ? 0 : FIELD.w, px = b.x, py = b.y, pz = b.z;
  if ((b.x - line) * s < 0) {
    flight(b); around(b, px, py, pz);
    if (W.kind && W.kind !== GOAL) comeOff(b, px, py, pz);
    return;
  }
  const deep = (b.x - line) * s, up = b.y < FIELD.gy0 ? -1 : 1, wide = up < 0 ? FIELD.gy0 - b.y : b.y - FIELD.gy1;
  b.vx = s * cords(b.vx * s, deep - NET.back, NET.give);
  b.vy = up * cords(b.vy * up, wide - NET.side, NET.sideGive);
  // the roof slopes down to the back: what flies against it is led down
  const out = Math.max(0, b.vx * s), over = b.z + 2 * BALL_R - (FIELD.bar - NET.roof * Math.max(0, deep));
  if (over > 0) b.vz = Math.max(cords(b.vz + NET.roof * out, over, NET.roofGive) - NET.roof * out, Math.min(b.vz, -NET.sag));
  if (b.z <= 0) { const v = hyp(b.vx, b.vy), k = v > 0 ? Math.max(0, v - NET.drag * DT) / v : 0; b.vx *= k; b.vy *= k; }
  if (flight(b) > 0) b.vz *= NET.lie;                         // (cords lie on the grass there)
  // (never back out over the line: the scorer's ball)
  if ((b.x - line) * s < BALL_R && b.vx * s < 0) { b.vx = 0; b.x = line + s * BALL_R; }
}
