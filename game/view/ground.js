// view/ground.js - the ground of a match from above: the grass, the markings, the boards and the two goals with their nets,
// all in metres. It never changes during a match except for a net that bulges (netPath). pitchSVG is what the match shows today;
// drawGround is the same ground for a canvas, plain so far (scenery.js).

import { FIELD } from '../live-sim.js';
import { venueOf } from './venues.js';

/** Everything that can be shown: the pitch and its edge (m). */
export const WORLD = Object.freeze({ x: -5, y: -3, w: FIELD.w + 10, h: FIELD.h + 6 });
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

/** The ground of a venue, painted once into a picture of the WORLD: ctx takes metres of the pitch, k = pixels a metre. */
export function drawGround(ctx, { venue, k }) {
  const v = venueOf(venue), mark = (l) => l[0].length === 3;
  ctx.fillStyle = v.shade;
  ctx.fillRect(WORLD.x, WORLD.y, WORLD.w, WORLD.h);
  for (let i = 0; i * 10.5 < FIELD.w; i++) { ctx.fillStyle = i % 2 ? v.b : v.a; ctx.fillRect(i * 10.5, 0, 10.5, FIELD.h); }
  ctx.strokeStyle = ctx.fillStyle = v.line;
  ctx.lineWidth = Math.max(0.3, 2.4 / k);
  ctx.lineCap = 'round';
  for (const [name, lines] of Object.entries(pitchLines())) {
    if (name === 'nets' || name === 'goals') continue;   // (goal.js)
    for (const l of lines) {
      ctx.beginPath();
      if (mark(l)) { ctx.arc(l[0][0], l[0][1], l[0][2], 0, 2 * Math.PI); ctx.fill(); } else { l.forEach((p) => ctx.lineTo(p[0], p[1])); ctx.stroke(); }
    }
  }
}
