// fake-db.js - an in-memory stand-in for the platform db (`await window.claude.use('db')`),
// shared by several simulated viewers. (At the end: the same for the GitHub Pages copy, createFakeFirestore, a stand-in
// of Cloud Firestore that checks every call against the text of the Firestore Rules.)
// It follows the documented contract (runtime 0.2.x):
// - path grammar: segments [A-Za-z0-9_-.~:@+] (never '.' or '..'), documents even / collections
//   odd, at most 16 segments; a bad path throws TypeError synchronously; refs never touch the store
// - get() -> frozen snapshot { id, exists, data(), metadata { fromCache, hasPendingWrites } }
// - set() full replace; update() deep merge (nested objects merge, arrays replace) that rejects
//   { code: 'invalid_argument' } when the document does not exist; delete() idempotent. Keys are
//   plain data: a "__proto__" key is stored as a field, never as a prototype.
// - acquire({ holder, ttlMs, data }) cooperative lease: set-if-not-busy, the same holder renews,
//   ttl clamped to [1000, 600000] (absent/0 -> 30000), `data` merged into the body on every grant;
//   busy -> { acquired: false, expiresAt } (never an error); no release verb
// - queries: where (up to 10; == != < <= > >= in not-in array-contains), one orderBy (missing
//   field sorts last; default order: document id), limit 1..1000; get() and onSnapshot(). A query
//   that breaks a rule is refused when it runs (get() rejects / the error callback fires), not
//   when it is built.
// - onSnapshot delivers asynchronously (first snapshot all 'added', then docChanges)
// - last-writer-wins, no transactions; a 'view' viewer reads but every write rejects
//   invalid_argument (acquire too, unless forViewer(..., { acquire: 'grant' }))
// - latency compensation (forViewer(..., { latency: true })): this viewer's own writes that have
//   not been answered yet show in its own reads with metadata.hasPendingWrites = true, as the
//   platform does ("your own writes appear immediately"). A rejected write leaves the view.
// Test controls: an injectable clock (fake.clock), and failure injection for the next N matching
// calls (inject() returns the fault; `ms` moves the clock by that much when the call is served):
//   'reject'      not applied, rejects `code` (default 'unavailable')
//   'hang'        not applied, no answer
//   'applyReject' applied, then rejects 'unavailable': the caller does not know it landed
//   'applyHang'   applied, no answer
//   'delay'       no answer; applied only when the test calls releaseDelayed(): a late landing
//   'rejectLate'  rejects 'unavailable' now, yet applied when the test calls releaseDelayed()
//   'slow'        a normal answer after the clock moved by `ms`
//   'tap'         applied, then `fn()` runs before the answer (another writer slipping in)
//   'cached'      reads only: answered from a cache (fromCache = true) with `body` (undefined:
//                 the current data, null: missing)
//   'hold'        the answer waits until the test calls fault.open(); apply: 'now' serves the
//                 call at once (a read sees today's data, a write lands) and only the answer
//                 waits, apply: 'late' serves it when opened

const SEG_RE = /^[A-Za-z0-9_\-.~:@+]+$/;

function parsePath(path, kind) {
  if (typeof path !== 'string' || path === '') throw new TypeError(`${kind} path must be a non-empty string`);
  if (path.length > 1000) throw new TypeError('path longer than 1000 bytes');
  const segs = path.split('/');
  if (segs.length > 16) throw new TypeError('more than 16 segments');
  for (const s of segs) {
    if (!SEG_RE.test(s) || s === '.' || s === '..' || s.length > 200) throw new TypeError(`bad path segment "${s}"`);
  }
  const even = segs.length % 2 === 0;
  if (kind === 'doc' && !even) throw new TypeError(`a document path needs an even number of segments (got ${segs.length})`);
  if (kind === 'collection' && even) throw new TypeError(`a collection path needs an odd number of segments (got ${segs.length})`);
  return segs;
}

const isPlain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const dbError = (code, message = code) => ({ code, message });
const jsonCopy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

function deepFreeze(x) {
  if (x && typeof x === 'object') {
    for (const k of Object.keys(x)) deepFreeze(x[k]);
    Object.freeze(x);
  }
  return x;
}
function depth(x) {
  if (!x || typeof x !== 'object') return 0;
  let d = 0;
  for (const k of Object.keys(x)) d = Math.max(d, depth(x[k]));
  return d + 1;
}
/** A JSON copy of a write body, or throws invalid_argument. */
function cleanBody(body) {
  if (!isPlain(body)) throw dbError('invalid_argument', 'the body must be a plain object');
  let text;
  try { text = JSON.stringify(body); } catch { throw dbError('invalid_argument', 'the body is not JSON'); }
  if (text.length > 256 * 1024) throw dbError('invalid_argument', 'document over 256 KiB');
  const copy = JSON.parse(text);
  if (depth(copy) > 32) throw dbError('invalid_argument', 'document deeper than 32 levels');
  return copy;
}
/** Plain-data field write: never the __proto__ setter. */
function putField(o, k, v) {
  Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true });
}
function merge(base, patch) {
  const out = {};
  if (isPlain(base)) for (const k of Object.keys(base)) putField(out, k, base[k]);
  for (const k of Object.keys(patch)) {
    const v = patch[k];
    const cur = Object.prototype.hasOwnProperty.call(out, k) ? out[k] : undefined;
    putField(out, k, isPlain(v) && isPlain(cur) ? merge(cur, v) : v);
  }
  return out;
}

