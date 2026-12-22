// live-move.js - the players' bodies: who is steered and what his presses do, the way to a pass, running and turning,
// the dribble, the tackle, and that nobody stands inside somebody else.

import { DT, FIELD, OVR_FX, PS, T, busy, clamp, event, has, hyp, kicking, maxSpeed, nearestOutfield, psFx, rnd, startAct, stun } from './live-base.js';
import { comesIn, meeting } from './live-ball.js';
import { WINDUP, aimOf, startKick } from './live-kick.js';
import { helpers, targetOf } from './live-ai.js';

/** The most a player turns (radians a second): half a turn takes a quarter of a second. */
const TURN = 12.6;
/**
 * How long a body lags behind the speed it wants (s, a first-order lag: two thirds of the change after this long, nine
 * tenths after 0.2 s). A runner from a stand is this much of his top speed behind one who was running already.
 */
const LAG_S = 0.078;
/** How fast a body that an act has (startAct's hold) comes to rest on the grass: the speed falls as e^(-GLIDE t). */
const GLIDE = 3;
/** The fastest that two who stand in each other are moved apart (m/s each): a dribble may end inside a defender. */
const PART_V = 15;
// how near the ball a tackle reaches; live.js draws it as a yellow circle round the steered player (the user's "수비
// 태클 범위 노란색 원으로", 2026-12-21)
export const TACKLE_R = 2.3;
// the dribble (the user's "드리블도 존재해서 관통할수 있게 수비수", 2026-12-20): for DRIBBLE_S seconds the player with the
// ball runs DRIBBLE_K times as fast, outfield opponents cannot take the ball off him and do not stand in his way;
// then he must wait DRIBBLE_CD seconds for the next one
export const DRIBBLE_S = 0.6;
export const DRIBBLE_K = 1.3;
export const DRIBBLE_CD = 2.5;
/**
 * A pass or shot pressed while a pass is still on its way to my player is played the instant he has the ball,
 * when the press came at most this many seconds before (2026-12-22, from the input notes the user sent: an early
 * press should not be lost). Only for a ball meant for him: any other press without the ball is a tackle.
 */
export const FIRST_TIME_S = 0.5;
/** After a press of the switch key the game leaves the choice alone for this long (s). */
const SWITCH_S = 1;

/** The man of `side` who has the ball or whom it is on its way to, or -1. */
const ours = (st, side) => { const b = st.ball, k = b.owner >= 0 ? b.owner : b.to; return k >= 0 && st.players[k].side === side ? k : -1; };
/**
 * Whom a side steers (st.ctl), and whom its next press would choose (st.next, -1: nobody): with the ball the man a pass finds
 * who points the stick there now, without it the man the switch key gives.
 */
