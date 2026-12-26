// view/figure.js - one footballer: how the joints of a man in an attitude (POSE) lie on the picture, and how he is printed
// there: flat inks, no outline, the far side a tone darker, a hard shadow, his lab's kit, a number that sits on the cloth.
// He wears the head and the skin of his player where the player has them (heads.js), else a drawn head without a face and the one
// skin ink of everybody. It draws one man in one attitude and knows nothing of time or of a match: that is actors.js. At the end, still used by the scenes of the other matches (highlight.js), the older
// drawing of a man from straight above.

import { esc } from '../components.js';
import { HAND, HAND_LEAST, HAND_LEN, HAND_OPENS, askHands, drawHand, handsOf } from './hand-sprites.js';
import { ASH, FIELD as GREEN, GOLD, INK, KEEPER, LAB, PAPER, SKIN, mix } from '../palette.js';
import { aimHead, headChin, headFace, nearSkin, neckSeen, strap, underChin } from './heads.js';
export { mix } from '../palette.js';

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
 *   over roll air  the whole body, as it is, turned head over heels forward and to his right side (rad, about his hips), and lifted off the grass (m):
 *                  a leap, a somersault, a cartwheel (cele.js). 0 for everybody else
 */
export const POSE = Object.freeze(['hz', 'hf', 'hr', 'lean', 'tilt', 'turn', 'hips', 'nod', 'look', 'lf', 'lr', 'lz', 'lh', 'ly', 'rf', 'rr', 'rz', 'rh', 'ry', 'la', 'lo', 'le', 'ra', 'ro', 're', 'over', 'roll', 'air']);
/** The place of each number in the list. */
export const AT = Object.freeze(Object.fromEntries(POSE.map((k, i) => [k, i])));
const STAND = { hz: 0.915, lf: 0.05, lr: -0.11, ly: 0.22, rf: 0.05, rr: 0.11, ry: 0.22, lo: 0.13, le: 0.3, ro: 0.13, re: 0.3, lean: 0.03 };
/** An attitude from what differs from standing. */
export function poseOf(o = {}) { const p = new Float64Array(POSE.length); for (const [k, v] of Object.entries({ ...STAND, ...o })) p[AT[k]] = v; return p; }

/* ------------------------------------------------------------------ the joints on the picture */

/** The joints: hips, chest, neck, head; shoulder elbow hand, left and right; hip knee ankle ball-of-the-foot, left and right. */
export const JOINT = Object.freeze({ HIPS: 0, CHEST: 1, NECK: 2, HEAD: 3, LS: 4, LE: 5, LH: 6, RS: 7, RE: 8, RH: 9, LP: 10, LK: 11, LA: 12, LB: 13, RP: 14, RK: 15, RA: 16, RB: 17, LT: 18, RT: 19, LC: 20, RC: 21 });
const NJ = 22;
/** Room for the joints of one man: x, y on the picture (m of the pitch), d = how near to us, z = height above the grass (m of his body). */
export const joints = () => ({ x: new Float64Array(NJ), y: new Float64Array(NJ), d: new Float64Array(NJ), z: new Float64Array(NJ), u: UNIT, w: 1, sx: 1, sy: 0, tx: 0, ty: -1, fx: 0, fy: 1, face: 1, hx: 0, hy: 1, up: 1, bob: 0, fold: 0, pitch: 0, roll: 0, sway: 0, mien: null, turned: 0, lies: 0, tips: 0, fingers: 0 });

/**
 * How far the trunk opens towards us in a side view (rad): a flat printed man seen edge-on would show neither his pattern nor his
 * number. It fades out towards the views from the front and from behind, smoothly, so that a turning man turns.
 */
export const opened = (a) => { const e = (Math.sin(a) - 0.05) / 0.36; return Math.sign(Math.cos(a)) * 0.8 * Math.exp(-e * e); };

/**
 * The attitude p of a man at (x, y) of the pitch who faces `a` (rad, 0 = to the right, clockwise): fills j. tall and wide = his
 * build (1 = the usual one). hands = [left, right], each null or { x, y (where on the picture the hand shall be), z (its height, m
 * of his body), w 0..1 }. opens = how much of opened() he does (a man on the grass who is looked at by another one hardly turns to him: pov-men.js). (Fourteen men, sixty times a second: the sums are written out, nothing is made anew.)
 */
