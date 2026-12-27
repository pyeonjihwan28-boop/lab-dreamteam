// live-carry.js - what a man of the computer's does with the ball. Everything he can do is an option with one number: how likely it works
// times what it brings, less what it costs when it does not. He takes the best one, as well as his head (live-tactics.js MINDS) lets him
// judge it, and stays with it for a moment. He knows what a person on the pitch knows: where everybody is and runs, no key.
// All of it in metres of the side's own view (live-eyes.js viewOf): it attacks towards larger x.

import { DT, FIELD, MID_Y, N, T, clamp, hyp, maxSpeed, sgnOf } from './live-base.js';
import { comesIn, meeting } from './live-ball.js';
import { PIERCE_R, WINDUP, aimOf } from './live-kick.js';
import { mindOf, mood, viewOf, whim } from './live-eyes.js';
import { ordersNow } from './live-shape.js';

const W = FIELD.w, H = FIELD.h;

/** Every number of a decision, in one place (m, s, and chances of a goal: what everything is counted in). */
export const CARRY = Object.freeze({
  // a shot that is free, by its distance (m): [distance, goals of one]
  goal: [[6, 0.88], [12, 0.7], [18, 0.52], [24, 0.33], [30, 0.17], [35, 0.06], [42, 0.01]],
  // only the keeper in front of him: from so far (m) he goes on alone and passes to nobody, from so near he shoots
  alone: 44, now: 17,
  // the ball at our foot: base + top * (how near their goal, 0..1) ^ bend
  base: 0.008, top: 0.22, bend: 2.1, lostAt: 0.8, lost: 0.012,
  // an opponent beside the way of a pass gets at it after `late` s, `reach` m from where he stands, running so fast
  late: 0.2, reach: 1.7, runs: 6, soft: 1.3,
  // a man who gets the ball needs so much room (m); without any it is worth this share
  room: 7, tight: 0.42,
  // who has the pass coming is there before an opponent as near as he (added to the race for a ball into space)
  edge: 0.2,
  // a ball in the air: how likely it comes down well, and what a header at goal is worth of a shot
  air: 0.3, crossed: 0.7, headed: 0.65,
  // going on with the ball: so far ahead he looks (m); an opponent this near in the way takes it
  look: 7, meets: 4.2,
  // past a man: how likely, and how far beyond him he comes out
  past: 0.82, beyond: 8,
  // a pass is worth more the longer he has the ball (a second, from his settling on); and the least room before a pressed man must act
  itch: 0.022, pressed: 3.4,
  // what a ball backwards must bring more than one that is not: he looks forward first
  backward: 0.008,
  // what he is doing already counts so much more; so long he keeps to a way (s)
  stay: 0.006,
  // a keeper holds the ball at least so long, at most so long (s)
  hands: 0.9, handsMost: 2.6,
  // the share of his speed with which he strolls on while his team comes up
  stroll: 0.8,
});

/** What an option is called in the text of whyOf (live-ai.js). */
export const OPTIONS = Object.freeze({ shoot: 'shot', pass: 'pass', back: 'back pass', layoff: 'lay-off', through: 'through ball', lob: 'ball over the top', cross: 'cross', carry: 'runs with it', dribble: 'dribbles past', hold: 'holds it', clear: 'clears it' });

const between = (v, a, b) => clamp((v - a) / (b - a), 0, 1);

/** How good it is to have the ball at (x, y): the goals it brings from there. */
export const worthAt = (x, y) => CARRY.base + CARRY.top * (1 - between(hyp(W - x, y - MID_Y), 12, 135)) ** CARRY.bend;
/** What it costs to lose it at (x, y). */
const costAt = (x, y) => CARRY.lost + CARRY.lostAt * worthAt(W - x, y);

