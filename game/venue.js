// venue.js - the thirteen grounds as pictures for the menus (the match draws its own on a canvas, view/scenery.js).
// A small stage in metres, seen by a camera, cut into flat inks: x to the right, y up, z away from the viewer, the pitch lies
// round the origin. One light from the upper right: faces to the right are lit, shadows fall to the lower left. Which ground
// has which building, crowd and light stands in view/venues.js. A picture is handed out as one image (groundURL), so a strip
// of thirteen costs thirteen nodes and the browser keeps what it has drawn.

import { hashStr, mulberry32 } from './data.js';
import { INK, COAL, COAL2, RULE, PAPER, PAPER2, ASH, FIELD, FIELD2, GOLD, LAB, SKIN } from './palette.js';
import { numeral } from './numerals.js';
import { ball, person } from './figure.js';
import { VENUES, venueOf } from './view/venues.js';

const n1 = (v) => { const r = Math.round(v * 10) / 10; return Object.is(r, -0) ? 0 : r; };
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** t = 0: a, t = 1: b */
const mix = (a, b, t) => { const p = hex(a), q = hex(b); return `#${p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

/** The stage: everything is added from far to near. cam { eye, at, f (focal length in picture widths), x, y (where `at` lands, 0..1) } */
function stage(W, H, cam, R) {
  const F = unit(sub(cam.at, cam.eye)), Rt = unit(cross([0, 1, 0], F)), U = cross(F, Rt), S = cam.f * Math.min(Math.max(W, H * 1.72), H * 2.15), cx = W * (cam.x ?? 0.5), cy = H * (cam.y ?? 0.5), out = [];
  const view = (p) => { const d = sub(p, cam.eye); return [dot(d, Rt), dot(d, U), dot(d, F)]; }, scr = (v) => [cx + (S * v[0]) / v[2], cy - (S * v[1]) / v[2]];
  const P = (x, y, z) => { const v = view([x, y, z]); return scr([v[0], v[1], Math.max(v[2], 0.3)]); }, depth = (x, y, z) => Math.max(0.3, view([x, y, z])[2]), px = (x, y, z) => S / depth(x, y, z);
  const NEAR = 0.6;
  /** 3D polygon -> path data, cut at the camera */
  const D = (pts) => {
    const v = pts.map(view), c = [];
    for (let i = 0; i < v.length; i++) { const a = v[i], b = v[(i + 1) % v.length], ia = a[2] >= NEAR, ib = b[2] >= NEAR; if (ia) c.push(a); if (ia !== ib) { const t = (NEAR - a[2]) / (b[2] - a[2]); c.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); } }
    if (c.length < 3) return '';
    const q = c.map(scr); if (Math.max(...q.map((p) => p[0])) < -4 || Math.min(...q.map((p) => p[0])) > W + 4 || Math.min(...q.map((p) => p[1])) > H + 4) return '';
    return `M${q.map((p) => `${n1(p[0])} ${n1(p[1])}`).join('L')}z`;
  };
  const raw = (s) => { out.push({ s }); };
  /** a filled path; the same ink twice in a row joins the path before */
  const fill = (c, d, o) => { if (!d) return; const l = out[out.length - 1]; if (l && l.c === c && l.o === o) l.d += d; else out.push({ c, o, d }); };
  const poly = (c, pts, o) => fill(c, D(pts), o);
  const line = (c, pts, w, o = 1, cap = 'butt') => raw(`<path d="M${pts.map((p) => P(...p)).map((p) => `${n1(p[0])} ${n1(p[1])}`).join('L')}" fill="none" stroke="${c}" stroke-width="${n1(w)}" stroke-linecap="${cap}"${o < 1 ? ` opacity="${o}"` : ''}/>`);
  const html = () => out.map((l) => l.s ?? `<path fill="${l.c}"${l.o != null && l.o !== 1 ? ` opacity="${l.o}"` : ''} d="${l.d}"/>`).join('');
  return { W, H, R, P, D, px, depth, raw, fill, poly, line, html, S, eye: cam.eye };
}

/* ---------- things that stand on the stage ---------- */
const lit = (c) => mix(c, PAPER, 0.16), dim = (c) => mix(c, INK, 0.46), top = (c) => mix(c, PAPER, 0.3);
const FALL = [-0.62, -0.34];   // where a shadow falls, per metre of height
/** the hard shadow of a block on the ground */
function shade(g, c, pts, h, o) {
  const p = pts.concat(pts.map(([x, z]) => [x + FALL[0] * h, z + FALL[1] * h])).sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o1, a, b) => (a[0] - o1[0]) * (b[1] - o1[1]) - (a[1] - o1[1]) * (b[0] - o1[0]), lo = [], hi = [];
  for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (hi.length > 1 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  g.poly(c, lo.slice(0, -1).concat(hi.slice(0, -1)).map(([x, z]) => [x, 0.01, z]), o);
}
/** A block: x z = its middle, w along x, d along z, y0..y0+h, rot in degrees. win = windows { nx, nz, ny, w, h, y, on, off, lit, warm } */
function block(g, { x, z, w, d, h, y0 = 0, rot = 0, c, win, roof = true, cL, cR, cF, cast }) {
  const a = (rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), at = (u, v) => [x + u * ca - v * sa, z + u * sa + v * ca], C = [at(-w / 2, -d / 2), at(w / 2, -d / 2), at(w / 2, d / 2), at(-w / 2, d / 2)];
  if (cast) shade(g, cast, C, h + y0);
  const faces = [];
  for (let i = 0; i < 4; i++) {
    const A = C[i], B = C[(i + 1) % 4], nx = B[1] - A[1], nz = -(B[0] - A[0]), l = Math.hypot(nx, nz), m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    if ((g.eye[0] - m[0]) * nx + (g.eye[2] - m[1]) * nz <= 0) continue;
    faces.push({ A, B, k: (nx / l) * 0.86 - (nz / l) * 0.5, l, along: i % 2 ? 'z' : 'x', far: Math.hypot(g.eye[0] - m[0], g.eye[2] - m[1]) });
  }
  for (const f of faces.sort((p, q) => q.far - p.far)) {
    const col = f.k > 0.62 ? (cR || lit(c)) : f.k > 0.05 ? (cF || c) : (cL || dim(c));
    g.poly(col, [[f.A[0], y0, f.A[1]], [f.B[0], y0, f.B[1]], [f.B[0], y0 + h, f.B[1]], [f.A[0], y0 + h, f.A[1]]]);
    if (win) windows(g, f, { y0, h, ...win, n: f.along === 'x' ? win.nx : win.nz, dark: f.k <= 0.05 });
  }
  if (roof && g.eye[1] > y0 + h) g.poly(top(c), C.map(([X, Z]) => [X, y0 + h, Z]));
}
/** rows of windows on a wall: each is a pane of flat light */
function windows(g, f, { y0, h, n, ny, w = 0.6, hh = 0.55, foot = 0.08, head = 0.05, share = 0.5, on = PAPER, warm = GOLD, off, dark, skip }) {
  if (!n) return; const L = [], WM = [], O = [], H0 = y0 + h * foot, HH = h * (1 - foot - head) / ny;
  for (let j = 0; j < ny; j++) for (let i = 0; i < n; i++) {
    if (skip && skip(i / n, j)) continue;
    const u0 = (i + 0.5 - w / 2) / n, u1 = (i + 0.5 + w / 2) / n, v0 = H0 + HH * (j + 0.5 - hh / 2), v1 = H0 + HH * (j + 0.5 + hh / 2), q = (u) => [f.A[0] + (f.B[0] - f.A[0]) * u, f.A[1] + (f.B[1] - f.A[1]) * u], a = q(u0), b = q(u1), r = g.R();
    (r < share ? (r < share * 0.16 ? WM : L) : O).push(g.D([[a[0], v0, a[1]], [b[0], v0, b[1]], [b[0], v1, b[1]], [a[0], v1, a[1]]]));
  }
  g.fill(off, O.join('')); g.fill(dark ? mix(on, INK, 0.42) : on, L.join('')); g.fill(dark ? mix(warm, INK, 0.3) : warm, WM.join(''));
}
/** a round crown in three inks, lit from the upper right */
function tree(g, x, z, h, { c = '#0d4a27', trunk = '#2b2a22', cast } = {}) {
  if (cast) shade(g, cast, [[x - h * 0.2, z], [x + h * 0.2, z], [x, z + h * 0.2]], h * 0.9);
  const k = g.px(x, h * 0.6, z), [bx, by] = g.P(x, 0, z), r = h * 0.3 * k, cyy = by - h * 0.66 * k, w = Math.max(1, h * 0.045 * k), R = g.R;
  g.raw(`<path d="M${n1(bx - w)} ${n1(by)}L${n1(bx - w * 0.6)} ${n1(cyy)}h${n1(w * 1.2)}L${n1(bx + w)} ${n1(by)}z" fill="${trunk}"/>`);
  const blobs = Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * 6.283 + R() * 0.5, q = 0.52 + R() * 0.22; return [bx + Math.cos(a) * r * 0.82 * (0.8 + R() * 0.35), cyy + Math.sin(a) * r * 0.78, r * q]; }).concat([[bx, cyy, r * 0.9]]);
  const disc = (l) => l.map(([X, Y, q]) => `M${n1(X - q)} ${n1(Y)}a${n1(q)} ${n1(q)} 0 1 0 ${n1(q * 2)} 0a${n1(q)} ${n1(q)} 0 1 0 ${n1(-q * 2)} 0z`).join('');
  g.fill(dim(c), disc(blobs)); g.fill(c, disc(blobs.map(([X, Y, q]) => [X + r * 0.16, Y - r * 0.15, q * 0.82])));
  g.fill(mix(c, FIELD, 0.34), disc(blobs.filter(([X, Y]) => X - bx > -r * 0.3 && Y - cyy < r * 0.35).map(([X, Y, q]) => [X + r * 0.27, Y - r * 0.28, q * 0.44])));
}
/** a fence of posts, rails and mesh between two points on the ground */
function fence(g, a, b, h, { c = ASH, step = 3, mesh = 0.5, y0 = 0, o = 0.34, post = 1.7 } = {}) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), q = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], n = Math.max(1, Math.round(l / mesh)), m = Math.max(1, Math.round(h / mesh));
  let d = ''; const seg = (p, r) => { const A = g.P(...p), B = g.P(...r); d += `M${n1(A[0])} ${n1(A[1])}L${n1(B[0])} ${n1(B[1])}`; };
  for (let i = 0; i <= n; i++) { const p = q(i / n); if (g.depth(p[0], 1, p[1]) > 1) seg([p[0], y0, p[1]], [p[0], y0 + h, p[1]]); }
  for (let j = 1; j < m; j++) seg([a[0], y0 + (h * j) / m, a[1]], [b[0], y0 + (h * j) / m, b[1]]);
  g.raw(`<path d="${d}" fill="none" stroke="${c}" stroke-width=".7" opacity="${o}"/>`);
  d = ''; const np = Math.max(1, Math.round(l / step)); for (let i = 0; i <= np; i++) { const p = q(i / np); seg([p[0], y0, p[1]], [p[0], y0 + h, p[1]]); } seg([a[0], y0 + h, a[1]], [b[0], y0 + h, b[1]]); if (h > 2.4) seg([a[0], y0 + h / 2, a[1]], [b[0], y0 + h / 2, b[1]]);
  g.raw(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${post}"/>`);
}
/** a mast with its lamps; to = where its beam lands (left x, right x, z) */
function mast(g, x, z, h, { n = 4, m = 2, w = 3.4, to, c = RULE, beam = 0.07, face = 0 } = {}) {
  const lh = w * 0.46;
  if (to) { const A = g.P(x - w / 2, h + lh * 0.2, z), B = g.P(x + w / 2, h + lh, z), C = g.P(to[1], 0, to[2]), E = g.P(to[0], 0, to[2]); g.raw(`<path d="M${n1(A[0])} ${n1(A[1])}L${n1(B[0])} ${n1(B[1])}L${n1(C[0])} ${n1(C[1])}L${n1(E[0])} ${n1(E[1])}z" fill="${PAPER}" opacity="${beam}"/>`); }
  block(g, { x, z, w: 0.42, d: 0.42, h, c, roof: false });
  const dx = Math.cos(face) * w / 2, dz = Math.sin(face) * w / 2, quad = (u0, u1, v0, v1) => g.D([[x + dx * u0, h + lh * v0, z + dz * u0], [x + dx * u1, h + lh * v0, z + dz * u1], [x + dx * u1, h + lh * v1, z + dz * u1], [x + dx * u0, h + lh * v1, z + dz * u0]]);
  g.fill(INK, quad(-1.08, 1.08, -0.08, 1.08)); let d = '';
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) d += quad(-1 + (2 * (i + 0.12)) / n, -1 + (2 * (i + 0.88)) / n, (j + 0.12) / m, (j + 0.88) / m);
  g.fill(PAPER, d);
}
/**
 * People on steps or behind a rail: rows [{ a, b (points x y z), n }], back to front. Far ones are a stroke and a dot, near ones
 * have shoulders, hair and arms that clap or go up.
 */
