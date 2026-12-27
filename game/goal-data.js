// goal-data.js - what the goals of a week and of months count, and how that stands in the save (save.goals, 2026-12-23).
// No DOM. logic.js owns the save and tells this module what happened (a match, a draft, a star, a match by hand);
// goal-rules.js reads it for the screens. One line about a match feeds the lab, the formation, the ground and the week.
//
// 감독 수첩 = the goals of months: honours only (steps, stamps, 칭호), no coins, so the way to the 레전드 리그 stays as long as it is.
// 이번 주 도전 = three goals of different kinds. An open set waits for its player: a week off costs nothing.

import { LABS, FORMATIONS, hashStr, mulberry32 } from './data.js';
import { STADIUMS, SPECIALS, CUPS } from './league-data.js';

const freeze = (o) => {
  for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v);
  return Object.freeze(o);
};
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
function get(o, k) {
  try { return o == null ? undefined : o[k]; } catch { return undefined; }
}
function int(x, def, lo, hi) {
  const n = typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x) : NaN;
  if (!Number.isFinite(n)) return def;
  return Math.min(hi, Math.max(lo, Math.trunc(n)));
}
const bits = (n) => { let c = 0; for (let m = int(n, 0, 0, 0x7fffffff); m; m &= m - 1) c += 1; return c; };

/** So many of the seven from one lab make a team of that lab (the daily mission l4 asks for the same). */
export const LAB_MEN = 4;

// A stamp in a save is one of these bits, a place in a note (below) one of these rows: fixed for good, new ones go to the end.
const FORM_BIT = freeze({ 321: 1, 312: 2, 231: 4, 222: 8 });
const LAB_BIT = freeze({ KH: 1, SY: 2, KL: 4, PP: 8 });
const LAB_ROW = freeze(['KH', 'SY', 'KL', 'PP']);
const FORM_ROW = freeze(['321', '312', '231', '222']);
const GROUND_ROW = freeze(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 'x1', 'x2', 'x3', 'x4']);
const CUP_ROW = freeze(['t1', 't2', 't3', 't4', 't5', 't6']);
const LEVEL_ROW = freeze(['easy', 'normal', 'hard']);
const STAMP_ALL = 15;
const COUNT_MAX = 1e9;

// ---------------------------------------------------------------------------
// 연습 과제: twelve things to do by hand, from the first win to a match that has everything. A match against the computer
// ticks every one it fulfils, in any order. r = { rank (0 쉬움, 1 보통, 2 어려움), win, by, ga, row (wins on 어려움 in a row),
// top (the most goals of one man), assists, done, passes, saves, steals }: match-facts.js handSums.
// ---------------------------------------------------------------------------
export const HAND_TASKS = freeze([
  { id: 'win', text: '연습 경기 승리', hit: (r) => r.win },
  { id: 'pair', text: '도움 받은 골로 승리', hit: (r) => r.win && r.assists >= 1 },
  { id: 'mid', text: '보통 승리', hit: (r) => r.win && r.rank >= 1 },
  { id: 'midnil', text: '보통 무실점 승리', hit: (r) => r.win && r.rank >= 1 && r.ga === 0 },
  { id: 'midtwo', text: '보통 한 선수 2골 승리', hit: (r) => r.win && r.rank >= 1 && r.top >= 2 },
  { id: 'hard', text: '어려움 승리', hit: (r) => r.win && r.rank >= 2 },
  { id: 'hardpass', text: '어려움 패스 성공 80% 승리', hit: (r) => r.win && r.rank >= 2 && r.passes >= 10 && r.done >= r.passes * 0.8 },
  { id: 'hardtwo', text: '어려움 2골 차 승리', hit: (r) => r.win && r.rank >= 2 && r.by >= 2 },
  { id: 'hardnil', text: '어려움 무실점 승리', hit: (r) => r.win && r.rank >= 2 && r.ga === 0 },
  { id: 'hardhat', text: '어려움 한 선수 3골 승리', hit: (r) => r.win && r.rank >= 2 && r.top >= 3 },
  { id: 'hardrow', text: '어려움 3연승', hit: (r) => r.win && r.rank >= 2 && r.row >= 3 },
  { id: 'hardall', text: '어려움 3골 차 무실점 승리', hit: (r) => r.win && r.rank >= 2 && r.by >= 3 && r.ga === 0 },
]);
const TASK_ALL = (1 << HAND_TASKS.length) - 1;

