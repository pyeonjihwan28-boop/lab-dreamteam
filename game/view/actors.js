// view/actors.js - the fourteen men and the ball between the frames: from where they are and what they do (a frame of the
// match) to how each body stands at this moment (figure.js draws it, moves.js knows the acts). Everything here follows from the
// ground they cover: a foot that is down stays on its spot of the grass until the leg cannot reach it any more, and only then
// steps. Nothing snaps: whatever changes at once in the match is taken over by the body in a few hundredths of a second.

import { personOf } from '../faces.js';
import { FIELD, N } from '../live-sim.js';
import { UP, raised } from './camera.js';
import { AT, BALL_R, JOINT, KY, KZ, LEG, POSE, UNIT, ballTurn, hash, joints, lookOf, poseOf, rollBall, solve } from './figure.js';
import { EFFORT, JOY, Mien, REGRET, SHOUT } from './faces-act.js';
import { headOf, skinOf } from './heads.js';
import { clamp, lay, partOf, smooth, takesFoot } from './moves.js';

const TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU), lerp = (a, b, t) => a + (b - a) * t, part = (dt, s) => 1 - Math.exp(-dt / s), frac = (v) => v - Math.floor(v);
/** A straight-line table: at(x) between the points [x, y]. */
const table = (list) => (x) => { let i = 1; while (i < list.length - 1 && list[i][0] < x) i++; const [a, b] = [list[i - 1], list[i]]; return b[1] === a[1] ? a[1] : lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]), 0, 1)); };

/* ------------------------------------------------------------------ steps */

/**
 * The steps, by speed (m/s of the pitch): how much of a double step a foot is down, and how much ground a double step covers (m).
 * A man is drawn nearly four times life size on a pitch in its true size, so his strides are shorter for his legs than ours; the
 * number of steps a second is a footballer's: 3.3 walking briskly, 3.8 running, 4.3 in a full sprint.
 */
export const share = table([[0, 0.62], [2, 0.6], [4, 0.44], [7, 0.36], [10, 0.33], [13, 0.31]]);
export const stride = (v) => 1.25 + 0.37 * v;
/** Below this he stands (m/s), and only puts a foot right that has come to stand badly. */
const STANDS = 0.45;

/**
 * The way on the picture and the way he faces are two things: the pitch is a plan, he is seen from a raised angle. Turned like
 * this he runs, looks and shoots on the picture exactly where he does on the plan.
 */
export const facing = (dir) => Math.atan2(Math.sin(dir) / KY, Math.cos(dir));

/** On a stage nobody stands in profile: who stands or walks is turned to us by this much (rad), or we would see an arm and no number. */
const toUs = (a) => { const s = Math.sin(a) / 0.5; return Math.sign(Math.cos(a)) * 0.42 * Math.exp(-s * s); };

/** A leg in the air: where it is along its way (0 lifted .. 1 down) - along the run, up, heel. walk and run are mixed by speed. */
const SWING = [0, 0.24, 0.52, 0.8, 1];
const curve = (y, w) => {
  let i = 1; while (i < 4 && SWING[i] < w) i++;
  const s = (k) => (k <= 0 ? (y[1] - y[0]) / SWING[1] : k >= 4 ? (y[4] - y[3]) / (1 - SWING[3]) : (y[k + 1] - y[k - 1]) / (SWING[k + 1] - SWING[k - 1]));
  const d = SWING[i] - SWING[i - 1], x = (w - SWING[i - 1]) / d, x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * y[i - 1] + (x3 - 2 * x2 + x) * s(i - 1) * d + (3 * x2 - 2 * x3) * y[i] + (x3 - x2) * s(i) * d;
};
const SHAPE = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];

const A = AT, LEFT = 0, RIGHT = 1;
/**
 * Where a running man looks: now along his way, now at the ball, and again (the user's "이동방향을 바라봤다가 공방향 바라봤다가 반복", 2026-12-23).
 * way, ball: how long each time (s, from .. to); own: the same for the man with the ball at his feet, whose eyes only drop to it; far: so far round
 * the head goes (rad); quick: how briskly it turns, now: to a ball that comes to him, soft at both ends, and never faster than top (rad/s); heavy: so fast it gains and loses speed at the most (rad/s2).
 */
const EYES = { way: [0.55, 1.1], ball: [0.7, 1.5], own: { way: [0.7, 1.3], ball: [0.3, 0.5] }, far: 1.2, quick: 11, now: 16, top: 8.5, heavy: 170, runs: 1.6 };
/**
 * And up and down (the user's "얼굴이 위도 보고 아래도보게", 2026-12-24), in rad, up is more: high, low = as far as a head goes; own = the man with the ball at his feet
 * [ahead of him, at the ball]; still = so little it may change before he follows, or he would nod at every touch; calm, quick = how briskly, by himself
 * and in an act (three soft steps of 1/8 s one after the other, slower than the turn: he turns first and lifts his chin after it, the user's "고개 올리거나 내릴때
 * 부자연스러워"); dip = how far the chin goes down in the middle of a quick turn; leans = so much of it his trunk takes: back at a high ball, forward over one at his feet.
 */
const CHIN = { high: 0.5, low: -0.46, own: [-0.13, -0.27], still: 0.09, calm: 8, quick: 11, dip: 0.06, leans: 0.24 };
/** A look over the shoulder before a pass comes: so long before it at the least (s), and so long it takes (s). */
const GLANCE = { before: 1.05, takes: 0.42 };
/**
 * Takes s = [where, how fast, how much faster] on towards `to` in dt seconds: soft at the beginning, quick in the middle, soft at the end, and never past it.
 * (Worked out, not added up: it is the same on a screen with 60 pictures a second, with 144, and in a replay that runs slowly.)
 */
export function ease(s, to, w, dt) {
  const c0 = s[0] - to, c1 = s[1] + w * c0, c2 = (s[2] + 2 * w * s[1] + w * w * c0) / 2, e = Math.exp(-w * dt), x = c0 + (c1 + c2 * dt) * dt, v = c1 + 2 * c2 * dt;
  s[0] = to + x * e; s[1] = (v - w * x) * e; s[2] = (2 * c2 - 2 * w * v + w * w * x) * e;
}
/** A push that takes such an s as far as `far` before it comes back (e.g. a landing). */
const knock = (s, w, far) => { s[2] += (far * w * w) / 0.2707; };
const IDLE_HIPS = [[A.la, -0.5], [A.ra, -0.5], [A.lo, 0.72], [A.ro, 0.72], [A.le, 1.75], [A.re, 1.75]];
const FOOT = [[A.lf, A.lr, A.lz, A.lh, A.ly], [A.rf, A.rr, A.rz, A.rh, A.ry]];
/** Nothing of a body goes faster than this by itself (body metres or rad a second): what an act asks for at once, it gets as fast as muscles can. */
const FASTEST = POSE.map((k) => ({ hz: 4.5, hf: 4, hr: 4, lean: 11, tilt: 11, turn: 12, hips: 14, nod: 10, look: 22, la: 15.5, ra: 15.5, lo: 12, ro: 12, le: 19, re: 19, lf: 13, rf: 13, lr: 11, rr: 11, lz: 13, rz: 13, lh: 26, rh: 26, ly: 20, ry: 20 })[k]);
const IS_FOOT = POSE.map((k) => (/^l[frzhy]$/.test(k) ? 0 : /^r[frzhy]$/.test(k) ? 1 : -1));
const STAND = poseOf();
/** So far round the head goes on the neck (rad), from the way he faces. */
const NECK = 1.35;

/** How fast a body takes over a new act, and how fast it lets go of an old one (s). */
const INTO = { charge: 0.07, pass: 0.03, long: 0.034, shot: 0.034, finesse: 0.034, volley: 0.04, header: 0.045, trap: 0.045, tackle: 0.045, slide: 0.06, block: 0.045, dive: 0.05, catch: 0.05, parry: 0.04, punch: 0.04, throw: 0.06, punt: 0.05, fall: 0.07, stumble: 0.06, cheer: 0.13, sad: 0.22 };
const OUT_OF = 0.11;
const KICKS = new Set(['pass', 'long', 'shot', 'finesse', 'volley']), GROUND = new Set(['slide', 'fall', 'dive', 'getup']), AT_BALL = new Set(['pass', 'long', 'shot', 'finesse', 'volley', 'header', 'trap', 'tackle', 'slide', 'block']);
/** Getting up after an act that left him on the grass, when the match does not say how (s). */
const RISE_S = 0.42;
/** ... for the scorer to turn round to us when the picture goes near him (s). */
const TURNS_S = 0.6;
/** ... which he does at once when he has to go somewhere, and after this long at the latest (s). */
const LIES_S = 0.75;
/** So long before the ball is there a keeper leaves the ground for it (s); this far from him (m) he need not. */
const SEES_S = 0.25, STANDING = 1.5;
/** So long before the ball is there a man lifts his foot, his thigh, his chest to it (s). */
const MEETS_S = 0.2;
/** Drawn aside he goes this fast at the most (m/s). */
const ASIDE_V = 5.5;
/** How far a man on the grass may lie off the picture's own level (rad): along our line of sight he would be a heap. */
const FLAT = { fall: 0.45, slide: 0.8 };

class Body {
  constructor(i) {
    this.i = i; this.side = i < N ? 0 : 1; this.gk = i % N === N - 1; this.j = joints();
    this.q = poseOf(); this.p = poseOf(); this.off = new Float64Array(POSE.length); this.tau = OUT_OF;
    this.feet = [0, 1].map(() => ({ on: true, rush: 0, X: 0, Y: 0, yaw: 0, lift: 0, f0: 0, r0: 0, z0: 0, h0: 0, y0: 0, w0: 0, new: false, f: 0, r: 0, z: 0, h: 0, y: 0 })); this.tmp = [0, 0, 0];
    this.mien = new Mien(); this.j.mien = this.mien.w;
    this.hands = [{ x: 0, y: 0, z: 0, w: 0 }, { x: 0, y: 0, z: 0, w: 0 }];
    this.head3 = new Float64Array(3); this.chin3 = new Float64Array(3); this.jolt = new Float64Array(3); this.side3 = new Float64Array(3); this.chin = null;
    this.x = NaN; this.seed = hash(`steps${i}`) % 1000 / 1000; this.wear({ id: `m${i}` }, i);
  }

  wear(player, i) { this.look = lookOf(player.id || player.name || String(i), i, this.gk); this.u = UNIT * this.look.tall; this.who = personOf(player.id); this.mien.seed = hash(`face${this.who || player.id || player.name || i}`) % 1000 / 1000; this.head = headOf(this.who); this.dress(); }
  /**
   * Puts on the head and the skin of his player, as far as they are here. `late`: something is still on its way. Nobody changes his looks before our
   * eyes: what comes late is put on before a kick-off, behind a cut, or while he is outside the picture (Actors.update).
   */
  dress() {
    const h = this.head, s = skinOf(this.who); if (h && h.ready) this.look.head = h; if (s && s.base) this.look.skin = s;
    this.late = (!!h && !h.ready && !h.lost) || (!!s && !!s.wait);
  }