export function solve(p, x, y, a, j, { tall = 1, wide = 1, hands = null, open: opens = 1 } = {}) {
  const u = UNIT * tall, ca = Math.cos(a), sa = Math.sin(a), J = JOINT;
  J0 = j; u0 = j.u = u; j.w = wide; x0 = x; y0 = y; c0 = ca; s0 = sa; tipped(p);
  // the trunk: T up along the spine, C the way the chest looks, S to its right
  const cp = Math.cos(p[3]), sp = Math.sin(p[3]), cr = Math.cos(p[4]), sr = Math.sin(p[4]), Tf = sp, Tr = cp * sr, Tz = cp * cr;
  const upright = Math.max(0, Math.min(1, (Tz - 0.35) / 0.4)), open = opened(a + p[5] * 0.5) * upright * opens, turn = p[5] + open, ct = Math.cos(turn), st = Math.sin(turn);
  const Cf = cp * ct, Cr = cr * st - sp * sr * ct, Cz = -sp * cr * ct - sr * st, Sf = -cp * st, Sr = cr * ct + sp * sr * st, Sz = sp * cr * st - sr * ct;
  const Hf = p[1], Hr = p[2], Hz = p[0], chf = Hf + Tf * SPINE, chr = Hr + Tr * SPINE, chz = Hz + Tz * SPINE;
  put(J.HIPS, Hf, Hr, Hz); put(J.CHEST, chf, chr, chz); put(J.NECK, chf + Tf * 0.05, chr + Tr * 0.05, chz + Tz * 0.05);
  // the head stays more upright than the trunk; nod and look move it on the neck
  const hf = Tf * 0.55 + Math.sin(p[7]) * 0.5, hr = Tr * 0.6, hz = Tz * 0.55 + 0.45 * Math.max(0.25, Tz), hl = 0.265 / (Math.hypot(hf, hr, hz) || 1);
  put(J.HEAD, chf + hf * hl, chr + hr * hl, chz + hz * hl + (j.bob || 0)); const up = turn0 ? about(Tf, Tr, Tz)[2] : Tz;
  // (the chest is opened towards us, his eyes are not: they go where he looks, but no neck turns further than this from the chest we see)
  const look = a + turn + Math.max(-1.45, Math.min(1.45, p[8] + p[5] * 0.4 - turn));
  j.chest = a + turn; j.eyes = a + p[8] + p[5] * 0.4; j.hx = Math.cos(look); j.hy = Math.sin(look); j.up = up; j.nod = p[7]; j.fold = Math.min(1, 0.25 + 0.8 * Math.abs(p[3]) + 1.2 * Math.abs(p[4]) + 0.9 * Math.abs(p[5] - p[6]));
  // (his own three ways in space, for whoever puts him on another picture: to his right, up the spine, out of his chest; each across the picture, towards us, up)
  if (j.ways) { const q = j.ways; q[0] = ca * Sf - sa * Sr; q[1] = sa * Sf + ca * Sr; q[2] = Sz; q[3] = ca * Tf - sa * Tr; q[4] = sa * Tf + ca * Tr; q[5] = Tz; q[6] = ca * Cf - sa * Cr; q[7] = sa * Cf + ca * Cr; q[8] = Cz; }
  // what lies on the cloth: S and T as they fall on the picture, and which side of the trunk we see
  if (turn0) { flat3(about(Sf, Sr, Sz), 's'); flat3(about(Tf, Tr, Tz), 't'); flat3(about(Cf, Cr, Cz), 'f'); const v = about(Cf, Cr, Cz); j.face = (sa * v[0] + ca * v[1]) * 0.87 + v[2] * 0.5 >= 0 ? 1 : -1; upside(j, hf * hl, hr * hl, hz * hl, look - a); } else {
    j.sx = ca * Sf - sa * Sr; j.sy = KY * (sa * Sf + ca * Sr) - KZ * Sz; j.tx = ca * Tf - sa * Tr; j.ty = KY * (sa * Tf + ca * Tr) - KZ * Tz;
    const out = sa * Cf + ca * Cr; j.fx = ca * Cf - sa * Cr; j.fy = KY * out - KZ * Cz;
    j.face = out * 0.87 + Cz * 0.5 >= 0 ? 1 : -1; j.turned = 0;   // (we look down on him at thirty degrees)
  }
  // the arms hang in the frame of the chest
  for (let s = -1; s < 2; s += 2) {
    const k = s < 0 ? J.LS : J.RS, o = s < 0 ? 19 : 22, al = p[o], be = p[o + 1], el = p[o + 2], sw = SHOULDER_W * wide * s;
    const bf = chf + Sf * sw - Tf * 0.02, br = chr + Sr * sw - Tr * 0.02, bz = chz + Sz * sw - Tz * 0.02;
    const cb = Math.cos(be), A = Math.sin(al) * cb, B = s * Math.sin(be), D = -Math.cos(al) * cb, df = Cf * A + Sf * B + Tf * D, dr = Cr * A + Sr * B + Tr * D, dz = Cz * A + Sz * B + Tz * D;
    // the elbow bends the way the arm swings, and a little inwards
    const ba = Math.cos(al), bs = -s * 0.32, bt = Math.sin(al), ce = Math.cos(el), se = Math.sin(el) / Math.hypot(ba, bs, bt);
    let ef = bf + df * UPPER, er = br + dr * UPPER, ez = bz + dz * UPPER, gf = ef + (df * ce + (Cf * ba + Sf * bs + Tf * bt) * se) * FORE, gr = er + (dr * ce + (Cr * ba + Sr * bs + Tr * bt) * se) * FORE, gz = ez + (dz * ce + (Cz * ba + Sz * bs + Tz * bt) * se) * FORE;
    const want = hands && hands[s < 0 ? 0 : 1];
    if (want && want.w > 0 && !turn0) {
      // the hand goes to a place of the picture: the depth follows from the height it is given
      const X = (want.x - x) / u, Y = ((want.y - y) / u + KZ * want.z) / KY, e1 = gf + (ca * X + sa * Y - gf) * want.w - bf, e2 = gr + (ca * Y - sa * X - gr) * want.w - br, e3 = gz + (want.z - gz) * want.w - bz;
      const l = Math.hypot(e1, e2, e3) || 1e-6, L = Math.min(l, (UPPER + FORE) * 1.1) / l;
      gf = bf + e1 * L; gr = br + e2 * L; gz = bz + e3 * L;
      bend(bf, br, bz, gf, gr, gz, UPPER, FORE, Sf * s * 0.7 - Cf * 0.4 - Tf, Sr * s * 0.7 - Cr * 0.4 - Tr, Sz * s * 0.7 - Cz * 0.4 - Tz); ef = b1; er = b2; ez = b3;
    }
    put(k, bf, br, bz); put(k + 1, ef, er, ez); put(k + 2, gf, gr, gz);
  }
  // the legs: from the hips to where the feet are
  const hy = p[6] + open * 0.35, chy = Math.cos(hy), roll = p[4] * 0.75, Pf = -Math.sin(hy), Pr = chy * Math.cos(roll), Pz = -chy * Math.sin(roll);
  for (let s = -1; s < 2; s += 2) {
    const k = s < 0 ? J.LP : J.RP, o = s < 0 ? 9 : 14, yaw = s * p[o + 4], cy = Math.cos(yaw), sy = Math.sin(yaw), ch = Math.cos(p[o + 3]), sh = Math.sin(p[o + 3]), hw = s * HIP_W * wide;
    const pf = Hf + Pf * hw, pr = Hr + Pr * hw, pz = Hz + Pz * hw;
    let bf = p[o], br = p[o + 1], bz = p[o + 2] + 0.03;
    const back = -FOOT_BACK * ch + FOOT_UP * sh;
    let af = bf + back * cy, ar = br + back * sy, az = bz + FOOT_BACK * sh + FOOT_UP * ch - 0.03;
    const e1 = af - pf, e2 = ar - pr, e3 = az - pz, l = Math.hypot(e1, e2, e3) || 1e-6;
    if (l > LEG * 1.04) { const g = (LEG * 1.04) / l, nf = pf + e1 * g, nr = pr + e2 * g, nz = pz + e3 * g; bf += nf - af; br += nr - ar; bz += nz - az; af = nf; ar = nr; az = nz; }
    bend(pf, pr, pz, af, ar, az, THIGH, SHIN, 1, s * 0.12 + sy * 0.5, 0.25);
    put(k, pf, pr, pz); put(k + 1, b1, b2, b3); put(k + 2, af, ar, az); put(k + 3, bf, br, bz);
    const toe = 0.085, heel = -0.15;
    put(s < 0 ? J.LT : J.RT, bf + toe * cy * ch, br + toe * sy * ch, Math.max(0.03, bz - toe * sh * 0.4));
    put(s < 0 ? J.LC : J.RC, bf + heel * cy * ch, br + heel * sy * ch, bz - heel * sh);
  }
  return j;
}
// the man who is being solved
let J0 = null, u0 = 1, x0 = 0, y0 = 0, c0 = 1, s0 = 0, b1 = 0, b2 = 0, b3 = 0;
// ... and how his whole body is turned over and lifted: about his hips (hf0 hr0 hz0)
let turn0 = false, air0 = 0, hf0 = 0, hr0 = 0, hz0 = 0, co = 1, so = 0, cq = 1, sq = 0;
const OVER = 25, ROLL = 26, AIR = 27, V3 = new Float64Array(3);
function tipped(p) {
  air0 = p[AIR] || 0; turn0 = !!(p[OVER] || p[ROLL]); if (!turn0) return;
  hf0 = p[1]; hr0 = p[2]; hz0 = p[0]; co = Math.cos(p[OVER]); so = Math.sin(p[OVER]); cq = Math.cos(p[ROLL]); sq = Math.sin(p[ROLL]);
}
/** A direction f, r, z of his upright body as it is turned: forward over his head first, then to his right side. */
function about(f, r, z) { const z1 = z * co - f * so; V3[0] = f * co + z * so; V3[1] = r * cq + z1 * sq; V3[2] = z1 * cq - r * sq; return V3; }
/** A direction of his body on the picture: into j.sx sy, tx ty or fx fy. */
function flat3(v, k) { J0[`${k}x`] = c0 * v[0] - s0 * v[1]; J0[`${k}y`] = KY * (s0 * v[0] + c0 * v[1]) - KZ * v[2]; }
/**
 * The head of a body that is turned over: j.lies = the angle at which it is laid on the picture (0 upright, clockwise), hx hy = where he looks, seen from a head that is
 * upright again, j.tips = chin up (rad), j.turned = how much of this counts (0 .. 1: a body that only leans is drawn as ever). (n1 n2 n3) = from his chest to his head.
 */
