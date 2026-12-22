// 온라인 4강 토너먼트 (the user's "4명이서 온라인으로 4강 토너먼트도 할수 있게", 2026-12-21): four people in the
// game right now play two 준결승 and a 결승, every match a hand-played live match (live.js) that must have a winner
// (연장전, 승부차기). This file is the part without a screen: the lines the four browsers send each other and what
// the bracket is.
//
// The lines travel as the 온라인 대전's handshake lines do (the 우편함, kind 'duel'): { y: 'cup', m: t, c: body },
// t = the tournament's id. body:
//   host -> each of the three:   { y: 'inv', name, b }              "come and play" (b = the 참가비, 0 = none)
//   invited -> host:             { y: 'yes', name, pw } | { y: 'no', why }
//   host -> each of the three:   { y: 'go', ps: [{ id, name, pw } x4], b }   the bracket: ps[0] v ps[1], ps[2] v ps[3]
//                                { y: 'off' }                       it does not take place
//   a player of a match -> the other three:
//                                { y: 'res', r, w, s: [a, b], x }   match r (0, 1 = 준결승, 2 = 결승) was won by ps[w];
//                                                                   s = the score in the pair's order; x = 1 부전승
// Nobody runs the tournament: every browser keeps the bracket and takes a result from one of that match's two
// players, the first one it hears. 참가비 (the user's "우승 보상 넣기", 2026-12-21): the host may set a fee in game
// coins; each of the four pays it when the bracket is told and the champion takes all four. No 트로피 move.
// A match that cannot be played is decided: a player who is not there loses (부전승), two players whose browsers
// cannot be connected draw lots (tossWinner: the same on both sides).
// No DOM.

import { cleanLabel } from './live-sim.js';

export const CUP_YS = Object.freeze(['inv', 'yes', 'no', 'go', 'off', 'res']);
export const CUP_SIZE = 4;
/** How long the host waits for the three answers, and an invited player for the bracket (ms). */
export const CUP_JOIN_MS = 45000;
/** How long a player waits in the room for the rival's call before the match is theirs by 부전승 (ms). */
export const CUP_RIVAL_MS = 90000;
/** The caller waits this long before calling, so the rival's room is up (ms). */
export const CUP_CALL_DELAY_MS = 2500;
export const ROUND_NAMES = Object.freeze(['준결승 1', '준결승 2', '결승']);
/** 참가비 the host can choose (game coins; 0 = none), and the most a line may name. */
export const CUP_FEES = Object.freeze([0, 1000, 5000, 10000, 50000, 100000]);
export const CUP_FEE_MAX = 1000000;

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const T_RE = /^[a-z0-9]{8,24}$/;
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const int = (x, lo, hi) => {
  const n = Math.round(Number(x));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : lo;
};

/** A 참가비 as a whole number of coins, 0 (none) .. CUP_FEE_MAX. */
export function cleanFee(v) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(CUP_FEE_MAX, n) : 0;
}

/** What the champion takes: the four fees. */
export function cupPrize(fee) {
  return cleanFee(fee) * CUP_SIZE;
}

/** Whether `t` can be a tournament's id. */
export function isCupId(t) {
  return typeof t === 'string' && T_RE.test(t);
}

/** A tournament line's body as it is kept, or null. */
export function cleanCup(raw) {
  if (!isObj(raw) || !CUP_YS.includes(raw.y)) return null;
  const out = { y: raw.y };
  if (raw.y === 'inv') { out.name = cleanLabel(raw.name, 16); out.b = cleanFee(raw.b); }
  if (raw.y === 'yes') { out.name = cleanLabel(raw.name, 16); out.pw = int(raw.pw, 0, 999); }
  if (raw.y === 'no') out.why = raw.why === 'busy' || raw.why === 'poor' ? raw.why : '';
  if (raw.y === 'go') {
    if (!Array.isArray(raw.ps) || raw.ps.length !== CUP_SIZE) return null;
    const ps = [];
    for (const p of raw.ps) {
      if (!isObj(p) || typeof p.id !== 'string' || !ID_RE.test(p.id) || ps.some((q) => q.id === p.id)) return null;
      ps.push({ id: p.id, name: cleanLabel(p.name, 16) || '플레이어', pw: int(p.pw, 0, 999) });
    }
    out.ps = ps;
    out.b = cleanFee(raw.b);
  }
  if (raw.y === 'res') {
    if (![0, 1, 2].includes(raw.r) || ![0, 1, 2, 3].includes(raw.w)) return null;
    out.r = raw.r;
    out.w = raw.w;
    const s = Array.isArray(raw.s) ? raw.s : [];
    out.s = [int(s[0], 0, 99), int(s[1], 0, 99)];
    out.x = raw.x === 1 || raw.x === true ? 1 : 0;
  }
  return out;
}

