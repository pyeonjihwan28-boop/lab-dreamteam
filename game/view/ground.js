// view/ground.js - the ground of a match from above: the grass, the markings, the boards and the two goals with their nets,
// all in metres. It never changes during a match except for a net that bulges (netPath). pitchSVG is the old drawing; groundJobs
// paints the ground of each venue (venues.js) for a canvas, once, for scenery.js.

import { FIELD } from '../live-sim.js';
import { INK, PAPER, SLASH } from '../palette.js';
import { hills, mix, seeded, shape } from './pen.js';
import { venueOf } from './venues.js';

/** Everything that can be shown: the pitch and its edge (m). */
export const WORLD = Object.freeze({ x: -17, y: -16, w: FIELD.w + 34, h: FIELD.h + 24 });
const LINE_K = FIELD.boxX / 16.5;   // the pitch's markings grew with it
const MY = FIELD.h / 2;

/** The frame of a goal's net: straight, or bulging by `env` where the ball went in. */
const NET_D = FIELD.net;
export function netPath(x, dir, env, y) {
  const far = x + dir * NET_D;
  return `M${x} ${FIELD.gy0}H${far}Q${(far + dir * 3.4 * env).toFixed(2)} ${y.toFixed(1)} ${far} ${FIELD.gy1}H${x}`;
}

/** The ground as one drawing (svg.lv-pitch); the players go over it in a drawing of their own (match-view.js). */
export function pitchSVG() {
  const W = FIELD.w, H = FIELD.h, V = WORLD;
  const stripes = [];
  const STRIPES = Math.round(W / 10.5);
  for (let i = 0; i < STRIPES; i++) stripes.push(`<rect x="${i * 10.5}" y="0" width="10.5" height="${H}" fill="${i % 2 ? '#2b8e45' : '#25803d'}"/>`);
  // the goals as in the scenes of the other matches: a dark mouth, a mesh, the frame (which bulges on a goal) and two posts
  const goal = (x, dir, side) => {
    const far = x + dir * NET_D;
    const mesh = [];
    for (let y = FIELD.gy0 + 1.5; y < FIELD.gy1 - 0.5; y += 1.5) mesh.push(`<line x1="${x}" y1="${y}" x2="${far}" y2="${y}"/>`);
    for (let d = 0.9; d < NET_D; d += 0.9) mesh.push(`<line x1="${(x + dir * d).toFixed(2)}" y1="${FIELD.gy0}" x2="${(x + dir * d).toFixed(2)}" y2="${FIELD.gy1}"/>`);
    return `<g class="lv-goal">
      <path d="M${x} ${FIELD.gy0}H${far}V${FIELD.gy1}H${x}Z" fill="#0b1f12" fill-opacity=".55"/>
      <g stroke="#fff" stroke-opacity=".34" stroke-width=".16">${mesh.join('')}</g>
      <path class="lv-net" data-side="${side}" d="${netPath(x, dir, 0, MY)}" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width=".42" stroke-linejoin="round"/>
      <path d="M${x} ${FIELD.gy0}V${FIELD.gy1}" stroke="#fff" stroke-width=".9" stroke-linecap="round"/>
      <circle cx="${x}" cy="${FIELD.gy0}" r=".8" fill="#fff"/><circle cx="${x}" cy="${FIELD.gy1}" r=".8" fill="#fff"/>
    </g>`;
  };
  const box = (x, dir) => `<path d="M${x} ${FIELD.boxY0}H${x + dir * FIELD.boxX}V${FIELD.boxY1}H${x}"/><path d="M${x} ${(MY - 9.16 * LINE_K).toFixed(2)}H${x + dir * 5.5 * LINE_K}V${(MY + 9.16 * LINE_K).toFixed(2)}H${x}"/>`;
  // the boards along both touchlines
  const boards = [];
  for (let i = 0; i < STRIPES; i++) {
    for (const y of [-2.5, H + 0.8]) boards.push(`<rect x="${(i * 10.5 + 0.25).toFixed(2)}" y="${y}" width="10" height="1.7" rx=".3" fill="${i % 2 ? '#181818' : '#232323'}"/><rect x="${(i * 10.5 + 1.6).toFixed(2)}" y="${(y + 0.62).toFixed(2)}" width="${i % 3 ? 4.4 : 6.8}" height=".46" rx=".23" fill="${i % 2 ? '#1ed760' : '#ffffff'}" fill-opacity="${i % 2 ? '.75' : '.5'}"/>`);
  }
  return `<svg class="lv-pitch" xmlns="http://www.w3.org/2000/svg" viewBox="${V.x} ${V.y} ${V.w} ${V.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="lv-vig" cx="50%" cy="46%" r="78%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".42"/></radialGradient>
      <linearGradient id="lv-sun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".08"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
    </defs>
    <rect x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" fill="#1b6a31"/>
    <g>${boards.join('')}</g>
    <g class="lv-grass">${stripes.join('')}</g>
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#lv-sun)"/>
    <g fill="none" stroke="#f4fff6" stroke-opacity=".88" stroke-width=".45" stroke-linecap="round" stroke-linejoin="round">
      <rect x="0" y="0" width="${W}" height="${H}"/>
      <path d="M${W / 2} 0V${H}"/>
      <circle cx="${W / 2}" cy="${MY}" r="${(9.15 * LINE_K).toFixed(2)}"/>
      ${box(0, 1)}${box(W, -1)}
      <path d="M${FIELD.boxX} ${(MY - 7.31 * LINE_K).toFixed(2)}A${(9.15 * LINE_K).toFixed(2)} ${(9.15 * LINE_K).toFixed(2)} 0 0 1 ${FIELD.boxX} ${(MY + 7.31 * LINE_K).toFixed(2)}"/>
      <path d="M${W - FIELD.boxX} ${(MY - 7.31 * LINE_K).toFixed(2)}A${(9.15 * LINE_K).toFixed(2)} ${(9.15 * LINE_K).toFixed(2)} 0 0 0 ${W - FIELD.boxX} ${(MY + 7.31 * LINE_K).toFixed(2)}"/>
      <path d="M0 1.5A1.5 1.5 0 0 0 1.5 0M${W - 1.5} 0A1.5 1.5 0 0 0 ${W} 1.5M${W} ${H - 1.5}A1.5 1.5 0 0 0 ${W - 1.5} ${H}M1.5 ${H}A1.5 1.5 0 0 0 0 ${H - 1.5}"/>
    </g>
    <circle cx="${W / 2}" cy="${MY}" r=".7" fill="#f4fff6"/><circle cx="${11 * LINE_K}" cy="${MY}" r=".6" fill="#f4fff6"/><circle cx="${W - 11 * LINE_K}" cy="${MY}" r=".6" fill="#f4fff6"/>
    ${goal(0, -1, 0)}${goal(W, 1, 1)}
    <rect x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" fill="url(#lv-vig)" pointer-events="none"/>
  </svg>`;
}

