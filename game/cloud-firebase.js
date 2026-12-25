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
// - Only the collections in ALLOWED exist here (market, presence, profiles: the accounts' profile documents,
//   profile.js, inbox: `inbox/<account>/items/<id>`, the 우편함 of inbox.js, and chat: `chat/<account>`, the lobby's
//   전체 채팅 of world.js); every other path is refused, so the save
//   itself stays in this browser's localStorage (store.js: "any failure: stay local").
// - A lease (acquire) is a document of its own beside the collection (`market_leases/<id>`), taken in a
//   Firestore transaction: set-if-not-busy, the same holder renews, ttl clamped to 1..600 s, `data` merged into
//   the body with every grant. Its times are the store's: this browser's clock is corrected by what one
//   serverTimestamp() write to `clocks/<uid>` says (a device whose clock is off still agrees with the others).
//   A stored end further ahead than LEASE_TTL_MAX was not written by the game and holds nothing.
// - A query that filters on one field and orders by another would need a hand-made index in Firestore: such a
//   query sends only its filters and is sorted and cut here.
// - count() is one aggregate read (getCountFromServer): the visitor count asks every ten seconds from every game
//   in sight, and reading every heartbeat each time would pass the free plan's daily reads with one class online.
// - The viewer is the anonymous Firebase user of this browser: user.id() = its uid, user.can() = true,
//   user.profiles() = {} (no names here: the 거래소 says "동료").
//
// The Firebase SDK is loaded from Google's CDN only when a config is there and the page has no platform. No
// DOM. Never throws: installFirebaseCloud() answers false and the game stays as it was. firebase-config.js is
// loaded with import() inside a try: a paste that broke that file cannot stop the game from starting.


export const FIREBASE_SDK_VERSION = '13.5.1';
export const ALLOWED = Object.freeze(['market', 'presence', 'profiles', 'inbox', 'chat']);   // chat: the lobby's 전체 채팅 (world.js)
export const LEASE_SUFFIX = '_leases';
export const CLOCK_COLLECTION = 'clocks';
/** The longest a lease can run (ms). */
export const LEASE_TTL_MAX = 600000;
/** Told to the page (an event on window) when the store comes, which may be long after the game has started. */
export const CLOUD_EVENT = 'ldt:cloud';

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
        ttl = Math.min(LEASE_TTL_MAX, Math.max(1000, ttl));
        const data = options.data === undefined ? undefined : jsonCopy(options.data);
        if (data !== undefined && !isPlain(data)) throw new TypeError('acquire() data needs an object');
        const lease = sdk.doc(fs, leasePath);
        let others = false;   // the lease document is somebody else's
        try {
          return await sdk.runTransaction(fs, async (tx) => {
            const cur = await tx.get(lease);
            const t = Math.floor(now());
            const has = typeof cur.exists === 'function' ? cur.exists() : cur.exists;
            const c = has ? cur.data() || {} : null;
            const until = c ? Number(c.expiresAt) : NaN;
            others = !!c && c.holder !== holder;
            // an end nobody's game could have written (years ahead) must not freeze the document
            if (others && until > t && until <= t + LEASE_TTL_MAX) return { acquired: false, expiresAt: new Date(until).toISOString() };
            tx.set(lease, { holder, expiresAt: t + ttl });
            if (data !== undefined) tx.set(ref(), data, { merge: true });
            return { acquired: true, version: 0, expiresAt: new Date(t + ttl).toISOString(), holder };
          });
        } catch (e) {
          // The Rules hand over a lease only once it is over by the server's clock. Refused there: this browser's idea
          // of that clock runs a little ahead, so the lease is busy - which must not read as "may not write at all".
          if (others && codeOf(e) === 'permission-denied') return { acquired: false, expiresAt: new Date(Math.floor(now()) + 1000).toISOString() };
          throw e;
        }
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

  // now(): the store's own time in ms (this device's clock + the learned offset), for readers that compare times
  // written by many devices (presence.js: the 실시간 접속자 수)
  return Object.freeze({ doc: docRef, collection: collRef, now: () => Math.floor(now()) });
}

