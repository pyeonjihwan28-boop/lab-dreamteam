// art.js - the drawn world of the game in one place to ask: the players on the cards, the back of a card, the tactics board, the
// strokes. What has a file of its own is handed on from there: signs (icons.js), badges, packs, cups and tickets (badges.js),
// the lobby's pictures (tiles.js), the grounds and the penalty (venue.js). Every function returns SVG markup and touches nothing;
// drawings that a page shows many times lie in it once (sprites.js). Players have no faces: they are real colleagues.

import { hashStr, mulberry32 } from './data.js';
import { INK, COAL, PAPER, FIELD, FIELD2, SKIN, LAB } from './palette.js';
import { POSES } from './poses.js';
import { shared } from './sprites.js';
import { ball } from './figure.js';

export { icon, ICON_NAMES } from './icons.js';
export { emblemSVG, leagueBadgeSVG, packArtSVG, cupSVG, itemSVG } from './badges.js';
export { menuArtSVG, tileSVG } from './tiles.js';
export { stadiumArtSVG, groundURL, goalSceneSVG, GOAL_GEOM } from './venue.js';

const r1 = (n) => Math.round(n * 10) / 10;

/* ---------- the players on the cards ----------
   Every drawing lies in the page once and is shown by <use>: a card costs three nodes, an album of 84 stays light.
   The inks come from the card (cards.css: --p-ink --p-cloth --p-skin --p-lit --p-sheen --p-floor --p-brush --p-rim), the
   lab's colour from the drawing itself (--l). */
/** Which poses a place has. The last list is what only a 레전드 shows. */
const POSE_KEYS = { FW: ['FW', 'FW3', 'FW2'], MF: ['MF', 'MF2', 'MF3', 'MF4'], DF: ['DF', 'DF2', 'DF6', 'DF3', 'DF5'], GK: ['GK', 'GK2', 'GK3'] };
const LEGEND_KEYS = { FW: ['FW4'], DF: ['DF4', 'DF3'] };
/** Neighbours in a squad differ, and so do one player's editions. */
export function poseKeyOf(c) {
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

/** The player of a card, in the card's own frame (5:7): place, lab and grade decide which one. */
export function poseSVG(card) {
  const c = card || {}, k = poseKeyOf(c), lab = LAB[c.lab] && c.lab !== 'DT' ? c.lab : '';
  return `<svg class="pose" style="--l:${lab ? LAB[lab] : PAPER}" ${POSE_BOX}>${shared(`ps-${k}`, () => poseBody(k))}${lab ? shared(`ps-${k}-${lab}`, () => poseMark(k, lab)) : ''}</svg>`;
}

/** The same player as a shape: a card one does not have yet. */
export function silhouetteSVG({ card = null } = {}) {
  const k = card ? poseKeyOf(card) : 'MF';
  return `<svg class="pose pose-unknown" ${POSE_BOX}>${shared(`ps-${k}-x`, () => `<path fill="var(--p-ink,#3b423c)" d="${POSES[k].i}"/>`)}</svg>`;
}

/** The back of a card, 5:7: the cup's three slashes and the ball. */
export function cardBackSVG() {
  const draw = () => {
    let pin = ''; for (let x = -130; x < 260; x += 13) pin += `M${x} 350L${x + 128} 0`;
    const slash = (x, c) => `<path d="M${x} 268h38l68.2-186h-38z" fill="${c}"/>`;
    return `<path d="M0 0H250V350H0z" fill="${INK}"/><path d="M168 0H250V350H40z" fill="${COAL}"/><path d="${pin}" stroke="${FIELD2}" stroke-width="1.5" opacity=".28"/>`
      + `<path d="M11 11H239V339H11z" fill="none" stroke="${FIELD}" stroke-width="4"/><path d="M11 58V11H58M192 11H239V58M239 292V339H192M58 339H11V292" fill="none" stroke="${FIELD}" stroke-width="11"/>`
      + `<path d="M125 57L222 175L125 293L28 175z" fill="${INK}" stroke="${FIELD}" stroke-width="4"/><clipPath id="cb-c"><path d="M125 57L222 175L125 293L28 175z"/></clipPath><g clip-path="url(#cb-c)">${slash(12, FIELD2)}${slash(66, FIELD)}${slash(120, FIELD2)}${slash(174, FIELD)}</g>${ball(125, 175, 41, { a: 0.2, b: 0.35 })}`;
  };
  return `<svg class="card-back-art" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 250 350" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${shared('card-back', draw)}</svg>`;
}

/* ---------- strokes ---------- */
/** One dry stroke: sharp at both ends, thickest a little before the middle, ragged. */
function spike(rng, x, y, len, w, ang) {
  const ca = Math.cos(ang), sa = Math.sin(ang), N = 5, top = [], bot = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, prof = Math.sin(Math.PI * t ** 0.72), wt = w * prof * (1 + (rng() - 0.5) * 0.8), wb = w * prof * (1 + (rng() - 0.5) * 0.8), px = x + ca * len * t, py = y + sa * len * t;
    top.push([px - sa * wt, py + ca * wt]); bot.push([px + sa * wb, py - ca * wb]);
  }
  return `M${top.concat(bot.slice(1, -1).reverse()).map((p) => `${r1(p[0])} ${r1(p[1])}`).join('L')}Z`;
}
/** Dry strokes along one sweep, for the grounds of older screens. (On cards a stroke belongs to a kick: poses.js.) */
export function brushSVG({ w = 600, h = 200, color = INK } = {}) {
  const W = Number(w) > 0 ? Number(w) : 600, H = Number(h) > 0 ? Number(h) : 200, col = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|currentColor)$/i.test(color) ? color : INK, rng = mulberry32(hashStr(`brush:${W}x${H}`));
  const n = Math.max(8, Math.min(26, Math.round((W * H) / 5200))), ang = -0.36, ca = Math.cos(ang), sa = Math.sin(ang); let d = '';
  for (let i = 0; i < n; i++) {
    const cx = W * (-0.1 + 1.2 * rng()), cy = (H / 2 + Math.tan(ang) * (cx - W / 2)) * 0.35 + H * (-0.05 + 1.1 * rng()) * 0.65, len = W * (0.22 + 0.28 * rng()), bw = H * (0.012 + 0.033 * rng());
    for (let b = 0, m = 1 + Math.floor(rng() * 2); b < m; b++) { const off = (b - (m - 1) / 2) * bw * 2.3 + (rng() - 0.5) * bw, l = len * (b ? 0.45 + 0.4 * rng() : 1), s = l / 2 + (rng() - 0.5) * len * 0.3; d += spike(rng, cx - ca * s - sa * off, cy - sa * s + ca * off, l, bw * (b ? 0.3 + 0.35 * rng() : 1), ang); }
  }
  return `<svg class="brush" xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><path d="${d}" fill="${col}"/></svg>`;
}

