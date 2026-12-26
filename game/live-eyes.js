// live-eyes.js - what the players nobody steers have seen so far. Their own men they see as they are, an opponent as he was
// LATE_S ago and carried on with the speed he had then: a body that slows down for a kick, or a sharp turn, tells them something
// only after that. That the ball has been kicked, won or lost they notice after their own reaction (live-tactics.js MINDS);
// until then they believe what they saw last: the ball at that man's foot, or on the way it was on. So nobody answers a key.

import { DT, FIELD, N, T, sgnOf } from './live-base.js';
import { MINDS } from './live-tactics.js';

/** So many turns of the ball are remembered (more than fall into one reaction). */
const TURNS = 6;
/** So much later than it is they see the body of an opponent (s); looked at every GAP ticks. */
const LATE_S = 0.2, GAP = 2, KEPT = Math.ceil(T(LATE_S) / GAP) + 1;

/**
 * A number 0..1 for a thought, always the same for the same match and the same keys. Thoughts have their own dice: with the ball's
 * (rnd) a man who thinks once more would change where a shot of the other side goes.
 */
export function whim(st, a, b = 0, c = 0) {
  let h = Math.imul((st.sd | 0) ^ Math.imul(a + 11, 0x9e3779b1), 0x85ebca6b) ^ Math.imul(b + 101, 0xc2b2ae35) ^ Math.imul(c + 7, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
/** The same around 0, mostly within 1 of it. */
export const mood = (st, a, b, c = 0) => (whim(st, a, b, c) + whim(st, a, b, c + 50) + whim(st, a, b, c + 90) - 1.5) * 1.15;

/** Notes when the ball has a new owner, a new receiver or a new way. Once a tick, before anybody thinks. */
export function watch(st) {
  if (st.tick % GAP === 0) {
    st.past.push(st.players.flatMap((p) => [p.x, p.y, p.vx, p.vy].map((n) => Math.round(n * 100) / 100)));
    if (st.past.length > KEPT) st.past.shift();
  }
  const b = st.ball, l = st.eyes, was = l[l.length - 1];
  if (was && was.owner === b.owner && was.to === b.to && was.born === b.born) return;
  l.push({ t: st.tick, owner: b.owner, to: b.to, born: b.born, by: b.owner >= 0 ? b.owner : b.last, shot: b.shot, x: b.x, y: b.y, vx: b.vx, vy: b.vy });
  if (l.length > TURNS) l.shift();
}

/** How a side thinks: the computer's by its level, the team-mates of somebody who plays by hand as well as anybody can. */
export const mindOf = (st, side) => MINDS[st.ai[side] ? st.lv : MINDS.length - 1];

/** In how many ticks a side notices turn e of the ball: what its own man did a little sooner than what an opponent did. */
function lagOf(st, side, e) {
  const m = mindOf(st, side), own = e.by >= 0 && st.players[e.by].side === side;
  return T((m.react + m.spread * whim(st, e.t, side)) * (own ? 0.6 : 1));
}

/**
 * The ball as a side has seen it: { owner, to, shot, x, y, vx, vy, t (since when: the tick it noticed), now (true: it is up to date) } in metres of
 * the pitch.
 */
export function seen(st, side) {
  const l = st.eyes, b = st.ball;
  let k = l.length - 1;
  while (k > 0 && st.tick - l[k].t < lagOf(st, side, l[k])) k -= 1;
  const e = l[k];
  if (!e || k === l.length - 1) return { owner: b.owner, to: b.to, shot: b.shot, x: b.x, y: b.y, vx: b.vx, vy: b.vy, t: e ? e.t : st.tick, now: true };
  if (e.owner >= 0) {
    const p = st.players[e.owner];
    return { owner: e.owner, to: -1, shot: -1, x: p.x + p.dx, y: p.y + p.dy, vx: p.vx, vy: p.vy, t: e.t, now: false };
  }
  const s = Math.min(0.6, (st.tick - e.t) * DT) * 0.9;
  return { owner: -1, to: e.to, shot: e.shot, x: Math.max(0, Math.min(FIELD.w, e.x + e.vx * s)), y: Math.max(0, Math.min(FIELD.h, e.y + e.vy * s)), vx: e.vx, vy: e.vy, t: e.t, now: false };
}

/**
 * The pitch as a side sees it at this tick, turned so that it always attacks towards larger x: men (X, Y, VX, VY by their place 0..13),
 * the ball b, mine and foes (outfield men on their feet and off them, by place).
 */
const views = [null, null];
export function viewOf(st, side) {
  let v = views[side];
  if (!v) v = views[side] = { st: null, tick: -1, side, X: new Float64Array(2 * N), Y: new Float64Array(2 * N), VX: new Float64Array(2 * N), VY: new Float64Array(2 * N), b: null, mine: [], foes: [], last: 0 };
  if (v.st === st && v.tick === st.tick) return v;
  v.st = st; v.tick = st.tick;
  const f = sgnOf(side), old = st.past[0], age = old ? (((st.tick % GAP) + GAP) % GAP + (st.past.length - 1) * GAP) * DT : 0;
  v.mine.length = 0; v.foes.length = 0; v.last = 0;
  for (let i = 0; i < 2 * N; i++) {
    const p = st.players[i];
    v.X[i] = side ? FIELD.w - p.x : p.x; v.Y[i] = side ? FIELD.h - p.y : p.y;
    v.VX[i] = f * p.vx; v.VY[i] = f * p.vy;
    if (old && p.side !== side) {
      const [x, y, vx, vy] = old.slice(i * 4, i * 4 + 4), X = Math.max(0, Math.min(FIELD.w, x + vx * age)), Y = Math.max(0, Math.min(FIELD.h, y + vy * age));
      v.X[i] = side ? FIELD.w - X : X; v.Y[i] = side ? FIELD.h - Y : Y; v.VX[i] = f * vx; v.VY[i] = f * vy;
    }
    if (p.pos === 'GK' || p.out) continue;
    if (p.side === side) v.mine.push(i); else { v.foes.push(i); if (v.X[i] > v.last) v.last = v.X[i]; }
  }
  const b = seen(st, side), o = b.owner;
  if (o >= 0 && st.players[o].side !== side) { b.x = side ? FIELD.w - v.X[o] : v.X[o]; b.y = side ? FIELD.h - v.Y[o] : v.Y[o]; b.vx = f * v.VX[o]; b.vy = f * v.VY[o]; }   // (at his foot, wherever that is)
  if (side) { b.x = FIELD.w - b.x; b.y = FIELD.h - b.y; b.vx = -b.vx; b.vy = -b.vy; }
  v.b = b;
  return v;
}
