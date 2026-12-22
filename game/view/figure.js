// view/figure.js - one footballer: how the joints of a man in an attitude (POSE) lie on the picture, and how he is printed
// there: black outline, flat inks, the far side a tone darker, a hard shadow, his lab's kit, a number that sits on the cloth.
// No face, ever, and one skin ink for everybody: these are real colleagues. It draws one man in one attitude and knows nothing
// of time or of a match: that is actors.js. At the end, still used by the scenes of the other matches (highlight.js), the older
// drawing of a man from straight above.

import { esc } from '../components.js';
import { ASH, FIELD as GREEN, GOLD, INK, KEEPER, LAB, PAPER, SKIN } from '../palette.js';

/* ------------------------------------------------------------------ sizes */

/** How tall a standing man is drawn, in metres of the pitch: over three times life size, or he could not be read. */
export const MAN = 6.4;
/** The figure is seen from a raised angle: this much of a depth and of a height is left on the picture. */
export const KY = 0.5;
export const KZ = 0.92;
/** Metres of the pitch for one metre of his body (1.64 = a standing man on the picture, soles to hair, in metres of his body). */
export const UNIT = MAN / 1.64;
const THIGH = 0.44, SHIN = 0.42, SPINE = 0.46, UPPER = 0.27, FORE = 0.25, HIP_W = 0.095, SHOULDER_W = 0.185;
/** From the ball of the foot to the ankle: back along the boot, and up. */
const FOOT_BACK = 0.12, FOOT_UP = 0.075;
/** The leg from hip to ankle, stretched. */
export const LEG = THIGH + SHIN;

/* ------------------------------------------------------------------ an attitude */

/**
 * An attitude is a list of numbers, so that two of them can be mixed. Lengths in metres of his body, angles in rad; f = the way
 * he faces, r = to his right, z = up, all from the point of the grass he stands on:
 *   hz hf hr       the middle of his hips              lean, tilt   the trunk forward, and to his right
 *   turn, hips     shoulders and hips turned to his right          nod, look    the head down, and to his right
 *   lf lr lz lh ly the left foot: where its ball is, how far the heel is lifted (rad), how far it points outwards
 *   rf rr rz rh ry the right one
 *   la lo le       the left arm: swung forwards, out to the side, the elbow bent       ra ro re   the right one
 */
export const POSE = Object.freeze(['hz', 'hf', 'hr', 'lean', 'tilt', 'turn', 'hips', 'nod', 'look', 'lf', 'lr', 'lz', 'lh', 'ly', 'rf', 'rr', 'rz', 'rh', 'ry', 'la', 'lo', 'le', 'ra', 'ro', 're']);
/** The place of each number in the list. */
export const AT = Object.freeze(Object.fromEntries(POSE.map((k, i) => [k, i])));
const STAND = { hz: 0.915, lf: 0.05, lr: -0.11, ly: 0.22, rf: 0.05, rr: 0.11, ry: 0.22, lo: 0.13, le: 0.3, ro: 0.13, re: 0.3, lean: 0.03 };
/** An attitude from what differs from standing. */
export function poseOf(o = {}) { const p = new Float64Array(POSE.length); for (const [k, v] of Object.entries({ ...STAND, ...o })) p[AT[k]] = v; return p; }
/** The same attitude in a mirror: left is right. */
export function mirror(p, out = new Float64Array(POSE.length)) {
  const a = Array.from(p), neg = ['hr', 'tilt', 'turn', 'hips', 'look'];
  POSE.forEach((k, i) => { const other = /^l[frzhyaoe]$/.test(k) ? `r${k[1]}` : /^r[frzhyaoe]$/.test(k) ? `l${k[1]}` : k; out[i] = a[AT[other]] * (neg.includes(k) || k === 'lr' || k === 'rr' ? -1 : 1); });
  return out;
}

/* ------------------------------------------------------------------ the joints on the picture */

/** The joints: hips, chest, neck, head; shoulder elbow hand, left and right; hip knee ankle ball-of-the-foot, left and right. */
export const JOINT = Object.freeze({ HIPS: 0, CHEST: 1, NECK: 2, HEAD: 3, LS: 4, LE: 5, LH: 6, RS: 7, RE: 8, RH: 9, LP: 10, LK: 11, LA: 12, LB: 13, RP: 14, RK: 15, RA: 16, RB: 17, LT: 18, RT: 19, LC: 20, RC: 21 });
const NJ = 22;
/** Room for the joints of one man: x, y on the picture (m of the pitch), d = how near to us, z = height above the grass (m of his body). */
export const joints = () => ({ x: new Float64Array(NJ), y: new Float64Array(NJ), d: new Float64Array(NJ), z: new Float64Array(NJ), u: UNIT, w: 1, sx: 1, sy: 0, tx: 0, ty: -1, fx: 0, fy: 1, face: 1, hx: 0, hy: 1, up: 1 });

/**
 * How far the trunk opens towards us in a side view (rad): a flat printed man seen edge-on would show neither his pattern nor his
 * number. It fades out towards the views from the front and from behind, smoothly, so that a turning man turns.
 */
const opened = (a) => { const e = (Math.sin(a) - 0.05) / 0.36; return Math.sign(Math.cos(a)) * 0.8 * Math.exp(-e * e); };

/**
 * The attitude p of a man at (x, y) of the pitch who faces `a` (rad, 0 = to the right, clockwise): fills j. tall and wide = his
 * build (1 = the usual one). hands = [left, right], each null or { x, y (where on the picture the hand shall be), z (its height, m
 * of his body), w 0..1 }.
 */
