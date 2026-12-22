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
//
// The parts of the engine, one file each: live-base.js (pitch, sides, dice, tables), live-ball.js, live-kick.js,
// live-keeper.js, live-move.js, live-ai.js, live-pens.js, live-snap.js. This file holds the state, the order of a tick,
// the phases and the clock, and it is the door: whatever the screen, the network and the tests need is exported here.

import { FORMATIONS, OVR_MAX } from './data.js';
import { cleanStyles, stylesOf } from './playstyle.js';
import { FIELD, MATCH_SECONDS, MATCH_TICKS, MID_X, MID_Y, N, PS, T, baseOf, clamp, event, hasOwn, isObj, nearestOutfield, sgnOf, worldX, worldY } from './live-base.js';
import { moveBall, moveBallFree } from './live-ball.js';
import { SHOT_POWER, kickBack } from './live-kick.js';
import { keeperHands } from './live-keeper.js';
import { control, movePlayers, presses, receive } from './live-move.js';
import { botInput } from './live-ai.js';
import { startPens, stepPens } from './live-pens.js';

export { FIELD, FIELD_K, MATCH_SECONDS, MATCH_TICKS, N, OVR_FX, PS, TICK_HZ } from './live-base.js';
export { CATCH_R, POST_BOUNCE, POST_R, postAt } from './live-ball.js';
export { AIM_RANGE, PIERCE_R, PIERCE_S, RECEIVE_S, SHOT_POWER } from './live-kick.js';
export { DRIBBLE_CD, DRIBBLE_K, DRIBBLE_S, FIRST_TIME_S, TACKLE_R } from './live-move.js';
export { ROLE_KEEP, keepRole } from './live-ai.js';
export { PK_KICKS, PK_LEAD_S, PK_MAX, PK_PICK_S, PK_SHOW_S, pensWinner } from './live-pens.js';
export { SNAP_K, mixSnap, readPk, readSnap, snapOf } from './live-snap.js';

// The user's words of 2026-12-21: "코인 내기시 안끝나면 연장전".
/** The 연장전: this long, and its first goal wins. */
export const ET_SECONDS = 90;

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

/** Ticks between the kick-off whistle and the kick-off pass. */
const KO_BACK_T = T(0.2);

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

/** The ball's part of a tick, and the goal it may bring. */
function roll(st) {
  const side = moveBall(st, keeperHands);
  if (side >= 0) goal(st, side);
}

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

/* ------------------------------------------------------------------ one tick */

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
  if (st.phase === 'pens') { stepPens(st, [readInput(inputs[0]), readInput(inputs[1])]); return st; }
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
    roll(st);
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
  presses(st, ins);
  movePlayers(st, ins);
  roll(st);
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

/** The minute on the scoreboard (1..90) for a clock in ticks of a match that is `len` ticks long. */
export function minuteOf(clock, len = MATCH_TICKS) {
  const l = Number(len) > 0 ? Number(len) : MATCH_TICKS;
  return clamp(Math.floor((Math.max(0, Number(clock) || 0) / l) * 90) + 1, 1, 90);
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
