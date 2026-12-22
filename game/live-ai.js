// live-ai.js - the heads of the players nobody steers: who presses, who covers, where everybody else wants to be; and
// the computer's player (a side nobody steers). It decides, live-move.js moves.

import { FIELD, FIELD_K, MID_X, MID_Y, N, T, clamp, fwdOf, goalXOf, hyp, kicking, nearestOutfield, ownGoalX, rnd, sgnOf, worldX, worldY } from './live-base.js';
import { meeting } from './live-ball.js';
import { keeperPlace } from './live-keeper.js';
import { WINDUP } from './live-kick.js';

/* ------------------------------------------------------------------ the computer's player (tests, and a side nobody steers) */

/**
 * How often he looks up and decides (s), whatever the rate of the steps; between two looks he goes on as he was. When the
 * ball changes hands, or he has another man, he looks at once. The two sides look in turns: neither is always the first.
 */
const LOOK_S = 1 / 30;

export function botInput(st, side) {
  const out = st.bot[side];
  const c = st.players[st.ctl[side]];
  const b = st.ball;
  const sgn = sgnOf(side);
  if (out.wait > 0) out.wait -= 1;
  const seen = out.seen;
  out.seen = b.owner * N * 2 + st.ctl[side];
  if (seen === out.seen && (st.tick + side) % T(LOOK_S)) return out;
  if (b.owner === st.ctl[side]) {
    const gx = goalXOf(side);
    const dGoal = hyp(gx - c.x, MID_Y - c.y);
    // the opponent in front of him: how near he is now, and how near he will be when the boot meets the ball
    let near = Infinity, then = Infinity;
    for (let o = (1 - side) * N; o < (1 - side) * N + N; o++) {
      const q = st.players[o], dx = q.x - c.x, dy = q.y - c.y;
      if (q.pos === 'GK' || sgn * dx <= -1) continue;
      near = Math.min(near, hyp(dx, dy));
      then = Math.min(then, hyp(dx + (q.vx - c.vx) * WINDUP.pass, dy + (q.vy - c.vy) * WINDUP.pass));
    }
    const aimX = gx - sgn * 9, aimY = MID_Y + (c.y > MID_Y ? 1 : -1) * 2;
    const l = hyp(aimX - c.x, aimY - c.y) || 1;
    out.mx = (aimX - c.x) / l; out.my = (aimY - c.y) / l;
    if (out.wait <= 0) {
      // (one roll for a decision, not one a look: what does not become a dribble is a pass at once)
      if (c.pos === 'GK') { out.a += 1; out.wait = T(0.5); out.mx = sgn; out.my = 0; }
      else if (dGoal < 19 && Math.abs(c.y - MID_Y) < 15) { out.b += 1; out.wait = T(0.5); out.my = rnd(st) < 0.5 ? -1 : 1; }
      else if (near < 2.8 && c.drbCd <= 0 && rnd(st) < 0.27) { out.c += 1; out.wait = T(0.7); }
      else if (then < 3.2 && !(c.drb > 0)) { out.a += 1; out.wait = T(0.6); out.mx = sgn; out.my = 0; }
    }
  } else {
    const tx = b.x + b.vx * 0.2, ty = b.y + b.vy * 0.2;
    const l = hyp(tx - c.x, ty - c.y) || 1;
    out.mx = (tx - c.x) / l; out.my = (ty - c.y) / l;
    if (out.wait <= 0 && b.owner >= 0 && st.players[b.owner].side !== side && l < 1.9 && !kicking(st, b.owner)) { out.a += 1; out.wait = T(0.3); }
  }
  return out;
}

/** Which side defends right now: the one that does not have the ball, or that did not play it last. -1 = nobody yet. */
export function defendingSide(st) {
  const b = st.ball;
  const k = b.owner >= 0 ? b.owner : b.last;
  return k >= 0 ? 1 - st.players[k].side : -1;
}

/**
 * A helper role (presser, cover, the one who goes for a loose ball) stays with the player who had it on the last
 * tick until another one is nearer by ROLE_KEEP metres. Without it two players about as far away took the role in
 * turns, tick by tick, and both ran to and fro (2026-12-22, from the game-AI notes the user sent: a choice needs
 * some commitment). `best` = the nearest now; the one who had it must still be able to have it.
 */
export const ROLE_KEEP = 2.5;
export function keepRole(st, side, prev, best, x, y) {
  if (best < 0 || prev < 0 || prev === best) return best;
  const pp = st.players[prev];
  if (!pp || pp.side !== side || pp.pos === 'GK' || pp.stun > 0 || prev === st.ctl[side]) return best;
  const pb = st.players[best];
  return hyp(pp.x - x, pp.y - y) - hyp(pb.x - x, pb.y - y) < ROLE_KEEP ? prev : best;
}

/**
 * The defending side's two helpers among the players the game moves (the user's "수비 자동으로 압박하게(뒷공간이 텅빔)",
 * 2026-12-20): [presser, cover] per side, -1 where there is none. The presser goes at the player with the ball and
 * tackles by himself; the cover stands some metres behind him on the way to the goal. A third entry is the
 * player who goes for a loose ball. The player a side steers is never one of them.
 */
