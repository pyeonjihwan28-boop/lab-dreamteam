// view/fx.js - what a match throws about and what it leaves behind: bits of turf, dust, the brush stroke behind a shot, the marks
// bodies leave on the ground, a board that gives way, the light after a goal, paper in the air when a cup is won. Few and short,
// from pools of a fixed size. With reduced motion only what stands still is left: the stroke, the marks and the light.

import { FIELD } from '../live-sim.js';
import { GOLD, INK, PAPER, SLASH } from '../palette.js';
import { raised } from './camera.js';
import { mix, shape } from './pen.js';
import { EDGE } from './stands.js';

const W = FIELD.w, G = 9.81, PI2 = 6.2832;
/** The same chance 0..1 for the same two numbers: nothing that is drawn flickers from picture to picture. */
const luck = (i, j = 0) => { const s = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453; return s - Math.floor(s); };
const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/**
 * What a ground gives when a boot or a body hits it: bits = inks of what flies out (none: nothing comes loose), dust = the ink of
 * its cloud and in how many poses it goes, scar = [the ink of a mark, how strong, the ink of the scratches in it].
 */
const STUFF = {
  flat: (v) => ({ bits: [mix(v.a, '#a8cf6a', 0.55), mix(v.a, PAPER, 0.25), v.shade], dust: mix(v.a, PAPER, 0.3), poses: 2, scar: [v.shade, 0.34, mix(v.a, v.shade, 0.5)] }),
  grass: (v) => ({ bits: [mix(v.a, '#a8cf6a', 0.55), '#6d5631', v.shade], dust: mix(v.a, '#e6dcb4', 0.4), poses: 2, scar: [mix(v.shade, '#3b2f17', 0.55), 0.62, mix(v.a, '#a99f62', 0.5)] }),
  dirt: (v) => ({ bits: [mix(v.a, '#e0c391', 0.5), mix(v.a, '#c9a878', 0.3), v.shade], dust: mix(v.a, '#ecd5aa', 0.58), poses: 5, scar: [v.shade, 0.5, mix(v.a, '#d2b283', 0.5)] }),
  turf: (v) => ({ bits: ['#0b100d', '#0b100d', mix(v.a, '#8fd49a', 0.4)], dust: mix(v.a, PAPER, 0.3), poses: 2, scar: [mix(v.a, PAPER, 0.2), 0.34, '#0b100d'] }),
  paint: (v) => ({ bits: [], dust: mix(v.a, PAPER, 0.34), poses: 2, scar: [v.shade, 0.3, INK] }),
  court: (v) => ({ bits: [], dust: '', poses: 0, scar: [INK, 0.26, INK] }),
  floor: (v) => ({ bits: [], dust: '', poses: 0, scar: [mix(v.a, PAPER, 0.2), 0.2, INK] }),
};
const SHOTS = new Set(['shot', 'finesse', 'power', 'chip', 'volley', 'header']), KICKED = new Set(['long', 'lob', 'punt', ...SHOTS]);
/** What ends the flight of a shot. */
const ENDS = new Set(['post', 'bar', 'parry', 'catch', 'board', 'touch', 'steal', 'clash', 'net', 'pkin', 'pkno', 'pass', 'through', 'long', 'lob', 'throw', 'punt', 'whistle']);

/**
 * The brush stroke a shot draws behind itself, from the boot to the ball: thin where the boot was, thick at the ball, with the
 * dry hairs of the design system's stroke (match.js kick). It lies where the ball is drawn, so it climbs with a high ball.
 */
