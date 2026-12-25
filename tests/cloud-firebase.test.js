// node tests/cloud-firebase.test.js - game/cloud-firebase.js: the shared store of the GitHub Pages copy.
// The Firebase SDK is not loaded here: a small stand-in below behaves like the modular Firestore functions the
// adapter calls (documents, dotted-path updates, merges, transactions, queries that REFUSE a filter on one field
// with an order on another - the "needs an index" error of the real one - listeners, the count aggregate, server
// timestamps). The tests check the adapter against the contract the game's code was written for
// (tests/fake-db.js states it), then run the real 거래소 protocol (trade-net.js) and the visitor count
// (presence.js) through two browsers on one stand-in project.
import assert from 'node:assert/strict';
import * as F from '../game/cloud-firebase.js';
import * as T from '../game/trade-net.js';
import * as P from '../game/presence.js';
import * as W from '../game/world.js';

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try { await fn(); passed += 1; console.log(`ok   ${name}`); } catch (e) { failed += 1; console.log(`FAIL ${name}`); console.log(e); }
}
const clone = (x) => JSON.parse(JSON.stringify(x));
const isPlain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const tick = () => new Promise((r) => setImmediate(r));

// ---------------------------------------------------------------------------------------------------------
// The stand-in SDK
// ---------------------------------------------------------------------------------------------------------
const STAMP = { __serverTimestamp: true };