/** The chance of a goal from (x, y) with nobody in the way. */
export function chanceFrom(x, y) {
  const d = hyp(W - x, y - MID_Y), l = CARRY.goal;
  let v = 0;
  if (d <= l[0][0]) v = l[0][1];
  else for (let k = 1; k < l.length; k++) if (d < l[k][0]) { v = l[k - 1][1] + ((l[k][1] - l[k - 1][1]) * (d - l[k - 1][0])) / (l[k][0] - l[k - 1][0]); break; }
  return v * (1 - 0.65 * between(Math.atan2(Math.abs(y - MID_Y), Math.max(0.5, W - x)), 0.65, 1.45));
}

/** The nearest opponent to (x, y) in t seconds: m. */
function roomAt(v, x, y, t = 0) {
  let d = 30;
  for (const j of v.foes) d = Math.min(d, hyp(v.X[j] + v.VX[j] * t - x, v.Y[j] + v.VY[j] * t - y));
  return d;
}

/** How likely a ball along the grass from (x, y) to (tx, ty) gets there, at about `speed` m/s. */
function wayFree(st, v, x, y, tx, ty, speed) {
  const S = CARRY, dx = tx - x, dy = ty - y, l = hyp(dx, dy) || 1, ux = dx / l, uy = dy / l;
  let p = 1;
  for (const j of v.foes) {
    const on = (v.X[j] - x) * ux + (v.Y[j] - y) * uy;
    if (on < 0.6 || on > l + 2 || st.players[j].stun > 20) continue;
    const s = Math.min(on, l), t = s / speed, late = Math.max(0, t - S.late), k = Math.min(t, 0.4);
    const off = Math.abs((v.X[j] + v.VX[j] * k - x) * uy - (v.Y[j] + v.VY[j] * k - y) * ux);
    p = Math.min(p, 1 / (1 + Math.exp(-(off - S.reach - Math.min(7, late * S.runs)) * S.soft - 0.6)));
  }
  return p;
}
const speedTo = (d) => 15 + Math.min(10, d * 0.35);

/** The grass a few steps in front of man j where a pass will be played, as live-kick.js looks for it: [x, y], or null (then it goes to his feet). */
function roomFor(v, j, x, most) {
  const vx = v.VX[j], vy = v.VY[j], run = hyp(vx, vy), ahead = run > 3 && vx > 0.4 * run;
  if (vx < -3) return null;
  const ux = ahead ? vx / run : 0.98, uy = ahead ? vy / run : clamp((MID_Y - v.Y[j]) * 0.012, -0.2, 0.2);
  for (let l = most; l >= 4; l -= 1.5) {
    const tx = v.X[j] + ux * l, ty = v.Y[j] + uy * l;
    if (tx < W - 5 && ty > 2.5 && ty < H - 2.5 && tx > x + 3 && roomAt(v, tx, ty) >= 3.5) return [tx, ty];
  }
  return null;
}
/** How likely man j of a side is the first at (x, y), a ball that waits for him there: before their men, and before their keeper. */
function firstTo(st, side, v, j, x, y) {
  const his = 0.25 + hyp(v.X[j] + v.VX[j] * 0.25 - x, v.Y[j] + v.VY[j] * 0.25 - y) / maxSpeed(st.players[j]), k = (1 - side) * N + N - 1;
  const g = hyp(v.X[k] - x, v.Y[k] - y);
  let won = 1 / (1 + Math.exp(-((g - 1.5) / 7.5 - his) * 6));
  for (const q of v.foes) { const s = Math.max(0, hyp(v.X[q] + v.VX[q] * 0.35 - x, v.Y[q] + v.VY[q] * 0.35 - y) - 1) / 7.4 - his; won = Math.min(won, 1 / (1 + Math.exp(-s * 7 - CARRY.edge))); }
  return won;
}

/** What it is worth when man j has the ball at (x, y) after t seconds. */
function withHim(v, x, y, t) {
  const free = between(roomAt(v, x, y, Math.min(t, 0.5)), 1.5, CARRY.room);
  return worthAt(x, y) * (CARRY.tight + (1 - CARRY.tight) * free) + 0.35 * chanceFrom(x, y) * free;
}