const OPS = new Set(['==', '!=', '<', '<=', '>', '>=', 'in', 'not-in', 'array-contains']);
function cmp(a, b) {
  if (typeof a === typeof b && (typeof a === 'number' || typeof a === 'string')) return a < b ? -1 : a > b ? 1 : 0;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}
function matches(data, { field, op, value }) {
  if (!Object.prototype.hasOwnProperty.call(data, field)) return false;
  const v = data[field];
  switch (op) {
    case '==': return v === value;
    case '!=': return v !== value;
    case '<': return typeof v === typeof value && cmp(v, value) < 0;
    case '<=': return typeof v === typeof value && cmp(v, value) <= 0;
    case '>': return typeof v === typeof value && cmp(v, value) > 0;
    case '>=': return typeof v === typeof value && cmp(v, value) >= 0;
    case 'in': return value.includes(v);
    case 'not-in': return !value.includes(v);
    case 'array-contains': return Array.isArray(v) && v.includes(value);
    default: return false;
  }
}

/** A frozen document snapshot. `_version` (hidden) lets listeners tell changes apart. */
function makeSnap(id, exists, data, { fromCache = false, hasPendingWrites = false, version = 0 } = {}) {
  const snap = {
    id,
    exists,
    data: () => (exists ? data : undefined),
    metadata: Object.freeze({ fromCache, hasPendingWrites }),
  };
  Object.defineProperty(snap, '_version', { value: `${version}:${hasPendingWrites ? 'p' : ''}:${fromCache ? 'c' : ''}` });
  return Object.freeze(snap);
}

/**
 * createFakeDb({ start }) -> {
 *   forViewer(uid, { level: 'interact'|'admin'|'owner'|'view', latency: bool, acquire: 'refuse'|'grant' }) -> db,
 *   clock: { now(), advance(ms), set(t) },
 *   inject({ mode, times, verbs, viewer, path, code, ms, skip, fn, body, apply }) -> fault,
 *   clearFaults(), faultsLeft(), releaseDelayed(pred?), dropPending(uid?),
 *   peek(path) -> stored body copy | undefined, put(path, body) (raw write, bypasses checks),
 *   paths(prefix) -> stored document paths, lease(path), idle() (lets deliveries run), log
 * }
 */
