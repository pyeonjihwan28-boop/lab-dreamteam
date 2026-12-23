// view/camera.js - what part of the pitch the picture shows: it follows the ball, closes in near a goal, shakes at the big
// moments, and says where a mark for a man outside the picture belongs. Metres in, metres out.

import { FIELD } from '../live-sim.js';
import { WORLD } from './ground.js';

// The pitch is larger than the screen since 2026-12-21 (the user's "필드 크기를 ... 늘려, 근데 그러면 필드가 한 화면에 다
// 안담기는데 그게 맞아"): CAM is what the screen shows of the WORLD - as many metres as it showed of the smaller pitch, so
// the players are as large as they were. The camera follows the ball and closes in near a goal (CAM_ZOOM of the view, as the
// scenes of the other matches do at a shot: the user's "경기시 사용하는 카메라 클로즈업도 여기에 긁어와서 사용").
export const CAM = Object.freeze({ w: 115, h: 74 });
export const CAM_ZOOM = 0.84;
const CAM_NEAR = 34;        // metres from a goal's middle within which the camera closes in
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
/** What the camera wants to show for a ball at (bx, by): { x, y, w, h } inside WORLD. zoom 1 = CAM, less = closer. */
export function camFor(bx, by, zoom = 1) {
  const w = CAM.w * zoom, h = CAM.h * zoom;
  const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  return { x: cl(bx - w / 2, WORLD.x, WORLD.x + WORLD.w - w), y: cl(by - h / 2, WORLD.y, WORLD.y + WORLD.h - h), w, h };
}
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
 * the event (0..1), for SHAKE_MS, at most SHAKE_M metres of the pitch. It fades by the square of what is left, moves
 * only the camera (never a player), and is off with motion reduced.
 */
export const SHAKE = Object.freeze({ goal: 1, own: 1, pkin: 0.7, catch: 0.45, parry: 0.45, pkno: 0.45, power: 0.35, post: 0.5, bar: 0.5 });
export const SHAKE_MS = 420;
export const SHAKE_M = 0.9;
/** The camera's shift (m) `ms` after a shake of strength k began: { x, y }, both 0 once it is over. */
export function shakeAt(k, ms) {
  if (!(k > 0) || !(ms >= 0) || ms >= SHAKE_MS) return { x: 0, y: 0 };
  const left = 1 - ms / SHAKE_MS;
  const a = Math.min(1, k) * left * left * SHAKE_M;
  return { x: a * Math.sin(ms * 0.093), y: a * 0.7 * Math.sin(ms * 0.127 + 1.3) };
}

export class Camera {
  /** reduced() = the system's "reduce motion": it keeps its distance; fx() = shaking is wanted. */
  constructor({ reduced, fx }) {
    this.reduced = reduced;
    this.fx = fx;
    this.c = null;       // where it is: { x, y, z (zoom), lx, ly (how far ahead of the ball), bx, by, t }
    this.shake = null;   // { k, t0 }
  }

  /** Something happened: the big moments shake the picture. */
  cue(ev, now) { if (SHAKE[ev.name] && this.fx()) this.shake = { k: SHAKE[ev.name], t0: now }; }

  /**
   * The part of the world for the frame `f` at `now` (ms): { x, y, w, h }. It goes after the ball (a little ahead of it) and
   * eases; at the kick-off and after a jump of the ball it is there at once. A story says itself where the picture stands
   * (f.cam = { x, y (its middle), zoom }); after it the camera is with the ball again at once, as after a cut.
   */
  follow(f, now) {
    if (f.cam) { this.c = null; return camFor(f.cam.x, f.cam.y, f.cam.zoom); }
    const { x: bx, y: by } = f.ball, play = f.phase === 'play';
    // where the ball goes: half a second ahead, a few metres at the most
    const lx = play ? Math.max(-9, Math.min(9, f.ball.vx / 2)) : 0, ly = play ? Math.max(-6, Math.min(6, f.ball.vy / 2)) : 0;
    const near = Math.hypot((bx < FIELD.w / 2 ? 0 : FIELD.w) - bx, FIELD.h / 2 - by) < CAM_NEAR && (play || f.phase === 'goal');
    const zoom = near && !this.reduced() ? CAM_ZOOM : 1;
    const c = this.c;
    if (!c || f.phase === 'ready' || Math.hypot(bx - c.bx, by - c.by) > 30) {
      this.c = { x: bx, y: by, z: f.phase === 'ready' ? 1 : zoom, lx: 0, ly: 0, bx, by, t: now };
    } else {
      const dt = Math.min(100, Math.max(0, now - c.t)), part = (ms) => 1 - Math.exp(-dt / ms);
      c.lx += (lx - c.lx) * part(420); c.ly += (ly - c.ly) * part(420);
      c.x += (bx + c.lx - c.x) * part(160); c.y += (by + c.ly - c.y) * part(160);
      c.z += (zoom - c.z) * part(380);
      c.bx = bx; c.by = by; c.t = now;
    }
    const cam = camFor(this.c.x, this.c.y, this.c.z);
    if (this.shake) {
      const ms = now - this.shake.t0;
      if (ms >= SHAKE_MS || !this.fx() || f.phase === 'over') this.shake = null;
      else { const o = shakeAt(this.shake.k * Number(this.fx()), Math.max(0, ms)); cam.x += o.x; cam.y += o.y; }
    }
    return cam;
  }
}
