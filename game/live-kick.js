// live-kick.js - what a kick does: the wind-up of the leg and the moment it meets the ball, whom a pass finds and how it
// goes there, where a shot goes and how hard, headers, the bend a thumb still gives a shot, and the kick-off. The ball's way
// from there on is live-ball.js; every kick is tried out on that flight first (crossing, landing, rollFor), so a pass
// comes to its man at a speed he can play and a shot meets the place it was meant for, through air, spin and gravity.

import { DT, FIELD, GOAL_HALF, HARD, MID_Y, N, OVR_FX, PS, T, busy, clamp, event, fwdOf, gauss, goalXOf, has, hyp, keeperOf, kicking, maxSpeed, psFx, rnd, segDist, sgnOf, startAct } from './live-base.js';
import { BALL_R, CHEST, FRAME_R, HEAD_LOW, JUMP_R, JUMP_TOP, comesIn, crossing, heightAt, landing, meeting, rollFor, scores, trace, wayOf } from './live-ball.js';
import { ACTS } from './live-words.js';

// shots (2026-12-20): on target for sure from inside AIM_RANGE metres; opponents within PIERCE_R metres of the shooter
// cannot stop the ball for PIERCE_S seconds
export const AIM_RANGE = 30;
export const PIERCE_R = 2.6;
export const PIERCE_S = 0.45;
// the shot gauge (the user's "슛 게이지하고드리블 게이지 보이게", 2026-12-20): a shot comes with a power 0..100 (`p` in
// the input, how long the key was held). A shot without a power (the computer's, an older page's) has SHOT_POWER.
export const SHOT_POWER = 70;
/**
 * How much of his whole strength a shot has: a tap .66, a full gauge 1.38, more than twice as fast, and the last part of the gauge
 * counts most (the user's "슈팅 게이지 높을수록 공 더 빨리 가게", 2026-12-23; .66 to 1.04 in a straight line before).
 */
const powerK = (p) => 0.66 + 0.38 * p + 0.34 * p ** 3;
/**
 * Receive assist (2026-12-22): while a pass is on its way to the player a side steers he runs to meet it by himself
 * and the stick only says where he goes once he has it. (With the arrow of the pass still held he ran away from the
 * ball and nobody got it: next to no such pass arrived.) The hand has him back at his first touch, after this many
 * seconds - on a long pass once the ball should have been with him -, or when the stick is turned right round, away
 * from the ball. A stick at rest never steered him here.
 */
export const RECEIVE_S = 0.9;

/* ------------------------------------------------------------------ the leg and the moment it meets the ball */

/**
 * From the press to the ball leaving the foot (s, 2026-12-23; at once before). The act begins in the tick of the press,
 * so the player sees his man answer; the ball leaves when the boot is there, and the sound comes with it. A kick that has
 * begun is played: nobody takes the ball off him meanwhile, so a press right in front of a defender is worth what it was.
 * hands = a keeper's arm, or his drop kick.
 */
export const WINDUP = Object.freeze({ pass: 0.067, shot: 0.083, hands: 0.2 });
/** The ball must be this near (m) to be kicked; he turns to where he kicks it this fast (rad/s). */
const KICK_R = 1.35, TURN_IN = 20;
/** A ball higher than this (m) at the contact is volleyed (from HEAD_LOW on it is headed). */
const VOLLEY = 0.45;

/**
 * The spin the stick asks for (-1..1, + = towards larger y): nothing up to a plain diagonal, all of it when it is held right
 * across the way to the goal; the ball bends to the side the stick is held, as it does afterwards (bend).
 */
const crossed = (mx, my) => { const l = hyp(mx, my); return l > 0.3 ? Math.sign(my) * clamp((Math.abs(my) / l - 0.76) / 0.2, 0, 1) : 0; };
/** 감아차기 without that: round the keeper - it starts out wide and comes back into the corner on the side `up` (-1 | 1). */
const CURLED = 0.85;
const curlOf = (p, mx, my, up) => { const c = crossed(mx, my); return Math.abs(c) > 0.2 || !has(p, 'finesse') ? c : -up * CURLED; };

/** How far (rad) man p looks past the goal he shoots at. */
function offGoal(p) { const x = goalXOf(p.side) - p.x, y = MID_Y - p.y; return Math.acos(clamp((p.dx * x + p.dy * y) / (hyp(x, y) || 1), -1, 1)); }

/** The act of a kick at a ball this high. */
const bodyOf = (kind, z) => (z > HEAD_LOW ? 'header' : z > VOLLEY ? 'volley' : kind);

/**
 * Player i begins a kick. job = { how: 'pass' | 'through' | 'lob' | 'shot', mx, my (the stick), p (a shot's power 0..100),
 * wait (ticks he may still wait for a ball on its way: a first-time kick) }. With the ball at his foot it is settled at the
 * press whom it is for - the man who is marked -; a first-time kick finds him when it is played. A leg that is drawn back
 * already ('charge': the key was held) saves a pass its wind-up, so a short press of the one kick key passes when it is let go.
 */
export function startKick(st, i, job) {
  const me = st.players[i], b = st.ball, was = me.act;
  if (kicking(st, i)) return;   // one kick at a time
  const shot = job.how === 'shot', mine = b.owner === i, hands = mine && b.held > 0;
  const back = was && was.kind === 'charge' && !shot ? was.t : 0;
  const hit = Math.max(0, T(hands ? WINDUP.hands : shot ? WINDUP.shot : WINDUP.pass) - back);
  let dir, z = b.z;
  if (mine) { if (!shot) job.to = aimOf(st, i, job.mx, job.my); } else { const w = wayOf(st), t = comesIn(st, i); z = w.z[w.at(Number.isFinite(t) ? t : 0)]; job.first = 1; }
  if (shot) { dir = Math.atan2(MID_Y + cornerOf(job.my) - me.y, goalXOf(me.side) - me.x); job.turn = offGoal(me); }
  else if (job.to >= 0) dir = Math.atan2(st.players[job.to].y - me.y, st.players[job.to].x - me.x);
  else if (hyp(job.mx, job.my) > 0.3) dir = Math.atan2(job.my, job.mx);
  const plain = shot ? (Math.abs(curlOf(me, job.mx, job.my, 1)) > 0.3 ? 'finesse' : 'shot') : job.how === 'lob' ? 'long' : 'pass';
  const a = startAct(st, i, hands ? (job.how === 'lob' || shot ? 'punt' : 'throw') : bodyOf(plain, z), { dir, job, v: z > VOLLEY ? Math.round(z * 10) : 0 });
  a.len += hit - a.hit; a.hit = hit;
}