function makeProject({ clock = { t: 1_700_000_000_000 } } = {}) {
  const docs = new Map();          // path -> data
  const listeners = new Set();
  const log = [];                  // every call that reaches the "server"
  let failNext = null;             // { code } thrown by the next server call
  const fs = { project: true };
  const hit = (name, path) => {
    log.push([name, path]);
    if (failNext) { const e = failNext; failNext = null; throw Object.assign(new Error(e.code), { code: e.code }); }
  };
  const resolve = (v) => {
    if (v === STAMP) return { toMillis: () => clock.t };
    if (Array.isArray(v)) return v.map(resolve);
    if (isPlain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)]));
    if (v === undefined) throw Object.assign(new Error('undefined is not a Firestore value'), { code: 'invalid-argument' });
    return v;
  };
  const merge = (a, b) => {
    const out = { ...(isPlain(a) ? a : {}) };
    for (const [k, v] of Object.entries(b)) out[k] = isPlain(v) && !('toMillis' in v) ? merge(out[k], v) : v;
    return out;
  };
  const snapOf = (path) => {
    const has = docs.has(path);
    const data = has ? docs.get(path) : undefined;
    return {
      id: path.split('/').pop(),
      exists: () => has,
      data: () => (has ? (function copy(v) { return Array.isArray(v) ? v.map(copy) : isPlain(v) && !('toMillis' in v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copy(x)])) : v; })(data) : undefined),
      metadata: { fromCache: false, hasPendingWrites: false },
    };
  };
  const notify = () => { for (const l of [...listeners]) setImmediate(() => { if (listeners.has(l)) l.fire(); }); };
  const write = (path, data) => { docs.set(path, data); notify(); };
  const get = (data, field) => field.split('.').reduce((c, k) => (isPlain(c) ? c[k] : undefined), data);
  const test1 = (v, op, x) => {
    if (v === undefined) return false;
    switch (op) {
      case '==': return v === x;
      case '!=': return v !== x;
      case '<': return v < x;
      case '<=': return v <= x;
      case '>': return v > x;
      case '>=': return v >= x;
      case 'in': return Array.isArray(x) && x.includes(v);
      case 'not-in': return Array.isArray(x) && !x.includes(v);
      case 'array-contains': return Array.isArray(v) && v.includes(x);
      default: throw new Error(`op ${op}`);
    }
  };
  const run = (q) => {
    const parts = q.parts || [];
    const wheres = parts.filter((p) => p.t === 'where');
    const order = parts.find((p) => p.t === 'orderBy') || null;
    const lim = parts.find((p) => p.t === 'limit') || null;
    // the real Firestore: a filter on one field and an order on another needs a composite index
    if (order && wheres.some((w) => w.field !== order.field)) {
      throw Object.assign(new Error('The query requires an index'), { code: 'failed-precondition' });
    }
    let rows = [...docs.entries()].filter(([p]) => p.startsWith(`${q.path}/`) && p.split('/').length === q.path.split('/').length + 1);
    rows = rows.filter(([, d]) => wheres.every((w) => test1(get(d, w.field), w.op, w.value)));
    if (order) {
      rows = rows.filter(([, d]) => get(d, order.field) !== undefined); // the real one leaves out a missing field
      rows.sort((a, b) => { const x = get(a[1], order.field); const y = get(b[1], order.field); return (x < y ? -1 : x > y ? 1 : 0) * (order.dir === 'desc' ? -1 : 1); });
    } else {
      rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    }
    if (lim) rows = rows.slice(0, lim.n);
    return rows;
  };
  const qsOf = (q) => { const rows = run(q); return { docs: rows.map(([p]) => snapOf(p)), size: rows.length, empty: !rows.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] }; };

  const sdk = {
    initializeApp: (config) => ({ config }),
    getAuth: () => ({ currentUser: null, authStateReady: async () => {} }),
    signInAnonymously: async () => { hit('signIn', ''); return { user: { uid: sdk.nextUid } }; },
    nextUid: 'anon1',
    getFirestore: () => fs,
    serverTimestamp: () => STAMP,
    doc: (f, path) => { assert.equal(f, fs); return { kind: 'doc', path }; },
    collection: (f, path) => { assert.equal(f, fs); return { kind: 'coll', path, parts: [] }; },
    query: (coll, ...parts) => ({ kind: 'coll', path: coll.path, parts: [...coll.parts, ...parts] }),
    where: (field, op, value) => ({ t: 'where', field, op, value }),
    orderBy: (field, dir = 'asc') => ({ t: 'orderBy', field, dir }),
    limit: (n) => ({ t: 'limit', n }),
    getDoc: async (ref) => { hit('getDoc', ref.path); return snapOf(ref.path); },
    getDocFromServer: async (ref) => { hit('getDocFromServer', ref.path); return snapOf(ref.path); },
    setDoc: async (ref, data, opts) => { hit('setDoc', ref.path); write(ref.path, opts && opts.merge ? merge(docs.get(ref.path), resolve(data)) : resolve(data)); },
    updateDoc: async (ref, flat) => {
      hit('updateDoc', ref.path);
      if (!docs.has(ref.path)) throw Object.assign(new Error('No document to update'), { code: 'not-found' });
      const cur = clone(docs.get(ref.path));
      for (const [k, v] of Object.entries(flat)) {
        const keys = k.split('.');
        let o = cur;
        for (const key of keys.slice(0, -1)) { if (!isPlain(o[key])) o[key] = {}; o = o[key]; }
        o[keys[keys.length - 1]] = resolve(v);
      }
      write(ref.path, cur);
    },
    deleteDoc: async (ref) => { hit('deleteDoc', ref.path); docs.delete(ref.path); notify(); },
    runTransaction: async (f, fn) => {
      hit('runTransaction', '');
      const queue = [];
      const tx = {
        get: async (ref) => snapOf(ref.path),
        set: (ref, data, opts) => { queue.push([ref.path, data, opts]); },
      };
      const out = await fn(tx);
      for (const [path, data, opts] of queue) docs.set(path, opts && opts.merge ? merge(docs.get(path), resolve(data)) : resolve(data));
      if (queue.length) notify();
      return out;
    },
    getDocs: async (q) => { hit('getDocs', q.path); return qsOf(q); },
    getCountFromServer: async (q) => { hit('count', q.path); return { data: () => ({ count: run(q).length }) }; },
    onSnapshot: (target, next, error) => {
      const l = {
        fire: () => {
          try { next(target.kind === 'doc' ? snapOf(target.path) : qsOf(target)); } catch (e) { if (error) error(e); }
        },
      };
      listeners.add(l);
      setImmediate(() => { if (listeners.has(l)) l.fire(); });
      return () => { listeners.delete(l); };
    },
  };
  return { sdk, fs, docs, log, clock, fail: (code) => { failNext = { code }; } };
}

const dbOf = (pr, off = 0) => F.createFirestoreDb({ sdk: pr.sdk, fs: pr.fs, serverNow: () => pr.clock.t + off });
const rejects = async (p, code) => {
  try { await p; } catch (e) { assert.equal(e && e.code, code, `expected ${code}, got ${e && (e.code || e.message)}`); return; }
  assert.fail(`expected a rejection with ${code}`);
};

// ---------------------------------------------------------------------------------------------------------

