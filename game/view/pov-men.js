// view/pov-men.js - the other men and the ball as one of them sees them (pov.js): the same bodies as on the picture of the match - their steps, their acts, their kits, their own heads (actors.js,
// figure.js, heads.js) -, but standing on the grass before his eyes. The match draws its men almost four times life size, from above; here they are as large as men are. So the match is told to the
// bodies in the measure they live in (PovActors), and every joint of theirs is laid in the place and seen from the eyes (Men), not from above.

import { FIELD } from '../live-sim.js';
import { INK } from '../palette.js';
import { UP } from './camera.js';
import { Actors, facing } from './actors.js';
import { JOINT, KY, KZ, UNIT, drawBall, drawMan, joints, solve } from './figure.js';
import { clamp, smooth } from './moves.js';
import { U } from './pov-eye.js';

const TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU), lerp = (a, b, t) => a + (b - a) * t, part = (dt, s) => 1 - Math.exp(-dt / s);
/**
 * The bodies of actors.js live on the picture: a metre of a body is UNIT m of the plan across it and KY of that into it, and a height is UP of a real one. Told a plan that is stretched like
 * this, a metre of theirs is a metre of the place, whichever way they run.
 */
const SX = UNIT / U, SY = (KY * UNIT) / U, SZ = (KZ * UNIT) / UP, MY = FIELD.h / 2;
/** They take longer steps than the match thinks: measured in their own metres they are slower than they are drawn there. */
const LONG = 1.5;
/** The ball, m: a little more than it is (0.11). */
export const BALL = 0.125;
/** A head seen from the grass is so much smaller than on the picture of the match, where it has to be read. */
const HEADS = 0.8;
/** ... and sits so much nearer to his shoulders. */
const NECK = 0.2;
/** How much of figure.js opened() is left: a man who runs across is seen from the side. */
const OPENS = 0.3;
/** A man nearer than `gone` m is not drawn, from `full` on he is all there: nobody fills the picture. */
export const CLOSE = Object.freeze({ gone: 1.45, full: 2 });
/** The light of the place, as the shadows of the match say: a metre of height throws its shadow so far (m of the place). */
export const SUN = Object.freeze({ x: -0.4, y: 0.3 });
const KICKS = new Set(['pass', 'long', 'shot', 'finesse', 'volley']), HANDS = new Set(['dive', 'catch', 'parry', 'punch']);

export class PovActors extends Actors {
  constructor(o) { super(o); this.gx = FIELD.w; this.seer = -1; this.told = null; }
  setTeams(teams) { super.setTeams(teams); for (const m of this.men) m.way = { ...m.way, step: m.way.step * LONG }; }
  /** Whose eyes we have, and which goal the piece is about (x of its line on the plan): there the stretched plan and the real one are the same. */
  watch(who, goalX) { this.seer = who; this.gx = goalX; this.tick = NaN; }
  /** From the stretched plan to the place. */
  X(x) { return (this.gx + (x - this.gx) / SX) / U; }
  Y(y) { return (MY + (y - MY) / SY) / U; }