/**
 * The markings as they are drawn, by name: each a list of lines, a line a list of [x, y] (a mark: one [x, y, radius]). For
 * whoever draws them another way, and for tests (window.__ldtView).
 */
export function pitchLines() {
  const W = FIELD.w, H = FIELD.h, r = 9.15 * LINE_K, spot = 11 * LINE_K;
  const both = (f) => [f(0, 1), f(W, -1)];
  const line = (...pts) => pts.slice(1).flatMap((q, k) => { const p = pts[k], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.6)); return Array.from({ length: n + (k === pts.length - 2 ? 1 : 0) }, (_, i) => [p[0] + ((q[0] - p[0]) * i) / n, p[1] + ((q[1] - p[1]) * i) / n]); });
  const arc = (cx, cy, rad, a0, a1) => { const n = Math.max(8, Math.ceil((rad * Math.abs(a1 - a0)) / 0.6)); return Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)]; }); };
  const box = (deep, half) => both((x, dir) => line([x, MY - half], [x + dir * deep, MY - half], [x + dir * deep, MY + half], [x, MY + half]));
  const open = Math.acos((FIELD.boxX - spot) / r), Q = Math.PI / 2;
  return {
    touchlines: [line([0, 0], [W, 0]), line([0, H], [W, H])], goal_lines: [line([0, 0], [0, H]), line([W, 0], [W, H])], halfway: [line([W / 2, 0], [W / 2, H])],
    centre_circle: [arc(W / 2, MY, r, 0, 4 * Q)], centre_mark: [[[W / 2, MY, 0.7]]],
    penalty_areas: box(FIELD.boxX, MY - FIELD.boxY0), goal_areas: box(5.5 * LINE_K, 9.16 * LINE_K), penalty_marks: both((x, dir) => [[x + dir * spot, MY, 0.6]]),
    penalty_arcs: [arc(spot, MY, r, -open, open), arc(W - spot, MY, r, 2 * Q - open, 2 * Q + open)],
    corner_arcs: [arc(0, 0, LINE_K, 0, Q), arc(W, 0, LINE_K, Q, 2 * Q), arc(W, H, LINE_K, 2 * Q, 3 * Q), arc(0, H, LINE_K, 3 * Q, 4 * Q)],
    goals: both((x) => line([x, FIELD.gy0], [x, FIELD.gy1])), nets: both((x, dir) => line([x, FIELD.gy0], [x - dir * NET_D, FIELD.gy0], [x - dir * NET_D, FIELD.gy1], [x, FIELD.gy1])),
  };
}

// ---- the ground on a canvas -----------------------------------------------------------------------------------------------

const STRIPE = 10.5;                                          // a mown stripe, m: fifteen of them make the pitch
const EARTH = '#7d683c', CLAY = '#453d22', STRAW = '#8d8a4a';
const SUNNY = 0xb4e4ff, UMBER = 0x06121f;                    // light and shade on earth (pixels: blue, green, red)
/** A pixel of shade or of light, a = -1..1 how strong. */
const tint = (a, dark = 0x000a05, light = 0xc8fff0) => (((Math.round(Math.min(1, Math.abs(a)) * 255) << 24) >>> 0) + (a < 0 ? dark : light)) >>> 0;
/** An empty tile and its pixels, or null. */
function tile(make, w, h) { const c = make(w, h), g = c && c.getContext('2d'), im = g && g.createImageData && g.createImageData(w, h); return im && im.data ? { c, px: new Uint32Array(im.data.buffer), done: () => { g.putImageData(im, 0, 0); return c; } } : null; }

