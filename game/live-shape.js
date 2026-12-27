// live-shape.js - what a team does without the ball at its feet: who presses, who covers, whom the others mark, and, when the ball
// is ours, who shows for it, who runs in behind, who overlaps, who stays at the back and who waits in the box.
//
// Twice in a quarter of a second a side looks at the pitch (live-eyes.js viewOf) and gives every outfield man a job with a name; in the
// ticks between, one man after the other finds the best place for his job. So a change goes through a team like through people,
// not in one tick, and it costs little. All of it is in metres of the side's own view: it attacks towards larger x.

import { DT, FIELD, GOAL_HALF, MID_Y, N, T, clamp, hyp, maxSpeed, ownGoalX, sgnOf } from './live-base.js';
import { meeting, wayOf } from './live-ball.js';
import { mindOf, viewOf, whim } from './live-eyes.js';
import { moodOf, ordersOf } from './live-tactics.js';

const W = FIELD.w, H = FIELD.h;

/** Every number of a job, in one place (m, s, shares; the weights of a place are worth one full mark each). */
export const SHAPE = Object.freeze({
  // our block with the ball: the back line so far behind it, the front so far ahead of it; the block leans to the ball's side
  back: 20, front: 26, lean: 0.16, backMin: 15, backMax: 92,
  // showing for the ball: so far from it, nearer when he is pressed
  show: 14, showNear: 10.5, hurried: 5,
  // a run behind their line: so far behind it, so long, and as fast as he can; only with so much breath
  deep: 13, runS: 2.1, runBreath: 0.3,
  // an overlap begins with the ball so far from the middle and so far up; so far ahead of the ball
  wing: 17, lapFrom: 58, lapOn: 15,
  // a place: free of opponents, a free way to the ball, near home, not beside a team-mate; what a new place must be better by
  open: 9, wOpen: 1, wLane: 1.15, wHome: 1.1, homeR: 13, wMate: 1.5, mateR: 14, wStay: 0.12, steps: [3, 7],
  // our block without the ball: last line = a + b * (how far up the ball is), the next two lines ahead of it
  // it goes by where the ball will be in so many seconds
  ahead: 1.8, lineA: 8, lineB: 0.34, lineMin: 7, midGap: 13, frontGap: 31, shift: 0.44, outlet: 12, waitOn: 26, waitAt: 66,
  // the presser waits a little off his man (ordersOf near), then goes for the ball: so near. The cover stands so far behind the presser; a marker stands so much of the way (share) between his man and the ball
  bite: 0.7, cover: 11, ballSide: 0.16, markNear: 32, markFar: 88,
  // the ball just lost: for so long the nearest goes at it wherever that is, if he is this near
  counterS: 3, counterR: 12,
  // from so near a hand that runs at the man with the ball counts as the one who presses (one that stands there does not: the team presses by itself)
  goesFor: 5,
  // their patience with a side that keeps the ball far away (s), and how much further up they press after that (share of the pitch a second)
  waits: 5, comes: 0.06,
  // the back line (the user's "수비 라인 AI 개선", 2026-12-23): so far apart (m), and nearer when the ball is near our goal; a man of it goes with his
  // opponent so far out of it, up and down; the ball so far up a defender leaves it to somebody else, by so much, to go at the ball
  lineGap: 21, lineNear: 13, lineUp: 2.5, lineDown: 6, stays: 40, leave: 9,
  // the user's "키퍼아닌 애가 키퍼하는 듯 상대 AI가 포지션 경계가 없는 문제" (2026-12-25): the ground right in front of our goal is the keeper's, so deep and so far to each side of it;
  // a man further than this (m) out of his lane counts as so much further away (a share) from whom he would press, cover or mark, and a marker follows only so far out of it
  mouth: 8, mouthW: 12, lane: 11, laneBy: 0.8, follow: 15,
  // nearer than this (m) to a team-mate he makes room on his way
  elbow: 7,
  // who has a job keeps it until another would do it better by so much
  keep: 3.5,
});

/** The names a man's job can have, with what it says of him (whyOf in live-ai.js). */
export const JOBS = Object.freeze({
  press: 'goes at the man on the ball', cover: 'covers behind the presser', cut: 'cuts out the pass', mark: 'marks', zone: 'keeps his place in the block', chase: 'goes for the loose ball', screen: 'stands in their way, too far up to press', wait: 'waits up front for the first ball out',
  show: 'comes short', help: 'gives a second way out', hold: 'keeps the width and his line', rest: 'stays at the back', run: 'runs in behind', lap: 'overlaps on the outside', under: 'runs inside the wide man', box: 'waits in the box',
});

export const newMind = () => ({ has: -1, since: 0, on: -1, roles: [-1, -1, -1], ran: 0, arrived: 0, near: 1.7, rush: 1, twice: 0, off: 0, jobs: Array.from({ length: N }, () => null) });

