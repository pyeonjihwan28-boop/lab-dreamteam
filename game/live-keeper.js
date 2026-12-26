// live-keeper.js - the goalkeeper: where he stands, when he comes, when he dives, and what his hands do with the ball.
//
// A save is no roll of the dice. He sees a new way of the ball after a moment (sees), knows from then on where it goes - of a
// bend only a part (READ) -, picks the place where he gets to it best (threat), runs there and throws himself at it with the speed
// of a body (guard); and his hands hold it, push it away or only touch it by where and how hard it meets them (save). His
// rating is his eyes, his jump, his reach and his hands. So a near shot is harder than a far one, a corner harder than the
// middle, and a curled or a hard one harder than a plain one, without a rule that says so.

import { DT, FIELD, GOAL_HALF, HARD, MID_Y, N, T, busy, clamp, event, fwdOf, gauss, hyp, inTick, keeperOf, maxSpeed, ownGoalX, rnd, sgnOf, startAct } from './live-base.js';
import { BALL_R, crossing, offBody, swerve, takeBall, wayOf } from './live-ball.js';
import { ACTS } from './live-words.js';

/* ------------------------------------------------------------------ what he can do */

/** From 0 (OVR 60) to 1 (OVR 124). */
const skill = (p) => clamp((p.ovr - 60) / 64, 0, 1);
/** So long (s) after the ball has taken a new way he goes on as he was: his eyes, a little quicker or slower from one kick to the next (eye: -.5 .. .5, the ball's own). */
// (this, the jump and MISJUDGE: poorer, and further apart by rating, since the user's "키퍼가 너무 잘하고 선수 능력치마다 차이 나게", 2026-12-23; a little better again since his "골키퍼 다시 조금만 잘하게", the same day)
export const seesAfter = (p, eye = 0) => 0.22 - 0.14 * skill(p) + eye * 0.09;
/** How much of a bend he reads. */
const READ = 0.35;
/** How fast he leaves the ground (m/s), and how far his hands are from his middle: standing, and at full stretch (m). */
const jumpOf = (p) => 9.4 + 5.2 * skill(p);
const ARMS = 0.9, stretchOf = (p) => 2.4 + 0.5 * skill(p);
/** He holds his hands ready this high (m); they go up and down so fast (m/s). */
const READY = 1.1, LIFT_V = 7;
/** The stretch takes so long (s); a body in the air slows as live-move.js lets it glide (e^(-3 t)). */
const STRETCH_S = 0.2, GLIDE = 3;
/** Beside his arms and in front of his body this much more (m) is covered; his hands reach this high. */
const THICK = 0.42, HIGH = 2.75;
/** A ball this slow (m/s) he simply picks up, from this far (m); a shot he takes standing from this far. */
const SLOW = 12, PICK_R = 1.7, STAND_R = 1.15;
/** What he has not seen coming yet meets his body and, when he has set himself for a shot from close by, his spread arms and legs (m from his middle; so much more or less wide, as he is quicker or slower this time). */
const BLIND_R = 0.6, SPREAD_R = 0.9, SPREAD_EYE = 1.1, SET_R = 8;
/**
 * How far (m, one gauss) his hands are from where they should be when he dives at a hard shot he has only just seen; and what is
 * left of that when he has watched it for t seconds: a long shot he reads better than one from close by.
 */
const MISJUDGE = 1.12, watched = (t) => clamp(1.25 - 0.6 * t, 0.4, 1);
/** He is in the air for so long (s) at most: before that his steps are quicker than a glide. */
const DIVE_S = 0.34, LAST_S = 0.3;
/** Higher than this (m) he would rather not meet it: it dips, and a step back it is easier. */
const EASY = 1.9;
/** Backwards, his eyes on the ball, he is only so fast (share of his speed): what makes a chip worth trying. */
const BACK = 0.45;
/** So far ahead (s) he looks at a ball on its way to somebody. */
const FORE_S = 0.4;
/** A ball higher than this (m) he punches away when it is crowded. */
const FISTS = 1.5;
/* A high ball he jumps for and catches in the air (2026-12-26, the owner: "골키퍼도 점프해서 ... 공 잡기"): above JUMP_Z his feet leave the ground JUMP_S before it is at his
 * hands (the view shows the rise of a 'catch' act before its contact: view/actors.js risesIn), and in the air his hands are JUMP_UP higher than from the ground. */