  /** He stands here at once: a kick-off, a cut. */
  place(p) {
    this.x = p.x; this.y = p.y; this.a = this.aim = facing(p.dir); this.vx = p.vx || 0; this.vy = p.vy || 0; this.ax = 0; this.ay = 0; this.turning = 0;
    this.ph = this.pace = this.seed; this.dph = 0; this.drop = 0; this.fx = this.fy = 0; this.sx = this.vx; this.sy = this.vy; this.wait = 0; this.wasLeft = false; this.act = null; this.jump = 0; this.turnTo = 0; this.bf = this.hx = undefined; this.name = ''; this.old = ''; this.rise = 9; this.lies = false; this.up = 0; this.hold = 0; this.guard = this.gk ? 0.5 : 0; this.alert = 0; this.nod = 0; this.see = 0; this.stare = null; this.gaze = this.a; this.head3.fill(0); this.chin3.fill(0); this.jolt.fill(0); this.side3.fill(0); this.snap = true; this.lift = 0; this.follows = 0; this.steady = 1; this.waySide = 1; this.glance = 0; this.told = false; this.looked = this.aimed = this.a; this.lookV = 0; this.air = 0; this.braced = false; this.hit = false; this.down = false; this.j.sway = 0; this.eyes = this.seed < 0.5 ? 1 : 0; this.eyeT = 0.2 + this.seed; this.looks = 0; this.farWas = NaN; this.seeSide = 1; this.dive = null; this.cut = true; this.kickW = 0;
    this.gf = 1; this.gr = 0; this.ahead = 0; this.effort = 0; this.half = 0;
    this.brace = 0; this.went = false; this.v = 0; this.run = 0; this.moved = 0; this.ox = this.oy = 0; this.level = 0; this.levelAt = 0; this.guess = null; this.pin = null; this.bx = this.by = 0; this.set = 0; this.hop = 0; this.meet = null; this.wx = 0; this.sideways = 0; this.idle = 0; this.tired = 0; this.lungs = this.seed * 9; this.shx = this.shy = 0; this.handW = 0; this.own = null; this.t = 0;
    this.mien.place(); this.ca = Math.cos(this.a); this.sa = Math.sin(this.a);
    for (const s of [LEFT, RIGHT]) { const t = this.rest(s); this.lock(s, t[0], t[1], t[2]); this.feet[s].h = 0; }
  }

  /** From the body to the plan and back: f forward, r to his right, m of his body. */
  X(f, r) { return this.x + this.u * (this.ca * f - this.sa * r); }
  Y(f, r) { return this.y + this.u * KY * (this.sa * f + this.ca * r); }
  F(X, Y) { return (this.ca * (X - this.x) + (this.sa * (Y - this.y)) / KY) / this.u; }
  R(X, Y) { return (-this.sa * (X - this.x) + (this.ca * (Y - this.y)) / KY) / this.u; }

  /** Where a foot belongs when he stands: [f, r, how far it points outwards]. */
  rest(s) { const wide = 0.12 + 0.05 * this.alert + 0.08 * this.guard + 0.05 * this.set, o = this.tmp; o[0] = s === (this.seed > 0.5 ? 1 : 0) ? 0.08 : -0.01; o[1] = s ? wide : -wide; o[2] = 0.2 + 0.12 * this.seed; return o; }
  /** The foot is down: this spot of the grass is his. */
  lock(s, f, r, y) { const ft = this.feet[s]; ft.on = true; ft.rush = 0; ft.X = this.X(f, r); ft.Y = this.Y(f, r); ft.yaw = this.a + (s ? 1 : -1) * y; ft.f = f; ft.r = r; ft.z = 0; ft.y = y; }
  /** The foot leaves the ground here. Out of its turn it needs time to come down again, and the other one the beginning of its stand. */
  raise(s) {
    const ft = this.feet[s], o = this.feet[1 - s], phi = frac(this.ph + s * 0.5); ft.on = false; ft.rush = 0;
    const late = phi > 0.75 ? 0.75 - phi : phi < 0.3 && o.on ? 0.62 - phi : 0;
    if (late) { this.ph += late; if (!o.on) { o.lift = frac(this.ph + (1 - s) * 0.5); this.from(o); } }
    ft.lift = frac(this.ph + s * 0.5); this.from(ft);
  }
  from(ft) { ft.f0 = ft.f; ft.r0 = ft.r; ft.z0 = ft.z; ft.h0 = ft.h; ft.y0 = ft.y; ft.new = true; }

  /* ---------------------------------------------------------------- the steps under him */

  /** One stretch of time: where the feet are now. taken = [left, right]: an act has this foot. */
  steps(dt, moved, taken) {
    const v = Math.hypot(this.vx, this.vy), going = v > STANDS, u = this.u, D = share(v), L = stride(v), F = this.feet, soft = this.cut ? 1 : part(dt, 0.06);
    const vf = (this.ca * this.vx + (this.sa * this.vy) / KY) / u, vr = (-this.sa * this.vx + (this.ca * this.vy) / KY) / u, vb = Math.hypot(vf, vr) || 1e-6;
    // the way he goes, seen from his body: straight ahead (1, 0), to his right (0, 1), backwards (-1, 0). A man stopped by a shoulder
    // has the legs of a runner for a moment more: the shape of a step follows his speed, it does not jump with it
    this.gf += ((going ? vf / vb : 1) - this.gf) * soft; this.gr += ((going ? vr / vb : 0) - this.gr) * soft;
    const gl = Math.hypot(this.gf, this.gr) || 1, df = this.gf / gl, dr = this.gr / gl;
    this.ahead += ((going ? df : 0) - this.ahead) * soft; const ahead = this.ahead, side = this.sideways = Math.abs(dr);
    this.run += (clamp((v - 2.4) / 3, 0, 1) * Math.max(0, ahead) - this.run) * soft; this.effort += (clamp((v - 2.2) / 7.5, 0, 1) - this.effort) * soft;
    // a foot comes down this far ahead of him and leaves the ground as far behind him
    this.half += ((going ? Math.min(0.5, (vb * D * L) / (2 * v)) : 0) - this.half) * soft;
    this.v = v; const run = this.run, e = this.effort, half = this.half, brace = this.brace * 0.2;
    const lane = (s) => (s ? 1 : -1) * lerp(lerp(0.12 + 0.05 * this.alert + 0.08 * this.guard + 0.05 * this.set, 0.07, run), 0.17, side * 0.8);
    const phase = (s) => frac(this.ph + s * 0.5), free = (s) => !F[s].on && !taken[s];
    // setting off: the foot that is further behind leaves the ground first
    if (going && !this.went && !free(0) && !free(1)) { const back = (s) => F[s].f * df + F[s].r * dr, first = back(LEFT) < back(RIGHT) ? LEFT : RIGHT; this.ph = frac(D + 0.001 - first * 0.5); }
    this.went = going;
    let dph = going ? moved / L : 0;
    // a leg in the air comes down in time, however slow he has become
    if (free(0) || free(1)) dph = Math.max(dph, dt / (going ? 0.8 : 0.66));
    else if (!going && dt > 0) {
      // standing: a foot that stands badly is put right, one after the other
      let worst = -1, most = 1;
      for (const s of [LEFT, RIGHT]) {
        if (taken[s]) continue;
        const t = this.rest(s), d = Math.hypot(F[s].f - t[0], F[s].r - t[1]) / 0.15 + Math.abs(wrap(F[s].yaw - this.a - (s ? 1 : -1) * t[2])) / 0.75;
        if (d > most) { most = d; worst = s; }
      }
      if (worst >= 0) { this.ph = frac(0.6 - worst * 0.5); this.raise(worst); dph = dt / 0.66; }
    }
    const was = this.ph; this.ph += dph; this.dph = dph;
    const fwd = Math.max(0, ahead), low = going ? lerp(0.075, 0.05, side) : 0.055;
    // the way of a leg from the ground to the ground: along the run, up, and the heel
    const N = SHAPE; N[0][0] = -half; N[0][1] = -half - (0.05 + 0.2 * e) * run; N[0][2] = -0.03 * run; N[0][3] = lerp(half * 0.95 + 0.02, half + 0.05 + 0.17 * e, run); N[0][4] = half + brace;
    N[1][0] = 0; N[1][1] = lerp(low, 0.16 + 0.32 * e, run); N[1][2] = lerp(low * 1.05, 0.2 + 0.18 * e, run); N[1][3] = lerp(low * 0.6, 0.1 + 0.13 * e, run); N[1][4] = 0;
    N[2][0] = lerp(0.65, 1, run) * fwd; N[2][1] = lerp(0.5 * fwd, 1.05 + 0.45 * e, run); N[2][2] = lerp(0.2 * fwd, 0.75 + 0.35 * e, run); N[2][3] = lerp(-0.2, -0.05, run) * fwd; N[2][4] = lerp(-0.1, 0.08, e) * fwd;
    for (const s of [LEFT, RIGHT]) {
      const ft = F[s], k = lane(s), sign = s ? 1 : -1, down = Math.floor(this.ph + s * 0.5) > Math.floor(was + s * 0.5);
      if (down) this.trod = (this.trod || 0) + 1;
      if (taken[s]) { ft.on = false; ft.rush = 0; continue; }
      if (ft.rush > 0) { // the standing leg of a kick is needed now
        const g = clamp(dt / ft.rush, 0, 1); ft.rush -= dt; ft.f = lerp(ft.f, 0.1, g); ft.r = lerp(ft.r, k, g); ft.z = lerp(ft.z, 0, g); ft.h = lerp(ft.h, 0, g); ft.y = lerp(ft.y, 0.15, g);
        if (ft.rush <= 0) this.lock(s, ft.f, ft.r, ft.y);
        continue;
      }
      if (ft.on) {
        // it stays where it is; the heel comes up over the toes as he goes away from it, and off
        ft.f = this.F(ft.X, ft.Y); ft.r = this.R(ft.X, ft.Y); ft.y = clamp(sign * wrap(ft.yaw - this.a), -1.1, 1.4); ft.z = 0;
        const phi = phase(s), roll = going && phi <= D + 0.02 ? smooth((phi / D - 0.4) / 0.6) * fwd * lerp(0.65, 1, run) : 0, behind = going ? smooth((-(ft.f * df + ft.r * dr) - 0.24) / 0.3) * fwd : 0;
        ft.h += (Math.max(roll, behind) - ft.h) * part(dt, going ? 0.018 : 0.06);
        const far = Math.hypot(ft.f, ft.r * 1.2) > 0.58, off = going && !down && phi > D && phi < 0.94;
        if (off || far) this.raise(s);
      }
      if (ft.on) continue;
      const g = clamp((phase(s) - ft.lift) / Math.max(0.12, 1 - ft.lift), 0, 1);
      if (!ft.new && (down || g >= 0.995)) { this.lock(s, ft.f, ft.r, ft.y); ft.h *= 0.5; continue; }
      const t = this.rest(s), mf = going ? 0.02 : t[0], mr = going ? k : t[1], of = ft.f0 - mf, or = ft.r0 - mr, from = of * df + or * dr;
      // (let go of by an act in the middle of the air, it goes on from the place on its way that is nearest to where it is)
      if (ft.new) { ft.new = false; ft.w0 = ft.z0 > 0.04 ? clamp(0.24 + (0.56 * (from - N[0][1])) / Math.max(0.1, N[0][3] - N[0][1]), 0.1, 0.8) : 0; }
      const w = ft.w0 + (1 - ft.w0) * g, less = 1 - smooth(g * 1.3), along = going ? curve(N[0], w) + (from - curve(N[0], ft.w0)) * less : from * less, across = (or * df - of * dr) * less;
      ft.f = mf + df * along - dr * across; ft.r = mr + dr * along + df * across;
      ft.z = Math.max(0, curve(N[1], w) + (ft.z0 - curve(N[1], ft.w0)) * less); ft.h = curve(N[2], w) + (ft.h0 - curve(N[2], ft.w0)) * less; ft.y = lerp(ft.y0, going ? 0.1 : t[2], 1 - less);
    }
  }

