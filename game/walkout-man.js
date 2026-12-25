// walkout-man.js - the player in his entrance (walkout.js): the man of the hand-played match, moved by the match's own bodies
// (view/actors.js, view/moves.js). A few lines say for each position where he runs, where the ball is and when he plays it;
// the bodies do the rest, as they do in a match: steps that hold on the grass, the boot at the ball, gloves round it.
// At the end he stands before his card: a stance of his own, breathing. He wears his own head and skin where he has them (view/heads.js),
// in the draft and in packs, and turns it through every angle: to both sides as he comes out, round to us when the light meets his face, and to his
// card and back while he stands (the user's "팩에서도 고개 자연스럽게 회전시킬수 있으면 다시 얼굴 써", 2026-12-23).
//
//   createMan(card) -> { look, inks, no, film(clip, t), stand(t, o), j, root, ball }
//     film: the clip at t seconds, 0 = the moment he plays the ball. Fills j (his joints), root (where he stands), ball.
import { LABS } from './data.js';
import { Actors } from './view/actors.js';
import { JOINT, KZ, ballTurn, hash, inksOf, joints, lookOf, poseOf, solve } from './view/figure.js';
import { EFFORT, JOY, Mien } from './view/faces-act.js';
import { headComing, headOf, sharpHead, skinOf } from './view/heads.js';

const DOWN = Math.PI / 2;                       // towards us
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, smooth = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
/** Where the scenes are played on the pitch: the middle; a keeper before his own goal, or he may not hold a ball. */
const MID = { x: 78.75, y: 51 }, BOX = { x: 5, y: 51 };
/** How far a man rolls out who has just played the ball (m): his speed dies away within s seconds. */
const roll = (v, t, s) => v * s * (1 - Math.exp(-t / s));

/** His number: the first of his position, and the next ones for the mates of his lab who play there too (live-sim.js shirtNo). */
export function numberOf(card) {
  const from = { GK: 1, DF: 2, MF: 6, FW: 9 }[card.pos] || 9, lab = LABS.find((l) => l.code === card.lab);
  const k = lab ? lab.members.filter((m) => m.pos === card.pos).findIndex((m) => m.name === card.name) : -1;
  return from + Math.max(0, k);
}

/* ------------------------------------------------------------------ what he does */

const act = (kind, t, from, hit, len, dir = DOWN, v = 0) => (t < from || t > from + len ? null : { kind, t: t - from, len, hit, dir, v });
/** A run at v m/s along (cx, cy) that is at the spot at t = 0 and rolls out in `s` seconds. */
const run = (t, v, cx, cy, s) => { const d = t < 0 ? v * t : roll(v, t, s), w = t < 0 ? v : v * Math.exp(-t / s); return { x: cx * d, y: cy * d, vx: cx * w, vy: cy * w }; };
/** A ball that leaves (x, y, z) at t = 0 with v = [vx, vy, vz]. */
const fly = (t, x, y, z, [vx, vy, vz], g = 9.8) => ({ x: x + vx * t, y: y + vy * t, z: Math.max(0, z + vz * t - (g / 2) * t * t), vx, vy, vz: vz - g * t });

/**
 * clip -> (t) -> { p (the man), b (the ball) }, metres from the spot. t = 0: the ball is played. All of it is drawn as we stand:
 * +x = to the right, +y = towards us. The ball flies past the picture, into the net before it, or comes from us.
 */
