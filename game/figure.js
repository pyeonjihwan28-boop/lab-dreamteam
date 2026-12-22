// figure.js - people and the ball in the pictures of the menus: the same printed bodies as on the cards (poses.js), in a kit.
// Everything is written with its inks inside, so it may stand in an image of its own. The match draws its own (view/figure.js).
// Real colleagues play here: nobody has a face, and everybody has the one skin ink.

import { POSES } from './poses.js';
import { INK, PAPER, FIELD, KEEPER, SKIN, LAB } from './palette.js';

const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
/** Kits as in the match: mine paper with green shorts, a lab in its ink with its pattern on black, a rival's keeper pink. */
export const KITS = {
  DT: { cloth: PAPER, shorts: FIELD, lit: '#f4e3cc' }, GK: { cloth: KEEPER }, ME: { cloth: FIELD },
  KH: { cloth: LAB.KH, mark: 'KH' }, SY: { cloth: LAB.SY, mark: 'SY' }, KL: { cloth: LAB.KL, mark: 'KL' }, PP: { cloth: LAB.PP, mark: 'PP' },
};
/** Where a pose stands in its own frame: the middle between the feet, the line of the soles, and units per metre. */
const FOOT = { KEEP: [625, 1500, 720], JOY: [645, 1662, 700], HI1: [570, 1575, 740], HI2: [700, 1575, 740], DUEL: [610, 1222, 740], MF: [610, 1270, 740], DF6: [600, 1290, 740], MF3: [700, 1240, 740], FW3: [620, 1280, 740] };

/**
 * One man: his soles at (x, y), h = how tall somebody is who stands upright. o.shadow = the ink of his shadow ('' = none).
 * Returns markup for any <svg>.
 */
export function person(pose, { x = 0, y = 0, h = 100, kit = 'DT', shadow = 'rgba(6,8,7,.45)' } = {}) {
  const P = POSES[pose] || POSES.MF, [fx, fy, m] = FOOT[pose] || [625, 1300, 740], K = KITS[kit] || KITS.DT, s = h / (1.82 * m), q = (d, c) => (d ? `<path fill="${c}" d="${d}"/>` : '');
  return `<g transform="translate(${r1(x - fx * s)} ${r1(y - fy * s)}) scale(${r3(s * 1000) / 1000})">${shadow ? q(P.f, shadow) : ''}${q(P.i, INK)}${q(P.c, K.cloth)}${K.mark ? q(P[K.mark], INK) : ''}${K.shorts ? q(P.h, K.shorts) : ''}${q(P.s, SKIN)}${q(P.p, K.lit || PAPER)}${K.shorts ? '' : q(P.g, '#5b635c')}</g>`;
}

const PHI = (1 + Math.sqrt(5)) / 2, VERT = [[0, 1, PHI], [0, 1, -PHI], [0, -1, PHI], [0, -1, -PHI], [1, PHI, 0], [1, -PHI, 0], [-1, PHI, 0], [-1, -PHI, 0], [PHI, 0, 1], [PHI, 0, -1], [-PHI, 0, 1], [-PHI, 0, -1]].map((v) => v.map((c) => c / Math.hypot(1, PHI)));
/** The football: twelve black fields on a paper ball, turned by two angles, its shade towards the lower left. */
export function ball(x, y, r, { a = 0.35, b = 0.5, edge = 0.1 } = {}) {
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), rot = ([X, Y, Z]) => { const x1 = X * ca + Z * sa, z1 = -X * sa + Z * ca; return [x1, Y * cb - z1 * sb, Y * sb + z1 * cb]; };
  const V = VERT.map(rot), on = (p) => `${r1(x + p[0] * r)} ${r1(y - p[1] * r)}`; let d = '', seam = '';
  for (const v of V) {
    const near = V.filter((w) => { const c = v[0] * w[0] + v[1] * w[1] + v[2] * w[2]; return c > 0.3 && c < 0.9; });
    // the corners of a field lie between two neighbouring directions
    const u0 = near[0], e1 = [0, 1, 2].map((i) => u0[i] - v[i] * (v[0] * u0[0] + v[1] * u0[1] + v[2] * u0[2])), l1 = Math.hypot(...e1), E1 = e1.map((c) => c / l1), E2 = [v[1] * E1[2] - v[2] * E1[1], v[2] * E1[0] - v[0] * E1[2], v[0] * E1[1] - v[1] * E1[0]];
    const pt = (ang, rad) => { const c = Math.cos(rad), s = Math.sin(rad); return [0, 1, 2].map((i) => v[i] * c + (E1[i] * Math.cos(ang) + E2[i] * Math.sin(ang)) * s); };
    const ring = Array.from({ length: 20 }, (_, i) => { const k = i / 4, f = k - Math.floor(k), A = pt((Math.floor(k) * 2 + 0) * Math.PI / 5, 0.36), B = pt((Math.floor(k) * 2 + 2) * Math.PI / 5, 0.36), m = A.map((c, j) => c + (B[j] - c) * f), l = Math.hypot(...m); return m.map((c) => c / l); });
    if (v[2] > -0.36) { const vis = ring.map((p) => (p[2] >= 0 ? p : (() => { const l = Math.hypot(p[0], p[1]) || 1; return [p[0] / l, p[1] / l, 0]; })())); if (ring.some((p) => p[2] > 0.02)) d += `M${vis.map(on).join('L')}z`; }
    for (let i = 0; i < 5; i++) { const A = pt(i * 2 * Math.PI / 5, 0.36), B = pt(i * 2 * Math.PI / 5, 0.56); if (A[2] > 0.05 && B[2] > 0.05) seam += `M${on(A)}L${on(B)}`; }
  }
  return `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r * (1 + edge))}" fill="${INK}"/><circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="${PAPER}"/><path d="${seam}" stroke="${INK}" stroke-width="${r1(Math.max(0.4, r * 0.055))}" fill="none"/>`
    + `<path d="M${r1(x - r * 0.72)} ${r1(y - r * 0.69)}A${r1(r)} ${r1(r)} 0 1 0 ${r1(x + r * 0.69)} ${r1(y + r * 0.72)}A${r1(r * 1.16)} ${r1(r * 1.16)} 0 0 1 ${r1(x - r * 0.72)} ${r1(y - r * 0.69)}z" fill="${INK}" opacity=".3"/><path d="${d}" fill="${INK}"/>`;
}