// ---------------------------------------------------------------------------
// 이번 주 도전: the goals a set is made of. id: three characters, for good (they stand in saves and notes) · n: how much, for a set of the
// sizes 0, 1, 2 (sizeOf) or for all of them · unit · say(n): its words · hit(ev): how much of it an event is worth · fits(who, not): whether this
// player can do it (who: logic.js whoPlays with its `size`; not: goals that shall not come again).
// ev = { k: 'match', won, kind, id, gf, lab, labs, formation, drafted, champion, first } · { k: 'draft', lab, rating, chem } ·
// { k: 'star' } (an added star) · { k: 'hand', rank (-1 against a person), win }.
// ---------------------------------------------------------------------------
const won = (test) => (ev) => (ev.k === 'match' && ev.won && test(ev) ? 1 : 0);
const made = (test) => (ev) => (ev.k === 'draft' && test(ev) ? 1 : 0);
const hand = (test) => (ev) => (ev.k === 'hand' && test(ev) ? 1 : 0);
const always = () => true;
/** The first days · the first weeks · after that: some twenty matches a day are usual then, and a week's goal should last for more than one of them. */
const sizeOf = (wins) => (wins < 20 ? 0 : wins < 150 ? 1 : 2);
const RATINGS = [80, 82, 84, 86, 88];
/** The team rating a player is asked for: the highest that two of their last teams had, so it is within reach and not every team's. */
const askFor = (who) => RATINGS.reduce((best, r) => (who.ratings.filter((x) => x >= r).length >= 2 ? r : best), RATINGS[0]);
/** The one of `row` with the fewest wins. */
const rarest = (row, count) => row.reduce((a, b) => (a && (count[a] | 0) <= (count[b] | 0) ? a : b), '');
const formGoal = (f) => `f${FORMATIONS[f].name.split('-').slice(0, 2).join('')}`;   // 3-2-1 -> f32
const labGoal = (code) => `l${code.toLowerCase()}`;
/** The formation this player wins least in, neither the usual one nor one of `not`; the lab likewise. */
const newForm = (who, not) => rarest(FORM_ROW.filter((f) => !who.usual.includes(f) && !not.includes(formGoal(f))), who.fm);
const newLab = (who, not) => rarest(who.canLab.filter((l) => !not.includes(labGoal(l))), who.lab);

