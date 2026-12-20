// node tests/presence.test.js - game/presence.js: the 실시간 접속자 수 heartbeat against a fake cloud store.
import assert from 'node:assert/strict';
import * as P from '../game/presence.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

/** A tiny stand-in for the page's db: doc(path).set/delete, collection(name).where(...).limit(n).get(). */
function fakeDb({ noWhere = false } = {}) {
  const rows = new Map();
  const log = [];
  const snapOf = (list) => ({ docs: list.map(([id, v]) => ({ id, data: () => ({ ...v }) })) });
  return {
    rows, log,
    doc(path) {
      const [col, id] = path.split('/');
      assert.equal(col, P.PRESENCE_COLLECTION);
      return {
        async set(v) { log.push(['set', id]); rows.set(id, { ...v }); },
        async delete() { log.push(['delete', id]); rows.delete(id); },
      };
    },
    collection(name) {
      assert.equal(name, P.PRESENCE_COLLECTION);
      const q = (filters, lim) => ({
        where(field, op, value) {
          if (noWhere) throw new Error('no where');
          return q([...filters, [field, op, value]], lim);
        },
        limit(n) { return q(filters, n); },
        async get() {
          const list = [...rows.entries()].filter(([, v]) => filters.every(([f, op, x]) => (op === '>' ? v[f] > x : v[f] < x)));
          return snapOf(list.slice(0, lim));
        },
      });
      return q([], Infinity);
    },
  };
}
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('presenceId: a random id kept in the storage, made new when malformed or without storage', () => {
  const st = memStorage();
  const a = P.presenceId(st);
  assert.match(a, /^p[a-z0-9]{12,40}$/);
  assert.equal(P.presenceId(st), a, 'kept');
  st.setItem('lab-dreamteam.presence', '<script>');
  const b = P.presenceId(st);
  assert.notEqual(b, '<script>'); assert.match(b, /^p[a-z0-9]{12,40}$/);
  assert.match(P.presenceId(null), /^p[a-z0-9]{12,40}$/);
  assert.notEqual(P.presenceId(null), P.presenceId(null));
  assert.match(P.presenceId({ getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } }), /^p/);
});

test('countOnline: fresh heartbeats, this browser always once, junk and stale ones left out', () => {
  const now = 1e12;
  const F = P.PRESENCE_FRESH_MS;
  assert.equal(P.countOnline([], now, 'me'), 1);
  assert.equal(P.countOnline(null, now, 'me'), 1);
  assert.equal(P.countOnline([{ id: 'me', t: now }], now, 'me'), 1, 'not counted twice');
  assert.equal(P.countOnline([{ id: 'me', t: now }, { id: 'a', t: now - 1000 }, { id: 'b', t: now - F + 1 }], now, 'me'), 3);
  assert.equal(P.countOnline([{ id: 'a', t: now - F }, { id: 'b', t: now - F - 1 }, { id: 'c', t: now + F + 1 }], now, 'me'), 1, 'stale, or a clock far ahead');
  assert.equal(P.countOnline([{ id: 'a', t: 'x' }, { id: 7, t: now }, null, { id: 'a', t: now }, { id: 'a', t: now }], now, 'me'), 2, 'junk skipped, an id once');
});

test('a round writes this browser\'s heartbeat and tells the count; hidden tabs and viewers who may not write only read', async () => {
  const db = fakeDb();
  let t = 1e12;
  const counts = [];
  db.rows.set('pother0000000', { t: t - 5000 });
  db.rows.set('pold000000000', { t: t - P.PRESENCE_FRESH_MS - 1 });
  const doc = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  const p = P.startPresence({ cloud: async () => ({ db, canWrite: true }), onCount: (n) => counts.push(n), storage: memStorage(), now: () => t, doc, beatMs: 1e9 });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(counts, [2], 'me and the other fresh browser');
  assert.equal(db.rows.get(p.id).t, t);
  // hidden: no write, still a count
  doc.visibilityState = 'hidden';
  t += 60000;
  const sets = db.log.filter((x) => x[0] === 'set').length;
  await p.beat();
  assert.equal(db.log.filter((x) => x[0] === 'set').length, sets, 'a hidden tab writes nothing');
  assert.deepEqual(counts, [2, 2]);
  p.stop();
  assert.equal(db.rows.has(p.id), false, 'leaving removes the heartbeat');
  await p.beat();
  assert.equal(counts.length, 2, 'stopped');

  // a viewer who may not write: counted by itself, never writes or deletes
  const db2 = fakeDb();
  db2.rows.set('pa00000000000', { t });
  db2.rows.set('pb00000000000', { t });
  const c2 = [];
  const v = P.startPresence({ cloud: async () => ({ db: db2, canWrite: false }), onCount: (n) => c2.push(n), storage: memStorage(), now: () => t, beatMs: 1e9 });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(c2, [3]);
  v.stop();
  assert.deepEqual(db2.log, []);
});

