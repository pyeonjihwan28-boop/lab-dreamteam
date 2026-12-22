// view/stands.js - what stands round the pitch: the boards of the cup and the four labs, the stands and houses of each place, and
// the people in them, who breathe, rise when an attack comes near, jump at a goal and sink at a near miss. Everything still is
// painted once into the picture of the WORLD; the people are tiles of a few states that are only copied (Crowd).

import { LAB as LABS } from '../data.js';
import { FIELD } from '../live-sim.js';
import { ASH, COAL, COAL2, FIELD as GREEN, FIELD2, GOLD, INK, LAB, PAPER, PAPER2, RULE, SKIN, SLASH } from '../palette.js';
import { UP, raised } from './camera.js';
import { WORLD } from './ground.js';
import { SUN, mix, seeded, shape, trace } from './pen.js';
import { venueOf } from './venues.js';

const W = FIELD.w, H = FIELD.h, MX = W / 2, MY = H / 2, X0 = WORLD.x, X1 = WORLD.x + WORLD.w, Y0 = WORLD.y, Y1 = WORLD.y + WORLD.h;
/**
 * Where the boards stand, m. The ball comes back at the lines themselves, so they stand right behind them; behind the goals they
 * step back and leave room for the net. `high` = how far up the picture a board goes.
 */
export const EDGE = Object.freeze({ far: -1.1, near: 105.4, side: 1.15, deep: 4.7, from: 38.6, to: 63.4, high: 2.5, tilt: 0.9 });
const box = (g, x, y, w, h, ink) => { g.fillStyle = ink; g.fillRect(x, y, w, h); };
/** Runs fn with everything outside the rectangle covered. */
const inside = (g, x, y, w, h, fn) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); fn(); g.restore(); };

// ---- boards ---------------------------------------------------------------------------------------------------------------

