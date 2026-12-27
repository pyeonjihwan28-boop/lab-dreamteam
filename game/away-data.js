// away-data.js - 한 판: a match I play by hand against the best seven of somebody who is not there. What of it is stored, what others can read, what they read of
// it. No import, no clock, no DOM: logic.js (the save), profile.js (the shared lines), live.js (the match) and the screens (away.js) all stand on it.
//
// save.away = { v: 1, out, run, seen, fin }
//   out   [{ u, d, w: [won, drawn, lost], s: [mine, theirs], m, p: [mine, theirs], c, l? }], the newest opponent first, one line an opponent, AWAY_KEEP at most.
//         u = their account, d = the day (day-data.js kstDay) of the last match, w = all my matches against them, s = the score of the last one, m = its minute
//         if I left it while behind (0 = played to its end), p = the strength of the two teams, c = 'card.goals' of THEIR card that scored most in it, or '',
//         l = the 난이도 I played the last one on, 0 쉬움 or 2 어려움 (a place in live-tactics.js LEVELS); 보통 is not written, and what is missing is 보통
//   run   the match being played: { id, u, d, s, m, p, c, l? }, or null
//   seen  { account: [won, drawn, lost, day] }: what I have read already of what they did against my seven
//   fin   the ids of the last matches that were settled: none is counted twice, whichever window comes last
// A profile carries vs = [account, ...] (whom I played: what they ask the store for) and vm = ['account|day|w.d.l|mine.theirs|minute|power.power|card.goals', ...],
// and vl = [0 | 1 | 2, ...], the 난이도 of each line of vm, only where one of them is not 보통 (a list of its own: a page that does not know it reads the lines as before).
// It gives no coins, no trophies and no cards, and touches no other field of the save.

export const AWAY_KEEP = 20;
/** So many days a result can be read by the other one, and against so many opponents. */
export const AWAY_DAYS = 14;
export const AWAY_SHARED = 8;
/** So many lines of one profile are looked at. */
const AWAY_READ = 16;
const SEEN_KEEP = 60, FIN_KEEP = 8;
export const newAway = () => ({ v: 1, out: [], run: null, seen: {}, fin: [] });

const UID_RE = /^[A-Za-z0-9_\-.~:@+]{1,128}$/, RUN_RE = /^[a-z0-9]{4,24}$/, TOP_RE = /^([^|]{1,64})\.(\d{1,2})$/;
const LINE_RE = /^([A-Za-z0-9_\-.~:@+]{1,128})\|(\d{5})\|(\d{1,3})\.(\d{1,3})\.(\d{1,3})\|(\d{1,2})\.(\d{1,2})\|(\d{1,2})\|(\d{1,3})\.(\d{1,3})\|([^|]{1,67})?$/;
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const whole = (x, lo, hi) => (Number.isSafeInteger(x) && x >= lo && x <= hi ? x : lo);
const isDay = (d) => Number.isInteger(d) && d >= 10000 && d <= 99999;
const isUid = (u) => typeof u === 'string' && UID_RE.test(u) && u !== '__proto__';
const nums = (x, n, lo, hi) => (Array.isArray(x) && x.length >= n && x.slice(0, n).every((v) => Number.isSafeInteger(v) && v >= lo && v <= hi) ? x.slice(0, n) : null);
/** 'card.goals' where the goals are some of that side's, else ''. */
function top(c, goals) {
  const m = typeof c === 'string' ? TOP_RE.exec(c) : null, n = m ? Number(m[2]) : 0;
  return m && n >= 1 && n <= goals ? `${m[1]}.${n}` : '';
}

/** A 난이도 as it is written: { l } of 쉬움 and 어려움, nothing of 보통 and of whatever else stands there. */
const EVEN = 1, lv = (l) => (l === 0 || l === 2 ? { l } : {});
function matchOf(x) {
  if (!isObj(x) || !isUid(x.u) || !isDay(x.d)) return null;
  const s = nums(x.s, 2, 0, 30), p = nums(x.p, 2, 1, 150);
  return s && p ? { u: x.u, d: x.d, s, m: whole(x.m, 0, 90), p, c: top(x.c, s[1]), ...lv(x.l) } : null;
}
function outRow(x) {
  const r = matchOf(x), w = r && nums(x.w, 3, 0, 999);
  return w && w[0] + w[1] + w[2] > 0 ? { u: r.u, d: r.d, w, s: r.s, m: r.m, p: r.p, c: r.c, ...lv(r.l) } : null;
}