/** A new tournament id. */
export function newCupId(rng = Math.random) {
  let s = '';
  while (s.length < 14) s += Math.floor(rng() * 36 ** 6).toString(36).padStart(6, '0');
  return s.slice(0, 14);
}

/** The four in the bracket's order, drawn by lot (a copy). */
export function drawBracket(ps, rng = Math.random) {
  const a = ps.slice(0, CUP_SIZE);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A tournament as one browser keeps it: { t, ps, me (my place in ps), fee, res: [r0, r1, r2] (null | { w, s, x }), wait: [] }. */
export function createCup(t, ps, myId, fee = 0) {
  const me = ps.findIndex((p) => p.id === myId);
  return { t, ps: ps.map((p) => ({ id: p.id, name: p.name, pw: p.pw })), me, fee: cleanFee(fee), res: [null, null, null], wait: [] };
}

/** The two places that play match r, or null while the 결승's are not known. */
export function pairOf(cup, r) {
  if (r === 0) return [0, 1];
  if (r === 1) return [2, 3];
  if (r === 2 && cup.res[0] && cup.res[1]) return [cup.res[0].w, cup.res[1].w];
  return null;
}

function take(cup, from, body) {
  if (cup.res[body.r]) return 'old';
  const pair = pairOf(cup, body.r);
  if (!pair) return 'early';
  const who = cup.ps.findIndex((p) => p.id === from);
  if (!pair.includes(who) || !pair.includes(body.w)) return 'bad';
  cup.res[body.r] = { w: body.w, s: [body.s[0], body.s[1]], x: body.x ? 1 : 0 };
  return 'ok';
}

/**
 * A result line from `from` (a player's id): true when the bracket changed. A 결승's result that comes before
 * both 준결승 are known waits for them.
 */
export function applyRes(cup, from, raw) {
  const body = cleanCup(raw);
  if (!body || body.y !== 'res') return false;
  const how = take(cup, from, body);
  if (how === 'early') { if (cup.wait.length < 8) cup.wait.push({ from, body }); return false; }
  if (how !== 'ok') return false;
  // the ones that waited: taken now, or kept waiting
  for (const w of cup.wait.splice(0)) { if (take(cup, w.from, w.body) === 'early') cup.wait.push(w); }
  return true;
}

/** The winner's place once the 결승 is decided, else -1. */
export function champion(cup) {
  return cup.res[2] ? cup.res[2].w : -1;
}

/**
 * What I do next: { r, rival (place), caller (I make the call) } for a match of mine that can be played now,
 * { wait: true } while my 결승 rival is not known, { out: true } when I lost, { done: true } when it is over.
 */
export function myNext(cup) {
  if (champion(cup) >= 0) return { done: true };
  const semi = cup.me < 2 ? 0 : 1;
  if (!cup.res[semi]) {
    const pair = pairOf(cup, semi);
    return { r: semi, rival: pair[0] === cup.me ? pair[1] : pair[0], caller: pair[0] === cup.me };
  }
  if (cup.res[semi].w !== cup.me) return { out: true };
  const pair = pairOf(cup, 2);
  if (!pair) return { wait: true };
  return { r: 2, rival: pair[0] === cup.me ? pair[1] : pair[0], caller: pair[0] === cup.me };
}

/** The lot for a match whose two browsers cannot be connected: 0 or 1 (the first or second of the pair), the same everywhere. */
export function tossWinner(t, r) {
  let h = 2166136261;
  const s = `${t}:${r}`;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) >> 7) & 1;
}

/**
 * A live match's end (live-net's onEnd result, `me` = my side there) as the tournament counts it, for the pair
 * [first, second] where I am `mine` (0 | 1): { w (0 | 1 in the pair), s: [first's goals, second's], x }, or null
 * when the match never began and nobody gave up (the line broke), or the other side broke it off where it could not be
 * over (end.void): it is played again. A guest whose team is no real one (end.reason 'team') loses.
 */
export function matchOutcome(t, r, mine, end, started) {
  if (!end) return null;
  if (end.reason === 'quit') return { w: 1 - mine, s: [0, 0], x: 1 };
  if (end.reason === 'team') return { w: end.me === 0 ? mine : 1 - mine, s: [0, 0], x: 1 };   // the host (0) looked at it
  if (!end.started || !started || end.void) return null;
  const sc = Array.isArray(end.score) ? end.score : [0, 0];
  const my = int(sc[end.me], 0, 99), their = int(sc[1 - end.me], 0, 99);
  const s = mine === 0 ? [my, their] : [their, my];
  if (end.reason === 'left') return { w: mine, s, x: 1 };
  if (my !== their) return { w: my > their ? mine : 1 - mine, s, x: 0 };
  if (end.win === 0 || end.win === 1) return { w: end.win === end.me ? mine : 1 - mine, s, x: 0 };
  return { w: tossWinner(t, r), s, x: 1 };
}