/** The kicks whose moment has come: the ball leaves the foot. */
export function strikes(st) {
  const b = st.ball;
  for (let i = 0; i < st.players.length; i++) {
    const p = st.players[i], a = p.act, job = a && a.job;
    if (!job) continue;
    if (b.owner !== i) {
      // the ball of a first-time kick may still be on its way to him; if it went elsewhere there is nothing to kick
      if (job.wait > 0 && b.owner < 0 && (b.to === i || job.jump)) job.wait -= 1; else a.job = null;
      continue;
    }
    if (job.jump) { a.job = null; continue; }                 // (it came down to his foot after all: he has it)
    turnTo(p, a.dir, TURN_IN * DT);
    // (until the next tick's turn, whoever is first in it; a ball that is still on its way to his foot he waits for)
    if (a.t < a.hit || (!job.first && hyp(b.x - p.x, b.y - p.y) > KICK_R)) { if (a.t >= a.hit) job.late = (job.late || 0) + 1; b.safe = Math.max(b.safe, 2); continue; }   // (late: a post may keep it from him, live-ball.js LATE_S)
    a.job = null;
    if (job.how === 'shot' && !b.held) shoot(st, i, job.mx, job.my, job.p, !!job.first, job.turn); else pass(st, i, job.mx, job.my, job.how === 'shot' ? 'lob' : job.how, job.to);
    if (p.act) p.act.dir = Math.atan2(b.vy, b.vx);
  }
}

/** Man p turns towards the way `dir` (rad), at most by `most`. */
function turnTo(p, dir, most) {
  const cur = Math.atan2(p.dy, p.dx);
  let d = dir - cur;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const a = cur + clamp(d, -most, most);
  p.dx = Math.cos(a); p.dy = Math.sin(a);
}

/**
 * The ball leaves man idx, from where it is. o = { vz, side, back (its spin), spot (into space: where it is meant to be met),
 * mx, my (the stick then), t (s until it is there, when that is known) }.
 */
export function release(st, idx, vx, vy, to, o = {}) {
  const b = st.ball, p = st.players[idx];
  Object.assign(b, { owner: -1, vx, vy, vz: o.vz || 0, to, last: idx, kick: idx, shot: -1, shotT: 0, thru: 0, thruT: 0, dead: 0, deadBy: -1, no: idx, noT: T(0.4), safe: 0, held: 0, born: st.tick, eye: rnd(st) - 0.5, spot: o.spot || null });
  b.spin.side = o.side || 0; b.spin.back = o.back || 0;
  turnTo(p, Math.atan2(vy, vx), 1);
  // rcv: how long the receive assist lasts (ticks), and the direction a stick must turn away from to call it off (live-move.js
  // receive); 0, 0: the first one it has. For a ball into space it lies across the stick, on the runner's side: neither a
  // stick held on nor one turned back towards the ball calls him off
  const m = to >= 0 ? st.players[to] : null;
  b.rcv = null;
  if (!m) return;
  b.rcv = { t: Math.max(T(RECEIVE_S), T(0.3) + Math.max(meeting(st, to).t, T(o.t || 0))), x: 0, y: 0 };
  if (b.spot) {
    const l = hyp(o.mx || 0, o.my || 0), k = l > 0.3 ? (o.mx * (b.spot.y - m.y) - o.my * (b.spot.x - m.x) >= 0 ? 1 : -1) / l : 0, d = hyp(b.x - m.x, b.y - m.y) || 1;
    b.rcv.x = k ? -o.my * k : (b.x - m.x) / d; b.rcv.y = k ? o.mx * k : (b.y - m.y) / d;
  }
}

/** The ball has left the foot of the man who kicked it: said with whom it is meant for. extra 1 = a kick-off. */
function kicked(st, name, extra = 0) {
  const b = st.ball;
  event(st, name, { actor: b.kick, other: b.to, power: hyp(b.vx, b.vy, b.vz) / HARD, extra });
}

/* ------------------------------------------------------------------ passes */

/** The speed a pass has when it is there (m/s): one to his feet, one he runs onto. */
const ARRIVE = (d) => Math.min(21, 16 + d * 0.15), ARRIVE_IN = [19, 16, 13, 10, 7.5, 6];
/** Further than this (m) a pass along the ground gets nowhere: it goes through the air. */
const GROUND = 34;
/** No pass finds a man further off than this (m); a keeper's arm throws as far as the second. */
const FAR = 60, ARM = 36;

/** A throw: the keeper's 긴 스로우, or the first pass of a 데드 볼 player after a kick-off. */
const throws = (st, idx) => {
  const me = st.players[idx];
  return (me.pos === 'GK' && has(me, 'gkthrow')) || (st.ball.dead > 0 && st.ball.deadBy === idx && has(me, 'deadball'));
};
/** Does a pass of man idx over d metres go through the air by itself? */
const flies = (st, idx, d) => d > GROUND || (throws(st, idx) ? d >= PS.throwMin : has(st.players[idx], 'long') && d >= PS.longMin);

/**
 * 패스 보정 (the user's "그리고 패스 보정 좀 있게", 2026-12-23): what a side played by hand is helped with; the computer's men are not.
 *   turn    the stick is read this wide (rad, .26 without): eight ways on a keyboard are 45 degrees apart
 *   shut    how much it counts against a man that somebody stands in the way to him (.45 without)
 *   sure    how much of the kick's error is left; the better man still passes better
 *   lead    a pass goes into space by itself only where no opponent can be at it so much (s) after it; else to his feet
 *   aside   along the grass the ball may go this far (m) to the side of him that is free
 */
const HELP = Object.freeze({ turn: 0.36, shut: 0.95, sure: 0.5, lead: 0.2, aside: [0, 0.9, -0.9, 1.8, -1.8, 2.6, -2.6] });
const helped = (st, side) => !st.ai[side];

