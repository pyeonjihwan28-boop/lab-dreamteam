// presence.js - 실시간 접속자 수 (the user's request of 2026-12-20: "여기에 실시간 접속자 수도", the header).
// Only where the page has the shared cloud (claude.ai, or Firebase on github.io): every open game writes a small
// heartbeat document `presence/<device id>` = { t: time in ms } every PRESENCE_BEAT_MS and counts the documents of
// the last PRESENCE_FRESH_MS. Elsewhere (the one-file build) there is no cloud and the count stays hidden.
// - The document id is a random id kept in this browser's localStorage, not the viewer's account id: the
//   count says how many browsers are open, and a heartbeat does not say whose it is.
// - A viewer who may not write (canWrite false) is still counted by itself: others + 1.
// - A hidden tab keeps its heartbeat for PRESENCE_HIDDEN_MS (the user's "더 감지잘하게", 2026-12-21: a player who
//   looks at another window for a moment is still there), then it goes and comes back the moment the tab is shown;
//   leaving the page removes the heartbeat (best effort). A tab nobody sees does not count, and past that time it
//   asks and writes nothing at all: tabs left open all day would use up the free plan of the shared store.
// - The number is asked for only where it is seen (o.seen: the lobby and the cup's room; the heartbeat goes on everywhere):
//   with each heartbeat, between them every PRESENCE_LOOK_MS where the store counts by itself, and at once when the player
//   comes back to such a screen, the tab is shown, the window gets the keyboard or the network comes back.
// - The number is never older than PRESENCE_FRESH_MS (2026-12-26): once the store has not answered for that long, be it the
//   count or this browser's own heartbeat, it is hidden. When the free day is used up, Google's library does not report an
//   error but tries again for ever; the number then used to stay what it had been, for hours. So nothing waits longer than
//   PRESENCE_WAIT_MS, and while a heartbeat does not get through, no count is believed: everybody else's are running out too.
// - Old heartbeats (an hour and more) are removed a few at a time by whoever may write; so are ones dated an hour and
//   more ahead, and no time ahead of PRESENCE_FRESH_MS is counted (anybody can write a heartbeat).
// Clocks: with a store that has its own time (db.now()) all devices use it; else freshness compares client clocks,
// and a browser whose clock is minutes off is miscounted.
// Never throws; every db call is wrapped (the cloud may be missing, slow or refuse).

import { CLOUD_EVENT } from './cloud-firebase.js';

export const PRESENCE_COLLECTION = 'presence';
// Faster and tighter since 2026-12-20 (the user's "실시간 인원수 정확하게 뜨게"): a heartbeat every 30 s (60 before), counted
// for 75 s (150 before); a tab that is hidden or closed takes its heartbeat away at once; and where the store knows
// its own time (db.now(): the Firebase store's clock) every device stamps and compares with that clock, so a
// device whose clock is wrong is counted like the others.
export const PRESENCE_BEAT_MS = 30000;
export const PRESENCE_FRESH_MS = 75000;
export const PRESENCE_STALE_MS = 3600000;
/** Between heartbeats the count alone is asked again this often, where the store counts by itself (one read; the owner's "더 감지잘하게", 2026-12-21; 15 s for some hours on 2026-12-26). */
export const PRESENCE_LOOK_MS = 10000;
/** No answer of the store is waited for longer than this. */
export const PRESENCE_WAIT_MS = 10000;
/** A heartbeat that meets a running count comes again this much later: left out, the next would be a minute after the last. */
export const PRESENCE_AGAIN_MS = 2000;
/** A hidden tab stays counted this long (a look at another window is not leaving); then its heartbeat goes. */
export const PRESENCE_HIDDEN_MS = 180000;
const ID_KEY = 'lab-dreamteam.presence';
const ID_RE = /^p[a-z0-9]{12,40}$/;
const LATE = Symbol('late');
const BACK = ['focus', 'online', CLOUD_EVENT];