export const CLIPS = {
  // 루키: a run-on and a touch
  FW1: (t) => ({ p: { ...run(t, 7.5, 0.6, 0.8, 0.3), dir: 0.93, act: act('pass', t, -0.2, 0.2, 0.62, DOWN - 0.25) }, b: t < 0 ? { x: 0.75 + 5 * 0.6 * t, y: 1.4 + 5 * 0.8 * t, z: 0, vx: 3, vy: 4, vz: 0 } : fly(t, 0.75, 1.4, 0, [5, 13, 0]) }),
  MF1: (t) => ({ p: { ...run(t, 3.4, 0.35, 0.94, 0.2), dir: t < 0.12 ? 2.2 : 1.5, act: act('trap', t, 0, 0, 0.45, 2.4, 1) }, b: t < 0 ? { x: -1.1 + 15 * t, y: 1.5 - 5 * t * 0.4, z: 0, vx: 15, vy: -2, vz: 0, to: 1 } : { x: -1.1 + roll(3.2, t, 0.25), y: 1.5 + roll(2.6, t, 0.3), z: 0, vx: 2, vy: 2, vz: 0 } }),
  DF1: (t) => ({ p: { ...run(t, 7, 0.86, 0.5, 0.2), dir: 0.53, act: act('tackle', t, -0.12, 0.12, 0.6, 0.6) }, b: t < 0 ? { x: 2.3 - 5 * t, y: 1.1 - 1 * t, z: 0, vx: -5, vy: -1, vz: 0 } : fly(t, 2.3, 1.1, 0, [13, 7, 0]) }),
  GK1: (t) => ({ p: { x: 1.2 * smooth((t + 0.5) / 0.5), y: 0, vx: t < 0 ? 2 : 0, vy: 0, dir: DOWN, act: act('catch', t, -0.2, 0.2, 0.75, DOWN, 12) }, b: t < 0 ? { x: 1.2 + 2 * t, y: 1.6 - 26 * t, z: 1.2 - 2.2 * t, vx: 2, vy: -26, vz: 0 } : { own: 1 } }),
  // 주전 and 에이스: the movement of his position
  FW: (t) => ({ p: { ...run(t, 8.4, 0.62, 0.78, 0.26), dir: 0.9, act: act('shot', t, -0.34, 0.34, 0.95, DOWN - 0.12) }, b: t < 0 ? { x: 0.85 + 5.6 * 0.62 * t, y: 1.55 + 5.6 * 0.78 * t, z: 0, vx: 3.5, vy: 4.4, vz: 0 } : fly(t, 0.85, 1.55, 0, [2.2, 31, 6.5]) }),
  MF: (t) => {
    // the ball comes in from the left, he kills it, turns with it and strikes it round
    const T = -0.46, u = t - T;
    return { p: { x: t < 0 ? 2.6 * t : roll(3, t, 0.3), y: t < 0 ? 2.2 * t : roll(4, t, 0.3), vx: t < 0 ? 2.6 : 3 * Math.exp(-t / 0.3), vy: t < 0 ? 2.2 : 4 * Math.exp(-t / 0.3), dir: lerp(2.5, 1.35, smooth(u / 0.2)), act: u < 0 ? null : t < -0.27 ? act('trap', t, T, 0, 0.3, 2.5, 1) : act('finesse', t, -0.27, 0.27, 0.95, DOWN - 0.1) },
      b: u < 0 ? { x: -2.2 + 17 * u, y: 0.4 + 2.5 * u, z: 0, vx: 17, vy: 2.5, vz: 0, to: 1 } : t < 0 ? { x: lerp(-2.2, 0.8, u / -T), y: lerp(0.4, 1.5, u / -T), z: 0, vx: 6, vy: 2.4, vz: 0 } : fly(t, 0.8, 1.5, 0, [-3.5, 27, 6.8]) };
  },
  DF: (t) => ({ p: { ...run(t, 9.2, 0.95, 0.31, 0.34), dir: 0.32, act: act('slide', t, -0.3, 0.3, 1.4, 0.32) }, b: t < 0 ? { x: 3.1 - 4.5 * t, y: 1.0 - 1.4 * t, z: 0, vx: -4.5, vy: -1.4, vz: 0 } : fly(t, 3.1, 1.0, 0, [15, 13, 4.5]) }),
  GK: (t) => ({ p: { x: -1.6 + 1.7 * smooth((t + 0.42) / 0.42) + roll(3, Math.max(0, t), 0.12), y: 0, vx: 0, vy: 0, dir: DOWN, act: act('dive', t, -0.34, 0.34, 1.5, 0, 16) }, b: t < 0 ? { x: 4.6 + 3 * t, y: 1.2 - 27 * t, z: 1.6 - 3 * t, vx: 3, vy: -27, vz: 0 } : { own: 1 } }),
  // the second movement of each position, so that two men of one position do not come in alike (moveOf)
  FW3: (t) => ({ p: { ...run(t, 3.6, -0.38, 0.92, 0.2), dir: 1.95, act: act('trap', t, 0, 0, 0.5, 1.95, 8) }, b: t < 0 ? { x: 0.5 - 9 * t, y: 1.0 - 2 * t, z: 0.9 - 4 * t - 4.9 * t * t, vx: -9, vy: -2, vz: -4, to: 1 } : { x: 0.5 - roll(1.2, t, 0.3), y: 1.0 + roll(2.2, t, 0.3), z: Math.max(0, 0.9 + 0.8 * t - 4.9 * t * t), vx: -1, vy: 2, vz: 0 } }),
  MF3: (t) => ({ p: { ...run(t, 6.6, -0.6, 0.8, 0.3), dir: 2.21, act: act('pass', t, -0.2, 0.2, 0.62, DOWN + 0.3) }, b: t < 0 ? { x: -0.75 - 3 * t, y: 1.4 + 4 * t, z: 0, vx: -3, vy: 4, vz: 0 } : fly(t, -0.75, 1.4, 0, [-8, 12, 0]) }),
  DF3: (t) => ({ p: { ...run(t, 4.4, -0.3, 0.95, 0.24), dir: 1.87, act: act('header', t, -0.36, 0.36, 0.95, DOWN + 0.1, 21) }, b: t < 0 ? { x: -0.25 + 5 * t, y: 1.35 - 10 * t, z: 2.1 - 3.4 * t - 4.9 * t * t, vx: 5, vy: -10, vz: -3 } : fly(t, -0.25, 1.35, 2.1, [-4.5, 22, 4.5]) }),
  GK3: (t) => ({ p: { x: -1.1 * (1 - smooth((t + 0.5) / 0.5)), y: 0, vx: t < 0 ? 2 : 0, vy: 0, dir: DOWN, act: act('catch', t, -0.24, 0.24, 0.85, DOWN, 21) }, b: t < 0 ? { x: 2 * t, y: 1.5 - 25 * t, z: 2.1 - 2.4 * t, vx: 2, vy: -25, vz: 0 } : { own: 1 } }),
  FW2: (t) => ({ p: { ...run(t, 8.2, -0.6, 0.8, 0.26), dir: 2.21, act: act('finesse', t, -0.34, 0.34, 0.95, DOWN + 0.12) }, b: t < 0 ? { x: -0.85 - 3.4 * t, y: 1.55 + 4.4 * t, z: 0, vx: -3.4, vy: 4.4, vz: 0 } : fly(t, -0.85, 1.55, 0, [-2.4, 29, 7]) }),
  MF2: (t) => ({ p: { ...run(t, 7.2, 0.4, 0.92, 0.28), dir: 1.16, act: act('long', t, -0.36, 0.36, 1, DOWN - 0.1) }, b: t < 0 ? { x: 0.8 + 2.2 * t, y: 1.5 + 4.6 * t, z: 0, vx: 2.2, vy: 4.6, vz: 0 } : fly(t, 0.8, 1.5, 0, [-3, 27, 9]) }),
  DF2: (t) => ({ p: { ...run(t, 5.4, -0.3, 0.95, 0.26), dir: 1.87, act: act('header', t, -0.4, 0.4, 1.05, DOWN + 0.1, 23) }, b: t < 0 ? { x: -0.25 + 5 * t, y: 1.35 - 11 * t, z: 2.3 - 3.6 * t - 4.9 * t * t, vx: 5, vy: -11, vz: -3 } : fly(t, -0.25, 1.35, 2.3, [-4.5, 25, 5.5]) }),
  GK2: (t) => ({ p: { x: 1.3 * (1 - smooth((t + 0.46) / 0.46)), y: 0, vx: t < 0 ? -2.5 : 0, vy: 0, dir: DOWN, act: act('punch', t, -0.32, 0.32, 1.05, DOWN, 24) }, b: t < 0 ? { x: 0.1 - 2.5 * t, y: 1.1 - 27 * t, z: 2.4 - 2.6 * t, vx: -2.5, vy: -27, vz: 0 } : fly(t, 0.1, 1.1, 2.4, [5, 24, 6]) }),
  // 스타 and 레전드: the great moment
  FW9: (t) => ({ p: { ...run(t, 6.6, 0.45, 0.89, 0.28), dir: 1.05, act: act('volley', t, -0.38, 0.38, 1.05, DOWN - 0.1, 9) }, b: t < 0 ? { x: 0.9 - 6.5 * t, y: 1.5 + 1.5 * t, z: 0.9 - 6.2 * t - 4.9 * t * t, vx: -6.5, vy: 1.5, vz: -6 } : fly(t, 0.9, 1.5, 0.9, [1.2, 34, 4.2]) }),
  MF9: (t) => {
    // out of the air on his chest, and struck as it drops
    const T = -0.62, u = t - T;
    return { p: { x: t < 0 ? 2.2 * t : roll(2.5, t, 0.3), y: t < 0 ? 3.4 * t : roll(5, t, 0.3), vx: t < 0 ? 2.2 : 2.5 * Math.exp(-t / 0.3), vy: t < 0 ? 3.4 : 5 * Math.exp(-t / 0.3), dir: lerp(1.9, 1.45, smooth(u / 0.3)), act: u < 0 ? null : t < -0.36 ? act('trap', t, T, 0, 0.4, 1.9, 14) : act('volley', t, -0.36, 0.36, 1.05, DOWN - 0.05, 7) },
      b: u < 0 ? { x: -0.8 + 9 * u, y: 0.3 - 12 * u * 0.4, z: 1.45 - 5.5 * u - 4.9 * u * u, vx: 9, vy: -4.8, vz: -5, to: 1 } : t < 0 ? { x: lerp(-0.8, 0.95, u / -T), y: lerp(0.3, 1.5, u / -T), z: 1.45 + 1.0 * u - 4.9 * u * u * 0.72, vx: 2.8, vy: 2, vz: 0 } : fly(t, 0.95, 1.5, 0.71, [-1.6, 34, 4.6]) };
  },
  DF9: (t) => ({ p: { ...run(t, 5.2, 0.3, 0.95, 0.26), dir: 1.27, act: act('header', t, -0.42, 0.42, 1.05, DOWN - 0.1, 23) }, b: t < 0 ? { x: 0.25 - 5 * t, y: 1.35 - 11 * t, z: 2.3 - 3.6 * t - 4.9 * t * t, vx: -5, vy: -11, vz: -3 } : fly(t, 0.25, 1.35, 2.3, [4.5, 25, 5.5]) }),
  GK9: (t) => ({ p: { x: -1.9 + 1.9 * smooth((t + 0.44) / 0.44) + roll(3.6, Math.max(0, t), 0.14), y: 0, vx: 0, vy: 0, dir: DOWN, act: act('dive', t, -0.38, 0.38, 1.5, 0, 21) }, b: t < 0 ? { x: 4.2 + 3 * t, y: 1.2 - 30 * t, z: 2.1 - 2.6 * t, vx: 3, vy: -30, vz: 0 } : { own: 1 } }),
  FW8: (t) => ({ p: { ...run(t, 6, -0.4, 0.92, 0.28), dir: 1.98, act: act('header', t, -0.42, 0.42, 1.05, DOWN + 0.1, 23) }, b: t < 0 ? { x: 0.2 - 8 * t, y: 1.35 - 6 * t, z: 2.3 - 3.6 * t - 4.9 * t * t, vx: -8, vy: -6, vz: -3 } : fly(t, 0.2, 1.35, 2.3, [-2, 30, -2]) }),
  // he comes out of the tunnel, and runs on (t = 0: the second clue)
  walk: (t, pos) => { const v = 2.5 + 3.8 * smooth((t + 0.05) / 0.5), d = t < 0 ? 2.5 * t : 2.5 * t + 3.8 * (t < 0.45 ? 0.45 * (t / 0.45) ** 2 * 0.5 : t - 0.225); return { p: { x: 0, y: d, vx: 0, vy: v, dir: DOWN, act: null }, b: pos === 'GK' || pos === 'FW' || pos === 'MF' ? { own: 1 } : null }; },
  // he is glad: with his arms out towards us, on his knees, with a fist
  wings: (t) => ({ p: { x: 0, y: roll(6.4, Math.max(0, t), 1.1), vx: 0, vy: 6.4 * Math.exp(-Math.max(0, t) / 1.1), dir: DOWN, act: { kind: 'cheer', t: t + 1, len: 9, hit: -1, dir: DOWN, v: 0 } }, b: null }),
  knees: (t) => ({ p: { x: 0, y: roll(7, Math.max(0, t), 0.42), vx: 0, vy: 0, dir: DOWN, act: { kind: 'cheer', t: t + 1.6, len: 9, hit: -1, dir: DOWN, v: 0 } }, b: null }),
  arms: (t) => ({ p: { x: 0, y: roll(3.4, Math.max(0, t), 0.7), vx: 0, vy: 3.4 * Math.exp(-Math.max(0, t) / 0.7), dir: DOWN, act: { kind: 'cheer', t: t + 1, len: 9, hit: -1, dir: DOWN, v: 0 } }, b: null }),
  kneel: (t) => ({ p: { x: 0, y: 0, vx: 0, vy: 0, dir: DOWN, act: { kind: 'cheer', t: t + 1, len: 9, hit: -1, dir: DOWN, v: 0 } }, b: null }),
  fist: (t) => ({ p: { x: 0, y: 0, vx: 0, vy: 0, dir: DOWN, act: { kind: 'cheer', t: t + 1, len: 9, hit: -1, dir: DOWN, v: 0 } }, b: null }),
};
/** The two movements of each position: of a 루키, of a 주전 and an 에이스, the great moment of a 스타 and a 레전드. */
const PLAYS = {
  low: { FW: ['FW1', 'FW3'], MF: ['MF1', 'MF3'], DF: ['DF1', 'DF3'], GK: ['GK1', 'GK3'] },
  mid: { FW: ['FW', 'FW2'], MF: ['MF', 'MF2'], DF: ['DF', 'DF2'], GK: ['GK', 'GK2'] },
  top: { FW: ['FW9', 'FW8'], MF: ['MF9', 'MF'], DF: ['DF9', 'DF'], GK: ['GK9', 'GK2'] },
};
/** How he is glad after it: who lies on the grass gets up to his knees. */
const JOYS = { DF: 'kneel', GK: 'kneel', GK9: 'kneel', DF2: 'fist', DF9: 'fist', GK2: 'fist', MF: 'arms', MF2: 'arms', MF9: 'arms' };
/** Which clips a grade plays: { act, joy } by position; move = 0 or 1, which of the two (moveOf). */
export function clipsOf(tier, pos, move = 0) {
  const top = tier === 'star' || tier === 'leg', of = PLAYS[tier === 'rook' ? 'low' : top ? 'top' : 'mid'], a = (of[pos] || of.FW)[move ? 1 : 0];
  return { act: a, joy: JOYS[a] || (tier === 'leg' ? 'knees' : 'wings') };
}
/** Which of the two movements a card has: by its id, but never the one that the last man of his position had (last = 0, 1 or undefined). */
export function moveOf(card, last) { const m = hash(`move${card.id || card.name}`) % 2; return m === last ? 1 - m : m; }

