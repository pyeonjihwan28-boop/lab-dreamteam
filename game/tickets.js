// tickets.js - 쉬움 / 보통 / 어려움 티켓 and 드래프트 티켓 (2026-12-27, the owner's "이제 횟수 제한이나 이런걸 두지말고 쉬움, 보통, 어려움 티켓있",
// "팩이나 드래프트 보상등등 보상을 받을수잇는 곳에서 티켓이 나오게", "드래프트 티켓도 만들어", "근데 24시간 계속 끊어지지 않고 할수있게").
// Rules only: no DOM, no import (logic.js and league.js use it). ALL NUMBERS STAND IN THE TABLE `T`: change one there and nothing else.
//
// save.tk = { e, n, h, d (how many of each), day (number of the last day whose tickets were given), o, a, m, w, c } - see below at `daily` -, b (drafts begun without a ticket, `freeDraft`).
//
// - A match of the 베스트 VII at a stadium or a special costs one ticket of its 난이도; a 연구실 대회 one 쉬움 as it begins. Nothing else that is played costs one.
// - A draft costs one 드래프트 티켓 at its first spin (logic.js spin), once, however long it goes on.
// - Nobody is ever stopped: whoever has few 드래프트 gets one with every match, won or lost; whoever has few 쉬움 gets some with every draft. So a match leads to a
//   draft and a draft to matches, for ever. What can be collected without end is only 쉬움 and 드래프트, and only while there are few of them.

export const T = {
  prize: [1, 1.5, 3],                  // 상금: what a win gives on 쉬움, 보통, 어려움: 코인 and 트로피 of that ground times this. Fee and what a loss takes are the same on all three
  start: { e: 70, n: 4, h: 2, d: 8 },            // a new player (the first day's among them)
  old: { e: 100, n: 7, h: 3, d: 23 },            // a save from before the tickets, once (today's among them)
  day: { e: 50, n: 2, h: 1, d: 3 }, back: 3,     // every day by itself; after a pause at most so many days together
  free: 3, tries: 6,                             // the first drafts need no ticket: until three are finished, six begun at most (the others are for mistakes)
  match: { d: 1 }, draft: { e: 10 }, low: { e: 30, d: 3 },   // while there are fewer than `low`: every match one 드래프트, every finished draft some 쉬움
  again: { e: 2 },                               // a draft given up and no 쉬움 and no 드래프트 left
  find: [['n', 1, 0.15], ['h', 1, 0.04]],        // on top of a finished draft, by chance (kind, how many, chance)
  // on top of a pack, by its grade: a pack that was won (승리 팩, a tournament's); `shop` one that was bought (no 보통, no 어려움: coins are no way to them)
  pack: {
    1: [['e', 2, 0.2], ['d', 1, 0.08], ['n', 1, 0.02]], 2: [['e', 2, 0.15], ['d', 1, 0.09], ['n', 1, 0.06]], 3: [['e', 2, 0.1], ['d', 1, 0.09], ['n', 1, 0.09], ['h', 1, 0.02]],
    4: [['d', 1, 0.1], ['n', 1, 0.14], ['h', 1, 0.06]], 5: [['d', 1, 0.08], ['n', 1, 0.14], ['h', 1, 0.08]],
  },
  shop: [['d', 1, 0.03]],
  attend: { 2: { n: 1 }, 4: { d: 2 }, 6: { n: 2 }, 7: { h: 2 } },   // 출석: the places of its row that have some
  mission: { n: 1 }, week: { h: 3 },                                // 오늘의 미션 (each), 이번 주 도전
  cup: { t1: { e: 3 }, t2: { n: 1 }, t3: { n: 2 }, t4: { h: 1 }, t5: { h: 2 }, t6: { h: 3 } },   // the winner of a tournament, each once a day
};

export const KINDS = ['e', 'n', 'h', 'd'];
export const NAME = { e: '쉬움 티켓', n: '보통 티켓', h: '어려움 티켓', d: '드래프트 티켓' };
export const MAX = 99999, SHOWN_MAX = 999;
/** The ticket of a 난이도 (0 쉬움, 1 보통, 2 어려움). */
export const kindOf = (level) => KINDS[level] || 'e';