export function createFakeDb({ start = 1_800_000_000_000 } = {}) {
  let t = start;
  const clock = {
    now: () => t,
    advance(ms) { t += ms; return t; },
    set(x) { t = x; return t; },
  };
  const docs = new Map();      // path -> { data (deep-frozen), version }
  const leases = new Map();    // path -> { holder, expiresAt }
  const listeners = new Set();
  const viewers = new Set();   // every viewer handle (for latency-compensation overlays)
  const faults = [];
  const delayed = [];
  const log = [];
  let version = 0;
  let mint = 0;
  let pendSeq = 0;
  let deliverScheduled = false;

  /** What `viewer` sees at `path`: the stored document with its own unanswered writes on top. */
  function viewOf(viewer, path) {
    const rec = docs.get(path);
    let data = rec ? rec.data : undefined;
    let exists = !!rec;
    const pend = viewer && viewer.latency ? viewer.pending.filter((p) => p.path === path) : [];
    if (pend.length) {
      for (const p of pend) {
        if (p.kind === 'set') { data = p.body; exists = true; } else if (p.kind === 'update') { if (exists) data = merge(data, p.body); } else { data = undefined; exists = false; }
      }
      data = exists ? deepFreeze(jsonCopy(data)) : undefined;
    }
    return { data, exists, pending: pend.length > 0, version: rec ? rec.version : 0 };
  }
  function snapshotOf(viewer, path, { fromCache = false } = {}) {
    const segs = path.split('/');
    const v = viewOf(viewer, path);
    return makeSnap(segs[segs.length - 1], v.exists, v.data, { fromCache, hasPendingWrites: v.pending, version: v.version });
  }

  function writeDoc(path, data) {
    version += 1;
    docs.set(path, { data: deepFreeze(data), version });
    scheduleDelivery();
  }
  function removeDoc(path) {
    if (docs.delete(path)) scheduleDelivery();
  }

  function takeFault(uid, verb, path) {
    for (let i = 0; i < faults.length; i++) {
      const f = faults[i];
      if (f.verbs && !f.verbs.includes(verb)) continue;
      if (f.viewer && f.viewer !== uid) continue;
      if (f.path && !path.startsWith(f.path)) continue;
      if (f.skip > 0) { f.skip -= 1; continue; } // let this many matching calls through first
      f.times -= 1;
      f.fired += 1;
      if (f.times <= 0) faults.splice(i, 1);
      return f;
    }
    return null;
  }

  /**
   * One call: answered after a macrotask (network latency), with faults applied. `fn(cachedFault)`
   * does the work; `done(answeredOk)` runs once the caller has its answer (or the late write
   * finally landed), which ends a latency-compensation overlay.
   */
  function op(viewer, verb, path, fn, done = null) {
    const f = takeFault(viewer.uid, verb, path);
    log.push({ viewer: viewer.uid, verb, path, fault: f ? f.mode : null, t });
    return new Promise((resolve, reject) => {
      let finished = false;
      const answer = (ok, v) => {
        if (finished) return;
        finished = true;
        if (done) done(ok);
        if (ok) resolve(v); else reject(v);
      };
      const run = () => {
        try { return { ok: true, v: fn(f && f.mode === 'cached' ? f : null) }; } catch (e) { return { ok: false, v: e }; }
      };
      setImmediate(() => {
        if (f && f.ms && f.mode !== 'slow') clock.advance(f.ms);
        const mode = f ? f.mode : null;
        if (mode === 'reject') { answer(false, dbError(f.code || 'unavailable')); return; }
        if (mode === 'hang') return;
        if (mode === 'delay' || mode === 'rejectLate') {
          delayed.push({ viewer: viewer.uid, verb, path, apply: () => { run(); if (done && mode === 'delay') done(true); } });
          if (mode === 'rejectLate') answer(false, dbError(f.code || 'unavailable', 'answer lost'));
          return;
        }
        if (mode === 'hold') {
          if (f.apply === 'late') { f.gate.then(() => { const r = run(); answer(r.ok, r.v); }); return; }
          const r = run();
          f.gate.then(() => answer(r.ok, r.v));
          return;
        }
        if (mode === 'slow') clock.advance(f.ms || 0);
        const r = run();
        if (!r.ok) { answer(false, r.v); return; }
        if (mode === 'applyReject') { answer(false, dbError('unavailable', 'answer lost')); return; }
        if (mode === 'applyHang') return;
        if (mode === 'tap') f.fn(); // something else happens right after this call landed
        answer(true, r.v);
      });
    });
  }

  function mustWrite(viewer) {
    if (viewer.level === 'view') throw dbError('invalid_argument', 'this viewer may not write shared data');
  }

  /** Registers a write in the viewer's own view until it is answered (latency compensation). */
  function pendingWrite(viewer, path, kind, body) {
    if (!viewer.latency) return null;
    let clean = null;
    if (kind !== 'delete') {
      try { clean = cleanBody(body); } catch { return null; } // refused at once: never shown
    }
    const p = { id: (pendSeq += 1), path, kind, body: clean };
    viewer.pending.push(p);
    scheduleDelivery();
    return () => {
      const i = viewer.pending.indexOf(p);
      if (i >= 0) { viewer.pending.splice(i, 1); scheduleDelivery(); }
    };
  }

  // ---- queries ------------------------------------------------------------------------
  /** Rows of a query as `viewer` sees them: [{ path, view }] in query order. */
  function runQuery(viewer, q) {
    const prefix = q.coll + '/';
    const depthWanted = q.coll.split('/').length + 1;
    const cand = new Set();
    for (const path of docs.keys()) if (path.startsWith(prefix) && path.split('/').length === depthWanted) cand.add(path);
    if (viewer && viewer.latency) for (const p of viewer.pending) if (p.path.startsWith(prefix) && p.path.split('/').length === depthWanted) cand.add(p.path);
    let rows = [];
    for (const path of cand) {
      const view = viewOf(viewer, path);
      if (!view.exists) continue;
      if (q.filters.every((f) => matches(view.data, f))) rows.push({ path, view });
    }
    rows.sort((a, b) => cmp(a.path.slice(prefix.length), b.path.slice(prefix.length)));
    if (q.order) {
      const { field, dir } = q.order;
      rows.sort((a, b) => {
        const da = a.view.data, dbb = b.view.data;
        const ha = Object.prototype.hasOwnProperty.call(da, field), hb = Object.prototype.hasOwnProperty.call(dbb, field);
        if (!ha || !hb) return ha === hb ? 0 : ha ? -1 : 1; // missing sorts last
        const c = cmp(da[field], dbb[field]);
        return dir === 'desc' ? -c : c;
      });
    }
    if (q.lim) rows = rows.slice(0, q.lim);
    return rows;
  }
  function querySnapshot(rows, prev, { fromCache = false } = {}) {
    const docsOut = rows.map(({ path, view }) => {
      const segs = path.split('/');
      return makeSnap(segs[segs.length - 1], true, view.data, { fromCache, hasPendingWrites: view.pending, version: view.version });
    });
    const changes = [];
    const paths = rows.map((r) => r.path);
    const prevIdx = new Map((prev || []).map((s, i) => [s.path, { i, v: s.v, snap: s.snap }]));
    paths.forEach((p, i) => {
      const was = prevIdx.get(p);
      if (!was) changes.push({ type: 'added', doc: docsOut[i], oldIndex: -1, newIndex: i });
      else if (was.v !== docsOut[i]._version || was.i !== i) changes.push({ type: 'modified', doc: docsOut[i], oldIndex: was.i, newIndex: i });
    });
    for (const [p, was] of prevIdx) if (!paths.includes(p)) changes.push({ type: 'removed', doc: was.snap, oldIndex: was.i, newIndex: -1 });
    const snap = Object.freeze({
      docs: docsOut, size: docsOut.length, empty: docsOut.length === 0,
      docChanges: () => changes.slice(),
      metadata: Object.freeze({ fromCache, hasPendingWrites: rows.some((r) => r.view.pending) }),
    });
    const state = paths.map((p, i) => ({ path: p, v: docsOut[i]._version, snap: docsOut[i] }));
    return { snap, state, changed: !prev || changes.length > 0 };
  }

  function scheduleDelivery() {
    if (deliverScheduled) return;
    deliverScheduled = true;
    setImmediate(() => {
      deliverScheduled = false;
      for (const l of [...listeners]) deliver(l);
    });
  }
  function deliver(l) {
    if (!listeners.has(l)) return;
    if (l.kind === 'doc') {
      const s = snapshotOf(l.viewer, l.path);
      if (l.started && s._version === l.v && s.exists === l.exists) return;
      l.started = true;
      l.v = s._version;
      l.exists = s.exists;
      try { l.next(s); } catch { /* the page's problem */ }
    } else {
      const { snap, state, changed } = querySnapshot(runQuery(l.viewer, l.q), l.started ? l.state : null);
      if (l.started && !changed) return;
      l.started = true;
      l.state = state;
      try { l.next(snap); } catch { /* the page's problem */ }
    }
  }
  function listen(viewer, kind, key, next, error) {
    const where = kind === 'doc' ? key : key.coll;
    const f = takeFault(viewer.uid, 'listen', where);
    log.push({ viewer: viewer.uid, verb: 'listen', path: where, fault: f ? f.mode : null, t });
    if (kind === 'query' && key.err) {
      setImmediate(() => { if (typeof error === 'function') error(key.err); });
      return () => {};
    }
    const l = { kind, viewer, next, path: kind === 'doc' ? key : null, q: kind === 'doc' ? null : key };
    if (f && (f.mode === 'hang' || f.mode === 'delay' || f.mode === 'hold')) return () => {};
    if (f && f.mode !== 'cached' && f.mode !== 'slow') {
      setImmediate(() => { if (typeof error === 'function') error(dbError(f.code || 'unavailable')); });
      return () => {};
    }
    listeners.add(l);
    setImmediate(() => deliver(l));
    return () => { listeners.delete(l); };
  }

  function makeQuery(viewer, coll, filters, order, lim, err = null) {
    const q = { coll, filters, order, lim, err };
    const bad = (message) => makeQuery(viewer, coll, filters, order, lim, err || dbError('invalid_argument', message));
    return {
      where(field, opName, value) {
        if (typeof field !== 'string' || !OPS.has(opName)) return bad('bad filter');
        if ((opName === 'in' || opName === 'not-in') && (!Array.isArray(value) || value.length > 30)) return bad('bad in-list');
        if (filters.length >= 10) return bad('too many filters');
        return makeQuery(viewer, coll, [...filters, { field, op: opName, value }], order, lim, err);
      },
      orderBy(field, dir = 'asc') {
        if (order) return bad('one orderBy only');
        if (typeof field !== 'string') return bad('bad orderBy field');
        return makeQuery(viewer, coll, filters, { field, dir: dir === 'desc' ? 'desc' : 'asc' }, lim, err);
      },
      limit(n) {
        if (!Number.isInteger(n) || n < 1 || n > 1000) return bad('limit 1..1000');
        return makeQuery(viewer, coll, filters, order, n, err);
      },
      get() {
        return op(viewer, 'query', coll, (cached) => {
          if (q.err) throw q.err;
          return querySnapshot(runQuery(viewer, q), null, { fromCache: !!cached }).snap;
        });
      },
      onSnapshot(next, error) {
        return listen(viewer, 'query', q, next, error);
      },
    };
  }

  function docRef(viewer, path) {
    const segs = parsePath(path, 'doc');
    const write = (verb, body, fn) => {
      const end = verb === 'acquire' ? null : pendingWrite(viewer, path, verb, body);
      return op(viewer, verb, path, fn, end ? () => end() : null);
    };
    return Object.freeze({
      id: segs[segs.length - 1],
      path,
      get: () => op(viewer, 'get', path, (cached) => {
        if (!cached) return snapshotOf(viewer, path);
        if (cached.body === undefined) return snapshotOf(viewer, path, { fromCache: true });
        const body = cached.body === null ? undefined : deepFreeze(jsonCopy(cached.body));
        return makeSnap(segs[segs.length - 1], body !== undefined, body, { fromCache: true });
      }),
      set: (body) => write('set', body, () => {
        mustWrite(viewer);
        writeDoc(path, cleanBody(body));
      }),
      update: (body) => write('update', body, () => {
        mustWrite(viewer);
        const patch = cleanBody(body);
        const rec = docs.get(path);
        if (!rec) throw dbError('invalid_argument', 'update needs an existing document');
        writeDoc(path, jsonCopy(merge(rec.data, patch)));
      }),
      delete: () => write('delete', null, () => {
        mustWrite(viewer);
        removeDoc(path);
      }),
      acquire: (options) => write('acquire', null, () => {
        if (viewer.level === 'view' && viewer.acquire !== 'grant') mustWrite(viewer);
        const holder = options && options.holder;
        if (typeof holder !== 'string' || holder === '') throw dbError('invalid_argument', 'holder must be a non-empty string');
        let ttl = Number(options.ttlMs);
        if (!Number.isFinite(ttl) || ttl === 0) ttl = 30000;
        ttl = Math.min(600000, Math.max(1000, ttl));
        const cur = leases.get(path);
        if (cur && cur.expiresAt > t && cur.holder !== holder) {
          return { acquired: false, expiresAt: new Date(cur.expiresAt).toISOString() };
        }
        leases.set(path, { holder, expiresAt: t + ttl });
        if (options.data !== undefined) {
          mustWrite(viewer);
          const rec = docs.get(path);
          writeDoc(path, jsonCopy(merge(rec ? rec.data : {}, cleanBody(options.data))));
        }
        const rec = docs.get(path);
        return { acquired: true, version: rec ? rec.version : 0, expiresAt: new Date(t + ttl).toISOString(), holder };
      }),
      onSnapshot: (next, error) => listen(viewer, 'doc', path, next, error),
      collection: (sub) => collRef(viewer, `${path}/${sub}`),
    });
  }

  function collRef(viewer, path) {
    parsePath(path, 'collection');
    const q = makeQuery(viewer, path, [], null, 0);
    return Object.freeze({
      ...q,
      path,
      doc: (id) => docRef(viewer, `${path}/${id === undefined ? `auto${(mint += 1).toString(36)}${Math.random().toString(36).slice(2, 8)}` : id}`),
      add: async (data) => {
        const ref = docRef(viewer, `${path}/auto${(mint += 1).toString(36)}`);
        await ref.set(data);
        return ref;
      },
    });
  }

  function forViewer(uid, { level = 'interact', latency = false, acquire = 'refuse' } = {}) {
    const viewer = { uid, level, latency: !!latency, acquire, pending: [] };
    viewers.add(viewer);
    return Object.freeze({
      doc: (path) => docRef(viewer, path),
      collection: (path) => collRef(viewer, path),
    });
  }

  return {
    forViewer,
    clock,
    log,
    /** Arms a fault for the next `times` matching calls and returns it ('hold': fault.open()). */
    inject({ mode, times = 1, verbs = null, viewer = null, path = null, code = 'unavailable', ms = 0, skip = 0, fn = null, body = undefined, apply = 'now' }) {
      const f = { mode, times, verbs: verbs ? [].concat(verbs) : null, viewer, path, code, ms, skip, fn, body, apply, fired: 0 };
      if (mode === 'hold') f.gate = new Promise((r) => { f.open = () => { r(); return f; }; });
      faults.push(f);
      return f;
    },
    clearFaults() { faults.length = 0; },
    faultsLeft: () => faults.length,
    /** Lands the writes held by 'delay' / 'rejectLate' (those matching `pred`, default all). */
    releaseDelayed(pred = null) {
      let n = 0;
      for (let i = 0; i < delayed.length;) {
        const d = delayed[i];
        if (pred && !pred(d)) { i++; continue; }
        delayed.splice(i, 1);
        d.apply();
        n += 1;
      }
      return n;
    },
    delayedCount: () => delayed.length,
    /** Forgets the unanswered writes in viewers' own views (the page gave up on them / reloaded). */
    dropPending(uid = null) {
      for (const v of viewers) if (uid === null || v.uid === uid) v.pending.length = 0;
      scheduleDelivery();
    },
    peek(path) {
      const rec = docs.get(path);
      return rec ? jsonCopy(rec.data) : undefined;
    },
    put(path, body) { writeDoc(path, jsonCopy(body)); },
    /** Raw write of an exact body (keeps keys such as "__proto__" as fields). */
    putRaw(path, body) { writeDoc(path, body); },
    remove(path) { removeDoc(path); },
    paths: (prefix = '') => [...docs.keys()].filter((p) => p.startsWith(prefix)).sort(),
    lease: (path) => {
      const l = leases.get(path);
      return l && l.expiresAt > t ? { ...l } : null;
    },
    async idle(turns = 4) {
      for (let i = 0; i < turns; i++) await new Promise((r) => setImmediate(r));
    },
  };
}

