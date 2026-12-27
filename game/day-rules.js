// day-rules.js - the rules of 오늘의 드래프트 (day.js is the screen, day-data.js what is stored and shared). No DOM, no network; the clock is always handed in.
//
// Everybody drafts one team a day from the same seven rounds of four cards, under a limit on the sum of OVR. The team then meets every other team of that
// day and the four lab teams once, and the table counts. Nobody runs it: every browser works the day out by itself from its number (day-data.js kstDay)
// and from the picks the others wrote into their profiles. So all of it hangs on seeds, and a match on the two teams alone, never on the account: the
// same seven always play the same matches.
//
// WHY THE LIMIT: without one, always taking the highest number beats 99.9 % of all possible teams (measured over 60 days, 2026-12-26) and most people
// would hand in the same seven. With it no single way of choosing wins most days (tests/day-rules.test.js watches that).
// WHY A TASK A DAY (TWISTS, 2026-12-26): with 28 men the cards alone are nearly the same every day (88 % of the men offered were offered the day before); what
// is asked of the seven is not. Seven tasks, each once in seven days, in another order every week.
// WHAT IT PAYS: nothing. No coins, no cards, no count of drafts, no mission; a day missed costs nothing and the last seven can be played later.

import { FORMATIONS, LABS, LAB, buildDB, hashStr, mulberry32 } from './data.js';
import { teamStats } from './logic.js';
import { dreamTeam, strength } from './sim.js';
import { goalsOfLines, sumLines, lineOf, duel } from './day-lines.js';
import { DAY_KEEP, DAY_GRACE_MS, SEEN_MOST, kstDay, normalizeDay } from './day-data.js';

/** Raised by hand for a change of the rules that dayStamp() would not see by itself. */
export const DAY_RULES = 2;
export const ROUNDS = 7;
/**
 * The first day under the three lines (day-lines.js): 20817 = 2026-12-30. A day before it is played, shown and stamped as it always was, so an old page and a new one say the same about it.
 * It must be a day AFTER the one on which this is published (tests/day-lines.test.js looks at it). To move it: this number, then tools/stamp-version.mjs and tools/build-single.mjs. After the publication it stays for ever.
 */
export const LINES_FROM = 20817;
export const hasLines = (d) => d >= LINES_FROM;
const DAY_MS = 86400000, KST = 9 * 3600000;
const FORMS = ['321', '231', '312', '222'];     // one a day, in turn
const ROOM = [4, 3, 5];                         // the limit above the average of the day's cards, per card; the same for four days
const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);