/** How much room (m) a ball along the grass from the ball's place to (x, y) at v m/s leaves the nearest opponent who could step in. */
function roomTo(st, side, x, y, v) {
  const b = st.ball, d = hyp(x - b.x, y - b.y) || 1;
  let room = 3;
  for (let o = (1 - side) * N; o < (1 - side) * N + N; o++) {
    const q = st.players[o], sd = segDist(q.x, q.y, b.x, b.y, x, y);
    if (sd.u < 0.04 || q.out) continue;
    room = Math.min(room, sd.d - 3.2 * clamp((sd.u * d) / v - 0.2, 0, 1));
  }
  return room;
}

/**
 * Whom a pass of man idx finds with the stick at (mx, my), or -1: into space. The screen marks him before the press
 * (st.next), so nothing here is left to chance, and the direction decides: who stands nearest to it is meant. Only among men
 * within some 15 degrees of each other counts who is nearer and whether the way to him is free.
 */
export function aimOf(st, idx, mx, my) {
  const me = st.players[idx], sgn = sgnOf(me.side), len = hyp(mx, my), aimed = len > 0.3, far = st.ball.held > 0 && !throws(st, idx) ? ARM : FAR, help = helped(st, me.side);
  let best = -1, bestS = -Infinity;
  for (let j = me.side * N; j < me.side * N + N; j++) {
    if (j === idx || st.players[j].out) continue;
    const m = st.players[j], dx = m.x - me.x, dy = m.y - me.y, d = hyp(dx, dy);
    if (d < 3 || d > far) continue;
    let s;
    if (aimed) {
      const cos = (dx * mx + dy * my) / (d * len);
      if (cos < 0.45) continue;
      s = -Math.acos(Math.min(1, cos)) / (help ? HELP.turn : 0.26) - clamp((d - 12) * 0.012, 0, 0.45);
    } else {
      // no direction: ahead, about fourteen metres away
      s = sgn * dx * 0.05 - Math.abs(d - 14) * 0.03;
    }
    if (m.pos === 'GK') s -= aimed ? 0.5 : 1;
    // who stands in between (a ball that will fly does not mind)
    if (!flies(st, idx, d)) {
      for (let o = (1 - me.side) * N; o < (1 - me.side) * N + N; o++) {
        const q = st.players[o], sd = segDist(q.x, q.y, me.x, me.y, m.x, m.y);
        if (sd.d < 1.7 && sd.u > 0.08 && sd.u < 0.97) { s -= aimed ? (help ? HELP.shut : 0.45) : 1.6; break; }
      }
    }
    if (s > bestS) { bestS = s; best = j; }
  }
  return best;
}

/** How far a kick of this man goes astray (rad, one gauss): k = how much of it counts. */
const astray = (me, base, per) => base + (OVR_FX.top - Math.min(OVR_FX.top, me.ovr)) * per;

/** Is a ball that takes t s to roll to (x, y) there, and at every point on its way, `lead` s before the first opponent can be? */
function firstTo(st, side, x, y, t, lead) {
  const b = st.ball;
  for (let o = (1 - side) * N; o < (1 - side) * N + N; o++) {
    const q = st.players[o], top = maxSpeed(q);
    if (q.stun > 0 || q.out) continue;
    for (let u = 0.15; u < 1.01; u += 0.1) {
      // (it slows down as it rolls: the first half of its way takes less than half of its time; he runs on for a moment as he does)
      const px = b.x + (x - b.x) * u, py = b.y + (y - b.y) * u, ball = t * u * (0.7 + 0.3 * u);
      if (0.15 + Math.max(0, hyp(px - q.x - q.vx * 0.15, py - q.y - q.vy * 0.15) - 1.2) / top < ball + lead * u) return false;
    }
  }
  return true;
}

/**
 * The space in front of man j that a pass can be played into: { x, y, v (the ball's speed), t }, or null. It is as far as he
 * gets while the ball is on its way, on the way he runs - at the goal, when he stands -, free of opponents, and the keeper is
 * not there first. It takes him between `least` and `most` metres on, past the man who plays it; one who runs the other way
 * gets none (null). wary >= 0 (패스 보정): only where the ball is his so much (s) before any opponent could be at it, all along its way.
 */
function spaceFor(st, idx, j, least, most, wary = -1) {
  const b = st.ball, me = st.players[idx], m = st.players[j], sgn = sgnOf(me.side), sharp = has(me, 'sharp');
  const run = hyp(m.vx, m.vy), ahead = run > 3 && sgn * m.vx > 0.4 * run;
  if (sgn * m.vx < -3) return null;
  const ux = ahead ? m.vx / run : sgn * 0.98, uy = ahead ? m.vy / run : clamp((MID_Y - m.y) * 0.012, -0.2, 0.2), top = maxSpeed(m);
  // (who runs across is carried on a little that way before he can turn into it)
  const x0 = m.x + (ahead ? 0 : m.vx * 0.2), y0 = m.y + (ahead ? 0 : m.vy * 0.2);
  for (let L = most; L >= least; L--) {
    const x = x0 + ux * L, y = y0 + uy * L;
    if (fwdOf(me.side, x) > FIELD.w - 5 || y < 2.5 || y > FIELD.h - 2.5 || sgn * (x - me.x) < 3) continue;
    // he is there as the ball is (his first step takes him a moment): as quick a ball as that allows, and he can take
    const far = hyp(x - b.x, y - b.y), his = (ahead ? 0.1 : 0.3 + run * 0.015) + (L - 1) / top, k = sharp ? PS.sharpSpeed : 1;
    let v = 0, t = 0;
    for (const end of ARRIVE_IN) { ({ v, t } = rollFor(far, end)); if (his <= t / k + 0.25) break; }
    if (his > t / k + 0.25) continue;
    let free = true;
    for (let o = (1 - me.side) * N; free && o < (1 - me.side) * N + N; o++) {
      const q = st.players[o], d = hyp(q.x - x, q.y - y);
      free = q.pos === 'GK' ? 0.2 + (d - 1.5) / 7 > t / k : d >= (sharp ? PS.sharpGap : 3.5);
    }
    if (free && (wary < 0 || firstTo(st, me.side, x, y, t / k, wary))) return { x, y, v: v * k, t: t / k };
  }
  return null;
}