export const WEEK_DEFS = freeze([
  // about matches
  { id: 'win', kind: 'match', say: (n) => `경기 ${n}승`, n: [5, 10, 30], unit: '승', go: 'stadium', hit: won(always), fits: always },
  { id: 'gol', kind: 'match', say: (n) => `${n}골 넣기`, n: [15, 30, 100], unit: '골', go: 'stadium', hit: (ev) => (ev.k === 'match' ? ev.gf : 0), fits: (w) => w.wins >= 5 },
  { id: 'gds', kind: 'match', say: (n) => `서로 다른 경기장 ${n}곳에서 승리`, n: [4, 4, 5], unit: '곳', go: 'stadium', set: true, hit: (ev) => (ev.k === 'match' && ev.won ? 1 << GROUND_ROW.indexOf(ev.id) & 8191 : 0), fits: (w) => w.lv >= (w.size > 1 ? 3 : 2) },
  { id: 'cpw', kind: 'match', say: (n) => `토너먼트 경기 ${n}승`, n: [3, 3, 6], unit: '승', go: 'cup', hit: won((ev) => ev.kind === 'c' || ev.kind === 'o'), fits: (w) => w.wins >= 5 },
  { id: 'cup', kind: 'match', say: () => '토너먼트 우승', n: 1, unit: '번', go: 'cup', hit: won((ev) => ev.champion), fits: (w) => w.cups >= 1 },
  // about building the team
  { id: 'lab', kind: 'team', say: (n) => `한 연구실 4명 이상인 팀 ${n}개`, n: [2, 2, 3], unit: '개', go: 'draft', hit: made((ev) => !!ev.lab), fits: always },
  { id: 'chm', kind: 'team', say: (n) => `케미 50 이상인 팀 ${n}개`, n: [2, 2, 3], unit: '개', go: 'draft', hit: made((ev) => ev.chem >= 50), fits: (w) => w.drafts >= 5 },
  ...RATINGS.map((r) => ({ id: `r${r}`, kind: 'team', say: (n) => `평점 ${r} 이상인 팀 ${n}개`, n: [2, 2, 3], unit: '개', go: 'draft', hit: made((ev) => ev.rating >= r), fits: (w) => askFor(w) === r })),
  { id: 'mix', kind: 'team', say: (n) => `네 연구실이 모인 팀으로 ${n}승`, n: [3, 5, 10], unit: '승', go: 'draft', hit: won((ev) => ev.labs === LAB_ROW.length), fits: always },
  { id: 'drf', kind: 'team', say: (n) => `드래프트 팀으로 ${n}승`, n: [3, 5, 10], unit: '승', go: 'draft', hit: won((ev) => ev.drafted), fits: (w) => w.wins >= 5 },
  { id: 'enh', kind: 'team', say: (n) => `선수 강화 ${n}번 성공`, n: 3, unit: '번', go: 'album', hit: (ev) => (ev.k === 'star' ? 1 : 0), fits: (w) => w.stars >= 3 },
  // about playing differently than usual
  ...FORM_ROW.map((f) => ({ id: formGoal(f), kind: 'other', say: (n) => `${FORMATIONS[f].name}로 ${n}승`, n: [3, 5, 10], unit: '승', go: 'draft', formation: f, hit: won((ev) => ev.formation === f), fits: (w, not) => newForm(w, not) === f })),
  ...LABS.map((l) => ({ id: labGoal(l.code), kind: 'other', say: (n) => `${l.mark} 4명 이상인 팀으로 ${n}승`, n: [3, 5, 10], unit: '승', go: 'bestxi', lab: l.code, hit: won((ev) => ev.lab === l.code), fits: (w, not) => newLab(w, not) === l.code })),
  { id: 'spc', kind: 'other', say: (n) => `스페셜 경기장 ${n}승`, n: [2, 2, 4], unit: '승', go: 'special', hit: won((ev) => ev.kind === 'x'), fits: (w) => w.lv >= 4 },
  // (not in the first days: there the first win of all would do it)
  { id: 'gnd', kind: 'other', say: () => '도장 없는 경기장에서 1승', n: 1, unit: '승', go: 'stadium', hit: won((ev) => ev.first), fits: (w) => w.size > 0 && w.newGround },
  { id: 'hd1', kind: 'other', say: () => '직접 조작 연습 1경기', n: 1, unit: '경기', go: 'practice', hit: hand(always), fits: (w) => w.hand === 0 },
  { id: 'hw2', kind: 'other', say: () => '보통 이상 연습 2승', n: 2, unit: '승', go: 'practice', hit: hand((ev) => ev.win && ev.rank >= 1), fits: (w) => w.hand >= 1 && w.handWins >= 1 && w.hardWins < 1 },
  { id: 'hh1', kind: 'other', say: () => '어려움 연습 1승', n: 1, unit: '승', go: 'practice', hit: hand((ev) => ev.win && ev.rank >= 2), fits: (w) => w.hardWins >= 1 },   // (어려움 is far from 보통 since 2026-12-27: only for who has won there)
]);
export const WEEK_KINDS = freeze([{ id: 'match', name: '경기' }, { id: 'team', name: '팀' }, { id: 'other', name: '색다르게' }]);
const WEEK_BY_ID = Object.fromEntries(WEEK_DEFS.map((d) => [d.id, d]));
const weekDef = (id) => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(WEEK_BY_ID, id) ? WEEK_BY_ID[id] : null);
/** A goal as it stands in the set `w`: its row of WEEK_DEFS with n (how much here), text and had (how much is reached; a set of places counts its places). */
export function weekGoal(w, id) {
  const d = WEEK_BY_ID[id], n = Array.isArray(d.n) ? d.n[int(w.size, 0, 0, 2)] : d.n, prog = w.prog[id];
  return { ...d, n, text: d.say(n), had: Math.min(n, d.set ? bits(prog) : int(prog, 0, 0, COUNT_MAX)) };
}
/** What a finished set pays: one ticket a week (30,000 coins in the shop) moves no league (tests/goals.test.js). */
export const WEEK_REWARD = freeze({ mom: 1 });