/* ------------------------------------------------------------------ how he stands before his card */

const STANCE = {
  // hands on his hips, feet apart
  hips: { hz: 0.885, lf: 0.05, lr: -0.17, ly: 0.32, rf: 0.02, rr: 0.18, ry: 0.36, la: -0.42, ra: -0.42, lo: 0.78, ro: 0.78, le: 1.78, re: 1.78, lean: -0.03, nod: -0.06 },
  // one boot on the ball
  ball: { hz: 0.895, lf: -0.02, lr: -0.13, ly: 0.3, rf: 0.26, rr: 0.14, rz: 0.2, rh: -0.1, ry: 0.25, la: -0.42, lo: 0.78, le: 1.78, ra: 0.12, ro: 0.2, re: 0.4, lean: 0.02, nod: -0.02 },
  // easy, his weight on one leg, a fist closed
  tall: { hz: 0.89, hr: 0.03, lf: 0.06, lr: -0.16, ly: 0.4, rf: 0, rr: 0.14, ry: 0.22, la: 0.02, lo: 0.26, le: 0.5, ra: 0.02, ro: 0.26, re: 0.5, lean: -0.03, tilt: -0.02, nod: -0.06 },
  // the ball under his arm
  under: { hz: 0.89, lf: 0.04, lr: -0.16, ly: 0.34, rf: 0.02, rr: 0.16, ry: 0.3, la: -0.38, lo: 0.74, le: 1.7, ra: 0.02, ro: 0.62, re: 1.35, lean: -0.02, nod: -0.05 },
};
/** The stance of a man, by who he is: keepers with the ball under the arm. */
export const stanceOf = (card, look) => (card.pos === 'GK' ? 'under' : ['hips', 'ball', 'tall'][(look.hair + look.boots + look.tone) % 3]);

