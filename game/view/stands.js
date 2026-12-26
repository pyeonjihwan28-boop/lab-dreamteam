// view/stands.js - what stands round the pitch: the boards of the cup and the four labs, the stands and houses of each place, and
// the people in them, who breathe, rise when an attack comes near, jump at a goal and sink at a near miss. Everything still is
// painted once into the picture of the WORLD; the people are tiles of a few states that are only copied (Crowd).

import { LAB as LABS } from '../data.js';
import { FIELD } from '../live-sim.js';
import { ASH, COAL, COAL2, FIELD as GREEN, FIELD2, INK, LAB, PAPER, PAPER2, RULE, SKIN, SLASH } from '../palette.js';
import { UP, raised } from './camera.js';
import { WORLD } from './ground.js';
import { mix, seeded, shape, trace } from './pen.js';

const W = FIELD.w, MX = W / 2;
/**
 * Where the boards stand, m. The ball comes back at the lines themselves, so they stand right behind them; behind the goals they
 * step back and leave room for the net. `high` = how far up the picture a board goes.
 */
export const EDGE = Object.freeze({ far: -1.1, near: 105.4, side: 1.15, deep: 4.7, from: 38.6, to: 63.4, high: 2.5, tilt: 0.9 });
export const box = (g, x, y, w, h, ink) => { g.fillStyle = ink; g.fillRect(x, y, w, h); };
/** Runs fn with everything outside the rectangle covered. */
export const inside = (g, x, y, w, h, fn) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); fn(); g.restore(); };

// ---- boards ---------------------------------------------------------------------------------------------------------------

/** The lab's black pattern on its ink, in a field of w x h. */
export const PATTERN = {
  KH: (g, x, y, w, h) => { for (let i = h * 0.24; i < w - h * 0.1; i += h * 0.58) box(g, x + i, y, h * 0.24, h, INK); },
  SY: (g, x, y, w, h) => { box(g, x, y + h * 0.18, w, h * 0.2, INK); box(g, x, y + h * 0.6, w, h * 0.2, INK); },
  KL: (g, x, y, w, h) => shape(g, [[x + w * 0.5, y], [x + w * 0.5 + h * 0.5, y], [x + w * 0.5 + h * 0.5 - h * SLASH, y + h], [x + w * 0.5 - h * SLASH, y + h]], INK),
  PP: (g, x, y, w, h) => box(g, x + w / 2, y, w / 2, h, INK),
};
/** The ///, s high, its lower left corner at (x, y + s). */
export function slashes(g, x, y, s, ink) { for (let k = 0; k < 3; k++) { const q = x + k * s * 0.47; shape(g, [[q + s * SLASH, y], [q + s * SLASH + s * 0.3, y], [q + s * 0.3, y + s], [q, y + s]], ink); } }
/** Who has a board: the cup, the four labs, our team. */
const BOARDS = [['cup', 'LAB FOOTBALL CUP'], ['KH', LABS.KH.short], ['SY', LABS.SY.short], ['dt', '연구실 드림팀'], ['KL', LABS.KL.short], ['PP', LABS.PP.short]];
const PLATE = '#1c1f1d';
export const boardInk = (who) => (who === 'cup' ? GREEN : who === 'dt' ? PAPER : LAB[who]);
export const LETTERS = '"Barlow Condensed", "Gothic A1", "Arial Narrow", sans-serif', HANGUL = '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
/** Words painted in pixels at a place in metres, where the letters are drawn best; size in m, cam = the corner the picture begins at. Gives how wide they are, m. */
export function say(g, k, text, x, y, size, face, ink, space = 0, paint = true, cam = WORLD) {
  g.save(); g.setTransform(1, 0, 0, 1, (x - cam.x) * k, (y - cam.y) * k); g.font = `900 ${(size * k).toFixed(1)}px ${face}`; g.fillStyle = ink; g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = `${(space * size * k).toFixed(2)}px`;
  const m = g.measureText(text), wide = m && m.width ? m.width / k : text.length * size * 0.8;
  if (paint) g.fillText(text, 0, 0);
  g.restore();
  return wide;
}
/**
 * The boards along the far touchline from x0 to x1: as many whole ones as go in, the rest of the room shared out among them.
 * Words only where a letter is 13 pixels of the screen high; else the marks alone.
 */
