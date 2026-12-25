// view/moves.js - what the body does in every act: attitudes at moments of the act, and how to read them. All are written for a
// right foot, a right arm, a dive to his right; the other side is the same in a mirror. No time runs in here and no man is
// known: view/actors.js asks "how does a shot look a third of the way after the contact" and lays the answer over his steps.

import { AT, POSE } from './figure.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (t) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };

/**
 * An act as keys [u, { what: value }]: u runs from -1 (the act begins) over 0 (its contact) to 1 (it is over); an act without a
 * contact runs from 0 to 1. What an act does not name stays as his steps have it. `rf rr rz rh ry` is the foot that kicks.
 * NO_FOOT acts leave both feet to his steps.
 */
const MOVES = {
  // held back while the key is down: the leg goes behind him, the other arm out for balance; the longer, the further he winds himself up
  charge: [
    [0, { rf: -0.24, rr: 0.12, rz: 0.12, rh: 0.7, ry: 0.4, lean: 0.12, turn: -0.12, hips: 0.16, la: -0.1, lo: 0.6, le: 0.5, ra: 0.35, ro: 0.3, re: 0.8, hz: 0.88, nod: 0.25 }],
    [0.18, { rf: -0.36, rr: 0.12, rz: 0.34, rh: 1.3, ry: 0.35, lean: 0.12, turn: -0.26, hips: 0.32, la: -0.4, lo: 0.9, le: 0.35, ra: 0.55, ro: 0.3, re: 0.75, hz: 0.865, nod: 0.25 }],
    [1, { rf: -0.5, rr: 0.15, rz: 0.56, rh: 1.75, ry: 0.25, lean: 0.24, tilt: -0.06, turn: -0.5, hips: 0.5, la: -0.95, lo: 1.2, le: 0.15, ra: 0.95, ro: 0.35, re: 0.9, hz: 0.82, nod: 0.3 }]],
  // the inside of the foot, low and short
  pass: [
    [-0.45, { rf: -0.42, rr: 0.18, rz: 0.24, rh: 0.7, ry: 0.8, lean: 0.12, tilt: -0.1, turn: -0.16, hips: 0.26, la: -0.4, lo: 0.8, le: 0.3, ra: 0.3, ro: 0.3, re: 0.9, hz: 0.87, nod: 0.2 }],
    [0, { rf: 0.14, rr: 0.12, rz: 0.05, rh: -0.1, ry: 1.2, lean: 0.06, tilt: -0.03, turn: 0.06, hips: 0.14, la: 0.02, lo: 0.68, le: 0.38, ra: -0.2, ro: 0.32, re: 0.6, hz: 0.855, nod: 0.3 }],
    [0.28, { rf: 0.52, rr: 0.02, rz: 0.24, rh: -0.15, ry: 0.8, lean: 0.03, tilt: 0.02, turn: 0.22, hips: -0.06, la: 0.4, lo: 0.42, le: 0.5, ra: -0.46, ro: 0.26, re: 0.42, hz: 0.885, nod: 0.24, lh: 0.2 }],
    [0.66, { rf: 0.38, rr: 0.02, rz: 0.05, rh: -0.12, ry: 0.35, lean: 0.05, tilt: 0.02, turn: 0.16, hips: -0.22, la: 0.36, lo: 0.3, le: 0.6, ra: -0.36, ro: 0.2, re: 0.45, hz: 0.875, nod: 0.1, lh: 0.45 }],
    [1, { rf: 0.24, rr: 0.08, rz: 0, rh: 0, ry: 0.2, lean: 0.07, tilt: 0, turn: 0.03, hips: -0.08, la: 0.15, lo: 0.22, le: 0.65, ra: -0.12, ro: 0.2, re: 0.6, hz: 0.88, nod: 0.05, lh: 0.4 }]],
  // under the ball: far back, he leans away from it and the leg goes up in front of him
  long: [
    [-0.45, { rf: -0.46, rr: 0.15, rz: 0.5, rh: 1.5, ry: 0.3, lean: 0.06, tilt: -0.08, turn: -0.26, hips: 0.44, la: -0.42, lo: 0.95, le: 0.28, ra: 0.24, ro: 0.4, re: 0.7, hz: 0.87, nod: 0.12 }],
    [0, { rf: 0.12, rr: 0.1, rz: 0.04, rh: 0.25, ry: 0.35, lean: -0.1, tilt: -0.08, turn: 0.04, hips: 0.18, la: -0.14, lo: 0.95, le: 0.3, ra: -0.1, ro: 0.5, re: 0.45, hz: 0.87, nod: 0.24 }],
    [0.24, { rf: 0.68, rr: 0, rz: 0.8, rh: 0, ry: 0.1, lean: -0.27, tilt: -0.05, turn: 0.34, hips: -0.1, la: 0.6, lo: 0.7, le: 0.7, ra: -0.85, ro: 0.45, re: 0.35, hz: 0.93, nod: 0.1, lh: 0.45 }],
    [0.55, { rf: 0.54, rr: 0.02, rz: 0.36, rh: -0.05, ry: 0.1, lean: -0.08, tilt: -0.02, turn: 0.2, hips: -0.3, la: 0.55, lo: 0.5, le: 0.8, ra: -0.6, ro: 0.4, re: 0.4, hz: 0.9, nod: 0, lh: 0.75 }],
    [0.84, { rf: 0.34, rr: 0.07, rz: 0.01, rh: -0.08, ry: 0.15, lean: 0.12, tilt: 0, turn: 0.05, hips: -0.2, la: 0.3, lo: 0.35, le: 0.8, ra: -0.35, ro: 0.3, re: 0.55, hz: 0.855, nod: 0, lh: 0.85, lz: 0.02 }],
    [1, { rf: 0.22, rr: 0.09, rz: 0, rh: 0, ry: 0.15, lean: 0.1, tilt: 0, turn: 0, hips: -0.06, la: 0.15, lo: 0.26, le: 0.75, ra: -0.12, ro: 0.26, re: 0.65, hz: 0.87, nod: 0, lh: 0.8, lz: 0.05 }]],
  // the instep through the ball: heel to the back, body over it, and he goes after his leg
  shot: [
    [-0.45, { rf: -0.48, rr: 0.13, rz: 0.6, rh: 1.7, ry: 0.15, lean: 0.2, tilt: -0.12, turn: -0.32, hips: 0.5, la: -0.42, lo: 0.95, le: 0.25, ra: 0.26, ro: 0.36, re: 0.7, hz: 0.855, nod: 0.18 }],
    [0, { rf: 0.12, rr: 0.09, rz: 0.06, rh: 0.7, ry: 0.05, lean: 0.23, tilt: -0.07, turn: 0.04, hips: 0.2, la: -0.12, lo: 0.92, le: 0.45, ra: -0.12, ro: 0.45, re: 0.32, hz: 0.85, nod: 0.32 }],
    [0.24, { rf: 0.68, rr: -0.06, rz: 0.78, rh: 0.45, ry: -0.1, lean: 0.14, tilt: -0.08, turn: 0.5, hips: -0.12, la: 0.72, lo: 0.6, le: 0.85, ra: -1.02, ro: 0.4, re: 0.18, hz: 0.94, nod: 0.18, lh: 0.6 }],
    [0.56, { rf: 0.54, rr: -0.09, rz: 0.34, rh: 0.12, ry: -0.12, lean: 0.12, tilt: -0.04, turn: 0.3, hips: -0.4, la: 0.62, lo: 0.42, le: 1.05, ra: -0.76, ro: 0.36, re: 0.4, hz: 0.91, nod: 0.05, lh: 1.0 }],
    [0.84, { rf: 0.36, rr: 0, rz: 0.01, rh: -0.1, ry: 0, lean: 0.19, tilt: 0, turn: 0.08, hips: -0.28, la: 0.36, lo: 0.32, le: 0.95, ra: -0.4, ro: 0.3, re: 0.65, hz: 0.845, nod: 0, lh: 1.05, lz: 0.03 }],
    [1, { rf: 0.22, rr: 0.07, rz: 0, rh: 0, ry: 0.1, lean: 0.14, tilt: 0, turn: 0, hips: -0.08, la: 0.18, lo: 0.26, le: 0.8, ra: -0.12, ro: 0.26, re: 0.75, hz: 0.865, nod: 0, lh: 0.95, lz: 0.08 }]],
  // round the ball: the leg comes from outside and ends across him, he leans the other way
  finesse: [
    [-0.45, { rf: -0.4, rr: 0.36, rz: 0.4, rh: 1.1, ry: 0.8, lean: 0.12, tilt: -0.16, turn: -0.22, hips: 0.46, la: -0.42, lo: 1.15, le: 0.18, ra: 0.18, ro: 0.4, re: 0.6, hz: 0.86, nod: 0.16 }],
    [0, { rf: 0.12, rr: 0.16, rz: 0.06, rh: 0.1, ry: 0.95, lean: 0.06, tilt: -0.18, turn: 0.04, hips: 0.22, la: -0.08, lo: 1.05, le: 0.2, ra: -0.12, ro: 0.5, re: 0.35, hz: 0.85, nod: 0.26 }],
    [0.28, { rf: 0.6, rr: -0.24, rz: 0.5, rh: 0, ry: 0.25, lean: 0.03, tilt: -0.14, turn: 0.4, hips: -0.18, la: 0.75, lo: 0.7, le: 0.35, ra: -0.6, ro: 0.5, re: 0.15, hz: 0.92, nod: 0.14, lh: 0.45, ly: -0.1 }],
    [0.6, { rf: 0.48, rr: -0.3, rz: 0.28, rh: 0, ry: 0, lean: 0.07, tilt: -0.08, turn: 0.28, hips: -0.44, la: 0.75, lo: 0.45, le: 0.6, ra: -0.56, ro: 0.42, re: 0.2, hz: 0.91, nod: 0.02, lh: 0.7 }],
    [0.86, { rf: 0.34, rr: -0.1, rz: 0.01, rh: -0.06, ry: 0.05, lean: 0.12, tilt: 0, turn: 0.1, hips: -0.28, la: 0.4, lo: 0.35, le: 0.75, ra: -0.35, ro: 0.36, re: 0.45, hz: 0.86, nod: 0, lh: 0.8, lz: 0.02 }],
    [1, { rf: 0.22, rr: 0.04, rz: 0, rh: 0, ry: 0.15, lean: 0.1, tilt: 0, turn: 0, hips: -0.08, la: 0.18, lo: 0.28, le: 0.75, ra: -0.12, ro: 0.28, re: 0.6, hz: 0.87, nod: 0, lh: 0.75, lz: 0.05 }]],
  // out of the air: the leg swings level, the body falls away from it (rz: actors.js puts the boot at the ball's height)
  volley: [
    [-0.5, { rf: -0.32, rr: 0.44, rz: 0.52, rh: 1.1, ry: 0.3, lean: 0.05, tilt: -0.32, turn: -0.4, hips: 0.5, la: -0.5, lo: 1.35, le: 0.15, ra: 0.9, ro: 0.8, re: 0.4, hz: 0.88 }],
    [0, { rf: 0.3, rr: 0.2, rz: 0.5, rh: 0.55, ry: 0, lean: -0.1, tilt: -0.5, turn: 0.1, hips: 0, la: 0.2, lo: 1.4, le: 0.15, ra: -0.4, ro: 1.0, re: 0.2, hz: 0.9, lh: 0.4 }],
    [0.3, { rf: 0.55, rr: -0.34, rz: 0.62, rh: 0.4, ry: -0.1, lean: 0, tilt: -0.42, turn: 0.6, hips: -0.5, la: 1.0, lo: 1.1, le: 0.3, ra: -1.1, ro: 1.0, re: 0.2, hz: 0.92, lh: 0.8 }],
    [0.65, { rf: 0.42, rr: -0.2, rz: 0.26, rh: 0.2, tilt: -0.16, turn: 0.3, hips: -0.2, la: 0.7, lo: 0.7, ra: -0.6, ro: 0.7, hz: 0.87, lh: 0.4 }],
    [1, { rf: 0.24, rr: 0.06, rz: 0.03, rh: 0, ry: 0.2, lean: 0.1, tilt: 0, turn: 0, hips: 0, la: 0.2, lo: 0.3, ra: 0, ro: 0.3, hz: 0.87, lh: 0 }]],
  // arched back, then through the ball with the forehead (up: actors.js, as high as the ball asks)
  header: [
    [-0.7, { lean: -0.32, nod: -0.3, la: 0.8, lo: 0.7, le: 1.35, ra: 0.6, ro: 0.8, re: 1.45, hz: 0.87, turn: 0.16, hips: -0.08 }],
    [0, { lean: 0.26, nod: 0.3, la: -0.35, lo: 0.85, le: 1.3, ra: -0.5, ro: 0.85, re: 1.25, hz: 0.92, turn: -0.08, hips: 0.04 }],
    [0.3, { lean: 0.4, nod: 0.5, la: -0.7, lo: 0.75, le: 0.9, ra: -0.62, ro: 0.8, re: 0.95, hz: 0.91, turn: -0.04 }],
    [0.6, { lean: 0.2, nod: 0.25, la: 0.1, lo: 0.95, le: 0.6, ra: 0.2, ro: 0.95, re: 0.6, hz: 0.89 }],
    [0.84, { lean: 0.3, nod: 0.1, la: 0.35, lo: 0.6, le: 0.7, ra: 0.25, ro: 0.6, re: 0.7, hz: 0.76 }],
    [1, { lean: 0.16, nod: 0.05, la: 0.2, lo: 0.32, le: 0.8, ra: 0.1, ro: 0.32, re: 0.8, hz: 0.85, turn: 0, hips: 0 }]],
  // the first touch: the foot goes back with the ball ...
  trap: [
    [0, { rf: 0.24, rr: 0.09, rz: 0.12, rh: -0.25, ry: 0.9, lean: 0.12, la: 0.3, lo: 0.6, le: 0.5, ra: 0.2, ro: 0.5, re: 0.6, hz: 0.86, nod: 0.35 }],
    [0.45, { rf: 0.12, rr: 0.1, rz: 0.06, rh: 0, ry: 0.9, lean: 0.16, la: 0.2, lo: 0.55, ra: 0.1, ro: 0.45, hz: 0.85, nod: 0.4 }],
    [1, { rf: 0.08, rr: 0.1, rz: 0, rh: 0, ry: 0.3, lean: 0.1, la: 0.1, lo: 0.25, ra: 0.1, ro: 0.25, hz: 0.88, nod: 0.2 }]],
  // ... the thigh comes up under it ...
  thigh: [
    [0, { rf: 0.16, rr: 0.1, rz: 0.4, rh: 0.35, ry: 0.1, lean: -0.08, tilt: -0.1, la: 0.5, lo: 0.95, le: 0.4, ra: 0.3, ro: 0.95, re: 0.4, hz: 0.9, nod: 0.45 }],
    [0.45, { rf: 0.12, rr: 0.1, rz: 0.24, rh: 0.3, lean: 0.02, tilt: -0.05, la: 0.4, lo: 0.8, ra: 0.3, ro: 0.8, hz: 0.88, nod: 0.45 }],
    [1, { rf: 0.08, rr: 0.1, rz: 0, rh: 0, lean: 0.08, tilt: 0, la: 0.1, lo: 0.3, ra: 0.1, ro: 0.3, hz: 0.88, nod: 0.2 }]],
  // ... or the chest makes a bed for it, arms out of the way
  chest: [
    [0, { lean: -0.38, nod: 0.45, la: -0.3, lo: 1.15, le: 0.6, ra: -0.3, ro: 1.15, re: 0.6, hz: 0.88 }],
    [0.45, { lean: -0.2, nod: 0.5, la: -0.1, lo: 0.95, le: 0.6, ra: -0.1, ro: 0.95, re: 0.6, hz: 0.84 }],
    [1, { lean: 0.08, nod: 0.25, la: 0.1, lo: 0.3, ra: 0.1, ro: 0.3, hz: 0.88 }]],
  // a long step to the ball, low, and up again
  tackle: [
    [0, { rf: 0.54, rr: 0.06, rz: 0.06, rh: -0.3, ry: 0.5, lean: 0.14, turn: 0.1, hips: -0.2, la: 0.5, lo: 0.6, le: 0.5, ra: -0.4, ro: 0.65, re: 0.5, hz: 0.78, nod: 0.3, hf: 0.05 }],
    [0.3, { rf: 0.62, rr: 0.03, rz: 0.02, rh: -0.16, ry: 0.5, lean: 0.2, turn: 0.18, hips: -0.26, la: 0.65, lo: 0.75, le: 0.4, ra: -0.55, ro: 0.8, re: 0.4, hz: 0.71, nod: 0.3, hf: 0.08 }],
    [0.6, { rf: 0.52, rr: 0.03, rz: 0, rh: 0, ry: 0.4, lean: 0.22, turn: 0.08, hips: -0.16, la: 0.4, lo: 0.6, le: 0.5, ra: -0.3, ro: 0.7, re: 0.5, hz: 0.75, nod: 0.2, hf: 0.05 }],
    [1, { rf: 0.24, rr: 0.08, rz: 0, rh: 0, ry: 0.2, lean: 0.16, turn: 0, hips: 0, la: 0.2, lo: 0.3, le: 0.7, ra: 0, ro: 0.4, re: 0.7, hz: 0.85, nod: 0.1, hf: 0 }]],
  // down on his left side, the right leg goes for the ball; then he is up over his knee
  slide: [
    [-0.8, { hz: 0.62, lean: -0.1, rf: 0.42, rr: 0.05, rz: 0.12, rh: -0.3, lf: -0.1, lr: -0.12, lz: 0.05, lh: 0.8, la: -0.5, lo: 0.6, ra: 0.5, ro: 0.7, nod: 0.1 }],
    [0, { hz: 0.2, hf: 0.02, lean: -0.82, tilt: -0.24, turn: 0.2, rf: 0.8, rr: 0.03, rz: 0.1, rh: -0.55, ry: 0.1, lf: 0.2, lr: -0.24, lz: 0.03, lh: 0.7, ly: 0.9, la: -1.0, lo: 0.55, le: 0.15, ra: 0.75, ro: 0.95, re: 0.35, nod: 0.5 }],
    [0.5, { hz: 0.17, hf: 0.02, lean: -0.92, tilt: -0.2, turn: 0.16, rf: 0.82, rr: 0.02, rz: 0.07, rh: -0.5, ry: 0.1, lf: 0.22, lr: -0.24, lz: 0.03, lh: 0.7, ly: 0.9, la: -1.05, lo: 0.6, le: 0.1, ra: 0.9, ro: 0.8, re: 0.3, nod: 0.6 }],
    [0.75, { hz: 0.34, hf: 0.05, lean: -0.2, tilt: -0.1, turn: 0.1, rf: 0.4, rr: 0.08, rz: 0.02, rh: 0, ry: 0.1, lf: -0.06, lr: -0.16, lz: 0.03, lh: 1.2, ly: 0.3, la: -0.7, lo: 0.4, le: 0.1, ra: 0.8, ro: 0.5, re: 0.6, nod: 0.2 }],
    [1, { hz: 0.62, hf: 0, lean: 0.3, tilt: 0, turn: 0, rf: 0.22, rr: 0.1, rz: 0, rh: 0, ry: 0.1, lf: -0.2, lr: -0.12, lz: 0.02, lh: 0.9, ly: 0.2, la: 0.1, lo: 0.3, le: 0.6, ra: 0.5, ro: 0.3, re: 0.8, nod: 0 }]],
  // a leg out, arms behind him (legs: actors.js gives the ball's height)
  block: [
    [0, { rf: 0.3, rr: 0.34, rz: 0.28, rh: -0.1, ry: 0.5, lean: 0.02, tilt: -0.2, turn: 0.25, hips: -0.2, la: -0.6, lo: 0.25, le: 0.9, ra: -0.6, ro: 0.3, re: 0.9, hz: 0.82, nod: 0.2 }],
    [0.5, { rf: 0.26, rr: 0.3, rz: 0.16, rh: -0.1, lean: 0.05, tilt: -0.14, turn: 0.2, hips: -0.15, la: -0.55, lo: 0.25, ra: -0.55, ro: 0.3, hz: 0.82 }],
    [1, { rf: 0.12, rr: 0.14, rz: 0, rh: 0, ry: 0.2, lean: 0.08, tilt: 0, turn: 0, hips: 0, la: 0, lo: 0.2, ra: 0, ro: 0.2, hz: 0.87, nod: 0 }]],
  // off his balance: head first, arms going round
  stumble: [
    [0, { lean: 0.3, tilt: 0.12, la: 1.2, lo: 0.9, le: 0.4, ra: -0.6, ro: 1.0, re: 0.4, hz: 0.82, nod: -0.1 }],
    [0.22, { lean: 0.62, tilt: 0.2, turn: 0.3, la: 1.9, lo: 0.9, le: 0.3, ra: -0.9, ro: 1.1, re: 0.3, hz: 0.76, nod: -0.25 }],
    [0.5, { lean: 0.55, tilt: -0.16, turn: -0.3, la: -0.5, lo: 1.1, le: 0.4, ra: 1.7, ro: 0.9, re: 0.4, hz: 0.77, nod: -0.2 }],
    [0.78, { lean: 0.3, tilt: 0.06, turn: 0.1, la: 0.7, lo: 0.8, ra: -0.2, ro: 0.8, hz: 0.83, nod: 0 }],
    [1, { lean: 0.12, tilt: 0, turn: 0, la: 0.1, lo: 0.4, le: 0.7, ra: 0.1, ro: 0.4, re: 0.7, hz: 0.88 }]],
  // brought down: over one knee and a hand on the grass, and up from there
  tumble: [
    [0, { lean: 0.45, tilt: 0.1, hz: 0.76, la: 1.3, lo: 0.6, le: 0.3, ra: 0.9, ro: 0.8, re: 0.4, nod: -0.1, lf: -0.2, lr: -0.12, lz: 0.05, lh: 0.8, rf: 0.14, rr: 0.12, rz: 0, rh: 0 }],
    [0.3, { lean: 1.0, tilt: -0.12, turn: 0.35, hz: 0.42, hf: -0.04, la: 1.35, lo: 0.25, le: 0.1, ra: -0.7, ro: 0.9, re: 0.5, nod: -0.2, lf: -0.46, lr: -0.12, lz: 0.03, lh: 1.5, rf: 0.2, rr: 0.14, rz: 0, rh: 0 }],
    [0.55, { lean: 0.95, tilt: -0.1, turn: 0.3, hz: 0.43, hf: -0.02, la: 1.25, lo: 0.2, le: 0.15, ra: -0.3, ro: 0.6, re: 0.9, nod: -0.1, lf: -0.44, lr: -0.12, lz: 0.03, lh: 1.5, rf: 0.2, rr: 0.14, rz: 0, rh: 0 }],
    [0.8, { lean: 0.55, tilt: 0, turn: 0, hz: 0.66, hf: 0, la: 0.6, lo: 0.3, le: 0.5, ra: 0.5, ro: 0.3, re: 0.9, nod: 0, lf: -0.26, lr: -0.11, lz: 0.03, lh: 1.0, rf: 0.14, rr: 0.12, rz: 0, rh: 0 }],
    [1, { lean: 0.14, hz: 0.87, la: 0.1, lo: 0.25, le: 0.7, ra: 0.1, ro: 0.25, re: 0.7, lf: -0.06, lz: 0, lh: 0.25, lr: -0.11, rf: 0.08, rz: 0, rh: 0, rr: 0.11 }]],
  // forward over his feet, hands first, and flat
  fall: [
    [0, { lean: 0.5, hz: 0.78, la: 1.5, lo: 0.4, le: 0.3, ra: 1.3, ro: 0.4, re: 0.3, nod: -0.2 }],
    [0.45, { lean: 1.1, hz: 0.44, hf: 0.08, la: 1.75, lo: 0.35, le: 0.5, ra: 1.65, ro: 0.35, re: 0.5, nod: -0.5, lf: -0.42, lz: 0.03, lh: 1.2, lr: -0.12, rf: -0.5, rz: 0.12, rh: 1.4, rr: 0.12 }],
    [0.8, { lean: 1.42, hz: 0.17, hf: 0.05, la: 2.3, lo: 0.5, le: 0.9, ra: 2.2, ro: 0.5, re: 0.9, nod: -0.4, lf: -0.72, lz: 0.03, lh: 1.5, lr: -0.12, rf: -0.68, rz: 0.1, rh: 1.6, rr: 0.13 }],
    [1, { lean: 1.45, hz: 0.15, hf: 0.05, la: 2.3, lo: 0.6, le: 1.1, ra: 2.2, ro: 0.6, re: 1.1, nod: -0.3, lf: -0.74, lz: 0.03, lh: 1.5, lr: -0.13, rf: -0.72, rz: 0.03, rh: 1.6, rr: 0.13 }]],
  // from the ground: on his hands, over one knee, and he stands
  getup: [
    [0, { lean: 1.42, hz: 0.16, hf: 0.05, la: 1.9, lo: 0.4, le: 1.2, ra: 1.9, ro: 0.4, re: 1.2, nod: -0.3, lf: -0.7, lz: 0.03, lh: 1.4, lr: -0.12, rf: -0.7, rz: 0.03, rh: 1.4, rr: 0.12 }],
    [0.35, { lean: 1.0, hz: 0.46, hf: 0, la: 1.35, lo: 0.25, le: 0.1, ra: 1.35, ro: 0.25, re: 0.1, nod: -0.3, lf: -0.46, lz: 0.03, lh: 1.3, lr: -0.12, rf: -0.2, rz: 0.03, rh: 1.1, rr: 0.12 }],
    [0.68, { lean: 0.6, hz: 0.6, hf: 0, la: 0.7, lo: 0.3, le: 0.4, ra: 0.9, ro: 0.2, re: 0.7, nod: -0.1, lf: -0.3, lz: 0.02, lh: 1.1, lr: -0.12, rf: 0.12, rz: 0, rh: 0, rr: 0.12 }],
    [1, { lean: 0.14, hz: 0.86, hf: 0, la: 0.1, lo: 0.25, le: 0.6, ra: 0.1, ro: 0.25, re: 0.6, nod: 0, lf: -0.05, lz: 0, lh: 0.2, lr: -0.12, rf: 0.06, rz: 0, rh: 0, rr: 0.12 }]],
  // the keeper to his right, by height: the near leg pushes, the body is laid out, both hands to the ball (hands: actors.js)
  diveLow: [
    [-1, { hz: 0.66, lean: 0.3, tilt: 0.25, hr: 0.05, la: 0.7, lo: 0.6, le: 0.9, ra: 0.7, ro: 0.9, re: 0.7 }],
    [-0.4, { hz: 0.42, lean: 0.3, tilt: 0.75, hr: 0.22, rf: 0.02, rr: 0.1, rz: 0.02, rh: 0.6, lf: -0.06, lr: -0.32, lz: 0.05, lh: 0.8, la: 1.7, lo: 0.3, le: 0.4, ra: 1.6, ro: 0.7, re: 0.3 }],
    [0, { hz: 0.2, lean: 0.24, tilt: 1.28, hr: 0.34, rf: -0.1, rr: -0.36, rz: 0.06, rh: 0.9, lf: -0.02, lr: -0.46, lz: 0.3, lh: 1.0, la: 2.7, lo: 0.1, le: 0.1, ra: 2.6, ro: 0.2, re: 0.1, nod: -0.1 }],
    [0.3, { hz: 0.16, lean: 0.2, tilt: 1.38, hr: 0.36, rf: -0.12, rr: -0.4, rz: 0.04, rh: 1.0, lf: 0, lr: -0.42, lz: 0.18, lh: 1.0, la: 2.5, lo: 0.1, le: 0.5, ra: 2.5, ro: 0.2, re: 0.4, nod: 0 }],
    [1, { hz: 0.15, lean: 0.3, tilt: 1.3, hr: 0.34, rf: 0.08, rr: -0.26, rz: 0.03, rh: 0.9, lf: 0.12, lr: -0.3, lz: 0.14, lh: 0.9, la: 1.7, lo: 0.2, le: 1.0, ra: 1.8, ro: 0.2, re: 0.9, nod: 0.1 }]],
  diveMid: [
    [-1, { hz: 0.68, lean: 0.28, tilt: 0.25, hr: 0.05, la: 0.8, lo: 0.6, le: 0.9, ra: 0.8, ro: 0.9, re: 0.7 }],
    [-0.4, { hz: 0.7, lean: 0.2, tilt: 0.75, hr: 0.25, rf: 0.02, rr: 0.02, rz: 0.03, rh: 0.9, lf: -0.05, lr: -0.34, lz: 0.16, lh: 0.9, la: 1.9, lo: 0.3, le: 0.3, ra: 1.8, ro: 0.6, re: 0.2 }],
    [0, { hz: 0.62, lean: 0.12, tilt: 1.2, hr: 0.4, rf: -0.12, rr: -0.36, rz: 0.36, rh: 1.1, lf: 0, lr: -0.36, lz: 0.62, lh: 1.1, la: 2.8, lo: 0.1, le: 0.1, ra: 2.7, ro: 0.15, re: 0.1, nod: -0.1 }],
    [0.3, { hz: 0.28, lean: 0.16, tilt: 1.4, hr: 0.5, rf: -0.14, rr: -0.3, rz: 0.12, rh: 1.1, lf: 0.04, lr: -0.34, lz: 0.34, lh: 1.0, la: 2.6, lo: 0.1, le: 0.4, ra: 2.5, ro: 0.2, re: 0.3, nod: 0 }],
    [0.55, { hz: 0.16, lean: 0.24, tilt: 1.36, hr: 0.5, rf: 0, rr: -0.24, rz: 0.03, rh: 1.0, lf: 0.08, lr: -0.24, lz: 0.16, lh: 0.9, la: 2.2, lo: 0.1, le: 0.8, ra: 2.2, ro: 0.2, re: 0.7 }],
    [1, { hz: 0.15, lean: 0.32, tilt: 1.28, hr: 0.46, rf: 0.1, rr: -0.18, rz: 0.03, rh: 0.9, lf: 0.14, lr: -0.2, lz: 0.14, lh: 0.8, la: 1.7, lo: 0.2, le: 1.0, ra: 1.8, ro: 0.2, re: 0.9, nod: 0.1 }]],
  diveHigh: [
    [-1, { hz: 0.64, lean: 0.26, tilt: 0.15, hr: 0.03, la: 0.9, lo: 0.5, le: 0.9, ra: 1.0, ro: 0.7, re: 0.8 }],
    [-0.4, { hz: 0.95, lean: 0.08, tilt: 0.42, hr: 0.2, rf: 0, rr: 0.06, rz: 0.06, rh: 1.1, lf: 0.12, lr: -0.16, lz: 0.34, lh: 0.8, la: 2.4, lo: 0.3, le: 0.3, ra: 2.4, ro: 0.4, re: 0.2 }],
    [0, { hz: 1.12, lean: 0, tilt: 0.86, hr: 0.4, rf: -0.12, rr: -0.12, rz: 0.52, rh: 1.2, lf: 0.08, lr: -0.12, lz: 0.86, lh: 1.0, la: 2.95, lo: 0.1, le: 0.05, ra: 2.9, ro: 0.1, re: 0.05, nod: -0.3 }],
    [0.32, { hz: 0.7, lean: 0.12, tilt: 1.25, hr: 0.56, rf: -0.14, rr: -0.16, rz: 0.36, rh: 1.1, lf: 0.02, lr: -0.12, lz: 0.6, lh: 1.0, la: 2.7, lo: 0.2, le: 0.3, ra: 2.6, ro: 0.2, re: 0.3, nod: -0.1 }],
    [0.6, { hz: 0.18, lean: 0.24, tilt: 1.36, hr: 0.6, rf: 0, rr: -0.1, rz: 0.04, rh: 1.0, lf: 0.08, lr: -0.12, lz: 0.2, lh: 0.9, la: 2.2, lo: 0.2, le: 0.8, ra: 2.2, ro: 0.2, re: 0.7 }],
    [1, { hz: 0.15, lean: 0.32, tilt: 1.28, hr: 0.56, rf: 0.12, rr: -0.06, rz: 0.03, rh: 0.9, lf: 0.16, lr: -0.08, lz: 0.14, lh: 0.8, la: 1.7, lo: 0.2, le: 1.0, ra: 1.8, ro: 0.2, re: 0.9, nod: 0.1 }]],
  // the keeper on his feet (hands: actors.js)
  catchLow: [
    [0, { hz: 0.5, lean: 0.85, rf: 0.1, rr: 0.14, lf: -0.14, lr: -0.12, lh: 1.0, rh: 0, la: 1.1, lo: 0.2, le: 0.2, ra: 1.1, ro: 0.2, re: 0.2, nod: 0.3 }],
    [0.55, { hz: 0.62, lean: 0.6, rf: 0.1, rr: 0.14, lf: -0.1, lr: -0.12, lh: 0.8, rh: 0, la: 0.9, lo: 0.2, le: 1.3, ra: 0.9, ro: 0.2, re: 1.3, nod: 0.3 }],
    [1, { hz: 0.86, lean: 0.14, la: 0.7, lo: 0.2, le: 1.6, ra: 0.7, ro: 0.2, re: 1.6, nod: 0.1 }]],
  catchMid: [
    [0, { hz: 0.8, lean: 0.24, la: 1.35, lo: 0.1, le: 0.3, ra: 1.35, ro: 0.1, re: 0.3, nod: 0.1 }],
    [0.5, { hz: 0.8, lean: 0.3, la: 0.9, lo: 0.2, le: 1.3, ra: 0.9, ro: 0.2, re: 1.3, nod: 0.3 }],
    [1, { hz: 0.88, lean: 0.1, la: 0.7, lo: 0.2, le: 1.6, ra: 0.7, ro: 0.2, re: 1.6, nod: 0.1 }]],
  catchHigh: [
    [0, { hz: 0.94, lean: -0.02, la: 2.6, lo: 0.1, le: 0.1, ra: 2.6, ro: 0.1, re: 0.1, nod: -0.35 }],
    [0.4, { hz: 0.86, lean: 0.12, la: 1.7, lo: 0.2, le: 1.0, ra: 1.7, ro: 0.2, re: 1.0, nod: 0 }],
    [1, { hz: 0.88, lean: 0.12, la: 0.7, lo: 0.2, le: 1.6, ra: 0.7, ro: 0.2, re: 1.6, nod: 0.1 }]],
  parry: [
    [0, { hz: 0.8, lean: 0.12, tilt: 0.3, la: 1.7, lo: 0.4, le: 0.2, ra: 1.8, ro: 0.7, re: 0.1, nod: 0 }],
    [0.35, { hz: 0.78, lean: 0.12, tilt: 0.36, la: 1.4, lo: 0.6, le: 0.3, ra: 1.5, ro: 1.0, re: 0.2, nod: 0 }],
    [1, { hz: 0.82, lean: 0.2, tilt: 0, la: 0.6, lo: 0.6, le: 0.9, ra: 0.6, ro: 0.6, re: 0.9, nod: 0 }]],
  punch: [
    [-0.8, { hz: 0.8, lean: 0.1, la: 1.0, lo: 0.2, le: 2.1, ra: 1.0, ro: 0.2, re: 2.1, nod: -0.2 }],
    [0, { hz: 0.94, lean: 0.12, la: 2.3, lo: 0.05, le: 0.05, ra: 2.3, ro: 0.05, re: 0.05, nod: -0.3 }],
    [0.3, { hz: 0.92, lean: 0.16, la: 2.0, lo: 0.2, le: 0.1, ra: 2.0, ro: 0.2, re: 0.1, nod: -0.2 }],
    [0.7, { hz: 0.78, lean: 0.24, la: 0.9, lo: 0.5, le: 0.7, ra: 0.9, ro: 0.5, re: 0.7, nod: 0 }],
    [1, { hz: 0.84, lean: 0.18, la: 0.5, lo: 0.5, le: 0.9, ra: 0.5, ro: 0.5, re: 0.9 }]],
  // over the shoulder, the left arm shows the way
  throw: [
    [-1, { lean: 0, turn: 0.3, ra: 0.6, ro: 0.4, re: 1.4, la: 0.8, lo: 0.2, le: 0.9, hz: 0.88 }],
    [-0.45, { lean: -0.2, turn: 0.75, ra: -2.2, ro: 0.75, re: 0.8, la: 1.5, lo: 0.1, le: 0.1, hz: 0.88, lf: 0.26, lr: -0.09, lz: 0.08, rf: -0.2, rr: 0.1, rh: 0.4 }],
    [0, { lean: 0.12, turn: -0.2, ra: 2.35, ro: 0.3, re: 0.15, la: 0.9, lo: 0.3, le: 0.6, hz: 0.87, lf: 0.26, lr: -0.09, lz: 0, rf: -0.28, rr: 0.1, rh: 0.9 }],
    [0.35, { lean: 0.42, turn: -0.65, ra: 0.9, ro: -0.1, re: 0.2, la: -0.4, lo: 0.5, le: 0.7, hz: 0.84, lf: 0.22, lr: -0.09, lz: 0, rf: -0.26, rr: 0.1, rh: 1.1 }],
    [1, { lean: 0.12, turn: 0, ra: 0.1, ro: 0.2, re: 0.5, la: 0.1, lo: 0.2, le: 0.5, hz: 0.88, lf: 0.08, lz: 0, rf: 0, rh: 0.1 }]],
  // out of his hands and up the pitch: the highest leg of all
  punt: [
    [-1, { rf: -0.12, rr: 0.1, rz: 0, rh: 0.5, lean: 0.12, la: 1.0, lo: 0.1, le: 0.4, ra: 1.0, ro: 0.1, re: 0.4, hz: 0.88 }],
    [-0.4, { rf: -0.5, rr: 0.12, rz: 0.5, rh: 1.6, lean: 0.06, turn: -0.3, hips: 0.4, la: 1.2, lo: 0.6, le: 0.1, ra: 0.6, ro: 0.4, re: 0.4, hz: 0.87, nod: 0.3 }],
    [0, { rf: 0.42, rr: 0.05, rz: 0.36, rh: 0.6, ry: 0, lean: -0.08, turn: 0, hips: 0, la: 0.7, lo: 1.1, le: 0.2, ra: -0.4, ro: 0.7, re: 0.3, hz: 0.88, nod: 0.3, lh: 0.4 }],
    [0.25, { rf: 0.66, rr: -0.05, rz: 1.12, rh: 0.3, ry: 0, lean: -0.24, turn: 0.4, hips: -0.4, la: 1.2, lo: 0.8, le: 0.3, ra: -1.0, ro: 0.7, re: 0.2, hz: 0.97, nod: 0, lh: 1.0 }],
    [0.6, { rf: 0.5, rr: 0.02, rz: 0.5, rh: 0.1, lean: -0.05, turn: 0.2, hips: -0.2, la: 0.7, lo: 0.7, ra: -0.6, ro: 0.6, hz: 0.92, nod: 0, lh: 0.6 }],
    [1, { rf: 0.26, rr: 0.08, rz: 0, rh: -0.1, lean: 0.06, turn: 0, hips: 0, la: 0.1, lo: 0.3, ra: 0, ro: 0.3, hz: 0.88, lh: 0 }]],
};
/** What he does with his body only while his feet run on: lists without a contact, u = the time in periods of the act's own. */
const SHOWS = {
  // the scorer
  wings: [[0, { la: 0.12, lo: 1.42, le: 0.08, ra: 0.12, ro: 1.42, re: 0.08, lean: 0.16, tilt: 0.24, nod: -0.25 }], [0.5, { la: 0.12, lo: 1.42, le: 0.08, ra: 0.12, ro: 1.42, re: 0.08, lean: 0.16, tilt: -0.24, nod: -0.25 }], [1, { la: 0.12, lo: 1.42, le: 0.08, ra: 0.12, ro: 1.42, re: 0.08, lean: 0.16, tilt: 0.24, nod: -0.25 }]],
  arms: [[0, { la: 2.6, lo: 0.55, le: 0.25, ra: 2.6, ro: 0.55, re: 0.25, lean: 0.02, nod: -0.35 }], [0.5, { la: 2.9, lo: 0.4, le: 0.1, ra: 2.9, ro: 0.4, re: 0.1, lean: -0.04, nod: -0.4 }], [1, { la: 2.6, lo: 0.55, le: 0.25, ra: 2.6, ro: 0.55, re: 0.25, lean: 0.02, nod: -0.35 }]],
  fist: [[0, { lr: -0.12, rr: 0.12, hz: 0.7, lean: 0.3, la: 0.2, lo: 0.4, le: 1.5, ra: -0.6, ro: 0.3, re: 1.9, nod: 0.1 }], [0.3, { hz: 0.94, lean: -0.1, la: 0.3, lo: 0.5, le: 1.3, ra: 2.7, ro: 0.15, re: 0.35, nod: -0.4, lz: 0.26, lf: 0.05, lh: 0.6, rz: 0.36, rf: -0.12, rh: 1.1 }], [0.6, { hz: 0.94, lean: -0.06, la: 0.3, lo: 0.6, le: 1.2, ra: 2.9, ro: 0.15, re: 0.2, nod: -0.4, lz: 0.22, lf: 0.05, lh: 0.6, rz: 0.3, rf: -0.12, rh: 1.1 }], [0.85, { hz: 0.74, lean: 0.2, la: 0.2, lo: 0.6, le: 1.3, ra: 1.6, ro: 0.3, re: 1.4, nod: 0, lz: 0, lh: 0, rz: 0, rh: 0 }], [1, { hz: 0.7, lean: 0.3, la: 0.2, lo: 0.4, le: 1.5, ra: -0.6, ro: 0.3, re: 1.9, nod: 0.1 }]],
  sky: [[0, { la: 2.85, lo: 0.12, le: 0.05, ra: 2.85, ro: 0.12, re: 0.05, lean: -0.12, nod: -0.6 }], [0.5, { la: 2.95, lo: 0.2, le: 0.05, ra: 2.95, ro: 0.2, re: 0.05, lean: -0.16, nod: -0.65 }], [1, { la: 2.85, lo: 0.12, le: 0.05, ra: 2.85, ro: 0.12, re: 0.05, lean: -0.12, nod: -0.6 }]],
  knees: [[0, { hz: 0.45, hf: 0, lean: -0.3, nod: -0.35, la: 2.0, lo: 1.0, le: 0.2, ra: 2.0, ro: 1.0, re: 0.2, lf: -0.4, lr: -0.11, lz: 0.02, lh: 1.6, rf: -0.4, rr: 0.11, rz: 0.02, rh: 1.6 }], [0.5, { hz: 0.45, hf: 0, lean: -0.4, nod: -0.45, la: 2.3, lo: 1.1, le: 0.1, ra: 2.3, ro: 1.1, re: 0.1, lf: -0.4, lr: -0.11, lz: 0.02, lh: 1.6, rf: -0.4, rr: 0.11, rz: 0.02, rh: 1.6 }], [1, { hz: 0.45, hf: 0, lean: -0.3, nod: -0.35, la: 2.0, lo: 1.0, le: 0.2, ra: 2.0, ro: 1.0, re: 0.2, lf: -0.4, lr: -0.11, lz: 0.02, lh: 1.6, rf: -0.4, rr: 0.11, rz: 0.02, rh: 1.6 }]],
  // the others around him
  hug: [[0, { la: 1.35, lo: 0.75, le: 0.5, ra: 1.35, ro: 0.75, re: 0.5, lean: 0.2, nod: 0.1 }], [0.5, { la: 1.5, lo: 0.65, le: 0.6, ra: 1.3, ro: 0.8, re: 0.4, lean: 0.24, nod: 0.05 }], [1, { la: 1.35, lo: 0.75, le: 0.5, ra: 1.35, ro: 0.75, re: 0.5, lean: 0.2, nod: 0.1 }]],
  // the other side
  hips: [[0, { la: -0.5, lo: 0.72, le: 1.75, ra: -0.5, ro: 0.72, re: 1.75, lean: 0.1, nod: 0.75 }], [0.5, { la: -0.5, lo: 0.7, le: 1.75, ra: -0.5, ro: 0.7, re: 1.75, lean: 0.14, nod: 0.85, look: 0.25 }], [1, { la: -0.5, lo: 0.72, le: 1.75, ra: -0.5, ro: 0.72, re: 1.75, lean: 0.1, nod: 0.75, look: 0 }]],
  head: [[0, { la: 2.35, lo: 0.95, le: 2.2, ra: 2.35, ro: 0.95, re: 2.2, lean: 0.02, nod: 0.25 }], [0.5, { la: 2.35, lo: 0.95, le: 2.2, ra: 2.35, ro: 0.95, re: 2.2, lean: 0.12, nod: 0.5 }], [1, { la: 2.35, lo: 0.95, le: 2.2, ra: 2.35, ro: 0.95, re: 2.2, lean: 0.02, nod: 0.25 }]],
  bent: [[0, { hz: 0.72, lean: 0.85, la: 0.95, lo: 0.18, le: 0.15, ra: 0.95, ro: 0.18, re: 0.15, nod: 0.6, lr: -0.17, rr: 0.17 }], [0.5, { hz: 0.72, lean: 0.9, la: 0.98, lo: 0.18, le: 0.15, ra: 0.98, ro: 0.18, re: 0.15, nod: 0.7, lr: -0.17, rr: 0.17 }], [1, { hz: 0.72, lean: 0.85, la: 0.95, lo: 0.18, le: 0.15, ra: 0.95, ro: 0.18, re: 0.15, nod: 0.6, lr: -0.17, rr: 0.17 }]],
  slump: [[0, { la: 0.12, lo: 0.1, le: 0.1, ra: 0.12, ro: 0.1, re: 0.1, lean: 0.2, nod: 0.95, hz: 0.88 }], [1, { la: 0.12, lo: 0.1, le: 0.1, ra: 0.12, ro: 0.1, re: 0.1, lean: 0.2, nod: 0.95, hz: 0.88 }]],
  sit: [[0, { hz: 0.44, lean: 0.3, nod: 0.8, la: 0.55, lo: 0.2, le: 0.2, ra: 0.55, ro: 0.2, re: 0.2, lf: -0.38, lr: -0.16, lz: 0.02, lh: 1.6, rf: -0.38, rr: 0.16, rz: 0.02, rh: 1.6 }], [1, { hz: 0.44, lean: 0.36, nod: 0.9, la: 0.55, lo: 0.2, le: 0.2, ra: 0.55, ro: 0.2, re: 0.2, lf: -0.38, lr: -0.16, lz: 0.02, lh: 1.6, rf: -0.38, rr: 0.16, rz: 0.02, rh: 1.6 }]],
};