const JUMP_Z = 1.9, JUMP_S = 0.26, JUMP_UP = 0.35;
/** Is keeper p in the air for a catch that has not come yet? */
const leaps = (p) => !!(p.act && p.act.kind === 'catch' && p.act.hit > 0 && p.act.t <= p.act.hit + T(0.1));
/** Where and when a high ball comes within the hands of keeper i if he jumps now: { x, y, z, t } or null (not his to catch, too low, too far, or still coming nearer). */
function jumpAt(st, i) {
  const b = st.ball, p = st.players[i];
  if (b.owner >= 0 || !inOwnBox(p, b.x, b.y)) return null;
  // (what a man of his own side kicked is not for his hands)
  if (b.kick >= 0 && b.kick !== i && st.players[b.kick].side === p.side) return null;
  const w = wayOf(st), last = T(JUMP_S);
  let best = null, end = -1;
  for (let k = 2; k <= last; k++) {
    const j = w.at(k);
    if (j === end) break;
    end = j;
    const t = k * DT, z = w.z[j] + BALL_R, d = hyp(w.x[j] - p.x - p.vx * t * 0.6, w.y[j] - p.y - p.vy * t * 0.6);
    if (best && d > best.d) break;                           // it goes away again: the nearest was the moment
    if (z >= JUMP_Z && z <= HIGH + JUMP_UP && d < STAND_R - 0.15) best = { x: w.x[j], y: w.y[j], z, t, d, k };
    else if (best) break;
  }
  // (one that is still coming nearer at the end of the rise he waits for, unless it is at his hands by then)
  return best && (best.k < last || best.d < 0.45) ? best : null;
}
/** He keeps it in his hands so long (s) at most, in his own box. */
const HOLD_S = 4;

/** A chip he reads so much later (s): his weight is on the front foot, for the blow he expects. (It is the shot with back spin.) */
const CHIPPED = 0.2;
const sees = (st, p) => { const b = st.ball; return (st.tick - b.born) * DT >= seesAfter(p, b.eye) + (b.shot >= 0 && b.spin.back > 0.2 ? CHIPPED : 0); };
/** How far from his middle his hands are, t seconds after he has jumped. */
const armsAt = (p, t) => ARMS + (stretchOf(p) - ARMS) * clamp(t / STRETCH_S, 0, 1);
/** How far he gets to a side in t seconds: a dive, and before it steps when there is time for them. */
const reachIn = (p, t) => { const s = Math.min(t, 0.42); return (jumpOf(p) * (1 - Math.exp(-GLIDE * s))) / GLIDE + armsAt(p, s) + (t - s) * 6; };
const inOwnBox = (p, x, y) => fwdOf(p.side, x) < FIELD.boxX && y > FIELD.boxY0 && y < FIELD.boxY1;

/* ------------------------------------------------------------------ what he sees coming */

const T_AHEAD = T(1.7);
/**
 * Where keeper i meets a ball that comes at his goal: { x, y, z (its middle), t (s), d (how far that is), over (m that he will be short of it) },
 * or null when none comes. Of all the places on its way the one he gets to; among those the one nearest to him.
 */