function upside(j, n1, n2, n3, look) {
  const l = Math.hypot(n1, n2, n3) || 1, n = about(n1 / l, n2 / l, n3 / l), Ux = c0 * n[0] - s0 * n[1], Uy = s0 * n[0] + c0 * n[1], Uz = n[2], ahead = about(Math.cos(look), Math.sin(look), 0), Fx = c0 * ahead[0] - s0 * ahead[1], Fy = s0 * ahead[0] + c0 * ahead[1], Fz = ahead[2];
  const E = Math.hypot(KY, KZ), ey = KY / E, ez = KZ / E, high = Uz * ez - Uy * ey, near = Uy * ez + Uz * ey, flat = Math.hypot(Ux, high);
  // (his head points straight at us or away from us: then it keeps the angle it had)
  const a = flat > 0.12 ? Math.atan2(Ux, high) : j.lies, s = Math.sin(a), c1 = Math.cos(a), fh = Fz * ez - Fy * ey, fn = Fy * ez + Fz * ey, hx = Fx * c1 - fh * s, hy = fn * Math.max(flat, 0.12) - (Fx * s + fh * c1) * near, h = Math.hypot(hx, hy) || 1;
  const w = Math.min(1, Math.acos(Math.max(-1, Math.min(1, co * cq))) / 0.6), x = j.hx + (hx / h - j.hx) * w, y = j.hy + (hy / h - j.hy) * w, g = Math.hypot(x, y) || 1;
  j.lies = a; j.turned = w; j.hx = x / g; j.hy = y / g; j.tips = -Math.asin(Math.max(-1, Math.min(1, near))) + Math.asin(ey) * Math.max(0, Uz);
}
/** The whole man, as he was solved, dz higher (m of his body; less than 0: lower). */
export function lifted(j, dz) { for (let i = 0; i < NJ; i++) { j.z[i] += dz; j.y[i] -= KZ * j.u * dz; } return j; }
/** What of him is lowest, as it is drawn: how high it is over the grass (m of his body). */
export function lowest(j) { let z = 9; for (let i = 0; i < NJ; i++) { const thick = THICK[i]; if (thick !== undefined) z = Math.min(z, j.z[i] - thick); } return z; }
const THICK = { [JOINT.HIPS]: 0.1, [JOINT.CHEST]: 0.1, [JOINT.HEAD]: 0.14, [JOINT.LE]: 0.04, [JOINT.RE]: 0.04, [JOINT.LH]: 0.04, [JOINT.RH]: 0.04, [JOINT.LK]: 0.06, [JOINT.RK]: 0.06, [JOINT.LA]: 0.05, [JOINT.RA]: 0.05, [JOINT.LB]: 0.03, [JOINT.RB]: 0.03, [JOINT.LT]: 0.03, [JOINT.RT]: 0.03 };
/** Joint i at f, r, z of his body, on the picture. */
function put(i, f, r, z) {
  if (turn0) { const v = about(f - hf0, r - hr0, z - hz0), q = s0 * (f = hf0 + v[0]) + c0 * (r = hr0 + v[1]); J0.x[i] = x0 + u0 * (c0 * f - s0 * r); J0.y[i] = y0 + u0 * (KY * q - KZ * (hz0 + v[2] + air0)); J0.d[i] = q * 0.87 + v[2] * 0.5; J0.z[i] = hz0 + v[2] + air0; return; }
  z += air0; const d = s0 * f + c0 * r; J0.x[i] = x0 + u0 * (c0 * f - s0 * r); J0.y[i] = y0 + u0 * (KY * d - KZ * z); J0.d[i] = d; J0.z[i] = z; }
/** Where a joint between two bones l1 and l2 long lies, from a to b, bent towards the pole p: in b1, b2, b3. */
function bend(af, ar, az, bf, br, bz, l1, l2, pf, pr, pz) {
  const ef = bf - af, er = br - ar, ez = bz - az, d = Math.max(1e-6, Math.hypot(ef, er, ez)), nf = ef / d, nr = er / d, nz = ez / d;
  const k = Math.max(1, d / (l1 + l2)), L1 = l1 * k, L2 = l2 * k, m = Math.max(-L1, Math.min(L1, (L1 * L1 - L2 * L2 + d * d) / (2 * d))), h = Math.sqrt(Math.max(0, L1 * L1 - m * m));
  const t = pf * nf + pr * nr + pz * nz, qf = pf - nf * t, qr = pr - nr * t, qz = pz - nz * t, l = h / (Math.hypot(qf, qr, qz) || 1e-6);
  b1 = af + nf * m + qf * l; b2 = ar + nr * m + qr * l; b3 = az + nz * m + qz * l;
}

/* ------------------------------------------------------------------ kits */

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
const dim = (c) => Array.from({ length: TONES + 1 }, (_, i) => mix(c, INK, (0.2 * i) / TONES));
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

const TAU = Math.PI * 2;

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
/** The number n as a path, its middle at (0, 0), 1 high; drawn with a stroke DIGIT_W wide. */
const DIGIT_W = 1.45 / 7;
function digits(c, n) {
  const text = String(n), k = 1 / 7, w = 4.35, x0 = (-(text.length * w - 0.35) / 2) * k, y0 = -3.5 * k;
  for (let i = 0; i < text.length; i++) {
    const X = (v) => x0 + (i * w + v) * k, Y = (v) => y0 + v * k;
    for (const l of DIGIT[Number(text[i])] || []) {
      if (l[4] !== 'm') { c.moveTo(X(l[0]), Y(l[1])); c.lineTo(X(l[2]), Y(l[3])); }   // (8 begins at its waist)
      for (let q = 4; q < l.length;) {
        const w0 = l[q];
        if (w0 === 'q') { c.quadraticCurveTo(X(l[q + 1]), Y(l[q + 2]), X(l[q + 3]), Y(l[q + 4])); q += 5; } else { if (w0 === 'm') c.moveTo(X(l[q + 1]), Y(l[q + 2])); else c.lineTo(X(l[q + 1]), Y(l[q + 2])); q += 3; }
      }
    }
  }
  return c;
}
const written = new Map();
/** The path of a number, made once. */
function numeral(n) { let p = written.get(n); if (!p) { p = digits(new Path2D(), n); written.set(n, p); } return p; }

/* ------------------------------------------------------------------ the man, printed */

// A limb is a thick line: a browser draws one in a fifth of the time it needs for the same limb as a filled outline, and fourteen
// men of some fifty lines each, sixty times a second, have to fit beside everything else on a phone. All widths in metres of his
// body; w = his build. His parts come from far to near, each with a thin seam of its own.

/**
 * No black round him, neither round the head nor the body (the user's "이제 머리나 몸에 이렇게 테두리 없게", 2026-12-25). What parts an arm from the shirt behind it is a thin seam in
 * the arm's own colour, only darker: a fold of the cloth, not a line.
 */
