// day-data.js - 오늘의 드래프트: what of it is stored and shared. No import, no clock, no DOM: logic.js (the save), profile.js (what others read) and the
// screen (day.js, day-rules.js) all stand on it.
//
// save.day = { v: 1, run, got, n, top, seen, met }
//   run   { d, p: '031', s } the draft under way (p = which of the four cards was taken in each round so far, s = the rules' fingerprint), or null
//   got   [{ d, p: '0312310', s, on, late, k, of }] finished drafts, the newest day first, one a day, DAY_KEEP at most. on = when it was finished (ms);
//         late 1 = a past day played later: it is mine alone and never shared; k / of = my last seen place / teams, 0 = not known
//         m? ['1x2y3z', ...] whose teams I have seen in the table of that day (day-rules.js markOf), of the two newest days alone; c? how many had finished it then, by the store's count. Neither is
//         shared; a page of before drops them, and then only the word about those who came later is missing
//   n     days finished (it only grows)   top  days won in the final table   seen  the last day whose final table was looked at
//   met   1 = the screen has been opened once (the lobby's green dot for newcomers goes)
// A profile carries dn = the last day finished in time (0: none) and dd = ['20814.1-abc123.0312310', ...], the days finished in time, DAY_KEEP at most.

export const DAY_KEEP = 8;
/** So long after midnight a draft of the day before still counts as finished in time. */
export const DAY_GRACE_MS = 10 * 60000;
/** The day in Korea, whatever the device's time zone: 2026-12-27 = 20814. It changes at 0 o'clock there, as 출석 and 미션 do on a Korean device. */
export const kstDay = (ms) => Math.floor((Number(ms) + 9 * 3600000) / 86400000);
export const newDay = () => ({ v: 1, run: null, got: [], n: 0, top: 0, seen: 0, met: 0 });

const STAMP_RE = /^[a-z0-9-]{1,16}$/, SEVEN_RE = /^[0-3]{7}$/, SOME_RE = /^[0-3]{0,6}$/, SHARED_RE = /^(\d{5})\.([a-z0-9-]{1,16})\.([0-3]{7})$/;
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const whole = (x, lo, hi) => (Number.isSafeInteger(x) && x >= lo && x <= hi ? x : 0);
const isDay = (d) => Number.isInteger(d) && d >= 10000 && d <= 99999;
const isStamp = (s) => typeof s === 'string' && STAMP_RE.test(s);

const MARK_RE = /^[a-z0-9]{1,7}$/;
/** So many of those I have seen are kept, at most. */
export const SEEN_MOST = 99;
const marks = (l) => (Array.isArray(l) ? [...new Set(l.slice(0, SEEN_MOST).filter((x) => typeof x === 'string' && MARK_RE.test(x)))] : []);
function gotRow(x) {
  if (!isObj(x) || !isDay(x.d) || !isStamp(x.s) || typeof x.p !== 'string' || !SEVEN_RE.test(x.p)) return null;
  const of = whole(x.of, 1, 999), k = whole(x.k, 1, of), m = marks(x.m), c = whole(x.c, 1, 1e6);
  return { d: x.d, p: x.p, s: x.s, on: whole(x.on, 0, 8.64e15), late: x.late === 1 ? 1 : 0, k, of: k ? of : 0, ...(m.length ? { m } : {}), ...(c ? { c } : {}) };
}

/** save.day as it must be, from whatever was stored: a broken row is left out, the rest stays. Never throws. */
export function normalizeDay(x) {
  const out = newDay();
  try {
    if (!isObj(x)) return out;
    const r = x.run, seen = new Set();
    if (isObj(r) && isDay(r.d) && isStamp(r.s) && typeof r.p === 'string' && SOME_RE.test(r.p)) out.run = { d: r.d, p: r.p, s: r.s };
    out.got = (Array.isArray(x.got) ? x.got.slice(0, 64) : []).map(gotRow).filter((g) => g && !seen.has(g.d) && seen.add(g.d)).sort((a, b) => b.d - a.d).slice(0, DAY_KEEP);
    out.n = Math.max(whole(x.n, 0, 1e6), out.got.length);
    out.top = Math.min(whole(x.top, 0, 1e6), out.n);
    out.seen = isDay(x.seen) ? x.seen : 0;
    out.met = x.met === 1 || out.n > 0 ? 1 : 0;
  } catch { return newDay(); }
  return out;
}

/** What a profile says of my drafts: { dn, dd }, only days finished in time, none that is still to come (a clock that ran ahead). */
export function sharedDay(save, today) {
  const got = normalizeDay(save && save.day).got.filter((g) => !g.late && g.d <= today && g.d > today - DAY_KEEP);
  return { dn: got.length ? got[0].d : 0, dd: got.map((g) => `${g.d}.${g.s}.${g.p}`) };
}

/** A profile's dd as somebody else wrote it: [{ d, s, p }], the newest day first, one a day; what cannot be read or is still to come is left out. */
export function readShared(raw, today) {
  const out = [], seen = new Set();
  for (const x of Array.isArray(raw) ? raw.slice(0, 2 * DAY_KEEP) : []) {
    const m = typeof x === 'string' ? SHARED_RE.exec(x) : null, d = m ? Number(m[1]) : 0;
    if (!m || !isDay(d) || d > today || seen.has(d)) continue;
    seen.add(d); out.push({ d, s: m[2], p: m[3] });
  }
  return out.sort((a, b) => b.d - a.d).slice(0, DAY_KEEP);
}
