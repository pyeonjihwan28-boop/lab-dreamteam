// view/goal.js - the two goals and the corner flags. A goal is round posts and a bar, a net in the shape of a box and the ground
// under it; what lies behind the ball (the floor, the back and the far side) and what hangs in front of it (the roof and the
// near side, the frame) are painted apart. The net gives way where the ball goes in, a wave runs out from there and it swings
// back; while the ball lies in it, it stays pushed out. A post or the bar that is hit trembles, and the net with it.

import { FIELD } from '../live-sim.js';
import { ASH, INK, PAPER } from '../palette.js';
import { UP, raised } from './camera.js';
import { SUN, mix, shape, trace } from './pen.js';

const Y0 = FIELD.gy0, Y1 = FIELD.gy1, DEEP = FIELD.net;
/**
 * The frame is as thick as the ball feels it (live-ball.js FRAME_R) and stands right outside the mouth: the posts' middles at S0
 * and S1, the bar's at BAR. So a ball off the post is drawn off the post, and the mouth is its 18 m wide between them.
 */
export const FRAME = 0.34;
const S0 = Y0 - FRAME, S1 = Y1 + FRAME, BAR = FIELD.bar + FRAME, MID = (Y0 + Y1) / 2;
const ROOF = 2.1, BACK = 2.42;                   // how far back the net's roof goes, and how high it hangs there, m
const CORD = 0.75;                               // a mesh, m
const SHADE = mix(PAPER, INK, 0.22);             // the side of a post the light does not reach
const NU = Math.round((S1 - S0) / CORD), NR = 3, NB = 4;     // cords: along the mouth, over the roof, down the back

/**
 * Where a ball that has crossed the line meets the net: { on 'back' | 'side' | 'roof', y, z, deep }. at = where it is (m), v = how
 * it flies (m/s). A hard shot straight on reaches the back, one from the wing the far side, a rising one the roof.
 */
export function netHit(at, v) {
  const right = at.x > FIELD.w / 2, x0 = right ? FIELD.w : 0, out = right ? 1 : -1, vx = Math.max(2, (v.vx || 0) * out), vy = v.vy || 0, vz = v.vz || 0, deep = Math.max(0, (at.x - x0) * out);
  const back = (DEEP - 0.3 - deep) / vx, side = vy > 1 ? (Y1 - at.y) / vy : vy < -1 ? (Y0 - at.y) / vy : 9, roof = vz > 1 ? (FIELD.bar - at.z) / vz : 9, t = Math.max(0, Math.min(back, side, roof));
  return { on: t === side ? 'side' : t === roof ? 'roof' : 'back', y: Math.max(Y0, Math.min(Y1, at.y + vy * t)), z: Math.max(0, Math.min(FIELD.bar, at.z + vz * t)), deep: Math.min(DEEP, deep + vx * t) };
}
/** How far the net is pushed at a place that is d metres from the hit: { power 0..1, t (s ago) }. It stretches, swings, rests. */
export function netPush(h, d) {
  if (!h || !(h.t >= 0) || h.t > 2.6) return 0;
  const wide = 1.5 + Math.min(3, h.t * 7), late = Math.max(0, h.t - d / 24);          // the wave needs its time to a far cord
  return (0.7 + 1.9 * h.power) * (1 - Math.exp(-h.t * 38)) * Math.exp(-late * 2.7) * Math.cos(late * 11.5) * Math.exp(-((d / wide) ** 2));
}
/** The tremble of a post or the bar, m: a few quick swings (none before the hit, none a second after it). */
export const ring = (h) => (h && h.t >= 0 && h.t < 0.9 ? 0.42 * (0.5 + h.power / 2) * Math.exp(-h.t * 4.6) * Math.sin(h.t * 46) : 0);
/** Strokes fly off the place p (on the picture) where the frame was hit, on both sides of the way the ball takes back. */
function sparks(ctx, p, out, h, k) {
  if (!(h.t >= 0 && h.t < 0.28)) return;
  const u = h.calm ? 0.3 : h.t / 0.28, way = out > 0 ? Math.PI : 0;
  ctx.lineCap = 'round';
  for (const [ink, w] of [[INK, 0.66], [PAPER, 0.32]]) {
    ctx.strokeStyle = ink; ctx.lineWidth = Math.max(w, (w * 6) / k); ctx.beginPath();
    for (const i of [-1.02, -0.56, 0.56, 1.02]) { const a = way + i, r = 1.35 + 2.1 * Math.sqrt(u), e = r + (Math.abs(i) > 1 ? 1.1 : 1.7) * (0.7 + h.power / 2) * (1 - u * u); ctx.moveTo(p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r); ctx.lineTo(p[0] + Math.cos(a) * e, p[1] + Math.sin(a) * e); }
    ctx.stroke();
  }
}