function shuffled(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ------------------------------------------------------------------ the day */

export const dayStart = (d) => d * DAY_MS - KST;
/** Until then a draft of day d is finished in time; its table is the final one from then on. */
export const dayClose = (d) => dayStart(d + 1) + DAY_GRACE_MS;
/** '12/27' */
export function dayText(d) { const t = new Date(d * DAY_MS); return `${t.getUTCMonth() + 1}/${t.getUTCDate()}`; }

const count = (l, f) => l.reduce((n, c) => n + (f(c) ? 1 : 0), 0);
const labsIn = (l) => LABS.map((x) => count(l, (c) => c.lab === x.code));
/**
 * What the day asks of the seven beside the limit. text: in plain words, as the screens show it; no: the word on a card that can no longer be taken.
 * ok(cards) holds for a whole team; dead(cards) = some of the seven already break it, whatever follows (only to look less far).
 */
export const TWISTS = Object.freeze([
  { id: 'free', text: '없음', no: '', ok: () => true, dead: () => false },
  { id: 'three', text: '한 연구실은 셋까지', no: '이미 셋', ok: (l) => labsIn(l).every((n) => n <= 3), dead: (l) => labsIn(l).some((n) => n > 3) },
  { id: 'once', text: '같은 선수는 한 번만', no: '이미 있음', ok: (l) => new Set(l.map((c) => c.person)).size === l.length, dead: (l) => new Set(l.map((c) => c.person)).size < l.length },
  { id: 'all', text: '네 연구실 모두 한 명 이상', no: '조건 밖', ok: (l) => labsIn(l).every((n) => n > 0), dead: (l) => count(labsIn(l), (n) => !n) > ROUNDS - l.length },
  { id: 'mates', text: '한 연구실에서 넷 이상', no: '조건 밖', ok: (l) => labsIn(l).some((n) => n >= 4), dead: (l) => Math.max(...labsIn(l)) + ROUNDS - l.length < 4 },
  { id: 'stars', text: '90 이상은 한 장까지', no: '이미 한 장', ok: (l) => count(l, (c) => c.ovr >= 90) <= 1, dead: (l) => count(l, (c) => c.ovr >= 90) > 1 },
  { id: 'low', text: '80 미만을 두 장 이상', no: '조건 밖', ok: (l) => count(l, (c) => c.ovr < 80) >= 2, dead: (l) => count(l, (c) => c.ovr < 80) + ROUNDS - l.length < 2 },
]);
/** The task of day d: each of the seven once in seven days, never the same on two days running. */
export function twistOf(d) {
  const week = (w) => shuffled(TWISTS, mulberry32(hashStr(`day|${w}|task`))), w = Math.floor(d / 7), l = week(w);
  if (l[0] === week(w - 1)[6]) [l[0], l[1]] = [l[1], l[0]];
  return l[d - 7 * w];
}

const boards = new Map();
/** The board of day d, for everybody the same: { d, form, name ('3-1-2'), limit, twist (one of TWISTS), rounds: [{ slot, pos, cards: [4 cards], low }] }. */
export function dayBoard(d) {
  let b = boards.get(d);
  if (b) return b;
  const db = buildDB(), form = FORMS[((d % 4) + 4) % 4], slots = FORMATIONS[form].slots;
  const rng = mulberry32(hashStr(`day|${d}|cards`)), bySlot = slots.map(() => []);
  // each lab shows one player for each place, from one of its three matches
  for (const lab of LABS) {
    const eds = db.squads.filter((s) => s.lab === lab.code);
    for (const pos of ['FW', 'MF', 'DF', 'GK']) {
      const places = slots.flatMap((s, i) => (s.pos === pos ? [i] : []));
      if (!places.length) continue;
      const men = shuffled(eds[0].cardIds.flatMap((c, i) => (db.byId[c].pos === pos ? [i] : [])), rng), from = shuffled(eds, rng);
      // (a lab with fewer men than places shows one of them twice, from another match)
      places.forEach((slot, k) => { bySlot[slot].push(from[k % from.length].cardIds[men[k % men.length]]); });
    }
  }
  const rounds = shuffled(slots.map((s, i) => i), rng).map((slot) => {
    const cards = shuffled(bySlot[slot], rng).map((id) => db.byId[id]);
    return { slot, pos: slots[slot].pos, cards, low: Math.min(...cards.map((c) => c.ovr)) };
  });
  const mean = rounds.reduce((s, r) => s + r.cards.reduce((q, c) => q + c.ovr, 0) / r.cards.length, 0);
  b = { d, form, name: FORMATIONS[form].name, limit: Math.round(mean + ROUNDS * ROOM[((Math.floor(d / 4) % 3) + 3) % 3]), twist: twistOf(d), rounds, ends: new Map() };
  if (boards.size > 24) boards.clear();
  boards.set(d, b);
  return b;
}

const picksOf = (p) => Array.from(String(p), Number);
const cardsOf = (b, p) => picksOf(p).map((k, i) => b.rounds[i].cards[k]);
const costOf = (b, p) => picksOf(p).reduce((s, k, i) => s + b.rounds[i].cards[k].ovr, 0);
/** What is left before the next round: { left, max (the highest OVR the limit lets this round take), rest (rounds to come, this one too), mean }. */
export function roomOf(b, p) {
  const i = p.length, left = b.limit - costOf(b, p), rest = ROUNDS - i;
  const max = left - b.rounds.slice(i + 1).reduce((s, r) => s + r.low, 0);
  return { left, max, rest, mean: rest ? left / rest : 0 };
}
/** Whether the picks can still be brought to seven within `limit` and the day's task: the rest of the rounds is tried, so nobody ever gets stuck. */
function opens(b, p, limit) {
  const key = `${limit}|${p}`; let y = b.ends.get(key);
  if (y !== undefined) return y;
  const have = cardsOf(b, p), sum = have.reduce((s, c) => s + c.ovr, 0);
  if (sum + b.rounds.slice(p.length).reduce((s, r) => s + r.low, 0) > limit || b.twist.dead(have)) y = false;
  else y = p.length === ROUNDS ? b.twist.ok(have) : b.rounds[p.length].cards.some((c, k) => opens(b, `${p}${k}`, limit));
  if (b.ends.size > 60000) b.ends.clear();
  b.ends.set(key, y);
  return y;
}
/** Why card k cannot be taken in the round after the picks p: 'limit', 'twist' (the day's task) or '' (it can). */
export function whyCard(b, p, k) {
  const c = p.length < ROUNDS ? b.rounds[p.length].cards[k] : null;
  if (!c || c.ovr > roomOf(b, p).max) return 'limit';
  if (opens(b, `${p}${k}`, b.limit)) return '';
  return opens(b, `${p}${k}`, Infinity) ? 'limit' : 'twist';
}
export const mayTake = (b, p, k) => whyCard(b, p, k) === '';
/** Whether seven picks could have been made under the rules (what somebody else wrote is not taken on trust). */
export function isTeam(b, p) {
  if (typeof p !== 'string' || !/^[0-3]{7}$/.test(p)) return false;
  return costOf(b, p) <= b.limit && b.twist.ok(cardsOf(b, p));
}
/** The seven places as far as the picks go: card ids or null. */
export function placed(b, p) {
  const ids = Array(ROUNDS).fill(null);
  picksOf(p).forEach((k, i) => { ids[b.rounds[i].slot] = b.rounds[i].cards[k].id; });
  return ids;
}
/** The three lines of a team as far as the picks go, 케미 in them: [공격, 중앙, 수비]. */
export const linesAt = (b, p) => sumLines(b, p, statsAt(b, p).chemBonus);
export const statsAt = (b, p) => teamStats(b.form, placed(b, p));

/* ------------------------------------------------------------------ the four lab teams */

// Always there, always called 컴퓨터: one way of choosing each. (card, chemistry with it, how many of its lab are in, fair = limit left per round left)
const WAYS = [
  { lab: 'KH', way: '큰 숫자부터', worth: (c) => c.ovr },
  { lab: 'SY', way: '고르게', worth: (c, z) => -Math.abs(c.ovr - z.fair) },
  { lab: 'KL', way: '케미부터', worth: (c, z) => z.chem - 0.5 * Math.abs(c.ovr - z.fair) },
  { lab: 'PP', way: '한 연구실로', worth: (c, z) => 10 * z.mates - Math.abs(c.ovr - z.fair) },
];
/** Seven picks made by one rule: worth(card, z), the first of the best; exported for the measuring scripts and the tests. */
export function pickBy(b, worth) {
  let p = '';
  while (p.length < ROUNDS) {
    const r = b.rounds[p.length], room = roomOf(b, p), had = picksOf(p).map((k, i) => b.rounds[i].cards[k]);
    let best = -1, top = -Infinity;
    r.cards.forEach((c, k) => {
      if (!mayTake(b, p, k)) return;
      const v = worth(c, { fair: room.mean, chem: statsAt(b, `${p}${k}`).chem, mates: had.filter((x) => x.lab === c.lab).length, pos: r.pos });
      if (v > top) { top = v; best = k; }
    });
    p += best;
  }
  return p;
}
// Under the lines: two of the four are weak in the same line, one has everything in one line, one goes by 케미. Which, is another every day, and it stands on the first screen.
function planOf(b) { const rng = mulberry32(hashStr(`day|${b.d}|plans`)), a = Math.floor(rng() * 3), c = (a + 1 + Math.floor(rng() * 2)) % 3, two = (x) => [0, 1, 2].filter((l) => l !== x); return shuffled([{ aim: two(a), bold: 4 }, { aim: two(a), bold: 11 }, { aim: [c], bold: 4 }, { aim: null, bold: 0 }], rng); }
/** Seven picks towards the lines in `aim` (null: by 케미). bold: how far over its fair share of the limit a card for those lines may be, so two teams with the same aim differ. */
export function pickLines(b, { aim, bold }) {
  let p = '';
  while (p.length < ROUNDS) {
    const i = p.length, have = sumLines(b, p, 0), fair = roomOf(b, p).mean, low = aim ? Math.min(...aim.map((l) => have[l])) : 0; let best = -1, top = -Infinity;
    b.rounds[i].cards.forEach((c, k) => {
      if (!mayTake(b, p, k)) return;
      const l = lineOf(b, i, k), on = !!aim && aim.includes(l), first = on && have[l] === low;
      const v = aim ? (first ? 12 : on ? 8 : 0) - 0.7 * Math.abs(c.ovr - fair - (first ? bold : -5)) : 0.3 * statsAt(b, `${p}${k}`).chem - Math.abs(c.ovr - fair);
      if (v > top) { top = v; best = k; }
    });
    p += best;
  }
  return p;
}
const coachPicks = new Map();
/** [{ uid: 'lab-KH', lab, name, way, p }] */
export function labTeams(b) {
  let l = coachPicks.get(b.d);
  if (!l) {
    const aims = hasLines(b.d) ? planOf(b) : null;
    const taken = new Set(), draft = (a) => { let p = ''; for (let k = 0; k < 6; k++) { p = pickLines(b, { ...a, bold: a.bold + 3 * k }); if (!taken.has(p)) break; } taken.add(p); return p; };     // (never twice the same seven)
    l = WAYS.map((w, i) => ({ uid: `lab-${w.lab}`, lab: w.lab, name: LAB[w.lab].mark, way: aims ? '' : w.way, p: aims ? draft(aims[i]) : pickBy(b, w.worth) }));
    if (coachPicks.size > 24) coachPicks.clear();
    coachPicks.set(b.d, l);
  }
  return l;
}

/* ------------------------------------------------------------------ matches and the table */

const sides = new Map();   // 'd|picks' -> the team for the match engine
function side(b, p) {
  const key = `${b.d}|${p}`; let t = sides.get(key);
  if (!t) {
    const ids = placed(b, p), stats = teamStats(b.form, ids);
    t = { ids, stats, sim: dreamTeam(ids, buildDB(), { chemBonus: stats.chemBonus }) };
    t.str = strength(t.sim); t.v = hasLines(b.d) ? sumLines(b, p, stats.chemBonus) : null; t.p = p;
    if (sides.size > 1200) sides.clear();
    sides.set(key, t);
  }
  return t;
}
/** What a team brings to a match, 케미 included: { atk, def }, or null where nobody of that kind is in yet. FW, MF and DF attack (3 : 2 : 1), GK, DF and MF defend (3 : 2 : 1): sim.js strength. */
export function powerOf(b, p) {
  const l = cardsOf(b, p), up = statsAt(b, p).chemBonus, has = (no) => l.some((c) => c.pos !== no);
  const s = strength({ players: l.map((c) => ({ pos: c.pos, ovr: c.ovr + up })) });
  return { atk: has('GK') ? s.atk : null, def: has('FW') ? s.def : null };
}
// The matches of this screen have their own count. The engine of the 경기장 (sim.js) gives nearly level teams 2:2, 3:2, 2:3 or 3:3 in nine matches of ten, and here the
// teams are always nearly level. So: how many goals a match has turns on the day's luck and a little on who attacks more than the other defends, and whose they are on the
// 공격 + 수비 of both. LUCK is wide enough for a surprise now and then, STEP narrow enough that more strength stands higher four times of five (work/plus30/daily/mend/score60.mjs).
const GOALS = Object.freeze({ base: 1.7, step: 0.22, open: 0.04, luck: 0.6, max: 4.5, cap: 5 });
const SCORES = Object.freeze({ FW: 6, MF: 3, DF: 1, GK: 0 }), MINUTES = 30;
function goalsOf(mean, u) { let k = 0, p = Math.exp(-mean), sum = p; while (u > sum && k < GOALS.cap) { k += 1; p *= mean / k; sum += p; } return k; }
function playDay(s, t, seed) {
  const rng = mulberry32(seed), more = s.str.atk + s.str.def - t.str.atk - t.str.def, open = (s.str.atk - t.str.def + t.str.atk - s.str.def) / 2 - 1;
  const all = GOALS.base * Math.exp(GOALS.open * open) * (1 + GOALS.luck * (rng() - 0.5)), n = [1, -1].map((x) => goalsOf(Math.min(GOALS.max, all * Math.exp((x * GOALS.step * more) / 2)), rng()));
  const free = Array.from({ length: MINUTES }, (_, i) => i + 1), goals = [];
  [s, t].forEach((team, i) => {
    const men = team.sim.players, w = men.map((p) => SCORES[p.pos] * Math.max(1, p.ovr - 65)), sum = w.reduce((a, b) => a + b, 0);
    for (let k = 0; k < n[i]; k++) { let x = rng() * sum, at = 0; while (at < men.length - 1 && (x -= w[at]) >= 0) at += 1; goals.push({ mine: !i, name: men[at].name, id: men[at].id, minute: free.splice(Math.floor(rng() * free.length), 1)[0] }); }
  });
  return { score: n, goals: goals.sort((x, y) => x.minute - y.minute) };
}
// Under the lines: the goals come from what the lines did, and so do the men who score them.
function playLines(b, s, t, seed) {
  const rng = mulberry32(seed), n = goalsOfLines(s.v, t.v, rng), free = Array.from({ length: MINUTES }, (_, i) => i + 1), goals = [];
  [[s, t], [t, s]].forEach(([x, y], i) => {
    const won = duel(x.v, y.v), line = new Map(Array.from(x.p, (k, q) => [b.rounds[q].slot, lineOf(b, q, +k)])), men = x.sim.players;
    // whose line broke through scores most; the back line hardly ever, a keeper never
    const w = men.map((m, slot) => (SCORES[m.pos] ? (1 + SCORES[m.pos] / 6) * [won[0] > 0 ? 6 : 2, won[1] > 0 ? 4 : 1.5, 0.3][line.get(slot)] * Math.max(1, m.ovr - 65) : 0)), sum = w.reduce((a, c) => a + c, 0);
    for (let k = 0; k < n[i]; k++) { let z = rng() * sum, at = 0; while (at < men.length - 1 && (z -= w[at]) >= 0) at += 1; if (!w[at]) at = w.indexOf(Math.max(...w)); goals.push({ mine: !i, name: men[at].name, id: men[at].id, line: line.get(at), minute: free.splice(Math.floor(rng() * free.length), 1)[0] }); }
  });
  return { score: n, goals: goals.sort((x, y) => x.minute - y.minute) };
}
const played = new Map();
/** A team as the match picture wants it (view/reel.js): the seven men and their formation. */
export const squadOf = (b, p) => ({ players: side(b, p).sim.players, formation: b.form });
/**
 * Whose colours a team wears in that picture: a lab team its own badge's, anybody else those of the lab that most of the seven come from (level: the lab whose seven weigh more in OVR). Never 강현's
 * green for a person: it is mine, my keeper's and the field's; then the lab with the next most cards.
 */
export function kitLab(b, r) {
  if (r.lab) return r.lab;
  const n = new Map(); for (const c of cardsOf(b, r.p)) n.set(c.lab, (n.get(c.lab) || 0) + 1000 + c.ovr);
  n.delete('KH');
  return [...n].sort((x, y) => y[1] - x[1] || cmp(x[0], y[0])).map((x) => x[0])[0] || 'KL';
}
/** The one match of two teams of a day, seen from the first: [goals, goals against]. The same seven play 0:0, so equal teams stand level. */
export function meet(b, p, q) { return meeting(b, p, q).score.slice(); }
/** The same match with its goals: { score: [mine, theirs], goals: [{ mine, name, id, minute }] in the order they fell }. */
export function meeting(b, p, q) {
  if (p === q) return { score: [0, 0], goals: [] };
  const turned = p > q, [x, y] = turned ? [q, p] : [p, q], key = `day|${b.d}|${x}|${y}`;
  let g = played.get(key);
  if (!g) {
    g = hasLines(b.d) ? playLines(b, side(b, x), side(b, y), hashStr(key)) : playDay(side(b, x), side(b, y), hashStr(key));
    if (played.size > 40000) played.clear();
    played.set(key, g);
  }
  return turned ? { score: [g.score[1], g.score[0]], goals: g.goals.map((x) => ({ ...x, mine: !x.mine })) } : g;
}

/**
 * The table of day d. people: [{ uid, name, face?, me?, p }], in any order. Rows from the top:
 * { uid, name, lab ('' for a person), way, face, me, p, ids, stats, str ({ atk, def }), w, e (level), l, gf, ga, gd, pts, k }. 승점 3·1·0, then 골득실, 다득점, 케미; who is level in all four has the same place.
 * only: a Set of uids; the table of these teams alone (the results as they come in, day.js).
 */
export function dayTable(b, people, only = null) {
  const seen = new Set();
  const rows = [...(Array.isArray(people) ? people : []).filter((x) => x && x.uid && isTeam(b, x.p) && !seen.has(x.uid) && seen.add(x.uid)).map((x) => ({ uid: x.uid, name: x.name, lab: '', way: '', face: x.face || '', me: !!x.me, p: x.p })),
    ...labTeams(b).map((x) => ({ ...x, face: '', me: false }))].filter((x) => !only || only.has(x.uid))
    .map((x) => { const t = side(b, x.p); return { ...x, ids: t.ids, stats: t.stats, str: t.str, v: t.v, w: 0, e: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0, k: 0 }; });
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    const x = rows[i], y = rows[j], [g, h] = meeting(b, x.p, y.p).score;
    x.gf += g; x.ga += h; y.gf += h; y.ga += g;
    if (g > h) { x.w += 1; y.l += 1; } else if (h > g) { y.w += 1; x.l += 1; } else { x.e += 1; y.e += 1; }
  }
  for (const x of rows) { x.gd = x.gf - x.ga; x.pts = 3 * x.w + x.e; }
  const over = (x, y) => y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || y.stats.chem - x.stats.chem;
  rows.sort((x, y) => over(x, y) || Number(y.me) - Number(x.me) || Number(!!x.lab) - Number(!!y.lab) || cmp(x.uid, y.uid));
  rows.forEach((x, i) => { x.k = i && !over(rows[i - 1], x) ? rows[i - 1].k : i + 1; });
  return rows;
}

