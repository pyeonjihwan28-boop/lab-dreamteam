// view/pov-own.js - what a man sees of himself (pov.js): his forearms and fists that come up at the lower edge as he runs, his leg and his boot when he looks down at the ball he strikes, his gloves
// when he keeps the goal. So near to the eyes a printed man would be a paper man, so these are bodies: shapes made of balls and bars that melt into each other, skinned once with small triangles
// (a little at a time, before they are needed), and laid into a small picture of their own point by point, in the colours of his skin and his kit. No graphics card is asked.

import { COAL2, INK, PAPER } from '../palette.js';
import { JOINT, UNIT } from './figure.js';
import { mix } from './pen.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); }, lerp = (a, b, t) => a + (b - a) * t, { hypot, min, max, abs, sqrt, cos, sin } = Math;

/* ------------------------------------------------------------------ shapes: how far a point is from them */

/** A bar from (a) to (b), ra thick at the one end, rb at the other. */
const bar = (ax, ay, az, bx, by, bz, ra, rb = ra) => { const ux = bx - ax, uy = by - ay, uz = bz - az, l = ux * ux + uy * uy + uz * uz || 1e-9; return (x, y, z) => { const t = clamp(((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / l, 0, 1); return hypot(x - ax - ux * t, y - ay - uy * t, z - az - uz * t) - (ra + (rb - ra) * t); }; };
const block = (cx, cy, cz, hx, hy, hz, r) => (x, y, z) => { const a = abs(x - cx) - hx + r, b = abs(y - cy) - hy + r, c = abs(z - cz) - hz + r; return hypot(max(a, 0), max(b, 0), max(c, 0)) + min(max(a, b, c), 0) - r; };
const melt = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
/** Shapes one after the other: [how far they melt into what is there, shape], ... */
const all = (l) => (x, y, z) => { let d = l[0][1](x, y, z); for (let i = 1; i < l.length; i++) { const e = l[i][1](x, y, z); d = l[i][0] > 0 ? melt(d, e, l[i][0]) : min(d, e); } return d; };

/* A part has its own ways: x along the bone, away from the body; y to the side of the thumb (or, of a foot, to the big toe); z to the back of the hand (or up). m. */

const FY = [0.0315, 0.0105, -0.0105, -0.0305], FR = [0.0104, 0.0108, 0.0103, 0.0092], FL = [0.94, 1, 0.95, 0.8];
/** A loose fist, as runners have it. */
function fist() {
  const l = [[0, block(0.05, 0, 0, 0.044, 0.041, 0.0155, 0.0145)], [0.022, bar(-0.06, 0, 0, 0.018, 0, 0, 0.02, 0.0235)], [0.02, bar(0.02, 0.026, -0.008, 0.05, 0.036, -0.012, 0.0155, 0.013)]];
  FY.forEach((y, i) => { const r = FR[i], k = FL[i], x = 0.088 - (i === 0 ? 0.002 : i === 3 ? 0.007 : 0), p = [[x, y, 0.004], [x + 0.031 * k, y * 1.02, -0.013 * k], [x + 0.016 * k, y * 1.0, -0.039 * k], [x - 0.012 * k, y * 0.96, -0.038 * k]]; const f = all([[0, bar(...p[0], ...p[1], r * 1.03, r)], [0.004, bar(...p[1], ...p[2], r, r * 0.94)], [0.004, bar(...p[2], ...p[3], r * 0.94, r * 0.86)]]); l.push([i ? 0.0035 : 0.006, f]); });
  l.push([0.0045, all([[0, bar(0.045, 0.037, -0.012, 0.079, 0.051, -0.021, 0.0125, 0.0112)], [0.003, bar(0.079, 0.051, -0.021, 0.104, 0.036, -0.033, 0.0112, 0.0092)]])]);
  return all(l);
}
/** A keeper's glove, open and spread. */
function glove() {
  const l = [[0, block(0.056, 0, 0, 0.056, 0.052, 0.021, 0.02)], [0.02, bar(-0.05, 0, 0, 0.012, 0, 0, 0.0335, 0.036)]], T = [0.2, 0.06, -0.08, -0.23];
  FY.forEach((y0, i) => { const y = y0 * 1.28, r = 0.0158 - (i === 3 ? 0.001 : 0), k = 0.078 * FL[i], t = T[i], x = 0.1 - (i === 3 ? 0.008 : 0), a = [x + k * 0.55 * cos(t), y + k * 0.55 * sin(t), -0.004], b = [x + k * 1.05 * cos(t), y + k * 1.05 * sin(t), -0.019]; l.push([0.006, all([[0, bar(x, y, 0.002, ...a, r * 1.04, r)], [0.005, bar(...a, ...b, r, r * 0.95)]])]); });
  l.push([0.016, all([[0, bar(0.022, 0.036, -0.004, 0.066, 0.078, -0.012, 0.0185, 0.0165)], [0.004, bar(0.066, 0.078, -0.012, 0.094, 0.092, -0.022, 0.0165, 0.0155)]])]); return all(l);
}
/** A boot: the ankle is at 0, the sole at -0.088. */
function boot() {
  const s = all([[0, bar(-0.052, 0, -0.05, -0.03, 0, -0.046, 0.034, 0.036)], [0.04, bar(-0.03, 0, -0.048, 0.1, 0.004, -0.05, 0.036, 0.035)], [0.035, bar(0.1, 0.004, -0.053, 0.162, 0.008, -0.06, 0.036, 0.026)], [0.045, bar(-0.012, 0, 0.02, -0.006, 0, -0.03, 0.04, 0.043)], [0.03, bar(0.01, 0, -0.02, 0.1, 0.003, -0.04, 0.032, 0.026)]]);
  return (x, y, z) => { const d = s(x, y, z), flat = -0.086 - z; return max(d, flat); };
}

/* ------------------------------------------------------------------ skins of small triangles */

const inked = (n, f) => { const m = { n, P: new Float32Array(n * 3), N: new Float32Array(n * 3), A: new Float32Array(n).fill(1), T: null, M: null, r: 0 }; f(m); for (let i = 0; i < n; i++) m.r = max(m.r, hypot(m.P[3 * i], m.P[3 * i + 1], m.P[3 * i + 2])); return m; };
/** The skin of a shape inside the box lo..hi, in steps of h m; ink(x, y, z) = the material there. Works a slice at a time: a generator, its last value is the skin. */
function* skinned(d, lo, hi, h, ink) {
  lo = lo.map((v) => v - 2.5 * h); hi = hi.map((v) => v + 2.5 * h);
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1, g = new Float32Array(nx * ny * nz), at = (i, j, k) => (i * ny + j) * nz + k;
  for (let i = 0; i < nx; i++) { for (let j = 0; j < ny; j++) for (let k = 0; k < nz; k++) g[at(i, j, k)] = d(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h); if (i % 3 === 2) yield null; }
  const id = new Int32Array(nx * ny * nz).fill(-1), P = [], T = [], M = [];
  for (let i = 0; i < nx - 1; i++) for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nz - 1; k++) {
    let sx = 0, sy = 0, sz = 0, n = 0, code = 0; for (let c = 0; c < 8; c++) if (g[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0) code |= 1 << c; if (code === 0 || code === 255) continue;
    for (let c = 0; c < 8; c++) for (const b of [1, 2, 4]) { if (c & b) continue; const e = c | b; if (((code >> c) & 1) === ((code >> e) & 1)) continue; const p = g[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))], q = g[at(i + (e & 1), j + ((e >> 1) & 1), k + (e >> 2))], t = p / (p - q); sx += (c & 1) + (b === 1 ? t : 0); sy += ((c >> 1) & 1) + (b === 2 ? t : 0); sz += (c >> 2) + (b === 4 ? t : 0); n++; }
    id[at(i, j, k)] = P.length / 3; P.push(lo[0] + (i + sx / n) * h, lo[1] + (j + sy / n) * h, lo[2] + (k + sz / n) * h);
  }
  yield null;
  // (where two inks meet a triangle is cut along the line between them)
  const of = [], dye = (p) => (of[p] ??= ink(P[3 * p], P[3 * p + 1], P[3 * p + 2])), cuts = new Map(), cut = (p, q) => {
    const key = p < q ? p * 70000 + q : q * 70000 + p; if (cuts.has(key)) return cuts.get(key); const a = dye(p); let l = 0, u = 1; for (let i = 0; i < 7; i++) { const m = (l + u) / 2; if (ink(...[0, 1, 2].map((s) => lerp(P[3 * p + s], P[3 * q + s], m))) === a) l = m; else u = m; }
    const n = P.length / 3; for (let s = 0; s < 3; s++) P.push(lerp(P[3 * p + s], P[3 * q + s], (l + u) / 2)); cuts.set(key, n); return n;
  }, face = (p, q, r, m) => { T.push(p, q, r); M.push(m); };
  const tri = (p, q, r) => {
    const a = dye(p), b = dye(q), c = dye(r); if (a === b && b === c) { face(p, q, r, a); return; } if (a !== b && b !== c && a !== c) { face(p, q, r, a); return; }
    if (a === b) { const u = cut(q, r), v = cut(p, r); face(p, q, u, a); face(p, u, v, a); face(v, u, r, c); } else if (b === c) { const u = cut(p, q), v = cut(p, r); face(p, u, v, a); face(u, q, r, b); face(u, r, v, b); } else { const u = cut(p, q), v = cut(q, r); face(u, q, v, b); face(p, u, v, a); face(p, v, r, a); }
  };
  const put = (a, b, c, e) => { if (a < 0 || b < 0 || c < 0 || e < 0) return; tri(a, b, c); tri(a, c, e); };
  for (let i = 1; i < nx - 1; i++) for (let j = 1; j < ny - 1; j++) for (let k = 1; k < nz - 1; k++) {
    const a = g[at(i, j, k)] < 0; let b = g[at(i + 1, j, k)] < 0;
    if (a !== b) { const q = [id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)]]; if (a) put(...q); else put(q[3], q[2], q[1], q[0]); } b = g[at(i, j + 1, k)] < 0;
    if (a !== b) { const q = [id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)]]; if (a) put(...q); else put(q[3], q[2], q[1], q[0]); } b = g[at(i, j, k + 1)] < 0;
    if (a !== b) { const q = [id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)]]; if (a) put(...q); else put(q[3], q[2], q[1], q[0]); }
  }
  yield null; const n = P.length / 3, e = 0.0012;
  return inked(n, (m) => {
    m.P.set(P); m.T = new Uint16Array(T); m.M = new Uint8Array(M);
    for (let i = 0; i < n; i++) { const x = P[3 * i], y = P[3 * i + 1], z = P[3 * i + 2]; let a = d(x + e, y, z) - d(x - e, y, z), b = d(x, y + e, z) - d(x, y - e, z), c = d(x, y, z + e) - d(x, y, z - e); const l = hypot(a, b, c) || 1; a /= l; b /= l; c /= l; const o = d(x, y, z); m.P[3 * i] -= a * o; m.P[3 * i + 1] -= b * o; m.P[3 * i + 2] -= c * o; m.N[3 * i] = a; m.N[3 * i + 1] = b; m.N[3 * i + 2] = c; m.A[i] = clamp(0.35 + 0.65 * (d(x + a * 0.011, y + b * 0.011, z + c * 0.011) / 0.011), 0.3, 1); }
  });
}
/** A limb turned on a lathe: rings [x along the bone, half its breadth (y), half its depth (z), the middle's y, the middle's z, material from here on]. */
function turned(rings, sides = 22) {
  const n = rings.length * sides + 2;
  return inked(n, (m) => {
    const T = [], M = []; rings.forEach(([x, a, b, cy = 0, cz = 0], i) => {
      const p = rings[max(0, i - 1)], q = rings[min(rings.length - 1, i + 1)], sl = -(((q[1] + q[2]) - (p[1] + p[2])) / 2) / max(1e-4, q[0] - p[0]);
      for (let s = 0; s < sides; s++) { const t = (s / sides) * 2 * Math.PI, y = cos(t), z = sin(t), v = i * sides + s, l = hypot(sl, 1); m.P[3 * v] = x; m.P[3 * v + 1] = cy + a * y; m.P[3 * v + 2] = cz + b * z; m.N[3 * v] = sl / l; m.N[3 * v + 1] = y / l; m.N[3 * v + 2] = z / l; if (i) { const u = (s + 1) % sides, o = v - s; T.push(o - sides + s, o + u, o + s, o - sides + s, o - sides + u, o + u); M.push(p[5] ?? 0, p[5] ?? 0); } }
    });
    const f = rings[0], e = rings[rings.length - 1], a = n - 2, b = n - 1, o = (rings.length - 1) * sides; m.P.set([f[0], f[3] || 0, f[4] || 0], 3 * a); m.N.set([-1, 0, 0], 3 * a); m.P.set([e[0], e[3] || 0, e[4] || 0], 3 * b); m.N.set([1, 0, 0], 3 * b);
    for (let s = 0; s < sides; s++) { const u = (s + 1) % sides; T.push(a, u, s, b, o + s, o + u); M.push(f[5] ?? 0, e[5] ?? f[5] ?? 0); } m.T = new Uint16Array(T); m.M = new Uint8Array(M);
  });
}

