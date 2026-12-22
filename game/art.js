// art.js - pure functions that return SVG markup strings in the style of the tournament
// poster: neon green #1ed760, near-black #121212, paper #ffffff, dry-brush streaks,
// halftone dots (SVG patterns, never filters), heavy italic type, "///" slashes.
// No DOM access. Every <defs> id is unique per call (counter prefix).
// Players are drawn as faceless silhouettes (SPEC 0 / 5): never add facial features.

import { hashStr, mulberry32, LAB as LABS } from './data.js';
import { INK, PAPER, FIELD, SKIN, LAB } from './palette.js';
import { POSES } from './poses.js';
import { shared } from './sprites.js';

const GREEN = FIELD;
const CHAR = '#2c332e';

const FONT_NUM = 'Barlow Condensed,Arial Narrow,system-ui,sans-serif';
const FONT_KO = 'Gothic A1,system-ui,sans-serif';

let uidN = 0;
const uid = () => `ldt${(++uidN).toString(36)}`;

// 1-decimal number for compact path data.
const f1 = (n) => String(Math.round(n * 10) / 10);
const num = (v, d) => (Number.isFinite(+v) && +v > 0 ? +v : d);
const xe = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeColor = (c, d) => (typeof c === 'string' && /^(#[0-9a-f]{3,8}|[a-z]{3,20}|currentColor)$/i.test(c) ? c : d);

// ---------------------------------------------------------------------------
// Geometry helpers. All shapes are traced counter-clockwise (on screen) so that
// overlapping sub-paths of one <path> union under the nonzero fill rule.
// ---------------------------------------------------------------------------

/** Tapered capsule: circle (ax,ay,ar) to circle (bx,by,br) joined by outer tangents. */
function capsule(ax, ay, ar, bx, by, br) {
  const dx = bx - ax, dy = by - ay;
  const d = Math.hypot(dx, dy) || 0.001;
  const ux = dx / d, uy = dy / d, nx = -uy, ny = ux;
  const s = Math.max(-0.98, Math.min(0.98, (ar - br) / d));
  const c = Math.sqrt(1 - s * s);
  const px = ux * s + nx * c, py = uy * s + ny * c;
  const mx = ux * s - nx * c, my = uy * s - ny * c;
  const la = s > 0 ? 1 : 0, lb = s < 0 ? 1 : 0;
  return `M${f1(ax + ar * px)} ${f1(ay + ar * py)}L${f1(bx + br * px)} ${f1(by + br * py)}`
    + `A${f1(br)} ${f1(br)} 0 ${lb} 0 ${f1(bx + br * mx)} ${f1(by + br * my)}`
    + `L${f1(ax + ar * mx)} ${f1(ay + ar * my)}A${f1(ar)} ${f1(ar)} 0 ${la} 0 ${f1(ax + ar * px)} ${f1(ay + ar * py)}Z`;
}

function circleD(cx, cy, r) {
  return `M${f1(cx + r)} ${f1(cy)}A${f1(r)} ${f1(r)} 0 1 0 ${f1(cx - r)} ${f1(cy)}A${f1(r)} ${f1(r)} 0 1 0 ${f1(cx + r)} ${f1(cy)}Z`;
}

/** A limb chain [[x,y,r], ...] as capsules between consecutive joints. */
function chainD(ch) {
  let d = '';
  for (let i = 0; i < ch.length - 1; i++) d += capsule(ch[i][0], ch[i][1], ch[i][2], ch[i + 1][0], ch[i + 1][1], ch[i + 1][2]);
  return d;
}
const chainsD = (list) => list.map(chainD).join('');

/**
 * One dry-brush spike: sharp at both ends, thickest ~40 % along, ragged edges.
 * (x, y) = start tip, extends `len` along angle `ang` (radians), half-width `w`.
 */
function spike(rng, x, y, len, w, ang) {
  const ca = Math.cos(ang), sa = Math.sin(ang), N = 5;
  const top = [], bot = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const prof = Math.sin(Math.PI * Math.pow(t, 0.72));
    const wt = w * prof * (1 + (rng() - 0.5) * 0.8);
    const wb = w * prof * (1 + (rng() - 0.5) * 0.8);
    const px = x + ca * len * t, py = y + sa * len * t;
    top.push([px - sa * wt, py + ca * wt]);
    bot.push([px + sa * wb, py - ca * wb]);
  }
  let s = `M${f1(top[0][0])} ${f1(top[0][1])}`;
  for (let i = 1; i < top.length; i++) s += `L${f1(top[i][0])} ${f1(top[i][1])}`;
  for (let i = bot.length - 2; i > 0; i--) s += `L${f1(bot[i][0])} ${f1(bot[i][1])}`;
  return `${s}Z`;
}

/**
 * Bundles of spikes (a brush stroke = 1-2 bristles side by side) scattered in a box,
 * centres biased onto the diagonal through the box so the streaks read as one sweep.
 */
function brushPath(rng, o) {
  const { n, x0, x1, y0, y1, ang, len0, len1, w0, w1, diag = 0.6 } = o;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const midY = (y0 + y1) / 2, midX = (x0 + x1) / 2;
  let d = '';
  for (let i = 0; i < n; i++) {
    const cx = x0 + (x1 - x0) * rng();
    const lineY = midY + Math.tan(ang) * (cx - midX);
    const cy = lineY * diag + (y0 + (y1 - y0) * rng()) * (1 - diag);
    const len = len0 + (len1 - len0) * rng();
    const w = w0 + (w1 - w0) * rng();
    const bristles = 1 + Math.floor(rng() * 2);
    for (let b = 0; b < bristles; b++) {
      const off = (b - (bristles - 1) / 2) * w * 2.3 + (rng() - 0.5) * w;
      const l = len * (b === 0 ? 1 : 0.45 + 0.4 * rng());
      const bw = w * (b === 0 ? 1 : 0.3 + 0.35 * rng());
      const shift = (rng() - 0.5) * len * 0.3;
      const sx = cx - ca * (l / 2 + shift) - sa * off;
      const sy = cy - sa * (l / 2 + shift) + ca * off;
      d += spike(rng, sx, sy, l, bw, ang);
    }
  }
  return d;
}

/** Tiny diamond specks (dry-brush spray). */
function specks(rng, n, x0, x1, y0, y1, r0, r1) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const x = x0 + (x1 - x0) * rng(), y = y0 + (y1 - y0) * rng(), r = r0 + (r1 - r0) * rng();
    d += `M${f1(x)} ${f1(y - r)}l${f1(r)} ${f1(r)} ${f1(-r)} ${f1(r)} ${f1(-r)} ${f1(-r)}z`;
  }
  return d;
}

function dotsPattern(id, cell, r, color, rot = 30) {
  return `<pattern id="${id}" width="${cell}" height="${cell}" patternUnits="userSpaceOnUse" patternTransform="rotate(${rot})">`
    + `<circle cx="${f1(cell / 2)}" cy="${f1(cell / 2)}" r="${r}" fill="${color}"/></pattern>`;
}

/** Football: paper ball, black rim, centre pentagon + rim patches. */
function ballSVG(cx, cy, r, sw = 0.9) {
  const pent = [];
  for (let k = 0; k < 5; k++) {
    const a = (-90 + 72 * k) * Math.PI / 180;
    pent.push(`${f1(cx + Math.cos(a) * r * 0.38)} ${f1(cy + Math.sin(a) * r * 0.38)}`);
  }
  let patches = `M${pent.join('L')}Z`;
  for (let k = 0; k < 5; k++) {
    const a = (-54 + 72 * k) * Math.PI / 180, da = 0.3;
    const p = (rr, aa) => `${f1(cx + Math.cos(aa) * r * rr)} ${f1(cy + Math.sin(aa) * r * rr)}`;
    patches += `M${p(1, a - da)}L${p(1, a + da)}L${p(0.76, a + da * 0.55)}L${p(0.76, a - da * 0.55)}Z`;
  }
  return `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="${PAPER}" stroke="${INK}" stroke-width="${sw}"/>`
    + `<path d="${patches}" fill="${INK}"/>`;
}

// ---------------------------------------------------------------------------
// Emblem
// ---------------------------------------------------------------------------