/** The stamp of day d: the old one for every day before the lines, so those days still meet on old and new pages. */
export const stampOf = (d) => (hasLines(d) ? lineStamp() : dayStamp());
/** Under whose rules a row of day d may stand in its table: the day's own; and one made on a page of before, for the cards, the limit and the task are the same and its seven picks say all. */
export const reads = (d, s) => s === stampOf(d) || (hasLines(d) && s === dayStamp());
let lined = '';
function lineStamp() {
  if (lined) return lined;
  const seen = [dayStamp()];
  // (four days far off, so that it stays the same whatever day the lines begin)
  for (let d = 21000; d < 21004; d++) { const b = dayBoard(d); seen.push(dayTable(b, []).map((x) => [x.uid, x.p, x.v, x.pts, x.gd, x.gf])); }
  lined = `${DAY_RULES + 1}-${hashStr(JSON.stringify(seen)).toString(36)}`;
  return lined;
}
let mark = '';
/** The rules in one word: a fingerprint of the cards' numbers, the deal, the lab teams and the match engine. Teams made under another one are not in the table. */
export function dayStamp() {
  if (mark) return mark;
  const seen = [buildDB().cards.map((c) => `${c.id}${c.pos}${c.ovr}`)];
  for (const d of [20000, 20005, 20010, 20015]) {   // the four formations and the three limits
    const b = dayBoard(d);
    seen.push([b.form, b.limit, b.twist.id, b.rounds.map((r) => [r.slot, r.cards.map((c) => c.id)]), dayTable(b, []).map((r) => [r.uid, r.p, r.pts, r.gd, r.gf, r.stats.chem])]);
  }
  mark = `${DAY_RULES}-${hashStr(JSON.stringify(seen)).toString(36)}`;
  return mark;
}

