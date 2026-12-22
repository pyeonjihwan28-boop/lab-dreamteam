// live-base.js - what every part of the hand-played match stands on: the pitch and the clock, the two sides, the
// state's own dice, the tables of the 플레이스타일 and of the ratings, and the notes a tick leaves for the screen.
// It imports nothing of the match, so every other live-*.js may import it (the one-file build takes no circles).

import { STYLE_IDS } from './playstyle.js';

// One and a half times as long and as wide as it was, the goals one and a half times as wide (the user's "필드 가로,
// 세로 1.5배, 골대 세로 1.5배로", 2026-12-21; 105 x 68 with goals of 12 m before). The boxes grew with it. The pitch no
// longer fits the screen: live.js shows the part round the ball.
export const FIELD_K = 1.5;
export const FIELD = Object.freeze({ w: 105 * FIELD_K, h: 68 * FIELD_K, gy0: (34 - 6) * FIELD_K, gy1: (34 + 6) * FIELD_K, boxX: 16.5 * FIELD_K, boxY0: 13.85 * FIELD_K, boxY1: 54.15 * FIELD_K });
export const TICK_HZ = 30;
/** A match lasts this long on the clock on the wall (the stops after a goal are not counted). The guest counts on it too (live-net.js END_EARLY_MS): a change needs a new LIVE_VERSION. */
export const MATCH_SECONDS = 150;
export const MATCH_TICKS = TICK_HZ * MATCH_SECONDS;
/** Players a side. */
export const N = 7;

export const DT = 1 / TICK_HZ;
export const T = (seconds) => Math.round(seconds * TICK_HZ);
export const MID_Y = FIELD.h / 2;
export const MID_X = FIELD.w / 2;
export const GOAL_HALF = (FIELD.gy1 - FIELD.gy0) / 2;
export const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const hyp = Math.hypot;

/**
 * What the 플레이스타일 change (playstyle.js has the names; the user's list, 2026-12-20). One table, so the numbers
 * can be read and tuned in one place.
 */
export const PS = Object.freeze({
  chipR: 14, chipSpeed: 0.85, chipOver: 0.5,          // 칩 슛: within chipR of the keeper the ball is lifted, and chipOver of the times it clears him
  powerSpeed: 1.15, powerIn: 1.04,                    // 파워 슛: from outside the box (inside it only a little)
  finesseErr: 0.3, finessePost: 0.9, finesseSpeed: 0.96, finesseReach: 0.45,   // 감아차기: into the corner; the keeper's reach is cut
  deadS: 6, deadSpeed: 1.1,                           // 데드 볼: for deadS after a kick-off his pass flies, his shot is harder
  quickAccel: 0.55, quickTop: 1.03,                   // 퀵 스텝: he is at speed at once (others close 0.3 of the gap a tick)
  gritRun: 1.07,                                      // 끈기와 인내: quicker without the ball
  longMin: 18, longMax: 58,                           // 긴 패스: from longMin on the pass flies (nobody but the receiver touches it)
  sharpSpeed: 1.15, sharpErr: 0.4, sharpGap: 2.4,     // 예리한 패스 (a through ball needs 3.5 m of free space otherwise)
  rapidBall: 1.06, rapidDribble: 1.42,                // 래피드
  techS: 0.85, techCd: 1.8, techTackle: -0.12, techSteal: 0.4,   // 테크니컬
  cutReach: 2.1, cutTake: 0.3,                        // 가로채기
  jockeyTackle: 0.12, jockeySteal: 2.5, jockeyMiss: 0.55,        // 견제
  gritStun: 0.5, gritCd: 0.6,                         // 끈기와 인내
  throwMin: 8, throwMax: 62,                          // 긴 스로우 (the keeper), and a 데드 볼 player's first pass
  bruiserTackle: 0.06, bruiserHold: -0.1, bruiserSteal: 0.6, bruiserStun: 0.9,   // 브루저
});
/** Has this player that style? (ps is a list: a player can have several, most have none) */
export const has = (p, id) => p.ps.includes(id);
/**
 * A style of player i is at work right now: the screen shows its logo beside him (the user's "경기 내에서 플레이스타일
 * 발동시 그 선수 옆에 뜨게"). Only the styles he really has are noted; the last PX_KEEP notes travel in the picture.
 */