const HAIRS = [[0.1, 0.8, 1.05, 0.62, 0], [0.3, 0.95, -1.1, 0.55, 0], [0.42, 0.88, 2.2, 0.34, 0], [0.2, 0.66, -2, 0.26, 0], [0.6, 0.98, 1.7, 0.26, 0], [0.02, 1, 0, 0.8, 1], [0.3, 0.92, 1.5, 0.24, 1], [0.46, 0.95, -1.5, 0.2, 1], [0.05, 0.6, -0.95, 0.14, 1]];   // from, to, aside, wide, layer
class Stroke {
  constructor() { this.x = new Float32Array(72); this.y = new Float32Array(72); this.l = new Float32Array(72); this.n = 0; this.live = false; this.gone = Infinity; }
  begin(x, y, w, ink, seed) { this.n = 0; this.live = true; this.gone = Infinity; this.hold = false; this.w = w; this.ink = ink; this.seed = seed; this.add(x, y, true); }
  add(x, y, force) {
    const n = this.n, d = n ? Math.hypot(x - this.x[n - 1], y - this.y[n - 1]) : 0;
    if (n && !force && d < 0.9) return;
    if (n === this.x.length) { for (let i = 1; i < n / 2; i++) { this.x[i] = this.x[2 * i]; this.y[i] = this.y[2 * i]; this.l[i] = this.l[2 * i]; } this.n = n / 2; }
    const i = this.n++; this.x[i] = x; this.y[i] = y; this.l[i] = i ? this.l[i - 1] + Math.hypot(x - this.x[i - 1], y - this.y[i - 1]) : 0;
  }
  /** The shot is over: the stroke stays for `ms`, then it dries from the boot to the ball. */
  end(now, ms) { if (!this.live) return; this.live = false; this.gone = now + ms; }
  draw(ctx, now, calm) {
    const all = this.n > 1 ? this.l[this.n - 1] - (this.live ? 1.5 : 0.6) : 0, dry = this.hold ? 0 : Math.max(0, (now - this.gone) / 260);
    if (all < 2.4) return;
    if (dry >= 1 || (calm && dry > 0)) { this.n = 0; return; }
    const N = 12, p = [0, 0, 0, 0];
    const at = (s) => { let i = 1; while (i < this.n - 1 && this.l[i] < s) i++; const q = (s - this.l[i - 1]) / (this.l[i] - this.l[i - 1] || 1), dx = this.x[i] - this.x[i - 1], dy = this.y[i] - this.y[i - 1], d = Math.hypot(dx, dy) || 1; p[0] = this.x[i - 1] + dx * q; p[1] = this.y[i - 1] + dy * q; p[2] = -dy / d; p[3] = dx / d; };
    for (const layer of [0, 1]) {
      ctx.fillStyle = layer ? this.ink : INK; ctx.beginPath();
      HAIRS.forEach(([a, b, off, wide, on], h) => {
        if (on !== layer) return;
        const s0 = Math.max(a, dry * dry) * all, s1 = b * all;
        if (s1 - s0 < 0.8) return;
        for (const side of [1, -1]) for (let j = 0; j <= N; j++) {
          const i = side > 0 ? j : N - j, t = i / N, s = s0 + (s1 - s0) * t, f = Math.pow(t, 1.35) * (1 - Math.pow(t, 9)), rough = 0.76 + luck(h * 7 + side + this.seed, Math.floor(s * 0.8)) * 0.46;
          at(s);
          const o = this.w * f * (off + side * wide * rough), x = p[0] + p[2] * o, y = p[1] + p[3] * o;
          if (side > 0 && !j) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
      });
      // drops that flew off the brush
      if (layer) for (let i = 0; i < 16; i++) { const s = 4 + i * 2.6 + luck(i, this.seed) * 2; if (s > all * 0.95 || s < dry * all) continue; at(s); const o = (luck(i, 5 + this.seed) - 0.5) * this.w * 5.2, q = this.w * (0.07 + luck(i, 9) * 0.13), x = p[0] + p[2] * o, y = p[1] + p[3] * o; ctx.moveTo(x, y - q); ctx.lineTo(x + q, y); ctx.lineTo(x, y + q); ctx.lineTo(x - q, y); ctx.closePath(); }
      ctx.fill();
    }
  }
}

/** The mark of a body that slid from (x0, y0) to (x1, y1): m = { x0, y0, x1, y1, wide, seed }. */
function scar(g, m, [ink, strong, fine]) {
  const L = Math.hypot(m.x1 - m.x0, m.y1 - m.y0), ux = (m.x1 - m.x0) / L, uy = (m.y1 - m.y0) / L, n = Math.max(3, Math.round(L / 0.55)), a = [], b = [];
  const at = (s, o) => { const c = Math.sin((s / L) * 3) * (luck(m.seed) - 0.5) * 0.7; return [m.x0 + ux * s - uy * (o + c), m.y0 + uy * s + ux * (o + c) * 0.72]; };   // it lies on the ground, seen from above and in front
  for (let i = 0; i <= n; i++) { const t = i / n, w = m.wide * Math.sin(Math.PI * (0.03 + t * 0.9)) ** 0.7; a.push(at(t * L, w * (0.55 + luck(i, m.seed) * 0.75))); b.push(at(t * L, -w * (0.55 + luck(i + 40, m.seed) * 0.75))); }
  g.globalAlpha = strong; shape(g, a.concat(b.reverse()), ink);
  // heels and studs draw lines in it that break off and begin again
  g.globalAlpha = strong * 0.85; g.strokeStyle = fine; g.lineWidth = 0.12; g.lineCap = 'butt'; g.beginPath();
  for (let i = 0; i < 4; i++) for (let q = luck(i, m.seed + 1) * 0.35, o = (i - 1.5) * m.wide * 0.4; q < 0.94;) { const e = Math.min(1, q + 0.12 + luck(i + q * 50, m.seed + 2) * 0.4), p = at(q * L, o * Math.sin(Math.PI * (0.1 + q * 0.8))), z = at(e * L, o * Math.sin(Math.PI * (0.1 + e * 0.8))); g.moveTo(p[0], p[1]); g.lineTo(z[0], z[1]); q = e + 0.05 + luck(i, m.seed + q) * 0.2; }
  g.stroke();
  g.globalAlpha = Math.min(1, strong * 1.4); g.fillStyle = ink;
  for (let i = 0; i < 9; i++) { const p = at(L + (luck(i, m.seed + 5) - 0.3) * 0.9, (luck(i, m.seed + 6) - 0.5) * m.wide * 2.6), q = 0.1 + luck(i, m.seed + 7) * 0.16; g.fillRect(p[0], p[1], q, q); }
  g.globalAlpha = 1;
}

/** A row of n things made once and used again and again. */
const pool = (n, make) => { const l = Array.from({ length: n }, make); let i = 0; return { l, next: () => l[(i = (i + 1) % n)] }; };
const MARKS = 40, SCUFFS = 90;       // so many marks are kept for a new size of the picture

/** Where a boot was set hard to turn or to stop: a few short scratches the way he slid, m = { x, y, a (that way), l (m), seed }. */
function scuff(g, m, [ink, strong, fine]) {
  const c = Math.cos(m.a), s = Math.sin(m.a) * 0.8;
  for (const [tone, a, from, to] of [[ink, strong * 0.9, 0, 3], [fine, strong * 0.6, 3, 5]]) {
    g.strokeStyle = tone; g.globalAlpha = a; g.lineWidth = tone === ink ? 0.2 : 0.11; g.lineCap = 'round'; g.beginPath();
    for (let i = from; i < to; i++) { const o = (luck(i, m.seed) - 0.5) * 0.8, b = luck(i, m.seed + 1) * 0.4, l = m.l * (0.5 + luck(i, m.seed + 2) * 0.6); g.moveTo(m.x - s * o + c * b, m.y + c * o * 0.8 + s * b); g.lineTo(m.x - s * o + c * (b + l), m.y + c * o * 0.8 + s * (b + l)); }
    g.stroke();
  }
  g.globalAlpha = 1;
}

/** v = the venue, inks = the teams' colours, me = the side that watches (-1: nobody's), cup = a won match ends in paper, low = less of it. */
export class Fx {
  constructor({ v, inks, me = -1, cup = false, low = false }) {
    Object.assign(this, { v, inks, me, cup, low, out: STUFF[v.flat && (v.ground === 'grass' || v.ground === 'turf') ? 'flat' : v.ground](v), g: null, marks: [], jolt: null, joy: null, party: null, kick: null });
    this.bits = pool(low ? 16 : 44, () => ({ t0: -1e9, end: 0, x: 0, y: 0, vx: 0, vy: 0, vz: 0, s: 0, ink: '', r: 0, w: 0 }));
    this.puffs = pool(low ? 6 : 18, () => ({ t0: -1e9, x: 0, y: 0, s: 0, n: 0 }));
    this.stroke = new Stroke(); this.on = new Map(); this.steps = new Float32Array(28).fill(-99); this.scuffs = []; this.went = new Float32Array(56); this.told = 0;
    this.seed = 1;
  }
  /** The still picture was made anew: what lies on the ground goes on it again. g takes metres. */
  fit(g) { this.g = g; for (const m of this.scuffs) scuff(g, m, this.out.scar); for (const m of this.marks) scar(g, m, this.out.scar); }

