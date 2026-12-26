// view/actors.js - the fourteen men and the ball between the frames: from where they are and what they do (a frame of the
// match) to how each body stands at this moment (figure.js draws it, moves.js knows the acts). Everything here follows from the
// ground they cover: a foot that is down stays on its spot of the grass until the leg cannot reach it any more, and only then
// steps. Nothing snaps: whatever changes at once in the match is taken over by the body in a few hundredths of a second.

import { personOf } from '../faces.js';
import { Gaze, NECK, chanceOf, ease, look as gaze } from './gaze.js';
import { FIELD, MATCH_SECONDS, N } from '../live-sim.js';
import { UP, raised } from './camera.js';
import { hasFeet, layExtra, layPart, lookOfPart, onGrass, plan, slidesAt, turnsAt } from './cele.js';
import { celeOf, pick } from './cele-list.js';
import { AT, BALL_R, JOINT, KY, KZ, LEG, POSE, UNIT, ballTurn, hash, joints, lifted, lookOf, lowest, poseOf, rollBall, solve } from './figure.js';
import { EFFORT, JOY, Mien, REGRET, SHOUT } from './faces-act.js';
import { STANDS, foot, rested, share, steps, underWay } from './gait.js';
import { headOf, skinOf } from './heads.js';
import { Motion, armsOn, carry, goOver, leap, meet, ownWay, runsOut, spotOf, strike, strikes, through, weigh } from './motion.js';
import { clamp, lay, layOn, partOf, smooth, takesFoot } from './moves.js';
export { share, stride } from './gait.js';

const TAU = Math.PI * 2, wrap = (a) => a - TAU * Math.round(a / TAU), lerp = (a, b, t) => a + (b - a) * t, part = (dt, s) => 1 - Math.exp(-dt / s), frac = (v) => v - Math.floor(v);
/**
 * The way on the picture and the way he faces are two things: the pitch is a plan, he is seen from a raised angle. Turned like
 * this he runs, looks and shoots on the picture exactly where he does on the plan.
 */
export const facing = (dir) => Math.atan2(Math.sin(dir) / KY, Math.cos(dir));

/** On a stage nobody stands in profile: who stands or walks is turned to us by this much (rad), or we would see an arm and no number. */
const toUs = (a) => { const s = Math.sin(a) / 0.5; return Math.sign(Math.cos(a)) * 0.42 * Math.exp(-s * s); };

const A = AT, LEFT = 0, RIGHT = 1;
/**
 * The head on its neck, beside where it turns to (gaze.js): heavy = so fast it gains and loses speed at the most (rad/s2); calm, quick = how briskly the chin goes up
 * and down, by himself and in an act, own, kicks = with the ball at his feet and at the kick (three soft steps of 1/8 s one after the other, slower than the turn: he turns first and lifts his chin after it, the user's
 * "고개 올리거나 내릴때 부자연스러워"); high, low = as far as a head goes; dip = how far the chin goes down in the middle of a quick turn; leans = so much of it his trunk takes:
 * back at a high ball, forward over one at his feet.
 */
const CHIN = { high: 0.5, low: -0.46, calm: 8, quick: 11, own: 12, kicks: 17, dip: 0.06, leans: 0.24, heavy: 170 };
/** Further than this from the chest as it is drawn no head is seen (rad): then the chest takes it along, so fast at the most (rad/s). */
const OWL = 1.4, TAKEN = 10;
/** A body begins to turn no faster than this (rad/s2). */
const SETS_OFF = 80;
/** How long a jump goes up before its ball (s), and down again; is he off the ground now? */
const FALLS_S = 0.3, risesIn = (act) => Math.min(Math.max(0.02, act.hit), 0.26), flies = (act) => !!act && act.t > act.hit - risesIn(act) - 0.01 && act.t < act.hit + FALLS_S;
/** A push that takes such an s as far as `far` before it comes back (e.g. a landing). */
const knock = (s, w, far) => { s[2] += (far * w * w) / 0.2707; };
const FOOT = [[A.lf, A.lr, A.lz, A.lh, A.ly], [A.rf, A.rr, A.rz, A.rh, A.ry]];
/** Nothing of a body goes faster than this by itself (body metres or rad a second): what an act asks for at once, it gets as fast as muscles can. */
const FASTEST = POSE.map((k) => ({ hz: 4.5, hf: 4, hr: 4, lean: 11, tilt: 11, turn: 12, hips: 14, nod: 10, look: 22, la: 15.5, ra: 15.5, lo: 12, ro: 12, le: 19, re: 19, lf: 13, rf: 13, lr: 11, rr: 11, lz: 13, rz: 13, lh: 26, rh: 26, ly: 20, ry: 20, over: 1e6, roll: 1e6, air: 1e6 })[k]);
const IS_FOOT = POSE.map((k) => (/^l[frzhy]$/.test(k) ? 0 : /^r[frzhy]$/.test(k) ? 1 : -1));
const STAND = poseOf();
/** So far (m of his body) his hips come down for a leg in the air, and so fast (m/s) for one that stands. */
const GIVES = 0.07, SINKS = 2.8;

