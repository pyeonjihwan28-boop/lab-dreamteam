// live-sim.js - the match of an 온라인 대전 that two people play by hand at the same time (the user's "온라인 대전에서는
// 진짜 상대도 나도 온라인 일때만 되게하고 직접 캐릭터 컨트롤 하게", then "두 사람이 동시에 조작", 2026-12-20).
//
// A small 7-a-side football game seen from above. One browser (the host: the one who asked for the match) runs
// this simulation; the other sends what its player presses and draws what the host sends back (live-net.js).
// Nothing here knows about the page or the network: createMatch() makes a state, step() moves it one tick on,
// frameOf() is what the screen needs of a state and snapOf() the same as a small picture for the other browser.
// MATCH_CONTRACT.md (beside the game folder) has every shape with an example, and who works on which file.
//
// The pitch is FIELD.w x FIELD.h (metres), the home team (side 0, the host) plays to the right, the away team
// (side 1) to the left. Each side moves ONE player at a time: the one with the ball, else the one nearest to it
// (changed by the game). The other six keep their places in the formation, follow the ball as a block, and one
// of them closes the player with the ball down; the goalkeeper keeps his goal by himself.
// What a side presses comes as one small message, readInput(): the stick, and counters of the presses, so a press that
// travels twice is still one press. With the ball: a pass to the team-mate the stick points at, a shot at the goal (the
// stick picks the corner). Without it: a tackle.
// There are no throw-ins and no corners: the ball comes back off the boards around the pitch, as in a hall.
// A card's OVR makes its player a little faster, his shot harder and truer, his tackle and (in goal) his hands
// surer. Everything random comes from the state's own seed: the same inputs give the same match.
// No DOM. step() never throws on a state it made itself.
//
// The parts of the engine, one file each: live-words.js (acts, events, phases), live-base.js (pitch, sides, dice, tables),
// live-ball.js, live-kick.js, live-keeper.js, live-move.js, live-ai.js (with live-eyes.js, live-shape.js, live-carry.js), live-tactics.js, live-stats.js, live-pens.js,
// live-snap.js. This file holds the state, the order of a tick, the phases and the clock, and it is the door: whatever the
// screen, the network and the tests need is exported here.

import { FORMATIONS, OVR_MAX } from './data.js';
import { cleanStyles, stylesOf } from './playstyle.js';
import { FIELD, HARD, MATCH_SECONDS, MATCH_TICKS, MID_X, MID_Y, N, PS, T, TICK_HZ, age, baseOf, clamp, dangerOf, event, hasOwn, hyp, isObj, nearestOutfield, sgnOf, startAct, worldX, worldY } from './live-base.js';
import { moveBall, moveBallFree } from './live-ball.js';
import { SHOT_POWER, WINDUP, bend, kickBack, strikes } from './live-kick.js';
import { guard, reach, save, smother } from './live-keeper.js';
import { control, movePlayers, newHand, noted, presses, receive, slide } from './live-move.js';
import { botInput, forget, heed, newHeads, nod, slider, wantsHead } from './live-ai.js';
import { startPens, stepPens } from './live-pens.js';
import { assistOf, newTally, tally } from './live-stats.js';
import { LEVELS, PLAN_CODES, PLAN_EVEN } from './live-tactics.js';

export { ACTS, ACT_KINDS, EVENTS, PASSES, PHASES, SHOTS } from './live-words.js';
export { EV_KEEP, FIELD, FIELD_K, HARD, MATCH_SECONDS, MATCH_TICKS, N, OVR_FX, PS, TICK_HZ, dangerOf } from './live-base.js';
export { ARC_H, BALL_R, BOARD_H, BOARD_IN, CATCH_R, FRAME_R, HAND_R, landing } from './live-ball.js';
export { AIM_RANGE, PIERCE_R, PIERCE_S, RECEIVE_S, SHOT_POWER, WINDUP } from './live-kick.js';
export { DRIBBLE_CD, DRIBBLE_K, DRIBBLE_S, FIRST_TIME_S, SPRINT_K, SPRINT_S, TACKLE_R } from './live-move.js';
export { ROLE_KEEP, keepRole, whyOf } from './live-ai.js';
export { PK_KICKS, PK_LEAD_S, PK_MAX, PK_PICK_S, PK_SHOW_S, pensWinner } from './live-pens.js';
export { COUNTS, bestPlayer, packStats, ratingOf, ratingsOf, readStats, statsOf } from './live-stats.js';
export { PICTURE_MAX, aheadOf, frameOf, mixFrames, readSnap, snapOf } from './live-snap.js';