  /** n bits fly from (x, y) to both sides of the way (dx, dy), like water off a bow: straight on they would lie under the stroke. */
  spray(x, y, dx, dy, n, power, now, big = 1) {
    const { bits } = this.out, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    if (!bits.length) return;
    for (let i = 0; i < n; i++) {
      const b = this.bits.next(), q = (this.seed += 1), f = (1.8 + luck(q, 1) * 6.5) * (0.6 + power * 0.6), a = (i % 2 ? 1 : -1) * (0.2 + luck(q, 2) * 0.95), c = Math.cos(a) * f, s = Math.sin(a) * f;
      b.t0 = now + luck(q, 8) * 30; b.x = x + (luck(q, 3) - 0.5) * 0.7; b.y = y + (luck(q, 4) - 0.5) * 0.4; b.vx = ux * c - uy * s; b.vy = uy * c + ux * s; b.vz = 2 + luck(q, 5) * 3.4 * (0.6 + power * 0.5);
      b.s = (0.24 + luck(q, 6) ** 2 * 0.5) * big; b.ink = bits[Math.floor(luck(q, 7) * bits.length)]; b.r = luck(q, 9) * PI2; b.w = (luck(q, 10) - 0.5) * 26; b.end = (2 * b.vz) / G + 0.25 + luck(q, 11) * 0.5;
    }
  }
  puff(x, y, s, now, late = 0) { if (!this.out.poses) return; const p = this.puffs.next(); p.t0 = now + late; p.x = x; p.y = y; p.s = s; p.n = (this.seed += 1); }

