// view/pov-place.js - the place of a match as a man on its grass sees it (pov.js): the ground with its two stripes and its lines, the goal with a net that gives way, the boards, and the stands,
// houses and lamps of the venue (venues.js) round them. The ground, the lines and the goals are laid out anew in every picture; what stands far off are pictures on walls round the pitch, painted
// once, a little at a time, before they are needed (jobs). The crowd is a row of blocks, each in one of a few states.

import { LAB as LABS } from '../data.js';
import { ASH, COAL, COAL2, FIELD as GREEN, GOLD, INK, LAB, PAPER, RULE, SKIN } from '../palette.js';
import { netHit, netPush, ring } from './goal.js';
import { pitchLines } from './ground.js';
import { mix, seeded } from './pen.js';
import { box, person, slashes, SKINS, HAIRS } from './stands.js';
import { NEAR, PITCH, U } from './pov-eye.js';
import { venueOf } from './venues.js';

const W = PITCH.w, H = PITCH.h, MID = PITCH.mid, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); }, lerp = (a, b, t) => a + (b - a) * t;

/* ------------------------------------------------------------------ the ground */

const STRIPE = 10.5 / U, LINE = 0.12;
/** The markings as bars on the grass: [x y z x y z x y z x y z], ... (m of the place). */
const BARS = (() => {
  const out = [], bar = (a, b, w, e) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ux = (dx / l) * e, uy = (dy / l) * e, nx = (-dy / l) * w, ny = (dx / l) * w; out.push([a[0] - ux + nx, a[1] - uy + ny, 0, b[0] + ux + nx, b[1] + uy + ny, 0, b[0] + ux - nx, b[1] + uy - ny, 0, a[0] - ux - nx, a[1] - uy - ny, 0]); };
  for (const [name, lines] of Object.entries(pitchLines())) {
    if (name === 'nets') continue;
    for (const l of lines) {
      if (l[0].length === 3) { const [x, y] = [l[0][0] / U, l[0][1] / U], r = 0.11, p = []; for (let i = 0; i < 18; i++) p.push(x + r * Math.cos(i * 0.349066), y + r * Math.sin(i * 0.349066), 0); out.push(p); continue; }
      // (a straight line is one bar from corner to corner, a round one many short ones)
      let from = 0; for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i], c = l[i + 1], turns = !c || Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 1e-6, round = /arc|circle/.test(name); if (round ? i % 2 === 0 || !c : turns) { bar([l[from][0] / U, l[from][1] / U], [b[0] / U, b[1] / U], LINE / 2, round ? 0.012 : LINE / 2); from = i; } }
    }
  }
  return out;
})();
/** The areas of a court that have an ink of their own. */
const AREAS = [0, 1].map((s) => { const b = 24.75 / U, y0 = 20.775 / U, y1 = 81.225 / U, x = s ? W - b : 0; return [x, y0, 0, x + b, y0, 0, x + b, y1, 0, x, y1, 0]; });
/** Blades of grass near the eyes: so many to a cell of so many metres, seen as far as this. */
const TUFT = { cell: 0.42, n: 3, far: 8.5, high: 0.034 }, R3 = new Float64Array(1024 * 3); { const r = seeded(31); for (let i = 0; i < R3.length; i++) R3[i] = r(); }
const q12 = new Float64Array(12), quad = (x0, y0, x1, y1) => { q12[0] = x0; q12[1] = y0; q12[3] = x1; q12[4] = y0; q12[6] = x1; q12[7] = y1; q12[9] = x0; q12[10] = y1; return q12; };

/* ------------------------------------------------------------------ what stands round it */

const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const LETTERS = '"Barlow Condensed", "Gothic A1", "Arial Narrow", sans-serif', HANGUL = '"Gothic A1", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
/** The boards: so high, so far behind the lines, further behind a goal (m), a board so long; whose they are, in their order. */
const BOARD = { high: 0.92, off: 0.75, deep: 2.5, half: 6.2, long: 6.4 }, WHO = ['cup', 'KH', 'SY', 'dt', 'KL', 'PP'], NAMES = { cup: 'LAB FOOTBALL CUP', dt: '연구실 드림팀' };
/** A stand of a great and of a small ground: rows of people, a person, a row (m), how far behind the line it begins at the ends and along the sides, how high its people begin. */
const STANDS = { bowl: { rows: 19, wide: 0.64, step: 0.5, end: 9, side: 7.5, low: 1.55, roof: 13.4 }, stand: { rows: 10, wide: 0.64, step: 0.5, end: 9, side: 7.5, low: 1.35, roof: 8.4 }, steps: { rows: 4, wide: 0.66, step: 0.5, end: 8, side: 6.5, low: 0.9, roof: 0 }, few: { rows: 1, wide: 0.72, step: 0.5, end: 5.5, side: 4.6, low: 1.02, roof: 0 } };
const BLOCK = 7.2, STATES = ['calm', 'calm2', 'up', 'joy0', 'joy1', 'groan'];
/** So far (m) each row of a stand is behind the one below it. */
const RAKE = 0.78;
/** What each place is made of: its people, and what stands behind them at the ends and along the sides (PAINT), so far off and so high (m). */
const PLACES = {
  bowl: { people: 'bowl' }, final: { people: 'bowl' }, night: { people: 'bowl' }, derby: { people: 'bowl' }, stand: { people: 'stand', masts: true }, track: { people: 'steps', back: ['main', 24, 12], masts: true }, turf: { people: 'steps', back: ['hall', 14, 9], masts: true },
  lawn: { people: 'few', back: ['lab', 20, 13] }, dirt: { people: 'few', fence: 4.2, back: ['dorm', 20, 17], masts: true }, cage: { people: 'few', fence: 4.6, back: ['gym', 12, 9], masts: true }, roof: { people: 'few', fence: 4.2, back: ['city', 40, 26], masts: true }, court: { people: 'few', fence: 4.2, back: ['city', 40, 26], masts: true }, hall: { people: 'steps', back: ['columns', 15, 15] },
};
const NIGHT = ['#070b10', '#0c151d', '#16242d'];