function boardsFar(g, x0, x1, y, h, { k, dpr }) {
  const fs = h * 0.6, words = (fs * k) / dpr >= 12.6, list = [];
  let long = 0;
  for (let i = 0; ; i++) {
    const [who, name] = BOARDS[i % 6], cup = who === 'cup', mark = cup || who === 'dt', pad = h * 1.75, text = [name, y - h * 0.47, cup ? fs * 1.2 : fs, cup ? LETTERS : HANGUL, INK, cup ? 0.02 : -0.05];
    const wide = pad + (words ? say(g, k, text[0], x0, ...text.slice(1), false) + h * 0.5 : h * 1.9);
    if (long + wide > x1 - x0 || wide <= 0) break;
    list.push({ who, mark, pad, text, wide }); long += wide;
  }
  const more = (x1 - x0 - long) / (list.length || 1);
  inside(g, x0, y - h, x1 - x0, h, () => {
    box(g, x0, y - h, x1 - x0, h, INK);
    let x = x0;
    for (const b of list) {
      const w = b.wide + more, at = x + (words ? more / 2 : 0);
      const cup = b.who === 'cup';                              // the cup's board alone shines, the others are dark plates with their ink in the ///
      box(g, x, y - h, w - 0.22, h, cup ? GREEN : PLATE);
      slashes(g, at + h * 0.42, y - h * 0.78, h * 0.56, cup ? INK : boardInk(b.who));
      if (words) say(g, k, b.text[0], at + b.pad, ...b.text.slice(1, 4), cup ? INK : ASH, b.text[5]);
      x += w;
    }
    box(g, x0, y - h, x1 - x0, 0.16, mix(PAPER, INK, 0.25));
  });
}
/** The run along a goal line, seen from the pitch: inks and patterns. x = its foot, out = 1 right, -1 left, who = the boards from the top. */
function boardsSide(g, x, y0, y1, out, who) {
  const top = (y) => raised(x + out * EDGE.tilt, y, EDGE.high / UP), n = (y1 - y0) / who.length;
  const part = (a, b, ink, u = 0, v = 1) => { const at = (y, w) => { const t = top(y); return [x + (t[0] - x) * w, y + (t[1] - y) * w]; }; shape(g, [at(a, u), at(b, u), at(b, v), at(a, v)], ink); };
  who.forEach((w, i) => {
    const a = y0 + i * n, b = a + n, m = (q) => a + n * q;
    part(a, b, w === 'back' ? mix(FIELD2, INK, 0.62) : w === 'cup' ? GREEN : PLATE);
    if (w !== 'back' && w !== 'cup') part(m(0.02), m(0.98), boardInk(w), 0.82, 1);
    if (w === 'back') for (const q of [0.3, 0.42, 0.54]) { const p = (y, u) => { const t = top(y); return [x + (t[0] - x) * u, y + (t[1] - y) * u]; }; shape(g, [p(m(q), 0.16), p(m(q + 0.05), 0.16), p(m(q + 0.13), 0.84), p(m(q + 0.08), 0.84)], GREEN); }
  });
  g.strokeStyle = mix(PAPER, INK, 0.25); g.lineWidth = 0.16; trace(g, [top(y0), top(y1)]); g.stroke();
}
/** All boards of the place. */
export function boards(g, o) {
  const { far, near, side, deep, from, to, high, tilt } = EDGE, edge = mix(PAPER, INK, 0.3);
  for (const out of [-1, 1]) {
    const x = out > 0 ? W + side : -side, q = out > 0 ? W + deep : -deep, reach = tilt + 0.55, l = Math.min(x, q + out * reach), w = Math.abs(q + out * reach - x);
    boardsSide(g, x, far, from, out, out > 0 ? ['dt', 'KL', 'PP', 'KH', 'SY', 'cup'] : ['SY', 'PP', 'dt', 'KL', 'KH', 'cup']);
    // behind the goal they step back: a wall we see from the front above, one we see from behind below, a quiet board between
    box(g, l, from - high, w, high, COAL2); box(g, l, from - high, w, 0.16, edge);
    boardsSide(g, q, from, to, out, ['back']);
    box(g, l, to - high, w, high, COAL); box(g, l, to - high, w, 0.16, edge);
    boardsSide(g, x, to, near, out, out > 0 ? ['cup', 'PP', 'KL', 'dt', 'KH', 'SY'] : ['cup', 'KH', 'SY', 'dt', 'PP', 'KL']);
  }
  boardsFar(g, -side, W + side, far, high, o);
  // the near side shows its back: struts, and the light on its upper edge
  box(g, -side - 1.4, near - high, W + 2 * side + 2.8, high, COAL);
  for (let x = 0; x < W; x += 5.25) box(g, x, near - high, 0.28, high, COAL2);
  // ... on which each board's ink still shows
  const l = -side - 1.4, n = 18, w = (W + 2 * side + 2.8) / n;
  for (let i = 0; i < n; i++) box(g, l + i * w, near - high, w - 0.2, 0.42, BOARDS[(i + 2) % 6][0] === 'cup' ? GREEN : RULE);
}