  /** Something happened, at the moment it is drawn. */
  cue(ev, f, now, calm) {
    const { name, power = 0 } = ev, ball = f && f.ball, st = this.stroke, side = ev.actor >= 0 ? (ev.actor < 7 ? 0 : 1) : 0;
    if (ENDS.has(name) && st.live) st.end(now, name === 'net' || name === 'pkin' ? 700 : 240);
    if (name === 'goal' || name === 'own') { st.hold = st.n > 1 && !(st.gone < now); this.joy = { side: ev.extra ? 1 : 0, actor: ev.actor, own: name === 'own', x: ev.x, y: ev.y, t0: now, off: 0, px: null, py: 0 }; }
    if (name === 'whistle') { st.hold = false; st.n = 0; this.joy = null; }
    if (SHOTS.has(name)) { const p = raised(ev.x, ev.y, ev.z || 0); st.begin(p[0], p[1], 0.62 + 0.4 * power, this.inks[side], (this.seed += 1) % 97); }
    if (name === 'end' && this.cup && f && (f.win >= 0 || f.score[0] !== f.score[1])) this.party = { side: f.win >= 0 ? f.win : f.score[1] > f.score[0] ? 1 : 0, t0: now };
    if (calm) return;
    const dirt = this.v.ground === 'dirt', few = this.low ? 0.5 : 1;
    if (KICKED.has(name) && !(ev.z > 0.5)) {
      if (power > 0.42) this.kick = { x: ev.x, y: ev.y, actor: ev.actor, n: Math.round((4 + 9 * power) * few), power, until: now + 90 };
      this.puff(ev.x, ev.y + 0.2, dirt ? 1.2 + power : 0.7 + power * 0.8, now);
    } else if (dirt && (name === 'pass' || name === 'through')) this.puff(ev.x, ev.y + 0.2, 0.9, now);
    if (name === 'bounce' && power > 0.12) { this.puff(ev.x, ev.y, (dirt ? 0.9 : 0.5) + power * 1.3, now); if (power > 0.3 && ball) this.spray(ev.x, ev.y, ball.vx, ball.vy, Math.round(4 * few), power * 0.6, now); }
    if (name === 'board') this.jolt = { side: ev.extra, x: ev.x, y: ev.y, power: Math.max(0.25, power), t0: now };
  }