/* ------------------------------------------------------------------ the parts and their colours */

const SKIN = 0, SHIRT = 1, TRIM = 2, SHORTS = 3, SOCK = 4, BAND = 5, BOOT = 6, SOLE = 7, MARK = 8, PALM = 9, NAIL = 10, GLOVE = 11, CUFF = 12, INSIDE = 13, PATCH = 14;
/** So long the parts are made (m); drawn, they are stretched along the bone to where his joints are. */
const LONG = { fore: 0.25, upper: 0.29, thigh: 0.42, shin: 0.41 };
let made = null;
/** The shapes, once they are made. */
export const shapes = () => made;
function* making() {
  const o = {};
  o.fist = yield* skinned(fist(), [-0.085, -0.064, -0.068], [0.14, 0.076, 0.036], 0.0056, (x, y, z) => (hypot(x - 0.1, (y - 0.046) * 1.2, z + 0.031) < 0.0085 && y > 0.041 ? NAIL : SKIN));
  o.glove = yield* skinned(glove(), [-0.1, -0.09, -0.05], [0.21, 0.125, 0.036], 0.0074, (x, y, z) => (x < -0.012 ? (x < -0.024 && x > -0.044 ? CUFF : GLOVE) : z < -0.013 ? PALM : z > 0.006 && x > 0.03 + abs(y) * 0.5 && x < 0.062 + abs(y) * 0.5 && abs(y) < 0.043 ? PATCH : GLOVE));
  o.boot = yield* skinned(boot(), [-0.105, -0.058, -0.1], [0.205, 0.064, 0.075], 0.0072, (x, y, z) => { if (z < -0.079) return SOLE; if (x + 0.03 + (z + 0.05) * 0.5 < 0 && z < 0.012) return MARK; if (abs(y) < 0.017 && x > 0.022 && x < 0.088 && z > -0.03 && ((x * 78) % 1) > 0.55) return MARK; return z > 0.028 ? SOCK : BOOT; });
  const E = LONG.fore; o.fore = turned([[-0.034, 0.02, 0.02], [-0.02, 0.036, 0.034], [0, 0.041, 0.038], [0.03, 0.0445, 0.0415], [0.065, 0.045, 0.0415], [0.11, 0.0405, 0.036], [0.16, 0.0325, 0.028], [0.205, 0.0275, 0.0228], [E, 0.0262, 0.0205], [E + 0.03, 0.0255, 0.02]], 26);
  const A = LONG.upper; o.upper = turned([[0, 0.05, 0.05], [0.1, 0.05, 0.05], [0.18, 0.047, 0.047], [0.24, 0.042, 0.041], [A, 0.04, 0.038], [A + 0.022, 0.03, 0.028]], 24);
  o.sleeve = turned([[-0.078, 0.012, 0.012, 0, 0, SHIRT], [-0.072, 0.034, 0.034, 0, 0, SHIRT], [-0.055, 0.054, 0.055, 0, 0, SHIRT], [-0.025, 0.068, 0.07, 0, 0, SHIRT], [0.01, 0.074, 0.075, 0, 0, SHIRT], [0.05, 0.075, 0.075, 0, 0, SHIRT], [0.11, 0.074, 0.073, 0, 0, SHIRT], [0.166, 0.073, 0.071, 0, 0, TRIM], [0.188, 0.073, 0.071, 0, 0, SHIRT], [0.1885, 0.069, 0.067, 0, 0, INSIDE], [0.17, 0.05, 0.05, 0, 0, INSIDE]], 26);
  o.whole = turned([[-0.078, 0.012, 0.012, 0, 0, SHIRT], [-0.072, 0.034, 0.034, 0, 0, SHIRT], [-0.055, 0.054, 0.055, 0, 0, SHIRT], [-0.025, 0.067, 0.069, 0, 0, SHIRT], [0.01, 0.072, 0.073, 0, 0, SHIRT], [0.08, 0.069, 0.069, 0, 0, SHIRT], [0.17, 0.061, 0.06, 0, 0, SHIRT], [0.25, 0.054, 0.052, 0, 0, SHIRT], [A, 0.05, 0.049, 0, 0, SHIRT], [A + 0.025, 0.041, 0.04, 0, 0, SHIRT], [A + 0.042, 0.022, 0.021, 0, 0, SHIRT]], 26);
  o.long = turned([[-0.045, 0.02, 0.02, 0, 0, SHIRT], [-0.03, 0.038, 0.037, 0, 0, SHIRT], [-0.012, 0.049, 0.047, 0, 0, SHIRT], [0.03, 0.054, 0.051, 0, 0, SHIRT], [0.08, 0.052, 0.048, 0, 0, SHIRT], [0.15, 0.047, 0.043, 0, 0, SHIRT], [0.205, 0.0415, 0.0395, 0, 0, TRIM], [0.224, 0.041, 0.039, 0, 0, SHIRT], [0.2245, 0.038, 0.036, 0, 0, INSIDE], [0.21, 0.026, 0.024, 0, 0, INSIDE]], 26);
  yield null; const S = LONG.shin; o.shin = turned([[-0.05, 0.035, 0.035, 0, 0.012, SKIN], [-0.03, 0.053, 0.052, 0, 0.012, SKIN], [0, 0.059, 0.058, 0, 0.012, SKIN], [0.03, 0.056, 0.053, 0, 0.006, SKIN], [0.052, 0.054, 0.052, 0, 0, SOCK], [0.056, 0.0575, 0.0555, 0, 0, SOCK], [0.075, 0.059, 0.057, 0, -0.004, BAND], [0.105, 0.061, 0.059, 0, -0.008, SOCK], [0.15, 0.062, 0.062, 0, -0.012, SOCK], [0.21, 0.056, 0.057, 0, -0.01, SOCK], [0.28, 0.047, 0.05, 0, -0.004, SOCK], [0.34, 0.041, 0.045, 0, 0, SOCK], [S, 0.039, 0.043, 0, 0, SOCK]], 26);
  o.thigh = turned([[0, 0.08, 0.086], [0.12, 0.078, 0.082], [0.24, 0.071, 0.072], [0.33, 0.062, 0.061], [0.39, 0.057, 0.056, 0, 0.006], [LONG.thigh, 0.056, 0.056, 0, 0.012], [LONG.thigh + 0.035, 0.046, 0.045, 0, 0.012]], 26);
  o.leg = turned([[-0.08, 0.07, 0.08, 0, 0, SHORTS], [-0.02, 0.105, 0.115, 0, 0, SHORTS], [0.08, 0.112, 0.116, 0, 0, SHORTS], [0.17, 0.112, 0.112, 0, 0, SHORTS], [0.24, 0.114, 0.111, 0, 0, SHIRT], [0.258, 0.1145, 0.111, 0, 0, SHORTS], [0.2585, 0.11, 0.107, 0, 0, INSIDE], [0.235, 0.08, 0.08, 0, 0, INSIDE]], 28);
  // (his chest, from the neck down: y across, z to the front)
  o.trunk = turned([[0, 0.052, 0.05, 0, -0.03, INSIDE], [0.004, 0.066, 0.058, 0, -0.026, TRIM], [0.02, 0.08, 0.064, 0, -0.02, SHIRT], [0.05, 0.15, 0.078, 0, -0.012, SHIRT], [0.1, 0.182, 0.088, 0, -0.004, SHIRT], [0.18, 0.186, 0.092, 0, 0, SHIRT], [0.3, 0.172, 0.088, 0, 0, SHIRT], [0.42, 0.163, 0.086, 0, 0, SHIRT], [0.56, 0.172, 0.096, 0, 0, SHIRT], [0.6, 0.172, 0.096, 0, 0, INSIDE]], 34);
  return o;
}