await test('documents: get / set / update / delete follow the contract', async () => {
  const pr = makeProject();
  const db = dbOf(pr);
  const ref = db.doc('market/o1');
  let s = await ref.get();
  assert.deepEqual([s.id, s.exists, s.data(), s.metadata.fromCache, s.metadata.hasPendingWrites], ['o1', false, undefined, false, false]);
  await rejects(ref.update({ a: 1 }), 'invalid_argument'); // update needs an existing document
  await ref.set({ status: 'open', give: { card: 'A', coins: 0 }, tags: [1, 2], drop: undefined });
  s = await ref.get();
  assert.equal(s.exists, true, 'exists is a boolean, as the game reads it');
  assert.deepEqual(s.data(), { status: 'open', give: { card: 'A', coins: 0 }, tags: [1, 2] });
  assert.ok(Object.isFrozen(s.data()) && Object.isFrozen(s.data().give));
  await ref.update({ status: 'taken', give: { coins: 5 }, tags: [3] });
  assert.deepEqual((await ref.get()).data(), { status: 'taken', give: { card: 'A', coins: 5 }, tags: [3] }, 'nested objects merge, arrays replace');
  await ref.set({ only: 1 });
  assert.deepEqual((await ref.get()).data(), { only: 1 }, 'set replaces the whole document');
  await ref.delete();
  await ref.delete();
  assert.equal((await ref.get()).exists, false);
  assert.throws(() => db.doc('market'), TypeError);
  assert.throws(() => db.collection('market/x'), TypeError);
  assert.throws(() => db.doc('market/a b'), TypeError);
});

await test('only the market and the heartbeats live here: every other path is refused, nothing is sent', async () => {
  const pr = makeProject();
  const db = dbOf(pr);
  const save = db.doc('data/users/anon1/save'); // store.js's cloud save: stays in the browser
  await rejects(save.get(), 'invalid_argument');
  await rejects(save.set({ rev: 1 }), 'invalid_argument');
  await rejects(db.collection('secrets').get(), 'invalid_argument');
  assert.deepEqual(pr.log, []);
});

await test('errors come back as the contract\'s codes', async () => {
  const pr = makeProject();
  const db = dbOf(pr);
  const ref = db.doc('market/o1');
  for (const [given, want] of [['permission-denied', 'invalid_argument'], ['resource-exhausted', 'quota_exceeded'], ['unavailable', 'unavailable'],
    ['deadline-exceeded', 'timeout'], ['aborted', 'unavailable'], ['something-new', 'unavailable']]) {
    pr.fail(given);
    await rejects(ref.set({ a: 1 }), want);
  }
  assert.deepEqual(F.dbErrorOf({ code: 'firestore/not-found', message: 'x' }), { code: 'invalid_argument', message: 'x' });
  assert.deepEqual(F.flatten({ a: { b: { c: 1 }, d: [1] }, e: {}, f: null }), { 'a.b.c': 1, 'a.d': [1], e: {}, f: null });
});

await test('acquire: a lease beside the document - busy for another holder, renewed by the same one, over when its time is', async () => {
  const pr = makeProject();
  const a = dbOf(pr);
  const b = dbOf(pr, 0);
  const t = pr.clock.t;
  let r = await a.doc('market/o1').acquire({ holder: 'h1', ttlMs: 5000 });
  assert.deepEqual(r, { acquired: true, version: 0, expiresAt: new Date(t + 5000).toISOString(), holder: 'h1' });
  assert.equal((await a.doc('market/o1').get()).exists, false, 'a lease does not create the document');
  assert.deepEqual(pr.docs.get('market_leases/o1'), { holder: 'h1', expiresAt: t + 5000 });
  r = await b.doc('market/o1').acquire({ holder: 'h2', ttlMs: 5000 });
  assert.deepEqual(r, { acquired: false, expiresAt: new Date(t + 5000).toISOString() });
  pr.clock.t += 1000;
  r = await a.doc('market/o1').acquire({ holder: 'h1', ttlMs: 100 });   // renew; the ttl is at least 1 s
  assert.equal(r.expiresAt, new Date(t + 1000 + 1000).toISOString());
  pr.clock.t += 1001;
  r = await b.doc('market/o1').acquire({ holder: 'h2', ttlMs: 0, data: { status: 'open', give: { coins: 1 } } }); // 0 -> 30 s
  assert.equal(r.acquired, true);
  assert.equal(r.expiresAt, new Date(pr.clock.t + 30000).toISOString());
  assert.deepEqual((await b.doc('market/o1').get()).data(), { status: 'open', give: { coins: 1 } }, 'data is merged into the body with the grant');
  r = await b.doc('market/o1').acquire({ holder: 'h2', ttlMs: 9e9, data: { give: { card: 'A' } } });
  assert.equal(r.expiresAt, new Date(pr.clock.t + 600000).toISOString(), 'at most 10 minutes');
  assert.deepEqual((await b.doc('market/o1').get()).data(), { status: 'open', give: { coins: 1, card: 'A' } });
  await rejects(a.doc('market/o1').acquire({ holder: '' }), 'invalid_argument');
});