const between = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
/** Distance of q from the way a -> b, and how far along (0..1). */
let LU = 0;
function off(qx, qy, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  LU = l2 > 0 ? clamp(((qx - ax) * dx + (qy - ay) * dy) / l2, 0, 1) : 0;
  return hyp(qx - ax - dx * LU, qy - ay - dy * LU);
}

/** The orders of a side now: its plan, and what the score and the clock do to it. */
export const ordersNow = (st, side) => ordersOf(st.plan[side], moodOf(st.score[side] - st.score[1 - side], (st.len - st.clock) * DT), mindOf(st, side).own);

/* ------------------------------------------------------------------ a side thinks */

/** One tick of both sides' thinking. */
export function think(st) {
  for (let side = 0; side < 2; side++) {
    const turn = (((st.tick + side * 3) % 7) + 7) % 7;   // (the count is below 0 before the first whistle, and after it when the way in was cut short)
    if (turn === 0) assign(st, side); else place(st, side, turn - 1);
  }
}

/** A pass its man leaves alone: somebody else goes for it, in the same tick. */
export function takeOver(st) {
  const off = givenUp(st) ? 1 : 0;
  st.mind.forEach((m, side) => { if (off && !m.off) assign(st, side); m.off = off; });
}

/** In how many ticks the quicker of these men is at a free ball: [ticks, who]. */
function soonest(st, men, not = -1) {
  let t = Infinity, who = -1;
  for (const i of men) {
    if (i === not || st.players[i].stun > 12) continue;
    const p = st.players[i], m = meeting(st, i), k = Math.max(m.t, (hyp(m.x - p.x, m.y - p.y) / maxSpeed(p)) / DT);   // (meeting() looks only so far ahead)
    if (k < t) { t = k; who = i; }
  }
  return [t, who];
}

/** A pass its man does not go for any more: the hand that steers him called him off, or it never came (live-move.js receive). */
const givenUp = (st) => { const b = st.ball; return b.owner < 0 && b.to >= 0 && !!b.rcv && b.rcv.t <= 0; };
/** Who has the ball as this side sees it (1 ours, 0 theirs), and whom it is about. */
function whose(st, side, v, m) {
  const b = v.b, k = b.owner >= 0 ? b.owner : b.to, off = givenUp(st) ? st.ball.to : -1;
  if (off >= 0 && st.players[off].side === side) return [1, soonest(st, v.mine, off)[1]];
  if (k >= 0) return [st.players[k].side === side ? 1 : 0, k];
  if (b.shot >= 0 && hyp(b.vx, b.vy) > 14) return [m.has < 0 ? 0 : m.has, m.on];   // a shot: nobody's yet
  if (!b.now) return [m.has < 0 ? 0 : m.has, m.on];
  const [a, i] = soonest(st, v.mine), [c, j] = soonest(st, v.foes);
  // nobody's: whoever gets there first will have it; as it was when that is not clear
  const ours = Math.abs(a - c) < T(0.12) && m.has >= 0 ? m.has : a < c ? 1 : 0;
  return ours ? [1, i] : [0, j];
}

/** Gives every outfield man of a side his job. */
function assign(st, side) {
  const v = viewOf(st, side), m = st.mind[side], o = ordersNow(st, side), [has, on] = whose(st, side, v, m);
  if (has !== m.has) { m.has = has; m.since = st.tick; m.ran = st.tick; }
  m.on = on;
  const hand = st.ai[side] ? -1 : st.ctl[side];              // (the man a hand steers has no job)
  const men = v.mine.filter((i) => i !== hand);
  const was = m.jobs, next = Array.from({ length: N }, () => null);
  const give = (i, k, x, y, q = -1) => {
    const p = st.players[i], w = was[p.slot];
    // (the same job goes on from the place he has; a new one starts where he stands)
    next[p.slot] = { k, x: w ? w.x : v.X[i], y: w ? w.y : v.Y[i], ax: x, ay: y, q, t: w && w.k === k && w.q === q ? w.t : st.tick, run: w ? w.run : 0.8, s: w ? w.s : 0 };
  };
  if (has === 1) attack(st, side, v, m, o, men, give, next, was); else defend(st, side, v, m, o, men, give, next, was, hand);
  m.jobs = next;
}

/* ------------------------------------------------------------------ with the ball */

/** How far forward a man plays in his formation: 0 the back line .. 1 the front. */
const depthOf = (p) => between(p.bfx, 27.7, 73);
/** Where his place in the formation is when his side has the ball at (bx, by). */
function homeWith(st, i, v, o, bx, by) {
  const p = st.players[i], S = SHAPE;
  const back = clamp(bx - S.back + o.up, S.backMin, S.backMax), front = clamp(Math.max(bx + S.front, Math.min(v.last - 1, bx + 42)) + o.up * 0.5, 58, W - 10);
  let most = 0;
  for (const j of v.mine) most = Math.max(most, Math.abs(st.players[j].bfy - MID_Y));
  const wide = clamp(o.half / Math.max(1, most), 0.95, 1.9);
  return [back + (front - back) * depthOf(p), clamp(MID_Y + (p.bfy - MID_Y) * wide + (by - MID_Y) * S.lean, 4, H - 4)];
}