/** A promise held to `ms`: `late` when it has not settled by then (the timer is cleared either way). */
function withLimit(promise, ms, late) {
  if (!(ms > 0)) return promise;
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(late), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** An error's code as a short word ('auth/admin-restricted-operation', 'permission-denied', 'error'). */
function codeOf(e) {
  let c = '';
  try { c = String((e && (e.code || e.name)) || ''); } catch { c = ''; }
  return (c || 'error').replace(/^firestore\//, '').slice(0, 80);
}

/**
 * How far the store's clock is from this device's (ms to add to Date.now()): one serverTimestamp() write to
 * `clocks/<uid>` read back. 0 when it cannot be learned (refused, unreachable, or not answered within
 * timeoutMs: a write to a store that is not there waits for ever); onError(code) says why. onLate() = the answer
 * that was given up came after all: the store can be asked again.
 */
export async function learnOffset({ sdk, fs, uid, now = () => Date.now(), timeoutMs = 0, onError = null, onLate = null }) {
  const say = (code) => { try { if (typeof onError === 'function') onError(code); } catch { /* ignore */ } };
  const LATE = {};
  const work = (async () => {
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
    } catch (e) {
      say(codeOf(e));
      return 0;
    }
  })();
  const r = await withLimit(work, timeoutMs, LATE);
  if (r === LATE) {
    say('timeout');
    if (typeof onLate === 'function') work.then(() => onLate()).catch(() => {});
    return 0;
  }
  return r;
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
let attempt = 0; // the status belongs to the newest attempt only
let lastTry = -Infinity;

// Where the start stands, so the game can say why the visitor count and the 거래소 are closed (the user's
// "안 되는 게 있어요" / "접속자수 안보임", 2026-12-20: the page showed nothing, and the reason was in the console only).
// configured = a project is pasted; ok = the stand-in is in place; stage = the step reached ('sdk' loading
// Google's files, 'signin' the anonymous sign-in, 'store' the first Firestore write, 'done'); code = why the
// start stopped ('' while it runs or worked, 'timeout', or the SDK's error code); store = why the first
// Firestore write failed ('' when it worked).
const status = { configured: false, ok: false, busy: false, stage: 'idle', code: '', store: '' };

export function firebaseStatus() { return { ...status }; }

/**
 * What is wrong with the Firebase project, or null (no project pasted, still starting, or working).
 * { kind, code }: kind = 'anon-off' (Anonymous sign-in is not enabled), 'rules' (Firestore Rules refuse),
 * 'store' (Firestore does not answer), 'sdk' (Google's files did not load), 'key' (the config is refused),
 * 'timeout', 'other'.
 */
export function firebaseProblem() {
  if (!status.configured) return null;
  const code = status.code;
  if (!status.ok) {
    if (!code) return null; // still starting
    if (code === 'timeout') return { kind: status.stage === 'store' ? 'store' : 'timeout', code };
    if (status.stage === 'sdk') return { kind: 'sdk', code };
    if (/admin-restricted-operation|operation-not-allowed/.test(code)) return { kind: 'anon-off', code };
    if (/api-key|app-not-authorized|unauthorized-domain|requests-from-referer|configuration-not-found|invalid-app/.test(code)) return { kind: 'key', code };
    if (/store-away/.test(code)) return { kind: 'away', code };
    if (/network-request-failed/.test(code)) return { kind: 'timeout', code };
    return { kind: 'other', code };
  }
  if (status.store === 'permission-denied' || status.store === 'unauthenticated') return { kind: 'rules', code: status.store };
  if (status.store) return { kind: 'store', code: status.store };
  return null;
}

const PROBLEM_TEXT = {
  'anon-off': ['Firebase 익명 로그인이 꺼져 있어요', 'Firebase 콘솔의 Authentication > 로그인 방법(Sign-in method)에서 익명(Anonymous)을 켜면 접속자 수와 거래소가 열려요. 게임 주인이 켤 수 있어요.'],
  rules: ['Firestore 규칙이 막고 있어요', 'Firebase 콘솔의 Firestore Database > 규칙(Rules)에 게임용 규칙을 붙여 넣고 게시하면 접속자 수와 거래소가 열려요. 게임 주인이 바꿀 수 있어요.'],
  store: ['Firestore가 대답하지 않아요', 'Firebase 콘솔에 Firestore Database가 만들어져 있는지 확인해 주세요. 만들어져 있다면 잠시 후 다시 연결해 보세요.'],
  sdk: ['Firebase를 불러오지 못했어요', '인터넷 연결이나 광고 차단 프로그램이 막았을 수 있어요. 잠시 후 다시 연결해 보세요.'],
  key: ['Firebase 설정값이 맞지 않아요', 'firebase-config.js에 붙여 넣은 설정이 Firebase 콘솔에 보이는 것과 같은지 확인해 주세요. 게임 주인이 바꿀 수 있어요.'],
  timeout: ['Firebase 연결이 너무 오래 걸려요', '인터넷 연결을 확인하고 다시 연결해 보세요.'],
  away: ['저장된 계정을 읽지 못했어요', '브라우저가 저장 공간을 열지 못했어요. 새 계정을 만들지 않고 기다리고 있어요. 다시 연결하거나 브라우저를 껐다 켜 주세요.'],
  other: ['Firebase에 연결하지 못했어요', '잠시 후 다시 연결해 보세요.'],
};

/** The problem in the player's words: { title, text, why } ('' strings when there is none). */
export function firebaseProblemText(problem = firebaseProblem()) {
  if (!problem) return { title: '', text: '', why: '' };
  const [title, text] = PROBLEM_TEXT[problem.kind] || PROBLEM_TEXT.other;
  return { title, text, why: problem.code && problem.code !== 'timeout' ? `오류 코드: ${problem.code}` : '' };
}

async function readConfig() {
  try {
    const m = await import('./firebase-config.js');
    return m && m.FIREBASE_CONFIG ? m.FIREBASE_CONFIG : null;
  } catch (e) {
    console.warn('[firebase] firebase-config.js could not be read', e);
    return null;
  }
}

/** Is the page served by this computer itself (a test, a preview)? Such copies left accounts in the 순위표 (2026-12-23). */
export const onThisPC = (loc) => /^(localhost|127(\.\d+){3}|\[?::1\]?|0\.0\.0\.0|.+\.(test|localhost))$/i.test(String((loc && loc.hostname) || ''));

// One browser, one account (the user's "똑같은 계정이 2개인 문제", 2026-12-25: the 순위표 showed one save under two account ids).
// The SDK keeps the account in the browser's own store (IndexedDB). When that store does not open at the start, the SDK finds
// nobody; a new sign-in then makes a second account, and the first one stays in the 순위표 when the store opens again next time.
// So the page notes which account it had, and a browser that had one is asked again before a new one is made.
export const ACCOUNT_KEY = 'lab-dreamteam-account-v1';
/** So many visits in a row without the store before a new account is made after all: a browser may have lost it for good. */
const AWAY_VISITS = 4;
const noteOf = (win) => { try { const n = JSON.parse(win.localStorage.getItem(ACCOUNT_KEY)); return isPlain(n) && typeof n.uid === 'string' && n.uid ? n : null; } catch { return null; } };
const note = (win, uid, away = 0) => { try { win.localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ uid, away })); } catch { /* it cannot be noted: as before */ } };

