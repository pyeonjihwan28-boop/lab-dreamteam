// walkout-stage.js - the picture of a player's entrance (walkout.js): two canvases with the words and the card of the page between
// them. Behind: the ground at night, painted once in the dark and once lit, and light laid over it - lamps that strike, beams, haze,
// rays. In front: the player himself, printed by the match (view/figure.js) and moved by it (walkout-man.js), with the light on him,
// the ball, the net, sparks, gold. Every grade has more of it than the one below.
//
//   layoutOf(w, h, o)   where things stand in a window of this size (also read by walkout.js for the words and the card)
//   createStage(back, front, { tier, card, plan }) -> { resize(w, h, layout), beside(films), cue(name, p, quiet), draw(at) -> { x, y, feet },
//     burning(), free() }
import { INK, FIELD, GOLD, PAPER, LAB } from './palette.js';
import { JOINT, UNIT, drawBall, drawMan, hash, mix } from './view/figure.js';
import { createMan, faceLook, standLook } from './walkout-man.js';

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const outCubic = (x) => 1 - (1 - clamp(x)) ** 3;
/** The light of a grade: its ink, a paler one for what burns, a deep one for the far end of the haze. */
export const LIGHT = Object.freeze({
  rook: { ink: '#b9c7bf', hot: '#eef4f0', deep: '#2c3732' }, reg: { ink: '#f3f8f5', hot: '#ffffff', deep: '#4c5a53' }, ace: { ink: '#22c55e', hot: '#c9ffd9', deep: '#0b5a2a' },
  star: { ink: FIELD, hot: '#d6ffe2', deep: '#0b6b31' }, leg: { ink: GOLD, hot: '#fff0b8', deep: '#8a5a08' },
});
/**
 * What each grade has: lamps that strike, how full the stand is seen, the tunnel he comes out of, how many sparks fly off the ball,
 * how strong the rays behind his card are, rings, the net before us, haze, flashes in the crowd, gold.
 */
export const MEANS = Object.freeze({
  rook: { lamps: 1, crowd: 0, door: false, sparks: 0, rays: 0, rings: 0, net: false, haze: 0, flashes: 0, gold: false, shake: 0.25 },
  reg: { lamps: 2, crowd: 0.35, door: false, sparks: 12, rays: 0.16, rings: 0, net: false, haze: 0, flashes: 0, gold: false, shake: 0.45 },
  ace: { lamps: 4, crowd: 0.8, door: false, sparks: 34, rays: 0.45, rings: 1, net: true, haze: 3, flashes: 10, gold: false, shake: 0.7 },
  star: { lamps: 4, crowd: 1, door: true, sparks: 64, rays: 0.8, rings: 1, net: true, haze: 7, flashes: 20, gold: false, shake: 1 },
  leg: { lamps: 6, crowd: 1, door: true, sparks: 96, rays: 1, rings: 2, net: true, haze: 7, flashes: 34, gold: true, shake: 1.35 },
});

/* ------------------------------------------------------------------ where things stand */

/** How tall the standing man is drawn, soles to hair, in metres of the pitch (view/figure.js at a front view). */
const TALL = 5.95;
/** The same with the arms down, the edge of light round him and the high drawing (HIGH) in it: as he stands before his card. */
const STOOD = 7;
/** Half of his width as he stands before his card, elbows and the edge of light with it, in parts of his height there. */
const BESIDE = 0.235;
/** The man is seen a little from above in a match; here he stands before us, so he is drawn this much narrower and higher. */
const NARROW = 0.95, HIGH = 1.035;

/**
 * The places in a window of w x h px. o.clues = how many letters the longer half of each clue has, o.fz = the player's text size,
 * o.lamps = how many floodlights. word = the clue's letters (reach = how far they can go to a side and stay in the picture), bar = the
 * plates (on an upright window one above the other), man = his height while he plays, card, hero = where he stands before it, type = the
 * grade; name and OVR are large on the card, so they are said nowhere else.
 */
export function layoutOf(w, h, { clues = [1, 1], fz = 1, lamps = 4, wide = 6 } = {}) {
  const tall = h > w * 1.05, side = !tall && h < 540, k = clamp(Math.min(w / 1366, h / 768) * (tall ? 1.7 : 1), 0.45, 2);
  const ground = h * (tall ? 0.57 : 0.6), mh = tall ? Math.min(h * 0.27, w * 0.6) : h * 0.36, mw = mh * 1.04, eye = ground - mh * 0.2;
  // while he plays: his feet, his height; wide = how many metres his movement needs beside him
  const feet = h * (tall ? 0.76 : side ? 0.86 : 0.84), man = Math.min(h * (tall ? 0.36 : 0.5), (w / wide) * TALL * 0.92);
  const words = clues.map((c) => {
    const gap = man * (tall ? 0.2 : 0.36), room = (w - gap) / 2 - Math.max(10, w * 0.025), size = Math.min(h * (tall ? 0.2 : side ? 0.36 : 0.33), room / Math.max(1, c), 460);
    return { size, gap, reach: Math.max(0, room - size * c), y: tall ? h * (c > 1 ? 0.262 : 0.3) : h * (side ? 0.33 : 0.31) };
  });
  const barH = clamp(Math.min(w, h) * 0.062, 30, 78) * fz, top = Math.min(...words.map((q) => q.y - q.size * 0.6)), bar = Math.max(6, top - barH - (tall ? barH + 6 : 0) - (side ? 4 : 10 * k));
  // the card stands on the grass, he before its right edge: he covers an eighth of it or so, all that is worth reading stays free
  const m = Math.min(w, h), tier = clamp(m * (tall ? 0.15 : side ? 0.17 : 0.115), 40, 172) * fz;
  let card, type;
  if (tall) {
    const cw = Math.min(w * 0.66, h * 0.42), ch = cw * 1.4, head = tier * 1.1 + 34 * fz + 12, foot = 30 * fz + 44;
    const y0 = Math.max(head + 10, (h - ch - head - foot) / 2 + head); card = { x: w / 2 - cw * 0.2, y: y0 + ch / 2, w: cw, h: ch };
    type = { x: w / 2, ay: y0 - 8, w: w * 0.92, tier: Math.min(tier, w / 4.2) };
  } else {
    const ch = Math.min(h * (side ? 0.84 : 0.76), 1000), cw = ch / 1.4, x = Math.max(w / 2, side ? w * 0.52 : 0), left = x - cw / 2, room = left - 24 - Math.max(16, w * 0.03);
    card = { x, y: h * (side ? 0.475 : 0.47), w: cw, h: ch };
    type = { x: left - Math.max(18, 30 * k), ay: h * 0.52, w: room, tier: Math.min(tier, room / 3.5) };
  }
  const hf = Math.min(h - (tall ? 56 : side ? 8 : 30) * fz, card.y + card.h / 2 + card.h * 0.085), tallness = hf - (card.y - card.h / 2 + card.h * 0.288), hero = { x: card.x + card.w * 0.37 + tallness * BESIDE, feet: hf, h: tallness };
  // the face: his head this large, a little above the middle
  const face = { r: tall ? Math.min(w * 0.2, h * 0.13) : h * (side ? 0.17 : 0.155), x: w / 2, y: h * (tall ? 0.4 : 0.42) };
  const row = { 1: [0.5], 2: [0.2, 0.8], 4: tall ? [0.15, 0.85, 0.39, 0.61] : [0.12, 0.88, 0.32, 0.68], 6: tall ? [0.13, 0.87, 0.29, 0.71, 0.43, 0.57] : [0.1, 0.9, 0.23, 0.77, 0.365, 0.635] }[lamps] || [0.5];
  // struck from the outside in: left, right, left, right
  const list = row.map((x) => { const out = Math.abs(x - 0.5) * 2; return { x: x * w, y: h * (lamps === 1 ? 0.035 : lerp(tall ? 0.085 : 0.07, tall ? 0.15 : side ? 0.17 : 0.15, out)), r: k * lerp(lamps === 6 ? 17 : 21, lamps === 6 ? 25 : 27, out) }; });
  return { w, h, k, tall, side, ground, eye, feet, man, mouth: { x: w / 2, w: mw, h: mh, y: ground }, words, bar, barH, card, hero, face, type, lamps: list };
}

/* ------------------------------------------------------------------ sprites: soft light, made once */