const DAY_MS = 86400000;
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const FIRST_MONDAY = Date.UTC(2026, 0, 5);
/** The week a local date stands in: how many Mondays after 5 January 2026 (negative before it). */
export function weekNo(now) {
  const d = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date(Number.isFinite(Number(now)) && now !== null && now !== undefined ? Number(now) : Date.now());
  return Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - FIRST_MONDAY) / (7 * DAY_MS));
}
const WEEK_NO_MAX = 36 ** 3 - 1;

/**
 * The goals of a set: one of each kind that fits the player, none of `not`, the lab only once; `kept` stay. The same week and
 * the same count of finished sets draw the same goals, so a second tab shows the same three.
 */
function drawWeek(who, week, n, not, kept = []) {
  const rng = mulberry32(hashStr(`week:${week}:${n}`));
  const ids = [], twice = (d) => (d.lab && ids.includes('lab')) || (d.id === 'lab' && kept.some((id) => WEEK_BY_ID[id].lab));
  for (const kind of WEEK_KINDS) {
    const stays = kept.find((id) => WEEK_BY_ID[id].kind === kind.id);
    if (stays) { ids.push(stays); continue; }
    const all = WEEK_DEFS.filter((d) => d.kind === kind.id && !twice(d));
    let from = all.filter((d) => !not.includes(d.id) && d.fits(who, not));
    if (!from.length) from = all.filter((d) => d.fits(who, []));   // nothing else is within reach yet: the same once more
    ids.push(from[Math.floor(rng() * from.length)].id);
  }
  return ids;
}

/**
 * The set of the week, made or turned over when it is time. A finished one makes room on the next Monday, once its ticket is taken. An open
 * one stays as long as it takes: whatever has been begun waits, and a goal that nobody has touched is exchanged on a Monday, so nobody is
 * stuck with one that is not for them. A clock that went back moves the marks along: nobody waits for a date that was a mistake.
 */
export function turnWeek(goals, now, who) {
  const at = Math.max(0, Math.min(WEEK_NO_MAX, weekNo(now)));
  if (!isSet(goals.week)) goals.week = normWeek(goals.week);
  const w = goals.week, open = isSet(w) && w.end === null;
  if (isSet(w)) {
    w.on = Math.min(w.on, at);
    if (!open) w.end = Math.min(w.end, at);
    if (open ? at === w.on : !(w.got && at > w.end)) return w;
  }
  const kept = open ? w.ids.filter((id) => w.prog[id]) : [], n = w ? w.n : 0;
  if (kept.length === WEEK_KINDS.length) { w.on = at; return w; }
  const p = who(), size = kept.length ? w.size : sizeOf(p.wins);
  goals.week = { on: at, ids: drawWeek({ ...p, size }, at, n, w ? w.ids : [], kept), size, prog: kept.length ? w.prog : {}, end: null, got: false, n };
  return goals.week;
}

/** A set the rules can count in (a loaded save has one, none yet, or only the count of those before: normWeek). */
const isSet = (w) => isObj(w) && isObj(w.prog) && Array.isArray(w.ids) && w.ids.length === WEEK_KINDS.length && w.ids.every(weekDef);
const weekDone = (w) => w.ids.every((id) => { const g = weekGoal(w, id); return g.had >= g.n; });