  /** The body over his steps: how high, how it leans, how the arms go. Fills this.q. */
  carriage(dt, now, ball, mood) {
    const q = this.q, F = this.feet, run = this.run, e = this.effort, v = this.v, going = v > STANDS, g = this.guard * (1 - run) * (1 - this.hold), al = this.alert * (1 - run) * (1 - this.guard);
    q.set(STAND);
    for (const s of [LEFT, RIGHT]) { const o = FOOT[s], ft = F[s]; q[o[0]] = ft.f; q[o[1]] = ft.r; q[o[2]] = ft.z; q[o[3]] = ft.h; q[o[4]] = ft.y; }
    this.pace += wrap((this.ph - this.pace) * TAU) / TAU * part(dt, 0.06) + this.dph * Math.exp(-dt / 0.06);
    const D = share(v), beat = Math.cos(TAU * 2 * (this.pace - D / 2)), swing = Math.cos(TAU * (this.pace - 0.93)), walk = going ? clamp(v / 2, 0, 1) * (1 - run) : 0, tired = this.tired * (1 - 0.6 * run), deep = (1 - walk) * (1 - run) * (1 + 1.4 * tired), breath = deep * Math.sin(this.lungs += dt * (1.7 + 4.5 * this.tired));
    // acceleration as he feels it: forward, and to his right
    const k = part(dt, 0.05); this.fx += (this.ca * this.ax + this.sa * this.ay - this.fx) * k; this.fy += (-this.sa * this.ax + this.ca * this.ay - this.fy) * k; const af = this.fx, ar = this.fy;
    // (a breath only lets the hips sink: on straight legs they come no higher)
    q[A.hz] = lerp(0.912, 0.868 - 0.025 * e, run) - 0.035 * run * beat + 0.012 * walk * beat - 0.13 * g - 0.045 * al + 0.013 * (breath - deep) - 0.09 * this.brace - 0.03 * this.sideways - this.set * (0.05 - 0.09 * Math.sin(Math.PI * clamp(this.hop, 0, 1)));
    q[A.hf] = 0.01 + 0.02 * run;
    q[A.hr] = 0.018 * walk * swing;
    q[A.lean] = 0.03 + 0.03 * walk + run * (0.1 + 0.12 * e) + clamp(af * 0.0115, -0.42, 0.4) + 0.27 * g + 0.12 * al - 0.05 * Math.max(0, -this.ahead) * (going ? 1 : 0) + 0.16 * tired;
    q[A.tilt] = clamp(ar * 0.0085, -0.32, 0.32) - 0.03 * walk * swing;
    q[A.hips] = (0.1 * walk + 0.16 * run) * swing;
    q[A.turn] = -(0.12 * walk + (0.2 + 0.14 * e) * run) * swing;
    const am = 0.38 * walk + (0.62 + 0.42 * e) * run, bias = 0.06 + 0.12 * run + 0.42 * g + 0.22 * al, bent = 0.32 + 0.35 * walk + (0.95 + 0.25 * e) * run + 0.65 * g + 0.6 * al, out = 0.11 + 0.06 * run + 0.5 * g + 0.22 * al + 0.35 * this.brace + 0.12 * this.sideways + 0.04 * breath + 0.3 * this.set;
    q[A.la] = bias - am * swing; q[A.ra] = bias + am * swing;
    q[A.le] = Math.max(0.1, bent - 0.32 * run * swing); q[A.re] = Math.max(0.1, bent + 0.32 * run * swing);
    q[A.lo] = out; q[A.ro] = out;
    // nobody waits like the man beside him: hands on the hips, a shake of the legs, or he just stands
    if (this.idle > 0.01) {
      const w = this.idle, way = Math.floor(this.seed * 997) % 4;
      if (way === 0) { for (const [k, t] of IDLE_HIPS) q[k] = lerp(q[k], t, w); q[A.tilt] += 0.05 * w; } else if (way === 1) {
        const b = Math.sin(now * 0.011 + this.seed * 7); q[A.hz] += (0.012 * b - 0.03) * w; q[A.la] += 0.25 * b * w; q[A.ra] -= 0.25 * b * w; q[A.le] = lerp(q[A.le], 0.9, w); q[A.re] = lerp(q[A.re], 0.9, w); q[A.lean] += 0.06 * w;
      } else if (way === 2) { q[A.tilt] -= 0.06 * w; q[A.hr] += 0.03 * w; q[A.lo] += 0.08 * w; }
    }
    if (this.hold > 0) { const h = this.hold; for (const [k, t] of [[A.la, 0.72], [A.ra, 0.72], [A.lo, 0.12], [A.ro, 0.12], [A.le, 1.55], [A.re, 1.55]]) q[k] = lerp(q[k], t, h); }
    this.watch(dt, ball, mood);
    if (!mood) q[A.lean] -= CHIN.leans * this.chin3[0] * (1 - 0.5 * run);
    // (his head is still while his shoulders swing: figure.js turns it with them by 0.4 of their turn)
    // (the shoulders come after the head, a moment later and a little of the way)
    this.follows += (0.16 * this.see * (1 - 0.6 * run) - this.follows) * part(dt, 0.13); q[A.turn] += this.follows;
    q[A.look] = this.see - 0.34 * q[A.turn]; q[A.nod] = this.nod - q[A.lean] * 0.45;
    // (his hips go up and down with every step, his head hardly: the neck takes a part of it back)
    this.steady += ((mood || this.lies || this.rise < 9 ? 0 : 1) - this.steady) * part(dt, 0.08); this.j.bob = this.steady * (0.018 * run - 0.005 * walk) * beat; this.breath = breath;
  }

  /** Where he looks: sets see (rad from the way he faces) and nod. Who stands watches the ball; who runs looks along his way and at the ball by turns. */
  watch(dt, ball, mood) {
    const bx = ball.x - this.x, by = (ball.y - this.y) / KY, far = Math.hypot(bx, by), own = ball.mode === `foot${this.i}`, his = own || ball.to === this.i, closing = dt > 0 ? (this.farWas - far) / dt : 0; this.farWas = far;
    let to = far > 0.6 ? wrap(Math.atan2(by, bx) - this.a) : 0;
    // (a ball right behind him: over the shoulder he looks over already, not round to the other and back)
    if (Math.abs(to) > 2.3) to = this.seeSide * Math.abs(to); else if (Math.abs(to) > 0.2) this.seeSide = Math.sign(to);
    const runs = this.v > EYES.runs && !(this.guard > 0.5);
    const comes = !own && far < 30 && (his || closing > 7);
    if (!runs || (mood && mood !== 'cheer' && mood !== 'sad') || (comes && far < 18)) { this.eyes = 1; this.eyeT = Math.max(this.eyeT, 0.35); }     // it comes to him, or he does something with it: he does not let it out of his eyes
    else if ((this.eyeT -= dt) <= 0) {
      this.eyes = 1 - this.eyes; this.looks += 1;
      const r = (this.seed * 7.31 + this.looks * 0.618034) % 1, T = (own ? EYES.own : EYES)[this.eyes ? 'ball' : 'way']; this.eyeT = lerp(T[0], T[1], r);
    }
    if (this.gk) this.eyes = 1;
    // whom a pass finds looks over his shoulder once, as long as there is time for it, and has his eyes on the ball again long before it is there
    if (ball.to !== this.i) this.told = false;
    else if (!this.told && !mood && !this.gk && far > 9 && closing > 5) { this.told = true; if (far / closing > GLANCE.before) { this.glance = GLANCE.takes; this.over = clamp(to - (to < 0 ? -1.5 : to > 0 ? 1.5 : 1.5 * this.seeSide), -1.15, 1.15); } }
    if (this.glance > 0) this.glance = mood ? 0 : this.glance - dt;
    // his way on the picture, when he runs to the side or backwards: a little towards it
    let way = wrap(this.aim - this.a) + (runs ? clamp(wrap(Math.atan2(this.vy / KY, this.vx) - this.a), -0.7, 0.7) * 0.6 : 0);
    if (Math.abs(way) > 2.6) way = this.waySide * Math.abs(way); else if (Math.abs(way) > 0.2) this.waySide = Math.sign(way);
    const want = clamp(mood === 'sad' ? 0 : this.stare !== null ? this.stare : this.glance > 0 ? this.over : this.eyes ? clamp(to, -EYES.far, EYES.far) : way, -NECK, NECK);
    // his eyes keep to a place on the pitch, not to his chest: into a turn the head goes first and the body comes after it, and a ball he
    // watches stays in his eyes while he turns under them. From one side to the other always past the front, as a neck does it
    const h = this.head3, had = wrap(this.gaze - this.a), at = clamp(had, -NECK, NECK), top = EYES.top; h[0] = at; if (at !== had) { h[1] = this.turning; h[2] = 0; }
    ease(h, want, this.stare !== null ? 34 : comes ? EYES.now : EYES.quick, dt); if (this.snap) { h[0] = want; h[1] = h[2] = 0; }
    if (Math.abs(h[0] - at) > top * dt && !this.snap) { h[0] = at + Math.sign(h[0] - at) * top * dt; h[1] = clamp(h[1], -top, top); h[2] = 0; }
    this.see = clamp(h[0], -NECK, NECK); this.gaze = this.a + this.see;
    // up at a ball that is higher on the picture than his head, down at one that lies near his feet (or hops there: he does not hop with it)
    const steep = Math.atan2(Math.max(0, (ball.z || 0) - 0.8) * UP - 5, Math.max(2.2, far)), lift = this.chin !== null ? this.chin : mood === 'sad' || mood === 'cheer' || this.stare !== null || this.glance > 0 ? 0 : own && (!mood || mood === 'skill') ? CHIN.own[this.eyes] : !this.eyes ? 0 : steep > 0 ? Math.min(CHIN.high, 1.7 * steep) : Math.max(-0.4, 0.62 * Math.min(0, steep + 0.45));
    if (this.chin !== null || this.snap) this.lift = lift; else this.lift += Math.sign(lift - this.lift) * Math.max(0, Math.abs(lift - this.lift) - CHIN.still);
    this.nod += ((far < 4 || own ? (runs && !this.eyes ? 0.04 : own ? 0.3 : 0.22) : 0.02) - this.nod) * part(dt, 0.11);
  }