/** For every act, for every number it moves, its keys in order: [place in the attitude, [u, v], ...]. */
export const compile = (keys) => {
  const at = new Map();
  for (const [u, o] of keys) for (const [k, v] of Object.entries(o)) { if (!at.has(AT[k])) at.set(AT[k], []); at.get(AT[k]).push([u, v]); }
  return [...at].map(([i, list]) => ({ i, list }));
};
const TRACKS = Object.freeze(Object.fromEntries(Object.entries({ ...MOVES, ...SHOWS }).map(([k, v]) => [k, compile(v)])));
export const MOVE_NAMES = Object.freeze(Object.keys(MOVES));
export const SHOW_NAMES = Object.freeze(Object.keys(SHOWS));
/** Does this act take his kicking foot (his standing foot, his knees)? */
const FEET = [AT.lf, AT.rf];
export const takesFoot = (name) => { const t = TRACKS[name] || []; return { stand: t.some((c) => c.i === FEET[0]), kick: t.some((c) => c.i === FEET[1]) }; };

/** Left and right change places, and what points to the right points to the left. */
const SWAP = POSE.map((k, i) => (/^l[frzhyaoe]$/.test(k) ? AT[`r${k[1]}`] : /^r[frzhyaoe]$/.test(k) ? AT[`l${k[1]}`] : i));
const FLIP = POSE.map((k) => (['hr', 'tilt', 'turn', 'hips', 'look', 'lr', 'rr', 'roll'].includes(k) ? -1 : 1));