/** Does the browser's store open at all? true as well where that cannot be asked. */
function storeOpens(win, ms = 1500) {
  let idb = null;
  try { idb = win.indexedDB; } catch { return Promise.resolve(false); }
  if (!idb || typeof idb.open !== 'function') return Promise.resolve(true);
  return new Promise((done) => {
    const t = setTimeout(() => done(false), ms), end = (ok) => { clearTimeout(t); done(ok); };
    try { const r = idb.open('lab-dreamteam-probe', 1); r.onsuccess = () => { try { r.result.close(); } catch { /* closed */ } end(true); }; r.onerror = () => end(false); } catch { end(false); }
  });
}

/** The account of this browser: { u, fbApp }. A new one only where there was none, or where it is gone although the store opens. */
async function accountOf({ S, cfg, fbApp, win, waitMs }) {
  let app = fbApp;
  const look = async () => { const auth = S.getAuth(app); if (typeof auth.authStateReady === 'function') await auth.authStateReady(); return auth; };
  const work = async () => {
    let auth = await look();
    const had = noteOf(win);
    for (let i = 0; had && !auth.currentUser && i < 3; i++) {
      await new Promise((r) => setTimeout(r, waitMs * (i + 1)));
      // the SDK looks into the store only when its app begins, so it begins again
      if (!auth.currentUser && typeof S.deleteApp === 'function') { await S.deleteApp(app); app = S.initializeApp(cfg); auth = await look(); }
    }
    if (!auth.currentUser && had && (Number(had.away) || 0) < AWAY_VISITS && !(await storeOpens(win))) {
      note(win, had.uid, (Number(had.away) || 0) + 1);
      throw { code: 'auth/store-away' };
    }
    const u = auth.currentUser || (await S.signInAnonymously(auth)).user;
    if (u && typeof u.uid === 'string' && u.uid) note(win, u.uid);
    return { u, fbApp: app };
  };
  // two tabs opened at once: the second waits, and then finds the account of the first
  let locks = null;
  try { locks = win.navigator && win.navigator.locks; } catch { locks = null; }
  return locks && typeof locks.request === 'function' ? locks.request('lab-dreamteam-account', work) : work();
}