function crowd(g, rows, inks, share = 0.8) {
  const skin = mix(SKIN, INK, 0.28);
  for (const { a, b, n } of rows) {
    const by = new Map(), arms = new Map(), k = g.px((a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2), near = k > 26, bw = 0.62 * k, hw = 0.36 * k, put = (m, c, d) => m.set(c, (m.get(c) || '') + d); let heads = '', hair = '', hands = '';
    if (bw < 0.7) continue;
    for (let i = 0; i < n; i++) {
      if (g.R() > share) continue; const t = (i + 0.5 + (g.R() - 0.5) * 0.4) / n, mood = g.R(), up = mood < 0.18, p = g.P(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + (up ? 0.1 : 0), a[2] + (b[2] - a[2]) * t);
      if (p[0] < -bw || p[0] > g.W + bw) continue;
      const c = inks[Math.floor(g.R() * inks.length)], x = p[0], y = p[1], q = (X, Y) => `${n1(x + X * k)} ${n1(y + Y * k)}`;
      if (!near) {
        put(by, c, `M${n1(x)} ${n1(y - bw * 0.35)}v${n1(-0.45 * k)}`); heads += `M${n1(x)} ${n1(y - bw * 0.35 - 0.92 * k)}h.01`;
        if (up) put(arms, c, `M${q(-0.24, -0.62)}L${q(-0.44, -1.34)}M${q(0.24, -0.62)}L${q(0.44, -1.34)}`); continue;
      }
      put(by, c, `M${q(-0.36, 0.4)}L${q(-0.39, -0.42)}Q${q(-0.38, -0.66)} ${q(-0.12, -0.72)}L${q(0.12, -0.72)}Q${q(0.38, -0.66)} ${q(0.39, -0.42)}L${q(0.36, 0.4)}z`);
      heads += `M${n1(x)} ${n1(y - 0.9 * k)}h.01`; const s = g.R() < 0.5 ? 1 : -1; hair += `M${q(-0.185, -0.9)}A${n1(0.185 * k)} ${n1(0.19 * k)} 0 0 1 ${q(0.185, -0.9)}Q${q(0.1 * s, -1.0)} ${q(-0.02, -0.98)}Q${q(-0.14, -0.99)} ${q(-0.185, -0.9)}z`;
      if (up) { put(arms, c, `M${q(-0.3, -0.52)}L${q(-0.46, -0.98)}M${q(0.3, -0.52)}L${q(0.46, -0.98)}`); hands += `M${q(-0.46, -0.98)}L${q(-0.44, -1.36)}M${q(0.46, -0.98)}L${q(0.44, -1.36)}`; } else if (mood < 0.4) { hands += `M${q(-0.27, -0.22)}L${q(0.03, -0.44)}M${q(0.27, -0.22)}L${q(-0.03, -0.44)}`; }
    }
    const path = (d, c, w) => (d ? g.raw(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${n1(w)}" stroke-linecap="round" stroke-linejoin="round"/>`) : 0);
    if (near) { for (const [c, d] of by) g.fill(c, d); } else for (const [c, d] of by) path(d, c, bw);
    for (const [c, d] of arms) path(d, c, near ? 0.17 * k : bw * 0.3); path(hands, skin, 0.13 * k); path(heads, skin, near ? 0.35 * k : hw); if (hair) g.fill('#121512', hair);
  }
}
/** steps with people: along x at z, rising away from the pitch. dir 1 = away from the viewer; or along z at x (side) */
function stand(g, { x0, x1, z, n, rise = 0.62, run = 0.95, y = 0.9, c = COAL2, dir = 1, inks, share, per = 1.05, side = 0 }) {
  const at = side ? (u, v, h) => [side + v * dir, h, u] : (u, v, h) => [u, h, z + v * dir], rows = [];
  g.poly(mix(c, INK, 0.35), [at(x0, 0, 0), at(x1, 0, 0), at(x1, 0, y), at(x0, 0, y)]);
  for (let i = 0; i < n; i++) {
    const h = y + i * rise, v0 = i * run, v1 = v0 + run;
    g.poly(i % 2 ? c : mix(c, PAPER, 0.05), [at(x0, v0, h), at(x1, v0, h), at(x1, v1, h), at(x0, v1, h)]); g.poly(mix(c, INK, 0.4), [at(x0, v1, h), at(x1, v1, h), at(x1, v1, h + rise), at(x0, v1, h + rise)]);
    rows.push({ a: at(x0, v0 + run * 0.6, h), b: at(x1, v0 + run * 0.6, h), n: Math.round(Math.abs(x1 - x0) / per) });
  }
  crowd(g, rows.reverse(), inks, share);
}
/** Letters painted on a surface: at(u, v) = the point u and v (in heights of the letters) along and up from where they begin. */
function words(g, c, text, at) {
  let d = '', x = 0, y = 0; const q = (X, Y, X0) => { x = X; y = Y; const p = g.P(...at((X0 + X) / 100, 1 - Y / 100)); return `${n1(p[0])} ${n1(p[1])}`; };
  for (const [X0, path] of numeral(text).parts) for (const m of path.matchAll(/([MLHVQCz])([^MLHVQCz]*)/g)) {
    const v = m[2].trim().split(/\s+/).map(Number); if (m[1] === 'z') { d += 'z'; continue; }
    if (m[1] === 'H') { d += `L${q(v[0], y, X0)}`; continue; } if (m[1] === 'V') { d += `L${q(x, v[0], X0)}`; continue; }
    d += m[1]; for (let i = 0; i < v.length; i += 2) d += `${i ? ' ' : ''}${q(v[i], v[i + 1], X0)}`;
  }
  g.fill(c, d);
}
/** the boards round a pitch: the four labs in ink and pattern, between them the cup's own board */
function boards(g, a, b, { h = 1.05, start = 0, y0 = 0, lab = 3.7, cup = 7.6 } = {}) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, row = ['KH', '', 'SY', 'KL', '', 'PP'], list = []; let sum = 0;
  for (let i = start; sum < l - 1.6; i++) { const w = row[i % 6] ? lab : cup; list.push([row[i % 6], w]); sum += w; }
  const f = l / sum, at = (u, v) => [a[0] + dx * u, y0 + h * v, a[1] + dz * u]; let x = 0;
  for (const [k, w0] of list) {
    const w = w0 * f, u0 = x, q = (c, p, r, t, e, t2 = t, p2 = p) => g.poly(c, [at(u0 + w * p, r), at(u0 + w * t, r), at(u0 + w * t2, e), at(u0 + w * p2, e)]); x += w;
    if (!k) { q(FIELD, 0, 0, 1, 1); for (let i = 0; i < 3; i++) g.poly(INK, [at(u0 + h * (0.3 + i * 0.3), 0.2), at(u0 + h * (0.46 + i * 0.3), 0.2), at(u0 + h * (0.68 + i * 0.3), 0.8), at(u0 + h * (0.52 + i * 0.3), 0.8)]); const n = numeral('LAB FOOTBALL CUP').w / 100, room = w - h * 1.9, t = Math.min(h * 0.6, room / n); if (g.px(...at(u0 + w / 2, 0.5)) * t > 4) words(g, INK, 'LAB FOOTBALL CUP', (u, v) => { const o = u0 + h * 1.55 + (room - n * t) / 2 + u * t; return [a[0] + dx * o, y0 + h * 0.5 + (v - 0.5) * t, a[1] + dz * o]; }); continue; }
    q(LAB[k], 0, 0, 1, 1);
    if (k === 'KH') for (let i = 0; i < 4; i++) q(INK, 0.08 + i * 0.24, 0, 0.18 + i * 0.24, 1);
    if (k === 'SY') { q(INK, 0, 0.2, 1, 0.4); q(INK, 0, 0.6, 1, 0.8); }
    if (k === 'KL') q(INK, 0.3, 0, 0.5, 1, 0.7, 0.5);
    if (k === 'PP') q(INK, 0, 0, 0.5, 1);
  }
  g.poly(PAPER, [at(0, 1), at(l, 1), at(l, 1.07), at(0, 1.07)]);
}
/** the pitch: two mown stripes, the markings, all in perspective */
function pitch(g, V, { L = 44, B = 28, stripes = 8, bare, mark = 1, dirt } = {}) {
  const x0 = -L / 2, z0 = -B / 2, w = L / stripes, th = (x, z, min = 1.5) => Math.max(0.12, min / g.px(x, 0, z)) * mark;
  if (!bare) g.poly(V.shade, [[x0 - 2.4, 0, z0 - 2], [-x0 + 2.4, 0, z0 - 2], [-x0 + 2.4, 0, -z0 + 2], [x0 - 2.4, 0, -z0 + 2]]);
  for (let i = 0; i < stripes; i++) g.poly(i % 2 ? V.b : V.a, [[x0 - 1.6 + (i ? 1.6 : 0) + i * w, 0, z0 - 1.4], [x0 + (i + 1) * w + (i === stripes - 1 ? 1.6 : 0), 0, z0 - 1.4], [x0 + (i + 1) * w + (i === stripes - 1 ? 1.6 : 0), 0, -z0 + 1.4], [x0 - 1.6 + (i ? 1.6 : 0) + i * w, 0, -z0 + 1.4]]);
  const seg = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), N = Math.max(1, Math.ceil(d / 5)); let s = ''; for (let i = 0; i < N; i++) { const p = [a[0] + ((b[0] - a[0]) * i) / N, a[1] + ((b[1] - a[1]) * i) / N], q = [a[0] + ((b[0] - a[0]) * (i + 1)) / N, a[1] + ((b[1] - a[1]) * (i + 1)) / N], tp = th(...p), tq = th(...q), nx = -(q[1] - p[1]) / (d / N), nz = (q[0] - p[0]) / (d / N); s += g.D([[p[0] - nx * tp / 2, 0, p[1] - nz * tp / 2], [q[0] - nx * tq / 2, 0, q[1] - nz * tq / 2], [q[0] + nx * tq / 2, 0, q[1] + nz * tq / 2], [p[0] + nx * tp / 2, 0, p[1] + nz * tp / 2]]); } return s; };
  let d = seg([x0, z0], [-x0, z0]) + seg([-x0, z0], [-x0, -z0]) + seg([-x0, -z0], [x0, -z0]) + seg([x0, -z0], [x0, z0]) + seg([0, z0], [0, -z0]);
  for (const s of [-1, 1]) { const X = s * L / 2, b = s * (L / 2 - 7), zz = 7.6; d += seg([X, -zz], [b, -zz]) + seg([b, -zz], [b, zz]) + seg([b, zz], [X, zz]); }
  const N = 28; for (let i = 0; i < N; i++) { const a = (i / N) * 6.2832, e = ((i + 1) / N) * 6.2832; d += seg([Math.cos(a) * 4.2, Math.sin(a) * 4.2], [Math.cos(e) * 4.2, Math.sin(e) * 4.2]); }
  g.fill(V.line, d, dirt ? 0.72 : 0.92);
  // what the ground is made of
  let t = ''; for (let i = 0; i < (dirt ? 170 : 130); i++) { const x = x0 + g.R() * L, z = z0 + g.R() * B * 0.8, k = g.px(x, 0, z); if (k < 9) continue; const p = g.P(x, 0, z); if (p[0] < 0 || p[0] > g.W || p[1] > g.H) continue; t += dirt ? `M${n1(p[0])} ${n1(p[1])}h${n1(k * (0.1 + g.R() * 0.3))}` : `M${n1(p[0])} ${n1(p[1])}l${n1(k * 0.05)} ${n1(-k * 0.16)}`; }
  g.raw(`<path d="${t}" fill="none" stroke="${mix(V.a, dirt ? INK : PAPER, 0.24)}" stroke-width="1"/>`);
}
/** a goal on the line x = X, open towards the middle */
function goal(g, X, { w = 6, h = 2.3, c = PAPER, net = true, deep = 1.7, cast } = {}) {
  const s = Math.sign(X) || 1, z0 = -w / 2, z1 = w / 2, bk = X + s * deep, k = g.px(X, 1, 0);
  if (cast) shade(g, cast, [[X, z0], [X, z1], [bk, z1], [bk, z0]], h * 0.8);
  if (net) {
    let d = ''; const L = (a, b) => { const p = g.P(...a), q = g.P(...b); d += `M${n1(p[0])} ${n1(p[1])}L${n1(q[0])} ${n1(q[1])}`; };
    for (let i = 0; i <= 14; i++) { const z = z0 + (w * i) / 14; L([X, h, z], [bk, h * 0.9, z]); L([bk, h * 0.9, z], [bk, 0, z]); } for (let j = 0; j < 6; j++) { const y = (h * 0.9 * j) / 6; L([bk, y, z0], [bk, y, z1]); L([X, (h * j) / 6, z0], [bk, y, z0]); L([X, (h * j) / 6, z1], [bk, y, z1]); }
    for (const t of [0.33, 0.66]) L([X + (bk - X) * t, h - h * 0.1 * t, z0], [X + (bk - X) * t, h - h * 0.1 * t, z1]);
    g.raw(`<path d="${d}" fill="none" stroke="${PAPER}" stroke-width=".8" opacity=".42"/>`);
  }
  const wd = Math.max(1.6, 0.16 * k); g.line(INK, [[X, 0, z0], [X, h, z0], [X, h, z1], [X, 0, z1]], wd + 2, 1, 'square'); g.line(c, [[X, 0, z0], [X, h, z0], [X, h, z1], [X, 0, z1]], wd, 1, 'square');
}
/** three slashes on a wall, the cup's mark: x0 y0 = lower left, on the plane z */
function mark(g, x, y, z, s, c = FIELD, n = 3) { for (let i = 0; i < n; i++) g.poly(c, [[x + i * s * 0.62, y, z], [x + (i * 0.62 + 0.34) * s, y, z], [x + (i * 0.62 + 0.34 + 0.44) * s, y + s * 1.2, z], [x + (i * 0.62 + 0.44) * s, y + s * 1.2, z]]); }
/** flat light falling along the /// across the whole picture */
const light = (g, x, w, o = 0.05, c = PAPER) => g.raw(`<path d="M${n1(g.W * x)} 0h${n1(g.W * w)}L${n1(g.W * (x + w) - g.H * 0.3667)} ${g.H}h${n1(-g.W * w)}z" fill="${c}" opacity="${o}"/>`);
const sky = (g, c) => g.raw(`<rect width="${g.W}" height="${g.H}" fill="${c}"/>`);
/** the ground all the way to the horizon */
const earth = (g, c, z1 = 400) => g.poly(c, [[-500, 0, -60], [500, 0, -60], [500, 0, z1], [-500, 0, z1]]);
/** a strip of roofs and lit windows far away */
function city(g, { z = 150, c = '#151a18', c2 = '#1d2421', from = -160, to = 170, h0 = 10, h1 = 34, y = -12, share = 0.35, step = 13 } = {}) {
  for (const [zz, col, k, s] of [[z + 40, c, 1.35, 9], [z, c2, 1, 0]]) for (let x = from + s; x < to; x += step * (0.8 + g.R() * 0.5)) { const w = step * (0.62 + g.R() * 0.5), h = (h0 + g.R() * (h1 - h0)) * k; block(g, { x, z: zz, w, d: 9, h, y0: y, c: col, roof: false, win: { nx: Math.max(2, Math.round(w / 2.4)), nz: 0, ny: Math.max(3, Math.round(h / 3.2)), w: 0.42, hh: 0.4, share, on: mix(PAPER, col, 0.34), warm: mix(GOLD, col, 0.2), off: mix(col, INK, 0.3) } }); }
}

