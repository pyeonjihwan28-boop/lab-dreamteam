// profile.js - 계정 프로필 in the shared store (the user's "계정 표시 넣어(계정에 들어가는 정보는 계정 이름, 베스트 XI,
// 계정 도감, 계정 거래소 매물 같은거), 즉 친추되게 하고 ... 거래소에도 계정 프로필 뜨게", 2026-12-20).
//
// What others see of an account is one document, `profiles/<account id>`, written by that account's own game:
//   { v: 1, name, title, lv, tr, xi: { f, ids[7], st[7], r } | null, dex: { [cardId]: stars }, code, r, n, t, b, s, fc, dn, dd, vs, vm, vl?, vd }
// fc = the card whose player stands in the account's round picture (logic.faceCard, '' without one); a profile without it shows the
// strongest card of its 베스트 VII, which is what its owner sees too until they choose another (2026-12-23, avatar.js).
// name = the player's own name (logic.cleanName), title = their best 칭호, lv / tr = league and 트로피,
// (b = what they are counted on: always the numbers of 2026-12-22, 200 times today's 트로피 (league-data.js SHARED_BASIS says why);
// a profile written before that day has none and is moved over as its save will be; s = the 레전드 시즌 after which the 트로피 above the line are halved, 0
// when none is due: once it is over, others see what its owner will find), xi = the 베스트 VII (formation, the seven card ids, the stars each slot plays with, the team rating),
// dex = every 도감 card with its stars, code = the friend code (friendCode(account id)), t = when written.
// r (the 베스트 VII rating, 0 without one) and n (the number of 도감 cards) repeat what xi and dex say, as fields the
// store can order by: the 플레이어 순위표 (the user's "플레이어 순위표 보는 버튼 만들기", 2026-12-20) asks for the top
// accounts by tr, r or n and then ranks them by what readProfile makes of each document.
// An account's open 판매 are not copied here: they are read from the market itself (trade.js salesOf).
//
// - Shared data is untrusted: readProfile keeps only what the game itself could have written (known card ids
//   and formations, numbers in range, a cleaned name, a known 칭호) and derives the code from the document id.
// - On claude.ai the page's db rules let everyone read `profiles` and each account write only its own document;
//   on the GitHub Pages copy the Firestore Rules say the same (docs/02-systems/firebase.md).
// - dn, dd = the 오늘의 드래프트 finished in time (day-data.js sharedDay): out of the save, so every write carries them.
// - vs, vm, vl = the 한 판 this account played by hand against the seven of somebody who was not there (away-data.js sharedAway): whom, how it ended, on which 난이도. Out of
//   the save too. The other one asks for them (rivals): nothing is written into anybody else's document.
// - vd = the days this account was here, the newest first, VISITS_MAX at most: what the count of people a day asks for (visitDays). A day is
//   here when the game was opened or touched on it, by the store's clock; a window that was only left open over midnight is not. They
//   are kept in the browser, so that no beat, no reload and no second tab writes them away.
// - One write when something shown changed, at most every minGapMs; reads are cached for ttlMs.
// - Several tabs of one browser are one account: what is written is the newest save of the browser (useNewest), never
//   an old name or old 트로피 of a tab that lies behind; and a tab nobody has seen for PRESENCE_HIDDEN_MS writes nothing.
// No DOM but the page's visibility. Nothing here throws to the caller.

import * as L from './logic.js';
import { leagueInfo, seasonDue, seasonNo, afterSeason } from './league.js';
import { LEAGUES, SHARED_BASIS, sharedTrophies, rebase } from './league-data.js';
import { FORMATIONS, buildDB } from './data.js';
import { PRESENCE_HIDDEN_MS, PRESENCE_FRESH_MS, patientWriter } from './presence.js';
import { kstDay, readShared, sharedDay } from './day-data.js';
import { readAway, sharedAway } from './away-data.js';

export const PROFILE_COLLECTION = 'profiles';
export const PROFILE_VERSION = 1;
export const CODE_LEN = 6;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 letters: no I, O, 0, 1
const ID_RE = /^[A-Za-z0-9_\-.~:@+]{1,128}$/;
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** The highest league whose line the 트로피 reach (1 when none). */
export function leagueByTrophies(tr) {
  let lv = 1;
  for (const l of LEAGUES) { if (Number(tr) >= l.min && l.lv > lv) lv = l.lv; }
  return lv;
}

/** The friend code of an account id: CODE_LEN letters, the same on every device. */
export function friendCode(uid) {
  const s = String(uid ?? '');
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    a = Math.imul(a ^ s.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b + s.charCodeAt(i), 0x85ebca6b) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  let out = '';
  let x = a;
  let y = b;
  for (let i = 0; i < CODE_LEN; i++) {
    out += CODE_ALPHABET[(x ^ y) & 31];
    x = (x >>> 5) | ((y & 31) << 27);
    y >>>= 5;
  }
  return out;
}

