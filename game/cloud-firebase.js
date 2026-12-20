// cloud-firebase.js - the shared store of the GitHub Pages copy (the user's "깃허브에서도 실시간 인원 이거 보이게 하고
// 거래소도 되게", then "Firebase 만들기", 2026-12-20).
//
// On claude.ai the page gets `window.claude` (use('db'), use('user')) from the platform. Anywhere else there is
// none, so the visitor count (presence.js) and the 거래소 (trade-net.js) had nothing to talk to. When the owner
// has pasted a Firebase project into firebase-config.js, installFirebaseCloud() signs this browser in
// anonymously and puts a stand-in `window.claude` in place whose db follows the same contract as the
// platform's (tests/fake-db.js states it), on top of Cloud Firestore:
//
//   doc(path)        get() set() update() delete() acquire({ holder, ttlMs, data }) onSnapshot()
//   collection(path) where() orderBy() limit() get() onSnapshot() count() doc(id)
//
// - Only the collections in ALLOWED exist here (market, presence); every other path is refused, so the save
//   itself stays in this browser's localStorage (store.js: "any failure: stay local").
// - A lease (acquire) is a document of its own beside the collection (`market_leases/<id>`), taken in a
//   Firestore transaction: set-if-not-busy, the same holder renews, ttl clamped to 1..600 s, `data` merged into
//   the body with every grant. Its times are the store's: this browser's clock is corrected by what one
//   serverTimestamp() write to `clocks/<uid>` says (a device whose clock is off still agrees with the others).
// - A query that filters on one field and orders by another would need a hand-made index in Firestore: such a
//   query sends only its filters and is sorted and cut here.
// - count() is one aggregate read (getCountFromServer): the visitor count asks every minute from every open
//   game, and reading every heartbeat each time would pass the free plan's daily reads with one class online.
// - The viewer is the anonymous Firebase user of this browser: user.id() = its uid, user.can() = true,
//   user.profiles() = {} (no names here: the 거래소 says "동료").
//
// The Firebase SDK is loaded from Google's CDN only when a config is there and the page has no platform. No
// DOM. Never throws: installFirebaseCloud() answers false and the game stays as it was. firebase-config.js is
// loaded with import() inside a try: a paste that broke that file cannot stop the game from starting.


export const FIREBASE_SDK_VERSION = '13.5.1';
export const ALLOWED = Object.freeze(['market', 'presence']);
export const LEASE_SUFFIX = '_leases';
export const CLOCK_COLLECTION = 'clocks';

const SEG_RE = /^[A-Za-z0-9_\-.~:@+]+$/;
const OPS = new Set(['==', '!=', '<', '<=', '>', '>=', 'in', 'not-in', 'array-contains']);
const isPlain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const jsonCopy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

function deepFreeze(x) {
  if (x && typeof x === 'object') {
    for (const k of Object.keys(x)) deepFreeze(x[k]);
    Object.freeze(x);
  }
  return x;
}

function parsePath(path, kind) {
  if (typeof path !== 'string' || path === '') throw new TypeError(`${kind} path must be a non-empty string`);
  const segs = path.split('/');
  for (const s of segs) {
    if (!SEG_RE.test(s) || s === '.' || s === '..' || s.length > 200) throw new TypeError(`bad path segment "${s}"`);
  }
  const even = segs.length % 2 === 0;
  if (kind === 'doc' && !even) throw new TypeError('a document path needs an even number of segments');
  if (kind === 'collection' && even) throw new TypeError('a collection path needs an odd number of segments');
  return segs;
}

