// store.js - persistence. localStorage is written synchronously on every save; when the
// platform offers it (window.claude), the save is also mirrored to the user's cloud doc
// `data/users/<id>/save`, debounced, one write in flight, latest wins.
// Every storage / db call is wrapped: storage may be missing or throw, window.claude may be absent.
// Several tabs of one browser hold the save in memory each and write one localStorage key; the highest rev is the
// newest. A tab takes another tab's newer save over with adoptOtherTab(), which writes nothing, and save() never
// writes over a newer one it has not seen: onNewer() tells the app, which takes that one over instead (F04, F47).
// The text that is stored is logic.storedSave(save): 트로피 in the numbers older builds read (league-data.js SHARED_BASIS).
// Safety copies beside the save: `<key>:backup:<BACKUP_ID>` is the stored text as it was before this version first ran, made
// once per BACKUP_ID and never touched again (`<key>:backup-info:<BACKUP_ID>`: when, and by which version). The builds up to
// 2026-12-22 kept theirs without the id at the end; it stays too, and one of them in another tab cannot write over the new
// one. `<key>:unreadable` is a save that could not be read - nothing is written over that one until the player has decided (startOver).
// 거래소 (game/trade-net.js, docs/02-systems/card-trading.md) - what the trade screen needs, beside
// the save sync and without changing it:
//   cloud()           the same db / user handles (and time limits) as the save sync, the viewer id and
//                     the write permission: { db, user, uid, canWrite } | null
//   tradeLock         one tab of this browser trades at a time: tabs hold separate in-memory saves that
//                     write the same localStorage key, so trading in two could lose or duplicate escrow
//   tradeCommit(save) trade-net's commit: throws unless the step is really on this device's disk
//   otherTabSave()    the newer save another tab wrote since this tab last read or wrote it (adopt it first)

import { markNoticesSeen, migrate, newSave, storedSave } from './logic.js';
import { NOTICES } from './notices.js';

/** The localStorage key of the save (app.js listens for exactly this one in the other tabs). */
export const SAVE_KEY = 'lab-dreamteam-save-v1';
/** The untouched copy is made once per id. Give it a new one before the next large change to the save. */
export const BACKUP_ID = '2026-12-trophy-unit';

/** Player-facing reasons of tradeLock.acquire (Korean). */
export const LOCK_REASONS = Object.freeze({
  otherTab: '다른 탭에서 거래소가 열려 있어요',
  noStorage: '이 브라우저에 저장할 수 없어서 거래할 수 없어요',
});

function newTabId() {
  try {
    const c = globalThis.crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  } catch { /* fall through */ }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function getStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

function getClaude() {
  try {
    const w = globalThis.window;
    return (w && w.claude) || globalThis.claude || null;
  } catch {
    return null;
  }
}

/** Resolves/rejects like `fn()` (sync throws become rejections), or rejects after `ms`. */
function withTimeout(fn, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve()
      .then(fn)
      .then(
        (v) => { clearTimeout(t); resolve(v); },
        (e) => { clearTimeout(t); reject(e); },
      );
  });
}

function snapshot(save) {
  return JSON.parse(JSON.stringify(storedSave(save)));
}

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);

/** A save that begins now. The 공지 there are were written before it: they stand in the 우편함 as read, not counted as news over a letter (2026-12-27). */
export function beginSave(now) {
  const s = newSave(now);
  markNoticesSeen(s, NOTICES.map((n) => n.id));
  return s;
}

/**
 * createStore({ key }) -> { load, save, connect, status, flush, cloud, tradeLock, tradeCommit, otherTabSave,
 * adoptOtherTab, onNewer, unreadable, backup, startOver }. version = the game's version, noted beside the backup.
 * (backupId / debounceMs / timeoutMs / lockTtlMs / lockBeatMs are optional extras for tests.)
 */