await test('acquire uses the store\'s clock: a browser whose own clock is hours off agrees with the others', async () => {
  const pr = makeProject();
  const off = await F.learnOffset({ sdk: pr.sdk, fs: pr.fs, uid: 'anon1', now: () => pr.clock.t - 3 * 3600 * 1000 });
  assert.equal(off, 3 * 3600 * 1000);
  assert.ok(pr.docs.has('clocks/anon1'));
  pr.fail('permission-denied');
  assert.equal(await F.learnOffset({ sdk: pr.sdk, fs: pr.fs, uid: 'anon1', now: () => pr.clock.t }), 0, 'no clock document: this device\'s clock is used');
});

await test('queries: a filter with an order on another field never reaches Firestore as one (no hand-made index)', async () => {
  const pr = makeProject();
  const db = dbOf(pr);
  const rows = [['a', 'open', 30], ['b', 'done', 40], ['c', 'open', 10], ['d', 'open', 20], ['e', 'open', undefined]];
  for (const [id, status, createdAt] of rows) await db.doc(`market/${id}`).set(createdAt === undefined ? { status } : { status, createdAt });
  // the 거래소's three queries
  let qs = await db.collection('market').where('status', '==', 'open').orderBy('createdAt', 'desc').limit(2).get();
  assert.deepEqual(qs.docs.map((d) => d.id), ['a', 'd'], 'sorted and cut here');
  assert.deepEqual([qs.size, qs.empty, qs.metadata.fromCache], [2, false, false]);
  qs = await db.collection('market').where('status', '==', 'open').orderBy('createdAt', 'asc').get();
  assert.deepEqual(qs.docs.map((d) => d.id), ['c', 'd', 'a', 'e'], 'a missing field sorts last');
  qs = await db.collection('market').orderBy('createdAt', 'desc').limit(3).get();
  assert.deepEqual(qs.docs.map((d) => d.id), ['b', 'a', 'd'], 'an order alone is the store\'s');
  qs = await db.collection('market').where('status', '==', 'done').limit(5).get();
  assert.deepEqual(qs.docs.map((d) => d.data()), [{ status: 'done', createdAt: 40 }]);
  assert.equal(await db.collection('market').where('status', '==', 'open').count(), 4);
  assert.equal(pr.log.filter(([n]) => n === 'count').length, 1, 'one aggregate read');
  assert.throws(() => db.collection('market').where('a', 'like', 1), TypeError);
  assert.throws(() => db.collection('market').limit(0), TypeError);
});

await test('onSnapshot: the market feed arrives in the contract\'s shape and stops when asked', async () => {
  const pr = makeProject();
  const db = dbOf(pr);
  const seen = [];
  const stop = db.collection('market').orderBy('createdAt', 'desc').limit(10).onSnapshot((qs) => { seen.push(qs.docs.map((d) => `${d.id}:${d.exists}`)); });
  await tick(); await tick();
  await db.doc('market/x').set({ createdAt: 1 });
  await tick(); await tick();
  stop();
  await db.doc('market/y').set({ createdAt: 2 });
  await tick(); await tick();
  assert.deepEqual(seen, [[], ['x:true']]);
  const errs = [];
  db.collection('nope').onSnapshot(() => {}, (e) => errs.push(e.code));
  await tick();
  assert.deepEqual(errs, ['invalid_argument']);
});