export function solve(p, x, y, a, j, { tall = 1, wide = 1, hands = null } = {}) {
  const u = UNIT * tall, ca = Math.cos(a), sa = Math.sin(a), J = JOINT;
  j.u = u; j.w = wide;
  const put = (i, f, r, z) => { const d = sa * f + ca * r; j.x[i] = x + u * (ca * f - sa * r); j.y[i] = y + u * (KY * d - KZ * z); j.d[i] = d; j.z[i] = z; };
  const cp = Math.cos(p[3]), sp = Math.sin(p[3]), cr = Math.cos(p[4]), sr = Math.sin(p[4]);
  // the trunk: T up along the spine, C the way the chest looks, S to its right
  const T = [sp, cp * sr, cp * cr], C0 = [cp, -sp * sr, -sp * cr], S0 = [0, cr, -sr];
  const upright = Math.max(0, Math.min(1, (T[2] - 0.35) / 0.4)), open = opened(a + p[5] * 0.5) * upright;
  const turn = p[5] + open, ct = Math.cos(turn), st = Math.sin(turn);
  const C = [C0[0] * ct + S0[0] * st, C0[1] * ct + S0[1] * st, C0[2] * ct + S0[2] * st], S = [S0[0] * ct - C0[0] * st, S0[1] * ct - C0[1] * st, S0[2] * ct - C0[2] * st];
  const H = [p[1], p[2], p[0]], chest = [H[0] + T[0] * SPINE, H[1] + T[1] * SPINE, H[2] + T[2] * SPINE];
  put(J.HIPS, ...H); put(J.CHEST, ...chest);
  // the head stays more upright than the trunk; nod and look move it on the neck
  const hv = [T[0] * 0.55 + Math.sin(p[7]) * 0.5, T[1] * 0.6, T[2] * 0.55 + 0.45 * Math.max(0.25, T[2])], hl = Math.hypot(...hv) || 1;
  put(J.NECK, chest[0] + T[0] * 0.05, chest[1] + T[1] * 0.05, chest[2] + T[2] * 0.05);
  put(J.HEAD, chest[0] + (hv[0] / hl) * 0.265, chest[1] + (hv[1] / hl) * 0.265, chest[2] + (hv[2] / hl) * 0.265);
  const look = a + p[8] + p[5] * 0.4 + open * 0.35;
  j.hx = Math.cos(look); j.hy = Math.sin(look); j.up = T[2]; j.nod = p[7];
  // what lies on the cloth: S and T as they fall on the picture, and which side of the trunk we see
  const flat = (v, o) => { const d = sa * v[0] + ca * v[1]; o[0] = ca * v[0] - sa * v[1]; o[1] = KY * d - KZ * v[2]; return d; };
  const q = [0, 0]; flat(S, q); j.sx = q[0]; j.sy = q[1]; flat(T, q); j.tx = q[0]; j.ty = q[1];
  const out = flat(C, q); j.fx = q[0]; j.fy = q[1];
  j.face = out * 0.87 + C[2] * 0.5 >= 0 ? 1 : -1;   // (we look down on him at thirty degrees)
  // the arms hang in the frame of the chest
  for (const s of [-1, 1]) {
    const k = s < 0 ? J.LS : J.RS, al = p[s < 0 ? 19 : 22], be = p[s < 0 ? 20 : 23], el = p[s < 0 ? 21 : 24];
    const sw = SHOULDER_W * wide, base = [chest[0] + S[0] * s * sw - T[0] * 0.02, chest[1] + S[1] * s * sw - T[1] * 0.02, chest[2] + S[2] * s * sw - T[2] * 0.02];
    const cb = Math.cos(be), A = Math.sin(al) * cb, B = s * Math.sin(be), D = -Math.cos(al) * cb;
    const dir = [0, 1, 2].map((i) => C[i] * A + S[i] * B + T[i] * D);
    // the elbow bends the way the arm swings, and a little inwards
    const ba = Math.cos(al), bs = -s * 0.32, bt = Math.sin(al), bl = Math.hypot(ba, bs, bt), ce = Math.cos(el), se = Math.sin(el) / bl;
    let elb = [0, 1, 2].map((i) => base[i] + dir[i] * UPPER), ha = [0, 1, 2].map((i) => elb[i] + (dir[i] * ce + (C[i] * ba + S[i] * bs + T[i] * bt) * se) * FORE);
    const want = hands && hands[s < 0 ? 0 : 1];
    if (want && want.w > 0) {
      // the hand goes to a place of the picture: the depth follows from the height it is given
      const X = (want.x - x) / u, Y = ((want.y - y) / u + KZ * want.z) / KY, f = ca * X + sa * Y, r = -sa * X + ca * Y;
      const t = [ha[0] + (f - ha[0]) * want.w, ha[1] + (r - ha[1]) * want.w, ha[2] + (want.z - ha[2]) * want.w];
      const e = [t[0] - base[0], t[1] - base[1], t[2] - base[2]], l = Math.hypot(...e) || 1e-6, L = Math.min(l, (UPPER + FORE) * 1.1), n = e.map((v) => v / l);
      ha = [0, 1, 2].map((i) => base[i] + n[i] * L);
      elb = bend(base, ha, UPPER, FORE, [-C[0] * 0.4 + S[0] * s * 0.7 - T[0], -C[1] * 0.4 + S[1] * s * 0.7 - T[1], -C[2] * 0.4 + S[2] * s * 0.7 - T[2]]);
    }
    put(k, ...base); put(k + 1, ...elb); put(k + 2, ...ha);
  }
  // the legs: from the hips to where the feet are
  const hy = p[6] + open * 0.35, chy = Math.cos(hy), shy = Math.sin(hy), roll = p[4] * 0.75, crl = Math.cos(roll), srl = Math.sin(roll);
  const P = [-shy, chy * crl, -chy * srl];
  for (const s of [-1, 1]) {
    const k = s < 0 ? J.LP : J.RP, o = s < 0 ? 9 : 14, yaw = s * p[o + 4], cy = Math.cos(yaw), sy = Math.sin(yaw), ch = Math.cos(p[o + 3]), sh = Math.sin(p[o + 3]);
    const hip = [H[0] + P[0] * s * HIP_W * wide, H[1] + P[1] * s * HIP_W * wide, H[2] + P[2] * s * HIP_W * wide];
    let b = [p[o], p[o + 1], p[o + 2] + 0.03];
    const back = -FOOT_BACK * ch + FOOT_UP * sh, rise = FOOT_BACK * sh + FOOT_UP * ch - 0.03;
    let an = [b[0] + back * cy, b[1] + back * sy, b[2] + rise];
    const e = [an[0] - hip[0], an[1] - hip[1], an[2] - hip[2]], l = Math.hypot(...e) || 1e-6, L = Math.min(l, LEG * 1.04);
    if (L < l) { const g = [0, 1, 2].map((i) => hip[i] + (e[i] / l) * L); b = [0, 1, 2].map((i) => b[i] + g[i] - an[i]); an = g; }
    const kn = bend(hip, an, THIGH, SHIN, [1, s * 0.12 + sy * 0.5, 0.25]);
    put(k, ...hip); put(k + 1, ...kn); put(k + 2, ...an); put(k + 3, ...b);
    const toe = 0.085, heel = -0.15;
    put(s < 0 ? J.LT : J.RT, b[0] + toe * cy * ch, b[1] + toe * sy * ch, Math.max(0.03, b[2] - toe * sh * 0.4));
    put(s < 0 ? J.LC : J.RC, b[0] + heel * cy * ch, b[1] + heel * sy * ch, b[2] - heel * sh);
  }
  return j;
}

