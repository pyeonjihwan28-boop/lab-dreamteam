// live-ball.js - the ball of the hand-played match: how it rolls and flies, the goal frame, the boards, and who gets
// to it first. It knows where the players are but nobody's intentions: what a keeper does with a ball in his reach is
// handed in by the tick (live-keeper.js), and a goal is only reported - live-sim.js counts it.

import { DT, FIELD, FIELD_K, N, OVR_FX, PS, T, clamp, event, goalXOf, has, hyp, maxSpeed, psFx, rnd, segDist } from './live-base.js';

// 골대 (2026-12-22): a shot that crosses the goal line this near outside a post hit the post
export const POST_R = 0.6 * FIELD_K;
export const POST_BOUNCE = 0.72;
/** -1 = the upper post, 1 = the lower one, 0 = neither (y = where the ball crosses the goal line, outside the goal). */
export function postAt(y) {
  if (!Number.isFinite(y)) return 0;
  if (y <= FIELD.gy0 && y >= FIELD.gy0 - POST_R) return -1;
  if (y >= FIELD.gy1 && y <= FIELD.gy1 + POST_R) return 1;
  return 0;
}
// from how far an outfield player gets a ball that rolls slowly or is meant for him; live.js draws it as a yellow
// circle round the steered player (the user's "공잡는 범위도 노란색 원", 2026-12-21)
export const CATCH_R = 1.7;

/**
 * The ball flies: until it has covered `part` of `dist` nobody touches it but `only` (-1: nobody at all but the
 * players in `mask`'s complement). The picture shows it in the air (ball.air / ball.airN).
 */
export function fly(st, dist, speed, part, only) {
  const b = st.ball;
  // the ball slows as e^(-0.62 t): the time it needs for part * dist
  const x = Math.min(0.95, (part * dist * 0.62) / Math.max(1, speed));
  const ticks = Math.max(2, T(-Math.log(1 - x) / 0.62));
  let mask = 0;
  for (let i = 0; i < st.players.length; i++) if (i !== only) mask |= 1 << i;
  b.thru |= mask;
  b.thruT = Math.max(b.thruT, ticks);
  b.air = ticks; b.airN = ticks;
}

/** Where and in how many ticks player i can first be at the rolling ball: { x, y, t } (at most 2.5 s ahead). */
export function meeting(st, i) {
  const b = st.ball, p = st.players[i];
  const sp = maxSpeed(p), k = Math.exp(-0.62 * DT);   // the ball slows as in moveBall
  let x = b.x, y = b.y, vx = b.vx, vy = b.vy, t = 0;
  while (t < T(2.5)) {
    t += 1;
    x += vx * DT; y += vy * DT;
    vx *= k; vy *= k;
    // within a step of it, a tenth of a second after he sets off
    if (hyp(x - p.x, y - p.y) - 1.2 <= sp * Math.max(0, t * DT - 0.1)) break;
  }
  return { x: clamp(x, 0.6, FIELD.w - 0.6), y: clamp(y, 0.6, FIELD.h - 0.6), t };
}

/**
 * The ball moves one tick on. hands(st, i, touch) = what a keeper does with a fast ball in his reach (live-keeper.js).
 * Returns the side that has scored, or -1.
 */