/**
 * Paints the goal of `side` (0 at x = 0, 1 at x = FIELD.w); ctx takes metres. part 'back' = what is behind the ball, 'front' =
 * what is in front of it. o = { k (pixels a metre), net, frame, ball }: the last ball in this net, { y, z, power 0..1, t (s
 * ago), on: 'back' | 'side' | 'roof', deep }, the last one off its frame, { y, z, power, t, which: 0 upper post, 1 lower post, 2 bar,
 * calm: it does not tremble } (or null), and the ball as it is now.
 */
export function drawGoal(ctx, side, part, { k, net = null, frame = null, ball = null }) {
  const x0 = side ? FIELD.w : 0, out = side ? 1 : -1, tr = frame && frame.calm ? 0 : ring(frame), which = frame ? frame.which : -1;
  // the ball lies in the net or leans on one of its sides; one that has not just gone in and rolls past the post does neither
  const in0 = !!(net && net.t < 4), far = ball ? (ball.x - x0) * out : 0, near = !!ball && far > 0.2 && far < DEEP + 1 && ball.z < BAR + 0.4 && ball.y > Y0 - (in0 ? 1.6 : 0) && ball.y < Y1 + (in0 ? 1.6 : 0);
  const lean = !near || !in0 ? 0 : ball.y < S0 + 0.9 ? ball.y - 0.9 - S0 : ball.y > S1 - 0.9 ? ball.y + 0.9 - S1 : 0;
  // a point of the net: how deep it is, along the mouth, how high; and where the ball pushes it to
  const at = (deep, y, z) => {
    let dx = 0, dy = 0, dz = 0;
    if (net) {
      const on = net.on || 'back', d = on === 'side' ? Math.hypot(deep - (net.deep ?? 1.4), (z - net.z) * 1.3) + Math.abs(y - (net.y < MID ? S0 : S1)) * 1.5 : Math.hypot(y - net.y, (z - net.z) * 0.9) + (on === 'back' ? Math.max(0, ROOF - deep) * 0.8 : 0), p = netPush(net, d);
      if (on === 'side') dy = (net.y < MID ? -1 : 1) * p * 1.15; else if (on === 'roof') dz = p * 0.5; else dx = p * Math.min(1, deep / ROOF);
    }
    if (near) {
      const rest = z > BACK ? ROOF : DEEP + (ROOF - DEEP) * (z / BACK), over = far + 0.95 - rest;
      if (over > 0) dx = Math.max(dx, over * Math.exp(-(((y - ball.y) / 1.5) ** 2) - ((z - ball.z) / 1.6) ** 2) * Math.min(1, deep / ROOF));
    }
    if (lean) {
      const q = lean * Math.exp(-(((deep - far) / 1.3) ** 2) - ((z - ball.z) / 1.7) ** 2 - Math.abs(y - (lean < 0 ? S0 : S1)) * 1.3);
      if (Math.abs(q) > Math.abs(dy)) dy = q;
    }
    if (tr) dx += tr * 0.5 * Math.sin(y * 1.7 + deep * 2);
    return raised(x0 + out * Math.max(0, deep + dx), y + dy, Math.max(0, z + dz));
  };
  const roofAt = (i, y) => { const v = i / NR; return at(ROOF * v, y, BAR + (BACK - BAR) * v - 0.16 * Math.sin(Math.PI * v)); };
  const backAt = (i, y) => { const v = i / NB; return at(ROOF + (DEEP - ROOF) * v, y, BACK * (1 - v)); };
  const cords = (many, fn, across, alpha) => {
    ctx.globalAlpha = alpha; ctx.strokeStyle = PAPER; ctx.lineWidth = Math.max(0.085, 0.8 / k); ctx.beginPath();
    for (let j = 0; j <= NU; j++) { const y = S0 + ((S1 - S0) * j) / NU; for (let i = 0; i <= many; i++) { const p = fn(i, y); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); } }
    for (const i of across) for (let j = 0; j <= NU; j++) { const p = fn(i, S0 + ((S1 - S0) * j) / NU); if (j) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
    ctx.stroke(); ctx.globalAlpha = 1;
  };
  const wing = (y, alpha) => {                    // a side of the net
    ctx.globalAlpha = alpha; ctx.strokeStyle = PAPER; ctx.lineWidth = Math.max(0.085, 0.8 / k); ctx.beginPath();
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 3; j++) { const v = i / 4, p = at((DEEP + (ROOF - DEEP) * (j / 3)) * v, y, (BAR + (BACK - BAR) * v) * (j / 3)); if (j) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
    for (let j = 0; j <= 3; j++) for (let i = 0; i <= 4; i++) { const v = i / 4, p = at((DEEP + (ROOF - DEEP) * (j / 3)) * v, y, (BAR + (BACK - BAR) * v) * (j / 3)); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }
    ctx.stroke(); ctx.globalAlpha = 1;
  };
  const pole = (pts, w, ink) => { ctx.strokeStyle = ink; ctx.lineWidth = Math.max(w, (w * 6) / k); trace(ctx, pts); ctx.stroke(); };
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // the frame: black edge, round paper posts, the shaded side to the left and below. The upper post stands behind the men in the
  // mouth, the lower one and the bar in front of them: high = the upper one alone; the rest begins on it with a short piece
  const sway = (y, i) => { const p = raised(x0, y, BAR); return which === i ? [p[0] + tr, p[1]] : p; };
  const frameOf = (high) => {
    const a = [x0, S0], b = [x0, S1], A = sway(S0, 0), B = sway(S1, 1), bar = [], off = (l) => l.map((p) => [p[0] - 0.24, p[1]]);
    for (let i = 0; i <= 8; i++) { const v = i / 8; bar.push([A[0] + (B[0] - A[0]) * v, A[1] + (B[1] - A[1]) * v + (which === 2 ? tr * Math.sin(Math.PI * v) * 1.3 : 0)]); }
    const l = high ? [a, A] : [[A[0] + (a[0] - A[0]) * 0.16, A[1] + (a[1] - A[1]) * 0.16], ...bar, b];
    ctx.lineCap = 'butt'; pole(l, 1.24, INK); if (high) foot(a); else foot(b); ctx.lineCap = 'butt'; pole(l, 0.76, PAPER); pole(off(l), 0.22, SHADE);
  };
  /** The round end of a post on the ground. */
  const foot = (p) => { for (const [w, ink] of [[1.24, INK], [0.76, PAPER]]) { ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(w, (w * 6) / k) / 2, 0, 6.2832); ctx.fill(); } };
  if (part === 'back') {
    ctx.globalAlpha = 0.34; shape(ctx, [[x0, S0], [x0 + out * DEEP, S0], [x0 + out * DEEP, S1], [x0, S1]], INK); ctx.globalAlpha = 1;
    wing(S0, 0.34);
    cords(NB, backAt, [1, 2, 3], 0.36);
    pole([[x0, S0], [x0 + out * DEEP, S0], [x0 + out * DEEP, S1], [x0, S1]], 0.17, ASH);
    frameOf(true);
    return;
  }
  cords(NR, roofAt, [1, 2], 0.42);
  wing(S1, 0.42);
  for (const y of [S0, S1]) pole([roofAt(NR, y), backAt(NB, y)], 0.15, ASH);
  { const l = []; for (let j = 0; j <= NU; j++) l.push(roofAt(NR, S0 + ((S1 - S0) * j) / NU)); pole([raised(x0, S0, BAR), ...l, raised(x0, S1, BAR)], 0.15, ASH); }
  // the lower post and the bar stand before whatever is under them; where they lie over the ball it shows through
  const q = ball && Math.abs(ball.x - x0) < 5 ? raised(ball.x, ball.y, ball.z + 0.25) : null, r = 1.3;
  if (!q || q[1] < S0 - BAR * UP - 2 || q[1] > S1 + 2) frameOf(false);
  else for (const under of [false, true]) {
    ctx.save(); ctx.beginPath(); if (!under) ctx.rect(x0 - 20, S0 - 20, 40, S1 - S0 + 40); ctx.arc(q[0], q[1], r, 0, 6.2832); ctx.clip(under ? 'nonzero' : 'evenodd');
    ctx.globalAlpha = under ? 0.26 : 1; frameOf(false); ctx.restore();
  }
  if (frame) sparks(ctx, which === 2 ? raised(x0, frame.y, BAR) : raised(x0, which ? S1 : S0, Math.min(BAR, frame.z || 0)), out, frame, k);
}
/** The shadows of the goals, painted with the ground: the frame, and the net's roof as a faint mesh. All to the lower left. */
export function goalShade(g, ink) {
  g.lineCap = 'butt'; g.lineJoin = 'miter'; g.strokeStyle = ink;
  for (const x of [0, FIELD.w]) {
    const out = x ? 1 : -1, s = (y, z, deep = 0) => [x + out * deep + SUN.x * z, y + SUN.y * z];
    g.globalAlpha = 0.5; g.lineWidth = 0.09; g.beginPath();
    for (let j = 1; j < NU; j++) { const y = S0 + ((S1 - S0) * j) / NU, a = s(y, BAR), b = s(y, BACK, ROOF), c = [x + out * DEEP, y]; g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c[0], c[1]); }
    for (const v of [0.33, 0.66, 1]) { const a = s(S0, BAR + (BACK - BAR) * v, ROOF * v), b = s(S1, BAR + (BACK - BAR) * v, ROOF * v); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); }
    g.stroke(); g.globalAlpha = 1;
    g.lineWidth = 0.62; trace(g, [[x, S0], s(S0, BAR), s(S1, BAR), [x, S1]]); g.stroke();
  }
}
/** A corner flag at (x, y): part 'shade' is painted with the ground. t = s, wind = 0..1 (0: it hangs still). */
export function drawFlag(ctx, x, y, part, { k = 9, t = 0, ink = PAPER }) {
  const z = 1.5, foot = [x, y], tip = raised(x, y, z), w = 1.9, h = 1.25;
  ctx.lineCap = 'butt';
  if (part === 'shade') { ctx.strokeStyle = ink; ctx.lineWidth = 0.34; trace(ctx, [foot, [x + SUN.x * z * 1.4, y + SUN.y * z * 1.4]]); ctx.stroke(); return; }
  for (const [c, q] of [[INK, 0.62], [PAPER, 0.28]]) { ctx.strokeStyle = c; ctx.lineWidth = Math.max(q, (q * 5) / k); trace(ctx, [foot, tip]); ctx.stroke(); }
  // the cloth flies to the left; its waves run from the pole outwards
  const wave = (u) => Math.sin(t * 7.5 - u * 4.2 + x) * 0.2 * u + Math.sin(t * 3.1 + y) * 0.12 * u, top = [], low = [];
  for (let i = 0; i <= 5; i++) { const u = i / 5, e = 1 - 0.1 * Math.abs(Math.sin(t * 2.3 + x)) * u; top.push([tip[0] - u * w * e, tip[1] + wave(u) + 0.05]); low.push([tip[0] - 0.08 - u * w * e, tip[1] + h + wave(u) * 1.1 - u * 0.12]); }
  const cloth = [...top, ...low.reverse()];
  ctx.strokeStyle = INK; ctx.lineWidth = Math.max(0.24, 1.6 / k); ctx.lineJoin = 'round'; trace(ctx, cloth, true); ctx.stroke();
  ctx.fillStyle = ink; ctx.fill();
}
/** The highest place a flag or a goal reaches above its foot on the picture, m. */
export const GOAL_TOP = BAR * UP + 1;