/** Where a joint between two bones l1 and l2 long lies, from a to b, bent towards `pole`. */
function bend(a, b, l1, l2, pole) {
  const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], d = Math.max(1e-6, Math.hypot(e[0], e[1], e[2])), n = [e[0] / d, e[1] / d, e[2] / d];
  const k = Math.max(1, d / (l1 + l2)), L1 = l1 * k, L2 = l2 * k, m = Math.max(-L1, Math.min(L1, (L1 * L1 - L2 * L2 + d * d) / (2 * d))), h = Math.sqrt(Math.max(0, L1 * L1 - m * m));
  const t = pole[0] * n[0] + pole[1] * n[1] + pole[2] * n[2], q = [pole[0] - n[0] * t, pole[1] - n[1] * t, pole[2] - n[2] * t], l = Math.hypot(q[0], q[1], q[2]) || 1e-6;
  return [a[0] + n[0] * m + (q[0] / l) * h, a[1] + n[1] * m + (q[1] / l) * h, a[2] + n[2] * m + (q[2] / l) * h];
}

/* ------------------------------------------------------------------ kits */

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Ink b printed over ink a, t = how much of it. */
export const mix = (a, b, t) => { const A = hex(a), B = hex(b); return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
/** Black cloth: a touch lighter than the outline, or shorts would be a hole in him. */
const CLOTH = '#262c29';
/**
 * The kits. Mine: paper shirt, green shorts. The rivals wear their lab's ink with its black pattern and black shorts. The keepers'
 * jerseys are nobody else's: mine green, theirs pink, both with paper gloves.
 */
export const KIT = Object.freeze({
  DT: { shirt: PAPER, pat: '', ink: GREEN, trim: GREEN, shorts: GREEN, line: PAPER, socks: PAPER, band: GREEN, boots: [GOLD, '#ff7a3d', GREEN], num: INK, rim: '' },
  KH: { shirt: LAB.KH, pat: 'stripes', ink: INK, trim: INK, shorts: CLOTH, line: LAB.KH, socks: LAB.KH, band: INK, boots: [PAPER, GOLD, PAPER], num: PAPER, rim: INK },
  SY: { shirt: LAB.SY, pat: 'hoops', ink: INK, trim: INK, shorts: CLOTH, line: LAB.SY, socks: LAB.SY, band: INK, boots: [PAPER, '#ff7a3d', PAPER], num: PAPER, rim: INK },
  KL: { shirt: LAB.KL, pat: 'sash', ink: INK, trim: INK, shorts: CLOTH, line: LAB.KL, socks: LAB.KL, band: INK, boots: [PAPER, GOLD, PAPER], num: PAPER, rim: INK },
  PP: { shirt: LAB.PP, pat: 'halves', ink: INK, trim: INK, shorts: CLOTH, line: LAB.PP, socks: LAB.PP, band: INK, boots: [PAPER, GOLD, PAPER], num: PAPER, rim: INK },
  GKme: { shirt: GREEN, pat: 'yoke', ink: '#0c7a37', trim: INK, shorts: CLOTH, line: GREEN, socks: GREEN, band: INK, boots: [PAPER, GOLD, PAPER], num: INK, rim: '', gloves: PAPER },
  GKopp: { shirt: KEEPER, pat: 'yoke', ink: '#b8457f', trim: INK, shorts: CLOTH, line: KEEPER, socks: KEEPER, band: INK, boots: [PAPER, GOLD, PAPER], num: INK, rim: '', gloves: PAPER },
});
const TONES = 4;
const dim = (c) => Array.from({ length: TONES + 1 }, (_, i) => mix(c, INK, (0.34 * i) / TONES));
const painted = new Map();
/** A kit as it is printed: each ink in TONES + 1 tones, from near to far. A pair { id, shirt } of a match gives another shirt. */
export function inksOf(id, shirt) {
  const key = `${id}|${shirt || ''}`;
  if (!painted.has(key)) {
    const k = KIT[id] || { ...KIT.KL, pat: '' }, sh = shirt || k.shirt, own = KIT[id] && KIT[id].shirt === sh;
    painted.set(key, { id, pat: k.pat, num: k.num, rim: k.rim, gloves: k.gloves ? dim(k.gloves) : null, shirt: dim(sh), ink: dim(k.ink), trim: dim(k.trim), shorts: dim(k.shorts), line: dim(own ? k.line : sh), socks: dim(k.socks === k.shirt ? sh : k.socks), band: dim(k.band), boots: k.boots.map(dim), skin: SKINS, hair: HAIRS });
  }
  return painted.get(key);
}
const SKINS = dim(SKIN);
/** Hair: black, or a brown that is nearly black. */
const HAIRS = Object.freeze([['#15120f', '#3a332c'], ['#2c1e16', '#55402f'], ['#15120f', '#3a332c']]);

/* ------------------------------------------------------------------ who looks how */

/** A number from a text, the same on every screen. */
export const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return h >>> 0; };
const BUILDS = Object.freeze([{ tall: 1, wide: 1 }, { tall: 1.045, wide: 0.93 }, { tall: 0.955, wide: 1.1 }, { tall: 1.02, wide: 1.06 }]);
/** The cuts of hair there are. */
export const CUTS = 5;
/**
 * What sets a man apart: hair (0 short, 1 swept up, 2 curls, 3 long at the neck, 4 with a paper band), build, boots, long sleeves, the
 * foot he kicks with. By a hash of his id and his place, never by how somebody looks.
 */
export function lookOf(id, i, gk) {
  const h = hash(`${id}#${i}`), b = BUILDS[gk ? 1 : (h >>> 4) % BUILDS.length];
  return { hair: (h % 97 + i) % CUTS, tone: (h >>> 7) % HAIRS.length, tall: b.tall, wide: gk ? 1.02 : b.wide, boots: (h >>> 10) % 3, sleeves: gk || (h >>> 13) % 4 === 0, left: (h >>> 16) % 5 === 0 };
}

/* ------------------------------------------------------------------ shapes */

const TAU = Math.PI * 2;
/** A limb: two rounds of different size and what lies between them, added to the path, always turning the same way round. */
function limb(c, x0, y0, r0, x1, y1, r1) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  if (d <= Math.abs(r0 - r1) + 1e-4) { const big = r0 > r1; c.moveTo((big ? x0 + r0 : x1 + r1), big ? y0 : y1); c.arc(big ? x0 : x1, big ? y0 : y1, Math.max(r0, r1), 0, TAU); c.closePath(); return; }
  const a = Math.atan2(dy, dx), b = Math.acos((r0 - r1) / d);
  c.moveTo(x0 + r0 * Math.cos(a + b), y0 + r0 * Math.sin(a + b));
  c.arc(x0, y0, r0, a + b, a - b + TAU);
  c.arc(x1, y1, r1, a - b, a + b);
  c.closePath();
}
/** A tube that is round where it begins and cut straight where it ends: a sleeve, a leg of the shorts. */
function tube(c, x0, y0, r0, x1, y1, r1) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1e-6, nx = -dy / d, ny = dx / d, a = Math.atan2(dy, dx);
  c.moveTo(x0 + nx * r0, y0 + ny * r0);
  c.arc(x0, y0, r0, a + Math.PI / 2, a + Math.PI * 1.5);
  c.lineTo(x1 - nx * r1, y1 - ny * r1);
  c.lineTo(x1 + nx * r1, y1 + ny * r1);
  c.closePath();
}
/** A strip across a limb, from t0 to t1 of the way. */
function band(c, x0, y0, r0, x1, y1, r1, t0, t1) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1e-6, nx = -dy / d, ny = dx / d, at = (t, s) => { const r = (r0 + (r1 - r0) * t) * s; return [x0 + dx * t + nx * r, y0 + dy * t + ny * r]; };
  const [a, b, e, f] = [at(t0, 1), at(t0, -1), at(t1, -1), at(t1, 1)];
  c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(e[0], e[1]); c.lineTo(f[0], f[1]); c.closePath();
}
/** A closed shape through these points, turned the way the limbs turn. */
function shape(c, pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a[0] * b[1] - b[0] * a[1]; }
  const n = pts.length;
  for (let i = 0; i < n; i++) { const p = pts[s >= 0 ? i : n - 1 - i]; if (i) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
  c.closePath();
}