export function threat(st, i) {
  const b = st.ball, p = st.players[i], s = sgnOf(p.side), gx = ownGoalX(p.side);
  if (b.owner >= 0 || s * b.vx > -4 || Math.abs(b.x - gx) > 75) return null;
  const w = wayOf(st), lost = swerve(b), k0 = 1 - READ;
  let best = null, cost = Infinity, end = 0;
  for (let k = 1; k <= T_AHEAD; k++) {
    const j = w.at(k);
    if (j === end) break;
    end = j;
    if (s * w.vx[j] > 0) break;                              // it has come off something
    const t = k * DT, off = (k0 * t * t) / 2, x = w.x[j] - lost.x * off, y = w.y[j] - lost.y * off, z = w.z[j] + BALL_R;
    if (s * (x - gx) < 0.1) break;
    if (z > HIGH) continue;
    // (he goes on for a moment the way he goes; down to the grass and up into the corner is a way too)
    // backwards he is slow
    const dx = x - p.x - p.vx * 0.1, dy = y - p.y - p.vy * 0.1, d = hyp(dx, dy, z > READY ? (z - READY) * 0.9 : (READY - z) * 0.5) + Math.max(0, -s * dx - 0.8);
    const over = Math.max(0, d - reachIn(p, t)), c = over * 12 + d + t * 0.5 + Math.max(0, z - EASY) * 8;
    if (c < cost) { cost = c; best = { x, y, z, t, d: hyp(x - p.x, y - p.y), over }; }
  }
  if (!best) return null;
  // does it go at the goal at all, or so near past it that he cannot know? (One that is not there by then is no hurry.)
  if (Math.abs(w.x[end] - gx) > 1.2) return null;
  return Math.abs(w.y[end] - MID_Y) < GOAL_HALF + 1 && w.z[end] < 3.2 ? best : null;
}

/** The first moment man o can be at the ball if he runs for it now (s), at most `most`; h = as high as he gets. */
function soonest(st, o, most, h, wait) {
  const w = wayOf(st), q = st.players[o], v = maxSpeed(q) * (q.pos === 'GK' ? 1.05 : 1.15);
  for (let k = 2; k <= T(most); k += 2) {
    const j = w.at(k);
    if (w.z[j] < h && hyp(w.x[j] - q.x, w.y[j] - q.y) - 1.1 <= v * Math.max(0, k * DT - wait)) return k * DT;
  }
  return Infinity;
}
/**
 * A ball that is nobody's: does he come for it? Then where he meets it: { x, y, t }. In his box, a little beyond it for one that
 * runs through behind his defence, and only when no opponent is there as soon as he is.
 */
function comesFor(st, i) {
  const b = st.ball, p = st.players[i], w = wayOf(st), going = p.come > 0;
  if (fwdOf(p.side, b.x) > 70) return null;
  const t = soonest(st, i, 2, HIGH - 0.3, 0.15);
  if (t === Infinity) return null;
  const j = w.at(T(t)), x = w.x[j], y = w.y[j], out = fwdOf(p.side, x);
  if (out > FIELD.boxX + 4 || Math.abs(y - MID_Y) > 24 || (out > 11 && w.z[j] > 1.2)) return null;
  // a pass of his own side that is on its way to somebody he leaves alone
  if (b.to >= 0 && b.to !== i && st.players[b.to].side === p.side) return null;
  for (let o = (1 - p.side) * N; o < (1 - p.side) * N + N; o++) {
    const q = st.players[o];
    if (q.pos === 'GK' || q.stun > 0 || hyp(q.x - x, q.y - y) > 26) continue;
    // (his hands are higher than any head: right in front of his goal he goes for a high ball that both can get)
    if (soonest(st, o, t + 0.2, 2.2, 0.1) < t + (going ? -0.05 : 0.12) - (out < 9 && w.z[j] > 1.4 ? 0.25 : 0)) return null;
  }
  return { x, y, t };
}

/* ------------------------------------------------------------------ where he stands */

/**
 * How far off his line he stands against a ball D metres from the goal (m): out to a lone striker, back when he could be lobbed;
 * and how near the ball he lets himself come: a jump away, right in front of it when the shot comes from close by.
 */
const outOf = (D) => (D < 55 ? clamp(11.2 - 0.17 * D, 3, 9.5) : clamp(3 + (D - 55) * 0.12, 3, 7));
const gapOf = (D) => clamp(2.6 + (D - 12) * 0.35, 2.6, 5);

/** How fast he goes to (x, y) with his eyes on the ball (share of his speed): sideways and forwards all he can, straight back BACK. */
const steps = (p, s, x, y) => 1 - (1 - BACK) * clamp((-s * (x - p.x)) / (hyp(x - p.x, y - p.y) || 1) / 0.8, 0, 1);