/**
 * Everything man c can do with the ball at (x, y) now, best judged first: { k (OPTIONS), u (what it is worth), p (how likely it works),
 * mx, my (his stick, in the side's view), to, pw }. held = the keeper has it in his hands; first = he kicks it as it comes.
 */
export function options(st, side, c, x, y, { held = false, first = false } = {}) {
  const S = CARRY, v = viewOf(st, side), o = ordersNow(st, side), me = st.players[c], f = sgnOf(side), l = [];
  const mind = mindOf(st, side), lose = costAt(x, y) * o.fear, near = roomAt(v, x, y), gk = me.pos === 'GK';
  const add = (k, u, p, mx, my, to = -1, pw = 70) => l.push({ k, u, p, mx, my, to, pw });

  // a shot: how far, from what side, who stands in it
  const free = chanceFrom(x, y);
  if (free > 0.02 && !held && !gk) {
    let block = 1;
    const gx = W - x, gy = MID_Y - y, gl = hyp(gx, gy) || 1;
    for (const j of v.foes) {
      const on = ((v.X[j] - x) * gx + (v.Y[j] - y) * gy) / gl, off = Math.abs((v.X[j] - x) * gy - (v.Y[j] - y) * gx) / gl;
      if (hyp(v.X[j] - x, v.Y[j] - y) > PIERCE_R && on > 1 && on < gl - 2 && off < 2.6) block *= on < 9 ? 0.6 + 0.4 * between(off, 0.6, 2.2) : 0.85 + 0.15 * between(off, 0.6, 2.2);
    }
    const p = free * block * (near < 2 ? 0.8 : 1) * (first ? 0.85 : 1), k = st.players[(1 - side) * N + N - 1], ky = side ? H - k.y : k.y;
    // the corner the keeper is further from
    const up = ky > MID_Y ? -1 : 1, d = hyp(gx, gy);
    // (what is there now: a chance passed on seldom comes back, so it counts whole)
    // (held right across the way to the goal the stick bends the ball: now and then)
    const bends = whim(st, c, Math.floor(st.tick / 40), 6) < 0.25;
    add('shoot', p * o.greed * (mind.greed ?? 1) - (1 - p) * lose * 0.35, p, bends ? 0.35 : 0.7, up * (bends ? 0.9 : 0.66), -1, Math.round(clamp(52 + d * 1.1, 55, 88)));
  }

  // the team-mates
  for (let j = side * N; j < side * N + N; j++) {
    const m = st.players[j];
    if (j === c || m.stun > 10 || m.out) continue;
    const mx = v.X[j], my = v.Y[j], dx = mx - x, dy = my - y, d = hyp(dx, dy);
    if (d < 4.5 || d > (held ? 36 : 58)) continue;
    const ux = dx / d, uy = dy / d;
    if (aimOf(st, c, f * ux, f * uy) !== j) continue;          // (his kick would find somebody else)
    const keeper = m.pos === 'GK', sp = speedTo(d), t = d / sp;
    if (d < 34 || held) {
      let tx = clamp(mx + v.VX[j] * t * 0.8, 1, W - 1), ty = clamp(my + v.VY[j] * t * 0.8, 1, H - 1), race = 1;
      // (forward the pass key plays it a few steps in front of him, when there is room: live-kick.js pass)
      if (!held && !keeper && dx > 2 && ux > 0.25) {
        const s = roomFor(v, j, x, hyp(v.VX[j], v.VY[j]) > 3 ? 10 : 7);
        if (s) { [tx, ty] = s; race = firstTo(st, side, v, j, tx, ty); }
      }
      const p = Math.min(race, held ? 0.5 + 0.5 * wayFree(st, v, x, y, tx, ty, 16) : wayFree(st, v, x, y, tx, ty, sp)) * (1 - 0.0075 * d) * (first ? 0.9 : 1) * (0.55 + 0.45 * between(roomAt(v, tx, ty, 0.3), 0.8, 3.2));
      const gain = keeper ? (x < W * 0.4 ? 0.02 : 0) : withHim(v, tx, ty, t), back = dx < -2;
      // with an opponent at his back a forward does not turn: he lays it off to somebody who looks at the goal
      const lay = back && near < 3.2 && x > W * 0.58 && d < 20 && roomAt(v, tx, ty, 0.2) > 4 ? 0.02 : 0;
      add(lay ? 'layoff' : back ? 'back' : 'pass', p * (gain + lay - (back && !lay ? S.backward : 0)) - (1 - p) * costAt((x + tx) / 2, (y + ty) / 2) * o.fear, p, ux, uy, j);
    }
    if (keeper || held) continue;
    // into the grass in front of him: he runs already, or stands level with their line
    const top = maxSpeed(m), run = v.VX[j];
    if (run > 1.5 && dx > 1 && d < 40 && mx < W - 14) {
      const on = Math.min(11, W - 7 - mx), tt = 0.3 + on / top, ty = clamp(my + v.VY[j] * tt * 0.7, 4, H - 4), tx = mx + on, won = firstTo(st, side, v, j, tx, ty);
      const p = won * wayFree(st, v, x, y, tx, ty, 21) * (1 - 0.0075 * d);
      add('through', p * (withHim(v, tx, ty, tt) + 0.02) - (1 - p) * costAt(tx, ty) * o.fear * 0.7, p, ux, uy, j);
    }
    // through the air: over whoever stands between, and into the box from the wing
    const cross = x > W - 36 && Math.abs(y - MID_Y) > 13 && mx > W - 21 && Math.abs(my - MID_Y) < 16;
    if (cross || (d > 15 && !first)) {
      const ta = 0.7 + d * 0.028, tx = clamp(mx + v.VX[j] * ta * 0.6, 2, W - 2), ty = clamp(my + v.VY[j] * ta * 0.6, 2, H - 2), space = roomAt(v, tx, ty, 0.6);
      const p = (cross ? S.crossed : S.air) * (cross ? 0.35 + 0.65 * between(space, 1, 4) : 0.2 + 0.8 * between(space, 3, 10)) * (near < 1.8 ? 0.85 : 1) * (1 - between(d, 40, 70) * 0.5);
      if (cross) add('cross', p * (S.headed * chanceFrom(tx, ty) + 0.02) - (1 - p) * lose * 0.5, p, ux, uy, j);
      else add('lob', p * withHim(v, tx, ty, 1) * 0.94 - (1 - p) * costAt(tx, ty) * o.fear, p, ux, uy, j);
    }
  }
  if (held) return l.sort((a, b) => b.u - a.u);

  // on with it himself: the way that is open and leads somewhere
  if (!first && !gk) {
    for (let k = -4; k <= 4; k++) {
      const a = k * 0.42, ux = Math.cos(a), uy = Math.sin(a), tx = x + ux * S.look, ty = y + uy * S.look;
      if (tx > W - 4 || ty < 2 || ty > H - 2) continue;
      let safe = 1;
      for (const j of v.foes) {
        if (st.players[j].stun > 15) continue;
        // where the two are nearest to each other on the way there (he comes at the ball, too)
        const rx = v.X[j] - x, ry = v.Y[j] - y, s = clamp(rx * ux + ry * uy, 0, S.look), off = hyp(rx - ux * s, ry - uy * s) - 0.35 * s - (s > 0 ? 0 : 0.6);
        safe = Math.min(safe, between(off, 0.2, S.meets));
      }
      const p = 0.35 + 0.64 * safe;
      add('carry', p * withHim(v, tx, ty, 0.5) - (1 - p) * costAt(tx, ty) * o.fear, p, ux, uy);
    }
    // past the man in front of him
    if (me.drbCd <= 0) {
      let q = -1, qd = 4.2;
      for (const j of v.foes) { const d = hyp(v.X[j] - x, v.Y[j] - y); if (d < qd && v.X[j] > x - 1 && st.players[j].stun <= 0) { qd = d; q = j; } }
      if (q >= 0) {
        const s = v.Y[q] > y ? -1 : 1, ux = 0.9, uy = 0.42 * (y < 6 ? 1 : y > H - 6 ? -1 : s), tx = Math.min(W - 6, x + S.beyond * ux), ty = y + S.beyond * uy;
        const p = clamp(S.past + (me.ovr - st.players[q].ovr) * 0.006 - 0.25 * (1 - between(roomAt(v, tx, ty, 0.4), 1, 5)), 0.2, 0.92);
        add('dribble', p * (withHim(v, tx, ty, 0.5) + 0.012 + (mind.trick ?? 0)) - (1 - p) * lose, p, ux, uy);
      }
    }
  }
  // the body between the ball and the man
  if (!first) {
    let ax = 0, ay = 0;
    for (const j of v.foes) { const dx = x - v.X[j], dy = y - v.Y[j], d = hyp(dx, dy); if (d < 7) { ax += dx / (d * d + 0.5); ay += dy / (d * d + 0.5); } }
    if (y < 6) ay += 0.4; else if (y > H - 6) ay -= 0.4;
    const al = hyp(ax, ay), k = al > 0.05 ? Math.min(0.8, 0.35 + al) / al : 0, p = 0.55 + 0.42 * between(near, 1.2, 5);
    add('hold', p * 0.9 * withHim(v, x, y, 0.3) - (1 - p) * lose, p, ax * k, ay * k);
  }
  // away with it: only at our own goal and hard pressed
  if (x < 42 && near < 4) add('clear', 0.004 - 0.35 * lose, 0.4, 0.8, (y < MID_Y ? -1 : 1) * 0.6);
  l.sort((a, b) => b.u - a.u);
  // through on goal (the user's "1대1 상황에도 패스 많이 하고", 2026-12-23)
  if (!held && !gk && through(v, x, y)) {
    const d = hyp(W - x, y - MID_Y), own = l.filter((q) => q.k === 'shoot' || (d > S.now && (q.k === 'carry' || q.k === 'dribble')));
    if (own.length) return own;
  }
  return l;
}