/** How long the match stands before the first whistle, after a goal, before the kick-off that follows it, before the 연장전 (s). */
// (goal: 6.8 until 2026-12-25. The owner then asked for the replay and HYPERLAB to run at 0.75 of life up to the shot and at 0.5 from the shot to the goal, and for HYPERLAB to go on until he runs off to celebrate: that takes 6.65 s after the joy)
// (13.8 since 2026-12-26: the whole replay from above first, then HYPERLAB - the owner's "리플레이 전처럼 다 나오게")
// (start: 1.6 until 2026-12-26: the two teams walk out and stand in a row, view/lineup.js; the owner's "처음 등장할떄 경기장에 나란히 서는 것도 추가")
export const STOPS = Object.freeze({ start: 8.5, goal: 13.8, again: 1.2, extra: 2.2 });
/** The steps of a match are counted so that the first whistle, when nobody cuts the way in short, is always step WHISTLE_AT: much that the men do hangs on the count, and with a longer way in every match of every seed would have become another one. */
const WHISTLE_AT = 1.6;
/** ... so it begins with this step: how far the teams have come is counted from here on every screen, also on one that opens late. */
export const START_TICK = T(WHISTLE_AT) - T(STOPS.start);
/** 건너뛰기: this much (s) is left of the start or of a goal once everybody who plays by hand has asked for it. */
const CUT_S = 0.4;
/** ... but not in the first moments (s) of a goal: who still holds or hits his keys then plays, he does not ask (the replay was never seen). */
const HEARD_S = 3.4;   // (3.9 until 2026-12-26: the replay begins 3.25 s after a goal now, view/show.js GOAL_S.joy, and a press on 건너뛰기 from then on must count)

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

/** The number on a man's back (team = liveTeam()): 1 the keeper, from 2 on the defenders, from 6 the midfielders, from 9 the forwards. */
export function shirtNo(team, slot) {
  const { pos } = team.players[slot], from = { GK: 1, DF: 2, MF: 6, FW: 9 }[pos];
  return from + team.players.slice(0, slot).filter((p) => p.pos === pos).length;
}

/* ------------------------------------------------------------------ the state */

/**
 * A new match: { home, away } = liveTeam() shapes, seed = any number, ai = [bool, bool] (a side the computer
 * plays), kick = the side that kicks off (0), seconds = the length on the clock (MATCH_SECONDS; tests play
 * shorter ones), plans = [home's, away's] plan code (live-tactics.js), level = how strong the computer plays (a LEVELS
 * id). The state is plain data (JSON-safe).
 * Of a stadium match played by hand (league.js handMatch): edge = [home's, away's] points a side plays above its cards, bench =
 * [slots, slots] who stand at the touchline (5 대 5), from = { clock (s), et, goals } of the match it goes on with.
 */