function attack(st, side, v, m, o, men, give, next, was) {
  const S = SHAPE, c = m.on, cx = c >= 0 ? v.X[c] : v.b.x, cy = c >= 0 ? v.Y[c] : v.b.y, wing = Math.abs(cy - MID_Y) > S.wing ? Math.sign(cy - MID_Y) : 0;
  const left = men.filter((i) => i !== c), home = new Map(left.map((i) => [i, homeWith(st, i, v, o, cx, cy)]));
  const take = (i) => { left.splice(left.indexOf(i), 1); };
  const held = (k) => left.filter((i) => was[st.players[i].slot] && was[st.players[i].slot].k === k);
  const settled = v.b.owner >= 0 && (st.tick - m.since) * DT > 0.3, foeNear = c >= 0 ? nearestOf(v, v.foes, cx, cy) : 9;
  // a ball that is nobody's: whoever gets there first goes for it
  if (v.b.owner < 0 && (v.b.to < 0 || givenUp(st)) && c >= 0 && men.includes(c)) { give(c, 'chase', cx, cy); m.roles = [-1, -1, c]; } else m.roles = [-1, -1, -1];

  // somebody goes past him on the outside, or inside him when the wide man himself has it
  if (wing && cx > S.lapFrom && cx < W - 24) {
    const on = held('lap').concat(held('under'))[0];
    let who = on !== undefined && (st.tick - was[st.players[on].slot].t) * DT < 3.2 ? on : -1, k = who >= 0 ? was[st.players[who].slot].k : '';
    if (who < 0 && settled && o.rest < 3) {
      const isWide = Math.abs(st.players[c].bfy - MID_Y) > 20 && (st.players[c].bfy - MID_Y) * wing > 0;
      for (const i of left) {
        const p = st.players[i], sameWing = (p.bfy - MID_Y) * wing > 12;
        if (p.sta < 0.35 || v.X[i] < cx - 32 || v.X[i] > cx + 6) continue;
        if (!isWide && p.pos === 'DF' && sameWing) { who = i; k = 'lap'; } else if (isWide && who < 0 && p.pos === 'MF' && whim(st, i, m.since) < 0.7) { who = i; k = 'under'; }
      }
    }
    if (who >= 0) { give(who, k, clamp(cx + S.lapOn, 0, W - 9), k === 'lap' ? MID_Y + wing * 44 : cy - wing * 15); take(who); }
  }

  // who stays at the back: the deepest, the middle one first; never the man the ball side needs
  const stay = left.slice().sort((a, b) => home.get(a)[0] + Math.abs(home.get(a)[1] - MID_Y) * 0.25 - home.get(b)[0] - Math.abs(home.get(b)[1] - MID_Y) * 0.25);
  const need = Math.max(0, o.rest - (c >= 0 && depthOf(st.players[c]) < 0.2 && cx < W * 0.6 ? 1 : 0));
  for (const i of stay.slice(0, Math.min(need, left.length - 1))) {
    // he keeps goal side of the opponent who waits up front
    let [x, y] = home.get(i);
    x = Math.min(x, cx - 9);
    let q = -1, qd = 26;
    for (const j of v.foes) { const d = hyp(v.X[j] - x, v.Y[j] - y); if (v.X[j] < cx - 6 && d < qd && !next.some((w) => w && w.k === 'rest' && w.q === j)) { qd = d; q = j; } }
    if (q >= 0) { x = Math.max(10, Math.min(x, v.X[q] - 3)); y += (v.Y[q] - y) * 0.55; }
    give(i, 'rest', x, y, q); take(i);
  }

  // the ball is out wide near their goal: near post, far post, the edge of the box
  if (cx > W - o.box && left.length) {
    const s = wing || (cy >= MID_Y ? 1 : -1), spots = [[W - 9, MID_Y + s * 4], [W - 10, MID_Y - s * 9], [W - 25, MID_Y + s * 1]];
    for (const [x, y] of spots) {
      if (left.length < 2) break;                              // (one always stays near him)
      let who = -1, bd = Infinity;
      for (const i of left) { const d = hyp(v.X[i] - x, v.Y[i] - y) - (st.players[i].pos === 'FW' ? 8 : 0) - (was[st.players[i].slot] && was[st.players[i].slot].k === 'box' ? 4 : 0); if (d < bd) { bd = d; who = i; } }
      if (bd > 48) continue;
      give(who, 'box', x, y); take(who);
    }
  }

  // a run in behind: when the pass can come, and there is grass behind their line
  const runs = held('run').filter((i) => (st.tick - was[st.players[i].slot].t) * DT < S.runS);
  for (const i of runs) { const w = was[st.players[i].slot]; give(i, 'run', w.ax, w.ay); take(i); }
  const room = v.last < W - 13, quick = (st.tick - m.since) * DT < 4 && v.foes.filter((j) => v.X[j] > cx).length < 4;
  const gap = (quick ? 0.4 : o.runs) * mindOf(st, side).runs + 1.4 * whim(st, m.ran, side);
  if (settled && room && foeNear > 2.4 && runs.length < (quick ? 2 : 1) && (st.tick - m.ran) * DT > gap && cx > W * 0.3 && left.length > 1) {
    let who = -1, best = -Infinity, ry = 0;
    for (const i of left) {
      const p = st.players[i], d = hyp(v.X[i] - cx, v.Y[i] - cy);
      if (p.sta < S.runBreath || v.X[i] < cx - 4 || d > 52 || v.X[i] < v.last - 26) continue;
      // through the widest hole in their line he can reach
      for (const y of [v.Y[i] - 12, v.Y[i] - 5, v.Y[i] + 5, v.Y[i] + 12]) {
        if (y < 8 || y > H - 8) continue;
        let hole = 14;
        for (const j of v.foes) if (v.X[j] > v.X[i] - 3) hole = Math.min(hole, hyp(v.X[j] - v.last, v.Y[j] - y));
        const s = hole * 0.09 + (p.pos === 'FW' ? 0.5 : 0) + between(v.X[i], v.last - 26, v.last) - Math.abs(y - MID_Y) * 0.012 - Math.abs(d - 22) * 0.012 + 0.5 * whim(st, i, m.ran, 3);
        if (s > best) { best = s; who = i; ry = y; }
      }
    }
    if (who >= 0) { give(who, 'run', clamp(v.last + S.deep, 0, W - 6), ry); next[st.players[who].slot].t = st.tick; take(who); m.ran = st.tick; }
  }

  // the two nearest give him a way out, the others keep the width and their line
  left.sort((a, b) => hyp(home.get(a)[0] - cx, home.get(a)[1] - cy) - hyp(home.get(b)[0] - cx, home.get(b)[1] - cy));
  left.forEach((i, n) => {
    const [x, y] = home.get(i);
    if (n > 1 || (n === 1 && left.length < 3 && o.rest > 2)) { give(i, 'hold', x, y); return; }
    const dx = x - cx, dy = y - cy, l = hyp(dx, dy) || 1, r = Math.min(Math.max(l, 9), foeNear < S.hurried ? S.showNear : S.show + (n ? 5 : 0));
    give(i, n ? 'help' : 'show', cx + (dx / l) * r, clamp(cy + (dy / l) * r, 4, H - 4));
  });
}

