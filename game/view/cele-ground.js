// view/cele-ground.js - celebrations on the grass (the form: cele.js; how one is added: work/celebrate/progress.md).
import { cele } from './cele.js';

export const GROUND = [
  // 1 무릎 슬라이딩: he drops onto both knees out of a full run, leans back against the slide, arms wide, and roars when it is over
  cele({
    no: 1, id: 'kneeSlide', name: '무릎 슬라이딩', group: 'ground', run: { s: 1, v: 11.5 }, head: 0.32, len: 2.65, near: 1.5, end: 'knees',
    me: {
      keys: [
        // the last stride: he sits down into it, his arms go back
        [-0.14, { hz: 0.8, hf: 0, lean: 0.14, la: -0.7, lo: 0.3, le: 0.7, ra: -0.5, ro: 0.3, re: 0.8, turn: 0, hips: 0, tilt: 0, nod: 0.12 }],
        [0, { hz: 0.64, hf: -0.08, lean: -0.08, lf: -0.2, lr: -0.12, lz: 0.05, lh: 1.5, ly: 0.05, rf: -0.06, rr: 0.13, rz: 0.1, rh: 1.2, ry: 0.05, la: -0.4, lo: 0.7, le: 0.5, ra: -0.2, ro: 0.6, re: 0.6, nod: 0.05 }],
        // the knees are down: the grass holds them, the trunk goes back against it
        [0.12, { hz: 0.47, hf: -0.13, lean: -0.3, tilt: 0.03, lf: -0.5, lr: -0.15, lz: 0.04, lh: 2.5, rf: -0.46, rr: 0.17, rz: 0.05, rh: 2.4, la: 0.3, lo: 1.15, le: 0.35, ra: 0.2, ro: 1.0, re: 0.45, nod: -0.05 }],
        [0.36, { hz: 0.43, hf: -0.16, lean: -0.52, tilt: 0.05, lf: -0.52, lr: -0.17, lh: 2.6, rf: -0.52, rr: 0.18, rh: 2.6, la: 1.1, lo: 1.42, le: 0.12, ra: 0.9, ro: 1.38, re: 0.16, nod: -0.22 }],
        [0.8, { hz: 0.42, hf: -0.17, lean: -0.6, tilt: -0.04, la: 1.35, lo: 1.46, le: 0.06, ra: 1.25, ro: 1.44, re: 0.08, nod: -0.34 }],
        // it is over: what is left of the speed brings him forward, then he throws his chest out once more
        [1.26, { hz: 0.45, hf: -0.08, lean: -0.2, tilt: 0, la: 1.0, lo: 1.1, le: 0.75, ra: 1.05, ro: 1.05, re: 0.85, nod: -0.05 }],
        [1.44, { hz: 0.47, hf: -0.05, lean: -0.08, la: 0.55, lo: 0.72, le: 1.7, ra: 0.6, ro: 0.68, re: 1.8, nod: 0.08 }],
        [1.72, { hz: 0.46, hf: -0.1, lean: -0.34, la: 0.3, lo: 0.95, le: 1.55, ra: 0.36, ro: 0.92, re: 1.6, nod: -0.2 }],
        [2.2, { hz: 0.46, hf: -0.1, lean: -0.3, la: 0.36, lo: 0.9, le: 1.6, ra: 0.4, ro: 0.88, re: 1.66, nod: -0.12 }],
        [2.65, { hz: 0.465, hf: -0.08, lean: -0.22, lf: -0.52, lr: -0.17, lz: 0.04, lh: 2.6, ly: 0.05, rf: -0.52, rr: 0.18, rz: 0.05, rh: 2.6, ry: 0.05, la: 0.3, lo: 0.85, le: 1.5, ra: 0.34, ro: 0.84, re: 1.55, nod: -0.08 }]],
      feet: [[-0.02, 99]], slides: [[0.08, 1.3]],
      way: [[0, 12.5], [0.12, 12], [0.6, 7.6], [1.05, 3], [1.34, 0]],
      marks: [{ t: 0.1, do: 'slide', p: 0.9 }, { t: 0.12, do: 'land', p: 0.5 }, { t: 0.3, do: 'turf', p: 0.8 }, { t: 0.55, do: 'turf', p: 0.6 }, { t: 0.85, do: 'turf', p: 0.35 }],
    },
  }),
];

