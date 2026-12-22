// badges.js - what is worn, won, opened and spent: the labs' badges, the league badges, the packs, the cups, the tickets.
// Every one is told by its shape first (a rookie pack has another outline than a legend's, 강현 is a shield and 신육 a roundel),
// its colour comes second. Flat inks, one light from the upper right with hard edges, a black outline.

import { LAB as LABS } from './data.js';
import { INK, COAL, COAL2, RULE, PAPER, PAPER2, ASH, FIELD, FIELD2, FIELD_LIT, GOLD, LAB, SKIN } from './palette.js';
import { POSES } from './poses.js';
import { numeralSVG } from './numerals.js';
import { shared } from './sprites.js';

const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
const xe = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => { const p = hex(a), q = hex(b); return `#${p.map((v, i) => Math.round(v + (q[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
/** An SVG as the address of an image. */
export const asURL = (svg) => `data:image/svg+xml,${encodeURIComponent(svg).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%3A/g, ':').replace(/%2F/g, '/').replace(/%2C/g, ',')}`;
/** The slashes of the cup's mark: n of them from (x, y) = lower left, h high. */
export const slashes = (x, y, h, n = 3, w = 0.3, gap = 0.2) => Array.from({ length: n }, (_, i) => { const a = x + i * h * (w + gap); return `M${r1(a)} ${r1(y)}h${r1(h * w)}l${r1(h * 0.3667)} ${r1(-h)}h${r1(-h * w)}z`; }).join('');
export const star = (x, y, r, k = 0.42) => `M${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * k : r; return `${r1(x + Math.cos(a) * q)} ${r1(y + Math.sin(a) * q)}`; }).join('L')}z`;
const foil = (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${FIELD}"/><stop offset=".52" stop-color="#a8fb51"/><stop offset="1" stop-color="#e6ff4a"/></linearGradient>`;

/* ---------- the labs ---------- */
/** One ink, one black pattern, one outline each. Box 100 x 100. */
const EMBLEM = {
  KH: { d: 'M9 8H91V53C91 75 73 88 50 96C27 88 9 75 9 53Z', p: 'M27 0h13v100h-13zM60 0h13v100h-13z', plate: [9, 91] },
  SY: { d: 'M94 50A44 44 0 1 0 6 50A44 44 0 1 0 94 50Z', p: 'M0 25h100v14h-100zM0 61h100v14h-100z', plate: [6, 94] },
  KL: { d: 'M50 4L96 50L50 96L4 50Z', p: 'M20 100L100 20V-8H72L-8 72V100Z', plate: [8, 92] },
  PP: { d: 'M26 9H74L98 50L74 91H26L2 50Z', p: 'M0 0h50v100H0z', plate: [4, 96] },
  DT: { d: 'M8 13H92V87H8Z', p: slashes(14, 76, 52, 3, 0.29, 0.17) },
};
/** The badge of a lab (or of 드림팀: any other code). The two letters of a lab stand on it from 44 px. */
export function emblemSVG(code, { size = 28, letters } = {}) {
  const lab = LABS[code], k = lab ? code : 'DT', s = Number(size) > 0 ? Number(size) : 28, E = EMBLEM[k], ink = LAB[k] || PAPER, name = lab ? lab.name : '드림팀';
  const tx = lab && (letters === undefined ? s >= 44 : letters), id = `em-${k}${tx ? 'L' : ''}`;
  const draw = () => `<clipPath id="${id}-c"><path d="${E.d}"/></clipPath><path d="${E.d}" fill="${INK}" stroke="${INK}" stroke-width="11" stroke-linejoin="round"/><g clip-path="url(#${id}-c)"><path d="M0 0h100v100H0z" fill="${ink}"/><path d="M78 0h22v100H41z" fill="${mix(ink, '#ffffff', 0.2)}"/><path d="${E.p}" fill="${INK}"/>${tx ? `<path d="M0 32H100V68H0Z" fill="${INK}"/>` : ''}</g>`
    + (lab ? `<path d="${E.d}" fill="none" stroke="${ink}" stroke-width="7" stroke-linejoin="miter"/>` : '')
    + (tx ? `<path d="M${E.plate[0] - 4} 32H${E.plate[1] + 4}V68H${E.plate[0] - 4}Z" fill="${INK}"/><path d="M${E.plate[0] - 4} 32H${E.plate[1] + 4}M${E.plate[0] - 4} 68H${E.plate[1] + 4}" stroke="${ink}" stroke-width="3"/><text x="50" y="61.5" text-anchor="middle" font-family="Gothic A1,system-ui,sans-serif" font-weight="900" font-size="33" fill="${PAPER}">${xe(lab.mark)}</text>` : '');
  return `<svg class="emblem emblem-${k}" xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="-4 -4 108 108" role="img" aria-label="${xe(name)}">${shared(id, draw)}</svg>`;
}