  /**
   * How his head is held in the end: j.pitch (up is more), j.roll (clockwise on the picture) and j.sway (loose hair, 1 = pushed to the right), which
   * heads.js draws. Beside where he looks: what the act wants (arched back for a header, hanging after a goal against him), a small nod where his body is stopped
   * (a landing, a stop, a tackle), the chin that goes down in a quick turn, his breath.
   */
  poise(dt, act, u, air, calm) {
    const j = this.j, p = this.p, h = this.head3, kind = act ? act.kind : '', w = kind && kind !== 'sad' && kind !== 'cheer' ? CHIN.quick : CHIN.calm, more = p[A.nod] + 0.45 * p[A.lean] - this.nod;
    const to = clamp(this.lift * (kind === 'header' && u > -0.3 && u < 0.5 ? 0.2 : 1) - (kind === 'cheer' ? 0.4 : 0.8) * Math.sign(more) * Math.max(0, Math.abs(more) - 0.05), CHIN.low, CHIN.high);
    ease(this.chin3, to, w, dt); if (this.snap) { this.chin3[0] = to; this.chin3[1] = this.chin3[2] = 0; }
    const hit = (kind === 'tackle' || kind === 'slide' || kind === 'block' || kind === 'stumble') && u >= 0, down = this.lies && !(this.rise < 9), stops = this.brace > (this.braced ? 0.12 : 0.4);
    if (!calm && !this.snap) { if (this.air > 0.02 && air <= 0.02) knock(this.jolt, 16, -0.11); if (hit && !this.hit) knock(this.jolt, 16, kind === 'stumble' ? 0.1 : -0.08); if (down && !this.down) knock(this.jolt, 16, -0.09); if (stops && !this.braced) knock(this.jolt, 16, -0.07); }
    this.air = air; this.hit = hit; this.down = down; this.braced = stops; ease(this.jolt, 0, 16, dt);
    // (his chest opens and shuts towards us as he turns, figure.js opened(), and at the end of his neck his head was dragged along in a jerk: a head has a
    // weight. It follows as fast as a neck can speed it up and stop it again)
    const look = Math.atan2(j.hy, j.hx);
    if (this.snap) { this.looked = this.aimed = look; this.lookV = 0; } else if (dt > 0) {
      const cap = EYES.top + 1.5, d = wrap(look - this.looked), to2 = clamp(wrap(look - this.aimed) / dt, -cap, cap), s = Math.sqrt(2 * EYES.heavy * Math.abs(d - to2 * dt)); this.aimed = look;
      this.lookV = clamp(clamp(clamp(d / dt, to2 - s, to2 + s), this.lookV - EYES.heavy * dt, this.lookV + EYES.heavy * dt), -cap, cap); this.looked = wrap(this.looked + this.lookV * dt); j.hx = Math.cos(this.looked); j.hy = Math.sin(this.looked);
    }
    const v = Math.abs(h[1]), dip = CHIN.dip * smooth((v - 2) / 3.5); this.snap = false;
    j.pitch = clamp(this.chin3[0] + this.jolt[0] - dip + (calm ? 0 : 0.009 * (this.breath || 0)), -0.49, 0.52);
    // into a curve he lays his head a little; who waits or mourns holds it to one side. (Seen from behind his right is ours, from the front it is our left)
    ease(this.side3, calm ? 0 : clamp(act ? 0 : p[A.tilt] * 0.4 * this.run, -0.09, 0.09) + (this.seed - 0.5) * (0.12 * this.idle + (kind === 'sad' ? 0.18 : 0)), 12, dt); j.roll = -j.hy * this.side3[0];
    // (what is near to us goes to the left when he turns clockwise, and the hair stays behind)
    j.sway += ((calm ? 0 : clamp(h[1] / 5 - (this.ax * 0.35) / 60, -1, 1)) - j.sway) * part(dt, 0.045); if (Math.abs(j.sway) < 0.004) j.sway = 0;
  }

  /** Legs do not grow: with a foot planted far from him his hips come down to it, and up again when it has gone. */
  reach(p, dt) {
    const high = p[A.hz];
    for (const s of [LEFT, RIGHT]) {
      const o = FOOT[s], h = p[o[3]], z = p[o[2]] + 0.075 * Math.cos(h) + 0.12 * Math.sin(Math.max(0, h)), f = p[o[0]] - 0.12 * Math.cos(h) + 0.075 * Math.sin(h) - p[A.hf], r = p[o[1]] - (s ? 0.09 : -0.09) - p[A.hr];
      const d = f * f + r * r, most = LEG * 0.992;
      p[A.hz] = Math.min(p[A.hz], z + Math.sqrt(Math.max(0.05, most * most - d)));
    }
    this.drop = Math.max(high - p[A.hz], this.drop - 2.6 * dt); p[A.hz] = high - this.drop;
  }
}

/* ------------------------------------------------------------------ everybody */

/** The ball: seen by all, so drawn larger than it is; this much of its height over the grass is its own size (m of the pitch). */
const LIFT = 0.4;
/** On the picture the ball runs this far in front of the man who has it (m): in the match it is nearer, inside the drawn feet. */
const LEAD = 1.95;
const TRAIL_V = 17, TRAIL_N = 7;

export class Actors {
  /** reduced() = the system's "reduce motion". */
  constructor({ reduced = () => false } = {}) {
    this.reduced = reduced;
    this.men = Array.from({ length: 2 * N }, (_, i) => new Body(i));
    this.about = {};   // (what a face is told of its man: faces-act.js go)
    this.tick = NaN; this.now = 0; this.party = null; this.poser = null;   // (poser: the scorer who looks at us while the picture is near him)
    this.ball = { x: 0, y: 0, z: 0, X: 0, Y: 0, r: BALL_R, m: ballTurn(), ox: 0, oy: 0, tau: 0.05, held: -1, mode: '', trail: [], side: 1, lead: 0, sx: 0, sy: 0 };
  }

  setTeams(teams) { this.men.forEach((m, i) => { const t = teams[m.side], p = t && t.players[i % N]; if (p) m.wear(p, i); }); }

  /**
   * Something happened (an event of the match, or of its replay): it is seen in the faces of those it goes to. A shot that misses, or is held, or the wood: he who had it,
   * and less so his mates; a save: the keeper lets it out; a ball lost; a penalty in or not. What comes of a goal is an act (cheer, sad), and comes from the frame.
   */
  hear(ev) {
    const M = this.men, a = M[ev.actor], b = M[ev.other], mates = (m, much) => { if (m) for (const o of M) if (o !== m && o.side === m.side && !o.gk && o.mien.seed > 0.35) o.mien.feel(REGRET, much, 0.2 + 0.3 * o.mien.seed, 0.6); };
    if (ev.name === 'miss' && a) { const near = ev.extra < 45; a.mien.feel(REGRET, near ? 0.95 : 0.75, 0.12, near ? 1.4 : 0.9); if (near) mates(a, 0.45); }
    if ((ev.name === 'post' || ev.name === 'bar') && a) { a.mien.feel(REGRET, 1, 0.1, 1.5); mates(a, 0.6); }
    if ((ev.name === 'catch' || ev.name === 'parry') && ev.extra === 1) { if (a) a.mien.feel(SHOUT, 0.7, 0.45, 0.35); if (b && b.side !== (a ? a.side : -1)) { b.mien.feel(REGRET, 0.85, 0.2, 1.1); } }
    if (ev.name === 'steal' && b) b.mien.feel(REGRET, 0.4, 0.2, 0.4);
    if (ev.name === 'pkin') { if (a) a.mien.feel(JOY, 1, 0.12, 1.6); if (b) b.mien.feel(REGRET, 0.8, 0.2, 1.3); }
    if (ev.name === 'pkno') { if (a) a.mien.feel(REGRET, 1, 0.12, 1.8); if (b) b.mien.feel(JOY, 1, 0.3, 1.5); }
  }

  /** The state for the frame f; now in ms. A frame that is drawn again changes nothing. */
  update(f, now) {
    let dt = (f.tick - this.tick) / 60;
    const cut = !(dt >= 0) || dt > 0.4 || (f.phase === 'ready' && this.phase !== 'ready' && this.phase !== undefined);
    if (cut) { this.men.forEach((m, i) => m.place(f.players[i])); this.party = null; this.ball.mode = ''; dt = 0; }
    this.tick = f.tick; this.phase = f.phase; this.now = now;
    for (const m of this.men) if (m.late && (cut || f.phase === 'ready' || m.unseen)) m.dress();
    if (!cut && dt === 0) return;
    this.celebrate(f, dt, cut);
    this.ball.to = f.ball.owner < 0 && f.ball.to >= 0 ? f.ball.to : -1;     // whose pass it is
    this.space(f, dt, cut);
    for (const m of this.men) this.move(m, f, dt, cut);
    this.follow(f, dt, cut);
    for (const m of this.men) this.finish(m, f, dt, cut);
  }

  /* ---------------------------------------------------------------- where they stand on the picture */

  /**
   * Bodies are drawn nearly four times as large as they are: men who stand shoulder to shoulder in the match are drawn apart, so
   * that one can be told from the other - beside each other rather than behind. Whoever has the ball stays where he is, whoever
   * plays at it nearly so. Each keeps the side he is on: nobody hops from left to right because two are level.
   */
  space(f, dt, cut) {
    const P = this.men.map((m) => this.spot(m.i, f)), RX = 3, RY = 2.7, FAR = 2.4, soft = cut ? 1 : 0.5, M = this.men;
    for (const m of M) {
      const k = P[m.i].act && P[m.i].act.kind, back = cut ? 0 : Math.exp(-dt / 0.45);
      if (cut) m.ox = m.oy = 0;
      m.firm = f.ball.owner === m.i ? 0 : k && (AT_BALL.has(k) || k === 'dive') ? 0.2 : m.gk ? 0.4 : f.ctl[m.side] === m.i ? 0.25 : 1;
      m.tx = m.ox * back; m.ty = m.oy * back;
    }
    for (let go = 0; go < (cut ? 6 : 3); go++) for (let i = 0; i < P.length; i++) for (let k = i + 1; k < P.length; k++) {
      const a = M[i], b = M[k], dx = P[k].x + b.tx - P[i].x - a.tx, dy = P[k].y + b.ty - P[i].y - a.ty;
      if (dx > RX || dx < -RX || dy > RY || dy < -RY) continue;
      const x = dx / RX, y = dy / RY, d = Math.hypot(x, y), w = a.firm + b.firm;
      if (d >= 1 || !w) continue;
      // (level and at the same spot: the one with the lower number goes left)
      const ex = d > 0.05 ? x / d : 1, ey = d > 0.05 ? y / d : 0, g = ((1 - d) * soft) / Math.max(1, w);
      a.tx -= ex * g * RX * a.firm; a.ty -= ey * g * RY * a.firm; b.tx += ex * g * RX * b.firm; b.ty += ey * g * RY * b.firm;
    }
    // nobody stands in front of the ball for long, as we see it: who does is drawn a step to the side, the one he goes to
    const B = this.ball, own = f.ball.owner, CLEAR = 2.1;
    if (!cut && B.mode[0] !== 'h' && (own >= 0 || Math.hypot(f.ball.vx, f.ball.vy) < 9)) for (const m of M) {
      const dx = P[m.i].x + m.tx - B.x, dy = P[m.i].y + m.ty - B.y;
      if (m.i === own || Math.abs(dx) >= CLEAR || dy < 0.7 || dy > 6.3) { m.aside = 0; continue; }
      if (!m.aside) m.aside = dx + 0.12 * (P[m.i].vx - (own >= 0 ? P[own].vx : f.ball.vx)) < 0 ? -1 : 1;
      m.tx += (m.aside * CLEAR - dx) * 0.5 * Math.max(0.5, m.firm);
    }
    // he goes there as a man sidesteps, he does not jump
    for (const m of M) {
      const l = Math.hypot(m.tx, m.ty), far = l > FAR ? FAR / l : 1, dx = m.tx * far - m.ox, dy = m.ty * far - m.oy, d = Math.hypot(dx, dy), g = cut || !d ? 1 : Math.min(part(dt, 0.09), (ASIDE_V * dt) / d);
      m.ox += dx * g; m.oy += dy * g;
    }
  }