// Shared contact poses. Distances here are in body metres, relative to the hips.
const base = { hz: .86, hf: 0, lean: .12, lf: .08, lr: -.15, lz: 0, lh: 0, ly: .1, rf: -.1, rr: .15, rz: 0, rh: .25, ry: .15, la: -.5, lo: .42, le: .7, ra: -.35, ro: .4, re: .8, nod: .1 };
const folded = { hz: .45, hf: -.09, lf: -.48, lz: .035, lh: 2.4, rf: -.48, rz: .035, rh: 2.4 };
const slide = { way: [[0,10],[.25,8],[.95,2],[1.24,0]], slides: [[.09,1.23]], grass: [[.12,1.15]], marks: [{t:.13,do:'slide',p:.9},{t:.2,do:'turf',p:.8}] };
function ground(no,id,name,end,keys,travel=slide) {
  return cele({ no,id,name,group:'ground',head:.38,run:{s:.91,v:10},len:2.4,near:1.63,end,
    me:{ ...travel,keys:[[-.12,base],...keys] } });
}
GROUND.push(
  ground(2,'belly','배 슬라이딩','belly',[
    [0,{hz:.71,lean:.58,la:1.3,ra:1.22,lo:.22,ro:.24}],
    [.18,{hz:.62,lean:1.26,lf:-.65,rf:-.7,lz:.29,rz:.21,lh:1.3,rh:1.45,la:2.88,ra:2.96,le:.17,re:.12,nod:-.38}],
    [.38,{hz:.16,lean:1.55,lf:-.81,rf:-.8,lz:.15,rz:.19,la:2.6,ra:2.5,lo:.7,ro:.7,nod:-.47}],
    [.81,{hz:.15,lean:1.36,lz:.34,rz:.26,la:1.75,ra:1.8,le:1.3,re:1.26,lo:.32,ro:.35}],
    [1.35,{hz:.2,lean:1.04,la:1.3,ra:1.28,le:.65,re:.7,nod:-.55,lz:.06,rz:.04}],
    [2.4,{hz:.17,lean:1.28,lf:-.72,rf:-.71,la:1.7,ra:1.72,le:1.1,re:1.1,nod:-.34}]],
    {...slide,slides:[[.35,1.23]],marks:[{t:.36,do:'slide',p:1},{t:.39,do:'turf',p:1}]}),
  ground(3,'uppercut','한 무릎 어퍼컷','knees',[
    [.17,{...folded,rf:.34,rz:0,rh:0,lean:.37,turn:.58,la:1.35,le:.48,ra:-.6,re:1.32}],
    [.54,{hz:.42,turn:.69,tilt:.21,ra:-.72,re:1.54,la:1.1,le:1.15}],
    [.76,{hz:.54,turn:-.32,tilt:-.13,lean:-.23,ra:1.72,re:1.25,ro:.17,la:-.54,nod:-.24}],
    [.92,{hz:.55,ra:2.93,re:.16,lean:-.35,nod:-.38}],
    [1.46,{hz:.47,turn:0,ra:1.32,re:1.76,lean:-.1,nod:-.1}],
    [2.4,{...folded,la:.7,le:1.5,ra:.65,re:1.6,tilt:0}]]),
  ground(4,'skySeat','앉아 하늘 보기','seat',[
    [.18,{...folded,lean:.13,la:.3,ra:.4,le:1.6,re:1.6}],
    [.56,{hz:.31,hf:-.2,lean:.27,nod:.36,la:1,ra:1.05,lo:.15,ro:.15}],
    [1.08,{lean:-.19,nod:-.54,la:2.55,ra:2.38,lo:.62,ro:.66,le:.3,re:.33}],
    [1.47,{hz:.34,la:2.91,ra:2.88,lo:.42,ro:.43,le:.1,re:.1}],
    [2.4,{hz:.31,la:2.26,ra:2.33,lo:.68,ro:.72,nod:-.36}]]),
  ground(5,'listen','귀에 손','stands',[
    [.29,{hz:.75,lean:-.25,turn:.36,lf:.28,rf:-.18,ra:1,ro:1,re:2.2,la:1.6,lo:1.15}],
    [.55,{hz:.86,lean:.06,tilt:.24,look:.31,nod:-.11,ra:.53,ro:1.13,re:2.39,la:2.65,lo:.55,le:.23}],
    [.93,{la:.71,lo:1.24,tilt:.16}],[1.32,{la:2.78,lo:.48,tilt:.24}],
    [1.74,{la:.7,lo:1.25}],[2.4,{la:2.3,tilt:.08,look:0}]],
    {way:[[0,8],[.25,4],[.45,0]],feet:[[.32,99]],bend:[[0,0],[.44,.78]]})
);
