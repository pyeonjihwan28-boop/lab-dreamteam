// view/cele-team.js - celebrations with team-mates (the form: cele.js; how one is added: work/celebrate/progress.md).
import { cele } from './cele.js';

/** An arm round the man beside him, the other fist up; and on the spot up and down with all the others: a little later than the man before him. */
const HOP = 0.4, hops = (from, n, h = 0.075) => Array.from({ length: n }, (_, i) => ({ t: from + i * HOP, h }));
/** The keys of those hops: down on the toes, stretched, down again; for the feet and the hips. */
const bounce = (from, n, more = {}) => Array.from({ length: n }, (_, i) => { const t = from + i * HOP; return [[t - 0.09, { hz: 0.79, lh: 0.25, rh: 0.25, lz: 0, rz: 0, ...more }], [t + 0.02, { hz: 0.93, lh: 0.75, rh: 0.75, lz: 0.02, rz: 0.02 }], [t + 0.16, { hz: 0.92, lh: 0.6, rh: 0.6, lz: 0.05, rz: 0.05 }]]; }).flat();
const FEET = { lf: 0.02, lr: -0.14, ly: 0.2, rf: 0.04, rr: 0.14, ry: 0.2 }, DOWN = { lz: 0, lh: 0, rz: 0, rh: 0 };
/** Beside him: the near arm (the left one) over his shoulders, the other one goes up. */
const beside = (late) => ({
  keys: [
    [0, { ...FEET, ...DOWN, hz: 0.86, lean: 0.12, tilt: 0, turn: 0, hips: 0, la: 1.2, lo: 0.95, le: 0.35, ra: 0.9, ro: 0.7, re: 0.6, nod: 0 }],
    [0.2, { hz: 0.82, lean: 0.16, tilt: -0.14, turn: -0.2, la: 1.15, lo: 1.15, le: 0.75, ra: 1.5, ro: 0.35, re: 0.9, nod: 0.05 }],
    ...bounce(0.44 + late, 3, { ...FEET }), [0.44 + late + 3 * HOP, { ...FEET, ...DOWN, hz: 0.82, lean: 0.14, tilt: -0.16, turn: -0.18, la: 1.1, lo: 1.15, le: 0.8, ra: 2.5, ro: 0.3, re: 0.6, nod: -0.05 }],
    [1.95 + late, { ...FEET, ...DOWN, hz: 0.87, lean: 0.12, tilt: -0.14, la: 1.1, lo: 1.1, le: 0.8, ra: 2.2, ro: 0.4, re: 1.1, nod: 0 }]],
  leaps: hops(0.45 + late, 3), marks: [{ t: 0.12, do: 'hit', p: 0.5 }],
});
/** Behind them: both arms over the shoulders before him, higher than they are when he hops. */
const behind = (late) => ({
  keys: [
    [0, { ...FEET, ...DOWN, hz: 0.86, lean: 0.14, tilt: 0, turn: 0, hips: 0, la: 1.6, lo: 0.7, le: 0.3, ra: 1.6, ro: 0.7, re: 0.3, nod: 0 }],
    [0.18, { hz: 0.8, lean: 0.24, la: 1.9, lo: 0.45, le: 0.6, ra: 1.75, ro: 0.55, re: 0.5, nod: 0.05 }],
    ...bounce(0.36 + late, 3, { ...FEET }), [0.36 + late + 3 * HOP, { ...FEET, ...DOWN, hz: 0.82, lean: 0.2, la: 2.5, lo: 0.4, le: 0.35, ra: 2.7, ro: 0.35, re: 0.3, nod: -0.1 }],
    [1.9 + late, { ...FEET, ...DOWN, hz: 0.87, lean: 0.16, la: 1.9, lo: 0.5, le: 0.6, ra: 2.3, ro: 0.45, re: 0.6, nod: -0.05 }]],
  leaps: hops(0.37 + late, 3, 0.1), marks: [{ t: 0.1, do: 'hit', p: 0.4 }],
});
/** He is down on his knees: they bend over him, a hand on his shoulders, and shake him. */
const over = (late) => ({
  keys: [
    [0, { ...FEET, ...DOWN, hz: 0.84, lean: 0.24, tilt: 0, turn: 0, hips: 0, la: 1.1, lo: 0.6, le: 0.3, ra: 1.1, ro: 0.5, re: 0.4, nod: 0.1 }],
    [0.24, { lf: 0.16, lr: -0.16, rf: -0.12, rr: 0.17, rh: 0.35, hz: 0.74, lean: 0.7, la: 0.95, lo: 0.5, le: 0.35, ra: 1.0, ro: 0.35, re: 0.3, nod: 0.2 }],
    [0.6 + late, { hz: 0.77, lean: 0.6, la: 1.05, lo: 0.55, le: 0.6, ra: 0.9, ro: 0.35, re: 0.25, nod: 0.1 }], [0.86 + late, { hz: 0.74, lean: 0.7, la: 0.95, lo: 0.5, le: 0.3, ra: 1.05, ro: 0.4, re: 0.6, nod: 0.2 }],
    [1.12 + late, { hz: 0.77, lean: 0.6, la: 1.05, lo: 0.55, le: 0.6, ra: 0.9, ro: 0.35, re: 0.25, nod: 0.1 }], [1.4 + late, { hz: 0.76, lean: 0.62, lz: 0, lh: 0, ly: 0.2, rz: 0, rh: 0.35, ry: 0.2, la: 1.0, lo: 0.5, le: 0.4, ra: 1.0, ro: 0.4, re: 0.4, nod: 0.12 }]],
  marks: [{ t: 0.2, do: 'hit', p: 0.4 }],
});