/**
 * Lab badge: one spot ink, one black pattern, one outline shape per lab, so a team is known without its colour.
 * KH shield + stripes, SY roundel + hoops, KL diamond + sash, PP hexagon + halves; DT (my 드림팀) a paper plate with ///.
 * The two letters are drawn only where they reach 13 px (from 44 px; `letters` forces it).
 */
const BADGE = {
  KH: { d: 'M4.400 4.400H35.600V21.500C35.600 29.400 29 34.200 20 37.200C11 34.200 4.400 29.400 4.400 21.500Z', p: 'M11.200 0h4.600v40h-4.600zM24.200 0h4.600v40h-4.600z' },
  SY: { d: 'M37 20A17 17 0 1 0 3 20A17 17 0 1 0 37 20Z', p: 'M0 10.200h40v5h-40zM0 24.800h40v5h-40z' },
  KL: { d: 'M20 2.400L37.600 20L20 37.600L2.400 20Z', p: 'M-2 25.500L25.500 -2L33.500 6L6 33.500Z' },
  PP: { d: 'M11.600 4H28.400L37.400 20L28.400 36H11.600L2.600 20Z', p: 'M20 0h20v40H20z' },
  DT: { d: 'M4 6H36V34H4Z', p: '' },
};
export function emblemSVG(labCode, { size = 28, letters } = {}) {
  const lab = LABS[labCode];
  const s = num(size, 28), code = lab ? labCode : 'DT', color = lab ? lab.color : PAPER, mark = lab ? lab.mark : '';
  const name = lab ? lab.name : '드림팀', g = BADGE[code], id = uid();
  const tx = lab && (letters === undefined ? s >= 44 : letters);
  return `<svg class="emblem emblem-${code}" xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 40 40" role="img" aria-label="${xe(name)}">`
    + `<clipPath id="${id}"><path d="${g.d}"/></clipPath>`
    + `<path d="${g.d}" fill="${color}" stroke="${INK}" stroke-width="4.400" stroke-linejoin="miter"/><g clip-path="url(#${id})">`
    + (g.p ? `<path d="${g.p}" fill="${INK}"/>` : `<path d="M8 29.500l6.900-19h4.700l-6.900 19zM15.600 29.500l6.900-19h4.700l-6.900 19zM23.200 29.500l6.900-19h4.700l-6.900 19z" fill="${INK}"/>`)
    + (tx ? `<path d="M-2 13H42V27.200H-2Z" fill="${INK}"/>` : '')
    + (lab ? `<path d="${g.d}" fill="none" stroke="${color}" stroke-width="5.200" stroke-linejoin="miter"/>` : '')
    + '</g>'
    + (tx ? `<path d="M${code === 'KL' ? 3.4 : 5.2} 13H${code === 'KL' ? 36.6 : 34.8}V27.200H${code === 'KL' ? 3.4 : 5.2}Z" fill="${INK}"/><text x="20" y="24.700" text-anchor="middle" font-family="${FONT_KO}" font-weight="900" font-size="12.600" fill="${color}">${xe(mark)}</text>` : '')
    + '</svg>';
}

// ---------------------------------------------------------------------------
// Poses. Art box is 100 x 88, figure faces right; mirrored by hashStr(person) % 2.
// Joints are [x, y, radius]. far = limbs behind the body, body = torso, head, near
// limbs, shorts; panel = lab-colour shirt (torso); top = near arm over the shirt;
// sleeve = lab-colour short sleeve on the near arm.

/* ---------- the players on the cards ----------
   Every drawing lies in the page once and is shown by <use>: a card costs three nodes, an album of 84 stays light.
   The inks come from the card (cards.css: --p-ink --p-cloth --p-skin --p-lit --p-sheen --p-floor --p-brush --p-rim), the
   lab's colour from the drawing itself (--l). */
/** Which poses a place has. The last list is what only a 레전드 shows. */
const POSE_KEYS = { FW: ['FW', 'FW3', 'FW2'], MF: ['MF', 'MF2', 'MF3', 'MF4'], DF: ['DF', 'DF2', 'DF6', 'DF3', 'DF5'], GK: ['GK', 'GK2', 'GK3'] };
const LEGEND_KEYS = { FW: ['FW4'], DF: ['DF4', 'DF3'] };
/** Neighbours in a squad differ, and so do one player's editions. */
function poseKeyOf(c) {
  const ed = c.edition === 'B' ? 0 : Number(c.edition) || 0, own = c.tier === 'leg' && LEGEND_KEYS[c.pos];
  if (own) return own[ed % own.length];
  const list = POSE_KEYS[c.pos] || POSE_KEYS.MF, m = /-(\d+)$/.exec(String(c.id ?? ''));
  return list[((m ? Number(m[1]) : hashStr(c.person ?? '')) + Math.ceil(ed / 2)) % list.length];
}
const poseBody = (k) => {
  const P = POSES[k];
  return `${P.f ? `<path fill="var(--p-floor,rgba(6,8,7,.4))" d="${P.f}"/>` : ''}${P.b ? `<path fill="var(--p-brush,${INK})" d="${P.b}"/>` : ''}`
    + `<path fill="var(--p-ink,${INK})" stroke="var(--p-rim,none)" stroke-width="var(--p-rim-w,0)" stroke-linejoin="round" paint-order="stroke" d="${P.i}"/>`
    + `<path fill="var(--p-cloth,var(--l,${FIELD}))" d="${P.c}"/><path fill="var(--p-skin,${SKIN})" d="${P.s}"/><path fill="var(--p-lit,${PAPER})" d="${P.p}"/><path fill="var(--p-sheen,#5b635c)" d="${P.g}"/>`;
};
const poseMark = (k, lab) => `<path fill="var(--p-ink,${INK})" d="${POSES[k][lab] || ''}"/>`;
const POSE_BOX = 'viewBox="0 0 1250 1750" preserveAspectRatio="xMidYMin meet" aria-hidden="true" focusable="false"';

/** The player of a card { id, person, edition, pos, lab, tier } in the frame of the card itself (5 : 7), in his lab's shirt. */
export function poseSVG(card) {
  const c = card || {}, k = poseKeyOf(c), lab = LAB[c.lab] ? c.lab : 'KH';
  return `<svg class="pose" style="--l:${LAB[lab]}" ${POSE_BOX}>${shared(`ps-${k}`, () => poseBody(k))}${shared(`ps-${k}-${lab}`, () => poseMark(k, lab))}</svg>`;
}
/** Not in the album yet: the pose of his place as one flat shape. Who he is stays open. */
export function silhouetteSVG({ card = null } = {}) {
  const k = card ? poseKeyOf(card) : 'MF';
  return `<svg class="pose pose-unknown" ${POSE_BOX}>${shared(`ps-${k}-x`, () => `<path fill="var(--p-ink,#3b423c)" d="${POSES[k].i}"/>`)}</svg>`;
}

// ---------------------------------------------------------------------------
// Card back
// ---------------------------------------------------------------------------

/** Card back: black with green "///" slashes and "LAB CUP" type. 100 x 140 (5:7). */
export function cardBackSVG() {
  const id = uid();
  const rng = mulberry32(7331);
  const streak = brushPath(rng, { n: 7, x0: -10, x1: 110, y0: 16, y1: 128, ang: -0.5, len0: 40, len1: 80, w0: 1, w1: 3, diag: 0.45 });
  const slash = (x) => `M${x} 82l13.2-36h8.6l-13.2 36z`;
  return `<svg class="card-back-art" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">`
    + `<defs>${dotsPattern(`${id}d`, 3, 0.8, GREEN, 35)}</defs>`
    + `<rect width="100" height="140" fill="${INK}"/>`
    + `<path d="M-10 104L110 50V80L-10 134Z" fill="url(#${id}d)" opacity="0.2"/>`
    + `<path d="${streak}" fill="${GREEN}" opacity="0.16"/>`
    + `<rect x="5.5" y="5.5" width="89" height="129" rx="5" fill="none" stroke="${GREEN}" stroke-width="0.9" opacity="0.75"/>`
    + `<path d="${slash(24)}${slash(38.5)}${slash(53)}" fill="${GREEN}"/>`
    + `<text x="50" y="104" text-anchor="middle" font-family="${FONT_NUM}" font-weight="900" font-size="18" letter-spacing="0.6" fill="${PAPER}">LAB CUP</text>`
    + `<path d="M30 111.5h40" stroke="${GREEN}" stroke-width="1.6"/>`
    + '</svg>';
}