// ---- people ---------------------------------------------------------------------------------------------------------------

const POSES = ['calm', 'calm2', 'up', 'up2', 'joyH', 'joyH2', 'joyA', 'joyA2', 'groan', 'clap', 'clap2'];
/**
 * One of the crowd: a head and shoulders. (x, y) = the middle of the shoulders, u = how wide he is (m), p = pose, b = the second
 * picture of it, c = { shirt, head, hand, legs (then he stands on his feet, with a shadow) } inks, q = 0..1, his own.
 */
export function person(g, x, y, u, p, b, c, q) {
  if (c.legs) {
    const f = y + u * 1.62; g.globalAlpha = 0.34; shape(g, [[x + u * 0.3, f - u * 0.05], [x + u * 0.2, f + u * 0.1], [x - u * 0.95, f + u * 0.52], [x - u * 1.25, f + u * 0.36], [x - u * 0.25, f - u * 0.08]], INK); g.globalAlpha = 1;
    g.fillStyle = c.legs; g.fillRect(x - u * 0.34, y + u * 0.4, u * 0.3, u * 1.2); g.fillRect(x + u * 0.04, y + u * 0.4, u * 0.3, u * 1.16);
  }
  const lift = p === 'up' ? 0.34 : p === 'joy' ? (b ? 0.52 : 0.36) + q * 0.12 : p === 'groan' ? -0.06 : p === 'clap' ? 0.2 : 0, sway = p === 'calm' ? (b ? 0.05 : -0.03) * (q < 0.5 ? 1 : -1) : p === 'up' ? (b ? 0.05 : -0.05) : 0;
  const cx = x + sway * u, cy = y - lift * u, hw = u * 0.41, low = y + u * 0.55;
  g.fillStyle = c.shirt; g.beginPath(); g.moveTo(cx - hw, low); g.lineTo(cx - hw, cy + u * 0.16); g.quadraticCurveTo(cx - hw, cy - u * 0.11, cx, cy - u * 0.11); g.quadraticCurveTo(cx + hw, cy - u * 0.11, cx + hw, cy + u * 0.16); g.lineTo(cx + hw, low); g.fill();
  // (2026-12-25, the owner's "관중도 디테일한 2D로": with c.px - pixels a metre - he is somebody: hair or a hat, a face, a scarf or a zip, a darker side.
  //  Without it, and where he is too small for it, he is the head and shoulders he was)
  const fine = c.px ? c.px * u : 0, kind = Math.floor(q * 10), hair = c.hair || '#17130f';
  if (fine >= 9) {
    g.fillStyle = 'rgba(0,0,0,.17)'; g.beginPath(); g.moveTo(cx + hw * 0.3, low); g.lineTo(cx + hw * 0.3, cy + u * 0.02); g.quadraticCurveTo(cx + hw, cy - u * 0.09, cx + hw, cy + u * 0.16); g.lineTo(cx + hw, low); g.fill();
    if (c.scarf) { g.fillStyle = c.scarf; g.fillRect(cx - hw * 0.8, cy - u * 0.07, hw * 1.6, u * 0.11); g.fillRect(cx + (q < 0.5 ? -1 : 1) * hw * 0.42 - u * 0.055, cy + u * 0.02, u * 0.11, u * 0.3); }
    else if (kind % 3 === 0) { g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = u * 0.035; g.lineCap = 'butt'; g.beginPath(); g.moveTo(cx, cy - u * 0.08); g.lineTo(cx, low); g.stroke(); }
    else if (kind % 3 === 1) { g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(cx - hw, cy + u * 0.2, hw * 2, u * 0.09); }
  }
  const arms = (e, h) => { for (const s of [-1, 1]) { g.strokeStyle = c.shirt; g.lineWidth = u * 0.17; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx + s * hw * 0.8, cy + u * 0.04); g.lineTo(cx + s * u * e[0], cy + u * e[1]); g.stroke(); g.strokeStyle = c.hand; g.lineWidth = u * 0.13; g.beginPath(); g.moveTo(cx + s * u * e[0], cy + u * e[1]); g.lineTo(cx + s * u * h[0], cy + u * h[1]); g.stroke(); } };
  if (p === 'joy') arms([0.5, -0.3], b ? [0.42, -0.78] : [0.56, -0.7]);
  if (p === 'groan' && q < 0.7) arms([0.5, -0.14], [0.2, -0.42]);
  if (p === 'up' && q > 0.82) arms([0.48, -0.26], [0.5, -0.66]);
  const hx = cx + (p === 'calm' ? (q - 0.5) * 0.05 * u : 0), hy = cy - u * 0.27 + (p === 'groan' ? u * 0.05 : 0), hr = u * 0.215;
  g.fillStyle = c.back && fine >= 9 ? hair : c.head; g.beginPath(); g.arc(hx, hy, hr, 0, 6.2832); g.fill();
  if (fine >= 9 && !c.back) {
    // his hair from the top of his head down to his brow (long hair falls beside his face), or a hat in his colours with its rim
    const hat = c.hat && kind >= 7;
    if (!hat && (kind === 4 || kind === 5)) { g.fillStyle = hair; g.fillRect(hx - hr * 1.08, hy - hr * 0.2, hr * 0.36, hr * 1.5); g.fillRect(hx + hr * 0.72, hy - hr * 0.2, hr * 0.36, hr * 1.5); }
    g.fillStyle = hat ? c.hat : hair; g.beginPath(); g.arc(hx, hy, hr * 1.06, Math.PI, 2 * Math.PI); g.quadraticCurveTo(hx + (kind % 2 ? 0.3 : -0.3) * hr, hy - hr * (hat ? 0.2 : kind === 2 ? 0.95 : 0.55), hx - hr * 1.06, hy); g.fill();
    if (hat) { g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(hx - hr * 1.1, hy - hr * 0.3, hr * 2.2, hr * 0.24); }
    if (fine >= 14) {
      g.fillStyle = 'rgba(22,16,13,.82)'; for (const s of [-1, 1]) { g.beginPath(); g.arc(hx + s * hr * 0.36, hy + hr * 0.16, hr * 0.11, 0, 6.2832); g.fill(); }
      if (p === 'joy') { g.beginPath(); g.ellipse(hx, hy + hr * 0.58, hr * 0.27, hr * 0.21, 0, 0, 6.2832); g.fill(); }
      else { g.strokeStyle = 'rgba(22,16,13,.7)'; g.lineWidth = hr * 0.11; g.lineCap = 'round'; g.beginPath(); if (p === 'groan') { g.moveTo(hx - hr * 0.22, hy + hr * 0.62); g.lineTo(hx + hr * 0.22, hy + hr * 0.62); } else g.arc(hx, hy + hr * 0.38, hr * 0.26, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke(); }
    }
  }
  // (a scarf held up over his head between his two hands: some of those who cheer for their side)
  if (fine >= 9 && p === 'joy' && c.scarf && q > 0.7) { const h = b ? [0.42, -0.78] : [0.56, -0.7]; g.strokeStyle = c.scarf; g.lineWidth = u * 0.15; g.lineCap = 'butt'; g.beginPath(); g.moveTo(cx - u * h[0], cy + u * h[1]); g.lineTo(cx + u * h[0], cy + u * h[1]); g.stroke(); g.strokeStyle = c.shirt; g.lineWidth = u * 0.05; g.stroke(); }
  if (p === 'groan' && q < 0.7) { g.fillStyle = c.hand; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * u * 0.19, cy - u * 0.36, u * 0.085, 0, 6.2832); g.fill(); } }
  if (p === 'clap') arms([0.5, 0.2], b ? [0.07, -0.02] : [0.26, -0.1]);
}
/** Who sits where in a block of w x h m: rows of people a step apart, every other row half a place aside, the front row last. */
function seats(kind, w, rows, step, wide, legs) {
  const l = [], each = legs ? 2 * wide : wide;
  if (kind === 'side') { for (let j = 0; (j + 1.2) * each <= w; j++) for (let i = rows - 1; i >= 0; i--) l.push({ x: (i + 0.5) * step, y: (j + 0.7 + (i % 2) * 0.5) * each, row: i }); } else for (let j = rows - 1; j >= 0; j--) for (let i = 0; (i + 1) * wide <= w + 0.01; i++) l.push({ x: (i + 0.5 + (j % 2 ? 0.22 : -0.22)) * wide, y: -j * step, row: j });
  return l;
}
/** The shelter of a bench, its floor hidden by the boards: how = 'dugout' (glass and a roof) or 'tent' (a school's white cloth). x..x + 12.4, y = the boards' upper edge. */
function shelter(g, x, y, how, ink) {
  if (how === 'tent') {
    for (const i of [0.3, 6, 11.8]) box(g, x + i, y - 5, 0.3, 5, ASH);
    shape(g, [[x - 0.4, y - 4.6], [x + 1.6, y - 6.6], [x + 10.8, y - 6.6], [x + 12.8, y - 4.6]], PAPER); shape(g, [[x + 6.2, y - 4.6], [x + 6.2, y - 6.6], [x + 10.8, y - 6.6], [x + 12.8, y - 4.6]], PAPER2);
    box(g, x - 0.4, y - 4.6, 13.2, 0.9, ink); for (let i = 0; i < 11; i++) box(g, x - 0.4 + i * 1.2 + 1.05, y - 4.6, 0.15, 0.9, mix(ink, INK, 0.35));
    return;
  }
  box(g, x, y - 4.9, 12.4, 4.9, mix(COAL, INK, 0.35)); shape(g, [[x + 2.6, y - 4.6], [x + 5, y - 4.6], [x + 3.3, y], [x + 0.9, y]], COAL2); shape(g, [[x + 8.6, y - 4.6], [x + 9.6, y - 4.6], [x + 7.9, y], [x + 6.9, y]], COAL2);
  box(g, x - 0.35, y - 5.5, 13.1, 0.9, ink); box(g, x - 0.35, y - 5.65, 13.1, 0.2, PAPER); box(g, x - 0.1, y - 4.6, 0.32, 4.6, ASH); box(g, x + 12.2, y - 4.6, 0.32, 4.6, ASH);
}
/** How long a mood lasts (ms), and which one gives way to which. */
const SPELL = { joy: 5200, groan: 1700, clap: 1500, rise: 900 }, RANK = { rise: 0, clap: 1, groan: 2, joy: 3 };
/** How a block's people are dressed: who = 0 home, 1 both, 2 away. */
const FANS = [[0.88, 0.06], [0.88, 0.06], [0.46, 0.46], [0.46, 0.46], [0.06, 0.88], [0.06, 0.88]];
const PLAIN = [RULE, COAL2, '#323833', '#454c46', '#4a4038', '#2f3a4a', '#5a5a52', '#3d2f3a'];
/** The faces and the hair of the people, and the plastic of an empty seat. */
export const SKINS = ['#e6b98f', '#d3a27a', '#bd8a62', '#f0cba6', '#96684a'];
export const HAIRS = ['#15120f', '#2a1c12', '#3c2a1b', '#5c4733', '#0f0f12', '#77736c'];
const SEAT = '#3a4652';