/** Where keeper i wants to be: { x, y, run (share of his top speed), face (rad), sprint }. */
export function keeperPlace(st, i) {
  const p = st.players[i], b = st.ball, side = p.side, gx = ownGoalX(side), s = sgnOf(side), face = Math.atan2(b.y - p.y, b.x - p.x);
  if (b.owner === i) return { x: p.x, y: p.y, run: 0, face: s > 0 ? 0 : Math.PI, sprint: false };
  if (b.owner < 0) {
    // the ball has just taken a new way: for a moment he goes on as he was
    if (!sees(st, p) && hyp(b.vx, b.vy) > 8) return { x: p.x + p.vx * 0.1, y: p.y + p.vy * 0.1, run: 0.4, face, sprint: false };
    const c = threat(st, i);
    if (c) return { x: c.x, y: c.y, run: steps(p, s, c.x, c.y), face, sprint: false };
    const m = comesFor(st, i);
    p.come = m ? T(0.3) : Math.max(0, p.come - 1);
    if (m) return { x: m.x, y: m.y, run: 1, face, sprint: true };
  }
  // on the line that halves the angle between the ball and the posts; a ball that flies in from the wing he does not wait for:
  // he is there when it comes down
  let bx = b.x, by = b.y;
  if (b.owner < 0) { const w = wayOf(st), j = w.at(T(FORE_S)); bx = w.x[j]; by = w.y[j]; }
  const ax = gx - bx, y0 = FIELD.gy0 - by, y1 = FIELD.gy1 - by, l0 = hyp(ax, y0) || 1, l1 = hyp(ax, y1) || 1;
  const ux = ax / l0 + ax / l1, uy = y0 / l0 + y1 / l1, l = hyp(ux, uy) || 1, D = hyp(ax, MID_Y - by);
  // an opponent alone with the ball in front of him: he goes for the ball at his foot when it is near enough
  const far = Math.max(outOf(D), 0.9), wide = Math.abs(ux / l);
  let back = wide > 0.05 ? far / wide : far;
  // (out along that line: not further than leaves him a jump from the ball, and never behind his own goal line)
  back = Math.min(back, 9.5);
  const all = wide > 0.02 ? Math.abs(ax) / wide : D, from = Math.max(Math.min(gapOf(D), all * 0.6), all - back);
  let x = bx + (ux / l) * from, y = by + (uy / l) * from;
  // (from the side of the goal he stays between his posts: back along that line, not off it)
  const past = Math.max(FIELD.gy0 - 1 - y, y - FIELD.gy1 - 1);
  if (past > 0 && Math.abs(uy) > 1e-6) { const more = Math.min((past * l) / Math.abs(uy), Math.max(0, all - 1 - from)); x += (ux / l) * more; y += (uy / l) * more; }
  if (s * (x - gx) < 0.9) x = gx + s * 0.9;
  y = clamp(y, FIELD.gy0 - 1, FIELD.gy1 + 1);
  const d = hyp(x - p.x, y - p.y);
  return { x, y, run: Math.min(d > 3 ? 1 : 0.85, D < 40 ? steps(p, s, x, y) + 0.1 : 1), face, sprint: false };
}

/* ------------------------------------------------------------------ the dive */

/** He throws himself at a place he will be at in t seconds, d metres away that way: as fast as it takes, and he can. */
function dive(st, i, x, y, z, t) {
  const p = st.players[i], dx = x - p.x, dy = y - p.y, d = hyp(dx, dy) || 1, s = clamp(t, DT, 0.6);
  const behind = clamp((-sgnOf(p.side) * dx) / d - 0.3, 0, 0.7);
  const v = clamp(((d - armsAt(p, s) * 0.96) * GLIDE) / (1 - Math.exp(-GLIDE * s)), 0, jumpOf(p) * (1 - 0.7 * behind));
  p.vx = (dx / d) * v; p.vy = (dy / d) * v;
  startAct(st, i, 'dive', { hit: s, len: s + 0.5, dir: Math.atan2(dy, dx), v: Math.round(clamp(z, 0, 2.6) * 10), hold: true });
}
/** How long before the contact he has to jump to be d metres further on with his hands z metres high (s). When no jump gets there he runs on as long as steps are quicker than a glide. */
function jumpTime(p, d, z) {
  const least = Math.max(0.04, Math.abs(z - READY) / LIFT_V + DT);
  for (let t = least; t < DIVE_S; t += 0.02) if ((jumpOf(p) * (1 - Math.exp(-GLIDE * t))) / GLIDE + armsAt(p, t) * 0.96 >= d) return t;
  return Math.max(least, LAST_S);
}