const SEAM = 0.014;
const LIMB = 0.15, CALF = 0.146, ANKLE = 0.12, BOOT = 0.1, SHORTS = 0.224, SEAT = 0.206, ARM = 0.098, SLEEVE = 0.163, GLOVE = 0.17, NECK = 0.108, HEAD = 0.146;
/** The shorts end here on the thigh, the socks begin here on the shin, the sleeve ends here on the upper arm. */
const HEM = 0.66, TOP = 0.2, CUFF = 0.86;
/** The trunk in cuts from the hem to the collar: how far up the spine, half its breadth, half its depth. */
const CUT = [[-0.17, 0.158, 0.118], [0.16, 0.15, 0.108], [0.62, 0.192, 0.124], [0.9, 0.192, 0.105], [1.07, 0.088, 0.075]], NC = CUT.length;
/** A place on the cloth: t up the spine, v from his left (-1) to his right (1) -> [t, along his breadth, towards us]. */
const cloth = (t, v) => { let i = 1; while (i < NC - 1 && CUT[i][0] < t) i++; const a = CUT[i - 1], b = CUT[i], q = Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))); return [t, v * (a[1] + (b[1] - a[1]) * q), Math.sqrt(Math.max(0, 1 - v * v)) * (a[2] + (b[2] - a[2]) * q)]; };
const stitch = (list) => list.map(([t, v]) => cloth(t, v));
/** What is printed on the shirts: areas of the cloth. */
const PRINT = {
  stripes: [-0.56, 0.56].map((v) => stitch([[-0.17, v - 0.165], [0.4, v - 0.165], [0.98, v - 0.165], [0.98, v + 0.165], [0.4, v + 0.165], [-0.17, v + 0.165]])),
  hoops: [0.01, 0.35, 0.69].map((a) => stitch([[a, -1], [a, -0.6], [a, 0], [a, 0.6], [a, 1], [a + 0.145, 1], [a + 0.145, 0.6], [a + 0.145, 0], [a + 0.145, -0.6], [a + 0.145, -1]])),
  sash: [stitch([[1.02, -0.88], [1.02, -0.32], [0.4, 0.46], [-0.02, 1], [-0.17, 0.96], [-0.17, 0.52], [0.3, -0.04], [0.86, -0.96]])],
  halves: [stitch([[-0.17, 0], [-0.17, 0.6], [-0.17, 1], [0.16, 1], [0.62, 1], [0.9, 1], [1.05, 1], [1.05, 0]])],
  yoke: [stitch([[0.76, -1], [0.7, -0.5], [0.68, 0], [0.7, 0.5], [0.76, 1], [0.9, 1], [1.05, 1], [1.05, -1], [0.9, -1]])],
};
const HEMLINE = stitch([[-0.15, -0.98], [-0.15, -0.6], [-0.15, 0], [-0.15, 0.6], [-0.15, 0.98]]), CHEST = cloth(0.52, 0);

// the brush, the man that is being printed, and how he lies (one man at a time)
let c = null, X = null, Y = null, D = null, j = null, k = null, skin = null, dots = 1, u = 1, w = 1, gx = 0, gy = 0, gl = 1, nx = 0, ny = 0;
const half = new Float64Array(NC);
const pen = (ink, width) => { c.strokeStyle = ink; c.lineWidth = width; c.beginPath(); };
const line = (a, b, d) => { c.moveTo(X[a], Y[a]); c.lineTo(X[b], Y[b]); c.lineTo(X[d], Y[d]); };
/** From t0 to t1 of the way from joint a to joint b, and e beyond. */
const piece = (a, b, t0, t1, e) => { const dx = X[b] - X[a], dy = Y[b] - Y[a], l = e ? e / (Math.hypot(dx, dy) || 1) : 0; c.moveTo(X[a] + dx * t0, Y[a] + dy * t0); c.lineTo(X[a] + dx * (t1 + l), Y[a] + dy * (t1 + l)); };
const dot = (x, y) => { c.moveTo(x, y); c.lineTo(x + 1e-3, y); };
const boot = (P) => { const T = P === JOINT.LP ? JOINT.LT : JOINT.RT, H = T + 2; c.moveTo(X[H], Y[H] - 0.012 * u); c.lineTo(X[T], Y[T] - 0.006 * u); };
const tone = (d) => Math.max(0, Math.min(TONES, Math.round((-d - 0.03) * 30)));

/* ---- light and shade: thin veils of light and dark over the flat inks. OFF in the game (the user's "그 게임 고개랑 명암 그림자세트 아니야 명암 그림자는 얼굴 용", 2026-12-24): his men and
   their shadows on the grass are the flat ones; lit.on = true shows the others */

/** Where the light comes from on the picture: the upper right, as the shadows on the grass say (SHADE). heads.js has the same. */
const LX = 0.695, LY = -0.719;
export const lit = { on: false };
/** From so many pixels a metre of his body on he has a shaded side; from the second number on it runs softly round every limb, and his cloth has folds. */
const FORM = 24, ROUND = 100;
let form = 0;
const dark = (a) => `rgba(5,14,24,${a.toFixed(3)})`, pale = (a) => `rgba(255,255,255,${a.toFixed(3)})`;
/** Shade on the limb from joint a to joint b, `wide` m wide, from t0 to t1 of its way: on the side away from the light, the less the more it points at it. cap: it has round ends. */
function veil(a, b, t0, t1, wide, cap = false) {
  const dx = X[b] - X[a], dy = Y[b] - Y[a], l = Math.hypot(dx, dy); if (l < wide * 0.2) return;
  let ox = dy / l, oy = -dx / l, m = ox * LX + oy * LY; if (m > 0) { ox = -ox; oy = -oy; } else m = -m; m = 0.35 + 0.65 * m;
  const x = X[a], y = Y[a], h = wide / 2;
  if (cap) t1 = Math.max(t0 + 0.02, t1 - h / l);
  if (form > 1) {
    const g = c.createLinearGradient(x - ox * h, y - oy * h, x + ox * h, y + oy * h); g.addColorStop(0, pale(0.2 * m)); g.addColorStop(0.32, pale(0)); g.addColorStop(0.5, dark(0)); g.addColorStop(0.82, dark(0.24 * m)); g.addColorStop(1, dark(0.36 * m));
    if (cap) c.lineCap = 'round'; pen(g, wide); piece(a, b, t0, t1, 0); c.stroke(); c.lineCap = 'butt'; return;
  }
  const o = wide * 0.31; pen(dark(0.24 * m), wide * 0.38); c.moveTo(x + dx * t0 + ox * o, y + dy * t0 + oy * o); c.lineTo(x + dx * t1 + ox * o, y + dy * t1 + oy * o); c.stroke();
}
/** The shade a hem throws on what comes out from under it. */
const under = (a, b, t0, t1, wide) => { pen(dark(0.22), wide); piece(a, b, t0, t1, 0); c.stroke(); if (form > 1) { pen(dark(0.12), wide); piece(a, b, t1, t1 * 2 - t0, 0); c.stroke(); } };
/** Folds of the shirt: lines on the cloth, from the side where he bends towards the middle. */
const FOLD = [[[0.02, -0.86], [0.16, -0.42], [0.2, 0.02]], [[0.12, 0.9], [0.26, 0.5], [0.3, 0.12]], [[0.4, -0.92], [0.42, -0.6], [0.36, -0.3]], [[0.66, 0.86], [0.56, 0.6], [0.42, 0.44]]].map(stitch);
function folds(n) {
  const at = (q) => { const b = q[1] * w * u, z = q[2] * w * u * j.face; return [X[0] + gx * q[0] + j.sx * b + j.fx * z, Y[0] + gy * q[0] + j.sy * b + j.fy * z]; };
  for (let k = 0; k < (n > 1 ? 3 : 1); k++) {
    const o = k === 2 ? 0.018 * u : 0; pen(k === 2 ? pale(0.2 * j.fold) : dark((n > 1 ? 0.13 : 0.2) * j.fold), (k ? 0.016 : 0.04) * u);
    for (const f of FOLD) { const p = at(f[0]), q = at(f[1]), z = at(f[2]); c.moveTo(p[0] + o, p[1] - o); c.quadraticCurveTo(q[0] + o, q[1] - o, z[0] + o, z[1] - o); }
    c.stroke();
  }
}
/** The trunk is round, and his head throws its shadow on it. */
function chest() {
  const s = nx * LX + ny * LY > 0 ? 1 : -1, m = 0.4 + 0.6 * Math.abs(nx * LX + ny * LY), h = Math.max(half[2], half[1]) * 1.02, x = X[0] + gx * 0.45, y = Y[0] + gy * 0.45, ax = nx * s * h + (gx / gl) * h * 0.4, ay = ny * s * h + (gy / gl) * h * 0.4;
  const g = c.createLinearGradient(x + ax, y + ay, x - ax, y - ay); g.addColorStop(0, pale(0.2 * m)); g.addColorStop(0.3, pale(0)); g.addColorStop(0.46, dark(0)); g.addColorStop(0.78, dark(0.24 * m)); g.addColorStop(1, dark(0.42 * m));
  c.fillStyle = g; c.beginPath(); barrel(); c.fill();
  if (j.up > 0.35) {
    const a = X[0] + gx * 0.96 - 0.045 * u, b = Y[0] + gy * 0.96 + 0.05 * u, R = 0.15 * u * w;
    if (form > 1) { const f = c.createRadialGradient(a, b, R * 0.3, a, b, R); f.addColorStop(0, dark(0.34)); f.addColorStop(0.6, dark(0.24)); f.addColorStop(1, dark(0)); c.fillStyle = f; } else c.fillStyle = dark(0.2);
    c.beginPath(); c.ellipse(a, b, form > 1 ? R : R * 0.86, R * (form > 1 ? 0.92 : 0.7), 0.25, 0, TAU); c.fill();
  }
}
/** The shadow of an arm that hangs before the trunk. (Cut out along his edge: only close by, it costs more than the whole arm.) */
function across(S) { c.save(); c.beginPath(); barrel(); c.clip(); for (const [a, b] of [[1.6, 0.12], [1, 0.16]]) { pen(dark(b), ARM * a * u * w); const o = 0.045 * u; c.moveTo(X[S] - o, Y[S] + o); c.lineTo(X[S + 1] - o, Y[S + 1] + o); c.lineTo(X[S + 2] - o, Y[S + 2] + o); c.stroke(); } c.restore(); }