export const PX_KEEP = 3;
export function psFx(st, i, ...ids) {
  const p = st.players[i];
  const got = ids.filter((id) => id && has(p, id));
  if (!got.length) return;
  st.px.n += 1;
  st.px.list.push([st.px.n, i, got.map((id) => STYLE_IDS.indexOf(id))]);
  if (st.px.list.length > PX_KEEP) st.px.list.shift();
}
export const stunT = (p, seconds) => T(seconds * (has(p, 'grit') ? PS.gritStun : 1));

export function rnd(st) {
  // mulberry32 on the state's own number
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const gauss = (st) => (rnd(st) + rnd(st) + rnd(st) - 1.5) * 1.15;

/** Where a slot stands when nothing happens, in its team's own frame: fx = metres from its own goal line. */
export function baseOf(slot) {
  const depth = (100 - slot.y) / 100;                       // GK .10, DF .27, MF .55, FW .87
  return { fx: slot.pos === 'GK' ? 3 : 6 + depth * 52 * FIELD_K, fy: (slot.x / 100) * FIELD.h };
}
export const worldX = (side, fx) => (side === 0 ? fx : FIELD.w - fx);
export const worldY = (side, fy) => (side === 0 ? fy : FIELD.h - fy);
export const fwdOf = (side, x) => (side === 0 ? x : FIELD.w - x);   // metres from the side's own goal line
export const sgnOf = (side) => (side === 0 ? 1 : -1);
export const goalXOf = (side) => (side === 0 ? FIELD.w : 0);        // the goal the side shoots at
export const ownGoalX = (side) => (side === 0 ? 0 : FIELD.w);

/**
 * How much a player's OVR counts in the hand-played match (the user's "능력치에 따라 차이 더 크게", 2026-12-20: every
 * slope here is about 1.6 to 1.8 times the one before). top: errors stop shrinking at this OVR (100 before).
 *   runMin/runSpan  top speed in m/s over OVR 60 .. 124            (7.8 + 1.7 over OVR 70 .. 124 before)
 *   thruErr/passErr/shotErr  aiming error in rad per OVR point under `top`   (.0006 / .0008 / .00055 before)
 *   shotSpeed       m/s of a shot per OVR point around 80           (.07)
 *   tackle          chance of a tackle per point of OVR difference  (.006)
 *   steal           chance per tick of a foot nick per point of OVR difference (.0006)
 *   save            a keeper's chance to hold a shot per OVR point around 80 (.005)
 *   touch           the chance to take a fast ball per OVR point around 80 (.006)
 */
export const OVR_FX = Object.freeze({ top: 110, runMin: 7.3, runSpan: 2.9, thruErr: 0.001, passErr: 0.0013, shotErr: 0.0009, shotSpeed: 0.12, tackle: 0.011, steal: 0.0011, save: 0.009, touch: 0.01 });

export function maxSpeed(p) {
  // quicker since 2026-12-20 (the user's "선수 더빠르게 움직이게": 6.2 and 6.7..8.2 before)
  if (p.pos === 'GK') return 7.0;
  // a wider spread by OVR since the user's "능력치에 따라 차이 더 크게" (2026-12-20): 7.3 (OVR 60) .. 10.2 (OVR 124);
  // 7.8 .. 9.5 over OVR 70 .. 124 before
  return OVR_FX.runMin + clamp((p.ovr - 60) / 64, 0, 1) * OVR_FX.runSpan;
}

/** What happened, for the screen and the loudspeaker: the last one, with a running number. */
export const event = (st, k) => { st.ev = { n: st.ev.n + 1, k }; };

export function nearestOutfield(st, side, x, y, skip) {
  let best = -1, bd = Infinity;
  for (let i = side * N; i < side * N + N; i++) {
    const p = st.players[i];
    if (i === skip || p.pos === 'GK') continue;
    const d = hyp(p.x - x, p.y - y) + (p.stun > 0 ? 4 : 0);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
export const keeperOf = (st, side) => {
  for (let i = side * N; i < side * N + N; i++) if (st.players[i].pos === 'GK') return i;
  return side * N + N - 1;
};

/** Distance from point p to the segment a-b, and how far along it (0..1) the nearest point lies. */
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const u = l2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return { d: hyp(px - (ax + dx * u), py - (ay + dy * u)), u };
}