const rgb = (h) => { const s = h.charAt(0) === '#' ? h : '#888888'; return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)); };
const STEPS = 96;
/** An ink from its shade to its light in STEPS steps, as the points of a picture hold it. */
function ramp(out, row, shade, base, light) { const a = rgb(shade), b = rgb(base), c = rgb(light); for (let i = 0; i < STEPS; i++) { const v = i / (STEPS - 1), t = v < 0.56 ? smooth(v / 0.56) : 0, u = v < 0.56 ? 0 : smooth((v - 0.56) / 0.44), q = [0, 1, 2].map((k) => Math.round(v < 0.56 ? lerp(a[k], b[k], t) : lerp(b[k], c[k], u))); out[row * STEPS + i] = (255 << 24) | (q[2] << 16) | (q[1] << 8) | q[0]; } }

/* ------------------------------------------------------------------ the picture they are laid into */

/** Points of the canvas the small picture is laid out for: at most, at least, and how long it may take (ms) before it is made coarser. */
const POINTS = { most: 640000, least: 330000, ms: 5 };
export class Raster {
  constructor() { this.w = this.h = 0; this.most = POINTS.most; this.took = 0; this.V = new Float32Array(4 * 4096); }
  /** It took so many ms: a slow machine gets fewer points, never more again while this lasts. */
  pace(ms) { this.took += (ms - this.took) * 0.12; if (this.took > POINTS.ms && this.most > POINTS.least) { this.most = max(POINTS.least, this.most * 0.75); this.took *= 0.7; } }
  /** Clears it for a canvas of w x h px. */
  begin(w, h) {
    const s = min(1, sqrt(this.most / (w * h))), W = Math.ceil(w * s), H = Math.ceil(h * s); this.s = s;
    if (W !== this.w || H !== this.h) { this.w = W; this.h = H; this.c = document.createElement('canvas'); this.c.width = W; this.c.height = H; this.g = this.c.getContext('2d', { willReadFrequently: true }); this.Z = new Float32Array(W * H); this.D = new Uint8Array(W * H); this.img = new ImageData(W, H); this.px = new Uint32Array(this.img.data.buffer); this.lo = new Int32Array(H).fill(W); this.hi = new Int32Array(H); this.x0 = this.y0 = 0; this.x1 = this.y1 = 0; }
    // (each row knows from where to where it was drawn on: only that is cleared and looked at)
    let pl = this.w, pr = 0; for (let y = this.y0; y < this.y1; y++) { const a = this.lo[y], b = this.hi[y], n = y + 1 < this.h, l = max(0, min(pl, a, n ? this.lo[y + 1] : a) - 2), r = min(this.w, max(pr, b, n ? this.hi[y + 1] : b) + 2), o = y * this.w; if (r > l) { this.Z.fill(0, o + l, o + r); this.D.fill(0, o + l, o + r); this.px.fill(0, o + l, o + r); } pl = a; pr = b; this.lo[y] = this.w; this.hi[y] = 0; } this.x0 = this.w; this.y0 = this.h; this.x1 = this.y1 = 0;
  }
  /** Lays the mesh m: M = its ways in the place (x y z, each a column) and where it stands, L = the light, id = the part. */
  mesh(m, eye, M, inks, id) {
    // (the whole part at once: is any of it before the eyes?)
    const cx = M[9] - eye.x, cy = M[10] - eye.y, cz = M[11] - eye.z, s = this.s, f = eye.f * s, ox = eye.cx * s, oy = eye.cy * s, W = this.w, H = this.h, dep = cx * eye.Fx + cy * eye.Fy + cz * eye.Fz, big = m.r * 1.6; if (dep < -big) return;
    if (dep > big + 0.05) { const X = ox + (f * (cx * eye.Rx + cy * eye.Ry + cz * eye.Rz)) / dep, Y = oy - (f * (cx * eye.Vx + cy * eye.Vy + cz * eye.Vz)) / dep, q = (f * big) / (dep - big); if (X < -q || X > W + q || Y < -q || Y > H + q) return; }
    // from the part straight to the eyes
    const E = [0, 1, 2].map((i) => { const a = M[3 * i], b = M[3 * i + 1], c = M[3 * i + 2]; return [a * eye.Rx + b * eye.Ry + c * eye.Rz, a * eye.Vx + b * eye.Vy + c * eye.Vz, a * eye.Fx + b * eye.Fy + c * eye.Fz]; }), tx = cx * eye.Rx + cy * eye.Ry + cz * eye.Rz, ty = cx * eye.Vx + cy * eye.Vy + cz * eye.Vz, [[ax, ay, az], [bx, by, bz], [dx, dy, dz]] = E;
    const n = m.n, P = m.P, N = m.N, A = m.A; if (this.V.length < 4 * n) this.V = new Float32Array(4 * n); const V = this.V, Lx = LIGHT[0] * eye.Rx + LIGHT[1] * eye.Ry + LIGHT[2] * eye.Rz, Ly = LIGHT[0] * eye.Vx + LIGHT[1] * eye.Vy + LIGHT[2] * eye.Vz, Lz = LIGHT[0] * eye.Fx + LIGHT[1] * eye.Fy + LIGHT[2] * eye.Fz;
    const kx = 1 / (ax * ax + ay * ay + az * az), ky = 1 / (bx * bx + by * by + bz * bz), kz = 1 / (dx * dx + dy * dy + dz * dz), flip = M[12] < 0;
    for (let i = 0, k = 0; i < n; i++, k += 3) {
      const x = P[k], y = P[k + 1], z = P[k + 2], X = ax * x + bx * y + dx * z + tx, Y = ay * x + by * y + dy * z + ty, Z = az * x + bz * y + dz * z + dep, o = 4 * i; if (Z < 0.05) { V[o + 2] = 0; continue; }
      const q = f / Z; V[o] = ox + X * q; V[o + 1] = oy - Y * q; V[o + 2] = 1 / Z;
      const nx = N[k] * kx, ny = N[k + 1] * ky, nz = N[k + 2] * kz, u = ax * nx + bx * ny + dx * nz, v = ay * nx + by * ny + dy * nz, w = az * nx + bz * ny + dz * nz, l = 1 / sqrt(u * u + v * v + w * w + 1e-12), lit = (u * Lx + v * Ly + w * Lz) * l, fc = (-(u * X + v * Y + w * Z) * l) / sqrt(X * X + Y * Y + Z * Z), face = fc > 0 ? fc * (1.45 - 0.45 * fc) : 0;
      // lit from the lamps above, a little from the grass below, and darker where it turns away from the eyes: that makes it round
      V[o + 3] = clamp((0.36 + 0.5 * lit + 0.1 * (0.5 + 0.5 * lit) + 0.26 * (face - 0.6)) * A[i] + 0.05, 0.02, 0.995) * (STEPS - 1);
    }
    const T = m.T, MM = m.M, Zb = this.Z, D = this.D, px = this.px, lo = this.lo, hi = this.hi; let bx0 = this.x0, by0 = this.y0, bx1 = this.x1, by1 = this.y1;
    for (let t = 0, k = 0; k < T.length; t++, k += 3) {
      const a = 4 * T[k], b = 4 * T[k + (flip ? 2 : 1)], c = 4 * T[k + (flip ? 1 : 2)], za = V[a + 2], zb = V[b + 2], zc = V[c + 2]; if (!za || !zb || !zc) continue;
      const x0 = V[a], y0 = V[a + 1], x1 = V[b], y1 = V[b + 1], x2 = V[c], y2 = V[c + 1], area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (area <= 0) continue;
      const u0 = max(0, Math.ceil(min(x0, x1, x2) - 0.5)), u1 = min(W - 1, Math.floor(max(x0, x1, x2) - 0.5)), v0 = max(0, Math.ceil(min(y0, y1, y2) - 0.5)), v1 = min(H - 1, Math.floor(max(y0, y1, y2) - 0.5)); if (u0 > u1 || v0 > v1) continue;
      const row = MM[t] * STEPS, tag = id * 16 + MM[t] + 1, ia = 1 / area, e0x = (y1 - y2) * ia, e0y = (x2 - x1) * ia, e1x = (y2 - y0) * ia, e1y = (x0 - x2) * ia, la = V[a + 3], lb = V[b + 3], lc = V[c + 3];
      if (u0 < bx0) bx0 = u0; if (v0 < by0) by0 = v0; if (u1 >= bx1) bx1 = u1 + 1; if (v1 >= by1) by1 = v1 + 1;
      for (let y = v0; y <= v1; y++) {
        let p = (u0 + 0.5 - x1) * e0x + (y + 0.5 - y1) * e0y, q = (u0 + 0.5 - x2) * e1x + (y + 0.5 - y2) * e1y, o = y * W + u0; if (u0 < lo[y]) lo[y] = u0; if (u1 >= hi[y]) hi[y] = u1 + 1;
        for (let x = u0; x <= u1; x++, o++, p += e0x, q += e1x) { const r = 1 - p - q; if (p < -1e-4 || q < -1e-4 || r < -1e-4) continue; const z = p * za + q * zb + r * zc; if (z <= Zb[o]) continue; Zb[o] = z; D[o] = tag; px[o] = inks[row + ((p * la + q * lb + r * lc) | 0)]; }
      }
    }
    this.x0 = bx0; this.y0 = by0; this.x1 = bx1; this.y1 = by1;
  }
  /** Softens the edges (between a part and nothing, and between two inks) and lays the picture on the canvas. */
  end(c) {
    if (this.x1 <= this.x0 || this.y1 <= this.y0) return; const W = this.w, H = this.h, x0 = this.x0 = max(0, this.x0 - 1), y0 = this.y0 = max(0, this.y0 - 1), x1 = this.x1 = min(W, this.x1 + 1), y1 = this.y1 = min(H, this.y1 + 1), D = this.D, px = this.px, fix = this.fix || (this.fix = []); let n = 0;
    for (let y = y0; y < y1; y++) for (let a = max(0, min(this.lo[y], this.lo[max(0, y - 1)], this.lo[min(H - 1, y + 1)]) - 1), b1 = min(W, max(this.hi[y], this.hi[max(0, y - 1)], this.hi[min(H - 1, y + 1)]) + 1), x = a, o = y * W + a; x < b1; x++, o++) {
      const d = D[o], l = x > 0 ? o - 1 : o, r = x < W - 1 ? o + 1 : o, u = y > 0 ? o - W : o, b = y < H - 1 ? o + W : o; if (d === D[l] && d === D[r] && d === D[u] && d === D[b]) continue;
      let R = 0, G = 0, B = 0, A = 0; for (let k = 0; k < 5; k++) { const v = px[k === 0 ? o : k === 1 ? l : k === 2 ? r : k === 3 ? u : b], w = k ? 1 : 3, a = v >>> 24; if (!a) continue; A += w; R += w * (v & 255); G += w * ((v >> 8) & 255); B += w * ((v >> 16) & 255); } if (!A) continue; fix[n++] = o; fix[n++] = ((Math.round((255 * A) / 7) << 24) | (Math.round(B / A) << 16) | (Math.round(G / A) << 8) | Math.round(R / A)) >>> 0;
    }
    for (let i = 0; i < n; i += 2) px[fix[i]] = fix[i + 1];
    this.g.putImageData(this.img, 0, 0, x0, y0, x1 - x0, y1 - y0); const s = 1 / this.s; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(this.c, x0, y0, x1 - x0, y1 - y0, x0 * s, y0 * s, (x1 - x0) * s, (y1 - y0) * s);
  }
}
const LIGHT = (() => { const l = hypot(0.4, -0.3, 1.15); return [0.4 / l, -0.3 / l, 1.15 / l]; })();