/** A limb this many pixels wide shows the grain of his skin; from the second number on it has a lit edge, from the third a shaded one. */
const NEAR = 15, LIT = 9, SHADED = 4;
/** What is bare of a limb: from joint a over a + 1 to the part `to` of the way from there to a + 2, `wide` m wide, tone t. */
function flesh(a, to, wide, t) {
  const x0 = X[a], y0 = Y[a], x1 = X[a + 1], y1 = Y[a + 1], x2 = x1 + (X[a + 2] - x1) * to, y2 = y1 + (Y[a + 2] - y1) * to, size = wide * dots;
  const way = (ink, broad, off) => { pen(ink, broad); c.moveTo(x0 + off, y0 - off); c.lineTo(x1 + off, y1 - off); c.lineTo(x2 + off, y2 - off); c.stroke(); };
  if (!skin) { way(k.skin[t], wide, 0); return; }
  if (size >= NEAR) { nearSkin(skin); if (skin.strips) { strap(c, skin, x0, y0, x1, y1, wide, t * 0.05); strap(c, skin, x1, y1, x2, y2, wide, t * 0.05); return; } }
  if (size < SHADED) { way(skin.base[t], wide, 0); return; }
  way(skin.shade[t], wide, 0); way(skin.base[t], wide * 0.76, wide * 0.085); if (size >= LIT) way(skin.light[t], wide * 0.26, wide * 0.2);
}

/** A colour of his a little darker: for the seams. */
const deep = (ink) => ink[TONES - 1];

function leg(P, t, look, seam, fine) {
  if (seam) {
    pen(deep(k.socks), CALF * u * w + 2 * seam); piece(P + 1, P + 2, TOP, 0.62, 0); c.stroke();
    c.lineCap = 'butt'; pen(deep(k.shorts), SHORTS * u * w + 2 * seam); piece(P, P + 1, 0, HEM, seam); c.stroke(); c.lineCap = 'round';
  }
  flesh(P, TOP, LIMB * u * w, t);
  c.lineCap = 'butt'; if (form) under(P, P + 1, HEM, HEM + 0.12, LIMB * u * w);
  pen(k.socks[t], ANKLE * u * w); piece(P + 1, P + 2, 0.5, 1, 0); c.stroke(); pen(k.socks[t], CALF * u * w); piece(P + 1, P + 2, TOP, 0.62, 0); c.stroke();
  if (fine) { pen(k.band[t], CALF * u * w); piece(P + 1, P + 2, 0.27, 0.39, 0); c.stroke(); }
  pen(k.shorts[t], SHORTS * u * w); piece(P, P + 1, 0, HEM, 0); c.stroke();
  if (fine) { pen(k.line[t], SHORTS * u * w); piece(P, P + 1, 0.575, HEM, 0); c.stroke(); }
  if (form) { veil(P, P + 1, 0, HEM, SHORTS * u * w); veil(P + 1, P + 2, TOP, 0.94, CALF * u * w * 0.94); }
  c.lineCap = 'round';
  pen(k.boots[look.boots][t], BOOT * u); boot(P); c.stroke();
}

/** The shade on the sleeve begins softly below the shoulder: no round end of it on the shirt. */
const SOFTLY = [[0.14, 0.25, 0.25], [0.25, 0.36, 0.5], [0.36, 0.47, 0.75], [0.47, CUFF, 1]];
/**
 * The dark edge of the sleeve: along the arm only, and out of nothing, thinner and thinner towards the shoulder. Round the shoulder the sleeve and the shirt are one piece of cloth (the
 * user's "이상한 이 원형 모양 이거 삭제해", 2026-12-25).
 */