export function createStore({ key = SAVE_KEY, version = '', backupId = BACKUP_ID, debounceMs = 1200, timeoutMs = 10000, lockTtlMs = 8000, lockBeatMs = 2000 } = {}) {
  let local = null;        // the save last loaded / saved / adopted (the one the app holds)
  let maxRev = 0;          // highest rev seen: revs only grow, even after import / reset
  let localOk = null;      // localStorage usable (null = not tried yet)
  let lastText = null;     // the save text this tab last read from / wrote to localStorage (another tab's write differs)
  let unread = false;      // the stored save could not be read: save() leaves it alone until the player has decided
  let newerCb = null;      // told when save() was refused because another tab's save is newer
  let doc = null;          // cloud doc reference once connected
  let connected = false;   // the first cloud read has answered: the cloud may be written
  let cloudOk = false;     // last cloud access succeeded
  let connecting = null;   // connect() promise (connect runs once)
  let pending = null;      // snapshot waiting for the cloud
  let timer = null;        // debounce timer
  let inFlight = null;     // the one cloud write in flight
  let handlesP = null;     // { db, user } | null: the platform handles, shared by connect() and cloud()
  let viewer = null;       // the viewer id once known (user.id())

  function writeLocal(save) {
    const ls = getStorage();
    if (!ls) { localOk = false; return false; }
    try {
      const text = JSON.stringify(storedSave(save));
      ls.setItem(key, text);
      lastText = text;
      localOk = true;
      return true;
    } catch {
      localOk = false;
      return false;
    }
  }

  /**
   * One untouched copy of the stored text, made before this version writes anything (load() runs first): a mistake in
   * a new version, or a save damaged later, then never costs a whole collection. The first copy of an id stays.
   */
  function keepBackup(ls, text, rev) {
    try {
      if (ls.getItem(`${key}:backup:${backupId}`)) return;
      ls.setItem(`${key}:backup:${backupId}`, text);
      ls.setItem(`${key}:backup-info:${backupId}`, JSON.stringify({ id: backupId, version, at: Date.now(), rev }));
    } catch { /* no room for a copy: the game goes on without one */ }
  }

  /** sync: localStorage -> migrate -> else beginSave() (unreadable() then says whether a save was there) */
  function load() {
    let save = null;
    let text = null;
    const ls = getStorage();
    if (ls) {
      try {
        text = ls.getItem(key);
        lastText = typeof text === 'string' ? text : null;
        const probe = key + ':probe';
        ls.setItem(probe, '1');
        ls.removeItem(probe);
        localOk = true;
      } catch {
        localOk = false;
      }
    } else {
      localOk = false;
    }
    if (typeof text === 'string' && text) {
      try {
        save = migrate(JSON.parse(text));
      } catch {
        save = null;
      }
      if (save) keepBackup(ls, text, save.rev);
      else {
        // Unreadable save: keep a copy instead of silently overwriting it later.
        try { ls.setItem(key + ':unreadable', text); } catch { /* ignore */ }
      }
    }
    unread = typeof text === 'string' && !!text && !save;
    if (!save) save = beginSave();
    local = save;
    maxRev = Math.max(maxRev, num(save.rev));
    return save;
  }

  function schedule() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      pump();
    }, debounceMs);
  }

  /** Writes the pending snapshot if nothing is in flight. Returns a promise for the current write. */
  function pump() {
    if (inFlight) return inFlight;
    if (!connected || !doc || !pending) return Promise.resolve();
    const data = pending;
    pending = null;
    const ref = doc;
    inFlight = (async () => {
      let ok = false;
      try {
        await withTimeout(() => ref.set(data), timeoutMs);
        ok = true;
      } catch {
        ok = false;
      }
      cloudOk = ok;
      inFlight = null;
      if (!ok) {
        // Keep it for the next save / flush (a newer pending snapshot wins).
        if (!pending) pending = data;
        return;
      }
      // A newer save arrived while writing and its debounce already ran out: write it now.
      if (pending && !timer) await pump();
    })();
    return inFlight;
  }

  /** What another tab wrote that this tab has not seen, when its rev is above `rev`: { text, save } or null. */
  function newerThan(rev) {
    const ls = getStorage();
    if (!ls) return null;
    try {
      const text = ls.getItem(key);
      if (typeof text !== 'string' || !text || text === lastText) return null;
      const other = migrate(JSON.parse(text));
      return other && other.rev > rev ? { text, save: other } : null;
    } catch {
      return null;
    }
  }

  /**
   * save.rev += 1 (monotonic), save.savedAt = now, localStorage now, cloud debounced. Returns whether it is stored.
   * Refused (false, `s` stays as it is) when another tab has written a newer save than `s`: writing would roll back
   * what the player did there. The app hears it through onNewer() and goes on with that save.
   */
  function save(s) {
    if (!s || typeof s !== 'object') return false;
    if (unread) return false;
    if (newerThan(Math.max(maxRev, num(s.rev)))) {
      if (newerCb) {
        try { newerCb(); } catch (e) { console.error('[store] onNewer failed', e); }
      }
      return false;
    }
    s.rev = Math.max(num(s.rev), maxRev) + 1;
    maxRev = s.rev;
    s.savedAt = Date.now();
    local = s;
    const ok = writeLocal(s);
    if (connected) {
      try {
        pending = snapshot(s);
        schedule();
      } catch { /* not serialisable: stay local */ }
    }
    return ok;
  }

  /**
   * The platform handles { db, user } (each claude.use() within timeoutMs), or null. Shared by
   * connect() and cloud(): one lookup in flight, kept once found; a failed lookup is tried again
   * next time. Never rejects.
   */
  function handles() {
    if (handlesP) return handlesP;
    const p = (async () => {
      try {
        const claude = getClaude();
        if (!claude || typeof claude.use !== 'function') return null;
        const db = await withTimeout(() => claude.use('db'), timeoutMs);
        const user = await withTimeout(() => claude.use('user'), timeoutMs);
        if (!db || typeof db.doc !== 'function' || !user || typeof user.id !== 'function') return null;
        return { db, user };
      } catch {
        return null;
      }
    })();
    handlesP = p;
    p.then((h) => { if (!h && handlesP === p) handlesP = null; });
    return p;
  }

  /** The viewer id (user.id() within timeoutMs; kept once known). May reject: callers catch. */
  async function viewerId(user) {
    if (viewer !== null) return viewer;
    const id = await withTimeout(() => user.id(), timeoutMs);
    if (id !== null && id !== undefined && id !== '') viewer = id;
    return id;
  }

  /** Reads the cloud doc once; adopts it when newer, creates it when missing. Never throws. */
  function connect(onRemote) {
    if (connecting) return connecting;
    connecting = (async () => {
      try {
        const h = await handles();
        if (!h) return status();
        const id = await viewerId(h.user);
        if (id === null || id === undefined || id === '') return status();
        const ref = h.db.doc(`data/users/${id}/save`);
        if (!ref || typeof ref.get !== 'function' || typeof ref.set !== 'function') return status();
        const snap = await withTimeout(() => ref.get(), timeoutMs);
        if (!snap) return status();
        let exists = snap.exists;
        if (typeof exists === 'function') exists = exists.call(snap);

        if (exists === true) {
          let data = null;
          try { data = typeof snap.data === 'function' ? snap.data() : null; } catch { data = null; }
          const remote = data && typeof data === 'object' ? migrate({ ...data }) : null;
          if (!remote) return status(); // unreadable remote: do not overwrite it, stay local
          doc = ref;
          connected = true;
          cloudOk = true;
          const cur = local;
          if (!cur || remote.rev > num(cur.rev) || remote.savedAt > num(cur.savedAt)) {
            maxRev = Math.max(maxRev, remote.rev);
            local = remote;
            unread = false; // the account's copy stands in for a save this browser could not read
            writeLocal(remote);
            if (typeof onRemote === 'function') {
              try {
                onRemote(remote);
              } catch (e) {
                console.error('[store] onRemote failed', e);
              }
            }
          } else if (num(cur.rev) > remote.rev || num(cur.savedAt) > remote.savedAt) {
            pending = snapshot(cur); // local is newer: mirror it
            schedule();
          }
        } else if (exists === false && !(snap.metadata && snap.metadata.fromCache)) {
          // The server says there is no doc yet: create it from the local save.
          doc = ref;
          connected = true;
          cloudOk = true;
          if (local && !unread) {
            pending = snapshot(local);
            await pump();
          }
        }
        // else: a cache-only miss (server unknown) - stay local, never write.
      } catch {
        // Any failure: stay local.
      }
      return status();
    })();
    return connecting;
  }

  /** 'cloud' | 'local' | 'none' */
  function status() {
    if (connected && cloudOk) return 'cloud';
    if (localOk) return 'local';
    return 'none';
  }

  /** Writes pending cloud data now (visibilitychange -> hidden). */
  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    return pump();
  }

  // ---- 거래소 ------------------------------------------------------------------------------

  /** user.can('data.write'): true / false, null when the platform does not say (refused writes decide). */
  async function canWriteOf(user) {
    try {
      if (!user || typeof user.can !== 'function') return null;
      const v = await withTimeout(() => user.can('data.write'), timeoutMs);
      return v === true ? true : v === false ? false : null;
    } catch {
      return null;
    }
  }

  /**
   * What createTradeNet needs from the platform: { db, user, uid, canWrite } - the same claude.use('db')
   * / use('user') handles and time limits as the save sync, uid = user.id() (a non-empty string),
   * canWrite = user.can('data.write') (true / false / null = not told). null without the platform, a
   * db, a user or a viewer id. Waits for connect()'s first cloud read when it is running, so a newer
   * cloud save has replaced the app's save before any trade starts. Asks for canWrite every time (the
   * owner may grant access meanwhile). Never rejects.
   */
  async function cloud() {
    try {
      if (connecting) await connecting;
      const h = await handles();
      if (!h) return null;
      const uid = await viewerId(h.user);
      if (typeof uid !== 'string' || uid === '') return null;
      return { db: h.db, user: h.user, uid, canWrite: await canWriteOf(h.user) };
    } catch {
      return null;
    }
  }

  /**
   * The newer save another tab of this browser wrote since this tab last read or wrote it (migrated), or null. A
   * stored save that is not above everything this tab has held (a tab of an older version may still write one) is
   * no news: taking it would undo what was done here.
   */
  function otherTabSave() {
    const o = newerThan(maxRev);
    return o ? o.save : null;
  }

  /**
   * Takes that save over: from here on it is the one this tab holds. Returns it for the app to show, or null when
   * there is none. It writes nothing on purpose: a write fires the storage event in the other window, which would
   * take that one over and write again, for ever.
   */
  function adoptOtherTab() {
    const o = newerThan(maxRev);
    if (!o) return null;
    lastText = o.text;
    local = o.save;
    maxRev = o.save.rev;
    unread = false;
    if (pending || inFlight) pending = snapshot(o.save); // a cloud write under way here ends with the newest save
    return o.save;
  }

  /** cb() whenever save() was refused because another tab's save is newer (one listener: the app). */
  function onNewer(cb) {
    newerCb = typeof cb === 'function' ? cb : null;
  }

  /** Whether a save is stored that could not be read and the player has not decided yet. */
  function unreadable() {
    return unread;
  }

  /** The untouched copy made before this version first ran, else the one of the builds before: { save, at } or null (none that can be read). */
  function backup() {
    for (const end of [`:${backupId}`, '']) {
      try {
        const ls = getStorage();
        const text = ls ? ls.getItem(`${key}:backup${end}`) : null;
        const old = text ? migrate(JSON.parse(text)) : null;
        if (!old) continue;
        let info = null;
        try { info = JSON.parse(ls.getItem(`${key}:backup-info${end}`) || 'null'); } catch { info = null; }
        return { save: old, at: num(info && info.at) || num(old.savedAt) };
      } catch { /* the next one */ }
    }
    return null;
  }

  /** The player's answer to an unreadable save: the game goes on with `s` (a new save, or the backup's) and stores it. */
  function startOver(s) {
    unread = false;
    save(s);
    return s;
  }

  // One tab trades at a time: a lease in localStorage (`<key>:trade-lock` = { tab, until }) renewed by
  // a heartbeat every lockBeatMs while held, free once `until` passed (a closed or frozen tab), given
  // back on pagehide. Another tab's change shows up through the `storage` event and the heartbeat.
  const lockKey = `${key}:trade-lock`;
  const tabId = newTabId();
  let lockHeld = false;
  let beat = null;
  let listening = false;
  const lockWatchers = new Set();

  function lockRecord() {
    const ls = getStorage();
    if (!ls) return { ls: null, rec: null };
    let rec = null;
    try {
      const raw = ls.getItem(lockKey);
      const o = raw ? JSON.parse(raw) : null;
      if (o && typeof o.tab === 'string' && typeof o.until === 'number' && Number.isFinite(o.until)) rec = o;
    } catch { rec = null; }
    return { ls, rec };
  }
  function writeLockRecord(ls) {
    try {
      ls.setItem(lockKey, JSON.stringify({ tab: tabId, until: Date.now() + lockTtlMs }));
      return true;
    } catch {
      return false;
    }
  }
  /** { held, busy }: busy = another live tab holds the lock. */
  function lockState() {
    const { rec } = lockRecord();
    return { held: lockHeld, busy: !!rec && rec.tab !== tabId && rec.until > Date.now() };
  }
  function notifyLock() {
    const st = lockState();
    for (const cb of [...lockWatchers]) {
      try { cb(st); } catch (e) { console.error('[store] trade lock watcher failed', e); }
    }
  }
  function onStorage(e) {
    const k = e ? e.key : undefined;
    if (k !== lockKey && k !== null && k !== undefined) return; // null: the whole storage was cleared
    if (lockHeld) lockHeldNow(); // notices a takeover (and tells the watchers)
    else notifyLock();           // taken or freed elsewhere
  }
  function onPageHide() {
    if (lockHeld) releaseLock();
  }
  function syncListeners() {
    const want = lockHeld || lockWatchers.size > 0;
    if (want === listening) return;
    const w = globalThis.window;
    if (!w || typeof w.addEventListener !== 'function') return;
    try {
      if (want) {
        w.addEventListener('storage', onStorage);
        w.addEventListener('pagehide', onPageHide);
      } else {
        w.removeEventListener('storage', onStorage);
        w.removeEventListener('pagehide', onPageHide);
      }
      listening = want;
    } catch { /* no events: the heartbeat still notices */ }
  }
  function setHeld(v) {
    if (lockHeld === v) return;
    lockHeld = v;
    if (v) {
      beat = setInterval(() => { lockHeldNow(); }, lockBeatMs);
      if (beat && typeof beat.unref === 'function') beat.unref();
    } else if (beat) {
      clearInterval(beat);
      beat = null;
    }
    syncListeners();
    notifyLock();
  }

  /**
   * Takes the trade lock for this tab: { ok: true, newer } | { ok: false, reason } (LOCK_REASONS).
   * newer = otherTabSave(): adopt it (app.setSave) before trading - tradeCommit refuses until this tab
   * holds the latest save. force: take it from another tab (that tab's commits fail from then on).
   * Holding it already: renews it (call it before every trade operation).
   */
  function acquireLock({ force = false } = {}) {
    const { ls, rec } = lockRecord();
    if (!ls) return { ok: false, reason: LOCK_REASONS.noStorage };
    const other = !!rec && rec.tab !== tabId && rec.until > Date.now();
    if (other && !force) {
      setHeld(false);
      return { ok: false, reason: LOCK_REASONS.otherTab };
    }
    if (!writeLockRecord(ls)) {
      setHeld(false);
      return { ok: false, reason: LOCK_REASONS.noStorage };
    }
    const back = lockRecord().rec;
    if (!back || back.tab !== tabId) {
      setHeld(false);
      return { ok: false, reason: LOCK_REASONS.otherTab };
    }
    setHeld(true);
    return { ok: true, newer: otherTabSave() };
  }

  /** True while this tab holds the lock (read from storage, renewed); false once another tab took it. */
  function lockHeldNow() {
    if (!lockHeld) return false;
    const { ls, rec } = lockRecord();
    if (!ls || !rec || rec.tab !== tabId) {
      setHeld(false);
      return false;
    }
    writeLockRecord(ls);
    return true;
  }

  /** Gives the lock back (leaving the trade screen, pagehide). */
  function releaseLock() {
    const { ls, rec } = lockRecord();
    if (ls && rec && rec.tab === tabId) {
      try { ls.removeItem(lockKey); } catch { /* it runs out by itself */ }
    }
    setHeld(false);
  }

  /** cb({ held, busy }) whenever the lock changes hands (this tab or another). Returns unsubscribe. */
  function watchLock(cb) {
    if (typeof cb !== 'function') return () => {};
    lockWatchers.add(cb);
    syncListeners();
    return () => {
      lockWatchers.delete(cb);
      syncListeners();
    };
  }

  const tradeLock = Object.freeze({
    acquire: acquireLock, held: lockHeldNow, release: releaseLock, watch: watchLock, state: lockState, tabId,
  });

  /**
   * trade-net's commit (it journals every step before the network step that depends on it): writes `s`
   * to localStorage now - and to the cloud like save() - or THROWS, and trade-net then undoes the step
   * in memory. Throws unless this tab holds the trade lock, no other tab wrote the save since this tab
   * last read or wrote it (never overwrite a newer save with a stale one), and the write succeeded.
   */
  function tradeCommit(s) {
    if (!s || typeof s !== 'object') throw new Error('tradeCommit: no save');
    if (!lockHeldNow()) throw new Error('tradeCommit: this tab does not hold the trade lock');
    const ls = getStorage();
    if (!ls) throw new Error('tradeCommit: no localStorage');
    let cur;
    try { cur = ls.getItem(key); } catch { throw new Error('tradeCommit: localStorage unreadable'); }
    if (cur !== lastText) throw new Error('tradeCommit: another tab wrote the save');
    if (!save(s)) throw new Error('tradeCommit: the save was not written');
  }

  return { load, save, connect, status, flush, cloud, tradeLock, tradeCommit, otherTabSave, adoptOtherTab, onNewer, unreadable, backup, startOver };
}