  /** The marks of those who slide just now, and dust at the feet of those who run fast over earth. */
  follow(f, now, calm) {
    if (!f || !f.players) return;
    const st = this.stroke, few = this.low ? 0.5 : 1, dusty = this.v.ground === 'dirt', kick = this.kick, dt = Math.min(100, Math.max(0, now - this.told)); this.told = now;
    if (kick) {                                                  // turf flies the way the ball goes: in the picture of the kick it does not go yet
      const b = f.ball, p = f.players[kick.actor], goes = b.vx * b.vx + b.vy * b.vy > 80;
      if (goes || now >= kick.until) { this.kick = null; this.spray(kick.x, kick.y, goes ? b.vx : p ? Math.cos(p.dir) : 0, goes ? b.vy : p ? Math.sin(p.dir) : 0, kick.n, kick.power, now); }
    }
    if (st.live) { const b = f.ball, p = raised(b.x, b.y, b.z); if (b.owner >= 0) st.end(now, 200); else st.add(p[0], p[1]); }
    const j = this.joy, over = f.phase !== 'goal' && (!j || now - j.t0 > 300);          // the match goes on: stroke and light are done
    if (st.hold && over) { st.hold = false; st.gone = now; }
    if (j && over && !j.off) j.off = now;
    f.players.forEach((p, i) => {
      const a = p.act, down = a && ((a.kind === 'slide' && a.t > 0.06) || (a.kind === 'dive' && a.t > 0.34)), m = this.on.get(i);
      if (down) {
        // a man is drawn far over life size: the mark is as long as his body on the ground, and the way he slides on top of that
        const goes = Math.hypot(p.vx, p.vy) > 1, ux = goes ? p.vx : Math.cos(a.dir), uy = goes ? p.vy : Math.sin(a.dir), d = Math.hypot(ux, uy) || 1, dive = a.kind === 'dive';
        if (!m) this.on.set(i, { ux: ux / d, uy: uy / d, x0: p.x - (ux / d) * (dive ? 0.8 : 1.5), y0: p.y - (uy / d) * (dive ? 0.8 : 1.5), x1: 0, y1: 0, ahead: dive ? 1.8 : 2.7, wide: dive ? 0.74 : 0.6, seed: (this.seed += 1) % 991, t0: now });
        const n = this.on.get(i), grown = calm ? 1 : ease((now - n.t0) / 160); n.x1 = p.x + n.ux * n.ahead * grown; n.y1 = p.y + n.uy * n.ahead * grown;
        if (!calm && now - (n.fed || 0) > 70 && (dive ? !n.fed : a.t < 0.5)) { n.fed = now; this.spray(n.x1, n.y1, n.ux, n.uy, Math.round((dive ? 6 : 4) * few), 0.6, now); this.puff(n.x1, n.y1 + 0.2, dusty ? 1.6 : 0.8, now); }
      } else if (m) {
        this.on.delete(i);
        if (!f.story) { this.marks.push(m); if (this.marks.length > MARKS) this.marks.shift(); if (this.g) scar(this.g, m, this.out.scar); }
      }
      if (!down) this.feet(f, p, i, now, dt, dusty, calm);
    });
  }

  /**
   * What the feet of a running man do to the ground. At a sprint a crumb of turf (on earth a puff of dust) now and then flies
   * off behind him; where he sets his foot hard to turn or to stop more of it does, and a scratch stays: so a match wears its pitch.
   */
  feet(f, p, i, now, dt, dusty, calm) {
    const w = this.went, k = 4 * i, part = Math.min(1, dt / 160), v = Math.hypot(p.vx, p.vy), hot = f.phase === 'play' && !f.story;
    const dx = p.vx - w[k], dy = p.vy - w[k + 1], hard = Math.hypot(dx, dy);          // against where he went a sixth of a second ago
    w[k] += dx * part; w[k + 1] += dy * part;
    if (!hot || p.act) return;
    if (hard > 6.2 && dx * w[k] + dy * w[k + 1] < 0 && Math.hypot(w[k], w[k + 1]) > 3.5 && now - w[k + 2] > 520) {
      w[k + 2] = now; const n = this.seed += 1, m = { x: p.x, y: p.y, a: Math.atan2(-dy, -dx), l: 0.7 + luck(n, 3) * 0.7, seed: n % 997 };   // on the way he had
      if (!this.v.flat) { this.scuffs.push(m); if (this.scuffs.length > SCUFFS) this.scuffs.shift(); if (this.g) scuff(this.g, m, this.out.scar); }
      if (!calm) { this.spray(p.x, p.y, -dx, -dy, this.low ? 1 : 3, 0.12, now); if (dusty) this.puff(p.x, p.y, 1.1, now); }
    }
    if (calm || v < 7.5) return;
    const far = Math.hypot(p.x - this.steps[2 * i], p.y - this.steps[2 * i + 1]);
    if (far <= (dusty ? 2.8 : 5.5)) return;
    if (far < 12) { if (dusty) this.puff(p.x - p.vx * 0.05, p.y, 0.85 + luck(i, Math.round(p.x)) * 0.45, now); else if (!this.low && (p.run || v > 9)) this.spray(p.x - p.vx * 0.04, p.y, -p.vx, -p.vy, 2, 0, now, 0.55); }
    this.steps[2 * i] = p.x; this.steps[2 * i + 1] = p.y;
  }