/**
 * Puts the Firebase stand-in at `win.claude` when the page has no platform and firebase-config.js holds a
 * project. Resolves true when it is in place (within timeoutMs), false otherwise; never rejects. The same
 * promise is given back until `again` (retryFirebaseCloud) asks for a new attempt. A start that was only slow
 * still finishes in the background: firebaseStatus().ok turns true and the next lookup finds the stand-in.
 */
export function installFirebaseCloud({ win = typeof window !== 'undefined' ? window : null, config, sdk = null, timeoutMs = 8000, storeMs = 4000, accountWaitMs = 450, again = false } = {}) {
  if (installing && !again) return installing;
  lastTry = Date.now();
  const no = ++attempt;
  const mine = (async () => {
    const current = () => attempt === no;
    const set = (patch) => { if (current()) Object.assign(status, patch); };
    try {
      if (!win || (win.claude && typeof win.claude.use === 'function')) return false;
      if (win.location && win.location.protocol === 'file:') return false;   // a file on a disk has no shared store (SPEC 1), even one built --with-firebase
      if (onThisPC(win.location)) return false;   // a copy served on this computer is a test: it never signs in to the players' store
      const cfg = config === undefined ? await readConfig() : config;
      if (!validConfig(cfg)) { set({ configured: false, ok: false, stage: 'idle', code: '', store: '' }); return false; }
      set({ configured: true, ok: false, busy: true, stage: 'sdk', code: '', store: '' });
      const LATE = {};
      const work = (async () => {
        const S = sdk || await loadSdk(FIREBASE_SDK_VERSION);
        set({ stage: 'signin' });
        // a second attempt on this page finds the app of the first one (initializeApp twice would throw)
        const apps = typeof S.getApps === 'function' ? S.getApps() : [];
        let fbApp = apps && apps.length ? apps[0] : S.initializeApp(cfg);
        const got = await accountOf({ S, cfg, fbApp, win, waitMs: accountWaitMs });
        fbApp = got.fbApp;
        const uid = got.u && typeof got.u.uid === 'string' ? got.u.uid : '';
        if (!uid) throw { code: 'auth/no-user' };
        set({ stage: 'store' });
        const fs = S.getFirestore(fbApp);
        let storeCode = '';
        let off = 0;
        let again = 2;
        // The Rules and the other browsers go by the store's clock. A store too slow for storeMs does not hold the start
        // back: the game begins with this device's clock and asks again once the store has answered (its first answer
        // took too long to tell the time by).
        const learn = async () => {
          storeCode = '';
          const ms = await learnOffset({ sdk: S, fs, uid, timeoutMs: storeMs, onError: (c) => { storeCode = c; }, onLate: () => { if (again-- > 0) learn(); } });
          if (storeCode !== 'timeout') off = ms;
          if (status.ok) set({ store: storeCode });
        };
        await learn();
        const db = createFirestoreDb({ sdk: S, fs, serverNow: () => Date.now() + off });
        if (win.claude && typeof win.claude.use === 'function') return false; // the platform came meanwhile
        win.claude = createFirebaseCloud({ db, uid });
        set({ ok: true, stage: 'done', code: '', store: storeCode });
        try { win.dispatchEvent(new Event(CLOUD_EVENT)); } catch { /* not a page */ }
        return true;
      })();
      const r = await withLimit(work.catch((e) => {
        console.warn('[firebase]', e);
        set({ ok: false, code: codeOf(e) });
        return false;
      }), timeoutMs, LATE);
      if (r === LATE) {
        if (!status.ok) set({ code: 'timeout' });
        return false;
      }
      return r;
    } catch (e) {
      console.warn('[firebase]', e);
      set({ ok: false, code: codeOf(e) });
      return false;
    } finally {
      set({ busy: false });
    }
  })();
  installing = mine;
  return installing;
}

/**
 * A new attempt after one that failed (the 거래소's 다시 연결, the lobby's notice, the visitor count's round):
 * true at once while the stand-in is in place, the running attempt while one runs, false without a new attempt
 * when the last one began less than minGapMs ago.
 */
export function retryFirebaseCloud({ minGapMs = 0, ...opts } = {}) {
  if (status.ok) return Promise.resolve(true);
  if (installing && status.busy) return installing;
  if (installing && Date.now() - lastTry < minGapMs) return Promise.resolve(false);
  return installFirebaseCloud({ ...opts, again: !!installing });
}