/**
 * A tile of nap: every pixel belongs to a blade that lies the way it was mown, most of them nearly the ground's own ink, some
 * lighter or darker, in tufts. It repeats without a seam. Four small jobs, the last puts the tile into t[name]. o = { len, wide
 * (m), a (strength), rare (share of strong blades), rareA (their strength), tuft (m), clump (how much whole tufts differ) }.
 */
function napJobs(t, name, make, w, h, k, seed, { len = 0.5, wide = 0.1, a = 0.06, rare = 0.02, rareA = 0.12, tuft = 1.1, clump = 1.2 }) {
  const r = seeded(seed), bw = Math.max(1, Math.round(wide * k)), long = Math.max(2, len * k);
  const nx = Math.max(2, Math.round(w / (tuft * k))), ny = Math.max(2, Math.round(h / (tuft * k * 1.5))), hill = hills(seed + 1, nx, ny);
  let pic = null, x = 0;
  return [1, 2, 3, 4].map((part) => () => {
    if (part === 1) pic = tile(make, w, h);
    if (!pic) return;
    const { px } = pic;
    for (; x < (w * part) / 4; x += bw) for (let y = -r() * long; y < h;) {
      const n = Math.max(2, Math.round(long * (0.45 + r() * 1.1))), lift = hill((x * nx) / w, ((y + h) * ny) / h) - 0.5, q = r();
      const ink = tint((r() + r() - 1) * a + lift * a * clump + (q < rare * 0.4 ? rareA * 0.75 : q < rare ? -rareA : 0));
      for (let i = 0; i < n; i++) { const o = ((((Math.floor(y) + i) % h) + h) % h) * w; for (let b = 0; b < bw && x + b < w; b++) px[o + x + b] = ink; }
      y += n;
    }
    if (part === 4) t[name] = pic.done();
  });
}
/** A tile of grains without a direction: sand, rubber crumbs, rough paint. rare = share of strong grains, size in pixels. */
function grains(make, w, h, seed, { a = 0.05, rare = 0.01, rareA = 0.3, size = 1, dark = 0.7 }) {
  const t = tile(make, w, h);
  if (!t) return null;
  const { px } = t, r = seeded(seed);
  for (let y = 0; y < h; y += size) for (let x = 0; x < w; x += size) {
    const ink = tint(r() < rare ? (r() < dark ? -rareA : rareA * 0.6) : (r() + r() - 1) * a);
    for (let j = 0; j < size && y + j < h; j++) for (let i = 0; i < size && x + i < w; i++) px[(y + j) * w + x + i] = ink;
  }
  return t.done();
}
/** Broad patches where the ground is a little lighter or darker, over the whole WORLD, one pixel a metre: painted large, soft. */
function patches(make, seed, a, wide, dark, light) {
  const w = Math.ceil(WORLD.w), h = Math.ceil(WORLD.h), t = tile(make, w, h);
  if (!t) return null;
  const A = hills(seed), B = hills(seed + 7), C = hills(seed + 13);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t.px[y * w + x] = tint((A(x / wide, y / wide) * 0.5 + B((x / wide) * 2.3, (y / wide) * 2.3) * 0.32 + C((x / wide) * 5, (y / wide) * 5) * 0.18 - 0.5) * a * 2, dark, light);
  return t.done();
}
/** Lays a tile over everything, pixel for pixel. */
function lay(g, pic, dx = 0, dy = 0) {
  const p = pic && g.createPattern(pic, 'repeat');
  if (!p) return;
  g.save(); g.setTransform(1, 0, 0, 1, dx, dy); g.fillStyle = p; g.fillRect(-dx, -dy, g.canvas.width, g.canvas.height); g.restore();
}
/** An edge across the pitch that no ruler drew: from (x, y0) down to y1. */
const cut = (x, y0, y1, r, rough = 0.34) => { const l = []; for (let y = y0; y < y1; y += 0.7) l.push([x + (r() - 0.5) * rough, y]); l.push([x, y1]); return l; };
const TOP = WORLD.y, LOW = WORLD.y + WORLD.h, LEFT = WORLD.x, RIGHT = WORLD.x + WORLD.w;

/**
 * Bare spots: short strokes of earth, many in the middle of a spot and few at its edge, in patches as grass dies in patches.
 * spots = [x, y, rx, ry, how bare 0..1]; inks = [[ink, share, width m]]; loose = they lie every way, not along the blades.
 */
function worn(g, r, spots, inks, k, per = 9, loose = false) {
  const hill = hills(41);
  for (const [ink, share, wide] of inks) {
    g.strokeStyle = ink; g.lineWidth = Math.max(1.1 / k, wide); g.lineCap = 'butt'; g.beginPath();
    for (const [x, y, rx, ry, bare] of spots) for (let i = Math.round(rx * ry * per * share); i > 0; i--) {
      const a = r() * 6.2832, d = Math.sqrt(r()), px = x + Math.cos(a) * d * rx, py = y + Math.sin(a) * d * ry;
      if (r() > (1 - d * d) * bare * (0.35 + 1.5 * hill(px * 0.55, py * 0.4))) continue;
      const l = 0.16 + r() * 0.42, w = loose ? r() * 6.2832 : 0; g.moveTo(px, py); if (loose) g.lineTo(px + Math.cos(w) * l, py + Math.sin(w) * l * 0.6); else g.lineTo(px + (r() - 0.5) * 0.1, py + l);
    }
    g.stroke();
  }
}
/**
 * Trodden ground: where many feet stood the earth shows through in blots with a ragged edge, weak where few did. spots as for
 * worn(); one small picture for each, painted large; ink = what shows, a = how strong at most.
 */