  /**
   * After a goal the match stands still and everybody has an act: `cheer` or `sad`. As long as nobody moves the men (a story
   * does), they do it themselves here: the scorer runs to the corner, his team-mates after him.
   */
  celebrate(f, dt, cut) {
    if (this.poser) { this.poser.stare = null; this.poser = null; }
    if (f.phase !== 'goal' || f.story) { this.party = null; return; }
    if (!this.party) {
      const last = f.goals[f.goals.length - 1], k = f.players.findIndex((p) => p.act && p.act.kind === 'cheer' && !p.act.v), who = k >= 0 ? k : last && last.slot >= 0 ? last.side * N + last.slot : -1;
      if (who < 0) { this.party = { who: -1, t: 0 }; return; }
      const s = f.players[who], x1 = s.x > FIELD.w / 2 ? FIELD.w : 0, up = s.y < FIELD.h / 2;
      const tx = x1 ? x1 - 13 : 13, ty = up ? Math.max(9, s.y - 17) : Math.min(FIELD.h - 9, s.y + 17);
      this.party = { who, t: 0, tx: Math.abs(s.x - tx) < 26 ? lerp(s.x, tx, 0.8) : s.x + (x1 ? 1 : -1) * 14, ty, p: f.players.map((p) => ({ x: p.x, y: p.y, vx: 0, vy: 0, dir: p.dir })) };
    }
    const g = this.party;
    if (g.who < 0) return;
    g.t += dt;
    const kind = hash(`joy${f.goals.length}${g.who}`) % 5, sc = g.p[g.who], stop = kind === 2 ? 1.05 : 1.2;
    f.players.forEach((p, i) => {
      const o = g.p[i];
      if (p.x !== o.fx || p.y !== o.fy) { if (o.fx !== undefined && Math.hypot(p.x - o.fx, p.y - o.fy) > 0.01) o.led = true; o.fx = p.x; o.fy = p.y; }
      const mate = Math.floor(i / N) === Math.floor(g.who / N) && i % N !== N - 1;
      if (f.face && i === g.who) { o.round = Math.min(1, (o.round || 0) + dt / TURNS_S); this.poser = this.men[i]; this.poser.stare = clamp(wrap(Math.PI / 2 - this.poser.a), -1.25, 1.25); }     // (the picture goes near him: he turns round to us, over his side, his eyes first)
      let tx = o.x, ty = o.y, top = 0;
      if (i === g.who) { if (g.t < stop) { tx = g.tx; ty = g.ty; top = 7.6; } }
      else if (mate) {
        // (beside him and behind him)
        const n = i % N, w = g.who % N, k = n < w ? n : n - 1, d = Math.hypot(sc.x - o.x, sc.y - o.y), a = [3.2, 6.22, 1.15, 2, 1.57][k % 5], beside = k < 2 ? 4.7 : 6;
        // (to where he will be, not to where he is)
        if (g.t > 0.1 + 0.04 * n) { tx = sc.x + sc.vx * 0.5 + Math.cos(a) * beside; ty = sc.y + sc.vy * 0.5 + Math.sin(a) * beside * 0.8; top = d > 12 ? 13 : d > 5 ? 10.5 : 6; }
      } else if (Math.floor(i / N) !== Math.floor(g.who / N) && i % N !== N - 1 && (i % 3) === 0 && g.t > 0.7) { tx = o.x + (FIELD.w / 2 > o.x ? 3 : -3); ty = o.y; top = 1.3; }
      const dx = tx - o.x, dy = ty - o.y, d = Math.hypot(dx, dy), want = Math.min(top, d * 4), a = part(dt, 0.16);
      o.vx += ((d > 0.05 ? (dx / d) * want : 0) - o.vx) * a; o.vy += ((d > 0.05 ? (dy / d) * want : 0) - o.vy) * a;
      o.x += o.vx * dt; o.y += o.vy * dt;
      const sp = Math.hypot(o.vx, o.vy); if (sp > 0.7) o.dir = Math.atan2(o.vy, o.vx); else if (mate && i !== g.who) o.dir = Math.atan2(sc.y - o.y, sc.x - o.x); else if (i === g.who && g.t > stop) { if (o.left === undefined) o.left = Math.cos(o.dir) < 0; const u = smooth(o.round || 0), a = -1.39 + 2.78 * u; o.dir = o.left ? Math.PI - a : a; }   // (his back and his number to us: the user's "골시 뒷모습 보이게", 2026-12-23)
    });
  }

  /** Where man i is drawn, and how fast he goes there. */
  spot(i, f) {
    const p = f.players[i], g = this.party && this.party.p && this.party.p[i];
    return g && !g.led ? { x: g.x, y: g.y, vx: g.vx, vy: g.vy, dir: g.dir, act: p.act } : p;
  }

  /* ---------------------------------------------------------------- one man */

  move(m, f, dt, cut) {
    const s = this.spot(m.i, f), sure = s.act && s.act.kind ? s.act : null;
    // a dive the match knows nothing of: he lies where he landed, and runs back to his place when he is up again
    if (m.pin && (f.phase === 'ready' || cut || (sure && sure.kind !== 'sad' && sure.kind !== 'cheer') || (f.phase !== 'goal' && !m.guess && !m.lies && m.rise >= 9))) { m.bx = m.pin.x - s.x - m.ox; m.by = m.pin.y - s.y - m.oy; m.pin = null; }
    if (m.bx || m.by) { const l = Math.hypot(m.bx, m.by), k = cut || l < 0.02 ? 0 : Math.max(0, 1 - (5.5 * dt) / l); m.bx *= k; m.by *= k; }
    const x = m.pin ? m.pin.x : s.x + m.ox + m.bx, y = m.pin ? m.pin.y : s.y + m.oy + m.by, dx = x - m.x, dy = y - m.y, moved = cut ? 0 : Math.hypot(dx, dy);
    if (!cut && moved > 2.5 + 16 * dt) { m.place(s); }
    m.x = x; m.y = y;
    if (dt > 0 && moved <= 2.5 + 16 * dt) {
      const k = part(dt, 0.03);
      m.vx += (dx / dt - m.vx) * k; m.vy += (dy / dt - m.vy) * k;
      // (what he feels is how the match moves him, not that he is drawn a step aside; and never more than a man can bear)
      const j = part(dt, 0.05), sx = s.vx || 0, sy = s.vy || 0, gx = (sx - m.sx) / dt, gy = (sy - m.sy) / dt, g = Math.min(1, 60 / (Math.hypot(gx, gy) || 1)); m.ax += (gx * g - m.ax) * j; m.ay += (gy * g - m.ay) * j; m.sx = sx; m.sy = sy;
    }
    m.moved = moved > 2.5 + 16 * dt ? 0 : moved;
    // what the match says he does
    // (who is in the air or on the way down when the goal is given lands first, and mourns then)
    const last = m.act, lands = sure && (sure.kind === 'sad' || sure.kind === 'cheer') && last && (last.kind === 'dive' || last.kind === 'fall' || last.kind === 'slide') && m.t + dt < last.len;
    const act = lands ? { ...last, t: m.t + dt } : sure ? (m.guess = null, sure) : m.gk ? this.foresee(m, f, dt) : null, key = act ? act.kind : '', again = act && m.act && act.kind === m.act.kind && act.t < m.t - 0.02;
    if (key !== (m.act ? m.act.kind : '') || again) this.begin(m, act, f);
    m.act = act; m.t = act ? act.t : 0;
    if (!act && m.lies && m.rise >= 9) { m.wait += dt; if (m.wait > LIES_S || Math.hypot(m.vx, m.vy) > 1.2 || f.phase === 'ready') { m.lies = false; m.rise = 0; m.name = 'getup'; m.left = false; m.dive = null; m.cut = true; m.tau = 0.09; } }
    if (m.rise < 9) { m.rise += dt; if (m.rise >= RISE_S) { m.rise = 9; m.cut = true; m.tau = 0.09; m.name = ''; } }
    // he turns there over several frames; in a kick or a tackle towards what he does
    let want = facing(s.dir); m.aim += wrap(want - m.aim) * part(dt, 0.045);
    if (act && m.turnTo) { const d = wrap(facing(act.dir) - want); want += clamp(d, -m.turnTo, m.turnTo); }
    if (m.dive) want = m.dive.a;
    if (!act && !m.gk) want += toUs(want) * (1 - m.run) * (1 - m.sideways);
    if (m.level) {
      const g = m.rise < 9 ? m.rise / RISE_S : key === 'getup' ? partOf(act) : key === 'slide' ? clamp((partOf(act) - 0.6) / 0.4, 0, 1) : 0, most = lerp(m.level, Math.PI, g * g);
      want = m.levelAt + clamp(wrap(want - m.levelAt), -most, most);
      if (!act && !m.lies && m.rise >= 9) m.level = 0;
    }
    const d = wrap(want - m.a), was = m.a, top = (key === 'stumble' ? 8 : m.dive || (act && m.turnTo) ? 17 : 13) * dt;
    m.a += clamp(d * part(dt, m.dive || (act && m.turnTo) ? 0.045 : 0.062), -top, top);
    m.turning += ((dt > 0 ? wrap(m.a - was) / dt : 0) - m.turning) * part(dt, 0.06);
    m.ca = Math.cos(m.a); m.sa = Math.sin(m.a);
    const af = m.ca * m.ax + m.sa * m.ay;
    m.brace += (clamp((-af - 8) / 24, 0, 1) * clamp(Math.hypot(m.vx, m.vy) / 3, 0, 1) - m.brace) * part(dt, 0.05); if (!(m.brace >= 0)) m.brace = 0;
    // how he waits: a keeper on his toes when the ball is near, a defender with his knees bent
    const b = f.ball, live = f.phase === 'play' || f.phase === 'pens' || f.phase === 'ready', goalX = m.side ? FIELD.w : 0, near = Math.hypot(b.x - goalX, b.y - FIELD.h / 2), dist = Math.hypot(b.x - m.x, b.y - m.y), theirs = b.owner >= 0 ? Math.floor(b.owner / N) !== m.side : true;
    const guard = m.gk && live && b.owner !== m.i ? clamp((62 - near) / 26, 0.15, 1) : 0, alert = !m.gk && live && f.phase !== 'ready' && dist < 26 ? (theirs ? 1 : 0.45) * clamp((26 - dist) / 10, 0, 1) : 0;
    m.guard += (guard - m.guard) * part(dt, 0.18); m.alert += (alert - m.alert) * part(dt, 0.2);
    const waits = !m.gk && !act && m.v < STANDS && b.owner !== m.i && (f.phase === 'ready' || f.phase === 'over' || dist > 40) && f.ctl[m.side] !== m.i ? 1 : 0; m.idle += (waits - m.idle) * part(dt, waits ? 0.3 : 0.08); if (cut) m.idle = waits;
    // (of those who are steered the match says how much breath they have left)
    const spent = f.ctl[m.side] === m.i && f.sta ? clamp((0.35 - f.sta[m.side]) / 0.3, 0, 1) : 0; m.tired += (spent - m.tired) * part(dt, 0.4);
    m.hold += ((m.gk && this.holds(m, f) ? 1 : 0) - m.hold) * part(dt, 0.07);
    if (m.gk) {
      // he is set when somebody is about to shoot, and hops into it as the ball leaves the boot
      const foe = b.owner >= 0 && Math.floor(b.owner / N) !== m.side ? f.players[b.owner].act : null, threat = live && near < 48 && ((foe && (foe.kind === 'charge' || KICKS.has(foe.kind))) || (b.owner < 0 && (m.side ? b.vx : -b.vx) > 14)) ? 1 : 0;
      if (threat && b.owner < 0 && !m.shotAt) m.hop = 1; m.shotAt = threat && b.owner < 0;
      m.set += (threat - m.set) * part(dt, threat ? 0.05 : 0.3); m.hop = Math.max(0, m.hop - dt / 0.2);
    }
    if (cut) { m.guard = guard; m.alert = alert; m.hold = this.holds(m, f) ? 1 : 0; }
  }

