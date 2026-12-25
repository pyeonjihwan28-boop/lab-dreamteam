// view/pov-eye.js - the eyes of one man on the grass (HYPERLAB, the user's "중요순간 중요 선수 1인칭", 2026-12-25): the plan of the match laid out as a real place in metres, what
// of it these eyes see and where on the picture (Eye), and how the head goes that carries them (PovHead). No canvas and no man is known here.
//
// The pitch is half as large again as a real one, its goal wider still, and all heights are real (live-base.js). U metres of the plan are one metre of this place: then a man of 1.8 m
// stands before a goal of 8 by 2.4, and the ball lies half a step before his foot. X = x / U, Y = y / U (to the right hand of who looks along X), Z = up.

import { FIELD } from '../live-sim.js';

/** So many metres of the plan are one metre here. */
export const U = 2.2;
/** The pitch in this place. */
export const PITCH = Object.freeze({ w: FIELD.w / U, h: FIELD.h / U, y0: FIELD.gy0 / U, y1: FIELD.gy1 / U, bar: FIELD.bar, net: FIELD.net / U, mid: FIELD.h / 2 / U });
/** Nothing nearer than this (m) is on the picture. */
export const NEAR = 0.14;
const TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU), clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/** The picture these eyes have: a point of the place -> a point of the canvas (px). After see(): X, Y = where, D = how deep in the picture (m); false = behind the eyes. */
export class Eye {
  constructor() { this.X = this.Y = this.D = 0; this.set(0, 0, 1.7, 0, 0, 0, 700, 1366, 768); }
  /** (x, y, z) = where they are, a = which way they look (rad, as the plan has it), p = up, r = the head laid to its right, f = px for a metre a metre away, w x h = the canvas (px). */
  set(x, y, z, a, p, r, f, w, h) {
    this.x = x; this.y = y; this.z = z; this.a = a; this.p = p; this.r = r; this.f = f; this.w = w; this.h = h; this.cx = w / 2; this.cy = h / 2;
    const ca = Math.cos(a), sa = Math.sin(a), cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(r), sr = Math.sin(r);
    // F forward, R to the right, V up; then the head is laid to its right by r
    this.Fx = ca * cp; this.Fy = sa * cp; this.Fz = sp; const Rx = -sa, Ry = ca, Vx = -ca * sp, Vy = -sa * sp, Vz = cp;
    this.Rx = Rx * cr - Vx * sr; this.Ry = Ry * cr - Vy * sr; this.Rz = -Vz * sr; this.Vx = Vx * cr + Rx * sr; this.Vy = Vy * cr + Ry * sr; this.Vz = Vz * cr;
    return this;
  }
  see(x, y, z) {
    const dx = x - this.x, dy = y - this.y, dz = z - this.z, d = (this.D = dx * this.Fx + dy * this.Fy + dz * this.Fz), k = this.f / (d > NEAR ? d : NEAR);
    this.X = this.cx + k * (dx * this.Rx + dy * this.Ry + dz * this.Rz); this.Y = this.cy - k * (dx * this.Vx + dy * this.Vy + dz * this.Vz);
    return d > NEAR;
  }
  /** Lays a flat shape through the points (x y z, x y z, ...) on the path of c, cut off where it goes behind the eyes; false when nothing of it is seen. n = how many points. */
  shape(c, P, n = P.length / 3) {
    let any = false, lx = 0, ly = 0, lz = 0, ld = 0;
    for (let i = 0; i <= n; i++) {
      const k = (i % n) * 3, x = P[k], y = P[k + 1], z = P[k + 2], d = (x - this.x) * this.Fx + (y - this.y) * this.Fy + (z - this.z) * this.Fz;
      if (i && (d > NEAR) !== (ld > NEAR)) { const t = (NEAR * 1.0001 - ld) / (d - ld); this.see(lx + (x - lx) * t, ly + (y - ly) * t, lz + (z - lz) * t); if (any) c.lineTo(this.X, this.Y); else c.moveTo(this.X, this.Y); any = true; }
      if (i < n && d > NEAR) { this.see(x, y, z); if (any) c.lineTo(this.X, this.Y); else c.moveTo(this.X, this.Y); any = true; }
      lx = x; ly = y; lz = z; ld = d;
    }
    if (any) c.closePath(); return any;
  }
  /** px for a metre at the depth d. */
  per(d) { return this.f / Math.max(NEAR, d); }
}