/**
 * "편지환(J4Q622)": a name with its account's friend code, at most `max` letters in all. A name is whatever its account
 * says; the code comes from the account id, which nobody chooses.
 */
export function codedName(name, uid, max = 24) {
  const tail = `(${friendCode(uid)})`;
  const n = Array.from(String(name || '') || '플레이어');
  const room = Math.max(2, max - tail.length);
  return `${n.length > room ? `${n.slice(0, room - 1).join('')}…` : n.join('')}${tail}`;
}

/** What a player typed as a code: upper case, only the code's letters, at most CODE_LEN. */
export function cleanCode(text) {
  const t = String(text ?? '').toUpperCase().replace(/O/g, '').replace(/[^A-Z2-9]/g, '');
  return Array.from(t).filter((ch) => CODE_ALPHABET.includes(ch)).slice(0, CODE_LEN).join('');
}

const round1 = (n) => Math.round(Number(n) * 10) / 10;

/** The profile document of this save (uid = the account id of the shared store; today = the day it is there, also when `now` is set back). */
export function buildProfile(save, uid, now = Date.now(), today = kstDay(now)) {
  let xi = null;
  try {
    const v = L.bestXIView(save);
    if (v && Array.isArray(v.slots) && v.slots.length === 7) {
      xi = { f: v.formation, ids: v.slots.slice(0, 7), st: L.slotStars(save, v.slots).slice(0, 7), r: round1(v.stats ? v.stats.rating : 0) || 0 };
    }
  } catch { xi = null; }
  const dex = {};
  try { for (const id of L.ownedIds(save)) dex[id] = L.enhLevel(save, id); } catch { /* an empty 도감 */ }
  let lv = 1;
  let tr = 0;
  try { const g = leagueInfo(save); lv = g.lv; tr = g.trophies; } catch { /* the first league */ }
  let title = '';
  try { title = L.titleOf(save) || ''; } catch { title = ''; }
  let fc = '';
  try { const c = L.faceCard(save); fc = c ? c.id : ''; } catch { fc = ''; }
  return { v: PROFILE_VERSION, name: L.profileName(save), title, lv, tr: sharedTrophies(tr, lv), xi, dex, code: friendCode(uid), r: xi ? xi.r : 0, n: Object.keys(dex).length, t: Math.floor(Number(now) || 0), b: SHARED_BASIS, s: seasonDue(save), fc, ...sharedDay(save, today), ...sharedAway(save, today) };
}