/** The lab's black pattern on its ink, in a field of w x h. */
const PATTERN = {
  KH: (g, x, y, w, h) => { for (let i = h * 0.24; i < w - h * 0.1; i += h * 0.58) box(g, x + i, y, h * 0.24, h, INK); },
  SY: (g, x, y, w, h) => { box(g, x, y + h * 0.18, w, h * 0.2, INK); box(g, x, y + h * 0.6, w, h * 0.2, INK); },
  KL: (g, x, y, w, h) => shape(g, [[x + w * 0.5, y], [x + w * 0.5 + h * 0.5, y], [x + w * 0.5 + h * 0.5 - h * SLASH, y + h], [x + w * 0.5 - h * SLASH, y + h]], INK),
  PP: (g, x, y, w, h) => box(g, x + w / 2, y, w / 2, h, INK),
};
/** The ///, s high, its lower left corner at (x, y + s). */
function slashes(g, x, y, s, ink) { for (let k = 0; k < 3; k++) { const q = x + k * s * 0.47; shape(g, [[q + s * SLASH, y], [q + s * SLASH + s * 0.3, y], [q + s * 0.3, y + s], [q, y + s]], ink); } }
/** Who has a board: the cup, the four labs, our team. */
const BOARDS = [['cup', 'LAB FOOTBALL CUP'], ['KH', LABS.KH.short], ['SY', LABS.SY.short], ['dt', '연구실 드림팀'], ['KL', LABS.KL.short], ['PP', LABS.PP.short]];
const boardInk = (who) => (who === 'cup' ? GREEN : who === 'dt' ? PAPER : LAB[who]);
export const LETTERS = '"Barlow Condensed", "Gothic A1", "Arial Narrow", sans-serif', HANGUL = '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
/** Words painted in pixels at a place in metres, where the letters are drawn best; size in m. Gives how wide they are, m. */
function say(g, k, text, x, y, size, face, ink, space = 0, paint = true) {
  g.save(); g.setTransform(1, 0, 0, 1, (x - X0) * k, (y - Y0) * k); g.font = `900 ${(size * k).toFixed(1)}px ${face}`; g.fillStyle = ink; g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = `${(space * size * k).toFixed(2)}px`;
  const m = g.measureText(text), wide = m && m.width ? m.width / k : text.length * size * 0.8;
  if (paint) g.fillText(text, 0, 0);
  g.restore();
  return wide;
}
/** A run of boards along the far touchline from x0 to x1; words only where a letter is 13 pixels of the screen high. */
function boardsFar(g, x0, x1, y, h, { k, dpr, from = 0, first = 0 }) {
  const fs = h * 0.6, words = (fs * k) / dpr >= 12.6;
  inside(g, x0, y - h, x1 - x0, h, () => {
    box(g, x0, y - h, x1 - x0, h, INK);
    for (let x = x0 - from, i = first; x < x1; i++) {
      const [who, name] = BOARDS[i % 6], cup = who === 'cup', mark = cup || who === 'dt', pad = mark ? h * 1.75 : h * 1.62, text = [k, name, x + pad, y - h * 0.47, cup ? fs * 1.2 : fs, cup ? LETTERS : HANGUL, INK, cup ? 0.02 : -0.05];
      const wide = pad + (words ? say(g, ...text, false) + h * 0.55 : h * 1.9);
      box(g, x, y - h, wide - 0.22, h, boardInk(who));
      if (mark) slashes(g, x + h * 0.42, y - h * 0.78, h * 0.56, INK); else inside(g, x, y - h, h * 1.4, h, () => PATTERN[who](g, x, y - h, h * 1.4, h));
      if (words) say(g, ...text);
      x += wide;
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
    part(a, b, w === 'back' ? mix(FIELD2, INK, 0.62) : boardInk(w));
    if (w === 'KH') { part(m(0.36), m(0.44), INK); part(m(0.56), m(0.64), INK); }
    if (w === 'SY') { part(m(0.3), m(0.7), INK, 0.2, 0.42); part(m(0.3), m(0.7), INK, 0.62, 0.84); }
    if (w === 'KL') { const p = (y, u) => { const t = top(y); return [x + (t[0] - x) * u, y + (t[1] - y) * u]; }; shape(g, [p(m(0.32), 0), p(m(0.48), 0), p(m(0.68), 1), p(m(0.52), 1)], INK); }
    if (w === 'PP') part(m(0.5), b, INK);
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
  boardsFar(g, -side, W + side, far, high, { ...o, from: 6 });
  // the near side shows its back: struts, and the light on its upper edge
  box(g, -side - 1.4, near - high, W + 2 * side + 2.8, high, COAL);
  for (let x = 0; x < W; x += 5.25) box(g, x, near - high, 0.28, high, COAL2);
  box(g, -side - 1.4, near - high, W + 2 * side + 2.8, 0.16, mix(PAPER, INK, 0.35));
}

// ---- people ---------------------------------------------------------------------------------------------------------------

const POSES = ['calm', 'calm2', 'up', 'up2', 'joyH', 'joyH2', 'joyA', 'joyA2', 'groan', 'clap', 'clap2'];
/**
 * One of the crowd: a head and shoulders. (x, y) = the middle of the shoulders, u = how wide he is (m), p = pose, b = the second
 * picture of it, c = { shirt, head, hand } inks, q = 0..1, his own.
 */
function person(g, x, y, u, p, b, c, q) {
  const lift = p === 'up' ? 0.34 : p === 'joy' ? (b ? 0.52 : 0.36) + q * 0.12 : p === 'groan' ? -0.06 : p === 'clap' ? 0.2 : 0, sway = p === 'calm' ? (b ? 0.05 : -0.03) * (q < 0.5 ? 1 : -1) : p === 'up' ? (b ? 0.05 : -0.05) : 0;
  const cx = x + sway * u, cy = y - lift * u, hw = u * 0.41, low = y + u * 0.55;
  g.fillStyle = c.shirt; g.beginPath(); g.moveTo(cx - hw, low); g.lineTo(cx - hw, cy + u * 0.16); g.quadraticCurveTo(cx - hw, cy - u * 0.11, cx, cy - u * 0.11); g.quadraticCurveTo(cx + hw, cy - u * 0.11, cx + hw, cy + u * 0.16); g.lineTo(cx + hw, low); g.fill();
  const arms = (e, h) => { for (const s of [-1, 1]) { g.strokeStyle = c.shirt; g.lineWidth = u * 0.17; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx + s * hw * 0.8, cy + u * 0.04); g.lineTo(cx + s * u * e[0], cy + u * e[1]); g.stroke(); g.strokeStyle = c.hand; g.lineWidth = u * 0.13; g.beginPath(); g.moveTo(cx + s * u * e[0], cy + u * e[1]); g.lineTo(cx + s * u * h[0], cy + u * h[1]); g.stroke(); } };
  if (p === 'joy') arms([0.5, -0.3], b ? [0.42, -0.78] : [0.56, -0.7]);
  if (p === 'groan' && q < 0.7) arms([0.5, -0.14], [0.2, -0.42]);
  if (p === 'up' && q > 0.82) arms([0.48, -0.26], [0.5, -0.66]);
  g.fillStyle = c.head; g.beginPath(); g.arc(cx + (p === 'calm' ? (q - 0.5) * 0.05 * u : 0), cy - u * 0.27 + (p === 'groan' ? u * 0.05 : 0), u * 0.215, 0, 6.2832); g.fill();
  if (p === 'groan' && q < 0.7) { g.fillStyle = c.hand; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * u * 0.19, cy - u * 0.36, u * 0.085, 0, 6.2832); g.fill(); } }
  if (p === 'clap') { g.fillStyle = c.hand; for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * u * (b ? 0.05 : 0.2), cy + u * (b ? 0.1 : 0.14), u * 0.09, 0, 6.2832); g.fill(); } }
}
/** Who sits where in a block of w x h m: rows of people a step apart, every other row half a place aside, the front row last. */
function seats(kind, w, rows, step, wide) {
  const l = [];
  if (kind === 'side') { for (let j = 0; j * wide < w; j++) for (let i = rows - 1; i >= 0; i--) l.push({ x: (i + 0.5) * step, y: (j + 0.7 + (i % 2) * 0.5) * wide, row: i }); } else for (let j = rows - 1; j >= 0; j--) for (let i = 0; (i + 1) * wide <= w + 0.01; i++) l.push({ x: (i + 0.5 + (j % 2 ? 0.22 : -0.22)) * wide, y: -j * step, row: j });
  return l;
}
/** How a block's people are dressed: who = 0 home, 1 both, 2 away. */
const FANS = [[0.88, 0.06], [0.88, 0.06], [0.46, 0.46], [0.46, 0.46], [0.06, 0.88], [0.06, 0.88]];
const PLAIN = [RULE, '#4b534c', '#59625a', COAL2, '#2d3a40', '#4a4038', ASH, PAPER2];