/** save.away as it must be, from whatever was stored: a broken line is left out, the rest stays. Never throws. */
export function normalizeAway(x) {
  const out = newAway();
  try {
    if (!isObj(x)) return out;
    const had = new Set();
    out.out = (Array.isArray(x.out) ? x.out.slice(0, 64) : []).map(outRow).filter((r) => r && !had.has(r.u) && had.add(r.u)).slice(0, AWAY_KEEP);
    out.fin = (Array.isArray(x.fin) ? x.fin : []).filter((i) => typeof i === 'string' && RUN_RE.test(i)).slice(-FIN_KEEP);
    const run = matchOf(x.run);
    if (run && typeof x.run.id === 'string' && RUN_RE.test(x.run.id) && !out.fin.includes(x.run.id)) out.run = { id: x.run.id, ...run };
    const seen = isObj(x.seen) ? Object.keys(x.seen).slice(0, 200).map((u) => [u, nums(x.seen[u], 4, 0, 99999)]).filter(([u, v]) => isUid(u) && v && isDay(v[3])) : [];
    for (const [u, v] of keepSeen(seen)) out.seen[u] = v;
  } catch { return newAway(); }
  return out;
}
const keepSeen = (list) => (list.length > SEEN_KEEP ? [...list].sort((a, b) => b[1][3] - a[1][3]).slice(0, SEEN_KEEP) : list);
const of = (save) => { if (!isObj(save.away) || !Array.isArray(save.away.out) || !Array.isArray(save.away.fin) || !isObj(save.away.seen)) save.away = normalizeAway(save.away); return save.away; };

/* ---------- my match ---------- */

/** A match begins (at its kick-off), on that 난이도 (0, 1, 2). One that was left over is settled first. Returns the run, to be handed back with every note. */
export function beginAway(save, { id, uid, day, power, level = EVEN }) {
  const run = matchOf({ u: uid, d: day, s: [0, 0], m: 0, p: power, c: '', l: level });
  if (!run || typeof id !== 'string' || !RUN_RE.test(id)) return null;
  leaveAway(save, day);
  of(save).run = { id, ...run };
  return { ...of(save).run };
}
/**
 * The score as it stands. The whole run is written again: another window with an older version of the game may have dropped it. false = it is over already
 * (settled by another window), nothing is written.
 */
export function noteAway(save, run, { score, minute, card = '' }) {
  const a = of(save), r = run && matchOf({ ...run, s: score, m: whole(Math.trunc(minute), 0, 90), c: card });
  if (!r || a.fin.includes(run.id)) return false;
  a.run = { id: run.id, ...r };
  return true;
}
/** Another 난이도 chosen before the 확인 (the match has begun behind the card, nothing is played yet). Returns the run as it is now; one that is over stays as it is. */
export function levelAway(save, run, level) {
  const a = of(save), r = run && matchOf({ ...run, l: level });
  if (!r || a.fin.includes(run.id)) return run;
  a.run = { id: run.id, ...r };
  return { ...a.run };
}
function close(save, run, day, m) {
  const a = of(save), s = run.s, k = s[0] > s[1] ? 0 : s[0] < s[1] ? 2 : 1, was = a.out.find((r) => r.u === run.u);
  const w = was ? [...was.w] : [0, 0, 0];
  w[k] = Math.min(999, w[k] + 1);
  a.out = [{ u: run.u, d: isDay(day) ? day : run.d, w, s: [...s], m, p: [...run.p], c: run.c, ...lv(run.l) }, ...a.out.filter((r) => r.u !== run.u)].slice(0, AWAY_KEEP);
}
function shut(a, id) { if (a.run && a.run.id === id) a.run = null; a.fin = [...a.fin.filter((x) => x !== id), id].slice(-FIN_KEEP); }
/** The match was played to its end: counted once. Returns whether it was counted now. */
export function finishAway(save, run, { score, card = '' }, day) {
  const a = of(save), r = run && matchOf({ ...run, s: score, m: 0, c: card });
  if (!r || a.fin.includes(run.id)) return false;
  close(save, { id: run.id, ...r }, day, 0);
  shut(a, run.id);
  return true;
}
/**
 * The match was left (go out, reload, a closed window): behind, it is a defeat with the score and the minute it had; level or ahead nothing is kept - a win has to be
 * played to its end. Returns 'loss', 'none' or '' (there was no match).
 */
export function leaveAway(save, day) {
  const a = of(save), run = a.run;
  if (!run) return '';
  const lost = run.s[0] < run.s[1] && !a.fin.includes(run.id);
  if (lost) close(save, run, run.d || day, Math.max(1, run.m));
  shut(a, run.id);
  return lost ? 'loss' : 'none';
}
/** 'card.goals' of the card that scored most among these ids; the first of equals. */
export function topScorer(ids) {
  const n = new Map();
  for (const id of ids) if (typeof id === 'string' && id) n.set(id, (n.get(id) || 0) + 1);
  let best = '', k = 0;
  for (const [id, c] of n) if (c > k) { best = id; k = c; }
  return best ? `${best}.${k}` : '';
}

/* ---------- what others can read ---------- */

const fresh = (d, today) => isDay(d) && d <= today && d > today - AWAY_DAYS;
/** What my profile says: { vs, vm, vl? }, the last AWAY_DAYS days, no day still to come (a clock that ran ahead), AWAY_SHARED opponents at most. */
export function sharedAway(save, today) {
  const rows = normalizeAway(save && save.away).out.filter((r) => fresh(r.d, today)).slice(0, AWAY_SHARED);
  return { vs: rows.map((r) => r.u), vm: rows.map((r) => [r.u, r.d, r.w.join('.'), r.s.join('.'), r.m, r.p.join('.'), r.c].join('|')), ...(rows.some((r) => 'l' in r) ? { vl: rows.map((r) => r.l ?? EVEN) } : {}) };
}
/**
 * The line of another profile about me, seen from MY side: { d, w: [my seven won, drawn, lost], s: [mine, theirs], m, p: [mine, theirs], card, goals, l? (the 난이도 they
 * played on, as in `out`) }, or null. levels = their vl; one that is missing or invented is 보통. Everything is
 * looked at: anybody can write anything into his own profile. byId = the cards there are.
 */