// ---------------------------------------------------------------------------------------------------------
// Firestore Rules: a reader of the part of the language that docs/02-systems/firebase.md uses. There is no emulator
// here; this one cannot say that Google's parser takes the text, but it says what the text allows.
//
// parseRules(text) -> rules;  rulesAllow(rules, { op, path, uid, before, after, now, lenient }) -> boolean
//   op: 'get' | 'list' | 'create' | 'update' | 'delete'; before / after = the document as it is / would be (null = none)
//   Anything that cannot be evaluated (a missing field, a type that does not fit) refuses the clause it stands in.
//   lenient: `error || true` counts as true and `error && false` as false. What the game writes must pass without it,
//   what must be refused has to be refused with it as well.
// ---------------------------------------------------------------------------------------------------------

export function parseRules(text) {
  const toks = [];
  const re = /(\s+|\/\/[^\n]*)|('(?:[^'\\]|\\.)*')|(\d+(?:\.\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|(==|!=|<=|>=|&&|\|\||[{}()[\].,;:!<>+\-*/%=])/y;
  while (re.lastIndex < text.length) {
    const at = re.lastIndex;
    const m = re.exec(text);
    if (!m) throw new SyntaxError(`rules: "${text.slice(at, at + 20)}"`);
    if (m[2]) toks.push({ k: 'str', v: m[2].slice(1, -1) });
    else if (m[3]) toks.push({ k: 'num', v: Number(m[3]) });
    else if (m[4]) toks.push({ k: 'name', v: m[4] });
    else if (m[5]) toks.push({ k: m[5], v: m[5] });
  }
  let i = 0;
  const peek = (v) => i < toks.length && toks[i].v === v && toks[i].k !== 'str';
  const take = (v) => { if (!peek(v)) throw new SyntaxError(`rules: "${v}" expected, got "${toks[i] ? toks[i].v : 'the end'}"`); i += 1; };
  const eat = (v) => (peek(v) ? (i += 1, true) : false);
  const name = () => { const t = toks[i]; if (!t || t.k !== 'name') throw new SyntaxError(`rules: a name expected, got "${t ? t.v : 'the end'}"`); i += 1; return t.v; };
  const list = (end) => { const out = []; while (!eat(end)) { out.push(or()); if (!peek(end)) take(','); } return out; };

  const left = (next, ops) => () => { let a = next(); for (;;) { const op = ops.find((x) => peek(x)); if (!op) return a; i += 1; a = [op, a, next()]; } };
  const prim = () => {
    const t = toks[i];
    if (!t) throw new SyntaxError('rules: the end of the text');
    if (eat('(')) { const e = or(); take(')'); return e; }
    if (eat('[')) return ['list', list(']')];
    i += 1;
    if (t.k === 'str' || t.k === 'num') return ['val', t.v];
    if (t.k !== 'name') throw new SyntaxError(`rules: "${t.v}"`);
    if (t.v === 'true' || t.v === 'false' || t.v === 'null') return ['val', t.v === 'null' ? null : t.v === 'true'];
    return peek('(') ? (take('('), ['call', t.v, list(')')]) : ['var', t.v];
  };
  const post = () => {
    let a = prim();
    for (;;) {
      if (eat('.')) { const n = name(); a = eat('(') ? ['method', a, n, list(')')] : ['field', a, n]; } else if (eat('[')) { const e = or(); take(']'); a = ['index', a, e]; } else return a;
    }
  };
  const un = () => (eat('!') ? ['not', un()] : eat('-') ? ['neg', un()] : post());
  const add = left(left(un, ['*', '/', '%']), ['+', '-']);
  const rel = left(add, ['<', '<=', '>', '>=']);
  const is = () => { let a = rel(); if (eat('in')) a = ['in', a, rel()]; if (eat('is')) a = ['is', a, name()]; return a; };
  const and = left(left(is, ['==', '!=']), ['&&']);
  function or() { return left(and, ['||'])(); }

  const block = (up) => {
    const b = { path: up.path, fns: Object.create(up.fns || null), allows: [], blocks: [] };
    take('{');
    while (!eat('}')) {
      if (eat('match')) {
        const path = [];
        while (eat('/')) path.push(eat('{') ? (() => { const n = name(); take('}'); return { any: n }; })() : name());
        b.blocks.push(block({ path: [...b.path, ...path], fns: b.fns }));
      } else if (eat('allow')) {
        const ops = [name()];
        while (eat(',')) ops.push(name());
        for (const op of ops) if (!['read', 'get', 'list', 'write', 'create', 'update', 'delete'].includes(op)) throw new SyntaxError(`rules: allow ${op}`);
        take(':'); take('if');
        const cond = or();
        take(';');
        b.allows.push({ ops, cond });
      } else {
        take('function');
        const fn = name();
        take('(');
        const params = [];
        while (!eat(')')) { params.push(name()); if (!peek(')')) take(','); }
        take('{');
        const lets = [];
        while (eat('let')) { const n = name(); take('='); lets.push([n, or()]); take(';'); }
        take('return');
        const body = or();
        take(';'); take('}');
        b.fns[fn] = { params, lets, body };
      }
    }
    return b;
  };
  take('rules_version'); take('='); i += 1; take(';');
  take('service'); name(); take('.'); name();
  const top = block({ path: [] });
  if (i !== toks.length) throw new SyntaxError('rules: text after the end');
  return top;
}

