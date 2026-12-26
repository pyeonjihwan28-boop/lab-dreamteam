// view/cele-air.js - celebrations in the air and on the run (the form: cele.js; how one is added: work/celebrate/progress.md).
import { cele } from './cele.js';

export const AIR = [
  // 6 점프 돌기: away from us at a run, a high leap, more than half round in the air, down on both feet, wide and low, both arms thrown down and out
  cele({
    no: 6, id: 'leapTurn', name: '점프 돌기', group: 'air', run: { s: 1.05, v: 9.5 }, head: -0.95, len: 2.5, near: 1.15, end: 'stands',
    me: {
      keys: [
        // down on the last step, both arms far back
        [-0.22, { hz: 0.84, hf: 0, lean: 0.2, turn: 0, hips: 0, tilt: 0, la: -0.5, lo: 0.3, le: 0.5, ra: -0.7, ro: 0.3, re: 0.5, nod: 0.12 }],
        [-0.09, { hz: 0.74, lean: 0.34, lf: 0.02, lr: -0.12, lz: 0, lh: 0.25, ly: 0.1, rf: 0.02, rr: 0.13, rz: 0.03, rh: 0.35, ry: 0.1, la: -1.0, lo: 0.42, le: 0.3, ra: -1.05, ro: 0.4, re: 0.3, nod: 0.2 }],
        // off both feet, stretched, the arms pull him up; the shoulders go before the hips
        [0, { hz: 0.95, lean: 0.02, turn: 0.16, hips: -0.06, lf: -0.04, lr: -0.12, lz: 0.02, lh: 1.05, rf: 0.0, rr: 0.12, rz: 0.02, rh: 1.05, la: 0.9, lo: 0.35, le: 0.7, ra: 1.0, ro: 0.3, re: 0.7, nod: -0.05 }],
        [0.16, { hz: 0.95, lean: -0.08, turn: 0.3, hips: 0.02, lf: -0.16, lr: -0.1, lz: 0.16, lh: 1.15, rf: -0.02, rr: 0.1, rz: 0.24, rh: 0.95, la: 2.45, lo: 0.42, le: 0.55, ra: 2.6, ro: 0.36, re: 0.5, nod: -0.16 }],
        [0.34, { hz: 0.94, lean: -0.04, turn: 0.2, hips: 0.06, lf: -0.1, lr: -0.15, lz: 0.16, lh: 0.9, rf: 0.02, rr: 0.15, rz: 0.17, rh: 0.8, la: 2.5, lo: 0.7, le: 0.7, ra: 2.6, ro: 0.66, re: 0.75, nod: -0.05 }],
        // the legs go out to both sides for the grass
        [0.52, { hz: 0.92, hf: -0.02, lean: 0.08, turn: 0.04, hips: 0, lf: 0.0, lr: -0.29, lz: 0.05, lh: 0.45, ly: 0.35, rf: 0.02, rr: 0.29, rz: 0.05, rh: 0.42, ry: 0.35, la: 1.75, lo: 1.05, le: 0.55, ra: 1.85, ro: 1.02, re: 0.55, nod: 0.1 }],
        [0.65, { hz: 0.84, hf: -0.05, lean: 0.2, turn: 0, lf: 0.03, lr: -0.36, lz: 0, lh: 0.05, ly: 0.5, rf: 0.03, rr: 0.36, rz: 0, rh: 0.05, ry: 0.5, la: 0.5, lo: 1.0, le: 0.22, ra: 0.6, ro: 1.0, re: 0.25, nod: 0.16 }],
        // the knees take it, the arms are thrown down and back
        [0.77, { hz: 0.67, hf: -0.07, lean: 0.27, la: -0.55, lo: 0.72, le: 0.1, ra: -0.5, ro: 0.72, re: 0.12, nod: 0.12, lh: 0, rh: 0 }],
        [0.98, { hz: 0.73, hf: -0.04, lean: -0.02, la: -0.5, lo: 0.86, le: 0.1, ra: -0.48, ro: 0.88, re: 0.1, nod: -0.16 }],
        // chest out: he shouts it into the stand
        [1.2, { hz: 0.755, hf: -0.03, lean: -0.12, la: -0.42, lo: 0.9, le: 0.12, ra: -0.4, ro: 0.92, re: 0.12, nod: -0.26 }],
        [1.6, { hz: 0.74, hf: -0.03, lean: -0.08, la: -0.46, lo: 0.86, le: 0.16, ra: -0.44, ro: 0.88, re: 0.15, nod: -0.2 }],
        [2.05, { hz: 0.8, hf: -0.02, lean: -0.05, la: -0.3, lo: 0.7, le: 0.3, ra: -0.28, ro: 0.72, re: 0.3, nod: -0.1 }],
        [2.5, { hz: 0.83, hf: 0, lean: -0.02, lf: 0.03, lr: -0.36, lz: 0, lh: 0, ly: 0.5, rf: 0.03, rr: 0.36, rz: 0, rh: 0, ry: 0.5, la: -0.15, lo: 0.5, le: 0.45, ra: -0.14, ro: 0.52, re: 0.45, nod: -0.05 }]],
      feet: [[-0.1, 99]], leaps: [{ t: 0.01, h: 0.5 }],
      // from his back to us round over the longer side, to stand with his chest to us
      spin: { keys: [[0, 0], [0.1, 0.1], [0.54, 0.94], [0.66, 1]], to: 1.3 },
      way: [[-0.1, 6.4], [0, 6.4], [0.6, 5.6], [0.66, 0]],
      marks: [{ t: 0, do: 'turf', p: 0.5 }, { t: 0.65, do: 'land', p: 1 }, { t: 0.67, do: 'turf', p: 0.6 }],
    },
  }),
];