/** How a ball must leave `from` { x, y, z } to come down to height h at (x, y), kicked up at angle `up`: { vx, vy, vz, t }. */
function loft(from, x, y, h, up, back) {
  const far = hyp(x - from.x, y - from.y), ux = (x - from.x) / (far || 1), uy = (y - from.y) / (far || 1), c = Math.cos(up), s = Math.sin(up);
  let v = Math.sqrt((9.81 * far) / Math.max(0.2, Math.sin(2 * up))) * 1.08, r = null;
  for (let k = 0; k < 6; k++) {
    v = clamp(v, 4, 33);
    r = landing({ x: from.x, y: from.y, z: from.z, vx: ux * v * c, vy: uy * v * c, vz: v * s, back }, h);
    if (Math.abs(r.d - far) < 0.15) break;
    v *= clamp((far / Math.max(0.5, r.d)) ** 0.62, 0.6, 1.6);
  }
  return { vx: ux * v * c, vy: uy * v * c, vz: v * s, t: r.t };
}

/** Is this man out on a wing, near their goal line? A ball in the air from there to a man in the box is a cross: it comes at the height of his head. */
const wide = (p) => fwdOf(p.side, p.x) > FIELD.w - 36 && Math.abs(p.y - MID_Y) > 13;
const inBox = (side, m) => fwdOf(side, m.x) > FIELD.w - 21 && Math.abs(m.y - MID_Y) < 16;

/** Man idx plays the ball to a team-mate: how = the key ('pass', 'through', 'lob'), to = whom, when that was settled at the press. */
export function pass(st, idx, mx, my, how = 'pass', to) {
  const b = st.ball, me = st.players[idx], sgn = sgnOf(me.side), len = hyp(mx, my), aimed = len > 0.3;
  const hands = b.held > 0, thrown = throws(st, idx), sharp = has(me, 'sharp'), head = !hands && b.z > HEAD_LOW;
  const best = to >= 0 ? to : aimOf(st, idx, mx, my);
  if (hands) b.z = Math.max(b.z, how === 'lob' ? 0.5 : b.z);
  const from = { x: b.x, y: b.y, z: b.z };
  if (best < 0) {
    // nobody that way: the ball is played into the space the stick points at (or ahead)
    const ux = aimed ? mx / len : sgn, uy = aimed ? my / len : 0, far = Math.min(how === 'lob' ? 24 : 22, toBoards(b.x, b.y, ux, uy) - 1);
    if (how === 'lob' || hands || head) { const o = loft(from, b.x + ux * far, b.y + uy * far, 0, 0.42, 0.3); release(st, idx, o.vx, o.vy, -1, { vz: o.vz, back: 0.3 }); } else { const { v } = rollFor(Math.max(4, far), 9); release(st, idx, ux * v, uy * v, -1); }
    kicked(st, hands ? (how === 'lob' ? 'punt' : 'throw') : how === 'lob' ? 'lob' : 'pass');
    return;
  }
  const m = st.players[best], d0 = hyp(m.x - b.x, m.y - b.y);
  const help = helped(st, me.side), sure = help ? HELP.sure : 1, err = sure * astray(me, 0.016, OVR_FX.passErr) * gauss(st) * (sharp ? PS.sharpErr : 1) * (head ? 1.6 : 1);
  st.ctl[me.side] = best;
  // 스루 패스 (the user's "스루 패스도 되게", 2026-12-20): the ball goes into the space in front of him and he runs onto it. It has a
  // key, and goes far then; a pass does it by itself, a few steps ahead of him and more when he is on the run, when the stick
  // points forward at a man ahead of me and the space in front of him is free
  const through = how === 'through' || (how === 'pass' && !flies(st, idx, d0) && aimed && sgn * (m.x - me.x) > 2 && (sgn * mx) / len > 0.25);
  const s = through && !hands && !head && m.pos !== 'GK' ? (how === 'through' ? spaceFor(st, idx, best, 3, 14) : spaceFor(st, idx, best, 4, hyp(m.vx, m.vy) > 3 ? 10 : 7, help ? HELP.lead : -1)) : null;
  if (s) {
    const ang = Math.atan2(s.y - b.y, s.x - b.x) + sure * astray(me, 0.012, OVR_FX.thruErr) * gauss(st) * (sharp ? PS.sharpErr : 1);
    release(st, idx, Math.cos(ang) * s.v, Math.sin(ang) * s.v, best, { spot: { x: s.x, y: s.y }, mx, my, t: s.t });
    kicked(st, 'through');
    psFx(st, idx, 'sharp');
    return;
  }
  // through the air: the lob, whatever leaves a keeper's hands, a pass that is too far for the grass, a 긴 패스, a 데드 볼
  if (how === 'lob' || hands || flies(st, idx, d0)) { loftTo(st, idx, best, how, err); return; }
  // along the grass, to where he will be: he comes at a ball that is meant for him, so not all of his way counts
  let r = rollFor(d0, ARRIVE(d0)), x = m.x, y = m.y;
  for (let k = 0; k < 2; k++) {
    x = clamp(m.x + m.vx * r.t * 0.8, 1, FIELD.w - 1); y = clamp(m.y + m.vy * r.t * 0.8, 1, FIELD.h - 1);
    const d = hyp(x - b.x, y - b.y);
    r = rollFor(d, ARRIVE(d));
  }
  if (help && !head) {
    const d = hyp(x - b.x, y - b.y) || 1, nx = -(y - b.y) / d, ny = (x - b.x) / d;
    let most = -Infinity, at = 0;
    for (const a of HELP.aside) { const q = Math.min(1.6, roomTo(st, me.side, x + nx * a, y + ny * a, r.v)) - 0.3 * Math.abs(a); if (q > most + 1e-9) { most = q; at = a; } }
    x = clamp(x + nx * at, 1, FIELD.w - 1); y = clamp(y + ny * at, 1, FIELD.h - 1);
  }
  const v = r.v * (sharp ? PS.sharpSpeed : 1) * (1 + 0.04 * gauss(st)), ang = Math.atan2(y - b.y, x - b.x) + err;
  release(st, idx, Math.cos(ang) * v, Math.sin(ang) * v, best, { vz: head ? 1 : 0 });
  kicked(st, 'pass');
  psFx(st, idx, 'sharp');
}