/* ------------------------------------------------------------------ numbers */

/** The digits as lines on a field 4 wide and 7 high, drawn with a stroke 1.45 wide: a condensed, printed hand. */
const DIGIT = [
  [[0.72, 1.6, 0.72, 5.4, 'q', 0.72, 6.28, 2, 6.28, 'q', 3.28, 6.28, 3.28, 5.4, 'l', 3.28, 1.6, 'q', 3.28, 0.72, 2, 0.72, 'q', 0.72, 0.72, 0.72, 1.6]],
  [[1, 1.75, 2.35, 0.72, 'l', 2.35, 6.28]],
  [[0.72, 1.9, 0.72, 1.55, 'q', 0.72, 0.72, 2, 0.72, 'q', 3.28, 0.72, 3.28, 1.8, 'q', 3.28, 2.7, 0.8, 6.28, 'l', 3.4, 6.28]],
  [[0.75, 0.72, 3.25, 0.72, 'l', 1.9, 3.1, 'q', 3.28, 3.1, 3.28, 4.6, 'q', 3.28, 6.28, 2, 6.28, 'q', 0.72, 6.28, 0.72, 5.2]],
  [[2.75, 6.28, 2.75, 0.72, 'l', 0.62, 4.9, 'l', 3.6, 4.9]],
  [[3.2, 0.72, 0.95, 0.72, 'l', 0.82, 3.2, 'q', 1.4, 2.7, 2, 2.7, 'q', 3.28, 2.7, 3.28, 4.4, 'q', 3.28, 6.28, 2, 6.28, 'q', 0.72, 6.28, 0.72, 5.2]],
  [[3.2, 1.7, 3.2, 1.5, 'q', 3.1, 0.72, 2, 0.72, 'q', 0.72, 0.72, 0.72, 2, 'l', 0.72, 5, 'q', 0.72, 6.28, 2, 6.28, 'q', 3.28, 6.28, 3.28, 4.7, 'q', 3.28, 3.2, 2, 3.2, 'q', 1.2, 3.2, 0.72, 3.9]],
  [[0.7, 0.72, 3.3, 0.72, 'q', 2.2, 3.2, 1.7, 6.28]],
  [[2, 3.3, 0.78, 3.3, 'm', 2, 3.25, 'q', 0.85, 3.25, 0.85, 1.95, 'q', 0.85, 0.72, 2, 0.72, 'q', 3.15, 0.72, 3.15, 1.95, 'q', 3.15, 3.25, 2, 3.25, 'q', 0.72, 3.25, 0.72, 4.8, 'q', 0.72, 6.28, 2, 6.28, 'q', 3.28, 6.28, 3.28, 4.8, 'q', 3.28, 3.25, 2, 3.25]],
  [[0.8, 5.3, 0.8, 5.5, 'q', 0.9, 6.28, 2, 6.28, 'q', 3.28, 6.28, 3.28, 5, 'l', 3.28, 2, 'q', 3.28, 0.72, 2, 0.72, 'q', 0.72, 0.72, 0.72, 2.3, 'q', 0.72, 3.8, 2, 3.8, 'q', 2.8, 3.8, 3.28, 3.1]],
];
/** Adds the number n to the path, its middle at (0, 0), h high. */
function digits(c, n, h) {
  const text = String(n), k = h / 7, w = 4.35, x0 = (-(text.length * w - 0.35) / 2) * k, y0 = -3.5 * k;
  for (let i = 0; i < text.length; i++) {
    const X = (v) => x0 + (i * w + v) * k, Y = (v) => y0 + v * k;
    for (const l of DIGIT[Number(text[i])] || []) {
      if (typeof l[4] === 'string' && l[4] === 'm') { /* (8 begins at its waist) */ } else { c.moveTo(X(l[0]), Y(l[1])); c.lineTo(X(l[2]), Y(l[3])); }
      for (let q = 4; q < l.length;) {
        const w0 = l[q];
        if (w0 === 'q') { c.quadraticCurveTo(X(l[q + 1]), Y(l[q + 2]), X(l[q + 3]), Y(l[q + 4])); q += 5; } else { if (w0 === 'm') c.moveTo(X(l[q + 1]), Y(l[q + 2])); else c.lineTo(X(l[q + 1]), Y(l[q + 2])); q += 3; }
      }
    }
  }
  return 1.45 * k;
}

/* ------------------------------------------------------------------ the man, printed */

/** The outline that lifts him off the grass, and the finer one that parts an arm from the shirt behind it (m of his body). */
const EDGE = 0.045, SEAM = 0.02;
/** The trunk in cuts from the hem to the collar: how far up the spine, half its breadth, half its depth. */
const CUT = [[-0.17, 0.158, 0.118], [0.16, 0.15, 0.108], [0.62, 0.192, 0.124], [0.9, 0.192, 0.105], [1.07, 0.088, 0.075]];
const order = [0, 1, 2, 3, 4, 5], px8 = Array.from({ length: 2 * CUT.length }, () => [0, 0]);

/**
 * Prints the man whose joints are in j. k = inksOf(), look = lookOf(), n = his number (0: none), px = pixels a metre of the pitch,
 * fine = with the small things (cuffs, seams, the line on the shorts).
 */