/** A Firestore error (or anything thrown) as the contract's { code, message }. */
export function dbErrorOf(e) {
  if (e instanceof TypeError) return e;
  let code = '';
  try { code = String((e && e.code) || ''); } catch { code = ''; }
  code = code.replace(/^firestore\//, '').replace(/-/g, '_');
  const map = {
    permission_denied: 'invalid_argument', // the rules refused it: nothing was written
    unauthenticated: 'invalid_argument',
    not_found: 'invalid_argument',         // update() of a document that is not there
    resource_exhausted: 'quota_exceeded',
    deadline_exceeded: 'timeout',
    aborted: 'unavailable',
    failed_precondition: 'unavailable',
    cancelled: 'unavailable',
    internal: 'unavailable',
    unknown: 'unavailable',
  };
  const out = map[code] || (code === 'invalid_argument' || code === 'unavailable' || code === 'quota_exceeded' || code === 'timeout' ? code : 'unavailable');
  let message = '';
  try { message = String((e && e.message) || out); } catch { message = out; }
  return { code: out, message };
}

/** { a: { b: 1 }, c: [1] } -> { 'a.b': 1, c: [1] }: updateDoc merges nested objects only by dotted paths. */
export function flatten(patch, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(patch)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (isPlain(v) && Object.keys(v).length > 0) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

const fieldOf = (data, field) => {
  let cur = data;
  for (const k of String(field).split('.')) {
    if (!isPlain(cur) || !Object.prototype.hasOwnProperty.call(cur, k)) return undefined;
    cur = cur[k];
  }
  return cur;
};

/** The contract's order: by the field (a missing one last), then by document id. */
function sortRows(rows, order) {
  const dir = order && order.dir === 'desc' ? -1 : 1;
  return rows.slice().sort((a, b) => {
    if (order) {
      const x = fieldOf(a.data, order.field);
      const y = fieldOf(b.data, order.field);
      if (x === undefined && y !== undefined) return 1;
      if (y === undefined && x !== undefined) return -1;
      if (x !== undefined && y !== undefined && x !== y) return (x < y ? -1 : 1) * dir;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * The db over Firestore. `sdk` holds the modular functions (doc, collection, getDoc, setDoc, updateDoc,
 * deleteDoc, runTransaction, query, where, orderBy, limit, getDocs, onSnapshot, getCountFromServer), `fs` the
 * Firestore instance, `serverNow()` the store's time in ms.
 */
export function createFirestoreDb({ sdk, fs, serverNow, allowed = ALLOWED }) {
  const now = typeof serverNow === 'function' ? serverNow : () => Date.now();
  const refuse = (segs) => {
    if (!allowed.includes(segs[0])) throw { code: 'invalid_argument', message: `"${segs[0]}" is not kept in this store` };
  };
  const wrap = async (fn) => {
    try { return await fn(); } catch (e) { throw dbErrorOf(e); }
  };

  const docSnap = (s) => {
    let exists = false;
    try { exists = typeof s.exists === 'function' ? s.exists() === true : s.exists === true; } catch { exists = false; }
    let body;
    try { body = exists ? deepFreeze(jsonCopy(s.data())) : undefined; } catch { body = undefined; }
    const md = s.metadata || {};
    return Object.freeze({
      id: String(s.id),
      exists,
      data: () => body,
      metadata: Object.freeze({ fromCache: md.fromCache === true, hasPendingWrites: md.hasPendingWrites === true }),
    });
  };
  const querySnap = (docs, md = {}) => Object.freeze({
    docs,
    size: docs.length,
    empty: docs.length === 0,
    docChanges: () => docs.map((d, i) => ({ type: 'added', doc: d, oldIndex: -1, newIndex: i })),
    metadata: Object.freeze({ fromCache: md.fromCache === true, hasPendingWrites: md.hasPendingWrites === true }),
  });

  function docRef(path) {
    const segs = parsePath(path, 'doc');
    const ref = () => sdk.doc(fs, path);
    const leasePath = segs.length === 2 ? `${segs[0]}${LEASE_SUFFIX}/${segs[1]}` : null;
    return Object.freeze({
      id: segs[segs.length - 1],
      path,
      get: () => wrap(async () => { refuse(segs); return docSnap(await sdk.getDoc(ref())); }),
      set: (body) => wrap(async () => {
        refuse(segs);
        if (!isPlain(body)) throw new TypeError('set() needs an object');
        await sdk.setDoc(ref(), jsonCopy(body));
      }),
      update: (body) => wrap(async () => {
        refuse(segs);
        if (!isPlain(body)) throw new TypeError('update() needs an object');
        const flat = flatten(jsonCopy(body));
        if (!Object.keys(flat).length) {
          // nothing to change: still a refusal when the document is not there
          const s = await sdk.getDoc(ref());
          if (!(typeof s.exists === 'function' ? s.exists() : s.exists)) throw { code: 'invalid_argument', message: 'update needs an existing document' };
          return;
        }
        await sdk.updateDoc(ref(), flat);
      }),
      delete: () => wrap(async () => { refuse(segs); await sdk.deleteDoc(ref()); }),
      acquire: (options) => wrap(async () => {
        refuse(segs);
        if (!leasePath) throw new TypeError('a lease needs a top-level document');
        const holder = options && options.holder;
        if (typeof holder !== 'string' || holder === '') throw { code: 'invalid_argument', message: 'holder must be a non-empty string' };
        let ttl = Number(options.ttlMs);
        if (!Number.isFinite(ttl) || ttl === 0) ttl = 30000;
        ttl = Math.min(600000, Math.max(1000, ttl));
        const data = options.data === undefined ? undefined : jsonCopy(options.data);
        if (data !== undefined && !isPlain(data)) throw new TypeError('acquire() data needs an object');
        const lease = sdk.doc(fs, leasePath);
        return sdk.runTransaction(fs, async (tx) => {
          const cur = await tx.get(lease);
          const t = Math.floor(now());
          const has = typeof cur.exists === 'function' ? cur.exists() : cur.exists;
          const c = has ? cur.data() || {} : null;
          if (c && Number(c.expiresAt) > t && c.holder !== holder) {
            return { acquired: false, expiresAt: new Date(Number(c.expiresAt)).toISOString() };
          }
          tx.set(lease, { holder, expiresAt: t + ttl });
          if (data !== undefined) tx.set(ref(), data, { merge: true });
          return { acquired: true, version: 0, expiresAt: new Date(t + ttl).toISOString(), holder };
        });
      }),
      onSnapshot: (next, error) => {
        try {
          refuse(segs);
          return sdk.onSnapshot(ref(), (s) => { try { next(docSnap(s)); } catch (e) { console.error(e); } },
            (e) => { if (typeof error === 'function') error(dbErrorOf(e)); });
        } catch (e) {
          Promise.resolve().then(() => { if (typeof error === 'function') error(dbErrorOf(e)); });
          return () => {};
        }
      },
      collection: (sub) => collRef(`${path}/${sub}`),
    });
  }

  function makeQuery(path, segs, wheres, order, lim) {
    // filters on one field and an order on another: Firestore would ask for a hand-made index, so the order
    // (and the limit that depends on it) is applied here
    const local = !!order && wheres.some((w) => w.field !== order.field);
    const build = () => {
      const parts = wheres.map((w) => sdk.where(w.field, w.op, w.value));
      if (order && !local) parts.push(sdk.orderBy(order.field, order.dir));
      if (lim && !local) parts.push(sdk.limit(lim));
      else if (local) parts.push(sdk.limit(1000));
      const coll = sdk.collection(fs, path);
      return parts.length ? sdk.query(coll, ...parts) : coll;
    };
    const shape = (qs) => {
      let rows = (qs.docs || []).map((d) => ({ id: String(d.id), data: d.data(), snap: d }));
      if (local) {
        rows = sortRows(rows, order);
        if (lim) rows = rows.slice(0, lim);
      }
      return querySnap(rows.map((r) => docSnap(r.snap)), qs.metadata || {});
    };
    const next = (w, o, l) => makeQuery(path, segs, w, o, l);
    return {
      where: (field, op, value) => {
        if (typeof field !== 'string' || field === '' || !OPS.has(op)) throw new TypeError('bad where()');
        if (wheres.length >= 10) throw new TypeError('at most 10 where() clauses');
        return Object.freeze(next([...wheres, { field, op, value }], order, lim));
      },
      orderBy: (field, dir = 'asc') => {
        if (typeof field !== 'string' || field === '' || order) throw new TypeError('bad orderBy()');
        return Object.freeze(next(wheres, { field, dir: dir === 'desc' ? 'desc' : 'asc' }, lim));
      },
      limit: (n) => {
        if (!Number.isInteger(n) || n < 1 || n > 1000) throw new TypeError('limit() needs 1..1000');
        return Object.freeze(next(wheres, order, n));
      },
      get: () => wrap(async () => { refuse(segs); return shape(await sdk.getDocs(build())); }),
      /** How many documents match (one aggregate read; the limit is not applied). */
      count: () => wrap(async () => {
        refuse(segs);
        const parts = wheres.map((w) => sdk.where(w.field, w.op, w.value));
        const coll = sdk.collection(fs, path);
        const s = await sdk.getCountFromServer(parts.length ? sdk.query(coll, ...parts) : coll);
        const n = Number(s && typeof s.data === 'function' ? s.data().count : NaN);
        if (!Number.isFinite(n)) throw { code: 'unavailable', message: 'no count' };
        return n;
      }),
      onSnapshot: (cb, error) => {
        try {
          refuse(segs);
          return sdk.onSnapshot(build(), (qs) => { try { cb(shape(qs)); } catch (e) { console.error(e); } },
            (e) => { if (typeof error === 'function') error(dbErrorOf(e)); });
        } catch (e) {
          Promise.resolve().then(() => { if (typeof error === 'function') error(dbErrorOf(e)); });
          return () => {};
        }
      },
    };
  }

  function collRef(path) {
    const segs = parsePath(path, 'collection');
    return Object.freeze({
      ...makeQuery(path, segs, [], null, 0),
      path,
      doc: (id) => docRef(`${path}/${id}`),
    });
  }

  return Object.freeze({ doc: docRef, collection: collRef });
}

/**
 * How far the store's clock is from this device's (ms to add to Date.now()): one serverTimestamp() write to
 * `clocks/<uid>` read back. 0 when it cannot be learned.
 */
export async function learnOffset({ sdk, fs, uid, now = () => Date.now() }) {
  try {
    const ref = sdk.doc(fs, `${CLOCK_COLLECTION}/${uid}`);
    const t0 = now();
    await sdk.setDoc(ref, { t: sdk.serverTimestamp() });
    const s = await (typeof sdk.getDocFromServer === 'function' ? sdk.getDocFromServer(ref) : sdk.getDoc(ref));
    const t1 = now();
    const v = s && typeof s.data === 'function' ? (s.data() || {}).t : null;
    const ms = v && typeof v.toMillis === 'function' ? v.toMillis() : Number(v);
    if (!Number.isFinite(ms)) return 0;
    const off = Math.round(ms - (t0 + t1) / 2);
    return Math.abs(off) < 3650 * 24 * 60 * 60 * 1000 ? off : 0;
  } catch {
    return 0;
  }
}

/** The stand-in for window.claude: use('db') / use('user'); every other capability is null. */
export function createFirebaseCloud({ db, uid }) {
  const user = Object.freeze({
    id: async () => uid,
    can: async () => true,
    profiles: async () => ({}),
  });
  return Object.freeze({
    firebase: true,
    use: async (name) => (name === 'db' ? db : name === 'user' ? user : null),
  });
}

const SDK_PARTS = ['app', 'auth', 'firestore'];
const loadModule = (url) => import(url);

async function loadSdk(version) {
  const [app, auth, firestore] = await Promise.all(SDK_PARTS.map((p) => loadModule(`https://www.gstatic.com/firebasejs/${version}/firebase-${p}.js`)));
  return { ...firestore, ...auth, ...app };
}

const validConfig = (c) => isPlain(c) && typeof c.apiKey === 'string' && c.apiKey !== '' && typeof c.projectId === 'string' && c.projectId !== ''
  && typeof c.appId === 'string' && c.appId !== '';

let installing = null;

/**
 * Puts the Firebase stand-in at `win.claude` when the page has no platform and firebase-config.js holds a
 * project. Resolves true when it is in place (within timeoutMs), false otherwise; never rejects. One attempt
 * per page (`again` is for the tests).
 */
async function readConfig() {
  try {
    const m = await import('./firebase-config.js');
    return m && m.FIREBASE_CONFIG ? m.FIREBASE_CONFIG : null;
  } catch (e) {
    console.warn('[firebase] firebase-config.js could not be read', e);
    return null;
  }
}

export function installFirebaseCloud({ win = typeof window !== 'undefined' ? window : null, config, sdk = null, timeoutMs = 8000, again = false } = {}) {
  if (installing && !again) return installing;
  installing = (async () => {
    try {
      if (!win || (win.claude && typeof win.claude.use === 'function')) return false;
      const cfg = config === undefined ? await readConfig() : config;
      if (!validConfig(cfg)) return false;
      const work = (async () => {
        const S = sdk || await loadSdk(FIREBASE_SDK_VERSION);
        const fbApp = S.initializeApp(cfg);
        const auth = S.getAuth(fbApp);
        if (typeof auth.authStateReady === 'function') await auth.authStateReady();
        let u = auth.currentUser;
        if (!u) u = (await S.signInAnonymously(auth)).user;
        const uid = u && typeof u.uid === 'string' ? u.uid : '';
        if (!uid) return false;
        const fs = S.getFirestore(fbApp);
        const off = await learnOffset({ sdk: S, fs, uid });
        const db = createFirestoreDb({ sdk: S, fs, serverNow: () => Date.now() + off });
        if (win.claude && typeof win.claude.use === 'function') return false; // the platform came meanwhile
        win.claude = createFirebaseCloud({ db, uid });
        return true;
      })();
      const timeout = new Promise((resolve) => { setTimeout(() => resolve(false), timeoutMs); });
      return await Promise.race([work.catch((e) => { console.warn('[firebase]', e); return false; }), timeout]);
    } catch (e) {
      console.warn('[firebase]', e);
      return false;
    }
  })();
  return installing;
}