  /** The state for the frame f of the match. */
  update(f, now) {
    const o = this.told || (this.told = { players: f.players.map(() => ({ a: {} })), ball: {} }), g = this.gx;
    f.players.forEach((p, i) => {
      const q = o.players[i]; q.x = g + (p.x - g) * SX; q.y = MY + (p.y - MY) * SY; q.vx = p.vx * SX; q.vy = p.vy * SY; q.dir = Math.atan2(KY * Math.sin(p.dir), Math.cos(p.dir)); q.run = p.run; q.act = null;
      if (p.act) { Object.assign(q.a, p.act); q.a.dir = Math.atan2(KY * Math.sin(p.act.dir), Math.cos(p.act.dir)); if (p.act.kind !== 'cheer' && p.act.kind !== 'skill') q.a.v = p.act.v * SZ; q.act = q.a; }
    });
    const b = f.ball; Object.assign(o.ball, b); o.ball.x = g + (b.x - g) * SX; o.ball.y = MY + (b.y - MY) * SY; o.ball.z = b.z * SZ; o.ball.vx = b.vx * SX; o.ball.vy = b.vy * SY; o.ball.vz = b.vz * SZ;
    super.update({ ...f, players: o.players, ball: o.ball }, now);
  }
  /** Here everybody stands where he stands. */
  space() { for (const m of this.men) { m.ox = m.oy = 0; m.aside = 0; m.firm = 0; } }
  begin(m, act, f) {
    super.begin(m, act, f); m.level = 0; if (!act) return; if (HANDS.has(act.kind)) m.to = null;
    if (act.kind === 'dive') { // (over his side along the goal, his chest to the field)
      const home = m.side ? Math.PI : 0, way = facing(act.dir), right = Math.sin(way - home) > 0, a = right ? way - Math.PI / 2 : way + Math.PI / 2; m.left = m.wasLeft = !right; m.dive = { a: home + clamp(wrap(a - home), -0.5, 0.5) };
    }
  }
  /** The ball is where the match has it; only the one at our own feet runs a step further ahead, where eyes can see it. */
  follow(f, dt, cut) {
    const b = f.ball, B = this.ball, own = b.owner, m = own >= 0 ? this.men[own] : null;
    if (m && this.holds(m, f)) { B.trail.length = 0; B.fast = 0; return; }
    let x = b.x, y = b.y; const mine = own >= 0 && own === this.seer;
    if (m) {
      const p = f.players[own], a = facing(p.dir), run = clamp(m.v / UNIT / 5, 0, 1), beat = (m.ph + 0.06 + (m.look.left ? 0 : 0.5)) % 1, roll = (beat < 0.22 ? smooth(beat / 0.22) : 1 - (beat - 0.22) / 0.78) - 0.4, kick = p.act && (KICKS.has(p.act.kind) || p.act.kind === 'charge');
      const lead = mine ? (kick ? 0.36 : 0.36 + (0.5 + 0.4 * roll) * run) : (kick ? 0 : 0.16 * roll * run); B.lead += (lead - B.lead) * part(dt, 0.11); if (cut) B.lead = lead;
      x += m.u * Math.cos(a) * B.lead; y += m.u * KY * Math.sin(a) * B.lead;
    }
    this.put(m ? `foot${own}` : 'free', x, y, b.z, m ? 0.06 : 0.07, dt, cut, b);
  }
  bring() {}
  put(mode, x, y, z, tau, dt, cut, b) { super.put(mode, x, y, z, tau, dt, cut, b); const B = this.ball; B.X = B.x; }
  /** In a keeper's hands: before his chest, or where his gloves are when he lies. */
  carry(m, f, dt, cut) {
    const act = m.act, kind = act ? act.kind : '', w = m.w; let x = m.X(0.34, 0), y = m.Y(0.34, 0), z = 1.02;
    if (w && (kind === 'dive' || m.lies)) { x = this.gx + ((w[3 * JOINT.LH] + w[3 * JOINT.RH]) / 2 * U - this.gx) * SX; y = MY + ((w[3 * JOINT.LH + 1] + w[3 * JOINT.RH + 1]) / 2 * U - MY) * SY; z = Math.max(0, (w[3 * JOINT.LH + 2] + w[3 * JOINT.RH + 2]) / 2 - BALL); }
    this.put(`hold${m.i}`, x, y, z * SZ, 0.05, dt, cut, f.ball);
  }
  gloves(m, f, act, u, dt, cut) {
    super.gloves(m, f, act, u, dt, cut); const B = this.ball, kind = act ? act.kind : '', has = f.ball.owner === m.i && this.holds(m, f);
    if (has || (HANDS.has(kind) && (u <= 0 || !m.to)) || (!act && m.wx > 0)) { const t = m.to || (m.to = [0, 0, 0]); t[0] = this.X(B.x); t[1] = this.Y(B.y); t[2] = B.z / SZ + BALL; }
    const goes = kind === 'dive' && m.to ? (u <= 0 ? smooth((u + 0.8) / 0.8) : 1) : 0; m.goes = (m.goes || 0) + (goes - (m.goes || 0)) * (cut ? 1 : part(dt, goes > (m.goes || 0) ? 0.03 : 0.16));
  }
  /** Where the middle of the ball is in the place: [x, y, z]. */
  ballAt(out) { const B = this.ball; out[0] = this.X(B.x); out[1] = this.Y(B.y); out[2] = Math.max(0, B.z / SZ) + BALL; return out; }
}

/** What is thrown on the grass: bones, and how thick each is (m). */
const BONES = (({ LS, RS, RP, LP, LK, LA, LT, RK, RA, RT, LE, LH, RE, RH, HIPS, CHEST, HEAD }) => [[HIPS, CHEST, 0.15], [LP, LK, 0.075], [LK, LA, 0.055], [LA, LT, 0.045], [RP, RK, 0.075], [RK, RA, 0.055], [RA, RT, 0.045], [LS, LE, 0.05], [LE, LH, 0.04], [RS, RE, 0.05], [RE, RH, 0.04], [CHEST, HEAD, 0.07], [HEAD, HEAD, 0.1], [LS, RS, 0.08]])(JOINT), NJ = 22;