const stance = {hz:.88,hf:0,lean:.08,lf:.03,lr:-.16,lz:0,lh:0,ly:.14,rf:.03,rr:.16,rz:0,rh:0,ry:.14,la:.2,lo:.36,le:.55,ra:.25,ro:.4,re:.5,nod:0};
const spread = {la:1.45,lo:1.5,le:.09,ra:1.5,ro:1.5,re:.1};
function air(no,id,name,me,head=.52) {
  return cele({no,id,name,group:'air',head,run:{s:.87,v:9.8},len:2.54,near:1.76,end:'stands',me});
}
// The supporting foot stays down through the transfer of weight. Reused on the line.
export function dance() {
  const keys = [[-.1,stance]];
  for (let i=0; i<5; i++) {
    const t=i*.46, s=i%2?-1:1, foot=s>0?'r':'l';
    keys.push([t,{hz:.76,hr:-s*.074,tilt:s*.16,turn:s*.28,hips:-s*.23,la:1.15+s*.85,ra:1.15-s*.85,le:1.28,re:1.3}],
      [t+.19,{hz:.86,hr:0,tilt:-s*.08,turn:-s*.27,hips:s*.22,[foot+'z']:.17,[foot+'f']:.19,lo:.7+s*.42,ro:.7-s*.42}],
      [t+.37,{hz:.79,hr:s*.074,[foot+'z']:0,[foot+'f']:.03,la:1.15-s*.8,ra:1.15+s*.8}]);
  }
  return {keys,marks:[.36,.82,1.28,1.74,2.2].map(t=>({t,do:'land',p:.32}))};
}
AIR.push(
  air(7,'flip','공중제비',{
    keys:[[-.19,{...stance,hz:.7,lean:.43,la:-1,ra:-1,over:0}],
      [0,{hz:.92,lean:.13,la:2.52,ra:2.52,lh:.85,rh:.85}],
      [.14,{hz:.94,over:1,lean:.2,lf:.23,rf:.24,lz:.44,rz:.45,la:1.27,ra:1.29}],
      [.36,{over:3.1,lean:.58,lf:.19,rf:.18,lz:.71,rz:.7,la:.42,ra:.46,le:1.39,re:1.42,nod:.38}],
      [.59,{over:5.46,lean:.24,lz:.39,rz:.4,la:1.56,ra:1.52,lo:.85,ro:.88}],
      [.744,{...stance,over:Math.PI*2,lean:.28,la:1.52,ra:1.52}],
      [.88,{hz:.62,lean:.61,la:1.24,ra:1.25}],[1.29,{...stance,...spread,nod:-.17}],
      [2.3,{la:2.53,ra:2.61,lo:.48,ro:.5,lean:-.1}]],
    leaps:[{t:0,h:.68}],way:[[0,5],[.68,4.2],[.77,0]],marks:[{t:.75,do:'land',p:1}]
  }),
  air(8,'plane','비행기',{
    keys:[[-.16,{la:.5,ra:.4,lo:.42,ro:.46}],[.13,{...spread,tilt:-.28,lean:.26,nod:-.14}],
      [.57,{tilt:-.36,look:-.45}],[1.17,{tilt:.32,look:.39}],[1.69,{tilt:.15,lean:.14}],[2.32,{tilt:0,lean:-.08,nod:-.29}]],
    way:[[0,9],[1.35,8],[2.12,0]],bend:[[0,0],[.62,-.46],[1.49,.53],[2.15,.97]]
  }),
  air(9,'doublePunch','주먹 점프',{
    keys:[[-.16,{...stance,hz:.7,lean:.29,la:-.78,ra:-.75}],
      [0,{hz:.93,lh:.72,rh:.78,la:1.47,le:1.51,ra:1.29,re:1.65}],
      [.19,{ra:2.93,re:.18,turn:-.45,lf:.25,lz:.45,rz:.21,nod:-.28}],
      [.38,{ra:1.29,re:1.6,turn:.05,la:1.65,le:1.1}],
      [.52,{la:3,le:.16,turn:.35,lf:.08,lz:.14,rz:.12}],
      [.68,{...stance,hz:.82,la:2.57,le:.5,ra:1.14,re:1.44}],
      [.81,{hz:.68,lean:.37,la:.62,le:1.74}],[1.19,{hz:.87,lean:-.11,la:2.72,le:.24,nod:-.19}]],
    leaps:[{t:0,h:.55}],way:[[0,4],[.59,3],[.69,0]],marks:[{t:.67,do:'land',p:.85}]
  }),
  air(10,'windmill','팔 풍차 달리기',{
    keys:Array.from({length:15},(_,i)=>[i*.15,{la:i*.97,ra:i*.97-Math.PI,lo:.45,ro:.46,le:.19,re:.2,turn:.41*Math.sin(i*.97),lean:.17,tilt:.1*Math.cos(i*.97)}]),
    way:[[0,8],[1.56,7],[2.15,0]],bend:[[0,0],[2.1,.69]]
  }),
  air(11,'dance','몸 춤',dance(),1.33)
);
