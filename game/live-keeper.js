// live-keeper.js - the goalkeeper: where he stands and when he comes, and what his hands do with a shot.

import { FIELD, HARD, MID_Y, OVR_FX, T, clamp, event, fwdOf, hyp, ownGoalX, rnd, sgnOf, startAct } from './live-base.js';
import { ACTS } from './live-words.js';

/** Where keeper i wants to be: { x, y, run (share of his top speed) }. */
export function keeperPlace(st, i) {
  const p = st.players[i];
  const b = st.ball;
  const side = p.side;
  const owner = b.owner;
  const gx = ownGoalX(side);
  const dBall = hyp(b.x - gx, b.y - MID_Y);
  // a loose ball close to goal that he reaches first: he comes for it
  if (owner < 0 && dBall < 13 && fwdOf(side, b.x) < FIELD.boxX) {
    let first = true;
    const mineD = hyp(b.x - p.x, b.y - p.y);
    for (let o = 0; o < st.players.length; o++) if (o !== i && hyp(st.players[o].x - b.x, st.players[o].y - b.y) < mineD - 0.5) { first = false; break; }
    if (first) return { x: b.x, y: b.y, run: 1 };
  }
  // a ball on its way to the goal: where it will cross his line
  const lineX = gx + sgnOf(side) * 2.2;
  let y = MID_Y + (b.y - MID_Y) * 0.42;
  const toward = sgnOf(side) * b.vx < -6;
  if (owner < 0 && toward) {
    const t = (lineX - b.x) / b.vx;
    if (t > 0 && t < 1.5) y = b.y + b.vy * t;
  }
  return { x: lineX + sgnOf(side) * clamp((dBall - 12) * 0.05, 0, 2.2), y: clamp(y, FIELD.gy0 - 0.6, FIELD.gy1 + 0.6), run: owner < 0 && toward ? 1 : 0.8 };
}

/** From here on (m) a ball is beside him, not at his body: he dives. */
const DIVE_R = 1.2;

/**
 * A fast ball is in reach of keeper i: touch = { x, y (where), speed, take() (it is his) }. He holds it, or pushes it
 * away, back into play. (He is at the ball the moment it is in his reach: his act stands at its contact at once.)
 */
export function keeperHands(st, i, touch) {
  const p = st.players[i];
  const b = st.ball;
  const said = { actor: i, other: b.shot >= 0 ? b.shot : b.kick, x: touch.x, y: touch.y, power: touch.speed / HARD, extra: b.shot >= 0 ? 1 : 0 };
  const dir = Math.atan2(touch.y - p.y, touch.x - p.x);
  const wide = hyp(touch.x - p.x, touch.y - p.y) > DIVE_R;
  const does = (kind) => startAct(st, i, wide ? 'dive' : kind, { dir, t: wide ? ACTS.dive.hit : 0 });
  const chance = clamp(0.5 + (p.ovr - 80) * OVR_FX.save - (touch.speed - 25) * 0.025, 0.1, 0.94);
  if (rnd(st) < chance) { touch.take(); b.safe = T(1.2); does('catch'); event(st, 'catch', said); return; }
  b.x = touch.x; b.y = touch.y;
  b.vx = -b.vx * 0.38 + sgnOf(p.side) * 3; b.vy = b.vy * 0.4 + (rnd(st) - 0.5) * 14;
  b.no = i; b.noT = T(0.467); b.to = -1; b.last = i; b.thru = 0; b.thruT = 0;
  does('parry');
  event(st, 'parry', said);
}
