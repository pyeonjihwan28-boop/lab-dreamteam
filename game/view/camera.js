// view/camera.js - what part of the pitch the picture shows: it follows the ball, closes in near a goal, shakes at the big
// moments, and says where a mark for a man outside the picture belongs. Metres in, metres out.

import { FIELD, N } from '../live-sim.js';
import { WORLD } from './ground.js';

// The pitch is larger than the screen since 2026-12-21 (the user's "필드 크기를 ... 늘려, 근데 그러면 필드가 한 화면에 다
// 안담기는데 그게 맞아"): CAM is what the screen shows of the WORLD at the usual distance - as many metres as it showed of the
// smaller pitch, so the players are as large as they were. A small stage shows less (match-view.js says how much).
export const CAM = Object.freeze({ w: 115, h: 74 });
/**
 * How close the picture is, by how the match stands (1 = CAM, less = closer): `wide` while an attack is built up in the own half,
 * `near` at the goal that is attacked (the user's "경기시 사용하는 카메라 클로즈업도 여기에 긁어와서 사용"); between `from` and `to`
 * metres from that goal it changes little by little, so nobody sees it begin.
 */
export const ZOOM = Object.freeze({ near: 0.85, wide: 1.09, from: 52, to: 27 });
/**
 * How far up the picture a height goes: a metre above the grass is drawn UP metres of the pitch higher. (The pitch is a plan
 * and the men on it are drawn over three times life size; with this a ball at 2.3 m is at a standing man's head, and the
 * goals are a third as high as wide.) Towards the goal lines heights also lean outwards, there by LEAN of their way up, so
 * that a goal shows its mouth.
 */
export const UP = 2.6;
export const LEAN = 0.22;
/**
 * Where a point z metres above (x, y) is drawn, on the plan: [x, y]. The one rule for the ball, the goals and whatever flies,
 * so that a ball that meets the bar is drawn at the bar. (Today's drawing has its own arc for the ball.)
 */
export const raised = (x, y, z) => [x + (UP * z * LEAN * (x - FIELD.w / 2)) / (FIELD.w / 2), y - UP * z];
/** The picture of the usual size round (bx, by): { x, y, w, h } inside WORLD. zoom 1 = CAM, less = closer. */
export function camFor(bx, by, zoom = 1) { return inWorld(bx, by, CAM.w * zoom, CAM.h * zoom); }
/**
 * Where the mark for a player outside the picture stands: null when (x, y) is inside `cam`, else { u, v (0..1 of the
 * picture, kept off its edge), deg (the way from the mark to him, 0 = to the right, clockwise) }.
 */
export function offMark(cam, x, y) {
  const u = (x - cam.x) / cam.w, v = (y - cam.y) / cam.h;
  if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return null;
  const cu = Math.max(0.05, Math.min(0.95, u)), cv = Math.max(0.09, Math.min(0.91, v));
  const deg = (Math.atan2((v - cv) * cam.h, (u - cu) * cam.w) * 180) / Math.PI;
  return { u: cu, v: cv, deg };
}

/**
 * The picture shakes a little at the big moments (2026-12-22, from the game-feel notes the user sent): how hard by
 * the event (0..1), for SHAKE_MS, at most SHAKE_M metres of a picture as high as CAM (on a smaller one as much less, so it is the
 * same part of the screen everywhere). It fades by the square of what is left, moves only the camera (never a player), never
 * shows what lies outside the world, and is off with motion reduced.
 */
export const SHAKE = Object.freeze({ goal: 1, own: 1, pkin: 0.7, catch: 0.45, parry: 0.45, pkno: 0.45, power: 0.35, post: 0.6, bar: 0.6 });
export const SHAKE_MS = 420;
export const SHAKE_M = 0.9;
/** How hard the event `ev` shakes: by its kind, and by how hard the ball was hit. */
export const shakeOf = (ev) => (SHAKE[ev.name] || 0) * (ev.power > 0 ? 0.65 + 0.35 * Math.min(1, ev.power) : 1);
/** The camera's shift (m) `ms` after a shake of strength k began: { x, y }, both 0 once it is over. */
export function shakeAt(k, ms) {
  if (!(k > 0) || !(ms >= 0) || ms >= SHAKE_MS) return { x: 0, y: 0 };
  const left = 1 - ms / SHAKE_MS;
  const a = Math.min(1, k) * left * left * SHAKE_M;
  return { x: a * Math.sin(ms * 0.093), y: a * 0.7 * Math.sin(ms * 0.127 + 1.3) };
}