function edgeOf(S, seam) {
  const dx = X[S + 1] - X[S], dy = Y[S + 1] - Y[S], l = Math.hypot(dx, dy) || 1, h = (SLEEVE * u * w) / 2, ox = -dy / l, oy = dx / l, x0 = X[S] + dx * 0.16, y0 = Y[S] + dy * 0.16, x1 = X[S] + dx * CUFF, y1 = Y[S] + dy * CUFF, H = h + seam;
  c.fillStyle = deep(k.shirt); c.beginPath(); c.moveTo(x0 + ox * h, y0 + oy * h); c.lineTo(x1 + ox * H, y1 + oy * H); c.lineTo(x1 - ox * H, y1 - oy * H); c.lineTo(x0 - ox * h, y0 - oy * h); c.closePath(); c.fill();
}
/** Device pixels a unit of the drawing, for the man that is drawn now (drawMan): a hand is only drawn where it can be seen. */
let handPx = 1;
function arm(S, t, look, seam, fine) {
  if (seam) { const own = look.sleeves ? k.shirt : skin ? skin.base : k.skin; pen(deep(own), ARM * u * w + 2 * seam); line(S, S + 1, S + 2); c.stroke(); edgeOf(S, seam); if (k.gloves) { pen(deep(k.gloves), GLOVE * u + 2 * seam); dot(X[S + 2], Y[S + 2]); c.stroke(); } }
  if (look.sleeves) { pen(k.shirt[t], ARM * u * w); line(S, S + 1, S + 2); c.stroke(); } else flesh(S, 1, ARM * u * w, t);
  if (k.gloves || look.sleeves) { pen(k.gloves ? k.gloves[t] : (skin ? skin.base : k.skin)[t], (k.gloves ? GLOVE : ARM) * u); dot(X[S + 2], Y[S + 2]); c.stroke(); }
  // (a hand of its own on every bare arm that is seen large enough: open, a fist, or so many fingers - view/hand-sprites.js)
  const palm = !k.gloves && HAND_LEN * u * handPx >= HAND_LEAST ? handsOf((skin ? skin.base : k.skin)[t]) : null;
  if (palm) { const a = Math.atan2(Y[S + 2] - Y[S + 1], X[S + 2] - X[S + 1]), up = j.fingers && Y[S + 2] <= Math.min(Y[JOINT.LH], Y[JOINT.RH]); const hx = X[S + 2] + Math.cos(a) * 0.03 * u, hy = Y[S + 2] + Math.sin(a) * 0.03 * u, flip = S === JOINT.LS;
    // (an arm that hangs or swings ends in a loosely closed hand; the palm opens only as the hand rises above the shoulder, little by little with the way up, never at once:
    // the owner's "손바닥 갑자기 안펴지게 하고 방향도 훨씬 자연스럽게", 2026-12-25)
    const rise = ((Y[S] - Y[S + 2]) / u - HAND_OPENS.from) / (HAND_OPENS.to - HAND_OPENS.from), open = up || j.fist ? 0 : rise <= 0 ? 0 : rise >= 1 ? 1 : rise * rise * (3 - 2 * rise);
    if (up) drawHand(c, palm, hx, hy, a, HAND_LEN * u, j.fingers >= 3 ? HAND.three : j.fingers === 2 ? HAND.two : HAND.one, flip);
    else { const was = c.globalAlpha; if (open < 1) { c.globalAlpha = was * (1 - open * open); drawHand(c, palm, hx, hy, a, HAND_LEN * u, HAND.fist, flip); } if (open > 0) { c.globalAlpha = was * open; drawHand(c, palm, hx, hy, a, HAND_LEN * u, HAND.open, flip); } c.globalAlpha = was; } }
  // (who shows a number with his hand: so many fingers, spread, on the arm that is the higher one)
  if (!palm && j.fingers && Y[S + 2] <= Math.min(Y[JOINT.LH], Y[JOINT.RH])) { const dx = X[S + 2] - X[S + 1], dy = Y[S + 2] - Y[S + 1], a = Math.atan2(dy, dx); pen((skin ? skin.base : k.skin)[t], 0.036 * u); for (let n = 0; n < j.fingers; n++) { const b = a + (n - (j.fingers - 1) / 2) * 0.42; c.moveTo(X[S + 2] + Math.cos(b) * 0.02 * u, Y[S + 2] + Math.sin(b) * 0.02 * u); c.lineTo(X[S + 2] + Math.cos(b) * 0.155 * u, Y[S + 2] + Math.sin(b) * 0.155 * u); } c.stroke(); }
  pen(k.shirt[t], SLEEVE * u * w); piece(S, S + 1, 0, 0.42, 0); c.stroke();
  c.lineCap = 'butt'; if (form && !look.sleeves) under(S, S + 1, CUFF, CUFF + 0.14, ARM * u * w); pen(k.shirt[t], SLEEVE * u * w); piece(S, S + 1, 0.2, CUFF, 0); c.stroke();
  if (fine) { pen(k.trim[t], SLEEVE * u * w); piece(S, S + 1, 0.7, CUFF, 0); c.stroke(); }
  if (form) { const all = c.globalAlpha; for (const [t0, t1, a] of SOFTLY) { c.globalAlpha = all * a; veil(S, S + 1, t0, t1, SLEEVE * u * w); } c.globalAlpha = all; if (look.sleeves) veil(S + 1, S + 2, 0, 1, ARM * u * w); }
  c.lineCap = 'round';
}

/** The trunk is a flat barrel: its edge on the picture follows from its breadth (along S) and its depth (along the chest). */
function barrel() {
  const x = X[0], y = Y[0]; let px = 0, py = 0;
  for (let q = 0; q < 2 * NC; q++) {
    const i = q < NC ? q : 2 * NC - 1 - q, s = q < NC ? half[i] : -half[i], t = CUT[i][0], ax = x + gx * t + nx * s, ay = y + gy * t + ny * s;
    // (through the middles between the points, so that he has no corners)
    if (!q) c.moveTo(ax, ay); else if (q === NC) { c.lineTo(px, py); c.lineTo(ax, ay); } else c.quadraticCurveTo(px, py, (px + ax) / 2, (py + ay) / 2);
    px = ax; py = ay;
  }
  c.lineTo(px, py); c.closePath();
  round(0); round(2);
}
/** A cut through the barrel, as it lies on the picture: the hem from below, the shoulders of a man who bends down. */
function round(i) {
  const a = CUT[i][1] * w * u, b = CUT[i][2] * w * u, ax = j.sx * a, ay = j.sy * a, bx = j.fx * b, by = j.fy * b, E = (ax + by) / 2, F = (ax - by) / 2, G = (ay + bx) / 2, H = (ay - bx) / 2, Q = Math.hypot(E, H), R = Math.hypot(F, G), rot = (Math.atan2(H, E) + Math.atan2(G, F)) / 2, x = X[0] + gx * CUT[i][0], y = Y[0] + gy * CUT[i][0];
  c.moveTo(x + (Q + R) * Math.cos(rot), y + (Q + R) * Math.sin(rot)); c.ellipse(x, y, Q + R, Math.abs(Q - R), rot, 0, TAU);
}
const sewn = (q, first) => { const b = q[1] * w * u, z = q[2] * w * u * j.face, x = X[0] + gx * q[0] + j.sx * b + j.fx * z, y = Y[0] + gy * q[0] + j.sy * b + j.fy * z; if (first) c.moveTo(x, y); else c.lineTo(x, y); };