function bald(g, make, spots, ink, a, seed) {
  const A = hills(seed), B = hills(seed + 5), rgb = parseInt(ink.slice(5, 7) + ink.slice(3, 5) + ink.slice(1, 3), 16), q = 5, far = 1.35;
  for (const [x, y, rx, ry, bare] of spots) {
    const w = Math.ceil(2 * far * rx * q), h = Math.ceil(2 * far * ry * q), t = tile(make, w, h);
    if (!t) return;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const u = ((i + 0.5) / w - 0.5) * 2 * far, v = ((j + 0.5) / h - 0.5) * 2 * far, d = u * u + v * v, m = x + u * rx, n = y + v * ry;
      const s = Math.max(0, 1 - d) * (0.35 + bare) + (A(m * 0.42, n * 0.36) - 0.5) * 0.9 + (B(m * 1.5, n * 1.3) - 0.5) * 0.5 - 0.34;
      t.px[j * w + i] = ((Math.round(Math.max(0, Math.min(1, s * 2.6)) * Math.min(1, Math.max(0, far - Math.sqrt(d)) * 4) * a * 255) << 24) >>> 0) + rgb;
    }
    g.imageSmoothingEnabled = true; g.drawImage(t.done(), x - far * rx, y - far * ry, 2 * far * rx, 2 * far * ry);
  }
}
/** Where feet wear the ground: before the goals, at the spots, round the kick-off. */
const spotsOf = (b) => { const W = FIELD.w; return [0, W].flatMap((x) => { const d = x ? -1 : 1; return [[x + d * 2.4, MY, 4.6, 9.4, b], [x + d * 1.2, MY, 2.2, 5.4, b], [x + d * 16.5, MY, 1.7, 1.5, b], [x + d * 13, MY, 5.5, 8, b * 0.34]]; }).concat([[W / 2, MY, 4.4, 4, b * 0.8], [W / 2, MY, 1.3, 1.2, b]]); };
/** Stains and scrapes that lie about, n of them, long and thin in every direction. */
function scrapes(g, r, n, ink, k, alpha = 0.5) {
  g.strokeStyle = ink; g.globalAlpha = alpha; g.lineWidth = Math.max(1 / k, 0.13); g.lineCap = 'round'; g.beginPath();
  for (let i = 0; i < n; i++) { const x = 6 + r() * (FIELD.w - 12), y = 4 + r() * (FIELD.h - 8), a = r() * 6.2832, l = 0.4 + r() * 1.1; for (let j = 0; j < 3; j++) { const o = (j - 1) * 0.16, b = r() * 0.4; g.moveTo(x - Math.sin(a) * o + Math.cos(a) * b, y + Math.cos(a) * o + Math.sin(a) * b); g.lineTo(x - Math.sin(a) * o + Math.cos(a) * (b + l), y + Math.cos(a) * o + Math.sin(a) * (b + l)); } }
  g.stroke(); g.globalAlpha = 1;
}
/** Black bows that rubber soles leave on a hard floor. */
function skids(g, r, n, ink, k, alpha) {
  g.strokeStyle = ink; g.lineCap = 'round';
  for (let i = 0; i < n; i++) { const x = 5 + r() * (FIELD.w - 10), y = 3 + r() * (FIELD.h - 6), a = r() * 6.2832, l = 1 + r() * 2.6, b = (r() - 0.5) * 1.6, c = Math.cos(a), d = Math.sin(a) * 0.8; g.globalAlpha = alpha * (0.4 + r() * 0.6); g.lineWidth = Math.max(1 / k, 0.1 + r() * 0.12); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (c * l) / 2 - d * b, y + (d * l) / 2 + c * b, x + c * l, y + d * l); g.stroke(); }
  g.globalAlpha = 1;
}
/** The markings; `line` = how wide, m. */
export function drawLines(g, ink, line) {
  g.strokeStyle = g.fillStyle = ink; g.lineWidth = line; g.lineCap = 'square'; g.lineJoin = 'miter';
  for (const [name, lines] of Object.entries(pitchLines())) {
    if (name === 'nets' || name === 'goals') continue;        // (goal.js)
    for (const l of lines) {
      g.beginPath();
      if (l[0].length === 3) { g.arc(l[0][0], l[0][1], l[0][2], 0, 2 * Math.PI); g.fill(); } else { l.forEach((p) => g.lineTo(p[0], p[1])); g.stroke(); }
    }
  }
}
/** What grows over a painted line or was kicked off it: the ground's ink again, in bits along its edges. n = bits a metre, size m. */
function eaten(g, r, inks, n, line, k, size, on = 0.62) {
  const all = Object.entries(pitchLines()).filter(([name]) => name !== 'nets' && name !== 'goals').flatMap(([, l]) => l).filter((l) => l[0].length === 2);
  for (const ink of inks) {
    g.strokeStyle = ink; g.lineWidth = Math.max(1 / k, size); g.lineCap = 'butt'; g.beginPath();
    for (const l of all) for (let i = 1; i < l.length; i++) for (let q = n * 0.6 + r(); q >= 1; q--) { const u = r(), dx = l[i][0] - l[i - 1][0], dy = l[i][1] - l[i - 1][1], d = Math.hypot(dx, dy) || 1, o = (r() < 0.5 ? -1 : 1) * line * (on + r() * 0.3), x = l[i - 1][0] + dx * u - (dy / d) * o, y = l[i - 1][1] + dy * u + (dx / d) * o; g.moveTo(x, y - 0.08); g.lineTo(x + (r() - 0.5) * 0.1, y + 0.1 + r() * 0.16); }
    g.stroke();
  }
}
/** Flat planes of light that fall along the ///: list = [x at the lower touchline, width, strength]. */
function beams(g, list, ink = '#fff6dc') {
  g.fillStyle = ink;
  for (const [x, w, a] of list) { const h = LOW - TOP, s = h * SLASH; g.globalAlpha = a; shape(g, [[x + s, TOP], [x + w + s, TOP], [x + w, LOW], [x, LOW]], ink); }
  g.globalAlpha = 1;
}