/** Books an event in the set of the week: the goals that were reached by it, [{ id, text }]. */
export function countWeek(w, ev, now) {
  const out = [];
  if (!w || w.end !== null) return out;
  for (const id of w.ids) {
    const g = weekGoal(w, id), add = g.had < g.n ? int(g.hit(ev), 0, 0, 8191) : 0;
    if (!add) continue;
    w.prog[id] = g.set ? (w.prog[id] | 0) | add : Math.min(g.n, g.had + add);
    if (weekGoal(w, id).had >= g.n) out.push({ id, text: g.text });
  }
  if (out.length && weekDone(w)) w.end = Math.max(0, Math.min(WEEK_NO_MAX, weekNo(now)));
  return out;
}

// ---------------------------------------------------------------------------
// 감독 수첩: the rows that are counted here. `steps` are reached one after the other; the next one is always near at first.
// About 23 wins a day are usual for somebody who plays every day (tests/growth-bot.js), 8 for a quick visit: 1,000 wins with one
// lab or in one formation are months. goal-rules.js adds the rows that the save knows without counting (별 도감, 레전드 시즌 ...).
// ---------------------------------------------------------------------------
const WIN_STEPS = freeze([10, 50, 200, 500, 1000]);
export const STAMPS = freeze({ ground: GROUND_ROW.length * FORM_ROW.length, cup: CUP_ROW.length * LAB_ROW.length });
export const COUNT_ROWS = freeze([
  ...LABS.map((l) => ({ id: `lab-${l.code}`, group: 'lab', name: `${l.mark} 연구실`, how: `${LAB_MEN}명 이상으로 승리`, unit: '승', steps: WIN_STEPS })),
  ...FORM_ROW.map((f) => ({ id: `fm-${f}`, group: 'fm', name: FORMATIONS[f].name, how: '이 포메이션으로 승리', unit: '승', steps: WIN_STEPS })),
  { id: 'ground', group: 'ground', name: '경기장 도장', how: '네 포메이션으로 1승씩', unit: '개', steps: [5, 13, 26, 39, STAMPS.ground] },
  { id: 'cup', group: 'cup', name: '우승 도장', how: '네 연구실로 우승 1번씩', unit: '개', steps: [1, 4, 10, 17, STAMPS.cup] },
  { id: 'hard', group: 'hand', name: '어려움 연습', how: '직접 조작으로 승리', unit: '승', steps: [1, 5, 20, 50, 100] },
  { id: 'task', group: 'hand', name: '연습 과제', how: '직접 조작으로 달성', unit: '개', steps: [2, 4, 7, 10, HAND_TASKS.length] },
  { id: 'week', group: 'week', name: '이번 주 도전', how: '세 목표 모두 달성', unit: '번', steps: [2, 8, 20, 35, 52] },
]);

/** How many steps of a row `n` has reached. */
export const stepOf = (row, n) => row.steps.filter((s) => n >= s).length;
const sumBits = (o, row) => row.reduce((n, id) => n + bits(get(o, id)), 0);
/** How far a row of COUNT_ROWS is; 'lab' and 'fm' alone: the weakest of the four, for "with every lab". Never throws. */
export function goalValue(goals, id) {
  const g = isObj(goals) ? goals : {};
  const [group, key] = String(id).split('-');
  const n = (o, k) => int(get(o, k), 0, 0, COUNT_MAX);
  if (group === 'lab') return key ? n(g.lab, key) : Math.min(...LAB_ROW.map((k) => n(g.lab, k)));
  if (group === 'fm') return key ? n(g.fm, key) : Math.min(...FORM_ROW.map((k) => n(g.fm, k)));
  if (group === 'ground') return sumBits(g.gr, GROUND_ROW);
  if (group === 'cup') return sumBits(g.cup, CUP_ROW);
  if (group === 'hard') return n(get(g.hand, 'w'), 'hard');
  if (group === 'task') return bits(get(g.hand, 'done'));
  if (group === 'week') return n(g.week, 'n');
  return 0;
}
/** The stamps of a ground (or cup): [{ id: the formation (lab), have }], in the order the game lists them. */
export function stampsOf(goals, id) {
  const cup = CUP_ROW.includes(id), have = int(get(get(goals, cup ? 'cup' : 'gr'), id), 0, 0, STAMP_ALL);
  if (!cup && !GROUND_ROW.includes(id)) return [];
  const table = cup ? LAB_BIT : FORM_BIT;
  return (cup ? LAB_ROW : FORM_ROW).map((k) => ({ id: k, have: (have & table[k]) > 0 }));
}