/** Is nobody but the keeper between (x, y) and the goal, nor beside him near enough to get there? */
function through(v, x, y) {
  const gx = W - x, gy = MID_Y - y, gl = hyp(gx, gy) || 1;
  if (gl > CARRY.alone) return false;
  return v.foes.every((j) => { const dx = v.X[j] - x, dy = v.Y[j] - y, on = (dx * gx + dy * gy) / gl, off = Math.abs(dx * gy - dy * gx) / gl; return on < 0.5 || on > gl + 2 || off > 2.6 + on * 0.3; });
}

/** The option his head picks: the same list, misjudged a little more under pressure; what he does already goes on unless something is clearly better. */
export function choose(st, side, c, list, was, had, near) {
  const S = CARRY, m = mindOf(st, side), o = ordersNow(st, side), slot = Math.floor(st.tick / T(0.25)), hot = 1 + 0.7 * (1 - between(near, 1, 5));
  const itch = Math.max(0, had - o.settle * m.settle) * S.itch * o.urge;
  let best = null, bu = -Infinity;
  list.forEach((q, n) => {
    const ball = q.k !== 'carry' && q.k !== 'hold' && q.k !== 'dribble';
    // (one pass is misjudged in one way for a moment, not anew at every look; and more what it brings than whether it works at all)
    let u = q.u + (Math.abs(q.u) + 0.012) * q.p * 1.3 * m.err * hot * mood(st, c, slot, q.to >= 0 ? q.to + 1 : 20 + n % 9);
    if (ball && q.k !== 'shoot' && q.k !== 'clear') u += itch * q.p;
    if (was && was.k === q.k && (was.to === q.to) && (q.k !== 'carry' || was.mx * q.mx + was.my * q.my > 0.9)) u += S.stay;
    if (u > bu) { bu = u; best = q; }
  });
  return best;
}