/** How wide the eyes see: px for a metre a metre away, on a canvas of w x h px. wide 0..1 = he runs as fast as he can. (On an upright phone he would see from his own chest to the sky: there no more than 42 degrees up and down.) */
export const lensOf = (w, h, wide = 0) => Math.max(0.64 * Math.sqrt(w * h), 0.555 * h) * (1 - 0.075 * wide);

/* ------------------------------------------------------------------ the head */

/**
 * How a head goes. tall = the eyes over the grass (m); turn, tip = how briskly it follows what it looks at (1/s), top, most = never faster (rad/s) sideways, up and down; down, up = as far as it goes (rad);
 * bob, side = what a stride moves the eyes (m); roll = laid into a turn at the most (rad); dive = the same for a keeper in the air.
 */
// (bob 0.017, side 0.011 until 2026-12-26: the picture stood as still as one from a rail. The owner: "하이퍼랩 동작이나 이런거 훨씬개선". step = what a stride lays the head over and nods it (rad);
//  kick = how his head goes when he strikes the ball: a nod and a jolt that die away; joy = so much more of all of it when he runs off after his goal)
export const HEAD = Object.freeze({ tall: 1.68, turn: 9, tip: 8.5, top: 4.2, most: 3, down: -0.98, up: 0.8, bob: 0.028, side: 0.019, roll: 0.045, dive: 0.3, lids: 0.17, step: 0.011, nod: 0.007, kick: 0.024, joy: 0.55 });

/** Takes s = [where, how fast] on to `to` in dt seconds: critically damped, w = how stiff (1/s), never faster than `top`. */
export function follow(s, to, w, dt, top = Infinity) {
  const d = s[0] - to, e = Math.exp(-w * dt), t = (s[1] + w * d) * dt; let v = (s[1] - w * t) * e, x = to + (d + t) * e; const by = x - s[0], far = top * dt;
  if (by > far || by < -far) { x = s[0] + Math.sign(by) * far; v = Math.sign(by) * top; }
  s[0] = x; s[1] = v; return x;
}

/**
 * The head of the man whose eyes we have. update(m, dt): m = { x, y (where he stands), dir (the way he faces), v (m/s), ph (his strides), look: { a, p, quick, soft } (where his eyes want to go: gazeOf), z (his eyes over the grass
 * when they are not where a standing man has them, or 0), at (their place, or null), lay (laid over by an act, rad), calm }; dt = s of the match.
 * Then x y z a p r wide = the eyes, lid 0..1 = how far shut.
 */