/** What both keepers begin in this tick: a dive, the way up after one. (Before the bodies move: live-sim.js step.) */
export function guard(st) {
  const b = st.ball;
  for (let side = 0; side < 2; side++) {
    const i = keeperOf(st, side), p = st.players[i], a = p.act;
    if (a && a.kind === 'dive' && a.t >= a.len - 1) { startAct(st, i, 'getup', { len: 0.4 - 0.12 * skill(p), hold: true }); continue; }
    if (busy(p) || b.owner === i) continue;
    if (b.owner < 0) {
      if (!sees(st, p)) continue;
      // a high one that is his in a moment: up he goes for it
      if (!a) { const j = jumpAt(st, i); if (j) { startAct(st, i, 'catch', { hit: j.t, len: j.t + ACTS.catch.len, dir: Math.atan2(j.y - p.y, j.x - p.x), v: Math.round(clamp(j.z, 0, 3.2) * 10) }); continue; } }
      const c = threat(st, i);
      if (!c) continue;
      // near enough to take it on his feet or in a jump; else at the last moment that is early enough - a hopeless one he tries too
      if (c.d < STAND_R - 0.1 || hyp(b.vx, b.vy) < SLOW - 3) continue;
      // (but not after a ball that is past him already and that he will not get: there he turns and runs)
      if (c.over > 0.6 && sgnOf(side) * (p.x - b.x) > 0.5) continue;
      if (c.t <= jumpTime(p, hyp(c.d, c.z > READY ? (c.z - READY) * 0.9 : (READY - c.z) * 0.5), c.z) + DT) {
        // where he throws his hands is his guess at where it will be: the harder it comes, the less he has seen of it and the better the man who shoots, the poorer
        const seen = (st.tick - b.born) * DT - seesAfter(p, b.eye) + c.t, by = b.shot >= 0 ? skill(st.players[b.shot]) : 0.39, e = MISJUDGE * (1.35 - 0.85 * skill(p)) * (0.7 + 0.8 * by) * (hyp(b.vx, b.vy) / 30) * watched(seen), ey = e * gauss(st), ez = 0.7 * e * gauss(st);
        dive(st, i, c.x, c.y + ey, c.z + ez, c.t);
      }
    } else if (st.players[b.owner].side !== side && p.cd <= 0 && b.safe <= 0 && inOwnBox(p, b.x, b.y)) {
      // the ball at an opponent's foot within his jump: he goes down at it, where it will be when he is there
      const q = st.players[b.owner], t = 0.2, x = b.x + q.vx * t, y = b.y + q.vy * t;
      if (hyp(x - p.x, y - p.y) < 1.5 + 1.3 * skill(p) - 0.7 * skill(q) && (st.tick - b.born) * DT > seesAfter(p, b.eye)) { p.cd = T(1.3); dive(st, i, x, y, 0.2, t); }
    }
  }
}

/* ------------------------------------------------------------------ his hands */

/** How near (m) the point (x, y, z) is to his body and arms right now, and how far out along them (0 his middle .. 1 his hands). */
function nearness(p, x, y, z) {
  const a = p.act;
  if (a && a.kind === 'dive') {
    // stretched out: a bar from his middle to his hands, which are as high as he expects the ball
    const t = a.t * DT, h = a.t <= a.hit + T(0.25) ? armsAt(p, t) : ARMS, ux = Math.cos(a.dir), uy = Math.sin(a.dir);
    // (from in front of his chest, where he holds them ready, they need a moment up under the bar or down to the grass)
    const at = READY + clamp(a.v / 10 - READY, -LIFT_V * t, LIFT_V * t), u = clamp(((x - p.x) * ux + (y - p.y) * uy) / h, -0.4, 1), hz = 0.6 + (at - 0.6) * clamp(u / 0.5, 0, 1);
    return { d: hyp(x - p.x - ux * h * u, y - p.y - uy * h * u, Math.max(0, Math.abs(z - hz) - 0.45)), u };
  }
  return { d: hyp(x - p.x, y - p.y), u: 0 };
}

