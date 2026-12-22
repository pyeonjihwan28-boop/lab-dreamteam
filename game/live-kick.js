// live-kick.js - what a kick does: the wind-up of the leg and the moment it meets the ball, whom a pass finds and how,
// where a shot goes and how hard, and the kick-off. The ball's way from there on is live-ball.js.

import { FIELD, GOAL_HALF, HARD, MID_Y, N, OVR_FX, PS, T, clamp, event, fwdOf, gauss, goalXOf, has, hyp, keeperOf, kicking, psFx, rnd, segDist, sgnOf, startAct, worldX } from './live-base.js';
import { fly, meeting } from './live-ball.js';
import { ACTS } from './live-words.js';

// shots (2026-12-20): on target for sure from inside AIM_RANGE metres; opponents within PIERCE_R metres of the shooter
// cannot stop the ball for PIERCE_S seconds
export const AIM_RANGE = 30;
export const PIERCE_R = 2.6;
export const PIERCE_S = 0.45;
// the shot gauge (the user's "슛 게이지하고드리블 게이지 보이게", 2026-12-20): a shot comes with a power 0..100 (`p` in
// the input, how long the key was held); its speed is 0.88 (power 0) to 1.05 (power 100) times the player's own. A
// shot without a power (the computer's, an older page's) has SHOT_POWER, which is the speed shots had before.
export const SHOT_POWER = 70;
/**
 * Receive assist (2026-12-22): while a pass is on its way to the player a side steers he runs to meet it by himself
 * and the stick only says where he goes once he has it. (With the arrow of the pass still held he ran away from the
 * ball and nobody got it: next to no such pass arrived.) The hand has him back at his first touch, after this many
 * seconds - on a long pass once the ball should have been with him -, or when the stick is turned right round, away
 * from the ball. A stick at rest never steered him here.
 */
export const RECEIVE_S = 0.9;
const powerK = (pw) => 0.88 + 0.17 * (clamp(Number.isFinite(pw) ? pw : SHOT_POWER, 0, 100) / 100);

/* ------------------------------------------------------------------ the leg and the moment it meets the ball */

/**
 * From the press to the ball leaving the foot (s, 2026-12-23; at once before). The act begins in the tick of the press,
 * so the player sees his man answer; the ball leaves when the boot is there, and the sound comes with it. A kick that has
 * begun is played: nobody takes the ball off him meanwhile, so a press right in front of a defender is worth what it was.
 */
export const WINDUP = Object.freeze({ pass: 0.067, shot: 0.083 });

/**
 * Player i begins a kick. job = { how: 'pass' | 'through' | 'lob' | 'shot', mx, my (the stick), p (a shot's power 0..100),
 * wait (ticks he may still wait for a ball on its way: a first-time kick) }. The target is found when the ball leaves,
 * the direction is the stick's at the press. A leg that is drawn back already ('charge': the key was held) saves a
 * pass its wind-up, so a short press of the one kick key passes when it is let go, as before.
 */
export function startKick(st, i, job) {
  const me = st.players[i], was = me.act;
  if (kicking(st, i)) return;   // one kick at a time
  const shot = job.how === 'shot';
  const back = was && was.kind === 'charge' && !shot ? was.t : 0;
  const hit = Math.max(0, T(shot ? WINDUP.shot : WINDUP.pass) - back);
  const dir = hyp(job.mx, job.my) > 0.3 ? Math.atan2(job.my, job.mx) : shot ? Math.atan2(MID_Y - me.y, goalXOf(me.side) - me.x) : undefined;
  const a = startAct(st, i, shot ? (has(me, 'finesse') ? 'finesse' : 'shot') : job.how === 'lob' ? 'long' : 'pass', { dir, job });
  a.len += hit - a.hit; a.hit = hit;
}

/** The kicks whose moment has come: the ball leaves the foot. */
export function strikes(st) {
  const b = st.ball;
  for (let i = 0; i < st.players.length; i++) {
    const a = st.players[i].act, job = a && a.job;
    if (!job) continue;
    if (b.owner !== i) {
      // the ball of a first-time kick may still be on its way to him; if it went elsewhere there is nothing to kick
      if (job.wait > 0 && b.owner < 0 && b.to === i) job.wait -= 1; else a.job = null;
      continue;
    }
    if (a.t < a.hit) { b.safe = Math.max(b.safe, 2); continue; }   // (until the next tick's turn, whoever is first in it)
    a.job = null;
    // (one pass so far: 'through' and 'lob' play it too)
    if (job.how === 'shot') shoot(st, i, job.mx, job.my, job.p); else pass(st, i, job.mx, job.my);
    st.players[i].act.dir = Math.atan2(b.vy, b.vx);
  }
}