/** The keys of an option (live-sim.js readInput). */
const KEY = { shoot: 'b', pass: 'a', back: 'a', layoff: 'a', through: 'g', lob: 'l', cross: 'l', dribble: 'c', clear: 'l' };

/** He does it: his stick, and a press when it needs one. */
function act(st, side, c, out, q) {
  const f = sgnOf(side), m = mindOf(st, side);
  let mx = q.mx, my = q.my;
  if (KEY[q.k] && q.k !== 'dribble' && q.k !== 'shoot') {
    // the hand on the stick is not quite steady: as far as a neighbour's angle at 쉬움
    const a = m.aim * mood(st, c, st.tick, 77), x = mx * Math.cos(a) - my * Math.sin(a), y = mx * Math.sin(a) + my * Math.cos(a);
    mx = x; my = y;
  }
  // a shot that does not go where he meant it: somewhere between the corners
  if (q.k === 'shoot' && whim(st, c, st.tick, 78) < m.wide) my *= whim(st, c, st.tick, 79) * 1.1 - 0.5;
  out.mx = f * mx; out.my = f * my; out.k = q.k; out.to = q.to; out.p = q.pw;
  if (KEY[q.k]) { out[KEY[q.k]] += 1; out.wait = T(0.3); }
}

/** What he is at now, in short: for the next look, and for whyOf. */
const note = (q) => ({ k: q.k, to: q.to, mx: q.mx, my: q.my, u: q.u, p: q.p });