export class PovHead {
  constructor() { this.pos = [new Float64Array(2), new Float64Array(2), new Float64Array(2)]; this.yaw = new Float64Array(2); this.pit = new Float64Array(2); this.rol = new Float64Array(2); this.wid = new Float64Array(2); this.lid = 0; this.lids = -1; this.fresh = true; this.x = this.y = 0; this.z = HEAD.tall; this.a = this.p = this.r = this.wide = 0; this.blinked = false; }
  /** He is somewhere else at once: a cut. */
  place() { this.fresh = true; this.lids = -1; this.blinked = false; }
  /** His lids go shut and open again: once in a piece. */
  blink() { if (!this.blinked) { this.blinked = true; this.lids = 0; } }
  update(m, dt) {
    const cut = this.fresh; this.fresh = false; if (cut) dt = 0;
    const ex = m.at ? m.at.x : m.x + 0.09 * Math.cos(m.dir), ey = m.at ? m.at.y : m.y + 0.09 * Math.sin(m.dir), ez = m.at ? m.at.z : m.z || HEAD.tall, to = [ex, ey, ez];
    // (his feet carry him in steps of the match; his eyes float a little behind and never lag: they know how fast he goes)
    for (let i = 0; i < 3; i++) { const s = this.pos[i]; if (cut) { s[0] = to[i]; s[1] = 0; } else { const w = i === 2 ? 13 : 24, lead = (i === 0 ? m.vx : i === 1 ? m.vy : 0) || 0; follow(s, to[i] + (2 * lead) / w, w, dt); } }
    const L = m.look, want = L.a, p = clamp(L.p, HEAD.down, HEAD.up), q = L.quick || 0, s = 1 - 0.5 * (L.soft || 0);
    if (cut) { this.yaw[0] = want; this.yaw[1] = 0; this.pit[0] = p; this.pit[1] = 0; } else {
      follow(this.yaw, this.yaw[0] + wrap(want - this.yaw[0]), HEAD.turn * (1 + 0.6 * q) * s, dt, HEAD.top * (1 + 0.5 * q) * s); follow(this.pit, p, HEAD.tip * (1 + 0.4 * q) * (0.5 + s / 2), dt, HEAD.most * (1 + 0.4 * q));
    }
    // a stride: twice up and down, once from side to side; both small, and his neck takes most of it back
    const joy = m.joy > 0 ? m.joy : 0, go = m.calm ? 0 : smooth((m.v - 0.6) / 4) * (1 + HEAD.joy * joy), ph = TAU * m.ph; const up = go * HEAD.bob * Math.cos(2 * ph + 0.6), side = go * HEAD.side * Math.sin(ph);
    const lay = clamp(m.lay || 0, -HEAD.dive, HEAD.dive) + (m.calm ? 0 : clamp(this.yaw[1] * 0.014, -HEAD.roll, HEAD.roll) + go * HEAD.step * Math.sin(ph)); follow(this.rol, lay, 9, dt); if (cut) this.rol[0] = lay;
    follow(this.wid, m.at ? 0 : smooth((m.v - 2.6) / 2.6), 4, dt); if (cut) this.wid[0] = 0;
    if (this.lids >= 0) { this.lids += dt; const t = this.lids / HEAD.lids; this.lid = t >= 1 ? 0 : t < 0.38 ? smooth(t / 0.38) : 1 - smooth((t - 0.5) / 0.5); if (t >= 1) this.lids = -1; } else this.lid = 0;
    this.a = this.yaw[0]; this.p = this.pit[0]; this.r = this.rol[0]; this.wide = this.wid[0];
    // (nobody holds his head as still as a tripod: he breathes; and when the net takes the ball his eyes are on it, the picture goes a little nearer and shakes once.
    //  The owner's "하이퍼모션 더 자연스럽게", 2026-12-25)
    this.T = cut ? 0 : (this.T || 0) + dt;
    if (!m.calm) {
      const T = this.T, s = m.since >= 0 ? m.since : -1, hit = s >= 0 ? Math.exp(-s * 5.5) : 0;
      this.a += 0.0042 * Math.sin(1.9 * T) + 0.0024 * Math.sin(4.3 * T + 1.2); this.p += 0.0036 * Math.sin(1.45 * T + 0.7) + 0.011 * hit * Math.sin(s * 31);
      this.r += 0.006 * Math.sin(1.1 * T + 2) + 0.013 * hit * Math.sin(s * 37 + 1); if (s >= 0) this.wide -= 1.15 * smooth(s / 0.55) * (1 - smooth((s - 0.75) / 0.5));
      // every stride nods his head a little; the strike goes through him: his head dips into it and comes up after the ball
      this.p += go * HEAD.nod * Math.sin(2 * ph + 1.5);
      if (m.hit >= 0 && m.hit < 1.2) { const k = Math.exp(-m.hit * 7); this.p -= HEAD.kick * k * Math.cos(m.hit * 21); this.r += HEAD.kick * 0.55 * k * Math.sin(m.hit * 17 + 0.6); this.kickZ = 0.03 * k * Math.sin(Math.min(1, m.hit / 0.12) * Math.PI); } else this.kickZ = 0;
    } else this.kickZ = 0;
    this.x = this.pos[0][0] - Math.sin(this.a) * side; this.y = this.pos[1][0] + Math.cos(this.a) * side; this.z = this.pos[2][0] + up - (this.kickZ || 0);
    return this;
  }
  /** Lays it on an Eye for a canvas of w x h px. */
  lend(eye, w, h) { return eye.set(this.x, this.y, this.z, this.a, this.p, this.r, lensOf(w, h, this.wide), w, h); }
}