const nearestOf = (v, men, x, y) => { let d = 99; for (const j of men) d = Math.min(d, hyp(v.X[j] - x, v.Y[j] - y)); return d; };

/* ------------------------------------------------------------------ without it */

/** Where a man's place in the block is with their ball at (bx, by). */
function homeWithout(st, i, o, bx, by) {
  const p = st.players[i], S = SHAPE, d = depthOf(p);
  const line = Math.min(clamp(S.lineA + S.lineB * bx + o.line + 4 * o.m, S.lineMin, 80), Math.max(S.lineMin, bx - 8));
  let x = d < 0.5 ? line + S.midGap * (d / 0.5) : line + S.midGap + (S.frontGap - S.midGap) * ((d - 0.5) / 0.5);
  // the middle stays behind the ball; the front man is there for the first ball out
  x = Math.min(x, p.pos === 'FW' && bx > W * 0.4 ? bx + S.outlet : Math.max(S.lineMin + 2, bx - 5));
  return [x, clamp(MID_Y + (p.bfy - MID_Y) * o.tight + (by - MID_Y) * S.shift, 3, H - 3)];
}

/** Is man i near (x, y) and on his way there, and not behind it? */
function at(v, i, x, y) {
  const dx = x - v.X[i], dy = y - v.Y[i], d = hyp(dx, dy);
  return dx > -2 && d < SHAPE.goesFor && v.VX[i] * dx + v.VY[i] * dy > 2 * d;
}

/** How dangerous an opponent without the ball is where he stands (0..1): near our goal, and in front of it. */
const threat = (x, y) => (1 - between(hyp(x, (y - MID_Y) * 0.8), 10, 105)) * (1 - 0.35 * between(Math.abs(y - MID_Y), 16, 48));