export function rulesAllow(rules, { op, path, uid = null, before = null, after = null, now = Date.now(), lenient = false }) {
  const bad = (why) => { throw new Error(why); };
  const isMap = (x) => isPlain(x) && typeof x.toMillis !== 'function';
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const TYPES = { number: (x) => typeof x === 'number', int: Number.isInteger, string: (x) => typeof x === 'string', list: Array.isArray, map: isMap, bool: (x) => typeof x === 'boolean' };
  const method = (o, n, a) => {
    if (o && typeof o.toMillis === 'function' && n === 'toMillis') return o.toMillis();
    if (typeof o === 'string') { if (n === 'size') return Array.from(o).length; if (n === 'split') return o.split(new RegExp(a[0])); if (n === 'matches') return new RegExp(`^(?:${a[0]})$`).test(o); }
    if (Array.isArray(o)) { if (n === 'size') return o.length; if (n === 'hasOnly') return o.every((x) => a[0].some((y) => same(x, y))); }
    if (o instanceof Set && n === 'hasOnly') return [...o].every((x) => a[0].includes(x));
    if (o && o.changed && n === 'affectedKeys') return o.changed;
    if (isMap(o)) {
      if (n === 'keys') return Object.keys(o);
      if (n === 'size') return Object.keys(o).length;
      if (n === 'diff') return { changed: new Set([...Object.keys(o), ...Object.keys(a[0])].filter((k) => !same(o[k], a[0][k]))) };
      if (n === 'get') { let cur = o; for (const k of [].concat(a[0])) { if (!isMap(cur)) bad('get() into no map'); if (!Object.hasOwn(cur, k)) return a[1]; cur = cur[k]; } return cur; }
    }
    return bad(`no ${n}() here`);
  };
  const run = (e, env) => {
    const [k, a, b, c] = e;
    switch (k) {
      case 'val': return a;
      case 'list': return a.map((x) => run(x, env));
      case 'var': return Object.hasOwn(env.vars, a) ? env.vars[a] : bad(`no ${a}`);
      case 'field': { const o = run(a, env); return isMap(o) && Object.hasOwn(o, b) ? o[b] : bad(`no field ${b}`); }
      case 'index': { const o = run(a, env); const n = run(b, env); return Array.isArray(o) && n >= 0 && n < o.length ? o[n] : isMap(o) && Object.hasOwn(o, n) ? o[n] : bad('no such index'); }
      case 'method': return method(run(a, env), b, c.map((x) => run(x, env)));
      case 'call': {
        const f = env.fns[a] || bad(`no function ${a}`);
        const vars = { ...env.root, ...Object.fromEntries(f.params.map((p, n) => [p, run(b[n], env)])) };
        for (const [n, x] of f.lets) vars[n] = run(x, { ...env, vars });
        return run(f.body, { ...env, vars });
      }
      case 'not': { const x = run(a, env); return typeof x === 'boolean' ? !x : bad('! of no truth value'); }
      case 'neg': return -run(a, env);
      case 'in': { const o = run(b, env); const x = run(a, env); return Array.isArray(o) ? o.some((y) => same(x, y)) : isMap(o) ? Object.hasOwn(o, x) : bad('in what'); }
      case 'is': return (TYPES[b] || bad(`type ${b}`))(run(a, env));
      case '==': return same(run(a, env), run(b, env));
      case '!=': return !same(run(a, env), run(b, env));
      case '&&': case '||': {
        const stop = k === '||';
        let x;
        try { x = run(a, env); } catch (err) { if (!lenient) throw err; if (run(b, env) === stop) return stop; throw err; }
        if (typeof x !== 'boolean') bad(`${k} of no truth value`);
        const y = x === stop ? x : run(b, env);
        return typeof y === 'boolean' ? y : bad(`${k} of no truth value`);
      }
      default: {
        const x = run(a, env);
        const y = run(b, env);
        if (typeof x !== typeof y || !['number', 'string'].includes(typeof x)) bad(`${k} of ${typeof x} and ${typeof y}`);
        return k === '<' ? x < y : k === '<=' ? x <= y : k === '>' ? x > y : k === '>=' ? x >= y : k === '+' ? x + y : k === '-' ? x - y : k === '*' ? x * y : k === '/' ? x / y : x % y;
      }
    }
  };
  const segs = ['databases', '(default)', 'documents', ...path.split('/')];
  const plain = (d) => (d === null || d === undefined ? null : { data: d });
  const root = { request: { auth: uid === null ? null : { uid }, time: { toMillis: () => now }, resource: plain(after) }, resource: plain(before) };
  const visit = (b) => {
    if (b.path.length === segs.length && b.path.every((p, n) => (p.any ? true : p === segs[n]))) {
      const vars = { ...root };
      b.path.forEach((p, n) => { if (p.any) vars[p.any] = segs[n]; });
      const group = op === 'get' || op === 'list' ? 'read' : 'write';
      for (const al of b.allows) {
        if (!al.ops.includes(op) && !al.ops.includes(group)) continue;
        try { if (run(al.cond, { vars, root: vars, fns: b.fns }) === true) return true; } catch { /* refused */ }
      }
    }
    return b.blocks.some(visit);
  };
  return visit(rules);
}