/**
 * Lays the act `name` at u over the attitude p (the list of figure.js POSE), w = how much of it. left = the same in a mirror.
 * Between its keys a number goes as a spring would: no corners at the keys.
 */
export function lay(name, u, p, o) { return layOn(TRACKS[name], u, p, o); }
/** The same with the keys of compile() instead of a name (cele.js). */
export function layOn(t, u, p, { left = false, w = 1 } = {}) {
  if (!t || !(w > 0)) return p;
  for (const c of t) {
    const l = c.list, n = l.length;
    let v;
    if (u <= l[0][0]) v = l[0][1];
    else if (u >= l[n - 1][0]) v = l[n - 1][1];
    else {
      let i = 1; while (l[i][0] < u) i++;
      const [u0, a] = l[i - 1], [u1, b] = l[i], d = u1 - u0, x = (u - u0) / d, slope = (k) => (k <= 0 || k >= n - 1 ? 0 : (l[k + 1][1] - l[k - 1][1]) / (l[k + 1][0] - l[k - 1][0]));
      const m0 = slope(i - 1) * d, m1 = slope(i) * d, x2 = x * x, x3 = x2 * x;
      v = (2 * x3 - 3 * x2 + 1) * a + (x3 - 2 * x2 + x) * m0 + (3 * x2 - 2 * x3) * b + (x3 - x2) * m1;
    }
    const i = left ? SWAP[c.i] : c.i;
    if (left) v *= FLIP[c.i];
    p[i] += (v - p[i]) * w;
  }
  return p;
}
/** The act's u for its time t (s): -1 where it begins, 0 at the contact, 1 at its end; without a contact 0 to 1. */
export const partOf = (act) => (act.hit > 0 && act.t < act.hit ? act.t / act.hit - 1 : clamp((act.t - Math.max(0, act.hit)) / Math.max(0.05, act.len - Math.max(0, act.hit)), 0, 1));