/** A pass through the air to man j. */
function loftTo(st, idx, j, how, err) {
  const b = st.ball, me = st.players[idx], m = st.players[j], hands = b.held > 0, thrown = throws(st, idx), from = { x: b.x, y: b.y, z: b.z };
  const d0 = hyp(m.x - b.x, m.y - b.y), cross = !hands && wide(me) && inBox(me.side, m);
  // how steeply: a lob is lifted over somebody, a long ball and a throw go there straight, a cross is whipped in
  const punt = hands && how === 'lob';
  // (flatter and so harder, there a quarter sooner, since the user's "공중볼 더 빠르게가게", 2026-12-23: .44, .72, .34 .. .6, .5 .. .74 and .46 .. .62 before)
  const up = cross ? 0.3 : punt ? 0.5 : hands ? (d0 < 14 ? 0.18 : clamp(0.24 + (d0 - 14) * 0.004, 0.24, 0.4)) : how === 'lob' ? clamp(0.6 - d0 * 0.007, 0.32, 0.54) : clamp(0.4 - (d0 - 18) * 0.004, 0.28, 0.4);
  const h = cross ? 1.75 : 0.8, back = cross ? 0.1 : hands ? 0.1 : how === 'lob' ? 0.35 : 0.2;
  let o = loft(from, m.x, m.y, h, up, back), x = m.x, y = m.y;
  for (let k = 0; k < 2; k++) {
    x = clamp(m.x + m.vx * o.t * 0.7, 1.5, FIELD.w - 1.5); y = clamp(m.y + m.vy * o.t * 0.7, 1.5, FIELD.h - 1.5);
    o = loft(from, x, y, h, up, back);
  }
  const len = 1 + 0.022 * gauss(st) * (thrown ? 0.5 : 1), c = Math.cos(err * 0.7) * len, s = Math.sin(err * 0.7) * len;
  release(st, idx, o.vx * c - o.vy * s, o.vx * s + o.vy * c, j, { vz: o.vz * len, back, t: o.t + 0.3 });
  kicked(st, hands ? (punt ? 'punt' : 'throw') : how === 'lob' ? 'lob' : 'long');
  psFx(st, idx, thrown ? (me.pos === 'GK' && has(me, 'gkthrow') ? 'gkthrow' : 'deadball') : 'long');
}

/** How far it is from (x, y) to the boards that way (m). */
function toBoards(x, y, ux, uy) {
  const a = ux > 0 ? (FIELD.w - x) / ux : ux < 0 ? -x / ux : Infinity, b = uy > 0 ? (FIELD.h - y) / uy : uy < 0 ? -y / uy : Infinity;
  return Math.min(a, b);
}

/**
 * The kick-off (the user's "킥오프시 무조건 뒤로 보내게", 2026-12-20): the kicker does not choose, the ball always goes
 * back to a team-mate behind him - a midfielder about ten metres away when there is one -, who is the player his
 * side steers from then on. A 데드 볼 player who receives it has his special first kick, as the kicker had before.
 */
export function kickBack(st) {
  const b = st.ball;
  const k = b.owner;
  if (k < 0) return;
  const me = st.players[k];
  const sgn = sgnOf(me.side);
  let best = -1, bestS = Infinity;
  for (let j = me.side * N; j < me.side * N + N; j++) {
    const m = st.players[j];
    if (j === k || m.pos === 'GK' || m.out) continue;
    if (-sgn * (m.x - me.x) < 2) continue;   // not behind the kicker
    const sc = Math.abs(hyp(m.x - me.x, m.y - me.y) - 11) + (m.pos === 'MF' ? 0 : 3);
    if (sc < bestS) { bestS = sc; best = j; }
  }
  if (best < 0) { release(st, k, -sgn * rollFor(12, 5).v, 0, -1); kicked(st, 'pass', 1); return; }   // nobody there: straight back
  const m = st.players[best], dx = m.x - b.x, dy = m.y - b.y, d = hyp(dx, dy), { v } = rollFor(d, 13);
  release(st, k, (dx / d) * v, (dy / d) * v, best);
  st.ctl[me.side] = best;
  st.koTo = best;
  kicked(st, 'pass', 1);
}

/* ------------------------------------------------------------------ shots */

/** How far from the middle of the goal the stick aims (m): into its corner, a metre and a bit inside the post. */
const CORNER = GOAL_HALF - 0.8;
const cornerOf = (my) => (Math.abs(my) > 0.3 ? Math.sign(my) * CORNER * clamp(Math.abs(my) / 0.6, 0, 1) : 0);
/** Inside AIM_RANGE the middle of the ball never comes nearer to a post than this, nor higher than that (m). */
const INSIDE = 0.4, UNDER = 2.0;
/** So far (m) beside a keeper who stands right in front of him he puts the ball when the stick names no corner. */
const ROUND = 1.5;
/** An opponent this near (m) makes a shot hurried. */
const PRESSED = 2;
/**
 * How far a shot goes astray (rad, one gauss): so much, and so much more for every OVR point under OVR_FX.top. It is what a man
 * who stands still and has nobody near him does; shoot() says what makes it worse.
 */
const SPREAD = [0.006, 0.0012], INWARD = 0.4;
/** How a full blow of an 85 leaves the foot (m/s), and the least and the most of anybody. */
const BLOW = 37, BLOW_LO = 31, BLOW_HI = 44;

/** How a ball must leave `from` at speed v, with this spin, to pass the goal line at y = ty at height tz (0: along the grass): { vx, vy, vz, z (what it comes to), y }. */
function aimAt(from, gx, ty, tz, v, side, back) {
  const s = Math.sign(gx - from.x) || 1, dx = Math.max(0.05, Math.abs(gx - from.x)), low = tz <= 0 && from.z < 0.05;
  const want = Math.atan2(ty - from.y, dx), t0 = hyp(dx, ty - from.y) / (v * 0.92);
  let yaw = want, vz = low ? 0 : (tz - from.z + 0.5 * 9.81 * t0 * t0) / t0, o = null, r = null;
  for (let k = 0; k < 6; k++) {
    vz = clamp(vz, -0.6 * v, 0.8 * v);
    const vh = Math.sqrt(v * v - vz * vz);
    o = { x: from.x, y: from.y, z: from.z, vx: s * Math.cos(yaw) * vh, vy: Math.sin(yaw) * vh, vz, side, back };
    r = crossing(o, gx);
    if (!r) return o;
    if (Math.abs(r.y - ty) < 0.02 && (low || Math.abs(r.z - tz) < 0.03)) break;
    yaw = clamp(yaw + want - Math.atan2(r.y - from.y, dx), -1.54, 1.54);
    if (!low) vz += (tz - r.z) / Math.max(0.05, r.t);
  }
  return o;
}