/* ---------- the thirteen ---------- */
const HOME = [PAPER, PAPER2, ASH, FIELD, FIELD2, '#5d655e'], FULL = [PAPER, PAPER2, ASH, FIELD, LAB.KH, LAB.SY, LAB.KL, LAB.PP, '#5d655e'], CALM = [ASH, '#7d857c', '#5d655e', PAPER2, FIELD2];
const NIGHT = '#0c1110', WALL = '#29302b';
const PLACES = {
  // 연구동 앞 잔디밭: daylight, a slab with ribbon windows, old trees, somebody's benches
  lawn: { cam: { eye: [-14, 5.2, -24], at: [4, 3.2, 6], f: 0.8, y: 0.47 }, draw(g, V) {
    sky(g, '#8fb8a0'); light(g, 0.62, 0.2, 0.16); light(g, 0.9, 0.12, 0.12);
    g.raw(`<path d="M${g.W * 0.05} ${g.H * 0.17}h${g.W * 0.2}l${-g.W * 0.03} ${g.H * 0.045}h${-g.W * 0.2}zM${g.W * 0.5} ${g.H * 0.08}h${g.W * 0.15}l${-g.W * 0.025} ${g.H * 0.036}h${-g.W * 0.15}z" fill="${PAPER}" opacity=".5"/>`);
    for (const x of [-34, -27, 36, 45, 54]) tree(g, x, 46 + g.R() * 8, 11 + g.R() * 4, { c: '#2f7a4c' });
    earth(g, '#7f8f7c', 60); block(g, { x: 5, z: 36, w: 46, d: 13, h: 13.5, rot: 5, c: '#39453d', cast: '#66786a', win: { nx: 14, nz: 5, ny: 4, w: 0.84, hh: 0.5, foot: 0.12, share: 0.6, on: '#dfe8dc', off: '#1d2621' } });
    block(g, { x: 24.5, z: 33.6, w: 7, d: 12, h: 18.5, rot: 5, c: '#2f3932', win: { nx: 1, nz: 2, ny: 6, w: 0.5, hh: 0.35, share: 0.7, on: '#dfe8dc', off: '#1d2621' } }); mark(g, 22.4, 13.6, 27.6, 2.2, FIELD);
    block(g, { x: -2, z: 26.4, w: 9, d: 4, h: 0.4, y0: 4, rot: 5, c: '#56635a' }); for (const x of [-5.8, 1.8]) block(g, { x, z: 24.8, w: 0.4, d: 0.4, h: 4, c: '#56635a' });
    pitch(g, V, { L: 34, B: 21, stripes: 6 }); goal(g, 17, { w: 5, h: 2.1, cast: V.shade });
    for (const [x, z, h] of [[33, 24, 11], [23.5, 15, 10.5], [30, 8, 12.5], [-19, 19, 9]]) tree(g, x, z, h, { c: '#155c33', cast: V.shade });
    for (const x of [-9, -3, 3]) { block(g, { x, z: 13.6, w: 3.4, d: 0.7, h: 0.5, c: '#a8875c', cast: V.shade }); }
    crowd(g, [{ a: [-11, 0.4, 13.5], b: [6, 0.4, 13.5], n: 15 }], [PAPER, FIELD, ASH, PAPER2], 0.75);
  } },
  // 기숙사 뒤 흙운동장: two towers of small rooms, brown ground, the last sun
  dirt: { cam: { eye: [12, 5.4, -25], at: [-4, 6, 8], f: 0.74, y: 0.5 }, draw(g, V) {
    sky(g, '#6b5a48'); g.raw(`<rect y="${g.H * 0.24}" width="${g.W}" height="${g.H * 0.16}" fill="#80644a"/><rect y="${g.H * 0.4}" width="${g.W}" height="${g.H * 0.3}" fill="#a57c52"/><circle cx="${g.W * 0.505}" cy="${g.H * 0.36}" r="${g.H * 0.115}" fill="#ffd89a"/>`); light(g, 0.6, 0.18, 0.08);
    earth(g, '#54452f', 80); for (const x of [-46, -39, 30, 38]) tree(g, x, 40, 8, { c: '#4a4a2c' });
    const w = { nx: 9, nz: 5, ny: 9, w: 0.56, hh: 0.5, foot: 0.05, share: 0.62, on: '#f6e7c4', off: '#2a241c' };
    block(g, { x: -25, z: 32, w: 20, d: 12, h: 23, rot: -6, c: '#4b4437', win: w }); block(g, { x: 14, z: 36, w: 20, d: 12, h: 19.5, rot: -6, c: '#544b3b', win: { ...w, ny: 8 } });
    block(g, { x: -25, z: 32, w: 7, d: 6, h: 2.4, y0: 23, rot: -6, c: '#5d5443' }); block(g, { x: 17, z: 36, w: 6, d: 6, h: 2.2, y0: 19.5, rot: -6, c: '#665a46' });
    block(g, { x: -6, z: 33, w: 18, d: 5, h: 4, rot: -6, c: '#6d5f49', win: { nx: 4, nz: 0, ny: 1, w: 0.7, hh: 0.7, share: 1, on: '#f6e7c4', off: INK } });
    fence(g, [-30, 16], [26, 16], 4, { c: '#cdbb98', o: 0.3 }); pitch(g, V, { L: 38, B: 24, stripes: 5, dirt: true }); goal(g, -19, { w: 5.4, h: 2.2, net: false, cast: V.shade, c: PAPER2 });
    // a washing line behind the posts, and those who watch from it
    g.line('#cdbb98', [[4, 2.6, 15], [16, 2.6, 15]], 1.2); for (const [i, c] of [PAPER, LAB.KL, PAPER2, LAB.PP, FIELD].entries()) g.poly(c, [[5 + i * 2.1, 2.55, 15], [6.4 + i * 2.1, 2.55, 15], [6.3 + i * 2.1, 1.2, 15], [5.1 + i * 2.1, 1.2, 15]]);
    crowd(g, [{ a: [-22, 0, 14.6], b: [2, 0, 14.6], n: 19 }], [PAPER, PAPER2, ASH, FIELD, '#8a7a5c'], 0.7);
  } },
  // 체육관 옆 풋살장: inside the cage, the round roof of the gym behind it
  cage: { cam: { eye: [-15.5, 3, -12.5], at: [3, 2.5, 3], f: 0.74, y: 0.55 }, draw(g, V) {
    sky(g, NIGHT); light(g, 0.55, 0.24, 0.05); earth(g, '#1a211d', 90); const z = 21, xs = Array.from({ length: 17 }, (_, i) => -20 + i * 3.2), arc = (x) => 7 + 5.4 * Math.sqrt(Math.max(0, 1 - ((x - 5.6) / 25.8) ** 2));
    g.poly('#26302a', [[-20, 0, z], [31.4, 0, z], ...xs.slice().reverse().map((x) => [x, arc(x), z])]); g.poly('#141a17', [[-20, 0, z], [-20, arc(-20), z], [-20, arc(-20), z + 16], [-20, 0, z + 16]]);
    g.poly(PAPER, [...xs.map((x) => [x, arc(x), z]), ...xs.slice().reverse().map((x) => [x, arc(x) + 0.42, z])]); for (let i = 0; i < 9; i++) g.poly(i % 4 === 2 ? GOLD : '#e8ecd9', [[-14 + i * 4.5, 5.2, z - 0.05], [-10.7 + i * 4.5, 5.2, z - 0.05], [-10.7 + i * 4.5, 7.6, z - 0.05], [-14 + i * 4.5, 7.6, z - 0.05]]);
    g.poly(FIELD, [[-20, 3.5, z - 0.05], [31.4, 3.5, z - 0.05], [31.4, 4.3, z - 0.05], [-20, 4.3, z - 0.05]]); mark(g, 4.2, 8.6, z - 0.06, 2.4, PAPER);
    pitch(g, V, { L: 30, B: 18, stripes: 6 }); crowd(g, [{ a: [-14, 0, 11.4], b: [14, 0, 11.4], n: 26 }], HOME, 0.62);
    for (const x of [-9, 12]) mast(g, x, 10.6, 6.4, { n: 3, m: 1, w: 2.2, to: [x - 8, x + 2, -2], beam: 0.06 });
    fence(g, [-16.5, 10.2], [16.5, 10.2], 5.2, { c: '#c9d2c6', o: 0.36, step: 3.3, mesh: 0.55, post: 2.4 }); goal(g, 15, { w: 3.6, h: 2, cast: V.shade }); fence(g, [16.5, 10.2], [16.5, -10.2], 5.2, { c: '#c9d2c6', o: 0.4, step: 3.4, mesh: 0.55, post: 2.8 });
    boards(g, [-15, 9.8], [15, 9.8], { h: 0.8 });
  } },
  // 학생회관 인조잔디 구장: a glass hall lit from inside, people on its steps
  turf: { cam: { eye: [13, 5.6, -21], at: [-3, 3.6, 8], f: 0.84, y: 0.5 }, draw(g, V) {
    sky(g, '#1c2e2c'); g.raw(`<rect y="${g.H * 0.24}" width="${g.W}" height="${g.H * 0.4}" fill="#2c4a43"/>`); light(g, 0.66, 0.2, 0.07); earth(g, '#26332d', 90); city(g, { z: 120, c: '#1b2b28', c2: '#213430', h0: 12, h1: 26, share: 0.25 });
    block(g, { x: -5, z: 27, w: 46, d: 12, h: 0.9, y0: 12, rot: -4, c: '#dfe3d6', cL: '#9aa297' }); const at = (u) => [-27.4 + u * 44.9, 22.6 - u * 3.13];
    g.poly('#141b18', [[at(0)[0], 0, at(0)[1]], [at(1)[0], 0, at(1)[1]], [at(1)[0], 12, at(1)[1]], [at(0)[0], 12, at(0)[1]]]);
    for (let j = 0; j < 2; j++) for (let i = 0; i < 15; i++) { const a = at((i + 0.08) / 15), b = at((i + 0.92) / 15), y0 = j ? 6.6 : 1.9, y1 = j ? 11.5 : 5.9, c = [PAPER, '#e9ecd8', '#cfd8c4', '#e9ecd8', GOLD, '#8fa394', '#e9ecd8'][(i * 3 + j * 5) % 7]; g.poly(c, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]]); if ((i + j) % 3 === 0) g.poly('#4e5b52', [[a[0] + 0.7, y0, a[1] - 0.05], [a[0] + 1.4, y0, a[1] - 0.05], [a[0] + 1.4, y0 + 1.8, a[1] - 0.05], [a[0] + 0.7, y0 + 1.8, a[1] - 0.05]]); }
    g.poly('#2f3a34', [[at(0)[0], 5.9, at(0)[1] - 0.1], [at(1)[0], 5.9, at(1)[1] - 0.1], [at(1)[0], 6.6, at(1)[1] - 0.1], [at(0)[0], 6.6, at(0)[1] - 0.1]]); for (let i = 0; i < 6; i++) { const p = at(i / 5); block(g, { x: p[0], z: p[1] - 1.6, w: 0.7, d: 0.7, h: 12, c: '#c5ccbd', roof: false }); }
    stand(g, { x0: -24, x1: 15, z: 14.2, n: 4, rise: 0.42, run: 1.1, y: 0.42, c: '#5a665e', inks: HOME, share: 0.5, per: 1.15 }); pitch(g, V, { L: 38, B: 24, stripes: 7 }); goal(g, -19, { cast: V.shade }); boards(g, [-19, 13.4], [19, 13.4], { h: 0.9, start: 2 });
    for (const [x, z, h] of [[23, 17, 9], [-29, 15, 8]]) tree(g, x, z, h, { c: '#14573a', cast: V.shade }); mast(g, 20.5, 13.6, 9, { to: [-6, 8, -2], n: 3 });
  } },
  // 본관 앞 중앙 운동장: the main building with its clock, the red track round the field
  track: { cam: { eye: [0, 15, -46], at: [0, 7.6, 8], f: 0.92, y: 0.47 }, draw(g, V) {
    sky(g, NIGHT); light(g, 0.6, 0.22, 0.05); city(g, { z: 170, h0: 6, h1: 18, share: 0.2 }); earth(g, '#1c231f', 130); const w = { ny: 3, nz: 3, w: 0.46, hh: 0.58, foot: 0.08, share: 0.72, on: '#f3efdc', off: '#141916' };
    for (const x of [-38, -29, 29, 38]) tree(g, x, 33, 11, { c: '#0f4d2b' });
    block(g, { x: -17, z: 38, w: 22, d: 10, h: 11, c: '#454f48', win: { ...w, nx: 10 } }); block(g, { x: 17, z: 38, w: 22, d: 10, h: 11, c: '#454f48', win: { ...w, nx: 10 } }); for (const x of [-17, 17]) g.poly('#c9cfc0', [[x - 11.6, 11, 32.8], [x + 11.6, 11, 32.8], [x + 11, 11.9, 32.8], [x - 11, 11.9, 32.8]]);
    block(g, { x: 0, z: 36, w: 13, d: 10, h: 13.5, c: '#566158', win: { ...w, nx: 3, w: 0.4, hh: 0.62 } }); g.poly('#dfe3d2', [[-7.4, 13.5, 30.8], [7.4, 13.5, 30.8], [0, 17.4, 30.8]]); g.poly('#454f48', [[-4.9, 14.1, 30.7], [4.9, 14.1, 30.7], [0, 16.6, 30.7]]); for (const x of [-5.6, -2.2, 2.2, 5.6]) block(g, { x, z: 30.2, w: 0.9, d: 0.9, h: 13.4, c: '#dfe3d2', roof: false });
    block(g, { x: 0, z: 37, w: 5.4, d: 5.4, h: 7.4, y0: 15, c: '#566158' }); g.poly('#dfe3d2', [[-3.4, 22.4, 34.2], [3.4, 22.4, 34.2], [0, 26.6, 34.2]]); const c = g.P(0, 19.7, 34.2), r = 1.8 * g.px(0, 19.7, 34.2); g.raw(`<circle cx="${n1(c[0])}" cy="${n1(c[1])}" r="${n1(r)}" fill="${PAPER}"/><path d="M${n1(c[0])} ${n1(c[1] - r * 0.66)}V${n1(c[1])}L${n1(c[0] + r * 0.5)} ${n1(c[1] + r * 0.25)}" fill="none" stroke="${INK}" stroke-width="${n1(Math.max(1, r * 0.16))}"/>`);
    // the track: an oval of six lanes
    const oval = (o) => { const p = []; for (let i = 0; i <= 40; i++) { const t = (i / 40) * 6.2832, s = Math.cos(t) > 0 ? 1 : -1; p.push([s * 15 + Math.cos(t) * (19 + o), 0, Math.sin(t) * (19 + o)]); } return p; };
    g.poly('#8f4230', oval(7)); let d = ''; for (const o of [1.4, 2.6, 3.8, 5, 6.2]) { const p = oval(o).map((q) => g.P(...q)); d += `M${p.map((q) => `${n1(q[0])} ${n1(q[1])}`).join('L')}z`; } g.raw(`<path d="${d}" fill="none" stroke="#e8c9b6" stroke-width="1" opacity=".7"/>`); g.poly(mix(V.a, INK, 0.12), oval(0.2));
    crowd(g, [{ a: [-24, 0, 26.6], b: [24, 0, 26.6], n: 46 }, { a: [-24, 0, 27.6], b: [24, 0, 27.6], n: 46 }], HOME, 0.72); boards(g, [-15, 15.4], [15, 15.4], { start: 1 }); pitch(g, V, { L: 42, B: 26, bare: true }); goal(g, -21, { cast: V.shade }); goal(g, 21, { cast: V.shade }); for (const x of [-33, 33]) mast(g, x, 24, 15, { to: [x > 0 ? -4 : -14, x > 0 ? 14 : 4, -4], beam: 0.06 });
  } },
  // 공학관 옥상 구장: a green sheet on a roof, the whole town under it
  roof: { cam: { eye: [-19, 9, -20], at: [3, 1.6, 5], f: 0.82, y: 0.52 }, draw(g, V) {
    sky(g, '#0b1213'); g.raw(`<circle cx="${n1(g.W * 0.2)}" cy="${n1(g.H * 0.16)}" r="${n1(g.H * 0.06)}" fill="${PAPER2}"/><circle cx="${n1(g.W * 0.2 - g.H * 0.022)}" cy="${n1(g.H * 0.16 - g.H * 0.012)}" r="${n1(g.H * 0.052)}" fill="#0b1213"/>`); light(g, 0.62, 0.2, 0.05);
    city(g, { z: 120, y: -60, h0: 50, h1: 82, c: '#101a1b', c2: '#18262a', from: -120, to: 230, share: 0.42, step: 15 }); city(g, { z: 62, y: -60, h0: 46, h1: 62, c: '#1b2a2c', c2: '#213338', from: -60, to: 120, share: 0.5, step: 14 });
    g.poly('#39433d', [[-24, 0, -40], [24, 0, -40], [24, 0, 17], [-24, 0, 17]]); block(g, { x: 0, z: 17, w: 49, d: 0.8, h: 1.2, c: '#6b776f' }); block(g, { x: 24, z: -8, w: 0.8, d: 50, h: 1.2, c: '#6b776f', cL: '#525d56' });
    block(g, { x: -9, z: 14.4, w: 7, d: 3.6, h: 4.2, c: '#66736a', cast: '#262e2a' }); g.poly(GOLD, [[-7.9, 0, 12.55], [-6.4, 0, 12.55], [-6.4, 2.5, 12.55], [-7.9, 2.5, 12.55]]); mark(g, -11.8, 2, 12.54, 1.3, PAPER);
    { const b = g.P(-9, 8.2, 14.4), k = g.px(-9, 8, 14.4); for (const dx of [-1.6, 1.6]) g.line('#7d897f', [[-9 + dx, 4.2, 14.4], [-9 + dx, 6, 14.4]], 2.2); g.raw(`<path d="M${n1(b[0] - 2.2 * k)} ${n1(b[1] - 0.6 * k)}h${n1(4.4 * k)}v${n1(2.9 * k)}h${n1(-4.4 * k)}z" fill="#98a59b"/><path d="M${n1(b[0] - 2.2 * k)} ${n1(b[1] - 0.6 * k)}h${n1(1.9 * k)}v${n1(2.9 * k)}h${n1(-1.9 * k)}z" fill="#5a665e"/><path d="M${n1(b[0] - 2.5 * k)} ${n1(b[1] - 0.6 * k)}L${n1(b[0])} ${n1(b[1] - 1.7 * k)}L${n1(b[0] + 2.5 * k)} ${n1(b[1] - 0.6 * k)}z" fill="#c5cec2"/>`); }
    for (const x of [-2.6, 1]) block(g, { x, z: 14.8, w: 2.6, d: 2, h: 1.7, c: '#7d897f', cast: '#262e2a' }); pitch(g, V, { L: 34, B: 20, stripes: 6 }); goal(g, 17, { w: 4.6, h: 2.1, cast: V.shade }); fence(g, [-4.6, 12.4], [21, 12.4], 4.4, { c: '#c9d2c6', o: 0.3, mesh: 0.7 }); fence(g, [21, 12.4], [21, -12], 4.4, { c: '#c9d2c6', o: 0.34, mesh: 0.7 }); mast(g, 21, 12.6, 9.5, { n: 3, m: 1, w: 3, to: [-6, 9, -3] }); crowd(g, [{ a: [-4, 0, 11.4], b: [18, 0, 11.4], n: 19 }], HOME, 0.5);
  } },
  // 종합운동장 보조 구장: one long stand under a hanging roof, seen along the touchline
  stand: { cam: { eye: [-22, 3.4, -7], at: [3, 4.2, 9], f: 0.78, y: 0.5 }, draw(g, V) {
    sky(g, NIGHT); light(g, 0.3, 0.2, 0.04); earth(g, '#161c19', 120); for (const x of [38, 46, 54]) tree(g, x, 24, 10, { c: '#0d3f24' });
    g.poly('#121715', [[-30, 0, 30], [44, 0, 30], [44, 15, 30], [-30, 15, 30]]); stand(g, { x0: -30, x1: 40, z: 16.5, n: 12, rise: 0.72, run: 0.98, y: 1.5, c: '#3a443d', inks: HOME, share: 0.78 });
    for (let x = -28; x <= 40; x += 8.5) { block(g, { x, z: 28.6, w: 0.6, d: 0.6, h: 14.6, c: '#59655c', roof: false }); g.poly('#59655c', [[x - 0.2, 14, 29], [x + 0.2, 14, 29], [x + 0.2, 13.4, 17], [x - 0.2, 13.4, 17]]); }
    g.poly('#232b26', [[-31, 14.6, 30], [42, 14.6, 30], [42, 13.7, 14.6], [-31, 13.7, 14.6]]); g.poly(PAPER, [[-31, 13.6, 14.6], [42, 13.6, 14.6], [42, 14.5, 14.6], [-31, 14.5, 14.6]]); for (let x = -27; x < 40; x += 5) g.poly('#fff6d8', [[x, 13.55, 15.2], [x + 2.4, 13.55, 15.2], [x + 2.4, 13.6, 16.4], [x, 13.6, 16.4]]);
    pitch(g, V, { L: 46, B: 28 }); goal(g, 23, { cast: V.shade }); boards(g, [-28, 15.3], [28, 15.3], { h: 1 }); mast(g, 30, 13, 19, { n: 4, m: 3, w: 4, to: [-2, 14, -4], beam: 0.08 });
  } },
  // 종합운동장 주경기장: the full bowl from its upper corner
  bowl: { cam: { eye: [-50, 41, -58], at: [2, 1, 3], f: 0.98, y: 0.6 }, draw(g, V) { ring(g, V, { inks: HOME, share: 0.8 }); } },
  // 대학 연합 결승 경기장: the cup stands on the centre spot, four labs in the stands, paper falls
  final: { cam: { eye: [0, 3.4, -24], at: [0, 8.4, 16], f: 0.86, y: 0.5 }, draw(g, V) {
    sky(g, '#0a0f0d'); const x0 = -46, x1 = 46; stand(g, { x0, x1, z: 20, n: 9, rise: 0.75, run: 1, y: 1.6, c: '#2f3832', inks: [PAPER, PAPER2, ASH, FIELD, FIELD2], share: 0.9 }); g.poly(PAPER, [[x0, 9.2, 30], [x1, 9.2, 30], [x1, 10, 30], [x0, 10, 30]]); stand(g, { x0, x1, z: 31, n: 8, rise: 0.95, run: 1.1, y: 10.4, c: '#262e29', inks: CALM, share: 0.85, per: 1.2 });
    // each lab's cloth over its block
    [['KH', -25.5], ['SY', -14.4], ['KL', 5.2], ['PP', 16.3]].forEach(([k, x], i) => { const y = 3.4, h = 5.6, z = 19.8, w = 9.2, q = (c, a, b, e, f, e2 = e, a2 = a) => g.poly(c, [[x + w * a, y + h * b, z], [x + w * e, y + h * b, z], [x + w * e2, y + h * f, z], [x + w * a2, y + h * f, z]]); q(LAB[k], 0, 0, 1, 1); if (i === 0) { q(INK, 0.18, 0, 0.34, 1); q(INK, 0.66, 0, 0.82, 1); } if (i === 1) { q(INK, 0, 0.2, 1, 0.4); q(INK, 0, 0.62, 1, 0.82); } if (i === 2) q(INK, 0.24, 0, 0.44, 1, 0.76, 0.56); if (i === 3) q(INK, 0, 0, 0.5, 1); });
    const arch = (u, y, z) => [u * 62, y - 3.4 + 6 * (1 - u * u), z]; const us = Array.from({ length: 21 }, (_, i) => -1 + i / 10); g.poly('#1a211d', [...us.map((u) => arch(u, 24, 40)), ...us.slice().reverse().map((u) => arch(u, 31, 26))]); g.poly(PAPER, [...us.map((u) => arch(u, 23.2, 26)), ...us.slice().reverse().map((u) => arch(u, 24.3, 26))]); for (let i = 0; i < 20; i++) { const u = -0.95 + i * 0.1, a = arch(u, 21.9, 25.8), b = arch(u + 0.06, 21.9, 25.8); g.poly('#fff6d8', [a, b, [b[0], b[1] + 1, b[2]], [a[0], a[1] + 1, a[2]]]); }
    for (const [a, b, o] of [[0.02, 0.44, 0.1], [0.98, 0.56, 0.1], [0.24, 0.5, 0.08], [0.76, 0.5, 0.08]]) g.raw(`<path d="M${n1(g.W * a - 4)} 0h8L${n1(g.W * b + g.W * 0.07)} ${n1(g.H * 0.86)}h${n1(-g.W * 0.14)}z" fill="${PAPER}" opacity="${o}"/>`);
    earthPitch(g, V); boards(g, [-34, 18.6], [34, 18.6], { h: 1.2, start: 3 }); g.raw(`<path d="M${n1(g.W * 0.485)} 0h${n1(g.W * 0.03)}L${n1(g.W * 0.6)} ${n1(g.H * 0.93)}h${n1(-g.W * 0.2)}z" fill="${PAPER}" opacity=".13"/>`); cup(g, 0, -4, 6.2); let d = ['', '', '']; for (let i = 0; i < 90; i++) { const x = g.R() * g.W, y = g.R() * g.H * 0.8, s = (2 + g.R() * 4) * (g.W / 900); d[i % 3] += `M${n1(x)} ${n1(y)}l${n1(s)} ${n1(s * 0.4)}l${n1(-s * 0.5)} ${n1(s * 0.9)}l${n1(-s)} ${n1(-s * 0.4)}z`; } g.fill(PAPER, d[0]); g.fill(FIELD, d[1]); g.fill(GOLD, d[2]);
  } },
  // 옥상 풋살 코트: a painted court between towers, green lines, a sign that burns all night
  court: { cam: { eye: [15, 6.6, -15.5], at: [-3, 2.2, 4], f: 0.8, y: 0.52 }, draw(g, V) {
    sky(g, '#0a1018'); light(g, 0.6, 0.2, 0.05); city(g, { z: 90, y: -50, h0: 56, h1: 96, c: '#131d2a', c2: '#1b2838', from: -130, to: 120, share: 0.45, step: 15 }); block(g, { x: -24, z: 26, w: 17, d: 12, h: 40, y0: -20, c: '#24344a', win: { nx: 6, nz: 4, ny: 12, w: 0.62, hh: 0.5, share: 0.5, on: '#e6ecdf', off: '#121a26' } });
    for (let i = 0; i < 3; i++) mark(g, -28.4, 9 + i * 0, 19.9, 3.4, FIELD); g.poly('#2b3947', [[-20, 0, -30], [20, 0, -30], [20, 0, 13], [-20, 0, 13]]); block(g, { x: 0, z: 13.2, w: 41, d: 0.7, h: 1, c: '#5d7086' }); block(g, { x: -20.2, z: -8, w: 0.7, d: 43, h: 1, c: '#5d7086', cR: '#7a8da3' });
    pitch(g, { ...V, a: '#20435c', b: '#1c3b52', shade: '#101d28' }, { L: 30, B: 17, stripes: 2, mark: 1.25 }); let j = ''; for (let i = -14; i <= 14; i += 3.5) { const a = g.P(i, 0, -8.5), b = g.P(i, 0, 8.5); j += `M${n1(a[0])} ${n1(a[1])}L${n1(b[0])} ${n1(b[1])}`; } g.raw(`<path d="${j}" stroke="#0f2230" stroke-width="1" opacity=".55"/>`);
    crowd(g, [{ a: [-14, 0, 10.6], b: [16, 0, 10.6], n: 24 }], [PAPER, ASH, FIELD, LAB.PP, PAPER2], 0.55); fence(g, [-17.6, 10], [18, 10], 4.6, { c: '#b9c8d6', o: 0.36, mesh: 0.6 }); goal(g, -15, { w: 3.6, h: 2, cast: '#101d28' }); fence(g, [-17.6, 10], [-17.6, -11], 4.6, { c: '#b9c8d6', o: 0.4, mesh: 0.6, post: 2.4 }); for (const x of [-16, 6]) mast(g, x, 10.6, 7.4, { n: 3, m: 1, w: 2.4, to: [x - 6, x + 7, -4], beam: 0.08 });
  } },
  // 야간 조명 경기: four masts and nothing else, seen through the net
  night: { cam: { eye: [-31, 2.9, 3.4], at: [0, 4.4, -0.4], f: 0.8, y: 0.52 }, draw(g, V) {
    sky(g, '#050908'); earth(g, '#0a120e', 200); for (const s of [-1, 1]) { const rows = [], z = s * 22; for (let i = 0; i < 9; i++) rows.push({ a: [-30, 1.6 + i * 0.8, z + s * i], b: [40, 1.6 + i * 0.8, z + s * i], n: 62 }); g.poly('#0e1713', [[-30, 0, z], [44, 0, z], [44, 10, z + s * 10], [-30, 10, z + s * 10]]); crowd(g, rows.reverse(), ['#24332b', '#2f4337', '#1b2821', '#46584b'], 0.8); }
    g.poly('#0e1713', [[44, 0, -34], [44, 0, 34], [54, 11, 34], [54, 11, -34]]); crowd(g, Array.from({ length: 9 }, (_, i) => ({ a: [44 + i, 1.4 + i * 1.1, -32], b: [44 + i, 1.4 + i * 1.1, 32], n: 58 })).reverse(), ['#2f4337', '#46584b', '#1b2821', PAPER2, FIELD2], 0.78);
    pitch(g, V, { L: 44, B: 28 }); for (const [x, z, h] of [[36, 27, 21], [36, -27, 21], [-4, 25, 19], [-4, -25, 19]]) mast(g, x, z, h, { n: 5, m: 3, w: 5.4, to: [x - 26, x - 6, z * -0.2], beam: 0.12, face: Math.PI / 2 - (z > 0 ? 0.5 : -0.5) });
    boards(g, [43, 22], [43, -22], { h: 1.3, start: 2 }); goal(g, 22, { cast: V.shade }); goal(g, -22, { w: 6.4, h: 2.5, deep: 2.2 });
  } },
  // 개교기념 더비: two camps, cloth and flags from rail to rail
  derby: { cam: { eye: [3.5, 5.8, -23], at: [-0.6, 6.2, 10], f: 0.8, y: 0.5 }, draw(g, V) {
    sky(g, '#23302f'); g.raw(`<rect width="${g.W}" height="${g.H * 0.22}" fill="#33413b"/>`); light(g, 0.55, 0.26, 0.08); const half = (x0, x1, inks) => stand(g, { x0, x1, z: 17, n: 11, rise: 0.74, run: 1, y: 1.6, c: '#39443d', inks, share: 0.93 });
    half(-42, -1, [LAB.KH, LAB.KH, LAB.SY, LAB.SY, INK, PAPER]); half(1, 42, [LAB.KL, LAB.KL, LAB.PP, LAB.PP, INK, PAPER]); g.poly(COAL, [[-1, 0, 17], [1, 0, 17], [1, 10, 28.6], [-1, 10, 28.6]]);
    const cloth = (x, k) => { const y = 3.2, h = 4.6, w = 10, z = 16.8, q = (c, a, b, e, f, e2 = e, a2 = a) => { const wave = (u) => y + 0.35 * Math.sin(u * 7 + x); g.poly(c, [[x + w * a, wave(a) + h * b, z], [x + w * e, wave(e) + h * b, z], [x + w * e2, wave(e2) + h * f, z], [x + w * a2, wave(a2) + h * f, z]]); }; for (let i = 0; i < 6; i++) q(LAB[k], i / 6, 0, (i + 1) / 6 + 0.004, 1); if (k === 'KH') { q(INK, 0.17, 0, 0.32, 1); q(INK, 0.5, 0, 0.65, 1); } if (k === 'SY') for (let i = 0; i < 6; i++) { q(INK, i / 6, 0.2, (i + 1) / 6, 0.42); q(INK, i / 6, 0.64, (i + 1) / 6, 0.86); } if (k === 'KL') q(INK, 0.2, 0, 0.42, 1, 0.8, 0.58); if (k === 'PP') for (let i = 0; i < 3; i++) q(INK, i / 6, 0, (i + 1) / 6, 1); };
    cloth(-24.4, 'KH'); cloth(-12.6, 'SY'); cloth(1.8, 'KL'); cloth(13.4, 'PP');
    const strand = (y, z, n, s) => { const f = (u) => [-38 + u * 76, y - 2.6 * Math.sin(u * Math.PI * 3) ** 2, z]; g.line(ASH, Array.from({ length: 40 }, (_, i) => f(i / 39)), 1); for (let i = 0; i < n; i++) { const a = f((i + 0.1) / n), b = f((i + 0.8) / n); g.poly([LAB.KH, LAB.SY, LAB.KL, LAB.PP, PAPER][(i + s) % 5], [a, b, [(a[0] + b[0]) / 2, Math.min(a[1], b[1]) - 1.5, z]]); } }; strand(15.4, 22, 34, 0); strand(13.6, 14, 26, 2);
    pitch(g, V, { L: 44, B: 27 }); goal(g, -22, { cast: V.shade }); boards(g, [-27, 15.6], [27, 15.6], { h: 1, start: 1 }); for (const [x, y, s, c] of [[-24, 11.5, 1, LAB.KH], [-19, 14, 0.9, LAB.SY], [11, 13.6, 1, LAB.KL], [17, 12, 0.9, LAB.PP], [4, 15.4, 0.8, PAPER]]) { const p = g.P(x, y, 12), k = g.px(x, y, 12) * s; g.raw(`<ellipse cx="${n1(p[0])}" cy="${n1(p[1])}" rx="${n1(0.62 * k)}" ry="${n1(0.76 * k)}" fill="${c}"/><path d="M${n1(p[0])} ${n1(p[1] + 0.76 * k)}l${n1(0.2 * k)} ${n1(1.5 * k)}" stroke="${ASH}" stroke-width="1" fill="none"/><path d="M${n1(p[0] + 0.16 * k)} ${n1(p[1] - 0.42 * k)}a${n1(0.3 * k)} ${n1(0.36 * k)} 0 0 1 ${n1(0.24 * k)} ${n1(0.32 * k)}" stroke="${PAPER}" stroke-width="${n1(0.1 * k)}" fill="none"/>`); }
  } },
  // 명예의 전당 초청전: a stone hall, columns on both sides, gold lines on slate, the cup in its niche
  hall: { cam: { eye: [0, 4, -27], at: [0, 5, 8], f: 0.88, y: 0.47 }, draw(g, V) {
    sky(g, '#141a18'); const Z = 26; g.poly('#2f3833', [[-21, 0, Z], [21, 0, Z], [21, 20, Z], [-21, 20, Z]]); for (const s of [-1, 1]) g.poly(s < 0 ? '#3b463f' : '#1b221f', [[s * 21, 0, -40], [s * 21, 0, Z], [s * 21, 20, Z], [s * 21, 20, -40]]); g.poly('#0f1412', [[-21, 20, -40], [21, 20, -40], [21, 20, Z], [-21, 20, Z]]); for (let z = -20; z < Z; z += 7.6) g.poly('#232b27', [[-21, 19.9, z], [21, 19.9, z], [21, 19.9, z + 2], [-21, 19.9, z + 2]]);
    const niche = Array.from({ length: 13 }, (_, i) => { const a = Math.PI * (i / 12); return [Math.cos(a) * 4.4, 9 + Math.sin(a) * 4.4, Z - 0.1]; }); g.poly('#0e1311', [[-4.4, 2.4, Z - 0.1], [4.4, 2.4, Z - 0.1], ...niche]); g.poly(GOLD, [[-9.6, 14.4, Z - 0.2], [9.6, 14.4, Z - 0.2], [9.6, 14.9, Z - 0.2], [-9.6, 14.9, Z - 0.2]]); g.poly('#d8d6c6', [[-10.6, 14.9, Z - 0.2], [10.6, 14.9, Z - 0.2], [0, 19, Z - 0.2]]); g.poly('#59655c', [[-7.4, 15.4, Z - 0.3], [7.4, 15.4, Z - 0.3], [0, 18.2, Z - 0.3]]); mark(g, -1.35, 15.8, Z - 0.4, 1.3, GOLD); cup(g, 0, Z - 1.5, 6.6, 2.4);
    for (const x of [-7.6, 7.6]) column(g, x, Z - 1.2, 14.4, 0.85); for (const x of [-15.5, 15.5]) { g.poly('#1d2521', [[x - 3, 4, Z - 0.1], [x + 3, 4, Z - 0.1], [x + 3, 11.6, Z - 0.1], [x - 3, 11.6, Z - 0.1]]); g.poly(LAB[x < 0 ? 'KH' : 'KL'], [[x - 2.5, 4.5, Z - 0.2], [x, 4.5, Z - 0.2], [x, 11.1, Z - 0.2], [x - 2.5, 11.1, Z - 0.2]]); g.poly(LAB[x < 0 ? 'SY' : 'PP'], [[x, 4.5, Z - 0.2], [x + 2.5, 4.5, Z - 0.2], [x + 2.5, 11.1, Z - 0.2], [x, 11.1, Z - 0.2]]); }
    earth(g, '#1f2723', Z); pitch(g, { ...V, a: '#3b4841', b: '#33403a' }, { L: 32, B: 24, stripes: 4, mark: 1.15 }); goal(g, -16, { w: 5.6, h: 2.2, c: GOLD }); goal(g, 16, { w: 5.6, h: 2.2, c: GOLD });
    crowd(g, [{ a: [-17, 0, 19], b: [17, 0, 19], n: 30 }, { a: [-17, 0, 20.4], b: [17, 0, 20.4], n: 30 }], [PAPER, ASH, '#7d857c', PAPER2, GOLD], 0.7); for (const z of [21, 13.5, 6, -1.5, -9, -16.5]) for (const s of [-1, 1]) column(g, s * 18.6, z, 20, 1.15);
    for (const [x, w] of [[0.56, 0.1], [0.72, 0.12], [0.9, 0.1]]) light(g, x, w, 0.07);
  } },
};
/** a fluted column on a foot */
function column(g, x, z, h, r) { const b = g.P(x, 0, z), t = g.P(x, h, z), k = g.px(x, h / 2, z), R = r * k, H = b[1] - t[1]; g.raw(`<path d="M${n1(b[0] - R)} ${n1(t[1])}h${n1(R * 2)}v${n1(H)}h${n1(-R * 2)}z" fill="#8d978c"/><path d="M${n1(b[0] + R * 0.1)} ${n1(t[1])}h${n1(R * 0.62)}v${n1(H)}h${n1(-R * 0.62)}z" fill="#dcdccb"/><path d="M${n1(b[0] - R)} ${n1(t[1])}h${n1(R * 0.62)}v${n1(H)}h${n1(-R * 0.62)}z" fill="#4b564e"/><path d="M${n1(b[0] - R * 1.35)} ${n1(b[1] - R * 0.7)}h${n1(R * 2.7)}v${n1(R * 0.8)}h${n1(-R * 2.7)}zM${n1(b[0] - R * 1.35)} ${n1(t[1])}h${n1(R * 2.7)}v${n1(R * 0.7)}h${n1(-R * 2.7)}z" fill="#c5c9b9"/>`); }
/** the cup itself on a plinth of h metres' height: gold, two tones and one hard light */
function cup(g, x, z, h, y0 = 0) {
  const b = g.P(x, y0, z), k = (g.px(x, y0 + h / 2, z) * h) / 100, q = (d, c) => g.raw(`<path transform="translate(${n1(b[0])} ${n1(b[1])}) scale(${Math.round(k * 1000) / 1000})" d="${d}" fill="${c}"/>`);
  q('M-24 0h48v-20h-48z', '#2b342f'); q('M-24-20h48v-4h-48zM4 0h20v-20H4z', '#4b564e'); q('M-30-84c-14 0-13 26 14 28l2-6c-16-2-17-15-9-15zM30-84c14 0 13 26-14 28l-2-6c16-2 17-15 9-15z', '#b98a16'); q('M-14-24h28l-3-6c-5-2-7-6-7-12h-8c0 6-2 10-7 12z', '#b98a16'); q('M-23-92h46c0 26-8 46-23 50-15-4-23-24-23-50z', GOLD); q('M-23-92h13c0 20 3 38 8 49-13-6-21-25-21-49z', '#b98a16'); q('M8-92h9c0 18-3 31-8 39-2-10-1-26-1-39z', '#fff1c4'); q('M-25-96h50v5h-50z', '#ffe08a');
}
function earthPitch(g, V) { g.poly(V.shade, [[-60, 0, -40], [60, 0, -40], [60, 0, 19], [-60, 0, 19]]); pitch(g, V, { L: 60, B: 34, stripes: 10, bare: true }); }
/** the whole bowl: two rings of steps round the pitch, a roof ring with its lamps */
function ring(g, V, { inks, share }) {
  sky(g, NIGHT); const N = 48, at = (i, rx, rz, y) => { const t = (i / N) * 6.2832 - 1.5708, c = Math.cos(t), s = Math.sin(t), e = 0.62; return [Math.sign(c) * Math.abs(c) ** e * rx, y, Math.sign(s) * Math.abs(s) ** e * rz]; }, seg = [];
  for (let i = 0; i < N; i++) { const m = at(i + 0.5, 40, 32, 5); seg.push({ i, d: Math.hypot(m[0] - g.eye[0], m[2] - g.eye[2]) }); } seg.sort((a, b) => b.d - a.d); g.poly('#0f1613', Array.from({ length: N }, (_, i) => at(i, 60, 52, 0)));
  const floor = () => { g.poly(mix(V.shade, INK, 0.2), Array.from({ length: N }, (_, i) => at(i, 29.5, 21, 0))); pitch(g, V, { L: 46, B: 29 }); goal(g, -23, { cast: V.shade }); goal(g, 23, { cast: V.shade }); }; let done = false; const near = seg.length * 0.62;
  seg.forEach(({ i }, k) => {
    if (!done && k > near) { floor(); done = true; }
    const q = (r0, y0, r1, y1, c) => g.poly(c, [at(i, 30 + r0, 21.6 + r0, y0), at(i + 1, 30 + r0, 21.6 + r0, y0), at(i + 1, 30 + r1, 21.6 + r1, y1), at(i, 30 + r1, 21.6 + r1, y1)]), gate = i % 6 === 0;
    q(12, 6.6, 24, 19, '#1c231f'); q(24, 19, 24, 22, '#121715'); q(0, 0, 0, 1.4, [LAB.KH, LAB.SY, LAB.KL, LAB.PP, PAPER][Math.floor(i / 2) % 5]); q(0, 1.4, 11, 7, gate ? '#121715' : '#333d36'); q(11, 7, 12, 9.4, PAPER); q(12, 9.4, 23, 18.6, gate ? '#121715' : '#29322c');
    if (!gate) { const rows = []; for (let r = 0; r < 7; r++) rows.push({ a: at(i, 31 + r * 1.5, 22.6 + r * 1.5, 1.9 + r * 0.76), b: at(i + 1, 31 + r * 1.5, 22.6 + r * 1.5, 1.9 + r * 0.76), n: 4 }); for (let r = 0; r < 7; r++) rows.push({ a: at(i, 43 + r * 1.5, 34.6 + r * 1.5, 9.9 + r * 1.25), b: at(i + 1, 43 + r * 1.5, 34.6 + r * 1.5, 9.9 + r * 1.25), n: 5 }); crowd(g, rows.reverse(), inks, share); }
  });
  if (!done) floor(); seg.forEach(({ i }, k) => { const q = (r0, y0, r1, y1, c, u = 0, v = 1) => g.poly(c, [at(i + u, 30 + r0, 21.6 + r0, y0), at(i + v, 30 + r0, 21.6 + r0, y0), at(i + v, 30 + r1, 21.6 + r1, y1), at(i + u, 30 + r1, 21.6 + r1, y1)]); if (k > seg.length * 0.72) return; q(25, 26, 12, 24.4, i % 2 ? '#202824' : '#262f2a'); q(12, 23.2, 12, 24.5, PAPER); q(12.1, 22.2, 12.1, 23, '#fff6d8', 0.2, 0.8); });
  light(g, 0.36, 0.16, 0.06); light(g, 0.62, 0.2, 0.06);
}

