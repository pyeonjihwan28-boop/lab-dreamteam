// view/pen.js - the small tools of everything the stadium paints: inks that are mixed, chance that comes out the same every
// time, lines through points, and the one light. No imports.

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** The ink between a and b ('#rrggbb'), t = 0..1 of the way. */
export const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };
/** Chance from a number: the same number gives the same row of values 0..1. (A place looks the same at every visit.) */
export function seeded(n) {
  let a = n >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Smooth hills and hollows, 0..1, one hill about a unit wide; (px, py) = after how many units it repeats. */
export function hills(seed, px = 64, py = 64) {
  const r = seeded(seed), v = Float32Array.from({ length: px * py }, r), s = (t) => t * t * (3 - 2 * t), m = (a, n) => ((a % n) + n) % n;
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), u = s(x - x0), w = s(y - y0), a = m(x0, px), b = m(x0 + 1, px), c = m(y0, py) * px, d = m(y0 + 1, py) * px;
    return (v[c + a] * (1 - u) + v[c + b] * u) * (1 - w) + (v[d + a] * (1 - u) + v[d + b] * u) * w;
  };
}
/** The points as one path. */
export function trace(ctx, pts, close = false) { ctx.beginPath(); for (const p of pts) ctx.lineTo(p[0], p[1]); if (close) ctx.closePath(); }
/** A filled shape through the points. */
export function shape(ctx, pts, ink) { ctx.fillStyle = ink; trace(ctx, pts, true); ctx.fill(); }
/** One light for everything, from the upper right: what stands z metres high throws its shadow to (x + SUN.x z, y + SUN.y z). */
export const SUN = Object.freeze({ x: -1.15, y: 0.5 });
