// highlight.js - 경기 주요 장면: every goal (and a few near misses) of a match as a short 2D scene on a top-down pitch
// (the user's "모든 경기의 주요장면을 2D 그래픽으로 보여주는걸 할거야 ... 퀄리티 높아야되", 2026-12-20).
// Classes are prefixed hl-; the styles live in highlight.css.
//
// Two halves:
//   buildScenes(...)   pure and deterministic: the match's scorers -> scripted scenes (who stands where, who moves
//                      where and when, where the ball goes). No DOM. tests/highlight.test.js checks the scripts.
//   mountHighlight(..) draws one pitch into a box and plays a scene on it with its own requestAnimationFrame
//                      timeline: play(scene) resolves when the scene is over. The player adds what is only for the
//                      eye: players who turn the way they run and swing arms and legs, a ball that grows and leaves
//                      its shadow when it is in the air, a trail behind passes and shots, slow motion and a camera
//                      that closes in on the goal for the shot, the net that bulges, name tags and the caption.
//
// PITCH COORDINATES (every number in a scene is in these units)
//   x: 0 (left touchline) .. 100 (right touchline)
//   y: 0 = the goal line of the goal that is attacked, growing DOWN the screen towards the halfway line at y = 66.
//      The screen shows the attacking half and a little more: the view is x -4..104, y -9..75.
//   The attacked goal is at the TOP: posts at (40, 0) and (60, 0), the net reaches back to y = -5.
//   Penalty area x 22..78, y 0..18 · goal area x 34..66, y 0..7 · penalty spot (50, 12).
//   Whoever attacks in a scene attacks this goal (so the team with the ball always plays upwards), the other
//   team defends it; the caption says whose attack it is. 100 units are about 40 m: a sprint is about 22 units/s.
//   Times are milliseconds of scene time from 0 to scene.ms.
//
// A scene (plain data, JSON-safe):
//   { kind: 'goal' | 'save' | 'post' | 'wide', minute, side: 'home' | 'away' (who attacks), type, typeName, goal (the
//     scorer's index in match.scorers, null for a chance), shooter, passer | null, keeper ({ id, name, pos }), assist
//     (the passer's ball was a pass to the scorer), mirror, actors: [{ key, team: 'att' | 'def', role, id, name, pos, x, y }],
//     ball: { x, y }, steps: [{ who (actor key | 'ball'), t0, t1, fx, fy (from), x, y (to), ease, bend, loft, land, h0,
//     carry (the ball stays at this actor's feet), ox, shot, dive }], cues: [{ t, type, to?, at? }], slow: { t0, t1, rate },
//     end: { x, y, where: 'goal' | 'keeper' | 'post' | 'wide' }, keys: { shooter, passer, keeper }, ms }
//   cues: 'pass' | 'cross' (with `to` = the receiver's key and `at` = when the ball arrives), 'shot' | 'header', then
//   exactly one closing cue of the scene's kind ('goal' | 'save' | 'post' | 'wide'). The 리바운드 goal has a 'save'
//   before its second shot.

import { mulberry32 } from './data.js';
import { esc } from './components.js';

/** The usual length of one goal scene on screen (ms, with its slow motion); chances are a little shorter. */
export const SCENE_MS = 5200;

export const PITCH = Object.freeze({
  w: 100, h: 66,
  goal: Object.freeze({ x0: 40, x1: 60, depth: 5 }),
  box: Object.freeze({ x0: 22, x1: 78, y: 18 }),
  six: Object.freeze({ x0: 34, x1: 66, y: 7 }),
  spot: Object.freeze({ x: 50, y: 12 }),
  view: Object.freeze({ x: -4, y: -9, w: 108, h: 84 }),
});

export const SCENE_TYPES = Object.freeze(['through', 'cross', 'cutback', 'long', 'solo', 'rebound', 'counter', 'onetwo']);
const TYPE_NAME = Object.freeze({ through: '스루패스', cross: '크로스', cutback: '컷백', long: '중거리 슛', solo: '단독 돌파', rebound: '리바운드', counter: '역습', onetwo: '원투 패스' });
const KIND_WORD = Object.freeze({ goal: '골!', save: '선방', post: '골대', wide: '빗나감' });

/** Where the ball sits relative to the player who has it (ahead of them, towards the goal). */
const CARRY = Object.freeze({ x: 0.7, y: -1.7 });

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const r2 = (n) => Math.round(n * 100) / 100;
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
// How a move is spread over its time. A runner's top speed stays near his average: 'io' speeds up over the first
// quarter, holds, and slows over the last (peak 1.33 x the average); 'in' ends at twice the average (a run that is
// still accelerating), 'out' starts at twice (a pass that slows, a lunge, a dive).
const RAMP = 0.25;
const EASE = {
  lin: (u) => u,
  in: (u) => u * u,
  out: (u) => 1 - (1 - u) * (1 - u),
  io: (u) => {
    const v = 1 / (1 - RAMP);
    if (u < RAMP) return (v * u * u) / (2 * RAMP);
    if (u > 1 - RAMP) return 1 - (v * (1 - u) * (1 - u)) / (2 * RAMP);
    return v * (u - RAMP / 2);
  },
};

/** A point on the way from a to b at u (0..1); `bend` pushes the middle sideways (to the right of the direction). */
function curveAt(a, b, bend, u) {
  if (!bend) return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const cx = (a.x + b.x) / 2 + (-dy / len) * bend;
  const cy = (a.y + b.y) / 2 + (dx / len) * bend;
  const v = 1 - u;
  return { x: v * v * a.x + 2 * v * u * cx + u * u * b.x, y: v * v * a.y + 2 * v * u * cy + u * u * b.y };
}

/** Distance from p to the segment a-b. */
function segDist(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const u = l2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1) : 0;
  return Math.hypot(p.x - (a.x + dx * u), p.y - (a.y + dy * u));
}

// ---------------------------------------------------------------------------
// Reading a scene: where everything is at time t
// ---------------------------------------------------------------------------

const INDEX = new WeakMap();
function indexOf(sc) {
  let ix = INDEX.get(sc);
  if (ix) return ix;
  ix = { start: { ball: { x: sc.ball.x, y: sc.ball.y } }, by: {} };
  for (const a of sc.actors) ix.start[a.key] = { x: a.x, y: a.y };
  for (const s of sc.steps) (ix.by[s.who] || (ix.by[s.who] = [])).push(s);
  INDEX.set(sc, ix);
  return ix;
}

/** { x, y, h (the ball's height 0..1), step (the step that is running, if one is) } for an actor key or 'ball'. */
function evalWho(ix, who, t) {
  const start = ix.start[who];
  if (!start) return null;
  let cur = { x: start.x, y: start.y, h: 0, step: null };
  const list = ix.by[who];
  if (!list) return cur;
  for (const s of list) {
    if (t <= s.t0) break;
    const u = s.t1 > s.t0 ? clamp((t - s.t0) / (s.t1 - s.t0), 0, 1) : 1;
    if (s.carry) {
      const a = evalWho(ix, s.carry, Math.min(t, s.t1)) || start;
      cur = { x: a.x + (typeof s.ox === 'number' ? s.ox : CARRY.x), y: a.y + CARRY.y, h: 0, step: null };
    } else {
      const p = curveAt({ x: s.fx, y: s.fy }, { x: s.x, y: s.y }, s.bend || 0, (EASE[s.ease] || EASE.io)(u));
      let h = 0;
      if (who === 'ball') {
        if (s.h0) h += s.h0 * (1 - u);
        if (s.loft) h += s.loft * Math.sin(Math.PI * u * (s.land === false ? 0.8 : 1));
      }
      cur = { x: p.x, y: p.y, h, step: null };
    }
    if (t < s.t1) { cur.step = s; break; }
  }
  return cur;
}

/**
 * Everything at scene time t: { ball: { x, y, h, step }, actors: { [key]: { x, y, step } } }.
 * Pure: the tests read the scripts through this, and the player draws from it.
 */
export function sceneAt(scene, t) {
  const ix = indexOf(scene);
  const out = { ball: evalWho(ix, 'ball', t), actors: {} };
  for (const a of scene.actors) out.actors[a.key] = evalWho(ix, a.key, t);
  return out;
}

/** How long a scene takes on screen (ms): its script plus what its slow motion adds, at `speed`. */
export function sceneDuration(scene, speed = 1) {
  if (!isObj(scene)) return 0;
  const sl = isObj(scene.slow) ? scene.slow : null;
  const extra = sl && sl.rate > 0 && sl.rate < 1 ? (sl.t1 - sl.t0) * (1 / sl.rate - 1) : 0;
  return Math.round((scene.ms + extra) / (Number(speed) > 0 ? Number(speed) : 1));
}

// ---------------------------------------------------------------------------
// Writing a scene
// ---------------------------------------------------------------------------

