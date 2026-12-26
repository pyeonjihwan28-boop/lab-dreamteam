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
          const holds = { '>': (a, b) => a > b, '<': (a, b) => a < b, '<=': (a, b) => a <= b };
          const list = [...rows.entries()].filter(([, v]) => filters.every(([f, op, x]) => holds[op](v[f], x)));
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

test('a round writes this browser\'s heartbeat and tells the count; a hidden tab does not count, one hidden for long does nothing; viewers who may not write only read', async () => {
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
  // hidden for a moment: still there (it writes, and is counted by the others), but nobody looks at its own number
  doc.visibilityState = 'hidden';
  t += 60000;
  const sets = db.log.filter((x) => x[0] === 'set').length;
  await p.beat();
  assert.equal(db.log.filter((x) => x[0] === 'set').length, sets + 1, 'a tab hidden for a moment keeps its heartbeat');
  assert.equal(db.rows.get(p.id).t, t);
  assert.equal(counts.length, 1);
  // hidden for longer than the grace: no write, the heartbeat goes, nothing is asked
  t += P.PRESENCE_HIDDEN_MS;
  await p.beat();
  assert.equal(db.log.filter((x) => x[0] === 'set').length, sets + 1, 'a tab hidden for long writes nothing');
  assert.equal(db.rows.has(p.id), false, 'and its heartbeat is taken away');
  assert.equal(counts.length, 1);
  // shown again: back with the next round
  doc.visibilityState = 'visible';
  await p.beat();
  assert.equal(db.rows.get(p.id).t, t);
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

test('정확한 인원수 (2026-12-20): 30 s beats counted for 75 s; the store\'s own clock stamps and compares; a hidden tab leaves after the grace', async () => {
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
  let dev = real - 600000;
  const p = P.startPresence({ cloud: async () => ({ db, canWrite: true }), onCount: (n) => counts.push(n), storage: memStorage(), now: () => dev, doc, beatMs: 1e9 });
  await p.beat();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(db.rows.get(p.id).t, real, 'stamped with the store\'s clock, not the wrong device clock');
  assert.equal(counts[counts.length - 1], 2, 'me and the one fresh browser; with the device clock both others would count');
  // the tab is hidden: still counted for PRESENCE_HIDDEN_MS (더 감지잘하게, 2026-12-21), then the heartbeat goes
  assert.equal(P.PRESENCE_HIDDEN_MS, 180000);
  doc.visibilityState = 'hidden';
  listeners.visibilitychange();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(db.rows.has(p.id), true, 'a look at another window is not leaving');
  dev += P.PRESENCE_HIDDEN_MS - 1000;
  await p.beat();
  assert.equal(db.rows.has(p.id), true);
  dev += 1000;
  await p.beat();
  assert.equal(db.rows.has(p.id), false, 'gone once it has been hidden for the whole grace');
  // shown again: back at once
  doc.visibilityState = 'visible';
  listeners.visibilitychange();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(db.rows.has(p.id), true);
  p.stop();
});

test('더 감지잘하게 (2026-12-21): between heartbeats the count alone is asked where the store counts by itself; a round runs as the window comes back', async () => {
  assert.equal(P.PRESENCE_LOOK_MS, 10000, 'the owner\'s rate');
  const base = fakeDb();
  let asks = 0;
  // a store that counts by itself (the Firebase store): where(...).count()
  let no = false;
  const db = { ...base, doc: (path) => ({ ...base.doc(path), set: (v) => (no ? Promise.reject({ code: 'invalid_argument' }) : base.doc(path).set(v)) }), collection(name) {
    const c = base.collection(name);
    const wrap = (q) => ({ ...q, where: (...a) => wrap(q.where(...a)), limit: (n) => wrap(q.limit(n)), async count() { asks += 1; return (await q.get()).docs.length; } });
    return wrap(c);
  } };
  let t = 2e12;
  const counts = [];
  const winL = {};
  const doc = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
  const win = { addEventListener: (k, fn) => { winL[k] = fn; }, removeEventListener() {} };
  const p = P.startPresence({ cloud: async () => ({ db, canWrite: true }), onCount: (n) => counts.push(n), storage: memStorage(), now: () => t, doc, win, beatMs: 1e9 });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(counts, [1]);
  const sets = () => base.log.filter((x) => x[0] === 'set').length;
  const wrote = sets();
  // somebody comes: the next look sees them, with one count and no write
  base.rows.set('pnew0000000000', { t });
  t += 10000;
  const before = asks;
  await p.look();
  assert.deepEqual(counts, [1, 2]);
  assert.equal(asks, before + 1);
  assert.equal(sets(), wrote, 'a look writes nothing');
  // a look right after a round is skipped; a hidden tab does not look
  await p.look();
  assert.equal(asks, before + 1);
  t += 10000; doc.visibilityState = 'hidden';
  await p.look();
  assert.equal(asks, before + 1);
  doc.visibilityState = 'visible';
  // the store's rules refuse this browser's own heartbeat: it still counts itself
  t += P.PRESENCE_FRESH_MS;
  base.rows.set('pnew0000000000', { t });
  no = true;
  await p.beat();
  no = false;
  assert.equal(counts[counts.length - 1], 2, 'the newcomer and me');
  // the window comes back, the network comes back: a whole round (a write) at once
  assert.equal(typeof winL.focus, 'function');
  assert.equal(typeof winL.online, 'function');
  t += 6000;
  winL.focus();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sets(), wrote + 1);
  winL.online();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sets(), wrote + 1, 'not again within five seconds');
  p.stop();
  // a store that does not count by itself is not asked between heartbeats
  const plain = fakeDb();
  const c2 = [];
  const q = P.startPresence({ cloud: async () => ({ db: plain, canWrite: true }), onCount: (n) => c2.push(n), storage: memStorage(), now: () => t, beatMs: 1e9 });
  await new Promise((r) => setTimeout(r, 20));
  t += 20000;
  await q.look();
  assert.deepEqual(c2, [1]);
  q.stop();
});