/** Man c of a side the computer plays has the ball: his stick and his keys for this tick, in out (= st.bot[side]). */
export function carries(st, side, c, out) {
  const S = CARRY, me = st.players[c], v = viewOf(st, side), x = v.X[c], y = v.Y[c], held = st.ball.held > 0, m = mindOf(st, side), o = ordersNow(st, side);
  if (out.had !== c) { out.had = c; out.got = st.tick; out.now = null; out.look = st.tick + T(0.05); }
  const had = (st.tick - out.got) * DT, near = roomAt(v, x, y);
  const look = T(m.look), due = st.tick >= out.look;
  if (due && out.wait <= 0 && (!me.act || !me.act.job)) {
    out.look = st.tick + look;
    if (held || me.pos === 'GK') {
      const list = options(st, side, c, x, y, { held }).filter((q) => q.to < 0 || unmarked(st, v, x, y, q.to)), short = list.find((q) => q.p > 0.8 && q.u > -0.02 && q.to >= 0) || null;
      out.now = { k: 'hold', to: -1, mx: 0, my: 0, u: 0, p: 1 }; out.mx = 0; out.my = 0; out.s = 0;
      if (had > (held ? S.hands : 0.25) * (0.8 + 0.5 * whim(st, c, out.got)) && short) { act(st, side, c, out, short); out.now = note(short); }
      else if (had > S.handsMost || (!held && near < 5)) {
        // everybody covered: long, to the man furthest up, or whoever is freest
        const q = list.slice().sort((a, b) => b.p - a.p)[0], far = longest(st, side, c, v);
        const go = q && q.p > 0.7 ? q : { k: 'lob', to: far, mx: far >= 0 ? (v.X[far] - x) : 1, my: far >= 0 ? (v.Y[far] - y) : 0, u: 0, p: 0.4, pw: 70 }, l = hyp(go.mx, go.my) || 1;
        act(st, side, c, out, { ...go, mx: go.mx / l, my: go.my / l }); out.now = note(go);
      }
      return out;
    }
    const list = options(st, side, c, x, y), settle = o.settle * m.settle * (0.7 + 0.6 * whim(st, c, out.got)), calm = near > S.pressed && had < settle;
    // the first look after he has it: a shot, or on with it. He plays the ball on once he has seen what there is - at once when somebody is at him
    const open = calm ? list.filter((q) => q.k === 'carry' || q.k === 'hold' || q.k === 'shoot') : had < Math.min(0.16, settle) ? list.filter((q) => q.k !== 'dribble') : list;
    const q = choose(st, side, c, open.length ? open : list, out.now, had, near);
    if (q) { act(st, side, c, out, q); out.now = note(q); }
  }
  // how fast he goes with it: he waits for his team when nobody is ahead of him yet and nobody at him; into open grass he sprints
  const n = out.now;
  if (n && n.k === 'carry') {
    const f = sgnOf(side), up = v.mine.filter((i) => i !== c && v.X[i] > x + 6).length, chance = x > W - 55 || v.foes.filter((j) => v.X[j] > x - 2).length < 4;
    const go = chance || near < 5 || up > 1 ? 1 : S.stroll + o.t * 0.15;
    out.mx = f * n.mx * go; out.my = f * n.my * go;
    out.s = go === 1 && (chance || up > 1 || near < 5) && me.sta > (me.run ? 0.12 : 0.4) && openAhead(v, x, y, n.mx, n.my, me.run ? 9 : 13) ? 1 : 0;
  } else out.s = 0;
  return out;
}
/** The man of ours furthest up whom a long ball may reach. */
/**
 * May a keeper at (x, y) give it to man j? Only when no opponent can be at him as soon as he has it, and none stands in the way: the nearer to
 * our own goal, the more room he needs (the user's "AI 골키퍼가 상대가 앞에 있는데도 바로 옆 팀원에게 주는 문제", 2026-12-23: 3 m were enough before).
 */
