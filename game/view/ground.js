// view/ground.js - the ground of a match from above: the grass, the markings, the boards and the two goals with their nets,
// all in metres. It never changes during a match except for a net that bulges (netPath). pitchSVG is what the match shows today;
// drawGround is the same ground for a canvas, plain so far (scenery.js).

import { FIELD } from '../live-sim.js';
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
      <path d="M0 1.6A1.6 1.6 0 0 0 1.6 0M${W - 1.6} 0A1.6 1.6 0 0 0 ${W} 1.6M${W} ${H - 1.6}A1.6 1.6 0 0 0 ${W - 1.6} ${H}M1.6 ${H}A1.6 1.6 0 0 0 0 ${H - 1.6}"/>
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
    corner_arcs: [arc(0, 0, 1.6, 0, Q), arc(W, 0, 1.6, Q, 2 * Q), arc(W, H, 1.6, 2 * Q, 3 * Q), arc(0, H, 1.6, 3 * Q, 4 * Q)],
    goals: both((x) => line([x, FIELD.gy0], [x, FIELD.gy1])), nets: both((x, dir) => line([x, FIELD.gy0], [x - dir * NET_D, FIELD.gy0], [x - dir * NET_D, FIELD.gy1], [x, FIELD.gy1])),
  };
}

// ---- the ground on a canvas -----------------------------------------------------------------------------------------------

const STRIPE = 10.5;                                          // a mown stripe, m: fifteen of them make the pitch
const tinted = (n, a) => ((Math.round(Math.min(1, Math.abs(a)) * 255) << 24) | (a < 0 ? 0x000a05 : 0xd8fff0)) >>> 0;   // ABGR: a shade or a light of strength a

/**
 * A tile of nap: every pixel belongs to a blade that lies along the way it was mown, most of them nearly the ground's own
 * ink, a few lighter or darker, in tufts. It repeats without a seam. o = { len (m), w (m), a (strength), rare (share of
 * strong blades), tuft (m) }.
 */