/**
 * A clock of the test's own under everything (Date.now and the timers), and a store that counts by itself, which can stop
 * answering: how.set / how.count = 'hang' (no answer, as Google's library behaves once the free day is used up: a write goes out when the store is back),
 * 'lost' (no answer, ever) or 'spent' (an error at once).
 */
async function stage(fn) {
  const real = [globalThis.setTimeout, globalThis.setInterval, globalThis.clearTimeout, globalThis.clearInterval, Date.now];
  let at = 3e12, no = 0;
  const jobs = new Map();
  const add = (f, ms, every) => { no += 1; jobs.set(no, { f, at: at + Math.max(0, ms || 0), every, no }); return no; };
  globalThis.setTimeout = (f, ms) => add(f, ms, 0);
  globalThis.setInterval = (f, ms) => add(f, ms, ms);
  globalThis.clearTimeout = globalThis.clearInterval = (h) => { jobs.delete(h); };
  Date.now = () => at;
  const settle = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
  const run = async (ms) => {
    const end = at + ms;
    for (;;) {
      const next = [...jobs.values()].filter((j) => j.at <= end).sort((a, b) => a.at - b.at || a.no - b.no)[0];
      if (!next) break;
      at = Math.max(at, next.at);
      if (next.every) next.at += next.every; else jobs.delete(next.no);
      next.f();
      await settle();
    }
    at = end;
  };
  const rows = new Map(), queue = [], log = [], how = { set: '', count: '' };
  const rowsIn = (fs) => [...rows.values()].filter((v) => fs.every(([op, x]) => ({ '>': v.t > x, '<': v.t < x, '<=': v.t <= x })[op]));
  const op = (kind, work) => {
    log.push([kind, at]);
    if (how[kind] === 'spent') return Promise.reject({ code: 'quota_exceeded' });
    if (how[kind] === 'lost') return new Promise(() => {});
    if (how[kind] === 'hang') return new Promise((r) => { queue.push([kind, () => r(work())]); });
    return new Promise((r) => { setTimeout(() => r(work()), 100); });
  };
  const query = (fs) => ({ where: (f, o, x) => query([...fs, [o, x]]), limit: () => query(fs), get: () => { log.push(['get', at]); return Promise.resolve({ docs: [] }); }, count: () => op('count', () => rowsIn(fs).length) });
  const db = { now: () => at, doc: (path) => ({ set: (v) => op('set', () => { rows.set(path, v); }), delete: () => { rows.delete(path); return Promise.resolve(); } }), collection: () => query([]) };
  const open = [];
  const player = (o = {}) => {
    const x = { shown: undefined, tells: [], view: 'lobby' };
    x.p = P.startPresence({ cloud: async () => ({ db, canWrite: true }), onCount: (n) => { x.shown = n; x.tells.push([at, n]); }, storage: memStorage(), seen: () => x.view === 'lobby', ...o });
    x.go = (v) => { x.view = v; x.p.back(); };
    open.push(x);
    return x;
  };
  const back = (kind) => { how[kind] = ''; for (const [k, f] of queue.splice(0)) { if (k === kind) f(); else queue.push([k, f]); } };
  try { await fn({ run, player, how, back, log, rows, now: () => at }); } finally {
    for (const x of open) x.p.stop();
    [globalThis.setTimeout, globalThis.setInterval, globalThis.clearTimeout, globalThis.clearInterval, Date.now] = real;
  }
}

