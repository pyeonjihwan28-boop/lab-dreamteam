// day-story.js - what the matches of an 오늘의 드래프트 tell, in short words (day.js shows them). No DOM, no clock. Everything here is read from the matches
// as they were played (day-rules.js meeting) and from what the two teams brought; nothing is made up for the show.

import { ROUNDS, meet, meeting, squadOf } from './day-rules.js';
import { hashStr } from './data.js';
import { LINES, duel, whyLine, whyNumbers } from './day-lines.js';

const HALF = (of) => Math.ceil(of / 2);
export const topHalf = (k, of) => k >= 1 && k <= HALF(of);

/** Which goal of a match decided it: the winner's one that the other side never answered, in a draw the last. Its index, or -1 without goals. */
export function keyGoal(goals, [g, h]) {
  if (g === h) return goals.length - 1;
  let n = Math.min(g, h) + 1;
  return goals.findIndex((x) => x.mine === g > h && (n -= 1) === 0);
}

/**
 * All that can be said of my match against r, the best first: [{ kind, text, worth }]. before: our match of the day before ([mine, theirs]) or null.
 */
export function tales(b, me, r, before = null) {
  const { score: [g, h], goals } = meeting(b, me.p, r.p), out = [], add = (worth, kind, text) => out.push({ worth, kind, text });
  if (me.p === r.p) return [{ worth: 9, kind: 'same', text: '나와 똑같은 일곱 장' }];
  const last = goals[goals.length - 1], who = (x) => (x.mine ? x.name : `상대 ${x.name}`);
  // how the score went
  let a = 0, z = 0, down = 0, up = 0;
  for (const x of goals) { if (x.mine) a += 1; else z += 1; down = Math.max(down, z - a); up = Math.max(up, a - z); }
  if (down >= 2 && g > h) add(10, 'turn', `${down}골 뒤지다 역전승`);
  if (up >= 2 && h > g) add(6, 'turned', `상대가 ${up}골 차 역전`);
  if (down >= 2 && g === h) add(8, 'level', `${down}골 뒤지다 무승부`);
  if (up >= 2 && g === h) add(5, 'levelled', `상대가 ${up}골 따라옴`);
  if (last && g !== h) {
    const win = goals[keyGoal(goals, [g, h])];
    add((g > h ? 7 : 5.5) + (win.minute >= 26 ? 2 : win.minute >= 20 ? 0 : -3), 'winner', `${win.minute}분 ${who(win)} 결승골`);
  }
  if (last && g === h) add((last.mine ? 5 : 4) + (last.minute >= 26 ? 3 : last.minute >= 20 ? 0 : -3), 'equal', `${last.minute}분 ${who(last)} 동점골`);
  for (const mine of [true, false]) {
    const n = {}; for (const x of goals) if (x.mine === mine) n[x.name] = (n[x.name] || 0) + 1;
    for (const [name, c] of Object.entries(n)) if (c > 1) add((c > 2 ? 9 : 4.5) - (mine ? 0 : 1), 'many', `${mine ? '' : '상대 '}${name} ${c}골`);
  }
  const first = goals[0];
  if (first && first.minute <= 2) add(first.mine ? 4.4 : 3.4, 'early', `${first.minute}분 만에 ${who(first)} 골`);
  if (before && before[0] < before[1] && g > h) add(8.5, 'back', `어제 ${before[0]}:${before[1]}, 오늘은 승리`);
  if (g + h >= 6) add(3, 'many-goals', `${g + h}골 난타전`);
  if (!last) add(2, 'none', '골 없는 무승부');
  if (!h && g) add(6, 'clean', '한 골도 안 내줌');
  if (last) add(1, 'last', `${last.minute}분 ${who(last)} 마지막 골`);
  return out.sort((x, y) => y.worth - x.worth);
}

/** One line for each opponent: Map(uid -> { text, kind, worth }). A kind already told counts for less, so that the lines of a day differ. before(r) -> our match of the day before or null. */
export function linesOf(b, me, rows, before = () => null) {
  const out = new Map(), told = {}, all = rows.filter((r) => !r.me).map((r) => ({ r, l: tales(b, me, r, before(r)) })).sort((x, y) => (y.l[0] ? y.l[0].worth : 0) - (x.l[0] ? x.l[0].worth : 0) || (x.r.uid < y.r.uid ? -1 : 1));
  for (const { r, l } of all) {
    let best = null, top = -Infinity;
    for (const t of l) { const v = t.worth - 2.5 * (told[t.kind] || 0) - 4 * (told[t.text] || 0); if (v > top) { top = v; best = t; } }
    if (!best) continue;
    told[best.kind] = (told[best.kind] || 0) + 1; told[best.text] = (told[best.text] || 0) + 1;
    out.set(r.uid, best);
  }
  return out;
}