const rgb = (hexa) => [1, 3, 5].map((q) => parseInt(hexa.slice(q, q + 2), 16));
const rgba = (hexa, a) => `rgba(${rgb(hexa).join(',')},${a})`;
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
/** A sprite of one ink whose cover at (u, v), 0..1 each, is f(u, v). */
function sprite(w, h, ink, f) {
  const c = sheet(w, h), g = c.getContext('2d'), d = g.createImageData(w, h), [r, gr, b] = rgb(ink);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = (y * w + x) * 4; d.data[q] = r; d.data[q + 1] = gr; d.data[q + 2] = b; d.data[q + 3] = 255 * clamp(f((x + 0.5) / w, (y + 0.5) / h)); }
  g.putImageData(d, 0, 0);
  return c;
}
const glowOf = (ink, p = 2.2) => sprite(96, 96, ink, (u, v) => clamp(1 - Math.hypot(u - 0.5, v - 0.5) * 2) ** p);
/** A light out of focus: an even round with a brighter edge. */
const discOf = (ink) => sprite(64, 64, ink, (u, v) => { const r = Math.hypot(u - 0.5, v - 0.5) * 2; return r > 1 ? 0 : (0.5 + 0.5 * r ** 5) * clamp((1 - r) * 14); });
/** A beam from the top: it widens and fades on its way down, soft at both edges. */
const beamOf = (ink) => sprite(64, 128, ink, (u, v) => { const half = 0.05 + 0.42 * v, q = Math.abs(u - 0.5) / half; return q > 1 ? 0 : (1 - q * q) ** 1.6 * (1 - v) ** 1.25 * smooth(v * 14) * 0.9; });
/** A cloud of haze: a few soft rounds in one another. */
const hazeOf = (ink, seed) => {
  const b = Array.from({ length: 9 }, (_, i) => { const q = hash(`haze${seed}${i}`); return [0.24 + 0.52 * ((q % 97) / 97), 0.38 + 0.24 * ((q >>> 8) % 89) / 89, 0.14 + 0.14 * ((q >>> 16) % 83) / 83]; });
  return sprite(120, 60, ink, (u, v) => { let a = 0; for (const [x, y, r] of b) a += 0.32 * clamp(1 - Math.hypot(u - x, (v - y) * 0.62) / r) ** 2; return Math.min(0.75, a) * smooth(Math.min(u, 1 - u) * 6) * smooth(Math.min(v, 1 - v) * 5); });
};

/* ------------------------------------------------------------------ the stadium, painted once in the dark and once lit */