const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
const whole = (v, lo, hi, d) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
// the rule tests on the first tables (league-data.js LEGACY) play without tickets
const CUPS = Object.keys(T.cup);   // their places are the bits of tk.c
const OFF = (() => { try { return globalThis.__LAB_LEAGUE_LEGACY__ === true; } catch { return false; } })();
export const ON = !OFF;

/** Where 보통 and 어려움 come from, in one line for somebody who has none. */
const ELSE = { n: '미션, 출석, 승리 팩', h: '이번 주 도전, 토너먼트 우승' };
// (without a server that says the date, as in the one-file game, the tickets that go by the day come once and never again: no text promises them there)
let served = true;
export function setServed(on) { served = !!on; }
export const everyDay = () => served;
export const sources = (k) => (served ? `매일 ${T.day[k]}장, ${ELSE[k]}` : '승리 팩, 드래프트');

/** How many of a kind there are. */
export const count = (save, k) => (isObj(save) && isObj(save.tk) ? whole(save.tk[k], 0, MAX, 0) : 0);
/** A number of tickets as a screen writes it: 999+ from 1,000 on. */
export const shown = (n) => (n > SHOWN_MAX ? `${SHOWN_MAX}+` : String(n));
/** "쉬움 티켓 2장 · 보통 티켓 1장" of { e: 2, n: 1 }, '' of nothing. */
export const words = (what) => KINDS.filter((k) => isObj(what) && what[k] > 0).map((k) => `${NAME[k]} ${what[k]}장`).join(' · ');
/** Two hands full together ({ e: 10 } and { n: 1 }), null when both are empty. */
export function sum(a, b) {
  const out = {};
  for (const k of KINDS) { const n = ((a && a[k]) || 0) + ((b && b[k]) || 0); if (n) out[k] = n; }
  return Object.keys(out).length ? out : null;
}

// ---------------------------------------------------------------------------
// The day. The clock of the device can be set, so it alone gives nothing for long: `truth` is what the server of the game said (update.js: the date of its
// answer), going on with the page's own stop watch. day = the number of the last local day that was given, never twice and never back.
// o: 0 = the server has agreed to that day; 1..3 = it was given by the clock of the device alone, and o - 1 more days wait for the server's yes: until then
// nothing more is given. So a clock set forward brings at most the tickets of tomorrow today, and none tomorrow; set back it brings nothing.
// ---------------------------------------------------------------------------

let truth = null;
const watch = () => { try { return performance.now(); } catch { return Date.now(); } };
/** The time the server gave (ms), or null to forget it. */
export function setTruth(ms) { truth = Number.isFinite(ms) && ms > 0 ? { ms, at: watch() } : null; }
/** A Date as the number of its local day. */
export function dayNo(now) {
  const d = now instanceof Date ? now : new Date(now === undefined ? Date.now() : now);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}
/** The server's time as a Date, null as long as it has said none. */
export const trueTime = () => (truth ? new Date(truth.ms + watch() - truth.at) : null);
const trueDay = () => (truth ? dayNo(trueTime()) : null);
const weekNo = (day) => Math.floor((day + 3) / 7);   // Monday to Sunday

/** The tickets of a save that has none yet: `from` = T.start or T.old. */
export function fresh(from, now) { return { e: from.e, n: from.n, h: from.h, d: from.d, day: dayNo(now), o: 1, a: 0, m: 0, w: 0, c: 0, b: 0 }; }

/** A save from before the tickets that has just got its first ones (readTickets, on this page: opened again they are its own). */
const madeOld = new WeakSet();
export const isFirst = (save) => !OFF && isObj(save) && madeOld.has(save.tk) && save.tk.o === 1 && !save.tk.w && KINDS.every((k) => save.tk[k] === T.old[k]);

/** Puts tickets into the save; what was given, or null. */
export function give(save, what) {
  if (OFF || !isObj(save) || !isObj(save.tk) || !what) return null;
  const got = {};
  for (const k of KINDS) if (what[k] > 0) { save.tk[k] = Math.min(MAX, count(save, k) + what[k]); got[k] = what[k]; }
  keep(save);
  return Object.keys(got).length ? got : null;
}