function makeBuilder(actors, ball) {
  const sc = { actors, ball, steps: [], cues: [] };
  const ix = { start: { ball: { x: ball.x, y: ball.y } }, by: {} };
  for (const a of actors) ix.start[a.key] = { x: a.x, y: a.y };
  const lastT = (who) => { const l = ix.by[who]; return l && l.length ? l[l.length - 1].t1 : 0; };
  const push = (s) => {
    if (s.t0 < lastT(s.who) - 1e-6 || s.t1 < s.t0) throw new Error(`highlight: the steps of ${s.who} overlap at ${s.t0}`);
    (ix.by[s.who] || (ix.by[s.who] = [])).push(s);
    sc.steps.push(s);
    return s;
  };
  const B = {
    sc,
    lastT,
    at: (who, t) => evalWho(ix, who, t),
    add(who, t0, t1, x, y, o = {}) {
      const f = evalWho(ix, who, t0);
      const s = { who, t0: Math.round(t0), t1: Math.round(t1), fx: r2(f.x), fy: r2(f.y), x: r2(x), y: r2(y) };
      if (o.ease) s.ease = o.ease;
      if (o.bend) s.bend = o.bend;
      if (o.loft) s.loft = o.loft;
      if (o.land === false) s.land = false;
      if (o.h0) s.h0 = r2(o.h0);
      if (o.shot) s.shot = true;
      if (o.dive) s.dive = true;
      return push(s);
    },
    /** A player's move, kept on the pitch. */
    run(who, t0, t1, x, y, o) { return B.add(who, t0, t1, clamp(x, 2, 98), clamp(y, 1.5, 73), o); },
    /** The ball stays at `who`'s feet from t0 to t1. */
    carry(who, t0, t1) { return push({ who: 'ball', t0: Math.round(t0), t1: Math.round(t1), carry: who, ox: CARRY.x, fx: 0, fy: 0, x: 0, y: 0 }); },
    /** A pass that arrives at `to`'s feet at t1 (their moves up to t1 must be written already). */
    pass(t0, t1, to, o = {}) {
      const p = evalWho(ix, to, t1);
      B.add('ball', t0, t1, p.x + CARRY.x, p.y + CARRY.y, { ease: o.ease || 'out', bend: o.bend, loft: o.loft, land: o.land });
      sc.cues.push({ t: Math.round(t0), type: o.cue || 'pass', to, at: Math.round(t1) });
    },
    cue(t, type) { sc.cues.push({ t: Math.round(t), type }); },
    /** Moves an actor's starting spot (only before his first step). */
    place(who, x, y) {
      const a = actors.find((q) => q.key === who);
      if (!a || (ix.by[who] && ix.by[who].length)) return;
      a.x = r2(x); a.y = r2(y);
      ix.start[who] = { x: a.x, y: a.y };
    },
  };
  return B;
}

/** The x of player i in a row of n, spread around the middle. */
function rowX(n, i) {
  if (n <= 1) return 50;
  const gap = Math.min(24, 68 / (n - 1));
  return 50 + (i - (n - 1) / 2) * gap;
}
const ATT_Y = { FW: 25, MF: 41, DF: 59, GK: 65 };
const ATT_Y_DEEP = { FW: 43, MF: 53, DF: 66, GK: 70 };   // a counter starts from their own half
const DEF_Y = { DF: 14.5, MF: 28, FW: 45 };
const DEF_Y_HIGH = { DF: 33, MF: 44, FW: 52 };

function pickW(r, items, weight) {
  const w = items.map(weight);
  const total = w.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return items[0];
  let x = r() * total;
  for (let i = 0; i < items.length; i++) {
    x -= w[i];
    if (x < 0) return items[i];
  }
  return items[items.length - 1];
}

const PASSER_W = { MF: 3, FW: 2, DF: 1.2, GK: 0 };
const TYPE_W = {
  FW: { through: 3, cross: 2, cutback: 2, long: 1, solo: 2, rebound: 1.5, counter: 2, onetwo: 2 },
  MF: { through: 1.5, cross: 1.5, cutback: 2, long: 3, solo: 1.5, rebound: 1.5, counter: 1, onetwo: 2 },
  DF: { through: 0.5, cross: 3, cutback: 1, long: 3, solo: 0.5, rebound: 2, counter: 0.5, onetwo: 0.5 },
};

/** Where the two with a part start, by pattern (unmirrored: the move goes down the right). b = who has the ball. */
const STARTS = {
  through: { P: [46, 42], S: [61, 27], b: 'P' },
  cross: { P: [81, 36], S: [47, 25], b: 'P' },
  cutback: { P: [71, 31], S: [45, 31], b: 'P' },
  long: { P: [63, 39], S: [45, 37], b: 'P' },
  solo: { S: [40, 47], b: 'S' },
  rebound: { P: [63, 27], S: [43, 25], b: 'P' },
  counter: { P: [47, 63], S: [40, 47], b: 'P' },
  onetwo: { S: [43, 37], P: [57, 26], b: 'S' },
};

/**
 * The patterns. Each writes the build-up for c.S (the shooter) and c.P (the passer) and the defenders who deal with
 * them, and returns the shot: { tShot, flight, loft, bend, h0, cue, down (the keeper is already on the ground) }.
 * c.mark(x, y) = the free defender nearest to that spot (or null).
 */
const PATTERN = {
  // A midfielder carries, slides the ball between the centre-backs; the runner takes one touch and finishes.
  through(B, c) {
    const { S, P } = c;
    B.run(P, 350, 1250, 50, 36);
    B.carry(P, 350, 1250);
    const m1 = c.mark(47, 31);
    if (m1) B.run(m1, 500, 1250, 46.2, 31.8);   // closes him from the inside: the lane to the right stays open
    B.run(S, 650, 1250, 62.5, 25.5);
    B.run(S, 1250, 2150, 57, 12.5, { ease: 'in', bend: 2 });
    B.pass(1250, 2150, S, { bend: -1.5 });
    const m2 = c.mark(67, 15);
    if (m2) B.run(m2, 1350, 2300, 62.6, 15.6);    // the outside centre-back turns and chases
    const m3 = c.mark(49, 14);
    if (m3) B.run(m3, 1400, 2250, 50.4, 13.6);      // the inside one is caught on the wrong side of the ball
    B.run('gk', 1300, 2300, 52.5, 3.6);
    B.run(S, 2150, 2550, 55.5, 10.2, { ease: 'lin' });
    B.carry(S, 2150, 2550);
    return { tShot: 2550, flight: 430 };
  },
  // The wide player goes down the flank and hangs a cross up; the scorer attacks it with the head.
  cross(B, c) {
    const { S, P } = c;
    B.run(P, 350, 1700, 91, 13, { bend: 4 });
    B.carry(P, 350, 1700);
    const m1 = c.mark(84, 16);
    if (m1) B.run(m1, 500, 1700, 85.4, 16.2);
    B.run(S, 800, 1700, 49, 18);
    B.run(S, 1700, 2520, 54.5, 8, { ease: 'in' });
    const m2 = c.mark(52, 12);
    if (m2) B.run(m2, 900, 2450, 49.6, 11);
    B.run('gk', 700, 1650, 56, 2.6);
    B.run('gk', 1750, 2480, 52.6, 2.8);
    B.pass(1700, 2520, S, { loft: 1, bend: -4, land: false, cue: 'cross', ease: 'lin' });   // swinging away from the keeper
    return { tShot: 2520, flight: 330, h0: 0.59, cue: 'header' };
  },
  // The runner gets to the byline inside the box and pulls it back for a first-time finish into the open side.
  cutback(B, c) {
    const { S, P } = c;
    B.run(P, 350, 1050, 74, 20);
    B.run(P, 1050, 1800, 75, 6, { bend: 2 });
    B.carry(P, 350, 1800);
    const m1 = c.mark(72, 14);
    if (m1) B.run(m1, 500, 1750, 69.6, 9);
    B.run('gk', 900, 1750, 57, 2.5);
    const m2 = c.mark(58, 10);
    if (m2) B.run(m2, 900, 1800, 61, 6.2);
    B.run(S, 900, 1700, 47, 22);
    B.run(S, 1700, 2300, 52, 13.8);
    B.pass(1800, 2300, S, {});
    return { tShot: 2300, flight: 400 };
  },
  // A square ball to the edge of the area, one touch to set it, and a shot that climbs into the top corner.
  long(B, c) {
    const { S, P } = c;
    B.run(P, 350, 1150, 61, 34);
    B.carry(P, 350, 1150);
    const m1 = c.mark(60, 29);
    if (m1) B.run(m1, 450, 1150, 59.4, 28.4);
    B.run(S, 700, 1700, 47, 32.5);
    B.pass(1150, 1700, S, {});
    B.run(S, 1700, 2200, 49, 30, { ease: 'lin' });
    B.carry(S, 1700, 2200);
    const m2 = c.mark(46, 26);
    if (m2) B.run(m2, 1250, 2200, 44.2, 26.4);
    B.run('gk', 1200, 2150, 50.5, 3.2);
    return { tShot: 2200, flight: 640, loft: 0.5, bend: 3 };
  },
  // The scorer alone: past the first defender on the outside, back inside the second, and a low finish.
  solo(B, c) {
    const { S } = c;
    B.run(S, 300, 1250, 46, 35);
    const m1 = c.mark(47, 30);
    if (m1) B.run(m1, 450, 1200, 47.2, 29.6);
    B.run(S, 1250, 1850, 54.5, 26.5, { bend: 3 });
    if (m1) B.run(m1, 1250, 1750, 45.5, 35.2, { ease: 'out' });   // lunges at where the ball was
    const m2 = c.mark(55, 18);
    if (m2) B.run(m2, 1300, 1900, 55.5, 20.5);
    B.run(S, 1850, 2600, 48.5, 15.5, { bend: -2.5 });
    if (m2) B.run(m2, 1900, 2450, 57, 25.6, { ease: 'out' });
    B.carry(S, 300, 2600);
    B.run('gk', 1700, 2550, 50, 5.2);
    return { tShot: 2600, flight: 400 };
  },
  // The first shot is pushed out by the keeper; the scorer is first to the loose ball.
  rebound(B, c) {
    const { S, P } = c;
    B.run(P, 350, 1150, 61, 20.5);
    B.carry(P, 350, 1150);
    const m1 = c.mark(62, 15);
    if (m1) B.run(m1, 450, 1150, 66, 16.5);
    B.run('gk', 500, 1100, 53.5, 2.8);
    B.cue(1150, 'shot');
    B.run('gk', 1210, 1540, 56.5, 2.6, { ease: 'out', dive: true });
    B.add('ball', 1150, 1550, 56.5, 3.7, { ease: 'lin', shot: true });
    B.cue(1550, 'save');
    B.run(S, 800, 1500, 45, 17);
    B.run(S, 1500, 2100, 46.3, 11.2, { ease: 'in' });
    B.add('ball', 1550, 2100, 46.3 + CARRY.x, 11.2 + CARRY.y, { ease: 'out', loft: 0.3 });
    const m2 = c.mark(48, 13);
    if (m2) B.run(m2, 1200, 2100, 51, 14.4);
    return { tShot: 2100, flight: 300, down: true };
  },
  // The defence is high: one long ball over the top, a sprint, and a dink over the keeper who came out.
  counter(B, c) {
    const { S, P } = c;
    B.run(P, 250, 900, 49, 59);
    B.carry(P, 250, 900);
    B.run(S, 450, 900, 41, 45);
    B.run(S, 900, 2300, 45, 21, { ease: 'lin' });
    B.pass(900, 2300, S, { loft: 1, bend: -2, ease: 'lin' });
    const m1 = c.mark(44, 33);
    if (m1) { B.run(m1, 950, 2300, 49, 26.4); B.run(m1, 2300, 2900, 51, 17.6); }
    const m2 = c.mark(60, 33);
    if (m2) B.run(m2, 1000, 2900, 58, 19);
    B.run('gk', 1500, 2300, 50, 4.5);
    B.run('gk', 2300, 2850, 48.5, 7.2);
    B.run(S, 2300, 2900, 47, 12.2, { ease: 'lin' });
    B.carry(S, 2300, 2900);
    return { tShot: 2900, flight: 520, loft: 0.75 };
  },
  // Give and go: into the target man's feet, a run past the marker, the ball back first time.
  onetwo(B, c) {
    const { S, P } = c;
    B.run(S, 300, 1000, 46, 32.5);
    B.carry(S, 300, 1000);
    const m1 = c.mark(47, 27);
    if (m1) { B.run(m1, 400, 1000, 43, 27.6); B.run(m1, 1050, 1650, 45.6, 25); }   // shown the outside, then left behind
    B.run(P, 500, 1450, 55.5, 24.5);
    B.pass(1000, 1450, P, {});
    B.run(S, 1000, 2100, 50, 14.5, { bend: 2.5 });
    B.carry(P, 1450, 1650);
    B.pass(1650, 2100, S, {});
    const m2 = c.mark(56, 20);
    if (m2) B.run(m2, 1050, 1650, 59.2, 20);
    B.run('gk', 1500, 2400, 51, 3.4);
    B.run(S, 2100, 2450, 50.5, 11.5, { ease: 'lin' });
    B.carry(S, 2100, 2450);
    return { tShot: 2450, flight: 400 };
  },
};

