// view/places.js - the thirteen places themselves: the institute behind the lawn, the dormitory behind the earth ground, the
// skyline round the roof, the stands of the great ground. Each says who sits where (sets, for the Crowd of stands.js) and paints
// what never moves (jobs), once, into the picture of the WORLD. Far things stand upright on the picture; at the goal lines
// heights lean outwards as everywhere (raised). All light comes from the upper right.

import { FIELD } from '../live-sim.js';
import { ASH, COAL, COAL2, FIELD as GREEN, FIELD2, GOLD, INK, LAB, PAPER, RED, RULE, SKIN } from '../palette.js';
import { UP, raised } from './camera.js';
import { WORLD } from './ground.js';
import { mix, seeded, shape, trace } from './pen.js';
import { EDGE, HANGUL, LETTERS, PATTERN, boards, box, inside, person, say, slashes } from './stands.js';
import { venueOf } from './venues.js';

const W = FIELD.w, H = FIELD.h, MX = W / 2, MY = H / 2, X0 = WORLD.x, X1 = WORLD.x + WORLD.w, Y0 = WORLD.y, Y1 = WORLD.y + WORLD.h, WIDE = WORLD.w;
const BT = EDGE.far - EDGE.high;                               // the upper edge of the far boards: what is behind them begins here
const up = (x, y, h) => raised(x, y, h / UP);                  // h metres up the picture from (x, y)
const both = (fn) => { fn(1, (d) => W + d); fn(-1, (d) => -d); };   // the same behind both goals: at(d) = d metres behind the line

// ---- what places are built of ------------------------------------------------------------------------------------------------

/** The sky from the top down to y in flat bands; at night with the printer's dots. */
function sky(g, v, y = BT) {
  const n = v.sky.length;
  v.sky.forEach((ink, i) => box(g, X0, Y0 + ((y - Y0) * i) / n, WIDE, (y - Y0) / n + 0.05, ink));
  if (n > 1) return;
  g.fillStyle = COAL2; for (let j = 0, q = Y0 + 0.3; q < y; q += 0.95, j++) for (let x = X0 + (j % 2) * 0.48; x < X1; x += 0.95) g.fillRect(x, q, 0.27, 0.27);
}
/** A house front on the line y: x its left side, w wide, h high. o = { wall, edge, lit (share of lit windows), cw, ch (a window's place), glass, warm, seed, top (its roof line) }. */
function house(g, x, y, w, h, { wall = COAL, edge = RULE, lit = 0.35, cw = 1.5, ch = 1.7, glass = COAL2, warm = 0.25, seed = 1, top = PAPER, foot = 0 }) {
  const r = seeded(seed * 97 + Math.round(x)), nx = Math.max(1, Math.floor((w - 1.2) / cw)), ny = Math.max(1, Math.floor((h - foot - 0.9) / ch)), mx = (w - 0.6 - nx * cw) / 2;
  box(g, x, y - h, w, h, wall); box(g, x + w - 0.6, y - h, 0.6, h, edge);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) box(g, x + mx + i * cw + cw * 0.19, y - h + 0.75 + j * ch, cw * 0.62, ch * 0.58, r() < lit ? (r() < warm ? GOLD : PAPER) : glass);
  if (top) box(g, x - 0.5, y - h - 0.42, w + 1, 0.42, top);
}
/** A tree that stands at (x, y), its crown r wide. */
function tree(g, x, y, r, dark, light) {
  g.fillStyle = mix(dark, INK, 0.55); g.fillRect(x - r * 0.12, y - r * 1.1, r * 0.24, r * 1.1);
  g.fillStyle = dark; g.beginPath(); g.arc(x, y - r * 1.75, r, 0, 6.2832); g.arc(x - r * 0.62, y - r * 1.36, r * 0.62, 0, 6.2832); g.arc(x + r * 0.6, y - r * 1.3, r * 0.6, 0, 6.2832); g.fill();
  g.fillStyle = light; g.beginPath(); g.arc(x + r * 0.3, y - r * 2.05, r * 0.62, 0, 6.2832); g.arc(x + r * 0.78, y - r * 1.5, r * 0.34, 0, 6.2832); g.fill();
  g.fillStyle = dark; const q = seeded(Math.round(x * 7)); for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(x + r * (0.1 + q() * 0.7), y - r * (1.5 + q() * 0.9), r * 0.1, 0, 6.2832); g.fill(); }
}
/** The wires of a fence between four corners. */
function wires(g, pts, ink, alpha, step = 0.8) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), h = y1 - y0;
  g.save(); trace(g, pts, true); g.clip(); g.strokeStyle = ink; g.globalAlpha = alpha; g.lineWidth = 0.09; g.beginPath();
  for (let x = x0 - h; x < x1 + h; x += step) { g.moveTo(x, y0); g.lineTo(x + h, y1); g.moveTo(x + h, y0); g.lineTo(x, y1); }
  g.stroke(); g.restore();
}
/** A mast with four lamps, its foot at (x, y), the lamps at the top. */
function mast(g, x, y, top, on = true) {
  box(g, x - 0.28, top + 1, 0.56, y - top - 1, RULE); box(g, x - 3, top, 6, 2.2, COAL2);
  for (let i = 0; i < 4; i++) box(g, x - 2.7 + i * 1.4, top + 0.4, 1.15, 1.4, on ? PAPER : ASH);
}
/** The name of a house on its front, where the screen shows it at 13 pixels or more. */
function sign(g, o, text, x, y, size, ink, plate = null) {
  if ((size * o.k) / o.dpr < 12.8) { if (plate) box(g, x - size * 1.2, y - size * 0.75, size * 2.4, size * 1.5, plate); return; }
  const wide = say(g, o.k, text, x, y, size, HANGUL, ink, -0.02, false);
  if (plate) box(g, x - wide / 2 - size * 0.5, y - size * 0.8, wide + size, size * 1.6, plate);
  say(g, o.k, text, x - wide / 2, y + size * 0.04, size, HANGUL, ink, -0.02);
}
/** A lab's cloth: its ink and pattern. */
const cloth = (g, who, x, y, w, h) => inside(g, x, y, w, h, () => { box(g, x, y, w, h, LAB[who]); PATTERN[who](g, x, y, w, h); });
const LABS4 = ['KH', 'SY', 'KL', 'PP'];
/** The cup on its stand, foot at (x, y). */
function cup(g, x, y) {
  box(g, x - 1.9, y - 1.7, 3.8, 1.7, COAL2); box(g, x - 1.9, y - 1.7, 3.8, 0.24, GOLD); const c = y - 1.7;
  g.strokeStyle = GOLD; g.lineWidth = 0.32; for (const s of [-1, 1]) { g.beginPath(); g.arc(x + s * 1.35, c - 3.5, 0.72, 0, 6.2832); g.stroke(); }
  g.fillStyle = GOLD; g.beginPath(); g.moveTo(x - 1.5, c - 4.7); g.lineTo(x + 1.5, c - 4.7); g.quadraticCurveTo(x + 1.4, c - 2.1, x + 0.3, c - 1.6); g.lineTo(x + 0.3, c - 0.8); g.lineTo(x + 1.1, c); g.lineTo(x - 1.1, c); g.lineTo(x - 0.3, c - 0.8); g.lineTo(x - 0.3, c - 1.6); g.quadraticCurveTo(x - 1.4, c - 2.1, x - 1.5, c - 4.7); g.fill();
  shape(g, [[x + 0.45, c - 4.4], [x + 1.05, c - 4.4], [x + 0.75, c - 2.5], [x + 0.35, c - 2.2]], '#fff1b8');
}

// ---- stands ---------------------------------------------------------------------------------------------------------------