const turn = (tk, day) => { tk.a = 0; tk.m = 0; tk.c = 0; tk.day = day; };
/** The tickets of the day, when there are any to give: { e, n, h, d } or null. Asked when the game opens, when the server answers and before a claim. */
export function daily(save, now) {
  if (OFF || !isObj(save) || !isObj(save.tk)) return null;
  const tk = save.tk, dev = dayNo(now), real = trueDay();
  let days = 0;
  if (real !== null) {
    if (tk.day > real + 1) { tk.day = real + 1; tk.o = 1; }   // the clock was ahead
    if (real > tk.day) { days = Math.min(T.back, real - tk.day); turn(tk, real); tk.o = 0; } else if (tk.o && real === tk.day) { days = tk.o - 1; tk.o = 0; }
  } else if (!tk.o && dev > tk.day) { days = 1; tk.o = Math.min(T.back, dev - tk.day); turn(tk, dev); }
  if (!days) { keep(save); return null; }
  return give(save, Object.fromEntries(KINDS.map((k) => [k, T.day[k] * days])));
}

/**
 * The tickets of a claim that comes once a day (출석 'a', the three 미션 'm') or once a week ('w'): only on the day that was given, whatever the clock says.
 * A won tournament ('t1' ..) counts for that day too, each of them once: a cup is easy again on every new date of the clock.
 */
export function claimed(save, what, kind, now) {
  if (OFF || !what || !isObj(save) || !isObj(save.tk)) return null;
  daily(save, now);
  const tk = save.tk, wk = weekNo(tk.day), cup = CUPS.indexOf(kind);
  if (cup >= 0) { if (tk.c & (1 << cup)) return null; tk.c |= 1 << cup; return give(save, what); }
  if (dayNo(now) !== tk.day || (kind === 'w' ? wk <= tk.w : tk[kind] >= (kind === 'm' ? 3 : 1))) return null;
  if (kind === 'w') tk.w = wk; else tk[kind] += 1;
  return give(save, what);
}

/** What `claimed` would give now, with nothing changed: a screen promises only that. */
export const waiting = (save, what, kind, now) => (isObj(save) && isObj(save.tk) ? claimed({ tk: { ...save.tk } }, what, kind, now) : null);

/** Rolls a table of [kind, how many, chance] once: at most one row comes, { kind: n } or null. */
export function roll(save, table, rng) {
  if (OFF || !isObj(save) || !isObj(save.tk) || !table) return null;
  let x = rng();
  for (const [k, n, p] of table) { x -= p; if (x < 0) return give(save, { [k]: n }); }
  return null;
}

// ---------------------------------------------------------------------------
// Paying, and what brings the next ones
// ---------------------------------------------------------------------------

/** Has the save a ticket for a match of this 난이도? */
export const canPlay = (save, level) => OFF || count(save, kindOf(level)) > 0;
export function pay(save, k) { if (!OFF && isObj(save.tk)) { save.tk[k] = Math.max(0, count(save, k) - 1); keep(save); } }

/** Why the next draft needs no ticket: 'first' (the first ones, or no 베스트 VII: nothing else could be played), 'cup' (the next team of a 드래프트 대회), '' = it needs one. */
export function freeDraft(save) {
  if (OFF) return 'first';
  if (!isObj(save)) return 'first';
  // (without a 베스트 VII and a ticket nothing at all could be played)
  const tried = isObj(save.tk) ? whole(save.tk.b, 0, T.tries, T.tries) : 0, none = !save.bestXI;
  if ((none || whole(isObj(save.stats) ? save.stats.drafts : 0, 0, 1e9, 0) < T.free) && tried < T.tries || none && !count(save, 'd')) return 'first';
  const dc = isObj(save.league) && isObj(save.league.dc) ? save.league.dc : null, n = dc && !dc.out && Array.isArray(dc.my) ? dc.my.length : 0;
  return n > 0 && n < 3 && whole(dc.f, 0, 3, 0) < n ? 'cup' : '';   // (one for each 예선 that was played: giving one up brings no other)
}
/** A draft begins (its first spin): its ticket goes, or it is counted as a free one. `free` = freeDraft before it. */
export function begin(save, free) {
  if (OFF || !isObj(save.tk)) return;
  if (free === 'first') { save.tk.b = Math.min(T.tries, whole(save.tk.b, 0, T.tries, T.tries) + 1); keep(save); } else if (free === 'cup') save.league.dc.f = whole(save.league.dc.f, 0, 3, 0) + 1; else pay(save, 'd');
}
export const canDraft = (save) => !!freeDraft(save) || count(save, 'd') > 0;