function randomId() {
  let s = '';
  try {
    const a = new Uint32Array(4);
    crypto.getRandomValues(a);
    s = Array.from(a, (n) => n.toString(36)).join('');
  } catch {
    s = `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  }
  return `p${s}`.slice(0, 30).padEnd(13, '0');
}

/** This browser's heartbeat id: kept in `storage` (localStorage), made new when missing or malformed. */
export function presenceId(storage) {
  try {
    const cur = storage ? storage.getItem(ID_KEY) : null;
    if (typeof cur === 'string' && ID_RE.test(cur)) return cur;
  } catch { /* no storage: an id for this page only */ }
  const id = randomId();
  try { if (storage) storage.setItem(ID_KEY, id); } catch { /* ignore */ }
  return id;
}

/** How many heartbeats in `docs` ([{ id, t }]) are fresh at `now`, this browser (`selfId`) always counted once. */
export function countOnline(docs, now, selfId) {
  let n = 1;
  const seen = new Set([selfId]);
  for (const d of Array.isArray(docs) ? docs : []) {
    if (!d || typeof d.id !== 'string' || seen.has(d.id)) continue;
    const t = Number(d.t);
    if (!Number.isFinite(t) || t <= now - PRESENCE_FRESH_MS || t > now + PRESENCE_FRESH_MS) continue;
    seen.add(d.id);
    n += 1;
  }
  return n;
}

/** `p`, or LATE when it has not settled within `ms`. */
function within(p, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(LATE), ms);
    Promise.resolve(p).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/**
 * Writes of one document that is written again and again, for a store that may stop answering. A write without an answer waits in
 * Google's library and goes out once the store takes writes again; one more for every beat of an evening would use up a good
 * part of the next day at once. So while one is unanswered no other is sent (a new try after 75 s, then after twice as long each time,
 * ten minutes at most, for a store that has lost the first one).
 * send(db, make) -> 'ok' | 'late' (no answer within ms, or an older one still open); rejects when the store refuses.
 * onLate() is called when the answer to a late one does come.
 */
export function patientWriter({ ms, now = () => Date.now(), onLate = null }) {
  let open = null;            // { db, at }: the oldest write without an answer
  let gap = 0;
  return async function send(db, make) {
    const mine = { db, at: now() };
    const age = open && open.db === db ? mine.at - open.at : null;
    if (age !== null && age >= ms && age < gap) return 'late';
    if (age === null || age >= gap) { gap = age === null ? PRESENCE_FRESH_MS : Math.min(600000, gap * 2); open = mine; }   // else one has only just been sent
    let late = false;
    const done = () => { if (open === mine) open = null; };
    const p = Promise.resolve().then(make).then(() => { done(); if (late && onLate) onLate(); }, (e) => { done(); if (!late) throw e; });
    const r = await within(p, ms);
    late = r === LATE;
    return late ? 'late' : 'ok';
  };
}

/**
 * Starts the heartbeat and the count. o = { cloud: () => Promise<{ db, canWrite } | null>, onCount(n | null),
 * storage?, now?: () => ms, doc?: document, win?: window, beatMs?, lookMs?, seen?: () => boolean }. onCount(null) = no cloud, or no
 * answer from it for PRESENCE_FRESH_MS (hide the count). seen() = is the number on the screen the player is on (without it: always).
 * Returns { beat(): Promise (one round now), look(): Promise (the count alone), back() (the player has come to a screen that shows
 * the number), stop() }.
 */
export function startPresence(o = {}) {
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const doc = o.doc || null;
  const win = o.win || null;
  const beatMs = Math.max(5000, Number(o.beatMs) || PRESENCE_BEAT_MS);
  const lookMs = Math.max(1000, Number(o.lookMs) || PRESENCE_LOOK_MS);
  const id = presenceId(o.storage || null);
  let stopped = false;
  let busy = '';              // 'beat' or 'look' while one runs
  let busyAt = 0;
  let rounds = 0;
  let sweeps = 0;
  let timer = null;
  let lookTimer = null;
  let againTimer = null;      // a beat or a look that met another one
  let ageTimer = null;        // hides the number when its answers have grown old
  let lastDb = null;
  let countDb = null;         // the store, while it counts by itself (look())
  let hiddenAt = null;        // when the tab was first seen hidden (ms, this device's clock)
  let lastRoundAt = -Infinity;
  let lastBeatAt = -Infinity; // the time in this browser's last heartbeat (ms, the store's clock)
  let mayWrite = true;
  let shown = null;           // the number told last
  let countedAt = -Infinity;  // when the last count that was answered was asked for, and
  let beatenAt = -Infinity;   // when the last heartbeat that was answered was sent (ms, this device's clock)
  const tell = (n) => { shown = n; try { if (typeof o.onCount === 'function') o.onCount(n); } catch { /* ignore */ } };
  const hidden = () => !!doc && doc.visibilityState === 'hidden';
  const seen = () => { if (hidden()) return false; try { return typeof o.seen !== 'function' || !!o.seen(); } catch { return true; } };
  /** Hidden for longer than the grace: this browser is no longer counted. */
  const away = () => {
    if (!hidden()) { hiddenAt = null; return false; }
    if (hiddenAt === null) hiddenAt = now();
    return now() - hiddenAt >= PRESENCE_HIDDEN_MS;
  };
  const storeTime = (db) => {
    let t = NaN;
    try { t = typeof db.now === 'function' ? Number(db.now()) : NaN; } catch { t = NaN; }
    return Number.isFinite(t) ? t : now();
  };

  /** The number is true until then: PRESENCE_FRESH_MS after the last answers, of the count and of the own heartbeat. */
  const goodUntil = () => Math.min(countedAt, mayWrite ? beatenAt : Infinity) + PRESENCE_FRESH_MS;
  function age() {
    if (ageTimer !== null) clearTimeout(ageTimer);
    ageTimer = null;
    if (stopped || shown === null) return;
    const left = goodUntil() - now();
    if (left <= 0) { tell(null); return; }
    ageTimer = setTimeout(age, Math.max(50, left));
    if (ageTimer && typeof ageTimer.unref === 'function') ageTimer.unref();   // node (tests): never holds the process
  }
  /** An answer of the count, asked for at `at`: told unless the own heartbeat has not got through for too long. */
  function answer(n, at) { countedAt = at; if (goodUntil() > now()) tell(n); age(); }
  function again(fn, ms) {
    if (stopped || againTimer !== null) return;
    againTimer = setTimeout(() => { againTimer = null; fn(); }, ms);
  }

  const send = patientWriter({ ms: PRESENCE_WAIT_MS, now, onLate: () => { if (!stopped) beat(); } });   // the store is back: here at once
  /**
   * Writes the heartbeat. false = the store takes none now (no answer, or its free day is used up): what it counts is not who is here.
   * A refusal by its rules is an answer: this browser alone may not, and counts itself.
   */
  async function write(db, t) {
    const at = now();
    let r = 'ok';
    try { r = await send(db, () => db.doc(`${PRESENCE_COLLECTION}/${id}`).set({ t })); if (r === 'ok') lastBeatAt = t; } catch (e) { if (!e || e.code !== 'invalid_argument') r = 'late'; }
    if (r === 'ok') beatenAt = at;
    return r === 'ok';
  }

  /** The heartbeats that count at time t (as countOnline: neither too old nor from a time that is not here yet). */
  const fresh = (db, t) => db.collection(PRESENCE_COLLECTION).where('t', '>', t - PRESENCE_FRESH_MS).where('t', '<=', t + PRESENCE_FRESH_MS);

  async function readDocs(db, t) {
    const rows = (snap) => (snap && Array.isArray(snap.docs) ? snap.docs : []).map((d) => {
      try { return { id: String(d.id), t: Number((d.data() || {}).t) }; } catch { return null; }
    }).filter(Boolean);
    try {
      return rows(await fresh(db, t).limit(500).get());
    } catch {
      // a store without that query: read the collection and let countOnline pick the fresh ones
      return rows(await db.collection(PRESENCE_COLLECTION).limit(500).get());
    }
  }

  /** Does the store count by itself (a query with count(): the Firebase store of the GitHub Pages copy)? */
  function counts(db) {
    try { return typeof fresh(db, 0).count === 'function'; } catch { return false; }
  }
  /**
   * Who is here at time t, me among them, or null without an answer: one aggregate read where the store counts itself (reading every
   * heartbeat would cost a read per player per player), else the heartbeats. Where it counts but does not answer the
   * heartbeats are not read in its place: Google's library then hands out what it remembers, which is this browser alone.
   */
  async function ask(db, t) {
    try {
      if (countDb === db) {
        const n = Number(await within(fresh(db, t).count(), PRESENCE_WAIT_MS));
        // this browser is in it while its last heartbeat is fresh, else it counts itself
        return Number.isFinite(n) && n >= 0 ? Math.floor(n) + (lastBeatAt > t - PRESENCE_FRESH_MS ? 0 : 1) : null;
      }
      const docs = await within(readDocs(db, t), PRESENCE_WAIT_MS);
      return docs === LATE ? null : countOnline(docs, t, id);
    } catch { return null; }
  }

  /** A few heartbeats that say nothing any more: the old ones, and by turns the ones dated far ahead (one query a sweep). */
  async function sweep(db, t) {
    try {
      const ahead = sweeps++ % 2 === 1;
      const snap = await db.collection(PRESENCE_COLLECTION).where('t', ahead ? '>' : '<', ahead ? t + PRESENCE_STALE_MS : t - PRESENCE_STALE_MS).limit(5).get();
      for (const d of snap && Array.isArray(snap.docs) ? snap.docs : []) {
        if (String(d.id) === id) continue;
        try { await db.doc(`${PRESENCE_COLLECTION}/${d.id}`).delete(); } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
  }

  async function beat() {
    if (stopped) return;
    if (busy) { if (busy === 'look' || now() - busyAt >= 5000) again(beat, PRESENCE_AGAIN_MS); return; }   // a beat that has just begun is this one
    if (away()) { if (lastBeatAt > -Infinity) leave(); return; }   // out of sight for too long: not counted, nothing asked
    busy = 'beat';
    busyAt = now();
    try {
      let h = null;
      try { h = await within(o.cloud(), 2 * PRESENCE_WAIT_MS); } catch { h = null; }
      if (stopped || h === LATE) return;
      if (!h || !h.db || typeof h.db.doc !== 'function' || typeof h.db.collection !== 'function') { lastDb = null; countDb = null; tell(null); return; }
      mayWrite = h.canWrite !== false;
      lastDb = mayWrite ? h.db : null;
      countDb = counts(h.db) ? h.db : null;
      lastRoundAt = now();
      // the store's clock where it has one, so that every device stamps and compares alike
      const t = storeTime(h.db);
      if (mayWrite && !(await write(h.db, t))) return;
      if (stopped || !seen()) return;       // nobody sees the number: it is asked for as the screen comes back (onVisible, back)
      const at = now();
      const n = await ask(h.db, storeTime(h.db));
      if (stopped) return;
      if (n !== null) answer(n, at);
      rounds += 1;
      if (mayWrite && rounds % 10 === 1) await within(sweep(h.db, t), PRESENCE_WAIT_MS);
    } finally {
      busy = '';
    }
  }

  /** The count alone, between heartbeats: only where the store counts by itself and somebody is looking. */
  async function look() {
    if (stopped || busy || !countDb || !seen()) return;
    if (now() - countedAt < Math.min(5000, lookMs / 2)) return;
    if (mayWrite && now() - beatenAt >= beatMs + PRESENCE_WAIT_MS + PRESENCE_AGAIN_MS) return;   // the own heartbeat does not get through
    busy = 'look';
    busyAt = now();
    try {
      const n = await ask(countDb, storeTime(countDb));
      if (!stopped && n !== null) answer(n, busyAt);
    } finally {
      busy = '';
    }
  }

  /** The player has come to a screen that shows the number: asked for at once, unless it has just been answered. */
  function back() {
    if (stopped || !seen() || now() - countedAt < 5000) return;
    if (busy) again(back, PRESENCE_AGAIN_MS / 2);
    else if (countDb) look();
    else beat();
  }

  function leave() {
    const db = lastDb;
    lastBeatAt = -Infinity;
    beatenAt = -Infinity;
    if (!db) return;
    try {
      const p = db.doc(`${PRESENCE_COLLECTION}/${id}`).delete();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* ignore */ }
  }
  // a tab that is hidden keeps its heartbeat for the grace (away()); shown again it writes and counts at once
  const onVisible = () => { if (hidden()) { if (hiddenAt === null) hiddenAt = now(); } else { hiddenAt = null; beat(); } };
  // back at the window, back on the network, or the store has come after a slow start: a round now, unless one has just run
  const onBack = () => { if (!hidden() && now() - lastRoundAt >= 5000) beat(); };

  try { timer = setInterval(beat, beatMs); } catch { timer = null; }
  try { lookTimer = setInterval(look, lookMs); } catch { lookTimer = null; }
  try { if (doc) doc.addEventListener('visibilitychange', onVisible); } catch { /* ignore */ }
  try { if (win) { win.addEventListener('pagehide', leave); for (const k of BACK) win.addEventListener(k, onBack); } } catch { /* ignore */ }
  beat();

  return {
    id,
    beat,
    look,
    back,
    stop() {
      stopped = true;
      for (const t of [againTimer, ageTimer]) if (t !== null) clearTimeout(t);
      try { if (timer !== null) clearInterval(timer); } catch { /* ignore */ }
      try { if (lookTimer !== null) clearInterval(lookTimer); } catch { /* ignore */ }
      try { if (doc) doc.removeEventListener('visibilitychange', onVisible); } catch { /* ignore */ }
      try { if (win) { win.removeEventListener('pagehide', leave); for (const k of BACK) win.removeEventListener(k, onBack); } } catch { /* ignore */ }
      leave();
    },
  };
}