/* ------------------------------------------------------------------ where he looks */

/** A turn of the head from one angle to another: soft at both ends. marks = [[t, angle], ..]: at t he begins to turn to that angle and takes `ms`. */
const turns = (t, marks, len) => { let v = marks[0][1]; for (const [at, to] of marks.slice(1)) v = lerp(v, to, smooth((t - at) / len)); return v; };
/** As he comes out (t in seconds, 0 = the second clue): over the stand on one side, over the other, then ahead. */
export const walkLook = (t) => turns(t, [[0, 0], [-0.42, 0.75], [-0.02, -0.7], [0.34, 0]], 0.3);
/** The light meets his face (u = parts of that step, which takes ms): he comes round to us from the side, from less far where there is less time. */
export const faceLook = (u, ms = 430) => 1.12 * Math.min(1, ms / 430) * (1 - smooth((u - 0.06) / 0.62));
/** ... and up, as he comes out: down at the grass before him in the tunnel, then his eyes go up into the ground (rad, up is more). */
export const walkChin = (t) => lerp(-0.3, 0.05, smooth((t + 0.5) / 0.75));
/** Before his card (ms since he stands there): to his card, to us for a while, a look to the other side, to us; and again.
 * stay = so long he stands there before it closes: a look is only begun when he is back with us in time. */