await test('install: only without a platform and with a project; then window.claude answers db and user', async () => {
  const pr = makeProject();
  const config = { apiKey: 'k', projectId: 'p', appId: 'a' };
  const withPlatform = { claude: { use: async () => null } };
  assert.equal(await F.installFirebaseCloud({ win: withPlatform, config, sdk: pr.sdk, again: true }), false);
  assert.equal(await F.installFirebaseCloud({ win: {}, config: null, sdk: pr.sdk, again: true }), false);
  assert.equal(await F.installFirebaseCloud({ win: {}, config: { apiKey: 'k' }, sdk: pr.sdk, again: true }), false);
  // the one-file version opened from a disk, even when it was built with the project in it
  const onDisk = { location: { protocol: 'file:' } };
  assert.equal(await F.installFirebaseCloud({ win: onDisk, config, sdk: pr.sdk, again: true }), false);
  assert.equal(onDisk.claude, undefined);
  // a copy served by this computer (every test, every preview) never signs in to the players' store (2026-12-23)
  for (const hostname of ['127.0.0.1', 'localhost', '[::1]', 'game.test']) {
    const here = { location: { protocol: 'http:', hostname } };
    assert.equal(await F.installFirebaseCloud({ win: here, config, sdk: pr.sdk, again: true }), false, hostname);
    assert.equal(here.claude, undefined);
  }
  assert.ok(!F.onThisPC({ hostname: 'pyeonjihwan28-boop.github.io' }) && !F.onThisPC({ hostname: '127.example.com' }));
  assert.equal(F.firebaseProblem(), null, 'and that is no fault to report');
  assert.deepEqual(pr.log, [], 'nothing was asked of Firebase');
  const win = { location: { protocol: 'https:', hostname: 'pyeonjihwan28-boop.github.io' } };
  pr.sdk.nextUid = 'anon7';
  assert.equal(await F.installFirebaseCloud({ win, config, sdk: pr.sdk, again: true }), true);
  assert.equal(win.claude.firebase, true);
  const db = await win.claude.use('db');
  const user = await win.claude.use('user');
  assert.equal(await win.claude.use('downloads'), null);
  assert.deepEqual([await user.id(), await user.can('data.write'), await user.profiles(['x'])], ['anon7', true, {}]);
  await db.doc('presence/p1').set({ t: 1 });
  assert.deepEqual(pr.docs.get('presence/p1'), { t: 1 });
  // a failing sign-in: the game stays as it was
  const pr2 = makeProject();
  pr2.fail('unavailable');
  const win2 = {};
  assert.equal(await F.installFirebaseCloud({ win: win2, config, sdk: pr2.sdk, again: true }), false);
  assert.equal(win2.claude, undefined);
  // the config file is the owner's (empty as shipped, their project once pasted): it loads either way
  const cfgFile = (await import('../game/firebase-config.js')).FIREBASE_CONFIG;
  assert.ok(cfgFile === null || (typeof cfgFile === 'object' && typeof cfgFile.projectId === 'string'));
});