/* ---------- what others call ---------- */
const KEYS = Object.keys(VENUES);
/** A ground as a complete picture (one <svg> string). w h = its format: the camera frames the same scene in any of them. */
export function groundSVG(key, { w = 960, h = 540 } = {}) {
  const k = KEYS.includes(key) ? key : 'night', p = PLACES[k], g = stage(w, h, p.cam, mulberry32(hashStr(`ground:${k}`)));
  p.draw(g, venueOf(k));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">${g.html()}</svg>`;
}
const urls = new Map();
/** An SVG as the address of an image. */
export const asURL = (svg) => `data:image/svg+xml,${encodeURIComponent(svg).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%3A/g, ':').replace(/%2F/g, '/').replace(/%2C/g, ',')}`;
/** The same as an address for <img>, <image> or a background: drawn once per ground and format. */
export function groundURL(key, o = {}) {
  const id = `${key}|${o.w || 960}|${o.h || 540}`;
  if (!urls.has(id)) urls.set(id, asURL(groundSVG(key, o)));
  return urls.get(id);
}
/** Fills its box, cut like a photo. */
export const stadiumArtSVG = (art, { w = 960, h = 540 } = {}) => `<svg class="st-art" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><image href="${groundURL(art, { w, h })}" width="${w}" height="${h}"/></svg>`;