/* ------------------------------------------------------------------ the kicks */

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
    if (j === k || m.pos === 'GK') continue;
    if (-sgn * (m.x - me.x) < 2) continue;   // not behind the kicker
    const sc = Math.abs(hyp(m.x - me.x, m.y - me.y) - 11) + (m.pos === 'MF' ? 0 : 3);
    if (sc < bestS) { bestS = sc; best = j; }
  }
  if (best < 0) { release(st, k, -sgn * 14, 0, -1); kicked(st, 'pass', 1); return; }   // nobody there: straight back
  const m = st.players[best];
  const d = hyp(m.x - me.x, m.y - me.y);
  const v = clamp(9 + d * 0.72, 12, 25);
  release(st, k, ((m.x - me.x) / d) * v, ((m.y - me.y) / d) * v, best);
  st.ctl[me.side] = best;
  st.koTo = best;
  kicked(st, 'pass', 1);
}

/** The ball has left the foot of the man who kicked it: said with whom it is meant for. extra 1 = a kick-off. */
function kicked(st, name, extra = 0) {
  const b = st.ball;
  event(st, name, { actor: b.kick, other: b.to, power: hyp(b.vx, b.vy) / HARD, extra });
}

export function release(st, idx, vx, vy, to) {
  const b = st.ball;
  const p = st.players[idx];
  b.owner = -1; b.vx = vx; b.vy = vy; b.to = to; b.last = idx; b.kick = idx; b.shot = -1; b.shotT = 0; b.thru = 0; b.thruT = 0; b.air = 0; b.airN = 0; b.chip = 0; b.kr = 0; b.dead = 0; b.deadBy = -1; b.no = idx; b.noT = T(0.4); b.safe = 0; b.into = 0; b.z = 0; b.vz = 0; b.spin.side = 0; b.spin.back = 0;
  const l = hyp(vx, vy) || 1;
  p.dx = vx / l; p.dy = vy / l;
  b.x = clamp(p.x + p.dx * 1.0, 0.4, FIELD.w - 0.4);
  b.y = clamp(p.y + p.dy * 1.0, 0.4, FIELD.h - 0.4);
  // rcv: how long the receive assist lasts (ticks), and the first direction the stick has while it does
  b.rcv = to >= 0 ? { t: Math.max(T(RECEIVE_S), meeting(st, to).t + T(0.3)), x: 0, y: 0 } : null;
}

/** A throw: the keeper's 긴 스로우, or the first pass of a 데드 볼 player after a kick-off. */
const throws = (st, idx) => {
  const me = st.players[idx];
  return (me.pos === 'GK' && has(me, 'gkthrow')) || (st.ball.dead > 0 && st.ball.deadBy === idx && has(me, 'deadball'));
};

/**
 * Whom a pass of man idx finds with the stick at (mx, my), or -1: into space. The screen marks him before the press (st.next),
 * so nothing here may be left to chance.
 */
export function aimOf(st, idx, mx, my) {
  const me = st.players[idx];
  const sgn = sgnOf(me.side);
  const len = hyp(mx, my);
  const aimed = len > 0.3;
  const thrown = throws(st, idx);
  const far = thrown ? PS.throwMax : has(me, 'long') ? PS.longMax : 46;
  let best = -1, bestS = -Infinity;
  for (let j = me.side * N; j < me.side * N + N; j++) {
    if (j === idx) continue;
    const m = st.players[j];
    const dx = m.x - me.x, dy = m.y - me.y;
    const d = hyp(dx, dy);
    if (d < 4 || d > far) continue;
    let s;
    if (aimed) {
      const cos = (dx * mx + dy * my) / (d * len);
      if (cos < 0.35) continue;
      s = cos * 3 - d * 0.02;
    } else {
      s = sgn * dx * 0.05 - Math.abs(d - 14) * 0.03;
    }
    if (m.pos === 'GK') s -= 1;
    // a ball that will fly (a throw, a 긴 패스) does not mind who stands in between
    const over = thrown ? d >= PS.throwMin : has(me, 'long') && d >= PS.longMin;
    for (let o = (1 - me.side) * N; !over && o < (1 - me.side) * N + N; o++) {
      const q = st.players[o];
      const sd = segDist(q.x, q.y, me.x, me.y, m.x, m.y);
      if (sd.d < 1.7 && sd.u > 0.08 && sd.u < 0.97) s -= 1.6;
    }
    if (s > bestS) { bestS = s; best = j; }
  }
  return best;
}