/** How keeper i meets the ball on its way through this tick (seg: live-ball.js): { i, u, how: 'hands', z, d, r, out }, or null. */
export function reach(st, i, seg) {
  const p = st.players[i], b = st.ball, a = p.act, diving = !!(a && a.kind === 'dive'), lies = !!(a && a.kind === 'getup');
  const slow = seg.v <= SLOW && b.shot < 0;
  const foe = b.kick >= 0 && st.players[b.kick].side !== p.side;
  if (b.to >= 0 && b.to !== i && !foe) return null;          // a pass of his own side to somebody else
  // unseen it only meets his body; seen, his hands go to it
  const r = diving ? THICK : lies ? 0.5 : slow && !leaps(p) ? PICK_R : sees(st, p) ? STAND_R : hyp(p.vx, p.vy) < 4 && hyp(seg.x0 - p.x, seg.y0 - p.y) + (st.tick - b.born) * DT * seg.v < SET_R ? SPREAD_R - b.eye * SPREAD_EYE : BLIND_R;
  let best = null;
  for (let k = 0; k <= 8; k++) {
    const u = k / 8, back = (1 - u) * DT, z = seg.z0 + (seg.z1 - seg.z0) * u + BALL_R;
    if (z > (lies ? 0.8 : leaps(p) ? HIGH + JUMP_UP : HIGH)) continue;
    const q = nearness(p, seg.x0 + (seg.x1 - seg.x0) * u + p.vx * back, seg.y0 + (seg.y1 - seg.y0) * u + p.vy * back, z);
    if (q.d < r && (!best || q.d < best.d - 0.02)) best = { i, u, how: 'hands', z: z - BALL_R, d: q.d, r, out: q.u };
    else if (best) break;
  }
  if (!best) return null;
  // as long as it still comes nearer he lets it come
  if (best.u >= 1 && best.d > (diving ? 0.12 : 0.75)) return null;
  return best;
}

/** Has a keeper who threw himself at an opponent's feet got the ball? Then it is his. */
export function smother(st) {
  const b = st.ball, o = b.owner, i = keeperOf(st, 1 - st.players[o].side), p = st.players[i], a = p.act;
  if (!a || a.kind !== 'dive' || a.t > a.hit + T(0.15) || b.safe > 0 || i === b.no || !inOwnBox(p, b.x, b.y)) return false;
  if (nearness(p, b.x, b.y, b.z + BALL_R).d > THICK + 0.1) return false;
  takeBall(st, i);
  b.held = T(HOLD_S); b.safe = T(HOLD_S); b.no = o; b.noT = T(0.5);
  a.hit = a.t; a.v = 1;
  event(st, 'steal', { actor: i, other: o, power: 0.5 });
  return true;
}

/** Is an opponent at his side when he goes up for a high ball? */
const crowded = (st, p) => st.players.some((q) => q.side !== p.side && q.stun <= 0 && hyp(q.x - p.x, q.y - p.y) < 1.9);