function unmarked(st, v, x, y, j) {
  const tx = v.X[j], ty = v.Y[j], t = 0.2 + hyp(tx - x, ty - y) / 16, need = 12 - 6 * between(tx, 28, 60);
  if (Math.min(roomAt(v, tx, ty), roomAt(v, tx, ty, Math.min(0.6, t))) < need) return false;
  return wayFree(st, v, x, y, tx, ty, 15) > 0.85;
}
function longest(st, side, c, v) {
  let best = -1, bx = -1;
  for (const i of v.mine) { if (i === c || v.X[i] - v.X[c] > 56) continue; const s = v.X[i] + 3 * Math.min(6, roomAt(v, v.X[i], v.Y[i])); if (s > bx) { bx = s; best = i; } }
  return best;
}
function openAhead(v, x, y, ux, uy, far) {
  for (const j of v.foes) { const dx = v.X[j] - x, dy = v.Y[j] - y, on = dx * ux + dy * uy; if (on > -1 && on < far && Math.abs(dx * uy - dy * ux) < 4 + on * 0.25) return false; }
  return true;
}

/**
 * A pass is on its way to man c: he knows what he will do with it. Played as it comes when that is worth it - a chance at goal, or an
 * opponent who will be at him -, else he takes it down. Once a pass.
 */
export function awaits(st, side, c, out) {
  const b = st.ball, me = st.players[c], v = viewOf(st, side);
  out.had = -1; out.s = 0;
  if (out.plan === b.born || me.pos === 'GK' || out.wait > 0) return out;
  const k = comesIn(st, c);
  if (k > T(0.16 + WINDUP.shot)) return out;
  out.plan = b.born;
  const at = meeting(st, c), x = side ? W - at.x : at.x, y = side ? H - at.y : at.y, near = roomAt(v, x, y, k * DT);
  const list = options(st, side, c, x, y, { first: true }), shot = list.find((q) => q.k === 'shoot');
  const press = near < 2.6;
  let q = null;
  if (shot && shot.p > 0.2 && (press || shot.p > 0.42)) q = shot;
  else if (press) { const w = list.find((z) => (z.k === 'pass' || z.k === 'back' || z.k === 'layoff' || z.k === 'through') && z.p > 0.72); if (w && whim(st, c, b.born) < 0.55) q = w; }
  if (q) { act(st, side, c, out, q); out.now = { ...note(q), first: 1 }; }
  return out;
}