/* ---------- the leagues ---------- */
const SHIELD = 'M60 12L94 23V60C94 82 79 97 60 107C41 97 26 82 26 60V23Z';
const LEAGUE = [
  { body: '#4d574f', lit: '#69746b', rim: ASH, ink: PAPER },
  { body: PAPER2, lit: PAPER, rim: PAPER, ink: INK },
  { body: FIELD, lit: FIELD_LIT, rim: FIELD, ink: INK },
  { body: COAL, lit: COAL2, rim: FIELD, ink: FIELD },
  { body: 'url(#lg-foil)', lit: '#f3ffb0', rim: '#d9fb4a', ink: INK },
];
/** From 26 px with its number, below that with as many slashes as its level; each league adds something to the shield. */
export function leagueBadgeSVG(lv, { size = 48 } = {}) {
  const n = Math.max(1, Math.min(5, Math.round(Number(lv) || 1))), s = Number(size) > 0 ? Number(size) : 48, L = LEAGUE[n - 1], big = s >= 26, id = `lg-${n}${big ? '' : 's'}`;
  const wing = (k) => { let d = ''; for (let i = 0; i < 3; i++) { const h = 44 - i * 11, y = 74 - i * 13; d += k > 0 ? `M${97 + i * 1.5} ${y}l${19 - i * 3} ${-h * 0.42}v${-h * 0.36}l${-(19 - i * 3)} ${h * 0.42}z` : `M${23 - i * 1.5} ${y}l${-(19 - i * 3)} ${-h * 0.42}v${-h * 0.36}l${19 - i * 3} ${h * 0.42}z`; } return d; };
  const draw = () => (n === 5 ? `<defs>${foil('lg-foil')}</defs>` : '')
    + (n >= 3 && big ? `<path d="${wing(1)}${wing(-1)}" fill="${n === 5 ? '#d9fb4a' : n === 4 ? FIELD : FIELD2}" stroke="${INK}" stroke-width="7" stroke-linejoin="round" paint-order="stroke"/>` : '')
    + `<path d="${SHIELD}" fill="${INK}" stroke="${INK}" stroke-width="15" stroke-linejoin="round"/><path d="${SHIELD}" fill="${L.body}" stroke="${L.rim}" stroke-width="7" stroke-linejoin="miter"/><path d="M88 27V60C88 72 82 82 73 90L52 101L79 24.5Z" fill="${L.lit}"/>`
    + (n === 2 ? `<path d="M33 30L60 21.5L87 30V37L60 28.5L33 37Z" fill="${ASH}"/>` : '')
    + (n === 4 && big ? `<path d="${star(60, 13, 15)}" fill="${GOLD}" stroke="${INK}" stroke-width="7" stroke-linejoin="round" paint-order="stroke"/>` : '')
    + (n === 5 && big ? `<path d="M38 20L34 -5L48 6L60 -11L72 6L86 -5L82 20Z" fill="${GOLD}" stroke="${INK}" stroke-width="7" stroke-linejoin="round" paint-order="stroke"/><path d="M63 -7L72 6L86 -5L82 20H70Z" fill="#ffe08a"/>` : '')
    + (big ? numeralSVG(n, { x: 60, y: n >= 4 ? 88 : 85, h: n >= 4 ? 49 : 48, anchor: 0.5, fill: L.ink }) : `<path d="${slashes(60 - (n * 13 + 13) / 2, 78, 36, n, 0.23, 0.13)}" fill="${L.ink}"/>`);
  return `<svg class="lg-badge lg-badge-${n}" xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="${big ? '-2 -14 124 126' : '14 0 92 112'}" aria-hidden="true" focusable="false">${shared(id, draw)}</svg>`;
}