/** The ball is in keeper i's hands, or at them: he holds it, pushes it away, or only touches it. */
export function save(st, i, c, seg) {
  const p = st.players[i], b = st.ball, s = sgnOf(p.side), a = p.act, diving = !!(a && a.kind === 'dive'), shot = b.shot >= 0, from = b.shot >= 0 ? b.shot : b.kick;
  const said = { actor: i, other: from, power: seg.v / HARD, extra: shot ? 1 : 0 }, v = Math.round(clamp(c.z + BALL_R, 0, 3.2) * 10), up = leaps(p);
  // (2026-12-26, the owner: "우리팀이 준 공은 잡지 않기" - what a man of his own side has kicked to him he does not take into his hands: he has only his feet for it, as outside his box)
  const mate = !shot && b.kick >= 0 && b.kick !== i && b.last === b.kick && st.players[b.kick].side === p.side;
  const dir = Math.atan2(b.y - p.y, b.x - p.x), hands = inOwnBox(p, b.x, b.y) && !mate;
  const does = (kind) => {
    if (diving) { a.hit = a.t; a.v = v; }
    else if (up && kind === 'catch') { a.hit = a.t; a.v = Math.max(v, JUMP_Z * 10 + 1); a.len = a.t + T(ACTS.catch.len); }   // in the air already: this is the moment of his jump
    else if (c.d <= STAND_R) startAct(st, i, kind, { dir, v, t: ACTS[kind].hit });
    else { const d = startAct(st, i, 'dive', { hit: 0.12, len: 0.5, dir, v, hold: true }); d.t = d.hit; }   // spread wide: he is on the ground after it
  };
  // what he can hold: at his body a hard one, at full stretch what comes softly; over his head with opponents round him he does not try
  const out = diving ? clamp(c.out, 0, 1) : clamp(c.d / STAND_R, 0, 1) * 0.6, limit = 28 - 11 * out + 14 * (skill(p) - 0.39);
  const fists = !diving && c.z > FISTS && crowded(st, p);
  if (seg.v <= Math.max(SLOW, limit) && hands && !fists) {
    takeBall(st, i);
    b.held = T(HOLD_S); b.safe = T(HOLD_S);
    does('catch');
    event(st, shot || seg.v > SLOW ? 'catch' : 'touch', shot || seg.v > SLOW ? said : { ...said, extra: 0 });
    return;
  }
  if (!hands || (!diving && !sees(st, p))) {
    // outside his box he has only his feet; and what he has not seen coming hits him
    if (!hands && seg.v < 15) { takeBall(st, i); does('trap'); event(st, 'touch', { ...said, extra: 0 }); return; }
    offBody(st, i, 0.34, 0.6, 0.1);
    does(hands ? 'parry' : 'block');
    event(st, hands ? 'parry' : 'touch', hands ? said : { ...said, extra: 2 });
    return;
  }
  // away from the middle of the goal: to the side he is on, or goes to
  const side = Math.sign(diving && Math.abs(Math.sin(a.dir)) > 0.3 ? Math.sin(a.dir) : b.y - MID_Y) || (rnd(st) < 0.5 ? -1 : 1);
  const tips = diving && c.out > 0.93 && c.d > c.r * 0.55, vx = b.vx, vy = b.vy, vz = b.vz;
  offBody(st, i, 0, 0, 0);
  if (tips) {
    // only his fingertips: it goes on, a little slower, turned away from him
    const turn = (Math.sign(vx * (b.y - p.y) - vy * (b.x - p.x)) || 1) * 0.6 * (1 - 0.4 * rnd(st)), k = 0.65, cs = Math.cos(turn), sn = Math.sin(turn);
    b.vx = (vx * cs - vy * sn) * k; b.vy = (vx * sn + vy * cs) * k; b.vz = vz + 1.5;
  } else if (fists) {
    // both fists: up and away
    b.vx = s * (9 + 4 * rnd(st)); b.vy = side * (3 + 5 * rnd(st)); b.vz = 4 + 2 * rnd(st);
  } else {
    // both palms: wide, a little back into play, and up
    b.vx = s * (3 + 0.16 * seg.v) + p.vx * 0.2; b.vy = side * (5 + 0.3 * seg.v) * (0.75 + 0.5 * out) + p.vy * 0.2; b.vz = 1.5 + 3 * rnd(st);
  }
  if (shot && !tips) b.shot = -1;
  does(fists ? 'punch' : 'parry');
  // what his fingertips did not keep out was no save
  const goes = tips ? crossing({ x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz }, ownGoalX(p.side)) : null;
  const inside = goes && Math.abs(goes.y - MID_Y) < GOAL_HALF + 0.1 && goes.z < FIELD.bar - 0.1;
  event(st, inside ? 'touch' : 'parry', inside ? { ...said, extra: 2 } : said);
  if (tips && !inside) b.shot = -1;
}