const int = (x, lo, hi, d = lo) => {
  const n = Math.trunc(Number(x));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

/**
 * A profile document as the game shows it, or null when it is not one:
 * { uid, name, title, lv, trophies, xi: { formation, ids, stars, rating } | null, dex: [{ id, stars }] (best
 * first), dexCount, dexTotal, face (a card id or ''), code, t }. `db` = data.buildDB().
 */
export function readProfile(raw, uid, db = buildDB(), now = Date.now()) {
  try {
    if (!isObj(raw) || typeof uid !== 'string' || !ID_RE.test(uid)) return null;
    const byId = db.byId || {};
    let xi = null;
    const x = raw.xi;
    if (isObj(x) && typeof x.f === 'string' && Object.prototype.hasOwnProperty.call(FORMATIONS, x.f) && Array.isArray(x.ids) && x.ids.length === 7
      && x.ids.every((id) => typeof id === 'string' && byId[id])) {
      const st = Array.isArray(x.st) ? x.st : [];
      xi = { formation: x.f, ids: x.ids.slice(), stars: x.ids.map((_, i) => int(st[i], 0, L.ENH_MAX, 0)), rating: Math.min(999, Math.max(0, round1(x.r) || 0)) };
    }
    const dex = [];
    if (isObj(raw.dex)) {
      for (const id of Object.keys(raw.dex).slice(0, 2000)) {
        if (byId[id]) dex.push({ id, stars: int(raw.dex[id], 0, L.ENH_MAX, 0) });
      }
    }
    const power = (d) => byId[d.id].ovr + d.stars * L.enhGain(d.id);
    // counted in today's unit, whatever build wrote it (they all write the numbers of 2026-12-22 or those before)
    const at = rebase(int(raw.tr, 0, 1e15, 0), int(raw.lv, 1, LEAGUES.length, 1), raw.b);
    const due = int(raw.s, 0, 1e6, 0);
    if (due > 0 && due < seasonNo(now)) at.tr = afterSeason(at.tr);
    dex.sort((a, b) => power(b) - power(a) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    // the player of the round picture: a card the account has, else the 대표 선수 as logic.starCard finds it
    const stars = new Map(dex.map((d) => [d.id, d.stars]));
    let face = typeof raw.fc === 'string' && (stars.has(raw.fc) || (xi && xi.ids.includes(raw.fc))) ? raw.fc : '';
    if (!face && xi) {
      let top = -1;
      for (const id of xi.ids) { const o = power({ id, stars: stars.get(id) || 0 }); if (o > top) { top = o; face = id; } }
    }
    return {
      uid,
      name: L.cleanName(raw.name),
      title: L.isTitle(raw.title) ? raw.title : '',
      // never a league above the one the 트로피 reach: a profile written before the league lines went up ten
      // times (2026-12-21) still says its old league until that account opens the game again (the user's
      // "이건 언제 패치되": 698,050 트로피 shown as 레전드 리그)
      lv: Math.min(at.lv, leagueByTrophies(at.tr)),
      trophies: at.tr,
      xi,
      dex,
      dexCount: dex.length,
      dexTotal: Number(db.total) || (Array.isArray(db.cards) ? db.cards.length : 0),
      face: face || (dex.length ? dex[0].id : ''),
      code: friendCode(uid),
      t: int(raw.t, 0, Number.MAX_SAFE_INTEGER, 0),
    };
  } catch {
    return null;
  }
}

// 친구 접속 표시 (the user's "친구 온라인 표시도", 2026-12-20): an open game writes its own profile again every
// SEEN_BEAT_MS while its tab is shown and for PRESENCE_HIDDEN_MS after it was hidden, so the profile's `t` says when
// the account was last there. A profile written within ONLINE_MS counts as 접속 중. Clocks are the clients' own: one
// that is minutes off is misread.
// Faster since 2026-12-21 (the user's "친구 목록도 온라인 인지 오프라인인지 빠르게 업뎃 되게"): a beat every 40 s (two minutes
// before), 접속 중 for 100 s after the last one (five minutes before), and a game that is closed writes itself
// away at once (publish's `away`: the time is set back by ONLINE_MS, so friends read it as gone).
export const SEEN_BEAT_MS = 40000;
export const ONLINE_MS = 100000;
/** An open 친구 screen reads its friends' profiles again this often. */
export const FRIEND_LOOK_MS = 15000;
/** online() keeps its answer this long, and asks for at most ONLINE_MAX accounts. */
export const ONLINE_KEEP_MS = 20000;
export const ONLINE_MAX = 100;

// The days an account was here (vd).
export const VISITS_KEY = 'lab-dreamteam:visits';
export const VISITS_MAX = 14;
/** rivals() asks for at most so many accounts that played against me, and for so many that were here last. */
export const NEWS_MAX = 20;
export const RECENT_MAX = 12;
/** dailyEntries() asks for at most this many accounts, the latest day first. */
export const DAILY_MAX = 100;
const dayList = (x, today) => [...new Set(Array.isArray(x) ? x : [])].filter((d) => Number.isInteger(d) && d >= 10000 && d <= today).sort((a, b) => b - a).slice(0, VISITS_MAX);
/** How many days in a row had `need` accounts or more, up to now: `days` as visitDays gives them, today counts once it is reached. */
export function daysInRow(days, need = 20) {
  const l = Array.isArray(days) ? days.slice() : [];
  if (l.length && l[0].n < need) l.shift();     // today is not over yet
  const end = l.findIndex((x) => x.n < need);
  return end < 0 ? l.length : end;
}

/** { online, text }: '접속 중', or how long ago the account was last there ('' when unknown). */
export function onlineState(profile, now = Date.now()) {
  const t = isObj(profile) ? Number(profile.t) : NaN;
  const n = Number(now);
  if (!Number.isFinite(t) || t <= 0 || !Number.isFinite(n)) return { online: false, text: '' };
  const ago = Math.max(0, n - t);
  if (ago < ONLINE_MS) return { online: true, text: '접속 중' };
  const min = Math.floor(ago / 60000);
  if (min < 60) return { online: false, text: `${min}분 전 접속` };
  const h = Math.floor(min / 60);
  if (h < 24) return { online: false, text: `${h}시간 전 접속` };
  return { online: false, text: `${Math.floor(h / 24)}일 전 접속` };
}

/** What pitchHTML needs for a profile's 베스트 VII: 7 × ({ level, ovr, base } | null). */
export function xiEnh(xi, db = buildDB()) {
  if (!xi) return [];
  return xi.ids.map((id, i) => {
    const c = db.byId[id];
    const level = Number(xi.stars[i]) || 0;
    return c && level ? { level, ovr: c.ovr + level * L.enhGain(id), base: c.ovr } : null;
  });
}

function withTimeout(make, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve().then(make).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * The profiles of the shared store. o = { cloud: () => Promise<{ db, uid, canWrite } | null>, now?, ttlMs?,
 * minGapMs?, timeoutMs?, db? (the game's card db), doc? (the document), storage? (localStorage), opened? (somebody opened this page: not a
 * reload, which the game also does by itself when there is a new version) }.
 *   publish(save, { force })  -> 'ok' | 'same' | 'wait' | 'none' (no shared store) | 'readonly' | 'error' | 'hidden'
 *                                (the tab has been out of sight for long: nothing is written)
 *   useNewest(fn)             fn() -> the save another tab of this browser wrote since, or null (store.otherTabSave)
 *   get(uid, { fresh })       -> { ok: true, profile | null } | { ok: false, reason: 'none' | 'error' }
 *   getMany(uids)             -> Map(uid -> profile | null) of what could be read
 *   findByCode(code)          -> { ok: true, profiles: [...] } | { ok: false, reason }
 *   online()                  -> { ok: true, profiles } | { ok: false, reason }: the accounts that are in the game now, me among them,
 *                                by the store's clock; one read each, kept ONLINE_KEEP_MS
 *   dailyEntries(from, { fresh }) -> { ok: true, rows: [{ uid, name, face, code, got: [{ d, s, p }] }] } | { ok: false, reason: 'none' | 'error' }:
 *                                who finished an 오늘의 드래프트 on day `from` or later, me among them; one read each, kept ttlMs. stale: true = the store
 *                                did not answer, this is the list from before: good to look at, not to note a final place by; nor is cut: true (more than DAILY_MAX people)
 *   dailyCount(d)             -> how many finished today's (d) so far, one read; null where the store does not count or answer
 *   rivals({ fresh })         -> { ok: true, me, today, rows: [{ p: profile, line: away-data.js readAway | null }] } | { ok: false, reason }: who played against my seven
 *                                in the last days, and who was here last, each once, me left out; kept ttlMs. Two queries, a read a document
 *   visitDays(n)              -> { ok: true, days: [{ d, n }] (today first), all } | { ok: false, reason }: the accounts of each of the last n
 *                                days and of all time, n + 1 reads, kept ttlMs. reason 'none' also where the store does not count
 *   myId()                    -> the account id, or null
 *   mine()                    -> the account id of this page, '' before the store has answered
 *   peek(uid)                 -> the cached profile, or undefined when never read
 */
export function createProfiles(o = {}) {
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const ttlMs = Number(o.ttlMs) >= 0 ? Number(o.ttlMs) : 60000;
  const minGapMs = Number(o.minGapMs) >= 0 ? Number(o.minGapMs) : 15000;
  const timeoutMs = Number(o.timeoutMs) > 0 ? Number(o.timeoutMs) : 8000;
  const cards = o.db || buildDB();
  const send = patientWriter({ ms: timeoutMs, now });   // a store that takes no more writes today is not handed one for every beat (presence.js)
  const doc = o.doc !== undefined ? o.doc : globalThis.document;
  const storage = o.storage !== undefined ? o.storage : (() => { try { return globalThis.localStorage || null; } catch { return null; } })();
  const opened = o.opened !== undefined ? !!o.opened : (() => { try { return performance.getEntriesByType('navigation')[0].type !== 'reload'; } catch { return true; } })();
  let actAt = null;           // when somebody last did something here (this device's clock): opened the page, or touched it
  let visits = { u: '', d: [] };   // the days of this account as this page knows them, for a browser without storage
  let asked = '';             // the account whose own profile was read for days this browser does not know
  let newest = null;
  let hiddenAt = null;        // since when the tab has been hidden (ms), null while it is seen
  const look = () => {
    try { hiddenAt = doc && doc.visibilityState === 'hidden' ? hiddenAt ?? now() : null; } catch { hiddenAt = null; }
    if (opened && actAt === null && hiddenAt === null) actAt = now();
  };
  const act = () => { actAt = now(); };
  look();
  try { if (doc) { doc.addEventListener('visibilitychange', look); for (const k of ['pointerdown', 'keydown']) doc.addEventListener(k, act, true); } } catch { /* seen */ }
  const cache = new Map(); // uid -> { p: profile | null, at }
  let lastJson = '';
  let lastAt = -Infinity;
  let lastUid = '';           // the account the last write went to
  let myUid = '';             // the account of the store's handle
  const reading = new Map();  // uid -> the read under way: two parts of the game that ask at once share it

  /** The store's own time where it has one (as presence.js), else this device's. */
  function storeTime(db) {
    let t = NaN;
    try { t = typeof db.now === 'function' ? Number(db.now()) : NaN; } catch { t = NaN; }
    return Number.isFinite(t) ? t : now();
  }

  async function handle() {
    try {
      const c = await o.cloud();
      if (!c || !c.db || typeof c.db.doc !== 'function' || typeof c.uid !== 'string' || !ID_RE.test(c.uid)) return null;
      myUid = c.uid;
      return c;
    } catch {
      return null;
    }
  }

  /** The save to show: another tab's when it is newer than this one's (that tab may be the one in use, or closed by now). */
  function newestOf(save) {
    try {
      const other = newest ? newest() : null;
      return other && (Number(other.rev) || 0) > (Number(save && save.rev) || 0) ? other : save;
    } catch { return save; }
  }

  /** The days this account was here, with the one of the last touch. `ahead` = the store's clock less this device's. Read anew each time: another tab writes them too. */
  function visitsOf(uid, ahead) {
    let had = visits.u === uid ? visits.d : [];
    try { const x = JSON.parse(storage.getItem(VISITS_KEY)); if (isObj(x) && x.u === uid && Array.isArray(x.d)) had = had.concat(x.d); } catch { /* what this page knows */ }
    const today = kstDay(now() + ahead);
    const d = dayList(actAt === null ? had : had.concat(kstDay(actAt + ahead)), today);
    visits = { u: uid, d };
    try { const json = JSON.stringify(visits); if (storage.getItem(VISITS_KEY) !== json) storage.setItem(VISITS_KEY, json); } catch { /* this page keeps them */ }
    return d.slice();
  }

  async function publish(save, { force = false, away = false } = {}) {
    look();
    if (hiddenAt !== null && now() - hiddenAt >= PRESENCE_HIDDEN_MS) return 'hidden';
    const c = await handle();
    if (!c) return 'none';
    if (c.canWrite === false) return 'readonly';
    const t = now();
    let body;
    // stamped with the store's clock: online() looks for these times, and a device whose clock is wrong is here like the others.
    // away: the game is being closed, so the time written is one that no longer counts as 접속 중
    const at = storeTime(c.db);
    // once a page: the days that stand in my own profile (one read). A browser whose storage is closed, full or was cleared would write them away
    // (the last word of a page that is being closed does not wait for it where the browser knows days of its own)
    if (asked !== c.uid && !(away && visitsOf(c.uid, at - t).length > 1)) {
      try { const d = await withTimeout(() => c.db.doc(`${PROFILE_COLLECTION}/${c.uid}`).get(), timeoutMs), raw = d && d.exists !== false && typeof d.data === 'function' ? d.data() : null; asked = c.uid; if (raw) visits = { u: c.uid, d: (visits.u === c.uid ? visits.d : []).concat(Array.isArray(raw.vd) ? raw.vd.slice(0, VISITS_MAX) : []) }; } catch { /* the next write asks again */ }
    }
    try { body = buildProfile(newestOf(save), c.uid, away ? Math.max(1, at - ONLINE_MS) : at, kstDay(at)); body.vd = visitsOf(c.uid, at - t); } catch { return 'error'; }
    const json = JSON.stringify({ ...body, t: 0 });
    if (!force && c.uid === lastUid && json === lastJson) return 'same';
    if (!force && t - lastAt < minGapMs) return 'wait';
    try {
      if (await send(c.db, () => c.db.doc(`${PROFILE_COLLECTION}/${c.uid}`).set(body)) !== 'ok') throw new Error('timeout');
    } catch {
      lastAt = t; // a refusal is not asked again at once
      return 'error';
    }
    lastJson = json;
    lastUid = c.uid;
    lastAt = t;
    cache.set(c.uid, { p: readProfile(body, c.uid, cards), at: t });
    return 'ok';
  }

  async function get(uid, { fresh = false } = {}) {
    if (typeof uid !== 'string' || !ID_RE.test(uid)) return { ok: false, reason: 'error' };
    const hit = cache.get(uid);
    const t = now();
    if (hit && !fresh && t - hit.at < ttlMs) return { ok: true, profile: hit.p };
    const c = await handle();
    if (!c) return { ok: false, reason: 'none' };
    if (!fresh && reading.has(uid)) return reading.get(uid);
    const job = read(c, uid, hit);
    reading.set(uid, job);
    try { return await job; } finally { if (reading.get(uid) === job) reading.delete(uid); }
  }
  async function read(c, uid, hit) {
    try {
      const snap = await withTimeout(() => c.db.doc(`${PROFILE_COLLECTION}/${uid}`).get(), timeoutMs);
      const p = snap && snap.exists ? readProfile(snap.data(), uid, cards) : null;
      cache.set(uid, { p, at: now() });
      return { ok: true, profile: p };
    } catch {
      return hit ? { ok: true, profile: hit.p, stale: true } : { ok: false, reason: 'error' };
    }
  }

  async function getMany(uids, { fresh = false } = {}) {
    const out = new Map();
    const ids = Array.from(new Set((Array.isArray(uids) ? uids : []).filter((u) => typeof u === 'string' && ID_RE.test(u)))).slice(0, 60);
    await Promise.all(ids.map(async (u) => {
      const r = await get(u, { fresh });
      if (r.ok) out.set(u, r.profile);
    }));
    return out;
  }

  async function findByCode(code) {
    const want = cleanCode(code);
    if (want.length !== CODE_LEN) return { ok: false, reason: 'code' };
    const c = await handle();
    if (!c) return { ok: false, reason: 'none' };
    try {
      const snap = await withTimeout(() => c.db.collection(PROFILE_COLLECTION).where('code', '==', want).limit(10).get(), timeoutMs);
      const profiles = [];
      for (const d of snap && Array.isArray(snap.docs) ? snap.docs : []) {
        const id = String(d.id);
        if (friendCode(id) !== want) continue; // a document that claims another account's code
        const p = readProfile(d.data(), id, cards);
        if (p) { profiles.push(p); cache.set(id, { p, at: now() }); }
      }
      return { ok: true, profiles };
    } catch {
      return { ok: false, reason: 'error' };
    }
  }

  // Accounts that the game's own tests left in the players' store (the user's "이거 삭제" on four rows of one name, 2026-12-23): the
  // name and all seven cards of the 베스트 VII as in tests/saves. A player who only shares the name stays.
  const LEFT = ['김연구|KL04-1 KH01-1 KH01-1 KH03-3 KH01-3 KHB-3 KH01-2', '전설감독|KH01-0 KL04-1 SY02-0 SY02-1 SY03-1 SYB-1 KH01-2'];
  const leftByTests = (q) => !!q.xi && LEFT.includes(`${q.name}|${q.xi.ids.join(' ')}`);

  // One player under two account ids (the user's "똑같은 계정이 2개인 문제", 2026-12-25; cloud-firebase.js says how that came about and no longer lets
  // it happen): the row not written for longer is left out. Both must have the same name of the player's own, at least DOUBLE_DEX cards of which nine in
  // ten stand in the newer 도감 too and none with more stars, and five of the seven cards of the 베스트 VII. Nothing is deleted, and nobody's own row is left out.
  const DOUBLE_DEX = 10;
  function olderDouble(a, b) {
    if (a.name !== b.name || a.name === L.cleanName('') || a.dexCount < DOUBLE_DEX || a.dexCount > b.dexCount || a.trophies > b.trophies * 1.25 || !a.xi || !b.xi) return false;
    const has = new Map(b.dex.map((d) => [d.id, d.stars]));
    if (a.dex.some((d) => has.has(d.id) && has.get(d.id) < d.stars) || a.dex.filter((d) => has.has(d.id)).length < a.dexCount * 0.9) return false;
    const seven = b.xi.ids.slice();
    return a.xi.ids.filter((id) => { const i = seven.indexOf(id); if (i >= 0) seven.splice(i, 1); return i >= 0; }).length >= 5;
  }
  const once = (list, me) => list.filter((a) => a.uid === me || !list.some((b) => b !== a && (b.uid === me || b.t > a.t || (b.t === a.t && b.uid < a.uid)) && olderDouble(a, b)));

  /** The top accounts by 'tr' (트로피), 'r' (베스트 VII 평점) or 'n' (도감): { ok: true, profiles (ranked) } | { ok: false, reason }. */
  const tops = new Map(); // field -> { list, at }
  const RANK = { tr: (p) => p.trophies, r: (p) => (p.xi ? p.xi.rating : 0), n: (p) => p.dexCount };
  async function top(field, { limit = 50, fresh = false } = {}) {
    if (!Object.prototype.hasOwnProperty.call(RANK, field)) return { ok: false, reason: 'error' };
    const hit = tops.get(field);
    if (hit && !fresh && now() - hit.at < ttlMs) return { ok: true, profiles: hit.list };
    const c = await handle();
    if (!c) return { ok: false, reason: 'none' };
    try {
      const n = Math.max(1, Math.min(100, Math.floor(Number(limit)) || 50));
      // A profile written before the 순위표 came has no `r` / `n` to order by, and a store's ordered query leaves
      // such a document out (the user's "베스트 11엔 없음", 2026-12-20: an account on the 트로피 tab only). So the
      // 평점 and 도감 tabs also read the 트로피 order, which every profile has, and rank what both returned by the
      // value the profile itself shows (its 베스트 VII's rating, its 도감).
      const ask = (f) => withTimeout(() => c.db.collection(PROFILE_COLLECTION).orderBy(f, 'desc').limit(n).get(), timeoutMs);
      const snaps = await Promise.all(field === 'tr' ? [ask('tr')] : [ask(field), ask('tr').catch(() => null)]);
      const seen = new Set();
      let list = [];
      for (const snap of snaps) {
        for (const d of snap && Array.isArray(snap.docs) ? snap.docs : []) {
          const id = String(d.id);
          if (seen.has(id)) continue;
          seen.add(id);
          const p = readProfile(d.data(), id, cards);
          if (p && !leftByTests(p)) { list.push(p); cache.set(p.uid, { p, at: now() }); }
        }
      }
      list = once(list, c.uid);
      const val = RANK[field];
      list.sort((a, b) => val(b) - val(a) || b.trophies - a.trophies || (a.uid < b.uid ? -1 : 1));
      list = list.slice(0, n);
      tops.set(field, { list, at: now() });
      return { ok: true, profiles: list };
    } catch {
      return hit ? { ok: true, profiles: hit.list, stale: true } : { ok: false, reason: 'error' };
    }
  }

  // Who is in the game now: one query that reads as many profiles as there are people, where the two rankings cost up to 300 and
  // still left out who stands in neither. The window is the visitor count's.
  let here = null;            // { list, at }: the last answer
  let asking = null;          // the query under way: whoever asks meanwhile shares it
  async function online() {
    if (here && Math.abs(now() - here.at) < ONLINE_KEEP_MS) return { ok: true, profiles: here.list.slice() };
    if (!asking) asking = askOnline().finally(() => { asking = null; });
    const r = await asking;
    return r.ok ? { ok: true, profiles: r.profiles.slice() } : r;
  }
  async function askOnline() {
    const c = await handle();
    if (!c) return { ok: false, reason: 'none' };
    try {
      const t = storeTime(c.db);
      const snap = await withTimeout(() => c.db.collection(PROFILE_COLLECTION).where('t', '>', t - PRESENCE_FRESH_MS).where('t', '<=', t + PRESENCE_FRESH_MS).limit(ONLINE_MAX).get(), timeoutMs);
      let list = [];
      for (const d of snap && Array.isArray(snap.docs) ? snap.docs : []) {
        const p = readProfile(d.data(), String(d.id), cards);
        if (p && !leftByTests(p)) { list.push(p); cache.set(p.uid, { p, at: now() }); }
      }
      list = once(list, c.uid);
      here = { list, at: now() };
      return { ok: true, profiles: list };
    } catch {
      return { ok: false, reason: 'error' };
    }
  }

  // 오늘의 드래프트: who finished one since a day. The profiles say it themselves; a reader makes the cards anew and checks them (day.js peopleOf).
  let daily = null;           // { from, at, rows }: the last answer, good for a later `from` too
  let dailyAsk = null;        // { from, p }: the query under way
  async function dailyEntries(from, { fresh = false } = {}) {
    if (!Number.isInteger(from)) return { ok: false, reason: 'error' };
    const own = (r) => (r.ok ? { ...r, rows: r.rows.slice() } : r);
    if (!fresh && daily && daily.from <= from && Math.abs(now() - daily.at) < ttlMs) return own({ ok: true, rows: daily.rows, ...(daily.cut ? { cut: true } : {}) });
    if (!fresh && dailyAsk && dailyAsk.from <= from) return own(await dailyAsk.p);
    const mine = { from, p: askDaily(from) };
    dailyAsk = mine;
    try { return own(await mine.p); } finally { if (dailyAsk === mine) dailyAsk = null; }
  }
  async function askDaily(from) {
    const c = await handle();
    if (!c) return { ok: false, reason: 'none' };
    try {
      const at = now(), today = kstDay(storeTime(c.db));
      const snap = await withTimeout(() => c.db.collection(PROFILE_COLLECTION).where('dn', '>=', from).where('dn', '<=', today).orderBy('dn', 'desc').limit(DAILY_MAX).get(), timeoutMs);
      const got = new Map();
      let list = [];
      for (const d of snap && Array.isArray(snap.docs) ? snap.docs : []) {
        const raw = d.data(), p = readProfile(raw, String(d.id), cards);
        if (!p || leftByTests(p)) continue;
        cache.set(p.uid, { p, at: now() });
        const days = readShared(raw.dd, today);
        if (days.length) { list.push(p); got.set(p.uid, days); }
      }
      list = once(list, c.uid);
      const rows = list.map((p) => ({ uid: p.uid, name: p.name, face: p.face, code: p.code, got: got.get(p.uid) }));
      const cut = !!snap && Array.isArray(snap.docs) && snap.docs.length >= DAILY_MAX;     // more came than are asked for: the oldest day is not whole
      if (!daily || at >= daily.at) daily = { from, at, rows, cut };
      return { ok: true, rows, ...(cut ? { cut } : {}) };
    } catch {
      // a slow store must not send everybody away: the last list stands, and says that it is old
      return daily && daily.from <= from ? { ok: true, rows: daily.rows, stale: true } : { ok: false, reason: 'error' };
    }
  }

  // 한 판: the ones who played against my seven say so in their own profile (vs, vm); the ones who were here last are there to be played against.
  let foes = null;            // { at, me, today, rows }: the last answer
  let foesAsk = null;         // the queries under way
  async function rivals({ fresh = false } = {}) {
    const own = (r) => (r.ok ? { ...r, rows: r.rows.slice() } : r);
    if (!fresh && foes && Math.abs(now() - foes.at) < ttlMs) return own({ ok: true, me: foes.me, today: foes.today, rows: foes.rows });
    if (!foesAsk) foesAsk = askRivals().finally(() => { foesAsk = null; });
    return own(await foesAsk);
  }
  async function askRivals() {
    const c = await handle();
    if (!c) return { ok: false, reason: 'none' };
    try {
      const t = storeTime(c.db), today = kstDay(t);
      const ask = async (q) => { try { const s = await withTimeout(() => q().get(), timeoutMs); return s && Array.isArray(s.docs) ? s.docs : []; } catch { return null; } };
      // (a time still to come would stand first for ever: it is not asked for)
      const [news, last] = await Promise.all([ask(() => profilesOf(c).where('vs', 'array-contains', c.uid).limit(NEWS_MAX)), ask(() => profilesOf(c).where('t', '<=', t).orderBy('t', 'desc').limit(RECENT_MAX))]);
      if (!news && !last) return { ok: false, reason: 'error' };
      const lines = new Map();
      let list = [];
      for (const d of [...(news || []), ...(last || [])]) {
        const uid = String(d.id);
        if (uid === c.uid || lines.has(uid)) continue;
        const raw = d.data(), p = readProfile(raw, uid, cards);
        if (!p || leftByTests(p)) continue;
        cache.set(uid, { p, at: now() });
        lines.set(uid, readAway(raw.vm, c.uid, today, cards.byId || {}, raw.vl));
        list.push(p);
      }
      list = once(list, c.uid);
      foes = { at: now(), me: c.uid, today, rows: list.map((p) => ({ p, line: lines.get(p.uid) })) };
      return { ok: true, me: foes.me, today, rows: foes.rows };
    } catch {
      return { ok: false, reason: 'error' };
    }
  }

  const profilesOf = (c) => c.db.collection(PROFILE_COLLECTION);
  /** One aggregate read: how many documents a query finds. Throws without an answer. */
  async function countOf(q) {
    const n = Number(await withTimeout(() => q.count(), timeoutMs));
    if (!Number.isFinite(n) || n < 0) throw new Error('no count');
    return Math.floor(n);
  }
  async function dailyCount(d) {
    const c = Number.isInteger(d) ? await handle() : null;
    try { return c && typeof profilesOf(c).count === 'function' ? await countOf(profilesOf(c).where('dn', '==', d)) : null; } catch { return null; }
  }
  let came = null;            // { n, at, days, all }: the last answer of visitDays
  async function visitDays(n = VISITS_MAX) {
    const len = Math.max(1, Math.min(VISITS_MAX, Math.floor(Number(n)) || VISITS_MAX));
    if (came && came.n === len && Math.abs(now() - came.at) < ttlMs) return { ok: true, days: came.days.map((x) => ({ ...x })), all: came.all };
    const c = await handle();
    try {
      if (!c || typeof profilesOf(c).count !== 'function') return { ok: false, reason: 'none' };
      const today = kstDay(storeTime(c.db)), ds = Array.from({ length: len }, (_, i) => today - i);
      const [all, ...ns] = await Promise.all([countOf(profilesOf(c)), ...ds.map((d) => countOf(profilesOf(c).where('vd', 'array-contains', d)))]);
      came = { n: len, at: now(), days: ds.map((d, i) => ({ d, n: ns[i] })), all };
      return { ok: true, days: came.days.map((x) => ({ ...x })), all };
    } catch {
      return { ok: false, reason: 'error' };
    }
  }

  async function myId() {
    const c = await handle();
    return c ? c.uid : null;
  }

  return {
    mine: () => myUid,
    publish, get, getMany, findByCode, top, online, dailyEntries, dailyCount, rivals, visitDays, myId, peek: (uid) => (cache.has(uid) ? cache.get(uid).p : undefined),
    useNewest(fn) { newest = typeof fn === 'function' ? fn : null; },
  };
}