export function createMatch({ home, away, seed = 1, ai = [false, false], kick = 0, seconds = MATCH_SECONDS, decide = false, extra, plans = [], level = 'normal', edge = null, bench = null, from = null } = {}) {
  const teams = [liveTeam(home), liveTeam(away)];
  const players = [];
  for (let side = 0; side < 2; side++) {
    const slots = FORMATIONS[teams[side].formation].slots;
    for (let i = 0; i < N; i++) {
      const b = baseOf(slots[i]);
      const tp = teams[side].players[i];
      players.push({ side, slot: i, pos: slots[i].pos, ovr: tp.ovr, bfx: b.fx, bfy: b.fy, x: 0, y: 0, vx: 0, vy: 0, dx: sgnOf(side), dy: 0, stun: 0, cd: 0, drb: 0, drbCd: 0, qs: 0, run: 0, sta: 1, act: null, come: 0, gear: 0, spent: 0, plant: 0, rest: 0, lunge: 0, clash: 0, ps: Array.isArray(tp.ps) ? tp.ps.slice() : [] });
      const p = players[players.length - 1];
      if (edge && Number(edge[side])) p.ovr = clamp(p.ovr + Number(edge[side]), 40, OVR_MAX);
      if (bench && Array.isArray(bench[side]) && bench[side].includes(i) && p.pos !== 'GK') p.out = 1;
    }
  }
  const st = {
    v: 1, tick: START_TICK, clock: 0, len: T(clamp(Number(seconds) || MATCH_SECONDS, 2, 600)), phase: 'ready', phaseT: T(STOPS.start), score: [0, 0], goals: [],
    teams, players, ball: { x: MID_X, y: MID_Y, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1, last: -1, kick: -1, born: 0, eye: 0, shot: -1, shotT: 0, thru: 0, thruT: 0, dead: 0, deadBy: -1, no: -1, noT: 0, safe: 0, held: 0, spot: null, rcv: null },
    ctl: [0, N], next: [-1, -1], swT: [0, 0], seen: [null, null], ai: [!!ai[0], !!ai[1]],
    // plan: each side's (a code of live-tactics.js); lv: how strong the computer plays (a place in LEVELS)
    plan: [0, 1].map((side) => (isPlan(plans[side]) ? plans[side] : PLAN_EVEN)), lv: Math.max(0, LEVELS.findIndex((l) => l.id === level)),
    // ev: what happened lately (event()); tal: who did what (live-stats.js); hot: danger was said; late: the last seconds too
    ev: { n: 0, list: [] }, tal: newTally(), hot: 0, late: 0, add: null, rs: (Math.floor(Number(seed)) || 1) >>> 0, kick: kick === 1 ? 1 : 0,
    // decide: the match must have a winner (a 코인 내기): 연장전 (et), then the 승부차기 (pk); win = its winner's side
    dec: decide === true, et: 0, pk: null, win: -1,
    // hp: who held each helper role last tick (ROLE_KEEP); buf: a press kept for a pass on its way (FIRST_TIME_S)
    hp: [[-1, -1, -1], [-1, -1, -1]], buf: [null, null],
    // hand: what the choice of the man each side steers goes by (live-move.js newHand)
    hand: [newHand(), newHand()],
    // eyes: the last turns of the ball, mind: each side's jobs, bot: the computer's stick, sd: the dice of the heads (live-ai.js)
    ...newHeads(ai, [0, 1].map((side) => isPlan(plans[side]))), sd: (Math.floor(Number(seed)) || 1) | 0,
  };
  st.len0 = st.len;
  st.etLen = T(clamp(Number(extra) || ET_SECONDS, 1, 600));   // tests play a shorter 연장전
  st.kick0 = st.kick;
  if (isObj(from)) goOn(st, from);
  if (st.clock || st.goals.length) { st.tick = 0; st.phaseT = T(WHISTLE_AT); }   // (이어서 하기: the teams have walked out long ago)
  kickoff(st, st.kick);
  return st;
}

/** The match goes on where another one broke off: its goals and its clock. */
function goOn(st, from) {
  for (const g of Array.isArray(from.goals) ? from.goals : []) {
    const side = g.side === 1 ? 1 : 0;
    st.goals.push({ side, slot: clamp(Math.trunc(Number(g.slot)) || 0, -N, N - 1), minute: clamp(Math.trunc(Number(g.minute)) || 1, 1, 90) });
    st.score[side] += 1;
  }
  if (from.et && st.dec) { st.et = 1; st.len += st.etLen; }
  st.clock = clamp(T(Number(from.clock) || 0), 0, st.len - 1);
}

const isPlan = (v) => Number.isInteger(v) && v >= 0 && v < PLAN_CODES;

/** Ticks between the kick-off whistle and the kick-off pass. */
const KO_BACK_T = T(0.2);
/** ... and so much of his breath a man gets back while the ball is brought to the middle. */
const KO_BREATH = 0.4;

function kickoff(st, side) {
  const b = st.ball;
  for (const p of st.players) {
    let fx = Math.min(p.bfx, MID_X - 3);
    if (p.side !== side && p.pos === 'FW') fx = Math.min(fx, MID_X - 11);
    p.x = worldX(p.side, fx);
    p.y = worldY(p.side, p.bfy);
    p.vx = 0; p.vy = 0; p.stun = 0; p.cd = 0; p.act = null;
    p.dx = sgnOf(p.side); p.dy = 0;
    p.run = 0; p.gear = 0; p.spent = 0; p.plant = 0; p.rest = 0; p.lunge = 0; p.clash = 0;
    p.sta = Math.min(1, p.sta + KO_BREATH);
  }
  // 5 대 5: two of each side stand at the touchline, beside the middle
  const sits = [0, 0];
  for (const p of st.players) if (p.out) { p.x = worldX(p.side, MID_X - 5 - 3 * sits[p.side]++); p.y = -3.5; p.dx = 0; p.dy = 1; }
  // the kicker: the first forward of the side (slot 0 is a forward in every formation)
  let k = side * N;
  while (st.players[k].out) k += 1;
  const kp = st.players[k];
  kp.x = MID_X - sgnOf(side) * 0.9;
  kp.y = MID_Y;
  Object.assign(b, { x: MID_X, y: MID_Y, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: k, to: -1, last: k, kick: k, born: st.tick, eye: 0, shot: -1, shotT: 0, thru: 0, thruT: 0, no: -1, noT: 0, safe: 0, held: 0, spot: null, rcv: null });
  // a dead ball: a 데드 볼 player's first kick from here is special
  b.dead = T(PS.deadS); b.deadBy = k;
  st.ko = KO_BACK_T; st.koTo = -1;   // the kick-off itself: the ball goes back to a team-mate by itself (kickBack)
  st.ctl[side] = k;
  st.ctl[1 - side] = nearestOutfield(st, 1 - side, MID_X, MID_Y, -1);
  st.swT = [0, 0];
  st.next = [-1, -1];
  st.hand = [newHand(), newHand()];
  st.hot = 0;
  forget(st);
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
  st.phaseT = T(STOPS.goal);
  st.kick = 1 - side;
  const said = { actor: k, power: hyp(b.vx, b.vy) / HARD, extra: side };
  event(st, own ? 'own' : 'goal', { ...said, other: own ? -1 : assistOf(st, k) });
  event(st, 'net', said);
  b.owner = -1; b.to = -1; b.shot = -1; b.held = 0;
  // everybody stands where he is until the kick-off: the scorer's side is glad, the other is not
  st.players.forEach((p, i) => { p.vx = 0; p.vy = 0; startAct(st, i, p.side === side ? 'cheer' : 'sad', { v: i === k ? 0 : 1 }); });
}