await test('status: the game can say why Firebase did not start, and a later attempt works', async () => {
  const config = { apiKey: 'k', projectId: 'p', appId: 'a' };
  // no project pasted: nothing is wrong
  assert.equal(await F.installFirebaseCloud({ win: {}, config: null, again: true }), false);
  assert.equal(F.firebaseStatus().configured, false);
  assert.equal(F.firebaseProblem(), null);
  assert.deepEqual(F.firebaseProblemText(), { title: '', text: '', why: '' });
  // Anonymous sign-in is not enabled in the console (what the SDK throws then)
  const pr = makeProject();
  let anon = false;
  let apps = [];
  let inits = 0;
  pr.sdk.getApps = () => apps;
  pr.sdk.initializeApp = (c) => { inits += 1; const a = { config: c }; apps = [a]; return a; };
  pr.sdk.signInAnonymously = async () => {
    if (!anon) throw Object.assign(new Error('Firebase: Error (auth/admin-restricted-operation).'), { code: 'auth/admin-restricted-operation' });
    return { user: { uid: 'anon9' } };
  };
  const win = {};
  assert.equal(await F.installFirebaseCloud({ win, config, sdk: pr.sdk, again: true }), false);
  assert.equal(win.claude, undefined);
  let st = F.firebaseStatus();
  assert.deepEqual([st.configured, st.ok, st.busy, st.stage, st.code], [true, false, false, 'signin', 'auth/admin-restricted-operation']);
  assert.deepEqual(F.firebaseProblem(), { kind: 'anon-off', code: 'auth/admin-restricted-operation' });
  const tx = F.firebaseProblemText();
  assert.match(tx.title, /익명 로그인/);
  assert.match(tx.text, /Authentication/);
  assert.equal(tx.why, '오류 코드: auth/admin-restricted-operation');
  // too soon for another attempt: nothing is asked
  assert.equal(await F.retryFirebaseCloud({ win, config, sdk: pr.sdk, minGapMs: 60000 }), false);
  assert.equal(inits, 1);
  // the owner enables it: the next attempt is in place, with the app of the first attempt
  anon = true;
  assert.equal(await F.retryFirebaseCloud({ win, config, sdk: pr.sdk }), true);
  assert.equal(inits, 1, 'initializeApp is not called twice on one page');
  assert.equal(win.claude.firebase, true);
  assert.equal(F.firebaseProblem(), null);
  assert.equal(await F.retryFirebaseCloud({ win, config, sdk: pr.sdk }), true, 'in place: no new attempt');
  // the rules refuse the first write: the stand-in is in place, and the game can name the rules
  const pr3 = makeProject();
  pr3.sdk.setDoc = async () => { throw Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }); };
  const win3 = {};
  assert.equal(await F.installFirebaseCloud({ win: win3, config, sdk: pr3.sdk, again: true }), true);
  assert.deepEqual(F.firebaseProblem(), { kind: 'rules', code: 'permission-denied' });
  assert.match(F.firebaseProblemText().title, /규칙/);
  // a store that never answers does not hold the start back
  const pr4 = makeProject();
  pr4.sdk.setDoc = () => new Promise(() => {});
  const win4 = {};
  assert.equal(await F.installFirebaseCloud({ win: win4, config, sdk: pr4.sdk, storeMs: 20, again: true }), true);
  assert.equal(win4.claude.firebase, true);
  assert.deepEqual(F.firebaseProblem(), { kind: 'store', code: 'timeout' });
  // Google's files do not load
  const win5 = {};
  assert.equal(await F.installFirebaseCloud({ win: win5, config, sdk: { get initializeApp() { throw new TypeError('x'); } }, again: true }), false);
  assert.equal(F.firebaseProblem().kind, 'other');
  // a start that is only slow says so, then finishes in the background
  const pr6 = makeProject();
  let letIn = null;
  pr6.sdk.signInAnonymously = () => new Promise((res) => { letIn = () => res({ user: { uid: 'slow1' } }); });
  const win6 = {};
  assert.equal(await F.installFirebaseCloud({ win: win6, config, sdk: pr6.sdk, timeoutMs: 20, again: true }), false);
  assert.deepEqual(F.firebaseProblem(), { kind: 'timeout', code: 'timeout' });
  letIn();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(win6.claude.firebase, true);
  assert.equal(F.firebaseProblem(), null);
});

await test('one browser, one account: a store that does not open for a moment never makes a second one (2026-12-25)', async () => {
  const config = { apiKey: 'k', projectId: 'p', appId: 'a' };
  const page = (idb) => { const m = new Map(); return { localStorage: { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }, indexedDB: { open() { const r = { result: { close() {} } }; setTimeout(() => (idb.on ? r.onsuccess() : r.onerror()), 0); return r; } }, m }; };
  // the SDK as it is: it looks into the store when its app begins, and never again
  const make = (disk, idb) => { const pr = makeProject(), S = { ...pr.sdk }, st = { ups: 0, apps: [] }; S.getApps = () => st.apps;
    S.initializeApp = (c) => { const a = { config: c, user: idb.on ? disk.user : null }; st.apps = [a]; return a; }; S.deleteApp = async () => { st.apps = []; };
    S.getAuth = (a) => ({ get currentUser() { return a.user; }, authStateReady: async () => {}, a });
    S.signInAnonymously = async (auth) => { st.ups += 1; auth.a.user = { uid: `new${st.ups}` }; if (idb.on) disk.user = auth.a.user; return { user: auth.a.user }; }; return { S, st }; };
  const go = (win, S) => { delete win.claude; return F.installFirebaseCloud({ win, config, sdk: S, accountWaitMs: 5, again: true }); };
  const disk = { user: null }, idb = { on: true }, win = page(idb), uid = async () => (await win.claude.use('db')) && JSON.parse(win.m.get(F.ACCOUNT_KEY)).uid;
  let g = make(disk, idb); assert.equal(await go(win, g.S), true); assert.equal(g.st.ups, 1); assert.equal(await uid(), 'new1');
  // away for a moment: found on the second look
  g = make(disk, idb); idb.on = false; setTimeout(() => { idb.on = true; }, 8); assert.equal(await go(win, g.S), true); assert.equal(g.st.ups, 0, 'no second account'); assert.equal(await uid(), 'new1');
  // away the whole visit: no account is made, the game says why; next time he is himself again
  g = make(disk, idb); idb.on = false; assert.equal(await go(win, g.S), false); assert.equal(g.st.ups, 0); assert.equal(win.claude, undefined); assert.equal(F.firebaseProblem().kind, 'away'); assert.match(F.firebaseProblemText().title, /계정/);
  g = make(disk, idb); idb.on = true; assert.equal(await go(win, g.S), true); assert.equal(g.st.ups, 0); assert.equal(await uid(), 'new1');
  // a browser that has lost its store for good gets a new one after some visits; one whose store opens and is empty gets it at once
  idb.on = false; let n = 0; for (; n < 9; n++) { g = make(disk, idb); if (await go(win, g.S)) break; } assert.equal(n, 4); assert.equal(g.st.ups, 1);
  idb.on = true; disk.user = null; g = make(disk, idb); assert.equal(await go(win, g.S), true); assert.equal(g.st.ups, 1);
  // two tabs at once: one after the other
  let tail = Promise.resolve(); const locks = { request: (_k, fn) => (tail = tail.then(fn)) }; win.navigator = { locks }; g = make(disk, idb); assert.equal(await go(win, g.S), true); assert.equal(g.st.ups, 0);
});