/* ---------- the tactics board ---------- */
/** Seven a side from above, viewBox 0 0 100 120, the goal we attack at the top. Black, mown, chalk lines. */
export function pitchSVG() {
  const draw = () => {
    let s = ''; for (let i = 0; i < 10; i += 2) s += `M0 ${i * 12}h100v12H0z`;
    return `<path d="M0 0H100V120H0z" fill="${INK}"/><path d="${s}" fill="#151f19"/><path d="M4 4H96V116H4ZM4 60H96M60.5 60A10.5 10.5 0 1 0 39.5 60A10.5 10.5 0 1 0 60.5 60M26 4V21H74V4M38.5 4V10H61.5V4M42.6 21A8.8 8.8 0 0 0 57.4 21M26 116V99H74V116M38.5 116V110H61.5V116M42.6 99A8.8 8.8 0 0 1 57.4 99M4 6.6A2.6 2.6 0 0 0 6.6 4M93.4 4A2.6 2.6 0 0 0 96 6.6M96 113.4A2.6 2.6 0 0 0 93.4 116M6.6 116A2.6 2.6 0 0 0 4 113.4M43 4V1.4H57V4M43 116V118.6H57V116" fill="none" stroke="${PAPER}" stroke-width="1.6" stroke-opacity=".36" vector-effect="non-scaling-stroke" stroke-linecap="square"/>`
      + `<path d="M50 60h.01M50 15h.01M50 105h.01" stroke="${PAPER}" stroke-opacity=".5" stroke-width="5" vector-effect="non-scaling-stroke" stroke-linecap="round"/>`;
  };
  return `<svg class="pitch-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">${shared('pitch', draw)}</svg>`;
}