export function control(st, side, inp) {
  steer(st, side);
  const b = st.ball, k = ours(st, side);
  st.next[side] = k >= 0 ? aimOf(st, k, inp.mx, inp.my) : nearestOutfield(st, side, b.x + b.vx * 0.25, b.y + b.vy * 0.25, st.ctl[side]);
}
function steer(st, side) {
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
  if (pc.pos === 'GK' || (st.swT[side] <= 0 && gain > 2.5) || pc.stun > 0) { st.ctl[side] = best; st.swT[side] = T(0.467); }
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

/** The press counters of an input (live-sim.js readInput): 패스, 슛, 드리블, 스루 패스, 로브, 선수 바꾸기, 건너뛰기. */
const COUNTERS = ['a', 'b', 'c', 'g', 'l', 'w', 'x'];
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
    if (hit('w') && st.next[side] >= 0 && !had[side]) { st.ctl[side] = st.next[side]; st.swT[side] = T(SWITCH_S); }
    const c = st.ctl[side], me = st.players[c];
    const how = hit('b') ? 'shot' : hit('g') ? 'through' : hit('l') ? 'lob' : hit('a') ? 'pass' : '';
    // a press kept from before the ball arrived: the leg goes back in time for it, and it is played now that he has
    // it; dropped when the pass went elsewhere
    const buf = st.buf ? st.buf[side] : null;
    const first = (kept) => startKick(st, c, { how: kept.how, mx: inp.mx, my: inp.my, p: kept.p, wait: kept.t });
    const due = (kept) => !busy(me) && comesIn(st, c) <= T(kept.how === 'shot' ? WINDUP.shot : WINDUP.pass);
    if (buf) {
      buf.t -= 1;
      const early = me.act && me.act.job;   // the leg is on its way already: it goes where the stick points now
      if (early) { early.mx = inp.mx; early.my = inp.my; if (how) me.act = null; }
      if (b.owner === c && !busy(me)) { st.buf[side] = null; if (!how) first(buf); }
      else if (buf.t <= 0 || b.owner >= 0 || b.to !== c) st.buf[side] = null;
      else if (due(buf)) first(buf);
    }
    if (busy(me)) continue;
    // the kick key is held down at the ball: the leg goes back; let go without a kick it comes down again
    if (inp.h && b.owner === c && (!me.act || me.act.kind === 'trap')) startAct(st, c, 'charge');
    else if (!inp.h && !how && me.act && me.act.kind === 'charge') me.act = null;
    if (hit('c')) dribble(st, c);
    if (!how) continue;
    if (b.owner === c) startKick(st, c, { how, mx: inp.mx, my: inp.my, p: inp.p, wait: 0 });
    else {
      // a pass on its way to him: the press is kept and played first time (FIRST_TIME_S); he still goes at the ball
      if (st.buf && b.owner < 0 && b.to === c) { const kept = st.buf[side] = { how, p: inp.p, t: T(FIRST_TIME_S) }; if (due(kept)) first(kept); }
      tackle(st, c);
    }
  }
}

/** The dribble: only with the ball, never the keeper, not in the middle of a kick, and not again before DRIBBLE_CD is over. */
export function dribble(st, idx) {
  const p = st.players[idx];
  if (st.ball.owner !== idx || p.pos === 'GK' || p.drbCd > 0 || busy(p) || kicking(st, idx)) return;
  const s = has(p, 'tech') ? PS.techS : DRIBBLE_S;
  p.drb = T(s);
  p.drbCd = T(dribbleWait(p));
  startAct(st, idx, 'skill', { len: s });
  event(st, 'dribble', { actor: idx, x: p.x, y: p.y, power: 0.5 });
  psFx(st, idx, 'rapid', 'tech');
}
/** How long player p waits for his next dribble (s). */
export const dribbleWait = (p) => (has(p, 'tech') ? PS.techCd : DRIBBLE_CD);