/** How fast a body takes over a new act, and how fast it lets go of an old one (s). */
const INTO = { charge: 0.07, pass: 0.03, long: 0.034, shot: 0.034, finesse: 0.034, volley: 0.04, header: 0.045, trap: 0.045, tackle: 0.045, slide: 0.06, block: 0.045, dive: 0.065, catch: 0.055, parry: 0.04, punch: 0.04, throw: 0.06, punt: 0.05, fall: 0.07, stumble: 0.06, cheer: 0.13, sad: 0.22 };
const OUT_OF = 0.11;
const KICKS = new Set(['pass', 'long', 'shot', 'finesse', 'volley']), GROUND = new Set(['slide', 'fall', 'dive', 'getup']), AT_BALL = new Set(['pass', 'long', 'shot', 'finesse', 'volley', 'header', 'trap', 'tackle', 'slide', 'block']);
/** Getting up after an act that left him on the grass, when the match does not say how (s). */
const RISE_S = 0.42;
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
    this.q = poseOf(); this.p = poseOf(); this.tau = OUT_OF;
    this.feet = [foot(), foot()]; this.tmp = [0, 0, 0]; this.mo = new Motion(); this.put = [0, 0];
    this.mien = new Mien(); this.j.mien = this.mien.w;
    this.hands = [{ x: 0, y: 0, z: 0, w: 0 }, { x: 0, y: 0, z: 0, w: 0 }];
    this.chin3 = new Float64Array(3); this.jolt = new Float64Array(3); this.side3 = new Float64Array(3); this.chin = null;
    this.x = NaN; this.seed = hash(`steps${i}`) % 1000 / 1000; this.eyes = new Gaze(i, this.seed); this.wear({ id: `m${i}` }, i);
  }

  wear(player, i) { this.look = lookOf(player.id || player.name || String(i), i, this.gk); this.way = ownWay(player.id || player.name || String(i), this.look, player.ovr); this.u = UNIT * this.look.tall; this.who = personOf(player.id); this.id = player.id || player.name || String(i); this.mien.seed = hash(`face${this.who || player.id || player.name || i}`) % 1000 / 1000; this.head = headOf(this.who); this.dress(); }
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
    this.ph = this.pace = this.seed; this.dph = 0; this.drop = 0; this.fx = this.fy = 0; this.sx = this.vx; this.sy = this.vy; this.wait = 0; this.wasLeft = false; this.act = null; this.jump = 0; this.turnTo = 0; this.bf = this.hx = undefined; this.name = ''; this.old = ''; this.rise = 9; this.lies = false; this.up = 0; this.hold = 0; this.guard = this.gk ? 0.5 : 0; this.alert = 0; this.nod = 0; this.see = 0; this.stare = null; this.eyes.place(this.a); this.swung = this.spin = 0; this.chin3.fill(0); this.jolt.fill(0); this.side3.fill(0); this.snap = true; this.lift = 0; this.steady = 1; this.looked = this.aimed = this.a; this.lookV = 0; this.air = 0; this.braced = false; this.hit = false; this.down = false; this.j.sway = 0; this.dive = null; this.cut = true; this.kickW = 0;
    this.gf = 1; this.gr = 0; this.ahead = 0; this.effort = 0; this.half = 0; this.mo.place(); this.put[0] = this.put[1] = 0; this.haste = this.short = 0; this.pacing = 0; this.quick = false; this.worn = 0; this.bobs = 0; this.touch = 0;
    this.brace = 0; this.went = false; this.v = 0; this.run = 0; this.moved = 0; this.ox = this.oy = 0; this.level = 0; this.levelAt = 0; this.guess = null; this.pin = null; this.bx = this.by = 0; this.set = 0; this.hop = 0; this.meet = null; this.wx = 0; this.sideways = 0; this.idle = 0; this.tired = 0; this.lungs = this.seed * 9; this.shx = this.shy = 0; this.handW = 0; this.own = null; this.t = 0; this.ce = null; this.part = null; this.off = NaN; this.led = 0; this.j.fingers = 0;
    this.mien.place(); this.ca = Math.cos(this.a); this.sa = Math.sin(this.a);
    for (const s of [LEFT, RIGHT]) { const t = this.rest(s); this.lock(s, t[0], t[1], t[2]); this.feet[s].h = 0; rested(this.feet[s]); }
  }

  /** From the body to the plan and back: f forward, r to his right, m of his body. */
  X(f, r) { return this.x + this.u * (this.ca * f - this.sa * r); }
  Y(f, r) { return this.y + this.u * KY * (this.sa * f + this.ca * r); }
  F(X, Y) { return (this.ca * (X - this.x) + (this.sa * (Y - this.y)) / KY) / this.u; }
  R(X, Y) { return (-this.sa * (X - this.x) + (this.ca * (Y - this.y)) / KY) / this.u; }

  /** Where a foot belongs when he stands: [f, r, how far it points outwards]. */
  rest(s) { const wide = 0.12 + 0.05 * this.alert + 0.08 * this.guard + 0.05 * this.set + this.way.wide, o = this.tmp, x = spotOf(this, s); o[0] = (s === (this.seed > 0.5 ? 1 : 0) ? 0.08 : -0.01) + x[0]; o[1] = (s ? 1 : -1) * (wide + x[1]); o[2] = 0.2 + 0.12 * this.seed + this.way.toe * 0.6 + x[2]; return o; }
  /** The foot is down: this spot of the grass is his. */
  lock(s, f, r, y) { const ft = this.feet[s]; ft.on = true; ft.rush = 0; ft.X = this.X(f, r); ft.Y = this.Y(f, r); ft.yaw = this.a + (s ? 1 : -1) * y; ft.f = f; ft.r = r; ft.z = 0; ft.y = y; }
  /** The foot leaves the ground here. Out of its turn it needs time to come down again, and the other one the beginning of its stand. */
  raise(s) {
    const ft = this.feet[s], o = this.feet[1 - s], phi = frac(this.ph + s * 0.5); ft.on = false; ft.rush = 0; ft.up = false; ft.here = ft.z < 0.001;
    const late = phi > 0.75 ? 0.75 - phi : phi < 0.3 && o.on ? 0.62 - phi : 0;
    if (late) { this.ph += late; if (!o.on) { o.lift = frac(this.ph + (1 - s) * 0.5); o.new = true; } }
    ft.lift = frac(this.ph + s * 0.5); ft.new = true;
  }

  /* ---------------------------------------------------------------- the body over its steps (gait.js) */

  /** The body over his steps (motion.js), his hands when he holds the ball, his head. Fills this.q. */
  carriage(dt, now, ball, mood) {
    const q = this.q, F = this.feet, run = this.run;
    q.set(STAND);
    for (const s of [LEFT, RIGHT]) { const o = FOOT[s], ft = F[s]; q[o[0]] = ft.f; q[o[1]] = ft.r; q[o[2]] = ft.z; q[o[3]] = ft.h; q[o[4]] = ft.y; }
    this.pace += wrap((this.ph - this.pace) * TAU) / TAU * part(dt, 0.06) + this.dph * Math.exp(-dt / 0.06);
    carry(this, dt);
    if (this.hold > 0) { const h = this.hold; for (const [k, t] of [[A.la, 0.72], [A.ra, 0.72], [A.lo, 0.12], [A.ro, 0.12], [A.le, 1.55], [A.re, 1.55]]) q[k] = lerp(q[k], t, h); }
    if (!mood) q[A.lean] -= CHIN.leans * this.chin3[0] * (1 - 0.5 * run);
    // (his head is still while his shoulders swing: figure.js turns it with them by 0.4 of their turn)
    // (the shoulders come after the head, a moment later and a little of the way; further when the neck alone does not reach)
    q[A.turn] += this.eyes.twist;
    q[A.look] = this.see - 0.34 * q[A.turn]; q[A.nod] = this.nod - q[A.lean] * 0.45;
    // (his hips go up and down with every step, his head hardly: the neck takes a part of it back)
    this.steady += ((mood || this.lies || this.rise < 9 ? 0 : 1) - this.steady) * part(dt, 0.08); this.j.bob = clamp(-0.5 * this.steady * this.bobs, -0.02, 0.016);
  }

  /**
   * How his head is held in the end: j.pitch (up is more), j.roll (clockwise on the picture) and j.sway (loose hair, 1 = pushed to the right), which
   * heads.js draws. Beside where he looks: what the act wants (arched back for a header, hanging after a goal against him), a small nod where his body is stopped
   * (a landing, a stop, a tackle), the chin that goes down in a quick turn, his breath.
   */
  poise(dt, act, u, air, calm) {
    const j = this.j, p = this.p, ahead = Math.atan2(j.hy, j.hx), h = this.eyes.head, kind = act ? act.kind : '', w = KICKS.has(kind) ? CHIN.kicks : kind && kind !== 'sad' && kind !== 'cheer' ? CHIN.quick : this.eyes.own ? CHIN.own : CHIN.calm, more = p[A.nod] + 0.45 * p[A.lean] - this.nod;
    const to = clamp(this.lift * (kind === 'header' && u > -0.3 && u < 0.5 ? 0.2 : 1) - (kind === 'cheer' && !this.part ? 0.4 : 0.8) * Math.sign(more) * Math.max(0, Math.abs(more) - 0.05), CHIN.low, CHIN.high);
    ease(this.chin3, to, w, dt); if (this.snap) { this.chin3[0] = to; this.chin3[1] = this.chin3[2] = 0; }
    const hit = (kind === 'tackle' || kind === 'slide' || kind === 'block' || kind === 'stumble') && u >= 0, down = this.lies && !(this.rise < 9), stops = this.brace > (this.braced ? 0.12 : 0.4);
    if (!calm && !this.snap) { if (this.air > 0.02 && air <= 0.02) knock(this.jolt, 16, -0.11); if (hit && !this.hit) knock(this.jolt, 16, kind === 'stumble' ? 0.1 : -0.08); if (down && !this.down) knock(this.jolt, 16, -0.09); if (stops && !this.braced) knock(this.jolt, 16, -0.07); }
    this.air = air; this.hit = hit; this.down = down; this.braced = stops; ease(this.jolt, 0, 16, dt);
    // (his chest swings and opens towards us at every step, figure.js opened(), and at the end of his neck his head was dragged along in a jerk: gaze.js holds it to the
    // middle of the chest. And a head has a weight: it follows as fast as a neck can speed it up and stop it again)
    const look = this.eyes.reach(this, j.eyes);
    if (this.snap) { this.looked = this.aimed = look; this.lookV = 0; } else if (dt > 0) {
      const previous = this.looked, cap = NECK.top + 0.5, d = wrap(look - this.looked), to2 = clamp(wrap(look - this.aimed) / dt, -cap, cap), s = Math.sqrt(2 * CHIN.heavy * Math.abs(d - to2 * dt)); this.aimed = look;
      this.lookV = clamp(clamp(clamp(clamp(d / dt, to2 - s, to2 + s), -cap, cap), this.lookV - CHIN.heavy * dt, this.lookV + CHIN.heavy * dt), -TAKEN, TAKEN); this.looked = wrap(this.looked + this.lookV * dt);
      // (a chest that turns faster than his neck takes his head along: nobody looks out over his own back)
      const over = wrap(this.looked - j.chest); if (Math.abs(over) > OWL && !this.lies && !(this.rise < 9)) { const v = clamp(this.lookV - (Math.sign(over) * (Math.abs(over) - OWL)) / dt, Math.max(-TAKEN, this.lookV - CHIN.heavy * dt), Math.min(TAKEN, this.lookV + CHIN.heavy * dt)); this.looked = wrap(this.looked + (v - this.lookV) * dt); this.lookV = v; }
      // (his whole body goes round: his head goes with it, as the celebration says)
      if (this.led > 0.01) { const target = this.looked + wrap(ahead - this.looked) * this.led; this.lookV = clamp(wrap(target - previous) / dt, -TAKEN, TAKEN); this.looked = wrap(previous + this.lookV * dt); }
      j.hx = Math.cos(this.looked); j.hy = Math.sin(this.looked);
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
    // (his pelvis is turned and tipped, so one hip is nearer to its foot than the other)
    const high = p[A.hz], roll = p[A.tilt] * 0.75, Pf = -Math.sin(p[A.hips]), Pr = Math.cos(p[A.hips]) * Math.cos(roll), Pz = -Math.cos(p[A.hips]) * Math.sin(roll);
    for (const s of [LEFT, RIGHT]) {
      const o = FOOT[s], w = (s ? 0.09 : -0.09) * this.look.wide, h = p[o[3]], z = p[o[2]] - Pz * w + 0.075 * Math.cos(h) + 0.12 * Math.sin(Math.max(0, h)), f = p[o[0]] - 0.12 * Math.cos(h) + 0.075 * Math.sin(h) - p[A.hf] - Pf * w, r = p[o[1]] - Pr * w - p[A.hr];
      const most = LEG * 0.992; let d = f * f + r * r;
      // (for a foot in the air he does not sit down: what is too far for his leg comes nearer)
      if (!this.feet[s].on) {
        const up = high - GIVES - z, far = Math.sqrt(Math.max(0.09, most * most - up * up)), l = Math.sqrt(d);
        if (l > far) { p[o[0]] += f * (far / l - 1); p[o[1]] += r * (far / l - 1); d = far * far; }
      }
      p[A.hz] = Math.min(p[A.hz], z + Math.sqrt(Math.max(0.05, most * most - d)));
    }
    this.drop = clamp(high - p[A.hz], this.drop - 2.6 * dt, this.drop + SINKS * dt); p[A.hz] = high - this.drop;
  }
}