/**
 * The match of the day: the best tale, a win before the rest; a lost one only when nothing else is there, and then the closest: the evening ends with it. The row, or null. It is one against a person, however good the lab teams' matches were, as long as a goal fell in one of those: with one other
 * person the computer had the last word on 37 of 60 days, and under the three lines still on 13 of 60 with ten others (work/plus/look-days/crowd.mjs).
 */
export function matchOfDay(b, me, rows, lines) {
  const near = rows.filter((r) => !r.me && !r.lab && r.p !== me.p && meet(b, me.p, r.p).some(Boolean));
  let best = null, top = -Infinity;
  for (const r of near.length ? near : rows) {
    if (r.me || r.p === me.p) continue;
    const [g, h] = meeting(b, me.p, r.p).score, t = lines.get(r.uid);
    const v = (t ? t.worth : 0) + (r.lab ? 0 : 3) + (g > h ? 4 : g === h ? 1 : -20 - 10 * (h - g));
    if (g + h && v > top) { top = v; best = r; }
  }
  return best;
}

/** The matches seen right after the draft, in their order, at most three: one that was lost, one won or level, both against people, and the match of the day (`best`) at the end. When that one was lost, no other loss. */
export function matchesToShow(b, me, rows, best) {
  const res = (r) => { const [g, h] = meet(b, me.p, r.p); return Math.sign(g - h); }, people = rows.filter((r) => !r.me && r !== best && !r.lab && r.p !== me.p);
  return [best && res(best) < 0 ? null : people.find((r) => res(r) < 0), people.find((r) => res(r) >= 0), best].filter(Boolean);
}
/**
 * The one moment a match is shown by, and what it proves of the three lines: { kind ('goal' | 'save'), side ('home' = mine | 'away'), minute, shooter { id, name }, before (the goals that fell earlier),
 * goals (all), line (the one of mine it is about, -1: none), word }. The goal that decided it; or, when `told` has one of that side already (its kinds are kept there from match to match), the wall that held
 * in a match whose lines say so: a chance nobody wrote down, as the short films of the other matches have them. The score is never touched. The word speaks of a line only where that line was really won or lost.
 */
export function momentOf(b, me, r, told = []) {
  const { score: [g, h], goals } = meeting(b, me.p, r.p), l = me.v && r.v ? duel(me.v, r.v) : [0, 0, 0], x = goals[keyGoal(goals, [g, h])], last = Math.max(0, ...goals.map((y) => y.minute));
  const chance = (side, p, line, word) => { const c = squadOf(b, p).players.find((y) => y.pos === 'FW'); return { kind: 'save', side, minute: Math.min(30, last + 1 + (hashStr(`${me.p}${r.p}`) % 6)), shooter: { id: c.id, name: c.name }, before: goals, goals, line, word }; };
  const held = l[2] > 0 && g >= h ? () => chance('away', r.p, 2, '수비가 막았어요!') : null, stopped = l[0] < 0 && g <= h ? () => chance('home', me.p, 0, '상대 수비에 막혔어요') : null, wall = held || stopped;
  const goal = () => {
    const own = x.mine ? x.line : 2 - x.line, his = own === 1 || own === (x.mine ? 0 : 2) ? own : -1;     // (the line of the man who scores, seen from mine: the word goes by it when that line did it)
    const line = his >= 0 && l[his] === (x.mine ? 1 : -1) ? his : x.mine ? (l[0] >= l[1] ? 0 : 1) : l[2] <= l[1] ? 2 : 1, sure = l[line] === (x.mine ? 1 : -1);
    const word = sure ? (x.mine ? ['공격이 뚫었어요!', '중앙을 뚫었어요!'] : ['', '중앙이 밀렸어요', '수비가 뚫렸어요'])[line] : x.mine ? '골이에요!' : '골을 내줬어요';
    return { kind: 'goal', side: x.mine ? 'home' : 'away', minute: x.minute, shooter: { id: x.id, name: x.name }, before: goals.slice(0, goals.indexOf(x)), goals, line: sure ? line : -1, word };
  };
  const side = x ? (x.mine ? 'home' : 'away') : '', out = !x ? (wall || (() => chance('away', r.p, -1, '막았어요!')))() : told.includes(side) && wall ? wall() : goal();
  told.push(out.kind === 'goal' ? out.side : `wall ${out.side}`);
  return out;
}

/* Under the three lines (day-lines.js; rows with `v`): why a match went as it did, and what to think of tomorrow. The duels below them are for the days before. */

