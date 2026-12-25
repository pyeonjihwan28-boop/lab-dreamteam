// live-pens.js - the 승부차기: kicker and keeper choose 위 / 가운데 / 아래 at once, the kick is shown, the next one steps up.

import { DT, FIELD, FIELD_K, HARD, MID_Y, N, T, event, hyp, keeperOf, rnd, sgnOf, startAct } from './live-base.js';
import { moveBallFree } from './live-ball.js';
import { ACTS } from './live-words.js';

// The user's words of 2026-12-21: "연장전 끝나면 페널티킥 하는데 막는것도 할수 잇게 방향 선택해서 시간 준다음에", "3초정도 둘중에
// 한명 선택못하면 무조건 가운데로 날라가거나 서잇게".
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
/** The keeper has made up his mind before the kick: he goes with it, so far (m) that his hands are where the ball comes; how his jump slows (as every dive: live-move.js). */
const PK_REACH = 2.2, PK_GLIDE = 3;
/** The ball is so high (m, its underside) when it is there: along the grass up to under the bar, at the keeper's body no higher than his chest. */
const PK_LOW = 0.15, PK_HIGH = 1.7;

export function startPens(st) {
  st.phase = 'pens';
  st.pk = { n: 0, side: rnd(st) < 0.5 ? 0 : 1, sc: [0, 0], log: [[], []], stage: 0, t: T(PK_PICK_S + PK_LEAD_S), pick: [-1, -1], kd: 1, gd: 1, goal: 0, done: 0, held: 0 };
  setPen(st);
  event(st, 'pens');
}

/** Everybody to his place for the kick pk.n: the kicker at the spot, the other keeper on his line, the rest at the middle. */
function setPen(st) {
  const pk = st.pk, side = pk.side, sg = sgnOf(side);
  const gx = side === 0 ? FIELD.w : 0;
  const outfield = [];
  for (let i = side * N; i < side * N + N; i++) if (st.players[i].pos !== 'GK' && !st.players[i].out) outfield.push(i);
  const kicker = outfield[pk.log[side].length % outfield.length];
  const keeper = keeperOf(st, 1 - side);
  let row = 0;
  for (let i = 0; i < st.players.length; i++) {
    const p = st.players[i];
    if (p.out) continue;
    p.vx = 0; p.vy = 0; p.stun = 0; p.cd = 0; p.drb = 0; p.act = null;
    if (i === kicker) { p.x = gx - sg * (PK_SPOT + 2.4); p.y = MID_Y; p.dx = sg; p.dy = 0; continue; }
    if (i === keeper) { p.x = gx - sg * 0.9; p.y = MID_Y; p.dx = -sg; p.dy = 0; continue; }
    // the others watch from the edge of the box, a row of each side
    p.x = gx - sg * (PK_SPOT + 14 + (p.side === side ? 0 : 3));
    p.y = MID_Y + ((row % 12) - 5.5) * 4.2;
    p.dx = sg; p.dy = 0;
    row += 1;
  }
  Object.assign(st.ball, { x: gx - sg * PK_SPOT, y: MID_Y, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1, last: kicker, kick: kicker, born: st.tick, eye: 0, shot: -1, shotT: 0, thru: 0, thruT: 0, dead: 0, deadBy: -1, no: -1, noT: 0, safe: 0, held: 0, spot: null, rcv: null });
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

/** One tick of it. ins = [home, away] as readInput() gives them. */
export function stepPens(st, ins) {
  const pk = st.pk;
  const b = st.ball;
  if (pk.stage === 0) {
    pk.t -= 1;
    const open = pk.t <= T(PK_PICK_S);
    for (let side = 0; side < 2 && open; side++) {
      if (pk.pick[side] >= 0) continue;
      if (st.ai[side]) { if (pk.t <= T(PK_PICK_S) - T(0.7)) pk.pick[side] = Math.floor(rnd(st) * 3) % 3; continue; }
      const inp = ins[side];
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
    const fly = PK_FLY_T * DT, z = PK_LOW + (pk.kd === 1 && !pk.goal ? 1.1 : PK_HIGH - PK_LOW) * rnd(st);
    b.vz = z / fly + 4.905 * fly;
    const kp = st.players[pk.kicker], gk = st.players[pk.keeper];
    kp.x = b.x - sg * 0.8;
    startAct(st, pk.kicker, 'shot', { t: ACTS.shot.hit, dir: Math.atan2(b.vy, b.vx) });
    // (a ball at him that he will hold: his hands go to meet it while it flies - before, he stood still until it was there, and then it hung in the air before him.
    //  The owner, 2026-12-25: "승부차기떄 가운데로 찼을떄 키퍼 잡을떄 애니메이션 없는 문제")
    if (pk.gd === 1 && !pk.goal) startAct(st, pk.keeper, 'catch', { hit: fly, len: fly + 0.55, dir: Math.atan2(0, -sg), v: Math.round(z * 10) + 1, hold: true });
    if (pk.gd !== 1) {
      const to = pkY(pk.gd), way = to - Math.sign(to - MID_Y) * PK_REACH - gk.y;
      gk.vy = (way * PK_GLIDE) / (1 - Math.exp(-PK_GLIDE * fly));
      startAct(st, pk.keeper, 'dive', { hit: fly, len: fly + 0.6, dir: Math.sign(way) * Math.PI / 2, v: Math.round(z * 10) + 1, hold: true });
    }
    event(st, 'shot', { actor: pk.kicker, other: pk.keeper, power: hyp(b.vx, b.vy) / HARD, extra: 1 });
    return;
  }
  // the kick is shown: the ball flies, the keeper goes his way
  pk.t -= 1;
  const flown = T(PK_SHOW_S) - pk.t;
  const kp = st.players[pk.keeper];
  kp.y += kp.vy * DT; kp.vy *= Math.exp(-PK_GLIDE * DT);
  if (kp.act && kp.act.kind === 'dive' && kp.act.t >= kp.act.len - 1) startAct(st, pk.keeper, 'getup', { hold: true });
  if (flown <= PK_FLY_T) { b.x += b.vx * DT; b.y += b.vy * DT; b.z = Math.max(0, b.z + (b.vz - 4.905 * DT) * DT); b.vz -= 9.81 * DT; } else if (!pk.held) moveBallFree(st);
  if (flown === PK_FLY_T && !pk.done) {
    pk.done = 1;
    if (!pk.goal) {
      // he has it: held at his body, or pushed away wide and up
      const sg = sgnOf(pk.side), v = Math.round(b.z * 10) + 1;
      if (pk.gd === 1) { pk.held = 1; b.vx = 0; b.vy = 0; b.vz = 0; b.owner = pk.keeper; const a = st.players[pk.keeper].act; if (a && a.kind === 'catch') { a.hit = a.t; a.v = v; } else startAct(st, pk.keeper, 'catch', { dir: Math.atan2(0, -sg), v }); }
      else { b.vx = -sg * (4 + 3 * rnd(st)); b.vy = Math.sign(pk.gd - 1) * (6 + 4 * rnd(st)); b.vz = 3 + 2 * rnd(st); }
    }
    pk.sc[pk.side] += pk.goal;
    pk.log[pk.side].push(pk.goal);
    event(st, pk.goal ? 'pkin' : 'pkno', { actor: pk.kicker, other: pk.keeper, power: 1 });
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
  pk.held = 0;
  setPen(st);
}