export function drawMan(c, j, k, look, n, px, fine = true) {
  const J = JOINT, X = j.x, Y = j.y, D = j.d, u = j.u, w = j.w, e = Math.max(EDGE * u, 1.15 / px), s = Math.max(SEAM * u, 0.6 / px);
  const R = (v) => v * u, W = (v) => v * u * w, tone = (d) => Math.max(0, Math.min(TONES, Math.round((-d - 0.03) * 30)));
  const at = (a, b, t) => [X[a] + (X[b] - X[a]) * t, Y[a] + (Y[b] - Y[a]) * t];
  // legs: 0 left, 1 right; arms: 2 left, 3 right; 4 the trunk, 5 the head
  const legSil = (P, g) => {
    limb(c, X[P], Y[P], W(0.09) + g, X[P + 1], Y[P + 1], W(0.068) + g);
    limb(c, X[P + 1], Y[P + 1], W(0.068) + g, X[P + 2], Y[P + 2], R(0.05) + g);
    const T = P === J.LP ? J.LT : J.RT, H = P === J.LP ? J.LC : J.RC;
    limb(c, X[H], Y[H] - R(0.012), R(0.05) + g, X[T], Y[T] - R(0.006), R(0.042) + g);
    const q = at(P, P + 1, 0.66);
    tube(c, X[P], Y[P], W(0.11) + g, q[0], q[1], W(0.108) + g);
  };
  const leg = (P, t) => {
    const T = P === J.LP ? J.LT : J.RT, H = P === J.LP ? J.LC : J.RC, q = at(P, P + 1, 0.66), top = at(P + 1, P + 2, 0.2), low = at(P + 1, P + 2, 0.98);
    c.fillStyle = k.skin[t]; c.beginPath(); limb(c, X[P], Y[P], W(0.086), X[P + 1], Y[P + 1], W(0.066)); limb(c, X[P + 1], Y[P + 1], W(0.066), top[0], top[1], W(0.068)); c.fill();
    c.fillStyle = k.socks[t]; c.beginPath(); tube(c, low[0], low[1], R(0.05), top[0], top[1], W(0.071)); c.fill();
    if (fine) { c.fillStyle = k.band[t]; c.beginPath(); band(c, top[0], top[1], W(0.071), low[0], low[1], R(0.05), 0.1, 0.25); c.fill(); }
    c.fillStyle = k.boots[look.boots][t]; c.beginPath(); limb(c, X[H], Y[H] - R(0.012), R(0.049), X[T], Y[T] - R(0.006), R(0.041)); c.fill();
    c.fillStyle = k.shorts[t]; c.beginPath(); tube(c, X[P], Y[P], W(0.109), q[0], q[1], W(0.107)); c.fill();
    if (fine) { c.fillStyle = k.line[t]; c.beginPath(); band(c, X[P], Y[P], W(0.109), q[0], q[1], W(0.107), 0.87, 1); c.fill(); }
  };
  const armSil = (S, g) => {
    const q = at(S, S + 1, 0.86);
    limb(c, X[S], Y[S], W(0.05) + g, X[S + 1], Y[S + 1], W(0.045) + g); limb(c, X[S + 1], Y[S + 1], W(0.045) + g, X[S + 2], Y[S + 2], R(k.gloves ? 0.083 : 0.044) + g);
    tube(c, X[S], Y[S], W(0.078) + g, q[0], q[1], W(0.075) + g);
  };
  const arm = (S, t) => {
    const q = at(S, S + 1, 0.86), long = look.sleeves;
    c.fillStyle = long ? k.shirt[t] : k.skin[t]; c.beginPath(); limb(c, X[S], Y[S], W(0.048), X[S + 1], Y[S + 1], W(0.044)); limb(c, X[S + 1], Y[S + 1], W(0.044), X[S + 2], Y[S + 2], R(0.037)); c.fill();
    c.fillStyle = k.gloves ? k.gloves[t] : k.skin[t]; c.beginPath(); limb(c, X[S + 2], Y[S + 2], R(k.gloves ? 0.082 : 0.044), X[S + 2], Y[S + 2], 0); c.fill();
    c.fillStyle = k.shirt[t]; c.beginPath(); tube(c, X[S], Y[S], W(0.077), q[0], q[1], W(0.074)); c.fill();
    if (fine) { c.fillStyle = k.trim[t]; c.beginPath(); band(c, X[S], Y[S], W(0.077), q[0], q[1], W(0.074), 0.82, 1); c.fill(); }
  };
  // the trunk is a flat barrel: its edge on the picture follows from its breadth (along S) and its depth (along the chest)
  const gx = X[J.CHEST] - X[J.HIPS], gy = Y[J.CHEST] - Y[J.HIPS], gl = Math.hypot(gx, gy) || 1e-6, nx = gy / gl, ny = -gx / gl, sn = j.sx * nx + j.sy * ny, cn = j.fx * nx + j.fy * ny;
  const wide = (i, g) => Math.hypot(CUT[i][1] * w * sn, CUT[i][2] * w * cn) * u + g;
  const trunkSil = (g, dx = 0) => {
    const m = CUT.length;
    for (let i = 0; i < m; i++) {
      const grow = i === 0 ? -g : i === m - 1 ? g * 0.6 : 0, t = CUT[i][0], x = X[J.HIPS] + gx * t + (gx / gl) * grow + dx, y = Y[J.HIPS] + gy * t + (gy / gl) * grow, h = wide(i, g);
      px8[i][0] = x + nx * h; px8[i][1] = y + ny * h; px8[2 * m - 1 - i][0] = x - nx * h; px8[2 * m - 1 - i][1] = y - ny * h;
    }
    c.moveTo(px8[0][0], px8[0][1]);
    for (let i = 1; i < m; i++) c.quadraticCurveTo(px8[i][0], px8[i][1], i < m - 1 ? (px8[i][0] + px8[i + 1][0]) / 2 : px8[i][0], i < m - 1 ? (px8[i][1] + px8[i + 1][1]) / 2 : px8[i][1]);
    c.lineTo(px8[m][0], px8[m][1]);
    for (let i = m + 1; i < 2 * m; i++) c.quadraticCurveTo(px8[i][0], px8[i][1], i < 2 * m - 1 ? (px8[i][0] + px8[i + 1][0]) / 2 : px8[i][0], i < 2 * m - 1 ? (px8[i][1] + px8[i + 1][1]) / 2 : px8[i][1]);
    c.closePath();
    disc(0, g, dx); disc(2, g, dx);
  };
  // a cut through the barrel, as it lies on the picture
  const disc = (i, g, dx) => {
    const t = CUT[i][0], x = X[J.HIPS] + gx * t + dx, y = Y[J.HIPS] + gy * t, a = CUT[i][1] * w * u, b = CUT[i][2] * w * u, f = 1 + g / ((a + b) * 0.42), turn = j.sx * j.fy - j.sy * j.fx >= 0 ? 1 : -1;
    for (let q = 0; q < 10; q++) { const o = (q / 10) * TAU * turn, ca = Math.cos(o) * a * f, sa = Math.sin(o) * b * f, vx = x + j.sx * ca + j.fx * sa, vy = y + j.sy * ca + j.fy * sa; if (q) c.lineTo(vx, vy); else c.moveTo(vx, vy); }
    c.closePath();
  };
  // a place on the cloth: t up the spine, v from his left (-1) to his right (1), on the side of him that we see
  const cloth = (t, v) => { const b = (t < 0.4 ? 0.15 : 0.15 + (t - 0.4) * 0.09) * w * u * v, z = 0.11 * w * u * Math.sqrt(Math.max(0, 1 - v * v * 0.98)) * j.face; return [X[J.HIPS] + gx * t + j.sx * b + j.fx * z, Y[J.HIPS] + gy * t + j.sy * b + j.fy * z]; };
  const patch = (list) => { for (const [t, v] of list) { const p = cloth(t, v); if (list[0][0] === t && list[0][1] === v) c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]); } c.closePath(); };
  const trunk = () => {
    // the seat of the shorts under the hem
    c.save(); c.beginPath(); trunkSil(0); c.clip();
    c.fillStyle = k.shirt[TONES - 1]; c.fill();
    // the light comes from the upper right: the lit cloth leaves a hard strip of shade on the left
    c.fillStyle = k.shirt[0]; c.beginPath(); trunkSil(0, 0.075 * u); c.fill();
    c.fillStyle = k.ink[0]; c.beginPath();
    if (k.pat === 'stripes') for (const v of [-0.58, 0.58]) patch([[-0.3, v - 0.2], [-0.3, v + 0.2], [1.15, v + 0.2], [1.15, v - 0.2]]);
    else if (k.pat === 'hoops') for (const a of [0.0, 0.34, 0.68]) patch([[a, -1], [a, -0.6], [a, 0], [a, 0.6], [a, 1], [a + 0.17, 1], [a + 0.17, 0.6], [a + 0.17, 0], [a + 0.17, -0.6], [a + 0.17, -1]]);
    else if (k.pat === 'sash') patch([[1.12, -0.95], [1.12, -0.2], [0.4, 0.55], [-0.12, 1], [-0.3, 0.9], [-0.3, 0.45], [0.3, -0.12], [0.86, -0.95]]);
    else if (k.pat === 'halves') patch([[-0.35, 0], [-0.3, 0.6], [-0.2, 1], [1.05, 1], [1.15, 0.6], [1.15, 0]]);
    else if (k.pat === 'yoke') patch([[0.76, -1], [0.7, -0.5], [0.68, 0], [0.7, 0.5], [0.76, 1], [1.2, 1], [1.2, -1]]);
    c.fill();
    if (fine) { c.fillStyle = k.trim[0]; c.beginPath(); patch([[-0.16, -1], [-0.16, -0.6], [-0.16, 0], [-0.16, 0.6], [-0.16, 1], [-0.4, 1], [-0.4, -1]]); c.fill(); }
    c.restore();
    if (fine && j.up > 0.2) { // the collar
      const x = X[J.HIPS] + gx * 1.05, y = Y[J.HIPS] + gy * 1.05, h = 0.088 * u * w; c.strokeStyle = k.trim[0]; c.lineWidth = Math.max(0.036 * u, 0.9 / px); c.lineCap = 'butt'; c.beginPath();
      c.ellipse(x, y, h * Math.max(0.7, Math.abs(j.sx)), h * 0.52, 0, j.face > 0 ? 0.05 : Math.PI + 0.05, j.face > 0 ? Math.PI - 0.05 : TAU - 0.05); c.stroke();
    }
    // the number, on the cloth: it narrows and leans with the body
    if (n && Math.abs(j.sx) > 0.4 && j.up > 0.1) {
      const p = cloth(0.52, 0), m = j.sx < 0 ? -1 : 1, h = n > 9 ? 0.32 : 0.35;
      c.save();
      c.transform(j.sx * m * u, j.sy * m * u, -j.tx * u, -j.ty * u, p[0], p[1]);
      c.lineJoin = 'round'; c.lineCap = 'butt';
      c.beginPath(); const lw = digits(c, n, h);
      if (k.rim) { c.strokeStyle = k.rim; c.lineWidth = lw + 0.07; c.stroke(); }
      c.strokeStyle = k.num; c.lineWidth = lw; c.stroke();
      c.restore();
    }
  };
  const hr = 0.142 * u, hx = X[J.HEAD], hy = Y[J.HEAD], away = Math.max(0, Math.min(1, (-j.hy - 0.12) / 0.6)), nod = Math.max(-0.3, Math.min(1, j.nod));
  // hair adds to the head: what each cut adds, grown by g
  const mane = (g) => {
    const f = look.hair;
    if (f === 1) { limb(c, hx + j.hx * hr * 0.1, hy - hr * 0.7, hr * 0.66 + g, hx + j.hx * hr * 0.66, hy - hr * 1.0 - j.hy * hr * 0.05, hr * 0.32 + g); }
    if (f === 2) for (const [dx, dy, r] of [[-0.78, -0.42, 0.46], [-0.42, -0.94, 0.46], [0.16, -1.08, 0.46], [0.7, -0.74, 0.44], [0, -0.45, 0.95]]) limb(c, hx + (dx - j.hx * 0.16) * hr, hy + dy * hr, r * hr + g, hx, hy - 0.3 * hr, 0);
    if (f === 3) { limb(c, hx - j.hx * hr * 0.6, hy, hr * 0.66 + g, hx - j.hx * hr * 0.78, hy + hr * (0.86 + away * 0.1), hr * 0.44 + g); if (away > 0.3) limb(c, hx, hy + hr * 0.3, hr * 0.86 + g, hx, hy + hr * 0.95, hr * 0.62 + g); }
  };
  const headSil = (g) => {
    limb(c, X[J.CHEST], Y[J.CHEST], R(0.05) + g, hx, hy, R(0.058) + g);
    limb(c, hx, hy, hr + g, hx, hy, 0);
    mane(g);
  };
  const head = () => {
    const [dark, light] = k.hair[look.tone], f = look.hair;
    if (f === 3 && away <= 0.3) { c.fillStyle = dark; c.beginPath(); mane(0); c.fill(); }
    c.fillStyle = k.skin[2]; c.beginPath(); limb(c, X[J.CHEST], Y[J.CHEST], R(0.048), hx, hy, R(0.056)); c.fill();
    c.fillStyle = k.skin[0]; c.beginPath(); limb(c, hx, hy, hr * 0.985, hx, hy, 0); c.fill();
    // the hair is a round laid over the head, away from where he looks; seen from behind it is all there is
    const fall = 1 - away * 0.97, ox = -j.hx * 0.5 * fall, oy = (-0.52 - Math.max(0, j.hy) * 0.14 + nod * 0.24) * fall - away * 0.02, r = f === 0 ? 1.0 : 1.05;
    c.fillStyle = dark; c.beginPath(); lens(c, hx, hy, hr, hx + ox * hr, hy + oy * hr, hr * r); c.fill();
    if (f === 1 || f === 2 || (f === 3 && away > 0.3)) { c.save(); c.beginPath(); if (f === 2) c.rect(hx - hr * 2.4, hy - hr * 2.4, hr * 4.8, hr * (2.4 + away * 2 - 0.12)); else c.rect(hx - hr * 3, hy - hr * 3, hr * 6, hr * 6); c.clip(); c.beginPath(); mane(0); c.fill(); c.restore(); }
    if (fine) { // one flat light on it
      c.strokeStyle = light; c.lineWidth = hr * 0.17; c.lineCap = 'round'; c.beginPath(); const y = f === 2 ? hy - hr * 0.45 : f === 1 ? hy - hr * 0.3 : hy; c.arc(hx, y, hr * 0.72, -1.2, -0.5); c.stroke();
      if (f === 4) { c.strokeStyle = PAPER; c.lineWidth = hr * 0.26; c.lineCap = 'butt'; c.beginPath(); const y0 = hy - hr * (0.3 - away * 0.12); c.moveTo(hx - hr * 0.95, y0 - j.hx * hr * 0.14); c.quadraticCurveTo(hx, y0 + hr * (j.hy > 0 ? 0.2 : -0.2) * Math.min(1, Math.abs(j.hy) + 0.3), hx + hr * 0.95, y0 + j.hx * hr * 0.14); c.stroke(); }
    }
  };
  // from far to near. The shirt hangs over the shorts, so the legs come first as long as he is upright and no knee is up in front of him
  const front = (P) => (D[P + 1] > 0.14 && j.z[P + 1] > j.z[P] - 0.1 ? 1 : 0), dl = D[J.LK] * 0.6 + D[J.LA] * 0.4, dr = D[J.RK] * 0.6 + D[J.RA] * 0.4 + 0.001, arms = [D[J.LE] * 0.6 + D[J.LS] * 0.2 + D[J.LH] * 0.2, D[J.RE] * 0.6 + D[J.RS] * 0.2 + D[J.RH] * 0.2];
  const lying = j.up < 0.55, depth = lying ? [dl, dr, arms[0], arms[1], (D[J.CHEST] + D[J.HIPS]) / 2, D[J.HEAD]] : [dl * 0.1 - 1 + front(J.LP) * 2, dr * 0.1 - 1 + front(J.RP) * 2, arms[0] < 0 ? -2 + arms[0] : 3 + arms[0], arms[1] < 0 ? -2 + arms[1] : 3 + arms[1], 0, 0.5 + (D[J.HEAD] < D[J.CHEST] - 0.1 ? -1 : 0)];
  order.sort((a, b) => depth[a] - depth[b]);
  const sil = [(g) => legSil(J.LP, g), (g) => legSil(J.RP, g), (g) => armSil(J.LS, g), (g) => armSil(J.RS, g), trunkSil, headSil];
  const paint = [() => leg(J.LP, tone(dl)), () => leg(J.RP, tone(dr)), () => arm(J.LS, tone(arms[0])), () => arm(J.RS, tone(arms[1])), trunk, head];
  c.fillStyle = INK; c.beginPath(); for (let i = 0; i < 6; i++) sil[i](e); c.fill();
  c.beginPath(); limb(c, X[J.LP], Y[J.LP], W(0.1), X[J.RP], Y[J.RP], W(0.1)); c.fillStyle = k.shorts[1]; c.fill();
  for (let i = 0; i < 6; i++) { const g = order[i]; if (i && fine) { c.fillStyle = INK; c.beginPath(); sil[g](s); c.fill(); } paint[g](); }
}

