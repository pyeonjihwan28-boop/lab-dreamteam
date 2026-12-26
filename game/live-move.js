// live-move.js - the players' bodies: who is steered and what his presses do, the way to a pass, how a body runs, sprints,
// brakes and turns and what that costs him, the dribble, the tackles, and that nobody stands inside somebody else.

import { DT, FIELD, N, OVR_FX, PS, T, busy, clamp, event, fwdOf, has, hyp, kicking, maxSpeed, psFx, rnd, startAct, stun } from './live-base.js';
import { comesIn, meeting } from './live-ball.js';
import { WINDUP, aimOf, jump, release, soars, startKick } from './live-kick.js';
import { helpers, targetOf } from './live-ai.js';

/* ------------------------------------------------------------------ the body: its numbers */

/**
 * Getting faster: what is missing to the wanted speed closes with this lag (s) plus GO_A (m/s²), so that it is reached.
 * From a stand he has nine tenths of his speed after 0.26 s: heavier than a cursor, quicker than a man (2026-12-23; a lag of
 * 0.078 s for every change before: he stopped and turned as if he weighed nothing). The first step, up to STEP (m/s), is the
 * hand's: with its shorter lag the picture answers a press two pictures later.
 */
const GO_S = 0.158, GO_A = 3.4, STEP_S = 0.08, STEP = 2.6;
/**
 * What the boots hold (m/s²): the first step of a man who stands; a man who runs - braking, turning, pushing off after a
 * turn -; a stick that is let go. So a corner taken at full speed is more than a metre wide, and right round takes 0.4 s.
 */
const START = 110, HOLD = 42, STOP = 34;
/**
 * The man a person steers is lighter on his feet (the user's "조작감이 좀 안좋고", 2026-12-23, after a match with the numbers
 * above for everybody): what is missing to the wanted speed closes with this lag (s), and his boots hold this much (m/s²).
 */
const HAND_GO = 0.085, HAND_HOLD = 95, HAND_STOP = 80;
/** After a turn of more than 60 degrees he pushes off no harder than he braked, for this long (s). */
const PLANT_S = 0.2;
/**
 * A man the game leads: softer, and below WALK (m/s) no harder than LED_WALK. To go the other way he needs longer than
 * 0.2 s, so a change of mind never makes him twitch.
 */
const LED = 36, LED_WALK = 18, WALK = 2.2;
/** The most a player turns (radians a second): half a turn takes a quarter of a second, a little longer for one who is led. */
const TURN = 12.6, TURN_LED = 10, TURN_HAND = 20;
/** With the ball at his foot he turns no faster than he can push it round himself (m/s, on top of his own speed). */
const TURN_PUSH = 7.4;
/** How fast a body that an act has (startAct's hold) comes to rest on the grass: the speed falls as e^(-GLIDE t). */
const GLIDE = 3;

/**
 * 전력 질주: so many times as fast as he runs, with and without the ball. It takes GEAR_UP s to get there. A full breath
 * lasts SPRINT_S s; it is back after JOG_S s of ordinary running, REST_S s of standing. Out of breath he runs on as always
 * and sprints again from BACK on; under TIRED he sets off more slowly (up to TIRED_GO longer).
 * The man a hand steers without the ball sprints whenever the key is down, breath or none (the user's "수비시에 shift 눌러도
 * 가속하게", 2026-12-23: the defender one takes over had mostly run himself out before, so the key did nothing 4 times in 10).
 * It costs him nothing, and he gets some of his breath back meanwhile (to FREE_BREATH), to go on with once he has the ball. He is
 * at full speed sooner too (FREE_UP): the hand is often given another man.
 */
const FREE_BREATH = 0.5, FREE_UP = 0.18;
/** With the ball he needs breath; when it is gone the key still gives a hand's man this share of it (nothing before: "이동하면서 shift 누르면 씹히는 경우", the same day). */
const SPENT_K = 0.88;
export const SPRINT_K = 1.3;
export const SPRINT_S = 8;
const GEAR_UP = 0.35, GEAR_DOWN = 0.25, JOG_S = 14, REST_S = 8, BACK = 0.2, TIRED = 0.3, TIRED_GO = 0.45;

/** Two bodies this near (m, from middle to middle) touch: shoulders push. */
const BODY = 1.2;
/**
 * A man whom a dribbler runs at from this near (m) is wrong-footed: he goes a step to the side (at most so fast, m/s) and the
 * two pass shoulder to shoulder. (Until 2026-12-23 they went through each other's middle.)
 */
const SLIP_R = 3, SLIP_V = 6.5;
/** The fastest that two who stand in each other are moved apart (m/s each): a dribble may end inside a defender. */
const PART_V = 15;
/** Two opponents who run into each other faster than this (m/s) are heard: `clash`; neither of them again for CLASH_S. */
const CLASH_V = 7, CLASH_S = 1.2;

/* ------------------------------------------------------------------ what he can do: its numbers */

// how near the ball a tackle reaches; live.js draws it as a yellow circle round the steered player (the user's "수비
// 태클 범위 노란색 원으로", 2026-12-21)
export const TACKLE_R = 2.3;
/**
 * Pressed out of reach, but not further than LUNGE_R (m), he lunges at the ball for so long (s). The tackle comes when his foot
 * is there (FOOT_R), at the latest when the lunge is over and the ball in reach.
 */
export const LUNGE_R = 6;
const LUNGE_S = 0.25, FOOT_R = 1.4;
/**
 * The next tackle comes this long (s) after one that was fought out, after one the computer's man goes into by himself, and
 * after a lunge into nothing. A press a hand makes sooner is kept for KEEP_S and played when he is ready.
 */
