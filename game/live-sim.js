// live-sim.js - the match of an 온라인 대전 that two people play by hand at the same time (the user's "온라인 대전에서는
// 진짜 상대도 나도 온라인 일때만 되게하고 직접 캐릭터 컨트롤 하게", then "두 사람이 동시에 조작", 2026-12-20).
//
// A small 7-a-side football game seen from above. One browser (the host: the one who asked for the match) runs
// this simulation; the other sends what its player presses and draws what the host sends back (live-net.js).
// Nothing here knows about the page or the network: createMatch() makes a state, step() moves it one tick on,
// snapOf() is the small picture of a state that travels to the other browser and that live.js draws.
//
// The pitch is FIELD.w x FIELD.h (metres), the home team (side 0, the host) plays to the right, the away team
// (side 1) to the left. Each side moves ONE player at a time: the one with the ball, else the one nearest to it
// (changed by the game). The other six keep their places in the formation, follow the ball as a block, and one
// of them closes the player with the ball down; the goalkeeper keeps his goal by himself.
//   input of a side = { mx, my, a, b, c } (c = how many times 드리블 was pressed, since 2026-12-20): mx / my = the stick (-1..1), a / b = how many times 패스 and 슛 were
//   pressed so far (counters, so a press that travels twice is still one press). With the ball: a = pass to the
//   team-mate the stick points at, b = shot at the goal (the stick picks the corner). Without it: both = tackle.
// There are no throw-ins and no corners: the ball comes back off the boards around the pitch, as in a hall.
// A card's OVR makes its player a little faster, his shot harder and truer, his tackle and (in goal) his hands
// surer. Everything random comes from the state's own seed: the same inputs give the same match.
// No DOM. step() never throws on a state it made itself.

import { FORMATIONS, OVR_MAX } from './data.js';
import { cleanStyles, stylesOf, STYLE_IDS } from './playstyle.js';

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

const DT = 1 / TICK_HZ;
const T = (seconds) => Math.round(seconds * TICK_HZ);
const MID_Y = FIELD.h / 2;
const MID_X = FIELD.w / 2;
const GOAL_HALF = (FIELD.gy1 - FIELD.gy0) / 2;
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
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const hyp = Math.hypot;
/** The most a player turns in one tick (radians): half a turn takes a quarter of a second. */
const TURN = 0.42;
// shots (2026-12-20): on target for sure from inside AIM_RANGE metres; opponents within PIERCE_R metres of the shooter
// cannot stop the ball for PIERCE_S seconds
// how near the ball a tackle reaches, and from how far an outfield player gets a ball that rolls slowly or is meant for
// him; live.js draws both as yellow circles round the steered player (the user's "수비 태클 범위 노란색 원으로하고,
// 공잡는 범위도 노란색 원", 2026-12-21)
export const TACKLE_R = 2.3;
export const CATCH_R = 1.7;
export const AIM_RANGE = 30;
export const PIERCE_R = 2.6;
export const PIERCE_S = 0.45;
// the dribble (the user's "드리블도 존재해서 관통할수 있게 수비수", 2026-12-20): for DRIBBLE_S seconds the player with the
// ball runs DRIBBLE_K times as fast, outfield opponents cannot take the ball off him and do not stand in his way;
// then he must wait DRIBBLE_CD seconds for the next one
export const DRIBBLE_S = 0.6;
export const DRIBBLE_K = 1.3;
export const DRIBBLE_CD = 2.5;
// the shot gauge (the user's "슛 게이지하고드리블 게이지 보이게", 2026-12-20): a shot comes with a power 0..100 (`p` in
// the input, how long the key was held); its speed is 0.88 (power 0) to 1.05 (power 100) times the player's own. A
// shot without a power (the computer's, an older page's) has SHOT_POWER, which is the speed shots had before.
export const SHOT_POWER = 70;
/**
 * A pass or shot pressed while a pass is still on its way to my player is played the instant he has the ball,
 * when the press came at most this many seconds before (2026-12-22, from the input notes the user sent: an early
 * press should not be lost). Only for a ball meant for him: any other press without the ball is a tackle.
 */
export const FIRST_TIME_S = 0.5;
/**
 * Receive assist (2026-12-22): while a pass is on its way to the player a side steers he runs to meet it by himself
 * and the stick only says where he goes once he has it. (With the arrow of the pass still held he ran away from the
 * ball and nobody got it: next to no such pass arrived.) The hand has him back at his first touch, after this many
 * seconds - on a long pass once the ball should have been with him -, or when the stick is turned right round, away
 * from the ball. A stick at rest never steered him here.
 */
export const RECEIVE_S = 0.9;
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
const has = (p, id) => p.ps.includes(id);
/**
 * A style of player i is at work right now: the screen shows its logo beside him (the user's "경기 내에서 플레이스타일
 * 발동시 그 선수 옆에 뜨게"). Only the styles he really has are noted; the last PX_KEEP notes travel in the picture.
 */
const PX_KEEP = 3;
function psFx(st, i, ...ids) {
  const p = st.players[i];
  const got = ids.filter((id) => id && has(p, id));
  if (!got.length) return;
  st.px.n += 1;
  st.px.list.push([st.px.n, i, got.map((id) => STYLE_IDS.indexOf(id))]);
  if (st.px.list.length > PX_KEEP) st.px.list.shift();
}
const stunT = (p, seconds) => T(seconds * (has(p, 'grit') ? PS.gritStun : 1));
/**
 * The ball flies: until it has covered `part` of `dist` nobody touches it but `only` (-1: nobody at all but the
 * players in `mask`'s complement). The picture shows it in the air (ball.air / ball.airN).
 */