/** What a keeper's hands and a man's head do with the ball (live-ball.js moveBall asks). */
const PLAYED = Object.freeze({ reach, save, smother, heads: wantsHead, head: nod });
/** The ball's part of a tick, and the goal it may bring. */
function roll(st) {
  const side = moveBall(st, PLAYED);
  if (side >= 0) goal(st, side);
}

/** The last attack goes on this much (s) after the time is up at the most. */
export const ADDED_S = 20;
/**
 * The time is up: does the last attack go on? (The user's "역전 가능 할떄 후반에 시간 지나면 그냥 멈춤" and "그냥 소유권 바뀌면 종료",
 * 2026-12-23: the whistle came in the middle of it.) Only when a goal of the side on the ball would still change the result:
 * it is level or one goal behind. The clock stands then, and the whistle goes as soon as the other side has the ball,
 * wherever that is; after a goal; and after ADDED_S, unless a shot is on its way.
 */
function goesOn(st) {
  const b = st.ball, side = b.owner >= 0 ? st.players[b.owner].side : -1;
  if (!st.add) {
    const on = side >= 0 ? side : b.last >= 0 ? st.players[b.last].side : -1, lead = on < 0 ? 9 : st.score[on] - st.score[1 - on];
    if (lead !== 0 && lead !== -1) return false;
    st.add = { side: on, left: T(ADDED_S) };
    return true;
  }
  st.add.left -= 1;
  return !(side >= 0 && side !== st.add.side) && (st.add.left > 0 || b.shot >= 0);
}