/* ------------------------------------------------------------------ himself */

const unit = (v) => { const l = hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The ways of a part whose bone goes from a to b (x along it, stretched to its length `long`), its z as near as may be to `up`; side -1 mirrors it (a left hand). */
export function along(M, a, b, long, up, side, thick = 1) {
  const x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...x) || 1e-6, k = long ? l / long : 1; unit(x); const y = unit(cross(up, x)), z = cross(x, y);
  for (let i = 0; i < 3; i++) { M[i] = x[i] * k; M[3 + i] = y[i] * side * thick; M[6 + i] = z[i] * thick; M[9 + i] = a[i]; } M[12] = side; return M;
}

export class Own {
  constructor() { this.made = made; this.work = null; this.inks = new Uint32Array(15 * STEPS); this.r = new Raster(); this.M = new Float64Array(13); this.look = null; this.arm = [0, 1].map(() => ({ s: [0, 0, 0], e: [0, 0, 0], h: [0, 0, 0] })); this.reach = 0; this.true = 0; this.b = NaN; }
  /** Whose body it is: his look (figure.js lookOf), his kit (inksOf), whether he keeps the goal. */
  wear(look, k, gk) { this.look = look; this.k = k; this.gk = gk; this.dyed = false; this.b = NaN; this.reach = 0; this.true = 0; }
  dye() {
    const k = this.k, look = this.look, skin = look.skin, set = (i, base, dark = 0.4, light = 0.2) => { const pale = min(...rgb(base)) > 200; ramp(this.inks, i, mix(base, INK, dark + (pale ? 0.08 : 0)), pale ? mix(base, INK, 0.1) : base, pale ? base : mix(base, '#ffffff', light)); },   // (white cloth has its light where it is lit, or it is a hole in the picture)
      [b, l, s] = skin && skin.base ? [skin.base[0], skin.light[0], skin.shade[0]] : [k.skin[0], mix(k.skin[0], '#ffffff', 0.2), mix(k.skin[0], INK, 0.3)];
    ramp(this.inks, SKIN, mix(s, INK, 0.16), b, l); ramp(this.inks, NAIL, b, mix(l, '#ffe9e2', 0.35), mix(l, '#ffffff', 0.5)); set(SHIRT, k.shirt[0]); set(TRIM, k.trim[0]); ramp(this.inks, INSIDE, INK, mix(k.shirt[0], INK, 0.62), mix(k.shirt[0], INK, 0.5)); set(SHORTS, k.shorts[0], 0.45, 0.14); set(SOCK, k.socks[0]); set(BAND, k.band[0]); const boots = k.boots[look.boots][0]; set(BOOT, boots, 0.42, 0.3); set(SOLE, COAL2); set(MARK, boots === PAPER ? k.shirt[0] : INK, 0.3, 0.1);
    const g = k.gloves ? k.gloves[0] : PAPER; ramp(this.inks, GLOVE, mix(g, INK, 0.5), mix(g, INK, 0.12), g); set(PATCH, k.shirt[0], 0.45, 0.12); set(PALM, mix(g, COAL2, 0.72)); set(CUFF, k.trim[0]); this.dyed = !!(skin && skin.base) || !look.head;
  }
  /** Makes the shapes, for at most so many ms at once; true when they are there. */
  warm(ms = 4) { if (made) { if (!this.dyed) this.dye(); return true; } const t0 = performance.now(); this.work ||= making(); for (;;) { const s = this.work.next(); if (s.done) { made = s.value; this.work = null; return this.warm(); } if (performance.now() - t0 >= ms) return false; } }