export const TEAM = [
  // 12 다 같이 껴안기: he turns to them with open arms, they fall round his neck one after the other, and all jump on the spot
  cele({
    no: 12, id: 'huddle', name: '다 같이 껴안기', group: 'team', run: { s: 0.8, v: 7 }, head: 0.9, len: 2.75, near: 1.6, end: 'stands', alone: 'leapTurn',
    me: {
      keys: [
        [-0.2, { la: 0.6, lo: 0.8, le: 0.4, ra: 0.6, ro: 0.8, re: 0.4, lean: 0.1, nod: 0 }],
        [0.05, { ...FEET, ...DOWN, hz: 0.87, lean: 0.02, turn: 0, hips: 0, tilt: 0, la: 1.2, lo: 1.25, le: 0.18, ra: 1.15, ro: 1.2, re: 0.22, nod: -0.12 }],
        [0.5, { hz: 0.86, lean: -0.04, la: 1.35, lo: 1.2, le: 0.2, ra: 1.3, ro: 1.18, re: 0.2, nod: -0.15 }],
        // the first one is there: he takes him in his arms
        [0.78, { hz: 0.8, lean: 0.12, la: 1.2, lo: 0.85, le: 0.8, ra: 1.15, ro: 0.95, re: 0.7, nod: 0.05 }],
        ...bounce(1.08, 3, { ...FEET }), [1.08 + 3 * HOP, { ...FEET, ...DOWN, hz: 0.81, lean: 0.06, la: 1.3, lo: 1.0, le: 0.7, ra: 1.3, ro: 1.0, re: 0.7, nod: -0.1 }],
        [2.75, { ...FEET, ...DOWN, hz: 0.88, lean: 0, la: 1.2, lo: 1.0, le: 0.75, ra: 1.2, ro: 1.0, re: 0.75, nod: -0.12 }]],
      feet: [[0.05, 99]], leaps: hops(1.09, 3, 0.07), way: [[0, 0]],
    },
    // (after a celebration of his own: only his arms, his feet stay as they stand)
    join: { keys: [
      [0, { hz: 0.84, lean: 0.02, turn: 0, hips: 0, tilt: 0, la: 1.0, lo: 1.15, le: 0.25, ra: 0.95, ro: 1.1, re: 0.3, nod: -0.12 }], [0.35, { hz: 0.8, lean: 0.12, la: 1.2, lo: 0.85, le: 0.8, ra: 1.15, ro: 0.95, re: 0.7, nod: 0.05 }],
      [0.6, { hz: 0.86, la: 1.3, lo: 1.0, le: 0.7, lean: 0.04 }], [0.85, { hz: 0.8, lean: 0.12, ra: 1.3, ro: 1.0, re: 0.6, nod: -0.05 }], [1.1, { hz: 0.86, lean: 0.02, la: 1.25, lo: 1.0, le: 0.75, nod: -0.14 }], [1.5, { hz: 0.85, lean: 0.04, ra: 1.25, ro: 1.0, re: 0.75, nod: -0.1 }]], feet: [] },
    cast: [
      { spot: [2.15, -0.45], at: 0.6, must: true, face: 1.95, mirror: true, part: beside(0), low: over(0) },
      { spot: [-2.15, -0.45], at: 0.68, must: true, face: 1.2, part: beside(0.06), low: over(0.09) },
      { spot: [1.05, -2.1], at: 0.8, face: 1.7, part: behind(0.03), low: over(0.05) },
      { spot: [-1.05, -2.1], at: 0.9, face: 1.4, part: behind(0.1), low: over(0.14) },
      { spot: [3.5, -2.0], at: 1.0, face: 2.2, mirror: true, part: beside(0.04), low: behind(0.04) },
      { spot: [-3.5, -2.0], at: 1.1, face: 0.95, part: beside(0.12), low: behind(0.12) }],
  }),
];