/* ------------------------------------------------------------------ my own day (save.day) */

const own = (save) => { save.day = normalizeDay(save.day); return save.day; };
/** The last day whose final table was looked at. One that is not over yet was noted by a clock that ran ahead: it says nothing, else no result would be news until that day comes. */
const seenTo = (day, today) => (day.seen < today ? day.seen : 0);
const rowOf = (day, d) => day.got.find((g) => g.d === d) || null;

/**
 * Where I stand: { d (today), board, state: 'new' | 'run' | 'done' | 'again' (done, but under other rules: once more), at (picks made), mine (today's row or null),
 *   last (the newest finished day whose final table I have not seen, or null), away (whole days since the last finished one, 0 without one), n, top }
 */
export function dayStatus(save, ms) {
  const day = normalizeDay(save && save.day), d = kstDay(ms), s = stampOf(d), mine = rowOf(day, d);
  const run = day.run && day.run.d === d && day.run.s === s ? day.run : null;
  const before = day.got.find((g) => g.d < d) || null;
  const last = day.got.find((g) => !g.late && reads(g.d, g.s) && g.d < d && g.d > d - DAY_KEEP && g.d > seenTo(day, d) && ms >= dayClose(g.d)) || null;
  return { d, board: dayBoard(d), state: mine && mine.s === s ? 'done' : run ? 'run' : mine ? 'again' : 'new', at: run ? run.p.length : 0, mine, last, away: before ? d - before.d : 0, n: day.n, top: day.top };
}