function defend(st, side, v, m, o, men, give, next, was, hand) {
  const S = SHAPE, b = v.b, q = m.on, old = m.roles, mind = mindOf(st, side);
  // (the block goes by where the ball will be: who waits until it is there runs after it)
  const bx = Math.min(b.x, Math.max(4, b.x + clamp(b.vx, -14, 0) * S.ahead)), by = b.y, qx = q >= 0 ? v.X[q] : bx, qy = q >= 0 ? v.Y[q] : by;
  const left = men.slice(), home = new Map(left.map((i) => [i, homeWithout(st, i, o, bx, by)]));
  const take = (i) => { left.splice(left.indexOf(i), 1); };
  const keep = (i, k) => (was[st.players[i].slot] && was[st.players[i].slot].k === k ? S.keep : 0);
  // how far (x, y) is out of his lane
  const astray = (i, y) => Math.max(0, Math.abs(home.get(i)[1] - y) - S.lane) * S.laneBy;
  const gone = (i) => (st.players[i].stun > 0 ? 6 : 0) + (st.players[i].act && st.players[i].act.hold ? 8 : 0);
  let press = -1, cover = -1, chase = -1;

  const loose = b.owner < 0 && b.to < 0, flying = b.owner < 0 && b.to >= 0 && b.now;
  if (loose && b.now) {
    // nobody's, they are there first: one of us goes all the same, he may win it or meets the man who does
    const [t, i] = soonest(st, left);
    if (i >= 0 && t < T(3.5)) { chase = i; give(i, 'chase', bx, by); take(i); }
  } else if (flying) {
    // a pass of theirs: who is there before its man cuts it out
    const at = meeting(st, b.to).t;
    let who = -1, bd = at - T(0.03);
    for (const i of left) { const k = meeting(st, i).t - (keep(i, 'cut') ? 3 : 0); if (k < bd && !gone(i)) { bd = k; who = i; } }
    if (who >= 0) { chase = who; give(who, 'cut', bx, by); take(who); }
  }

  // one goes at the man on the ball: who is there soonest from our goal's side. High up the pitch only when we press, or have just lost it
  const lost = (st.tick - m.since) * DT < S.counterS && o.h > -0.5;
  // (who only keeps the ball back there is not left alone with it for ever: the longer, the further out they come)
  const inZone = bx < W * (o.zone * mind.zone + Math.max(0, (st.tick - m.since) * DT - S.waits) * S.comes);
  let bd = Infinity;
  for (const i of left) {
    const d = hyp(v.X[i] - qx - v.VX[q >= 0 ? q : i] * 0.3, v.Y[i] - qy) + Math.max(0, v.X[i] + 1 - qx) * 1.1 + gone(i) - keep(i, 'press') - keep(i, 'screen') + (st.players[i].pos === 'DF' && qx > S.stays ? S.leave : 0) + astray(i, qy);
    if (d < bd) { bd = d; press = i; }
  }
  // (a hand that is at him already, or runs at him, from the right side: he needs a cover then, not a second man at the ball)
  const taken = hand >= 0 && st.players[hand].pos !== 'GK' && at(v, hand, qx, qy);
  if (press >= 0) {
    if ((inZone || (lost && bd < S.counterR)) && !taken) give(press, 'press', qx, qy, q);
    else if (taken) give(press, 'cover', qx, qy, q);
    else give(press, 'screen', qx, qy, q);
    if (next[st.players[press].slot].k === 'cover') { cover = press; press = -1; }
    take(cover >= 0 ? cover : press);
  }
  // one stands behind him on the way to the goal
  if (cover < 0 && press >= 0 && next[st.players[press].slot].k === 'press') {
    const px = qx + (q >= 0 ? v.VX[q] * 0.7 : 0), l = hyp(px, qy - MID_Y) || 1, r = Math.min(S.cover, l * 0.6), x = px - (px / l) * r, y = qy - ((qy - MID_Y) / l) * r;
    let cd = Infinity;
    for (const i of left) { const d = hyp(v.X[i] - x, v.Y[i] - y) + (st.players[i].pos === 'FW' ? 7 : 0) + gone(i) - keep(i, 'cover') + astray(i, y); if (d < cd) { cd = d; cover = i; } }
    if (cover >= 0) { give(cover, 'cover', x, y, q); take(cover); }
  }
  // one waits up front for the first ball out (two when they are told to attack, none to defend), so there is somebody to play it to, and two of theirs have to stay with him
  for (let k = 0; k < o.wait && bx < W * 0.55 && left.length > 2; k++) {
    let who = -1, best = -1;
    for (const i of left) { const s = depthOf(st.players[i]) * 40 + v.X[i] * 0.3 + (keep(i, 'wait') ? 8 : 0); if (st.players[i].pos !== 'DF' && s > best) { best = s; who = i; } }
    if (who >= 0) { give(who, 'wait', Math.max(bx + S.waitOn, S.waitAt + 6 * o.m), clamp(MID_Y + (by - MID_Y) * 0.25 + (st.players[who].bfy - MID_Y) * 0.5 - k * 20 * (by > MID_Y ? 1 : -1), 20, H - 20)); take(who); }
  }
  // the others: the most dangerous man first, by whoever is nearest to him and to his own place; who is left keeps his place
  const foes = v.foes.filter((j) => j !== q).sort((a, c) => threat(v.X[c], v.Y[c]) - threat(v.X[a], v.Y[a]));
  for (const j of foes) {
    if (!left.length) break;
    const x = v.X[j] + v.VX[j] * 0.25 - o.off, y = v.Y[j] + v.VY[j] * 0.25;
    let who = -1, md = 34;
    for (const i of left) {
      const h = home.get(i), k = was[st.players[i].slot], mine = k && k.k === 'mark' && k.q === j;
      const d = 0.5 * hyp(v.X[i] - x, v.Y[i] - y) + 0.55 * hyp(h[0] - x, h[1] - y) + Math.max(0, v.X[i] - x) * 0.3 + (st.players[i].pos === 'FW' ? 12 : 0) + gone(i) - (mine ? S.keep : 0) + astray(i, y);
      if (d < md) { md = d; who = i; }
    }
    if (who < 0) continue;
    give(who, 'mark', home.get(who)[0], home.get(who)[1], j); take(who);
  }
  for (const i of left) give(i, 'zone', home.get(i)[0], home.get(i)[1]);
  m.roles = [press >= 0 && next[st.players[press].slot].k === 'press' ? press : -1, cover, chase];
  if (m.roles[0] !== old[0]) m.arrived = 0;
  m.twice = o.twice && inZone && cover >= 0 ? 1 : 0;
  m.near = o.near + mind.off; m.rush = o.rush;
  backLine(st, v, men, next, home, bx, by);
}