export const standLook = (ms, stay = Infinity) => {
  const T = 0.42, t = ms < 0 ? 0 : ms / 1000, from = Math.floor(t / 6.4) * 6.4, end = stay / 1000, brief = end < 2.2, back = brief ? 1.05 : 1.65, marks = [[0, 0]];
  if (from + back + T <= end) marks.push([brief ? 0.35 : 0.75, 0.95], [back, 0]);
  if (from + 4.7 + T <= end) marks.push([3.9, -0.6], [4.7, 0]);
  return turns(t - from, marks, T);
};

/* ------------------------------------------------------------------ the man */


/**
 * Whose look he has: his own, the same on every card of his (28 men, not 84). The match still asks by card and place (view/actors.js
 * wear): when it takes a face for each of them (face.js), both ask with this key.
 */
export const lookKey = (card) => String(card.person || card.name || card.id || 'x');

export function createMan(card) {
  const gk = card.pos === 'GK', id = lookKey(card), slot = gk ? 6 : 0, look = lookOf(id, slot, gk), inks = { ...inksOf(card.lab) };
  if (gk) inks.gloves = inksOf('GKopp').gloves;
  // one man of the fourteen, and nobody else on the pitch
  const stage = new Actors(), body = stage.men[0], O = gk ? BOX : MID;
  stage.men = [body]; body.gk = gk; body.wear({ id }, slot);
  const j = joints(), root = { x: 0, y: 0 }, ball = { on: false, X: 0, Y: 0, r: 0.86, m: ballTurn(), depth: 0, z: 0, trail: [] };
  // (before his card he blinks, and has a small smile or a look that means it, always the same man the same)
  const mien = new Mien(hash(`face${id}`) % 1000 / 1000), smiles = !gk && hash(`smile${id}`) % 5 > 1;
  let turned = 0, stood = NaN, hair = 0, clip = '', at = 0, stance = stanceOf(card, look);
  stage.joy = () => (clip === 'kneel' ? 'knees' : clip);
  const still = poseOf(STANCE[stance]);
  // his head and his skin, as soon as they are here, but only where another picture begins: nobody changes before our eyes
  let stands = false; const h = headOf(card.person), dress = () => { const s = skinOf(card.person); if (h && h.ready) { look.head = h; sharpHead(card.person); } if (s && s.base) look.skin = s; };
  dress();     // (the large picture of his head is asked for when the small one is here: it is not to be in its way)

  const frame = (t) => {
    const s = CLIPS[clip](t, card.pos), q = s.b; body.stare = clip === 'walk' ? walkLook(t) : null; body.chin = clip === 'walk' ? walkChin(t) : null;
    const own = q && q.own ? 0 : -1, p = { x: O.x + s.p.x, y: O.y + s.p.y, vx: s.p.vx || 0, vy: s.p.vy || 0, dir: s.p.dir, act: s.p.act, run: 0 };
    const far = !q, b = own === 0 ? { x: p.x, y: p.y + 1.2, z: 0, vx: p.vx, vy: p.vy, vz: 0, owner: 0, to: -1 } : far ? { x: O.x, y: O.y + 60, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, to: -1 } : { x: O.x + q.x, y: O.y + q.y, z: q.z, vx: q.vx, vy: q.vy, vz: q.vz, owner: -1, to: q.to ? 0 : -1 };
    return { tick: t * 60, phase: 'play', players: [p], ball: b, ctl: [-1, -1], events: [], goals: [], score: [0, 0], story: 1, seen: !far };
  };
  return {
    look, inks, no: numberOf(card), stance, j, root, ball,
    /** His own head is on its way: who waits for it (walkout.js) sees it from the first picture on. dress() puts it on. */
    waits: () => headComing(card.person), dress,
    /** The clip `name` at t seconds. Going on it follows in small steps; another clip, or a time before, begins it anew. */
    film(name, t) {
      if (!CLIPS[name]) return;
      let f = null;
      if (name !== clip || t < at - 1e-6 || t > at + 1.2) { clip = name; stands = false; dress(); at = t - 0.24; stage.tick = NaN; stage.phase = undefined; f = frame(at); stage.update(f, at * 1000); }
      const n = Math.max(1, Math.ceil((t - at) * 60 - 1e-6)), from = at;
      if (t > at || !f) for (let i = 1; i <= n; i++) { f = frame(from + ((t - from) * i) / n); stage.update(f, (f.tick / 60) * 1000); }
      at = t;
      j.x.set(body.j.x); j.y.set(body.j.y); j.d.set(body.j.d); j.z.set(body.j.z);
      for (const k of ['u', 'w', 'sx', 'sy', 'tx', 'ty', 'fx', 'fy', 'face', 'hx', 'hy', 'up', 'nod', 'glad', 'pitch', 'roll', 'sway', 'mien']) j[k] = body.j[k];
      // how far his body lies from where he stands on the pitch belongs to the picture (a dive goes for the ball)
      root.x = f.players[0].x; root.y = f.players[0].y;
      const B = stage.ball; ball.on = f.seen; ball.X = B.X; ball.Y = B.Y; ball.r = B.r; ball.z = B.z; ball.m = B.m; ball.held = B.mode[0] === 'h'; ball.depth = B.mode[0] === 'h' ? 0 : B.y - root.y; ball.before = stage.before(body); root.sx = root.x - O.x; root.sy = root.y - O.y; root.v = body.v; root.trod = body.trod || 0;
    },
    /** He stands before his card, t seconds: he breathes. up 0..1 = how far he has lifted his head; a = where he faces, look = where he looks from there (rad, + = to the left of the picture). */
    stand(t, { up = 1, a = DOWN + 0.1, look: to = 0 } = {}) {
      if (!stands) { stands = true; dress(); j.glad = 0; j.bob = 0; j.mien = mien.w; mien.place(); stood = NaN; hair = 0; }
      const p = still.slice ? still.slice() : new Float64Array(still), b = Math.sin(t * 1.9), n = Math.sin(t * 0.7 + 1);
      p[0] += 0.004 * b - 0.004; p[3] += 0.012 * b; p[7] += 0.62 * (1 - up) + 0.02 * n; p[8] = to - 0.1; p[20] += 0.018 * b; p[23] += 0.018 * b; p[4] += 0.008 * n;
      solve(p, 0, 0, a, j, { tall: look.tall, wide: look.wide });
      // his eyes come up to us from the ground; in the middle of a quick turn his chin goes down a little, and his hair comes after
      const dt = t - stood, way = a + to, passed = dt > 0 && dt < 0.2 ? dt : 0, v = dt > 0 && dt < 0.2 ? (way - turned) / dt : 0; turned = way; stood = t; hair += (clamp(v / 6, -1, 1) - hair) * (1 - Math.exp(-clamp(dt || 0, 0, 0.2) / 0.05));
      j.pitch = lerp(-0.36, 0.02, up) - 0.09 * smooth((Math.abs(v) - 1) / 3.5) + 0.012 * b; j.roll = 0.03 * n * (1 - Math.min(1, Math.abs(v))); j.sway = Math.abs(hair) < 0.004 ? 0 : hair;
      mien.rest(passed, smiles ? JOY : EFFORT, (smiles ? 0.34 : 0.3) * smooth((up - 0.35) / 0.6));
      root.x = root.y = 0; ball.on = stance === 'ball' || stance === 'under'; ball.held = stance === 'under'; ball.r = 0.8; ball.z = 0; ball.depth = 0;
      if (stance === 'ball') { ball.X = j.x[JOINT.RB] - 0.05; ball.Y = j.y[JOINT.RB] + 0.72; ball.before = false; }
      if (stance === 'under') { ball.X = (j.x[JOINT.RH] + j.x[JOINT.RE]) / 2 + (j.x[JOINT.RS] > j.x[JOINT.LS] ? 0.1 : -0.1) * -1; ball.Y = j.y[JOINT.RH] - 0.1; ball.before = false; }
    },
    /** The feet on the picture: the lowest of him. */
    foot: () => Math.max(j.y[JOINT.LT], j.y[JOINT.RT]) + 0.2,
    KZ,
  };
}