  /** On the ground and at its edge, before the people round it: marks being made, a board that gives way, my lights going down. */
  ground(ctx, cam, f, now, calm, still, origin, k) {
    this.follow(f, now, calm);
    for (const m of this.on.values()) scar(ctx, m, this.out.scar);
    const j = this.jolt, t = j ? (now - j.t0) / 1000 : 1;
    if (j && t < 0.5 && still && !calm) {
      // the pieces of the picture round the hit are drawn again, pushed outwards, the middle one most: the board bends and swings back
      const p = (0.2 + 0.6 * j.power) * Math.exp(-t * 7) * Math.cos(t * 30), up = j.side > 1, out = j.side === 1 || j.side === 3 ? 1 : -1, n = 0.8;
      for (let i = -4; i <= 4; i++) {
        const d = out * p * Math.exp(-((i / 2.2) ** 2)), x = up ? j.x + (i - 0.5) * n : j.side ? W + EDGE.side - 0.1 : -EDGE.side - 1.5, y = up ? (j.side === 2 ? EDGE.far - EDGE.high - 0.1 : EDGE.near - EDGE.high - 0.1) : j.y + (i - 0.5) * n, w = up ? n + 0.1 : 1.6, h = up ? EDGE.high + 0.1 : n + 0.1;
        ctx.drawImage(still, (x - origin.x) * k, (y - origin.y) * k, w * k, h * k, x + (up ? 0 : d), y + (up ? d : 0), w, h);
      }
      if (t < 0.13) {                                            // and three strokes fly off the place
        const cx = up ? j.x : j.side ? W + EDGE.side : -EDGE.side, cy = up ? (j.side === 2 ? EDGE.far : EDGE.near - EDGE.high) : j.y, r0 = 0.7 + t * 9, r1 = r0 + 0.7 + j.power;
        ctx.strokeStyle = PAPER; ctx.lineWidth = 0.22; ctx.lineCap = 'round'; ctx.beginPath();
        for (const q of [-0.75, 0, 0.75]) { const a = (up ? (j.side === 2 ? 1 : -1) * Math.PI / 2 : j.side ? Math.PI : 0) + q; ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); }
        ctx.stroke();
      }
    }
    const g = this.joy;
    if (g && this.v.light !== 'day' && this.me >= 0 && g.side !== this.me) { const a = this.glow(g, now, calm); if (a > 0) { ctx.globalAlpha = 0.4 * a; ctx.fillStyle = INK; ctx.fillRect(cam.x, cam.y, cam.w, cam.h); ctx.globalAlpha = 1; } }
  }
  /** How much of the light after a goal is on, 0..1. */
  glow(g, now, calm) { const on = calm ? 1 : Math.min(1, (now - g.t0) / 220), off = g.off ? 1 - (now - g.off) / (calm ? 1 : 320) : 1; if (off <= 0) this.joy = null; return Math.max(0, Math.min(on, off)); }