const lim = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v))), smooth = (u) => { const t = lim(u, 0, 1); return t * t * (3 - 2 * t); };
/** A part of the world with its middle at (x, y), moved inside the world. w, h = metres. */
export function inWorld(x, y, w, h) {
  const at = (v, size, lo, all) => (size >= all ? lo + (all - size) / 2 : lim(v - size / 2, lo, lo + all - size));
  return { x: at(x, w, WORLD.x, WORLD.w), y: at(y, h, WORLD.y, WORLD.h), w, h };
}
/** The middle of the picture lies this much above the ball: men are drawn upwards from their feet (m). */
export const EYE_UP = 1.6;
/**
 * The picture as a man at the desk of a broadcast would hold it. All parts of a picture's width or height, or seconds.
 *   push   the ball stands this far behind the middle: the side that attacks has three fifths of the picture before it
 *   ahead  so long ahead of the ball it looks, a ball on its way (m/s x s), at most `most` of the picture;
 *          `lead` = in how many seconds it does so: when the ball sets off, when it turns back, when it comes to rest
 *   turn   a new side with the ball is followed only after `sure` s, and then over `turn` s: a ball that goes to and fro does not swing it
 *   still  inside this box round where it looks the picture does not move at all
 *   after  how lazily it goes after its place            zoom  ... and how lazily it comes closer
 *   edge   the ball is never nearer to the edge than this; men who matter have `men`
 */
export const DESK = Object.freeze({ push: 0.1, ahead: 0.8, most: 0.17, lead: [0.12, 0.3, 1.2], sure: 0.3, turn: 0.6, still: [0.03, 0.03], after: 0.34, zoom: 0.8, edge: [0.1, 0.13], men: [0.07, 0.12] });

export class Camera {
  /** reduced() = the system's "reduce motion": it keeps its distance; fx() = how much shaking is wanted, 0 (false) .. 1 (true); me = whose hand plays (-1 nobody's). */
  constructor({ reduced, fx, me = -1 }) {
    this.reduced = reduced; this.fx = fx; this.me = me;
    this.c = null;       // where it is: { x, y, z (zoom) and their speeds, tx ty (where it looks), side (-1..1 who attacks), ... }
    this.shake = null;   // { k, t0 }
  }

  /** Something happened: the big moments shake the picture. Of two at once the stronger one stays; what is told again (a replay) shakes nothing. */
  cue(ev, now) {
    const k = ev.again ? 0 : shakeOf(ev) * Number(this.fx());
    if (!(k > 0)) return;
    const was = this.shake, left = was ? was.k * Math.max(0, 1 - (now - was.t0) / SHAKE_MS) ** 2 : 0;
    if (k >= left) this.shake = { k, t0: now };
  }

  /** Whose attack it is (-1 home attacks to the right .. +1 as a direction along x), how sure, eased: a change takes its time. */
  attack(f, c, dt) {
    const own = f.ball.owner, dir = own < 0 ? 0 : own < N ? 1 : -1;
    if (dir && dir !== c.dir) { c.turned += dt; if (c.turned >= DESK.sure || !c.dir) { c.dir = dir; c.turned = 0; } } else if (dir) c.turned = 0;
    c.side += (c.dir - c.side) * (1 - Math.exp(-dt / DESK.turn));
  }

  /** How far ahead of the ball it looks (parts of the picture): soon when a ball sets off, long still there when it comes to rest, so that no pass swings the picture there and back. */
  ahead(f, c, dt, w, h) {
    const go = (now, to) => { const s = to * now < 0 ? DESK.lead[1] : Math.abs(to) > Math.abs(now) ? DESK.lead[0] : DESK.lead[2]; return now + (to - now) * (1 - Math.exp(-dt / s)); };
    const at = (v, size) => lim((v * DESK.ahead) / (size * c.z), -DESK.most, DESK.most);
    c.lx = go(c.lx, at(f.ball.vx, w)); c.ly = go(c.ly, at(f.ball.vy, h));
  }

  /** Where the picture wants to stand for the frame f: { x, y, z }. w, h = metres it shows at zoom 1. */
  want(f, c, w, h) {
    const b = f.ball, play = f.phase === 'play', dir = c.side;
    if (f.phase === 'pens') {
      // the whole of a kick: from behind the kicker to the net, over the panel at the foot of the screen
      const right = b.x > FIELD.w / 2, z = Math.max(0.5, Math.min(1, 56 / w));
      return { x: right ? FIELD.w - 9 : 9, y: FIELD.h / 2 + 0.06 * h * z, z };
    }
    // how far the ball still has to go to the goal that is attacked
    const far = Math.hypot((dir >= 0 ? FIELD.w : 0) - b.x, (FIELD.h / 2 - b.y) * 0.8), goalwards = Math.abs(dir);
    let z = 1;
    if (play && !this.reduced()) {
      const close = smooth((ZOOM.from - far) / (ZOOM.from - ZOOM.to)) * goalwards, open = smooth((far - 74) / 26) * goalwards;
      z = 1 + (ZOOM.near - 1) * close + (ZOOM.wide - 1) * open;
    }
    const W = w * c.z, H = h * c.z;
    let ax = 0, ay = 0;
    if (play) { ax = c.lx * W + dir * DESK.push * W; ay = c.ly * H; }
    let x = b.x + ax, y = b.y + ay - UP * Math.min(b.z, 8) * 0.35;
    if (play) {
      // the man the ball goes to, or whom my pass would go to, comes into the picture; my own man first of all
      const see = (i, part) => {
        if (i < 0) return;
        const p = f.players[i], mx = W * (0.5 - DESK.men[0]) - 1, my = H * (0.5 - DESK.men[1]) - 1;
        x += (lim(x, p.x - mx, p.x + mx) - x) * part; y += (lim(y, p.y - 2 - my, p.y - 2 + my) - y) * part;
      };
      const me = this.me, mine = me >= 0 ? f.ctl[me] : -1;
      if (b.owner < 0 && b.to >= 0) see(b.to, 0.9);
      if (me >= 0 && (b.owner === mine || (b.owner >= 0 && Math.floor(b.owner / N) === me))) see(f.next[me], 0.9);
      if (mine >= 0) see(mine, 1);
    }
    // ... but never at the price of the ball
    const q = raised(b.x, b.y, b.z), ex = W * (0.5 - DESK.edge[0]), ey = H * (0.5 - DESK.edge[1]);
    return { x: lim(x, q[0] - ex, q[0] + ex), y: lim(y, q[1] - ey, q[1] + ey), z };
  }