// ---------------------------------------------------------------------------
// Icons (24 x 24, currentColor; coin is gold with a dark rim)
// ---------------------------------------------------------------------------

const FILL = 'fill="currentColor" stroke="none"';

function gearD() {
  let d = '';
  const n = 8, ro = 9.6, ri = 7.2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const pts = [[a - 0.36, ri], [a - 0.2, ro], [a + 0.2, ro], [a + 0.36, ri]];
    for (const [ang, r] of pts) d += `${d ? 'L' : 'M'}${f1(12 + Math.cos(ang) * r)} ${f1(12 + Math.sin(ang) * r)}`;
  }
  return `${d}Z`;
}

function starD(cx, cy, ro, ri) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? ri : ro, a = (-90 + i * 36) * Math.PI / 180;
    d += `${i ? 'L' : 'M'}${f1(cx + Math.cos(a) * r)} ${f1(cy + Math.sin(a) * r)}`;
  }
  return `${d}Z`;
}

const ICONS = {
  ticket: '<path d="M4 6.5h16V10a2 2 0 0 0 0 4v3.5H4V14a2 2 0 0 0 0-4z"/><path d="M14.5 8v1.6M14.5 11.2v1.6M14.5 14.4V16" stroke-width="1.8"/>',
  charm: `<circle cx="12" cy="7.4" r="3.3" ${FILL}/><circle cx="16.6" cy="12" r="3.3" ${FILL}/><circle cx="7.4" cy="12" r="3.3" ${FILL}/><circle cx="12" cy="16.2" r="3" ${FILL}/><circle cx="12" cy="12" r="2" ${FILL}/><path d="M13.4 17.6c1 2 2.6 3.2 5 3.6"/>`,
  mom: `<path d="M8 2.8l2.6 6.4M16 2.8l-2.6 6.4"/><circle cx="12" cy="15" r="6.4"/><path d="${starD(12, 15.2, 3.4, 1.5)}" ${FILL}/>`,
  pack: '<path d="M5 4.4l1.75 1.5 1.75-1.5 1.75 1.5 1.75-1.5 1.75 1.5 1.75-1.5 1.75 1.5 1.75-1.5v15.2l-1.75-1.5-1.75 1.5-1.75-1.5-1.75 1.5-1.75-1.5-1.75 1.5-1.75-1.5L5 19.6z"/><path d="M8.6 15l2-6M11.6 15l2-6M14.6 15l2-6" stroke-width="1.9"/>',
  album: '<path d="M12 6.4C9.6 4.9 6.6 4.5 3.5 5v13.4c3.1-.5 6.1-.1 8.5 1.4 2.4-1.5 5.4-1.9 8.5-1.4V5c-3.1-.5-6.1-.1-8.5 1.4zM12 6.4v13.4"/>',
  shop: '<path d="M4.6 8.2h14.8l-1.2 12H5.8z"/><path d="M8.8 10.6V7a3.2 3.2 0 0 1 6.4 0v3.6"/>',
  trophy: '<path d="M7 4h10v5.4a5 5 0 0 1-10 0z"/><path d="M7 6H4.2c0 2.6 1.2 4.2 3.3 4.6M17 6h2.8c0 2.6-1.2 4.2-3.3 4.6M12 14.4v3.4M8 20.4h8M9.6 17.8h4.8"/>',
  mission: '<path d="M5.5 21V3.6"/><path d="M5.5 4h12.5l-2.6 4.4 2.6 4.4H5.5" fill="currentColor" fill-opacity=".25"/>',
  calendar: '<rect x="3.6" y="5.2" width="16.8" height="15.2" rx="2.2"/><path d="M3.6 10h16.8M8 3v4.2M16 3v4.2"/><path d="M8.2 14.6l2.2 2.2 4-4" stroke-width="1.9"/>',
  code: '<path d="M20.4 13.3l-7.1 7.1a1.9 1.9 0 0 1-2.7 0L3.2 13V4.2a1 1 0 0 1 1-1H13l7.4 7.4a1.9 1.9 0 0 1 0 2.7z"/><circle cx="8" cy="8" r="1.6" fill="currentColor"/>',
  odds: '<rect x="3.8" y="3.8" width="16.4" height="16.4" rx="3.2"/><g fill="currentColor" stroke="none"><circle cx="8.4" cy="8.4" r="1.5"/><circle cx="15.6" cy="8.4" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="8.4" cy="15.6" r="1.5"/><circle cx="15.6" cy="15.6" r="1.5"/></g>',
  settings: `<path d="${gearD()}"/><circle cx="12" cy="12" r="3"/>`,
  sound: '<path d="M3.8 9.2h3.4l5.2-4.4v14.4l-5.2-4.4H3.8z" fill="currentColor" fill-opacity=".25"/><path d="M15.6 9a4.2 4.2 0 0 1 0 6M18.2 6.4a8 8 0 0 1 0 11.2"/>',
  mute: '<path d="M3.8 9.2h3.4l5.2-4.4v14.4l-5.2-4.4H3.8z" fill="currentColor" fill-opacity=".25"/><path d="M16 9.4l5 5.2M21 9.4l-5 5.2"/>',
  back: '<path d="M19.5 12H5M11 5.6L4.6 12l6.4 6.4"/>',
  spin: `<circle cx="12" cy="13" r="8"/><path d="M12 13l5.2-5.2M12 13H4M12 13l-3.6 7.1" stroke-width="1.8"/><circle cx="12" cy="13" r="1.8" fill="currentColor"/><path d="M9.4 1.8h5.2L12 5.2z" ${FILL}/>`,
  reroll: '<path d="M20 12.4a8 8 0 1 1-2.6-6.6"/><path d="M19.8 3.6v5h-5"/>',
  check: '<path d="M4.8 12.6l4.6 4.6L19.4 7"/>',
  lock: '<rect x="4.8" y="10.6" width="14.4" height="10" rx="2.2"/><path d="M8 10.6V7.8a4 4 0 0 1 8 0v2.8"/><path d="M12 14.4v2.4"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  star: `<path d="${starD(12, 12.6, 9.6, 4.2)}" fill="currentColor" stroke-width="1.6"/>`,
  plus: '<path d="M12 4.8v14.4M4.8 12h14.4"/>',
  image: '<rect x="3.6" y="5" width="16.8" height="14" rx="2"/><circle cx="8.6" cy="9.9" r="1.6"/><path d="M4.2 16.8l4.9-4.4 3.5 3 2.9-2.5 4.3 3.8"/>',
  copy: '<rect x="8.4" y="8.4" width="11.6" height="11.6" rx="2"/><path d="M15.6 8.4V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.6a2 2 0 0 0 2 2h2.4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.4v.1"/>',
  'chev-left': '<path d="M15 5l-7 7 7 7"/>',
  'chev-right': '<path d="M9 5l7 7-7 7"/>',
  play: '<path d="M7.4 4.6v14.8L19.6 12z" fill="currentColor"/>',
  home: '<path d="M3.4 11.2L12 4l8.6 7.2"/><path d="M5.6 9.6V20h4.6v-5.6h3.6V20h4.6V9.6"/>',
  flash: '<path d="M13.4 2.6L4.6 13.8h6.6L10 21.4l9.2-11.6h-6.8z" fill="currentColor" stroke-width="1.4"/>',
  share: '<path d="M12 15V3.6M7.4 8.2L12 3.6l4.6 4.6"/><path d="M5 12.6v6.2a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8v-6.2"/>',
  // 경기장 리그 and the lobby (DEC-0016, 2026-12-19): a stadium bowl, a gift (보상), a record sheet (기록실),
  // a knockout bracket (토너먼트) and a shield (리그)
  stadium: '<path d="M3 13.2c0 2.6 4 4.6 9 4.6s9-2 9-4.6V9.6c0-2.6-4-4.6-9-4.6S3 7 3 9.6z"/><ellipse cx="12" cy="9.8" rx="5.6" ry="2.5"/><path d="M3 9.6v3.6M21 9.6v3.6M12 17.8V20M6.4 16.6l-1 2.2M17.6 16.6l1 2.2"/>',
  gift: '<rect x="3.6" y="8.4" width="16.8" height="4.2" rx="1"/><path d="M5.2 12.6v7.6h13.6v-7.6M12 8.4v11.8"/><path d="M12 8.4C10.6 4.2 6 4.4 6.6 6.8 7 8.2 9.6 8.4 12 8.4zM12 8.4c1.4-4.2 6-4 5.4-1.6-.4 1.4-3 1.6-5.4 1.6z"/>',
  records: '<rect x="4.6" y="3.6" width="14.8" height="17" rx="2"/><path d="M8.4 8.2h7.2M8.4 12h7.2M8.4 15.8h4.2"/>',
  bracket: '<path d="M3 5.4h5v5h4.6M3 10.4h5M3 13.6h5v5H3M8 16.1h4.6v-5.7M12.6 13.2H17"/><path d="M17.4 9.4h3.4v2.6a1.9 1.9 0 0 1-3.8 0zM19.1 13.9v2.3M17.6 17h3" stroke-width="1.7"/>',
  shield: '<path d="M12 3.2l7.4 2.6v5.6c0 4.4-2.9 7.6-7.4 9.4-4.5-1.8-7.4-5-7.4-9.4V5.8z"/><path d="M8.6 11.8l2.4 2.4 4.4-4.6" stroke-width="2"/>',
  // extras (not in the SPEC list): shirt like the poster's squad marks, ball, and cup - the
  // 9경기 시뮬레이션's stepladder (3·4위전 -> 2·3위전 -> 결승전) climbing to a star
  cup: `<path d="M2.8 20.6h4.8v-4.6h4.6v-4.6h4.6"/><path d="${starD(18.9, 5.8, 3.9, 1.7)}" ${FILL}/>`,
  shirt: '<path d="M8.6 3.6L3 6.6l2 4.6 2.2-1V20.4h9.6V10.2l2.2 1 2-4.6-5.6-3a3.4 3.4 0 0 1-6.8 0z" fill="currentColor" stroke-width="1.6"/>',
  ball: `<circle cx="12" cy="12" r="9"/><path d="${(() => { const p = []; for (let k = 0; k < 5; k++) { const a = (-90 + 72 * k) * Math.PI / 180; p.push(`${f1(12 + Math.cos(a) * 3.6)} ${f1(12 + Math.sin(a) * 3.6)}`); } return `M${p.join('L')}Z`; })()}" fill="currentColor" stroke-width="1.2"/>`,
};