const BAY = 13.4, FARX = -1.65, SIDEY = -15.6, SEAT = 1.68, STEP = 1.6;   // a block of a stand with its aisle, where the first begins, a person, a row
/** The people of a stand along the far side: rows of them, the front row's shoulders at y. looks = who sits in each of the twelve blocks. */
const farSet = (rows, y, looks, fill) => ({ kind: 'far', w: BAY - 1.2, rows, step: STEP, wide: SEAT, fill, at: looks.map((l, i) => (l < 0 ? null : [FARX + i * BAY - 0.3, y - ((rows - 1) * STEP + 2.6), l])).filter(Boolean) });
/** ... behind the goals, cols deep, the first d metres behind the line; looks = the nine blocks from the top, right then left. */
const sideSet = (cols, d, right, left, fill, legs = false) => ({ kind: 'side', w: 12.8, rows: cols, step: 1.62, wide: SEAT, fill, legs, at: [...right.map((l, i) => (l < 0 ? null : [W + d - 0.9, SIDEY + i * 14, l])), ...left.map((l, i) => (l < 0 ? null : [-d + 0.9 - cols * 1.62 - 1.8, SIDEY + i * 14, l, 1]))].filter(Boolean) });
/** ... with their backs to us on the near side. */
const nearSet = (looks, fill) => ({ kind: 'near', w: BAY - 1.2, rows: 1, step: STEP, wide: SEAT, fill, at: looks.map((l, i) => (l < 0 ? null : [FARX + i * BAY - 0.3, 106, l])).filter(Boolean) });
const MIXED = [0, 1, 2, 0, 1, 3, 2, 4, 5, 3, 4, 5], HOME9 = [1, 0, 1, 2, 0, 1, 3, 0, 1], AWAY9 = [4, 5, 4, 3, 5, 4, 2, 5, 4];

/** The still part of stands: steps, aisles, the walk before them. sides, near = whether they go round. */
function terraces(g, { rows, sides = true, near = true, ink = INK }) {
  const line = mix(COAL2, INK, 0.25);
  box(g, X0, Y0, WIDE, BT + 0.2 - Y0, ink);
  for (let j = 0; j < rows; j++) box(g, X0, -4.35 - j * STEP, WIDE, 0.14, line);
  for (let i = 0; i <= 12; i++) for (let j = 0; j < rows; j++) for (const h of [0, 0.8]) box(g, FARX + i * BAY - 0.55, -4.55 - j * STEP - h, 1.05, 0.26, j < 2 ? RULE : COAL2);
  if (sides) both((out, at) => {
    const l = Math.min(at(2), at(17.1)); box(g, l, Y0, 15.1, Y1 - Y0, ink);
    for (let i = 0; i < 6; i++) box(g, at(6.4 + i * 1.62) - 0.07, Y0, 0.14, Y1 - Y0, line);
    for (let i = 0; i <= 9; i++) for (let j = 0; j < 6; j++) for (const h of [0, 0.8]) box(g, at(6.8 + j * 1.62 + h) - 0.13, SIDEY + i * 14 - 0.4, 0.26, 1.05, j < 2 ? RULE : COAL2);
    box(g, Math.min(at(2), at(6.2)), Y0, 4.2, Y1 - Y0, COAL); box(g, at(6.3) - 0.1, Y0, 0.2, Y1 - Y0, RULE);
  });
  if (near) { box(g, X0, EDGE.near, WIDE, Y1 - EDGE.near, ink); box(g, X0, EDGE.near, WIDE, 1.4, COAL); }
}
/** Where the photographers sit, d metres behind the line and up or down the pitch from the goal. */
const LENS = [[4.4, 34.6], [4.7, 30.8], [4.5, 68.4], [4.3, 72.2]];
/** Who works behind the goals of a great ground: photographers beside the net, stewards who watch the stand, a child with a spare ball. */
function crew(g) {
  const head = '#93806b', r = seeded(77);
  both((out, at) => {
    for (const y of [4, 21, 83, 99]) person(g, at(4.9), y, 2.1, 'calm', r() < 0.5, { shirt: mix(GOLD, INK, 0.12), head, hand: SKIN, legs: '#232a2f' }, r());
    for (const [d, y] of LENS) {
      person(g, at(d), y, 2.1, 'calm', false, { shirt: '#3a434a', head, hand: SKIN }, r()); box(g, at(d) - 0.62, y - 0.02, 1.24, 0.82, mix(PAPER, INK, 0.14));      // his bib
      box(g, at(d) - (out > 0 ? 1.55 : -0.35), y - 0.86, 1.2, 0.5, INK); box(g, at(d) - (out > 0 ? 1.85 : -1.55), y - 0.92, 0.3, 0.62, ASH);                                    // the long lens, towards the pitch
    }
    const x = at(4.2), y = 24.6; person(g, x, y, 1.75, 'calm', true, { shirt: mix(GREEN, INK, 0.1), head, hand: SKIN, legs: '#232a2f' }, 0.3);
    g.fillStyle = PAPER; g.beginPath(); g.arc(x - out * 0.9, y + 0.7, 0.62, 0, 6.2832); g.fill(); g.fillStyle = INK; g.beginPath(); g.arc(x - out * 0.9, y + 0.7, 0.24, 0, 6.2832); g.fill();
  });
}
/** Cameras go off when a goal has fallen: the photographers' and here and there one in the rows. */
function flashes(ctx, cam, e) {
  if (!e.joy || e.still || e.joy.t > 2.4) return;
  ctx.fillStyle = PAPER; ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const own = i < 4, a = (i * 0.61803) % 1, b = (i * 0.75487) % 1, d = own ? LENS[i][0] + 1.4 : 7 + a * 8, y = own ? LENS[i][1] - 0.6 : Y0 + 6 + b * 114, x = e.joy.right ? W + d : -d, t = (e.joy.t - 0.12 - a * 0.5) % (0.55 + b * 0.7);
    if (t < 0 || t > 0.085 || x < cam.x - 1 || x > cam.x + cam.w + 1 || y < cam.y - 1 || y > cam.y + cam.h + 1) continue;
    const s = own ? 1.5 : 0.9, q = s * 0.17; ctx.moveTo(x, y - s); ctx.lineTo(x + q, y - q); ctx.lineTo(x + s, y); ctx.lineTo(x + q, y + q); ctx.lineTo(x, y + s); ctx.lineTo(x - q, y + q); ctx.lineTo(x - s, y); ctx.lineTo(x - q, y - q); ctx.closePath();
  }
  ctx.fill();
}
/** A straight roof on posts, with the name of the ground on its edge. */
function flatRoof(g, o, name) {
  for (let i = 0; i <= 12; i++) box(g, FARX + i * BAY - 0.25, -13.6, 0.4, 9.2, RULE);
  box(g, X0, Y0, WIDE, 2.7, COAL2); box(g, X0, -13.4, WIDE, 0.5, PAPER);
  for (let i = 0; i < 12; i++) box(g, FARX + (i + 0.5) * BAY - 2.2, -12.9, 4.4, 0.5, PAPER);
  if (name) sign(g, o, name, MX, -14.75, 1.6, PAPER);
}
/** The long curve of a great ground, a row of lamps under it. */
function ringRoof(g, ink = PAPER) {
  const at = (x) => -15.3 + ((x - MX) / 96) ** 2 * 1.4, l = [];
  for (let x = X0; x <= X1 + 4; x += 4) l.push([x, at(x)]);
  shape(g, [...l, [X1 + 4, Y0], [X0, Y0]], COAL2);
  g.strokeStyle = ink; g.lineWidth = 0.4; trace(g, l); g.stroke();
  for (let x = X0 + 2, i = 0; x < X1; x += 4.4, i++) box(g, x, at(x + 1.1) + 0.3, 2.2, 0.55, i % 2 ? PAPER : ASH);
}
/** The end of the stands behind a goal: the edge of the roof, which hides half of the last row (so it is drawn after the people, by life). */
const ROOF_X = (y) => 14.9 + ((y - MY) / 66) ** 2 * 1.1;
function sideRoof(ctx, cam, ink = PAPER) {
  both((out, at) => {
    if (out > 0 ? cam.x + cam.w < W + 14.6 : cam.x > -14.6) return;
    const l = []; for (let y = Math.floor(cam.y / 4) * 4; y <= cam.y + cam.h + 4; y += 4) l.push([at(ROOF_X(y)), y]);
    ctx.globalAlpha = 0.45; shape(ctx, [...l, ...l.map(([x, y]) => [x - out * 1.1, y]).reverse()], INK); ctx.globalAlpha = 1;      // its shade on the people under it
    shape(ctx, [...l, [at(17.4), l[l.length - 1][1]], [at(17.4), l[0][1]]], COAL2); ctx.strokeStyle = ink; ctx.lineWidth = 0.34; trace(ctx, l); ctx.stroke();
  });
}

