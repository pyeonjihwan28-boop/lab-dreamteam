// view/cele-list.js - which celebration belongs to a goal. What a goal means for the match (meaning), whose celebration is whose (SIGNATURE), and the choice (pick): from the goals and the
// ids of the players alone, so it is the same on every screen, and never the same twice running. Pure: no page, no chance, no clock.

import { N } from '../live-sim.js';
import { AIR } from './cele-air.js';
import { GROUND } from './cele-ground.js';
import { TEAM } from './cele-team.js';
import { cele } from './cele.js';
import { hash } from './figure.js';

/* ------------------------------------------------------------------ all there are */

/** He stands with his back and his number to us, and turns round when the picture goes near him. */
const ROUND = { keys: [[0.5, 0], [1.15, 1]], to: 1.39, way: 'short' };
const old = (no, id, name, show, every, more = {}) => cele({ no, id, name, group: 'old', run: { s: 1.2, v: 7.6 }, head: -1.1, len: 2.5, near: 0.6, end: 'stands', ...more, me: { show, every, spin: ROUND, ...more.me } });
/** The five there were before (moves.js SHOWS), and what he does when there is no time for a show. */
export const OLD = [
  old(101, 'wings', '두 팔 벌려 달리기', 'wings', 1.2), old(102, 'sky', '하늘 가리키기', 'sky', 1.5), old(103, 'knees', '무릎 꿇기', 'knees', 0.9, { run: { s: 1.05, v: 7.6 }, near: 0.75, end: 'knees', me: { feet: [[0, 99]] } }),
  old(104, 'fist', '주먹 불끈', 'fist', 0.66, { me: { feet: [[0, 99]] } }), old(105, 'arms', '두 팔 들기', 'arms', 0.55),
  // 서둘러 돌아가기: one fist on the run, he waves the others back, and runs to the middle
  cele({ no: 100, id: 'back', name: '서둘러 돌아가기', group: 'old', run: { s: 0.5, v: 5 }, head: 2.6, len: 3.1, near: 0.9, end: 'stands',
    me: { keys: [[-0.3, { ra: 0.4, ro: 0.3, re: 1.9 }], [-0.1, { ra: 1.0, ro: 0.3, re: 2.1, nod: 0.1 }], [0.08, { ra: 1.5, ro: 0.4, re: 0.9, nod: -0.05 }], [0.24, { ra: 1.0, ro: 0.35, re: 1.9 }], [0.42, { ra: 1.5, ro: 0.4, re: 0.9 }], [0.7, { ra: 2.5, ro: 0.5, re: 0.5 }], [0.95, { ra: 1.7, ro: 0.5, re: 0.9 }], [1.2, { ra: 2.5, ro: 0.5, re: 0.5 }], [1.45, { ra: 1.6, ro: 0.5, re: 0.9 }], [1.75, { ra: 0.3, ro: 0.2, re: 1.4 }]], feet: [], way: [[0, 6], [0.4, 8], [3, 9]] } }),
];
const ALL = [...GROUND, ...AIR, ...TEAM, ...OLD], BY = new Map(ALL.map((c) => [c.id, c])), NO = new Map(ALL.map((c) => [c.no, c]));
export const CELES = Object.freeze(ALL);
/** The celebration with this id, or number; null when there is none (yet). */
export const celeOf = (key) => (typeof key === 'number' ? NO.get(key) : BY.get(key)) || null;

/* ------------------------------------------------------------------ whose is whose */

/** The signature of each of the 28 (his id, 'KL1' -> the number of the celebration): alone on the ground, in the air or on the run, because at his entrance he is alone. No two of a lab have the same. */
export const SIGNATURE = Object.freeze({
  KH0: 6, KH1: 8, KH2: 9, KH3: 3, KH4: 11, KH5: 1, KH6: 5,
  SY0: 10, SY1: 6, SY2: 2, SY3: 4, SY4: 9, SY5: 3, SY6: 7,
  KL0: 1, KL1: 6, KL2: 5, KL3: 4, KL4: 10, KL5: 9, KL6: 8,
  PP0: 3, PP1: 11, PP2: 7, PP3: 5, PP4: 2, PP5: 1, PP6: 4,
});
/** What stands in for a celebration that is not there. */
const INSTEAD = Object.freeze({ ground: 1, air: 6, team: 12 }), groupOf = (no) => (no <= 5 ? 'ground' : no <= 11 ? 'air' : 'team');
const there = (no) => (NO.has(no) ? no : INSTEAD[groupOf(no)]);
/** The number of a player's own celebration, by his id ('KL1'); who is none of the 28 has one too, by his name. */
export const signatureOf = (person) => there(Object.prototype.hasOwnProperty.call(SIGNATURE, person) ? SIGNATURE[person] : 1 + (hash(`own${person}`) % 11));

/* ------------------------------------------------------------------ what a goal means */

