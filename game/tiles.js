// tiles.js - the pictures on the doors of the lobby. Each shows the thing behind it, built of the game's own parts: the men of
// the cards, their packs, cups and tickets, the board, the grounds. They have no ground of their own (but for a match scene), so
// they stand on the tile and are never cut: whole at any size and shape of the tile.

import { INK, COAL, COAL2, RULE, PAPER, PAPER2, ASH, FIELD, FIELD2, FIELD_LIT, GOLD, LAB, SKIN, TURF } from './palette.js';
import { POSES } from './poses.js';
import { ball, person } from './figure.js';
import { numeralSVG } from './numerals.js';
import { asURL, cupArt, packArt, slashes, star, ticket } from './badges.js';
import { stadiumArtSVG } from './venue.js';

const r1 = (v) => Math.round(v * 10) / 10, r4 = (v) => Math.round(v * 10000) / 10000;
const box = (x, y, w, h, c, more = '') => `<path d="M${r1(x)} ${r1(y)}h${r1(w)}v${r1(h)}h${r1(-w)}z" fill="${c}"${more ? ` ${more}` : ''}/>`;
const put = (x, y, s, art, rot = 0) => `<g transform="translate(${x} ${y})${rot ? ` rotate(${rot})` : ''} scale(${r4(s)})">${art}</g>`;
const DROP = 'rgba(4,6,5,.55)';

const GROUND = { rook: ['#2c332e', '#39433c', PAPER, '#59655c'], reg: [PAPER2, PAPER, INK, INK], ace: [FIELD2, FIELD, INK, INK], star: [INK, '#123d20', FIELD, FIELD], leg: ['#58e85f', '#d6fb4b', INK, INK] };
/** A card as in the album, w wide: its grade, its man in his lab's kit, his rating. The name is a bar: these are nobody in particular. */
export function cardArt({ x = 0, y = 0, w = 50, rot = 0, tier = 'ace', lab = 'KH', pose = 'FW', ovr = 88 } = {}) {
  const P = POSES[pose], G = GROUND[tier], q = (d, c) => (d ? `<path fill="${c}" d="${d}"/>` : ''), F = 'M34 0H216L250 34V316L216 350H34L0 316V34Z', id = `c${tier}${pose}${lab}${Math.round(x)}`, dark = tier === 'star' || tier === 'rook';
  const E = { KH: 'M202 18h34v20q0 14 -17 20q-17 -6 -17 -20z', SY: 'M219 18a20 20 0 1 0 .1 0z', KL: 'M219 14l23 23l-23 23l-23 -23z', PP: 'M208 18h22l12 20l-12 20h-22l-12 -20z' }[lab] || '';
  return `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${rot} ${r1(w / 2)} ${r1(w * 0.7)}) scale(${r4(w / 250)})"><path d="M6 0H244V350H6z" transform="translate(-14 18)" fill="${DROP}"/><rect width="250" height="350" rx="14" fill="${INK}" stroke="${tier === 'star' ? FIELD : INK}" stroke-width="12"/><clipPath id="${id}"><rect width="250" height="350" rx="10"/></clipPath><g clip-path="url(#${id})"><path d="M0 0H250V350H0z" fill="${G[0]}"/><path d="M178 0H250V350H50z" fill="${G[1]}"/>${tier === 'leg' ? `<path d="${Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * 6.2832; return `M125 150L${r1(125 + Math.cos(a) * 260)} ${r1(150 + Math.sin(a) * 260)}L${r1(125 + Math.cos(a + 0.2) * 260)} ${r1(150 + Math.sin(a + 0.2) * 260)}z`; }).join('')}" fill="${PAPER}" opacity=".5"/>` : ''}`
    + `<g transform="translate(0 -8) scale(.2)">${q(P.f, 'rgba(6,8,7,.35)')}${q(P.b, tier === 'ace' ? INK : PAPER)}<path d="${P.i}" fill="${INK}" stroke="${dark ? (tier === 'star' ? FIELD : 'none') : 'none'}" stroke-width="22" paint-order="stroke"/>${q(P.c, LAB[lab] || PAPER)}${q(P[lab], INK)}${q(P.s, SKIN)}${q(P.p, PAPER)}${q(P.g, '#5b635c')}</g>`
    + `<path d="M0 268H250V316H0z" fill="${tier === 'star' ? FIELD : INK}"/><path d="M20 284h${120}v16h-120z" fill="${tier === 'star' ? INK : tier === 'reg' ? PAPER : tier === 'rook' ? ASH : G[1]}"/></g>${numeralSVG(ovr, { x: 15, y: 92, h: 74, fill: G[2] })}<path d="${E}" fill="${LAB[lab] || PAPER}" stroke="${INK}" stroke-width="7" paint-order="stroke"/></g>`;
}
/** A shirt on the board, 24 wide: its lab, seen by ink and pattern. */
function shirt(lab, x, y, s = 1) {
  const c = LAB[lab] || PAPER, id = `s${lab}${Math.round(x * 3 + y)}`, d = 'M7.5 1L0 5L3 11.5L6 10V24H18V10L21 11.5L24 5L16.5 1C16 4.5 8 4.5 7.5 1Z', pat = { KH: 'M8.5 0h2.6v24h-2.6zM12.9 0h2.6v24h-2.6z', SY: 'M0 8h24v3.4h-24zM0 14.5h24v3.4h-24z', KL: 'M4 24L16 2l5 3L9 27z', PP: 'M0 0h12v24H0z' }[lab] || '';
  return `<g transform="translate(${r1(x)} ${r1(y)}) scale(${s})"><path d="${d}" transform="translate(-2 3)" fill="${DROP}"/><path d="${d}" fill="${INK}" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/><clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="${c}"/><path d="${pat}" fill="${INK}" clip-path="url(#${id})"/></g>`;
}
/** Turf from above and behind, a pitch's middle, one beam of light: where two players meet. */
function turf(W, H, y0 = 0) {
  const s = []; for (let i = -1; i < 6; i++) { const a = W * 0.5 + (i - 2.5) * W * 0.21, b = W * 0.5 + (i - 2.5) * W * 0.34; s.push(`M${r1(a)} ${y0}H${r1(a + W * 0.21)}L${r1(b + W * 0.34)} ${H}H${r1(b)}z`); }
  return box(0, y0, W, H - y0, TURF.b) + `<path d="${s.filter((_, i) => i % 2).join('')}" fill="${TURF.a}"/><path d="M${r1(W * 0.66)} ${y0}H${r1(W * 0.92)}L${r1(W * 0.92 - (H - y0) * 0.3667)} ${H}H${r1(W * 0.56 - (H - y0) * 0.3667)}z" fill="${PAPER}" opacity=".1"/>`;
}