/* ---------- the packs ---------- */
const teeth = (x0, x1, y, n, h) => { const w = (x1 - x0) / n; return Array.from({ length: n }, (_, i) => `L${r1(x0 + w * (i + 0.5))} ${r1(y - h)}L${r1(x0 + w * (i + 1))} ${r1(y)}`).join(''); };
/** Each has its own cut (outline), its own man and its own print. Box 200 x 270. */
const PACK = [
  { cut: 'M16 14H186V40L178 48L186 56V256H16Z', a: '#3c463f', b: '#4c574f', c: '#2c342f', rim: '#7d897f', ink: PAPER, man: 'DF6', y: 48, s: 0.103, cloth: '#7d897f', skin: '#a08a70', lit: '#cfccc0', print: 'M100 60h86v150h-140z' },
  { cut: `M16 24${teeth(16, 186, 24, 12, 11)}V246${teeth(186, 16, 246, 12, -11)}Z`, a: '#ece7d9', b: PAPER, c: PAPER2, rim: INK, ink: INK, man: 'MF', y: 46, s: 0.108, cloth: FIELD, print: 'M16 88h170v10H16zM16 108h170v10H16zM16 128h170v10H16z' },
  { cut: `M16 34H66L72 4H130L136 34H186V246${teeth(186, 16, 246, 12, -11)}Z`, a: FIELD, b: FIELD_LIT, c: FIELD2, rim: INK, ink: INK, man: 'FW3', y: 50, s: 0.108, cloth: PAPER, hole: 1, print: 'M186 60L16 156V178L186 82zM186 98L16 194V204L186 108z' },
  { cut: 'M16 40L101 8L186 40V232L101 264L16 232Z', a: '#131715', b: '#212724', c: INK, rim: FIELD, ink: FIELD, man: 'GK', y: 58, s: 0.104, cloth: FIELD, print: '' },
  { cut: 'M16 34L30 8L51 28L76 4L101 26L126 4L151 28L172 8L186 34V236L172 262L151 242L126 266L101 244L76 266L51 242L30 262L16 236Z', a: '', b: '#f2ffa2', c: FIELD, rim: INK, ink: INK, man: 'FW4', y: 48, s: 0.112, cloth: PAPER, rays: 1, print: '' },
];
/** A pack as markup, 200 x 270; u = something of its own for the ids inside. */
export function packArt(n, u = 'p') {
  const P = PACK[n - 1], M = POSES[P.man], q = (d, c) => (d ? `<path fill="${c}" d="${d}"/>` : ''), cx = 101, my = 128;
  const rays = Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * 6.2832, b = a + 0.17; return `M${cx} ${my}L${r1(cx + Math.cos(a) * 220)} ${r1(my + Math.sin(a) * 220)}L${r1(cx + Math.cos(b) * 220)} ${r1(my + Math.sin(b) * 220)}z`; }).join('');
  const dots = n === 1 ? `<pattern id="${u}d" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="4.5" cy="4.5" r="2.3" fill="${INK}"/></pattern>` : '';
  const beam = n === 4 ? `<path d="M150 0H196L112 262H8z" fill="${FIELD}" opacity=".16"/><path d="${star(101, 128, 76, 0.45)}" fill="none" stroke="${FIELD}" stroke-width="4"/>` : '';
  return `<defs><clipPath id="${u}c"><path d="${P.cut}"/></clipPath>${n === 5 ? foil(`${u}f`) : ''}${dots}</defs>`
    + `<path d="${P.cut}" fill="${INK}" stroke="${INK}" stroke-width="12" stroke-linejoin="round"/><g clip-path="url(#${u}c)"><path d="M0 0h200v270H0z" fill="${n === 5 ? `url(#${u}f)` : P.a}"/>`
    // the light: a hard plane at the right, the turned-away edge at the left, creases where the foil is pressed shut
    + `<path d="M146 0H200V270H48z" fill="${P.b}"/><path d="M0 0H34L16 60V210L30 270H0z" fill="${P.c}"/>${P.rays ? `<path d="${rays}" fill="${PAPER}" opacity=".62"/>` : ''}${P.print ? `<path d="${P.print}" fill="${n === 1 ? `url(#${u}d)` : INK}" opacity="${n === 1 ? 0.5 : n === 2 ? 1 : 0.9}"/>` : ''}${beam}`
    + `<path d="M186 44L168 70L186 96zM186 176L172 200L186 222zM16 96L30 118L16 142z" fill="${INK}" opacity=".16"/>`
    + `<g transform="translate(${r1(cx - 625 * P.s)} ${P.y}) scale(${P.s})">${M.b ? q(M.b, n === 3 ? PAPER : n === 5 ? PAPER : INK) : ''}<path d="${M.i}" fill="${INK}" stroke="${n === 4 ? FIELD : 'none'}" stroke-width="${n === 4 ? 26 : 0}" stroke-linejoin="round" paint-order="stroke"/>${q(M.c, P.cloth)}${q(M.s, P.skin || SKIN)}${q(M.p, P.lit || PAPER)}${q(M.g, '#5b635c')}</g>`
    // the band says the grade: as many slashes as its level
    + `<path d="M0 206H200V240H0z" fill="${n === 4 ? FIELD : INK}"/><path d="${slashes(101 - (n * 14.4 + 8) / 2, 235, 24, n, 0.36, 0.24)}" fill="${n === 4 ? INK : n === 1 ? ASH : n === 2 ? PAPER : n === 3 ? FIELD : '#d9fb4a'}"/>`
    + (n === 5 ? `<circle cx="160" cy="60" r="21" fill="${INK}"/><circle cx="160" cy="60" r="17.5" fill="${GOLD}"/><path d="${star(160, 60, 12)}" fill="${INK}"/>` : '')
    + `<path d="${Array.from({ length: 24 }, (_, i) => `M${19 + i * 7.2} 0V${n === 3 ? 44 : n === 4 ? 46 : 34}M${19 + i * 7.2} ${n === 4 ? 246 : 248}V270`).join('')}" stroke="${INK}" stroke-width="2" opacity=".2"/><path d="M0 ${n === 4 ? 46 : n === 3 ? 44 : 36}H200" stroke="${INK}" stroke-width="3" opacity=".34"/></g>`
    + (P.hole ? `<path d="M88 14h26a6 6 0 0 1 0 12h-26a6 6 0 0 1 0 -12z" fill="${INK}"/>` : '')
    + (P.rim !== INK ? `<path d="${P.cut}" fill="none" stroke="${P.rim}" stroke-width="5" stroke-linejoin="miter"/>` : '');
}
const packs = [];
const packURL = (n) => packs[n] || (packs[n] = asURL(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 270" width="400" height="540">${packArt(n)}</svg>`));
/** Card pack 1..5 (루키 주전 에이스 스타 레전드). */
export function packArtSVG(grade) {
  const n = Math.max(1, Math.min(5, Math.round(Number(grade) || 1)));
  return `<svg class="pack-art pack-art-${n}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 270" aria-hidden="true" focusable="false"><image href="${packURL(n)}" width="200" height="270"/></svg>`;
}

/* ---------- the cups ---------- */
/** A turned body: its outline as [y, radius] from top to bottom, smoothed, and strips of flat light round it. */
function turned(cx, pts, [dark, mid, light, back], { sharp = false } = {}) {
  const P = []; for (let i = 0; i < pts.length - 1; i++) { const [a, b, c, d] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]], n = sharp ? 1 : 6; for (let t = 0; t < n; t++) { const u = t / n, f = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u); P.push(sharp ? b : [f(0), Math.max(0, f(1))]); } } P.push(pts[pts.length - 1]);
  const strip = (u0, u1) => `M${P.map(([y, r]) => `${r1(cx + r * u0)} ${r1(y)}`).join('L')}L${P.slice().reverse().map(([y, r]) => `${r1(cx + r * u1)} ${r1(y)}`).join('L')}z`;
  return { line: strip(-1, 1), body: `<path d="${strip(-1, 1)}" fill="${mid}"/><path d="${strip(-1, -0.42)}" fill="${dark}"/><path d="${strip(0.3, 0.56)}" fill="${light}"/><path d="${strip(0.8, 1)}" fill="${back}"/>` };
}
const METAL = { gold: ['#a87a12', GOLD, '#fff0bd', '#d9a41c'], tin: ['#6d776f', '#b5bcb0', PAPER, '#8f988d'], white: ['#a9ab9d', '#e6e1d2', '#ffffff', '#c9c6b8'], green: ['#0f7a37', FIELD, '#a4f3bd', FIELD2], glass: ['#2c5a45', '#3f7a5e', '#cfeedd', '#356a50'], stone: ['#1a201d', '#333c36', '#566158', '#262d29'], black: ['#0b0e0c', '#1d2421', '#4b564e', '#141917'], foil: ['#1fa84c', '#8df05a', '#f4ffc4', '#c9f24a'] };
/** Handles: a thick line with a light one on it, on both sides. */
const handles = (d, w, m) => { const both = (extra) => `<path d="${d}" ${extra}/><path d="${d}" transform="translate(200 0) scale(-1 1)" ${extra}/>`, s = (c, k) => `fill="none" stroke="${c}" stroke-width="${k}" stroke-linejoin="round" stroke-linecap="butt"`; return { line: both(s(INK, w + 10)), body: `<path d="${d}" ${s(m[0], w)}/><path d="${d}" transform="translate(200 0) scale(-1 1)" ${s(m[1], w)}/><path d="${d}" transform="translate(${200 + w * 0.16} ${-w * 0.16}) scale(-1 1)" ${s(m[2], w * 0.24)}/>` }; };
const CUP = {
  // 새내기 컵: a tin mug on a low block
  t1: () => { const m = METAL.tin, b = turned(100, [[62, 50], [66, 46], [120, 43], [150, 36], [160, 22], [166, 14]], m), lip = turned(100, [[54, 53], [64, 53]], m, { sharp: true }), f = turned(100, [[164, 14], [174, 20], [184, 34]], m), p = turned(100, [[184, 54], [214, 54]], METAL.stone, { sharp: true }), h = handles('M57 78C30 74 26 122 60 126', 12, m); return [h, b, lip, f, p, slashes(72, 122, 36, 1, 0.34), INK, 14]; },
  // 연구실 컵: a flask that has seen many nights, on a plinth
  t2: () => { const g = METAL.glass, neck = turned(100, [[30, 20], [38, 20]], METAL.tin, { sharp: true }), b = turned(100, [[38, 14], [74, 15], [92, 22], [128, 48], [148, 57], [160, 52], [166, 40]], g), l = turned(100, [[118, 41], [128, 48], [148, 57], [160, 52], [166, 40]], METAL.green), p = turned(100, [[166, 42], [180, 42], [182, 58], [214, 58]], METAL.stone, { sharp: true }); return [b, l, neck, p, `M86 104a5 5 0 1 0 .1 0zM112 92a4 4 0 1 0 .1 0zM102 74a3 3 0 1 0 .1 0z`, '#cfeedd', 0]; },
  // 단과대 컵: the cup as everybody draws it
  t3: () => { const m = METAL.gold, b = turned(100, [[40, 52], [44, 50], [84, 48], [112, 36], [130, 16], [142, 8]], m), lip = turned(100, [[32, 56], [42, 56]], m, { sharp: true }), f = turned(100, [[140, 8], [152, 9], [164, 14], [172, 30], [178, 32]], m), p = turned(100, [[178, 44], [192, 44], [194, 54], [214, 54]], METAL.stone, { sharp: true }), h = handles('M52 54C14 50 16 100 66 106', 12, m); return [h, b, lip, f, p, star(98, 78, 20), '#8a6410', 0]; },
  // 총장배: tall, with a lid that wears the mortarboard
  t4: () => { const m = METAL.gold, b = turned(100, [[78, 40], [84, 38], [118, 36], [142, 22], [152, 9]], m), lid = turned(100, [[58, 10], [64, 30], [76, 43]], m), rim = turned(100, [[74, 45], [83, 45]], METAL.green, { sharp: true }), f = turned(100, [[150, 9], [160, 12], [172, 32], [178, 34]], m), p = turned(100, [[178, 40], [190, 40], [192, 48], [214, 48]], METAL.stone, { sharp: true }), h = handles('M61 92C34 86 36 134 74 136', 10, m); const cap = { line: '', body: `<path d="M100 22L148 41L100 60L52 41z" fill="${INK}" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="M78 50V62Q100 72 122 62V50z" fill="#1d2421"/><path d="M100 22L148 41L100 60L52 41z" fill="#39443d"/><path d="M100 22L148 41L124 50L76 31.5z" fill="#59655c"/><path d="M100 41L138 48V66" fill="none" stroke="${FIELD}" stroke-width="4"/><path d="M134 64h8l3 14h-14z" fill="${FIELD}"/>` }; return [h, b, lid, rim, f, p, cap, slashes(82, 130, 26, 3, 0.26, 0.17), '#8a6410', 0]; },
  // 연합 챔피언스 컵: the big ears
  t5: () => { const m = METAL.white, b = turned(100, [[44, 38], [52, 36], [84, 45], [116, 47], [142, 34], [160, 16], [168, 11]], m), lip = turned(100, [[28, 46], [36, 42], [46, 38]], m), f = turned(100, [[166, 11], [176, 18], [190, 40], [196, 42]], m), p = turned(100, [[196, 46], [214, 46]], METAL.black, { sharp: true }), h = handles('M64 48C10 18 0 104 62 128', 14, m); return [h, b, lip, f, p, star(100, 100, 21), '#7c8078', 0]; },
  // 레전드 초청 컵: three slashes throw a golden ball
  t6: () => { const m = METAL.foil, p = turned(100, [[176, 26], [184, 40], [190, 46], [214, 46]], METAL.black, { sharp: true }), s = (x, k) => `M${x} 184L${x + 22} 184L${x + 22 + k} 84L${x + k} 84z`; const body = { line: [s(56, 14), s(89, 14), s(122, 14)].join(''), body: `<path d="${s(56, 14)}" fill="${m[0]}"/><path d="${s(89, 14)}" fill="${m[1]}"/><path d="${s(122, 14)}" fill="${m[3]}"/><path d="M137 184h7l14 -100h-7z" fill="${m[2]}"/>` }, ball = { line: '', body: `<circle cx="112" cy="56" r="43" fill="${INK}"/><circle cx="112" cy="56" r="38" fill="${GOLD}"/><path d="M78 74A38 38 0 0 0 146 73A44 44 0 0 1 78 74z" fill="#a87a12"/><path d="M112 40L127 51L121 69H103L97 51zM112 18l8 6 -8 8 -8 -8zM146 40l4 12 -9 2 -4 -8zM78 40l9 6 -4 8 -9 -2zM92 88l8 -8 8 5 -2 9zM132 88l-8 -8 -8 5 2 9z" fill="#5d4208"/><path d="M126 26a38 38 0 0 1 18 20" fill="none" stroke="#fff0bd" stroke-width="6"/>` }; return [body, ball, p, '', INK, 0]; },
};
/** A cup of the tournaments (t1..t6), a drawing of 200 x 240 for any <svg>. */
export function cupArt(id) {
  const parts = (CUP[id] || CUP.t3)(), objs = parts.filter((p) => p && p.body !== undefined), [mark, ink] = parts.slice(objs.length), svg = (l) => (l.startsWith('<') ? l : l ? `<path d="${l}" fill="${INK}" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/>` : '');
  return `<path d="M44 214L156 214L126 232H4z" fill="${INK}" opacity=".5"/>${objs.map((o) => svg(o.line)).join('')}${objs.map((o) => o.body).join('')}${mark ? `<path d="${mark}" fill="${ink}"/>` : ''}`;
}
const cupURLs = {};
export function cupSVG(id, { size = 96 } = {}) {
  const k = CUP[id] ? id : 't3'; cupURLs[k] = cupURLs[k] || asURL(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 240" width="400" height="480">${cupArt(k)}</svg>`);
  return `<svg class="cup-art cup-${k}" xmlns="http://www.w3.org/2000/svg" width="${r1(size * 5 / 6)}" height="${size}" viewBox="0 0 200 240" aria-hidden="true" focusable="false"><image href="${cupURLs[k]}" width="200" height="240"/></svg>`;
}

/* ---------- tickets, charm, coin ---------- */
const COIN = `<circle cx="50" cy="50" r="46" fill="#7a5a0c"/><circle cx="50" cy="50" r="42" fill="#b98a16"/><circle cx="50" cy="50" r="35" fill="${GOLD}"/><path d="M71 22A35 35 0 0 1 60 83.5L38 83A35 35 0 0 1 22 71L46 15.3A35 35 0 0 1 71 22z" fill="#ffd95e"/><path d="M50 15A35 35 0 0 0 15 50" fill="none" stroke="#fff0bd" stroke-width="5"/><path d="${slashes(27, 68, 36, 2, 0.34, 0.2)}" fill="#7a5a0c"/>`;
export const coinArt = () => COIN;
export const TICKET = 'M8 24H152V46A12 12 0 0 0 152 70V92H8V70A12 12 0 0 0 8 46Z';
export const ticket = (body, lit, stub, rot, art) => `<g transform="rotate(${rot} 80 80)"><g transform="translate(0 22)"><path d="${TICKET}" transform="translate(-6 9)" fill="${INK}" opacity=".55"/><path d="${TICKET}" fill="${INK}" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="${TICKET}" fill="${body}"/><path d="M76 24H112L87 92H51z" fill="${lit}"/><path d="M112 24H152V46A12 12 0 0 0 152 70V92H112z" fill="${stub}"/><path d="M112 27V92" stroke="${INK}" stroke-width="3.5" stroke-dasharray="6 5"/>${art}</g></g>`;
const ITEM = {
  // 리롤: go round again
  reroll: () => ticket(PAPER2, PAPER, FIELD, -9, `<path d="M82 46A24 24 0 1 0 85 66" fill="none" stroke="${INK}" stroke-width="9"/><path d="M92 34V58H68z" fill="${INK}"/><path d="${slashes(121, 71, 26, 1, 0.36)}" fill="${INK}"/>`),
  // 행운 부적: a cloth charm on its cord
  luck: () => `<path d="M62 40C44 26 60 4 80 12C100 4 116 26 98 40" fill="none" stroke="${INK}" stroke-width="13"/><path d="M62 40C44 26 60 4 80 12C100 4 116 26 98 40" fill="none" stroke="${PAPER}" stroke-width="5"/><path d="M50 40H110L124 58V146H36V58Z" transform="translate(-6 8)" fill="${INK}" opacity=".55"/><path d="M50 40H110L124 58V146H36V58Z" fill="${INK}" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="M50 40H110L124 58V146H36V58Z" fill="${FIELD2}"/><path d="M96 40H110L124 58V146H57z" fill="${FIELD}"/><path d="M36 60H124V68H36zM36 134H124V139H36z" fill="${INK}" opacity=".35"/><path d="M80 101C62 92 62 74 73 76C78 77 80 84 80 101C80 84 82 77 87 76C98 74 98 92 80 101C98 92 104 104 100 110C96 116 88 112 80 101C88 112 86 122 80 122C74 122 72 112 80 101C72 112 64 116 60 110C56 104 62 92 80 101z" fill="${PAPER}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M80 104q2 14 11 20" fill="none" stroke="${INK}" stroke-width="5"/>`,
  // MOM 티켓: the medal of the day
  mom: () => ticket('#1a201d', '#2b342f', GOLD, -9, `<circle cx="60" cy="58" r="26" fill="${GOLD}"/><path d="M69 34A26 26 0 0 1 52 83z" fill="#ffe08a"/><path d="${star(60, 58, 18)}" fill="${INK}"/><path d="${star(133, 58, 10)}" fill="${INK}"/><path d="${TICKET}" fill="none" stroke="${GOLD}" stroke-width="4"/>`),
  // 선택권: this one
  pick: () => { const card = (x, r, c) => `<g transform="rotate(${r} ${x + 26} 120)"><path d="M${x} 32h52v74h-52z" fill="${INK}" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="M${x} 32h52v74h-52z" fill="${c}"/><path d="M${x + 7} 40h14v13h-14zM${x + 7} 88h38v9h-38z" fill="${INK}"/></g>`; return `${card(20, -14, '#59655c')}${card(88, 14, '#59655c')}<g transform="translate(0 -8)">${card(54, 0, FIELD)}<path d="M66 72l10 11 19 -23" fill="none" stroke="${INK}" stroke-width="9"/></g><path d="M54 116h52l-26 30z" fill="${PAPER}" stroke="${INK}" stroke-width="8" stroke-linejoin="round" paint-order="stroke"/>`; },
};
const itemURLs = {};
/** What stands in the player's pocket, as an object: reroll, luck, mom, pick (the icons ticket charm mom pack are its signs). */
export function itemSVG(kind, { size = 96 } = {}) {
  const k = ITEM[kind] ? kind : 'reroll'; itemURLs[k] = itemURLs[k] || asURL(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="320" height="320">${ITEM[k]()}</svg>`);
  return `<svg class="item-art item-${k}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 160 160" aria-hidden="true" focusable="false"><image href="${itemURLs[k]}" width="160" height="160"/></svg>`;
}