/** From this minute on a goal that takes the lead decides the match: its last tenth. */
export const LATE = 82;
/** kind -> how much of everything: power 0 .. 1; mates = how many come at the least and the most; keeper = he comes out of his goal; crowd = they fall on him (12, 13). */
const MEANS = Object.freeze({
  결승골: { power: 1, mates: [5, 5], keeper: true, crowd: true }, 역전골: { power: 0.94, mates: [5, 5], keeper: true, crowd: true }, 동점골: { power: 0.72, mates: [3, 4] }, 만회골: { power: 0.3, mates: [0, 0] },
  선제골: { power: 0.66, mates: [2, 4] }, 다시앞선골: { power: 0.8, mates: [4, 5] }, 추가골: { power: 0.58, mates: [2, 4] }, 대승: { power: 0.36, mates: [1, 2] }, 자책골: { power: 0, mates: [0, 0] },
});
/**
 * What the last of `goals` ([{ side, slot, minute }], in their order) means: { kind, power, mates [least, most], keeper, crowd, late, along (he runs along the stand), hurry (no show: back to the middle),
 * nth (how many the scorer has now), three (it is his third), lead (after it) }. et = it fell in extra time. null without a goal.
 */
export function meaning(goals, { et = false } = {}) {
  const last = goals && goals[goals.length - 1]; if (!last) return null;
  const run = [0, 0]; let behind = false; for (const g of goals.slice(0, -1)) { run[g.side] += 1; if (run[last.side] < run[1 - last.side]) behind = true; }
  const mine = run[last.side] + 1, theirs = run[1 - last.side], lead = mine - theirs, late = !!et || (last.minute || 0) >= LATE, own = !(last.slot >= 0), nth = own ? 0 : goals.filter((g) => g.side === last.side && g.slot === last.slot).length;
  const kind = own ? '자책골' : lead < 0 ? '만회골' : lead === 0 ? '동점골' : lead === 1 ? (late ? '결승골' : behind ? '역전골' : theirs ? '다시앞선골' : '선제골') : lead === 2 ? '추가골' : '대승', m = MEANS[kind], level = kind === '동점골' && late;
  return { kind, power: level ? 0.85 : kind === '결승골' && behind ? 1 : kind === '결승골' ? 0.97 : m.power, mates: m.mates, keeper: !!m.keeper, crowd: !!m.crowd, late, along: kind === '결승골', hurry: kind === '만회골', nth, three: nth === 3, lead };
}

/* ------------------------------------------------------------------ the choice */

/** What a goal of each kind may be celebrated with, beside the scorer's own ('own'). */
const POOL = Object.freeze({ 결승골: ['own', 6, 1], 역전골: ['own', 6, 1], 동점골: [3, 9, 1, 6], 선제골: ['own', 5, 8, 2], 다시앞선골: ['own', 6, 9, 3], 추가골: ['own', 12, 13, 14, 15, 16], 대승: [11, 14, 8] });
/** With these a man can be wild: of a comeback his own is only taken when it is one of them. */
const WILD = new Set([1, 2, 3, 6, 7, 9]);
/**
 * The celebration of the last of `goals`: ids(side, slot) -> the scorer's player id ('KL1'; anything that tells him from the others). -> { c (cele.js), no, crowd (the celebration of those who fall on him, or null),
 * mates (how many), mean (meaning()) }, or null for an own goal. A signature is done at a man's first goal of the match; no celebration comes twice running.
 */
export function pick(goals, ids, { et = false } = {}) {
  let was = 0, out = null; const own = new Map();
  goals.forEach((g, i) => {
    const m = meaning(goals.slice(0, i + 1), { et: et && i === goals.length - 1 }); if (m.kind === '자책골') { out = null; return; }
    const id = String(ids(g.side, g.slot)), h = hash(`cele${i}${id}`), sign = signatureOf(id), key = `${g.side} ${g.slot}`; let no;
    if (m.hurry) no = 100; else {
      const list = [...new Set(POOL[m.kind].map((q) => (q === 'own' ? (m.crowd && !WILD.has(sign) ? 0 : sign) : there(q))).filter(Boolean))], first = !own.has(key) && list.includes(sign) && POOL[m.kind].includes('own'), free = list.filter((q) => q !== was && (first || q !== own.get(key)));
      no = first && sign !== was ? sign : free.length ? free[h % free.length] : [6, 1, 12].map(there).find((q) => q !== was);
      if (no === sign) own.set(key, sign); was = no;
    }
    const c = celeOf(no), [a, b] = m.mates; out = { c, no, crowd: m.crowd ? NO.get(12) : null, mates: c.cast.length ? Math.max(c.cast.length, b) : a + ((h >>> 9) % (b - a + 1)), mean: m };
  });
  return out;
}
/** Man 0 .. 13 as { side, slot }. */
export const manOf = (i) => ({ side: Math.floor(i / N), slot: i % N });