/** So near (m) to the way of a shot the keeper is in its way. */
const LANE = 3.2;
/** The chip over a keeper who has come out: how it must leave to pass `over` metres high above him and still drop into the goal; null when there is no such way. */
function chipOver(from, gx, ty, dk, over) {
  const D = hyp(gx - from.x, ty - from.y), ux = (gx - from.x) / D, uy = (ty - from.y) / D, back = 0.4;
  let H = over - from.z, h = 0.9 - from.z, o = null;
  for (let k = 0; k < 5; k++) {
    // the parabola through the foot, the place above him and the place in the goal
    const a = (H - (h * dk * dk) / (D * D)) / (dk * (1 - dk / D)), c = (a * D - h) / (D * D);
    if (!(c > 0) || a > 2.6) return null;
    const vh = Math.sqrt(9.81 / (2 * c));
    o = { x: from.x, y: from.y, z: from.z, vx: ux * vh, vy: uy * vh, vz: a * vh, back };
    const z1 = heightAt(o, dk), end = crossing(o, gx);
    if (!end) return null;
    if (Math.abs(z1 - over) < 0.08 && end.z < 1.9) return o;
    H += over - z1; h += clamp(0.9 - end.z, -1, 1);
  }
  const end = crossing(o, gx);
  return end && end.z < 2 && heightAt(o, dk) > over - 0.35 ? o : null;
}
/** By how much (m) a chip o stays out of reach of the keeper q, who reads it late and has to get back: sideways at a run, straight back at half of it. */
function beats(o, gx, q) {
  const s = Math.sign(gx - o.x);
  let least = Infinity;
  trace(o, gx, (w, t) => {
    if (w.z > 2.65) return;
    const dx = (w.x - q.x) * s, dy = w.y - q.y, d = hyp(dx, dy);
    least = Math.min(least, d - (t < 0.45 ? 1.6 : 2 + (t - 0.45) * (8 - 4 * clamp(dx / (d || 1) / 0.8, 0, 1))));
  });
  return least;
}

/**
 * Man idx shoots: the stick (mx, my) picks the corner and, held right across, bends the ball into it; pw = the gauge, 0..100;
 * first = it was not at his foot before; turn = how far from the goal he looked when he began it. From inside AIM_RANGE it is on target whatever happens: a body turned away, an
 * opponent at his shirt, a bouncing ball or a blow with all his might only make it weaker or place it less well.
 */