/** One plain line, true beside the score [mine, theirs]. */
export const whyOf = (me, r, score) => (me.p === r.p ? '나와 똑같은 일곱 장' : whyLine(me.v, r.v, score));
/** The reasons of a whole table: Map(uid -> text). The second time, the fourth ... that a sentence comes, the line that stood out most is said with its numbers. */
export function whysOf(b, me, rows) {
  const out = new Map(), told = {};
  for (const r of rows) {
    if (r.me) continue;
    const s = meet(b, me.p, r.p), t = whyOf(me, r, s), n = told[t] = (told[t] || 0) + 1;
    out.set(r.uid, (n % 2 === 0 && me.p !== r.p && whyNumbers(me.v, r.v, s)) || t);
  }
  return out;
}
/** For tomorrow: the line that gave way most often in the matches I lost, '' when I lost none, or no line stands out. */
export function weakest(b, rows) {
  const me = rows.find((r) => r.me), n = [0, 0, 0];
  if (!me || !me.v) return '';
  for (const r of rows) { if (r.me) continue; const [g, h] = meeting(b, me.p, r.p).score; if (g < h) duel(me.v, r.v).forEach((x, i) => { if (x < 0) n[i] += 1; }); }
  const top = Math.max(...n), at = n.flatMap((x, i) => (x === top ? [i] : []));
  return top && at.length === 1 ? `가장 자주 밀린 줄은 ${LINES[at[0]]}${at[0] === 2 ? '예요' : '이에요'}` : '';
}

/**
 * The two duels a match is made of: my attack against their defence, my defence against their attack, whole numbers as shown; word: what they say together, beside the
 * score [mine, theirs]. A result against the strength is called that: "더 강했지만 운이 없었어요". Stronger = more 공격 + 수비 (what the matches go by, day-rules.js playDay), in the numbers shown too.
 */
export function duels(me, r, [g, h]) {
  const n = Math.round, x = { atk: [n(me.str.atk), n(r.str.def)], def: [n(me.str.def), n(r.str.atk)] }, a = Math.sign(x.atk[0] - x.atk[1]), d = Math.sign(x.def[0] - x.def[1]);
  const real = Math.sign(me.str.atk + me.str.def - r.str.atk - r.str.def), shown = Math.sign(x.atk[0] + x.def[0] - x.atk[1] - x.def[1]);
  return { ...x, word: wordOf(a, d, real === shown ? real : 0, Math.sign(g - h)) };
}
/** a, d: who was ahead in the two duels; more: who was stronger; won: whose the match was (1 mine, 0 nobody's, -1 theirs). */
function wordOf(a, d, more, won) {
  if (more > 0 && won < 0) return '더 강했지만 운이 없었어요';
  if (more > 0 && !won) return '더 강했지만 비겼어요';
  if (more < 0 && won > 0) return '상대가 더 강했지만 이겼어요';
  if (more < 0 && !won) return '상대가 더 강했지만 비겼어요';
  if (a > 0 && d < 0) return '공격은 앞서고 수비는 상대가 셌어요';
  if (a < 0 && d > 0) return '수비는 앞서고 공격은 상대가 셌어요';
  if (!more) { const same = a || d ? '비슷했' : '똑같았'; return won ? `힘은 ${same}지만 ${won > 0 ? '이겼어요' : '운이 없었어요'}` : `힘은 ${same}어요`; }
  if (a === d) return more > 0 ? '공격과 수비 모두 앞섰어요' : '공격과 수비 모두 상대가 셌어요';
  return more > 0 ? (a ? '공격이 앞섰어요' : '수비가 앞섰어요') : a ? '상대 수비가 셌어요' : '상대 공격이 셌어요';
}

/** One true reason for my place, for tomorrow: what the upper half had more of than my team ('' when it had not). */
export function lesson(rows) {
  const me = rows.find((r) => r.me), up = rows.filter((r) => !r.me && topHalf(r.k, rows.length));
  if (!me || me.k === 1 || !up.length) return '';
  const gap = (k) => Math.round(up.reduce((s, r) => s + r.str[k], 0) / up.length) - Math.round(me.str[k]), a = gap('atk'), d = gap('def');
  if (Math.max(a, d) < 1) return '';
  return a === d ? `위쪽 팀은 공격과 수비가 ${a}씩 높아요` : a > d ? `위쪽 팀은 공격이 ${a} 높아요` : `위쪽 팀은 수비가 ${d} 높아요`;
}

/**
 * The order in which a table is shown: { up: rows of the upper half in their places, low: the rest without a word of who is where: me first, the others by name }.
 * Nobody reads there that a colleague came last.
 */
export function halves(rows) {
  const up = rows.filter((r) => topHalf(r.k, rows.length)), low = rows.filter((r) => !topHalf(r.k, rows.length));
  low.sort((x, y) => Number(y.me) - Number(x.me) || String(x.name).localeCompare(String(y.name), 'ko') || (x.uid < y.uid ? -1 : 1));
  return { up, low };
}

/** Cards that stand in both teams. */
export const sameCards = (p, q) => Array.from({ length: ROUNDS }, (_, i) => p[i] === q[i]).filter(Boolean).length;