/** Windows on a wall: x its left side, its foot at the height 0 (y goes down), w x h m. */
function house(g, x, w, h, { wall, lit = 0.4, glass = '#26302f', warm = 0.4, cw = 2.2, ch = 2.6, seed = 1, top = null }) {
  const r = seeded(seed * 91 + 7), nx = Math.floor((w - 1) / cw), ny = Math.floor((h - 1.2) / ch), mx = (w - nx * cw) / 2; box(g, x, -h, w, h, wall); box(g, x + w - 0.5, -h, 0.5, h, mix(wall, '#ffffff', 0.12));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const on = r() < lit; box(g, x + mx + i * cw + cw * 0.2, -h + 1 + j * ch, cw * 0.6, ch * 0.56, on ? mix(r() < warm ? GOLD : PAPER, wall, 0.12 + 0.3 * r()) : glass); }
  if (top) box(g, x - 0.3, -h - 0.35, w + 0.6, 0.35, top);
}
function trees(g, wide, high, dark, light, seed, step = 4.4) { const r = seeded(seed); for (let x = -1; x < wide + 2; x += step * (0.7 + 0.5 * r())) { const q = high * (0.24 + 0.1 * r()); g.fillStyle = mix(dark, INK, 0.5); g.fillRect(x - q * 0.1, -q * 1.3, q * 0.2, q * 1.3); for (const [c, dx, dy, s] of [[dark, 0, 0, 1], [dark, -0.6, 0.35, 0.65], [dark, 0.62, 0.4, 0.62], [light, 0.28, -0.32, 0.58], [light, 0.74, 0.22, 0.32]]) { g.fillStyle = c; g.beginPath(); g.arc(x + dx * q, -q * 1.9 + dy * q, q * s, 0, 6.2832); g.fill(); } } }
/** What stands behind the people: painted 60 m long, `h` m high, the foot at 0. */
const PAINT = {
  lab: (g, w, h) => { house(g, 6, 34, h * 0.82, { wall: '#c3bda9', glass: '#3d5a63', lit: 0.1, warm: 0, top: PAPER, seed: 3 }); house(g, 40, 9, h, { wall: '#aea893', glass: '#35505a', lit: 0.1, warm: 0, top: PAPER, seed: 5 }); trees(g, w, h * 0.9, '#24692b', '#58983a', 11); },
  dorm: (g, w, h) => { house(g, 3, 24, h, { wall: '#2a2735', glass: '#4a4356', lit: 0.5, warm: 0.62, top: '#c98a6a', seed: 17 }); house(g, 27, 12, h * 0.55, { wall: '#332e3e', glass: '#4a4356', lit: 0.4, warm: 0.7, seed: 7 }); house(g, 39, 18, h * 0.94, { wall: '#2a2735', glass: '#4a4356', lit: 0.52, warm: 0.62, top: '#c98a6a', seed: 23 }); trees(g, w, h * 0.34, '#4f5a30', '#a08a45', 5, 9); },
  gym: (g, w, h) => { box(g, 0, -h, w, h, '#1d2421'); box(g, 0, -h - 0.3, w, 0.3, PAPER); for (let x = 1; x < w; x += 4.2) box(g, x, -h + 0.7, 3.2, 1.1, (x * 7) % 5 | 0 ? '#cfe0d2' : COAL2); box(g, 0, -h * 0.62, w, h * 0.26, '#18a34a'); for (const x of [10, 34, 52]) slashes(g, x, -h * 0.58, h * 0.18, INK); },
  main: (g, w, h) => { house(g, 2, 24, h * 0.72, { wall: '#7a3f2c', glass: '#2b2320', lit: 0.45, warm: 0.7, top: PAPER, seed: 4 }); house(g, 34, 24, h * 0.72, { wall: '#7a3f2c', glass: '#2b2320', lit: 0.45, warm: 0.7, top: PAPER, seed: 6 }); box(g, 26, -h, 8, h, '#8a4a35'); box(g, 25.6, -h - 0.3, 8.8, 0.4, PAPER); g.fillStyle = PAPER; g.beginPath(); g.arc(30, -h + 2.4, 1.5, 0, 6.2832); g.fill(); g.strokeStyle = INK; g.lineWidth = 0.22; g.beginPath(); g.moveTo(30, -h + 1.3); g.lineTo(30, -h + 2.4); g.lineTo(30.8, -h + 2.8); g.stroke(); trees(g, w, h * 0.55, '#1f4a30', '#3b6b3c', 9, 7); },
  hall: (g, w, h) => { box(g, 0, -h, w, h, '#241f2f'); box(g, 0, -h - 0.35, w, 0.35, '#f0d9b8'); const r = seeded(6); for (let x = 0.5; x < w - 1; x += 3.1) box(g, x, -h + 0.7, 2.6, h - 2.4, r() < 0.62 ? (r() < 0.45 ? '#ffd98a' : '#f6ead0') : '#4a4260'); box(g, 0, -h * 0.55, w, 0.2, '#241f2f'); },
  city: (g, w, h) => { const r = seeded(12); for (let x = -2; x < w; ) { const a = 5 + r() * 7, b = h * (0.3 + 0.7 * r()); house(g, x, a, b, { wall: r() < 0.5 ? '#141b1c' : '#10171c', lit: 0.3, glass: '#1d2628', warm: 0.35, cw: 1.5, ch: 1.9, seed: Math.round(x * 3) + 40 }); x += a + r() * 1.6; } },
  columns: (g, w, h) => { box(g, 0, -h, w, h, '#23263c'); for (let x = 0, i = 0; x < w; x += 7.5, i++) { box(g, x + 0.4, -h, 1.5, h, '#4a4f74'); box(g, x + 1.45, -h, 0.45, h, '#646a94'); box(g, x + 0.1, -h * 0.86, 2.1, 0.4, GOLD); box(g, x + 0.1, -0.6, 2.1, 0.6, '#5a5f86'); const l = LAB[['KH', 'SY', 'KL', 'PP'][i % 4]]; box(g, x + 3.6, -h * 0.8, 2.6, h * 0.5, mix(l, INK, 0.25)); box(g, x + 3.6, -h * 0.8, 2.6, 0.2, GOLD); } },
};
const PLAIN = [RULE, COAL2, '#323833', '#454c46', '#2c3a44'], FANS = [[0.86, 0.05], [0.45, 0.45], [0.05, 0.86]];