export function readAway(raw, me, today, byId, levels) {
  for (const [i, x] of (Array.isArray(raw) ? raw.slice(0, AWAY_READ) : []).entries()) {
    const m = typeof x === 'string' && x.length <= 300 ? LINE_RE.exec(x) : null;
    if (!m || m[1] !== me) continue;
    const [d, w, l0, l, gf, ga, min, pa, pb] = m.slice(2, 11).map(Number);
    if (!fresh(d, today) || gf > 30 || ga > 30 || min > 90 || pa < 1 || pa > 150 || pb < 1 || pb > 150 || w + l0 + l < 1) return null;
    // the last match has to be one of those that were counted, and a match that was left is one they were behind in
    if (min ? gf >= ga : false) return null;
    if (!(gf > ga ? w : gf < ga ? l : l0)) return null;
    const t = TOP_RE.exec(m[11] || ''), ok = t && byId && Object.hasOwn(byId, t[1]) && Number(t[2]) >= 1 && Number(t[2]) <= ga;
    return { d, w: [l, l0, w], s: [ga, gf], m: min, p: [pb, pa], card: ok ? t[1] : '', goals: ok ? Number(t[2]) : 0, ...lv(Array.isArray(levels) ? levels[i] : EVEN) };
  }
  return null;
}
/**
 * What of it is new to me: [my seven won, drawn, lost] since I last looked, or null. Fewer matches than I had seen: they began a new save, and only a newer day counts,
 * from the beginning.
 */
export function newAwayOf(save, uid, line) {
  if (!line) return null;
  const had = Object.hasOwn(of(save).seen, uid) ? of(save).seen[uid] : null;
  if (!had) return [...line.w];
  const more = line.w.map((n, i) => n - had[i]);
  if (more.some((n) => n < 0)) return line.d > had[3] ? [...line.w] : null;
  return more.some((n) => n > 0) ? more : null;
}
/** I have read it. Returns whether the save changed. */
export function sawAway(save, uid, line) {
  if (!line || !isUid(uid) || !newAwayOf(save, uid, line)) return false;
  const a = of(save);
  a.seen = Object.fromEntries(keepSeen([...Object.entries(a.seen).filter(([u]) => u !== uid), [uid, [...line.w, line.d]]]));
  return true;
}
/** All matches between the two of us, whoever played: [won, drawn, lost] for me, or null. */
export function betweenUs(save, uid, line) {
  const mine = of(save).out.find((r) => r.u === uid), t = [0, 1, 2].map((i) => (mine ? mine.w[i] : 0) + (line ? line.w[i] : 0));
  return t.some((n) => n > 0) ? t : null;
}

/* ---------- in words ---------- */

/** "2 : 1로", "1 : 0으로": the number is read 영, 일, 이, 삼, 사, 오, 육, 칠, 팔, 구, 십. */
export const scoreRo = (a, b) => `${a} : ${b}${[0, 3, 6].includes(b % 10) ? '으로' : '로'}`;
export const recordText = ([w, d, l]) => [w ? `${w}승` : '', d ? `${d}무` : '', l ? `${l}패` : ''].filter(Boolean).join(' ');
/** From three goals on nobody is shown the score: who won is enough. */
const WIDE = 3;
/** Their 난이도 as the line says it: what is special, 쉬움 and 어려움. 보통 has no word, the line stays short. */
const ON = { 0: '쉬움', 2: '어려움' };
/** What they did against my seven while I was away, in one line, with the 난이도 they had chosen ("나래 님이 쉬움에서 2 : 1로 이겼어요"; of several matches the last one's). who = "하준 님", card = the name of my card that scored most. */
export function newsText(line, more, who, card = '') {
  const n = more[0] + more[1] + more[2], [a, b] = line.s, on = ON[line.l] || '', at = on ? `${on}에서 ` : '';
  if (n > 1) return `${who}과 ${n}판 · 내 팀 ${recordText(more)}${on ? ` · 마지막은 ${on}` : ''}`;
  if (line.m) return `${who}이 ${at}${line.m}분에 나가서 내 팀이 이겼어요`;
  if (a === b) return `${who}과 ${at}${scoreRo(a, b)} 비겼어요`;
  const wide = Math.abs(a - b) >= WIDE;
  if (a < b) return wide ? `${who}이 ${at}이겼어요` : `${who}이 ${at}${scoreRo(b, a)} 이겼어요`;
  return `내 팀이 ${at}${wide ? '' : `${scoreRo(a, b)} `}이겼어요${card && !wide ? ` · ${card} ${line.goals}골` : ''}`;
}
/** Did my seven lose the last one: then the button says 되갚기. */
export const lostLast = (line) => !!line && line.s[0] < line.s[1];