export function shoot(st, idx, mx, my, pw = SHOT_POWER, first = false, turn = 0) {
  const b = st.ball, me = st.players[idx], sgn = sgnOf(me.side), gx = goalXOf(me.side), from = { x: b.x, y: b.y, z: b.z };
  const p = clamp(Number.isFinite(pw) ? pw : SHOT_POWER, 0, 100) / 100, gk = st.players[keeperOf(st, 1 - me.side)];
  const fine = has(me, 'finesse'), dead = b.dead > 0 && b.deadBy === idx && has(me, 'deadball');
  const header = b.z > HEAD_LOW, volley = !header && b.z > VOLLEY, dx = Math.max(0.3, Math.abs(gx - b.x)), outside = Math.abs(gx - me.x) > FIELD.boxX;
  // what makes it a poor one
  let near = Infinity;
  for (let o = (1 - me.side) * N; o < (1 - me.side) * N + N; o++) { const q = st.players[o]; if (q.pos !== 'GK' && q.stun <= 0) near = Math.min(near, hyp(q.x - me.x, q.y - me.y)); }
  // (on the turn he has no footing yet, wherever he looks by now; his head turns to the goal more easily than his hips)
  const turned = (header ? 0.35 : 1) * clamp((Math.max(offGoal(me), 0.8 * turn) - 1) / 1.6, 0, 1), pressed = near < PRESSED ? 1 : 0;
  const poor = 0.6 * pressed + 0.8 * turned + 0.9 * clamp((hyp(me.vx, me.vy) - 4) / 6, 0, 1) + (first && !header ? 0.3 : 0) + (volley || header ? 0.4 : 0) + 0.4 * clamp((p - 0.85) / 0.15, 0, 1), wild = 1 + 1.4 * poor;
  const v = clamp(BLOW + (me.ovr - 85) * OVR_FX.shotSpeed, BLOW_LO, BLOW_HI) * powerK(header ? Math.max(p, 0.5) : p) * (1 - 0.12 * pressed - 0.12 * turned) * (header ? 0.66 : 1)
    * (has(me, 'power') ? (outside ? PS.powerSpeed : PS.powerIn) : 1) * (fine ? PS.finesseSpeed : 1) * (dead ? PS.deadSpeed : 1);
  // where to: the corner the stick points at; without one somewhere away from the keeper, and that is no corner - but for 감아차기
  const aimed = Math.abs(my) > 0.3, away = gk.y > MID_Y ? -1 : 1, curl = header ? 0 : curlOf(me, mx, my, aimed ? Math.sign(my) : away);
  // (the poorer the moment, the less of the corner he finds: 감아차기 more of it than others)
  const finds = 1 - Math.min(0.5, INWARD * poor * (fine ? 0.4 : 1));
  // (with the keeper right in front of him he sees himself that it has to go round his body)
  const round = clamp((ROUND * hyp(gx - b.x, MID_Y - b.y)) / Math.max(1, hyp(gk.x - b.x, gk.y - b.y)), 4.4, 6.6);
  let ty = MID_Y + (aimed ? cornerOf(my) * (fine ? (GOAL_HALF - PS.finessePost) / CORNER : 1) * finds : away * (fine ? (7.3 + (rnd(st) - 0.5)) * finds : round + (rnd(st) - 0.5) * 2));
  const far = hyp(dx, ty - b.y), sure = hyp(gx - b.x, MID_Y - b.y) <= AIM_RANGE || dead, off = far * astray(me, SPREAD[0], SPREAD[1]) * gauss(st) * wild * (fine ? PS.finesseErr : 1);
  ty += off * (aimed ? 1 : 0.7);
  if (sure) {
    // from the side of the goal the near post is in the way: past it, on its inner side
    const s = b.y < MID_Y ? -1 : 1, off = (b.y - MID_Y) * s - GOAL_HALF, R = FRAME_R + BALL_R + 0.06;
    const edge = off > -0.3 ? Math.max(0, dx * Math.tan(Math.atan2(off - FRAME_R, dx) + Math.asin(clamp(R / hyp(dx, off - FRAME_R), 0, 0.99))) - off) : 0;
    const lo = FIELD.gy0 + Math.min(INSIDE + (s < 0 ? edge : 0), GOAL_HALF), hi = FIELD.gy1 - Math.min(INSIDE + (s > 0 ? edge : 0), GOAL_HALF);
    // (what would go past comes in as far inside: no heap of balls at the post)
    if (ty < lo) ty = Math.min(hi, 2 * lo - ty); else if (ty > hi) ty = Math.max(lo, 2 * hi - ty);
    ty = clamp(ty, lo, hi);
  }
  // how high: a tap goes along the grass, half the gauge low and hard, a full one under the bar
  let tz = p < 0.25 && !volley ? 0 : 0.2 + 1.3 * p * p + gauss(st) * (0.16 + 0.3 * p) * wild;
  if (header) tz = 0.35 + rnd(st) * 0.9;
  if (tz > 0 || b.z >= 0.05) tz = clamp(tz, 0.12, sure ? UNDER : 5);
  const side = sgn * curl;   // (spin + bends to larger y only on the way to larger x)
  // a keeper who has come out and stands in its way: 칩 슛 goes over him at any strength, everybody else's does with a soft tap
  const dk = hyp(gk.x - b.x, gk.y - b.y), lifts = has(me, 'chip');
  let chip = null;
  if (!header && dk > 2 && dk < (lifts ? PS.chipR : 16) && (lifts || p < 0.25) && segDist(gk.x, gk.y, b.x, b.y, gx, ty).d < LANE) {
    // past his shoulder on the side he shoots to, or right over his head: whatever he is furthest from getting back to. Who
    // aims at a corner chips only when that is clearly out of his reach; without the style the touch is not so sure: too low
    const short = lifts ? 0 : Math.abs(gauss(st)) * 0.7;
    let most = aimed ? 0.5 : 0.25;
    for (const y of [6.5, 4, 1.5]) for (const over of [2.4, 2.9, 3.5]) {
      const ay = MID_Y + (aimed ? Math.sign(my) : away) * y, o = chipOver(from, gx, ay, dk + 0.4, over), by = o ? beats(o, gx, gk) : 0;
      if (by <= most || !scores(o, gx)) continue;
      const low = short ? chipOver(from, gx, ay, dk + 0.4, over - short) : o;
      if (low && scores(low, gx)) { most = by; chip = low; }
    }
  }
  let o = chip || aimAt(from, gx, ty, tz, v, side, 0);
  // tried out before it is played: from the side of the goal, or from too near, not every bend and height gets there. Then less
  // of a bend, then none, then lower and further round the near post
  if (sure) {
    const s = b.y < MID_Y ? 1 : -1;
    for (const [bend, y, z] of [[1, ty, tz], [0.5, ty, tz], [0, ty, tz], [0, MID_Y + (ty - MID_Y) * 0.6, Math.min(tz, 1)], [0, MID_Y + s * 3, Math.min(tz, 0.8)], [0, MID_Y + s * 6.5, Math.min(tz, 0.6)], [0, MID_Y + s * 1, 0.3]]) {
      if (scores(o, gx)) break;
      o = aimAt(from, gx, y, z, v, side * bend, 0);
    }
  }
  release(st, idx, o.vx, o.vy, -1, { vz: o.vz, side: o.side || 0, back: o.back || 0 });
  // a shot from right in front of a defender goes through him (the user's "상대 수비랑 매우 가까울때 슛하면 상대수비
  // 관통하게"): the outfield opponents within PIERCE_R of the shooter cannot stop this ball for PIERCE_S seconds
  let thru = 0;
  for (let i = (1 - me.side) * N; i < (1 - me.side) * N + N; i++) { const q = st.players[i]; if (q.pos !== 'GK' && hyp(q.x - me.x, q.y - me.y) <= PIERCE_R) thru |= 1 << i; }
  b.thru = thru; b.thruT = thru ? T(PIERCE_S) : 0;
  b.shot = idx; b.shotT = T(2.5);
  kicked(st, chip ? 'chip' : header ? 'header' : volley ? 'volley' : Math.abs(curl) > 0.3 ? 'finesse' : has(me, 'power') && outside ? 'power' : 'shot');
  psFx(st, idx, chip && 'chip', !chip && 'finesse', outside && 'power', dead && 'deadball');
}

/** So long (s) after a shot the stick still bends it, and how fast its spin can change (of all there is, a second). */
const BEND_S = 0.33, BEND_K = 5;
/**
 * The bend a thumb still gives a shot that has left the foot: the stick held right across its way (a diagonal, still held from
 * the aiming, does nothing). It never takes a shot off its target that was on it.
 */
export function bend(st, ins) {
  const b = st.ball;
  if (b.owner >= 0 || b.shot < 0 || b.last !== b.shot || (st.tick - b.born) * DT > BEND_S) return;
  const me = st.players[b.shot], inp = ins[me.side], v = hyp(b.vx, b.vy), l = hyp(inp.mx, inp.my);
  if (st.ai[me.side] || l < 0.5 || v < 8) return;
  const across = (b.vx * inp.my - b.vy * inp.mx) / (v * l), much = clamp((Math.abs(across) - 0.76) / 0.2, 0, 1);
  if (!much) return;
  const was = b.spin.side, gx = goalXOf(me.side), on = (o) => { const r = crossing(o, gx); return !!r && r.y > FIELD.gy0 + INSIDE && r.y < FIELD.gy1 - INSIDE && scores(o, gx); };
  const now = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, side: was, back: b.spin.back }, aimed = on(now);
  now.side = clamp(was + Math.sign(across) * much * BEND_K * DT, -1, 1);
  if (aimed && !on(now)) return;
  b.spin.side = now.side;
}