function nap(make, w, h, k, seed, { len = 0.5, wide = 0.11, a = 0.06, rare = 0.03, rareA = 0.16, tuft = 1.1 }) {
  const c = make(w, h), g = c && c.getContext('2d'), im = g && g.createImageData && g.createImageData(w, h);
  if (!im || !im.data) return null;
  const px = new Uint32Array(im.data.buffer), r = seeded(seed), bw = Math.max(1, Math.round(wide * k)), long = Math.max(2, len * k);
  const nx = Math.max(2, Math.round(w / (tuft * k))), ny = Math.max(2, Math.round(h / (tuft * k * 1.6))), hill = hills(seed + 1, nx, ny);
  for (let x = 0; x < w; x += bw) {
    let y = -r() * long;
    while (y < h) {
      const n = Math.max(2, Math.round(long * (0.45 + r() * 1.1))), lift = hill((x * nx) / w, ((y + h) * ny) / h) - 0.5;
      const t = (r() + r() - 1) * a + lift * a * 1.1 + (r() < rare ? (r() < 0.55 ? rareA : -rareA) : 0), ink = tinted(0, t);
      for (let q = 0; q < n; q++) { const yy = ((Math.floor(y) + q) % h + h) % h; for (let b = 0; b < bw && x + b < w; b++) px[yy * w + x + b] = ink; }
      y += n;
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}
/** Broad patches where the grass grows a little lighter or darker, for the whole WORLD, one pixel a metre. */
function patches(make, seed, a, wide = 9) {
  const w = Math.ceil(WORLD.w), h = Math.ceil(WORLD.h), c = make(w, h), g = c && c.getContext('2d'), im = g && g.createImageData && g.createImageData(w, h);
  if (!im || !im.data) return null;
  const px = new Uint32Array(im.data.buffer), A = hills(seed), B = hills(seed + 7), C = hills(seed + 13);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const t = A(x / wide, y / wide) * 0.5 + B(x / wide * 2.3, y / wide * 2.3) * 0.32 + C(x / wide * 5, y / wide * 5) * 0.18 - 0.5; px[y * w + x] = tinted(0, t * a * 2); }
  g.putImageData(im, 0, 0);
  return c;
}
/** Fills what is clipped with a tile, pixel for pixel. */
function lay(g, tile, dx = 0, dy = 0) {
  if (!tile) return;
  const p = g.createPattern(tile, 'repeat');
  if (!p) return;
  g.save(); g.setTransform(1, 0, 0, 1, dx, dy); g.fillStyle = p; g.fillRect(-dx, -dy, g.canvas.width, g.canvas.height); g.restore();
}
/** A line across the pitch that the mower did not draw with a ruler. */
const cut = (x, y0, y1, r) => { const l = []; for (let y = y0; y < y1; y += 0.7) l.push([x + (r() - 0.5) * 0.34, y]); l.push([x, y1]); return l; };

/** Bare spots: short strokes of earth, thick in the middle of the spot and thin at its edge. list = [x, y, rx, ry, how many]. */
function worn(g, r, list, inks, k) {
  for (const [ink, share, size] of inks) {
    g.strokeStyle = ink; g.lineWidth = Math.max(1.2 / k, size); g.beginPath();
    for (const [x, y, rx, ry, n] of list) for (let i = 0; i < n * share; i++) {
      const a = r() * 6.283, d = Math.pow(r(), 0.72), wob = 0.78 + 0.22 * Math.sin(a * 3 + x), px = x + Math.cos(a) * d * rx * wob, py = y + Math.sin(a) * d * ry * wob, l = 0.18 + r() * 0.5;
      g.moveTo(px, py); g.lineTo(px + (r() - 0.5) * 0.12, py + l);
    }
    g.stroke();
  }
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

/**
 * The ground of a venue as a list of small jobs, to be done one after the other: g = the context of a picture of the WORLD
 * that takes metres, k = its pixels a metre, line = the width of the markings (m), make(w, h) = an empty canvas or null.
 */
export function groundJobs(g, { venue, k, line, make }) {
  const v = venueOf(venue), W = FIELD.w, H = FIELD.h, all = [WORLD.x, WORLD.y, WORLD.w, WORLD.h], r = seeded(77), t = {};
  const fresh = 1;
  return [
    () => { g.fillStyle = v.a; g.fillRect(...all); },
    () => { for (let i = -2; i < 18; i += 2) { const l = cut(i * STRIPE, WORLD.y, WORLD.y + WORLD.h, r), q = cut((i + 1) * STRIPE, WORLD.y, WORLD.y + WORLD.h, r); shape(g, l.concat(q.reverse()), v.b); } },
    () => { t.p = patches(make, 5, 0.13); },
    () => { if (t.p) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(t.p, ...all); } },
    () => { t.a = nap(make, 512, 512, k, 21, {}); },
    () => lay(g, t.a),
    () => { t.b = nap(make, 389, 443, k, 22, { len: 0.7, a: 0.03, rare: 0.012, rareA: 0.2, tuft: 2.6 }); },
    () => lay(g, t.b, 31, 57),
    () => { const earth = mix(v.a, '#b99a62', 0.42), dark = mix(v.b, '#5b4a2c', 0.45); worn(g, r, [[3.4, MY, 4.2, 9.5, 900], [W - 3.4, MY, 4.2, 9.5, 900], [16.5, MY, 1.5, 1.2, 60], [W - 16.5, MY, 1.5, 1.2, 60], [W / 2, MY, 3.4, 3, 160]], [[dark, 0.6, 0.14], [earth, 1, 0.13]], k); },
    () => drawLines(g, v.line, line),
  ];
}
/** The same, all at once. */
export function drawGround(ctx, o) { for (const job of groundJobs(ctx, { line: Math.max(0.3, 2.4 / o.k), make: () => null, ...o })) job(); }