import { dance } from './cele-air.js';

const open = {...FEET,...DOWN,hz:.87,lean:.04,la:1.27,lo:1.2,le:.4,ra:1.3,ro:1.24,re:.4};
const gather = {keys:[[0,open],[.46,{hz:.74,lean:.34,la:1.22,lo:.58,ra:1.25,ro:.56}],
  [.79,{hz:.94,lean:-.18,la:1.89,ra:1.9,le:1.19,re:1.2}],[1.25,{hz:.91,lean:-.11}],
  [1.65,{hz:.76,lean:.26,la:1.1,ra:1.12}],[1.97,open]]};
const lifted = {keys:[[0,open],[.4,{hz:.71,lean:.28}],[.74,{hz:1.36,lean:-.16,lf:-.28,rf:-.24,lz:.73,rz:.78,lh:1.1,rh:1.15,la:2.64,ra:2.7,lo:.44,ro:.43,nod:-.26}],
  [1.2,{hz:1.35,lz:.68,rz:.67}],[1.57,{...open,hz:.76}],[1.83,open]]};
const bump = {keys:[[0,open],[.26,{hz:.68,lean:.21,la:-.56,ra:-.58,lo:.51,ro:.48}],
  [.39,{hz:.92,lean:-.1,lh:.62,rh:.63}],[.62,{lean:.13,lf:-.3,rf:-.33,lz:.24,rz:.26,la:-.48,ra:-.43,lo:1.12,ro:1.16}],
  [.91,{...open,hz:.74}],[1.13,{hz:.85,la:2.73,ra:2.84,lo:.35,ro:.33}]],
  leaps:[{t:.38,h:.34}],way:[[0,3],[.57,2],[.63,0],[.8,-2],[1.15,0]],marks:[{t:.62,do:'hit',p:.85},{t:.91,do:'land',p:.69}]};
const knees = {keys:[[-.14,open],[0,{hz:.63,lean:-.12,lh:1.3,rh:1.35}],
  [.18,{hz:.46,hf:-.14,lf:-.52,rf:-.5,lz:.05,rz:.04,lh:2.55,rh:2.46,lean:-.39,lo:1.48,ro:1.46,le:.13,re:.15}],
  [.81,{hz:.42,lean:-.58,nod:-.24}],[1.28,{hz:.46,lean:-.12,la:1,ra:1,lo:.6,ro:.62,le:1.8,re:1.75}],
  [1.68,{lean:-.32,la:2.38,ra:2.46,le:.42,re:.43}]],slides:[[.1,1.3]],way:[[0,10],[.86,4],[1.32,0]],marks:[{t:.14,do:'slide',p:.7},{t:.3,do:'turf',p:.85}]};
function together(no,id,name,alone,me,cast,head=1.47,end='stands') {
  return cele({no,id,name,alone,me,cast,head,end,group:'team',run:{s:1.26,v:8},len:2.43,near:1.52});
}
const line = (part,gap,face)=>[-1,1].map(s=>({spot:[s*gap,-.4],at:0,must:true,sync:true,ride:true,face,part}));
TEAM.push(
  together(13,'lift','안아 올리기','leapTurn',lifted,[{spot:[.75,-1.72],sync:true,must:true,face:1.91,part:gather}],1.44),
  together(14,'lineDance','다 같이 줄 춤','dance',dance(),line(dance(),3.55,1.47)),
  together(15,'chestBump','가슴 부딪히기','doublePunch',bump,[{spot:[4.45,.05],sync:true,must:true,face:Math.PI,part:bump}],.04),
  together(16,'kneeLine','다 같이 무릎 슬라이딩','kneeSlide',knees,line(knees,4.35,1.47),1.47,'knees')
);