function fly(st, dist, speed, part, only) {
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
const powerK = (pw) => 0.88 + 0.17 * (clamp(Number.isFinite(pw) ? pw : SHOT_POWER, 0, 100) / 100);

/** One line of at most `max` letters, without control or invisible characters (names come from the other browser). */
export function cleanLabel(x, max = 12) {
  if (typeof x !== 'string') return '';
  const t = x.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2028\u2029\u2060-\u206f\ufeff<>&"'`]/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(t).slice(0, max).join('').trim();
}

/**
 * A team as the match takes it: { name, formation, players: [7 x { id, name, pos, ovr }] } in the order of the
 * formation's slots (pos = the slot's). Anything missing or strange becomes a plain 70; never throws.
 */
export function liveTeam(raw) {
  const r = isObj(raw) ? raw : {};
  const formation = typeof r.formation === 'string' && hasOwn(FORMATIONS, r.formation) ? r.formation : '231';
  const src = Array.isArray(r.players) ? r.players : [];
  const players = FORMATIONS[formation].slots.map((s, i) => {
    const p = isObj(src[i]) ? src[i] : {};
    const ovr = Number(p.ovr);
    return {
      id: typeof p.id === 'string' && /^[A-Za-z0-9_\-.:]{1,40}$/.test(p.id) ? p.id : '',
      name: cleanLabel(p.name) || `${i + 1}번`,
      pos: s.pos,
      ovr: Number.isFinite(ovr) ? clamp(Math.round(ovr), 1, OVR_MAX) : 70,
      // his 플레이스타일 (playstyle.js), a list: as sent, or those of the person the card shows
      ps: cleanStyles(Array.isArray(p.ps) ? p.ps : stylesOf(p.person)),
    };
  });
  return { name: cleanLabel(r.name, 16), formation, players };
}

/* ------------------------------------------------------------------ the state */

function rnd(st) {
  // mulberry32 on the state's own number
  let t = (st.rs = (st.rs + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gauss = (st) => (rnd(st) + rnd(st) + rnd(st) - 1.5) * 1.15;

/** Where a slot stands when nothing happens, in its team's own frame: fx = metres from its own goal line. */
function baseOf(slot) {
  const depth = (100 - slot.y) / 100;                       // GK .10, DF .27, MF .55, FW .87
  return { fx: slot.pos === 'GK' ? 3 : 6 + depth * 52 * FIELD_K, fy: (slot.x / 100) * FIELD.h };
}
const worldX = (side, fx) => (side === 0 ? fx : FIELD.w - fx);
const worldY = (side, fy) => (side === 0 ? fy : FIELD.h - fy);
const fwdOf = (side, x) => (side === 0 ? x : FIELD.w - x);   // metres from the side's own goal line
const sgnOf = (side) => (side === 0 ? 1 : -1);
const goalXOf = (side) => (side === 0 ? FIELD.w : 0);        // the goal the side shoots at
const ownGoalX = (side) => (side === 0 ? 0 : FIELD.w);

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

function maxSpeed(p) {
  // quicker since 2026-12-20 (the user's "선수 더빠르게 움직이게": 6.2 and 6.7..8.2 before)
  if (p.pos === 'GK') return 7.0;
  // a wider spread by OVR since the user's "능력치에 따라 차이 더 크게" (2026-12-20): 7.3 (OVR 60) .. 10.2 (OVR 124);
  // 7.8 .. 9.5 over OVR 70 .. 124 before
  return OVR_FX.runMin + clamp((p.ovr - 60) / 64, 0, 1) * OVR_FX.runSpan;
}

/**
 * A new match: { home, away } = liveTeam() shapes, seed = any number, ai = [bool, bool] (a side the computer
 * plays, for tests), kick = the side that kicks off (0), seconds = the length on the clock (MATCH_SECONDS; tests play
 * shorter ones). The state is plain data (JSON-safe).
 */
export function createMatch({ home, away, seed = 1, ai = [false, false], kick = 0, seconds = MATCH_SECONDS, decide = false, extra } = {}) {
  const teams = [liveTeam(home), liveTeam(away)];
  const players = [];
  for (let side = 0; side < 2; side++) {
    const slots = FORMATIONS[teams[side].formation].slots;
    for (let i = 0; i < N; i++) {
      const b = baseOf(slots[i]);
      const tp = teams[side].players[i];
      players.push({ side, slot: i, pos: slots[i].pos, ovr: tp.ovr, bfx: b.fx, bfy: b.fy, x: 0, y: 0, vx: 0, vy: 0, dx: sgnOf(side), dy: 0, stun: 0, cd: 0, drb: 0, drbCd: 0, qs: 0, ps: Array.isArray(tp.ps) ? tp.ps.slice() : [] });
    }
  }
  const st = {
    v: 1, tick: 0, clock: 0, len: T(clamp(Number(seconds) || MATCH_SECONDS, 2, 600)), phase: 'ready', phaseT: T(1.6), score: [0, 0], goals: [],
    teams, players, ball: { x: MID_X, y: MID_Y, vx: 0, vy: 0, owner: -1, to: -1, last: -1, kick: -1, shot: -1, shotT: 0, thru: 0, thruT: 0, air: 0, airN: 0, chip: 0, kr: 0, dead: 0, deadBy: -1, no: -1, noT: 0, safe: 0, into: 0, rcv: null },
    ctl: [0, N], swT: [0, 0], seen: [null, null], ai: [!!ai[0], !!ai[1]], bot: [{ mx: 0, my: 0, a: 0, b: 0, c: 0, t: 0 }, { mx: 0, my: 0, a: 0, b: 0, c: 0, t: 0 }],
    ev: { n: 0, k: '' }, px: { n: 0, list: [] }, rs: (Math.floor(Number(seed)) || 1) >>> 0, kick: kick === 1 ? 1 : 0,
    // decide: the match must have a winner (a 코인 내기): 연장전 (et), then the 승부차기 (pk); win = its winner's side
    dec: decide === true, et: 0, pk: null, win: -1,
    // hp: who held each helper role last tick (ROLE_KEEP); buf: a press kept for a pass on its way (FIRST_TIME_S)
    hp: [[-1, -1, -1], [-1, -1, -1]], buf: [null, null],
  };
  st.len0 = st.len;
  st.etLen = T(clamp(Number(extra) || ET_SECONDS, 1, 600));   // tests play a shorter 연장전
  st.kick0 = st.kick;
  kickoff(st, st.kick);
  return st;
}

const event = (st, k) => { st.ev = { n: st.ev.n + 1, k }; };

function kickoff(st, side) {
  const b = st.ball;
  for (const p of st.players) {
    let fx = Math.min(p.bfx, MID_X - 3);
    if (p.side !== side && p.pos === 'FW') fx = Math.min(fx, MID_X - 11);
    p.x = worldX(p.side, fx);
    p.y = worldY(p.side, p.bfy);
    p.vx = 0; p.vy = 0; p.stun = 0; p.cd = 0;
    p.dx = sgnOf(p.side); p.dy = 0;
  }
  // the kicker: the first forward of the side (slot 0 is a forward in every formation)
  const k = side * N;
  const kp = st.players[k];
  kp.x = MID_X - sgnOf(side) * 0.9;
  kp.y = MID_Y;
  Object.assign(b, { x: MID_X, y: MID_Y, vx: 0, vy: 0, owner: k, to: -1, last: k, kick: k, shot: -1, shotT: 0, thru: 0, thruT: 0, air: 0, airN: 0, chip: 0, kr: 0, no: -1, noT: 0, safe: 0, into: 0, rcv: null });
  // a dead ball: a 데드 볼 player's first kick from here is special
  b.dead = T(PS.deadS); b.deadBy = k;
  st.ko = KO_BACK_T; st.koTo = -1;   // the kick-off itself: the ball goes back to a team-mate by itself (kickBack)
  st.ctl[side] = k;
  st.ctl[1 - side] = nearestOutfield(st, 1 - side, MID_X, MID_Y, -1);
  st.swT = [0, 0];
}

function nearestOutfield(st, side, x, y, skip) {
  let best = -1, bd = Infinity;
  for (let i = side * N; i < side * N + N; i++) {
    const p = st.players[i];
    if (i === skip || p.pos === 'GK') continue;
    const d = hyp(p.x - x, p.y - y) + (p.stun > 0 ? 4 : 0);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
const keeperOf = (st, side) => {
  for (let i = side * N; i < side * N + N; i++) if (st.players[i].pos === 'GK') return i;
  return side * N + N - 1;
};

/** Distance from point p to the segment a-b, and how far along it (0..1) the nearest point lies. */
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const u = l2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return { d: hyp(px - (ax + dx * u), py - (ay + dy * u)), u };
}

/* ------------------------------------------------------------------ what a press does */

/** Ticks between the kick-off whistle and the kick-off pass. */
const KO_BACK_T = T(0.2);

/**
 * The kick-off (the user's "킥오프시 무조건 뒤로 보내게", 2026-12-20): the kicker does not choose, the ball always goes
 * back to a team-mate behind him - a midfielder about ten metres away when there is one -, who is the player his
 * side steers from then on. A 데드 볼 player who receives it has his special first kick, as the kicker had before.
 */
function kickBack(st) {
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
  if (best < 0) { release(st, k, -sgn * 14, 0, -1); event(st, 'pass'); return; }   // nobody there: straight back
  const m = st.players[best];
  const d = hyp(m.x - me.x, m.y - me.y);
  const v = clamp(9 + d * 0.72, 12, 25);
  release(st, k, ((m.x - me.x) / d) * v, ((m.y - me.y) / d) * v, best);
  st.ctl[me.side] = best;
  st.koTo = best;
  event(st, 'pass');
}

function release(st, idx, vx, vy, to) {
  const b = st.ball;
  const p = st.players[idx];
  b.owner = -1; b.vx = vx; b.vy = vy; b.to = to; b.last = idx; b.kick = idx; b.shot = -1; b.shotT = 0; b.thru = 0; b.thruT = 0; b.air = 0; b.airN = 0; b.chip = 0; b.kr = 0; b.dead = 0; b.deadBy = -1; b.no = idx; b.noT = T(0.4); b.safe = 0; b.into = 0;
  const l = hyp(vx, vy) || 1;
  p.dx = vx / l; p.dy = vy / l;
  b.x = clamp(p.x + p.dx * 1.0, 0.4, FIELD.w - 0.4);
  b.y = clamp(p.y + p.dy * 1.0, 0.4, FIELD.h - 0.4);
  // rcv: how long the receive assist lasts (ticks), and the first direction the stick has while it does
  b.rcv = to >= 0 ? { t: Math.max(T(RECEIVE_S), meeting(st, to).t + T(0.3)), x: 0, y: 0 } : null;
}

/** Where and in how many ticks player i can first be at the rolling ball: { x, y, t } (at most 2.5 s ahead). */
function meeting(st, i) {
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

/** The receive assist of one side for this tick (RECEIVE_S): it runs out, or the stick calls it off. */
function receive(st, side, inp) {
  const b = st.ball, r = b.rcv;
  if (!r || r.t <= 0 || b.owner >= 0 || b.to < 0 || st.players[b.to].side !== side) return;
  r.t -= 1;
  const l = hyp(inp.mx, inp.my);
  if (l < 0.5) return;
  const mx = inp.mx / l, my = inp.my / l;
  if (!r.x && !r.y) { r.x = mx; r.y = my; return; }
  // turned round since the pass, and not towards the ball: that is meant (turned towards it he goes to it anyway)
  if (mx * r.x + my * r.y > -0.5) return;
  const p = st.players[b.to], m = meeting(st, b.to);
  if (mx * (m.x - p.x) + my * (m.y - p.y) < -0.5 * hyp(m.x - p.x, m.y - p.y)) r.t = 0;
}
/** Whether the pass on its way to player i takes him to the ball whatever the stick says. */
const receives = (st, i) => st.ball.owner < 0 && st.ball.to === i && !!st.ball.rcv && st.ball.rcv.t > 0;

function pass(st, idx, mx, my) {
  const me = st.players[idx];
  const sgn = sgnOf(me.side);
  const len = hyp(mx, my);
  const aimed = len > 0.3;
  // a throw: the keeper's 긴 스로우
  // ... or the first pass of a 데드 볼 player after a kick-off or a throw-in
  const thrown = (me.pos === 'GK' && has(me, 'gkthrow')) || (st.ball.dead > 0 && st.ball.deadBy === idx && has(me, 'deadball'));
  const sharp = has(me, 'sharp');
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
  if (best < 0) {
    // nobody that way: the ball is played into the space the stick points at (or ahead)
    const ux = aimed ? mx / len : sgn, uy = aimed ? my / len : 0;
    release(st, idx, ux * 17, uy * 17, -1);
    event(st, 'pass');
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
      event(st, 'through');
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
  event(st, lofted ? (thrown && me.pos === 'GK' ? 'lthrow' : 'long') : 'pass');
  if (lofted) psFx(st, idx, thrown ? (me.pos === 'GK' && has(me, 'gkthrow') ? 'gkthrow' : 'deadball') : 'long');
  else psFx(st, idx, 'sharp');
}

function shoot(st, idx, mx, my, pw = SHOT_POWER) {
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
    b.chip = 1; b.air = b.airN = Math.max(3, T((dk + 2) / speed));
    // over the keeper: once it has cleared him he does not get it back before the line
    if (rnd(st) < PS.chipOver) { b.thru |= 1 << keeperOf(st, 1 - me.side); b.thruT = Math.max(b.thruT, T(d / (speed * 0.85)) + 2); }
  }
  // the keeper gets less far to a curled ball
  st.ball.kr = finesse ? PS.finesseReach : 0;
  event(st, chip ? 'chip' : finesse ? 'finesse' : has(me, 'power') && outside ? 'power' : 'shot');
  psFx(st, idx, chip && 'chip', finesse && 'finesse', outside && 'power', dead && 'deadball');
}

/** The dribble: only with the ball, never the keeper, and not again before DRIBBLE_CD is over. */
function dribble(st, idx) {
  const p = st.players[idx];
  if (st.ball.owner !== idx || p.pos === 'GK' || p.drbCd > 0 || p.stun > 0) return;
  p.drb = T(has(p, 'tech') ? PS.techS : DRIBBLE_S);
  p.drbCd = T(has(p, 'tech') ? PS.techCd : DRIBBLE_CD);
  event(st, 'dribble');
  psFx(st, idx, 'rapid', 'tech');
}

function tackle(st, idx, auto = false) {
  const p = st.players[idx];
  if (p.cd > 0 || p.stun > 0) return;
  p.cd = T((auto ? 1.2 : 0.7) * (has(p, 'grit') ? PS.gritCd : 1));
  const b = st.ball;
  const d = hyp(b.x - p.x, b.y - p.y);
  const o = b.owner;
  if (o >= 0 && st.players[o].side !== p.side && d < TACKLE_R && b.safe <= 0) {
    const q = st.players[o];
    // he is dribbling: an outfield player's tackle goes into nothing
    const miss = 0.45 * (has(p, 'jockey') ? PS.jockeyMiss : 1);
    if (q.drb > 0 && p.pos !== 'GK') { p.stun = stunT(p, miss); psFx(st, idx, 'grit'); return; }
    const style = (has(p, 'jockey') ? PS.jockeyTackle : 0) + (has(p, 'bruiser') ? PS.bruiserTackle : 0) + (has(q, 'tech') ? PS.techTackle : 0) + (has(q, 'bruiser') ? PS.bruiserHold : 0);
    const chance = clamp(0.62 + (p.ovr - q.ovr) * OVR_FX.tackle - Math.max(0, d - 1) * 0.16 + style, 0.12, 0.93) * (auto ? 0.7 : 1);
    if (rnd(st) < chance) {
      q.stun = stunT(q, has(p, 'bruiser') ? PS.bruiserStun : 0.55);
      psFx(st, idx, 'jockey', 'bruiser');
      psFx(st, o, 'grit');
      b.owner = idx; b.to = -1; b.last = idx; b.kick = idx; b.shot = -1; b.no = o; b.noT = T(0.6);
      st.ctl[p.side] = idx;
      event(st, 'tackle');
    } else {
      p.stun = stunT(p, miss);
      // he kept it: by his feet or by his body
      psFx(st, o, 'tech', 'bruiser');
      psFx(st, idx, 'grit');
    }
    return;
  }
  // nothing to win yet: a short burst at the ball
  if (!auto && d > 0.01 && d < 6) { p.vx += ((b.x - p.x) / d) * 4; p.vy += ((b.y - p.y) / d) * 4; }
}

/* ------------------------------------------------------------------ the computer's player (tests, and a side nobody steers) */

function botInput(st, side) {
  const out = st.bot[side];
  const c = st.players[st.ctl[side]];
  const b = st.ball;
  const sgn = sgnOf(side);
  if (out.t > 0) out.t -= 1;
  if (b.owner === st.ctl[side]) {
    const gx = goalXOf(side);
    const dGoal = hyp(gx - c.x, MID_Y - c.y);
    let near = Infinity;
    for (let o = (1 - side) * N; o < (1 - side) * N + N; o++) {
      const q = st.players[o];
      if (q.pos === 'GK') continue;
      const ahead = sgn * (q.x - c.x) > -1;
      if (ahead) near = Math.min(near, hyp(q.x - c.x, q.y - c.y));
    }
    const aimX = gx - sgn * 9, aimY = MID_Y + (c.y > MID_Y ? 1 : -1) * 2;
    const l = hyp(aimX - c.x, aimY - c.y) || 1;
    out.mx = (aimX - c.x) / l; out.my = (aimY - c.y) / l;
    if (out.t <= 0) {
      if (c.pos === 'GK') { out.a += 1; out.t = T(0.5); out.mx = sgn; out.my = 0; }
      else if (dGoal < 19 && Math.abs(c.y - MID_Y) < 15) { out.b += 1; out.t = T(0.5); out.my = rnd(st) < 0.5 ? -1 : 1; }
      else if (near < 2.8 && c.drbCd <= 0 && rnd(st) < 0.25) { out.c += 1; out.t = T(0.7); }
      else if (near < 3.2 && !(c.drb > 0)) { out.a += 1; out.t = T(0.6); out.mx = sgn; out.my = 0; }
    }
  } else {
    const tx = b.x + b.vx * 0.2, ty = b.y + b.vy * 0.2;
    const l = hyp(tx - c.x, ty - c.y) || 1;
    out.mx = (tx - c.x) / l; out.my = (ty - c.y) / l;
    if (out.t <= 0 && b.owner >= 0 && st.players[b.owner].side !== side && l < 1.9) { out.a += 1; out.t = T(0.3); }
  }
  return out;
}

/* ------------------------------------------------------------------ one tick */

function control(st, side) {
  const b = st.ball;
  if (b.owner >= 0 && st.players[b.owner].side === side) { st.ctl[side] = b.owner; return; }
  if (st.swT[side] > 0) st.swT[side] -= 1;
  if (b.owner < 0 && b.to >= 0 && st.players[b.to].side === side) { st.ctl[side] = b.to; return; }
  const tx = b.x + b.vx * 0.25, ty = b.y + b.vy * 0.25;
  const best = nearestOutfield(st, side, tx, ty, -1);
  const cur = st.ctl[side];
  if (best < 0 || best === cur) return;
  const pc = st.players[cur], pb = st.players[best];
  const gain = hyp(pc.x - tx, pc.y - ty) - hyp(pb.x - tx, pb.y - ty);
  if (pc.pos === 'GK' || (st.swT[side] <= 0 && gain > 2.5) || pc.stun > 0) { st.ctl[side] = best; st.swT[side] = T(0.45); }
}

/** Which side defends right now: the one that does not have the ball, or that did not play it last. -1 = nobody yet. */
function defendingSide(st) {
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
function helpers(st) {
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
function targetOf(st, i, help) {
  const p = st.players[i];
  const b = st.ball;
  const side = p.side;
  const owner = b.owner;
  const mine = owner >= 0 && st.players[owner].side === side;
  const theirs = owner >= 0 && !mine;
  if (p.pos === 'GK') {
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

function movePlayers(st, inputs) {
  const b = st.ball;
  const help = helpers(st);
  // the presser tackles by himself when he is on the ball
  for (let side = 0; side < 2; side++) {
    const pr = help[side][0];
    if (pr < 0) continue;
    const q = st.players[pr];
    if (q.cd <= 0 && q.stun <= 0 && hyp(b.x - q.x, b.y - q.y) < 1.9) tackle(st, pr, true);
  }
  for (let i = 0; i < st.players.length; i++) {
    const p = st.players[i];
    if (p.drbCd > 0) p.drbCd -= 1;
    if (p.drb > 0) { p.drb -= 1; if (b.owner !== i) p.drb = 0; }
    const rapid = has(p, 'rapid');
    const sp = maxSpeed(p) * (rapid && b.owner === i ? PS.rapidBall : 1) * (p.drb > 0 ? (rapid ? PS.rapidDribble : DRIBBLE_K) : 1)
      * (has(p, 'quickstep') ? PS.quickTop : 1) * (has(p, 'grit') && b.owner !== i ? PS.gritRun : 1);   // the same with the ball (the user's "공 잡았을떄도 속도 똑같게", 2026-12-20: nine tenths before)
    if (p.cd > 0) p.cd -= 1;
    let tvx = 0, tvy = 0;
    if (p.stun > 0) {
      p.stun -= 1;
    } else {
      const inp = inputs[p.side];
      const steered = st.ctl[p.side] === i;
      const len = steered ? hyp(inp.mx, inp.my) : 0;
      if (steered && len > 0.15 && !receives(st, i)) {
        const s = Math.min(1, len);
        tvx = (inp.mx / len) * s * sp; tvy = (inp.my / len) * s * sp;
      } else if (steered && p.drb > 0) {
        // a dribble without a direction goes the way he looks
        tvx = p.dx * sp; tvy = p.dy * sp;
      } else if (!steered || (b.owner < 0 && b.to === i) || p.pos === 'GK') {
        // moved by the game (a steered player a pass is meant for runs to it by himself: RECEIVE_S)
        const t = targetOf(st, i, help[p.side]);
        const dx = t.x - p.x, dy = t.y - p.y;
        const d = hyp(dx, dy);
        // close enough is there: he does not shuffle about his spot
        if (d > 0.45) {
          const v = Math.min(sp * t.run, (d - 0.3) * 3.5);
          tvx = (dx / d) * v; tvy = (dy / d) * v;
        }
      }
    }
    const acc = has(p, 'quickstep') ? PS.quickAccel : 0.3;
    if (p.qs > 0) p.qs -= 1;
    else if (acc !== 0.3 && st.ctl[p.side] === i && hyp(p.vx, p.vy) < 2.5 && hyp(tvx, tvy) > 6) { p.qs = T(4); psFx(st, i, 'quickstep'); }
    p.vx += (tvx - p.vx) * acc;
    p.vy += (tvy - p.vy) * acc;
    p.x = clamp(p.x + p.vx * DT, 0.6, FIELD.w - 0.6);
    p.y = clamp(p.y + p.vy * DT, 0.6, FIELD.h - 0.6);
    // Where he looks: the way he runs; standing or strolling, at the ball. He turns at a limited rate, so a small
    // change of mind does not flick him round (the user's "선수 자체가 흔들리네", 2026-12-20).
    const v = hyp(p.vx, p.vy);
    let wx = 0, wy = 0;
    if (v > 1.4 || (b.owner === i && v > 0.5)) { wx = p.vx / v; wy = p.vy / v; }
    else if (b.owner !== i) {
      const bd = hyp(b.x - p.x, b.y - p.y);
      if (bd > 1.5) { wx = (b.x - p.x) / bd; wy = (b.y - p.y) / bd; }
    }
    if (wx || wy) {
      const cur = Math.atan2(p.dy, p.dx);
      let d = Math.atan2(wy, wx) - cur;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const a = cur + clamp(d, -TURN, TURN);
      p.dx = Math.cos(a); p.dy = Math.sin(a);
    }
  }
  // nobody stands inside somebody else
  for (let i = 0; i < st.players.length; i++) {
    for (let j = i + 1; j < st.players.length; j++) {
      const a = st.players[i], c = st.players[j];
      // a dribbler goes through the outfield players of the other side
      if (a.side !== c.side && ((a.drb > 0 && c.pos !== 'GK') || (c.drb > 0 && a.pos !== 'GK'))) continue;
      const dx = c.x - a.x, dy = c.y - a.y;
      const d = hyp(dx, dy);
      if (d < 1.0 && d > 0.001) {
        // a 브루저 holds his ground against a player of the other side who is none
        const ba = a.side !== c.side && has(a, 'bruiser') && !has(c, 'bruiser'), bc = a.side !== c.side && has(c, 'bruiser') && !has(a, 'bruiser');
        const push = (1.0 - d) / 2;
        const ka = ba ? 0 : bc ? 2 : 1, kc = bc ? 0 : ba ? 2 : 1;
        a.x -= (dx / d) * push * ka; a.y -= (dy / d) * push * ka;
        c.x += (dx / d) * push * kc; c.y += (dy / d) * push * kc;
      }
    }
  }
}

/**
 * A goal for `side`. Whose it is: the player who played the ball on purpose last (a shot that comes off a defender
 * or the keeper is still the shooter's). When that was a player of the side that concedes it is an own goal (the
 * user's "자책골 감지도 하게", 2026-12-20): slot = -(his slot + 1), so the game can name him.
 */
function goal(st, side) {
  const b = st.ball;
  st.score[side] += 1;
  const k = b.kick;
  const own = k < 0 || st.players[k].side !== side;
  st.goals.push({ side, slot: own ? -((k < 0 ? 0 : st.players[k].slot) + 1) : st.players[k].slot, minute: minuteOf(st.clock, st.len0 || st.len) });
  st.phase = 'goal';
  st.phaseT = T(2.4);
  st.kick = 1 - side;
  b.vx *= 0.3; b.vy *= 0.3; b.owner = -1; b.to = -1; b.shot = -1;
  event(st, own ? 'own' : 'goal');
}

function moveBall(st) {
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
      return;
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
      const chance = clamp(0.5 + (p.ovr - 80) * OVR_FX.save - (speed - 25) * 0.025, 0.1, 0.94);
      if (rnd(st) < chance) { take(); b.safe = T(1.2); event(st, 'save'); return; }
      // pushed away, back into play
      b.x = px + (ex - px) * hitU; b.y = py + (ey - py) * hitU;
      b.vx = -b.vx * 0.38 + sgnOf(p.side) * 3; b.vy = b.vy * 0.4 + (rnd(st) - 0.5) * 14;
      b.no = hit; b.noT = T(0.45); b.to = -1; b.last = hit; b.thru = 0; b.thruT = 0;
      event(st, 'save');
      return;
    }
    const meant = b.to === hit;
    const cut = has(p, 'cut') && b.shot < 0 && b.last >= 0 && st.players[b.last].side !== p.side;
    const chance = speed <= 15 ? 1 : clamp(0.5 + (p.ovr - 80) * OVR_FX.touch + (meant ? 0.42 : 0) + (cut ? PS.cutTake : 0), 0.2, 0.98);
    if (rnd(st) < chance) { take(); if (p.pos === 'GK') b.safe = T(1.0); if (cut) psFx(st, hit, 'cut'); return; }
    // it comes off him
    const ang = Math.atan2(b.vy, b.vx) + Math.PI + (rnd(st) - 0.5) * 1.6;
    b.x = px + (ex - px) * hitU; b.y = py + (ey - py) * hitU;
    b.vx = Math.cos(ang) * speed * 0.35; b.vy = Math.sin(ang) * speed * 0.35;
    b.no = hit; b.noT = T(0.35); b.to = -1; b.last = hit;
    return;
  }
  // the goals and the boards
  if (b.x <= 0 || b.x >= FIELD.w) {
    const lineX = b.x <= 0 ? 0 : FIELD.w;
    const u = b.x !== px ? (lineX - px) / (b.x - px) : 0;
    const yc = py + (b.y - py) * clamp(u, 0, 1);
    if (yc > FIELD.gy0 && yc < FIELD.gy1) { goal(st, lineX === 0 ? 1 : 0); return; }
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
}

const NO_INPUT = Object.freeze({ mx: 0, my: 0, a: 0, b: 0, c: 0, p: SHOT_POWER, k: 0, kn: -1 });
function readInput(raw) {
  if (!isObj(raw)) return NO_INPUT;
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return { mx: clamp(num(raw.mx), -1, 1), my: clamp(num(raw.my), -1, 1), a: Math.floor(num(raw.a)), b: Math.floor(num(raw.b)), c: Math.floor(num(raw.c)), p: raw.p === undefined || raw.p === null ? SHOT_POWER : clamp(Math.floor(num(raw.p)), 0, 100), k: clamp(Math.floor(num(raw.k)), 0, 3), kn: Math.floor(num(raw.kn === undefined ? -1 : raw.kn)) };
}

/**
 * Moves the match one tick (1 / TICK_HZ s) on. inputs = [home, away], each { mx, my, a, b } (a side the computer
 * plays ignores its entry). Returns the same state object.
 */
export function step(st, inputs = []) {
  st.tick += 1;
  if (st.phase === 'over') return st;
  if (st.phase === 'pens') { stepPens(st, inputs); return st; }
  if (st.phase === 'ready') {
    st.phaseT -= 1;
    if (st.phaseT <= 0) { st.phase = 'play'; event(st, 'whistle'); }
    return st;
  }
  if (st.phase === 'goal') {
    st.phaseT -= 1;
    moveBallFree(st);
    if (st.phaseT <= 0) {
      // full time, or a goal in the 연장전 (the first one wins it)
      if (st.clock >= st.len || st.et) { timeUp(st); return st; }
      kickoff(st, st.kick);
      st.phase = 'ready';
      st.phaseT = T(1.2);
    }
    return st;
  }
  const ins = [0, 1].map((side) => (st.ai[side] ? botInput(st, side) : readInput(inputs[side])));
  if (st.ko > 0) {
    // the kick-off: nobody plays the ball before it has gone back; what is pressed meanwhile is only noted
    st.ko -= 1;
    for (let side = 0; side < 2; side++) st.seen[side] = { a: ins[side].a, b: ins[side].b, c: ins[side].c || 0 };
    if (st.ko <= 0) kickBack(st);
    moveBall(st);
    st.clock += 1;
    if (st.clock >= st.len) timeUp(st);
    return st;
  }
  // the one the kick-off went to: a 데드 볼 player's first kick from there is special
  if (st.koTo >= 0 && st.ball.owner >= 0) {
    if (st.ball.owner === st.koTo) { st.ball.dead = T(PS.deadS); st.ball.deadBy = st.koTo; }
    st.koTo = -1;
  }
  control(st, 0);
  control(st, 1);
  for (let side = 0; side < 2; side++) receive(st, side, ins[side]);
  // the two sides take turns at going first, so neither is a tick ahead with its pass or its tackle
  for (let k = 0; k < 2; k++) {
    const side = (k + st.tick) & 1;
    const inp = ins[side];
    const seen = st.seen[side];
    if (!seen) { st.seen[side] = { a: inp.a, b: inp.b, c: inp.c || 0 }; continue; }
    const pa = inp.a !== seen.a, pb = inp.b !== seen.b, pc = (inp.c || 0) !== seen.c;
    seen.a = inp.a; seen.b = inp.b; seen.c = inp.c || 0;
    const c = st.ctl[side];
    // a press kept from before the ball arrived: played now that he has it, dropped when the pass went elsewhere
    const buf = st.buf ? st.buf[side] : null;
    if (buf) {
      buf.t -= 1;
      if (st.ball.owner === c && st.players[c].stun <= 0) {
        st.buf[side] = null;
        if (!pa && !pb) { if (buf.b) shoot(st, c, inp.mx, inp.my, buf.p); else pass(st, c, inp.mx, inp.my); }
      } else if (buf.t <= 0 || st.ball.owner >= 0 || st.ball.to !== c) st.buf[side] = null;
    }
    if (!pa && !pb && !pc) continue;
    if (st.players[c].stun > 0) continue;
    if (pc) dribble(st, c);
    if (!pa && !pb) continue;
    if (st.ball.owner === c) {
      if (pb) shoot(st, c, inp.mx, inp.my, inp.p);
      else pass(st, c, inp.mx, inp.my);
    } else {
      // a pass on its way to him: the press is kept and played first time (FIRST_TIME_S); he still goes at the ball
      if (st.buf && st.ball.owner < 0 && st.ball.to === c) st.buf[side] = { b: pb, p: inp.p, t: T(FIRST_TIME_S) };
      tackle(st, c);
    }
  }
  movePlayers(st, ins);
  moveBall(st);
  if (st.phase === 'play') {
    st.clock += 1;
    if (st.clock >= st.len) timeUp(st);
  }
  return st;
}

/* ------------------------------------------------------------------ the picture's shake (the screen reads it; no DOM here) */

/**
 * The picture shakes a little at the big moments (2026-12-22, from the game-feel notes the user sent): how hard by
 * the event (0..1), for SHAKE_MS, at most SHAKE_M metres of the pitch. It fades by the square of what is left, moves
 * only the camera (never a player), and is off with motion reduced.
 */
export const SHAKE = Object.freeze({ goal: 1, own: 1, pkin: 0.7, save: 0.45, pkno: 0.45, power: 0.35, post: 0.5 });
export const SHAKE_MS = 420;
export const SHAKE_M = 0.9;
/** The camera's shift (m) `ms` after a shake of strength k began: { x, y }, both 0 once it is over. */
export function shakeAt(k, ms) {
  if (!(k > 0) || !(ms >= 0) || ms >= SHAKE_MS) return { x: 0, y: 0 };
  const left = 1 - ms / SHAKE_MS;
  const a = Math.min(1, k) * left * left * SHAKE_M;
  return { x: a * Math.sin(ms * 0.093), y: a * 0.7 * Math.sin(ms * 0.127 + 1.3) };
}

/* ------------------------------------------------------------------ 연장전 and 승부차기 (a match that must have a winner) */

// The user's words of 2026-12-21: "코인 내기시 안끝나면 연장전", "연장전 끝나면 페널티킥 하는데 막는것도 할수 잇게 방향 선택해서
// 시간 준다음에", "3초정도 둘중에 한명 선택못하면 무조건 가운데로 날라가거나 서잇게".
/** The 연장전: this long, and its first goal wins. */
export const ET_SECONDS = 90;
/** A 승부차기 kick: this long to choose 위 / 가운데 / 아래 (kicker and keeper at once); no choice is 가운데. */
export const PK_PICK_S = 3;
/** Before the choice opens (whose turn it is can be read), and how long a kick is shown. */
export const PK_LEAD_S = 1.2;
export const PK_SHOW_S = 1.8;
/** Five kicks each, then one each until one side is ahead; after PK_MAX each the toss of a coin (two players who never choose would stand there for ever). */
export const PK_KICKS = 5;
export const PK_MAX = 10;
const PK_FLY_T = T(0.45);
const PK_SPOT = 11 * FIELD_K;
const pkY = (dir) => MID_Y + (dir - 1) * (FIELD.gy1 - FIELD.gy0) * 0.36;

/** The clock has run out (or a 연장전 goal fell): true when the match is over now. */
function timeUp(st) {
  if (st.dec && st.score[0] === st.score[1]) {
    if (!st.et) {
      st.et = 1;
      st.len += st.etLen || T(ET_SECONDS);
      st.kick = 1 - st.kick0;
      kickoff(st, st.kick);
      st.phase = 'ready';
      st.phaseT = T(2.2);
      event(st, 'extra');
      return false;
    }
    startPens(st);
    return false;
  }
  if (st.score[0] !== st.score[1]) st.win = st.score[0] > st.score[1] ? 0 : 1;
  st.phase = 'over';
  event(st, 'end');
  return true;
}

function startPens(st) {
  st.phase = 'pens';
  st.pk = { n: 0, side: rnd(st) < 0.5 ? 0 : 1, sc: [0, 0], log: [[], []], stage: 0, t: T(PK_PICK_S + PK_LEAD_S), pick: [-1, -1], kd: 1, gd: 1, goal: 0, done: 0 };
  setPen(st);
  event(st, 'pens');
}

/** Everybody to his place for the kick pk.n: the kicker at the spot, the other keeper on his line, the rest at the middle. */
function setPen(st) {
  const pk = st.pk, side = pk.side, sg = sgnOf(side);
  const gx = side === 0 ? FIELD.w : 0;
  const outfield = [];
  for (let i = side * N; i < side * N + N; i++) if (st.players[i].pos !== 'GK') outfield.push(i);
  const kicker = outfield[pk.log[side].length % outfield.length];
  const keeper = keeperOf(st, 1 - side);
  let row = 0;
  for (let i = 0; i < st.players.length; i++) {
    const p = st.players[i];
    p.vx = 0; p.vy = 0; p.stun = 0; p.cd = 0; p.drb = 0;
    if (i === kicker) { p.x = gx - sg * (PK_SPOT + 2.4); p.y = MID_Y; p.dx = sg; p.dy = 0; continue; }
    if (i === keeper) { p.x = gx - sg * 0.9; p.y = MID_Y; p.dx = -sg; p.dy = 0; continue; }
    // the others watch from the edge of the box, a row of each side
    p.x = gx - sg * (PK_SPOT + 14 + (p.side === side ? 0 : 3));
    p.y = MID_Y + ((row % 12) - 5.5) * 4.2;
    p.dx = sg; p.dy = 0;
    row += 1;
  }
  Object.assign(st.ball, { x: gx - sg * PK_SPOT, y: MID_Y, vx: 0, vy: 0, owner: -1, to: -1, last: kicker, kick: kicker, shot: -1, shotT: 0, thru: 0, thruT: 0, air: 0, airN: 0, chip: 0, kr: 0, dead: 0, deadBy: -1, no: -1, noT: 0, safe: 0, into: 0, rcv: null });
  st.ctl[side] = kicker;
  st.ctl[1 - side] = keeper;
  pk.kicker = kicker;
  pk.keeper = keeper;
}

/** The side that has won the 승부차기 so far, or -1. */
export function pensWinner(pk) {
  const a = pk.log[0].length, b = pk.log[1].length;
  if (a < PK_KICKS || b < PK_KICKS) {
    // in the first five: ahead by more than the other can still score
    if (pk.sc[0] > pk.sc[1] + Math.max(0, PK_KICKS - b)) return 0;
    if (pk.sc[1] > pk.sc[0] + Math.max(0, PK_KICKS - a)) return 1;
    return -1;
  }
  if (a === b && pk.sc[0] !== pk.sc[1]) return pk.sc[0] > pk.sc[1] ? 0 : 1;
  return -1;
}

function stepPens(st, inputs) {
  const pk = st.pk;
  const b = st.ball;
  if (pk.stage === 0) {
    pk.t -= 1;
    const open = pk.t <= T(PK_PICK_S);
    for (let side = 0; side < 2 && open; side++) {
      if (pk.pick[side] >= 0) continue;
      if (st.ai[side]) { if (pk.t <= T(PK_PICK_S) - T(0.7)) pk.pick[side] = Math.floor(rnd(st) * 3) % 3; continue; }
      const inp = readInput(inputs[side]);
      // the choice names its kick, so one that is still on the way from the kick before is not taken for this one
      if (inp.kn === pk.n && inp.k >= 1) pk.pick[side] = inp.k - 1;
    }
    if (pk.t > 0 && !(pk.pick[0] >= 0 && pk.pick[1] >= 0)) return;
    // no choice: the ball goes to the middle, the keeper stands in the middle
    pk.kd = pk.pick[pk.side] >= 0 ? pk.pick[pk.side] : 1;
    pk.gd = pk.pick[1 - pk.side] >= 0 ? pk.pick[1 - pk.side] : 1;
    pk.goal = pk.kd !== pk.gd ? 1 : 0;
    pk.stage = 1;
    pk.t = T(PK_SHOW_S);
    pk.done = 0;
    const sg = sgnOf(pk.side);
    const gx = pk.side === 0 ? FIELD.w : 0;
    const tx = pk.goal ? gx + sg * 1.6 : gx - sg * 1.3;
    b.vx = (tx - b.x) / (PK_FLY_T * DT);
    b.vy = (pkY(pk.kd) - b.y) / (PK_FLY_T * DT);
    const kp = st.players[pk.kicker];
    kp.x = b.x - sg * 0.8;
    event(st, 'shot');
    return;
  }
  // the kick is shown: the ball flies, the keeper goes his way
  pk.t -= 1;
  const flown = T(PK_SHOW_S) - pk.t;
  const kp = st.players[pk.keeper];
  const ky = pkY(pk.gd);
  kp.y += clamp(ky - kp.y, -0.75, 0.75);
  kp.dy = Math.sign(ky - MID_Y); kp.dx = kp.dy ? 0 : kp.dx;
  if (flown <= PK_FLY_T) { b.x += b.vx * DT; b.y += b.vy * DT; }
  if (flown === PK_FLY_T && !pk.done) {
    pk.done = 1;
    b.vx = 0; b.vy = 0;
    pk.sc[pk.side] += pk.goal;
    pk.log[pk.side].push(pk.goal);
    event(st, pk.goal ? 'pkin' : 'pkno');
  }
  if (pk.t > 0) return;
  let win = pensWinner(pk);
  if (win < 0 && pk.log[0].length >= PK_MAX && pk.log[1].length >= PK_MAX) { win = rnd(st) < 0.5 ? 0 : 1; pk.toss = 1; }
  if (win >= 0) { st.win = win; st.phase = 'over'; event(st, 'end'); return; }
  pk.n += 1;
  pk.side = 1 - pk.side;
  pk.stage = 0;
  pk.t = T(PK_PICK_S + PK_LEAD_S);
  pk.pick = [-1, -1];
  setPen(st);
}

/** After a goal the ball rolls on into the net for a moment (nobody plays it). */
function moveBallFree(st) {
  const b = st.ball;
  b.x = clamp(b.x + b.vx * DT, -2.5, FIELD.w + 2.5);
  b.y += b.vy * DT;
  b.vx *= 0.9; b.vy *= 0.9;
}

/** The minute on the scoreboard (1..90) for a clock in ticks of a match that is `len` ticks long. */
export function minuteOf(clock, len = MATCH_TICKS) {
  const l = Number(len) > 0 ? Number(len) : MATCH_TICKS;
  return clamp(Math.floor((Math.max(0, Number(clock) || 0) / l) * 90) + 1, 1, 90);
}

/* ------------------------------------------------------------------ the picture of a state */

/** Positions in a picture are whole numbers of this many per metre (centimetres; tenths at first, which made slow players' steps look jagged). */
export const SNAP_K = 100;
const r1 = (v) => Math.round(v * SNAP_K);

/**
 * What the other browser needs to draw this moment, small enough to send many times a second:
 * { n (tick), c (clock), ph ('ready' | 'play' | 'goal' | 'over'), sc [home, away], b [x, y, owner] and
 *   p [x0, y0, x1, y1, ...] in 1 / SNAP_K metres, h [where each player looks, in steps of 2 degrees], ctl [home's
 *   player, away's player], d [ticks until home's / away's steered player may dribble again], a (how high the ball is, 0..100), x (the last styles at work: [counter, player, [style numbers]] each), s (who is stunned, a bit per player), e [event counter, event name], g (goals so far: [side, slot, minute] each) }.
 */
export function snapOf(st) {
  const p = [], h = [];
  let s = 0;
  for (let i = 0; i < st.players.length; i++) {
    p.push(r1(st.players[i].x), r1(st.players[i].y));
    h.push((Math.round((Math.atan2(st.players[i].dy, st.players[i].dx) * 90) / Math.PI) + 180) % 180);
    if (st.players[i].stun > 0) s |= 1 << i;
  }
  return {
    n: st.tick, c: st.clock, ph: st.phase, sc: [st.score[0], st.score[1]], b: [r1(st.ball.x), r1(st.ball.y), st.ball.owner],
    p, h, ctl: [st.ctl[0], st.ctl[1]], d: [st.players[st.ctl[0]].drbCd | 0, st.players[st.ctl[1]].drbCd | 0],
    a: st.ball.air > 0 && st.ball.airN > 0 ? Math.round(100 * Math.sin(Math.PI * (1 - st.ball.air / st.ball.airN))) : 0,
    x: st.px.list.map((v) => [v[0], v[1], v[2].slice()]), s, e: [st.ev.n, st.ev.k], g: st.goals.map((g) => [g.side, g.slot, g.minute]),
    et: st.et ? 1 : 0, w: st.win === 0 || st.win === 1 ? st.win : -1, pk: st.pk ? pkSnap(st.pk) : null,
  };
}

/**
 * The 승부차기 in a picture: [kick number, the side that kicks, home's goals, away's goals, stage (0 choosing | 1 shown),
 * ticks left, home has chosen, away has chosen, the kick's way, the keeper's way, goal, home's kicks as bits, how
 * many, away's kicks as bits, how many, decided by the toss]. The ways are only said once the kick is shown.
 */
function pkSnap(pk) {
  const bits = (l) => l.reduce((a, v, i) => a | ((v ? 1 : 0) << i), 0);
  const shown = pk.stage === 1;
  return [pk.n, pk.side, pk.sc[0], pk.sc[1], pk.stage, Math.max(0, pk.t), pk.pick[0] >= 0 ? 1 : 0, pk.pick[1] >= 0 ? 1 : 0, shown ? pk.kd : 1, shown ? pk.gd : 1, shown && pk.done ? pk.goal : 0,
    bits(pk.log[0]), pk.log[0].length, bits(pk.log[1]), pk.log[1].length, pk.toss ? 1 : 0];
}
/** A picture's 승부차기 for the screen: { n, side, sc, stage, t (ticks), picked [home, away], kd, gd, goal, log [[1|0, ...], [...]], toss } or null. */
export function readPk(raw) {
  if (!Array.isArray(raw) || raw.length < 15) return null;
  const v = raw.map((x) => Math.round(Number(x)));
  if (v.some((x) => !Number.isFinite(x) || x < 0)) return null;
  const list = (bits, n) => Array.from({ length: clamp(n, 0, PK_MAX + 1) }, (_, i) => (bits >> i) & 1);
  return {
    n: clamp(v[0], 0, 99), side: v[1] === 1 ? 1 : 0, sc: [clamp(v[2], 0, 99), clamp(v[3], 0, 99)], stage: v[4] === 1 ? 1 : 0, t: clamp(v[5], 0, T(30)),
    picked: [v[6] === 1, v[7] === 1], kd: clamp(v[8], 0, 2), gd: clamp(v[9], 0, 2), goal: v[10] === 1 ? 1 : 0, log: [list(v[11], v[12]), list(v[13], v[14])], toss: v[15] === 1 ? 1 : 0,
  };
}

const PHASES = ['ready', 'play', 'goal', 'over', 'pens'];
const EVENTS = ['', 'pass', 'through', 'shot', 'tackle', 'save', 'miss', 'goal', 'own', 'whistle', 'end', 'dribble', 'chip', 'power', 'long', 'lthrow', 'finesse', 'extra', 'pens', 'pkin', 'pkno', 'post'];

/** A picture that came over the network, checked: the same shape or null. */
export function readSnap(raw) {
  try {
    if (!isObj(raw) || !Array.isArray(raw.p) || raw.p.length !== N * 4 || !Array.isArray(raw.b) || raw.b.length !== 3) return null;
    const int = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? clamp(n, lo, hi) : null; };
    const p = raw.p.map((v, i) => int(v, -5 * SNAP_K, ((i % 2 ? FIELD.h : FIELD.w) + 5) * SNAP_K));
    if (p.some((v) => v === null)) return null;
    const b = [int(raw.b[0], -6 * SNAP_K, (FIELD.w + 6) * SNAP_K), int(raw.b[1], -6 * SNAP_K, (FIELD.h + 6) * SNAP_K), int(raw.b[2], -1, N * 2 - 1)];
    if (b.some((v) => v === null)) return null;
    const sc = Array.isArray(raw.sc) ? [int(raw.sc[0], 0, 99), int(raw.sc[1], 0, 99)] : [0, 0];
    const ctl = Array.isArray(raw.ctl) ? [int(raw.ctl[0], 0, N - 1), int(raw.ctl[1], N, N * 2 - 1)] : [0, N];
    if (sc.some((v) => v === null) || ctl.some((v) => v === null)) return null;
    const h = Array.isArray(raw.h) && raw.h.length === N * 2 ? raw.h.map((v) => int(v, 0, 179)) : null;
    if (!h || h.some((v) => v === null)) return null;
    const g = (Array.isArray(raw.g) ? raw.g : []).slice(0, 99).map((x) => (Array.isArray(x) ? [x[0] === 1 ? 1 : 0, int(x[1], -N, N - 1) ?? -1, int(x[2], 1, 90) ?? 1] : null)).filter(Boolean);
    const e = Array.isArray(raw.e) ? [int(raw.e[0], 0, 1e9) ?? 0, EVENTS.includes(raw.e[1]) ? raw.e[1] : ''] : [0, ''];
    return {
      n: int(raw.n, 0, 1e9) ?? 0, c: int(raw.c, 0, TICK_HZ * 600) ?? 0, ph: PHASES.includes(raw.ph) ? raw.ph : 'play',
      sc, b, p, h, ctl, d: Array.isArray(raw.d) ? [int(raw.d[0], 0, 9999) ?? 0, int(raw.d[1], 0, 9999) ?? 0] : [0, 0], a: int(raw.a, 0, 100) ?? 0,
      x: (Array.isArray(raw.x) ? raw.x : []).slice(-PX_KEEP).map((v) => (Array.isArray(v) && Array.isArray(v[2]) ? [int(v[0], 0, 1e9), int(v[1], 0, N * 2 - 1), v[2].slice(0, 6).map((k) => int(k, 0, STYLE_IDS.length - 1)).filter((k) => k !== null)] : null)).filter((v) => v && v[0] !== null && v[1] !== null && v[2].length),
      s: int(raw.s, 0, (1 << (N * 2)) - 1) ?? 0, e, g,
      et: raw.et === 1 ? 1 : 0, w: raw.w === 0 || raw.w === 1 ? raw.w : -1,
      pk: Array.isArray(raw.pk) && raw.pk.length <= 20 && readPk(raw.pk) ? raw.pk.slice(0, 16).map((x) => Math.max(0, Math.round(Number(x)) || 0)) : null,
    };
  } catch {
    return null;
  }
}

/**
 * The picture between two pictures (u = 0..1), for a smooth screen; the later one's words. With max > 1 the
 * movement from a to b may be carried on past b (u up to max), for a moment when the next picture is late.
 */
export function mixSnap(a, b, u, max = 1) {
  if (!a) return b;
  if (!b) return a;
  const t = clamp(u, 0, Math.max(1, Number(max) || 1));
  const mix = (x, y) => x + (y - x) * t;
  // a jump (a kick-off puts everybody back) is not slid through
  const jump = Math.abs(b.b[0] - a.b[0]) > 15 * SNAP_K || Math.abs(b.b[1] - a.b[1]) > 15 * SNAP_K;
  if (jump) return b;
  return { ...b, b: [mix(a.b[0], b.b[0]), mix(a.b[1], b.b[1]), b.b[2]], p: b.p.map((v, i) => mix(a.p[i], v)) };
}

/**
 * The goals of a finished (or stopped) match as the game lists them for the side `me` (0 | 1):
 * { gf, ga, scorers: [{ team: 'DT' | 'OP', id, name, minute }] } with 'DT' = `me`. teams = [home, away] (liveTeam).
 */
export function liveResult(teams, score, goals, me) {
  const side = me === 1 ? 1 : 0;
  const t = [liveTeam(teams && teams[0]), liveTeam(teams && teams[1])];
  const scorers = [];
  for (const g of Array.isArray(goals) ? goals : []) {
    const gs = Array.isArray(g) ? { side: g[0], slot: g[1], minute: g[2] } : g;
    if (!isObj(gs)) continue;
    const s = gs.side === 1 ? 1 : 0;
    const slot = Number.isInteger(gs.slot) && gs.slot >= -N && gs.slot < N ? gs.slot : -1;
    // an own goal (slot < 0) counts for the side `s`; it was a player of the other side who put it in
    const pl = slot >= 0 ? t[s].players[slot] : null;
    const culprit = slot < 0 ? t[1 - s].players[-slot - 1] : null;
    scorers.push({ team: s === side ? 'DT' : 'OP', id: pl ? pl.id : '', name: pl ? pl.name : culprit ? `자책골 ${culprit.name}` : '자책골', minute: clamp(Math.round(Number(gs.minute)) || 1, 1, 90) });
  }
  const sc = Array.isArray(score) ? score : [0, 0];
  const n = (v) => clamp(Math.floor(Number(v)) || 0, 0, 99);
  return { gf: n(sc[side]), ga: n(sc[1 - side]), scorers };
}