/** Why day d cannot be drafted now, or ''. */
export function whyNot(save, d, ms) {
  const day = normalizeDay(save && save.day), today = kstDay(ms), s = stampOf(d), g = rowOf(day, d), r = day.run;
  if (!(d <= today && d > today - DAY_KEEP)) return '지난 7일 것만 할 수 있어요';
  if (g && (g.s === s || d !== today)) return '이미 했어요';
  if (r && r.s === stampOf(r.d) && r.d === today && d !== today && r.p.length) return '오늘 것부터 끝내요';
  return '';
}
/** Begins the draft of day d or goes on with it: the run, or null when it may not be. */
export function beginDay(save, d, ms) {
  if (whyNot(save, d, ms)) return null;
  const day = own(save), s = stampOf(d);
  if (!day.run || day.run.d !== d || day.run.s !== s) day.run = { d, p: '', s };
  // picks that the rules do not allow (a save changed by hand): from the first round
  const b = dayBoard(d);
  for (let i = 0; i < day.run.p.length; i++) if (!mayTake(b, day.run.p.slice(0, i), Number(day.run.p[i]))) { day.run.p = ''; break; }
  return day.run;
}
/**
 * Takes card k in the round after `p` (what the screen showed: a second tab may have gone on). { ok, done: the finished row or null, why }.
 * Nothing but save.day changes.
 */