const lum = (c, k) => mix('#000000', c, k);
function stadium(g, L, lit, M) {
  const { w, h, k, ground, mouth } = L, cx = mouth.x, crowd = M.crowd;
  // the night: nearly black, a breath of green over the roof
  let f = g.createLinearGradient(0, 0, 0, ground);
  f.addColorStop(0, lit ? '#050a08' : '#020403'); f.addColorStop(0.55, lit ? '#0c1a13' : '#040806'); f.addColorStop(1, lit ? '#0f2418' : '#050a07');
  g.fillStyle = f; g.fillRect(0, 0, w, h);
  // the stand: a bowl of two tiers round us, higher at the sides
  const bow = (x, y, d) => y - d * ((x - cx) / (w / 2)) ** 2, top = ground - mouth.h * (L.tall ? 1.62 : 1.38), mid = ground - mouth.h;
  const band = (y0, d0, y1, d1, fill) => { g.fillStyle = fill; g.beginPath(); for (let q = 0; q <= 24; q++) { const x = (q / 24) * w; g.lineTo(x, bow(x, y0, d0)); } for (let q = 24; q >= 0; q--) { const x = (q / 24) * w; g.lineTo(x, bow(x, y1, d1)); } g.closePath(); g.fill(); };
  const rise = h * 0.1, low = h * 0.02;
  band(top, rise, ground, 0, lit ? mix('#0a1410', '#10201a', crowd) : '#060b09');
  // the crowd: dabs in rows, dark and calm, here and there an ink of the four labs
  const seats = (y0, d0, y1, d1, rows) => {
    const path = new Map();
    for (let r = 0; r < rows; r++) {
      const v = (r + 0.5) / rows, y = lerp(y0, y1, v), d = lerp(d0, d1, v), step = (4.6 + 2.2 * v) * Math.max(k, 0.62), size = step * 0.56;
      for (let x = ((r % 2) * step) / 2, i = 0; x < w; x += step, i++) {
        // (a cheap chance: some twenty thousand people are painted here in a few hundredths of a second)
        const n = (Math.imul(i * 7919 + r * 104729 + 17, 2654435761) >>> 9), b = (n % 97) / 97;
        if (b < 0.16) continue;
        const ink = lit && n % 23 === 0 ? 5 + ((n >>> 8) % 4) : Math.floor(b * 5);
        if (!path.has(ink)) path.set(ink, []);
        path.get(ink).push(x, bow(x, y, d) + ((n >>> 5) % 3), size);
      }
    }
    for (const [ink, l] of path) {
      g.fillStyle = ink > 4 ? rgba([LAB.KH, LAB.SY, LAB.KL, LAB.PP][ink - 5], 0.5 * crowd) : lit ? `rgba(${ink === 4 ? '190,214,200' : '116,146,130'},${((0.1 + 0.07 * ink) * crowd).toFixed(2)})` : `rgba(120,150,134,${((0.03 + 0.012 * ink) * crowd).toFixed(3)})`;
      g.beginPath(); for (let i = 0; i < l.length; i += 3) g.rect(l[i], l[i + 1], l[i + 2], l[i + 2] * 1.15); g.fill();
    }
  };
  if (crowd) {
    seats(top + 5 * k, rise, mid - 8 * k, rise * 0.62, Math.max(5, Math.round((mid - top) / (7.5 * Math.max(k, 0.7)))));
    seats(mid + 14 * k, rise * 0.58, ground - 30 * k, low, Math.max(7, Math.round((ground - mid) / (8.5 * Math.max(k, 0.7)))));
  }
  // between the tiers a dark front with a thin line of the cup's green
  band(mid - 6 * k, rise * 0.62, mid + 11 * k, rise * 0.58, lit ? '#0a1410' : '#030605');
  band(mid + 8 * k, rise * 0.585, mid + 11 * k, rise * 0.58, rgba(FIELD, (lit ? 0.75 : 0.1) * (0.3 + 0.7 * crowd)));
  // the roof over it, black against the sky
  band(top - 16 * k, rise * 1.18, top + 3 * k, rise, '#010302');
  band(top - 18 * k, rise * 1.18, top - 16 * k, rise * 1.18, lit ? 'rgba(200,230,212,.5)' : 'rgba(200,230,212,.07)');
  // boards along the pitch
  const bh = 25 * k;
  g.fillStyle = lit ? '#0b100e' : '#040605'; g.fillRect(0, ground - bh, w, bh);
  g.fillStyle = rgba(FIELD, lit ? 0.85 : 0.1); g.fillRect(0, ground - bh, w, 2 * k);
  g.lineWidth = 3.4 * k; g.strokeStyle = rgba(FIELD, lit ? 0.5 : 0.07); g.beginPath();
  for (let x = (cx % (150 * k)) - 150 * k; x < w; x += 150 * k) for (let q = 0; q < 3; q++) { g.moveTo(x + q * 9 * k, ground - 6 * k); g.lineTo(x + q * 9 * k + 6 * k, ground - bh + 8 * k); }
  g.stroke();
  // the pitch: two flat greens in bands that grow towards us, the halfway line runs to our feet
  const a = lum('#2b8e45', lit ? 0.62 : 0.085), b = lum('#25803d', lit ? 0.5 : 0.06), H = h - ground;
  for (let q = 0, y = ground; y < h; q++) { const y1 = ground + H * ((q + 1) / 7) ** 1.9; g.fillStyle = q % 2 ? a : b; g.fillRect(0, y, w, y1 - y + 1); y = y1; }
  g.fillStyle = `rgba(240,248,240,${lit ? 0.72 : 0.07})`;
  g.fillRect(0, ground + 7 * k, w, Math.max(1.5, 2.6 * k));
  g.beginPath(); g.moveTo(cx - 1.6 * k, ground + 8 * k); g.lineTo(cx + 1.6 * k, ground + 8 * k); g.lineTo(cx + 13 * k, h); g.lineTo(cx - 13 * k, h); g.fill();
  g.strokeStyle = g.fillStyle; g.lineWidth = 5 * k; g.beginPath(); g.ellipse(cx, h * 1.06, w * (L.tall ? 0.78 : 0.42), H * 0.52, 0, Math.PI, TAU); g.stroke();
  // the way out: a dark frame with an edge of green
  if (M.door) {
    const m = mouth, x0 = cx - m.w / 2, y0 = ground - m.h, e = 13 * k;
    g.fillStyle = lit ? '#0a100d' : '#030504'; g.fillRect(x0 - e, y0 - e * 1.6, m.w + 2 * e, m.h + e * 1.6);
    g.fillStyle = rgba(FIELD, lit ? 0.9 : 0.12); g.fillRect(x0 - e, y0 - e * 1.6, m.w + 2 * e, 3 * k);
    g.fillStyle = '#010201'; g.fillRect(x0, y0, m.w, m.h);
  }
  if (lit) { // light runs out at the picture's edges
    f = g.createRadialGradient(cx, ground, h * 0.2, cx, ground, Math.hypot(w, h) * 0.56); f.addColorStop(0, 'rgba(0,3,1,0)'); f.addColorStop(1, 'rgba(0,3,1,.82)'); g.fillStyle = f; g.fillRect(0, 0, w, h);
  }
}
/** The inside of the tunnel with its light on, in one ink: walls that run to a bright doorway, lamps along the ceiling. */
function tunnel(g, L, ink, hot, deep) {
  const m = L.mouth, x0 = m.x - m.w / 2, y0 = m.y - m.h, q = 0.4, dw = m.w * q, dh = m.h * 0.5, dx = m.x - dw / 2, dy = m.y - m.h * 0.13 - dh, k = L.k;
  const quad = (fill, ...p) => { g.fillStyle = fill; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
  const run = (ax, ay, bx, by, a0, a1) => { const f = g.createLinearGradient(ax, ay, bx, by); f.addColorStop(0, rgba(deep, a0)); f.addColorStop(1, rgba(ink, a1)); return f; };
  quad(run(x0, 0, dx, 0, 0.16, 0.62), x0, y0, dx, dy, dx, dy + dh, x0, m.y);
  quad(run(x0 + m.w, 0, dx + dw, 0, 0.16, 0.62), x0 + m.w, y0, dx + dw, dy, dx + dw, dy + dh, x0 + m.w, m.y);
  quad(run(0, y0, 0, dy, 0.08, 0.5), x0, y0, x0 + m.w, y0, dx + dw, dy, dx, dy);
  quad(run(0, m.y, 0, dy + dh, 0.35, 0.85), x0, m.y, dx, dy + dh, dx + dw, dy + dh, x0 + m.w, m.y);
  // ribs, nearer and nearer
  g.strokeStyle = 'rgba(0,4,2,.5)';
  for (const t of [0.22, 0.46, 0.66, 0.82, 0.93]) { const lx = lerp(x0, dx, t), rx = lerp(x0 + m.w, dx + dw, t), ty = lerp(y0, dy, t), by = lerp(m.y, dy + dh, t); g.lineWidth = (1 - t) * 9 * k + 1; g.beginPath(); g.moveTo(lx, by); g.lineTo(lx, ty); g.lineTo(rx, ty); g.lineTo(rx, by); g.stroke(); }
  g.fillStyle = hot; g.fillRect(dx, dy, dw, dh);
  for (const t of [0.12, 0.36, 0.58, 0.76]) { const y = lerp(y0, dy, t), hw = lerp(m.w, dw, t) * 0.11; g.fillStyle = rgba(hot, 0.35 + 0.5 * t); g.fillRect(m.x - hw, y, hw * 2, Math.max(1, (1 - t) * 6 * k)); }
}

/* ------------------------------------------------------------------ the picture */

/** How long the light needs to run over the card (ms), and what covers a cut: a slab that shuts the picture and opens it again (ms). */
const SWEEP = 620;
export const CUT = Object.freeze({ shut: 70, open: 110 });
const PIXELS = 1.9e6;   // of a canvas, at most: beyond that a big screen shows no more, it only costs
/** Where the ball goes that he has played: into the net before us, past us (parts of the picture; near = how large it gets), or it stays on the plan. */
const AIM = {
  FW: { x: 0.57, y: 0.36, net: true, s: 0.26 }, FW2: { x: 0.42, y: 0.34, net: true, s: 0.28 }, FW9: { x: 0.56, y: 0.37, net: true, s: 0.27 }, FW8: { x: 0.44, y: 0.5, net: true, s: 0.27 },
  MF: { x: 1.12, y: 0.16, s: 0.3 }, MF2: { x: -0.12, y: 0.12, s: 0.32 }, MF9: { x: -0.1, y: 0.14, s: 0.3 }, DF9: { x: 1.16, y: 0.46, s: 0.34, near: 4 }, DF2: { x: -0.16, y: 0.5, s: 0.32, near: 3.4 }, DF3: { x: -0.18, y: 0.54, s: 0.34, near: 3 }, GK2: { x: -0.16, y: 0.36, s: 0.32, near: 3.4 },
};
/** Balls that come from us: from where, and how long they are on their way (s). Never from the side on which he stands. */
const FROM = { GK1: { x: 0.8, y: 0.2, s: 0.42 }, GK3: { x: 0.86, y: 0.9, s: 0.42 }, GK: { x: 0.93, y: 0.86, s: 0.4 }, GK2: { x: 0.06, y: 0.84, s: 0.42, near: 3.6 }, GK9: { x: 0.94, y: 0.8, s: 0.42 }, DF9: { x: 0.96, y: 0.94, s: 0.6, near: 4 }, DF2: { x: 0.04, y: 0.94, s: 0.55, near: 3.6 }, DF3: { x: 0.02, y: 0.92, s: 0.5, near: 3 }, FW8: { x: 0.97, y: 0.9, s: 0.55, near: 4 } };
/** Movements that end in a leap with the head at the ball: on which side of it (1 = the right) the ball is. */
const HEADERS = { DF9: 1, DF2: -1, DF3: -1, FW8: 1 };
/** So many metres his movement needs beside him, by position. */
export const ROOM = Object.freeze({ GK: 9.4, DF: 7.6, MF: 6.4, FW: 6 });

export function createStage(back, front, { tier, card, plan }) {
  const g = back.getContext('2d', { alpha: false }), v = front.getContext('2d');
  if (!g || !v) throw new Error('no canvas');
  const C = LIGHT[tier], M = MEANS[tier], leg = tier === 'leg', top = leg || tier === 'star', WHITE = '#e9f5ee', gk = card.pos === 'GK';
  const man = createMan(card), J = JOINT, lab = LAB[card.lab] || C.ink;
  const S = { white: glowOf(WHITE), ink: glowOf(C.ink), hot: glowOf(C.hot, 3), lab: glowOf(lab), disc: discOf(C.ink), beam: beamOf(WHITE), beamInk: M.lamps > 2 ? beamOf(C.ink) : null, haze: M.haze ? [0, 1, 2].map((q) => hazeOf(WHITE, q)) : null, hazeInk: M.haze ? [0, 1, 2].map((q) => hazeOf(C.ink, q)) : null };
  let L = null, k = 1, dark = null, lit = null, tun = null, tunInk = null, body = null, tint = null, bg = null, tg = null, budget = PIXELS;
  let now = 0, slow = 0, frames = 0, trod = 0, hitAt = null, hitBall = null, last = '';
  // what the cues have set off: the moment of each (ms of this stage's own clock; null = not yet. A cue that is passed over lies a second
  // back, and that is before the clock's beginning when somebody presses in the first second)
  const lamp = Array(M.lamps).fill(null), T = { tint: null, slam: -1e9, hit: null, crack: null, light: null, burst: null, sweep: null }; let punch = 0;
  const reset = (c) => { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; };

  function paintAll() {
    const { w, h } = L;
    k = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(budget / (w * h)));
    for (const c of [back, front]) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
    const layer = (f) => { const c = sheet(w * k, h * k), q = c.getContext('2d'); q.setTransform(k, 0, 0, k, 0, 0); f(q); return c; };
    dark = layer((q) => stadium(q, L, false, M)); lit = layer((q) => stadium(q, L, true, M));
    if (M.door) { // (the tunnel is only as large as its mouth)
      const m = L.mouth, part = (a, b, c2) => { const c = sheet(m.w * k, m.h * k), q = c.getContext('2d'); q.setTransform(k, 0, 0, k, -(m.x - m.w / 2) * k, -(m.y - m.h) * k); tunnel(q, L, a, b, c2); return c; };
      tun = part('#8fa79a', '#f4fbf6', '#1d2a23'); tunInk = part(C.ink, C.hot, C.deep);
    }
    body = sheet(w * k, h * k); tint = sheet(w * k, h * k); bg = body.getContext('2d'); tg = tint.getContext('2d');
  }
  const since = (t) => (t === null ? -1 : now - t);
  /** A sprite with its middle at (x, y). */
  const put = (c, img, x, y, w, h, a) => { if (a > 0.003) { c.globalAlpha = Math.min(1, a); c.drawImage(img, x - w / 2, y - h / 2, w, h); } };
  /** A floodlight that strikes: at once, a flutter, and it burns. 0..1.6 */
  const burning = (t) => (t < 0 ? 0 : t < 60 ? 1.6 : t < 110 ? 0.75 : 1 + 0.35 * Math.exp(-(t - 110) / 160));

  /* ---------------------------------------------------------------- the man */

  /**
   * He with his root at (X, Y), px pixels a metre. lightOn 0..1 = how much light falls on him from our side (0: a black shape against
   * the light), rim = the light at his edges, wipe 0..1 = how far the light has come over him from the right (the close-up), shine 0..1 =
   * a sweep of light over him, ball = { x, y, r, front } on the picture. shadow = 'floor' | 'card'.
   */
  function hero({ X, Y, px, lightOn = 1, rim = 1, tinge = 1, wipe = 2, shine = -1, alpha = 1, shadow = 0, floor = 0, onCard = 0, ball = null }) {
    const j = man.j, sx = px * NARROW, sy = px * HIGH, r = man.root, W = body.width, H = body.height;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (let i = 0; i < j.x.length; i++) { x0 = Math.min(x0, j.x[i]); x1 = Math.max(x1, j.x[i]); y0 = Math.min(y0, j.y[i]); y1 = Math.max(y1, j.y[i]); }
    const dx = (q) => (X + (q - r.x) * sx) * k, dy = (q) => (Y + (q - r.y) * sy) * k, pad = man.look.head ? 1.75 : 1.35;
    const bx = Math.max(0, Math.floor(dx(x0 - pad))), by = Math.max(0, Math.floor(dy(y0 - pad))), bw = Math.min(W, Math.ceil(dx(x1 + pad))) - bx, bh = Math.min(H, Math.ceil(dy(y1 + pad))) - by;
    const drawBalls = (c, front) => { if (ball && !!ball.front === front) { c.save(); c.translate(ball.x * k, ball.y * k); c.scale((ball.r / man.ball.r) * k, (ball.r / man.ball.r) * k); drawBall(c, 0, 0, man.ball.r, man.ball.m); c.restore(); } };
    if (bw < 2 || bh < 2) { reset(v); drawBalls(v, false); drawBalls(v, true); return; }
    // him, plain
    bg.setTransform(1, 0, 0, 1, 0, 0); bg.globalCompositeOperation = 'source-over'; bg.globalAlpha = 1; bg.clearRect(bx, by, bw, bh);
    if (ball && ball.lit) drawBalls(bg, false);
    bg.setTransform(sx * k, 0, 0, sy * k, dx(0), dy(0)); drawMan(bg, j, man.inks, man.look, man.no, px * k, true); bg.setTransform(1, 0, 0, 1, 0, 0); bg.globalAlpha = 1;
    if (ball && ball.lit) drawBalls(bg, true);
    // his outline in the ink of the light
    const inkL = mix(WHITE, C.ink, tinge), hotL = mix(WHITE, C.hot, tinge);
    tg.setTransform(1, 0, 0, 1, 0, 0); tg.globalAlpha = 1; tg.globalCompositeOperation = 'source-over'; tg.clearRect(bx, by, bw, bh); tg.drawImage(body, bx, by, bw, bh, bx, by, bw, bh);
    tg.globalCompositeOperation = 'source-in';
    let f = tg.createLinearGradient(0, by, 0, by + bh); f.addColorStop(0, hotL); f.addColorStop(0.4, inkL); f.addColorStop(0.8, rgba(inkL, 0.6)); f.addColorStop(1, rgba(C.deep, 0.15)); tg.fillStyle = f; tg.fillRect(bx, by, bw, bh);
    // the light on him: none against the light, then from the upper right, shade at his other side
    bg.globalCompositeOperation = 'source-atop';
    if (lightOn < 0.995) { f = bg.createLinearGradient(0, by, 0, by + bh); const d = (a) => `rgba(3,8,6,${clamp(a).toFixed(3)})`; f.addColorStop(0, d(lerp(0.97, 0, lightOn))); f.addColorStop(0.5, d(lerp(0.93, 0, lightOn ** 0.8))); f.addColorStop(1, d(lerp(0.97, 0, lightOn))); bg.fillStyle = f; bg.fillRect(bx, by, bw, bh); }
    if (lightOn > 0.02) {
      const cx = dx((x0 + x1) / 2), hw = Math.max(bw, bh * 0.4) / 2; f = bg.createLinearGradient(cx + hw * 0.7, by, cx - hw * 0.7, by + bh * 0.55);
      f.addColorStop(0, `rgba(255,255,255,${0.2 * lightOn})`); f.addColorStop(0.38, 'rgba(255,255,255,0)'); f.addColorStop(0.55, 'rgba(0,14,8,0)'); f.addColorStop(1, `rgba(0,14,8,${0.46 * lightOn})`); bg.fillStyle = f; bg.fillRect(bx, by, bw, bh);
    }
    if (wipe < 1.6) { const e = lerp(bx + bw * 1.05, bx - bw * 0.5, wipe), l = bw * 0.42; f = bg.createLinearGradient(e, 0, e + l, 0); f.addColorStop(0, 'rgba(2,6,4,.965)'); f.addColorStop(0.55, 'rgba(2,6,4,.6)'); f.addColorStop(1, 'rgba(2,6,4,0)'); bg.fillStyle = f; bg.fillRect(bx, by, bw, bh); }
    if (shine > 0 && shine < 1) { const e = lerp(bx - bw * 0.4, bx + bw * 1.4, shine), l = bh * 0.09; f = bg.createLinearGradient(e - l, by, e + l, by + l * 0.7); f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(0.5, 'rgba(255,255,255,.62)'); f.addColorStop(1, 'rgba(255,255,255,0)'); bg.fillStyle = f; bg.fillRect(bx, by, bw, bh); }
    const edge = clamp(px * 0.06, 1.1, Math.max(3, 6.5 * L.k)) * k;
    reset(v);
    // his shadow: on the card behind him, and on the grass
    if (onCard > 0.01) { const q = L.card, z = px * 0.42 * k; v.save(); v.beginPath(); v.rect((q.x - q.w / 2) * k, (q.y - q.h / 2) * k, q.w * k, q.h * k); v.clip(); v.globalAlpha = 0.34 * onCard; v.drawImage(black(bx, by, bw, bh), 0, 0, bw, bh, bx - z, by - z * 0.25, bw, bh); v.globalAlpha = 0.2 * onCard; v.drawImage(shade, 0, 0, bw, bh, bx - z * 1.35, by - z * 0.34, bw, bh); v.restore(); }
    if (shadow > 0.01) { const fy = floor ? Math.max(dy(j.y[J.LT]), dy(j.y[J.RT])) + (floor - Y) * k : Math.max(dy(j.y[J.LT]), dy(j.y[J.RT])), w = px * 2.5 * k; for (const [m, a] of [[1, 0.5], [0.62, 0.6]]) { v.globalAlpha = shadow * a * alpha; v.fillStyle = '#000502'; v.beginPath(); v.ellipse(X * k, fy - px * 0.12 * k, w * m, w * 0.2 * m, 0, 0, TAU); v.fill(); } }
    v.globalAlpha = alpha;
    if (ball && !ball.lit) drawBalls(v, false);
    if (rim > 0.01) { v.globalAlpha = clamp(rim) * alpha; for (const [ex, ey] of [[-1, -0.7], [1, -0.7], [-0.6, -1.25], [0.6, -1.25]]) v.drawImage(tint, bx, by, bw, bh, bx + ex * edge, by + ey * edge, bw, bh); }
    v.globalAlpha = alpha; v.drawImage(body, bx, by, bw, bh, bx, by, bw, bh);
    // the light that runs along the inside of his edge: what is left of him when he is taken away from himself, a little lower
    if (rim > 0.01) {
      tg.globalCompositeOperation = 'destination-out'; tg.drawImage(body, bx, by, bw, bh, bx - edge * 1.5, by + edge * 1.9, bw, bh);
      v.globalAlpha = clamp(rim * lerp(0.95, 0.6, lightOn)) * alpha; v.drawImage(tint, bx, by, bw, bh, bx, by, bw, bh);
    }
    v.globalAlpha = alpha; if (ball && !ball.lit) drawBalls(v, true);
    v.globalAlpha = 1;
  }
  let shade = null;
  /** The same outline in black. */
  function black(x, y, w, h) {
    if (!shade || shade.width < w || shade.height < h) shade = sheet(w, h);
    const q = shade.getContext('2d'); q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, shade.width, shade.height); q.drawImage(body, x, y, w, h, 0, 0, w, h); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#000502'; q.fillRect(0, 0, w, h);
    return shade;
  }
  /** Where his head is, metres from his root as they are drawn. */
  const headAt = () => ({ x: (man.j.x[J.HEAD] - man.root.x) * NARROW, y: (man.j.y[J.HEAD] - man.root.y) * HIGH });
  /**
   * Where he stands on the picture while he plays, and how large. The camera goes with him: a part of his way is the ground that passes
   * behind him (pan), so that he crosses the gap between the letters slowly. On an upright window the whole of him stays in the picture.
   * joy = he is glad: the camera has come nearer, and stands on his other side.
   */
  function spotOf(clip, joy) {
    const r = man.root, D = 16, f = D / (D - clamp(r.sy, -9, 7)), low = clip === 'kneel', base = L.man / TALL * (joy ? (low ? (L.tall ? 1.3 : 1.55) : L.tall ? 1.22 : 1.34) : 1), px = base * f;
    const off = (r.sx + (gk && !joy && clip !== 'GK2' && clip !== 'GK3' ? (L.tall ? -1.2 : -2.5) : 0)) * px, most = L.w * 0.04, pan = joy ? 0 : clamp(off * 0.45, -most, most);
    let X = L.w / 2 + (joy ? L.w * (L.tall ? 0.03 : 0.07) * (r.sx > 0 || low ? -1 : 1) : off * 0.55);
    if (L.tall) { // (his reach to both sides, the outline with it)
      let a = 0, b = 0; for (const x of man.j.x) { a = Math.min(a, x - r.x); b = Math.max(b, x - r.x); }
      const lo = 8 - (a - 0.45) * px * NARROW, hi = L.w - 8 - (b + 0.45) * px * NARROW; X = lo < hi ? clamp(X, lo, hi) : (lo + hi) / 2;
    }
    return { X, Y: eyeOf(f, joy ? L.h * (low ? 0.06 : 0.09) : 0), px, pan };
  }
  const eyeOf = (f, more) => L.eye + (L.feet + more - L.eye) * f;

  /* ---------------------------------------------------------------- light that flies */

  /** Sparks that fly off at one moment: closed curves of time, nothing is remembered from picture to picture. */
  const SPARKS = Array.from({ length: M.sparks }, (_, i) => { const q = hash(`spark${i}`), a = ((q % 997) / 997) * TAU, s = 0.35 + 0.65 * (((q >>> 9) % 499) / 499); return { a, v: s, r: 0.6 + ((q >>> 17) % 100) / 80, life: 0.45 + 0.6 * (((q >>> 5) % 211) / 211), hot: q % 3 === 0 }; });
  function sparks(c, x, y, t, reach, ink = C.ink) {
    if (t < 0 || t > 1100) return;
    const s = t / 1000; c.lineCap = 'round';
    for (const q of SPARKS) {
      if (s > q.life) continue;
      const far = (0.06 + (1 - Math.exp(-s * 4.6))) * q.v * reach, px = x + Math.cos(q.a) * far, py = y + Math.sin(q.a) * far * 0.92 + 190 * L.k * s * s, a = 1 - s / q.life, l = (10 + 30 * a * a) * L.k * q.v;
      c.globalAlpha = a; c.strokeStyle = q.hot ? C.hot : ink; c.lineWidth = q.r * 2.2 * L.k; c.beginPath(); c.moveTo(px, py); c.lineTo(px - Math.cos(q.a) * l, py - Math.sin(q.a) * l); c.stroke();
    }
    c.globalAlpha = 1;
  }
  /** The blow itself, for a few pictures: spikes of light round the ball. */
  function blow(c, x, y, t, r) {
    if (t < 0 || t > 190 || tier === 'rook') return;
    const u = t / 190, n = top ? 14 : 10; c.globalAlpha = 1 - u * u; c.fillStyle = C.hot; c.beginPath();
    for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU + 0.2, q = hash(`blow${i}`) % 100 / 100, d = i % 2 ? r * lerp(0.5, 0.9, u) : r * (1.5 + 1.3 * q) * lerp(0.75, 1.25, outCubic(u)); c.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.92); }
    c.closePath(); c.fill(); c.globalAlpha = 1;
  }
  const RAIN = M.gold ? Array.from({ length: 170 }, (_, i) => { const q = hash(`gold${i}`); return { x: (q % 1009) / 1009, d: ((q >>> 10) % 1000) / 1000, v: 0.24 + 0.2 * (((q >>> 4) % 307) / 307), w: 6 + ((q >>> 12) % 7), turn: 3 + ((q >>> 7) % 50) / 10, ink: [GOLD, '#ffe48a', '#d99a12', PAPER][(q >>> 20) % 4], near: q % 4 === 0 }; }) : [];
  /** Gold leaf from the dark above: it turns as it falls, so that it glints. near = the leaves between us and him. */
  function rain(c, t, near) {
    if (!M.gold || t < 0) return;
    const s = t / 1000;
    for (const q of RAIN) {
      if (q.near !== near) continue;
      const u = s - q.d * 2.6; if (u < 0) continue;
      const y = -0.05 + u * q.v * (q.near ? 1.35 : 1); if (y > 1.05) continue;
      const x = q.x + 0.02 * Math.sin(u * 2.1 + q.d * 9), e = Math.cos(u * q.turn + q.d * 20), sz = q.w * L.k * (q.near ? 1.7 : 1), a = 0.5 * u * 2.4 + q.d * 6;
      c.globalAlpha = clamp(u * 5) * (0.45 + 0.55 * Math.abs(e)); c.fillStyle = e > 0.82 ? '#fff6d2' : q.ink;
      c.setTransform(k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a) * e, k * Math.cos(a) * e, x * L.w * k, y * L.h * k); c.fillRect(-sz / 2, -sz * 0.8, sz, sz * 1.6);
    }
    c.setTransform(k, 0, 0, k, 0, 0); c.globalAlpha = 1;
  }
  /** Rays round a point, turning slowly. */
  function rays(x, y, r, t, a) {
    if (a <= 0.003) return;
    const n = leg ? 16 : 12, f = g.createRadialGradient(x, y, r * 0.1, x, y, r); f.addColorStop(0, rgba(C.ink, 0.5)); f.addColorStop(0.45, rgba(C.ink, 0.16)); f.addColorStop(1, rgba(C.ink, 0));
    g.globalAlpha = Math.min(1, a); g.fillStyle = f; g.beginPath();
    for (let q = 0; q < n; q++) { const w = (0.09 + 0.07 * (hash(`ray${q}`) % 10) / 10) * (leg ? 1 : 0.85), b = (q / n) * TAU + t * (q % 2 ? 0.00007 : 0.00011); g.moveTo(x, y); g.lineTo(x + Math.cos(b - w) * r, y + Math.sin(b - w) * r); g.lineTo(x + Math.cos(b + w) * r, y + Math.sin(b + w) * r); g.closePath(); }
    g.fill();
  }
  /** We stand behind the goal: its net hangs before us, and the ball makes it belly out. t = ms since it went in (< 0: not yet). */
  function net(a, t, bx, by) {
    const s = Math.max(0, t) / 1000, p = t < 0 ? 0 : (1 - Math.exp(-s * 45)) * Math.exp(-s * 2.2) * (0.72 + 0.28 * Math.cos(s * 13)), step = Math.max(30, 62 * L.k), R = Math.min(L.w, L.h) * 0.34, nx = Math.ceil(L.w / step) + 1, ny = Math.ceil(L.h / step) + 1;
    const at = (i, q) => { const x = (i - 0.5) * step, y = (q - 0.5) * step, dx = x - bx, dy = y - by, d = Math.hypot(dx, dy), e = 1 + 1.25 * p * Math.exp(-((d / R) ** 2)), wob = p * 5 * L.k * Math.sin(d / (40 * L.k) - s * 30) * Math.exp(-d / (R * 2.4)); return [bx + dx * e + wob, by + dy * e + wob]; };
    v.lineCap = 'round'; v.lineJoin = 'round'; v.beginPath();
    for (let q = 0; q <= ny; q++) for (let i = 0; i <= nx; i++) { const [x, y] = at(i, q); if (i) v.lineTo(x, y); else v.moveTo(x, y); }
    for (let i = 0; i <= nx; i++) for (let q = 0; q <= ny; q++) { const [x, y] = at(i, q); if (q) v.lineTo(x, y); else v.moveTo(x, y); }
    v.globalAlpha = a * 0.6; v.strokeStyle = '#000502'; v.lineWidth = 5 * L.k; v.stroke(); v.globalAlpha = a; v.strokeStyle = '#dfe9e2'; v.lineWidth = Math.max(1.2, 2.3 * L.k); v.stroke(); v.globalAlpha = 1;
  }
  const FLASHES = Array.from({ length: M.flashes }, (_, i) => { const q = hash(`flash${i}`); return { x: (q % 1000) / 1000, y: ((q >>> 10) % 1000) / 1000, t: ((q >>> 5) % 997) / 997, r: 0.7 + ((q >>> 14) % 60) / 60 }; });
  /** People take pictures: small lights in the stand, never where he is. */
  function flashes(a) {
    if (a <= 0.01) return;
    for (const q of FLASHES) { const u = ((now / 1300 + q.t) % 1) * 1300; if (u > 130) continue; const y = L.ground - L.mouth.h * (0.16 + 1.15 * q.y), s = (26 + 30 * q.r) * L.k * (1 - u / 160); put(g, S.hot, q.x * L.w, y, s * 2, s * 1.4, a); put(g, S.white, q.x * L.w, y, s * 5, s * 0.35, a * 0.7); }
  }

  /* ---------------------------------------------------------------- one picture */

  return {
    man,
    resize(w, h, layout) { L = layout; paintAll(); },
    /** How far from the middle of the picture his head is (px), on average, in these films: { clip, t }, in the order of time. */
    beside(films) {
      let sum = 0;
      for (const f of films) { man.film(f.clip, f.t); if (f.clip !== 'walk') { const q = spotOf(f.clip, false); sum += q.X + headAt().x * q.px - L.w / 2; } }
      last = ''; trod = man.root.trod || 0;
      return sum / Math.max(1, films.length);
    },
    /** How brightly each lamp burns now, 0..1.6. */
    burning: () => lamp.map((q) => burning(since(q))),
    /** Something happens now (walkout.js SOUND has the same names). quiet = it had happened already: a step was passed over. */
    cue(name, p = 0, quiet = false) {
      const t = quiet ? now - 1000 : now;
      if (name === 'lamp') { if (p < lamp.length) lamp[p] = t; } else if (name === 'slam') { T.slam = now; punch = 0.5 + 0.25 * p; } else if (name in T) T[name] = t;
    },
    /**
     * One picture: `at` = { k (the step), s (ms into it), ms, dt, film: { clip, t }, turn (when the last picture stands), cut (ms from the
     * nearest cut: < 0 it comes, or null) }. Returns the shake (px) and his steps.
     */
    draw({ k: kind, s, ms, dt, film, turn, cut = null }) {
      now += dt; frames += 1;
      // a screen that cannot keep up gets smaller canvases, once
      if (budget === PIXELS && frames > 6 && frames < 70 && dt > 26) { slow += 1; if (slow > 12) { budget = PIXELS * 0.42; paintAll(); } }
      const { w, h, mouth, ground, eye } = L, final = kind === 'final', face = kind === 'face', isDark = kind === 'dark', close = face || (final && s < turn), play = !final && !face && !isDark;
      const spot0 = play && film && film.clip !== 'walk' ? (man.film(film.clip, film.t), spotOf(film.clip, kind === 'joy')) : null;
      const cx = w / 2, on = lamp.map((q) => burning(since(q))), struck = on.reduce((a, q) => a + Math.min(1, q), 0) / on.length, tinge = tier === 'rook' ? 1 : smooth(since(T.tint) / 260), hit = since(T.hit), burst = since(T.burst), slam = now - T.slam, here = slam <= s ? slam : -1;   // (here = since the blow of this very step's word)
      const kick = slam < 400 ? Math.exp(-slam / 90) * punch : 0, thump = hit >= 0 && hit < 500 ? Math.exp(-hit / 110) : 0, boom = burst >= 0 && burst < 600 ? Math.exp(-burst / 130) : 0;
      // how much of the ground is seen: all of it while he plays, nothing in the dark, a breath of it behind his face, and again behind the card
      const pull = final ? smooth(s / turn) : 0, seen = play ? 1 : isDark ? clamp(1 - s / 70) : face ? 0.1 : lerp(0.1, 1, pull), act = kind === 'act';
      const amb = struck * seen * (play ? (act ? lerp(leg ? 0.42 : 0.74, 0.95, smooth(hit / 160)) : 0.74) : final ? 0.66 : 1);
      const Z = play ? 1.085 + 0.03 * clamp(s / ms) + 0.018 * kick + 0.05 * thump + (kind === 'joy' ? 0.2 : 0) : final ? lerp(1.35, 1.06, pull) + 0.03 * boom : 1.35;
      reset(g); g.fillStyle = '#010201'; g.fillRect(0, 0, back.width, back.height);
      g.setTransform(k * Z, 0, 0, k * Z, k * (cx * (1 - Z) - (spot0 ? spot0.pan : 0)), k * eye * (1 - Z));
      if (seen > 0.01) { g.globalAlpha = seen; g.drawImage(dark, 0, 0, w, h); if (amb > 0.004) { g.globalAlpha = Math.min(1, amb); g.drawImage(lit, 0, 0, w, h); } }
      // the light behind him: the tunnel for the highest two, for the others a glow low over the pitch
      const from = play ? smooth((now - (M.door ? 200 : 0)) / (M.door ? 700 : 160)) : final ? pull * 0.35 : isDark ? seen : 0, breathe = 1 + 0.05 * Math.sin(now / 420), my = ground - mouth.h / 2;
      if (from > 0.003) {
        if (M.door) { g.globalAlpha = from; g.drawImage(tun, cx - mouth.w / 2, ground - mouth.h, mouth.w, mouth.h); if (tinge) { g.globalAlpha = from * tinge; g.drawImage(tunInk, cx - mouth.w / 2, ground - mouth.h, mouth.w, mouth.h); } }
        g.globalCompositeOperation = 'lighter';
        if (M.door) for (const [img, a] of [[S.beam, 1 - tinge], [S.beamInk, tinge]]) put(g, img, cx, ground + (h - ground) * 0.62, mouth.w * 3.1, (h - ground) * 1.5, a * from * 0.75 * breathe);
        const big = M.door ? 1 : tier === 'ace' ? 1.35 : 1.15, pw = M.door ? 0.5 : tier === 'rook' ? 0.42 : tier === 'reg' ? 0.44 : 0.62;
        for (const [img, a] of [[S.white, 1 - tinge], [S.ink, tinge]]) { put(g, img, cx, my + mouth.h * 0.12, mouth.w * 2.5 * big, mouth.h * 2.3 * big, a * from * (pw + 0.35 * kick) * breathe); put(g, img, cx, ground, mouth.w * 3.6 * big, mouth.h * 0.5, a * from * 0.42); }
        if (M.lamps > 2) rays(cx, my + mouth.h * 0.1, mouth.w * (M.door ? 1.9 : 2.3), now * 3, from * tinge * (0.45 + 0.4 * kick));
        for (let q = 0; q < M.haze; q++) { const n = hash(`h${q}`), way = q % 2 ? 1 : -1, u = ((n % 100) / 100 + now * 0.00007 * (1 + (n % 3) * 0.4)) % 1, a = Math.sin(Math.PI * u) * from, x = cx + way * (u - 0.35) * mouth.w * (1.1 + (n % 7) / 7), y = ground - mouth.h * (0.04 + 0.5 * (((n >>> 6) % 100) / 100) * (1 - u)), sz = mouth.w * (0.9 + 0.5 * u); put(g, S.haze[q % 3], x, y, sz, sz * 0.42, a * 0.3 * (1 - tinge)); put(g, S.hazeInk[q % 3], x, y, sz, sz * 0.42, a * 0.34 * tinge); }
        // the second clue throws its lab's ink over the ground
        if (kind === 'lab' && here >= 0) put(g, S.lab, cx, ground, w * 0.9, h * 0.8, 0.5 * Math.exp(-here / 260));
        flashes(seen * struck * (act || kind === 'joy' || final ? 1 : 0.55));
        g.globalCompositeOperation = 'source-over';
      }
      // the floodlights: a bank of lamps, its flash, its beam to the middle of the pitch
      const own = final && M.lamps > 2 ? 1 : 0, power = play ? (act ? lerp(leg ? 0.6 : 1, 1, smooth(hit / 160)) : 1) : isDark ? seen : face ? 0 : pull;
      if (power > 0.01) L.lamps.forEach((q, n) => {
        const b = on[n] * power, sd = q.x < cx - 1 ? -1 : q.x > cx + 1 ? 1 : 0, cw = q.r * 2.5, ch = q.r * 1.25;
        g.globalAlpha = seen; g.fillStyle = '#020403'; if (sd) g.fillRect(q.x - 2.4 * L.k, q.y, 4.8 * L.k, ground * 0.62 - q.y); g.fillRect(q.x - cw / 2 - 3 * L.k, q.y - ch / 2 - 3 * L.k, cw + 6 * L.k, ch + 6 * L.k);
        for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) { g.fillStyle = b > 0.05 ? mix('#1a221e', own ? C.hot : '#ffffff', clamp(b)) : '#141b18'; g.beginPath(); g.arc(q.x + (c - 1.5) * cw * 0.245, q.y + (r - 0.5) * ch * 0.48, q.r * 0.2, 0, TAU); g.fill(); }
        if (b < 0.01) return;
        g.globalCompositeOperation = 'lighter';
        const flare = Math.max(0, on[n] - 1), wide = q.r * (8 + 16 * flare); put(g, own ? S.ink : S.white, q.x, q.y, wide * 1.5, wide, 0.55 * clamp(b)); put(g, own ? S.hot : S.white, q.x, q.y, q.r * 4.6, q.r * 3, 0.9 * clamp(b));
        // (a long flat streak in the moment it strikes)
        if (flare > 0.02) put(g, S.white, q.x, q.y, q.r * 34, q.r * 1.1, flare * 1.3);
        const tx = cx + sd * w * 0.06, ty = h * 0.92, ang = Math.atan2(ty - q.y, tx - q.x) - Math.PI / 2, len = Math.hypot(tx - q.x, ty - q.y) * 1.12;
        g.save(); g.translate(q.x, q.y); g.rotate(ang + (sd ? 0.012 * Math.sin(now / 900 + n * 2) : 0)); g.globalAlpha = clamp(b * ((final ? 0.2 : 0.26) * (M.lamps === 1 ? 1.7 : M.lamps === 2 ? 1.25 : 1) + 0.24 * flare)); g.drawImage(own ? S.beamInk : S.beam, -len * 0.2, 0, len * 0.4, len); g.restore();
        g.globalCompositeOperation = 'source-over';
      });

      reset(v); v.clearRect(0, 0, front.width, front.height); v.setTransform(k, 0, 0, k, 0, 0);
      const feetSteps = [];
      let blowAt = null;

      /* -------------------------------------------------------------- he plays */
      if (play && film) {
        if (film.clip !== last) { last = film.clip; hitBall = null; }
        if (!spot0) man.film(film.clip, film.t);
        const r = man.root, walk = film.clip === 'walk', joy = kind === 'joy';
        for (; trod < r.trod; trod++) if (dt > 0) feetSteps.push(0.35 + 0.3 * clamp(r.v / 8)); trod = r.trod;
        let X, Y, px, up = 0;
        if (walk) {
          // out of the tunnel towards us: 1 / size goes down evenly, as it does with a man who walks
          const far = mouth.h * 0.56, near = L.man * 1.02, u = clamp((now - 80) / Math.max(1, plan.walk)), size = 1 / lerp(1 / far, 1 / near, smooth(u) * 0.35 + u * 0.65);
          px = size / TALL; X = cx; Y = lerp(ground + (h - ground) * 0.05, L.feet, clamp((size - far) / (near - far)));
        } else {
          X = spot0.X; Y = spot0.Y; px = spot0.px;
          // a header is a leap: he rises off the grass, his shadow stays
          if (HEADERS[film.clip]) { const q = clamp(1 - ((film.t - 0.04) / 0.4) ** 2); up = L.man * (L.tall ? 0.06 : 0.17) * q; }
        }
        const floor = Y; Y -= up;
        // the ball as we see it: at his feet on the plan, on its way to us or from us in the depth of the picture
        const B = man.ball; let ball = null;
        if (B.on) {
          const plain = { x: X + (B.X - r.x) * px * NARROW, y: Y + (B.Y - r.y) * px * HIGH, r: B.r * px }, aim = AIM[film.clip], brow = headAt(), came = FROM[film.clip], deep = (p, q, u, near) => { const f = 1 / (1 - (1 - 1 / near) * u); return { x: cx + lerp(p.x - cx, (q.x * w - cx) / near, u) * f, y: eye + lerp(p.y - eye, (q.y * h - eye) / near, u) * f, r: p.r * f }; };
          if (HEADERS[film.clip]) { plain.x = X + (brow.x + 0.78 * HEADERS[film.clip]) * px; plain.y = Y + (brow.y - 0.78) * px; }
          ball = plain; ball.front = B.before;
          if (film.t <= 0.001) hitBall = { ...plain };
          if (aim && film.t > 0) {
            const u = film.t / aim.s, p = hitBall || plain;
            ball = deep(p, aim, Math.min(1, u), aim.near || (aim.net ? 3.3 : 7)); ball.front = true;
            if (aim.net && u >= 1) { if (hitAt === null) { hitAt = now; feetSteps.net = true; } const t = (now - hitAt) / 1000; ball.y += 60 * L.k * t * t; }
            if (!aim.net && u >= 1) ball = null;
          } else if (came && film.t < 0) {
            const d = HEADERS[film.clip] ? 0 : B.depth - 1.2, p = { x: plain.x, y: plain.y - d * px * HIGH, r: plain.r }, u = clamp(-film.t / came.s);
            if (-film.t > came.s) ball = null; else { ball = deep(p, came, u, came.near || 6); ball.front = true; }
          }
        }
        blowAt = hitBall ? { x: hitBall.x, y: hitBall.y, r: hitBall.r } : null;
        const spot = blowAt || { x: X, y: Y - 100 };
        if (hit >= 0 && !walk && !joy) blow(v, spot.x, spot.y, hit, spot.r * 1.5);
        // the light on him: a shape against the light; with the second clue his lab's kit is seen; after the blow all of him
        const lightOn = joy ? 1 : act ? lerp(leg ? 0.12 : 0.8, 1, smooth(hit / 120)) : kind === 'lab' ? (here < 0 ? 0.03 : smooth((here - 10) / 140)) * (top ? 0.8 : 0.95) : tier === 'rook' ? 0.1 : 0.03;
        const rim = M.door ? smooth((now - 260) / 500) : 1;
        v.globalCompositeOperation = 'lighter'; put(v, tinge > 0.5 ? S.ink : S.white, X, Y - px * 3, px * 9, px * 9, (0.2 + 0.3 * kick) * from * (1 - 0.6 * lightOn)); v.globalCompositeOperation = 'source-over';
        const NETS = M.net && AIM[film.clip] && AIM[film.clip].net, inNet = NETS && hitAt !== null;
        hero({ X, Y, px, lightOn, rim: rim * (0.85 + 0.15 * tinge), tinge, shadow: 0.85, floor, ball: ball && !inNet && ball.r < h ? ball : null });
        v.setTransform(k, 0, 0, k, 0, 0);
        if (hit >= 0 && !walk) { sparks(v, spot.x, spot.y, hit, Math.min(w, h) * (top ? 0.62 : 0.42), tier === 'ace' || top ? C.ink : C.hot); if (M.rings && hit < 420 && !joy) { const u = hit / 420; v.globalAlpha = (1 - u) ** 1.6; v.strokeStyle = C.hot; v.lineWidth = 8 * L.k * (1 - u) + 1; v.beginPath(); v.ellipse(spot.x, spot.y, L.man * (0.1 + 0.62 * outCubic(u)), L.man * (0.08 + 0.5 * outCubic(u)), 0, 0, TAU); v.stroke(); v.globalAlpha = 1; } }
        if (NETS) {
          const a = AIM[film.clip];
          if (inNet && ball) { reset(v); v.save(); v.translate(ball.x * k, ball.y * k); const q = (ball.r / B.r) * k; v.scale(q, q); drawBall(v, 0, 0, B.r, B.m); v.restore(); v.setTransform(k, 0, 0, k, 0, 0); }
          if (kind === 'act' || kind === 'lab') net((kind === 'lab' ? 0.3 * smooth((here - 60) / 120) : 0.3 * smooth(s / 140)) + (inNet ? 0.3 * Math.exp(-(now - hitAt) / 500) : 0), inNet ? now - hitAt : -1, a.x * w, a.y * h);
        }
        // a hard light for the blink of an eye
        if (hit >= 0 && hit < 200 && M.lamps > 2 && !joy) { const a = (top ? 0.4 : 0.25) * (1 - hit / 200) ** 2; v.globalAlpha = a * 0.15; v.fillStyle = C.hot; v.fillRect(0, 0, w, h); put(v, S.hot, spot.x, spot.y, w * 0.9, h * 1.2, a * 1.8); v.globalAlpha = 1; }
      }

      /* -------------------------------------------------------------- the dark, and a crack of light in it */
      if (isDark) {
        const c = since(T.crack);
        if (c >= 0) {
          const up = outCubic(c / 120), grow = smooth((c - 60) / Math.max(120, ms * 0.36)), jit = 1 + 0.14 * Math.sin(now / 23) * Math.sin(now / 61), y = h * 0.5, H = h * 1.25 * up;
          reset(g); g.setTransform(k, 0, 0, k, 0, 0); g.globalCompositeOperation = 'lighter';
          put(g, S.ink, cx, y, w * (0.12 + 0.62 * grow), H * 1.4, (0.35 + 0.55 * grow) * jit); put(g, S.hot, cx, y, w * (0.012 + 0.2 * grow) * jit, H * 1.3, 1); put(g, S.hot, cx, y, 8 * L.k * (1 + 5 * grow), H * 1.4, 1); put(g, S.ink, cx, L.feet, w * 0.7 * up * (0.3 + grow), 70 * L.k, 0.45);
          g.globalCompositeOperation = 'source-over';
          man.stand(now / 1000, { up: 0.55 + 0.45 * grow, a: Math.PI / 2 });
          hero({ X: cx, Y: L.feet, px: (L.man / TALL) * (0.98 + 0.05 * grow), lightOn: 0, rim: smooth(c / 160), tinge: 1, shadow: 0 });
        }
      }

      /* -------------------------------------------------------------- his face, and back from it to him before his card */
      if (face || final) {
        const F = L.face, t = since(T.light), e = final ? clamp(s / turn) : 0, go = final ? 1 - (1 - e) ** 3 * (1 + 2.2 * e) : 0, all = plan.face, on2 = clamp(t / (all * 0.78)), wipe = t < 0 && face ? 0 : final ? 2 : 1.65 * (0.35 * on2 + 0.65 * smooth(on2));
        man.stand(now / 1000, { up: final ? 1 : smooth((t - all * 0.08) / (all * 0.5)), look: final ? standLook(s - turn, plan.end - plan.open) : faceLook(t / all, all), a: Math.PI / 2 + lerp(0.34, 0.1, final ? go : 0.5 * smooth(s / ms)) });
        const p0 = (F.r / (0.146 * UNIT)) * (1 + 0.07 * (final ? 1 : clamp(s / ms))), p1 = L.hero.h / STOOD, px = Math.exp(lerp(Math.log(p0), Math.log(p1), go)), H = headAt();
        const hx1 = L.hero.x + H.x * p1, hy1 = L.hero.feet - (man.foot() - man.root.y) * HIGH * p1 + H.y * p1, hx = lerp(F.x, hx1, go), hy = lerp(F.y, hy1, go), X = hx - H.x * px, Y = hy - H.y * px;
        // behind his face the lamps are out of focus
        if (close) {
          const a = (1 - go) * (0.25 + 0.75 * smooth(t / 200)); reset(g); g.setTransform(k, 0, 0, k, 0, 0); g.globalCompositeOperation = 'lighter';
          put(g, S.ink, hx + F.r * 0.5, hy - F.r * 0.2, F.r * 8.4, F.r * 7, a * (tier === 'rook' ? 0.34 : tier === 'reg' ? 0.3 : 0.62)); put(g, S.white, hx + F.r * 2.4, hy - F.r * 3, F.r * 6, F.r * 6, a * 0.25);
          const n = { rook: 3, reg: 6, ace: 10, star: 14, leg: 18 }[tier]; for (let q = 0; q < n; q++) { const z = hash(`lamp${q}`), sz = F.r * (0.5 + 0.7 * ((z >>> 4) % 100) / 100), x = ((z % 1000) / 1000) * w + (q % 2 ? 1 : -1) * (now % 1e5) * 0.012 * L.k, y = h * (0.05 + 0.62 * ((z >>> 11) % 1000) / 1000); put(g, S.disc, x, y, sz, sz, a * (0.05 + 0.13 * ((z >>> 7) % 10) / 10)); }
          if (top) rays(hx, hy, h * 1.1, now * 2, a * 0.35);
          g.globalCompositeOperation = 'source-over';
        }
        if (final) {
          // behind the card: a held glow, and with the burst rays, a ring, sparks
          const c = L.card, open = burst < 0 ? 0 : 1, R = Math.hypot(w, h) * 0.56; reset(g); g.setTransform(k, 0, 0, k, 0, 0);
          v.globalAlpha = 1; g.globalCompositeOperation = 'lighter';
          put(g, S.ink, c.x, c.y, c.w * (tier === 'rook' ? 2.1 : tier === 'reg' ? 2.4 : 2.9), c.h * (tier === 'rook' ? 1.6 : 2), pull * ({ rook: 0.22, reg: 0.36, ace: 0.55, star: 0.62, leg: 0.6 }[tier] + 0.35 * boom)); put(g, S.ink, c.x, c.y + c.h * 0.52, c.w * 2.4, c.h * 0.24, pull * 0.45);
          if (M.rays) rays(c.x, c.y, R, now, open * M.rays * clamp(burst / 120) * (0.62 + 0.38 * Math.exp(-Math.max(0, burst) / 900)));
          if (burst >= 0 && burst < 900) for (let d = 0; d < M.rings; d++) { const u = (burst - d * 130) / 620; if (u <= 0 || u >= 1) continue; g.globalAlpha = (1 - u) ** 1.5; g.strokeStyle = d ? C.hot : C.ink; g.lineWidth = (d ? 4 : 9) * L.k * (1 - u) + 1; g.beginPath(); g.arc(c.x, c.y, c.h * (0.3 + 1.15 * outCubic(u)), 0, TAU); g.stroke(); }
          if (tier !== 'reg') sparks(g, c.x, c.y, burst, Math.min(w, h) * (leg ? 0.85 : 0.72));
          if (M.gold && burst >= 0) { // two fountains of gold, left and right, for a second and a half
            const f = clamp(burst / 80) * clamp((1700 - burst) / 500), side = L.tall ? 0.42 : 0.4;
            if (f > 0) for (const sd of [-1, 1]) { put(g, S.ink, cx + sd * w * side, h, 420 * L.k, 520 * L.k, f * 0.7); for (let q = 0; q < 46; q++) { const n = hash(`f${sd}${q}`), u = ((n % 100) / 100 + now * 0.0014) % 1, vx = (((n >>> 7) % 100) / 100 - 0.5) * (L.tall ? 0.22 : 0.13), hgt = h * (0.42 + 0.3 * (((n >>> 14) % 100) / 100)), bx = cx + sd * w * side, yy = (z) => h - hgt * (2.1 * z - 1.5 * z * z), z = Math.max(0, u - 0.05); g.globalAlpha = f * (1 - u); g.strokeStyle = q % 3 ? C.ink : C.hot; g.lineWidth = (2.4 + (n % 3)) * L.k; g.beginPath(); g.moveTo(bx + vx * w * u, yy(u)); g.lineTo(bx + vx * w * z, yy(z)); g.stroke(); } }
          }
          g.globalCompositeOperation = 'source-over'; rain(g, burst, false);
          // the card stands on the grass
          g.globalAlpha = pull * 0.6; g.fillStyle = '#000502'; g.beginPath(); g.ellipse(c.x, c.y + c.h * 0.505, c.w * 0.56, c.h * 0.03, 0, 0, TAU); g.fill();
        }
        const B = man.ball, sweep = since(T.sweep);
        if (final && sweep >= 0 && sweep < SWEEP) { // a sweep of light over the card, under him (then it goes on over him)
          const c = L.card, u = sweep / SWEEP, x = c.x - c.w / 2 + c.w * lerp(-0.4, 1.4, u), l = c.w * 0.3, f = v.createLinearGradient(x - l, c.y, x + l, c.y + l * 0.7);
          for (const [q, a] of [[0, 0], [0.3, 0.2], [0.5, 0.8], [0.7, 0.2], [1, 0]]) f.addColorStop(q, `rgba(255,255,255,${a})`);
          reset(v); v.setTransform(k, 0, 0, k, 0, 0); v.fillStyle = f; v.beginPath(); if (v.roundRect) v.roundRect(c.x - c.w / 2, c.y - c.h / 2, c.w, c.h, 10); else v.rect(c.x - c.w / 2, c.y - c.h / 2, c.w, c.h); v.fill();
        }
        const stands = final ? go : 0, b = B.on ? { x: X + (B.X - man.root.x) * px * NARROW, y: Y + (B.Y - man.root.y) * px * HIGH, r: B.r * px, front: B.before, lit: true } : null;
        hero({ X, Y, px, lightOn: 1, rim: final ? lerp(1, tier === 'rook' ? 0.45 : tier === 'reg' ? 0.6 : 0.95, go) : 0.75 + 0.25 * clamp(on2), tinge: 1, wipe: final ? 2 : wipe, shine: sweep >= 0 ? (sweep - 300) / SWEEP : -1, shadow: 0.9 * stands, onCard: smooth((stands - 0.6) / 0.4), ball: b });
        v.setTransform(k, 0, 0, k, 0, 0);
        if (final) {
          rain(v, burst, true);
          // the one flash that fills the picture
          const F2 = { rook: 0, reg: 0.22, ace: 0.36, star: 0.55, leg: 0.8 }[tier]; if (F2 && burst >= 0 && burst < 420) { const a = (1 - burst / 420) ** 2.4; v.globalAlpha = F2 * a * 0.3; v.fillStyle = C.hot; v.fillRect(0, 0, w, h); put(v, S.hot, L.card.x, L.card.y, w * 1.5, h * 1.9, Math.min(1, F2 * a * 1.5)); v.globalAlpha = 1; }
        }
      }

      // dust in the light
      if (M.lamps > 1) { v.globalCompositeOperation = 'lighter'; const n = { reg: 10, ace: 20, star: 30, leg: 34 }[tier]; for (let q = 0; q < n; q++) { const z = hash(`d${q}`), u = ((z % 1000) / 1000 + now * 0.00003 * (1 + (z % 4))) % 1, x = ((z >>> 8) % 1000) / 1000 + 0.012 * Math.sin(now / 1300 + q), r = (1 + (z % 3)) * 2.2 * L.k; put(v, tinge > 0.5 ? S.hot : S.white, x * w, (1 - u) * h, r * 2, r * 2, Math.sin(Math.PI * u) * 0.6 * (isDark ? 0.4 : 0.35 + 0.5 * struck)); } }
      // a cut: a slanted slab shuts the picture from the left and opens it again on the new one
      if (cut !== null) {
        v.globalCompositeOperation = 'source-over'; v.globalAlpha = 1;
        const lean = h * 0.32, over = (u) => lerp(-lean - 40, w + 40, u), lead = over(cut < 0 ? smooth(1 + cut / CUT.shut) : 1), tail = over(cut < 0 ? 0 : smooth(cut / CUT.open)), slab = (a, b, ink) => { v.fillStyle = ink; v.beginPath(); v.moveTo(a + lean, 0); v.lineTo(b + lean, 0); v.lineTo(b, h); v.lineTo(a, h); v.fill(); };
        if (lead > tail) { const e = 14 * L.k; slab(cut < 0 ? -2 * w : tail, lead, mix('#050a08', C.ink, 0.1)); slab(cut < 0 ? lead - e : tail, cut < 0 ? lead : tail + e, C.ink); slab(cut < 0 ? lead - e * 2.6 : tail + e * 1.8, cut < 0 ? lead - e * 1.8 : tail + e * 2.6, C.ink); }
      }
      reset(g); reset(v);
      const amp = ((slam < 420 ? 9 * punch * Math.exp(-slam / 95) : 0) + (hit >= 0 && hit < 500 ? 13 * Math.exp(-hit / 110) : 0) + (burst >= 0 && burst < 600 ? 13 * Math.exp(-burst / 130) : 0)) * M.shake;
      return { x: amp * L.k * Math.sin(now / 9.5), y: amp * L.k * Math.cos(now / 7.3), feet: feetSteps, net: !!feetSteps.net };
    },
    /** His head is on its way; put it on. */
    waits: man.waits, dress: man.dress,
    free() { for (const c of [back, front, dark, lit, tun, tunInk, body, tint, shade]) if (c) { c.width = c.height = 1; } dark = lit = tun = tunInk = body = tint = shade = null; },
  };
}