/** The kinds of ground: each a list of small jobs that paint it from the bottom to the markings. */
const KINDS = {
  /** Grass: stripes, a second cut across them, patches, blades, earth where feet were. */
  grass(g, v, o) {
    const { k, make, line } = o, r = seeded(v.seed), t = {}, narrow = v.mow === 'park' ? STRIPE / 2 : STRIPE;
    return [
      () => { g.fillStyle = v.a; g.fillRect(LEFT, TOP, WORLD.w, WORLD.h); },
      () => { for (let i = -4; i * narrow < RIGHT; i += 2) shape(g, cut(i * narrow, TOP, LOW, r).concat(cut((i + 1) * narrow, TOP, LOW, r).reverse()), v.b); },
      () => {
        if (v.mow === 'check') { g.globalAlpha = 0.2; for (let y = 0; y < FIELD.h; y += 25.5) g.fillStyle = v.shade, g.fillRect(LEFT, y, WORLD.w, 12.75); g.globalAlpha = 1; }
        if (v.mow === 'rings') { g.globalAlpha = 0.24; g.strokeStyle = v.shade; g.lineWidth = 6.86; for (let q = 0; q < 8; q++) { g.beginPath(); g.arc(FIELD.w / 2, MY, 10.3 + q * 13.725, 0, 6.2832); g.stroke(); } g.globalAlpha = 1; }
        // the seams between the mower's lanes
        g.globalAlpha = 0.28; g.strokeStyle = v.shade; g.lineWidth = Math.max(1 / k, 0.1); g.beginPath();
        for (let x = -narrow * 4; x < RIGHT; x += narrow / 3) { const l = cut(x, TOP, LOW, r, 0.24); g.moveTo(l[0][0], l[0][1]); for (const p of l) g.lineTo(p[0], p[1]); }
        g.stroke(); g.globalAlpha = 1;
      },
      () => { t.p = patches(make, v.seed + 5, v.mow === 'park' ? 0.2 : 0.12, 10); },
      () => { if (t.p) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(t.p, LEFT, TOP, WORLD.w, WORLD.h); } },
      ...napJobs(t, 'a', make, 512, 512, k, 21, {}),
      () => lay(g, t.a),
      ...napJobs(t, 'b', make, 389, 443, k, 22, { len: 0.75, a: 0.03, rare: 0.008, rareA: 0.16, tuft: 2.6, clump: 1.8 }),
      () => lay(g, t.b, 31, 57),
      () => bald(g, make, spotsOf(v.wear), mix(v.a, EARTH, 0.72), 0.34 + 0.4 * v.wear, v.seed + 50),
      () => worn(g, r, spotsOf(v.wear), [[mix(v.b, CLAY, 0.6), 1, 0.17], [mix(v.a, EARTH, 0.7), 1, 0.14], [mix(v.a, STRAW, 0.6), 0.7, 0.1]], k),
      () => { scrapes(g, r, Math.round(90 * v.wear), mix(v.a, EARTH, 0.5), k, 0.55); scrapes(g, r, Math.round(60 * v.wear), v.shade, k, 0.5); },
      () => drawLines(g, v.line, line),
      () => eaten(g, r, [v.a, mix(v.b, v.shade, 0.4)], 1.1 + v.wear * 1.4, line, k, 0.09, 0.4),
    ];
  },
  /** A school's earth ground: raked, trodden, with stones and damp places; its lines are strewn chalk. */
  dirt(g, v, o) {
    const { k, make, line } = o, r = seeded(v.seed), t = {};
    return [
      () => { g.fillStyle = v.a; g.fillRect(LEFT, TOP, WORLD.w, WORLD.h); },
      () => { t.p = patches(make, v.seed, 0.28, 17, UMBER, SUNNY); t.q = patches(make, v.seed + 3, 0.2, 5, UMBER, SUNNY); },
      () => { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; for (const p of [t.p, t.q]) if (p) g.drawImage(p, LEFT, TOP, WORLD.w, WORLD.h); },
      () => {                                                    // the drag mat went round and round
        for (const [ink, a] of [[v.shade, 0.26], ['#b08f5e', 0.12]]) {
          g.strokeStyle = ink; g.globalAlpha = a; g.lineWidth = Math.max(1 / k, 0.12); g.beginPath();
          for (let i = 0; i < 34; i++) { const d = i * 0.8 + r() * 0.5, x = -14 + d, y = -13 + d; const w = WORLD.w - 6 - 2 * d, h = WORLD.h - 6 - 2 * d, c = Math.min(18, h / 2), u = r() * 0.5; if (h < 4 || r() < 0.24) continue; g.moveTo(x + c + w * u, y); g.arcTo(x + w, y, x + w, y + h, c); g.arcTo(x + w, y + h, x, y + h, c); if (r() < 0.6) { g.arcTo(x, y + h, x, y, c); g.lineTo(x, y + h * r()); } }
          for (let y = 15; y < 88; y += 0.8) { const x = 12 + r() * 60, n = 30 + r() * 80, b = (r() - 0.5) * 1.4; if (r() < 0.5) continue; g.moveTo(x, y); g.quadraticCurveTo(x + n / 2, y + b, Math.min(146, x + n), y); }
          g.stroke();
        }
        g.globalAlpha = 1;
      },
      () => { t.a = grains(make, 384, 384, 31, { a: 0.07, rare: 0.016, rareA: 0.28, size: Math.max(1, Math.round(k * 0.09)) }); },
      () => lay(g, t.a),
      () => { t.b = grains(make, 331, 283, 32, { a: 0.02, rare: 0.0025, rareA: 0.5, size: Math.max(2, Math.round(k * 0.2)), dark: 0.5 }); },
      () => lay(g, t.b, 17, 40),
      () => bald(g, make, spotsOf(1), mix(v.shade, v.b, 0.25), 0.62, v.seed + 50),
      () => { worn(g, r, spotsOf(1), [[mix(v.shade, v.b, 0.3), 0.8, 0.22], ['#8a7049', 0.45, 0.13]], k, 9, true); scrapes(g, r, 240, v.shade, k, 0.42); scrapes(g, r, 150, '#94794d', k, 0.4); },
      () => drawLines(g, mix(v.line, v.a, 0.08), line),
      () => { eaten(g, r, [v.a, v.b, mix(v.a, v.shade, 0.4)], 1.5, line, k, 0.16, 0.3); g.globalAlpha = 0.45; eaten(g, r, [v.line], 3, line, k, 0.11, 0.7); g.globalAlpha = 1; },
    ];
  },
  /** Artificial turf: rolls laid side by side, short even pile, black crumbs where the ball bounces; its lines are sewn in. */
  turf(g, v, o) {
    const { k, make, line } = o, r = seeded(v.seed), t = {}, roll = STRIPE / 2.5;
    return [
      () => { g.fillStyle = v.a; g.fillRect(LEFT, TOP, WORLD.w, WORLD.h); },
      () => { for (let x = -5 * roll, i = 0; x < RIGHT; x += roll, i++) { g.fillStyle = mix(v.a, i % 2 ? v.b : v.a, 0.55 + r() * 0.45); g.fillRect(x, TOP, roll + 0.05, WORLD.h); } g.globalAlpha = 0.55; g.fillStyle = v.shade; for (let x = -5 * roll; x < RIGHT; x += roll) g.fillRect(x - 0.05, TOP, 0.1, WORLD.h); for (const y of [17, 34, 51, 68, 85]) g.fillRect(LEFT, y - 0.04, WORLD.w, 0.08); g.globalAlpha = 1; },
      () => { t.p = patches(make, v.seed + 2, 0.08, 22); },
      () => { if (t.p) { g.imageSmoothingEnabled = true; g.drawImage(t.p, LEFT, TOP, WORLD.w, WORLD.h); } },
      ...napJobs(t, 'a', make, 448, 448, k, 25, { len: 0.22, wide: 0.08, a: 0.075, rare: 0.02, rareA: 0.1, tuft: 0.7, clump: 0.4 }),
      () => lay(g, t.a),
      () => { t.b = grains(make, 397, 353, 26, { a: 0, rare: 0.004, rareA: 0.4, size: Math.max(1, Math.round(k * 0.11)), dark: 0.86 }); },
      () => lay(g, t.b, 9, 71),
      () => bald(g, make, spotsOf(0.6), mix(v.a, '#9fc0a0', 0.2), 0.42, v.seed + 50),
      () => { worn(g, r, spotsOf(0.8), [[mix(v.shade, '#0b1a12', 0.35), 0.9, 0.085], [mix(v.a, '#9fc0a0', 0.26), 1.2, 0.1]], k); g.globalAlpha = 0.4; worn(g, r, [[FIELD.w * 0.3, 1.2, 34, 1.4, 0.24], [FIELD.w * 0.72, FIELD.h - 1.2, 30, 1.4, 0.24]], [['#0b1a12', 1.2, 0.1]], k); g.globalAlpha = 1; },
      () => drawLines(g, v.line, line),
      () => eaten(g, r, [v.b], 0.8, line, k, 0.08, 0.48),
    ];
  },
  /** A painted roof: green paint in plates with sealed joints, mended places, drains; no blade grows here. */
  paint(g, v, o) {
    const { k, make, line } = o, r = seeded(v.seed), t = {}, px = 13.125, py = 12.75;
    return [
      () => { g.fillStyle = v.a; g.fillRect(LEFT, TOP, WORLD.w, WORLD.h); },
      () => { for (let i = -2; i < 14; i++) for (let j = -2; j < 10; j++) { g.fillStyle = mix(v.a, v.b, r()); g.fillRect(i * px, j * py, px, py); } },
      () => { for (let i = 0; i < 13; i++) { const w = 2 + r() * 5, h = 1.4 + r() * 3; g.fillStyle = mix(v.a, i % 3 ? v.shade : '#2f8a5e', 0.22 + r() * 0.14); g.fillRect(8 + r() * 136, 5 + r() * 90, w, h); } },
      () => { t.p = patches(make, v.seed, 0.16, 8); },
      () => { if (t.p) { g.imageSmoothingEnabled = true; g.drawImage(t.p, LEFT, TOP, WORLD.w, WORLD.h); } },
      () => { t.a = grains(make, 384, 384, 27, { a: 0.045, rare: 0.004, rareA: 0.2, size: Math.max(1, Math.round(k * 0.08)) }); },
      () => lay(g, t.a),
      () => {                                                    // the way of the paint roller, then the joints with their light edge
        g.globalAlpha = 0.045; g.strokeStyle = PAPER; g.lineWidth = Math.max(1 / k, 0.1); g.beginPath();
        for (let i = 0; i < 700; i++) { const x = LEFT + r() * WORLD.w, y = TOP + r() * WORLD.h; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 0.2, y + 1.5 + r() * 4); }
        g.stroke(); g.globalAlpha = 1;
        for (const [ink, d, w, a] of [[v.shade, 0, 0.24, 0.9], ['#3c8f66', 0.17, 0.09, 0.55]]) { g.globalAlpha = a; g.fillStyle = ink; for (let i = -1; i < 14; i++) g.fillRect(i * px + d, TOP, w, WORLD.h); for (let j = -1; j < 10; j++) g.fillRect(LEFT, j * py + d, WORLD.w, w); }
        g.globalAlpha = 1;
      },
      () => { skids(g, r, 90, v.shade, k, 0.6); worn(g, r, spotsOf(0.5), [[v.shade, 1, 0.16], [mix(v.a, '#8fb8a0', 0.3), 0.8, 0.14]], k, 9, true); },
      () => drawLines(g, v.line, line),
      () => eaten(g, r, [v.a], 1, line, k, 0.13, 0.36),
    ];
  },
  /** A futsal court: plastic tiles, the areas and the circle in a second ink, black streaks of soles, a shine along the light. */
  court(g, v, o) {
    const { k, make, line } = o, r = seeded(v.seed), t = {}, W = FIELD.w, R = 9.15 * LINE_K, two = v.two;
    return [
      () => { g.fillStyle = v.a; g.fillRect(LEFT, TOP, WORLD.w, WORLD.h); g.fillStyle = v.b; for (let i = 0; i < 15; i += 2) g.fillRect(i * STRIPE, 0, STRIPE, FIELD.h); },
      () => { g.fillStyle = two; for (const x of [0, W - FIELD.boxX]) g.fillRect(x, FIELD.boxY0, FIELD.boxX, FIELD.boxY1 - FIELD.boxY0); g.beginPath(); g.arc(W / 2, MY, R, 0, 6.2832); g.fill(); },
      () => { g.fillStyle = v.apron || v.shade; g.fillRect(LEFT, TOP, WORLD.w, -TOP); g.fillRect(LEFT, FIELD.h, WORLD.w, LOW - FIELD.h); g.fillRect(LEFT, 0, -LEFT, FIELD.h); g.fillRect(W, 0, RIGHT - W, FIELD.h); },
      () => { t.a = grains(make, 360, 360, 28, { a: 0.05, rare: 0.003, rareA: 0.18, size: Math.max(1, Math.round(k * 0.09)) }); },
      () => lay(g, t.a),
      () => {
        const s = 1.05; g.fillStyle = INK; g.globalAlpha = 0.3; for (let x = 0; x < W; x += s) g.fillRect(x, 0, 0.07, FIELD.h); for (let y = 0; y < FIELD.h; y += s) g.fillRect(0, y, W, 0.07);
        g.fillStyle = PAPER; g.globalAlpha = 0.022; for (let i = 0; i < 900; i++) g.fillRect(Math.floor(r() * 150) * s + 0.07, Math.floor(r() * 97) * s + 0.07, s - 0.07, s - 0.07); g.globalAlpha = 1;
      },
      () => { skids(g, r, 130, INK, k, 0.42); worn(g, r, spotsOf(0.4), [[INK, 0.7, 0.12], [mix(v.a, PAPER, 0.16), 0.8, 0.12]], k, 9, true); },
      () => beams(g, [[-30, 9, 0.05], [-16, 3, 0.05], [38, 12, 0.05], [58, 3.4, 0.045], [104, 8, 0.05], [119, 2.6, 0.045]], '#bfe6ff'),
      () => drawLines(g, v.line, line),
      () => eaten(g, r, [v.a], 0.7, line, k, 0.1, 0.42),
    ];
  },
  /** The hall's floor: long dark boards, polished, so that the lights stand in it. */
  floor(g, v, o) {
    const { k, make, line } = o, r = seeded(v.seed), t = {}, b = 1.275;
    return [
      () => { g.fillStyle = v.a; g.fillRect(LEFT, TOP, WORLD.w, WORLD.h); },
      () => { for (let j = Math.floor(TOP / b); j * b < LOW; j++) for (let x = LEFT - r() * 12; x < RIGHT;) { const w = 9 + r() * 9; g.fillStyle = mix(v.b, v.a, r() * 1.35 > 1 ? 1 : r()); g.fillRect(x, j * b, w, b); x += w; } },
      () => { g.fillStyle = v.shade; g.globalAlpha = 0.75; for (let j = Math.floor(TOP / b); j * b < LOW; j++) g.fillRect(LEFT, j * b - 0.04, WORLD.w, 0.08); const q = seeded(v.seed + 1); for (let i = 0; i < 1100; i++) g.fillRect(LEFT + q() * WORLD.w, Math.floor(q() * 99 - 12) * b, 0.08, b); g.globalAlpha = 1; },
      ...napJobs(t, 'a', make, 440, 380, k, 29, { len: 2.4, wide: 0.09, a: 0.05, rare: 0.02, rareA: 0.1, tuft: 2.2, clump: 0.7 }),
      // the grain of the wood runs along the boards: the tile lies on its side
      () => { const p = t.a && g.createPattern(t.a, 'repeat'); if (p) { g.save(); g.setTransform(0, 1, 1, 0, 0, 0); g.fillStyle = p; g.fillRect(0, 0, g.canvas.height, g.canvas.width); g.restore(); } },
      () => { t.p = patches(make, v.seed, 0.1, 20); if (t.p) { g.imageSmoothingEnabled = true; g.drawImage(t.p, LEFT, TOP, WORLD.w, WORLD.h); } },
      () => { g.fillStyle = v.line; g.globalAlpha = 0.09; g.beginPath(); g.arc(FIELD.w / 2, MY, 9.15 * LINE_K, 0, 6.2832); g.fill(); g.globalAlpha = 0.5; g.strokeStyle = v.line; g.lineWidth = Math.max(1 / k, 0.12); for (const q of [12.4, 7.2]) { g.beginPath(); g.arc(FIELD.w / 2, MY, q, 0, 6.2832); g.stroke(); } g.beginPath(); for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; g.moveTo(FIELD.w / 2 + Math.cos(a) * 7.2, MY + Math.sin(a) * 7.2); g.lineTo(FIELD.w / 2 + Math.cos(a) * 12.4, MY + Math.sin(a) * 12.4); } g.stroke(); g.globalAlpha = 1; },
      () => { skids(g, r, 70, INK, k, 0.3); },
      () => drawLines(g, v.line, line),
    ];
  },
};
/** The light on the ground, after the markings: day, dusk, night under lamps, beams, a final. */
function lightJobs(g, v) {
  const lamps = [[-34, 26, 0.05], [1, 7, 0.045], [44, 30, 0.055], [84, 6, 0.045], [112, 24, 0.05], [148, 7, 0.04]];
  if (v.light === 'night') return [() => beams(g, lamps)];
  if (v.light === 'beams') return [() => beams(g, [[-48, 14, 0.055], [-26, 34, 0.062], [30, 9, 0.05], [48, 36, 0.07], [104, 10, 0.05], [122, 34, 0.062]], '#fff3cf')];
  if (v.light === 'final') return [() => beams(g, [[-40, 18, 0.05], [-14, 30, 0.06], [36, 10, 0.05], [56, 34, 0.06], [108, 8, 0.05], [124, 28, 0.055]], '#ffe9b0')];
  return [];
}

/**
 * The ground of a venue as a list of small jobs, to be done one after the other: g = the context of a picture of the WORLD
 * that takes metres; o = { venue, k (its pixels a metre), line (the width of the markings, m), make(w, h) -> a canvas or null }.
 */
export function groundJobs(g, o) {
  const v = venueOf(o.venue);
  return [...KINDS[v.ground](g, v, o), ...lightJobs(g, v)];
}
/** The ground in its plainest dress, straight onto the picture: for the few pictures until the painted one is there. */
export function plainGround(ctx, { venue, line }) {
  const v = venueOf(venue);
  ctx.fillStyle = v.a; ctx.fillRect(WORLD.x, WORLD.y, WORLD.w, WORLD.h); ctx.fillStyle = v.b;
  for (let i = 0; i * STRIPE < FIELD.w; i += 2) ctx.fillRect(i * STRIPE, 0, STRIPE, FIELD.h);
  drawLines(ctx, v.line, line);
}