/* ------------------------------------------------------------------ everybody */

/** The ball: seen by all, so drawn larger than it is; this much of its height over the grass is its own size (m of the pitch). */
const LIFT = 0.4;
/** On the picture the ball runs this far in front of the man who has it (m): in the match it is nearer, inside the drawn feet. */
const LEAD = 1.95;
const TRAIL_V = 17, TRAIL_N = 7;

/** So long the scorer takes to turn to us before his photo (s). */
export const POSE_S = 0.4;
export class Actors {
  /** reduced() = the system's "reduce motion". */
  constructor({ reduced = () => false } = {}) {
    this.reduced = reduced;
    this.men = Array.from({ length: 2 * N }, (_, i) => new Body(i));
    this.about = {};   // (what a face is told of its man: faces-act.js go)
    this.tick = NaN; this.now = 0; this.party = null; this.poser = null; this.stares = null; this.marks = []; this.wish = null;   // (poser: the scorer who looks at us while the picture is near him)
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
    // (a match that waited for a story goes on from where it stood: no cut, though its clock is behind that of the story)
    if (this.held && !f.held && f.tick <= this.tick) this.tick = f.tick - 1; this.held = f.held;
    let dt = (f.tick - this.tick) / 60;
    const cut = !(dt >= 0) || dt > 0.4 || (f.phase === 'ready' && this.phase !== 'ready' && this.phase !== undefined);
    if (cut) { this.men.forEach((m, i) => { const p = f.players[i]; m.place(p); if (p.stroll) { m.stroll = true; underWay(m, p.stroll - 1); } }); this.party = null; this.ball.mode = ''; dt = 0; }
    this.tick = f.tick; this.phase = f.phase; this.now = now;
    for (const m of this.men) if (m.late && (cut || f.phase === 'ready' || m.unseen)) m.dress();
    if (!cut && dt === 0) return;
    this.celebrate(f, dt, cut);
    this.pose(f);
    this.ball.to = f.ball.owner < 0 && f.ball.to >= 0 ? f.ball.to : -1;     // whose pass it is
    this.chance = chanceOf(f); this.space(f, dt, cut);
    for (const m of this.men) this.move(m, f, dt, cut);
    if (!cut) meet(this.men, f, dt);
    this.follow(f, dt, cut);
    for (const m of this.men) this.finish(m, f, dt, cut);
  }