/** Books a won match: ev as for the week. Returns nothing: logic.js compares the rows before and after. */
export function countWin(goals, ev) {
  if (ev.lab && LAB_BIT[ev.lab]) goals.lab[ev.lab] = Math.min(COUNT_MAX, (goals.lab[ev.lab] | 0) + 1);
  if (FORM_BIT[ev.formation]) goals.fm[ev.formation] = Math.min(COUNT_MAX, (goals.fm[ev.formation] | 0) + 1);
  if (GROUND_ROW.includes(ev.id) && FORM_BIT[ev.formation]) goals.gr[ev.id] = (goals.gr[ev.id] | 0) | FORM_BIT[ev.formation];
  if (CUP_ROW.includes(ev.id) && ev.champion && LAB_BIT[ev.lab]) goals.cup[ev.id] = (goals.cup[ev.id] | 0) | LAB_BIT[ev.lab];
}

// The last results by hand, the newest last, LAST_MAX of each level: two letters a match, the level's (e, n, h) and the score's
// ('j' a draw, every letter on one goal more). In one line, so that it also says what was played since a level was changed.
export const LAST_MAX = 5;
const DRAW = 'j'.charCodeAt(0);
const letterOf = (by) => String.fromCharCode(DRAW + Math.max(-9, Math.min(9, Math.trunc(by) || 0)));
/** The last matches by hand, the newest first: [{ level, by: the goal difference }]. */
export function lastByHand(goals) {
  const s = String(get(get(goals, 'hand'), 'last') || ''), out = [];
  for (let i = s.length - 2; i >= 0; i -= 2) out.push({ level: LEVEL_ROW.find((l) => l[0] === s[i]) || LEVEL_ROW[1], by: s.charCodeAt(i + 1) - DRAW });
  return out;
}

/** Books a finished match against the computer: the HAND_TASKS ticked by it. r = match-facts.js handSums. */
export function countHand(goals, level, r) {
  const h = goals.hand, mine = (h.last.match(/../g) || []).filter((m) => m[0] === level[0]);
  if (mine.length >= LAST_MAX) { const at = [...h.last].findIndex((c, i) => i % 2 === 0 && c === level[0]); h.last = h.last.slice(0, at) + h.last.slice(at + 2); }
  h.last += level[0] + letterOf(r.by);
  if (r.win) h.w[level] = Math.min(COUNT_MAX, (h.w[level] | 0) + 1);
  let row = 0;
  for (const m of lastByHand(goals).filter((x) => x.level === 'hard')) { if (m.by <= 0) break; row += 1; }
  const tasks = HAND_TASKS.filter((t, i) => !((h.done >> i) & 1) && t.hit({ ...r, row }));
  for (const t of tasks) h.done |= 1 << HAND_TASKS.indexOf(t);
  return tasks;
}

// ---------------------------------------------------------------------------
// The save
// ---------------------------------------------------------------------------

/** A fresh save.goals. */
export function newGoals() {
  return {
    lab: {},   // { [lab]: wins with LAB_MEN or more of its players }
    fm: {},    // { [formation]: wins }
    gr: {},    // { [ground]: the formations that won there, FORM_BIT }
    cup: {},   // { [cup]: the labs that won it with LAB_MEN or more, LAB_BIT }
    hand: { w: {}, last: '', done: 0 }, // against the computer: { [level]: wins }, the last results (lastByHand), the 연습 과제 done
    week: null, // 이번 주 도전: { on: the week of its goals, ids: [3], size, prog: { [id]: n }, end: the week it was finished in | null, got: its ticket is taken, n: finished sets }
  };
}