export function takeCard(save, d, p, k, ms) {
  const day = own(save), r = day.run, b = dayBoard(d);
  if (!r || r.d !== d || r.p !== p || r.s !== stampOf(d)) return { ok: false, done: null, why: 'moved' };
  if (!mayTake(b, p, k)) return { ok: false, done: null, why: 'limit' };
  r.p = `${p}${k}`;
  if (r.p.length < ROUNDS) return { ok: true, done: null, why: '' };
  const today = kstDay(ms), old = rowOf(day, d), row = { d, p: r.p, s: r.s, on: Math.max(0, Math.floor(ms)), late: ms < dayClose(d) ? 0 : 1, k: 0, of: 0 };
  // rows of days still to come (the clock ran ahead once) give way first, so that they never push today's out
  const rest = day.got.filter((g) => g.d !== d).sort((x, y) => Number(x.d > today) - Number(y.d > today) || y.d - x.d);
  day.got = [row, ...rest].slice(0, DAY_KEEP).sort((x, y) => y.d - x.d);
  day.run = null;
  if (!old) day.n += 1;
  return { ok: true, done: row, why: '' };
}
/** Keeps the place seen in a table of day d. final: it was the last word on a day finished in time. ms: now. true = something changed. */
export function notePlace(save, d, k, of, final, ms = dayClose(d)) {
  const day = own(save), g = rowOf(day, d);
  if (!g || !(k >= 1 && k <= of && of <= 999)) return false;
  const news = !!final && !g.late && d > seenTo(day, kstDay(ms));
  if (g.k === k && g.of === of && !news) return false;
  g.k = k; g.of = of;
  if (news) { day.seen = d; if (k === 1) day.top += 1; }
  return true;
}
/** An account in short, for my own save: never shared, and not to be read back. */
const markOf = (uid) => hashStr(String(uid)).toString(36);
/** Who of `uids` (the others in the table of day d) has come since I looked at it last: { n, uids }, or null: nobody, or it cannot be known. A row of before the marks knows only how many teams there were: uids is empty then. */
export function cameLater(save, d, uids) {
  const g = rowOf(normalizeDay(save && save.day), d);
  if (!g || g.late || !g.of || uids.length >= SEEN_MOST) return null;
  if (!g.m && g.of > 5) { const n = uids.length + 5 - g.of; return n > 0 ? { n, uids: [] } : null; }     // (me and the four lab teams)
  const had = new Set(g.m || []), l = uids.filter((u) => !had.has(markOf(u)));
  return l.length ? { n: l.length, uids: l } : null;
}
/** I have seen them now; count: how many had finished day d then, by the store's count (0: not asked). true = something changed. */
export function sawPeople(save, d, uids, count = 0) {
  const day = own(save), g = rowOf(day, d); if (!g || g.late) return false;
  const was = JSON.stringify(day.got), m = uids.slice(0, SEEN_MOST).map(markOf);
  if (m.length) g.m = m; else delete g.m;
  if (count > 0) g.c = count;
  day.got.slice(2).forEach((x) => { delete x.m; delete x.c; });
  day.got = normalizeDay(day).got;
  return JSON.stringify(day.got) !== was;
}

