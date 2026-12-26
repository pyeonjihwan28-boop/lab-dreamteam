// live-ai.js - the heads of the players nobody steers, as the rest of the match knows them: who presses and covers, where a man wants to be,
// what the computer's own player does with his stick and his keys, and why. It decides, live-move.js moves.
//
// Four steps, a file each: what they have seen (live-eyes.js) · what the team does without the ball at its feet (live-shape.js) · what the man
// on the ball does (live-carry.js) · and the numbers behind all of it that a plan, a mood or a level changes (live-tactics.js).

import { DT, FIELD, MID_Y, N, T, busy, fwdOf, goalXOf, hyp, kicking, sgnOf, startAct } from './live-base.js';
import { meeting } from './live-ball.js';
import { aimOf, head, heads } from './live-kick.js';
import { keeperPlace } from './live-keeper.js';
import { mindOf, viewOf, watch, whim } from './live-eyes.js';
import { JOBS, aimsAt, newMind, takeOver, think } from './live-shape.js';
import { OPTIONS, awaits, carries, options } from './live-carry.js';
import { PLAN_EVEN, planCode } from './live-tactics.js';

/** What a match remembers of its heads: st.eyes, st.past, st.mind and st.bot (plain data). coach: this side's plan is the computer's own to change. */
export const newHeads = (ai, plans) => ({
  eyes: [], past: [], sd: 0, mind: [newMind(), newMind()],
  coach: [0, 1].map((s) => (ai[s] && !plans[s] ? 1 : 0)),
  bot: [0, 1].map(() => ({ mx: 0, my: 0, a: 0, b: 0, c: 0, g: 0, l: 0, s: 0, p: 70, wait: 0, had: -1, got: 0, look: 0, plan: -1, now: null, k: '', to: -1 })),
});
/** The ball lies in the middle again: everybody starts afresh. */
export function forget(st) { st.eyes = []; st.past = []; st.mind = [newMind(), newMind()]; for (const b of st.bot) Object.assign(b, { mx: 0, my: 0, s: 0, wait: 0, had: -1, plan: -1, now: null }); }

/** One tick of all heads, before anybody presses or moves: they see, and the two sides give their men their jobs. */
export function heed(st) {
  watch(st);
  for (let side = 0; side < 2; side++) if (st.coach[side] && st.tick % T(COACH_S) === 0) st.plan[side] = coachPlan(st, side);
  think(st);
  // what an opponent has just done with the ball his side has not noticed yet: the computer does not change its man for it either
  const e = st.eyes[st.eyes.length - 1];
  for (let side = 0; side < 2; side++) if (st.ai[side] && e && e.by >= 0 && st.players[e.by].side !== side && !viewOf(st, side).b.now) st.swT[side] = Math.max(st.swT[side], 2);
}

/** The computer looks at the score this often (s). */
const COACH_S = 20;
/** Its plan by the score and the clock: behind it comes out, ahead it sits back. (In the last seconds the mood does the rest: live-tactics.js moodOf.) */
function coachPlan(st, side) {
  const lead = st.score[side] - st.score[1 - side], gone = st.clock / st.len;
  if (lead === 0 || gone < 0.4) return PLAN_EVEN;
  if (lead < 0) return planCode({ mentality: 2, line: lead < -1 || gone > 0.6 ? 2 : 1, press: gone > 0.6 ? 2 : 1, width: 1, tempo: 2 });
  return planCode({ mentality: lead > 1 ? 0 : 1, line: gone > 0.6 ? 0 : 1, press: 1, width: 0, tempo: 0 });
}

/* ------------------------------------------------------------------ the computer's player */

/** The stick and the keys of a side nobody plays by hand: { mx, my, s, p and the counters a, b, c, g, l } (live-sim.js readInput). */
export function botInput(st, side) {
  const out = st.bot[side], c = st.ctl[side], b = st.ball;
  if (out.wait > 0) out.wait -= 1;
  if (b.owner === c) return carries(st, side, c, out);
  if (b.owner < 0 && b.to === c) return awaits(st, side, c, out);
  out.had = -1; out.now = null;
  // without the ball he does his job like any other man, only through his stick
  const p = st.players[c], t = aimsAt(st, c), job = st.mind[side].jobs[p.slot];
  if (!t) { out.mx = 0; out.my = 0; out.s = 0; return out; }
  const dx = t.x - p.x, dy = t.y - p.y, d = hyp(dx, dy), want = d < 0.5 ? 0 : Math.min(t.run, 0.25 + d * 0.35);
  out.mx = d > 0 ? (dx / d) * want : 0; out.my = d > 0 ? (dy / d) * want : 0;
  out.s = t.sprint ? 1 : 0;
  // the tackle: near enough, and not at once - he waits for a moment as long as his patience is
  const q = b.owner >= 0 ? st.players[b.owner] : null, l = hyp(b.x - p.x, b.y - p.y);
  if (!q || q.side === side || !job || job.k !== 'press') return out;
  if (out.wait <= 0 && l < 1.9 && st.mind[side].arrived > T(mindOf(st, side).patience * st.mind[side].rush) && !kicking(st, b.owner) && p.cd <= 0) { out.a += 1; out.wait = T(0.3); }
  return out;
}