  /**
   * The part of the world for the frame `f` at `now` (ms): { x, y, w, h }, when the picture shows w x h metres at its usual
   * distance. It follows as a heavy camera does, on a spring that never overshoots; at the kick-off and after a jump of the ball it
   * is there at once. A story says itself where the picture stands (f.cam = { x, y (its middle), zoom }); after it the camera is
   * with the ball again at once, as after a cut.
   */
  follow(f, now, w = CAM.w, h = CAM.h) {
    if (f.cam) { this.c = null; return this.shaken(inWorld(f.cam.x, f.cam.y, w * f.cam.zoom, h * f.cam.zoom), f, now); }
    const b = f.ball;
    let c = this.c;
    if (!c || f.phase === 'ready' || (f.phase === 'pens') !== c.pens || Math.hypot(b.x - c.bx, b.y - c.by) > 30) {
      c = this.c = { x: 0, y: 0, z: 1, vx: 0, vy: 0, vz: 0, tx: 0, ty: 0, side: 0, dir: 0, turned: 0, lx: 0, ly: 0, bx: b.x, by: b.y, pens: f.phase === 'pens', t: now };
      if (f.phase === 'play') { this.attack(f, c, 0); c.side = c.dir; }
      for (let go = 0; go < 3; go++) { const to = this.want(f, c, w, h); c.x = c.tx = to.x; c.y = c.ty = to.y; c.z = to.z; }
    } else {
      const dt = Math.min(0.1, Math.max(0, (now - c.t) / 1000));
      this.attack(f, c, dt); if (f.phase === 'play') this.ahead(f, c, dt, w, h);
      const to = this.want(f, c, w, h), dx = to.x - c.tx, dy = to.y - c.ty, sx = DESK.still[0] * w * c.z, sy = DESK.still[1] * h * c.z;
      // (only what goes beyond the still box moves it: a dribble on the spot does not)
      if (Math.abs(dx) > sx) c.tx += dx - Math.sign(dx) * sx;
      if (Math.abs(dy) > sy) c.ty += dy - Math.sign(dy) * sy;
      if (dt > 0) {
        for (const [k, v, aim, s] of [['x', 'vx', c.tx, DESK.after], ['y', 'vy', c.ty, DESK.after], ['z', 'vz', to.z, DESK.zoom]]) {
          // (a critically damped spring, solved for the step: the same way at 30, 60 and 144 pictures a second)
          const o = 2 / s, e = Math.exp(-o * dt), d = c[k] - aim, t = (c[v] + o * d) * dt; c[v] = (c[v] - o * t) * e; c[k] = aim + (d + t) * e;
        }
        // a hard ball is faster than any camera: it takes the edge of the picture along
        const q = raised(b.x, b.y, b.z), ex = w * c.z * (0.5 - 0.06), ey = h * c.z * (0.5 - 0.08), nx = lim(c.x, q[0] - ex, q[0] + ex), ny = lim(c.y, q[1] - ey, q[1] + ey);
        if (nx !== c.x) { c.vx = lim((nx - c.x) / dt, -60, 60); c.x = nx; }
        if (ny !== c.y) { c.vy = lim((ny - c.y) / dt, -60, 60); c.y = ny; }
      }
      c.bx = b.x; c.by = b.y; c.t = now;
    }
    // (at the edge of the world it waits there, not somewhere outside from where it would have to come back first)
    const W = w * c.z, H = h * c.z, v = inWorld(c.x, c.y - EYE_UP, W, H); c.x = v.x + W / 2; c.y = v.y + H / 2 + EYE_UP;
    return this.shaken(v, f, now);
  }

  shaken(v, f, now) {
    if (!this.shake) return v;
    const ms = now - this.shake.t0;
    if (ms >= SHAKE_MS || !this.fx() || f.phase === 'over') { this.shake = null; return v; }
    const o = shakeAt(this.shake.k, Math.max(0, ms)), part = v.h / CAM.h;
    return inWorld(v.x + v.w / 2 + o.x * part, v.y + v.h / 2 + o.y * part, v.w, v.h);
  }
}