/** What two rounds have in common, added to the path. */
function lens(c, x0, y0, r0, x1, y1, r1) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  if (d <= Math.abs(r1 - r0) + 1e-6) { limb(c, r0 < r1 ? x0 : x1, r0 < r1 ? y0 : y1, Math.min(r0, r1), x0, y0, 0); return; }
  if (d >= r0 + r1) return;
  const a = Math.atan2(dy, dx), p = Math.acos((d * d + r0 * r0 - r1 * r1) / (2 * d * r0)), q = Math.acos((d * d + r1 * r1 - r0 * r0) / (2 * d * r1));
  c.moveTo(x0 + r0 * Math.cos(a - p), y0 + r0 * Math.sin(a - p));
  c.arc(x0, y0, r0, a - p, a + p);
  c.arc(x1, y1, r1, a + Math.PI - q, a + Math.PI + q);
  c.closePath();
}

/** The light falls from the upper right: a height of one metre of his body throws its shadow this far to the left and down (m of his body). */
export const SHADE = Object.freeze({ x: 0.36, y: 0.15 });
/** Adds his shadow to the path: his own joints laid on the grass. All men's shadows are one shape, so they never darken each other. */
export function shadeMan(c, j) {
  const J = JOINT, u = j.u, px = (i) => j.x[i] - j.z[i] * u * SHADE.x, py = (i) => j.y[i] + j.z[i] * u * (KZ + SHADE.y), R = (v) => v * u;
  const line = (a, ra, b, rb) => limb(c, px(a), py(a), R(ra), px(b), py(b), R(rb));
  for (const P of [J.LP, J.RP]) { line(P, 0.1, P + 1, 0.075); line(P + 1, 0.075, P + 2, 0.06); line(P + 2, 0.055, P === J.LP ? J.LT : J.RT, 0.05); }
  for (const S of [J.LS, J.RS]) { line(S, 0.06, S + 1, 0.05); line(S + 1, 0.05, S + 2, 0.05); }
  line(J.HIPS, 0.15, J.CHEST, 0.17); line(J.HEAD, 0.13, J.HEAD, 0);
}