  /**
   * Whom a close-up shows (view/direct.js): f.looks = [{ i, a (where on the plan he looks), up (rad, how high; none: straight on), mood: 'joy' | 'hope' | 'regret' | 'focus' | '' }]. He looks there whatever the ball does.
   * THE PLACE FOR HIS FACE: `m.mood` is what he feels while he is seen from near, '' for everybody else.
   */
  pose(f) {
    if (!f.looks && !this.posed) return;
    for (const m of this.posed || []) { m.stare = null; m.tip = 0; m.mood = ''; }
    this.posed = f.looks ? f.looks.map((l) => { const m = this.men[l.i]; m.stare = clamp(wrap(l.a - m.a), -1.25, 1.25); m.tip = l.up || 0; m.mood = l.mood; return m; }) : null;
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
      m.firm = P[m.i].stroll || f.ball.owner === m.i || (P[m.i].cele && P[m.i].cele.firm) ? 0 : k && (AT_BALL.has(k) || k === 'dive') ? 0.2 : m.gk ? 0.4 : f.ctl[m.side] === m.i ? 0.25 : 1;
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
      if (m.i === own || (P[m.i].cele && P[m.i].cele.firm) || Math.abs(dx) >= CLEAR || dy < 0.7 || dy > 6.3) { m.aside = 0; continue; }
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
   * does), they do it themselves here: the scorer has his celebration (cele-list.js pick: which one, from the goals and the players alone), and everybody's
   * way is planned once (cele.js plan). this.wish = another choice than the match would make: { c, power, mates, crowd, ... } (the page that shows one).
   */
  celebrate(f, dt, cut) {
    for (const m of this.stares || []) m.stare = null; this.stares = this.poser = null; this.marks.length = 0;
    if (f.phase !== 'goal' || f.story) { this.party = null; if (f.story) f.players.forEach((p, i) => { if (p.cele) this.act(this.men[i], p.cele, f, p); }); return; }
    if (!this.party) {
      const last = f.goals[f.goals.length - 1], k = f.players.findIndex((p) => p.act && p.act.kind === 'cheer' && !p.act.v), who = k >= 0 ? k : last && last.slot >= 0 ? last.side * N + last.slot : -1;
      if (who < 0 || (last && last.slot < 0)) { this.party = { who: -1, t: 0 }; return; }
      const w = this.wish || {}, got = pick(f.goals, (s, n) => { const m = this.men[s * N + n]; return m ? m.who || m.id : `${s}${n}`; }, { et: !!f.et }), mean = (got && got.mean) || { power: 0.4 }, c = w.c || (got ? got.c : celeOf('fist'));
      const o = { c, who, men: f.players.map((p) => ({ x: p.x, y: p.y, vx: p.vx || 0, vy: p.vy || 0, dir: p.dir })), power: mean.power, mates: got ? got.mates : 2, keeper: !!mean.keeper, crowd: got ? got.crowd : null, along: !!mean.along, hurry: !!mean.hurry, three: !!mean.three, calm: this.reduced(), ...w };
      this.party = { who, t: 0, power: o.power, plan: plan(o) || plan({ ...o, c: celeOf(c.alone) || celeOf('arms') }), p: f.players.map(() => undefined), led: [], from: f.players.map((p) => ({ x: p.x, y: p.y })) };
    }
    const g = this.party; if (g.who < 0) return;
    // Long routines finish their last beat in time for the portrait. Keep every pose,
    // and leave the standalone celebration, packs, and reduced motion at normal speed.
    if (!g.rate) g.rate = f.reaction && !this.wish ? Math.max(1, g.plan.near / 2.37) : 1;
    g.t += dt * g.rate; this.poser = f.face ? this.men[g.who] : null;
    f.players.forEach((p, i) => {
      if (Math.hypot(p.x - g.from[i].x, p.y - g.from[i].y) > 0.01) g.led[i] = true;
      g.p[i] = g.plan.at(i, g.t, g.p[i]);
      this.act(this.men[i], g.p[i], f, g.p[i]);
    });
  }
  /** What man m does in a celebration now (o: cele.js plan().at): where he looks, and what flies and is heard: this.marks [{ do, p, i, x, y, dx, dy }]. */
  act(m, o, f, at) {
    if (!o.part) return;
    const look = o.part.tracks && o.t >= o.part.from ? lookOfPart(o.part, o.t, o.left) : null; if (look !== null) { m.stare = look; (this.stares = this.stares || []).push(m); }
    const was = m.ce && m.ce.part === o.part ? m.ce.t : NaN; for (const k of o.part.marks) if (was < k.t && o.t >= k.t) this.marks.push({ do: k.do, p: (k.p === undefined ? 0.6 : k.p) * (0.6 + 0.5 * o.power), i: m.i, x: at.x, y: at.y, dx: at.vx || Math.cos(at.dir), dy: at.vy || Math.sin(at.dir) });
  }
  /** From when on the picture may go near the scorer (s after the goal), and has he a celebration at all? NaN: nobody celebrates. */
  nearFrom() { const g = this.party; return g && g.plan ? g.plan.near / (g.rate || 1) : NaN; }
  /** Does man i slide over the grass now (fx.js draws the mark of it)? */
  slides(i) { const c = this.men[i].ce; return !!c && !!c.part && slidesAt(c.part, c.t); }