const TILE = {
  // 기록실: my man on the top step with the cup over his head
  records: { box: [132, 128], draw: () => `<path d="M84 -4H132V40L62 128H22z" fill="${PAPER}" opacity=".07"/>` + box(2, 104, 42, 24, RULE) + box(40, 104, 4, 24, COAL2) + box(88, 110, 42, 18, RULE) + box(2, 104, 42, 3, ASH) + box(88, 110, 42, 3, ASH)
    + numeralSVG(2, { x: 21, y: 125, h: 15, anchor: 0.5, fill: ASH }) + numeralSVG(3, { x: 109, y: 126.5, h: 11.5, anchor: 0.5, fill: ASH }) + box(44, 93, 44, 35, PAPER2) + `<path d="M70 93H88V128H56z" fill="${PAPER}"/>` + numeralSVG(1, { x: 66, y: 124.5, h: 27, anchor: 0.5, fill: INK })
    + put(50, 0, 0.16, cupArt('t3').replace(/^<path[^>]*\/>/, '')) + person('JOY', { x: 66, y: 95, h: 62, shadow: DROP })
    + `<path d="M20 26l6 2-3 6-6-2zM30 54l5-2 2 5-5 2zM108 22l6-2 2 6-6 2zM116 56l5 3-4 5-5-3z" fill="${FIELD}"/><path d="M12 64l6 1-2 6-6-1zM100 40l5 1-1 5-5-1zM36 12l5 3-3 4-5-3z" fill="${GOLD}"/>` },
  // 상점: three packs, three different cuts
  shop: { box: [136, 120], draw: () => put(4, 26, 0.34, packArt(4, 'a'), -13) + put(74, 8, 0.36, packArt(3, 'b'), 11) + `<path d="M30 14h70v96h-70z" transform="translate(-4 7)" fill="${DROP}"/>` + put(28, 4, 0.42, packArt(5, 'c'), -2) },
  // 베스트 VII: the board with the seven
  bestxi: { box: [128, 128], draw: () => { const g = [[64, 20, 'KL'], [40, 48, 'KH'], [88, 48, 'PP'], [26, 80, 'KH'], [64, 76, 'SY'], [102, 80, 'KL'], [64, 105, 'KH']], P = g.map(([x, y]) => [x, y]), l = (a, b, c, w, d = '') => `<path d="M${P[a]}L${P[b]}" stroke="${c}" stroke-width="${w}"${d ? ` stroke-dasharray="${d}"` : ''}/>`;
    return `<g transform="rotate(-4 64 64)">${box(2, 10, 118, 116, DROP)}${box(6, 4, 116, 118, INK)}${[0, 2, 4].map((i) => box(8, 6 + i * 19, 112, 19, '#17241b')).join('')}<g fill="none" stroke="${PAPER}" stroke-opacity=".45" stroke-width="1.7"><path d="M10 8H118V118H10ZM10 63H118M44 8V24H84V8M44 118V102H84V118"/><circle cx="64" cy="63" r="14"/></g>${l(0, 1, ASH, 1.4, '3 3') + l(0, 2, FIELD, 3.4) + l(1, 3, FIELD, 3.4) + l(2, 5, ASH, 1.4, '3 3') + l(3, 6, FIELD, 3.4) + l(4, 6, ASH, 1.4, '3 3') + l(1, 2, ASH, 1.4, '3 3')}${g.map(([x, y, c]) => shirt(c, x - 11, y - 11, 0.92)).join('')}<path d="M6 4h116v118H6z" fill="none" stroke="${RULE}" stroke-width="3"/></g>`; } },
  // 도감: what one collects
  album: { box: [140, 116], draw: () => cardArt({ x: 4, y: 24, w: 52, rot: -14, tier: 'reg', lab: 'PP', pose: 'GK3', ovr: 78 }) + cardArt({ x: 82, y: 22, w: 54, rot: 13, tier: 'star', lab: 'KH', pose: 'DF5', ovr: 92 }) + cardArt({ x: 38, y: 10, w: 62, rot: -1, tier: 'leg', lab: 'KL', pose: 'FW4', ovr: 95 }) },
  // 거래소: one for the other
  trade: { box: [140, 108], draw: () => cardArt({ x: 6, y: 8, w: 56, rot: -7, tier: 'ace', lab: 'KL', pose: 'FW3', ovr: 86 }) + cardArt({ x: 78, y: 22, w: 56, rot: 7, tier: 'reg', lab: 'SY', pose: 'MF4', ovr: 84 }) + `<path d="M50 34H84V22L104 42L84 62V50H50z" fill="${PAPER}" stroke="${INK}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"/><path d="M90 66H56V54L36 74L56 94V82H90z" fill="${FIELD}" stroke="${INK}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"/>` },
  // 친구: well played
  friends: { box: [132, 112], draw: () => `<path d="M0 104C24 98 108 98 132 104C108 114 24 114 0 104z" fill="${FIELD2}"/><path d="M66 0l3 13M50 5l8 11M82 5l-8 11" stroke="${GOLD}" stroke-width="4"/>` + person('HI1', { x: 44, y: 106, h: 90, kit: 'DT', shadow: DROP }) + person('HI2', { x: 90, y: 106, h: 90, kit: 'PP', shadow: DROP }) },
  // 토너먼트: every line leads to the cup
  tour: { box: [150, 112], draw: () => `<g fill="none" stroke="${INK}" stroke-width="9"><path d="M6 12H30V40H6M30 26H50M6 72H30V100H6M30 86H50M50 26V86M50 56H74"/></g><g fill="none" stroke="${PAPER}" stroke-width="5"><path d="M6 12H30V40H6M6 72H30V100H6M30 86H50V56"/></g><path d="M30 26H50V56H74" fill="none" stroke="${FIELD}" stroke-width="5"/><path d="M6 12H30V26" fill="none" stroke="${FIELD}" stroke-width="5"/>` + put(62, 0, 0.44, cupArt('t3')) },
  // 보상 (gift): what waits to be torn off
  gift: { box: [132, 108], draw: () => put(18, -6, 0.62, ticket(PAPER2, PAPER, FIELD, -26, `<path d="${slashes(28, 78, 40, 3)}" fill="${INK}"/>`)) + put(6, 20, 0.74, ticket('#e0ac1f', GOLD, '#ffd95e', -8, `<path d="${slashes(26, 78, 42, 3)}" fill="${INK}"/><path d="${star(133, 58, 11)}" fill="${INK}"/>`)) },
  // 미션: the coach's whistle
  mission: { box: [128, 104], draw: () => `<path d="M88 40C96 8 124 6 122 26C120 42 108 44 100 38" fill="none" stroke="${INK}" stroke-width="10"/><path d="M88 40C96 8 124 6 122 26C120 42 108 44 100 38" fill="none" stroke="${PAPER}" stroke-width="4.5"/><g transform="rotate(-14 60 62)"><path d="M12 30H96V52H76A29 29 0 1 1 20 50L12 50z" transform="translate(-6 9)" fill="${DROP}"/><path d="M10 28H98V52H78A30 30 0 1 1 19 52H10z" fill="${INK}" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="M10 28H98V52H78A30 30 0 1 1 19 52H10z" fill="${FIELD}"/><path d="M10 28H98V36H10z" fill="${FIELD_LIT}"/><path d="M19 52A30 30 0 0 0 48 93A36 36 0 0 1 32 52z" fill="${FIELD2}"/><path d="M34 28H56V42H40z" fill="${INK}"/><circle cx="48" cy="64" r="13" fill="${INK}"/><circle cx="50" cy="62" r="8" fill="${PAPER}"/><path d="M86 28H98V52H86z" fill="${FIELD2}"/></g><path d="M8 22L0 14M18 14L14 3M4 36H-6" stroke="${GOLD}" stroke-width="4.5" transform="translate(6 2)"/>` },
  // 출석: the day torn off and stamped
  daily: { box: [112, 112], draw: ({ n = 7 }) => `<g transform="rotate(-5 56 60)">${box(8, 24, 84, 84, DROP)}${box(14, 16, 84, 84, INK, `stroke="${INK}" stroke-width="7" stroke-linejoin="round"`)}${box(18, 20, 80, 80, ASH)}${box(14, 16, 80, 80, PAPER2)}<path d="M66 16H94V96H36z" fill="${PAPER}"/>${box(14, 16, 80, 20, FIELD)}<path d="M30 8v14M78 8v14" stroke="${INK}" stroke-width="9"/><path d="M30 8v13M78 8v13" stroke="${PAPER}" stroke-width="4"/>${numeralSVG(n, { x: 54, y: 88, h: 44, anchor: 0.5, fill: INK })}</g><g transform="rotate(-14 82 82)"><circle cx="84" cy="82" r="23" fill="${INK}"/><circle cx="84" cy="82" r="19.5" fill="${FIELD}"/><path d="M73 82l8 8 14 -16" fill="none" stroke="${INK}" stroke-width="6.5"/></g>` },
  // 온라인 대전: one against one
  online: { box: [168, 104], full: 1, draw: () => turf(168, 104) + `<g fill="none" stroke="${PAPER}" stroke-width="2"><path d="M84 0V104"/><ellipse cx="84" cy="80" rx="62" ry="38"/></g>` + person('DUEL', { x: 112, y: 98, h: 92, kit: 'KL', shadow: DROP }) + person('MF', { x: 54, y: 97, h: 92, kit: 'DT', shadow: DROP }) },
};
const urls = {};
/**
 * The picture of a door: records shop bestxi album trade friends tour gift mission daily (o.n = the day) online stadium.
 * o.at = where it stands in its box (xMidYMid, xMaxYMax ...); it is never cut, only a match scene fills its box.
 */
export function tileSVG(kind, { at = 'xMidYMid', fit, ...o } = {}) {
  if (kind === 'stadium') return stadiumArtSVG('bowl');
  const k = TILE[kind] ? kind : 'records', T = TILE[k], [W, H] = T.box, id = `${k}${o.n ?? ''}`;
  urls[id] = urls[id] || asURL(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 4}" height="${H * 4}">${T.draw(o)}</svg>`);
  return `<svg class="mn-art mn-art-${k}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="${at} ${fit || (T.full ? 'slice' : 'meet')}" aria-hidden="true" focusable="false"><image href="${urls[id]}" width="${W}" height="${H}"/></svg>`;
}
export const TILE_NAMES = Object.freeze([...Object.keys(TILE), 'stadium']);
export const menuArtSVG = (kind) => tileSVG(kind);