const TACKLE_CD = 0.7, TACKLE_CD_AUTO = 1.2, LUNGE_CD = 0.4, KEEP_S = 0.35;
/**
 * 슬라이딩: the tackle pressed out of reach at a sprint. He throws himself at the ball SLIDE_K times as fast as he runs, his feet
 * - a metre ahead of him - may meet it (SLIDE_R, m) for SLIDE_S; it is a surer tackle than a standing one (SLIDE_WON) and sends the ball away
 * (SLIDE_V, m/s), but he lies on the grass afterwards, for more than a second in all, won or not. So nobody needs it, and
 * nobody does it who only runs and presses.
 */
const SLIDE_K = 1.45, SLIDE_R = 1.25, SLIDE_S = 0.42, SLIDE_WON = 0.74, SLIDE_V = 7, SLIDE_CD = 1.4;
/**
 * A hand that sends its man at the opponent with the ball: eight keys, or a thumb on glass, cannot say the way to somebody who
 * runs. Up to CLOSE_IN (rad: half the space between two keys) beside it he takes the way that meets him, from CLOSE_OUT on
 * he goes exactly where he is told; from CLOSE_R (m) on.
 */
const CLOSE_IN = Math.PI / 8, CLOSE_OUT = 0.7, CLOSE_R = 14;
// the dribble (the user's "드리블도 존재해서 관통할수 있게 수비수", 2026-12-20): for DRIBBLE_S seconds the player with the
// ball runs DRIBBLE_K times as fast, outfield opponents cannot take the ball off him and do not stand in his way;
// then he must wait DRIBBLE_CD seconds for the next one
export const DRIBBLE_S = 0.6;
export const DRIBBLE_K = 1.3;
export const DRIBBLE_CD = 2.5;
/**
 * A pass, a shot or a dribble pressed while a pass is still on its way to my player is played the instant he has the ball,
 * when the press came at most this many seconds before (2026-12-22, from the input notes the user sent: an early
 * press should not be lost). Only for a ball meant for him: any other press without the ball is a tackle.
 */
export const FIRST_TIME_S = 0.5;
/** Who has just won the ball while he hammered at the tackle key (MASH_S): a pass pressed within WON_S s was one more tackle. */
const MASH_S = 0.4, WON_S = 0.3;
/**
 * The press of the run key is one dribble: it waits as long as the key is down, and this long (s) after, until somebody is there to be passed,
 * he may dribble again and has the ball under control (the user's "shift 누르는거 처리되는데 드리블 안되는 경우", 2026-12-23: it counted only in the very
 * tick of the press).
 */
const GO_KEPT_S = 0.35;

/* ------------------------------------------------------------------ who is steered */

/** After a press of the switch key the game leaves the choice alone for this long (s), and pressed again so soon it goes on to a third man. */
const SWITCH_S = 1;
/** After a change of its own the game waits this long (s) before the next. */
const CALM_S = 0.6;
/**
 * The ball at an opponent's foot: another man must be this much nearer (m), and for SURE_S, before he is given to me: with
 * the stick at rest, while I am steering (about a second of running), and against a man I have chosen myself (never while I
 * am steering him).
 */
const NEARER = 2.5, NEARER_HELD = 8, NEARER_CHOSEN = 13, SURE_S = 0.2;
/** The ball has just been played or changed feet: a new man is what one expects, if he is better placed at all (m). */
const NEARER_NEW = 1;

/** What a match remembers of each hand (st.hand): whom it was about, how long another has been better placed, its own choice, the men tried, its tackles (the last: one that waits), a dribble that waits (GO_KEPT_S). */
export const newHand = () => ({ on: -1, near: 0, mine: 0, tried: 0, wait: 0, mash: 0, won: 0, keep: 0, go: 0 });

/** The man of `side` who has the ball or whom it is on its way to, or -1. */
const ours = (st, side) => { const b = st.ball, k = b.owner >= 0 ? b.owner : b.to; return k >= 0 && st.players[k].side === side ? k : -1; };
const pushed = (inp) => hyp(inp.mx, inp.my) > 0.15;

