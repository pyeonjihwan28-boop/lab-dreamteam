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
// - Between heartbeats the count alone is asked again every PRESENCE_LOOK_MS where the store counts by itself, and
//   a round runs at once when the tab is shown, the window gets the keyboard or the network comes back, so a
//   player who has just come is seen within seconds.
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
/** Between heartbeats the count alone is asked again this often, where the store counts by itself (one read). */
export const PRESENCE_LOOK_MS = 10000;
/** A hidden tab stays counted this long (a look at another window is not leaving); then its heartbeat goes. */
export const PRESENCE_HIDDEN_MS = 180000;
const ID_KEY = 'lab-dreamteam.presence';
const ID_RE = /^p[a-z0-9]{12,40}$/;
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

/**
 * Starts the heartbeat and the count. o = { cloud: () => Promise<{ db, canWrite } | null>, onCount(n | null),
 * storage?, now?: () => ms, doc?: document, win?: window, beatMs?, lookMs? }. onCount(null) = no cloud (hide the count).
 * Returns { beat(): Promise (one round now), stop() }.
 */
export function startPresence(o = {}) {
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const doc = o.doc || null;
  const win = o.win || null;
  const beatMs = Math.max(5000, Number(o.beatMs) || PRESENCE_BEAT_MS);
  const lookMs = Math.max(1000, Number(o.lookMs) || PRESENCE_LOOK_MS);
  const id = presenceId(o.storage || null);
  let stopped = false;
  let busy = false;
  let rounds = 0;
  let sweeps = 0;
  let timer = null;
  let lookTimer = null;
  let lastDb = null;
  let countDb = null;         // the store, while it counts by itself (look())
  let hiddenAt = null;        // when the tab was first seen hidden (ms, this device's clock)
  let lastRoundAt = -Infinity;
  let lastBeatAt = -Infinity; // when this browser's heartbeat was last written (ms, this device's clock)
  const tell = (n) => { try { if (typeof o.onCount === 'function') o.onCount(n); } catch { /* ignore */ } };
  const hidden = () => !!doc && doc.visibilityState === 'hidden';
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

  /**
   * How many fresh heartbeats the store counts itself, where it can (a query with count(): the Firebase store of
   * the GitHub Pages copy, one aggregate read where reading every heartbeat each minute from every open game
   * would cost a read per player per player). null = this store has no count: read the documents.
   */
  async function countFresh(db, t) {
    const q = fresh(db, t);
    if (!q || typeof q.count !== 'function') return null;
    const n = Number(await q.count());
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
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
    if (stopped || busy) return;
    if (away()) { if (lastBeatAt > -Infinity) leave(); return; }   // out of sight for too long: not counted, nothing asked
    busy = true;
    try {
      let h = null;
      try { h = await o.cloud(); } catch { h = null; }
      if (stopped) return;
      if (!h || !h.db || typeof h.db.doc !== 'function' || typeof h.db.collection !== 'function') { lastDb = null; tell(null); return; }
      lastDb = h.canWrite === false ? null : h.db;
      lastRoundAt = now();
      // the store's clock where it has one, so that every device stamps and compares alike
      const t = storeTime(h.db);
      if (h.canWrite !== false) {
        try { await h.db.doc(`${PRESENCE_COLLECTION}/${id}`).set({ t }); lastBeatAt = t; } catch { /* counted by itself below */ }
      }
      if (hidden()) return;       // nobody sees the number: it is asked for as the tab is shown (onVisible)
      let n = null;
      try { n = await countFresh(h.db, t); } catch { n = null; }
      countDb = n !== null ? h.db : null;
      if (n !== null) {
        // the store's own count: this browser is in it while its last heartbeat is fresh, else it counts itself
        n += lastBeatAt > t - PRESENCE_FRESH_MS ? 0 : 1;
      } else {
        let docs = null;
        try { docs = await readDocs(h.db, t); } catch { docs = null; }
        n = docs ? countOnline(docs, t, id) : null;
      }
      if (stopped) return;
      tell(n);
      rounds += 1;
      if (h.canWrite !== false && rounds % 10 === 1) await sweep(h.db, t);
    } finally {
      busy = false;
    }
  }

  /** The count alone, between heartbeats: only where the store counts by itself and somebody is looking. */
  async function look() {
    if (stopped || busy || !countDb || hidden()) return;
    if (now() - lastRoundAt < lookMs / 2) return;
    busy = true;
    try {
      const db = countDb;
      const t = storeTime(db);
      let n = null;
      try { n = await countFresh(db, t); } catch { n = null; }
      if (stopped || n === null) return;
      lastRoundAt = now();
      tell(n + (lastBeatAt > t - PRESENCE_FRESH_MS ? 0 : 1));
    } finally {
      busy = false;
    }
  }

  function leave() {
    const db = lastDb;
    lastBeatAt = -Infinity;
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
    stop() {
      stopped = true;
      try { if (timer !== null) clearInterval(timer); } catch { /* ignore */ }
      try { if (lookTimer !== null) clearInterval(lookTimer); } catch { /* ignore */ }
      try { if (doc) doc.removeEventListener('visibilitychange', onVisible); } catch { /* ignore */ }
      try { if (win) { win.removeEventListener('pagehide', leave); for (const k of BACK) win.removeEventListener(k, onBack); } } catch { /* ignore */ }
      leave();
    },
  };
}