// ---- the game's own modules over the adapter -----------------------------------------------------------------

const A = 'KH01-0';
const bank = {
  has(save, it) {
    if (it.coins > save.coins) return { ok: false, reason: '코인이 부족해요' };
    if (it.card && (save.cards[it.card] || 0) < 1) return { ok: false, reason: '카드가 없어요' };
    return { ok: true };
  },
  take(save, it) {
    const h = bank.has(save, it);
    if (!h.ok) throw new Error(h.reason);
    save.coins -= it.coins;
    if (it.card) { save.cards[it.card] -= 1; if (!save.cards[it.card]) delete save.cards[it.card]; }
  },
  give(save, it) {
    save.coins += it.coins;
    if (it.card) save.cards[it.card] = (save.cards[it.card] || 0) + 1;
  },
};

function player(pr, uid, save) {
  const s = { ...save, trade: T.emptyLedger() };
  let seed = uid.length;
  const net = T.createTradeNet({
    db: dbOf(pr), uid, now: () => pr.clock.t, mono: () => pr.clock.t, bank, ledger: (x) => x.trade, commit: () => {}, timeoutMs: 200, tabId: 'a',
    rng: () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; },
    sleep: async (ms) => { pr.clock.t += ms; await tick(); },
    priceRange: () => ({ min: 100, max: 900 }),
  });
  return { uid, save: s, net };
}

await test('거래소 over the adapter: a sale is posted, listed, bought, paid out, and a second one is taken back', async () => {
  const pr = makeProject();
  const alice = player(pr, 'alice', { coins: 0, cards: { [A]: 2 } });
  const bob = player(pr, 'bob', { coins: 1000, cards: {} });
  const refused = await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: null, coins: 5000 });
  assert.deepEqual([refused.ok, refused.reason], [false, T.REASONS.priceRange]);
  const posted = await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: null, coins: 500 });
  assert.equal(posted.ok, true, posted.reason);
  assert.deepEqual(alice.save.cards, { [A]: 1 }, 'the card is in escrow');
  const doc = pr.docs.get(`market/${posted.offer.id}`);
  assert.deepEqual([doc.status, doc.seller, doc.want], ['open', 'alice', { card: null, coins: 500 }]);

  const open = await bob.net.listOpen();
  assert.equal(open.ok, true, open.reason);
  assert.deepEqual(open.offers.map((o) => o.id), [posted.offer.id]);
  assert.equal((await alice.net.acceptOffer(alice.save, posted.offer.id)).reason, T.REASONS.own);
  const bought = await bob.net.acceptOffer(bob.save, posted.offer.id);
  assert.equal(bought.ok, true, bought.reason);
  assert.deepEqual([bob.save.coins, bob.save.cards], [500, { [A]: 1 }]);
  assert.equal(pr.docs.get(`market/${posted.offer.id}`).status, 'taken');

  const paid = await alice.net.settle(alice.save);
  assert.equal(paid.ok, true, paid.reason);
  assert.deepEqual(paid.events.map((e) => e.type), ['sold']);
  assert.equal(alice.save.coins, 500);
  assert.equal(pr.docs.get(`market/${posted.offer.id}`).status, 'done');

  const second = await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: null, coins: 900 });
  assert.equal(second.ok, true, second.reason);
  const mine = await alice.net.listMine();
  assert.ok(mine.ok && mine.offers.some((o) => o.id === second.offer.id && o.status === 'open'));
  const back = await alice.net.cancelOffer(alice.save, second.offer.id);
  assert.equal(back.ok, true, back.reason);
  assert.deepEqual(alice.save.cards, { [A]: 1 });
  // every card and coin exists exactly once
  assert.equal(alice.save.coins + bob.save.coins, 1000);
  assert.equal((alice.save.cards[A] || 0) + (bob.save.cards[A] || 0), 2);
  assert.equal(alice.net.pendingCount(alice.save) + bob.net.pendingCount(bob.save), 0);
});