/** A bicycle that leans in its stand, wheels on the line y, 2.6 m long. */
function bike(g, x, y, ink) {
  const line = (pts, c, w) => { g.strokeStyle = c; g.lineWidth = w; trace(g, pts); g.stroke(); }, a = [x, y - 0.8], b = [x + 2.1, y - 0.8], s = [x + 0.75, y - 1.95], h = [x + 1.75, y - 2], c = [x + 1.05, y - 0.8];
  shadow(g, [[x - 0.6, y - 0.1], [x + 2.6, y - 0.1], [x + 1.6, y + 0.5], [x - 1.7, y + 0.5]], 0.3);
  for (const w of [a, b]) { g.strokeStyle = ASH; g.lineWidth = 0.15; g.beginPath(); g.arc(w[0], w[1], 0.74, 0, 6.2832); g.stroke(); }
  line([a, s, h, c, a], ink, 0.22); line([c, [s[0] - 0.12, s[1] - 0.35]], ink, 0.2); line([b, [h[0] - 0.1, h[1] - 0.5]], ink, 0.2); line([[s[0] - 0.5, s[1] - 0.4], [s[0] + 0.25, s[1] - 0.4]], INK, 0.3); line([[h[0] - 0.55, h[1] - 0.5], [h[0] + 0.15, h[1] - 0.55]], ASH, 0.18);
}
/** The two benches at the halfway line. */
const benchSet = () => ({ kind: 'bench', w: 16.4, rows: 1, step: 1, wide: 2.05, at: [[MX - 25.6, BT - 7.55, 0], [MX + 7.4, BT - 7.55, 1]] });

// ---- what moves by itself ----------------------------------------------------------------------------------------------------
// Each is drawn in every picture, after the people: (ctx, cam, e) with e = { t (s), still (nobody moves by himself), joy ({ side (whose),
// right (at which end), t } since a goal, or null), score [home, away], inks, k, dpr }. Nothing outside the picture is drawn.

const seen = (cam, x, w) => x < cam.x + cam.w && x + w > cam.x;
/** A cloth on a pole at (x, y): w x h, waving to the left; its folds catch the light. */
function flag(ctx, x, y, h, w, tall, inks, t, ph, still) {
  if (still) t = 0;
  const n = 7, top = y - h, at = (i) => { const u = i / n, a = still ? 0.4 : 1; return [x - u * w * (0.96 + 0.04 * Math.sin(t * 2.1 + ph)), top + (Math.sin(t * 5.2 - u * 4.4 + ph) * 0.42 + Math.sin(t * 2.3 + ph * 2) * 0.24) * u * a + u * u * 0.5]; };
  ctx.fillStyle = ASH; ctx.fillRect(x - 0.1, top - 0.3, 0.2, h + 0.3);
  for (let i = 0; i < n; i++) { const a = at(i), b = at(i + 1), f = still ? 0.2 : 0.5 + 0.5 * Math.cos(t * 5.2 - (i / n) * 4.4 + ph), q = [[0, 0.36], [0.36, 0.64], [0.64, 1]]; for (let j = 0; j < 3; j++) shape(ctx, [[a[0] + 0.04, a[1] + tall * q[j][0]], [b[0], b[1] + tall * q[j][0]], [b[0], b[1] + tall * q[j][1]], [a[0] + 0.04, a[1] + tall * q[j][1]]], inks[(j % 2) * 2 + (f > 0.55 ? 1 : 0)]); }
}
/** Its inks in light and shade: the team's, and black across the middle. */
const flagInks = (ink) => [mix(ink, INK, 0.1), mix(ink, INK, 0.3), INK, COAL2];
/** The big board of a great ground: the score, and GOAL in the scorer's ink when there is one. Its frame stands from x to x + 25. */
function screen(ctx, cam, e, x, y) {
  if (!seen(cam, x, 25)) return;
  const goal = e.joy && e.joy.t < 2.6, ink = goal ? e.inks[e.joy.side] : COAL, on = goal && (e.still || Math.floor(e.joy.t * 5) % 2 === 0);
  box(ctx, x - 0.35, y - 0.35, 25.7, 5.1, RULE); box(ctx, x, y, 25, 4.4, on ? ink : '#141a18');
  const words = (2.6 * e.k) / e.dpr >= 13;
  if (goal) { for (const q of [1.2, 19.6]) slashes(ctx, x + q, y + 0.9, 2.6, on ? INK : ink); if (words) say(ctx, e.k, 'GOAL', x + 7.3, y + 2.3, 4, LETTERS, on ? INK : ink, 0.03, true, cam); return; }
  box(ctx, x, y, 0.9, 4.4, e.inks[0]); box(ctx, x + 24.1, y, 0.9, 4.4, e.inks[1]);
  if (words) for (const i of [0, 1]) say(ctx, e.k, String(e.score[i]), x + (i ? 15.6 : 7.4), y + 2.3, 3.9, LETTERS, PAPER, 0, true, cam);
  box(ctx, x + 11.9, y + 1.2, 0.9, 0.55, ASH); box(ctx, x + 11.9, y + 2.7, 0.9, 0.55, ASH);
}
/** A string of small cloths between two poles, in the wind. */
function bunting(ctx, x0, y0, x1, y1, n, inks, t, still) {
  const at = (u) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u + Math.sin(Math.PI * u) * 1.7 + (still ? 0 : Math.sin(t * 1.7 + u * 9) * 0.1)];
  ctx.strokeStyle = '#8c7a66'; ctx.lineWidth = 0.1; trace(ctx, Array.from({ length: 13 }, (_, i) => at(i / 12))); ctx.stroke();
  for (let i = 0; i < n; i++) { const a = at((i + 0.5) / n), s = still ? 0 : Math.sin(t * 4.1 + i * 1.3) * 0.22; shape(ctx, [[a[0] - 0.55, a[1]], [a[0] + 0.55, a[1]], [a[0] + s, a[1] + 1.15]], inks[i % inks.length]); }
}
/** Planes of light through the air above the people, along the ///. */
function airBeams(ctx, list, y0, y1) { for (const [x, w, a] of list) { ctx.globalAlpha = a; shape(ctx, [[x - 1.6, y0], [x + 1.6, y0], [x + 1.6 - (y1 - y0) * 0.36 + w, y1], [x - 1.6 - (y1 - y0) * 0.36 - w * 0.4, y1]], '#fff3cf'); } ctx.globalAlpha = 1; }

// ---- the places ------------------------------------------------------------------------------------------------------------

/** Loose people along the edge: a row or two, most places empty. n = how many of the twelve blocks have somebody. */
const few = (looks, rows = 1, fill = 0.3, y = -4.7) => farSet(rows, y, looks, fill);
const BRICK = '#7a3f2c';
/** The ground outside the boards where no stand is; a = how much of the pitch's own ground it covers. */
function yard(g, ink, a = 1) {
  g.globalAlpha = a; both((out, at) => box(g, Math.min(at(1.6), at(17.1)), BT, 15.5, Y1 - BT, ink));
  box(g, -1.6, EDGE.near, W + 3.2, Y1 - EDGE.near, ink); g.globalAlpha = 1;
}
/** A row of town houses against the sky, lit windows, as far as one sees. */
function skyline(g, y, seed, { low = 4, high = 11, wide = 7, wall = [COAL, '#151a17'], lit = 0.26, cell = 1.25, edge = RULE, warm = 0.25 }) {
  const r = seeded(seed);
  for (let x = X0 - 3; x < X1;) { const w = wide * (0.6 + r() * 0.9), h = low + r() * (high - low); house(g, x, y, w, h, { wall: wall[Math.floor(r() * wall.length)], edge, lit, cw: cell, ch: cell * 1.15, warm, seed: seed + Math.round(x), top: r() < 0.3 ? RULE : null }); x += w + r() * 1.4; }
}
/** Shadows on the ground: whatever stands at the far side or the right throws them down to the left. pts on the ground. */
const shadow = (g, pts, a = 0.3, ink = INK) => { g.globalAlpha = a; shape(g, pts, ink); g.globalAlpha = 1; };
/** The shade of something high and far off: its edge is soft, r metres wide, in steps. list = the shapes that make it, as one. */
function shade(g, list, a, ink, r = 1.1) {
  const n = 6, q = 1 - (1 - a) ** (1 / n);
  g.fillStyle = ink; g.globalAlpha = q;
  for (let i = 0; i < n; i++) { const d = ((i + 0.5) / n - 0.5) * 2 * r; g.beginPath(); for (const pts of list) { pts.forEach(([x, y], j) => (j ? g.lineTo(x + d, y - d * 0.5) : g.moveTo(x + d, y - d * 0.5))); g.closePath(); } g.fill(); }
  g.globalAlpha = 1;
}
/** The shade a tree with a crown of q metres throws from (x, y) to the lower left: a trunk and three rounds, as points. */
const crownShade = (x, y, q, long = 2.6) => {
  const round = (cx, cy, rx, ry) => Array.from({ length: 14 }, (_, i) => [cx + Math.cos((i / 14) * 6.2832) * rx, cy + Math.sin((i / 14) * 6.2832) * ry]);
  return [[[x + 0.3, y], [x - q * long, y + q * long * 0.42], [x - q * long - 0.6, y + q * long * 0.42 - 0.2], [x - 0.3, y - 0.2]], round(x - q * long, y + q * long * 0.42, q * 1.1, q * 0.55), round(x - q * (long + 0.75), y + q * (long + 0.75) * 0.42 - 0.3, q * 0.85, q * 0.45), round(x - q * (long - 0.55), y + q * (long - 0.1) * 0.42 + 0.7, q * 0.8, q * 0.4)];
};