/** Two players are never put closer than this by the script's own choices (a player is 4.7 wide at the shoulders); the patterns' markers close to 4.5. */
const SPACE = 6.2;
/** (x, y) moved off everybody else's spot at time t. */
function clearSpot(B, c, key, x, y, t, minY = 7.5, t2 = t) {
  for (let pass = 0; pass < 6; pass++) {
    let moved = false;
    for (const a of c.all) {
      if (a.key === key) continue;
      for (const when of (t2 === t ? [t] : [t, t2])) {
        const q = B.at(a.key, when);
        const d = Math.hypot(x - q.x, y - q.y);
        if (d >= SPACE) continue;
        const ux = d > 0.01 ? (x - q.x) / d : (pass % 2 ? 1 : -1);
        const uy = d > 0.01 ? (y - q.y) / d : 0;
        x = clamp(q.x + ux * (SPACE + 0.05), 3, 97);
        y = clamp(q.y + uy * (SPACE + 0.05), minY, 72);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return { x, y };
}
/** (x, y) moved away from where the ball is on the ground between t0 and t1 (nobody strolls through a pass). */
function offBall(B, x, y, t0, t1, min = 3.7) {
  for (let t = t0; t <= t1; t += 90) {
    const b = B.at('ball', t);
    if (b.h > 0.2) continue;
    const d = Math.hypot(x - b.x, y - b.y);
    if (d >= min) continue;
    const ux = d > 0.01 ? (x - b.x) / d : 1;
    const uy = d > 0.01 ? (y - b.y) / d : 0;
    x = b.x + ux * min;
    y = b.y + uy * min;
  }
  return { x: clamp(x, 3, 97), y: clamp(y, 7.5, 72) };
}

/** The ways nobody should be standing in when a script starts: its ground passes and the runs of the two who play, as [{ a, b }]. */
function lanesOf(sc, until, keys) {
  const out = sc.steps.filter((s) => s.who === 'ball' && !s.carry && (s.loft || 0) < 0.2 && s.t1 <= until).map((s) => ({ a: { x: s.fx, y: s.fy }, b: { x: s.x, y: s.y } }));
  for (const s of sc.steps) {
    if (keys.includes(s.who) && s.t0 < until) out.push({ a: { x: s.fx, y: s.fy }, b: { x: s.x, y: s.y } });
  }
  return out;
}
/** (x, y) moved off every lane, to the side of `ref` (where he is going) when he stands right on one. */
function offLanes(x, y, lanes, ref, minY = 7.5) {
  for (const l of lanes) {
    const gap = segDist({ x, y }, l.a, l.b);
    if (gap >= 4.2) continue;
    const dx = l.b.x - l.a.x;
    const dy = l.b.y - l.a.y;
    const len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len;
    let ny = dx / len;
    const sideOf = (p) => (p.x - l.a.x) * nx + (p.y - l.a.y) * ny;
    const mine = sideOf({ x, y });
    const want = ref && Math.abs(sideOf(ref)) > 1 ? sideOf(ref) : mine;
    if ((Math.abs(want) > 0.01 ? want : 1) < 0) { nx = -nx; ny = -ny; }
    // onto the wanted side, 4.6 from the lane
    const along = clamp(((x - l.a.x) * dx + (y - l.a.y) * dy) / (len * len), 0, 1);
    x = clamp(l.a.x + dx * along + nx * 4.6, 3, 97);
    y = clamp(l.a.y + dy * along + ny * 4.6, minY, 72);
  }
  return { x, y };
}

/** The team-mates without a part push up a little. */
function supportRuns(B, c, tShot) {
  const s = B.at(c.S, tShot);
  for (const a of c.att) {
    if (c.busy.has(a.key)) continue;
    const t0 = 450 + Math.floor(c.r() * 500);
    const t1 = Math.max(t0 + 600, tShot - 100 - Math.floor(c.r() * 300));
    let x = a.x + (c.r() * 6 - 3);
    let y = Math.max(10, a.y - (4 + c.r() * 7));
    if (Math.hypot(x - s.x, y - s.y) < 7) x += x >= s.x ? 7 : -7;
    ({ x, y } = offBall(B, x, y, t0, tShot));
    ({ x, y } = clearSpot(B, c, a.key, x, Math.max(10, y), t1, 10, tShot));
    B.run(a.key, t0, t1, x, y);
  }
}

/** The defenders without a part shift towards the ball, staying off it and off the two who play. */
function shapeDefence(B, c, tShot) {
  for (const d of c.def) {
    if (c.busy.has(d.key)) continue;
    let t = 450 + Math.floor(c.r() * 200);
    const stop = tShot - 330;   // in place a moment before the shot (finish may still move him out of its line)
    while (t + 450 <= stop) {
      const t1 = Math.min(stop, t + 650);
      const b = B.at('ball', t1);
      const k = Math.hypot(d.x - b.x, d.y - b.y) < 26 ? 0.3 : 0.12;
      let x = d.x + (b.x - d.x) * k;
      let y = Math.max(7.5, d.y + (b.y - d.y) * k);
      ({ x, y } = offBall(B, x, y, t, Math.min(tShot, t1 + 700)));
      ({ x, y } = clearSpot(B, c, d.key, x, y, t1, 7.5, t1 >= stop ? tShot : t1));
      B.run(d.key, t, t1, x, y);
      t = t1;
    }
  }
}

/** The shot and what comes of it (c.kind), the keeper, the reactions and the end of the scene. */
function finish(B, c, shot) {
  const r = c.r;
  const { tShot } = shot;
  const flight = shot.flight || 420;
  const tEnd = tShot + flight;
  const K = B.at('gk', tShot);
  const from = B.at('ball', tShot);
  const ky = clamp(K.y - 0.2, 1.8, 9);
  const postOf = (side) => (side > 0 ? 60 : 40);
  let end;
  let where;
  let kEnd = null;
  let after = 0;
  let side = (from.x >= 50 ? -1 : 1) * (r() < 0.65 ? 1 : -1);   // mostly across the goal
  const bendOf = (sd) => (shot.bend ? shot.bend * -sd : 0);
  const dive0 = Math.max(B.lastT('gk'), tShot + 50);
  /** How near the ball comes to the keeper before it crosses the line (he goes from K to k1 while it flies). */
  const gapOf = (to, k1, bend) => {
    let g = Infinity;
    for (let i = 0; i <= 14; i++) {
      const u = i / 14;
      const b = curveAt(from, to, bend, u);
      if (b.y < -0.4) break;
      const ku = k1 ? EASE.out(clamp((tShot + flight * u - dive0) / Math.max(1, tEnd + 60 - dive0), 0, 1)) : 0;
      g = Math.min(g, Math.hypot(b.x - (K.x + ((k1 ? k1.x : K.x) - K.x) * ku), b.y - (K.y + ((k1 ? k1.y : K.y) - K.y) * ku)));
    }
    return g;
  };

  if (c.kind === 'goal') {
    // both corners, the keeper going the wrong way or the right way but short: the ball must pass him clearly
    const j = r() * 2.6;
    const wrongFirst = r() < 0.4;
    const prefer = K.x > 50.8 ? -1 : K.x < 49.2 ? 1 : (from.x >= 50 ? -1 : 1);
    const opts = [];
    for (const sd of [prefer, -prefer]) {
      const to = { x: 50 + sd * (5.6 + j), y: -3.2 };
      const modes = shot.down ? ['down'] : wrongFirst ? ['wrong', 'short'] : ['short', 'wrong'];
      for (const mode of modes) {
        let k1 = null;
        if (mode === 'wrong') k1 = { x: clamp(K.x - sd * (4.2 + j * 0.6), 41.5, 58.5), y: ky };
        if (mode === 'short') {
          k1 = { x: K.x + (to.x - K.x) * 0.55, y: ky };
          if (Math.abs(k1.x - to.x) < 3.4) k1.x = to.x - sd * 3.4;
        }
        opts.push({ sd, to, k1, gap: gapOf(to, k1, bendOf(sd)) });
      }
    }
    const pick = opts.find((o) => o.gap >= 3.6) || opts.slice().sort((a, b2) => b2.gap - a.gap)[0];
    side = pick.sd;
    end = pick.to;
    kEnd = pick.k1;
    where = 'goal';
    after = 1500;
  } else if (c.kind === 'save') {
    const aim = clamp(K.x + side * (3 + r() * 3), 42.5, 57.5);
    kEnd = { x: aim, y: ky };
    end = { x: aim, y: ky + 1.15 };
    where = 'keeper';
    after = 520 + 750;
  } else {
    if (Math.abs(postOf(side) - K.x) < 6.5) side = -side;       // the keeper is at that post: the shot goes to the other
    const far = Math.abs(postOf(side) - K.x);
    kEnd = { x: clamp(postOf(side) - side * Math.max(4.2, far * 0.45), 41.5, 58.5), y: ky };   // at full stretch, and short
    if (c.kind === 'post') {
      end = { x: postOf(side) - side * 0.15, y: 0.35 };
      where = 'post';
      after = 600 + 700;
    } else {
      end = { x: postOf(side) + side * (2.4 + r() * 2.4), y: -6.4 };
      where = 'wide';
      after = 900;
    }
  }

  // nobody stands in the line of the shot: whoever is on it steps (or throws himself) out of the way
  const line = [];
  for (let i = 0; i <= 32; i++) line.push(curveAt(from, end, bendOf(side), i / 32));
  for (const d of c.all) {
    if (d.key === 'gk' || d.key === c.S) continue;
    const t0 = Math.max(B.lastT(d.key), tShot - 320);
    const p = B.at(d.key, t0);
    let at = 0;
    let gap = Infinity;
    line.forEach((q, i) => { const dist = Math.hypot(p.x - q.x, p.y - q.y); if (dist < gap) { gap = dist; at = i; } });
    if (gap >= 3.9) continue;
    // straight out, across the ball's way (not along it)
    const near = line[at];
    const q0 = line[Math.max(0, at - 1)];
    const q1 = line[Math.min(line.length - 1, at + 1)];
    const len = Math.hypot(q1.x - q0.x, q1.y - q0.y) || 1;
    let ux = -(q1.y - q0.y) / len;
    let uy = (q1.x - q0.x) / len;
    if ((p.x - near.x) * ux + (p.y - near.y) * uy < 0) { ux = -ux; uy = -uy; }
    const to = { x: clamp(near.x + ux * 4.2, 2, 98), y: clamp(near.y + uy * 4.2, d.team === 'def' ? 7.5 : 9, 73) };
    if (t0 <= tShot - 250) B.run(d.key, t0, t0 + 250, to.x, to.y, { ease: 'out' });
    else if (d.key !== c.P) {
      // his last move ends at the shot: it ends beside the line instead of on it
      const last = B.sc.steps.filter((st) => st.who === d.key).pop();
      if (last) { last.x = r2(to.x); last.y = r2(to.y); }
    }
  }

  B.cue(tShot, shot.cue || 'shot');
  B.add('ball', tShot, tEnd, end.x, end.y, { ease: 'lin', loft: shot.loft, bend: bendOf(side), h0: shot.h0, shot: true });
  if (kEnd) B.run('gk', dive0, c.kind === 'save' ? Math.max(dive0 + 60, tEnd - 10) : tEnd + 60, kEnd.x, kEnd.y, { ease: 'out', dive: true });
  B.cue(tEnd, c.kind);

  if (c.kind === 'goal') {
    // the scorer wheels away, the others go after him
    const cel = { x: from.x >= 50 ? 73 : 27, y: 22 };
    const tS = Math.max(B.lastT(c.S), tEnd + 150);
    B.run(c.S, tS, tS + 1250, cel.x, cel.y, { bend: from.x >= 50 ? -3 : 3 });
    for (const a of c.att) {
      if (a.key === c.S) continue;
      const t0 = Math.max(B.lastT(a.key), tEnd + 250 + Math.floor(r() * 150));
      const p = B.at(a.key, t0);
      const to = clearSpot(B, c, a.key, p.x + (cel.x - p.x) * 0.35, p.y + (cel.y - p.y) * 0.35, t0 + 1050, 9, tEnd + 1500);
      B.run(a.key, t0, t0 + 1050, to.x, to.y);
    }
  } else if (c.kind === 'save') {
    // pushed round the post
    B.add('ball', tEnd, tEnd + 520, side > 0 ? 66 + r() * 5 : 34 - r() * 5, -4.6 - r(), { ease: 'out', loft: 0.35 });
  } else if (c.kind === 'post') {
    B.add('ball', tEnd, tEnd + 600, postOf(side) + side * (3 + r() * 5), 8 + r() * 5, { ease: 'out', loft: 0.25 });
  } else {
    B.add('ball', tEnd, tEnd + 260, end.x + side * 1.2, end.y - 1.6, { ease: 'out' });   // on, behind the goal
  }
  // a goal scene is never over in a blink: at least 4.3 s of script (the 리바운드 and the 컷백 are quick moves)
  return { end: { x: r2(end.x), y: r2(end.y), where }, ms: c.kind === 'goal' ? Math.max(tEnd + after, 4300) : tEnd + after, slow: { t0: tShot - 60, t1: tEnd, rate: shot.cue === 'header' ? 0.6 : 0.5 } };
}

const who3 = (p) => ({ id: String(p.id ?? ''), name: String(p.name ?? ''), pos: p.pos });

/** One scene. c = { kind, minute, side, att (team), def (team), shooter, r (its own random stream), avoid (types to vary from), goal } */
function makeScene(c0) {
  const r = c0.r;
  const attPlayers = c0.att.players.filter((p) => p.pos !== 'GK' || p === c0.shooter);
  let keeper = c0.def.players.find((p) => p.pos === 'GK') || null;
  if (!keeper) keeper = c0.def.players[c0.def.players.length - 1] || { id: 'gk', name: '', pos: 'GK' };
  const defPlayers = c0.def.players.filter((p) => p !== keeper);

  const mates = attPlayers.filter((p) => p !== c0.shooter && p.pos !== 'GK');
  let passer = mates.length ? pickW(r, mates, (p) => PASSER_W[p.pos] || 1) : null;
  const w = TYPE_W[c0.shooter.pos] || TYPE_W.DF;
  const types = SCENE_TYPES.filter((t) => (passer || t === 'solo') && (c0.kind === 'goal' || t !== 'rebound'));
  const type = pickW(r, types, (t) => (w[t] || 0.5) * (c0.avoid && c0.avoid.includes(t) ? 0.25 : 1));
  if (type === 'solo') passer = null;
  const mirror = r() < 0.5;
  const st = STARTS[type];
  const high = type === 'counter';

  // everybody on their row; then the two with a part take the pattern's spots and the others make room
  const actors = [];
  const rows = (players, table, team) => {
    for (const pos of ['FW', 'MF', 'DF', 'GK']) {
      const row = players.filter((p) => p.pos === pos || (pos === 'DF' && !['FW', 'MF', 'GK'].includes(p.pos)));
      row.forEach((p, i) => {
        const key = `${team === 'att' ? 'a' : 'd'}${actors.filter((a) => a.team === team).length}`;
        actors.push({ key, team, role: '', ...who3(p), x: rowX(row.length, i) + (r() * 3 - 1.5), y: (table[pos] ?? table.DF) + (r() * 3 - 1.5), src: p });
      });
    }
  };
  rows(attPlayers, high ? ATT_Y_DEEP : ATT_Y, 'att');
  rows(defPlayers, high ? DEF_Y_HIGH : DEF_Y, 'def');
  actors.push({ key: 'gk', team: 'def', role: 'keeper', ...who3(keeper), pos: 'GK', x: 50, y: 2.6, src: keeper });

  const aS = actors.find((a) => a.team === 'att' && a.src === c0.shooter);
  const aP = passer ? actors.find((a) => a.team === 'att' && a.src === passer) : null;
  aS.role = 'shooter';
  [aS.x, aS.y] = st.S;
  if (aP) { aP.role = 'passer'; [aP.x, aP.y] = st.P; }
  // room at the start: nobody without a part stands on somebody else
  for (let pass = 0; pass < 10; pass++) {
    let moved = false;
    for (const a of actors) {
      if (a.role) continue;
      for (const q of actors) {
        if (q === a) continue;
        const d = Math.hypot(a.x - q.x, a.y - q.y);
        if (d >= 7) continue;
        const ux = d > 0.01 ? (a.x - q.x) / d : (pass % 2 ? 1 : -1);
        const uy = d > 0.01 ? (a.y - q.y) / d : 0;
        a.x = clamp(q.x + ux * 7.1, 4, 96);
        a.y = clamp(q.y + uy * 7.1, a.team === 'def' ? 8 : 10, 72);
        moved = true;
      }
    }
    if (!moved) break;
  }
  for (const a of actors) { a.x = r2(clamp(a.x, 3, 97)); a.y = r2(clamp(a.y, 2, 72)); delete a.src; }

  const holder = st.b === 'P' && aP ? aP : aS;
  /** Writes the pattern's own part on `list` (the actors), knowing the `lanes` its passes will take. */
  const script = (list, lanes) => {
    const B = makeBuilder(list, { x: r2(holder.x + CARRY.x), y: r2(holder.y + CARRY.y) });
    const busy = new Set([aS.key, 'gk']);
    if (aP) busy.add(aP.key);
    const ctx = {
      r, kind: c0.kind, S: aS.key, P: aP ? aP.key : null, busy,
      all: list, att: list.filter((a) => a.team === 'att'), def: list.filter((a) => a.team === 'def' && a.key !== 'gk'),
      /** The free defender nearest to (x, y): he now has a part of his own, and starts within a short run of that spot, off the passes. */
      mark(x, y) {
        let best = null;
        let bd = Infinity;
        for (const d of ctx.def) {
          if (busy.has(d.key)) continue;
          const dist = Math.hypot(d.x - x, d.y - y);
          if (dist < bd) { bd = dist; best = d; }
        }
        if (!best) return null;
        busy.add(best.key);
        let p = { x: best.x, y: best.y };
        if (bd > 10) p = clearSpot(B, ctx, best.key, x + ((best.x - x) / bd) * 10, y + ((best.y - y) / bd) * 10, 0);
        const q = offLanes(p.x, p.y, lanes, { x, y });
        if (q.x !== p.x || q.y !== p.y) p = clearSpot(B, ctx, best.key, q.x, q.y, 0);
        if (p.x !== best.x || p.y !== best.y) B.place(best.key, p.x, p.y);
        return best.key;
      },
    };
    // nobody without a part starts in the way of a pass (or, moved out of it, on top of somebody else)
    for (const a of list) {
      if (a.role) continue;
      const minY = a.team === 'def' ? 7.5 : 10;
      const q = offLanes(a.x, a.y, lanes, null, minY);
      if (q.x === a.x && q.y === a.y) continue;
      const p = clearSpot(B, ctx, a.key, q.x, q.y, 0, minY);
      B.place(a.key, p.x, p.y);
    }
    return { B, ctx, shot: PATTERN[type](B, ctx) };
  };
  // once to learn where the passes go, then for real with everybody clear of them
  const dry = script(actors.map((a) => ({ ...a })), []);
  const { B, ctx, shot } = script(actors, lanesOf(dry.B.sc, dry.shot.tShot, [aS.key, aP ? aP.key : '']));
  supportRuns(B, ctx, shot.tShot);
  shapeDefence(B, ctx, shot.tShot);
  const fin = finish(B, ctx, shot);

  const sc = B.sc;
  // carried stretches: write down where they start and end (the reader works them out; this is for whoever reads the data)
  for (const s of sc.steps) {
    if (!s.carry) continue;
    const a = B.at('ball', s.t0 + 0.001);
    const b = B.at('ball', s.t1);
    s.fx = r2(a.x); s.fy = r2(a.y); s.x = r2(b.x); s.y = r2(b.y);
  }
  if (mirror) {
    for (const a of sc.actors) a.x = r2(100 - a.x);
    sc.ball.x = r2(100 - sc.ball.x);
    for (const s of sc.steps) {
      s.x = r2(100 - s.x);
      s.fx = r2(100 - s.fx);
      if (s.bend) s.bend = -s.bend;
      if (typeof s.ox === 'number') s.ox = -s.ox;
    }
    fin.end.x = r2(100 - fin.end.x);
  }
  sc.steps.sort((a, b) => a.t0 - b.t0 || a.t1 - b.t1);
  sc.cues.sort((a, b) => a.t - b.t);
  return {
    kind: c0.kind, minute: c0.minute, side: c0.side, type, typeName: TYPE_NAME[type], goal: c0.goal ?? null,
    shooter: who3(c0.shooter), passer: passer ? who3(passer) : null, keeper: who3(keeper), assist: !!passer && type !== 'rebound', mirror,
    actors: sc.actors, ball: sc.ball, steps: sc.steps, cues: sc.cues, slow: fin.slow, end: fin.end,
    keys: { shooter: aS.key, passer: aP ? aP.key : null, keeper: 'gk' }, ms: fin.ms,
  };
}

const POS_OK = ['GK', 'DF', 'MF', 'FW'];
function teamOf(raw) {
  const players = (isObj(raw) && Array.isArray(raw.players) ? raw.players : []).filter(isObj).map((p, i) => ({
    id: String(p.id ?? `p${i}`), name: typeof p.name === 'string' ? p.name : '', pos: POS_OK.includes(p.pos) ? p.pos : 'MF', ovr: Number.isFinite(Number(p.ovr)) ? Number(p.ovr) : 70,
  }));
  return { name: isObj(raw) && typeof raw.name === 'string' ? raw.name : '', players };
}
const meanOvr = (t) => (t.players.length ? t.players.reduce((s, p) => s + p.ovr, 0) / t.players.length : 70);

/**
 * The scenes of a match, in the order they happen:
 *   scorers = match.scorers ([{ team: 'DT' | 'OP', id, name, minute }]; 'DT' is the home team),
 *   home / away = { name, players: [{ id, name, pos, ovr }] }, seed = any number (the match's seed),
 *   extras = how many chances that are not goals to add at minutes without a goal (at most 1 with four or five goals,
 *   none with six or more, so a long match does not drag).
 * One 'goal' scene per scorer (scene.goal = its index in `scorers`), each from its own random stream, so the same
 * match always shows the same scenes and the extras never change them. Never throws: a match it cannot read gives [].
 */
export function buildScenes({ scorers = [], home = null, away = null, seed = 0, extras = 2 } = {}) {
  try {
    const teams = { home: teamOf(home), away: teamOf(away) };
    if (!teams.home.players.length || !teams.away.players.length) return [];
    const base = (Number(seed) >>> 0) ^ 0x5bd1e995;
    const out = [];
    const used = [];
    const list = Array.isArray(scorers) ? scorers : [];
    list.forEach((g, i) => {
      if (!isObj(g)) return;
      const side = g.team === 'DT' ? 'home' : 'away';
      const att = teams[side];
      const def = teams[side === 'home' ? 'away' : 'home'];
      let shooter = att.players.find((p) => p.id === String(g.id)) || att.players.find((p) => p.name && p.name === g.name) || null;
      if (!shooter) { shooter = { id: String(g.id ?? `g${i}`), name: typeof g.name === 'string' ? g.name : '', pos: 'FW', ovr: 70 }; att.players.push(shooter); }
      const minute = Math.max(1, Math.trunc(Number(g.minute)) || 1);
      const sc = makeScene({ kind: 'goal', minute, side, att, def, shooter, goal: i, avoid: used.slice(-3), r: mulberry32((base + Math.imul(i + 1, 0x9e3779b1)) >>> 0) });
      used.push(sc.type);
      out.push(sc);
    });
    const goals = out.length;
    const want = Math.max(0, Math.min(Math.trunc(Number(extras)) || 0, goals >= 6 ? 0 : goals >= 4 ? 1 : 8));
    if (want > 0) {
      const r = mulberry32((base ^ 0x7f4a7c15) >>> 0);
      const taken = new Set(out.map((s) => s.minute));
      const last = Math.max(30, ...out.map((s) => s.minute));
      const free = [];
      for (let m = 1; m <= last; m++) if (!taken.has(m)) free.push(m);
      const pHome = clamp(0.5 + (meanOvr(teams.home) - meanOvr(teams.away)) * 0.03, 0.25, 0.75);
      for (let k = 0; k < want && free.length; k++) {
        const minute = free.splice(Math.floor(r() * free.length), 1)[0];
        const side = r() < pHome ? 'home' : 'away';
        const att = teams[side];
        const def = teams[side === 'home' ? 'away' : 'home'];
        const field = att.players.filter((p) => p.pos !== 'GK');
        if (!field.length) continue;
        const shooter = pickW(r, field, (p) => ({ FW: 6, MF: 3, DF: 1 }[p.pos] || 1));
        const kind = pickW(r, ['save', 'post', 'wide'], (x) => ({ save: 5, post: 2, wide: 3 }[x]));
        out.push(makeScene({ kind, minute, side, att, def, shooter, goal: null, avoid: used.slice(-2), r: mulberry32((base + Math.imul(k + 101, 0x85ebca6b)) >>> 0) }));
      }
    }
    // by minute; goals of one minute stay in the scorers' order
    return out.map((s, i) => ({ s, i })).sort((a, b) => a.s.minute - b.s.minute || a.i - b.i).map((x) => x.s);
  } catch (err) {
    try { console.error('[highlight] buildScenes', err); } catch (e) { /* no console */ }
    return [];
  }
}

// ---------------------------------------------------------------------------
// The player
// ---------------------------------------------------------------------------

const GRASS = '#27853f';
const HOME_KIT = '#ffffff';
const AWAY_KIT = '#ff5a36';

function rgbOf(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex ?? '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((ch) => ch + ch).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function lumOf(rgb) {
  const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** The away kit: the team's own colour when it stands out from the grass and from the white home kit, else a strong default. */
export function kitColor(color) {
  const rgb = rgbOf(color);
  if (!rgb) return AWAY_KIT;
  const lum = lumOf(rgb);
  if (lum > 0.8) return AWAY_KIT;                                  // too close to the white kit
  if (contrast(lum, lumOf(rgbOf(GRASS))) < 1.9) return AWAY_KIT;   // lost on the grass
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
/** Dark or light trim for a kit colour. */
export const trimOf = (color) => (lumOf(rgbOf(color) || [0, 0, 0]) > 0.45 ? '#121212' : '#ffffff');

let MOUNTS = 0;

function pitchSVG(uid) {
  const V = PITCH.view;
  const stripes = [];
  for (let i = 0; i < 9; i++) stripes.push(`<rect x="0" y="${i * 8.4}" width="100" height="8.4" fill="${i % 2 ? '#2b8e45' : '#25803d'}"/>`);
  const net = [];
  for (let x = 42; x < 60; x += 2) net.push(`<line x1="${x}" y1="0" x2="${x}" y2="-5"/>`);
  for (let y = -1; y > -5; y -= 1) net.push(`<line x1="40" y1="${y}" x2="60" y2="${y}"/>`);
  return `<svg class="hl-pitch" xmlns="http://www.w3.org/2000/svg" viewBox="${V.x} ${V.y} ${V.w} ${V.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="${uid}-vig" cx="50%" cy="38%" r="75%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".42"/></radialGradient>
      <linearGradient id="${uid}-sun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".07"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <clipPath id="${uid}-clip"><rect x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" rx="3"/></clipPath>
    </defs>
    <g clip-path="url(#${uid}-clip)">
      <rect x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" fill="#1b6a31"/>
      <g class="hl-grass">${stripes.join('')}</g>
      <rect x="0" y="0" width="100" height="75.6" fill="url(#${uid}-sun)"/>
      <g class="hl-lines" fill="none" stroke="#f4fff6" stroke-opacity=".88" stroke-width=".5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M0 76V0H100V76"/>
        <path d="M22 0V18H78V0"/>
        <path d="M34 0V7H66V0"/>
        <path d="M43.03 18A9.2 9.2 0 0 0 56.97 18"/>
        <path d="M0 2.6A2.6 2.6 0 0 0 2.6 0M97.4 0A2.6 2.6 0 0 0 100 2.6"/>
        <path d="M0 66H100"/>
        <circle cx="50" cy="66" r="9.2"/>
      </g>
      <circle cx="50" cy="12" r=".7" fill="#f4fff6" fill-opacity=".9"/>
      <circle cx="50" cy="66" r=".7" fill="#f4fff6" fill-opacity=".9"/>
      <g class="hl-goal">
        <path class="hl-net-bg" d="M40 0V-5H60V0Z" fill="#0b1f12" fill-opacity=".55"/>
        <g class="hl-net-mesh" stroke="#fff" stroke-opacity=".34" stroke-width=".16">${net.join('')}</g>
        <path class="hl-net" d="M40 0V-5Q50 -5 60 -5V0" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width=".42" stroke-linejoin="round"/>
        <path d="M40 0H60" stroke="#fff" stroke-width=".9" stroke-linecap="round"/>
        <circle cx="40" cy="0" r=".85" fill="#fff"/><circle cx="60" cy="0" r=".85" fill="#fff"/>
      </g>
      <g class="hl-players"></g>
      <line class="hl-trail" x1="0" y1="0" x2="0" y2="0" stroke="#fff" stroke-width="1.1" stroke-linecap="round" opacity="0"/>
      <ellipse class="hl-ball-sh" cx="0" cy="0" rx="1.4" ry=".9" fill="#000" opacity=".4"/>
      <g class="hl-ball"><g class="hl-ball-in"><circle r="1.4" fill="#fff" stroke="#121212" stroke-width=".3"/><path d="M0 -.74L.7 -.23L.43 .6H-.43L-.7 -.23Z" fill="#121212"/><path d="M0 -.74V-1.4M.7 -.23L1.33 -.43M.43 .6L.82 1.13M-.43 .6L-.82 1.13M-.7 -.23L-1.33 -.43" stroke="#121212" stroke-width=".2"/></g></g>
      <rect class="hl-vig" x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" fill="url(#${uid}-vig)" pointer-events="none"/>
      <rect class="hl-flash" x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" fill="#fff" opacity="0" pointer-events="none"/>
    </g>
  </svg>`;
}

/**
 * One player from above: a shadow, then a body that turns the way he runs (drawn facing up): two boots that swing,
 * the shoulders in the kit's colour with a hand at each side, and the head, whose face shows at the front.
 * The goalkeeper wears black with his team's trim and big white gloves held forward.
 */
/** A diving keeper's gloves: this far in towards each other and this far ahead of him (in the drawing's units). */
export const GK_REACH_X = 1.15;
export const GK_REACH_Y = 1.25;
export function playerSVG(a, kit, trim) {
  const gk = a.key === 'gk';
  const SKIN = '#e9bd95';
  const hands = gk
    ? `<circle class="hl-p-h1" cx="-2.2" cy="-1.15" r=".85" fill="#fff" stroke="#121212" stroke-width=".2"/><circle class="hl-p-h2" cx="2.2" cy="-1.15" r=".85" fill="#fff" stroke="#121212" stroke-width=".2"/>`
    : `<circle class="hl-p-h1" cx="-2.3" cy="0" r=".6" fill="${SKIN}" stroke="#121212" stroke-width=".14"/><circle class="hl-p-h2" cx="2.3" cy="0" r=".6" fill="${SKIN}" stroke="#121212" stroke-width=".14"/>`;
  const torso = gk
    ? `<ellipse class="hl-p-kit" rx="2.3" ry="1.45" fill="#141416" stroke="${kit}" stroke-width=".62"/>`
    : `<ellipse class="hl-p-kit" rx="2.3" ry="1.45" fill="${kit}" stroke="${trim}" stroke-width=".42"/><path d="M-1.15 -1.22V1.22M1.15 -1.22V1.22" stroke="${trim}" stroke-opacity=".25" stroke-width=".38"/>`;
  return `<g class="hl-p hl-${a.team}${gk ? ' hl-gk' : ''}${a.role ? ` is-${a.role}` : ''}" data-key="${esc(a.key)}">
    <ellipse class="hl-p-sh" cx=".55" cy="1" rx="2.6" ry="1.9" fill="#000" opacity=".3"/>
    ${a.role === 'shooter' || a.role === 'passer' ? `<circle class="hl-p-ring" r="3.7" fill="none" stroke="${a.role === 'shooter' ? '#ffd23f' : '#ffffff'}" stroke-opacity=".95" stroke-width=".36" stroke-dasharray="1.5 1.05"/>` : ''}
    <g class="hl-p-body">
      <ellipse class="hl-p-f1" cx="-.85" cy="0" rx=".55" ry=".85" fill="#121212"/><ellipse class="hl-p-f2" cx=".85" cy="0" rx=".55" ry=".85" fill="#121212"/>
      ${gk ? torso + hands : hands + torso}
      <circle cx="0" cy="-.3" r="1.02" fill="${SKIN}" stroke="#121212" stroke-width=".14"/>
      <path class="hl-p-head" d="M-.98 -.12A.98 .98 0 0 0 .98 -.12A1.5 1.1 0 0 0 -.98 -.12Z" fill="#2a1b12"/>
    </g>
  </g>`;
}

const noop = () => {};

/**
 * Draws the pitch into `box` and returns its player:
 *   play(scene, { speed })  -> Promise<void>: runs the scene; resolves when it is over, at once after skip() / destroy(),
 *                              and never rejects. A scene that is still running is ended first.
 *   skip()                  ends the running scene now (its last frame and caption stay).
 *   destroy()               ends everything (timers, frames) and removes the pitch.
 *   el                      the root element (.hl).
 * o = { home: { name, short, color }, away: { name, short, color }, reducedMotion, onCue(type, scene) }.
 * onCue is called for 'pass' | 'cross' | 'shot' | 'header' | 'goal' | 'save' | 'post' | 'wide' as they happen (for sounds).
 * With reduced motion (or where the page is not drawn at all) nothing moves: the last frame and the caption show for a
 * moment and the promise resolves.
 */
export function mountHighlight(box, o = {}) {
  const doc = box && box.ownerDocument;
  if (!doc || typeof box.appendChild !== 'function') return { play: () => Promise.resolve(), skip: noop, destroy: noop, el: null };
  const win = doc.defaultView || globalThis;
  const uid = `hl${++MOUNTS}`;
  const names = {
    home: (o.home && (o.home.short || o.home.name)) || '드림팀',
    away: (o.away && (o.away.short || o.away.name)) || '상대',
  };
  const kits = { home: HOME_KIT, away: kitColor(o.away && o.away.color) };
  const reduced = !!o.reducedMotion;
  const onCue = typeof o.onCue === 'function' ? o.onCue : null;
  const V = PITCH.view;

  const el = doc.createElement('div');
  el.className = 'hl';
  el.innerHTML = `<div class="hl-stage">${pitchSVG(uid)}
      <div class="hl-tags" aria-hidden="true"><span class="hl-tag is-shooter" hidden></span><span class="hl-tag is-passer" hidden></span><span class="hl-tag is-keeper" hidden></span></div>
      <p class="hl-banner" aria-hidden="true" hidden></p>
    </div>
    <p class="hl-cap" role="status" aria-live="polite"><span class="hl-cap-min num"></span> <b class="hl-cap-what"></b> <span class="hl-cap-who"></span></p>`;
  try { el.style.setProperty('--hl-away', kits.away); } catch (err) { /* the default colour */ }
  box.appendChild(el);
  const $ = (sel) => el.querySelector(sel);
  const refs = {
    stage: $('.hl-stage'), svg: $('.hl-pitch'), players: $('.hl-players'), ball: $('.hl-ball'), ballIn: $('.hl-ball-in'), ballSh: $('.hl-ball-sh'), trail: $('.hl-trail'),
    net: $('.hl-net'), flash: $('.hl-flash'), banner: $('.hl-banner'),
    tag: { shooter: $('.hl-tag.is-shooter'), passer: $('.hl-tag.is-passer'), keeper: $('.hl-tag.is-keeper') },
    min: $('.hl-cap-min'), what: $('.hl-cap-what'), who: $('.hl-cap-who'),
  };

  let cur = null;       // the running scene: { scene, resolve, t, last, fired, nodes, speed, goalAt, ... }
  let raf = 0;
  let dog = 0;          // a timer that ends a scene whose frames never come (a hidden tab)
  let hold = 0;         // the timer of a still scene
  let dead = false;

  const set = (node, name, value) => { if (node) node.setAttribute(name, value); };
  const caf = () => {
    if (raf) { try { (win.cancelAnimationFrame || noop).call(win, raf); } catch (err) { /* ignore */ } raf = 0; }
    if (dog) { clearTimeout(dog); dog = 0; }
    if (hold) { clearTimeout(hold); hold = 0; }
  };

  function caption(scene, done) {
    const att = names[scene.side];
    refs.min.textContent = `${scene.minute}'`;
    if (!done) {
      refs.what.textContent = `${att}의 공격`;
      refs.who.textContent = scene.typeName || '';
      el.dataset.state = 'play';
      return;
    }
    refs.what.textContent = KIND_WORD[scene.kind] || '';
    let who = scene.shooter.name || att;
    if (scene.kind === 'goal' && scene.assist && scene.passer && scene.passer.name) who += ` · 도움 ${scene.passer.name}`;
    if (scene.kind === 'save' && scene.keeper.name) who = `${scene.keeper.name}의 선방 · 슛 ${scene.shooter.name || att}`;
    refs.who.textContent = who;
    el.dataset.state = scene.kind;
  }

  function banner(scene) {
    refs.banner.textContent = KIND_WORD[scene.kind] || '';
    refs.banner.hidden = false;
    el.classList.remove('is-goal', 'is-save', 'is-post', 'is-wide');
    void el.offsetWidth;   // restart the CSS animation
    el.classList.add(`is-${scene.kind}`);
  }

  function setup(scene) {
    const attKit = kits[scene.side];
    const defKit = kits[scene.side === 'home' ? 'away' : 'home'];
    const order = scene.actors.slice().sort((a, b) => (a.team === b.team ? 0 : a.team === 'def' ? -1 : 1));
    refs.players.innerHTML = order.map((a) => { const kit = a.team === 'att' ? attKit : defKit; return playerSVG(a, kit, trimOf(kit)); }).join('');
    const nodes = {};
    for (const a of scene.actors) {
      const g = refs.players.querySelector(`[data-key="${a.key}"]`);
      nodes[a.key] = { g, body: g && g.querySelector('.hl-p-body'), f1: g && g.querySelector('.hl-p-f1'), f2: g && g.querySelector('.hl-p-f2'), h1: g && g.querySelector('.hl-p-h1'), h2: g && g.querySelector('.hl-p-h2'), ang: 0, phase: (a.x * 7 + a.y * 13) % 6.28, px: a.x, py: a.y, a };
    }
    const tagText = { shooter: scene.shooter.name, passer: scene.passer ? scene.passer.name : '', keeper: scene.keeper.name };
    for (const k of ['shooter', 'passer', 'keeper']) {
      refs.tag[k].textContent = tagText[k] || '';
      refs.tag[k].hidden = !tagText[k] || !scene.keys[k];
      refs.tag[k].dataset.side = k === 'keeper' ? (scene.side === 'home' ? 'away' : 'home') : scene.side;
    }
    refs.banner.hidden = true;
    el.classList.remove('is-goal', 'is-save', 'is-post', 'is-wide');
    el.dataset.side = scene.side;
    el.dataset.kind = scene.kind;
    set(refs.net, 'd', 'M40 0V-5Q50 -5 60 -5V0');
    set(refs.flash, 'opacity', '0');
    set(refs.trail, 'opacity', '0');
    caption(scene, false);
    return nodes;
  }

  // The camera: the whole half until the shot, then it closes in on the goal (ZOOM of the view, the goal line kept
  // in the picture), stays for the end of the move and opens again. `cam` is what the SVG shows right now.
  const ZOOM = 0.8;
  let cam = { x: V.x, y: V.y, w: V.w, h: V.h };
  function camAt(scene, t, still) {
    if (still) return { x: V.x, y: V.y, w: V.w, h: V.h };
    const shot = scene.cues.find((c) => c.type === 'shot' || c.type === 'header');
    const last = scene.cues[scene.cues.length - 1];
    if (!shot || !last) return { x: V.x, y: V.y, w: V.w, h: V.h };
    // (the 리바운드 closes in for its second shot: `shot` is the first one, so take the last)
    const sh = scene.cues.filter((c) => c.type === 'shot' || c.type === 'header').pop();
    const t0 = sh.t - 520;
    const out0 = last.t + (scene.kind === 'goal' ? 750 : 500);
    const out1 = Math.min(scene.ms - 60, out0 + 650);
    let k = 0;
    if (t > t0 && t < out0) k = EASE.io(clamp((t - t0) / 520, 0, 1));
    else if (t >= out0) k = 1 - EASE.io(clamp((t - out0) / Math.max(1, out1 - out0), 0, 1));
    if (k <= 0) return { x: V.x, y: V.y, w: V.w, h: V.h };
    const z = 1 - (1 - ZOOM) * k;
    const w = V.w * z;
    const h = V.h * z;
    const s0 = evalWho(indexOf(scene), scene.keys.shooter, sh.t) || { x: 50, y: 14 };
    const fx = clamp((s0.x + scene.end.x) / 2, 38, 62);
    return { x: clamp(fx - w / 2, V.x, V.x + V.w - w), y: V.y, w, h };
  }
  const pctX = (x) => `${(((x - cam.x) / cam.w) * 100).toFixed(2)}%`;
  const pctY = (y) => `${(((y - cam.y) / cam.h) * 100).toFixed(2)}%`;

  /** Draws scene time t. still = no idle sway, no feet. */
  function render(st, t, still) {
    const { scene, nodes } = st;
    const now = sceneAt(scene, t);
    const b = now.ball;
    cam = camAt(scene, t, still);
    try { el.style.setProperty('--hl-zoom', (V.w / cam.w).toFixed(3)); } catch (err) { /* the tags keep their usual distance */ }
    set(refs.svg, 'viewBox', `${cam.x.toFixed(2)} ${cam.y.toFixed(2)} ${cam.w.toFixed(2)} ${cam.h.toFixed(2)}`);
    const header = scene.cues.find((c) => c.type === 'header');
    for (const a of scene.actors) {
      const n = nodes[a.key];
      const p = now.actors[a.key];
      if (!n || !n.g || !p) continue;
      let x = p.x;
      let y = p.y;
      const moving = !!p.step;
      let want = n.ang;
      if (moving) {
        const q = evalWho(indexOf(scene), a.key, Math.max(0, t - 60));
        const vx = p.x - q.x;
        const vy = p.y - q.y;
        if (Math.hypot(vx, vy) > 0.01) want = (Math.atan2(vx, -vy) * 180) / Math.PI;
      } else {
        want = (Math.atan2(b.x - p.x, -(b.y - p.y)) * 180) / Math.PI;   // watches the ball
        if (!still) { x += Math.sin(t / 620 + n.phase) * 0.16; y += Math.cos(t / 740 + n.phase) * 0.13; }
      }
      let sx = 1;
      let sy = 1;
      let reach = 0;   // the keeper's gloves: 0 at his sides, 1 stretched out ahead of him
      const dive = a.key === 'gk' ? scene.steps.find((s) => s.who === 'gk' && s.dive && t >= s.t0) : null;
      if (dive) {
        // he reaches along the dive with both gloves and stays down. His body keeps its shape: it was drawn 1.6
        // times as long at first, which read as the keeper growing (the user's "왜 이렇게 골키퍼가 길어져", 2026-12-21)
        const u = EASE.out(clamp((t - dive.t0) / Math.max(1, dive.t1 - dive.t0), 0, 1));
        reach = u;
        if (Math.hypot(dive.x - dive.fx, dive.y - dive.fy) > 0.05) want = (Math.atan2(dive.x - dive.fx, -(dive.y - dive.fy)) * 180) / Math.PI;
      }
      const d = ((want - n.ang + 540) % 360) - 180;
      n.ang += still ? d : d * (1 - Math.exp(-(st.dt || 16) / (dive ? 26 : 50)));   // turns over a few frames, at any frame rate
      if (header && a.key === scene.keys.shooter) {
        const u = (t - header.t + 160) / 320;
        if (u > 0 && u < 1) { const k = 1 + 0.28 * Math.sin(Math.PI * u); sx *= k; sy *= k; }
      }
      set(n.g, 'transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      set(n.body, 'transform', `rotate(${n.ang.toFixed(1)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)})`);
      const sw = moving && !still ? Math.sin(n.phase + t * 0.022) * 1.75 : 0;   // about 3.5 strides a second
      set(n.f1, 'cy', (-sw).toFixed(2));
      set(n.f2, 'cy', sw.toFixed(2));
      if (a.key !== 'gk') {   // the arms swing against the legs
        set(n.h1, 'cy', (sw * 0.55).toFixed(2));
        set(n.h2, 'cy', (-sw * 0.55).toFixed(2));
      } else {
        // the keeper's gloves: beside his shoulders, and together in front of him in a dive
        set(n.h1, 'cx', (-2.2 + GK_REACH_X * reach).toFixed(2));
        set(n.h2, 'cx', (2.2 - GK_REACH_X * reach).toFixed(2));
        set(n.h1, 'cy', (-1.15 - GK_REACH_Y * reach).toFixed(2));
        set(n.h2, 'cy', (-1.15 - GK_REACH_Y * reach).toFixed(2));
      }
    }
    // the ball: it grows and leaves its shadow as it rises
    const h = Math.max(0, b.h || 0);
    set(refs.ball, 'transform', `translate(${b.x.toFixed(2)} ${(b.y - h * 2.4).toFixed(2)}) scale(${(1 + h * 0.5).toFixed(3)})`);
    set(refs.ballSh, 'cx', (b.x + 0.35 + h * 1.6).toFixed(2));
    set(refs.ballSh, 'cy', (b.y + 0.5 + h * 1.1).toFixed(2));
    set(refs.ballSh, 'rx', (1.4 + h * 0.6).toFixed(2));
    set(refs.ballSh, 'opacity', (0.42 - h * 0.2).toFixed(2));
    st.spin = (st.spin || 0) + Math.hypot(b.x - (st.bx ?? b.x), b.y - (st.by ?? b.y)) * 28;
    st.bx = b.x; st.by = b.y;
    set(refs.ballIn, 'transform', `rotate(${(st.spin % 360).toFixed(0)})`);
    if (b.step && !b.step.carry && !still) {
      const q = evalWho(indexOf(scene), 'ball', Math.max(b.step.t0, t - (b.step.shot ? 95 : 70)));
      set(refs.trail, 'x1', q.x.toFixed(2)); set(refs.trail, 'y1', (q.y - (q.h || 0) * 2.4).toFixed(2));
      set(refs.trail, 'x2', b.x.toFixed(2)); set(refs.trail, 'y2', (b.y - h * 2.4).toFixed(2));
      set(refs.trail, 'opacity', b.step.shot ? '.55' : '.28');
    } else set(refs.trail, 'opacity', '0');
    // the net bulges where the ball went in and swings back
    if (st.goalAt !== null && scene.kind === 'goal') {
      const tau = Math.max(0, t - st.goalAt);
      const env = still ? 0.35 : Math.exp(-tau / 380) * (0.62 + 0.38 * Math.cos(tau / 75));
      set(refs.net, 'd', `M40 0V-5Q${scene.end.x.toFixed(1)} ${(-5 - 3.4 * env).toFixed(2)} 60 -5V0`);
      set(refs.flash, 'opacity', still ? '0' : (0.3 * Math.exp(-tau / 150)).toFixed(3));
    }
    // name tags follow their players; the passer's goes above when the two are close
    const sp = now.actors[scene.keys.shooter];
    const pp = scene.keys.passer ? now.actors[scene.keys.passer] : null;
    const kp = now.actors.gk;
    // (the CSS puts a tag just under its player, or just over him with data-at="above")
    const place = (node, p, above) => {
      if (!node || !p || node.hidden) return;
      node.style.left = `${clamp(parseFloat(pctX(p.x)), 11, 89).toFixed(2)}%`;
      node.style.top = pctY(p.y);
      node.dataset.at = above ? 'above' : 'below';
    };
    const near = (a, c, dx, dy) => !!a && !!c && Math.abs(a.x - c.x) < dx && Math.abs(a.y - c.y) < dy;
    place(refs.tag.shooter, sp, near(sp, pp, 18, 8) && sp.y < pp.y);
    place(refs.tag.passer, pp, near(sp, pp, 18, 8) && pp.y <= sp.y);
    place(refs.tag.keeper, kp, near(kp, sp, 18, 9) || near(kp, pp, 18, 9));
  }

  function fire(st, t) {
    const { scene } = st;
    while (st.fired < scene.cues.length && scene.cues[st.fired].t <= t) {
      const c = scene.cues[st.fired++];
      if (c.type === scene.kind && st.fired === scene.cues.length) {
        if (scene.kind === 'goal') st.goalAt = c.t;
        caption(scene, true);
        banner(scene);
      }
      if (onCue && !st.quiet) { try { onCue(c.type, scene); } catch (err) { /* the caller's sound */ } }
    }
  }

  function end(st) {
    if (cur !== st) return;
    caf();
    cur = null;
    st.quiet = true;                // no sounds for cues that are only caught up on
    fire(st, st.scene.ms + 1);
    try { render(st, st.scene.ms, true); } catch (err) { /* the frame is optional */ }
    st.resolve();
  }

  function play(scene, opt = {}) {
    if (dead || !isObj(scene) || !Array.isArray(scene.actors) || !Array.isArray(scene.steps)) return Promise.resolve();
    if (cur) end(cur);
    return new Promise((resolve) => {
      let st;
      try {
        st = { scene, resolve, t: 0, last: 0, fired: 0, nodes: setup(scene), speed: Number(opt.speed) > 0 ? Number(opt.speed) : 1, goalAt: null, quiet: false };
      } catch (err) {
        try { console.error('[highlight] setup', err); } catch (e) { /* no console */ }
        resolve();
        return;
      }
      cur = st;
      let drawn = true;
      try { const rect = refs.stage.getBoundingClientRect(); drawn = !!rect && rect.width > 0; } catch (err) { drawn = false; }
      const rafFn = typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame.bind(win) : null;
      if (reduced || !drawn || !rafFn) {
        // nothing moves: the last frame and the caption, for a moment when somebody can see it
        st.quiet = true;
        try { fire(st, scene.ms + 1); render(st, scene.ms, true); } catch (err) { /* ignore */ }
        st.fired = scene.cues.length;
        if (reduced && drawn && onCue) { try { onCue(scene.kind, scene); } catch (err) { /* the caller's sound */ } }
        hold = setTimeout(() => { hold = 0; end(st); }, reduced && drawn ? 900 : 0);
        return;
      }
      try { render(st, 0, false); } catch (err) { /* ignore */ }
      const sl = isObj(scene.slow) ? scene.slow : null;
      const frame = (ts) => {
        raf = 0;
        if (cur !== st) return;
        const now = Number(ts) || 0;
        const dt = st.last ? clamp(now - st.last, 0, 64) : 16;
        st.last = now;
        st.dt = dt;
        const rate = sl && st.t >= sl.t0 && st.t < sl.t1 ? sl.rate : 1;
        st.t += dt * rate * st.speed;
        try { fire(st, st.t); render(st, Math.min(st.t, scene.ms), false); } catch (err) { try { console.error('[highlight] frame', err); } catch (e) { /* no console */ } end(st); return; }
        if (st.t >= scene.ms) { end(st); return; }
        raf = rafFn(frame);
      };
      raf = rafFn(frame);
      dog = setTimeout(() => { dog = 0; end(st); }, sceneDuration(scene, st.speed) + 1500);
    });
  }

  function skip() { if (cur) end(cur); }
  function destroy() {
    if (dead) return;
    if (cur) end(cur);
    dead = true;
    caf();
    if (el.parentNode) el.parentNode.removeChild(el);
  }
  return { play, skip, destroy, el };
}