/** The clock has run out (or a 연장전 goal fell): true when the match is over now. */
function timeUp(st) {
  if (st.dec && st.score[0] === st.score[1]) {
    if (!st.et) {
      st.et = 1;
      st.add = null;
      st.len += st.etLen || T(ET_SECONDS);
      st.kick = 1 - st.kick0;
      kickoff(st, st.kick);
      st.phase = 'ready';
      st.phaseT = T(STOPS.extra);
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

/**
 * What a side presses, checked (it may come from the other browser). Everything but the stick may be missing:
 *   mx, my  the stick, -1..1
 *   a, b, c, g, l, w, x   how often 패스, 슛, 드리블, 스루 패스, 로브, 선수 바꾸기 and 건너뛰기 were pressed so far
 *   r       how often the key one runs with was pressed: with an opponent there it is the 드리블 (live-move.js beside)
 *   p       the power of the last shot, 0..100 (SHOT_POWER)      h   1 while a kick key is held at the ball
 *   s       1 while 전력 질주 is held                              t   my plan, a code of live-tactics.js (-1: as it is)
 *   k, kn   승부차기: the way 1..3 chosen, and the number of the kick it is for
 */
export function readInput(raw) {
  const r = isObj(raw) ? raw : {};
  const num = (v, lo, hi, none = 0) => { const x = v === undefined || v === null ? none : Number(v); return Number.isFinite(x) ? clamp(x, lo, hi) : none; };
  const int = (v, lo, hi, none) => Math.floor(num(v, lo, hi, none));
  return {
    mx: num(r.mx, -1, 1), my: num(r.my, -1, 1), a: int(r.a, 0, 1e9), b: int(r.b, 0, 1e9), c: int(r.c, 0, 1e9), g: int(r.g, 0, 1e9), l: int(r.l, 0, 1e9), w: int(r.w, 0, 1e9), x: int(r.x, 0, 1e9), r: int(r.r, 0, 1e9),
    p: int(r.p, 0, 100, SHOT_POWER), h: int(r.h, 0, 1), s: int(r.s, 0, 1), t: int(r.t, -1, PLAN_CODES - 1, -1), k: int(r.k, 0, 3), kn: int(r.kn, -1, 99, -1),
  };
}

/** So many seconds before the end the last stretch is said ('late'). */
export const LATE_S = 15;
/** Danger is said when it rises over the first, and again only after it fell under the second (0..1: dangerOf). */
const HOT = [0.6, 0.35];

/** What a tick of play leaves to say: the danger at a goal, the last seconds. */
function moments(st) {
  const d = dangerOf(st), v = Math.abs(d);
  if (st.hot && v < HOT[1]) st.hot = 0;
  else if (!st.hot && v > HOT[0]) { st.hot = 1; event(st, 'danger', { power: v, extra: d > 0 ? 0 : 1 }); }
  if (!st.late && st.len - st.clock <= T(LATE_S) && st.len > T(LATE_S) * 2) { st.late = 1; event(st, 'late', { extra: LATE_S }); }
}

/** Has everybody who plays by hand pressed 건너뛰기 since the ball was last in play? */
const skips = (st, hands) => hands.some((h) => h) && hands.every((h, side) => !h || h.x !== (st.seen[side] ? st.seen[side].x : 0));

/**
 * Moves the match one tick (1 / TICK_HZ s) on. inputs = [home, away], each as readInput() takes it (a side the computer
 * plays ignores its entry). Returns the same state object.
 *
 * The order: the acts grow older · what is pressed is read · in play: the heads (live-ai.js heed), who is steered, the pass on its way (receive), the
 * presses, the kicks whose moment has come, the bodies, the ball (and a goal) · what there is to say · the counting ·
 * the clock.
 */
export function step(st, inputs = []) {
  st.tick += 1;
  if (st.phase === 'over') return st;
  age(st);
  const hands = [0, 1].map((side) => (st.ai[side] ? null : readInput(inputs[side])));
  hands.forEach((h, side) => { if (h && h.t >= 0) st.plan[side] = h.t; });
  if (st.phase === 'pens') { stepPens(st, hands.map((h) => h || readInput(null))); return st; }
  if (st.phase === 'goal' && st.phaseT > T(STOPS.goal - HEARD_S)) hands.forEach((h, side) => { if (h && st.seen[side]) st.seen[side].x = h.x; });
  if ((st.phase === 'goal' || (st.phase === 'ready' && !st.clock)) && skips(st, hands)) st.phaseT = Math.min(st.phaseT, T(CUT_S));
  if (st.phase === 'ready') {
    st.phaseT -= 1;
    if (st.phaseT <= 0) { st.phase = 'play'; event(st, 'whistle', { extra: st.clock ? 0 : 1 }); }   // (1: the match begins)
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
      st.phaseT = T(STOPS.again);
    }
    return st;
  }
  heed(st);
  const ins = hands.map((h, side) => h || botInput(st, side));
  if (st.ko > 0) {
    // the kick-off: nobody plays the ball before it has gone back; what is pressed meanwhile is only noted
    st.ko -= 1;
    for (let side = 0; side < 2; side++) st.seen[side] = noted(ins[side]);
    if (st.ko === T(WINDUP.pass)) startAct(st, st.ball.owner, 'pass', { hit: WINDUP.pass, dir: st.ball.owner < N ? Math.PI : 0 });
    if (st.ko <= 0) kickBack(st);
  } else {
    // the one the kick-off went to: a 데드 볼 player's first kick from there is special
    if (st.koTo >= 0 && st.ball.owner >= 0) {
      if (st.ball.owner === st.koTo) { st.ball.dead = T(PS.deadS); st.ball.deadBy = st.koTo; }
      st.koTo = -1;
    }
    control(st, 0, ins[0]);
    control(st, 1, ins[1]);
    for (let side = 0; side < 2; side++) receive(st, side, ins[side]);
    presses(st, ins);
    bend(st, ins);
    strikes(st);
    guard(st);
    for (let side = 0; side < 2; side++) { const i = slider(st, side); if (i >= 0) slide(st, i); }
    movePlayers(st, ins);
  }
  roll(st);
  if (st.phase === 'play') moments(st);
  tally(st);
  if (st.phase === 'play') {
    if (st.clock < st.len) st.clock += 1;
    if (st.clock >= st.len && !goesOn(st)) timeUp(st);
  }
  return st;
}

/** The minute on the scoreboard (1..90) for a clock of a match that is `len` long (both in ticks, or both in seconds). */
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