/**
 * The defenders are one line, not each with his own man: as high as one another, never behind the last opponent's back, so near together that nobody walks
 * through between them, and all of them over to where the ball is. Who has a man goes with him as far as the line lets him.
 */
function backLine(st, v, men, next, home, bx, by) {
  const S = SHAPE, on = (i) => next[st.players[i].slot], line = men.filter((i) => st.players[i].pos === 'DF' && on(i) && (on(i).k === 'mark' || on(i).k === 'zone'));
  if (!line.length) return;
  const deep = 1 - between(bx, 22, 58), gap = S.lineGap + (S.lineNear - S.lineGap) * deep, mid = MID_Y + (by - MID_Y) * (S.shift - 0.12 * deep);
  let x = Math.min(...line.map((i) => home.get(i)[0]));
  for (const j of v.foes) if (Math.abs(v.Y[j] - mid) < 32) x = Math.min(x, v.X[j] + Math.min(0, v.VX[j]) * 0.5 - 1.5);
  x = Math.max(S.lineMin, x);
  line.sort((a, b) => v.Y[a] - v.Y[b]).forEach((i, k) => { const w = on(i); w.lx = x; w.ly = mid + (k - (line.length - 1) / 2) * gap; w.lg = gap; });
}
/** A place taken back into the line. A man in front of our goal is marked wherever he is. */
function inLine(w, v, x, y) {
  if (w.lx === undefined || (w.q >= 0 && v.X[w.q] < 24 && Math.abs(v.Y[w.q] - MID_Y) < 18)) return [x, y];
  return [clamp(x, w.lx - SHAPE.lineDown, w.lx + SHAPE.lineUp), clamp(y, w.ly - 0.4 * w.lg, w.ly + 0.4 * w.lg)];
}

/* ------------------------------------------------------------------ a man finds his place */