const LAST_RE = new RegExp(`^([enh][a-s]){0,${LEVEL_ROW.length * LAST_MAX}}$`);
/** A map of known ids to whole numbers 1..max, stored key order kept (byte-identical round trips). */
function counts(raw, row, max) {
  const out = {};
  if (isObj(raw)) for (const k of Object.keys(raw)) if (row.includes(k)) { const n = int(get(raw, k), 0, 0, max); if (n) out[k] = n; }
  return out;
}
/** The set of the week; without three goals this build knows, only the count of the finished ones (weekSet then draws a new set). */
function normWeek(raw) {
  if (!isObj(raw)) return null;
  const list = get(raw, 'ids'), ids = Array.isArray(list) ? list.slice(0, 3) : [], n = int(get(raw, 'n'), 0, 0, 9999);
  const w = { on: int(get(raw, 'on'), 0, 0, WEEK_NO_MAX), ids: [], size: int(get(raw, 'size'), 0, 0, 2), prog: {}, end: null, got: false, n };
  if (ids.length !== 3 || !ids.every((id, i) => weekDef(id) && WEEK_BY_ID[id].kind === WEEK_KINDS[i].id)) return n ? w : null;
  w.ids = ids;
  const p = get(raw, 'prog');
  if (isObj(p)) for (const id of Object.keys(p)) if (ids.includes(id)) { const g = weekGoal(w, id), x = int(get(p, id), 0, 0, g.set ? 8191 : g.n); if (x) w.prog[id] = x; }
  // finished is what the counts say; the week it happened in cannot be told any more when it is missing: that of the set
  if (weekDone(w)) { w.end = int(get(raw, 'end'), w.on, 0, WEEK_NO_MAX); w.got = get(raw, 'got') === true; }
  return w;
}
/** save.goals in its canonical form, or null when `raw` holds none (an older save). Strict, idempotent, never throws. */
export function normalizeGoals(raw) {
  try {
    if (!isObj(raw)) return null;
    const h = get(raw, 'hand'), last = typeof get(h, 'last') === 'string' && LAST_RE.test(h.last) ? h.last : '';
    return {
      lab: counts(get(raw, 'lab'), LAB_ROW, COUNT_MAX), fm: counts(get(raw, 'fm'), FORM_ROW, COUNT_MAX),
      gr: counts(get(raw, 'gr'), GROUND_ROW, STAMP_ALL), cup: counts(get(raw, 'cup'), CUP_ROW, STAMP_ALL),
      hand: { w: counts(get(h, 'w'), LEVEL_ROW, COUNT_MAX), last, done: int(get(h, 'done'), 0, 0, TASK_ALL) },
      week: normWeek(get(raw, 'week')),
    };
  } catch { return null; }
}

/**
 * What an older save proves (its first visit to this build, or its return from an older one): the last matches of the league say
 * on which grounds it has won. In which formation they do not say, so such a ground gets one stamp, for the formation the save plays.
 */
export function provenGoals(goals, log, formation) {
  if (!FORM_BIT[formation] || !Array.isArray(log)) return goals;
  for (const e of log) if (isObj(e) && (e.k === 's' || e.k === 'x') && e.r === 'W' && GROUND_ROW.includes(e.id) && !goals.gr[e.id]) goals.gr[e.id] = FORM_BIT[formation];
  return goals;
}

// ---------------------------------------------------------------------------
// Notes against an older build (logic.js writeNote says why): it drops save.goals but keeps the ids of read 공지, so what must not
// get lost also stands there, in three ids of fixed places, base 36: the wins, the stamps with the days of 출석, the week.
// ---------------------------------------------------------------------------
const b36 = (n, len) => Math.min(36 ** len - 1, Math.max(0, Math.trunc(Number(n)) || 0)).toString(36).padStart(len, '0');
const NOTE_RES = freeze({ wins: /^ga([0-9a-z]{36})$/, stamps: /^gb([0-9a-z]{23})$/, week: /^gw([0-9a-z]{29})$/ });
export const isGoalNote = (id) => typeof id === 'string' && Object.values(NOTE_RES).some((re) => re.test(id));