/* ---------- the penalty: the same place seen by the one who takes it ---------- */
/** Where things are in the scene's own units (300 x 200): draft.js and stadium.js move ball and keeper by it. */
export const GOAL_GEOM = {
  view: { w: 300, h: 200 },
  goal: { x0: 66, x1: 234, y0: 52, y1: 118 },
  ball: { x: 150, y: 176, r: 9.5 },
  keeper: { x: 150, y: 90, w: 66, h: 60 },
  aims: [{ x: 98, y: 76 }, { x: 150, y: 68 }, { x: 202, y: 76 }],
};
let penalty = '';
function penaltyURL() {
  if (penalty) return penalty;
  // the camera stands so that a goal of 6 x 2.36 m on z = 0 covers GOAL_GEOM.goal, and the spot lies under the ball
  const W = 900, H = 600, g = stage(W, H, { eye: [0, 2.2, -17.27], at: [0, 2.2, 0], f: 1.4057, y: 0.282 }, mulberry32(77)), V = venueOf('night');
  sky(g, '#0a0f0d'); stand(g, { x0: -20, x1: 20, z: 8.2, n: 8, rise: 0.66, run: 0.95, y: 1.2, c: '#1d2521', inks: ['#5d655e', '#474f49', '#363e38', '#7d857c', '#17803c', ASH], share: 0.86, per: 0.86 });
  g.poly('#111715', [[-20, 5.9, 16], [20, 5.9, 16], [20, 20, 16], [-20, 20, 16]]); earthRows(g, V); boards(g, [-15.2, 5.4], [15.2, 5.4], { h: 1.02, start: 1, lab: 2.6, cup: 6.6 });
  g.poly(V.line, [[-16, 0.01, -0.07], [16, 0.01, -0.07], [16, 0.01, 0.07], [-16, 0.01, 0.07]]);
  const band = (x0, z0, x1, z1, t = 0.055) => { const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz), a = (-dz / l) * t, b = (dx / l) * t; g.poly(V.line, [[x0 - a, 0.01, z0 - b], [x1 - a, 0.01, z1 - b], [x1 + a, 0.01, z1 + b], [x0 + a, 0.01, z0 + b]]); };
  band(-6.4, 0, -6.4, -4.4); band(6.4, 0, 6.4, -4.4); band(-6.45, -4.4, 6.45, -4.4, 0.06);
  // worn earth where keepers stand, and the net: dark behind, so that what is in front of it reads
  const worn = Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * 6.2832, k = 0.86 + 0.28 * ((i * 7) % 5) / 5; return [Math.cos(a) * 2.5 * k, 0.012, -0.3 + Math.sin(a) * 0.62 * k]; }); g.poly('#0b3b1e', worn);
  const w = 3, h = 2.36, d = 1.5; g.poly('#060a08', [[-w, 0, d], [w, 0, d], [w, h, d * 0.55], [-w, h, d * 0.55]], 0.62); g.poly('#0a2416', [[-w, 0.012, 0], [w, 0.012, 0], [w, 0.012, d], [-w, 0.012, d]], 0.75);
  let net = ''; const L = (p, q) => { const a = g.P(...p), b = g.P(...q); net += `M${n1(a[0])} ${n1(a[1])}L${n1(b[0])} ${n1(b[1])}`; };
  for (let i = 0; i <= 26; i++) { const x = -w + (2 * w * i) / 26; L([x, h, 0], [x, h - 0.04, d * 0.55]); L([x, h - 0.04, d * 0.55], [x, 0, d]); } for (let j = 0; j <= 10; j++) { const t = j / 10, y = h * t, z = d - d * 0.45 * t; L([-w, y, z], [w, y, z]); L([-w, y, 0], [-w, y, z]); L([w, y, 0], [w, y, z]); } for (const t of [0.25, 0.5, 0.75]) { L([-w, h, d * 0.55 * t], [w, h, d * 0.55 * t]); L([-w, 0, d * t], [-w, h, d * 0.55 * t]); L([w, 0, d * t], [w, h, d * 0.55 * t]); }
  g.raw(`<path d="${net}" fill="none" stroke="${PAPER}" stroke-width="1.1" opacity=".5"/>`);
  g.raw(`<path d="M${W * 0.56} 0h${W * 0.13}L${n1(W * 0.69 - H * 0.3667)} ${H}h${-W * 0.13}zM${W * 0.8} 0h${W * 0.2}v${n1(H * 0.2)}L${n1(W - H * 0.8 * 0.3667)} ${H}h${-W * 0.2}z" fill="${PAPER}" opacity=".07"/>`);
  const x0 = 198, x1 = 702, y0 = 156, y1 = 354, t = 13; g.raw(`<path d="M${x0 - t} ${y1 + 3}V${y0 - t}H${x1 + t}V${y1 + 3}H${x1}V${y0}H${x0}V${y1 + 3}z" fill="${PAPER}" stroke="${INK}" stroke-width="5" paint-order="stroke"/><path d="M${x0 - t} ${y0 - t}h5V${y1 + 3}h-5zM${x1} ${y0}h5V${y1 + 3}h-5zM${x0} ${y0 - 5}H${x1}v5H${x0}z" fill="${mix(PAPER, INK, 0.2)}"/><path d="M${x0 - t} ${y1 + 3}l-46 14h${t}l46-14zM${x1} ${y1 + 3}l-46 14h${t}l46-14z" fill="${V.shade}"/>`);
  const c = g.P(0, 0, -9); g.raw(`<ellipse cx="${n1(c[0])}" cy="${n1(c[1])}" rx="13" ry="4.500" fill="${PAPER}"/>`);
  penalty = asURL(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g.html()}</svg>`); return penalty;
}
/** turf seen along the pitch: bands across the picture */
function earthRows(g, V) {
  for (let i = 0; i < 9; i++) { const z = 5.4 - i * 2.7; g.poly(i % 2 ? V.b : V.a, [[-40, 0, z], [40, 0, z], [40, 0, Math.max(z - 2.7, -16.4)], [-40, 0, Math.max(z - 2.7, -16.4)]]); }
  let t = ''; for (let i = 0; i < 240; i++) { const z = 4 - g.R() * 14.5, x = (g.R() - 0.5) * 24, p = g.P(x, 0, z), k = g.px(x, 0, z); if (p[0] > 0 && p[0] < g.W && p[1] < g.H) t += `M${n1(p[0])} ${n1(p[1])}l${n1(k * 0.012)} ${n1(-k * 0.045)}`; } g.raw(`<path d="${t}" fill="none" stroke="${mix(V.a, PAPER, 0.26)}" stroke-width="1.3"/>`);
}
/** Penalty scene: <g id="pk-keeper"> and <g id="pk-ball"> carry no transform, the screens move them. */
export function goalSceneSVG({ keeper = 'GK' } = {}) {
  const b = GOAL_GEOM.ball;
  return `<svg class="goal-scene" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200" role="img" aria-label="페널티킥 골대와 골키퍼"><image href="${penaltyURL()}" width="300" height="200"/>`
    + `<g id="pk-keeper">${person('KEEP', { x: 150, y: 119, h: 62, kit: keeper, shadow: '' })}</g>`
    + `<g id="pk-ball"><path d="M${b.x - 1} ${b.y + b.r - 2}l-17 4.600q-4 2.800 3 3.400l15-1.200q8-2 7-6z" fill="${venueOf('night').shade}"/>${ball(b.x, b.y, b.r)}</g></svg>`;
}