/**
 * createFakeFirestore({ rules (parseRules' or null: everything is allowed), clock ({ t }) }) ->
 *   { forUser(uid) -> the modular SDK functions cloud-firebase.js calls, fs, docs (path -> data), put(path, data),
 *     log [[call, path, uid]], refused [{ op, path, uid, data }], clock }
 * One project for several signed-in browsers. A refused call throws { code: 'permission-denied' } and is noted.
 */
export function createFakeFirestore({ rules = null, clock = { t: 1_800_000_000_000 } } = {}) {
  const docs = new Map();
  const listeners = new Set();
  const log = [];
  const refused = [];
  const fs = { project: true };
  const STAMP = { __serverTimestamp: true };
  const fail = (code) => Object.assign(new Error(code), { code });
  const copy = (v) => (Array.isArray(v) ? v.map(copy) : isPlain(v) && !('toMillis' in v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) : v);
  const resolve = (v) => {
    if (v === STAMP) { const t = clock.t; return { toMillis: () => t }; }
    if (v === undefined) throw fail('invalid-argument');
    return Array.isArray(v) ? v.map(resolve) : isPlain(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)])) : v;
  };
  const merged = (a, b) => { const out = { ...(isPlain(a) ? a : {}) }; for (const [k, v] of Object.entries(b)) out[k] = isPlain(v) && !('toMillis' in v) ? merged(out[k], v) : v; return out; };
  const notify = () => { for (const l of [...listeners]) setImmediate(() => { if (listeners.has(l)) l.fire(); }); };
  const put = (path, data) => { docs.set(path, data); notify(); };
  const snapOf = (path) => {
    const data = docs.has(path) ? copy(docs.get(path)) : undefined;
    return { id: path.split('/').pop(), exists: () => data !== undefined, data: () => data, metadata: { fromCache: false, hasPendingWrites: false } };
  };
  const field = (data, f) => f.split('.').reduce((c, k) => (isPlain(c) ? c[k] : undefined), data);
  const holds = (v, op, x) => {
    if (v === undefined || (/[<>]/.test(op) && typeof v !== typeof x)) return false; // a range holds one type only
    return op === '==' ? v === x : op === '!=' ? v !== x : op === '<' ? v < x : op === '<=' ? v <= x : op === '>' ? v > x : op === '>=' ? v >= x : op === 'in' ? x.includes(v) : op === 'array-contains' ? Array.isArray(v) && v.includes(x) : false;
  };
  const rows = (q) => {
    const wheres = q.parts.filter((p) => p.t === 'where');
    const order = q.parts.find((p) => p.t === 'orderBy');
    const lim = q.parts.find((p) => p.t === 'limit');
    if (order && wheres.some((w) => w.field !== order.field)) throw fail('failed-precondition'); // it would need an index made by hand
    let out = [...docs.entries()].filter(([p]) => p.startsWith(`${q.path}/`) && p.split('/').length === q.path.split('/').length + 1)
      .filter(([, d]) => wheres.every((w) => holds(field(d, w.field), w.op, w.value)));
    if (order) out = out.filter(([, d]) => field(d, order.field) !== undefined).sort((a, b) => (field(a[1], order.field) < field(b[1], order.field) ? -1 : 1) * (order.dir === 'desc' ? -1 : 1));
    return (lim ? out.slice(0, lim.n) : out).map(([p]) => snapOf(p));
  };
  const found = (q) => { const d = rows(q); return { docs: d, size: d.length, empty: !d.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] }; };

  function forUser(uid) {
    const check = (op, path, after = null) => {
      if (!rules || rulesAllow(rules, { op, path, uid, before: docs.has(path) ? docs.get(path) : null, after, now: clock.t })) return;
      refused.push({ op, path, uid, data: after });
      throw fail('permission-denied');
    };
    const call = (what, path) => { log.push([what, path, uid]); };
    const writes = (path, data) => { check(docs.has(path) ? 'update' : 'create', path, data); };
    const next = (path, data, opts) => (opts && opts.merge ? merged(docs.get(path), resolve(data)) : resolve(data));
    return {
      initializeApp: (config) => ({ config }), getAuth: () => ({ currentUser: { uid } }), getFirestore: () => fs, serverTimestamp: () => STAMP,
      doc: (f, path) => ({ kind: 'doc', path }), collection: (f, path) => ({ kind: 'coll', path, parts: [] }),
      query: (coll, ...parts) => ({ kind: 'coll', path: coll.path, parts: [...coll.parts, ...parts] }),
      where: (f, op, value) => ({ t: 'where', field: f, op, value }), orderBy: (f, dir = 'asc') => ({ t: 'orderBy', field: f, dir }), limit: (n) => ({ t: 'limit', n }),
      getDoc: async (ref) => { call('getDoc', ref.path); check('get', ref.path); return snapOf(ref.path); },
      setDoc: async (ref, data, opts) => { call('setDoc', ref.path); const d = next(ref.path, data, opts); writes(ref.path, d); put(ref.path, d); },
      updateDoc: async (ref, flat) => {
        call('updateDoc', ref.path);
        if (!docs.has(ref.path)) throw fail('not-found');
        const d = copy(docs.get(ref.path));
        for (const [k, v] of Object.entries(flat)) { const keys = k.split('.'); let o = d; for (const x of keys.slice(0, -1)) { if (!isPlain(o[x])) o[x] = {}; o = o[x]; } o[keys[keys.length - 1]] = resolve(v); }
        writes(ref.path, d);
        put(ref.path, d);
      },
      deleteDoc: async (ref) => { call('deleteDoc', ref.path); check('delete', ref.path); docs.delete(ref.path); notify(); },
      runTransaction: async (f, fn) => {
        call('runTransaction', '');
        const queue = [];
        const out = await fn({ get: async (ref) => { check('get', ref.path); return snapOf(ref.path); }, set: (ref, data, opts) => { queue.push([ref.path, next(ref.path, data, opts)]); } });
        for (const [path, d] of queue) writes(path, d);
        for (const [path, d] of queue) put(path, d);
        return out;
      },
      getDocs: async (q) => { call('getDocs', q.path); check('list', `${q.path}/x`); return found(q); },
      getCountFromServer: async (q) => { call('count', q.path); check('list', `${q.path}/x`); return { data: () => ({ count: rows(q).length }) }; },
      onSnapshot: (target, cb, error) => {
        const l = { last: null, fire: () => {
          try {
            check(target.kind === 'doc' ? 'get' : 'list', target.kind === 'doc' ? target.path : `${target.path}/x`);
            const s = target.kind === 'doc' ? snapOf(target.path) : found(target);
            const text = JSON.stringify(target.kind === 'doc' ? [s.exists(), s.data()] : s.docs.map((d) => [d.id, d.data()]));
            if (text === l.last) return;
            l.last = text;
            cb(s);
          } catch (e) { listeners.delete(l); if (error) error(e); }
        } };
        call('listen', target.path);
        listeners.add(l);
        setImmediate(() => { if (listeners.has(l)) l.fire(); });
        return () => { listeners.delete(l); };
      },
    };
  }
  return { forUser, fs, docs, put, log, refused, clock };
}