  destroy() { if (this.r.c) this.r.c.width = this.r.c.height = 0; this.r = new Raster(); }
  /** An arm with the shoulder s and the hand h: where its elbow is, out of the way `pole`. */
  bend(a, pole) { const A = LONG.upper, B = LONG.fore + 0.01, { s, h, e } = a, d = [h[0] - s[0], h[1] - s[1], h[2] - s[2]]; let l = hypot(...d); const most = (A + B) * 0.995; if (l > most) { const k = most / l; for (let i = 0; i < 3; i++) { d[i] *= k; s[i] = h[i] - d[i]; } l = most; } unit(d); const x = (l * l + A * A - B * B) / (2 * l), y = sqrt(max(0, A * A - x * x)), p = dot(pole, d), q = unit([pole[0] - d[0] * p, pole[1] - d[1] * p, pole[2] - d[2] * p]); for (let i = 0; i < 3; i++) e[i] = s[i] + d[i] * x + q[i] * y; }

  /** Which way his hands go for the ball B: to it, but never further off than he sees. */
  aim(eye, B) {
    const d = unit([B[0] - eye.x, B[1] - eye.y, B[2] - eye.z]), F = [eye.Fx, eye.Fy, eye.Fz], c = dot(d, F), least = 0.86; if (c >= least) return d;
    const s = unit([0, 1, 2].map((i) => d[i] - F[i] * c)), k = sqrt(1 - least * least); return [0, 1, 2].map((i) => F[i] * least + s[i] * k);
  }
  /** What he sees of himself, over all the rest: m = his body (PovActors, laid by Men.body), men, f, piece, dt. */
  draw(c, eye, m, men, f, piece, dt) {
    if (!this.warm(0)) return; const t0 = performance.now(); const w = m.w, J = JOINT, P = (k) => [w[3 * k], w[3 * k + 1], w[3 * k + 2]], r = this.r, M = this.M, k = this.inks, o = made, act = m.act, kind = act ? act.kind : ''; r.begin(eye.w, eye.h);
    // the way his chest faces: with his steps, and a third of the way with his eyes
    const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI)), turn = clamp(wrap(eye.a - m.a), -1.9, 1.9), want = m.a + turn * lerp(0.8, 0.3, this.true); if (!(this.b === this.b)) this.b = want; else this.b += wrap(want - this.b) * (1 - Math.exp(-dt / 0.07)); const F = [cos(this.b), sin(this.b), 0], R = [-F[1], F[0], 0], E = [eye.x, eye.y, eye.z], ch = P(J.CHEST);
    // a keeper who goes for the ball: his gloves are between his eyes and the ball, and on it when it is there; his shoulders lie over with his head
    const goes = this.gk && (kind === 'dive' || kind === 'parry' || kind === 'punch' || kind === 'catch'), holds = this.gk && f.ball.owner === m.i, u = act ? act.t - act.hit : 9, reach = holds ? 1 : goes ? smooth((u + 0.42) / 0.34) * (1 - smooth((u - 0.16) / 0.4)) : 0; this.reach += (reach - this.reach) * (1 - Math.exp(-dt / 0.035)); if (dt === 0) this.reach = reach;
    const g = this.gk ? 1 : 0, z = this.reach, down = g ? 0 : smooth((-eye.p - 0.5) / 0.22), t = (this.true += (down - this.true) * (1 - Math.exp(-dt / 0.09))), lift = g ? clamp(eye.p + 0.3, 0, 0.8) * 0.5 : clamp(eye.p + 0.42, 0, 0.36) * 0.32, B = men.at, bx = this.aim(eye, B), bd = hypot(B[0] - E[0], B[1] - E[1], B[2] - E[2]) || 1, far = holds ? 0.46 : clamp(bd - 0.06, 0.36, 0.6), er = [eye.Rx, eye.Ry, eye.Rz], ev = [eye.Vx, eye.Vy, eye.Vz];
    const calm = this.gk ? smooth((m.v / UNIT - 2.2) / 1.6) : 0;
    // (2026-12-26, the owner's "하이퍼랩 동작이나 이런거 훨씬개선": his arms do what a runner's do. The faster he goes the higher his fists come up before him; when he strikes the ball they go out to hold him
    //  up; and when the net has it they fly up - both fists shaken, then pumped in turn, or his arms spread wide, as he runs off: this.joy 0..1, this.joyT s since the net, this.hit s since the strike)
    const fast = g ? 0 : smooth((m.v / UNIT - 1.4) / 4.2), hitS = this.hit >= -0.4 && this.hit < 0.9 ? this.hit : 9, bal = g ? 0 : smooth((hitS + 0.3) / 0.22) * (1 - smooth((hitS - 0.22) / 0.5)), joy = g ? 0 : this.joy || 0, jt = this.joyT || 0, way = m.i % 3, late = smooth((jt - 1.15) / 0.5);
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1, a = this.arm[i], S = i ? J.RS : J.LS, H = i ? J.RH : J.LH, hw = P(H), fwd = clamp(((hw[0] - ch[0]) * cos(m.a) + (hw[1] - ch[1]) * sin(m.a) - 0.04) / 0.3, -1, 1), out = side * (0.2 - 0.05 * max(0, fwd)), run = [0.24 + (0.2 + 0.1 * fast) * fwd - 0.04 * bal, out + side * 0.13 * bal, -0.58 + (0.2 + 0.09 * fast) * max(fwd, -0.4) + 0.03 * fast + lift + 0.11 * bal * ((m.left ? i === 1 : i === 0) ? 1 : 0.55)], ready = [0.47, side * 0.27, -0.4 + lift + 0.012 * sin(f.tick * 0.11 + i)];
      const at = [0, 1, 2].map((q) => lerp(run[q], ready[q], g * (1 - 0.8 * calm))), sw = P(S);
      if (joy > 0) {
        // first both fists up beside his face, shaking; then, as he runs: fists pumped in turn (0), arms spread like wings (1), one fist held high (2)
        const shake = 0.035 * sin(jt * 23 + i * 2.1), first = [0.44, side * 0.21, -0.16 + shake], pump = sin(jt * 11.5 + (i ? Math.PI : 0));
        const then = way === 1 ? [0.3, side * 0.4, -0.17 + 0.03 * sin(jt * 6 + i)] : way === 2 ? (i === (m.left ? 0 : 1) ? [0.42, side * 0.2, -0.08 + shake] : [0.34, side * 0.28, -0.36 + 0.08 * pump]) : [0.42, side * 0.23, -0.27 + 0.13 * pump];
        for (let q = 0; q < 3; q++) at[q] = lerp(at[q], lerp(first[q], then[q], late), joy);
      }
      // (his shoulders are where his head is turned to, most of the way, a little behind and well below his eyes: then his arms come in from the two lower corners whichever way he looks. Before 2026-12-26 they
      //  stood with his chest alone, 3 cm behind and 34 cm below, and an arm came up in the middle of the picture when he looked round)
      const sa = this.b + wrap(eye.a - this.b) * (g ? 0 : 0.7), SF = [cos(sa), sin(sa)], SR = [-SF[1], SF[0]], behind = g ? 0.03 : 0.1, under = g ? 0.34 : 0.4;
      const sv = [E[0] + side * 0.2 * SR[0] - behind * SF[0], E[1] + side * 0.2 * SR[1] - behind * SF[1], E[2] - under];
      for (let q = 0; q < 3; q++) { a.s[q] = lerp(lerp(sv[q], sw[q], t * 0.35), E[q] + er[q] * side * 0.2 - ev[q] * 0.36, z); a.h[q] = lerp(lerp(E[q] + F[q] * at[0] + R[q] * at[1] + (q === 2 ? at[2] : 0), hw[q], t), E[q] + bx[q] * (far - 0.1) + er[q] * side * lerp(0.17, 0.1, smooth((1.4 - bd) / 0.8)) - ev[q] * 0.085, z); }
      // (2026-12-26, the owner's "하이퍼랩에서 어꺠 이상한 문제": the top of his arm is a sleeve that ends in nothing, and it stood in the picture when he looked down at the ball or round at a mate.
      //  His shoulder stays under the lower edge of what he sees now, on its own side, so that his arm comes in over that edge; and his hand is no further off than his arm is long)
      if (!g) {
        const fw = [eye.Fx, eye.Fy, eye.Fz], d = [a.s[0] - E[0], a.s[1] - E[1], a.s[2] - E[2]], df = dot(d, fw), du = dot(d, ev), dr = dot(d, er) * side, low = -(max(df, 0) * (eye.h / 2 / eye.f) + 0.12);
        if (du > low) for (let q = 0; q < 3; q++) a.s[q] += ev[q] * (low - du);
        if (dr < 0.17) for (let q = 0; q < 3; q++) a.s[q] += er[q] * side * (0.17 - dr);
        const hr = ((a.h[0] - E[0]) * er[0] + (a.h[1] - E[1]) * er[1] + (a.h[2] - E[2]) * er[2]) * side; if (hr < 0.06) for (let q = 0; q < 3; q++) a.h[q] += er[q] * side * (0.06 - hr) * (1 - t);
        const hd = [a.h[0] - a.s[0], a.h[1] - a.s[1], a.h[2] - a.s[2]], hl = hypot(...hd), most = (LONG.upper + LONG.fore + 0.01) * 0.99;
        if (hl > most) for (let q = 0; q < 3; q++) a.h[q] = a.s[q] + hd[q] * most / hl;
      }
      this.bend(a, [0, 1, 2].map((q) => lerp(q === 2 ? -0.8 : R[q] * side * 0.7 - F[q] * 0.25, er[q] * side * 0.7 - ev[q] * 0.8, z)));
      const arm = unit([a.h[0] - a.e[0], a.h[1] - a.e[1], a.h[2] - a.e[2]]), thin = this.look.wide, gloved = this.gk;
      // the back of his hand: outwards when he runs, his thumbs up; towards his eyes when he keeps
      const outw = [R[0] * side, R[1] * side, 0.25], me = unit([E[0] - a.h[0], E[1] - a.h[1], E[2] - a.h[2] + 0.2]), kk = gloved ? 1 - 0.8 * calm * (1 - z) : 0, back = [0, 1, 2].map((q) => lerp(outw[q], me[q], kk));
      const wrist = a.h, tip = [0, 1, 2].map((q) => wrist[q] + arm[q] + (gloved ? kk * lerp(q === 2 ? 0.55 : F[q] * 0.25, ev[q] * 0.5, z) : 0));
      if (gloved) r.mesh(o.glove, eye, along(M, wrist, tip, 0, back, -side), k, 1 + i); else r.mesh(o.fist, eye, along(M, wrist, tip, 0, back, -side), k, 1 + i);
      along(M, a.e, a.h, LONG.fore, back, -side, thin); r.mesh(o.fore, eye, M, k, 3 + i); if (gloved || this.look.sleeves) r.mesh(o.long, eye, M, k, 5 + i);
      along(M, a.s, a.e, LONG.upper, back, -side, thin); if (gloved || this.look.sleeves) r.mesh(o.whole, eye, M, k, 9 + i); else { r.mesh(o.upper, eye, M, k, 7 + i); r.mesh(o.sleeve, eye, M, k, 9 + i); }
    }
    // his chest, just below the edge of what he sees
    if (eye.p < -0.35 && !g) { const n = [E[0] - 0.18 * F[0], E[1] - 0.18 * F[1], E[2] - 0.33], hp = P(J.HIPS), b = [lerp(n[0], hp[0] - 0.05 * F[0], 0.8), lerp(n[1], hp[1] - 0.05 * F[1], 0.8), hp[2]]; along(M, n, b, 0.6, [F[0], F[1], 0], 1); r.mesh(o.trunk, eye, M, k, 0); }
    // his legs: where they are, seen when he looks down
    if (eye.p < -0.3 && !(g && (m.lies || z > 0.1))) for (let i = 0; i < 2; i++) {
      const hip = P(i ? J.RP : J.LP), knee = P(i ? J.RK : J.LK), ankle = P(i ? J.RA : J.LA), toe = P(i ? J.RT : J.LT), heel = P(i ? J.RC : J.LC), side = i ? 1 : -1, fw = unit([toe[0] - heel[0], toe[1] - heel[1], toe[2] - heel[2]]), front = [cos(m.a), sin(m.a), 0.3];
      along(M, hip, knee, LONG.thigh, front, side); r.mesh(o.thigh, eye, M, k, 11 + i); r.mesh(o.leg, eye, M, k, 13 + i > 14 ? 14 : 13 + i); along(M, knee, ankle, LONG.shin, front, side); r.mesh(o.shin, eye, M, k, 11 + i);
      const up = unit([knee[0] - ankle[0], knee[1] - ankle[1], knee[2] - ankle[2]]); r.mesh(o.boot, eye, along(M, ankle, [ankle[0] + fw[0], ankle[1] + fw[1], ankle[2] + fw[2]], 0, up, side), k, 15);
    }
    r.end(c); r.pace(performance.now() - t0);
  }
}