/** Man number `slot` of a side finds the place for his job. */
function place(st, side, slot) {
  const m = st.mind[side], w = m.jobs[slot];
  if (!w) return;
  const v = viewOf(st, side), i = side * N + slot, p = st.players[i], S = SHAPE;
  if (p.pos === 'GK') return;
  // (the keeper's ground stays his, but for a man who has his opponent there)
  const mouth = Math.min(S.mouth, w.k === 'mark' && w.q >= 0 ? Math.max(2, v.X[w.q] - 1.2) : S.mouth);
  const to = (x, y, run, s = 0) => { if (x < mouth && Math.abs(y - MID_Y) < S.mouthW) x = mouth; w.x = clamp(x, 1.5, W - 1.5); w.y = clamp(y, 1.5, H - 1.5); w.run = run; w.s = s; };
  const far = (x, y) => hyp(v.X[i] - x, v.Y[i] - y);
  const hurry = (x, y) => { const d = far(x, y); return d > 7 ? 1 : d > 3 ? 0.9 : 0.75; };
  switch (w.k) {
    case 'press': case 'chase': case 'cut': return;             // (these run at something that moves: aimsAt)
    case 'run': to(w.ax, w.ay, 1, 1); return;
    case 'lap': case 'under': to(w.ax, w.ay, 1, far(w.ax, w.ay) > 7 ? 1 : 0); return;
    case 'cover': {
      const mc = mindOf(st, side).cover, q = w.q, qx = q >= 0 ? v.X[q] + v.VX[q] * 0.7 : v.b.x, qy = q >= 0 ? v.Y[q] + v.VY[q] * 0.7 : v.b.y, l = hyp(qx, qy - MID_Y) || 1, r = Math.min(m.twice ? 4.2 : (mc && qx < mc[0] ? mc[1] : S.cover), l * 0.6);
      const x = qx - (qx / l) * r, y = qy - ((qy - MID_Y) / l) * r;
      to(x, y, 1, v.X[i] > x + 2 && far(x, y) > 3 ? 1 : 0); return;
    }
    case 'screen': {
      const q = w.q, qx = q >= 0 ? v.X[q] : v.b.x, qy = q >= 0 ? v.Y[q] : v.b.y, l = hyp(qx, qy - MID_Y) || 1;
      to(qx - (qx / l) * 10, qy - ((qy - MID_Y) / l) * 10, hurry(w.x, w.y)); return;
    }
    case 'mark': {
      const o = ordersNow(st, side);
      const q = w.q, qx = v.X[q] + v.VX[q] * 0.3, qy = v.Y[q] + v.VY[q] * 0.3, b = v.b, near = 1 - between(qx, S.markNear, S.markFar), k = Math.min(1, o.stick + (1 - o.stick) * near);
      // goal side of him and a little into the way of the pass; far from our goal he gives him room and keeps the line
      const l = hyp(qx, qy - MID_Y) || 1, g = o.off + 3 * (1 - near), x = qx - (qx / l) * g + (b.x - qx) * S.ballSide * (1 - near), y = qy - ((qy - MID_Y) / l) * g + (b.y - qy) * S.ballSide;
      let tx = w.ax + (x - w.ax) * k, ty = w.ay + (y - w.ay) * k;
      [tx, ty] = inLine(w, v, tx, ty);
      if (qx > S.markNear) ty = clamp(ty, w.ay - S.follow, w.ay + S.follow);   // (further out he hands him over to the next man)
      tx = Math.min(tx, qx - 1.2);                              // nobody behind him, ever
      if (b.x < W * 0.5) tx = Math.min(tx, Math.max(6, b.x + Math.min(0, b.vx) * S.ahead - 2.5));   // near our goal everybody is behind the ball
      [tx, ty] = apart(m, slot, tx, ty);
      to(tx, ty, v.X[i] > tx + 2 ? 1 : hurry(tx, ty), v.X[i] > tx + 4 || far(tx, ty) > 9 ? 1 : 0); return;
    }
    case 'wait': { const [x, y] = spot(st, v, m, i, slot, w, w.ax, w.ay, 12); to(x, y, hurry(x, y)); return; }
    case 'zone': { const [x, y] = apart(m, slot, ...inLine(w, v, w.ax, w.ay)); to(x, y, v.X[i] > x + 3 ? 1 : hurry(x, y), v.X[i] > x + 6 || far(x, y) > 12 ? 1 : 0); return; }
    case 'box': { const [x, y] = spot(st, v, m, i, slot, w, w.ax, w.ay, 5); to(x, y, 1, far(x, y) > 9 ? 1 : 0); return; }
    case 'rest': { const [x, y] = spot(st, v, m, i, slot, w, w.ax, w.ay, w.q >= 0 ? 4 : 9); to(x, y, v.X[i] > x + 3 ? 1 : hurry(x, y), v.X[i] > x + 14 ? 1 : 0); return; }
    default: { const [x, y] = spot(st, v, m, i, slot, w, w.ax, w.ay, w.k === 'hold' ? S.homeR : 8); to(x, y, hurry(x, y), far(x, y) > (p.run ? 6 : 11) && p.sta > (p.run ? 0.3 : 0.55) ? 1 : 0); }
  }
}

/** A place in the block pushed away from a team-mate's who wants to be nearly there too. */
function apart(m, slot, x, y) {
  for (let k = 0; k < N; k++) {
    const w = m.jobs[k];
    if (!w || k === slot || w.k === 'press' || w.k === 'chase') continue;
    const dx = x - w.x, dy = y - w.y, d = hyp(dx, dy);
    if (d >= 6.5) continue;
    const u = d > 0.1 ? 1 / d : 0, by = (6.5 - d) * 0.6;
    x += (u ? dx * u : 0) * by; y += (u ? dy * u : k < slot ? 1 : -1) * by;
  }
  return [x, y];
}

const DIRS = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)]);
/**
 * The best place near (ax, ay) for a man who wants the ball: free of opponents, with a free way from it, not where a team-mate is. He looks
 * a step or two around the place he has, so he drifts into the gap instead of jumping to and fro. r = how far from home he goes.
 */