await test('거래소 over the adapter: two buyers at once - one gets the card, the other keeps the coins', async () => {
  const pr = makeProject();
  const alice = player(pr, 'alice', { coins: 0, cards: { [A]: 1 } });
  const bob = player(pr, 'bob', { coins: 600, cards: {} });
  const carol = player(pr, 'carol', { coins: 600, cards: {} });
  const posted = await alice.net.postOffer(alice.save, { card: A, coins: 0 }, { card: null, coins: 400 });
  assert.equal(posted.ok, true, posted.reason);
  const [r1, r2] = await Promise.all([bob.net.acceptOffer(bob.save, posted.offer.id), carol.net.acceptOffer(carol.save, posted.offer.id)]);
  await bob.net.reconcile(bob.save);
  await carol.net.reconcile(carol.save);
  await alice.net.settle(alice.save);
  assert.equal([r1, r2].filter((r) => r.ok).length, 1, `${r1.reason} / ${r2.reason}`);
  assert.equal(alice.save.coins + bob.save.coins + carol.save.coins, 1200);
  assert.equal((bob.save.cards[A] || 0) + (carol.save.cards[A] || 0), 1);
  assert.equal(alice.save.coins, 400);
});

await test('전체 채팅 over the adapter: the chat collection is kept, two browsers see each other\'s lines live', async () => {
  assert.ok(F.ALLOWED.includes(W.WORLD_COLLECTION), 'the store keeps the chat collection');
  const pr = makeProject();
  const mk = (uid) => W.createWorld({ cloud: async () => ({ db: dbOf(pr), uid, canWrite: true }), now: () => pr.clock.t, retryQuickMs: 20, retryMs: 40 });
  const a = mk('acct-a');
  const b = mk('acct-b');
  const seenA = []; const seenB = [];
  const stopA = a.watch((s) => seenA.push(s));
  const stopB = b.watch((s) => seenB.push(s));
  await tick(); await tick();
  assert.equal(seenA[seenA.length - 1].ok, true, 'the watch opens on an empty collection');
  assert.equal((await a.say('안녕', '가람')).ok, true);
  await tick(); await tick();
  const last = seenB[seenB.length - 1];
  assert.equal(last.ok, true);
  assert.deepEqual(W.mergeLines(last.docs).map((l) => `${l.name}:${l.text}`), ['가람:안녕']);
  stopA(); stopB();
});

await test('접속자 수 over the adapter: each browser writes its heartbeat and asks the store for one count', async () => {
  const pr = makeProject();
  const counts = { a: [], b: [] };
  const mk = (k) => {
    const mem = new Map();
    const storage = { getItem: (key) => (mem.has(key) ? mem.get(key) : null), setItem: (key, v) => { mem.set(key, String(v)); } };
    return P.startPresence({ cloud: async () => ({ db: dbOf(pr), canWrite: true }), onCount: (n) => counts[k].push(n), storage, now: () => pr.clock.t, beatMs: 999999 });
  };
  const a = mk('a');
  await a.beat(); await tick();
  const b = mk('b');
  await b.beat(); await tick();
  await a.beat();
  assert.deepEqual([counts.a[counts.a.length - 1], counts.b[counts.b.length - 1]], [2, 2]);
  assert.equal(pr.log.filter(([n, p]) => n === 'getDocs' && p === 'presence').length <= 2, true, 'the heartbeats are counted, not read (the sweep aside)');
  assert.ok(pr.log.filter(([n]) => n === 'count').length >= 3);
  pr.clock.t += P.PRESENCE_FRESH_MS + 1;
  await a.beat();
  assert.equal(counts.a[counts.a.length - 1], 1, 'a heartbeat that is not renewed stops counting');
  a.stop(); b.stop();
});

console.log(`\ncloud-firebase.test.js: ${passed} tests passed${failed ? `, ${failed} FAILED` : ''}`);
if (failed) process.exitCode = 1;