/** The shaded side of the trunk in one flat tone. */
function flat() {
  const s = nx - ny < 0 ? 1 : -1, strip = 0.075 * u; c.fillStyle = k.shirt[TONES - 1]; c.beginPath();
  for (let i = 0; i < NC; i++) { const h = half[i] * s, x = X[0] + gx * CUT[i][0] + nx * h, y = Y[0] + gy * CUT[i][0] + ny * h; if (i) c.lineTo(x, y); else c.moveTo(x, y); }
  for (let i = NC - 1; i >= 0; i--) { const h = Math.max(0, half[i] - strip) * s; c.lineTo(X[0] + gx * CUT[i][0] + nx * h, Y[0] + gy * CUT[i][0] + ny * h); }
  c.closePath(); c.fill();
}
function trunk(no, seam, px, fine) {
  if (form && j.up > 0.2) { c.lineCap = 'butt'; pen(dark(0.26), 0.075 * u); const o = 0.045 * u; for (let i = 0; i < HEMLINE.length; i++) { const q = HEMLINE[i], b = q[1] * w * u * 0.96, z = q[2] * w * u * j.face, x = X[0] + gx * q[0] + j.sx * b + j.fx * z - o * 0.3, y = Y[0] + gy * q[0] + j.sy * b + j.fy * z + o; if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke(); c.lineCap = 'round'; }
  c.fillStyle = k.shirt[0]; c.beginPath(); barrel(); c.fill();
  // the light comes from the upper right: the lit cloth leaves a hard strip of shade on the other side
  if (!form) flat();
  const print = PRINT[k.pat]; if (print) { c.fillStyle = k.ink[0]; c.beginPath(); for (const area of print) { for (let i = 0; i < area.length; i++) sewn(area[i], !i); c.closePath(); } c.fill(); }
  if (form) { chest(); if (form > 1 || (dots * u > 42 && j.fold > 0.45)) folds(form); }
  if (fine) {
    pen(k.trim[0], 0.045 * u); for (let i = 0; i < HEMLINE.length; i++) sewn(HEMLINE[i], !i); c.lineCap = 'butt'; c.stroke();
    c.lineCap = 'round';
  }
  // the number, on the cloth: it narrows and leans with the body
  if (no && (j.turned ? Math.hypot(j.sx, j.sy) > 0.4 && Math.hypot(j.tx, j.ty) > 0.35 : Math.abs(j.sx) > 0.4 && j.up > 0.1)) {
    const m = (j.turned ? j.sy * j.tx - j.sx * j.ty : j.sx) < 0 ? -1 : 1, h = (no > 9 ? 0.32 : 0.35) * u, z = CHEST[2] * w * u * j.face, p = numeral(no);
    c.save(); c.transform(j.sx * m * h, j.sy * m * h, -j.tx * h, -j.ty * h, X[0] + gx * CHEST[0] + j.fx * z, Y[0] + gy * CHEST[0] + j.fy * z);
    c.lineJoin = 'round'; c.lineCap = 'butt';
    if (k.rim) { c.strokeStyle = k.rim; c.lineWidth = DIGIT_W + 0.2; c.stroke(p); }
    c.strokeStyle = k.num; c.lineWidth = DIGIT_W; c.stroke(p);
    c.restore();
  }
}

/** What the cut of his hair adds to his head, grown by g. */
function mane(cut, ink, r, away, g) {
  const x = X[3], y = Y[3], hx = j.hx;
  if (cut === 1) { pen(ink, r * 1.32 + 2 * g); dot(x + hx * r * 0.1, y - r * 0.7); c.stroke(); pen(ink, r * 0.72 + 2 * g); c.moveTo(x + hx * r * 0.2, y - r * 0.86); c.lineTo(x + hx * r * 0.66, y - r - j.hy * r * 0.05); c.stroke(); }
  if (cut === 2) { pen(ink, r * 0.9 + 2 * g); for (const q of CURLS) dot(x + (q[0] - hx * 0.16) * r, y + q[1] * r); c.stroke(); pen(ink, r * 1.9 + 2 * g); dot(x - hx * 0.16 * r, y - 0.45 * r); c.stroke(); }
  if (cut === 3) { pen(ink, r * 1.1 + 2 * g); c.moveTo(x - hx * r * 0.6, y); c.lineTo(x - hx * r * 0.78, y + r * (0.86 + away * 0.1)); if (away > 0.3) { c.moveTo(x - r * 0.24, y + r * 0.3); c.lineTo(x - r * 0.1, y + r * 0.95); c.moveTo(x + r * 0.24, y + r * 0.3); c.lineTo(x + r * 0.1, y + r * 0.95); } c.stroke(); }
}
const CURLS = [[-0.78, -0.42], [-0.42, -0.94], [0.16, -1.08], [0.7, -0.74]];

function head(look, away, r, fine) {
  const x = X[3], y = Y[3], [dark, light] = k.hair[look.tone], cut = look.hair, own = skin ? skin.base : k.skin;
  pen(own[2], NECK * u); c.moveTo(X[1], Y[1]); c.lineTo(x, y); c.stroke();
  // his head is all hair, but for what he shows of his face: the hair is a round laid over it, away from where he looks
  mane(cut, dark, r, away, 0); pen(dark, 2 * r); dot(x, y); c.stroke();
  const fall = 1 - away * 0.97, nod = Math.max(-0.3, Math.min(1, j.nod)), ox = -j.hx * 0.5 * fall * r, oy = ((-0.52 - (cut === 4 ? 0.26 : 0) - Math.max(0, j.hy) * 0.14 + nod * 0.24) * fall - away * 0.02) * r, R = r * (cut ? 1.05 : 1), d = Math.hypot(ox, oy);
  if (d > R - r + 1e-4 && d < R + r) {
    const a = Math.atan2(oy, ox), p = Math.acos(Math.max(-1, Math.min(1, (d * d + r * r - R * R) / (2 * d * r)))), q = Math.acos(Math.max(-1, Math.min(1, (d * d + R * R - r * r) / (2 * d * R))));
    c.fillStyle = own[0]; c.beginPath(); c.arc(x, y, r * 0.985, a + p, a - p + TAU); c.arc(x + ox, y + oy, R, a + Math.PI + q, a + Math.PI - q, true); c.closePath(); c.fill();
  }
  if (!fine) return;
  pen(light, r * 0.17); c.arc(x, cut === 2 ? y - r * 0.45 : cut === 1 ? y - r * 0.3 : y, r * 0.72, -1.2, -0.5); c.stroke();   // one flat light on it
  if (cut === 4) { const y0 = y - r * 0.14; c.lineCap = 'butt'; pen(PAPER, r * 0.26); c.moveTo(x - r * 0.95, y0 - j.hx * r * 0.14); c.quadraticCurveTo(x, y0 + r * (j.hy > 0 ? 0.2 : -0.2) * Math.min(1, Math.abs(j.hy) + 0.3), x + r * 0.95, y0 + j.hx * r * 0.14); c.stroke(); c.lineCap = 'round'; }
}

/**
 * The neck of a head that comes from a picture goes into his shirt: what of it lies below the edge of the cloth is not drawn. No ring round it, no hole beside it and no seam (the user's
 * "이상한 이 원형 모양 이거 삭제해", 2026-12-25). The edge is a shallow bow on the middle of the trunk, and never above the cloth; nothing above his chin is ever cut away.
 */
const EDGE = { t: 1.015, bow: 0.055, wide: 0.09, under: 0.025, reach: 0.24, steps: 12 }, spot = [0, 0];
function neckline() {
  const x = X[0], y = Y[0], R = EDGE.reach * u; c.beginPath(); c.rect(X[1] - 3 * u, Y[1] - 3 * u, 6 * u, 6 * u);
  const at = (s, t) => { spot[0] = x + gx * t + nx * s; spot[1] = y + gy * t + ny * s; };
  for (let i = 0; i <= EDGE.steps; i++) {
    const s = -R + (2 * R * i) / EDGE.steps, a = Math.abs(s), h0 = half[NC - 2], h1 = Math.min(half[NC - 1], h0 - 1e-6), top = a <= h1 ? CUT[NC - 1][0] : a < h0 ? CUT[NC - 1][0] + ((CUT[NC - 2][0] - CUT[NC - 1][0]) * (a - h1)) / (h0 - h1) : CUT[NC - 2][0] - (a - h0) / u;
    at(s, Math.min(top - EDGE.under, EDGE.t + EDGE.bow * (s / (EDGE.wide * u)) ** 2)); underChin(spot); if (i) c.lineTo(spot[0], spot[1]); else c.moveTo(spot[0], spot[1]);
  }
  at(R, 0.2); c.lineTo(spot[0], spot[1]); at(-R, 0.2); c.lineTo(spot[0], spot[1]); c.closePath();
}

const order = [0, 1, 2, 3, 4, 5], depth = new Float64Array(6), nearer = (a, b) => depth[a] - depth[b];
/**
 * Prints the man whose joints are in `man`, on a brush whose unit is a metre of the pitch. inks = inksOf(), look = lookOf(), no = his
 * number (0: none), px = pixels a metre of the pitch, fine = with the small things (cuffs, seams, the line on the shorts). look.head, look.skin = the head
 * and the skin of his player (heads.js).
 */
export function drawMan(brush, man, inks, look, no, px, fine = true) {
  askHands(); handPx = px > 0 ? px : 1;
  const J = JOINT; c = brush; j = man; X = j.x; Y = j.y; D = j.d; u = j.u; w = j.w; k = inks; skin = look.skin || null; dots = px; form = !lit.on || !fine || u * px < FORM ? 0 : u * px < ROUND ? 1 : 2;
  const s = fine ? Math.max(SEAM * u, 0.5 / px) : 0, r = HEAD * u, away = Math.max(0, Math.min(1, (-j.hy - 0.12) / 0.6));
  gx = X[1] - X[0]; gy = Y[1] - Y[0]; gl = Math.hypot(gx, gy) || 1e-6; nx = gy / gl; ny = -gx / gl;
  const sn = j.sx * nx + j.sy * ny, cn = j.fx * nx + j.fy * ny; for (let i = 0; i < NC; i++) half[i] = Math.hypot(CUT[i][1] * w * sn, CUT[i][2] * w * cn) * u;
  c.lineCap = 'round'; c.lineJoin = 'round';
  const own = look.head ? look.head : null; if (own) aimHead(j, own, px);
  pen(k.shorts[1], SEAT * u * w); c.moveTo(X[J.LP], Y[J.LP]); c.lineTo(X[J.RP], Y[J.RP]); c.stroke();
  // from far to near. The shirt hangs over the shorts, so the legs come first as long as he is upright and no knee is up in front of him
  const dl = D[J.LK] * 0.6 + D[J.LA] * 0.4, dr = D[J.RK] * 0.6 + D[J.RA] * 0.4 + 0.001, al = D[J.LE] * 0.6 + D[J.LS] * 0.2 + D[J.LH] * 0.2, ar = D[J.RE] * 0.6 + D[J.RS] * 0.2 + D[J.RH] * 0.2;
  if (j.up < 0.55) { depth[0] = dl; depth[1] = dr; depth[2] = al; depth[3] = ar; depth[4] = (D[1] + D[0]) / 2; depth[5] = D[3]; } else {
    depth[0] = dl * 0.1 + (D[J.LK] > 0.14 && j.z[J.LK] > j.z[J.LP] - 0.1 ? 1 : -1); depth[1] = dr * 0.1 + (D[J.RK] > 0.14 && j.z[J.RK] > j.z[J.RP] - 0.1 ? 1 : -1);
    depth[2] = al < 0 ? al - 2 : al + 3; depth[3] = ar < 0 ? ar - 2 : ar + 3; depth[4] = 0; depth[5] = D[3] < D[1] - 0.1 ? -0.5 : 0.5;
  }
  order.sort(nearer);
  for (let i = 0; i < 6; i++) {
    const g = order[i], seam = i ? s : 0;
    if (g === 0) leg(J.LP, tone(dl), look, seam, fine); else if (g === 1) leg(J.RP, tone(dr), look, seam, fine);
    else if (g === 2 || g === 3) { const S = g === 2 ? J.LS : J.RS, z = g === 2 ? al : ar; if (form > 1 && z > 0) across(S); arm(S, tone(z), look, seam, fine); }
    else if (g === 4) trunk(no, seam, px, fine);
    else if (j.nohead) { /* his photo face lies there (match-view.js over): two faces over each other were seen */ }
    else if (own) { if (j.up > 0.35 && neckSeen()) { c.save(); neckline(); c.clip('evenodd'); headFace(c); c.restore(); if (fine) headChin(c); } else headFace(c); } else if (j.turned > 0.3) { const x = X[3], y = Y[3]; c.save(); c.translate(x, y); c.rotate(j.lies); c.translate(-x, -y); head(look, away, r, fine); c.restore(); } else head(look, away, r, fine);
  }
}

/** The light falls from the upper right: a height of one metre of his body throws its shadow this far to the left and down (m of his body). */
export const SHADE = Object.freeze({ x: 0.36, y: 0.15 });
/** The shadows are lines too: this wide (m of the pitch). */
export const SHADE_W = 0.155 * UNIT;
/**
 * How the shadows are laid (flat: in the game; far, near: with lit.on): each time all men's in one stroke, so that they never darken each other: [how wide (SHADE_W), how dark, only what is less than this high above the
 * grass (m of his body)]. Soft at the edge, darkest at the feet, paler towards the head; who jumps takes his legs out of the dark ones, and his shadow parts from him and grows pale.
 */
export const SHADOWS = Object.freeze({ flat: [[1, 0.4, 99]], far: [[1.4, 0.17, 99], [1, 0.16, 1.15], [0.68, 0.15, 0.42]], near: Array.from({ length: 14 }, (_, i) => [1.7 - 0.088 * i, 0.042, i < 6 ? 99 : 1.75 - 0.21 * (i - 6)]) });
export const shadowsAt = (px, fine) => (!lit.on || !fine ? SHADOWS.flat : px * UNIT < ROUND ? SHADOWS.far : SHADOWS.near);
const BONES = (({ LS, RS, RP, LP, HIPS, CHEST, LK, LA, LT, RK, RA, RT, LE, LH, RE, RH }) => [[LS, RS], [RS, RP], [RP, LP], [LP, LS], [HIPS, CHEST], [LP, LK], [LK, LA], [LA, LT], [RP, RK], [RK, RA], [RA, RT], [LS, LE], [LE, LH], [RS, RE], [RE, RH]])(JOINT);
/** Adds his shadow to the path: his own joints laid on the grass, as far as they are less than `top` above it. */
export function shadeMan(brush, man, top = 99) {
  const v = man.u, z = man.z, x = (i) => man.x[i] - z[i] * v * SHADE.x, y = (i) => man.y[i] + z[i] * v * (KZ + SHADE.y); let end = -1;
  for (const [a, b] of BONES) {
    const za = z[a], zb = z[b]; if (za >= top && zb >= top) { end = -1; continue; }
    if (za > top) { const t = (za - top) / (za - zb); brush.moveTo(x(a) + (x(b) - x(a)) * t, y(a) + (y(b) - y(a)) * t); } else if (end !== a) brush.moveTo(x(a), y(a));
    if (zb > top) { const t = (top - za) / (zb - za); brush.lineTo(x(a) + (x(b) - x(a)) * t, y(a) + (y(b) - y(a)) * t); end = -1; } else { brush.lineTo(x(b), y(b)); end = b; }
  }
  if (z[JOINT.HEAD] >= top) return;
  const q = 0.055 * v, hx = x(JOINT.HEAD), hy = y(JOINT.HEAD); brush.moveTo(hx - q, hy); brush.lineTo(hx, hy - q); brush.lineTo(hx + q, hy); brush.lineTo(hx, hy + q); brush.closePath();
}

/** What two rounds have in common, added to the path. */
function lens(c, x0, y0, r0, x1, y1, r1) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  if (d <= Math.abs(r1 - r0) + 1e-6 || d >= r0 + r1) { if (d < r0 + r1) { c.moveTo(x0 + Math.min(r0, r1), y0); c.arc(x0, y0, Math.min(r0, r1), 0, TAU); } return; }
  const a = Math.atan2(dy, dx), p = Math.acos((d * d + r0 * r0 - r1 * r1) / (2 * d * r0)), q = Math.acos((d * d + r1 * r1 - r0 * r0) / (2 * d * r1));
  c.moveTo(x0 + r0 * Math.cos(a - p), y0 + r0 * Math.sin(a - p));
  c.arc(x0, y0, r0, a - p, a + p);
  c.arc(x1, y1, r1, a + Math.PI - q, a + Math.PI + q);
  c.closePath();
}

/* ------------------------------------------------------------------ the ball */

/** How large the ball is drawn (its radius in metres of the pitch), and the least it takes on a small screen (px). */
export const BALL_R = 0.86;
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