  /** Where man i is drawn, and how fast he goes there. */
  spot(i, f) {
    const p = f.players[i], g = this.party && this.party.p && this.party.p[i];
    const s = g && !this.party.led[i] ? { x: g.x, y: g.y, vx: g.vx, vy: g.vy, dir: g.dir, act: p.act, cele: g } : p;
    // (before his photo the scorer turns to us with his whole body and stands, not with his head alone: the photo is taken from the front, and the picture on the pitch ends in the very same view.
    //  The owner's "완전히 같은 구도로", "몸도 완전히 같게 구도가", 2026-12-25)
    // (2026-12-26, the owner: "클로즈업 할떄 구지 정면 인위적으로 안보게 해도 되" - he is not turned to us any more, neither his body here nor his head in party(): he goes on as he was, and the picture comes to him)
    return s;
  }

  /* ---------------------------------------------------------------- one man */

  move(m, f, dt, cut) {
    const s = this.spot(m.i, f), sure = s.act && s.act.kind ? s.act : null; m.ce = s.cele ? Object.assign(m.ce || {}, s.cele) : null;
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
    m.moved = moved > 2.5 + 16 * dt ? 0 : moved; m.stroll = !!s.stroll;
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
    if (!act && (!m.gk || m.stroll)) want += toUs(want) * (1 - m.run) * (1 - m.sideways);
    if (m.level) {
      const g = m.rise < 9 ? m.rise / RISE_S : key === 'getup' ? partOf(act) : key === 'slide' ? clamp((partOf(act) - 0.6) / 0.4, 0, 1) : 0, most = lerp(m.level, Math.PI, g * g);
      want = m.levelAt + clamp(wrap(want - m.levelAt), -most, most);
      if (!act && !m.lies && m.rise >= 9) m.level = 0;
    }
    const d = wrap(want - m.a), was = m.a, top = (key === 'stumble' ? 8 : m.dive || (act && m.turnTo) ? 17 : 11) * dt;
    // (the head goes first: a body has to be set going, SETS_OFF)
    const by = clamp(d * part(dt, m.dive || (act && m.turnTo) ? 0.045 : 0.062), -top, top), gets = act ? Math.abs(by) : (Math.max(0, m.spin * Math.sign(by)) + SETS_OFF * dt) * dt, ce = m.ce, sure2 = ce && Number.isFinite(ce.a);
    // (in his celebration he faces as it says: what he was off when it began runs out)
    if (sure2) { if (cut) m.off = 0; else if (Number.isNaN(m.off)) m.off = wrap(m.a - ce.a); m.off *= Math.exp(-dt / 0.06); } else m.off = NaN;
    const turn = sure2 ? clamp(wrap(ce.a + m.off - m.a), -TAKEN * dt, TAKEN * dt) : clamp(by, -gets, gets); m.a += turn; m.spin = dt > 0 ? turn / dt : 0;
    m.turning += ((dt > 0 ? wrap(m.a - was) / dt : 0) - m.turning) * part(dt, 0.06);
    m.ca = Math.cos(m.a); m.sa = Math.sin(m.a);
    const af = m.ca * m.ax + m.sa * m.ay;
    m.brace += (clamp((-af - 8) / 24, 0, 1) * clamp(Math.hypot(m.vx, m.vy) / 3, 0, 1) - m.brace) * part(dt, 0.05); if (!(m.brace >= 0)) m.brace = 0;
    // how he waits: a keeper on his toes when the ball is near, a defender with his knees bent
    const b = f.ball, live = f.phase === 'play' || f.phase === 'pens' || f.phase === 'ready', goalX = m.side ? FIELD.w : 0, near = Math.hypot(b.x - goalX, b.y - FIELD.h / 2), dist = Math.hypot(b.x - m.x, b.y - m.y), theirs = b.owner >= 0 ? Math.floor(b.owner / N) !== m.side : true;
    const guard = m.gk && live && !m.stroll && b.owner !== m.i ? clamp((62 - near) / 26, 0.15, 1) : 0, alert = !m.gk && live && f.phase !== 'ready' && dist < 26 ? (theirs ? 1 : 0.45) * clamp((26 - dist) / 10, 0, 1) : 0;
    m.guard += (guard - m.guard) * part(dt, 0.18); m.alert += (alert - m.alert) * part(dt, 0.2);
    const waits = (!m.gk || m.stroll) && !act && m.v < STANDS && b.owner !== m.i && (f.phase === 'ready' || f.phase === 'over' || dist > 40) && (m.stroll || f.ctl[m.side] !== m.i) ? 1 : 0; m.idle += (waits - m.idle) * part(dt, waits ? 0.3 : 0.08); if (cut) m.idle = waits;
    // (of those who are steered the match says how much breath they have left)
    const spent = f.ctl[m.side] === m.i && f.sta ? clamp((0.35 - f.sta[m.side]) / 0.3, 0, 1) : 0; m.tired += (spent - m.tired) * part(dt, 0.4);
    // (and late in the match everybody runs a little heavier, a good one less)
    m.worn = f.clock >= 0 ? m.way.lasts * (f.et ? 1 : smooth((f.clock / MATCH_SECONDS - 0.55) / 0.45)) : 0;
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
    m.cut = true; m.mo.kick = null; m.turnTo = 0; m.left = false; m.jump = 0; m.bf = undefined; if (act) m.hx = undefined; if (act || !down) m.dive = null; m.lies = false;
    if (!act) { m.tau = OUT_OF; if (down) { m.left = m.wasLeft; m.lies = true; m.wait = 0; } else m.name = ''; return; }
    m.rise = 9; m.tau = INTO[act.kind] || 0.07; m.name = act.kind;
    if (FLAT[act.kind]) { m.level = FLAT[act.kind]; m.levelAt = Math.abs(m.ca) < 0.15 ? (m.i & 1 ? Math.PI : 0) : m.ca > 0 ? 0 : Math.PI; } else if (act.kind === 'getup') { if (!m.level) { m.level = FLAT.fall; m.levelAt = m.ca > 0 ? 0 : Math.PI; } } else m.level = 0;
    // (an act's v is the height of the ball in tenths of a metre; for a trick or a celebration, which one)
    const b = f.ball, br = m.R(b.x, b.y), v = (act.v || 0) / 10, kick = KICKS.has(act.kind) || act.kind === 'punt';
    if (kick || act.kind === 'charge') {
      m.turnTo = act.kind === 'pass' ? 1.0 : 1.4;
      // the leg that is behind him swings (motion.js strikes()); a leg held back for the shot is the one that shoots
      const best = m.look.left ? LEFT : RIGHT, leg = before === 'charge' ? (m.wasLeft ? LEFT : RIGHT) : act.kind === 'punt' || act.kind === 'charge' ? best : strikes(m), stand = 1 - leg, ft = m.feet[stand];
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
    if (act.kind === 'cheer') m.name = act.as || this.joy(m, f, act.v || 0);
    if (act.kind === 'sad') m.name = act.as || (m.gk ? 'sit' : this.party && this.party.power > 0.9 ? ['head', 'bent', 'sit', 'head', 'slump'][(hash(`sad${f.goals.length}`) + m.i) % 5] : ['hips', 'head', 'bent', 'slump'][(hash(`sad${f.goals.length}`) + m.i) % 4]);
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
    const g = this.party; if (g && g.plan && m.i === g.who) return g.plan.calm ? 'arms' : g.plan.c.me.show || g.plan.c.run.show || 'fist';
    const h = hash(`joy${f.goals.length}${m.i}`);
    return v === 0 ? 'arms' : m.gk ? 'fist' : ['arms', 'fist', 'hug', 'arms'][h % 4];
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
    const act = m.act, up = m.rise < 9, kind = act ? act.kind : '', meet = act || up || m.lies || cut ? null : this.meets(m, f), ce = m.ce, his = ce && ce.part, own = his && !his.show && ce.t >= his.from ? his : null, name = own ? 'cele' : his && his.show ? (his.show === 'knees' && ce.t < 0 ? 'arms' : his.show) : meet ? meet.name : m.name, q = m.q, B = this.ball;
    if (m.part !== own) { m.part = own; m.cut = true; m.tau = own ? 0.06 : 0.12; if (own) for (const k of [A.over, A.roll]) m.p[k] = wrap(m.p[k]); }
    if (meet) m.left = m.wasLeft = meet.left; else if (m.meet && !act) { m.cut = true; m.tau = 0.09; }
    if (meet && !m.meet) { m.cut = true; m.tau = 0.05; } m.meet = meet;
    const kick = m.left ? LEFT : RIGHT, u = meet ? meet.u : up ? m.rise / RISE_S : act ? partOf(act) : m.lies ? 1 : 0, show = kind === 'cheer' || kind === 'sad', takes = name ? takesFoot(name) : { kick: false, stand: false };
    // an act that wants the feet has them; a leg held back for a shot only while he stands
    const on = !(kind === 'charge' && m.v > 1.6) && !(show && m.v > 0.9 && name !== 'knees'), was = m.taken || [false, false], jump = m.jump > 0 && flies(act), taken = m.taken = [false, false];
    taken[kick] = jump || (on && takes.kick); taken[1 - kick] = jump || (on && takes.stand && !(KICKS.has(kind) || kind === 'punt' || kind === 'throw'));
    if (own) taken[0] = taken[1] = hasFeet(own, ce.t);
    for (const s of [LEFT, RIGHT]) if (was[s] && !taken[s]) { const o = FOOT[s], ft = m.feet[s]; ft.f = m.p[o[0]]; ft.r = m.p[o[1]]; ft.z = Math.max(0, m.p[o[2]]); ft.h = m.p[o[3]]; ft.y = m.p[o[4]]; if (ft.z < 0.02 && Math.abs(ft.f) < 0.5) m.lock(s, ft.f, ft.r, ft.y); else m.raise(s); }
    m.touch += ((!act && B.mode === `foot${m.i}` ? 1 : 0) - m.touch) * part(dt, 0.09); m.ballF = m.F(B.x, B.y); m.ballR = m.R(B.x, B.y); weigh(m, dt, this.reduced()); steps(m, dt, m.moved, taken); gaze(m, this, f, dt, kind);
    m.carriage(dt, this.now, B, kind);
    if (name === 'skill') this.trick(m, q, act.t / act.len, act.v || 0);
    else if (own) {
      layPart(own, ce.t, q, ce.left, ce.power, ce.len); if (ce.rise > 0) layOn(ce.up.tracks, ce.rise, q, { left: ce.left }); layExtra(q, ce);
      for (const s of [LEFT, RIGHT]) if (!taken[s]) { const o = FOOT[s], ft = m.feet[s]; q[o[0]] = ft.f; q[o[1]] = ft.r; q[o[2]] = ft.z; q[o[3]] = ft.h; q[o[4]] = ft.y; }
    } else if (show) { const T = { fist: 0.66, wings: 1.2, arms: 0.55, sky: 1.5, knees: 0.9, hug: 1, hips: 2.8, head: 2.6, bent: 2.2, slump: 3, sit: 2.4 }[name], n = name === 'knees' && !his && act.t < 0.75 ? 'arms' : name; if (name === 'knees') { if (n === 'arms') { taken[0] = taken[1] = false; } if (m.was !== n) { m.cut = true; m.was = n; } } lay(n, this.reduced() && kind === 'cheer' ? 0.25 : frac(act.t / T + (act.v ? m.seed : 0)), q); if (ce) layExtra(q, ce); for (const s of [LEFT, RIGHT]) if (!taken[s]) { const o = FOOT[s], ft = m.feet[s]; q[o[0]] = ft.f; q[o[1]] = ft.r; q[o[2]] = ft.z; q[o[3]] = ft.h; q[o[4]] = ft.y; } }
    else if (f.players[m.i].pose) { const o = f.players[m.i].pose; for (const k in o.k) q[A[k]] = lerp(q[A[k]], o.k[k], o.w); }   // (lineup.js: an arm lifted to the people)
    else if (name) lay(name, u, q, { left: m.left, w: meet ? smooth(1 + u) * 0.85 : kind === 'charge' && !on ? 0.6 : 1 });
    // Finish the turn with elbows down, ready to lift the hands into the close-up.
    const scorer = f.reaction && this.party && this.party.who === m.i, hurry = scorer && f.reaction === 'hurry';
    if (scorer && f.face) {
      const a = smooth(f.turn / 0.46);
      const lift = !f.near && f.turn > 0.7 ? smooth((f.turn - 0.7) / 0.28) : 0;
      const pull = 0.5 - 0.5 * Math.cos(Math.max(0, f.turn - 0.7) * 18);
      for (const [arm, out, elbow] of [[A.la, A.lo, A.le], [A.ra, A.ro, A.re]]) {
        const up = arm === A.la || f.reaction === 'roar' ? lift : 0;
        q[arm] = lerp(q[arm], 0.12 + up * (hurry ? 1.14 + 0.48 * pull : 1.76 - 0.48 * pull), a);
        q[out] = lerp(q[out], 0.34 + up * 0.4, a);
        q[elbow] = lerp(q[elbow], 1.18 + up * (hurry ? 0.75 * pull : 0.4), a);
      }
      q[A.nod] *= 1 - a; q[A.lean] = lerp(q[A.lean], 0.12, a);
    }
    if (KICKS.has(kind) && u < 0 && act.hit < 0.12) armsOn(m, name, q, m.left); else m.mo.arms = false;
    if (KICKS.has(kind)) through(m, q, u, wrap(facing(act.dir) - m.a), Math.hypot(f.ball.vx, f.ball.vy));
    if (KICKS.has(kind) || kind === 'punt') this.boot(m, q, u, act, f); else if (kind === 'tackle' || kind === 'slide' || kind === 'block' || name === 'trap') this.boot(m, q, u, act, f, true);
    // off the ground
    let air = 0;
    if (jump) { const t = act.t, rise = risesIn(act); air = m.jump * (t < act.hit ? Math.sin(Math.max(0, (t - act.hit + rise) / rise) * 1.571) : Math.max(0, Math.cos(((t - act.hit) / FALLS_S) * 1.571))); q[A.hz] += air; leap(m, q, t - act.hit, air); }
    if (jump !== !!m.flew) { m.flew = jump; m.cut = true; m.tau = 0.05; }
    if (name === 'shot' && u > 0 && u < 0.6 && m.v > 3) { const hop = 0.05 * Math.sin((u / 0.6) * Math.PI); q[A.hz] += hop; }
    if (act) m.lies = (kind === 'slide' && act.t > 0.08) || (kind === 'fall' && act.t > 0.12) || (kind === 'dive' && act.t > 0.12) || (kind === 'getup' && u < 0.75);
    // what he was a moment ago runs out into what he is now
    const p = m.p, legs = !GROUND.has(kind) && !m.lies && !up && !jump && name !== 'knees' && name !== 'sit' && name !== 'tumble' && !(own && taken[0]);
    // (his hips go on from where they would be without reach(): taken from where it had put them they sank a little more with every
    // picture, on a quick screen until he was drawn metres under his own feet and only his shadow was left)
    if (legs) p[A.hz] += m.drop;
    if (m.mo.kick && u > 0) { m.cut = true; m.tau = 0.045; m.mo.kick = null; }     // (the ball is gone: from there the leg runs on as the act has it)
    goOver(m, p, q, dt, cut);
    for (let k = 0; k < p.length; k++) {
      const s = IS_FOOT[k]; if (s >= 0 && !taken[s]) { p[k] = q[k]; continue; }
      const v = q[k] + m.mo.o[k], g = FASTEST[k] * dt; p[k] = cut ? v : clamp(v, p[k] - g, p[k] + g);
    }
    // (the leg that strikes goes one way from where it is to the ball, and is there at the contact as fast as a boot is)
    if (KICKS.has(kind) || kind === 'punt') strike(m, p, act, name, dt);
    // (a foot that goes out to meet the ball is lifted there, not pushed over the grass)
    if (meet && name === 'trap') { const k = FOOT[kick][2]; p[k] = Math.max(p[k], 0.07 * smooth((1 + u) * 5)); }
    p[A.lz] = Math.max(0, p[A.lz]); p[A.rz] = Math.max(0, p[A.rz]); runsOut(m, p, FASTEST, dt);
    if (legs) m.reach(p, dt); else m.drop = 0;
    for (const s of [LEFT, RIGHT]) if (taken[s]) { const o = FOOT[s], ft = m.feet[s]; ft.f = p[o[0]]; ft.r = p[o[1]]; ft.z = p[o[2]]; ft.h = p[o[3]]; ft.y = p[o[4]]; }
    this.gloves(m, f, act, u, dt, cut);
    // (who has been glad stays so as long as the match stands: his arms come down before the picture leaves him, and with them his smile went out like a lamp; the user's "웃다가 기본 표정으로 바뀌어서 이상", 2026-12-25)
    const stands = (f.phase === 'goal' || f.phase === 'over') && !f.story; if (kind === 'cheer') m.glad = stands; else if (!stands || kind === 'sad') m.glad = false;
    m.j.glad = kind === 'cheer' || m.glad || m.mood === 'joy' ? 1 : 0;
    if (hurry) m.j.glad = 0;
    solve(p, m.x + m.shx, m.y + m.shy, m.a, m.j, { tall: m.look.tall, wide: m.look.wide, hands: m.handW > 0.01 ? m.hands : null });
    if (own && onGrass(own, ce.t)) lifted(m.j, -lowest(m.j));
    m.j.fingers = ce && ce.three > 0.5 ? 3 : 0;
    // (his hand, view/hand-sprites.js: a fist when he runs or shows one, open else)
    m.j.fist = m.name === 'fist' || m.name === 'knees';
    m.led = cut ? 0 : m.led + ((own && (turnsAt(own, ce.t) || m.j.turned > 0) ? 1 : 0) - m.led) * part(dt, own && (turnsAt(own, ce.t) || m.j.turned > 0) ? 0.03 : 0.12);
    m.poise(dt, act, u, air, this.reduced());
    const o = this.about, has = f.ball.owner, play = f.phase === 'play'; o.act = hurry ? null : act; o.glad = m.j.glad; o.mood = hurry ? 'focus' : m.mood; o.effort = m.effort; o.tired = m.tired; o.ready = m.gk && !act ? m.set : 0; o.aims = f.phase === 'pens' && f.ctl.includes(m.i); o.waits = f.phase === 'ready'; o.meets = !!meet; o.near = has === m.i && play ? clamp((46 - Math.hypot((m.side ? 0 : FIELD.w) - m.x, FIELD.h / 2 - m.y)) / 14, 0, 1) : 0; o.turns = Math.abs(m.eyes.head[1]);
    o.open = play && has >= 0 && has !== m.i && !m.gk && Math.floor(has / N) === m.side && Math.hypot(f.ball.x - m.x, f.ball.y - m.y) < 42; m.mien.go(dt, o, this.reduced());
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
    const B = this.ball, o = FOOT[m.left ? LEFT : RIGHT], w = still ? (u <= 0 ? smooth(1 + u) : 1 - smooth(u / 0.55)) : u <= 0 ? smooth((u + 0.6) / 0.6) : 1 - smooth(u / 0.2);
    if (Math.hypot(B.x - m.x, B.y - m.y) > 5.5 || (u > 0 && !(w > 0))) return;
    if (u <= 0 || still || m.bf === undefined) { const back = BALL_R * 0.98, d = still ? m.a : facing(act.dir), c = Math.cos(d), s = Math.sin(d), l = Math.hypot(c, KY * s) || 1, x = B.x - (c / l) * back, y = B.y - ((KY * s) / l) * back; m.bf = clamp(m.F(x, y), -0.3, 0.8); m.br = clamp(m.R(x, y), -0.45, 0.45); const far = still ? 1 : 0.6 / Math.max(0.6, Math.hypot(m.bf, m.br)); m.bf *= far; m.br *= far; m.bz = clamp((B.z * UP) / (KZ * m.u) + 0.05, 0.03, 0.95); }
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