export function moveBall(st, hands) {
  const b = st.ball;
  if (b.noT > 0) { b.noT -= 1; if (b.noT <= 0) b.no = -1; }
  if (b.safe > 0) b.safe -= 1;
  if (b.shotT > 0) { b.shotT -= 1; if (b.shotT <= 0) b.shot = -1; }
  if (b.thruT > 0) { b.thruT -= 1; if (b.thruT <= 0) b.thru = 0; }
  if (b.air > 0) b.air -= 1;
  if (b.dead > 0) { b.dead -= 1; if (b.owner !== b.deadBy) { b.dead = 0; b.deadBy = -1; } }
  if (b.owner >= 0) {
    const p = st.players[b.owner];
    if (p.stun > 0) {
      b.owner = -1; b.vx = p.vx * 0.5; b.vy = p.vy * 0.5; b.to = -1;
    } else {
      b.x = clamp(p.x + p.dx * 0.95, 0.4, FIELD.w - 0.4);
      b.y = clamp(p.y + p.dy * 0.95, 0.4, FIELD.h - 0.4);
      b.vx = p.vx; b.vy = p.vy; b.last = b.owner; b.kick = b.owner; b.shot = -1;
      // an opponent on the ball may take it off his foot
      if (b.safe <= 0) {
        for (let o = (1 - p.side) * N; o < (1 - p.side) * N + N; o++) {
          const q = st.players[o];
          if (q.stun > 0 || o === b.no || (p.drb > 0 && q.pos !== 'GK')) continue;   // not off a dribbler's foot
          if (hyp(q.x - b.x, q.y - b.y) < 0.95 && rnd(st) < clamp(0.035 + (q.ovr - p.ovr) * OVR_FX.steal, 0.005, 0.1) * (has(q, 'jockey') ? PS.jockeySteal : 1) * (has(p, 'tech') ? PS.techSteal : 1) * (has(p, 'bruiser') ? PS.bruiserSteal : 1)) {
            b.no = b.owner; b.noT = T(0.5);
            b.owner = o; b.last = o; b.kick = o; b.to = -1;
            event(st, 'tackle');
            psFx(st, o, 'jockey');
            break;
          }
        }
      }
      return -1;
    }
  }
  const px = b.x, py = b.y;
  b.x += b.vx * DT;
  b.y += b.vy * DT;
  const k = Math.exp(-0.62 * DT);
  b.vx *= k; b.vy *= k;
  if (hyp(b.vx, b.vy) < 0.25) { b.vx = 0; b.vy = 0; }
  // the stretch the ball covered ends at a goal line: once over it nobody plays it any more (before 2026-12-22 a
  // keeper whose nearest point lay behind the line still took it; from the physics notes the user sent)
  let ex = b.x, ey = b.y;
  if ((ex < 0 || ex > FIELD.w) && ex !== px) {
    const lx = ex < 0 ? 0 : FIELD.w;
    ey = py + (b.y - py) * clamp((lx - px) / (ex - px), 0, 1);
    ex = lx;
  }
  // who gets to it first on this stretch
  let hit = -1, hitU = 2;
  const speed = hyp(b.vx, b.vy);
  for (let i = 0; i < st.players.length; i++) {
    if (i === b.no || (b.thru >> i) & 1) continue;
    const p = st.players[i];
    if (p.stun > 0) continue;
    // (the keeper's reach grew with his goal on 2026-12-21: he covers the share of it that he covered before)
    // an outfield player gets a ball that is meant for him or rolls slowly from further away (the user's "공 잡히는
    // 범위 더 넓히고", 2026-12-20: 1.05 m for everything before); a hard ball meant for somebody else he must be on
    // 가로채기: a pass of the other side (not a shot) he reaches from further away
    const cutting = has(p, 'cut') && b.shot < 0 && b.last >= 0 && st.players[b.last].side !== p.side;
    const reach = p.pos === 'GK' ? (speed > 10 ? 1.9 : 1.7) * FIELD_K - (b.shot >= 0 ? b.kr || 0 : 0) : cutting ? PS.cutReach : (b.to === i || speed <= 15 ? CATCH_R : 1.1);
    const sd = segDist(p.x, p.y, px, py, ex, ey);
    if (sd.d < reach && sd.u < hitU) { hitU = sd.u; hit = i; }
  }
  if (hit >= 0) {
    const p = st.players[hit];
    const take = () => {
      b.owner = hit; b.to = -1; b.last = hit; b.kick = hit; b.shot = -1; b.thru = 0; b.thruT = 0; b.air = 0; b.chip = 0; b.kr = 0; b.vx = 0; b.vy = 0;
      b.x = px + (ex - px) * hitU; b.y = py + (ey - py) * hitU;
      st.ctl[p.side] = hit;
    };
    if (p.pos === 'GK' && speed > 10) {
      hands(st, hit, { x: px + (ex - px) * hitU, y: py + (ey - py) * hitU, speed, take });
      return -1;
    }
    const meant = b.to === hit;
    const cut = has(p, 'cut') && b.shot < 0 && b.last >= 0 && st.players[b.last].side !== p.side;
    const chance = speed <= 15 ? 1 : clamp(0.5 + (p.ovr - 80) * OVR_FX.touch + (meant ? 0.42 : 0) + (cut ? PS.cutTake : 0), 0.2, 0.98);
    if (rnd(st) < chance) { take(); if (p.pos === 'GK') b.safe = T(1.0); if (cut) psFx(st, hit, 'cut'); return -1; }
    // it comes off him
    const ang = Math.atan2(b.vy, b.vx) + Math.PI + (rnd(st) - 0.5) * 1.6;
    b.x = px + (ex - px) * hitU; b.y = py + (ey - py) * hitU;
    b.vx = Math.cos(ang) * speed * 0.35; b.vy = Math.sin(ang) * speed * 0.35;
    b.no = hit; b.noT = T(0.35); b.to = -1; b.last = hit;
    return -1;
  }
  // the goals and the boards
  if (b.x <= 0 || b.x >= FIELD.w) {
    const lineX = b.x <= 0 ? 0 : FIELD.w;
    const u = b.x !== px ? (lineX - px) / (b.x - px) : 0;
    const yc = py + (b.y - py) * clamp(u, 0, 1);
    if (yc > FIELD.gy0 && yc < FIELD.gy1) return lineX === 0 ? 1 : 0;
    // a shot that went past the goal it was meant for; within POST_R of a post it is the post (2026-12-22): its own
    // event, and the ball comes back livelier and away from the goal mouth
    let bounce = 0.55;
    if (b.shot >= 0 && b.shotT > 0 && goalXOf(st.players[b.shot].side) === lineX) {
      b.shot = -1;
      const post = postAt(yc);
      if (post) { bounce = POST_BOUNCE; b.vy += post * Math.abs(b.vx) * 0.3; event(st, 'post'); } else event(st, 'miss');
    }
    b.x = lineX === 0 ? 0.3 : FIELD.w - 0.3;
    b.vx = -b.vx * bounce;
    b.to = -1;
  }
  // the side boards (for a while on 2026-12-20 a ball over a touchline was a throw-in, for the 플레이스타일 롱 스로; both
  // went again with the user's "롱 스로 없애")
  if (b.y <= 0.3) { b.y = 0.3; b.vy = -b.vy * 0.6; }
  if (b.y >= FIELD.h - 0.3) { b.y = FIELD.h - 0.3; b.vy = -b.vy * 0.6; }
  return -1;
}

/** After a goal the ball rolls on into the net for a moment (nobody plays it). */
export function moveBallFree(st) {
  const b = st.ball;
  b.x = clamp(b.x + b.vx * DT, -2.5, FIELD.w + 2.5);
  b.y += b.vy * DT;
  b.vx *= 0.9; b.vy *= 0.9;
}