/** The men and the ball on the picture of an Eye. */
export class Men {
  constructor(actors) { this.A = actors; this.hands = [{ x: 0, y: 0, z: 0, w: 0 }, { x: 0, y: 0, z: 0, w: 0 }]; this.W = [1, 0, 0, 0, 1, 0, 0, 0, 1]; this.at = [NaN, 0, 0]; this.was = [NaN, 0, 0]; this.m9 = new Array(9); this.far = this.A.men.map((m) => ({ m, d: 0, ball: false })); this.far.push({ m: null, d: 0, ball: true }); this.P = new Float64Array(48); }

  /** The body of the man m as these eyes see it: his joints in the place (m.w: x y z, ...) and on the picture (m.pj). */
  body(m, eye) {
    const A = this.A, x = A.X(m.x), y = A.Y(m.y), t = m.look.tall, b = Math.atan2(y - eye.y, x - eye.x), cb = Math.cos(b), sb = Math.sin(b), j = m.pj || (m.pj = { ...joints(), ways: new Float64Array(9), less: HEADS }), w = m.w || (m.w = new Float64Array(3 * NJ)), J = JOINT;
    j.bob = m.j.bob; const a = m.a - b - Math.PI / 2, size = { tall: t, wide: m.look.wide, hands: null, open: OPENS }; let ox = 0, oy = 0, oz = 0;
    solve(m.p, 0, 0, a, j, size);
    if (m.to && (m.handW > 0.01 || m.goes > 0.01)) {
      // a keeper: his body goes after the ball as far as it has to, his gloves are at it, one on each side
      const T = m.to, lx = -(T[0] - x) * sb + (T[1] - y) * cb, ld = -(T[0] - x) * cb - (T[1] - y) * sb;
      if (m.goes > 0.01) { const hx = ((j.x[J.LH] + j.x[J.RH]) / 2) / UNIT, hd = ((j.d[J.LH] + j.d[J.RH]) / 2) * t, hz = ((j.z[J.LH] + j.z[J.RH]) / 2) * t, g = m.goes; ox = clamp(lx - hx, -0.7, 0.7) * g; oy = clamp(ld - hd, -0.6, 0.6) * g; oz = clamp(T[2] - hz, -0.25, 0.45) * g * (m.act && m.act.t > m.act.hit ? Math.max(0, 1 - (m.act.t - m.act.hit) / 0.22) : 1); }
      if (m.handW > 0.01) {
        const u = UNIT * t, rx = -Math.sin(m.a - b - Math.PI / 2), rd = Math.cos(m.a - b - Math.PI / 2), g = BALL * 0.95;   // (his right hand is on his right: rx across the picture, rd towards us)
        for (let s = 0; s < 2; s++) { const h = this.hands[s], k = s ? g : -g, X = (lx - ox + rx * k) / t, Dd = (ld - oy + rd * k) / t, z = (T[2] - oz) / t; h.x = u * X; h.y = u * (KY * Dd - KZ * z); h.z = z; h.w = m.handW; }
        size.hands = this.hands; solve(m.p, 0, 0, a, j, size);
      }
    }
    for (let k = 0; k < NJ; k++) { const lx = j.x[k] / UNIT + ox, d = j.d[k] * t + oy, z = Math.max(0.01, j.z[k] * t + oz); w[3 * k] = x - sb * lx - cb * d; w[3 * k + 1] = y + cb * lx - sb * d; w[3 * k + 2] = z; }
    // he strikes the ball: his boot is at it, however far his body thinks it is
    const act = m.act, late = act && KICKS.has(act.kind) ? act.t - act.hit : 9;
    if (late > -0.09 && late < 0.14 && (this.A.ball.mode === `foot${m.i}` || late > 0)) {
      if (late <= 0.012) { const p = this.at, dx = Math.cos(act.dir), dy = Math.sin(act.dir), T = m.left ? J.LT : J.RT, q = m.meet || (m.meet = [0, 0, 0]); q[0] = p[0] - dx * 0.16 - w[3 * T]; q[1] = p[1] - dy * 0.16 - w[3 * T + 1]; q[2] = Math.max(0.02, p[2] - 0.05) - w[3 * T + 2]; }
      if (m.meet && Math.hypot(...m.meet) < 0.75) { const g = late < 0 ? smooth((late + 0.09) / 0.08) : 1 - smooth(late / 0.14); for (const [k, e] of m.left ? [[J.LT, 1], [J.LB, 1], [J.LA, 1], [J.LC, 1], [J.LK, 0.45]] : [[J.RT, 1], [J.RB, 1], [J.RA, 1], [J.RC, 1], [J.RK, 0.45]]) for (let i = 0; i < 3; i++) w[3 * k + i] += m.meet[i] * g * e; }
    } else m.meet = null;
    for (let i = 0; i < 3; i++) w[3 * J.HEAD + i] += (w[3 * J.CHEST + i] - w[3 * J.HEAD + i]) * NECK;
    m.dist = Math.hypot(x - eye.x, y - eye.y); m.wx0 = x; m.wy0 = y; m.b = b; return m;
  }
  /** ... and seen: false when he is not on the picture. */
  seen(m, eye) {
    const j = m.pj, w = m.w, J = JOINT; if (!eye.see(w[3 * J.CHEST], w[3 * J.CHEST + 1], w[3 * J.CHEST + 2]) || eye.D < 0.7) return false;
    const u = (j.u = (eye.f * m.look.tall) / eye.D), cx = eye.X, cy = eye.Y; if (cx < -1.4 * u || cx > eye.w + 1.4 * u || cy < -2 * u || cy > eye.h + 2 * u) return false;
    m.deep = eye.D; for (let k = 0; k < NJ; k++) { eye.see(w[3 * k], w[3 * k + 1], w[3 * k + 2]); j.x[k] = eye.X; j.y[k] = eye.Y; }
    // his three ways as they lie on this picture: a tenth of a metre along each
    const q = j.ways, cb = Math.cos(m.b), sb = Math.sin(m.b), o = 3 * J.CHEST, way = (i) => { eye.see(w[o] - 0.1 * (sb * q[i] + cb * q[i + 1]), w[o + 1] + 0.1 * (cb * q[i] - sb * q[i + 1]), w[o + 2] + 0.1 * q[i + 2]); }, n = 10 * m.look.tall / u;
    way(0); j.sx = (eye.X - cx) * n; j.sy = (eye.Y - cy) * n; way(3); j.tx = (eye.X - cx) * n; j.ty = (eye.Y - cy) * n; way(6); j.fx = (eye.X - cx) * n; j.fy = (eye.Y - cy) * n;
    const e = Math.atan2(eye.z - w[o + 2], m.dist); j.face = q[7] * Math.cos(e) + q[8] * Math.sin(e) >= 0 ? 1 : -1;
    const look = m.looked - m.b - Math.PI / 2; j.hx = Math.cos(look); j.hy = Math.sin(look); j.pitch = m.j.pitch; j.roll = -j.hy * m.side3[0]; j.sway = m.j.sway; j.glad = m.j.glad; j.mien = m.j.mien;
    return true;
  }
  /** The shadow of the man m, added to the path of c. */
  shade(c, m, eye) {
    const w = m.w, P = this.P;
    for (const [a, b, r] of BONES) {
      const za = w[3 * a + 2], zb = w[3 * b + 2], ax = w[3 * a] + SUN.x * za, ay = w[3 * a + 1] + SUN.y * za, bx = w[3 * b] + SUN.x * zb, by = w[3 * b + 1] + SUN.y * zb; let dx = bx - ax, dy = by - ay; const l = Math.hypot(dx, dy); if (l < 1e-4) { dx = r; dy = 0; } else { dx *= r / l; dy *= r / l; }
      // a round ended bar on the grass
      const S = 0.7; let i = 0; for (const [px, py, e, s] of [[ax, ay, -1, 0], [ax, ay, -S, S], [ax, ay, 0, 1], [bx, by, 0, 1], [bx, by, S, S], [bx, by, 1, 0], [bx, by, S, -S], [bx, by, 0, -1]]) { P[i++] = px + dx * e - dy * s; P[i++] = py + dy * e + dx * s; P[i++] = 0; }
      eye.shape(c, P, 8);
    }
  }

