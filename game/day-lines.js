// day-lines.js - the three lines of an 오늘의 드래프트: where a card helps, how strong a team is there, what beats what, and why a match went as it did. No DOM, no clock.
//
// Every card of a day has one line it helps that day: 공격, 중앙 or 수비 (by the seed of the day, never a word about the man himself; the next day it is another). It brings its OVR
// over 70, 케미 on top. My 공격 meets their 수비, my 중앙 their 중앙, my 수비 their 공격. Whoever takes two of the three nearly always wins. The limit on the sum of OVR
// gives everybody about the same amount, so what is strong here is weak there, and the best team hangs on what the others bring.
//
// MEASURED (work/daily2/DESIGN-strategy.md, 2026-12-27, 60 days): the best team was the same whoever came on 83 % of the days, now on 0 %; no simple way of choosing is the best on more than 28 %.

import { hashStr, mulberry32 } from './data.js';

export const LINES = Object.freeze(['공격', '중앙', '수비']);
/** The line of the others that mine at i meets. */
export const FACES = Object.freeze([2, 1, 0]);
export const BASE = 70;
const boards = new Map();
const mixed = (a, rng) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** For each round the lines of its four cards (0, 1, 2): each line is on offer in every round, one of them twice. */
export function linesOfDay(b) {
  let s = boards.get(b.d);
  if (!s) {
    const rng = mulberry32(hashStr(`day|${b.d}|lines`)), twice = mixed([0, 1, 2, 0, 1, 2, Math.floor(rng() * 3)], rng);
    s = b.rounds.map((_, i) => mixed([0, 1, 2, twice[i]], rng));
    if (boards.size > 24) boards.clear();
    boards.set(b.d, s);
  }
  return s;
}
export const lineOf = (b, i, k) => linesOfDay(b)[i][k];
/** What the picks p bring in each line, whole numbers as shown: [공격, 중앙, 수비]. chemBonus: 0 to 3, for every card. */
export function sumLines(b, p, chemBonus) {
  const v = [0, 0, 0];
  for (let i = 0; i < p.length; i++) v[lineOf(b, i, +p[i])] += Math.max(0, b.rounds[i].cards[+p[i]].ovr - BASE) + chemBonus;
  return v;
}
/** Who takes each of my lines: [1 mine | 0 nobody | -1 theirs] x 3. */
export const duel = (v, u) => v.map((x, i) => Math.sign(x - u[FACES[i]]));
/** A lead of up to so much is hardly more than an even line (two lines won, the closer one by this little: 42 % of such matches were won, with more 92 %; 799 matches, 2026-12-27). */
export const NEAR = 3;
export const taken = (v, u) => { const l = duel(v, u); return [l.filter((x) => x > 0).length, l.filter((x) => x < 0).length]; };

// Goals: a won 공격 is worth 3, a won 중앙 1.7, a lost 수비 costs 3; a line counts fully from a lead of about NEAR on: one won by 1 to 3 is worth little more than half (SOFT). OPEN: a lively or a quiet match, for both alike.
const GOALS = Object.freeze({ least: -0.3, atk: 3, mid: 1.7, soft: 3, luck: 0.9, open: 0.9, cap: 5 });
const share = (x) => 1 / (1 + Math.exp(-x / GOALS.soft));
export function goalsOfLines(v, u, rng) {
  const a = share(v[0] - u[2]), z = share(u[0] - v[2]), m = share(v[1] - u[1]), open = GOALS.open * (2 * rng() - 1);
  const n = (x) => Math.max(0, Math.min(GOALS.cap, Math.round(GOALS.least + x + open + GOALS.luck * (rng() + rng() - 1))));
  return [n(GOALS.atk * a + GOALS.mid * m), n(GOALS.atk * z + GOALS.mid * (1 - m))];
}

/** Where a team is weakest and strongest, for the four lab teams on the first screen: '수비가 약해요' / '공격만 강해요' / '고르게'. */
export function planWord(v) {
  const s = v.map((x, i) => [x, i]).sort((x, y) => y[0] - x[0]), all = v[0] + v[1] + v[2] || 1;
  if (s[0][0] > all * .7) return `${LINES[s[0][1]]}만 강해요`;
  if (s[2][0] < all * .22) return `${LINES[s[2][1]]}${s[2][1] === 2 ? '가' : '이'} 약해요`;
  return '고르게';
}
/** Which line has the strongest cards of the day: people are strong there more often than elsewhere (57 % of the days, chance would be 33 %). */
export function richLine(b) {
  const l = linesOfDay(b), sum = [0, 1, 2].map((x) => b.rounds.reduce((s, r, i) => s + Math.max(...r.cards.map((c, k) => (l[i][k] === x ? c.ovr - BASE : 0))), 0));
  return sum.indexOf(Math.max(...sum));
}

// (every sentence says whose line it is: it stands under the other one's name in the table, and read as his there)
const WON = { 111: '내가 세 줄 모두 이겼어요', 110: '내 공격이 뚫었고 중앙도 이겼어요', 101: '내 공격이 뚫었고 수비도 버텼어요', '011': '내가 중앙을 이겼고 수비도 버텼어요', 100: '내 공격이 뚫었어요', '010': '내가 중앙을 이겼어요', '001': '내 수비가 버텼어요' };
const LOST = { 111: '내 세 줄이 모두 밀렸어요', 110: '내 공격이 막혔고 중앙도 밀렸어요', 101: '내 공격이 막혔고 수비도 뚫렸어요', '011': '내 중앙이 밀렸고 수비도 뚫렸어요', 100: '내 공격이 막혔어요', '010': '내 중앙이 밀렸어요', '001': '내 수비가 뚫렸어요' };
const MANY = ['', '한 줄', '두 줄', '세 줄'];
/** Why my match went as it did, one plain line that is true beside the score [mine, theirs]. */
export function whyLine(v, u, [g, h]) {
  const l = duel(v, u), mine = l.map((x) => (x > 0 ? 1 : 0)).join(''), theirs = l.map((x) => (x < 0 ? 1 : 0)).join(''), [w, z] = taken(v, u), res = Math.sign(g - h);
  if (w > z) return res > 0 ? WON[mine] : `내가 ${MANY[w]}을 이겼지만 ${res ? '졌어요' : '비겼어요'}`;
  if (z > w) return res < 0 ? LOST[theirs] : res ? `내 ${MANY[z]}이 밀렸지만 이겼어요` : `내 ${MANY[z]}이 밀렸지만 비겼어요`;
  return res ? `줄은 똑같이 나눴고 골에서 ${res > 0 ? '이겼어요' : '졌어요'}` : '줄도 골도 똑같았어요';
}
/** The same by the numbers of the one line that stood out most, for a table that has said the plain sentence already: '61 대 20, 내 공격이 뚫었어요'. '' where lines and score do not agree. */
export function whyNumbers(v, u, [g, h]) {
  const res = Math.sign(g - h), [w, z] = taken(v, u);
  if (!res || Math.sign(w - z) !== res) return '';
  const gap = v.map((x, i) => res * (x - u[FACES[i]])), i = gap.indexOf(Math.max(...gap));
  return `${v[i]} 대 ${u[FACES[i]]}, ${(res > 0 ? WON : LOST)[['100', '010', '001'][i]]}`;
}