/**
 * The people of a place. sets = [{ kind 'far' | 'side' | 'near' | 'bench', w (m along the stand), rows, step, wide (m a person), fill (share
 * of taken places), legs (they stand about), at: [[x, y, look, flip]] }]; (x, y) = the upper left corner of a block's tile, look = FANS.
 * jobs() paints the tiles (a list of small jobs), cue() tells what happened, draw() copies the tile every block shows now.
 */
export class Crowd {
  /** room = how many pixels all the tiles may have together, most = pixels a metre: they get smaller (and softer) rather than more. */
  constructor({ v, inks, k, make, sets, room = Infinity, most = 16 }) {
    Object.assign(this, { v, inks, make, sets });
    this.mood = null;                         // { kind 'joy' | 'groan' | 'clap', side (whose people), x, y, t0 }
    this.rise = [0, 0];                       // how close an attack is to the left and the right goal, 0..1, easing
    this.late = false;                        // the last seconds of a close match: hardly anybody sits
    this.last = 0;
    let n = 0, area = 0; const r = seeded(9);
    for (const s of sets) {
      s.pad = 0.9; s.tw = (s.kind === 'side' ? s.rows * s.step : s.w) + 2 * s.pad; s.th = s.kind === 'bench' ? 7.6 : (s.kind === 'side' ? s.w : (s.rows - 1) * s.step + 1) + 2.6 + (s.legs ? 2.2 : 0);
      s.blocks = s.at.map(([x, y, look, flip]) => ({ x, y, look, flip: !!flip, ph: r(), up: false, since: -1e9, n: n++ }));
      s.looks = [...new Set(s.at.map((a) => a[2]))]; s.list = s.kind === 'near' ? ['calm', 'calm2', 'up', 'joyH', 'joyA'] : POSES;
      area += s.tw * s.th * s.looks.length * s.list.length;
    }
    this.k = Math.min(k, most, Math.sqrt(room / area));
  }
  jobs() {
    return this.sets.flatMap((s) => {
      // (a row of empty pixels under every tile: a scaled copy takes in half a pixel of its neighbour)
      const { looks, list } = s, w = Math.ceil(s.tw * this.k), h = Math.ceil(s.th * this.k) + 2;
      s.w0 = w; s.h0 = h; s.col = Object.fromEntries(looks.map((l, i) => [l, i])); s.row = Object.fromEntries(POSES.map((p) => [p, Math.max(0, list.indexOf(p))]));
      let g = null;
      return [() => { s.pic = this.make(w * looks.length, h * list.length); g = s.pic && s.pic.getContext('2d'); if (!g) s.pic = null; },
        ...list.flatMap((p, j) => looks.map((l, i) => () => { if (g) this.tile(g, s, l, p, i * w, j * h); }))];
    });
  }
  /** One block in one state. */
  tile(g, s, look, pose, px, py) {
    const k = this.k, r = seeded(100 + look), [h, a] = FANS[look], b = pose.endsWith('2'), kind = pose.replace(/2$|[HA]2?$/, ''), whose = pose.startsWith('joyH') ? 0 : pose.startsWith('joyA') ? 1 : -1;
    g.save(); g.setTransform(k, 0, 0, k, px, py); g.beginPath(); g.rect(0, 0, s.tw, s.th); g.clip();
    if (s.kind === 'bench') { this.bench(g, s, look ? 1 : 0, kind, whose, b); g.restore(); return; }
    for (const q of seats(s.kind, s.w, s.rows, s.step, s.wide, s.legs)) {
      const seat = r(), lab = r(), of = r(), pick = r(), own = r(), jx = (r() - 0.5) * 0.24, jy = (r() - 0.5) * 0.14;
      const sx = s.pad + q.x, sy = s.kind === 'side' ? 1.6 + q.y : s.th - 1 + q.y;
      if (seat > (s.fill ?? this.v.crowd * 0.62 + 0.4)) {
        // (an empty place is a seat: its back and its edge, dim)
        if (k * s.wide >= 9 && !s.legs) { const sw = s.wide * 0.74, shade = s.kind === 'near' ? 0.72 : 0.5 - 0.3 * (1 - q.row / (s.rows + 0.6)); g.fillStyle = mix(SEAT, INK, shade + 0.12); g.fillRect(sx - sw / 2, sy - s.wide * 0.02, sw, s.wide * 0.5); g.fillStyle = mix(SEAT, INK, shade); g.fillRect(sx - sw / 2, sy - s.wide * 0.02, sw, s.wide * 0.1); }
        continue;
      }
      const fan = lab < 0.34 + this.v.crowd * 0.3 ? (of < h ? 0 : of < h + a ? 1 : -1) : -1;
      const lit = s.kind === 'near' ? 0.3 : 1 - q.row / (s.rows + 0.6), dark = s.kind === 'near' ? 0.62 : (fan >= 0 ? 0.6 : 0.5) * (1 - lit) + 0.2;
      const tone = Math.floor(((own * 13) % 1) * SKINS.length), dim = 0.5 * (1 - lit) + (s.kind === 'near' ? 0.5 : 0.16);
      const c = { shirt: mix(fan >= 0 ? this.inks[fan] : PLAIN[Math.floor(pick * PLAIN.length)], INK, dark), head: s.kind === 'near' ? '#141311' : mix(own < 0.5 ? '#8f7c68' : '#6f6052', INK, 0.5 * (1 - lit) + 0.34), hand: mix(SKIN, INK, 0.5 * (1 - lit) + 0.12), legs: s.legs ? (pick < 0.5 ? '#1d2322' : '#2b3036') : '' };
      if (k * s.wide >= 9) { c.px = k; c.back = s.kind === 'near'; c.head = c.back ? c.head : mix(SKINS[tone], INK, dim); c.hair = mix(HAIRS[Math.floor(((pick * 17) % 1) * HAIRS.length)], INK, c.back ? 0.35 : 0.1 + 0.3 * (1 - lit)); if (fan >= 0) { c.scarf = ((own * 5) % 1) < 0.6 ? mix(mix(this.inks[fan], PAPER, 0.62), INK, dark * 0.55) : ''; c.hat = mix(this.inks[fan], INK, dark * 0.5); } }
      const x = s.pad + q.x + jx * s.wide, y = s.kind === 'side' ? 1.6 + q.y + jy : s.th - 1 + q.y + jy;
      const p = whose < 0 ? kind : fan === whose || (fan < 0 && own < 0.3 && this.v.crowd < 0.95) ? 'joy' : 'calm';
      person(g, x, y, s.wide * 1.04, p, b !== (own > 0.5 && p !== 'groan'), c, (own * 7) % 1);
    }
    g.restore();
  }
  /** A team's bench: the shelter, five men in it, the coach beside it at the edge of the boards. */
  bench(g, s, side, kind, whose, b) {
    const ink = this.inks[side], y = s.th - 0.05, r = seeded(300 + side), p = whose < 0 ? kind : whose === side ? 'joy' : 'groan', x0 = side ? 4.6 : 0.6;
    shelter(g, x0, y, this.v.bench, ink);
    for (let i = 0; i < 5; i++) { const staff = i === (side ? 0 : 4), q = r(); person(g, x0 + 1.75 + i * 2.2, y - 1.15 + (this.v.bench === 'tent' ? 0.1 : 0), 2.05, p, b !== (q > 0.5), { shirt: staff ? '#20262a' : mix(ink, INK, 0.16 + 0.12 * (i % 2)), head: mix(i % 2 ? '#7d6b5a' : '#93806b', INK, 0.12), hand: mix(SKIN, INK, 0.14) }, q); }
    person(g, side ? 2.2 : x0 + 14.6, y - 2.1, 2.05, p === 'calm' ? 'calm' : p, b, { shirt: '#262c31', head: '#93806b', hand: SKIN }, 0.9);
    box(g, side ? 2.2 - 0.28 : x0 + 14.6 - 0.28, y - 2.2, 0.56, 1.1, PAPER);
  }
  /**
   * Something happened at (x, y). kind = 'joy' 'groan' 'clap' 'rise', side = whose people feel it (0 home, 1 away, -1 all; the
   * others feel the opposite), ms = how long, reach = how far off anybody cares (m). A small thing does not end a great one.
   */
  cue(kind, side, x, y, now, { ms = SPELL[kind], reach = 999 } = {}) {
    const m = this.mood;
    if (m && now - m.t0 < m.ms && RANK[m.kind] > RANK[kind]) return;
    this.mood = { kind, side, x, y, t0: now, ms, reach };
  }
  /**
   * What a crowd does of its own accord while nothing happens (ms = for how long now): the fans of one side clap together, and
   * in a great ground a wave of people who get up runs round it. A function of the place that gives a pose or '', or null.
   */
  song(ms) {
    const full = this.v.crowd, n = Math.floor((ms - 9000) / 13000), t = (ms - 9000 - n * 13000) / 1000;
    if (n < 0 || t > 4.6 || full < 0.35) return null;
    if (full >= 0.6 && n % 3 === 2) { const at = (t - 0.2) * 52; return (x, y) => { const d = at - (x - WORLD.x) - (y > 20 ? 0 : 6); return d > 0 && d < 15 ? 'up' : ''; }; }
    const side = n % 2;
    return (x, y, home, s) => (t < 3.6 && home === side ? `clap${Math.floor(s * 3.4) % 2 ? '2' : ''}` : '');
  }
  /** Copies the people who show. d = danger -1..1, still = nobody moves by himself. */
  draw(ctx, cam, d, now, still) {
    const dt = Math.min(200, Math.max(0, now - this.last)), m = this.mood, k = this.k; this.last = now;
    const near = [Math.max(0, -d), Math.max(0, d)];
    for (const i of [0, 1]) this.rise[i] += (near[i] - this.rise[i]) * (1 - Math.exp(-dt / (near[i] > this.rise[i] ? 260 : 900)));
    const len = m ? m.ms : 0;
    if (m || Math.abs(d) > 0.3 || this.late || !this.idle) this.idle = now;
    const song = still ? null : this.song(now - this.idle);
    if (m && now - m.t0 > len + 900) this.mood = null;
    for (const s of this.sets) {
      if (!s.pic) continue;
      for (const b of s.blocks) {
        const w = s.tw, h = s.th;
        if (b.x > cam.x + cam.w || b.x + w < cam.x || b.y > cam.y + cam.h || b.y + h < cam.y) continue;
        const cx = b.x + w / 2, cy = b.y + h / 2, home = s.kind === 'bench' ? (b.look ? 1 : 0) : b.look < 2 ? 0 : b.look > 3 ? 1 : -1;
        let pose = '', bob = 0;
        const far = m ? Math.hypot(cx - m.x, cy - m.y) : 0, t = m && far < m.reach ? now - m.t0 - far * 9 - b.ph * 160 : -1;       // it runs round the ground like a wave
        if (m && t > 0 && t < len) {
          const beat = (now / 1000) * 3 + b.ph;
          if (m.kind === 'joy') {
            if (home < 0 || home === m.side) { pose = (m.side ? 'joyA' : 'joyH') + (!still && Math.floor(beat * 2) % 2 ? '2' : ''); bob = still ? 0 : Math.abs(Math.sin(beat * Math.PI)) * 0.42 * Math.min(1, (len - t) / 900); } else pose = 'groan';
          } else if (m.kind === 'groan') pose = home >= 0 && home !== m.side ? (t > 300 ? `clap${!still && Math.floor(beat * 2.4) % 2 ? '2' : ''}` : 'up') : t < 320 ? 'up' : 'groan';
          else if (m.kind === 'rise') pose = 'up';
          else if (home < 0 || m.side < 0 || home === m.side) pose = `clap${!still && Math.floor(beat * 2.4) % 2 ? '2' : ''}`;
        }
        if (!pose && !b.up && song && t < 0) pose = song(cx, cy, home, now / 1000 + b.ph * 0.1);
        if (!pose) {
          const end = Math.max(this.rise[0] * (1 - cx / W), this.rise[1] * (cx / W)) + (s.kind === 'side' ? 0.12 * Math.sign(this.rise[cx > MX ? 1 : 0] > 0.3) : 0), want = end + (this.late ? 0.34 : 0) > 0.42 + b.ph * 0.2 - (b.up ? 0.14 : 0);
          if (want !== b.up && now - b.since > 420) { b.up = want; b.since = now; }
          const slow = !still && ((now / 1000) * (b.up ? 0.9 : 0.27) + b.ph * 9) % 1 < 0.5;
          pose = b.up ? (slow ? 'up2' : 'up') : slow ? 'calm2' : 'calm';
          bob = still ? 0 : Math.sin((now / 1000) * 1.6 + b.ph * 40) * 0.05;
        }
        const sx = s.col[b.look] * s.w0, sy = s.row[pose] * s.h0;
        if (b.flip) { ctx.save(); ctx.translate(2 * b.x + w, 0); ctx.scale(-1, 1); }
        ctx.drawImage(s.pic, sx, sy, s.w0, s.h0, b.x, b.y - bob, s.w0 / k, s.h0 / k);
        if (b.flip) ctx.restore();
      }
    }
  }
}