/** Today's draft of mine is done and the count of that moment is known: { d, c }, else null. */
export function countSeen(save, ms) { const st = dayStatus(save, ms); return st.state === 'done' && st.mine.c ? { d: st.d, c: st.mine.c } : null; }

/** The seven days before today, the newest first: [{ d, row (mine or null), run (picks made so far) }]. It begins with the first day I did: before that nothing was missed. */
export function pastDays(save, ms) {
  const day = normalizeDay(save && save.day), today = kstDay(ms);
  const first = day.got.length >= day.n ? Math.min(...day.got.filter((g) => !g.late).map((g) => g.d), today) : 0;
  return Array.from({ length: DAY_KEEP - 1 }, (_, i) => today - 1 - i).filter((d) => d >= first || !!rowOf(day, d)).map((d) => ({ d, row: rowOf(day, d), run: day.run && day.run.d === d && day.run.s === stampOf(d) ? day.run.p.length : 0 }));
}

/**
 * The words of the lobby's one button, from the save alone: { k, v, dot }. v is the news: the result of the last day I took part in, else what today asks.
 * later: how many more have finished today since I looked (the lobby asks for the count now and then).
 * dot: a result not yet seen, or, once the first matches are played, that there is such a thing at all (until the screen has been opened).
 */
export function lobbyDay(save, ms, later = 0) {
  const st = dayStatus(save, ms), day = normalizeDay(save && save.day), k = '오늘의 드래프트';
  if (st.last && st.state === 'new') return { k, v: st.last.d === st.d - 1 ? '어제 결과 나왔어요' : '지난 결과 나왔어요', dot: true };
  if (st.state === 'done') return { k, v: later > 0 ? `그 뒤 ${later}명이 더 했어요` : '완료', dot: false };
  if (st.state === 'run') return { k, v: `${st.at} / ${ROUNDS}`, dot: false };
  if (!st.n) return { k, v: '모두 같은 카드', dot: !day.met && Number(save && save.stats && save.stats.drafts) > 0 && !(save && save.current) };
  return { k, v: st.board.twist.id === 'free' ? '새 카드' : st.board.twist.text, dot: false };
}
/** Changes when the lobby's button may have to say something else: at 0 o'clock and when the table of the day before is final. */
export const dayTurn = (ms) => { const d = kstDay(ms); return `${d}${ms >= dayClose(d - 1) ? '+' : ''}`; };