  /** Over the ground and the people round it, behind the men: the light on the scorer, dust, bits, the stroke. */
  air(ctx, cam, f, now, calm) {
    const g = this.joy;
    if (g && this.v.light !== 'day' && (this.me < 0 || g.side === this.me)) {
      const p = f && !g.own && f.players[g.actor], a = this.glow(g, now, calm), t = calm ? 1 : ease((now - g.t0) / 650), px = p ? p.x : g.x, py = p ? p.y : g.y, x = g.x + (px - g.x) * t, y = g.y + (py - g.y) * t;
      if (a > 0) {                                                // one plane of light along the ///, and the round it makes on the grass
        const top = cam.y - 4, s = (y - top) * SLASH; ctx.fillStyle = '#fff3cf';
        ctx.globalAlpha = 0.1 * a; ctx.beginPath(); ctx.moveTo(x + s - 2, top); ctx.lineTo(x + s + 2.4, top); ctx.lineTo(x + 6.6, y); ctx.ellipse(x, y, 6.6, 3.5, 0, 0, Math.PI); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 0.13 * a; ctx.beginPath(); ctx.ellipse(x, y, 6.6, 3.5, 0, 0, PI2); ctx.fill(); ctx.globalAlpha = 1;
      }
    }
    if (!calm) { this.dust(ctx, now); this.fly(ctx, now); }
    this.stroke.draw(ctx, now, calm);
  }
  /** Bits in the air. They pass behind the men and the ball: a clod must not hide the ball it was kicked up with. */
  fly(ctx, now) {
    for (const b of this.bits.l) {
      const t = (now - b.t0) / 1000;
      if (t < 0 || t > b.end) continue;
      const land = (2 * b.vz) / G, u = Math.min(t, land), p = raised(b.x + b.vx * u, b.y + b.vy * u, Math.max(0, b.vz * u - 0.5 * G * u * u)), a = b.r + b.w * u, s = b.s * Math.min(1, (b.end - t) * 6), c = Math.cos(a) * s, d = Math.sin(a) * s * 0.7;
      ctx.fillStyle = b.ink; ctx.beginPath(); ctx.moveTo(p[0] + c, p[1] + d); ctx.lineTo(p[0] - d, p[1] + c * 0.6); ctx.lineTo(p[0] - c, p[1] - d); ctx.lineTo(p[0] + d, p[1] - c * 0.6); ctx.fill();
    }
  }
  /** Flat clouds in two (on earth five) poses: they jump open, climb, break up and are gone. */
  dust(ctx, now) {
    const { poses, dust } = this.out;
    for (const p of this.puffs.l) {
      const i = Math.floor((now - p.t0) / 75);
      if (now < p.t0 || i >= poses) continue;
      const u = (i + 1) / poses, n = 5 + (i % 2); ctx.fillStyle = dust; ctx.globalAlpha = poses > 2 ? 0.9 - 0.45 * u : 0.86 - 0.3 * u; ctx.beginPath();
      for (let j = 0; j < n; j++) { const a = (j / n) * PI2 + luck(p.n, j) * 1.4, d = p.s * (0.3 + 1.15 * Math.sqrt(u)) * (0.6 + luck(p.n, j + 9) * 0.6), q = p.s * (0.8 - 0.62 * u * u) * (0.55 + luck(p.n, j + 20) * 0.7), x = p.x + Math.cos(a) * d * 1.3, y = p.y + Math.sin(a) * d * 0.6 - u * p.s * (poses > 2 ? 1.5 : 0.9); ctx.moveTo(x + q, y); ctx.ellipse(x, y, q, q * 0.8, 0, 0, PI2); }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** In front of the men: paper from the roof. */
  front(ctx, cam, f, now, calm) {
    const q = this.party;
    if (!q || calm) return;
    const t = (now - q.t0) / 1000, inks = [this.inks[q.side], GOLD, PAPER, this.inks[q.side], GOLD];
    if (t > 6) { this.party = null; return; }
    for (let i = 0; i < (this.low ? 50 : 110); i++) {
      const wait = luck(i, 1) * 2.2, fall = 13 + luck(i, 2) * 11, y = cam.y - 3 + (t - wait) * fall;
      if (t < wait || y > cam.y + cam.h + 3) continue;
      const x = cam.x + luck(i, 3) * cam.w + Math.sin(t * (1.6 + luck(i, 4)) + i) * 2.2, turn = Math.cos(t * (5 + luck(i, 5) * 5) + i), w = 0.42 + luck(i, 6) * 0.3, h = 0.9 + luck(i, 7) * 0.5, tilt = Math.sin(t * 2 + i) * 0.5;
      ctx.fillStyle = turn > 0 ? inks[i % 5] : mix(inks[i % 5], INK, 0.3); ctx.beginPath(); ctx.moveTo(x - w * turn, y - h + tilt); ctx.lineTo(x + w * turn, y - h - tilt); ctx.lineTo(x + w * turn, y + h - tilt); ctx.lineTo(x - w * turn, y + h + tilt); ctx.fill();
    }
  }
}