  /**
   * A keeper sees a shot coming: he goes for it while it is on its way. (The match may know his act only when the ball is there, and
   * says nothing at all of a dive that comes too late: then he was beaten, and lies where he landed.)
   */
  foresee(m, f, dt) {
    const b = f.ball, G = m.guess; m.wx = 0;
    if (G) { const was = G.t; G.t += dt; if (was <= G.hit && G.t > G.hit) m.pin = { x: m.x, y: m.y }; if (G.t < G.len && f.phase !== 'ready') return G; m.guess = null; return null; }
    if (f.phase !== 'play' && f.phase !== 'pens' || b.owner >= 0 || m.lies || m.rise < 9 || (m.side ? b.vx : -b.vx) < 10) return null;
    const t = (m.x - b.x) / b.vx; if (t <= 0 || t > SEES_S) return null;
    const near = Math.max(0, t - 1.5 / Math.abs(b.vx));
    const y = b.y + b.vy * t, z = Math.abs(b.z + b.vz * t - 4.9 * t * t), gy = b.y + (b.vy * ((m.side ? FIELD.w : 0) - b.x)) / b.vx, side = y - m.y;
    if (gy < FIELD.gy0 - 1.6 || gy > FIELD.gy1 + 1.6 || z > FIELD.bar + 0.7 || Math.abs(side) > 9) return null;
    if (Math.abs(side) > STANDING) return (m.guess = { kind: 'dive', t: Math.max(0, SEES_S - t), len: 0.8, hit: SEES_S, dir: side > 0 ? Math.PI / 2 : -Math.PI / 2, v: z * 10 });
    // to his body: the hands go up to it
    const q = raised(b.x + b.vx * near, b.y + b.vy * near, z + 0.11); m.wx = smooth(1 - near / SEES_S); m.hx = q[0]; m.hy = q[1] - LIFT * Math.exp(-z / 0.5); m.hz = (z * UP + 0.55) / (KZ * m.u);
    return null;
  }

  /** A keeper has the ball in his hands inside his box, until he plays it with his foot. */
  holds(m, f) {
    if (!m.gk || f.ball.owner !== m.i) return false;
    const x = m.side ? FIELD.w - m.x : m.x, a = f.players[m.i].act;
    return x < FIELD.boxX + 2 && m.y > FIELD.boxY0 - 2 && m.y < FIELD.boxY1 + 2 && !(a && KICKS.has(a.kind));
  }

  /** A new act begins, or the old one is over (act = null). */
  begin(m, act, f) {
    const down = m.lies, before = m.name;
    // (bf, hx: where his boot and his hands go. A screen that stood still for a moment may see an act only after its contact:
    // then they are found at once, not left without a number - he vanished for good)
    m.cut = true; m.turnTo = 0; m.left = false; m.jump = 0; m.bf = undefined; if (act) m.hx = undefined; if (act || !down) m.dive = null; m.lies = false;
    if (!act) { m.tau = OUT_OF; if (down) { m.left = m.wasLeft; m.lies = true; m.wait = 0; } else m.name = ''; return; }
    m.rise = 9; m.tau = INTO[act.kind] || 0.07; m.name = act.kind;
    if (FLAT[act.kind]) { m.level = FLAT[act.kind]; m.levelAt = Math.abs(m.ca) < 0.15 ? (m.i & 1 ? Math.PI : 0) : m.ca > 0 ? 0 : Math.PI; } else if (act.kind === 'getup') { if (!m.level) { m.level = FLAT.fall; m.levelAt = m.ca > 0 ? 0 : Math.PI; } } else m.level = 0;
    // (an act's v is the height of the ball in tenths of a metre; for a trick or a celebration, which one)
    const b = f.ball, br = m.R(b.x, b.y), v = (act.v || 0) / 10, kick = KICKS.has(act.kind) || act.kind === 'punt';
    if (kick || act.kind === 'charge') {
      m.turnTo = act.kind === 'pass' ? 1.0 : 1.4;
      // the leg that is free swings; with both down, his better one; a leg held back for the shot is the one that shoots
      const best = m.look.left ? LEFT : RIGHT, on = m.feet.map((o) => o.on), leg = before === 'charge' ? (m.wasLeft ? LEFT : RIGHT) : act.kind === 'punt' || act.kind === 'charge' || on[0] === on[1] ? best : on[0] ? RIGHT : LEFT, stand = 1 - leg, ft = m.feet[stand];
      m.left = m.wasLeft = leg === LEFT;
      // the other one carries him: it is at the beginning of its time on the ground, or gets there before the boot meets the ball
      if (kick) { const at = ft.on ? clamp(0.16 - ft.f * 0.5, 0.02, 0.3) : 0.04; m.ph = at - stand * 0.5 + 1; if (!ft.on) ft.rush = Math.max(0.03, (act.hit - act.t) * 0.7); }
    }
    if (act.kind === 'trap') { m.name = v > 1.1 ? 'chest' : v > 0.5 ? 'thigh' : 'trap'; m.left = m.meet ? m.meet.left : br < 0; }
    if (act.kind === 'catch') m.name = v > 1.7 ? 'catchHigh' : v > 0.55 ? 'catchMid' : 'catchLow';
    if (act.kind === 'parry') m.left = br < 0;
    if (act.kind === 'tackle' || act.kind === 'block') { m.turnTo = act.kind === 'tackle' ? 1.5 : 0; m.left = br < 0; }
    if (act.kind === 'slide') { m.turnTo = 1.5; m.left = (hash(`sl${m.i}`) & 1) === 1; }
    if (act.kind === 'throw') { m.turnTo = 1.2; m.left = m.look.left; }
    if (act.kind === 'header') { m.turnTo = 0.9; m.jump = clamp((UP * (Math.max(v, b.z) + 0.11) - KZ * m.u * 1.44) / (KZ * m.u), 0.06, 0.6); }
    if (act.kind === 'punch') m.jump = clamp((UP * (Math.max(v, b.z) + 0.11) - KZ * m.u * 1.72) / (KZ * m.u), 0.04, 0.45);
    if (act.kind === 'catch' && v > 1.9) m.jump = clamp((UP * (v + 0.11) - KZ * m.u * 1.78) / (KZ * m.u), 0, 0.45);
    if (act.kind === 'stumble') {
      // (whose ball was won by a tackle goes down every other time)
      m.left = br > 0; if (f.events.some((e) => e.name === 'steal' && e.extra === 1 && e.other === m.i && f.tick - e.tick < 8 && e.n % 2)) m.name = 'tumble';
    }
    if (act.kind === 'cheer') m.name = this.joy(m, f, act.v || 0);
    if (act.kind === 'sad') m.name = m.gk ? 'sit' : ['hips', 'head', 'bent', 'slump'][(hash(`sad${f.goals.length}`) + m.i) % 4];
    m.wasLeft = m.left;
    if (act.kind === 'dive') {
      // the way he goes, but laid out on the picture: along our line of sight a man who flies is only a head, so he lies no steeper than
      // this into the field (towards us less than away from us). Whichever side of him is up, it is the one we and the field see
      const home = m.side ? Math.PI : 0, off = wrap(act.dir - home), back = Math.abs(off) > 2.1, o = back ? wrap(off - Math.PI) : off, most = Math.sin(act.dir) > 0 ? 0.57 : 0.8;
      const lies = home + (back ? Math.PI : 0) + clamp(o, -most, most), seen = (a) => Math.cos(a - home) + 0.6 * Math.sin(a), l = lies + Math.PI / 2, r = lies - Math.PI / 2;
      m.left = m.wasLeft = seen(l) > seen(r); m.name = v > 1.5 ? 'diveHigh' : v > 0.55 ? 'diveMid' : 'diveLow'; m.dive = { a: m.left ? l : r };
    }
  }

  /** How this man is glad: v = 0 the scorer. The same goal looks the same on every screen. */
  joy(m, f, v) {
    const h = hash(`joy${f.goals.length}${m.i}`);
    return v === 0 ? ['wings', 'sky', 'knees', 'fist', 'arms'][h % 5] : m.gk ? 'fist' : ['arms', 'fist', 'hug', 'arms'][h % 4];
  }

  /* ---------------------------------------------------------------- the ball */