const COIN = `<circle cx="12" cy="12" r="10.2" fill="#c99a12" stroke="${INK}" stroke-width="1.5"/>`
  + '<circle cx="12" cy="12" r="7.6" fill="#ffc82e"/>'
  + '<path d="M8.2 15.6l2.4-7.2h1.7l-2.4 7.2zM11.4 15.6l2.4-7.2h1.7l-2.4 7.2z" fill="#a37a06"/>'
  + '<path d="M6.6 9.4a6 6 0 0 1 4-3.2" fill="none" stroke="#fff6c4" stroke-width="1.2" stroke-linecap="round"/>';

export const ICON_NAMES = ['coin', 'ticket', 'charm', 'mom', 'pack', 'album', 'shop', 'trophy', 'mission', 'calendar', 'code', 'odds',
  'settings', 'sound', 'mute', 'back', 'spin', 'reroll', 'check', 'lock', 'close', 'star', 'plus', 'copy', 'info', 'chev-left',
  'chev-right', 'play', 'home', 'flash', 'share', 'cup', 'shirt', 'ball', 'stadium', 'gift', 'records', 'bracket', 'shield'];

/** SVG icon in currentColor ('coin' is gold #ffd23f with a dark rim). */
export function icon(name, { size = 24 } = {}) {
  const s = num(size, 24);
  const head = (cls) => `<svg class="icon icon-${cls}" xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"`;
  if (name === 'coin') return `${head('coin')}>${COIN}</svg>`;
  const known = Object.prototype.hasOwnProperty.call(ICONS, name);
  const body = known ? ICONS[name] : '<circle cx="12" cy="12" r="3" fill="currentColor"/>';
  return `${head(known ? name : 'unknown')} fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" stroke-linejoin="miter">${body}</svg>`;
}

// ---------------------------------------------------------------------------
// 경기장 리그 art (DEC-0016, 2026-12-19): league badges and stadium illustrations, drawn here in the
// poster's own language (flat ink / green / paper shapes, halftone dots) - nothing copied from elsewhere.
// ---------------------------------------------------------------------------

const GOLD = '#ffc82e';
// league 1-5 = the card grades' colours (루키 charcoal, 주전 paper, 에이스 green, 스타 black with a green frame, 레전드 foil)
const LEAGUE_STYLE = [
  { bg: CHAR, ink: PAPER, rim: '#4d4d4d' },
  { bg: PAPER, ink: INK, rim: INK },
  { bg: GREEN, ink: INK, rim: INK },
  { bg: INK, ink: GREEN, rim: GREEN },
  { bg: GREEN, ink: INK, rim: INK, foil: true },
];