const PLACES = {
  /** 연구동 앞 잔디밭: the institute, a path, big trees, a few people on the bank. */
  lawn: (g, o, v) => {
    const leaf = '#24692b', lit = '#58983a', bank = '#2f6b2b', path = '#a8a492', far = [[-12, 3.6], [-3, 2.9], [7, 3.3], [107, 3.2], [115, 2.7], [124, 3.8], [136, 3.1], [147, 3.9], [158, 3], [169, 3.6]], sides = [[13.4, 4, 3.8], [9.4, 17, 3.1], [14.4, 31, 3.6], [10.4, 73, 3.4], [14.6, 86, 3.7], [9.8, 97, 3.2], [14, 109, 3.6]];
    return { sets: [few([-1, 0, 2, 1, -1, 0, 3, 2, -1, 4, 5, -1], 1, 0.34, -4.5), sideSet(2, 6, [-1, 4, -1, 2, -1, -1, 5, -1, -1], [-1, 0, -1, -1, 3, -1, 1, -1, -1], 0.2, true)], jobs: [
      () => {
        sky(g, v, -6.4);
        for (const [x, y, w] of [[-6, -14.2, 16], [88, -13.4, 24], [126, -14.6, 17]]) { g.globalAlpha = 0.5; box(g, x, y, w, 0.8, PAPER); box(g, x + 3, y - 0.7, w * 0.55, 0.8, PAPER); g.globalAlpha = 1; }
        house(g, 16, -6.2, 82, 7.6, { wall: '#c3bda9', edge: '#e8e2cf', glass: '#3d5a63', lit: 0.12, warm: 0, cw: 2.1, ch: 2.2, seed: 3, top: PAPER, foot: 0.4 });
        house(g, 70.7, -6.2, 16, 9.4, { wall: '#aea893', edge: '#d8d2be', glass: '#35505a', lit: 0.1, warm: 0, cw: 2.1, ch: 2.2, seed: 5, top: PAPER, foot: 3 });
        box(g, 74.2, -9, 9, 2.8, '#2f454d'); box(g, 73.2, -9.4, 11, 0.5, PAPER); box(g, 73.4, -13.1, 10.6, 3.6, '#aea893'); sign(g, o, '연구동', 78.7, -11.3, 1.7, INK, PAPER);
      },
      () => { box(g, X0, -6.7, WIDE, 3.3, bank); box(g, X0, -6.9, WIDE, 0.7, path); for (const [x, q] of far) tree(g, x, -6.2, q, leaf, lit); },
      () => { yard(g, bank, 0.55); both((out, at) => box(g, Math.min(at(6.2), at(8)), BT, 1.8, Y1 - BT, path)); box(g, X0, 107, WIDE, 1.6, path); },
      () => { both((out, at) => { for (const [d, y, q] of sides) { g.globalAlpha = 0.3; g.fillStyle = INK; g.beginPath(); for (const [a, b, c] of [[-0.9, 0.2, 0.85], [-1.6, 0.5, 0.7]]) { g.moveTo(at(d) + a * q + c * q, y + b * q); g.ellipse(at(d) + a * q, y + b * q, c * q, c * q * 0.5, 0, 0, 6.2832); } g.fill(); g.globalAlpha = 1; } for (const [d, y, q] of sides) tree(g, at(d), y, q, leaf, lit); }); },
      () => { g.fillStyle = leaf; for (let x = X0; x < X1; x += 2.3) { g.beginPath(); g.arc(x, 111, 2.1, 0, 6.2832); g.fill(); } g.fillStyle = lit; for (let x = X0; x < X1; x += 2.3) { g.beginPath(); g.arc(x + 0.5, 110.3, 0.9, 0, 6.2832); g.fill(); } },
      // the crowns' shade on the far edge of the grass, all of it one shape
      () => inside(g, -1, -1, W + 2, H, () => { g.globalAlpha = 0.24; g.fillStyle = '#04190c'; g.beginPath(); for (const [x, q] of far) for (const [a, b, c] of [[-3.8, 0.2, 0.9], [-5.4, 1.3, 1], [-7.2, 2.4, 0.86], [-8.6, 1.5, 0.6], [-4.4, 2.6, 0.62]]) { const cx = x + a, cy = b, rx = q * c * 0.95, ry = q * c * 0.5; g.moveTo(cx + rx, cy); g.ellipse(cx, cy, rx, ry, 0, 0, 6.2832); } g.fill(); g.globalAlpha = 1; }),
    ] };
  },
  /** 기숙사 뒤 흙운동장: two towers with a light in every other room, a school fence with cloths on it, half-buried tyres. */
  dirt: (g, o, v) => {
    const wall = '#2a2735', edge = '#8a5a50', tyres = ['#c8563f', '#d9a63a', '#4f8f6a', '#5a86b0', '#cfc6b0'];
    const life = (ctx, cam, e) => { for (let i = 0; i < 6; i++) { const x = -8 + i * 29.5; if (seen(cam, x, 29.5)) bunting(ctx, x, i % 2 ? -14.6 : -11.4, x + 29.5, i % 2 ? -11.4 : -14.6, 17, tyres, e.t + i, e.still); } };
    return { life, sets: [few([0, -1, 1, 2, -1, 3, 0, -1, 4, -1, 5, 2], 1, 0.36, -4.5), sideSet(2, 6.6, [-1, -1, -1, 4, -1, 2, 5, -1, -1], [-1, -1, -1, 0, -1, 3, 1, -1, -1], 0.2, true)], jobs: [
      () => {
        sky(g, v, -5);
        skyline(g, -5, 9, { low: 2, high: 4.5, wide: 9, wall: ['#3b3144', '#453548'], lit: 0.2, edge: '#5d434d', warm: 0.8 });
        for (const x of [17, 97]) { house(g, x, -5, 44, 10.2, { wall, edge, glass: '#4a4356', lit: 0.52, warm: 0.62, cw: 2, ch: 1.95, seed: x, top: '#c98a6a' }); for (let q = 1; q < 5; q++) box(g, x, -5 - q * 1.95 - 0.35, 44, 0.16, '#3a3547'); }
        house(g, 63, -5, 32, 5.6, { wall: '#332e3e', edge: '#7a5450', glass: '#4a4356', lit: 0.4, warm: 0.7, cw: 2.1, ch: 2.2, seed: 7, top: '#c98a6a', foot: 0.6 });
        sign(g, o, '기숙사', 79, -9.6, 1.7, INK, '#e8c9a4');
      },
      () => {                                                    // the wall, the fence on it, the cloths of the day
        box(g, X0, -5.1, WIDE, 1.7, '#7d6a55'); box(g, X0, -5.1, WIDE, 0.22, '#a88c6c');
        wires(g, [[X0, -8.6], [X1, -8.6], [X1, -5.1], [X0, -5.1]], '#d9c0a0', 0.28, 0.9);
        for (let x = X0 + 1; x < X1; x += 6.6) box(g, x, -8.9, 0.24, 3.9, '#8c7a66'); box(g, X0, -8.8, WIDE, 0.18, '#a5907a');
        LABS4.forEach((l, i) => cloth(g, l, [3, 44, 104, 146][i], -8.4, 8.6, 2.5));
      },
      () => { yard(g, v.shade, 0.3); const r = seeded(4); for (let i = 0; i < 260; i++) { g.globalAlpha = 0.3; const x = X0 + r() * WIDE, y = Y0 + r() * (Y1 - Y0); if (x > -2 && x < W + 2 && y < 104) continue; box(g, x, y, 0.5 + r() * 1.6, 0.14, r() < 0.5 ? v.shade : '#8f7348'); } g.globalAlpha = 1; },
      () => both((out, at) => {
        for (let y = 0, i = 0; y < 106; y += 2.35, i++) { if (y > 36 && y < 66) continue; const c = tyres[i % 5], x = at(4.4); shadow(g, [[x - 1, y], [x + 0.9, y], [x - 0.2, y + 0.9], [x - 2, y + 0.9]], 0.32); g.fillStyle = INK; g.beginPath(); g.arc(x, y, 1.08, Math.PI, 0); g.fill(); g.strokeStyle = c; g.lineWidth = 0.42; g.beginPath(); g.arc(x, y, 0.8, Math.PI, 0); g.stroke(); }
        // the bars of the school yard, high to low, and a row of poplars
        for (const y of [14, 92]) { const x = Math.min(at(5.8), at(12.4)), hs = [6.2, 5, 3.8]; for (let i = 0; i <= 3; i++) { const h = hs[Math.min(2, i)]; shadow(g, [[x + i * 2.2, y], [x + i * 2.2 + 0.3, y], [x + i * 2.2 - h * 0.42, y + h * 0.2], [x + i * 2.2 - h * 0.42 - 0.3, y + h * 0.2]], 0.35); box(g, x + i * 2.2 - 0.14, y - h, 0.28, h, '#b9b3a2'); } hs.forEach((h, i) => box(g, x + i * 2.2 - 0.14, y - h, 2.5, 0.26, '#d8d2bf')); }
        for (const y of [-6, 34, 44, 60, 70, 82, 95, 108]) { const q = 3 + ((y * 7) % 3) * 0.4; shadow(g, [[at(13.6), y], [at(13.6) - q * 2.4, y + q * 0.8], [at(13.6) - q * 2.6, y + q * 1.8], [at(13.6) - q * 0.6, y + q * 0.8]], 0.28); tree(g, at(13.8), y, q, '#4f5a30', '#a08a45'); }
      }),
      () => { for (let x = X0 + 1, i = 2; x < X1; x += 2.35, i++) { g.fillStyle = INK; g.beginPath(); g.arc(x, 109.6, 1.08, Math.PI, 0); g.fill(); g.strokeStyle = tyres[i % 5]; g.lineWidth = 0.42; g.beginPath(); g.arc(x, 109.6, 0.8, Math.PI, 0); g.stroke(); } },
      // the towers' long evening shadow on the ground, and the last warm light beside it
      () => inside(g, -1, -1, W + 2, 104, () => {
        shade(g, [[17, 61], [97, 141]].map(([a, b]) => [[a - 1, -3], [b - 1, -3], [b - 28, 15.5], [a - 28, 15.5]]), 0.3, '#1c0f1e', 1.3);
        shade(g, [-6, 20, 34, 44, 60, 70, 82, 95].flatMap((y, i) => crownShade(W + 13.8, y, 3.2 + (i % 3) * 0.4, 3.9)), 0.26, '#1c0f1e', 0.6);
      }),
    ] };
  },
  /** 체육관 옆 풋살장: a cage of wire, behind it the wall of the sports hall with its green band. */
  cage: (g, o, v) => {
    const net = (g2, pts) => wires(g2, pts, '#c8d2c8', 0.26, 0.95), rail = '#8b958c';
    return { sets: [few([0, 1, -1, 2, 3, -1, -1, 2, 3, -1, 4, 5], 2, 0.42, -4.5), sideSet(2, 8.4, [-1, 4, 5, -1, 2, -1, 4, -1, -1], [-1, 0, 1, -1, 3, -1, 0, -1, -1], 0.24, true)], jobs: [
      () => {
        sky(g, v, -5); box(g, X0, -5, WIDE, 1.7, '#20262a');
        box(g, -4, -14.2, W + 8, 9.4, '#1d2421'); box(g, W + 3.4, -14.2, 0.6, 9.4, RULE); box(g, -5, -14.7, W + 10, 0.55, PAPER);
        for (let x = 0; x < W; x += 4.2) box(g, x, -13.6, 3.2, 1.1, ((x * 7) % 5 | 0) ? '#cfe0d2' : COAL2);
        box(g, -4, -11.9, W + 7.4, 3.5, FIELD2); for (const x of [18, 52, 106, 140]) slashes(g, x - 1.4, -11.4, 2.5, INK);
        for (let x = 2; x < W; x += 13.4) box(g, x, -8.4, 0.24, 3.4, RULE);
      },
      () => { yard(g, '#24292c'); both((out, at) => { box(g, Math.min(at(12.4), at(17.1)), Y0, 4.7, Y1 - Y0, '#1a1f21'); for (let y = -12; y < 110; y += 6.2) box(g, Math.min(at(12.6), at(15.6)), y, 3, 0.16, '#59625a'); for (const y of [3, 26, 74, 97]) for (let i = 0; i < 3; i++) bike(g, Math.min(at(13), at(15.6)), y + i * 3.1, ['#c8563f', '#5a86b0', '#d9a63a', '#8fa39a'][(i + y) % 4]);  }); },
      () => {                                                    // the wire: posts, a top rail, a mesh that lets the night through
        const y = -3.5, h = 7.4; net(g, [[X0, y - h], [X1, y - h], [X1, y], [X0, y]]);
        for (let x = -1.1; x < W + 3; x += 6.65) { const a = up(x, y, 0), b = up(x, y, h); g.strokeStyle = rail; g.lineWidth = 0.3; trace(g, [a, b]); g.stroke(); }
        box(g, X0, y - h - 0.15, WIDE, 0.32, rail); box(g, X0, y - h / 2, WIDE, 0.16, rail);
        sign(g, o, '체육관', MX, y - h + 1.75, 1.9, INK, PAPER);                    // hung on the wire: behind it nobody could read it
        both((out, at) => { const x = at(6.6), t = (q, u) => up(x, q, h * u); net(g, [[x, -3], [x, 106], t(106, 1), t(-3, 1)]); g.strokeStyle = rail; g.lineWidth = 0.3; for (let q = -3; q < 107; q += 6.65) { trace(g, [[x, q], t(q, 1)]); g.stroke(); } trace(g, [t(-3, 1), t(106, 1)]); g.stroke(); });
      },
      // the shadow of the wire falls into the cage
      () => inside(g, -1, -1, W + 2, 104, () => { wires(g, [[-1, -1], [W + 2, -1], [W + 2, 2.4], [-1, 2.4]], INK, 0.34, 1.3); g.globalAlpha = 0.3; for (let x = -1.1; x < W + 9; x += 6.65) shape(g, [[x, -1], [x + 0.34, -1], [x - 7.4, 2.6], [x - 7.8, 2.6]], INK); box(g, -1, 2.3, W + 3, 0.3, INK); g.globalAlpha = 1; }),
    ] };
  },
  /** 학생회관 인조잔디 구장: wide steps where groups sit, the glass front of the students' hall above them. */
  turf: (g, o, v) => ({ sets: [farSet(3, -4.9, [0, 1, 2, 0, 1, 3, 2, 4, 5, 3, 4, 5], 0.5), sideSet(2, 8, [-1, 5, -1, 4, -1, 2, -1, 5, 4], [0, -1, 1, -1, 3, -1, 0, -1, 1], 0.36)], jobs: [
    () => {
      sky(g, v, -8);
      box(g, -2, -15.2, W + 4, 6.4, '#241f2f'); box(g, -3, -15.7, W + 6, 0.55, '#f0d9b8'); box(g, W + 1.4, -15.2, 0.6, 6.4, '#a8694f');
      const r = seeded(6); for (let x = 0; x < W - 2; x += 4.9) box(g, x + 0.4, -14.5, 4.1, 4.9, r() < 0.62 ? (r() < 0.45 ? '#ffd98a' : '#f6ead0') : '#4a4260');
      g.fillStyle = '#241f2f'; for (let x = 0; x < W - 2; x += 4.9) g.fillRect(x + 2.3, -14.5, 0.22, 4.9); box(g, 0, -12.2, W, 0.2, '#241f2f');
      sign(g, o, '학생회관', MX, -12.9, 1.8, PAPER, '#241f2f');
      for (let q = 0; q < 4; q++) { box(g, X0, -4.2 - q * STEP, WIDE, STEP * 1.2, mix('#8d8878', '#3a3446', 0.18 + q * 0.16)); box(g, X0, -4.2 - q * STEP, WIDE, 0.34, mix('#4c4756', INK, 0.2)); }
      box(g, X0, -9.4, WIDE, 0.7, '#a59a88');
      for (let i = 0; i <= 12; i++) box(g, FARX + i * BAY - 0.5, -9.4, 0.3, 6, '#d9cdb8');
    },
    () => {
      yard(g, '#3a3444'); both((out, at) => {
        for (let q = 0; q < 4; q++) { box(g, Math.min(at(7.2 + q * 1.62), at(8.8 + q * 1.62)), Y0, 1.62, Y1 - Y0, mix('#8d8878', '#3a3446', 0.2 + q * 0.14)); box(g, at(7.2 + q * 1.62) - 0.15, Y0, 0.3, Y1 - Y0, '#443e50'); }
        for (const y of [8, 29, 76, 95]) { box(g, Math.min(at(13.8), at(16.6)), y, 2.8, 4, '#2b2737'); box(g, Math.min(at(13.8), at(16.6)) + 0.35, y + 0.3, 2.1, 1.7, '#8fd6ff'); }
        for (const y of [-8, 20, 50, 66, 88, 106]) tree(g, at(15.6), y, 2.7, '#27513a', '#7d8a4c');
      });
      for (let x = X0; x < X1; x += 10.5) box(g, x, 107.4, 8.8, 1.5, '#57505f');
    },
    () => inside(g, -1, -1, W + 2, 104, () => { shade(g, [[[-4, -4], [W + 5, -4], [W + 5, 107], [W - 5.4, 107], [W - 5.4, 9.5], [-4, 9.5]]], 0.25, '#120a20', 1.4); g.globalAlpha = 0.05; shape(g, [[-1, 9.5], [W - 5.4, 9.5], [W - 5.4, 104], [-1, 104]], '#ffb060'); g.globalAlpha = 1; }),
  ] }),
  /** 본관 앞 중앙 운동장: a running track round the pitch, benches, the main building with its clock tower. */
  track: (g, o, v) => ({ sets: [farSet(2, -8.9, MIXED, 0.62), sideSet(2, 11.6, [-1, 4, 5, 2, 4, 3, 5, 4, -1], [-1, 0, 1, 3, 0, 2, 1, 0, -1], 0.42)], jobs: [
    () => {
      sky(g, v, -8);
      house(g, 6, -8.6, 27, 4.6, { lit: 0.3, seed: 4, cw: 1.7, ch: 1.8 }); house(g, 125, -8.6, 30, 5, { lit: 0.36, seed: 5, cw: 1.7, ch: 1.8 });
      house(g, 34, -8.6, 90, 6, { wall: '#20262a', lit: 0.4, warm: 0.4, seed: 6, cw: 2, ch: 1.9 });
      box(g, MX - 8.5, -15.6, 17, 7, '#262d31'); box(g, MX + 7.9, -15.6, 0.6, 7, ASH); box(g, MX - 9.2, -15.95, 18.4, 0.5, PAPER);
      const c = MX + 4; g.fillStyle = PAPER; g.beginPath(); g.arc(c, -13.6, 1.7, 0, 6.2832); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.3; g.lineCap = 'round'; trace(g, [[c, -14.8], [c, -13.6], [c + 0.85, -13.2]]); g.stroke(); g.lineCap = 'butt';
      sign(g, o, '본관', MX - 3.2, -13.6, 2.1, PAPER);
      for (const x of [47, 110]) mast(g, x, -7, -15.4);
    },
    () => {
      yard(g, '#123c1d');
      box(g, X0, -11.2, WIDE, 3.2, '#171c1e'); for (let j = 0; j < 2; j++) box(g, X0, -8.5 - j * STEP, WIDE, 0.2, RULE);
      both((out, at) => { box(g, Math.min(at(10.4), at(17.1)), Y0, 6.7, Y1 - Y0, '#171c1e'); for (let i = 0; i < 2; i++) box(g, at(11.4 + i * 1.62) - 0.1, Y0, 0.2, Y1 - Y0, RULE); });
      // the lanes run round the pitch, flatter along the far side, as one sees them
      const ring = (i) => { const l = -3.1 - i * 1.42, r = W + 3.1 + i * 1.42, t = -3.3 - i * 0.94, b2 = 105.5 + i * 0.94, a = 7 + i * 1.42, c = 5 + i * 0.94, q = Math.PI / 2; g.moveTo(l, t + c); g.ellipse(l + a, t + c, a, c, 0, 2 * q, 3 * q); g.ellipse(r - a, t + c, a, c, 0, 3 * q, 4 * q); g.ellipse(r - a, b2 - c, a, c, 0, 0, q); g.ellipse(l + a, b2 - c, a, c, 0, q, 2 * q); g.closePath(); };
      g.fillStyle = BRICK; g.beginPath(); ring(5); ring(0); g.fill('evenodd');
      g.strokeStyle = PAPER; g.globalAlpha = 0.62; g.lineWidth = 0.14; for (let i = 0; i <= 5; i++) { g.beginPath(); ring(i); g.stroke(); } g.globalAlpha = 1;
    },
  ] }),
  /** 공학관 옥상 구장: the parapet, the water tank, the fans of the building, and the town's windows beyond. */
  roof: (g, o, v) => {
    const slab = '#3a4147', wall = '#525b60', cap = '#c9cdc6', turning = [];
    const fan = (x, y, s) => { shadow(g, [[x, y], [x - 2, y + 1], [x - 2 + s * 1.5, y + 1], [x + s * 1.5, y]], 0.35); box(g, x, y - s, s * 1.5, s, '#6d777b'); box(g, x + s * 1.5 - 0.3, y - s, 0.3, s, cap); g.fillStyle = INK; g.beginPath(); g.arc(x + s * 0.68, y - s / 2, s * 0.36, 0, 6.2832); g.fill(); turning.push([x + s * 0.68, y - s / 2, s * 0.34]); };
    const life = (ctx, cam, e) => {
      ctx.strokeStyle = ASH; ctx.lineWidth = 0.18; for (const [x, y, q] of turning) if (seen(cam, x - q, 2 * q) && y > cam.y - 3 && y < cam.y + cam.h + 3) { ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = i * 1.0472 + x + (e.still ? 0 : e.t * 3.4); ctx.moveTo(x - Math.cos(a) * q, y - Math.sin(a) * q); ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } ctx.stroke(); }
      if (e.still || Math.sin(e.t * 2.6) > 0.2) for (const x of [31.4, 91]) box(ctx, x, -15.6, 0.7, 0.7, RED);
    };
    return { life, sets: [few([0, -1, 2, 1, -1, 3, 2, -1, 4, 3, -1, 5], 1, 0.4, -4.5), sideSet(2, 6, [-1, -1, 4, -1, 2, -1, 5, -1, -1], [-1, -1, 0, -1, 3, -1, 1, -1, -1], 0.2, true)], jobs: [
      () => { sky(g, v, -4); skyline(g, -4.4, 21, { low: 6, high: 11.2, wide: 9, wall: ['#161b20', '#1a2026'], lit: 0.16, edge: '#2a3138' }); skyline(g, -4.4, 33, { low: 2.6, high: 7.4, wide: 7, lit: 0.36, warm: 0.4 }); },
      () => {
        box(g, X0, -6, WIDE, 0.32, cap); box(g, X0, -5.7, WIDE, 2.4, wall); for (let x = X0; x < X1; x += 7) box(g, x, -5.7, 0.16, 2.4, slab);
        for (let x = X0 + 2; x < X1; x += 13.3) box(g, x, -14, 0.24, 8, '#79848a'); wires(g, [[X0, -13.8], [X1, -13.8], [X1, -6], [X0, -6]], '#c4ccd0', 0.13, 1.1);
        // the stair house with the building's name, the tank
        box(g, 120, -11.4, 15, 7.6, '#474f54'); box(g, 134.4, -11.4, 0.6, 7.6, cap); box(g, 119.4, -11.9, 16.2, 0.5, PAPER); box(g, 130, -8.2, 2.8, 4.4, '#ffd98a'); sign(g, o, '공학관', 125, -8.4, 1.6, PAPER);
        for (const x of [14, 20.4]) { box(g, x - 0.3, -7, 0.4, 3, ASH); box(g, x + 4.4, -7, 0.4, 3, ASH); box(g, x - 0.6, -11.8, 5.6, 4.9, x < 17 ? '#3f7fb2' : '#d9a63a'); box(g, x + 4, -11.8, 1, 4.9, x < 17 ? '#7fb4dc' : '#f0c969'); box(g, x + 0.6, -12.4, 3, 0.7, x < 17 ? '#2f6491' : '#b3862a'); for (const q of [-10.4, -8.9]) box(g, x - 0.6, q, 5.6, 0.16, INK); }
        for (const x of [40, 47, 98]) fan(x, -3.9, 3.4);
      },
      () => {
        yard(g, slab); both((out, at) => {
          const e = 10.4; box(g, Math.min(at(e), at(17.1)), Y0, 6.7, Y1 - Y0, '#0c1116');   // over the edge: the street far below
          const r = seeded(8 + out); for (let i = 0; i < 26; i++) { const y = Y0 + r() * 124, d = e + 1.6 + r() * 3.6; box(g, at(d), y, 1.6, 2.4 + r() * 4, r() < 0.5 ? '#182028' : '#1f2831'); if (r() < 0.7) box(g, at(d) + 0.5, y + 0.8, 0.4, 0.4, r() < 0.5 ? GOLD : PAPER); }
          box(g, Math.min(at(e - 0.9), at(e)), Y0, 0.9, Y1 - Y0, wall); box(g, at(e) - 0.16, Y0, 0.32, Y1 - Y0, cap);
          for (const [d, y, s] of [[6.2, 6, 2.6], [6.2, 11, 2.6], [6.4, 84, 2.6], [6.4, 89, 2.6]]) fan(Math.min(at(d), at(d + 3.4)), y, s);
          for (const y of [98, 101]) box(g, Math.min(at(5), at(9.5)), y, 4.5, 0.7, '#7d878a');
        });
        box(g, X0, 108.6, WIDE, 0.32, cap); box(g, X0, 108.9, WIDE, 2, '#0c1116'); for (let x = X0; x < X1; x += 10.5) box(g, x, EDGE.near, 0.14, 3.2, '#2c3237');
      },
    ] };
  },
  /** 종합운동장 보조 구장: one stand with a straight roof; grass banks and catching nets behind the goals. */
  stand: (g, o, v) => ({ sets: [farSet(5, -4.7, MIXED), sideSet(2, 9.4, [-1, 5, -1, 4, 2, -1, 5, -1, 4], [1, -1, 0, -1, 3, 0, -1, 1, -1], 0.4)], jobs: [
    () => { terraces(g, { rows: 5, sides: false, near: false }); flatRoof(g, o, '종합운동장 보조 구장'); },
    () => {
      yard(g, '#1d4420', 0.6); both((out, at) => {
        box(g, Math.min(at(8.6), at(17.1)), Y0, 8.5, Y1 - Y0, '#17381b'); box(g, at(8.6) - 0.14, Y0, 0.28, Y1 - Y0, '#2f5c2e');
        for (const [d, y, q] of [[15.2, -7, 3.1], [15.8, 12, 2.7], [15, 26, 3.2], [15.6, 72, 2.9], [15.2, 88, 3.2], [15.7, 104, 2.8]]) tree(g, at(d), y, q, '#143d20', '#2a6a35');
        const x = at(7.6), a = 28, b = 76, h = 9; wires(g, [[x, a], [x, b], up(x, b, h), up(x, a, h)], PAPER, 0.17, 1); g.strokeStyle = RULE; g.lineWidth = 0.36; for (const y of [a, 44, 60, b]) { trace(g, [[x, y], up(x, y, h)]); g.stroke(); } g.lineWidth = 0.2; trace(g, [up(x, a, h), up(x, b, h)]); g.stroke();
      });
      box(g, X0, 107.2, WIDE, 0.4, '#2f5c2e');
    },
  ] }),
  /** 종합운동장 주경기장: rows all round under one long curve. */
  bowl: (g, o, v) => ({ sets: [farSet(6, -4.7, MIXED), sideSet(6, 6.7, AWAY9, HOME9), nearSet(MIXED)], life: (ctx, cam, e) => { flashes(ctx, cam, e); sideRoof(ctx, cam); screen(ctx, cam, e, MX - 12.5, -15.2); }, jobs: [() => terraces(g, { rows: 6 }), () => ringRoof(g), () => crew(g)] }),
  /** 대학 연합 결승 경기장: the same kind of ground on its great evening, in gold, the labs' cloths from the roof, the cup itself at the halfway line. */
  final: (g, o, v) => ({ sets: [farSet(6, -4.7, MIXED), sideSet(6, 6.7, AWAY9, HOME9), nearSet(MIXED)], life: (ctx, cam, e) => { LABS4.forEach((l, i) => { const x = [12, 39, 113.5, 140][i] + (e.still ? 0 : Math.sin(e.t * 0.9 + i) * 0.12); if (seen(cam, x, 6)) { box(ctx, x - 0.3, -15.1, 6.6, 0.4, GOLD); cloth(ctx, l, x, -14.7, 6, 6.2); } }); cup(ctx, MX, BT); flashes(ctx, cam, e); sideRoof(ctx, cam, GOLD); }, jobs: [() => terraces(g, { rows: 6, ink: '#100d08' }), () => ringRoof(g, GOLD), () => crew(g)] }),
  /** 옥상 풋살 코트: a small court high over the lights, strings of lamps, the signs of the neighbours. */
  court: (g, o, v) => {
    const deck = '#23292f';
    return { sets: [few([0, 1, -1, 2, 3, 1, 4, 2, -1, 5, 4, 3], 1, 0.46, -4.5), sideSet(2, 6, [-1, 4, -1, 5, -1, 2, -1, 4, -1], [-1, 0, -1, 1, 3, -1, 0, -1, -1], 0.24, true)], jobs: [
      () => {
        sky(g, v, -4); skyline(g, -4.4, 51, { low: 7, high: 11.4, wide: 13, wall: ['#12171d', '#151b22'], lit: 0.2, cell: 1.05, edge: '#26303a', warm: 0.1 }); skyline(g, -4.4, 63, { low: 3, high: 8.4, wide: 10, wall: ['#1b222a', '#202833'], lit: 0.4, warm: 0.5, edge: '#36414c' });
        for (const [x, y, w, h, c] of [[22, -11.6, 1.5, 6, LAB.KL], [66, -12.4, 9, 1.7, LAB.PP], [109, -11, 1.5, 5.4, GREEN], [139, -12, 8, 1.6, LAB.SY]]) { box(g, x - 0.3, y - 0.3, w + 0.6, h + 0.6, INK); box(g, x, y, w, h, c); if (w > h) for (let q = x + 1; q < x + w - 1; q += 1.5) box(g, q, y + 0.42, 0.9, h - 0.84, INK); else for (let q = y + 0.7; q < y + h - 0.7; q += 1.3) box(g, x + 0.35, q, w - 0.7, 0.75, INK); }
      },
      () => {
        box(g, X0, -5.6, WIDE, 2.3, '#4a3a2c'); for (let x = X0; x < X1; x += 1.1) box(g, x, -5.6, 0.12, 2.3, '#33281f'); box(g, X0, -5.9, WIDE, 0.34, '#8a6a4a');
        yard(g, deck); both((out, at) => { for (let d = 3; d < 10; d += 1.05) box(g, at(d) - 0.05, Y0, 0.1, Y1 - Y0, INK); box(g, Math.min(at(10), at(17.1)), Y0, 7.1, Y1 - Y0, '#0b0f14'); box(g, at(10) - 0.2, Y0, 0.4, Y1 - Y0, '#8a6a4a'); const r = seeded(12 + out); for (let i = 0; i < 60; i++) box(g, at(11 + r() * 5.6), Y0 + r() * 124, 0.4, 0.4, [GOLD, PAPER, LAB.PP, LAB.KL][Math.floor(r() * 4)]); for (const y of [4, 18, 33, 70, 84, 98]) { box(g, Math.min(at(5.2), at(8)), y, 2.8, 1, '#5b4736'); box(g, Math.min(at(5.2), at(8)), y + 1, 2.8, 0.3, INK); } });
        box(g, X0, 108.4, WIDE, 0.4, '#8a6a4a'); box(g, X0, 108.8, WIDE, 2, '#0b0f14');
      },
      () => {                                                    // strings of lamps from pole to pole
        const y = -4.2; for (let x = -1; x < W + 6; x += 22.5) { box(g, x - 0.14, -11.2, 0.28, 7.6, '#77828c'); g.strokeStyle = '#59636d'; g.lineWidth = 0.12; const l = []; for (let i = 0; i <= 12; i++) l.push([x + (22.5 * i) / 12, -11 + Math.sin((Math.PI * i) / 12) * 2.6]); trace(g, l); g.stroke(); for (let i = 1; i < 12; i++) { g.globalAlpha = 0.25; g.fillStyle = GOLD; g.beginPath(); g.arc(l[i][0], l[i][1] + 0.35, 0.72, 0, 6.2832); g.fill(); g.globalAlpha = 1; g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(l[i][0], l[i][1] + 0.35, 0.34, 0, 6.2832); g.fill(); } }
      },
    ] };
  },
  /** 야간 조명 경기: the great ground in the dark, four masts, their beams through the air. */
  night: (g, o, v) => ({ life: (ctx, cam, e) => {
    // telephones held up in the dark: some go on, some go off
    ctx.fillStyle = '#dfeeff'; for (let i = 0; i < 150; i++) { const a = (i * 0.61803) % 1, b = (i * 0.75487) % 1, x = X0 + a * WIDE, y = -5.2 - b * 6.6, on = e.still ? (i * 7) % 3 : Math.sin(e.t * (0.5 + b) + i * 2.4); if (on > 0.35 && x > cam.x && x < cam.x + cam.w) ctx.fillRect(x, y, 0.34, 0.44); }
    airBeams(ctx, [[21, 13, 0.1], [60, 15, 0.08], [98, 13, 0.11], [137, 15, 0.09]], -13.4, BT); screen(ctx, cam, e, MX - 12.5, -15.6); flashes(ctx, cam, e); sideRoof(ctx, cam, RULE);
  }, sets: [farSet(5, -4.7, MIXED), sideSet(6, 6.7, AWAY9, HOME9), nearSet(MIXED)], jobs: [() => terraces(g, { rows: 5 }), () => { box(g, X0, Y0, WIDE, 3.2, INK); g.fillStyle = COAL2; for (let q = Y0 + 0.3, j = 0; q < -12.9; q += 0.95, j++) for (let x = X0 + (j % 2) * 0.48; x < X1; x += 0.95) g.fillRect(x, q, 0.27, 0.27); box(g, X0, -13, WIDE, 0.3, RULE); for (const x of [21, 60, 98, 137]) mast(g, x, -4, -15.6); }, () => crew(g)] }),
  /** 개교기념 더비: one half in one colour, one half in the other, cloths over the front, flags; the sun just gone. */
  derby: (g, o, v) => ({ life: (ctx, cam, e) => {
    flashes(ctx, cam, e); sideRoof(ctx, cam, ASH);
    for (let i = 0; i < 10; i++) { const x = 9 + i * 15.6, a = x < MX ? 0 : 1, d = Math.abs(x - 3 - MX) < 21 ? 0 : (i * 7) % 3;   // none before the cloth with the name
      if (seen(cam, x - 7, 8)) flag(ctx, x, -5.4 - d * 1.6, 4.6 + d * 0.5, 5.6, 3.1, flagInks(e.inks[a]), e.t + (e.joy && e.joy.side === a ? e.t : 0), i * 1.9, e.still); }
    for (const [d, y] of [[9.4, 6], [11.6, 27], [10, 74], [12, 97]]) for (const a of [0, 1]) { const x = a ? W + d + 2 : -d + 3; if (seen(cam, x - 7, 8)) flag(ctx, x, y, 5, 5, 2.9, flagInks(e.inks[a]), e.t, y, e.still); }
  }, sets: [farSet(5, -4.7, [0, 1, 0, 1, 0, 1, 4, 5, 4, 5, 4, 5], 0.96), sideSet(6, 6.7, [4, 5, 4, 5, 4, 5, 4, 5, 4], [0, 1, 0, 1, 0, 1, 0, 1, 0], 0.96), nearSet([0, 1, 0, 1, 0, 1, 4, 5, 4, 5, 4, 5], 0.96)], jobs: [() => terraces(g, { rows: 5, ink: '#17121a' }), () => { box(g, X0, Y0, WIDE, 3.6, v.sky[1]); box(g, X0, Y0, WIDE, 1.2, v.sky[0]); box(g, X0, -13.2, WIDE, 0.9, v.sky[2]); box(g, MX - 17, -15.8, 34, 3, PAPER); for (const x of [MX - 15.6, MX + 12.6]) slashes(g, x, -15.2, 1.8, INK); sign(g, o, '개교기념 더비', MX, -14.3, 1.9, INK); }, () => crew(g),
    // the stands' long shadow, and the last sun between
    () => inside(g, -1, -1, W + 2, 104, () => { shade(g, [[[-4, -4], [W + 5, -4], [W + 5, 107], [W - 15, 107], [W - 15, 11], [-4, 11]]], 0.27, '#1c0f1e', 1.6); g.globalAlpha = 0.06; shape(g, [[-1, 11], [W - 15, 11], [W - 15, 104], [-1, 104]], '#ff9a50'); g.globalAlpha = 1; }),
  ] }),
  /** 명예의 전당 초청전: columns, the cups in their niches, a carpet; people in their good clothes. */
  hall: (g, o, v) => ({ sets: [farSet(2, -4.9, MIXED, 0.8), sideSet(3, 6.7, [...AWAY9.slice(0, 8), -1], [...HOME9.slice(0, 8), -1], 0.8)], jobs: [
    () => {
      const wall = '#1a211e', stone = '#e6dfcc', dim = '#b9b19b';
      box(g, X0, Y0, WIDE, BT - Y0 + 0.2, wall); box(g, X0, Y0, WIDE, 2.5, stone); box(g, X0, -13.6, WIDE, 0.5, dim); sign(g, o, '명예의 전당', MX, -14.8, 1.5, INK);
      for (let i = 0; i < 14; i++) { const x = X0 + 5 + i * 13.4; box(g, x, -13.2, 3.2, 10, stone); box(g, x, -13.2, 1, 10, dim); box(g, x - 0.5, -13.4, 4.2, 0.6, PAPER);
        const c = x + 8.3; box(g, c - 2.6, -12.4, 5.2, 7.2, '#101513'); g.fillStyle = GOLD; g.beginPath(); g.moveTo(c - 1.2, -11.4); g.lineTo(c + 1.2, -11.4); g.quadraticCurveTo(c + 1.1, -9.3, c + 0.25, -8.9); g.lineTo(c + 0.25, -8.2); g.lineTo(c + 0.9, -7.8); g.lineTo(c - 0.9, -7.8); g.lineTo(c - 0.25, -8.2); g.lineTo(c - 0.25, -8.9); g.quadraticCurveTo(c - 1.1, -9.3, c - 1.2, -11.4); g.fill(); box(g, c - 1.6, -7.7, 3.2, 1.9, LAB[LABS4[i % 4]]); }
    },
    () => { yard(g, '#161c19'); both((out, at) => { box(g, Math.min(at(2.6), at(6)), Y0, 3.4, Y1 - Y0, '#3a1b20'); box(g, at(2.8) - 0.1, Y0, 0.2, Y1 - Y0, GOLD); box(g, at(5.8) - 0.1, Y0, 0.2, Y1 - Y0, GOLD); for (let y = -13; y < 112; y += 13.4) { const a = [at(13.6), y], b = [at(16.4), y]; shape(g, [a, b, up(b[0], y, 13), up(a[0], y, 13)], '#e6dfcc'); shape(g, [a, [a[0] + out * 0.9, y], up(a[0] + out * 0.9, y, 13), up(a[0], y, 13)], '#b9b19b'); } }); box(g, X0, 106.4, WIDE, 2.6, '#3a1b20'); box(g, X0, 106.5, WIDE, 0.18, GOLD); box(g, X0, 108.7, WIDE, 0.18, GOLD); },
  ] }),
};

/** What a place is made of: { sets (its people), jobs (its still parts, in order), life (what moves by itself, or null) }. o = { venue, k, dpr, make }. */
export function placeOf(g, o) {
  const v = venueOf(o.venue), p = (PLACES[o.venue] || PLACES.night)(g, o, v);
  return { sets: [...p.sets, benchSet()], jobs: [...p.jobs, () => boards(g, o)], life: p.life || null };
}