export function pass(st, idx, mx, my) {
  const me = st.players[idx];
  const sgn = sgnOf(me.side);
  const len = hyp(mx, my);
  const aimed = len > 0.3;
  const thrown = throws(st, idx);
  const sharp = has(me, 'sharp');
  const best = aimOf(st, idx, mx, my);
  if (best < 0) {
    // nobody that way: the ball is played into the space the stick points at (or ahead)
    const ux = aimed ? mx / len : sgn, uy = aimed ? my / len : 0;
    release(st, idx, ux * 17, uy * 17, -1);
    kicked(st, 'pass');
    return;
  }
  const m = st.players[best];
  // 스루 패스 (the user's "스루 패스도 되게", 2026-12-20): the stick points forward at a team-mate who is ahead of me and
  // the space in front of him is free: the ball goes into that space and he runs onto it
  const ahead = sgn * (m.x - me.x);
  const dm = hyp(m.x - me.x, m.y - me.y);
  const flies = thrown ? dm >= PS.throwMin : has(me, 'long') && dm >= PS.longMin;   // then it goes to him through the air instead
  if (!flies && aimed && m.pos !== 'GK' && ahead > 2 && sgn * mx / len > 0.25) {
    const L = clamp(7 + ahead * 0.25, 7, 13);
    const tx = worldX(me.side, Math.min(FIELD.w - 6, fwdOf(me.side, m.x) + L));
    const ty = clamp(m.y + (MID_Y - m.y) * 0.12, 3, FIELD.h - 3);
    let free = Math.abs(tx - m.x) > 3;
    for (let o = (1 - me.side) * N; free && o < (1 - me.side) * N + N; o++) {
      const q = st.players[o];
      if (q.pos !== 'GK' && hyp(q.x - tx, q.y - ty) < (sharp ? PS.sharpGap : 3.5)) free = false;
    }
    if (free) {
      const d = hyp(tx - me.x, ty - me.y);
      const v = clamp(11 + d * 0.6, 15, 27) * (sharp ? PS.sharpSpeed : 1);
      const ang = Math.atan2(ty - me.y, tx - me.x) + (0.012 + (OVR_FX.top - Math.min(OVR_FX.top, me.ovr)) * OVR_FX.thruErr) * gauss(st) * (sharp ? PS.sharpErr : 1);
      release(st, idx, Math.cos(ang) * v, Math.sin(ang) * v, best);
      st.ball.into = 1;
      st.ctl[me.side] = best;
      kicked(st, 'through');
      psFx(st, idx, 'sharp');
      return;
    }
  }
  const d0 = hyp(m.x - me.x, m.y - me.y);
  // through the air: a throw from PS.throwMin on, a 긴 패스 from PS.longMin on
  const lofted = thrown ? d0 >= PS.throwMin : has(me, 'long') && d0 >= PS.longMin;
  const speed = lofted ? clamp(10 + d0 * 0.8, 17, 44) : clamp(9 + d0 * 0.72, 12, 25) * (sharp ? PS.sharpSpeed : 1);
  const lead = (d0 / speed) * 0.7;
  const tx = clamp(m.x + m.vx * lead, 1, FIELD.w - 1), ty = clamp(m.y + m.vy * lead, 1, FIELD.h - 1);
  const err = (0.016 + (OVR_FX.top - Math.min(OVR_FX.top, me.ovr)) * OVR_FX.passErr) * gauss(st) * (sharp ? PS.sharpErr : lofted ? 0.6 : 1);
  const ang = Math.atan2(ty - me.y, tx - me.x) + err;
  release(st, idx, Math.cos(ang) * speed, Math.sin(ang) * speed, best);
  if (lofted) fly(st, d0, speed, 0.8, best);
  st.ctl[me.side] = best;
  if (lofted && thrown && me.pos === 'GK') startAct(st, idx, 'throw', { t: ACTS.throw.hit });
  kicked(st, lofted ? (thrown && me.pos === 'GK' ? 'throw' : 'long') : 'pass');
  if (lofted) psFx(st, idx, thrown ? (me.pos === 'GK' && has(me, 'gkthrow') ? 'gkthrow' : 'deadball') : 'long');
  else psFx(st, idx, 'sharp');
}