function spot(st, v, m, i, slot, w, ax, ay, r) {
  const S = SHAPE, bx = m.on >= 0 ? v.X[m.on] : v.b.x, by = m.on >= 0 ? v.Y[m.on] : v.b.y;
  let bestX = ax, bestY = ay, best = worth(st, v, m, slot, ax, ay, ax, ay, r, bx, by);
  const s0 = worth(st, v, m, slot, w.x, w.y, ax, ay, r, bx, by) + S.wStay;
  if (s0 > best) { best = s0; bestX = w.x; bestY = w.y; }
  for (const step of S.steps) for (const [ux, uy] of DIRS) {
    const x = w.x + ux * step, y = w.y + uy * step;
    if (x < 3 || x > W - 4 || y < 3 || y > H - 3) continue;
    const s = worth(st, v, m, slot, x, y, ax, ay, r, bx, by);
    if (s > best) { best = s; bestX = x; bestY = y; }
  }
  return [bestX, bestY];
}
function worth(st, v, m, slot, x, y, ax, ay, r, bx, by) {
  const S = SHAPE, d = hyp(x - bx, y - by);
  let open = S.open, lane = 3;
  for (const j of v.foes) {
    const qx = v.X[j] + v.VX[j] * 0.3, qy = v.Y[j] + v.VY[j] * 0.3;
    open = Math.min(open, hyp(qx - x, qy - y));
    const o = off(qx, qy, bx, by, x, y);
    if (LU > 0.06) lane = Math.min(lane, o - 0.8 * LU);
  }
  let near = 0;
  for (let k = 0; k < N; k++) { const w = m.jobs[k]; if (!w || k === slot) continue; const e = hyp(x - w.x, y - w.y); if (e < S.mateR) near += (1 - e / S.mateR) ** 2; }
  if (m.on >= 0 && d < 8) near += (1 - d / 8);
  const h = hyp(x - ax, y - ay) / r;
  return S.wOpen * (open / S.open) + S.wLane * clamp(lane / 3, 0, 1) - S.wHome * h * h - S.wMate * near - 0.6 * between(d, 30, 45);
}

/* ------------------------------------------------------------------ where a man runs now */

/** Where man i's job takes him at this tick, in metres of the pitch: { x, y, run, sprint }, or null without one. */
export function aimsAt(st, i) {
  const S = SHAPE, p = st.players[i], side = p.side, m = st.mind[side], w = m.jobs[p.slot], b = st.ball, sgn = sgnOf(side);
  if (!w) return null;
  const breath = p.sta > (p.run ? 0.08 : 0.25);
  if (w.k === 'chase' || w.k === 'cut') {
    // the ball's way as his side has noticed it
    if (b.owner < 0 && st.eyes.length && viewOf(st, side).b.now) { const at = meeting(st, i); w.x = side ? W - at.x : at.x; w.y = side ? H - at.y : at.y; }
    const x = side ? W - w.x : w.x, y = side ? H - w.y : w.y;
    return { x, y, run: 1, sprint: breath && hyp(x - p.x, y - p.y) > (p.run ? 2 : 5) };
  }
  if (w.k === 'press') {
    // on the line from the man with the ball to our goal, where he will be by then: near enough to go for it, or a little off him
    const q = st.players[w.q];
    if (!q) return { x: p.x, y: p.y, run: 0, sprint: false };
    const v = viewOf(st, side), hx = side ? W - v.X[w.q] : v.X[w.q], hy = side ? H - v.Y[w.q] : v.Y[w.q];
    const d = hyp(hx - p.x, hy - p.y), lead = clamp(d / 12, 0, 0.9), gx = ownGoalX(side);
    let qx = hx + sgn * v.VX[w.q] * lead, qy = hy + sgn * v.VY[w.q] * lead;
    if (b.owner < 0 && b.to === w.q && v.b.now) { const at = meeting(st, w.q); qx = at.x; qy = at.y; }
    const l = hyp(gx - qx, MID_Y - qy) || 1, close = m.arrived > T(mindOf(st, side).patience * m.rush) ? S.bite : m.near, r = Math.min(close, l * 0.5), past = sgn * (p.x - hx) > 0.5;
    return { x: qx + ((gx - qx) / l) * r, y: qy + ((MID_Y - qy) / l) * r, run: 1, sprint: breath && (d > (p.run ? 2.8 : 4.5) * m.rush || (past && d > 2.2)) };
  }
  // on his way he gives a team-mate room: two of ours side by side are one too many
  let x = side ? W - w.x : w.x, y = side ? H - w.y : w.y;
  if (w.k !== 'run') for (let j = side * N; j < side * N + N; j++) {
    const q = st.players[j], dx = p.x - q.x, dy = p.y - q.y;
    if (j === i || q.pos === 'GK' || dx > S.elbow || dx < -S.elbow || dy > S.elbow || dy < -S.elbow) continue;
    const d = hyp(dx, dy);
    if (d >= S.elbow) continue;
    const by = ((S.elbow - d) * 1.6) / Math.max(d, 0.3);
    x += (d > 0.1 ? dx : 0) * by; y += (d > 0.1 ? dy : i < j ? 0.3 : -0.3) * by;
  }
  return { x: clamp(x, 1, W - 1), y: clamp(y, 1, H - 1), run: w.run, sprint: !!w.s && breath };
}