test('no cloud hides the count; a store without where() still counts; old heartbeats are swept', async () => {
  const c0 = [];
  const a = P.startPresence({ cloud: async () => null, onCount: (n) => c0.push(n), beatMs: 1e9 });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(c0, [null]);
  a.stop();
  const b = P.startPresence({ cloud: async () => { throw new Error('down'); }, onCount: (n) => c0.push(n), beatMs: 1e9 });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(c0, [null, null]);
  b.stop();

  const t = 1e12;
  const db = fakeDb({ noWhere: true });
  db.rows.set('px00000000000', { t: t - 10 });
  db.rows.set('pstale0000000', { t: t - P.PRESENCE_STALE_MS - 5 });
  const c1 = [];
  const p = P.startPresence({ cloud: async () => ({ db, canWrite: true }), onCount: (n) => c1.push(n), storage: memStorage(), now: () => t, beatMs: 1e9 });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(c1, [2], 'the stale one is not counted');
  p.stop();

  const db3 = fakeDb();
  db3.rows.set('pstale0000000', { t: t - P.PRESENCE_STALE_MS - 5 });
  db3.rows.set('pfresh0000000', { t: t - 10 });
  const q = P.startPresence({ cloud: async () => ({ db: db3, canWrite: true }), onCount() {}, storage: memStorage(), now: () => t, beatMs: 1e9 });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(db3.rows.has('pstale0000000'), false, 'swept');
  assert.equal(db3.rows.has('pfresh0000000'), true);
  q.stop();
});

test('정확한 인원수 (2026-12-20): 30 s beats counted for 75 s; the store\'s own clock stamps and compares; a hidden tab leaves at once', async () => {
  assert.equal(P.PRESENCE_BEAT_MS, 30000);
  assert.equal(P.PRESENCE_FRESH_MS, 75000);
  // this device's clock is ten minutes behind; the store's clock (db.now) is right
  const real = 1_800_000_000_000;
  const db = fakeDb();
  db.now = () => real;
  db.rows.set('pother00000000', { t: real - 20000 });                       // another browser, 20 s ago by the store's clock
  db.rows.set('pgone000000000', { t: real - P.PRESENCE_FRESH_MS - 1 });     // left a moment too long ago
  const counts = [];
  const listeners = {};
  const doc = { visibilityState: 'visible', addEventListener: (t, fn) => { listeners[t] = fn; }, removeEventListener() {} };
  const p = P.startPresence({ cloud: async () => ({ db, canWrite: true }), onCount: (n) => counts.push(n), storage: memStorage(), now: () => real - 600000, doc, beatMs: 1e9 });
  await p.beat();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(db.rows.get(p.id).t, real, 'stamped with the store\'s clock, not the wrong device clock');
  assert.equal(counts[counts.length - 1], 2, 'me and the one fresh browser; with the device clock both others would count');
  // the tab is hidden: the heartbeat is taken away at once
  doc.visibilityState = 'hidden';
  listeners.visibilitychange();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(db.rows.has(p.id), false, 'gone the moment the tab is hidden');
  // shown again: back at once
  doc.visibilityState = 'visible';
  listeners.visibilitychange();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(db.rows.has(p.id), true);
  p.stop();
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}`);
    console.log(err && err.stack ? err.stack.split('\n').slice(0, 10).join('\n') : err);
  }
}
console.log(`\npresence.test.js: ${tests.length - failed}/${tests.length} tests passed`);
if (failed) process.exitCode = 1;