/** Where the ball can be fought for: a pass of theirs where it is met, else a quarter of a second ahead of the ball. */
function placeOf(st) {
  const b = st.ball;
  if (b.owner < 0 && b.to >= 0) return meeting(st, b.to);
  return { x: b.x + b.vx * 0.25, y: b.y + b.vy * 0.25 };
}
/** How well man i stands for a ball at (x, y), in metres (less is better): how far he has to go, and more if it is past him already. */
function placed(st, i, x, y) {
  const p = st.players[i], past = st.ball.owner >= 0 ? fwdOf(p.side, p.x) - fwdOf(p.side, x) : 0;
  return hyp(p.x + p.vx * 0.15 - x, p.y + p.vy * 0.15 - y) + clamp(past * 0.4, 0, 2.5) + (p.stun > 0 ? 4 : 0);
}
/** The outfield man of a side who stands best for the ball there, without those in the mask `not`. */
function bestPlaced(st, side, at, not = 0) {
  let best = -1, bd = Infinity;
  for (let i = side * N; i < side * N + N; i++) {
    if ((not >> i) & 1 || st.players[i].pos === 'GK' || st.players[i].out) continue;
    const d = placed(st, i, at.x, at.y);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/**
 * Whom a side steers (st.ctl), and whom its next press would choose (st.next, -1: nobody): with the ball the man a pass finds
 * who points the stick there now, without it the man the switch key gives.
 */
export function control(st, side, inp) {
  const k = ours(st, side), at = k >= 0 ? null : placeOf(st);
  steer(st, side, inp, at);
  if (k >= 0) { st.next[side] = aimOf(st, k, inp.mx, inp.my); return; }
  // the next one stays the next one until another stands clearly better: his mark does not jump about
  const h = st.hand[side], me = 1 << st.ctl[side], was = st.next[side];
  let not = me | h.tried, n = bestPlaced(st, side, at, not);
  if (n < 0) { h.tried = 0; not = me; n = bestPlaced(st, side, at, not); }
  const stays = was >= 0 && was !== n && !((not >> was) & 1) && st.players[was].side === side && st.players[was].pos !== 'GK'
    && placed(st, was, at.x, at.y) < placed(st, n, at.x, at.y) + 1.2;
  st.next[side] = stays ? was : n;
}

/**
 * The man of ours who has the ball or gets it, at once. Without the ball the man who can do something about it - and he
 * stays mine: when the ball is played or changes feet the game may choose anew; while an opponent runs with it, only when
 * somebody else has become clearly better placed (2026-12-23; before, for every 2.5 m, thirty times a minute under a held
 * stick).
 */
function steer(st, side, inp, at) {
  const b = st.ball, h = st.hand[side];
  if (st.swT[side] > 0) st.swT[side] -= 1;
  if (h.wait > 0) { h.wait -= 1; if (h.wait <= 0) h.tried = 0; }
  if (h.mash > 0) h.mash -= 1;
  if (h.won > 0) h.won -= 1;
  if (!at) {
    st.ctl[side] = b.owner >= 0 ? b.owner : b.to;
    if (h.on >= 0 && b.owner >= 0 && h.mash > 0) h.won = T(WON_S);
    h.on = -1; h.near = 0; h.mine = 0; h.tried = 0; h.keep = 0;
    return;
  }
  // which ball this is: at whose foot, on its way to whom, or nobody's
  const on = b.owner >= 0 ? b.owner : b.to >= 0 ? 20 + b.to : 40 + Math.max(0, b.kick), fresh = on !== h.on;
  h.on = on;
  if (fresh) h.mine = 0;
  const cur = st.ctl[side], pc = st.players[cur], best = bestPlaced(st, side, at);
  if (best < 0 || best === cur) { h.near = 0; return; }
  const gain = placed(st, cur, at.x, at.y) - placed(st, best, at.x, at.y), steers = b.owner >= 0 && pushed(inp) && !st.ai[side];
  // while I steer him only the plain way to the ball counts, and one who is off his feet for a moment stays my man
  const far = (i) => hyp(st.players[i].x - at.x, st.players[i].y - at.y);
  h.near = (h.mine ? !steers && far(cur) - far(best) > NEARER_CHOSEN : steers ? far(cur) - far(best) > NEARER_HELD : gain > NEARER) ? h.near + 1 : 0;
  if (pc.pos === 'GK' || (pc.stun > 0 && !steers && !h.mine) || (st.swT[side] <= 0 && (h.near >= T(SURE_S) || (fresh && gain > NEARER_NEW)))) {
    st.ctl[side] = best; st.swT[side] = T(CALM_S); h.near = 0; h.mine = 0;
  }
}
/** The switch key: the next man is mine now, and stays it. */
function choose(st, side) {
  const h = st.hand[side], n = st.next[side];
  if (n < 0) return;
  h.tried |= (1 << st.ctl[side]) | (1 << n);
  h.wait = T(SWITCH_S); h.near = 0; h.mine = 1;
  st.ctl[side] = n; st.swT[side] = T(SWITCH_S);
}

/** The receive assist of one side for this tick (RECEIVE_S): it runs out, or the stick calls it off. */
export function receive(st, side, inp) {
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
export const receives = (st, i) => st.ball.owner < 0 && st.ball.to === i && !!st.ball.rcv && st.ball.rcv.t > 0;

/* ------------------------------------------------------------------ what is pressed */

/** The press counters of an input (live-sim.js readInput): 패스, 슛, 드리블, 스루 패스, 로브, 선수 바꾸기, 건너뛰기, 달리기. */
const COUNTERS = ['a', 'b', 'c', 'g', 'l', 'w', 'x', 'r'];
/** What of an input is only noted, not played: the counters as they stand. */
export const noted = (inp) => { const o = {}; for (const k of COUNTERS) o[k] = inp[k] || 0; return o; };

/**
 * What both sides pressed since the last tick, turned into play. The two sides take turns at going first, so neither
 * is a tick ahead with its pass or its tackle.
 */
export function presses(st, ins) {
  const b = st.ball, had = [ours(st, 0) >= 0, ours(st, 1) >= 0];   // (as the players saw it when they pressed)
  for (let k = 0; k < 2; k++) {
    const side = (k + st.tick) & 1;
    const inp = ins[side];
    const now = noted(inp), was = st.seen[side];
    st.seen[side] = now;
    if (!was) continue;
    const hit = (x) => now[x] !== (was[x] || 0);
    // another player: only while the ball is not ours
    if (hit('w') && !had[side]) choose(st, side);
    const c = st.ctl[side], me = st.players[c], h = st.hand[side];
    const how = hit('b') ? 'shot' : hit('g') ? 'through' : hit('l') ? 'lob' : hit('a') && !(h.won > 0 && b.owner === c) ? 'pass' : '';
    if (how && !had[side] && !st.ai[side]) h.mash = T(MASH_S);
    // the dribble has its own key; the key one runs with gives it too when somebody is there to be passed
    if (hit('r') && had[side] && !st.ai[side]) h.go = T(GO_KEPT_S);
    else if (how || !had[side] || me.drb > 0) h.go = 0;
    else if (h.go > 0 && !inp.s) h.go -= 1;
    const past = hit('c') || ((hit('r') || (h.go > 0 && b.owner === c && me.drbCd <= 0 && !busy(me) && !kicking(st, c))) && beside(st, c));
    // a press kept from before the ball arrived: the leg goes back in time for it, and it is played now that he has
    // it; dropped when the pass went elsewhere
    const buf = st.buf ? st.buf[side] : null;
    const up = (kept) => (kept.how === 'pass' || kept.how === 'shot') && !st.ai[side] && jump(st, c, { how: kept.how, mx: inp.mx, my: inp.my, p: kept.p });
    const first = (kept) => { if (kept.how === 'skill') dribble(st, c); else if (b.owner === c || !soars(st, c) || !up(kept)) startKick(st, c, { how: kept.how, mx: inp.mx, my: inp.my, p: kept.p, wait: kept.t }); };
    const due = (kept) => kept.how !== 'skill' && !busy(me) && comesIn(st, c) <= T(kept.how === 'shot' ? WINDUP.shot : WINDUP.pass);
    if (buf) {
      buf.t -= 1;
      const early = me.act && me.act.job;   // the leg is on its way already: it goes where the stick points now
      if (early) { early.mx = inp.mx; early.my = inp.my; if (how || past) me.act = null; }
      if (b.owner === c && !busy(me)) { st.buf[side] = null; if (!how && !past) first(buf); }
      else if (buf.t <= 0 || b.owner >= 0 || b.to !== c) st.buf[side] = null;
      else if (soars(st, c) && up(buf)) st.buf[side] = null;
      else if (due(buf)) first(buf);
    }
    // a tackle that came too early: now
    if (h.keep > 0) { h.keep -= 1; if (!how && !had[side] && me.cd <= 0 && !busy(me)) { h.keep = 0; tackle(st, c); } }
    if (busy(me)) { if (how && !had[side] && !st.ai[side]) h.keep = T(KEEP_S); continue; }
    // the kick key is held down at the ball: the leg goes back; let go without a kick it comes down again
    if (inp.h && b.owner === c && (!me.act || me.act.kind === 'trap')) startAct(st, c, 'charge');
    else if (!inp.h && !how && me.act && me.act.kind === 'charge') me.act = null;
    if (past && b.owner === c) {
      // the last press counts: a leg that has not met the ball yet is held back, and he goes past the man instead
      if (!how && me.drbCd <= 0 && kicking(st, c)) me.act = null;
      dribble(st, c);
    } else if (past && !how && st.buf && b.owner < 0 && b.to === c) st.buf[side] = { how: 'skill', p: 0, t: T(FIRST_TIME_S) };
    if (!how) continue;
    if (b.owner === c) startKick(st, c, { how, mx: inp.mx, my: inp.my, p: inp.p, wait: 0 });
    else if (st.buf && b.owner < 0 && b.to === c) {
      // a pass on its way to him: the press is kept and played first time (FIRST_TIME_S), and he goes on to where he meets it
      const kept = st.buf[side] = { how, p: inp.p, t: T(FIRST_TIME_S) };
      if (soars(st, c) && up(kept)) st.buf[side] = null;
      else if (due(kept)) first(kept);
    } else if (!up({ how, p: inp.p })) tackle(st, c);
  }
}

/**
 * Is there an opponent whom a dribble would take player i past: at him already, or in his way within the time a dribble
 * lasts? (As both run now; one who follows at the same speed is none.)
 */
export function beside(st, i) {
  const p = st.players[i];
  for (let o = (1 - p.side) * N; o < (1 - p.side) * N + N; o++) {
    const q = st.players[o];
    if (q.pos === 'GK' || q.stun > 0) continue;
    const x = q.x - p.x, y = q.y - p.y, vx = q.vx - p.vx, vy = q.vy - p.vy, v2 = vx * vx + vy * vy;
    const t = v2 > 0.01 ? clamp(-(x * vx + y * vy) / v2, 0, DRIBBLE_S - 0.1) : 0;
    if (hyp(x, y) < TACKLE_R + 0.9 || hyp(x + vx * t, y + vy * t) < TACKLE_R) return true;
  }
  return false;
}

/** The dribble: only with the ball, never the keeper, not in the middle of a kick, and not again before DRIBBLE_CD is over. */
export function dribble(st, idx) {
  const p = st.players[idx];
  if (st.ball.owner !== idx || p.pos === 'GK' || p.drbCd > 0 || busy(p) || kicking(st, idx)) return;
  const s = dribbleFor(p);
  p.drb = T(s);
  p.drbCd = T(dribbleWait(p));
  startAct(st, idx, 'skill', { len: s });
  event(st, 'dribble', { actor: idx, x: p.x, y: p.y, power: 0.5 });
  psFx(st, idx, 'rapid', 'tech');
}
/** How long player p's dribble lasts (s). */
export const dribbleFor = (p) => (has(p, 'tech') ? PS.techS : DRIBBLE_S);
/** How long player p waits for his next dribble (s). */
export const dribbleWait = (p) => (has(p, 'tech') ? PS.techCd : DRIBBLE_CD);

/**
 * The standing tackle. Within reach it is decided at once; a little further off he lunges at the ball, and it is decided
 * when he gets there in time (LUNGE_S). auto = the presser of a side, by himself.
 */
export function tackle(st, idx, auto = false) {
  const p = st.players[idx], b = st.ball, o = b.owner, d = hyp(b.x - p.x, b.y - p.y), foe = o >= 0 && st.players[o].side !== p.side;
  if (d >= LUNGE_R || (o >= 0 && !foe)) return;               // nothing to tackle there: it costs nothing either
  if (p.cd > 0 || busy(p)) { if (!auto && !st.ai[p.side]) st.hand[p.side].keep = T(KEEP_S); return; }
  if (foe && !auto && !st.ai[p.side] && d >= TACKLE_R && p.run && p.gear > 0.5 && slide(st, idx)) return;
  if (foe) startAct(st, idx, 'tackle', { dir: Math.atan2(b.y - p.y, b.x - p.x) });
  if (foe && d < TACKLE_R && b.safe <= 0) duel(st, idx, d, auto);
  else if (!auto) { p.lunge = T(LUNGE_S); p.cd = T(LUNGE_CD); }
}
/** He slides at the opponent with the ball, if he runs his way. Returns whether he does. */
export function slide(st, idx) {
  const p = st.players[idx], q = st.players[st.ball.owner], v = topOf(p, false) * SLIDE_K, [x, y, l] = wayOnto(p, st.ball, v), s = hyp(p.vx, p.vy);
  if (!q || s < 6 || (p.vx * x + p.vy * y) < 0.5 * s * l) return false;
  p.vx = (x / l) * v; p.vy = (y / l) * v; p.dx = x / l; p.dy = y / l; p.lunge = 0;
  p.cd = T(SLIDE_CD);
  startAct(st, idx, 'slide', { dir: Math.atan2(y, x), hold: true });
  return true;
}
/** One tick of a man on the ground: a slide may meet the ball, once; who has slid or fallen gets up. */
function down(st, i) {
  const p = st.players[i], a = p.act, b = st.ball, o = b.owner;
  if (a.kind === 'slide' && a.v === 0 && a.t <= T(SLIDE_S) && o >= 0 && st.players[o].side !== p.side && b.safe <= 0 && !b.held && hyp(b.x - p.x - Math.cos(a.dir), b.y - p.y - Math.sin(a.dir)) < SLIDE_R) {
    const q = st.players[o], style = (has(p, 'bruiser') ? PS.bruiserTackle : 0) + (has(q, 'tech') ? PS.techTackle : 0) + (has(q, 'bruiser') ? PS.bruiserHold : 0);
    a.v = 1;                                                  // (his one chance, whatever comes of it)
    const won = !(q.drb > 0) && rnd(st) < clamp(SLIDE_WON + (p.ovr - q.ovr) * OVR_FX.tackle + style, 0.15, 0.95);
    if (won) {
      const l = hyp(p.vx, p.vy) || 1, ang = Math.atan2(p.vy / l, p.vx / l) + (rnd(st) - 0.5) * 0.9;
      release(st, o, Math.cos(ang) * SLIDE_V, Math.sin(ang) * SLIDE_V, -1);
      b.last = i; b.kick = i;
      b.thru = (1 << i) | (1 << o); b.thruT = T(0.6);           // (it rolls away from the two on the ground)
      startAct(st, o, 'fall', { dir: Math.atan2(q.vy, q.vx), hold: true });
      q.drb = 0;
      psFx(st, i, 'bruiser');
    }
    event(st, 'slide', { actor: i, other: o, power: 0.7, extra: won ? 1 : 0 });
  }
  if ((a.kind === 'slide' || a.kind === 'fall') && a.t >= a.len - 1) startAct(st, i, 'getup', { hold: true, len: a.kind === 'fall' ? 0.25 : 0.4 });
}
/** He is on the ball with his foot: whose is it now? */
function duel(st, idx, d, auto = false) {
  const p = st.players[idx], b = st.ball, o = b.owner, q = st.players[o];
  p.lunge = 0;
  p.cd = T((auto ? TACKLE_CD_AUTO : TACKLE_CD) * (has(p, 'grit') ? PS.gritCd : 1));
  // he is dribbling: an outfield player's tackle goes into nothing
  const miss = 0.467 * (has(p, 'jockey') ? PS.jockeyMiss : 1);
  if (q.drb > 0 && p.pos !== 'GK') { stun(st, idx, miss); psFx(st, idx, 'grit'); return; }
  const style = (has(p, 'jockey') ? PS.jockeyTackle : 0) + (has(p, 'bruiser') ? PS.bruiserTackle : 0) + (has(q, 'tech') ? PS.techTackle : 0) + (has(q, 'bruiser') ? PS.bruiserHold : 0);
  const chance = clamp(0.62 + (p.ovr - q.ovr) * OVR_FX.tackle - Math.max(0, d - 1) * 0.16 + style, 0.12, 0.93) * (auto ? 0.7 : 1);
  if (rnd(st) < chance) {
    stun(st, o, has(p, 'bruiser') ? PS.bruiserStun : 0.567);
    psFx(st, idx, 'jockey', 'bruiser');
    psFx(st, o, 'grit');
    b.owner = idx; b.to = -1; b.last = idx; b.kick = idx; b.shot = -1; b.no = o; b.noT = T(0.6);
    st.ctl[p.side] = idx;
    event(st, 'steal', { actor: idx, other: o, power: 0.6, extra: 1 });
  } else {
    stun(st, idx, miss);
    // he kept it: by his feet or by his body
    psFx(st, o, 'tech', 'bruiser');
    psFx(st, idx, 'grit');
  }
}

/* ------------------------------------------------------------------ the body */

/**
 * One tick of a body that wants to go at (wx, wy) m/s. The only place where a man's speed changes by himself. soft = the game
 * leads him.
 */
export function drive(p, wx, wy, soft = false, hand = false) {
  const v = hyp(p.vx, p.vy), want = hyp(wx, wy), ex = wx - p.vx, ey = wy - p.vy, e = hyp(ex, ey);
  if (v > 2 && want > 0.5 && p.vx * wx + p.vy * wy < 0.5 * v * want) p.plant = hand ? 0 : T(PLANT_S);
  else if (p.plant > 0) p.plant -= 1;
  if (e < 1e-6) return;
  const quick = has(p, 'quickstep');
  let a;
  if (want < 0.1) a = Math.min(soft ? LED : hand ? HAND_STOP : STOP, e * (hand ? 14 : 10) + 12);
  else {
    const tired = 1 + TIRED_GO * clamp(1 - p.sta / TIRED, 0, 1);
    a = e / ((v < STEP ? STEP_S : hand ? HAND_GO : GO_S) * tired * (quick ? PS.quickGo : 1) * (p.drb > 0 ? 0.5 : 1)) + GO_A;   // (a dribble is a burst)
    a = Math.min(a, soft ? (v < WALK ? LED_WALK : LED) : p.plant > 0 ? HOLD : quick ? START * PS.quickKick : v < STEP ? START : hand ? HAND_HOLD : HOLD);
  }
  const k = Math.min(1, (a * DT) / e);
  p.vx += ex * k; p.vy += ey * k;
}

/** The sprint and the breath of one man for this tick. Returns how many times as fast as he runs he may go now. free: a hand's man without the ball; hand: with it too. */
export function breathe(p, wants, free = false, hand = false) {
  const on = wants && (free || hand || !p.spent), v = hyp(p.vx, p.vy);
  p.gear = clamp(p.gear + (on ? DT / (free || hand ? FREE_UP : GEAR_UP) : -DT / GEAR_DOWN), 0, 1);
  if (on && free) {
    if (p.sta < FREE_BREATH) p.sta = Math.min(FREE_BREATH, p.sta + DT / JOG_S);
    if (p.spent && p.sta >= BACK) p.spent = 0;
  } else if (on && v > 2) {
    p.sta -= DT / (SPRINT_S * (has(p, 'grit') ? PS.gritBreath : 1));
    if (p.sta <= 0) { p.sta = 0; p.spent = 1; }
  } else if (!on) {
    p.sta = Math.min(1, p.sta + DT / (v < WALK ? REST_S : JOG_S));
    if (p.spent && p.sta >= BACK) p.spent = 0;
  }
  p.run = on ? 1 : 0;
  return 1 + (SPRINT_K - 1) * p.gear * (p.spent && !free ? SPENT_K : 1);
}

/** How fast man p runs (m/s): the same with the ball (the user's "공 잡았을떄도 속도 똑같게", 2026-12-20: nine tenths before). */
const topOf = (p, own) => maxSpeed(p) * (has(p, 'rapid') && own ? PS.rapidBall : 1) * (has(p, 'quickstep') ? PS.quickTop : 1) * (has(p, 'grit') && !own ? PS.gritRun : 1);
/** ... and how fast he may now: as in a sprint, or as in a dribble, not both at once. */
const pace = (p, sprints, own, free = false, hand = free) => topOf(p, own) * Math.max(breathe(p, sprints, free, hand), p.drb > 0 ? (has(p, 'rapid') ? PS.rapidDribble : DRIBBLE_K) : 1);
/**
 * Where man p gets at somebody who runs from (q.x, q.y) with (q.vx, q.vy), himself v m/s fast: the way there [x, y, how far].
 */
function wayOnto(p, q, v) {
  let x = q.x - p.x, y = q.y - p.y;
  for (let k = 0; k < 3; k++) { const t = Math.min(1.2, hyp(x, y) / Math.max(1, v)); x = q.x + q.vx * t - p.x; y = q.y + q.vy * t - p.y; }
  return [x, y, hyp(x, y)];
}
/**
 * Where a hand wants its man to go: [x, y] in m/s. foe = the opponent with the ball (or null): sent roughly at him he goes at him
 * (CLOSE_IN). A dribble without a direction goes the way he looks.
 */
function led(p, mx, my, runs, own, foe, hand = true) {
  const len = hyp(mx, my);
  if (len > 0.15) {
    const s = Math.min(1, len), v = s * pace(p, runs && s > 0.6, own, hand && !own, hand);
    let ux = mx / len, uy = my / len;
    if (foe) {
      const [x, y, d] = wayOnto(p, foe, v), a = d > 0.5 && d < CLOSE_R ? Math.atan2(ux * y - uy * x, ux * x + uy * y) : Math.PI, off = Math.abs(a);
      if (off < CLOSE_OUT) {
        const by = a * Math.min(1, (CLOSE_OUT - off) / (CLOSE_OUT - CLOSE_IN)), c = Math.cos(by), n = Math.sin(by);
        [ux, uy] = [ux * c - uy * n, ux * n + uy * c];
      }
    }
    return [ux * v, uy * v];
  }
  if (p.drb > 0) { const v = pace(p, false, own); return [p.dx * v, p.dy * v]; }
  breathe(p, false);
  return [0, 0];
}
/** He goes on for a tick; at the boards he stands: the speed he had is gone, or the picture would carry him on into them. */
function goes(p) {
  const x = p.x + p.vx * DT, y = p.y + p.vy * DT;
  p.x = clamp(x, 0.6, FIELD.w - 0.6);
  p.y = clamp(y, 0.6, FIELD.h - 0.6);
  if (p.x !== x) p.vx = 0;
  if (p.y !== y) p.vy = 0;
}

/**
 * What the other browser must know of the man it steers to run him by itself (live-loop.js GuestFilm), beside what is in the
 * picture: [what moves him, vx, vy (cm/s), braking for a turn, how far into a sprint (%), out of breath, dribbling for, no tackle for (ticks)].
 */
export function bodyOf(st, side) {
  const i = st.ctl[side], p = st.players[i];
  const by = st.phase !== 'play' || st.ko > 0 ? BY.nobody : p.stun > 0 ? BY.brake : p.act && p.act.hold ? BY.act : p.lunge > 0 || receives(st, i) ? BY.game : BY.hand;
  return [by, Math.round(p.vx * 100), Math.round(p.vy * 100), p.plant, Math.round(p.gear * 100), p.spent, p.drb, Math.max(0, p.cd)];
}
/** What moves him: nobody (the match stands still), his hand, the game, his feet that brake (off balance), an act that has his body. */
export const BY = Object.freeze({ nobody: 0, hand: 1, game: 2, brake: 3, act: 4 });
/** ... read strictly at the other end: { by, vx, vy, plant, gear, spent, drb, cd }, or null. */
export function readBody(raw) {
  const top = [4, 4000, 4000, 99, 100, 1, 600, 600];
  if (!Array.isArray(raw) || raw.length !== top.length || !raw.every((v, k) => Number.isInteger(v) && v <= top[k] && v >= (k === 1 || k === 2 ? -top[k] : 0))) return null;
  return { by: raw[0], vx: raw[1] / 100, vy: raw[2] / 100, plant: raw[3], gear: raw[4] / 100, spent: raw[5], drb: raw[6], cd: raw[7] };
}
/** One tick of that man on the other screen, by the rules of movePlayers(). b = the ball, own = he has it, foe = the opponent who has it, or null. */
export function replay(p, by, inp, b, own, foe) {
  if (p.drb > 0) p.drb -= 1;
  let x = 0, y = 0;
  if (by === BY.act) { const k = Math.exp(-GLIDE * DT); p.vx *= k; p.vy *= k; }
  else if (by === BY.hand || by === BY.brake) {
    if (by === BY.hand) [x, y] = led(p, inp.mx, inp.my, !!inp.s, own, foe); else breathe(p, false);
    drive(p, x, y, false, true);
  }
  goes(p);
  if (by !== BY.act) look(p, b, own, x, y, null, false, true);
}

/**
 * Does a man the game leads sprint now? live-ai.js says so with `sprint`; as long as it does not: when he has far to go for
 * the ball, or to his place in a hurry, and the breath for it. (Once he does he goes on a little nearer.)
 */
const hurries = (p, t, d, chases) => (t.sprint !== undefined ? !!t.sprint : t.run >= 1 && d > (chases ? 6 : 11) * (p.run ? 0.5 : 1) && p.sta > (p.run ? 0.05 : chases ? 0.25 : 0.6));
/** ... and the computer's player, as long as his stick says nothing about it: to the ball, and with it into open grass. */
function botHurries(st, i) {
  const b = st.ball, p = st.players[i], sgn = p.side === 0 ? 1 : -1;
  if (p.sta < (p.run ? 0.05 : 0.3)) return false;
  if (b.owner !== i) return hyp(b.x - p.x, b.y - p.y) > (p.run ? 2.5 : 5);
  for (let o = (1 - p.side) * N; o < (1 - p.side) * N + N; o++) {
    const q = st.players[o];
    if (sgn * (q.x - p.x) > -2 && hyp(q.x - p.x, q.y - p.y) < (p.run ? 7 : 10)) return false;
  }
  return true;
}

export function movePlayers(st, inputs) {
  const b = st.ball;
  const help = helpers(st);
  // the presser tackles by himself when he is on the ball (one who is kicking it is too late to tackle)
  for (let side = 0; side < 2; side++) {
    const pr = help[side][0];
    if (pr < 0) continue;
    const q = st.players[pr];
    if (q.cd <= 0 && q.stun <= 0 && hyp(b.x - q.x, b.y - q.y) < 1.9 && !kicking(st, b.owner)) tackle(st, pr, true);
  }
  for (let i = 0; i < st.players.length; i++) {
    const p = st.players[i];
    if (p.out) continue;
    if (p.drbCd > 0) p.drbCd -= 1;
    if (p.drb > 0) { p.drb -= 1; if (b.owner !== i) p.drb = 0; }
    if (p.cd > 0) p.cd -= 1;
    if (p.clash > 0) p.clash -= 1;
    const own = b.owner === i;
    let tvx = 0, tvy = 0, face = null, soft = false;
    if (p.act && (p.act.kind === 'slide' || p.act.kind === 'fall')) down(st, i);
    const held = !!(p.act && p.act.hold), hand = st.ctl[p.side] === i && !st.ai[p.side];
    if (p.stun > 0 || held) {
      if (p.stun > 0) p.stun -= 1;
      p.lunge = 0;
      breathe(p, false);
    } else {
      const inp = inputs[p.side];
      const steered = st.ctl[p.side] === i, gk = p.pos === 'GK';
      const len = steered ? hyp(inp.mx, inp.my) : 0;
      const runs = steered && (inp.s === undefined ? botHurries(st, i) : !!inp.s);
      if (p.lunge > 0 && lunges(st, i, inp, steered)) {
        const v = topOf(p, own) * SPRINT_K, [x, y, l] = wayOnto(p, b, v);
        breathe(p, false);
        tvx = (x / (l || 1)) * v; tvy = (y / (l || 1)) * v;
      } else if (steered && ((len > 0.15 && !receives(st, i)) || p.drb > 0)) {
        [tvx, tvy] = led(p, inp.mx, inp.my, runs, own, !st.ai[p.side] && b.owner >= 0 && st.players[b.owner].side !== p.side ? st.players[b.owner] : null, hand);
      } else if (!steered || (b.owner < 0 && b.to === i) || gk) {
        // moved by the game (a steered player a pass is meant for runs to it by himself: RECEIVE_S). What live-ai.js may
        // ask for: { x, y, run (the share of his speed) } and, if it likes, sprint and face (rad: where he looks on his way)
        const h = help[p.side], t = targetOf(st, i, h);
        soft = !steered && !gk;
        if (t.face !== undefined) face = t.face;
        const dx = t.x - p.x, dy = t.y - p.y, d = hyp(dx, dy), chases = steered || h[0] === i || h[2] === i;
        const v0 = pace(p, hurries(p, t, d, chases) || (runs && d > 1), own, hand && runs && !own);
        // close enough is there: he does not shuffle about his spot, and leaves it again only when it has moved on a little
        p.rest = d < 0.45 || (p.rest && !chases && !gk && d < 1.1) ? 1 : 0;
        if (!p.rest) {
          const v = Math.min(v0 * t.run, (d - 0.3) * 3.5);
          tvx = (dx / d) * v; tvy = (dy / d) * v;
        }
      } else breathe(p, false);
    }
    if (p.qs > 0) p.qs -= 1;
    else if (has(p, 'quickstep') && st.ctl[p.side] === i && hyp(p.vx, p.vy) < 2.5 && hyp(tvx, tvy) > 6) { p.qs = T(4); psFx(st, i, 'quickstep'); }
    if (held) { const k = Math.exp(-GLIDE * DT); p.vx *= k; p.vy *= k; } else drive(p, tvx, tvy, soft, hand);
    goes(p);
    if (!held) look(p, b, own, tvx, tvy, face, soft, hand);
  }
  st.players.forEach((p, i) => { if (p.drb > 0) slips(st, i); });
  shoulders(st);
}

/** One tick of a lunge: the tackle, once he is there. False when it is over (the ball is ours, or the stick calls him away from it). */
function lunges(st, i, inp, steered) {
  const p = st.players[i], b = st.ball, o = b.owner;
  p.lunge -= 1;
  const dx = b.x - p.x, dy = b.y - p.y, d = hyp(dx, dy);
  if (!steered || (o >= 0 && st.players[o].side === p.side) || inp.mx * dx + inp.my * dy < -0.3 * d) { p.lunge = 0; return false; }
  if (o >= 0 && d < (p.lunge > 0 ? FOOT_R : TACKLE_R) && b.safe <= 0) { duel(st, i, d); return false; }
  return true;
}

/**
 * Where a man looks: the way he wants to run, so a turned stick turns him at once, while his feet still brake (2026-12-23;
 * the way he ran before); standing or strolling, and a keeper always, at the ball. He turns at a limited rate, so a small
 * change of mind does not flick him round (the user's "선수 자체가 흔들리네", 2026-12-20).
 */
function look(p, b, own, tvx, tvy, face, soft, hand = false) {
  const v = hyp(p.vx, p.vy), want = hyp(tvx, tvy), gk = p.pos === 'GK' && !own;
  let wx = 0, wy = 0;
  if (face !== null) { wx = Math.cos(face); wy = Math.sin(face); }
  else if (!gk && want > (soft ? 1.4 : 0.1)) { wx = tvx / want; wy = tvy / want; }
  else if (!gk && (v > 1.4 || (own && v > 0.5))) { wx = p.vx / v; wy = p.vy / v; }
  else if (!own) {
    const bd = hyp(b.x - p.x, b.y - p.y);
    if (bd > 1.5) { wx = (b.x - p.x) / bd; wy = (b.y - p.y) / bd; }
  }
  if (!wx && !wy) return;
  const cur = Math.atan2(p.dy, p.dx), most = (own ? Math.min(hand ? TURN_HAND : TURN, (TURN_PUSH + v) / 0.95) : soft ? TURN_LED : hand ? TURN_HAND : TURN) * DT;
  let d = Math.atan2(wy, wx) - cur;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const a = cur + clamp(d, -most, most);
  p.dx = Math.cos(a); p.dy = Math.sin(a);
}

/** How much man i holds against man o (1: an ordinary one). */
function weight(st, i, o) {
  const p = st.players[i], q = st.players[o], foe = p.side !== q.side;
  // a 브루저 holds his ground against a player of the other side who is none; a team-mate makes way for the man who is steered
  return (1 + (p.ovr - 80) * 0.006) * (foe && has(p, 'bruiser') && !has(q, 'bruiser') ? PS.bruiserWeight : 1)
    * (!foe && st.ctl[p.side] === o ? 0.25 : 1) * (p.stun > 0 ? 0.6 : 1) * (p.pos === 'GK' ? 1.5 : 1);
}
/** A dribbler and the outfield opponents in his way make room for each other: he a little, they the rest. */
function slips(st, i) {
  const p = st.players[i], v = hyp(p.vx, p.vy);
  if (v < 2) return;
  const ux = p.vx / v, uy = p.vy / v;
  for (let o = (1 - p.side) * N; o < (1 - p.side) * N + N; o++) {
    const q = st.players[o], dx = q.x - p.x, dy = q.y - p.y, on = dx * ux + dy * uy, off = dy * ux - dx * uy;
    if (q.pos === 'GK' || on > SLIP_R || on < -BODY || Math.abs(off) >= BODY) continue;
    // to the side he is on already; from the very middle to the one that has more grass
    const s = Math.abs(off) > 0.05 ? Math.sign(off) : Math.sign((FIELD.h / 2 - p.y) * ux - (FIELD.w / 2 - p.x) * uy) || 1;
    const near = Math.max(2 * DT, Math.max(0, on) / Math.max(v, 1)), go = s * Math.min(SLIP_V, (BODY - Math.abs(off)) / near) * DT;
    q.x -= uy * go * 0.75; q.y += ux * go * 0.75;
    p.x += uy * go * 0.25; p.y -= ux * go * 0.25;
  }
}
/**
 * Nobody stands inside somebody else, and shoulders push: two who touch are moved apart, and the speed with which they run
 * into each other is shared, so the stronger or faster one shoves the other along.
 */
function shoulders(st) {
  for (let i = 0; i < st.players.length; i++) {
    for (let j = i + 1; j < st.players.length; j++) {
      const a = st.players[i], c = st.players[j], dx = c.x - a.x, dy = c.y - a.y;
      if (dx > BODY || dx < -BODY || dy > BODY || dy < -BODY) continue;
      const foes = a.side !== c.side;
      // a dribbler goes through the outfield players of the other side
      if (foes && ((a.drb > 0 && c.pos !== 'GK') || (c.drb > 0 && a.pos !== 'GK'))) continue;
      const d = hyp(dx, dy);
      if (d >= BODY || d < 0.001) continue;
      const nx = dx / d, ny = dy / d, wa = weight(st, i, j), wc = weight(st, j, i), ka = wc / (wa + wc), kc = 1 - ka;
      const push = BODY - d, most = PART_V * DT, pa = Math.min(push * ka, most), pc = Math.min(push * kc, most);
      a.x -= nx * pa; a.y -= ny * pa;
      c.x += nx * pc; c.y += ny * pc;
      const meet = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
      if (meet <= 0) continue;
      a.vx -= nx * meet * ka; a.vy -= ny * meet * ka;
      c.vx += nx * meet * kc; c.vy += ny * meet * kc;
      if (foes && meet > CLASH_V && a.clash <= 0 && c.clash <= 0) {
        const [s, w] = wa >= wc ? [i, j] : [j, i];
        event(st, 'clash', { actor: s, other: w, x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, z: 1.2, power: meet / 18 });
        a.clash = T(CLASH_S); c.clash = T(CLASH_S);
      }
    }
  }
}