/** League badge 1-5: a shield in the grade's colours with the league number and one chevron per league. 48 x 54. */
export function leagueBadgeSVG(lv, { size = 48 } = {}) {
  const n = Math.max(1, Math.min(5, Math.round(Number(lv)) || 1));
  const st = LEAGUE_STYLE[n - 1];
  const w = num(size, 48);
  const h = Math.round(w * 1.125);
  const id = uid();
  const fill = st.foil ? `url(#${id})` : st.bg;
  const defs = st.foil ? `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GREEN}"/><stop offset="1" stop-color="#e6ff4a"/></linearGradient></defs>` : '';
  let chev = '';
  for (let i = 0; i < n; i++) {
    const y = 43.5 - i * 0 + 0;
    const x = 24 - (n - 1) * 3.4 + i * 6.8;
    chev += `<path d="M${f1(x - 2.4)} ${f1(y - 1.6)}L${f1(x)} ${f1(y + 1.4)}L${f1(x + 2.4)} ${f1(y - 1.6)}" fill="none" stroke="${st.ink}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  const star = n === 5 ? `<path d="${starD(24, 9.4, 3.6, 1.6)}" fill="${INK}"/>` : '';
  return `<svg class="lg-badge lg-badge-${n}" xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 48 54" aria-hidden="true" focusable="false">${defs}`
    + `<path d="M24 2.5l19 6v17.6c0 11.4-7.4 19.8-19 25.4C12.400 45.900 5 37.500 5 26.100V8.500z" fill="${fill}" stroke="${st.rim}" stroke-width="2.6" stroke-linejoin="round"/>`
    + `<path d="M9.600 12l14.400-4.500 14.400 4.500" fill="none" stroke="${st.ink}" stroke-opacity=".35" stroke-width="1.4"/>`
    + star
    + (w >= 26 ? `<text x="23.2" y="${n === 5 ? 35.5 : 34}" text-anchor="middle" font-family="${FONT_NUM}" font-weight="900" font-size="${n === 5 ? 22 : 25}" fill="${st.ink}">${n}</text>${chev}`
      : `<path d="${Array.from({ length: n }, (_, i) => `M${f1(24 - n * 3.3 + i * 6.6 + 3.6)} 16h4.200l-7.300 20h-4.200z`).join('')}" fill="${st.ink}"/>`)
    + '</svg>';
}

/**
 * A sealed card pack in its grade's colours (1 루키 charcoal … 5 레전드 foil), 40 x 54: crimped top and bottom edges,
 * the "///" mark and one dot per grade. No text. Fills its box (the lobby's 승리 팩 slots, the tournament rewards).
 */
export function packArtSVG(grade) {
  const n = Math.max(1, Math.min(5, Math.round(Number(grade)) || 1));
  const st = LEAGUE_STYLE[n - 1];
  const id = uid();
  const fill = st.foil ? `url(#${id})` : st.bg;
  const defs = st.foil ? `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GREEN}"/><stop offset="1" stop-color="#e6ff4a"/></linearGradient></defs>` : '';
  let d = 'M4 5.5';
  for (let x = 6; x <= 36; x += 2) d += `L${x} ${x % 4 === 2 ? 3 : 5.5}`;
  d += 'L36 48.5';
  for (let x = 34; x >= 4; x -= 2) d += `L${x} ${x % 4 === 2 ? 51 : 48.5}`;
  d += 'Z';
  let slashes = '';
  for (let i = 0; i < 3; i++) slashes += `<path d="M${f1(11.5 + i * 6)} 33l4.200-14h3.400l-4.200 14z" fill="${st.ink}"/>`;
  let dots = '';
  for (let i = 0; i < 5; i++) dots += `<circle cx="${f1(20 + (i - 2) * 4.6)}" cy="40.500" r="1.350" fill="${st.ink}"${i < n ? '' : ' fill-opacity=".25"'}/>`;
  return `<svg class="pack-art pack-art-${n}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 54" aria-hidden="true" focusable="false">${defs}`
    + `<path d="${d}" fill="${fill}" stroke="${st.rim}" stroke-width="1.6" stroke-linejoin="round"/>`
    + `<path d="M5 9.500h30M5 44.500h30" fill="none" stroke="${st.ink}" stroke-opacity=".3" stroke-width="1.2"/>`
    + `<path d="M5.500 30L22 10h7L5.500 38.500z" fill="${PAPER}" fill-opacity="${n === 2 ? '0' : '.1'}"/>`
    + slashes + dots
    + '</svg>';
}

const STADIUM_ARTS = ['lawn', 'dirt', 'cage', 'turf', 'track', 'roof', 'stand', 'bowl', 'final', 'court', 'night', 'derby', 'hall'];

/** One of our stadium illustrations (160 x 90, fills its box): lawn, dirt, cage, turf, track, roof, stand, bowl, final, court, night, derby, hall. */
export function stadiumArtSVG(art) {
  const a = STADIUM_ARTS.includes(art) ? art : 'lawn';
  const id = uid();
  const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${extra}/>`;
  const windows = (x, y, cols, rows, fill = PAPER, op = 0.55) => {
    let o = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) o += rect(x + c * 5, y + r * 5, 2.6, 2.6, fill, ` opacity="${op}"`);
    return o;
  };
  const mast = (x, top = 10) => `<path d="M${x} 46V${top + 6}" stroke="${PAPER}" stroke-width="1.4"/>${rect(x - 5, top, 10, 6, PAPER)}<path d="M${x - 5} ${top + 3}h10M${x - 1.7} ${top}v6M${x + 1.700} ${top}v6" stroke="${INK}" stroke-width=".7"/>`;
  const crowd = (x0, x1, y0, rows) => {
    let o = '';
    for (let r = 0; r < rows; r++) for (let x = x0 + (r % 2) * 2; x < x1; x += 4) o += `<circle cx="${x}" cy="${y0 + r * 3.6}" r="1.1" fill="${(x + r) % 3 ? PAPER : GREEN}" opacity=".7"/>`;
    return o;
  };

  // sky + halftone
  let sky = INK, ground = GREEN, stripe = '#1bc257', lines = PAPER;
  if (a === 'dirt') { ground = '#bfa873'; stripe = '#b09a66'; lines = PAPER; }
  if (a === 'court') { ground = '#1f2521'; stripe = '#2a2a2a'; lines = GREEN; }
  if (a === 'night') { sky = '#07090a'; ground = '#19b852'; stripe = '#16a549'; }
  if (a === 'hall') { ground = '#3e3e3e'; stripe = '#343434'; lines = GOLD; }
  let out = `<svg class="st-art st-art-${a}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">`
    + `<defs><pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="2.5" cy="2.5" r="1" fill="${GREEN}"/></pattern></defs>`
    + rect(0, 0, 160, 90, sky)
    + `<rect x="0" y="0" width="160" height="48" fill="url(#${id})" opacity=".16"/>`;

  // what stands behind the pitch
  let back = '';
  if (a === 'lawn') {
    back += rect(18, 20, 58, 27, CHAR) + rect(18, 17, 58, 3, PAPER) + windows(23, 25, 10, 3) + rect(86, 28, 34, 19, '#1f2521') + windows(90, 32, 6, 2, GREEN, 0.5)
      + `<circle cx="136" cy="30" r="10" fill="${GREEN}"/><circle cx="128" cy="35" r="6" fill="#1bc257"/>` + rect(134.800, 36, 2.400, 11, CHAR);
  } else if (a === 'dirt') {
    back += rect(30, 8, 40, 39, CHAR) + windows(34, 12, 7, 6) + rect(70, 18, 44, 29, '#1f2521') + windows(74, 22, 8, 4, PAPER, 0.4) + rect(118, 30, 26, 17, CHAR);
  } else if (a === 'cage') {
    back += rect(10, 24, 60, 23, CHAR) + rect(10, 21, 60, 3, GREEN) + rect(76, 30, 70, 17, '#1f2521');
  } else if (a === 'turf') {
    back += rect(0, 30, 160, 17, '#1f2521') + rect(96, 16, 50, 31, CHAR) + windows(100, 20, 9, 4);
    for (let i = 0; i < 4; i++) back += rect(8 + i * 3, 34 + i * 3.2, 46 - i * 3, 3.2, i % 2 ? PAPER : '#cfcbbd');
  } else if (a === 'track') {
    back += rect(40, 14, 80, 33, CHAR) + rect(40, 11, 80, 3, PAPER) + windows(45, 19, 14, 4) + rect(74, 4, 12, 10, CHAR) + `<circle cx="80" cy="9" r="2.6" fill="${PAPER}"/>`;
  } else if (a === 'roof' || a === 'court') {
    for (const [x, w, h] of [[2, 16, 14], [20, 12, 22], [34, 18, 10], [54, 10, 26], [66, 20, 16], [88, 14, 30], [104, 16, 12], [122, 12, 20], [136, 22, 14]]) back += rect(x, 44 - h, w, h, '#1f2521') + windows(x + 2, 46 - h, Math.floor((w - 2) / 5), Math.floor((h - 2) / 5), GREEN, 0.35);
    back += rect(0, 43.500, 160, 3, PAPER) + rect(126, 24, 14, 12, CHAR) + rect(128, 36, 2, 8, CHAR) + rect(136, 36, 2, 8, CHAR);
  } else if (a === 'stand' || a === 'derby') {
    back += `<path d="M14 47V22l132-6v31z" fill="${CHAR}"/>` + rect(10, 14, 140, 4, PAPER, ' transform="rotate(-2.600 80 16)"') + crowd(20, 142, 26, 5);
  } else if (a === 'bowl' || a === 'final' || a === 'night') {
    back += `<path d="M0 47V26c26-10 54-14 80-14s54 4 80 14v21z" fill="${CHAR}"/>` + `<path d="M0 30c26-10 54-14 80-14s54 4 80 14" fill="none" stroke="${PAPER}" stroke-width="1.6"/>` + crowd(8, 154, 30, 4)
      + mast(22, 4) + mast(138, 4);
    if (a !== 'bowl') back += mast(56, 1) + mast(104, 1);
  } else if (a === 'hall') {
    back += rect(24, 10, 112, 5, PAPER) + `<path d="M20 10L80 0l60 10z" fill="${PAPER}"/>`;
    for (let x = 30; x <= 124; x += 13.400) back += rect(x, 15, 5, 32, PAPER) + rect(x - 1.500, 44, 8, 3, '#cfcbbd');
    back += `<path d="${starD(80, 6.6, 3.2, 1.4)}" fill="${INK}"/>`;
  }
  out += back;

  // light cones of the night match
  if (a === 'night') out += `<path d="M22 8L44 88H-6zM138 8l28 80h-50zM56 5l26 83H40zM104 5l16 83H78z" fill="${PAPER}" opacity=".1"/><circle cx="130" cy="-2" r="0" fill="none"/>`;

  // running track
  if (a === 'track') out += `<path d="M2 90L40 44h80l38 46z" fill="${CHAR}"/><path d="M12 90l34-42h68l34 42M22 90l29-38h58l29 38" fill="none" stroke="${PAPER}" stroke-width="1" opacity=".7"/>`;

  // the pitch in perspective, mowing stripes, lines
  const px = a === 'track' ? [34, 126, 106, 54] : [14, 146, 114, 46];
  out += `<path d="M${px[0]} 90L${px[3]} 47h${px[2] - px[3]}L${px[1]} 90z" fill="${ground}"/>`;
  for (let i = 0; i < 4; i++) {
    const y0 = 47 + i * 10.75, y1 = y0 + 5.4;
    const xa = (y) => px[3] - (px[3] - px[0]) * ((y - 47) / 43);
    const xb = (y) => px[2] + (px[1] - px[2]) * ((y - 47) / 43);
    out += `<path d="M${f1(xa(y0))} ${f1(y0)}H${f1(xb(y0))}L${f1(xb(y1))} ${f1(y1)}H${f1(xa(y1))}z" fill="${stripe}"/>`;
  }
  const mid = 80;
  out += `<g fill="none" stroke="${lines}" stroke-width="1.3" stroke-linejoin="round" opacity=".92">`
    + `<path d="M${px[0] + 3} 89L${px[3] + 1.5} 48.500h${px[2] - px[3] - 3}L${px[1] - 3} 89"/>`
    + `<path d="M${f1(px[3] - (px[3] - px[0]) * 0.44)} 66H${f1(px[2] + (px[1] - px[2]) * 0.44)}"/>`
    + `<ellipse cx="${mid}" cy="66" rx="13" ry="4.6"/>`
    + `<path d="M${mid - 12} 48.500l-1.500 5h27l-1.500-5"/>`
    + '</g>'
    + `<path d="M${mid - 6} 48.500v-5h12v5" fill="none" stroke="${PAPER}" stroke-width="1.4"/>`;

  // in front of the pitch
  if (a === 'cage') {
    let net = '';
    for (let x = 6; x <= 154; x += 9.250) net += `<path d="M${f1(x)} 12V90"/>`;
    for (let y = 12; y <= 44; y += 8) net += `<path d="M6 ${y}H154"/>`;
    out += `<g stroke="${PAPER}" stroke-width=".7" opacity=".38">${net}</g>` + rect(4, 10, 152, 2.400, PAPER);
  }
  if (a === 'court') out += rect(0, 80, 160, 2, PAPER, ' opacity=".5"') + `<path d="M0 62h10M150 62h10" stroke="${PAPER}" stroke-width="2"/>`;
  if (a === 'derby') {
    let flags = '';
    for (let i = 0; i < 13; i++) flags += `<path d="M${6 + i * 12} ${f1(6 + Math.sin(i / 2) * 2)}l10 1l-5 9z" fill="${i % 2 ? GREEN : PAPER}"/>`;
    out += flags;
  }
  if (a === 'final') {
    const r = mulberry32(hashStr('final-confetti'));
    for (let i = 0; i < 26; i++) out += rect(f1(r() * 156), f1(r() * 44), 2.600, 2.600, [GREEN, PAPER, GOLD][i % 3], ` transform="rotate(${Math.round(r() * 80)} 80 30)" opacity=".9"`);
    out += `<path d="${starD(80, 8.4, 6.4, 2.8)}" fill="${GOLD}" stroke="${INK}" stroke-width="1"/>`;
  }
  return `${out}</svg>`;
}

// ---------------------------------------------------------------------------
// Decorative brush streaks
// ---------------------------------------------------------------------------

/** Diagonal dry-brush streaks like the poster (for section backgrounds). */
export function brushSVG({ w = 600, h = 200, color = INK } = {}) {
  const W = num(w, 600), H = num(h, 200);
  const col = safeColor(color, INK);
  const rng = mulberry32(hashStr(`brush:${W}x${H}`));
  const n = Math.max(8, Math.min(26, Math.round((W * H) / 5200)));
  const d = brushPath(rng, {
    n, x0: -W * 0.1, x1: W * 1.1, y0: -H * 0.05, y1: H * 1.05, ang: -0.36,
    len0: W * 0.22, len1: W * 0.5, w0: H * 0.012, w1: H * 0.045, diag: 0.35,
  });
  const sp = specks(rng, Math.round(n * 2.6), 0, W, 0, H, H * 0.003, H * 0.011);
  return `<svg class="brush" xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">`
    + `<path d="${d}${sp}" fill="${col}"/></svg>`;
}

// ---------------------------------------------------------------------------
// Pitch (tactics board)
// ---------------------------------------------------------------------------

/** Top-down 7-a-side pitch, viewBox 0 0 100 120, attack end at the top. */
export function pitchSVG() {
  let stripes = '';
  for (let i = 0; i < 10; i += 2) stripes += `M0 ${i * 12}h100v12H0z`;
  const chalk = 'M4 4H96V116H4ZM4 60H96'
    + 'M60.5 60A10.5 10.5 0 1 0 39.5 60A10.5 10.5 0 1 0 60.5 60'
    + 'M26 4V21H74V4M38.5 4V10H61.5V4M42.6 21A8.8 8.8 0 0 0 57.4 21'
    + 'M26 116V99H74V116M38.5 116V110H61.5V116M42.6 99A8.8 8.8 0 0 1 57.4 99'
    + 'M4 6.6A2.6 2.6 0 0 0 6.6 4M93.4 4A2.6 2.6 0 0 0 96 6.6M96 113.4A2.6 2.6 0 0 0 93.4 116M6.6 116A2.6 2.6 0 0 0 4 113.4'
    + 'M43 4V1.4H57V4M43 116V118.6H57V116';
  const spots = circleD(50, 60, 0.9) + circleD(50, 15, 0.75) + circleD(50, 105, 0.75);
  return '<svg class="pitch-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">'
    + '<rect width="100" height="120" fill="#0e100f"/>'
    + `<path d="${stripes}" fill="#14251a" opacity="0.55"/>`
    + `<path d="${chalk}" fill="none" stroke="${PAPER}" stroke-width="1.6" stroke-opacity="0.36" vector-effect="non-scaling-stroke" stroke-linecap="square" stroke-linejoin="miter"/>`
    + `<path d="${spots}" fill="${PAPER}" fill-opacity="0.4"/>`
    + '</svg>';
}

// ---------------------------------------------------------------------------
// Penalty scene
// ---------------------------------------------------------------------------

/**
 * Geometry of goalSceneSVG (viewBox units) for animating #pk-keeper / #pk-ball with CSS
 * transforms (both groups have no transform attribute and use transform-box: fill-box in
 * components.css). aims[i] = a good ball target for aim i (0 left, 1 centre, 2 right).
 */
export const GOAL_GEOM = {
  view: { w: 300, h: 200 },
  goal: { x0: 66, x1: 234, y0: 52, y1: 118 },
  ball: { x: 150, y: 176, r: 9.5 },
  keeper: { x: 150, y: 90, w: 66, h: 60 },
  aims: [{ x: 98, y: 76 }, { x: 150, y: 68 }, { x: 202, y: 76 }],
};

/** Penalty: goal + net + pitch, <g id="pk-keeper"> and <g id="pk-ball"> to move by CSS transform. */
export function goalSceneSVG() {
  const id = uid();
  const rng = mulberry32(2024);
  // Streaks only above and beside the goal mouth (the keeper is black too).
  const sk = brushPath(rng, { n: 6, x0: -20, x1: 320, y0: 0, y1: 42, ang: -0.3, len0: 60, len1: 130, w0: 1.4, w1: 4.2, diag: 0.2 })
    + brushPath(rng, { n: 2, x0: -10, x1: 58, y0: 50, y1: 112, ang: -0.3, len0: 40, len1: 60, w0: 1.2, w1: 3, diag: 0 })
    + brushPath(rng, { n: 2, x0: 244, x1: 310, y0: 50, y1: 112, ang: -0.3, len0: 40, len1: 60, w0: 1.2, w1: 3, diag: 0 });
  const sp = specks(rng, 30, 0, 300, 0, 112, 0.4, 1.3);
  // Perspective mowing stripes on the turf.
  let stripes = '';
  const ys = [118, 128, 141, 157, 177, 200];
  for (let i = 0; i < ys.length - 1; i += 2) stripes += `M0 ${ys[i]}H300V${ys[i + 1]}H0Z`;
  const chalk = 'M0 118.5H300M28 118.5L14 136H286L272 118.5M0 152H300'
    + 'M118 152A40 15 0 0 0 182 152';
  // Keeper (front view, ready stance), absolute coordinates, no transform attribute.
  const KT = { h: [150, 100], s: [150, 77.5], wh: 9, ww: 8, ws: 11.5 };
  const kBody = circleD(150, 67.8, 7.2) + circleD(150, 66.4, 6.8)
    + chainD([[150, 73.5, 3.8], [150, 78, 3.8]])
    + torsoD(KT)
    + chainD([[150, 99, 9.6], [150, 103.5, 9.2]])
    + chainD([[144.6, 103, 5.6], [137.6, 110.6, 4.1], [135.4, 116.2, 2.7], [129.8, 117.4, 2.3]])
    + chainD([[155.4, 103, 5.6], [162.4, 110.6, 4.1], [164.6, 116.2, 2.7], [170.2, 117.4, 2.3]])
    + chainD([[140.4, 80.6, 4.0], [129.2, 87.4, 3.2], [122.8, 80.6, 2.6]])
    + chainD([[159.6, 80.6, 4.0], [170.8, 87.4, 3.2], [177.2, 80.6, 2.6]]);
  const kPanel = torsoD(KT, 2.4, 3.4, true);
  const ball = ballSVG(GOAL_GEOM.ball.x, GOAL_GEOM.ball.y, GOAL_GEOM.ball.r, 1.4);
  const slash = (x) => `M${x} 30l6.4-16h4.6l-6.4 16z`;
  return `<svg class="goal-scene" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200" role="img" aria-label="페널티킥 골대와 골키퍼">`
    + `<defs>${dotsPattern(`${id}d`, 4.2, 1, INK)}`
    + `<pattern id="${id}n" width="7" height="7" patternUnits="userSpaceOnUse"><path d="M0 3.5L3.5 0L7 3.5L3.5 7Z" fill="none" stroke="${INK}" stroke-width="0.6" stroke-opacity="0.5"/></pattern></defs>`
    + `<rect width="300" height="120" fill="${GREEN}"/>`
    + `<path d="M-10 120L310 0V60L-10 150Z" fill="url(#${id}d)" opacity="0.2"/>`
    + `<path d="${sk}${sp}" fill="${INK}" opacity="0.92"/>`
    // banner
    + `<path d="M0 10H176L167 34H0Z" fill="${INK}"/>`
    + `<path d="${slash(8)}${slash(17)}${slash(26)}" fill="${GREEN}"/>`
    + `<text x="40" y="28" font-family="${FONT_NUM}" font-weight="900" font-size="15" letter-spacing="0.4" fill="${GREEN}">LAB FOOTBALL CUP</text>`
    // turf
    + `<rect y="118" width="300" height="82" fill="#0e100f"/>`
    + `<path d="${stripes}" fill="#16281b" opacity="0.8"/>`
    + `<path d="${chalk}" fill="none" stroke="${GREEN}" stroke-width="1.6" stroke-opacity="0.85"/>`
    + `<ellipse cx="150" cy="179" rx="2.4" ry="1" fill="${GREEN}" opacity="0.9"/>`
    // goal mouth: shaded net with depth lines
    + `<rect x="66" y="52" width="168" height="66" fill="#3fcf37"/>`
    + `<path d="M66 52L80 64H220L234 52Z" fill="${INK}" opacity="0.18"/>`
    + `<rect x="66" y="52" width="168" height="66" fill="url(#${id}n)"/>`
    + `<path d="M80 64V117M220 64V117M80 64H220" fill="none" stroke="${INK}" stroke-width="0.9" stroke-opacity="0.45"/>`
    // posts and crossbar (paper with a black edge)
    + `<path d="M60 118V46H240V118H234V52H66V118Z" fill="${PAPER}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`
    + `<ellipse cx="150" cy="118" rx="26" ry="2.6" fill="${INK}" opacity="0.35"/>`
    // keeper
    + `<g id="pk-keeper"><path d="${kBody}" fill="${GREEN}" stroke="${GREEN}" stroke-width="2.4" stroke-linejoin="round"/>`
    + `<path d="${kBody}" fill="${INK}"/>`
    + `<path d="${kPanel}" fill="${PAPER}" stroke="${PAPER}" stroke-width="1.6" stroke-linejoin="round"/>`
    + `<circle cx="121.8" cy="78.8" r="4.5" fill="${PAPER}" stroke="${INK}" stroke-width="1.4"/>`
    + `<circle cx="178.2" cy="78.8" r="4.5" fill="${PAPER}" stroke="${INK}" stroke-width="1.4"/></g>`
    // ball on the spot
    + `<g id="pk-ball"><ellipse cx="150" cy="185.2" rx="9" ry="2.4" fill="#000" opacity="0.45"/>${ball}</g>`
    + '</svg>';
}

const MENU_ARTS = ['records', 'shop', 'bestxi', 'album', 'trade', 'friends', 'tour', 'gift', 'mission', 'online'];

/**
 * One of the lobby's menu illustrations (160 x 90, fills its box like stadiumArtSVG): records (a podium
 * and a cup), shop (card packs and coins), bestxi (a tactics board), album (a wall of cards), trade (two
 * cards changing hands), tour (a bracket around the cup), gift (a present and coins), mission (a checklist). The user's "다른 메인 메뉴 버튼도 텍스트랑이미지 공존하게".
 */
export function menuArtSVG(kind) {
  const k = MENU_ARTS.includes(kind) ? kind : 'records';
  const id = uid();
  const rect = (x, y, w, h, fill, extra = '') => `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" fill="${fill}"${extra}/>`;
  const cup = (cx, top, s, fill) => `<g fill="${fill}">`
    + `<path d="M${f1(cx - 9 * s)} ${f1(top)}h${f1(18 * s)}v${f1(6 * s)}a${f1(9 * s)} ${f1(9 * s)} 0 0 1 ${f1(-18 * s)} 0z"/>`
    + rect(cx - 1.6 * s, top + 14 * s, 3.2 * s, 7 * s, fill) + rect(cx - 7 * s, top + 21 * s, 14 * s, 3.4 * s, fill)
    + `<path d="M${f1(cx - 9 * s)} ${f1(top + 2 * s)}h${f1(-4 * s)}v${f1(3 * s)}a${f1(5 * s)} ${f1(5 * s)} 0 0 0 ${f1(5 * s)} ${f1(5 * s)}M${f1(cx + 9 * s)} ${f1(top + 2 * s)}h${f1(4 * s)}v${f1(3 * s)}a${f1(5 * s)} ${f1(5 * s)} 0 0 1 ${f1(-5 * s)} ${f1(5 * s)}" fill="none" stroke="${fill}" stroke-width="${f1(1.9 * s)}"/>`
    + '</g>';
  // a small player card: a head and shoulders over a name bar
  const card = (x, y, w, h, bg, ink, rot = 0, frame = '') => `<g${rot ? ` transform="rotate(${rot} ${f1(x + w / 2)} ${f1(y + h / 2)})"` : ''}>`
    + rect(x, y, w, h, bg, ` rx="2.6"${frame ? ` stroke="${frame}" stroke-width="1.3"` : ''}`)
    + `<circle cx="${f1(x + w / 2)}" cy="${f1(y + h * 0.36)}" r="${f1(w * 0.19)}" fill="${ink}" opacity=".85"/>`
    + `<path d="M${f1(x + w * 0.2)} ${f1(y + h * 0.76)}a${f1(w * 0.3)} ${f1(w * 0.3)} 0 0 1 ${f1(w * 0.6)} 0z" fill="${ink}" opacity=".85"/>`
    + rect(x + w * 0.18, y + h * 0.84, w * 0.64, h * 0.06, ink, ' opacity=".55"')
    + '</g>';
  const coin = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${GOLD}"/><circle cx="${cx}" cy="${cy}" r="${f1(r * 0.62)}" fill="none" stroke="${INK}" stroke-opacity=".45" stroke-width="${f1(r * 0.16)}"/>`;
  const pack = (x, y, w, h, fill, rot) => `<g transform="rotate(${rot} ${f1(x + w / 2)} ${f1(y + h / 2)})">`
    + rect(x, y, w, h, fill, ' rx="2"') + rect(x, y, w, 4.5, INK, ' opacity=".28"') + rect(x, y + h - 4.5, w, 4.5, INK, ' opacity=".28"')
    + `<path d="${starD(x + w / 2, y + h * 0.44, w * 0.26, w * 0.11)}" fill="${INK}"/>`
    + rect(x + w * 0.2, y + h * 0.7, w * 0.6, 2.6, INK, ' opacity=".7"')
    + '</g>';

  let out = `<svg class="mn-art mn-art-${k}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">`
    + `<defs><pattern id="${id}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="2.5" cy="2.5" r="1" fill="${GREEN}"/></pattern></defs>`
    + rect(0, 0, 160, 90, INK)
    + `<rect x="0" y="0" width="160" height="90" fill="url(#${id})" opacity=".14"/>`;

  if (k === 'records') {
    out += rect(0, 78, 160, 12, '#1d211e')
      + rect(42, 56, 25, 34, CHAR) + rect(42, 56, 25, 2.6, PAPER)
      + rect(67.5, 44, 25, 46, '#3e3e3e') + rect(67.5, 44, 25, 2.6, GOLD)
      + rect(93, 63, 25, 27, CHAR) + rect(93, 63, 25, 2.6, PAPER)
      + cup(80, 14, 1.12, GOLD)
      + `<g font-family="${FONT_NUM}" font-weight="900" font-size="17" text-anchor="middle" fill="${PAPER}"><text x="54.5" y="78">2</text><text x="80" y="70" fill="${GOLD}">1</text><text x="105.5" y="82">3</text></g>`
      + `<path d="${starD(24, 26, 5.4, 2.3)}" fill="${GREEN}" opacity=".85"/><path d="${starD(136, 22, 4.4, 1.9)}" fill="${GREEN}" opacity=".85"/><path d="${starD(128, 44, 2.8, 1.2)}" fill="${PAPER}" opacity=".7"/><path d="${starD(32, 48, 2.8, 1.2)}" fill="${PAPER}" opacity=".7"/>`;
  } else if (k === 'shop') {
    out += rect(0, 76, 160, 14, '#1d211e')
      + pack(44, 18, 30, 54, GREEN, -8) + pack(84, 16, 30, 56, PAPER, 7)
      + coin(128, 66, 10) + coin(30, 70, 7.5) + coin(140, 46, 5);
  } else if (k === 'bestxi') {
    out += rect(26, 8, 108, 74, '#141414', ` rx="3" stroke="${GREEN}" stroke-width="1.4"`)
      + `<g fill="none" stroke="${GREEN}" stroke-width="1.2" opacity=".8"><path d="M80 8v74M26 27h15v36h-15M134 27h-15v36h15"/><circle cx="80" cy="45" r="10"/></g>`;
    for (const [x, y] of [[35, 45], [56, 22], [56, 45], [56, 68], [84, 30], [84, 60]]) out += `<circle cx="${x}" cy="${y}" r="4" fill="${PAPER}"/>`;
    out += `<circle cx="110" cy="45" r="7.5" fill="${INK}" stroke="${GOLD}" stroke-width="1.4"/><path d="${starD(110, 45.3, 5.2, 2.2)}" fill="${GOLD}"/>`;
  } else if (k === 'album') {
    const row = [[PAPER, INK, ''], [GREEN, INK, ''], [CHAR, PAPER, ''], [INK, PAPER, GREEN]];
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        const x = 21 + c * 31, y = 8 + r * 40;
        if (r === 1 && c === 3) {
          out += rect(x, y, 25, 34, 'none', ` rx="2.6" stroke="${PAPER}" stroke-opacity=".55" stroke-width="1.2" stroke-dasharray="3 2.4"`)
            + `<text x="${x + 12.5}" y="${y + 23}" text-anchor="middle" font-family="${FONT_NUM}" font-weight="900" font-size="18" fill="${PAPER}" opacity=".7">?</text>`;
        } else {
          const [bg, ink, frame] = row[(c + r * 3) % 4];
          out += card(x, y, 25, 34, bg, ink, 0, frame);
        }
      }
    }
  } else if (k === 'trade') {
    out += card(38, 22, 32, 46, PAPER, INK, -8) + card(90, 22, 32, 46, GREEN, INK, 8)
      + `<g fill="none" stroke="${GOLD}" stroke-width="2.6" stroke-linecap="round"><path d="M64 15q16-9 31 0"/><path d="M96 76q-16 9-31 0"/></g>`
      + `<path d="M99 17.500l-8.200.600 4.400-7z" fill="${GOLD}"/><path d="M61 73.500l8.200-.600-4.400 7z" fill="${GOLD}"/>`;
  } else if (k === 'friends') {
    // two accounts side by side and a plus (친구, the user's "그 밑에 친구 버튼 추가", 2026-12-20)
    const person = (cx, cy, s, fill) => `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(11 * s)}" fill="${fill}"/>`
      + `<path d="M${f1(cx - 19 * s)} ${f1(cy + 36 * s)}a${f1(19 * s)} ${f1(19 * s)} 0 0 1 ${f1(38 * s)} 0z" fill="${fill}"/>`;
    out += person(96, 30, 0.9, GREEN) + person(62, 32, 1.05, PAPER)
      + `<g stroke="${GOLD}" stroke-width="3.4" stroke-linecap="round"><path d="M126 20v16"/><path d="M118 28h16"/></g>`;
  } else if (k === 'online') {
    // two crests facing each other and a signal between them (온라인 대전, the user's "여기 밑에 온라인 대전 버튼 만들고", 2026-12-20)
    const crest = (cx, fill) => `<path d="M${cx - 17} 20h34v24c0 13-9 20-17 25c-8-5-17-12-17-25z" fill="${fill}"/><path d="${starD(cx, 42, 8, 3.4)}" fill="${INK}"/>`;
    out += crest(42, PAPER) + crest(118, GREEN)
      + `<g fill="none" stroke="${GOLD}" stroke-width="3" stroke-linecap="round"><path d="M68 34a17 17 0 0 1 24 0"/><path d="M73 41.500a10 10 0 0 1 14 0"/></g><circle cx="80" cy="49" r="2.800" fill="${GOLD}"/>`
      + `<path d="${starD(80, 72, 4.4, 1.9)}" fill="${PAPER}" opacity=".8"/>`;
  } else if (k === 'gift') {
    out += rect(0, 76, 160, 14, '#1d211e')
      + rect(54, 42, 52, 36, GREEN, ' rx="2"') + rect(50, 30, 60, 14, '#3be477', ' rx="2"')
      + rect(75.5, 30, 9, 48, GOLD) + rect(54, 42, 52, 3, INK, ' opacity=".25"')
      + `<path d="M80 30c-4-13-20-13-17-3 2 5 11 4 17 3zM80 30c4-13 20-13 17-3-2 5-11 4-17 3z" fill="${GOLD}"/>`
      + coin(30, 68, 8) + coin(128, 70, 7) + coin(138, 54, 4.5)
      + `<path d="${starD(28, 26, 5, 2.1)}" fill="${PAPER}" opacity=".8"/><path d="${starD(130, 22, 6, 2.5)}" fill="${GOLD}"/><path d="${starD(44, 14, 3, 1.3)}" fill="${GREEN}"/>`;
  } else if (k === 'mission') {
    out += rect(52, 14, 56, 68, PAPER, ' rx="3.5"') + rect(67, 9, 26, 10, CHAR, ' rx="2.5"');
    for (const [y, done] of [[34, true], [50, true], [66, false]]) {
      out += done
        ? `<circle cx="64" cy="${y}" r="5" fill="${GREEN}"/><path d="M61.300 ${y}l2 2.200 3.600-4" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
        : `<circle cx="64" cy="${y}" r="4.3" fill="none" stroke="${INK}" stroke-opacity=".55" stroke-width="1.5"/>`;
      out += rect(74, y - 2.2, done ? 26 : 20, 4.4, INK, ` rx="2" opacity="${done ? '.75' : '.4'}"`);
    }
    out += `<path d="${starD(126, 26, 6, 2.5)}" fill="${GOLD}"/><path d="${starD(32, 60, 4.4, 1.9)}" fill="${GREEN}" opacity=".85"/>`;
  } else {
    out += `<g fill="none" stroke="${PAPER}" stroke-width="1.6" opacity=".8"><path d="M24 18h11v16H24M35 26h10M24 56h11v16H24M35 64h10M45 26v38M45 45h14M136 18h-11v16h11M125 26h-10M136 56h-11v16h11M125 64h-10M115 26v38M115 45h-14"/></g>`;
    for (const [x, y, fill] of [[8, 14, GREEN], [8, 30, CHAR], [8, 52, CHAR], [8, 68, PAPER], [138, 14, PAPER], [138, 30, CHAR], [138, 52, GREEN], [138, 68, CHAR]]) out += rect(x, y, 14, 8, fill, ' rx="1.6"');
    out += cup(80, 28, 1.2, GOLD) + `<path d="${starD(80, 14, 5, 2.1)}" fill="${GREEN}"/>`;
  }
  return `${out}</svg>`;
}