/* ------------------------------------------------------------------ the players the game leads */

/** Which side defends right now: the one that does not have the ball, or that did not play it last. -1 = nobody yet. */
export function defendingSide(st) {
  const b = st.ball;
  const k = b.owner >= 0 ? b.owner : b.last;
  return k >= 0 ? 1 - st.players[k].side : -1;
}

/**
 * A role (the presser's) stays with the player who had it until another one is nearer by ROLE_KEEP metres. Without it two
 * players about as far away took it in turns and both ran to and fro (2026-12-22, from the game-AI notes the user sent: a
 * choice needs some commitment). `best` = the nearest now; the one who had it must still be able to have it.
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
 * [presser, cover, who goes for a loose ball] of each side, -1 where there is none (the user's "수비 자동으로 압박하게(뒷공간이
 * 텅빔)", 2026-12-20): live-shape.js has given the jobs. The presser tackles by himself when he is on the ball, after the moment his
 * head's patience takes. The man a side steers is never one of them.
 */
export function helpers(st) {
  takeOver(st);
  return st.hp = [0, 1].map((side) => {
    const m = st.mind[side], b = st.ball, at = m.roles[0], roles = m.roles.map((i) => (i === st.ctl[side] ? -1 : i));
    m.arrived = at >= 0 && b.owner >= 0 && hyp(b.x - st.players[at].x, b.y - st.players[at].y) < 4 ? m.arrived + 1 : 0;
    if (b.owner < 0 || st.players[b.owner].side === side) { roles[0] = -1; roles[1] = -1; } else roles[2] = -1;
    if (b.owner < 0 && b.to >= 0 && st.players[b.to].side === side && !(b.rcv && b.rcv.t <= 0)) roles[2] = -1;
    const pr = roles[0];
    if (pr >= 0 && m.arrived <= T(mindOf(st, side).patience * m.rush)) st.players[pr].cd = Math.max(st.players[pr].cd, 1);
    return roles;
  });
}

/** Where a player the game moves by itself wants to be: { x, y, run, sprint }. help = helpers()[his side]. */
export function targetOf(st, i, help) {
  const p = st.players[i], b = st.ball;
  if (p.pos === 'GK') return keeperPlace(st, i);
  // a pass meant for him: to where he meets it soonest; a through ball he follows into its space. So does who goes for a loose ball
  if (b.owner < 0 && (b.to === i || help[2] === i)) { const m = meeting(st, i); return { x: m.x, y: m.y, run: 1, sprint: hyp(m.x - p.x, m.y - p.y) > (p.run ? 3 : 6) && p.sta > (p.run ? 0.05 : 0.25) }; }
  return aimsAt(st, i) || { x: p.x, y: p.y, run: 0, sprint: false };
}

/** The team-mate a led man heads the ball to: [his place, the stick], the freest of those near him, or null. */
function nodTo(st, i) {
  const p = st.players[i], v = viewOf(st, p.side), f = sgnOf(p.side);
  let best = null, bs = 0;
  for (const j of v.mine) {
    const dx = v.X[j] - v.X[i], dy = v.Y[j] - v.Y[i], d = hyp(dx, dy);
    if (j === i || d < 5 || d > 20 || st.players[j].stun > 0) continue;
    let room = 9;
    for (const q of v.foes) room = Math.min(room, hyp(v.X[q] - v.X[j], v.Y[q] - v.Y[j]));
    const s = room - 2.5 + dx * 0.12;
    if (room > 2.5 && s > bs && aimOf(st, i, (f * dx) / d, (f * dy) / d) === j) { bs = s; best = [j, (f * dx) / d, (f * dy) / d]; }
  }
  return best;
}
/**
 * Does he go for a high ball with his head? At either goal always; else only when somebody is at him and there is a team-mate to head it to, or an opponent
 * would get it. A ball nobody disputes he lets come down and takes, and nobody heads it twice (along the boards one did so for half a match).
 */