  /** Where the ball is drawn: with the man who has it at his boot, else where the match has it. In a keeper's gloves: carry(). */
  follow(f, dt, cut) {
    const b = f.ball, B = this.ball, own = b.owner, m = own >= 0 ? this.men[own] : null, v = Math.hypot(b.vx, b.vy);
    if (m && this.holds(m, f)) { B.trail.length = 0; B.fast = 0; return; }
    let x = b.x, y = b.y;
    if (m) {
      const p = f.players[own], c = Math.cos(p.dir), s = Math.sin(p.dir), run = clamp(m.v / 5, 0, 1), foot = m.look.left ? -1 : 1;
      // a touch every double step: it runs away from his boot and he catches up with it
      const beat = frac(m.ph + 0.06 + (foot > 0 ? 0.5 : 0)), touch = (beat < 0.22 ? smooth(beat / 0.22) : 1 - (beat - 0.22) / 0.78) * 0.7 - 0.3;
      const kicking = p.act && KICKS.has(p.act.kind), want = lerp(1.32, LEAD, run) + (kicking ? 0 : touch * run), along = (b.x - p.x) * c + (b.y - p.y) * s, lead = Math.max(0, want - along);
      B.lead += (lead - B.lead) * part(dt, 0.05); if (cut) B.lead = lead;
      // going up the picture he would hide it: it runs beside his better foot
      const up = Math.max(0, -s), beside = 1.15 * up * up * foot + (m.name === 'skill' ? Math.sin((p.act ? p.act.t / p.act.len : 0) * TAU * 1.5) * 0.55 * foot : 0);
      B.side += (beside - B.side) * part(dt, 0.07); if (cut) B.side = beside;
      x += c * B.lead - s * B.side; y += s * B.lead + c * B.side;
    }
    this.put(m ? `foot${own}` : 'free', x, y, b.z, m ? 0.055 : clamp(1.4 / Math.max(1, v), 0.04, 0.11), dt, cut, b);
    // a hard ball leaves a trail as long as it is nobody's
    const T = B.trail;
    if (cut || m || v < TRAIL_V * 0.75) T.length = 0; else { T.push([B.X, B.Y]); if (T.length > TRAIL_N) T.shift(); }
    B.fast = m ? 0 : clamp((v - TRAIL_V) / 8, 0, 1);
  }

  /** The ball with a keeper: at his chest in both arms, in his stretched hands after a dive, in one hand for the throw, falling to his boot for the punt. */
  carry(m, f, dt, cut) {
    const act = m.act, kind = act ? act.kind : '', j = m.j, J = JOINT, u = m.u, X = (k) => j.x[k], Y = (k) => j.y[k], G = (k) => KZ * u * j.z[k];
    let x = lerp(X(J.HIPS), X(J.CHEST), 0.72) + j.fx * u * 0.25, y = lerp(Y(J.HIPS), Y(J.CHEST), 0.72) + j.fy * u * 0.25, h = lerp(G(J.HIPS), G(J.CHEST), 0.72);
    const at = (px, py, ph, w) => { x = lerp(x, px, w); y = lerp(y, py, w); h = lerp(h, ph, w); };
    if (kind === 'dive') at((X(J.LH) + X(J.RH)) / 2, (Y(J.LH) + Y(J.RH)) / 2, (G(J.LH) + G(J.RH)) / 2, 1 - smooth((act.t - act.hit - 0.12) / 0.4));
    if (kind === 'throw') { const k = m.left ? J.LH : J.RH; at(X(k), Y(k) - 0.35, G(k), smooth(act.t / (act.hit * 0.45))); }
    if (kind === 'punt') { const px = m.X(0.46, 0.05), py = m.Y(0.46, 0.05), ph = 0.42 * KZ * u; at(px, py - ph, ph, smooth((act.t / act.hit - 0.2) / 0.8)); }
    // back from the picture to the plan: that point of the grass, that height over it (raised() of view/camera.js undone)
    const z = Math.max(0, h / UP - 0.11), gy = y + UP * (z + 0.11) + LIFT * Math.exp(-z / 0.5), gx = x - (raised(x, 0, z + 0.11)[0] - x);
    this.put(`hold${m.i}`, gx, gy, z, kind === 'dive' ? 0.03 : 0.07, dt, cut, f.ball);
  }

  /**
   * The boot (the forehead) goes to the ball as far as a leg can; what is missing the ball comes to meet it, over the last
   * pictures before the contact. `at` = the joint that plays it, `gap` = how far from it the middle of the ball belongs.
   */
  bring(m, act, u, at, gap) {
    if (!(u > -0.6) || u > 0) return;
    const B = this.ball, w = smooth((u + 0.6) / 0.55), d = facing(act.dir), c = Math.cos(d), s = KY * Math.sin(d), l = Math.hypot(c, s) || 1, low = at === JOINT.HEAD ? 0 : BALL_R * 0.55 * Math.exp(-B.z / 0.5);
    const bx = B.x - B.sx, by = B.y - B.sy, gx = m.j.x[at] + (c / l) * gap - (B.X - B.sx), gy = m.j.y[at] + (s / l) * gap - low - (B.Y - B.sy), far = Math.hypot(gx, gy);
    if (far > 4) return;
    const k = far > 2 ? 2 / far : 1, X = B.X - B.sx, Y = B.Y - B.sy; B.sx = gx * k * w; B.sy = gy * k * w; B.x = bx + B.sx; B.y = by + B.sy; B.X = X + B.sx; B.Y = Y + B.sy;
  }

  /** The ball at (x, y), its underside z over the grass. mode = who has it: when that changes it goes over there from where it was. */
  put(mode, x, y, z, tau, dt, cut, b) {
    const B = this.ball;
    if (mode !== B.mode) {
      const near = B.mode && !cut && Math.hypot(B.x - x, B.y - y) < 7;
      B.ox = near ? B.x - x : 0; B.oy = near ? B.y - y : 0; B.oz = near ? B.z - z : 0; B.tau = tau; B.mode = mode; B.sx = B.sy = 0;
    } else { const k = Math.exp(-dt / B.tau), g = cut ? 0 : Math.exp(-dt / 0.05); B.ox *= k; B.oy *= k; B.oz *= Math.exp(-dt / Math.max(B.tau, mode === 'free' ? 0 : 0.07)); B.sx *= g; B.sy *= g; }
    x += B.ox + B.sx; y += B.oy + B.sy; z = Math.max(0, z + B.oz);
    const q = raised(x, y, z + 0.11), Y = q[1] - LIFT * Math.exp(-z / 0.5);
    if (!cut && dt > 0) {
      const air = clamp(z / 0.4, 0, 1), v = Math.hypot(b.vx, b.vy), held = mode[0] === 'h';
      // on the grass it rolls as far as it goes; in the air it turns as it was struck
      const angle = held ? 0 : lerp(Math.hypot(x - B.x, y - B.y) / BALL_R, (v * 0.22 + 4) * dt, air); rollBall(B.m, (q[0] - B.X) * (b.spin && b.spin.back > 0.15 && air > 0.5 ? -1 : 1), Y - B.Y, Math.min(1.1, angle));
    }
    B.x = x; B.y = y; B.z = z; B.X = q[0]; B.Y = Y; B.r = BALL_R * (1 + Math.min(0.34, z * 0.055));
  }

  /* ---------------------------------------------------------------- the whole attitude */

  finish(m, f, dt, cut) {
    const act = m.act, up = m.rise < 9, kind = act ? act.kind : '', meet = act || up || m.lies || cut ? null : this.meets(m, f), name = meet ? meet.name : m.name, q = m.q, B = this.ball;
    if (meet) m.left = m.wasLeft = meet.left; else if (m.meet && !act) { m.cut = true; m.tau = 0.09; }
    if (meet && !m.meet) { m.cut = true; m.tau = 0.05; } m.meet = meet;
    const kick = m.left ? LEFT : RIGHT, u = meet ? meet.u : up ? m.rise / RISE_S : act ? partOf(act) : m.lies ? 1 : 0, show = kind === 'cheer' || kind === 'sad', takes = name ? takesFoot(name) : { kick: false, stand: false };
    // an act that wants the feet has them; a leg held back for a shot only while he stands
    const on = !(kind === 'charge' && m.v > 1.6) && !(show && m.v > 0.9 && name !== 'knees'), was = m.taken || [false, false], jump = m.jump > 0, taken = m.taken = [false, false];
    taken[kick] = jump || (on && takes.kick); taken[1 - kick] = jump || (on && takes.stand && !(KICKS.has(kind) || kind === 'punt' || kind === 'throw'));
    for (const s of [LEFT, RIGHT]) if (was[s] && !taken[s]) { const o = FOOT[s], ft = m.feet[s]; ft.f = m.p[o[0]]; ft.r = m.p[o[1]]; ft.z = Math.max(0, m.p[o[2]]); ft.h = m.p[o[3]]; ft.y = m.p[o[4]]; if (ft.z < 0.02 && Math.abs(ft.f) < 0.5) m.lock(s, ft.f, ft.r, ft.y); else m.raise(s); }
    m.steps(dt, m.moved, taken);
    m.carriage(dt, this.now, B, kind);
    if (name === 'skill') this.trick(m, q, act.t / act.len, act.v || 0);
    else if (show) { const T = { fist: 0.66, wings: 1.2, arms: 0.55, sky: 1.5, knees: 0.9, hug: 1, hips: 2.8, head: 2.6, bent: 2.2, slump: 3, sit: 2.4 }[name], n = name === 'knees' && act.t < 0.75 ? 'arms' : name; if (name === 'knees') { if (n === 'arms') { taken[0] = taken[1] = false; } if (m.was !== n) { m.cut = true; m.was = n; } } lay(n, frac(act.t / T + (act.v ? m.seed : 0)), q); for (const s of [LEFT, RIGHT]) if (!taken[s]) { const o = FOOT[s], ft = m.feet[s]; q[o[0]] = ft.f; q[o[1]] = ft.r; q[o[2]] = ft.z; q[o[3]] = ft.h; q[o[4]] = ft.y; } }
    else if (name) lay(name, u, q, { left: m.left, w: meet ? smooth(1 + u) * 0.85 : kind === 'charge' && !on ? 0.6 : 1 });
    if (KICKS.has(kind) || kind === 'punt') this.boot(m, q, u, act, f);
    if (kind === 'tackle' || kind === 'slide' || kind === 'block' || name === 'trap') this.boot(m, q, u, act, f, true);
    // off the ground
    let air = 0;
    if (jump) { const T = act.hit + 0.3, t = act.t, rise = Math.min(Math.max(0.02, act.hit), 0.26); air = m.jump * (t < act.hit ? Math.sin(Math.max(0, (t - act.hit + rise) / rise) * 1.571) : Math.max(0, Math.cos(((t - act.hit) / 0.3) * 1.571))); if (t > T) air = 0; q[A.hz] += air; const k = smooth(air / 0.12), lift = 0.06 * k; q[A.lf] = lerp(0.02, -0.12, k); q[A.lr] = -0.1; q[A.lz] = air + lift; q[A.lh] = 0.9 * k; q[A.rf] = lerp(0.06, 0.02, k); q[A.rr] = 0.1; q[A.rz] = air + lift * 2.2; q[A.rh] = 0.8 * k; }
    if (name === 'shot' && u > 0 && u < 0.6 && m.v > 3) { const hop = 0.05 * Math.sin((u / 0.6) * Math.PI); q[A.hz] += hop; }
    if (act) m.lies = (kind === 'slide' && act.t > 0.08) || (kind === 'fall' && act.t > 0.12) || (kind === 'dive' && act.t > 0.12) || (kind === 'getup' && u < 0.75);
    // what he was a moment ago runs out into what he is now
    const p = m.p, off = m.off, legs = !GROUND.has(kind) && !m.lies && !up && !jump && name !== 'knees' && name !== 'sit' && name !== 'tumble';
    // (his hips go on from where they would be without reach(): taken from where it had put them they sank a little more with every
    // picture, on a quick screen until he was drawn metres under his own feet and only his shadow was left)
    if (legs) p[A.hz] += m.drop;
    if (cut) { off.fill(0); m.cut = false; } else if (m.cut) { for (let k = 0; k < p.length; k++) off[k] = p[k] - q[k]; m.cut = false; } else { const k = Math.exp(-dt / m.tau); for (let i = 0; i < off.length; i++) off[i] *= k; }
    for (let k = 0; k < p.length; k++) {
      const s = IS_FOOT[k]; if (s >= 0 && !taken[s]) { p[k] = q[k]; off[k] = 0; continue; }
      const v = q[k] + off[k], g = FASTEST[k] * dt; p[k] = cut ? v : clamp(v, p[k] - g, p[k] + g);
    }
    p[A.lz] = Math.max(0, p[A.lz]); p[A.rz] = Math.max(0, p[A.rz]);
    if (legs) m.reach(p, dt); else m.drop = 0;
    for (const s of [LEFT, RIGHT]) if (taken[s]) { const o = FOOT[s], ft = m.feet[s]; ft.f = p[o[0]]; ft.r = p[o[1]]; ft.z = p[o[2]]; ft.h = p[o[3]]; ft.y = p[o[4]]; }
    this.gloves(m, f, act, u, dt, cut);
    m.j.glad = kind === 'cheer' ? 1 : 0;
    solve(p, m.x + m.shx, m.y + m.shy, m.a, m.j, { tall: m.look.tall, wide: m.look.wide, hands: m.handW > 0.01 ? m.hands : null });
    m.poise(dt, act, u, air, this.reduced());
    const o = this.about, own = f.ball.owner, play = f.phase === 'play'; o.act = act; o.effort = m.effort; o.tired = m.tired; o.ready = m.gk && !act ? m.set : 0; o.aims = f.phase === 'pens' && f.ctl.includes(m.i); o.waits = f.phase === 'ready'; o.meets = !!meet; o.near = own === m.i && play ? clamp((46 - Math.hypot((m.side ? 0 : FIELD.w) - m.x, FIELD.h / 2 - m.y)) / 14, 0, 1) : 0; o.turns = Math.abs(m.head3[1]);
    o.open = play && own >= 0 && own !== m.i && !m.gk && Math.floor(own / N) === m.side && Math.hypot(f.ball.x - m.x, f.ball.y - m.y) < 42; m.mien.go(dt, o, this.reduced());
    if (KICKS.has(kind)) this.bring(m, act, u, m.left ? JOINT.LT : JOINT.RT, BALL_R + 0.12); else if (kind === 'header') this.bring(m, act, u, JOINT.HEAD, BALL_R + 0.5);
  }