/* ------------------------------------------------------------------ the ball */

/** How large the ball is drawn (its radius in metres of the pitch), and the least it takes on a small screen (px). */
export const BALL_R = 0.94;
export const BALL_PX = 6.4;
const PHI = (1 + Math.sqrt(5)) / 2, LEN = Math.hypot(1, PHI);
/** The middles of the ball's twelve black patches, and the five corners of each. */
const PATCH = (() => {
  const v = []; for (const s of [-1, 1]) for (const t of [-1, 1]) v.push([0, s / LEN, (t * PHI) / LEN], [s / LEN, (t * PHI) / LEN, 0], [(t * PHI) / LEN, 0, s / LEN]);
  return v.map((m) => {
    const near = v.filter((o) => o !== m && Math.hypot(o[0] - m[0], o[1] - m[1], o[2] - m[2]) < 1.2);
    const a = near[0], x = [a[0] - m[0], a[1] - m[1], a[2] - m[2]], y = [m[1] * x[2] - m[2] * x[1], m[2] * x[0] - m[0] * x[2], m[0] * x[1] - m[1] * x[0]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    return { m, c: near.sort((p, q) => Math.atan2(dot(p, y), dot(p, x)) - Math.atan2(dot(q, y), dot(q, x))).map((o) => { const e = [m[0] * 0.63 + o[0] * 0.37, m[1] * 0.63 + o[1] * 0.37, m[2] * 0.63 + o[2] * 0.37], l = Math.hypot(...e); return e.map((q) => q / l); }) };
  });
})();
/** A ball that has not turned yet. */
export const ballTurn = () => [0.86, -0.5, 0.1, 0.42, 0.82, 0.38, -0.27, -0.29, 0.92];
/** Turns the ball (a 3 x 3 matrix, in place) by `angle` as it rolls along (dx, dy) of the picture. */
export function rollBall(m, dx, dy, angle) {
  const l = Math.hypot(dx, dy);
  if (l < 1e-6 || !angle) return m;
  // over the top, away from the side it came from: the axis lies across its way
  const ax = -dy / l, ay = dx / l, c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  const r = [t * ax * ax + c, t * ax * ay, s * ay, t * ax * ay, t * ay * ay + c, -s * ax, -s * ay, s * ax, c], o = m.slice();
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) m[i * 3 + k] = r[i * 3] * o[k] + r[i * 3 + 1] * o[3 + k] + r[i * 3 + 2] * o[6 + k];
  // (rounding would make it an egg in the end)
  const n = Math.hypot(m[0], m[1], m[2]) || 1; m[0] /= n; m[1] /= n; m[2] /= n;
  const d = m[0] * m[3] + m[1] * m[4] + m[2] * m[5]; m[3] -= d * m[0]; m[4] -= d * m[1]; m[5] -= d * m[2];
  const q = Math.hypot(m[3], m[4], m[5]) || 1; m[3] /= q; m[4] /= q; m[5] /= q;
  m[6] = m[1] * m[5] - m[2] * m[4]; m[7] = m[2] * m[3] - m[0] * m[5]; m[8] = m[0] * m[4] - m[1] * m[3];
  return m;
}
/** Prints the ball, its middle at (x, y), r in metres of the pitch, turned as m says. */
export function drawBall(c, x, y, r, m) {
  c.fillStyle = INK; c.beginPath(); c.arc(x, y, r * 1.02, 0, TAU); c.fill();
  c.fillStyle = ASH; c.beginPath(); c.arc(x, y, r * 0.84, 0, TAU); c.fill();
  c.fillStyle = PAPER; c.beginPath(); lens(c, x, y, r * 0.84, x + r * 0.13, y - r * 0.1, r * 0.84); c.fill();
  c.fillStyle = INK; c.beginPath();
  const R1 = r * 0.84;
  const turned = (v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  for (const p of PATCH) {
    if (turned(p.m)[2] < -0.12) continue;
    p.c.forEach((v, i) => { const q = turned(v), l = q[2] < 0 ? 1 / (Math.hypot(q[0], q[1]) || 1) : 1, X = x + q[0] * l * R1, Y = y + q[1] * l * R1; if (i) c.lineTo(X, Y); else c.moveTo(X, Y); });
    c.closePath();
  }
  c.fill();
}

/* ------------------------------------------------------------------ the older drawing, from straight above */

const GRASS = '#27853f';
const AWAY_KIT = '#ff5a36';

function rgbOf(value) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value ?? '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split('').map((ch) => ch + ch).join('') : m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function lumOf(rgb) {
  const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** The away kit: the team's own colour when it stands out from the grass and from the white home kit, else a strong default. */
export function kitColor(color) {
  const rgb = rgbOf(color);
  if (!rgb) return AWAY_KIT;
  const lum = lumOf(rgb);
  if (lum > 0.8) return AWAY_KIT;                                  // too close to the white kit
  if (contrast(lum, lumOf(rgbOf(GRASS))) < 1.9) return AWAY_KIT;   // lost on the grass
  return `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
/** Dark or light trim for a kit colour. */
export const trimOf = (color) => (lumOf(rgbOf(color) || [0, 0, 0]) > 0.45 ? '#121212' : '#ffffff');

/** A diving keeper's gloves: this far in towards each other and this far ahead of him (in the drawing's units). */
export const GK_REACH_X = 1.15;
export const GK_REACH_Y = 1.25;
/**
 * One player from above: a shadow, then a body that turns the way he runs (drawn facing up): two boots that swing,
 * the shoulders in the kit's colour with a hand at each side, and the head, whose face shows at the front.
 * The goalkeeper wears black with his team's trim and big white gloves held forward.
 */
export function playerSVG(a, kit, trim) {
  const gk = a.key === 'gk';
  const OLD_SKIN = '#e9bd95';
  const hands = gk
    ? `<circle class="hl-p-h1" cx="-2.2" cy="-1.15" r=".85" fill="#fff" stroke="#121212" stroke-width=".2"/><circle class="hl-p-h2" cx="2.2" cy="-1.15" r=".85" fill="#fff" stroke="#121212" stroke-width=".2"/>`
    : `<circle class="hl-p-h1" cx="-2.3" cy="0" r=".6" fill="${OLD_SKIN}" stroke="#121212" stroke-width=".14"/><circle class="hl-p-h2" cx="2.3" cy="0" r=".6" fill="${OLD_SKIN}" stroke="#121212" stroke-width=".14"/>`;
  const torso = gk
    ? `<ellipse class="hl-p-kit" rx="2.3" ry="1.45" fill="#141416" stroke="${kit}" stroke-width=".62"/>`
    : `<ellipse class="hl-p-kit" rx="2.3" ry="1.45" fill="${kit}" stroke="${trim}" stroke-width=".42"/><path d="M-1.15 -1.22V1.22M1.15 -1.22V1.22" stroke="${trim}" stroke-opacity=".25" stroke-width=".38"/>`;
  return `<g class="hl-p hl-${a.team}${gk ? ' hl-gk' : ''}${a.role ? ` is-${a.role}` : ''}" data-key="${esc(a.key)}">
    <ellipse class="hl-p-sh" cx=".55" cy="1" rx="2.6" ry="1.9" fill="#000" opacity=".3"/>
    ${a.role === 'shooter' || a.role === 'passer' ? `<circle class="hl-p-ring" r="3.7" fill="none" stroke="${a.role === 'shooter' ? '#ffd23f' : '#ffffff'}" stroke-opacity=".95" stroke-width=".36" stroke-dasharray="1.5 1.05"/>` : ''}
    <g class="hl-p-body">
      <ellipse class="hl-p-f1" cx="-.85" cy="0" rx=".55" ry=".85" fill="#121212"/><ellipse class="hl-p-f2" cx=".85" cy="0" rx=".55" ry=".85" fill="#121212"/>
      ${gk ? torso + hands : hands + torso}
      <circle cx="0" cy="-.3" r="1.02" fill="${OLD_SKIN}" stroke="#121212" stroke-width=".14"/>
      <path class="hl-p-head" d="M-.98 -.12A.98 .98 0 0 0 .98 -.12A1.5 1.1 0 0 0 -.98 -.12Z" fill="#2a1b12"/>
    </g>
  </g>`;
}