  /** The ball turns as it goes: seen from the place, so from anybody's eyes the same. */
  roll(dt) {
    const p = this.A.ballAt(this.at), o = this.was; if (!(o[0] === o[0]) || !(dt > 0)) { o[0] = p[0]; o[1] = p[1]; o[2] = p[2]; return; }
    const dx = p[0] - o[0], dy = p[1] - o[1], l = Math.hypot(dx, dy); o[0] = p[0]; o[1] = p[1]; o[2] = p[2]; if (l < 1e-5 || l > 3) return;
    const air = clamp((p[2] - BALL) / 0.25, 0, 1), g = Math.min(1.2, lerp(l / BALL, dt * (2 + 0.6 * l / dt), air)) * (air > 0.5 ? -1 : 1), c = Math.cos(g), s = Math.sin(g), vx = dx / l, vy = dy / l, W = this.W;
    for (let k = 0; k < 3; k++) { const x = W[k], y = W[3 + k], z = W[6 + k], f = x * vx + y * vy, n = f * c + z * s - f; W[k] = x + vx * n; W[3 + k] = y + vy * n; W[6 + k] = z * c - f * s; }
  }
  ball(c, eye) {
    const p = this.at; if (!eye.see(p[0], p[1], p[2]) || eye.D < 0.25) return; const r = Math.max(1.6 * (eye.w / 1366), (BALL * eye.f) / eye.D), x = eye.X, y = eye.Y; if (x < -r || x > eye.w + r || y < -r || y > eye.h + r) return;
    const W = this.W, m = this.m9, E = eye; for (let k = 0; k < 3; k++) { m[k] = E.Rx * W[k] + E.Ry * W[3 + k] + E.Rz * W[6 + k]; m[3 + k] = -(E.Vx * W[k] + E.Vy * W[3 + k] + E.Vz * W[6 + k]); m[6 + k] = -(E.Fx * W[k] + E.Fy * W[3 + k] + E.Fz * W[6 + k]); }
    c.save(); c.beginPath(); c.arc(x, y, r, 0, TAU); c.clip(); drawBall(c, x, y, r / 0.84, m);
    if (r > 5) { const g = c.createRadialGradient(x + r * 0.35, y - r * 0.45, r * 0.1, x, y, r * 1.02); g.addColorStop(0, 'rgba(255,255,255,.28)'); g.addColorStop(0.4, 'rgba(255,255,255,0)'); g.addColorStop(0.68, 'rgba(8,18,26,.06)'); g.addColorStop(1, 'rgba(8,18,26,.46)'); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
    c.restore();
  }
  ballShade(c, eye) { const p = this.at, P = this.P, x = p[0] + SUN.x * p[2], y = p[1] + SUN.y * p[2]; for (let i = 0; i < 16; i++) { const a = (i * TAU) / 16; P[3 * i] = x + BALL * Math.cos(a) * 1.05; P[3 * i + 1] = y + BALL * Math.sin(a) * 1.05; P[3 * i + 2] = 0; } eye.shape(c, P, 16); }

  /** Lays every body for these eyes, once a picture. who = whose eyes they are. */
  pose(eye, who) { for (const o of this.far) { if (o.ball) { eye.see(this.at[0], this.at[1], this.at[2]); o.d = eye.D; continue; } this.body(o.m, eye); o.on = o.m.i !== who && o.m.dist > CLOSE.gone && this.seen(o.m, eye); o.d = o.on ? o.m.deep : -1; } this.far.sort((a, b) => b.d - a.d); }
  shadows(c, eye, who) { c.globalAlpha = 0.36; c.fillStyle = INK; c.beginPath(); for (const o of this.far) if (o.ball) this.ballShade(c, eye); else if (o.on || o.m.i === who) this.shade(c, o.m, eye); c.fill(); c.globalAlpha = 1; }
  /** A sheet of its own for a man who is about to be gone: he fades as a whole. */
  leaf(eye) { if (!this.page) this.page = document.createElement('canvas'); const p = this.page; if (p.width !== eye.w || p.height !== eye.h) { p.width = eye.w; p.height = eye.h; } const g = p.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, eye.w, eye.h); return g; }
  destroy() { if (this.page) { this.page.width = this.page.height = 0; this.page = null; } }
  /** Those between the depths `from` (far) and `to` (near), the far ones first. inks = of the four kits, nos = the numbers. */
  draw(c, eye, from, to, inks, nos) {
    for (const o of this.far) {
      if (!(o.d < from && o.d >= to)) continue; if (o.ball) { this.ball(c, eye); continue; } if (!o.on) continue;
      const m = o.m, a = smooth((m.dist - CLOSE.gone) / (CLOSE.full - CLOSE.gone)), g = a < 0.99 ? this.leaf(eye) : c; drawMan(g, m.pj, inks[m.side * 2 + (m.gk ? 1 : 0)], m.look, nos[m.i], 1, m.pj.u > 26);
      if (g !== c) { c.globalAlpha = a; c.drawImage(this.page, 0, 0); c.globalAlpha = 1; }
    }
  }
}