export function shoot(st, idx, mx, my, pw = SHOT_POWER) {
  const me = st.players[idx];
  const gx = goalXOf(me.side);
  let ty;
  const finesse = has(me, 'finesse');
  const dead = st.ball.dead > 0 && st.ball.deadBy === idx && has(me, 'deadball');
  if (Math.abs(my) > 0.3) ty = MID_Y + Math.sign(my) * (GOAL_HALF - (finesse ? PS.finessePost : 1.3));
  else {
    const gk = st.players[keeperOf(st, 1 - me.side)];
    ty = MID_Y + (gk.y > MID_Y ? -1 : 1) * (GOAL_HALF - (finesse ? PS.finessePost : 1.7));
  }
  const d = hyp(gx - me.x, ty - me.y);
  // the aim is corrected (the user's "슛 정확도 보정이 있게", 2026-12-20): half the old spread, and from inside
  // AIM_RANGE the ball is always on target (between the posts); beyond it a shot can still pass the goal
  const err = (0.011 + (OVR_FX.top - Math.min(OVR_FX.top, me.ovr)) * OVR_FX.shotErr + d * 0.00055) * gauss(st) * (finesse ? PS.finesseErr : 1);
  // worked out as if the goal were on the right (dx > 0), so the angles never wrap and both sides get the same help
  const dx = Math.max(0.01, Math.abs(gx - me.x)), sx = gx >= me.x ? 1 : -1;
  let ang = Math.atan2(ty - me.y, dx) + err;
  if (d <= AIM_RANGE || dead) ang = clamp(ang, Math.atan2(FIELD.gy0 + 0.5 - me.y, dx), Math.atan2(FIELD.gy1 - 0.5 - me.y, dx));
  // harder since 2026-12-20 (the user's "슛 더 쎄게": 24..29.5 m/s before)
  // 파워 슛 is harder; 칩 슛 lifts the ball over a keeper who is close (softer, but he rarely gets a hand to it)
  const gkc = st.players[keeperOf(st, 1 - me.side)];
  const dk = hyp(gkc.x - me.x, gkc.y - me.y);
  const chip = has(me, 'chip') && dk < PS.chipR && dk > 2;
  const outside = dx > FIELD.boxX;
  const speed = clamp(33 + (me.ovr - 80) * OVR_FX.shotSpeed, 29, 39) * powerK(pw) * (has(me, 'power') ? (outside ? PS.powerSpeed : PS.powerIn) : 1) * (chip ? PS.chipSpeed : 1)
    * (finesse ? PS.finesseSpeed : 1) * (dead ? PS.deadSpeed : 1);
  release(st, idx, sx * Math.cos(ang) * speed, Math.sin(ang) * speed, -1);
  // a shot from right in front of a defender goes through him (the user's "상대 수비랑 매우 가까울때 슛하면 상대수비
  // 관통하게"): the outfield opponents within PIERCE_R of the shooter cannot stop this ball for PIERCE_S seconds
  let thru = 0;
  for (let o = (1 - me.side) * N; o < (1 - me.side) * N + N; o++) {
    const q = st.players[o];
    if (q.pos !== 'GK' && hyp(q.x - me.x, q.y - me.y) <= PIERCE_R) thru |= 1 << o;
  }
  st.ball.thru = thru; st.ball.thruT = thru ? T(PIERCE_S) : 0;
  st.ball.shot = idx; st.ball.shotT = T(2.5);
  if (chip) {
    const b = st.ball;
    b.chip = 1; b.air = b.airN = Math.max(T(0.1), T((dk + 2) / speed));
    // over the keeper: once it has cleared him he does not get it back before the line
    if (rnd(st) < PS.chipOver) { b.thru |= 1 << keeperOf(st, 1 - me.side); b.thruT = Math.max(b.thruT, T(d / (speed * 0.85) + 0.067)); }
  }
  // the keeper gets less far to a curled ball
  st.ball.kr = finesse ? PS.finesseReach : 0;
  kicked(st, chip ? 'chip' : finesse ? 'finesse' : has(me, 'power') && outside ? 'power' : 'shot');
  psFx(st, idx, chip && 'chip', finesse && 'finesse', outside && 'power', dead && 'deadball');
}