  /** A ball on its way to this man, almost there: { name (foot, thigh or chest), left, u -1 .. 0 }, else null. */
  meets(m, f) {
    const b = f.ball; if (b.owner >= 0 || b.to !== m.i || m.gk || f.phase !== 'play') return null;
    const v = Math.hypot(b.vx, b.vy), dx = m.x - b.x, dy = m.y - b.y; if (v < 5) return null;
    const along = (dx * b.vx + dy * b.vy) / v, off = Math.abs(dx * b.vy - dy * b.vx) / v, t = (along - 1.1) / v;
    if (along < 0 || off > 2.4 || t > MEETS_S) return null;
    if (m.meet) { m.meet.u = Math.max(m.meet.u, Math.min(0, -t / MEETS_S)); return m.meet; }
    const s = Math.max(0, t), z = Math.max(0, b.z + b.vz * s - 4.9 * s * s);
    return z > 2.2 ? null : { name: z > 1.1 ? 'chest' : z > 0.5 ? 'thigh' : 'trap', left: m.R(b.x + b.vx * s, b.y + b.vy * s) < 0, u: Math.min(0, -t / MEETS_S) };
  }

  /** The boot goes to the ball: at the contact it is there. */
  boot(m, q, u, act, f, still = false) {
    const B = this.ball, o = FOOT[m.left ? LEFT : RIGHT], w = still ? (u <= 0 ? smooth(1 + u) : 1 - smooth(u / 0.55)) : u <= 0 ? smooth((u + 0.42) / 0.42) : 1 - smooth(u / 0.16);
    if (!(w > 0) || Math.hypot(B.x - m.x, B.y - m.y) > 5.5) return;
    if (u <= 0 || still || m.bf === undefined) { const back = BALL_R * 0.98, d = still ? m.a : facing(act.dir), c = Math.cos(d), s = Math.sin(d), l = Math.hypot(c, KY * s) || 1, x = B.x - (c / l) * back, y = B.y - ((KY * s) / l) * back; m.bf = clamp(m.F(x, y), -0.3, 0.8); m.br = clamp(m.R(x, y), -0.45, 0.45); m.bz = clamp((B.z * UP) / (KZ * m.u) + 0.05, 0.03, 0.95); }
    q[o[0]] = lerp(q[o[0]], m.bf, w); q[o[1]] = lerp(q[o[1]], m.br, w); q[o[2]] = lerp(q[o[2]], m.bz, w);
  }

  /** A feint: the shoulders say one thing, the feet another. */
  trick(m, q, t, which) {
    const k = Math.sin(Math.PI * clamp(t, 0, 1)), w = Math.sin(t * TAU * 1.5), s = m.look.left ? -1 : 1;
    if (which % 3 === 2) { q[A.lean] += -0.2 * k; q[A.hz] -= 0.05 * k; q[A.lo] += 0.9 * k; q[A.ro] += 0.9 * k; q[A.tilt] += 0.22 * w * s * k; return; }
    q[A.tilt] += (which % 3 ? 0.42 : 0.3) * w * s * k; q[A.hr] += 0.07 * w * s * k; q[A.turn] += 0.5 * w * s * k; q[A.hz] -= 0.06 * k;
    q[A.lo] = lerp(q[A.lo], 0.95, k); q[A.ro] = lerp(q[A.ro], 0.95, k); q[A.la] *= 1 - 0.6 * k; q[A.ra] *= 1 - 0.6 * k; q[A.le] = lerp(q[A.le], 0.5, k); q[A.re] = lerp(q[A.re], 0.5, k);
  }

  /** The keeper's hands are at the ball: when he holds it, catches it, pushes it away; a body that is too short for it goes after it. */
  gloves(m, f, act, u, dt, cut) {
    const B = this.ball, kind = act ? act.kind : '', has = f.ball.owner === m.i && this.holds(m, f), at = kind === 'dive' || kind === 'catch' || kind === 'parry' || kind === 'punch';
    const free = kind === 'throw' || (kind === 'punt' && act.t > act.hit * 0.3) || (kind === 'dive' && u > 0 && u < 0.6);
    const near = Math.hypot(B.x - m.x, B.y - m.y) < 6, want = !has && at && m.hx === undefined && !near ? 0 : has ? (free ? 0 : 1) : !act && m.wx > 0 ? m.wx : at ? (u <= 0 ? smooth((u + 0.75) / 0.6) : 1 - smooth((u - 0.02) / 0.3)) : 0;
    m.handW += (want - m.handW) * (cut ? 1 : part(dt, want > m.handW ? 0.028 : 0.06));
    if (!has && at && (u <= 0 || m.hx === undefined)) { m.hx = B.X; m.hy = B.Y; m.hz = (B.z * UP + 0.55) / (KZ * m.u); }
    // the dive carries him as far as the ball asks
    const size = { tall: m.look.tall, wide: m.look.wide }, J = JOINT, j = m.j; let sx = 0, sy = 0;
    if (kind === 'header' && u <= 0.02) {
      const J1 = JOINT.HEAD, d = facing(act.dir), c = Math.cos(d), s1 = KY * Math.sin(d), l = Math.hypot(c, s1) || 1, reach = BALL_R + 0.5, w = smooth(1 + u);
      solve(m.p, m.x, m.y, m.a, j, size); sx = clamp(B.X - B.sx - (c / l) * reach - j.x[J1], -1.8, 1.8) * w; sy = clamp(B.Y - B.sy - (s1 / l) * reach - j.y[J1], -1.2, 1.2) * w;
    }
    if (kind === 'dive' && m.hx !== undefined) {
      solve(m.p, m.x, m.y, m.a, j, size);
      const w = u <= 0 ? smooth((u + 0.8) / 0.8) : 1;
      sx = clamp(m.hx - lerp(j.x[J.CHEST], (j.x[J.LH] + j.x[J.RH]) / 2, 0.92), -2.6, 2.6) * w; sy = clamp(m.hy - lerp(j.y[J.CHEST], (j.y[J.LH] + j.y[J.RH]) / 2, 0.92), -3.4, 3.4) * w;
    }
    const k = cut ? 1 : part(dt, kind === 'dive' ? 0.035 : kind === 'header' && u <= 0.02 ? 0.02 : 0.16); if (kind !== 'dive' || u <= 0 || cut) { m.shx += (sx - m.shx) * k; m.shy += (sy - m.shy) * k; }
    if (has) { solve(m.p, m.x + m.shx, m.y + m.shy, m.a, j, size); this.carry(m, f, dt, cut); m.hx = B.X; m.hy = B.Y; m.hz = (B.z * UP + 0.55) / (KZ * m.u); }
    if (m.hx === undefined) m.handW = 0;
    if (m.handW > 0.01) {
      // one glove each side of it
      const rx = -m.sa, ry = KY * m.ca, l = Math.hypot(rx, ry) || 1, g = B.r * (has || kind === 'catch' ? 0.8 : 0.42);
      m.hands.forEach((h, s) => { const d = (s ? g : -g) / l; h.x = m.hx + rx * d; h.y = m.hy + ry * d + 0.12; h.z = m.hz; h.w = m.handW; });
    }
  }

  /* ---------------------------------------------------------------- what is known of the picture */

  /** Is the ball in front of man m, seen from here? */
  before(m) { const B = this.ball; return B.mode === `hold${m.i}` ? Math.sin(m.a) > -0.25 : B.y >= m.y - 0.12; }
  /** The drawn feet on the pitch. */
  footprints(i) { const m = this.men[i], J = JOINT; return [J.LB, J.RB].map((k) => [m.j.x[k], m.j.y[k] + KZ * m.j.u * m.j.z[k]]); }
  /** '' while he stands or runs, else the act and how far it is. */
  saying(i) { const m = this.men[i]; return m.act && m.act.kind !== 'cheer' && m.act.kind !== 'sad' ? `${m.act.kind} ${partOf(m.act).toFixed(1)}` : m.act ? m.act.kind : m.rise < 9 ? `getup ${(m.rise / RISE_S).toFixed(1)}` : ''; }
}