/** A match was booked, however it ended. */
export const played = (save) => (count(save, 'd') < T.low.d ? give(save, T.match) : null);
/** A draft was finished (not one of the further ones of a 드래프트 대회). */
export function drafted(save, rng) {
  const low = count(save, 'e') < T.low.e ? give(save, T.draft) : null;
  return sum(low, roll(save, T.find, rng));
}
/** A draft was given up, or the save was opened: with nothing left to begin a match or a draft with, two 쉬움. */
export function again(save) {
  return OFF || !isObj(save) || !isObj(save.tk) || save.current || freeDraft(save) || count(save, 'e') || count(save, 'd') ? null : give(save, T.again);
}

// ---------------------------------------------------------------------------
// The save. An older page drops the key `tk` (logic.js migrate keeps only what it knows) but carries the ids of the read 공지 along: the same numbers stand there
// too, as one more id (logic.js writeNote does the same with the league). "gt1-<e><n><h><d, four letters each>-<day o a m w c b>", base 36.
// ---------------------------------------------------------------------------

const NOTE_RE = /^gt1-([0-9a-z]{4})([0-9a-z]{4})([0-9a-z]{4})([0-9a-z]{4})-([0-9a-z]{4})([0-3])([01])([0-3])([0-9a-z]{3})([0-9a-z]{2})([0-9a-z])$/;
const NOTES_MAX = 60;
export const isNote = (id) => typeof id === 'string' && NOTE_RE.test(id);
const b36 = (n, len) => Math.max(0, n).toString(36).padStart(len, '0').slice(-len);
export function noteOf(save) {
  const t = isObj(save) ? save.tk : null;
  // (a new save as it began has none: there is nothing to lose yet)
  return OFF || !isObj(t) || (t.o === 1 && !t.a && !t.m && !t.w && !t.c && !t.b && KINDS.every((k) => t[k] === T.start[k])) ? '' : `gt1-${KINDS.map((k) => b36(t[k], 4)).join('')}-${b36(t.day, 4)}${t.o}${t.a}${t.m}${b36(t.w, 3)}${b36(t.c, 2)}${b36(t.b, 1)}`;
}
/** Writes the note into the save as it is now. */
function keep(save) {
  const so = save.social;
  if (!isObj(so) || !Array.isArray(so.noticeSeen)) return;
  const id = noteOf(save), i = so.noticeSeen.findIndex(isNote);
  if (i >= 0) so.noticeSeen[i] = id; else if (id) so.noticeSeen = [...so.noticeSeen, id].slice(-NOTES_MAX);
}
function clean(raw) {
  if (!isObj(raw) || !Number.isFinite(Number(raw.day)) || Number(raw.day) <= 0) return null;
  const t = {};
  for (const k of KINDS) t[k] = whole(raw[k], 0, MAX, 0);
  t.day = whole(raw.day, 1, 1600000, 1); t.o = whole(raw.o, 0, T.back, 1); t.a = whole(raw.a, 0, 1, 1); t.m = whole(raw.m, 0, 3, 3); t.w = whole(raw.w, 0, 46655, 0); t.c = whole(raw.c, 0, 63, 0); t.b = whole(raw.b, 0, T.tries, 0);
  return t;
}
/** The tickets of a stored save: its own, else what the note says, else what a save from before them begins with. Never throws. */
export function readTickets(raw, seen, drafts, now) {
  let t = null;
  try { t = clean(raw); } catch { t = null; }
  if (t) return t;
  for (const id of Array.isArray(seen) ? seen : []) {
    const m = typeof id === 'string' ? NOTE_RE.exec(id) : null;
    if (m) { const f = (i) => parseInt(m[i], 36); return clean({ e: f(1), n: f(2), h: f(3), d: f(4), day: f(5), o: f(6), a: f(7), m: f(8), w: f(9), c: f(10), b: f(11) }); }
  }
  t = fresh(drafts > 0 ? T.old : T.start, now);
  if (drafts > 0) madeOld.add(t);
  return t;
}