test('the number is true or not there (2026-12-26): a store that takes no more writes hides it within 75 s, never shows it falling, and it is back when the store is', async () => {
  for (const kind of ['hang', 'lost', 'spent']) {
    await stage(async ({ run, player, how, back, log, now }) => {
      const all = [];
      for (let i = 0; i < 25; i++) { all.push(player()); await run(1300); }
      await run(40000);
      assert.deepEqual([...new Set(all.map((x) => x.shown))], [25], 'everybody sees 25');
      how.set = kind;
      const t0 = now();
      for (const x of all) x.tells.length = 0;
      await run(75000);
      for (const x of all) {
        assert.equal(x.shown, null, `${kind}: hidden within 75 s`);
        assert.ok(x.tells.every(([, n]) => n === 25 || n === null), 'and until then not a number that falls because heartbeats run out');
      }
      await run(3 * 3600e3);
      assert.ok(all.every((x) => x.shown === null), 'hours later too');
      const writes = log.filter(([k, t]) => k === 'set' && t > t0).length;
      if (kind === 'hang') assert.ok(writes <= 25 * 24, `${writes} writes wait for the next day, not one for every beat (${25 * 360})`);
      if (kind === 'hang') { back('set'); await run(5000); } else { how.set = ''; await run(11 * 60000); }
      assert.deepEqual([...new Set(all.map((x) => x.shown))], [25], `${kind}: back`);
    });
  }
});

test('a store that counts no more: the number goes after 75 s, the heartbeat goes on, and nothing is made up from what the browser remembers', async () => {
  for (const kind of ['hang', 'spent']) {
    await stage(async ({ run, player, how, back, log, rows, now }) => {
      const a = player(), b = player();
      await run(50000);
      assert.deepEqual([a.shown, b.shown], [2, 2]);
      how.count = kind;
      log.length = 0;
      await run(74000 - 20000);
      assert.equal(a.shown, 2, 'one answer missed is no reason to hide it');
      await run(21000);
      assert.deepEqual([a.shown, b.shown], [null, null]);
      await run(120000);
      assert.equal(log.filter(([k]) => k === 'get').length, 0, 'the heartbeats are not read in its place');
      assert.ok([...rows.values()].every((v) => now() - v.t < 45000), 'both are still here for everybody whose store answers');
      back('count');
      await run(31000);
      assert.deepEqual([a.shown, b.shown], [2, 2]);
    });
  }
});

test('asked for only where it is seen: no count on another screen, at once on coming back, and never an old one', async () => {
  await stage(async ({ run, player, log, rows, now }) => {
    const a = player();
    await run(61000);
    const inLobby = log.filter(([k]) => k === 'count').length;
    assert.ok(inLobby >= 6 && inLobby <= 8, `every 10 s: ${inLobby}`);
    a.go('draft');
    log.length = 0;
    await run(74000);
    assert.equal(log.filter(([k]) => k === 'count' || k === 'get').length, 0, 'nothing is asked');
    assert.ok(log.filter(([k]) => k === 'set').length >= 2, 'but this player is still counted by the others');
    await run(3000);
    assert.equal(a.shown, null, 'a number from before is not kept for the next visit');
    rows.set('presence/pother0000000', { t: now() });
    a.go('lobby');
    await run(200);
    assert.equal(a.shown, 2);
    const n = log.length;
    a.go('lobby'); a.go('draft'); a.go('lobby');
    await run(300);
    assert.equal(log.length, n, 'a lobby drawn again does not ask again');
    // a store that is slow to start: the lobby is asked again as soon as the beat is through
    const b = player({ cloud: () => new Promise((r) => { setTimeout(() => r(null), 60000); }) });
    await run(1000);
    assert.equal(b.shown, undefined);
  });
});

test('a heartbeat that meets a running count comes two seconds later, so nobody drops out for a minute', async () => {
  await stage(async ({ run, player, how, back, log }) => {
    const a = player();
    await run(25000);
    log.length = 0;
    how.count = 'hang';
    a.p.look();
    a.p.beat(); a.p.beat();
    assert.equal(log.filter(([k]) => k === 'set').length, 0);
    back('count');
    await new Promise((r) => setImmediate(r));
    await run(2100);
    assert.equal(log.filter(([k]) => k === 'set').length, 1, 'once, not once for each');
  });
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
process.exit(failed ? 1 : 0); // a test that failed in the middle leaves its heartbeat running