export function tackle(st, idx, auto = false) {
  const p = st.players[idx];
  if (p.cd > 0 || busy(p)) return;
  p.cd = T((auto ? 1.2 : 0.7) * (has(p, 'grit') ? PS.gritCd : 1));
  const b = st.ball;
  const d = hyp(b.x - p.x, b.y - p.y);
  const o = b.owner, foe = o >= 0 && st.players[o].side !== p.side;
  if (foe && d < 6) startAct(st, idx, 'tackle', { dir: Math.atan2(b.y - p.y, b.x - p.x) });
  if (foe && d < TACKLE_R && b.safe <= 0) {
    const q = st.players[o];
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
    return;
  }
  // nothing to win yet: a short burst at the ball
  if (!auto && d > 0.01 && d < 6) { p.vx += ((b.x - p.x) / d) * 4; p.vy += ((b.y - p.y) / d) * 4; }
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
    if (p.drbCd > 0) p.drbCd -= 1;
    if (p.drb > 0) { p.drb -= 1; if (b.owner !== i) p.drb = 0; }
    const rapid = has(p, 'rapid');
    const sp = maxSpeed(p) * (rapid && b.owner === i ? PS.rapidBall : 1) * (p.drb > 0 ? (rapid ? PS.rapidDribble : DRIBBLE_K) : 1)
      * (has(p, 'quickstep') ? PS.quickTop : 1) * (has(p, 'grit') && b.owner !== i ? PS.gritRun : 1);   // the same with the ball (the user's "공 잡았을떄도 속도 똑같게", 2026-12-20: nine tenths before)
    if (p.cd > 0) p.cd -= 1;
    p.run = 0;
    let tvx = 0, tvy = 0, face = null;
    const held = !!(p.act && p.act.hold);
    if (p.stun > 0) {
      p.stun -= 1;
    } else if (!held) {
      const inp = inputs[p.side];
      const steered = st.ctl[p.side] === i;
      const len = steered ? hyp(inp.mx, inp.my) : 0;
      if (steered && inp.s && len > 0.15) p.run = 1;   // (he asks for a sprint; it is no faster yet, and p.sta stays full)
      if (steered && len > 0.15 && !receives(st, i)) {
        const s = Math.min(1, len);
        tvx = (inp.mx / len) * s * sp; tvy = (inp.my / len) * s * sp;
      } else if (steered && p.drb > 0) {
        // a dribble without a direction goes the way he looks
        tvx = p.dx * sp; tvy = p.dy * sp;
      } else if (!steered || (b.owner < 0 && b.to === i) || p.pos === 'GK') {
        // moved by the game (a steered player a pass is meant for runs to it by himself: RECEIVE_S). What live-ai.js may
        // ask for: { x, y, run (the share of his speed) } and, if it likes, sprint and face (rad: where he looks on his way)
        const t = targetOf(st, i, help[p.side]);
        if (t.sprint) p.run = 1;
        if (t.face !== undefined) face = t.face;
        const dx = t.x - p.x, dy = t.y - p.y;
        const d = hyp(dx, dy);
        // close enough is there: he does not shuffle about his spot
        if (d > 0.45) {
          const v = Math.min(sp * t.run, (d - 0.3) * 3.5);
          tvx = (dx / d) * v; tvy = (dy / d) * v;
        }
      }
    }
    const quick = has(p, 'quickstep');
    const acc = DT / ((quick ? PS.quickLag : LAG_S) + DT);
    if (p.qs > 0) p.qs -= 1;
    else if (quick && st.ctl[p.side] === i && hyp(p.vx, p.vy) < 2.5 && hyp(tvx, tvy) > 6) { p.qs = T(4); psFx(st, i, 'quickstep'); }
    if (held) { const k = Math.exp(-GLIDE * DT); p.vx *= k; p.vy *= k; } else { p.vx += (tvx - p.vx) * acc; p.vy += (tvy - p.vy) * acc; }
    p.x = clamp(p.x + p.vx * DT, 0.6, FIELD.w - 0.6);
    p.y = clamp(p.y + p.vy * DT, 0.6, FIELD.h - 0.6);
    // Where he looks: the way he runs; standing or strolling, at the ball. He turns at a limited rate, so a small
    // change of mind does not flick him round (the user's "선수 자체가 흔들리네", 2026-12-20).
    const v = hyp(p.vx, p.vy);
    let wx = 0, wy = 0;
    if (held) { /* the act keeps his head where it was */ } else if (face !== null) { wx = Math.cos(face); wy = Math.sin(face); }
    else if (v > 1.4 || (b.owner === i && v > 0.5)) { wx = p.vx / v; wy = p.vy / v; }
    else if (b.owner !== i) {
      const bd = hyp(b.x - p.x, b.y - p.y);
      if (bd > 1.5) { wx = (b.x - p.x) / bd; wy = (b.y - p.y) / bd; }
    }
    if (wx || wy) {
      const cur = Math.atan2(p.dy, p.dx);
      let d = Math.atan2(wy, wx) - cur;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      const a = cur + clamp(d, -TURN * DT, TURN * DT);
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
        const push = (1.0 - d) / 2, most = PART_V * DT;
        const ka = ba ? 0 : bc ? 2 : 1, kc = bc ? 0 : ba ? 2 : 1;
        const pa = Math.min(push * ka, most), pc = Math.min(push * kc, most);
        a.x -= (dx / d) * pa; a.y -= (dy / d) * pa;
        c.x += (dx / d) * pc; c.y += (dy / d) * pc;
      }
    }
  }
}