/**
 * The people of a place. sets = [{ kind 'far' | 'side' | 'near', w (m along the stand), rows, step, wide (m a person), at: [[x, y, look, flip]] }].
 * jobs() paints the tiles (a list of small jobs), cue() tells what happened, draw() copies the tile every block shows now.
 */
export class Crowd {
  constructor({ v, inks, k, make, sets }) {
    Object.assign(this, { v, inks, make, sets });
    this.k = Math.min(k, 12);
    this.mood = null;                         // { kind 'joy' | 'groan' | 'clap', side (whose people), x, y, t0 }
    this.rise = [0, 0];                       // how close an attack is to the left and the right goal, 0..1, easing
    this.last = 0;
    let n = 0; const r = seeded(9);
    for (const s of sets) {
      s.pad = 0.9; s.tw = (s.kind === 'side' ? s.rows * s.step : s.w) + 2 * s.pad; s.th = (s.kind === 'side' ? s.w : (s.rows - 1) * s.step + 1) + 2.6;
      s.blocks = s.at.map(([x, y, look, flip]) => ({ x, y, look, flip: !!flip, ph: r(), up: false, since: -1e9, n: n++ }));
    }
  }
  jobs() {
    return this.sets.flatMap((s) => {
      const looks = [...new Set(s.at.map((a) => a[2]))], list = s.kind === 'near' ? ['calm', 'calm2', 'up', 'joyH', 'joyA'] : POSES, w = Math.ceil(s.tw * this.k), h = Math.ceil(s.th * this.k);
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
    for (const q of seats(s.kind, s.w, s.rows, s.step, s.wide)) {
      const seat = r(), lab = r(), of = r(), pick = r(), own = r(), jx = (r() - 0.5) * 0.24, jy = (r() - 0.5) * 0.14;
      if (seat > this.v.crowd * 0.62 + 0.4) continue;
      const fan = lab < 0.34 + this.v.crowd * 0.3 ? (of < h ? 0 : of < h + a ? 1 : -1) : -1;
      const lit = s.kind === 'near' ? 0.3 : 1 - q.row / (s.rows + 0.6), dark = s.kind === 'near' ? 0.62 : (fan >= 0 ? 0.6 : 0.5) * (1 - lit) + 0.06;
      const c = { shirt: mix(fan >= 0 ? this.inks[fan] : PLAIN[Math.floor(pick * PLAIN.length)], INK, dark), head: s.kind === 'near' ? '#141311' : mix(own < 0.5 ? '#8f7c68' : '#6f6052', INK, 0.62 * (1 - lit) + 0.08), hand: mix(SKIN, INK, 0.5 * (1 - lit) + 0.12) };
      const x = s.pad + q.x + jx * s.wide, y = s.kind === 'side' ? 1.6 + q.y + jy : s.th - 1 + q.y + jy;
      const p = whose < 0 ? kind : fan === whose || (fan < 0 && own < 0.3 && this.v.crowd < 0.95) ? 'joy' : 'calm';
      person(g, x, y, s.wide * 1.04, p, b !== (own > 0.5 && p !== 'groan'), c, (own * 7) % 1);
    }
    g.restore();
  }
  /** Something happened. side = whose people have reason to be glad (0 home, 1 away). */
  cue(kind, side, x, y, now) { this.mood = { kind, side, x, y, t0: now }; }
  /** Copies the people who show. d = danger -1..1, still = nobody moves by himself. */
  draw(ctx, cam, d, now, still) {
    const dt = Math.min(200, Math.max(0, now - this.last)), m = this.mood, k = this.k; this.last = now;
    const near = [Math.max(0, -d), Math.max(0, d)];
    for (const i of [0, 1]) this.rise[i] += (near[i] - this.rise[i]) * (1 - Math.exp(-dt / (near[i] > this.rise[i] ? 260 : 900)));
    const len = m ? { joy: 5200, groan: 1700, clap: 1500 }[m.kind] : 0;
    if (m && now - m.t0 > len + 600) this.mood = null;
    for (const s of this.sets) {
      if (!s.pic) continue;
      for (const b of s.blocks) {
        const w = s.tw, h = s.th;
        if (b.x > cam.x + cam.w || b.x + w < cam.x || b.y > cam.y + cam.h || b.y + h < cam.y) continue;
        const cx = b.x + w / 2, cy = b.y + h / 2, home = b.look < 2 ? 0 : b.look > 3 ? 1 : -1;
        let pose = '', bob = 0;
        const t = m ? now - m.t0 - Math.hypot(cx - m.x, cy - m.y) * 9 - b.ph * 160 : -1;       // it runs round the ground like a wave
        if (m && t > 0 && t < len) {
          const beat = (now / 1000) * 3 + b.ph;
          if (m.kind === 'joy') {
            if (home < 0 || home === m.side) { pose = (m.side ? 'joyA' : 'joyH') + (!still && Math.floor(beat * 2) % 2 ? '2' : ''); bob = still ? 0 : Math.abs(Math.sin(beat * Math.PI)) * 0.42 * Math.min(1, (len - t) / 900); } else pose = 'groan';
          } else if (m.kind === 'groan') pose = home >= 0 && home !== m.side ? (t > 300 ? `clap${!still && Math.floor(beat * 2.4) % 2 ? '2' : ''}` : 'up') : t < 320 ? 'up' : 'groan';
          else if (home < 0 || home === m.side) pose = `clap${!still && Math.floor(beat * 2.4) % 2 ? '2' : ''}`;
        }
        if (!pose) {
          const end = Math.max(this.rise[0] * (1 - cx / W), this.rise[1] * (cx / W)) + (s.kind === 'side' ? 0.12 * Math.sign(this.rise[cx > MX ? 1 : 0] > 0.3) : 0), want = end > 0.42 + b.ph * 0.2 - (b.up ? 0.14 : 0);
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

// ---- the places ------------------------------------------------------------------------------------------------------------

const BAY = 13.4, FARX = -1.65, SIDEY = -15.6, SEAT = 1.68;   // a block of a stand with its aisle; where the first one begins
/** The blocks of a ground with stands all round. */
function bowlSets(rows) {
  const row = [0, 1, 2, 0, 1, 3, 2, 4, 5, 3, 4, 5], far = [], left = [], right = [], near = [];
  for (let i = 0; i < 12; i++) { far.push([FARX + i * BAY - 0.9 + 0.6, 0, row[i]]); near.push([FARX + i * BAY - 0.9 + 0.6, 0, row[i]]); }
  for (let i = 0; i < 9; i++) { const y = SIDEY + i * 14; right.push([W + 6.7 - 0.9, y, [4, 5, 4, 3, 5, 4, 2, 5, 4][i]]); left.push([-6.7 + 0.9 - 6 * 1.62 - 1.8, y, [1, 0, 1, 2, 0, 1, 3, 0, 1][i], 1]); }
  const set = (kind, w, n, step, at) => ({ kind, w, rows: n, step, wide: SEAT, at });
  const f = set('far', BAY - 1.2, rows, 1.6, far), n = set('near', BAY - 1.2, 1, 1.6, near);
  // (x, y) of a tile is its upper left corner: the front row's shoulders stand at FRONT
  for (const a of f.at) a[1] = -4.7 - ((rows - 1) * 1.6 + 2.6);
  for (const a of n.at) a[1] = 108.6 - 2.6;
  return [f, set('side', 12.8, 6, 1.62, [...left, ...right]), n];
}
/** The still part of a stand: steps, aisles, empty seats, what is under the roof. */
function terraces(g, { rows }) {
  box(g, X0, Y0, X1 - X0, -3.4 - Y0, INK);
  for (const out of [-1, 1]) { const x = out > 0 ? W + 2.4 : X0; box(g, x, Y0, X1 - W - 2.4, Y1 - Y0, INK); }
  box(g, X0, EDGE.near, X1 - X0, Y1 - EDGE.near, INK);
  const line = mix(COAL2, INK, 0.25);
  for (let j = 0; j < rows; j++) box(g, X0, -4.35 - j * 1.6, X1 - X0, 0.14, line);
  for (let i = 0; i < 6; i++) for (const out of [-1, 1]) box(g, out > 0 ? W + 6.4 + i * 1.62 : -6.4 - i * 1.62 - 0.14, Y0, 0.14, Y1 - Y0, line);
  // aisles
  for (let i = 0; i <= 12; i++) for (let j = 0; j < rows; j++) for (const h of [0, 0.8]) box(g, FARX + i * BAY - 0.55, -4.55 - j * 1.6 - h, 1.05, 0.26, j < 2 ? RULE : COAL2);
  for (let i = 0; i <= 9; i++) for (let j = 0; j < 6; j++) for (const h of [0, 0.8]) for (const out of [-1, 1]) box(g, out > 0 ? W + 6.7 + j * 1.62 + h : -6.7 - j * 1.62 - h - 0.26, SIDEY + i * 14 - 0.35, 0.26, 1.05, j < 2 ? RULE : COAL2);
  // the walk between the boards and the first row
  for (const out of [-1, 1]) { box(g, out > 0 ? W + 2 : -6.2, Y0, 4.2, Y1 - Y0, COAL); box(g, out > 0 ? W + 6.2 : -6.4, Y0, 0.2, Y1 - Y0, RULE); }
  box(g, X0, EDGE.near, X1 - X0, 1.4, COAL);
}
/** The roof over the far stand, with its lamps. */
function roof(g, kind) {
  if (kind === 'stand') {
    for (let i = 0; i <= 12; i++) box(g, FARX + i * BAY - 0.25, -13.6, 0.4, 9, RULE);
    box(g, X0, Y0, X1 - X0, 2.6, COAL2); box(g, X0, -13.5, X1 - X0, 0.5, PAPER);
    for (let i = 0; i < 12; i++) box(g, FARX + (i + 0.5) * BAY - 2.2, -12.95, 4.4, 0.5, PAPER);
  } else {
    const at = (x) => -15.5 + ((x - MX) / 96) ** 2 * 1.5, l = [];
    for (let x = X0; x <= X1; x += 4) l.push([x, at(x)]);
    shape(g, [...l, [X1, Y0], [X0, Y0]], COAL2);
    g.strokeStyle = PAPER; g.lineWidth = 0.4; trace(g, l); g.stroke();
    for (let x = X0 + 2, i = 0; x < X1; x += 4.4, i++) box(g, x, at(x + 1.1) + 0.3, 2.2, 0.6, i % 2 ? PAPER : ASH);
  }
}

/** What a place is made of: { sets (its people), jobs (its still parts) }. o = { venue, k, dpr }. */
export function placeOf(g, o) {
  const v = venueOf(o.venue), rows = v.back === 'bowl' ? 6 : 5;
  return { sets: bowlSets(rows), jobs: [() => terraces(g, { rows }), () => roof(g, v.back), () => boards(g, o)] };
}