/* ------------------------------------------------------------------ headers */

/**
 * Does man i go with his head for a ball z metres high (foe: the other side played it)? Who is steered does when a kick is
 * pressed. Who is led: for every ball too high for his chest, at the goal, and to clear his own.
 */
export function heads(st, i, z, foe) {
  const p = st.players[i];
  if (kicking(st, i)) return true;
  if (!st.ai[p.side] && st.ctl[p.side] === i) return false;
  if (z > CHEST) return true;
  return atGoal(p) || (foe && fwdOf(p.side, p.x) < 34);
}
const atGoal = (p) => hyp(goalXOf(p.side) - p.x, MID_Y - p.y) < 17;

/** Man i is under a high ball: he heads it, where he was told to or where it helps. */
export function head(st, i) {
  const b = st.ball, p = st.players[i], a = p.act, job = a && a.job, side = p.side, sgn = sgnOf(side), v = Math.round(clamp(b.z, 0, 3) * 10);
  if (job) { a.job = null; a.t = a.hit; a.kind = 'header'; a.v = v; } else startAct(st, i, 'header', { t: ACTS.header.hit, v });
  st.ctl[side] = i;
  b.last = i; b.dead = 0;
  if (job ? job.how === 'shot' : atGoal(p)) shoot(st, i, job ? job.mx : 0, job ? job.my : 0, job ? job.p : SHOT_POWER, true);
  else if (job && job.how !== 'clear') pass(st, i, job.mx, job.my, 'pass');
  else if (fwdOf(side, p.x) < 34) {
    // cleared: far and wide, away from the goal
    const ang = Math.atan2((p.y < MID_Y ? -1 : 1) * (0.5 + 0.5 * rnd(st)), sgn);
    release(st, i, Math.cos(ang) * 13, Math.sin(ang) * 13, -1, { vz: 5.5 });
    kicked(st, 'pass');
  } else pass(st, i, sgn, 0, 'pass');
  p.act.dir = Math.atan2(b.vy, b.vx);
}

/**
 * 점프: a hand's man goes up for a high ball (the kick key while a ball that is nobody's is in the air near him: the user's "헤딩도 되게하고
 * 수비시 스페이스바 누르면 점프되게 (단 공중볼 일때만)", 2026-12-23). The press is answered at once, and he leaves the ground so that he is up when the
 * ball is there: at most JUMP_S ahead, and no further from him than he gets to on his way (JUMP_V m/s). A ball he cannot get to he jumps
 * at all the same (within AIR_R). In the air he is not steered. how: 'pass' or 'shot'; at their goal it is a shot anyway, and
 * before his own, without a direction, he clears it. Returns whether he jumps.
 */
const GLIDE = 3, JUMP_S = 0.6, JUMP_V = 9, AIR_R = 12, LANDS_S = 0.32, SOONEST_S = 0.1;
export function jump(st, i, job) {
  const b = st.ball, p = st.players[i], at = highBall(st, i);
  if (!at) return false;
  const { t, x, y, z } = at, own = fwdOf(p.side, p.x) < 34 && hyp(job.mx, job.my) < 0.3;
  const how = job.how === 'shot' || atGoal(p) ? 'shot' : own ? 'clear' : 'pass', d = hyp(x - p.x, y - p.y);
  const a = startAct(st, i, 'header', { hit: t, len: t + LANDS_S, v: Math.round(z * 10), hold: true, dir: Math.atan2(b.y - p.y, b.x - p.x), job: { how, mx: job.mx, my: job.my, p: job.p, jump: 1, wait: T(t + 0.14) } });
  a.job.to = -1;
  // his run-up: as far as the ball needs him, and what is left of his own way when it does not come to him
  if (at.reach) { const g = (1 - Math.exp(-GLIDE * t)) / GLIDE, v = Math.min(JUMP_V, Math.max(0, d - 0.35) / g); p.vx = d > 0.35 ? ((x - p.x) / d) * v : 0; p.vy = d > 0.35 ? ((y - p.y) / d) * v : 0; }
  p.lunge = 0;
  st.swT[p.side] = Math.max(st.swT[p.side], T(t + LANDS_S));   // (he stays my man until he is down again)
  return true;
}
/** A ball in the air he gets his head to. */
export const soars = (st, i) => { const at = highBall(st, i); return !!at && at.reach; };
/** The high ball man i can go up for: { t (s), x, y, z (where he meets it), reach (he gets there) }, or null when there is none near him. */
export function highBall(st, i) {
  const b = st.ball, p = st.players[i];
  if (b.owner >= 0 || p.pos === 'GK' || b.no === i || busy(p)) return null;
  const w = wayOf(st), top = JUMP_TOP - 0.15;
  let best = null, near = Infinity;
  for (let k = T(SOONEST_S); k <= T(JUMP_S); k++) {
    const j = w.at(k), z = w.z[j], t = k * DT, d = hyp(w.x[j] - p.x, w.y[j] - p.y);
    if (z <= HEAD_LOW + 0.1 || z >= top) continue;
    const over = d - JUMP_R * 0.6 - (JUMP_V * (1 - Math.exp(-GLIDE * t))) / GLIDE;
    // the first moment he can be there; of those the one that asks least of him within a tenth of a second
    if (over <= 0) { if (!best) best = { t, x: w.x[j], y: w.y[j], z, reach: true, d }; else if (t - best.t0 < 0.1 && d < best.d) Object.assign(best, { t, x: w.x[j], y: w.y[j], z, d }); best.t0 ??= t; } else near = Math.min(near, over);
  }
  if (best) return best;
  // too high still, or a step too far: he jumps, and it goes past him
  const up = b.z > HEAD_LOW, d = hyp(b.x - p.x, b.y - p.y);
  return (up && d < AIR_R) || near < 1.5 ? { t: 0.24, x: b.x, y: b.y, z: Math.min(2.4, Math.max(b.z, 1.9)), reach: false } : null;
}