export function wantsHead(st, i, z, foe) {
  if (!heads(st, i, z, foe)) return false;
  const p = st.players[i], b = st.ball;
  if (kicking(st, i)) return true;
  if (b.last === i) return false;
  if (hyp(goalXOf(p.side) - p.x, MID_Y - p.y) < 17) return true;
  const v = viewOf(st, p.side), near = v.foes.some((j) => hyp(v.X[j] - v.X[i], v.Y[j] - v.Y[i]) < 3.5);
  return near && (fwdOf(p.side, p.x) < 34 || nodTo(st, i) !== null || foe);
}
/** He heads it: to whom he has chosen, when nobody has told him anything else (live-kick.js head does it). */
export function nod(st, i) {
  const p = st.players[i];
  if (!(p.act && p.act.job) && hyp(goalXOf(p.side) - p.x, MID_Y - p.y) >= 17) {
    const to = nodTo(st, i);
    if (to) startAct(st, i, 'header', { job: { how: 'pass', mx: to[1], my: to[2], p: 50 } });
  }
  head(st, i);
}

/**
 * Who of a side slides now (live-move.js slide), or -1: only a man who is beaten - the one with the ball is past him or going past him - when nobody
 * else stands between that one and the goal, or right at the side line. It costs him a second on the grass, so never on a chance.
 */
export function slider(st, side) {
  const b = st.ball, o = b.owner;
  if (o < 0 || st.players[o].side === side || b.held || b.safe > 0 || st.players[o].drb > 0) return -1;
  const pr = st.mind[side].roles[0], p = st.players[pr];
  if (!p || p.cd > 1 || busy(p) || (!st.ai[side] && st.ctl[side] === pr)) return -1;
  const q = st.players[o], d = hyp(b.x - p.x, b.y - p.y), up = fwdOf(side, b.x);
  if (d < 2.3 || d > 4.6 || hyp(p.vx, p.vy) < 6 || sgnOf(side) * q.vx > -4 || up > 75) return -1;
  const line = Math.abs(b.y - MID_Y) > FIELD.h / 2 - 7, behind = fwdOf(side, p.x) > up - 0.5;
  const v = viewOf(st, side), last = !v.mine.some((i) => i !== pr && v.X[i] < up - 1 && Math.abs(v.Y[i] - (side ? FIELD.h - b.y : b.y)) < 14);
  if (!(behind && last) && !(line && behind)) return -1;
  // (one thought about it every half second, not one a tick)
  return whim(st, pr, st.tick >> 5, 9) < 0.5 ? pr : -1;
}

/* ------------------------------------------------------------------ why */

const says = (st, i) => (i >= 0 ? `${st.players[i].side ? 'away' : 'home'} ${st.players[i].slot}` : 'nobody');
/** What man i thinks right now, in words: what his side sees, his job or his options with what they are worth, and what he has chosen. For looking on, not for the screen. */
export function whyOf(st, i) {
  const p = st.players[i], side = p.side, v = viewOf(st, side), m = st.mind[side], n = st.bot[side], b = v.b, w = m.jobs[p.slot];
  const sees = `${says(st, i)} (${p.pos}) sees ${b.owner >= 0 ? `the ball with ${says(st, b.owner)}` : b.to >= 0 ? `a ball on its way to ${says(st, b.to)}` : 'a loose ball'}${b.now ? '' : ' (not up to date)'}; ${m.has === 1 ? 'ours' : 'theirs'} for ${((st.tick - m.since) * DT).toFixed(1)} s`;
  if (st.ball.owner === i) {
    const l = options(st, side, i, v.X[i], v.Y[i], { held: st.ball.held > 0 }), seen = new Set();
    const list = l.filter((q) => (q.k !== 'carry' || !seen.has('carry')) && seen.add(q.k)).slice(0, 7).map((q) => `${OPTIONS[q.k]}${q.to >= 0 ? ` to ${st.players[q.to].slot}` : ''} ${(100 * q.u).toFixed(1)} (${Math.round(100 * q.p)} %)`);
    return `${sees}. Can: ${list.join(' | ')}. Does: ${st.ai[side] && n.now ? OPTIONS[n.now.k] + (n.now.to >= 0 ? ` to ${st.players[n.now.to].slot}` : '') : 'what the hand says'}`;
  }
  if (!w) return `${sees}. ${p.pos === 'GK' ? 'Keeps goal' : 'The hand steers him'}`;
  return `${sees}. ${JOBS[w.k]}${w.q >= 0 ? ` (${says(st, w.q)})` : ''}, ${((st.tick - w.t) * DT).toFixed(1)} s now, on his way to ${w.x.toFixed(0)}/${w.y.toFixed(0)}${w.s ? ' at a sprint' : ''}`;
}