export class Place {
  /** o = { venue, inks [the home shirt's colour, the away shirt's], k = px a metre of the far pictures }. */
  constructor({ venue = 'night', inks, k = 34 }) { this.v = venueOf(venue); this.key = venue; this.of = PLACES[venue] || PLACES.bowl; this.S = STANDS[this.of.people]; this.inks = inks; this.k = k; this.ready = false; this.tiles = null; this.board = null; this.back = null; this.glow = null; this.mood = null; this.net = [null, null]; this.frame = [null, null]; }

  /** What has to be painted, in small pieces. */
  jobs() {
    const { k, S } = this, bk = 92, th = (S.rows - 1) * S.step + 1.7, tw = BLOCK, list = [];
    this.th = th; list.push(() => { this.tiles = sheet(tw * k * 3, th * k * STATES.length); this.board = sheet(BOARD.long * bk, (BOARD.high * bk + 2) * 6); });
    for (let l = 0; l < 3; l++) STATES.forEach((s, i) => list.push(() => this.tile(l, s, l * tw * k, i * th * k, tw, th)));
    WHO.forEach((who, i) => list.push(() => this.plate(who, i * (BOARD.high * bk + 2), bk)));
    if (this.of.back) { const [what, , high] = this.of.back, q = 16; list.push(() => { const c = (this.back = sheet(60 * q, (high + 1) * q)), g = c.getContext('2d'); g.setTransform(q, 0, 0, q, 0, (high + 1) * q); PAINT[what](g, 60, high); }); }
    if (this.of.fence) list.push(() => { const c = (this.wire = sheet(256, 128)), g = c.getContext('2d'); g.strokeStyle = '#c8d2c8'; g.globalAlpha = 0.34; g.lineWidth = 1.3; g.beginPath(); for (let x = -128; x < 256; x += 12.8) { g.moveTo(x, 0); g.lineTo(x + 128, 128); g.moveTo(x + 128, 0); g.lineTo(x, 128); } g.stroke(); g.globalAlpha = 1; box(g, 0, 0, 256, 4, '#8b958c'); box(g, 0, 60, 256, 2, '#8b958c'); box(g, 0, 0, 5, 128, '#8b958c'); });
    list.push(() => { const c = (this.glow = sheet(128, 128)), g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,252,235,.95)'); r.addColorStop(0.08, 'rgba(255,248,222,.6)'); r.addColorStop(0.3, 'rgba(226,240,255,.17)'); r.addColorStop(1, 'rgba(210,232,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); this.ready = true; });
    return list;
  }
  /** One block of people: look 0 home, 1 both, 2 away. */
  tile(look, state, px, py, w, h) {
    const { k, S, v } = this, g = this.tiles.getContext('2d'), r = seeded(60 + look), [a, b] = FANS[look], few = this.of.people === 'few', full = few ? 0.36 : v.crowd * 0.62 + 0.42, kind = state.replace(/\d$/, ''), second = state === 'calm2';
    g.save(); g.setTransform(k, 0, 0, k, px, py); g.beginPath(); g.rect(0, 0, w, h); g.clip(); const y0 = h - 0.55;
    if (!few) { box(g, 0, 0, w, h, '#0b1110'); for (let j = 0; j < S.rows; j++) box(g, 0, y0 - j * S.step + 0.36, w, 0.07, mix('#1c2624', INK, j / S.rows)); for (let j = 0; j < S.rows * 2; j++) box(g, 0.04, h - 0.12 - j * S.step * 0.5, 0.86, 0.1, j % 2 ? '#2a3431' : '#1b2321'); }
    const n = Math.floor((w - (few ? 0 : 1)) / S.wide);
    for (let j = S.rows - 1; j >= 0; j--) for (let i = 0; i < n; i++) {
      const seat = r(), lab = r(), of = r(), pick = r(), own = r(), jx = (r() - 0.5) * 0.12, jy = (r() - 0.5) * 0.06; if (seat > full) continue;
      const fan = lab < 0.3 + v.crowd * 0.32 ? (of < a ? 0 : of < a + b ? 1 : -1) : -1, deep = (j / S.rows) * 0.42 + 0.1, whose = state[3] === '0' ? 0 : 1, joy = kind === 'joy' && (fan === whose || (fan < 0 && own < 0.42)), pose = kind === 'joy' ? (joy ? 'joy' : 'up') : kind === 'groan' && own > 0.6 ? 'calm' : kind;
      const c = { shirt: mix(fan >= 0 ? this.inks[fan] : PLAIN[Math.floor(pick * PLAIN.length)], INK, deep + (fan >= 0 ? 0.12 : 0)), head: mix(own < 0.5 ? '#a18a72' : '#7f6d5b', INK, deep + 0.06), hand: mix(SKIN, INK, deep + 0.05), legs: '' };
      if (k * S.wide >= 9) { c.px = k; c.head = mix(SKINS[Math.floor(((own * 13) % 1) * SKINS.length)], INK, deep + 0.1); c.hair = mix(HAIRS[Math.floor(((pick * 17) % 1) * HAIRS.length)], INK, deep * 0.6); if (fan >= 0) { c.scarf = ((own * 5) % 1) < 0.6 ? mix(mix(this.inks[fan], PAPER, 0.62), INK, deep * 0.6) : ''; c.hat = mix(this.inks[fan], INK, deep * 0.5); } }
      person(g, (few ? 0.2 : 1) + (i + 0.5 + (j % 2 ? 0.2 : -0.2)) * S.wide + jx, y0 - j * S.step + jy, S.wide * 1.06, pose, second ? own > 0.5 : own < 0.5, c, (own * 7) % 1);
    }
    g.restore();
  }
  plate(who, y, k) {
    const g = this.board.getContext('2d'), w = BOARD.long, h = BOARD.high, cup = who === 'cup'; g.save(); g.setTransform(k, 0, 0, k, 0, y); box(g, 0, 0, w, h, INK); box(g, 0.03, 0, w - 0.06, h, cup ? GREEN : '#1c1f1d'); box(g, 0, 0, w, 0.045, mix(PAPER, INK, 0.25));
    const text = NAMES[who] || LABS[who].short; g.font = `900 100px ${cup ? LETTERS : HANGUL}`; const long = g.measureText(text).width / 100, fs = Math.min(cup ? 0.62 : 0.5, (w - 1.5) / long), wide = long * fs, all = wide + 0.95, x = Math.max(0.2, (w - all) / 2); slashes(g, x, h * 0.25, h * 0.52, cup ? INK : who === 'dt' ? PAPER : LAB[who]);
    g.fillStyle = cup ? INK : ASH; g.textBaseline = 'middle'; g.save(); g.translate(x + 0.95, h * 0.53); g.scale(fs / 100, fs / 100); g.fillText(text, 0, 0); g.restore(); g.restore();
  }

  /** Something happened (an event of the match, x y on the plan, at `t` s of the piece); fly = how the ball flew just before. */
  cue(ev, t, fly) {
    const side = ev.x > (W * U) / 2 ? 1 : 0;
    if (ev.name === 'net') this.net[side] = { y: ev.y, z: ev.z, power: ev.power, t0: t, ...netHit(ev, fly) };
    if (ev.name === 'post' || ev.name === 'bar') this.frame[side] = { y: ev.y, z: ev.z, power: ev.power, t0: t, which: ev.name === 'bar' ? 2 : ev.extra ? 1 : 0 };
  }
  destroy() { for (const k of ['tiles', 'board', 'back', 'wire', 'glow']) if (this[k]) { this[k].width = this[k].height = 0; this[k] = null; } this.ready = false; }
  /** Nothing has happened yet. */
  clear() { this.net = [null, null]; this.frame = [null, null]; }

  /* ---------------------------------------------------------------- a picture */

  /** The sky and all that stands far off, then the ground: c takes px. mood = { up 0..1 (they rise), joy (-1, or whose goal it is), t (s) }. */
  behind(c, eye, mood) {
    const v = this.v, { w, h } = eye, sky = v.sky.length > 1 ? v.sky : this.of.people === 'steps' && this.key === 'hall' ? ['#14162a', '#1c1f36', '#23263c'] : NIGHT;
    // the line where the ground ends, right and left on the picture
    const up = (deg) => { const e = Math.tan((deg * Math.PI) / 180) * 1000, a = eye.a; eye.see(eye.x + Math.cos(a) * 1000, eye.y + Math.sin(a) * 1000, eye.z + e); return [eye.X, eye.Y]; };
    const [x0, y0] = up(0), [x1, y1] = up(34), g = c.createLinearGradient(x0, y0, x1, y1); sky.forEach((ink, i) => g.addColorStop(1 - i / (sky.length - 1), ink)); c.fillStyle = g; c.fillRect(0, 0, w, h);
    this.round(c, eye, mood);
    this.ground(c, eye); this.boards(c, eye);
  }

  /** A picture on a wall from (ax, ay) to (bx, by), z0 to z1 high, taken from pic at sx sy sw sh. Cut into pieces so narrow that each may be laid on straight. */
  wall(c, eye, ax, ay, bx, by, z0, z1, pic, sx, sy, sw, sh) {
    const a = (ax - eye.x) * eye.Fx + (ay - eye.y) * eye.Fy, b = (bx - eye.x) * eye.Fx + (by - eye.y) * eye.Fy; if (a < 0.6 && b < 0.6) return; const tall = sh > 100;
    const A = Math.max(0.6, a), B = Math.max(0.6, b), n = Math.max(1, Math.min(40, Math.ceil(Math.abs(Math.log(A / B)) * (pic === this.back ? 34 : tall ? 20 : 26))));
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, x0 = ax + (bx - ax) * t0, y0 = ay + (by - ay) * t0, x1 = ax + (bx - ax) * t1, y1 = ay + (by - ay) * t1;
      eye.see(x0, y0, z1); if (eye.D < 0.4) continue; const px = eye.X, py = eye.Y; eye.see(x1, y1, z1); if (eye.D < 0.4) continue; const qx = eye.X, qy = eye.Y;
      if (Math.max(px, qx) < -4 || Math.min(px, qx) > eye.w + 4) continue;
      eye.see(x0, y0, z0); const rx = eye.X, ry = eye.Y; eye.see(x1, y1, z0); const ux = eye.X, uy = eye.Y; if (Math.max(ry, uy) < 0 || Math.min(py, qy) > eye.h) continue;
      // (a tall wall is right along its top, where the sky shows every step; what is low is right in its middle. Each goes a hair over the next one)
      if (tall) { const l = Math.hypot(qx - px, qy - py) || 1, o = 0.7 / l, ex = qx - px, ey = qy - py, vx = (rx - px + ux - qx) / 2, vy = (ry - py + uy - qy) / 2; c.setTransform(ex * (1 + 2 * o), ey * (1 + 2 * o), vx, vy, px - ex * o, py - ey * o); c.drawImage(pic, sx + sw * t0, sy, sw / n, sh, 0, 0, 1, 1); continue; }
      const l = Math.hypot(qx - px, qy - py) || 1, o = 0.7 / l, ex = (qx - px + ux - rx) / 2, ey = (qy - py + uy - ry) / 2, vx = (rx - px + ux - qx) / 2, vy = (ry - py + uy - qy) / 2, mx = (px + qx + rx + ux) / 4, my = (py + qy + ry + uy) / 4;
      c.setTransform(ex * (1 + 2 * o), ey * (1 + 2 * o), vx, vy, mx - (ex * (1 + 2 * o) + vx) / 2, my - (ey * (1 + 2 * o) + vy) / 2); c.drawImage(pic, sx + sw * t0, sy, sw / n, sh, 0, 0, 1, 1);
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
  /** The same as one ink. */
  band(c, eye, ax, ay, bx, by, z0, z1, ink) { const p = q12; p[0] = ax; p[1] = ay; p[2] = z0; p[3] = bx; p[4] = by; p[5] = z0; p[6] = bx; p[7] = by; p[8] = z1; p[9] = ax; p[10] = ay; p[11] = z1; c.fillStyle = ink; c.beginPath(); if (eye.shape(c, p, 4)) c.fill(); p[2] = p[5] = p[8] = p[11] = 0; }

  /** The four sides: from far to near what stands there. */
  round(c, eye, mood) {
    const S = this.S, of = this.of, e = S.end, s = S.side, sides = [[W + e, -s - 0.5, W + e, H + s + 0.5, 2, 0], [-e, H + s + 0.5, -e, -s - 0.5, 0, 1], [-e - 0.5, -s, W + e + 0.5, -s, 1, 2], [W + e + 0.5, H + s, -e - 0.5, H + s, 1, 3]];
    if (!this.ready) { for (const [ax, ay, bx, by] of sides) this.band(c, eye, ax, ay, bx, by, 0, 6, '#101714'); return; }
    if (this.back) { const [, off, high] = of.back, o = off, l = [[W + o, -o, W + o, H + o], [-o, H + o, -o, -o], [-o, -o, W + o, -o], [W + o, H + o, -o, H + o]]; l.forEach(([ax, ay, bx, by]) => { const len = Math.hypot(bx - ax, by - ay), m = Math.max(1, Math.round(len / 60)); for (let i = 0; i < m; i++) this.wall(c, eye, lerp(ax, bx, i / m), lerp(ay, by, i / m), lerp(ax, bx, (i + 1) / m), lerp(ay, by, (i + 1) / m), 0, high + 1, this.back, 0, 0, this.back.width, this.back.height); }); }
    if (of.masts) for (const [x, y] of [[-14, -13], [W + 14, -13], [-14, H + 13], [W + 14, H + 13], [W / 2, -17], [W / 2, H + 17]]) this.mast(c, eye, x, y);
    const k = this.k, tw = BLOCK * k, th = this.th * k, top = S.low + this.th - 0.55;
    for (const [ax, ay, bx, by, whose, n] of sides) {
      const len = Math.hypot(bx - ax, by - ay), m = Math.round(len / BLOCK), dx = (bx - ax) / m, dy = (by - ay) / m, ix = n === 0 ? -1 : n === 1 ? 1 : 0, iy = n === 2 ? 1 : n === 3 ? -1 : 0;
      if (S.roof) { const D = S.rows * RAKE + 1; this.band(c, eye, ax - ix * D, ay - iy * D, bx - ix * D, by - iy * D, 0, S.roof, '#0a0f0e'); }
      for (let i = 0; i < m; i++) {
        const seed = ((i * 7 + n * 3) % 11) / 11, look = whose === 1 ? (i < m / 3 ? (n === 2 ? 0 : 2) : i > (2 * m) / 3 ? (n === 2 ? 2 : 0) : 1) : whose, beat = Math.floor((mood.t || 0) * 0.55 + seed * 5) % 2; let st = beat ? 1 : 0, bob = 0;
        if (mood.joy >= 0 && mood.since > seed * 0.35) { const mine = look === 1 || (look === 0) === (mood.joy === 0); st = mine ? 3 + mood.joy : 5; if (mine) bob = 0.2 * Math.abs(Math.sin((mood.t + seed) * 8.5)); } else if (mood.up > 0.25 + seed * 0.5) st = 2;
        if (mood.calm) bob = 0;
        // (2026-12-26, the owner's "관중 옆에서 보면 벽인 문제": the rows stand one behind and above the other, RAKE m each. The picture of a block is laid on in bands of a few rows, the upper ones
        //  further back, from the back to the front; far off fewer bands do)
        const cx = ax + dx * (i + 0.5) - eye.x, cy = ay + dy * (i + 0.5) - eye.y, most = S.rows >= 16 ? 5 : S.rows >= 8 ? 3 : S.rows >= 4 ? 2 : 1, bands = cx * cx + cy * cy > 46 * 46 ? Math.ceil(most / 2) : most, y0 = this.th - 0.55;
        for (let q = bands - 1; q >= 0; q--) {
          const r0 = Math.round((S.rows * q) / bands), r1 = Math.round((S.rows * (q + 1)) / bands), yt = q === bands - 1 ? 0 : Math.max(0, y0 - (r1 - 1) * S.step - 1), yb = q ? Math.min(this.th, y0 - r0 * S.step + 0.5) : this.th, d = r0 * RAKE;
          this.wall(c, eye, ax + dx * i - ix * d, ay + dy * i - iy * d, ax + dx * (i + 1) - ix * d, ay + dy * (i + 1) - iy * d, top + bob - yb, top + bob - yt, this.tiles, look * tw, st * th + yt * k, tw, (yb - yt) * k);
        }
      }
      // (the two ends of the stand, from its foot at the front up to its back: what was the edge of a wall)
      if (of.people !== 'few') { const D = S.rows * RAKE + 0.6, p = q12; for (const [ex, ey] of [[ax, ay], [bx, by]]) { p[0] = ex + ix * 0.5; p[1] = ey + iy * 0.5; p[2] = 0; p[3] = ex + ix * 0.5; p[4] = ey + iy * 0.5; p[5] = S.low; p[6] = ex - ix * D; p[7] = ey - iy * D; p[8] = top; p[9] = ex - ix * D; p[10] = ey - iy * D; p[11] = 0; c.fillStyle = '#0d1312'; c.beginPath(); if (eye.shape(c, p, 4)) c.fill(); } p[2] = p[5] = p[8] = p[11] = 0; }
      if (S.roof) {
        // the roof comes forward over the last rows, the lamps along its edge
        const f = 3.4, r0 = S.roof - 2.3, r1 = S.roof, qx0 = ax + ix * f, qy0 = ay + iy * f, qx1 = bx + ix * f, qy1 = by + iy * f, p = q12;
        p[0] = qx0; p[1] = qy0; p[2] = r0; p[3] = qx1; p[4] = qy1; p[5] = r0; { const D = S.rows * RAKE + 1; p[6] = bx - ix * D; p[7] = by - iy * D; p[8] = r1; p[9] = ax - ix * D; p[10] = ay - iy * D; p[11] = r1; } c.fillStyle = '#131a19'; c.beginPath(); if (eye.shape(c, p, 4)) c.fill(); p[2] = p[5] = p[8] = p[11] = 0;
        this.band(c, eye, qx0, qy0, qx1, qy1, r0, r1, '#1e2624'); this.band(c, eye, qx0, qy0, qx1, qy1, r1 - 0.12, r1 + 0.1, mix(PAPER, INK, 0.3));
        const lamps = Math.round(len / 3.6); c.fillStyle = PAPER; c.beginPath(); for (let i = 0; i < lamps; i++) { const t = (i + 0.5) / lamps, x = lerp(qx0, qx1, t), y = lerp(qy0, qy1, t); eye.see(x, y, r0 + 0.42); if (eye.D < 1) continue; const q = eye.per(eye.D), a = 0.95 * q, b = 0.3 * q; c.rect(eye.X - a / 2, eye.Y - b / 2, a, b); } c.fill();
        c.globalCompositeOperation = 'lighter'; for (let i = 0; i < lamps; i += 2) { const t = (i + 1) / lamps, x = lerp(qx0, qx1, t), y = lerp(qy0, qy1, t); eye.see(x, y, r0 + 0.42); if (eye.D < 1) continue; const q = eye.per(eye.D) * 5.4; if (eye.X < -q || eye.X > eye.w + q) continue; c.globalAlpha = 0.42; c.drawImage(this.glow, eye.X - q / 2, eye.Y - q / 2, q, q); } c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
      }
      // the wall before the first row
      if (of.people !== 'few') { this.band(c, eye, ax + ix * 0.5, ay + iy * 0.5, bx + ix * 0.5, by + iy * 0.5, 0, S.low - 0.12, COAL); this.band(c, eye, ax + ix * 0.5, ay + iy * 0.5, bx + ix * 0.5, by + iy * 0.5, S.low - 0.2, S.low - 0.1, RULE); }
      if (this.wire) { const o = -2.6; for (let i = 0; i < m; i++) this.wall(c, eye, ax + dx * i + ix * o, ay + dy * i + iy * o, ax + dx * (i + 1) + ix * o, ay + dy * (i + 1) + iy * o, 0, of.fence, this.wire, 0, 0, 256, 128); }
    }
  }
  mast(c, eye, x, y) {
    if (!eye.see(x, y, 17) || eye.D < 2) return; const X = eye.X, Y = eye.Y, q = eye.per(eye.D); eye.see(x, y, 0); c.strokeStyle = '#2e3836'; c.lineWidth = 0.36 * q; c.lineCap = 'butt'; c.beginPath(); c.moveTo(eye.X, eye.Y); c.lineTo(X, Y); c.stroke();
    if (this.v.light === 'day') return; c.fillStyle = COAL2; c.fillRect(X - 2 * q, Y - 1.5 * q, 4 * q, 2.4 * q); c.fillStyle = PAPER; for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) c.fillRect(X + (-1.8 + i * 0.95) * q, Y + (-1.3 + j * 1.05) * q, 0.75 * q, 0.8 * q);
    c.globalCompositeOperation = 'lighter'; c.drawImage(this.glow, X - 9 * q, Y - 9.3 * q, 18 * q, 18 * q); c.globalCompositeOperation = 'source-over';
  }

  ground(c, eye) {
    const v = this.v, fill = (ink) => { c.fillStyle = ink; c.fill(); }, FAR = 90;
    c.beginPath(); eye.shape(c, quad(-FAR, -FAR, W + FAR, H + FAR), 4); fill(v.shade);
    c.beginPath(); eye.shape(c, quad(0, 0, W, H), 4); fill(v.a);
    c.beginPath(); for (let i = 0; i * STRIPE < W - 0.1; i += 2) eye.shape(c, quad(i * STRIPE, 0, Math.min(W, (i + 1) * STRIPE), H), 4); fill(v.b);
    if (v.two) { c.beginPath(); for (const a of AREAS) eye.shape(c, a, 4); fill(v.two); }
    if (v.ground === 'grass') this.blades(c, eye);
    c.beginPath(); for (const b of BARS) eye.shape(c, b); fill(v.line);
  }
  /** The blades just before him: they go by under him as he runs. Paler and paler with the distance. */
  blades(c, eye) {
    const { cell, n, far, high } = TUFT, v = this.v, light = [mix(v.a, '#d8ff9a', 0.2), mix(v.b, INK, 0.2)], ca = Math.cos(eye.a), sa = Math.sin(eye.a), tan = (eye.w / 2 / eye.f) * 1.15, i0 = Math.floor((eye.x - far) / cell), i1 = Math.floor((eye.x + far) / cell), k0 = Math.floor((eye.y - far) / cell), k1 = Math.floor((eye.y + far) / cell), px = eye.f / 655;
    for (let ring2 = 0; ring2 < 3; ring2++) for (let ink = 0; ink < 2; ink++) {
      const d0 = [0, 2.6, 5.2][ring2], d1 = [2.6, 5.2, far][ring2]; c.strokeStyle = light[ink]; c.globalAlpha = [0.75, 0.5, 0.28][ring2]; c.lineWidth = Math.max(0.8, [1.7, 1.2, 0.9][ring2] * px); c.lineCap = 'round'; c.beginPath(); let any = false;
      for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
        const x = i * cell - eye.x, y = k * cell - eye.y, f = x * ca + y * sa; if (f < d0 - 0.3 || f >= d1 || Math.abs(y * ca - x * sa) > f * tan + 0.6) continue;
        for (let q = 0; q < n; q++) { const s = (((i * 73 + k * 151 + q * 37) & 1023) + 1024) & 1023; if ((s & 1) !== ink) continue; const gx = (i + R3[3 * s]) * cell, gy = (k + R3[3 * s + 1]) * cell, t = R3[3 * s + 2]; if (gx < 0 || gy < 0 || gx > W || gy > H) continue; if (!eye.see(gx, gy, 0)) continue; const ax = eye.X, ay = eye.Y; eye.see(gx + (t - 0.5) * 0.03, gy + (t * 7 % 1 - 0.5) * 0.03, high * (0.6 + 0.8 * t)); c.moveTo(ax, ay); c.lineTo(eye.X, eye.Y); any = true; }
      }
      if (any) c.stroke();
    }
    c.globalAlpha = 1;
  }

  boards(c, eye) {
    const B = BOARD, h = 92 * B.high + 2, w = this.board && this.board.width, run = (ax, ay, bx, by, first) => {
      this.band(c, eye, ax, ay, bx, by, 0, B.high, '#1c1f1d'); if (!this.ready) return; const len = Math.hypot(bx - ax, by - ay), m = Math.max(1, Math.round(len / B.long));
      for (let i = 0; i < m; i++) this.wall(c, eye, lerp(ax, bx, i / m), lerp(ay, by, i / m), lerp(ax, bx, (i + 1) / m), lerp(ay, by, (i + 1) / m), 0, B.high, this.board, 0, ((first + i) % 6) * h, w, 92 * B.high);
    };
    const y0 = MID - B.half, y1 = MID + B.half, x1 = W + B.off, x2 = W + B.deep;
    run(-B.off, -B.off, x1, -B.off, 0); run(x1, H + B.off, -B.off, H + B.off, 2);
    run(x1, -B.off, x1, y0, 1); this.band(c, eye, x1, y0, x2, y0, 0, B.high, COAL2); run(x2, y0, x2, y1, 3); this.band(c, eye, x2, y1, x1, y1, 0, B.high, COAL2); run(x1, y1, x1, H + B.off, 0);
    run(-B.off, H + B.off, -B.off, y1, 1); this.band(c, eye, -B.off, y1, -B.deep, y1, 0, B.high, COAL2); run(-B.deep, y1, -B.deep, y0, 3); this.band(c, eye, -B.deep, y0, -B.off, y0, 0, B.high, COAL2); run(-B.off, y0, -B.off, -B.off, 0);
  }

  /**
   * A goal. part 'net' = the net and the back of the frame, 'frame' = the posts and the bar. t = s of the piece, ball = where the ball is ([x, y, z] m of the place).
   */
  goal(c, eye, side, part, t, ball) {
    const G = GOAL, x0 = side ? W : 0, out = side ? 1 : -1, y0 = PITCH.y0 - G.post, y1 = PITCH.y1 + G.post, top = PITCH.bar + G.post, hit = this.net[side], net = hit ? { ...hit, t: t - hit.t0 } : null, f = this.frame[side], tr = f ? ring({ ...f, t: t - f.t0 }) * 0.12 : 0;
    if (part === 'frame') { this.poles(c, eye, x0, y0, y1, top, tr, f ? f.which : -1); return; }
    const deep = PITCH.net + 0.25, roof = 0.95, back = PITCH.bar - 0.06, my = (y0 + y1) / 2, bx = (ball[0] - x0) * out, inside = bx > 0.05 && bx < deep + 1 && ball[1] > y0 - 0.5 && ball[1] < y1 + 0.5 && ball[2] < top + 0.3;
    // a knot of the net: how deep, along the mouth, how high; pushed out by the ball
    const at = (d, y, z) => {
      let dx = 0, dy = 0, dz = 0; const on = net ? net.on || 'back' : '';
      if (net && net.t >= 0) { const ny = net.y / U, nz = net.z, r = on === 'side' ? Math.hypot(d - (net.deep || 1.4) / U, z - nz) * 1.6 + Math.abs(y - (ny < my ? y0 : y1)) * 2 : Math.hypot(y - ny, z - nz) * 1.7 + (on === 'back' ? Math.max(0, roof - d) * 1.2 : 0), p = netPush(net, r) * 0.5; if (on === 'side') dy = (ny < my ? -1 : 1) * p; else if (on === 'roof') dz = p * 0.8; else dx = p * Math.min(1, d / roof); }
      if (inside) { const rest = z > back ? roof : deep + (roof - deep) * (z / back), over = bx + 0.16 - rest; if (over > 0 && d > 0.3) dx = Math.max(dx, over * Math.exp(-(((y - ball[1]) / 0.6) ** 2) - ((z - ball[2]) / 0.6) ** 2)); }
      return eye.see(x0 + out * (d + dx), y + dy, Math.max(0, z + dz));
    };
    const NU = 44, line = (many, fn) => { let on = false; for (let i = 0; i <= many; i++) { if (fn(i)) { if (on) c.lineTo(eye.X, eye.Y); else c.moveTo(eye.X, eye.Y); on = true; } else on = false; } };
    const bk = (y, v) => at(deep + (roof - deep) * v, y, back * v), rf = (y, v) => at(roof * v, y, top + (back - top) * v - 0.07 * Math.sin(Math.PI * v) * (0.5 + 0.5 * Math.cos(y * 2.2)));
    // (far from him the meshes melt together: fewer cords, or it is a grey sheet)
    eye.see(x0, my, 1); const near = eye.D, step = near > 26 ? 3 : near > 15 ? 2 : 1; c.strokeStyle = '#f2f6f4'; c.lineWidth = clamp(eye.per(near) * 0.011, 0.55, 2.2); c.lineCap = 'butt'; c.lineJoin = 'round'; c.globalAlpha = near > 26 ? 0.34 : 0.5; c.beginPath();
    const push = net && net.t < 3 || inside ? 10 : 3;
    for (let j = 0; j <= NU; j += step) { const y = lerp(y0, y1, j / NU); line(push, (i) => bk(y, i / push)); line(3, (i) => rf(y, i / 3)); }
    for (let r = 0; r <= 11; r += step) line(push > 3 ? NU / 2 : 6, (i) => bk(lerp(y0, y1, i / (push > 3 ? NU / 2 : 6)), r / 11)); for (let r = 1; r <= 4; r += step) line(10, (i) => rf(lerp(y0, y1, i / 10), r / 4));
    for (const y of [y0, y1]) { for (let i = 1; i <= 6; i += step) { const v = i / 7; line(4, (q) => at((deep + (roof - deep) * (q / 4)) * v, y, (top + (back - top) * v) * (q / 4))); } for (let q = 1; q <= 10; q += step) line(4, (i) => at((deep + (roof - deep) * (q / 11)) * (i / 4), y, (top + (back - top) * (i / 4)) * (q / 11))); }
    c.stroke(); c.globalAlpha = 1;
    // what holds it: thin bars behind
    c.strokeStyle = '#cfd6d2'; c.lineWidth = clamp(eye.per(near) * 0.035, 1, 7); c.beginPath(); for (const y of [y0, y1]) { line(1, (i) => (i ? eye.see(x0 + out * roof, y, back) : eye.see(x0 + out * deep, y, 0))); line(1, (i) => (i ? eye.see(x0 + out * roof, y, back) : eye.see(x0, y, top))); line(1, (i) => eye.see(x0 + out * deep * i, y, 0.02)); } line(1, (i) => eye.see(x0 + out * deep, i ? y1 : y0, 0.02)); c.stroke();
  }
  /** The two posts and the bar: round, lit from the upper right. */
  poles(c, eye, x, y0, y1, top, tr, which) {
    const r = GOAL.post, pole = (ax, ay, az, bx, by, bz) => {
      const a = eye.see(ax, ay, az), X0 = eye.X, Y0 = eye.Y, D0 = eye.D; const b = eye.see(bx, by, bz); if (!a && !b) return; let X1 = eye.X, Y1 = eye.Y, D1 = eye.D, x0 = X0, yy = Y0, d0 = D0;
      if (!a || !b) { const t = clamp((NEAR * 1.5 - D0) / (D1 - D0), 0, 1); eye.see(lerp(ax, bx, t), lerp(ay, by, t), lerp(az, bz, t)); if (!a) { x0 = eye.X; yy = eye.Y; d0 = eye.D; } else { X1 = eye.X; Y1 = eye.Y; D1 = eye.D; } }
      const w0 = eye.per(d0) * r, w1 = eye.per(D1) * r, l = Math.hypot(X1 - x0, Y1 - yy) || 1, nx = -(Y1 - yy) / l, ny = (X1 - x0) / l;
      for (const [ink, s0, s1] of [['#aeb8b4', -1, 1], ['#fdfdfa', -0.62, 1], ['#dfe6e2', -0.62, -0.25]]) { const s = nx * 0.6 - ny * 0.8 >= 0 ? 1 : -1, p = s0 * s, q = s1 * s; c.fillStyle = ink; c.beginPath(); c.moveTo(x0 + nx * w0 * p, yy + ny * w0 * p); c.lineTo(X1 + nx * w1 * p, Y1 + ny * w1 * p); c.lineTo(X1 + nx * w1 * q, Y1 + ny * w1 * q); c.lineTo(x0 + nx * w0 * q, yy + ny * w0 * q); c.fill(); }
    };
    const a = which === 0 ? tr : 0, b = which === 1 ? tr : 0; pole(x, y0, 0, x + a, y0, top + r); pole(x, y1, 0, x + b, y1, top + r); pole(x + a, y0 - r, top, x + b, y1 + r, top + (which === 2 ? tr * 0.5 : 0));
  }
}
export const GOAL = { post: 0.062 };