/** The notes of a save.goals; one that would say nothing is left out. */
export function goalNotes(goals, days = 0) {
  const g = goals, wins = [...LAB_ROW.map((k) => b36(g.lab[k], 3)), ...FORM_ROW.map((k) => b36(g.fm[k], 3)), ...LEVEL_ROW.map((k) => b36(g.hand.w[k], 3)), b36(g.hand.done, 3)].join('');
  const stamps = [...GROUND_ROW.map((k) => b36(g.gr[k], 1)), ...CUP_ROW.map((k) => b36(g.cup[k], 1)), b36(days, 4)].join('');
  const w = g.week;
  const week = w && (w.n || Object.keys(w.prog).length) ? [b36(w.on, 3), ...WEEK_KINDS.map((k, i) => (w.ids[i] || '000') + b36(w.prog[w.ids[i]], 3)), w.end === null ? 'zzz' : b36(w.end, 3), w.got ? '1' : '0', b36(w.size, 1), b36(w.n, 3)].join('') : '';
  return [/[^0]/.test(wins) ? `ga${wins}` : '', /[^0]/.test(stamps) ? `gb${stamps}` : '', week ? `gw${week}` : ''].filter(Boolean);
}

/** { goals, days } read back from the notes among `ids`, or null when there is none. Never throws. */
export function readGoalNotes(ids) {
  try {
    const found = {};
    for (const id of Array.isArray(ids) ? ids : []) for (const [k, re] of Object.entries(NOTE_RES)) { const m = typeof id === 'string' ? re.exec(id) : null; if (m) found[k] = m[1]; }
    if (!Object.keys(found).length) return null;
    const cut = (s, len) => { const out = []; for (let i = 0; i < s.length; i += len) out.push(parseInt(s.slice(i, i + len), 36)); return out; };
    const map = (row, list) => Object.fromEntries(row.map((k, i) => [k, list[i]]).filter(([, n]) => n > 0));
    const raw = newGoals();
    let days = 0;
    if (found.wins) {
      const n = cut(found.wins, 3);
      raw.lab = map(LAB_ROW, n);
      raw.fm = map(FORM_ROW, n.slice(4));
      raw.hand = { w: map(LEVEL_ROW, n.slice(8)), last: '', done: n[11] };
    }
    if (found.stamps) {
      raw.gr = map(GROUND_ROW, cut(found.stamps.slice(0, 13), 1));
      raw.cup = map(CUP_ROW, cut(found.stamps.slice(13, 19), 1));
      days = parseInt(found.stamps.slice(19), 36);
    }
    if (found.week) {
      const s = found.week, g = [3, 9, 15].map((i) => [s.slice(i, i + 3), parseInt(s.slice(i + 3, i + 6), 36)]);
      raw.week = { on: parseInt(s.slice(0, 3), 36), ids: g.map(([id]) => id), prog: Object.fromEntries(g.filter(([, n]) => n > 0)), end: parseInt(s.slice(21, 24), 36), got: s[24] === '1', size: parseInt(s[25], 36), n: parseInt(s.slice(26), 36) };
    }
    return { goals: normalizeGoals(raw), days };
  } catch { return null; }
}

/** Two states of the same goals as one (the save's and its notes'): of every count the higher, of the stamps all. Nothing of it can get smaller, so both are true. */
export function joinGoals(a, b) {
  const both = (x, y, f) => Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(y)])].map((k) => [k, f(x[k] | 0, y[k] | 0)])), or = (x, y) => x | y;
  const w = a.week && a.week.ids.length ? a.week : b.week || a.week, n = Math.max(a.week ? a.week.n : 0, b.week ? b.week.n : 0);
  return {
    lab: both(a.lab, b.lab, Math.max), fm: both(a.fm, b.fm, Math.max), gr: both(a.gr, b.gr, or), cup: both(a.cup, b.cup, or),
    hand: { w: both(a.hand.w, b.hand.w, Math.max), last: a.hand.last, done: a.hand.done | b.hand.done }, week: w && { ...w, n },
  };
}

/** The grounds and cups by id, for the readers. */
export const GOAL_GROUNDS = freeze([...STADIUMS, ...SPECIALS].map((d) => ({ id: d.id, name: d.name, lv: d.lv, bx: d.bx || 0, special: SPECIALS.some((x) => x.id === d.id) })));
export const GOAL_CUPS = freeze(CUPS.map((d) => ({ id: d.id, name: d.name, lv: d.lv, bx: d.bx || 0 })));