export function helpers(st) {
  const b = st.ball;
  const out = [[-1, -1, -1], [-1, -1, -1]];
  // the roles of the last tick: a role stays with its player until another is clearly nearer (keepRole)
  const was = Array.isArray(st.hp) ? st.hp : out;
  st.hp = out;
  if (b.owner < 0) {
    // a loose ball that is not on its way to one of my own players: my nearest player of those the game moves goes for it
    const tx = b.x + b.vx * 0.3, ty = b.y + b.vy * 0.3;
    for (let side = 0; side < 2; side++) {
      if (b.to >= 0 && st.players[b.to].side === side && !(b.rcv && b.rcv.t <= 0)) continue;   // (unless the hand took him away from it)
      const i = keepRole(st, side, was[side][2], nearestOutfield(st, side, tx, ty, st.ctl[side]), tx, ty);
      if (i >= 0 && hyp(st.players[i].x - tx, st.players[i].y - ty) < 24) out[side][2] = i;
    }
    return out;
  }
  const side = 1 - st.players[b.owner].side;
  if (fwdOf(side, b.x) > 78 * FIELD_K) return out;          // far up the pitch: the shape is enough
  // only players the game moves: the one a side steers is left to the hand that steers him (the user's "컨트롤 하는
  // 선수만 빼고 나머지 다 AI로직 적용", 2026-12-20)
  const pr = keepRole(st, side, was[side][0], nearestOutfield(st, side, b.x, b.y, st.ctl[side]), b.x, b.y);
  out[side][0] = pr;
  const gx = ownGoalX(side);
  const l = hyp(gx - b.x, MID_Y - b.y) || 1;
  const cx = b.x + ((gx - b.x) / l) * 7, cy = b.y + ((MID_Y - b.y) / l) * 7;
  let best = -1, bd = Infinity;
  for (let i = side * N; i < side * N + N; i++) {
    const p = st.players[i];
    if (i === pr || i === st.ctl[side] || p.pos === 'GK' || p.pos === 'FW') continue;
    const d = hyp(p.x - cx, p.y - cy);
    if (d < bd) { bd = d; best = i; }
  }
  // the cover too: not the presser, not a forward
  const keptCover = keepRole(st, side, was[side][1], best, cx, cy);
  out[side][1] = keptCover !== pr && keptCover >= 0 && st.players[keptCover].pos !== 'FW' ? keptCover : best;
  return out;
}

/** Where a player the game moves by itself wants to be. help = helpers()[his side]. */
export function targetOf(st, i, help) {
  const p = st.players[i];
  const b = st.ball;
  const side = p.side;
  const owner = b.owner;
  const mine = owner >= 0 && st.players[owner].side === side;
  const theirs = owner >= 0 && !mine;
  if (p.pos === 'GK') return keeperPlace(st, i);
  // a pass meant for him: to where he meets it soonest; a through ball he follows into its space
  if (owner < 0 && b.to === i && !b.into) { const m = meeting(st, i); return { x: m.x, y: m.y, run: 1 }; }
  if (owner < 0 && (b.to === i || help[2] === i)) return { x: b.x + b.vx * 0.35, y: b.y + b.vy * 0.35, run: 1 };
  if (theirs && (help[0] === i || help[1] === i)) {
    // on the line from the player with the ball to my goal: the presser right on him, the cover 7 m behind
    const q = st.players[owner];
    const gx = ownGoalX(side);
    // on the larger pitch (2026-12-21) the presser comes from further away: he runs to where the carrier will be,
    // not to where he is, or he would only ever follow him
    const lead = help[0] === i ? clamp(hyp(q.x - p.x, q.y - p.y) / 12, 0, 0.9) : 0;
    const qx = q.x + q.vx * lead, qy = q.y + q.vy * lead;
    const l = hyp(gx - qx, MID_Y - qy) || 1;
    const back = help[0] === i ? 0.9 : 7;
    return { x: qx + ((gx - qx) / l) * back, y: qy + ((MID_Y - qy) / l) * back, run: 1 };
  }
  const defending = defendingSide(st) === side;
  const ballFwd = fwdOf(side, b.x);
  const adv = ballFwd - MID_X;
  const k = p.pos === 'DF' ? 0.55 : p.pos === 'MF' ? 0.75 : 0.8;
  let fx = p.bfx + adv * k + (mine ? (p.pos === 'DF' ? 3 : 7) : defending ? (p.pos === 'MF' ? -6 : -3) : 0);
  if (mine && p.pos === 'FW') fx = Math.max(fx, ballFwd + 9);
  const by = worldY(side, p.bfy);
  // the defending side closes in on the ball's side of the pitch: on the wider pitch (2026-12-21) the gaps between
  // its players would else be half as wide again, and a run through the middle met nobody
  let y = by + (b.y - by) * (defending ? 1 - 0.78 / FIELD_K : 0.22);
  let run = 0.85;
  if (p.pos === 'DF') {
    fx = clamp(fx, 8, 58 * FIELD_K);
    if (defending) {
      // never in front of the ball, never in front of their deepest forward: the space behind is not left open
      let deep = ballFwd - 6;
      let mark = null, md = 15;
      for (let o = (1 - side) * N; o < (1 - side) * N + N; o++) {
        const q = st.players[o];
        if (q.pos !== 'FW') continue;
        deep = Math.min(deep, fwdOf(side, q.x) - 2);
        const dy = Math.abs(q.y - by);
        if (dy < md) { md = dy; mark = q; }
      }
      fx = Math.max(6, Math.min(fx, deep));
      if (mark) y += (mark.y - y) * 0.55;                    // and beside the forward on his wing
      run = fwdOf(side, p.x) > fx + 2 ? 1 : 0.92;           // out of place: he sprints back
    }
  } else if (p.pos === 'MF') {
    fx = clamp(fx, 14, 86 * FIELD_K);
    if (defending) { fx = Math.max(12, Math.min(fx, ballFwd + 3)); run = fwdOf(side, p.x) > fx + 3 ? 1 : 0.9; }
  } else {
    fx = clamp(fx, 24, 96 * FIELD_K);
  }
  return { x: worldX(side, fx), y: clamp(y, 2, FIELD.h - 2), run };
}
