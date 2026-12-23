// view/ground.js - the ground a match is played on: how much of the world there is (WORLD), the markings in their proportions
// (pitchLines), and the ground itself - two clean stripes, a darker edge, clear lines, in the inks of its venue (venues.js) - as a
// list of small jobs that paint it once into a canvas (groundJobs), for scenery.js.

import { FIELD } from '../live-sim.js';
import { venueOf } from './venues.js';

/** Everything that can be shown: the pitch and its edge (m). */
export const WORLD = Object.freeze({ x: -17, y: -16, w: FIELD.w + 34, h: FIELD.h + 24 });
const LINE_K = FIELD.boxX / 16.5;   // the pitch's markings grew with it
const MY = FIELD.h / 2;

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
    goals: both((x) => line([x, FIELD.gy0], [x, FIELD.gy1])), nets: both((x, dir) => line([x, FIELD.gy0], [x - dir * FIELD.net, FIELD.gy0], [x - dir * FIELD.net, FIELD.gy1], [x, FIELD.gy1])),
  };
}

// ---- the ground on a canvas -----------------------------------------------------------------------------------------------

const STRIPE = 10.5;                                          // a stripe, m: fifteen of them make the pitch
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
 * that takes metres; o = { venue, line (the width of the markings, m) }. As the published game drew it: two clean stripes, a
 * darker edge, some sun from one corner, dark towards the ends.
 */
export function groundJobs(g, o) {
  const v = venueOf(o.venue), W = FIELD.w, H = FIELD.h;
  return [
    () => { g.fillStyle = v.shade; g.fillRect(WORLD.x, WORLD.y, WORLD.w, WORLD.h); g.fillStyle = v.a; g.fillRect(0, 0, W, H); g.fillStyle = v.b; for (let i = 0; i * STRIPE < W; i += 2) g.fillRect(i * STRIPE, 0, STRIPE, H); },
    () => {
      const u = (W * H) / (W * W + H * H), sun = g.createLinearGradient(0, 0, 2 * H * u, 2 * W * u);          // its edges run from corner to corner
      if (sun) { sun.addColorStop(0, 'rgba(255,255,255,.08)'); sun.addColorStop(0.6, 'rgba(255,255,255,0)'); g.fillStyle = sun; g.fillRect(0, 0, W, H); }
    },
    () => { if (v.two) { g.fillStyle = v.two; for (const x of [0, W - FIELD.boxX]) g.fillRect(x, FIELD.boxY0, FIELD.boxX, FIELD.boxY1 - FIELD.boxY0); g.beginPath(); g.arc(W / 2, MY, 9.15 * LINE_K, 0, 6.2832); g.fill(); } },
    () => drawLines(g, v.line, o.line),
    () => {
      g.save(); g.translate(WORLD.x, WORLD.y); g.scale(WORLD.w, WORLD.h);
      const edge = g.createRadialGradient(0.5, 0.46, 0, 0.5, 0.46, 0.78);
      if (edge) { edge.addColorStop(0.55, 'rgba(0,0,0,0)'); edge.addColorStop(1, 'rgba(0,0,0,.42)'); g.fillStyle = edge; g.fillRect(0, 0, 1, 1); }
      g.restore();
    },
  ];
}
/** The ground in its plainest dress, straight onto the picture: for the few pictures until the painted one is there. */
export function plainGround(ctx, { venue, line }) {
  const v = venueOf(venue);
  ctx.fillStyle = v.shade; ctx.fillRect(WORLD.x, WORLD.y, WORLD.w, WORLD.h);
  ctx.fillStyle = v.a; ctx.fillRect(0, 0, FIELD.w, FIELD.h);
  ctx.fillStyle = v.b;
  for (let i = 0; i * STRIPE < FIELD.w; i += 2) ctx.fillRect(i * STRIPE, 0, STRIPE, FIELD.h);
  drawLines(ctx, v.line, line);
}
