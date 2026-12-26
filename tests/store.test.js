// node tests/store.test.js - store.js where a player can lose progress: two tabs of one browser (F04, F47), the copy made
// before a new version runs, a save that cannot be read. (The save sync with the cloud, the trade lock and the 거래소 on
// top of them are in tests/logic.test.js.)
import assert from 'node:assert/strict';
import { createStore, SAVE_KEY, BACKUP_ID } from '../game/store.js';
import * as L from '../game/logic.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clone = (x) => JSON.parse(JSON.stringify(x));

/**
 * A browser with one localStorage and its tabs. A write by one tab waits as a storage event for every other tab until
 * deliver() (a real browser sends it a moment later too). A tab does what app.js does: it takes a newer save over on
 * the event and when store.save() refuses, and never writes for that.
 */
function browser(text = null) {
  const m = new Map();
  const br = { m, tabs: [], queue: [], writes: 0, now: null, full: null };
  const ls = {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (br.full && br.full(k)) throw new Error('QuotaExceededError');
      m.set(k, String(v));
      if (k === SAVE_KEY) br.writes += 1;
      for (const t of br.tabs) if (t !== br.now) br.queue.push([t, k]);
    },
    removeItem: (k) => { m.delete(k); },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true, writable: true });
  globalThis.window = {};
  if (text !== null) m.set(SAVE_KEY, text);
  br.stored = () => JSON.parse(m.get(SAVE_KEY));
  br.open = (o = {}) => {
    const t = { refused: 0, taken: 0 };
    const as = (fn) => { const was = br.now; br.now = t; try { return fn(); } finally { br.now = was; } };
    t.as = as;
    t.store = createStore({ lockTtlMs: 5000, lockBeatMs: 1000, ...o });
    t.save = as(() => t.store.load());
    t.sync = () => as(() => { const n = t.store.adoptOtherTab(); if (!n) return false; t.save = n; t.taken += 1; return true; });
    t.store.onNewer(() => { t.refused += 1; t.sync(); });
    t.commit = (change = () => {}) => as(() => { const s = t.save; change(s); t.store.save(s); return t.save === s; });
    br.tabs.push(t);
    return t;
  };
  // hands every waiting event over; returns how many were about the save (a loop would never end)
  br.deliver = (max = 200) => {
    let n = 0;
    while (br.queue.length && n < max) { const [t, k] = br.queue.shift(); if (k === SAVE_KEY) { t.sync(); n += 1; } }
    return n;
  };
  return br;
}
const saved = (over = {}) => JSON.stringify(Object.assign(L.newSave(), { rev: 7, savedAt: 1000 }, over));

test('two visible windows: one commit is one write, the other window takes it over, and that is all', () => {
  const br = browser(saved({ coins: 500 }));
  const a = br.open(), b = br.open();
  br.queue.length = 0; br.writes = 0;
  assert.equal(a.commit((s) => { s.coins += 100; }), true);
  assert.equal(br.deliver(), 1, 'one event, nothing after it');
  assert.deepEqual([br.writes, a.save.coins, b.save.coins, a.save.rev, b.save.rev], [1, 600, 600, 8, 8]);
  // the other way round
  assert.equal(b.commit((s) => { s.coins += 1; }), true);
  assert.equal(br.deliver(), 1);
  assert.deepEqual([br.writes, a.save.coins, a.save.rev, br.stored().coins, br.stored().rev], [2, 601, 9, 601, 9]);
  assert.deepEqual([a.refused, b.refused], [0, 0]);
});

test('a tab that has not heard of the newer save cannot write over it: it takes it over (one kick per result, F04; a hidden tab\'s commit, F47)', () => {
  const br = browser(saved({ coins: 500 }));
  const a = br.open(), b = br.open();
  a.commit((s) => { s.coins -= 76; s.daily = { last: '2026-12-22', streak: 1 }; });
  a.commit((s) => { s.coins += 1000; });
  // b still holds rev 7 and commits before its storage events came
  assert.equal(b.commit((s) => { s.coins += 152; }), false, 'refused');
  assert.deepEqual([b.refused, b.save.coins, b.save.rev, br.stored().coins, br.stored().rev, br.stored().daily.streak], [1, 1424, 9, 1424, 9, 1]);
  assert.equal(br.deliver(), 2, 'the late events change nothing');
  assert.equal(b.taken, 1);
  // done again on the newer save it counts
  assert.equal(b.commit((s) => { s.coins += 152; }), true);
  br.deliver();
  assert.deepEqual([a.save.coins, b.save.coins, br.stored().rev], [1576, 1576, 10]);
});

test('without a listener save() just says no and leaves both saves as they are', () => {
  const br = browser(saved({ coins: 500 }));
  const a = br.open(), b = br.open();
  b.store.onNewer(null);
  a.commit((s) => { s.coins = 1; });
  const before = b.save.rev;
  assert.equal(b.as(() => b.store.save(b.save)), false);
  assert.deepEqual([b.save.rev, br.stored().coins], [before, 1]);
});

test('hundreds of commits in two tabs with late events: the stored rev only grows and no stored coin is ever lost', () => {
  // a small seeded generator, so a failure can be repeated
  for (let seed = 1; seed <= 12; seed++) {
    let x = seed * 7919;
    const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
    const br = browser(saved({ coins: 0 }));
    const tabs = [br.open(), br.open(), br.open()];
    br.queue.length = 0;
    let sum = 0, rev = 7, no = 0;
    for (let i = 0; i < 300; i++) {
      const t = tabs[Math.floor(rnd() * tabs.length)];
      const n = 1 + Math.floor(rnd() * 9);
      if (t.commit((s) => { s.coins += n; })) sum += n; else no += 1;
      const now = br.stored();
      assert.ok(now.rev >= rev, 'the stored rev never goes back');
      assert.equal(now.coins, sum, 'every commit that was stored counts, no other');
      rev = now.rev;
      if (rnd() < 0.4) { const w = br.queue.shift(); if (w) w[0].sync(); }
      if (rnd() < 0.1) br.deliver();
    }
    assert.ok(no > 0, 'the late events did collide');
    assert.ok(br.deliver(5000) < 5000, 'it comes to rest');
    for (const t of tabs) assert.equal(t.save.coins, sum);
  }
});

test('a stored save that is not newer than what this tab holds is no news (a tab of an older version writes one), and the next commit puts mine back', () => {
  const br = browser(saved({ coins: 500 }));
  const a = br.open();
  a.commit((s) => { s.coins = 800; }); // rev 8
  for (const rev of [5, 8]) {
    br.m.set(SAVE_KEY, saved({ rev, coins: 300 }));
    assert.equal(a.store.otherTabSave(), null, `rev ${rev}`);
    assert.equal(a.sync(), false);
    assert.equal(a.save.coins, 800);
  }
  assert.equal(a.commit(), true);
  assert.deepEqual([br.stored().coins, br.stored().rev], [800, 9]);
  // nor is one that is behind what was taken over from another tab
  const b = br.open();
  for (const coins of [850, 900]) { a.commit((s) => { s.coins = coins; }); br.deliver(); }
  assert.deepEqual([b.taken, b.save.rev], [2, 11]);
  br.m.set(SAVE_KEY, saved({ rev: 10, coins: 300 }));
  assert.equal(b.sync(), false);
  assert.equal(b.commit(), true);
  br.deliver();
  assert.deepEqual([br.stored().coins, a.save.coins], [900, 900]);
  // junk in the key is nothing to take over either
  br.m.set(SAVE_KEY, '{broken');
  assert.equal(a.sync(), false);
  assert.equal(a.commit(), true);
  assert.equal(br.stored().coins, 900);
});

test('the 거래소 on top of it: the holder of the lock commits, a tab that is behind does not, and a tab that took the newer save over does', () => {
  const br = browser(saved({ coins: 500 }));
  const a = br.open(), b = br.open();
  try {
    assert.deepEqual(a.as(() => a.store.tradeLock.acquire()), { ok: true, newer: null });
    a.save.coins = 900;
    a.as(() => a.store.tradeCommit(a.save));
    assert.equal(b.as(() => b.store.tradeLock.acquire()).ok, false, 'one tab trades at a time');
    a.as(() => a.store.tradeLock.release());
    // b has not heard yet: the lock tells it about the newer save, its own is refused
    const got = b.as(() => b.store.tradeLock.acquire());
    assert.deepEqual([got.ok, got.newer && got.newer.coins], [true, 900]);
    assert.throws(() => b.as(() => b.store.tradeCommit(b.save)), /another tab/);
    // taken over from the event: b trades on, with nothing written in between
    const writes = br.writes;
    br.deliver();
    assert.deepEqual([b.save.coins, br.writes, b.as(() => b.store.tradeLock.acquire()).newer], [900, writes, null]);
    b.save.coins = 950;
    b.as(() => b.store.tradeCommit(b.save));
    br.deliver();
    assert.deepEqual([a.save.coins, br.stored().coins, br.stored().rev], [950, 950, 9]);
    // the way trade.js adopts what the lock names (app.setSave: the save is written again) still works
    a.commit((s) => { s.coins = 960; });
    const g = b.as(() => b.store.tradeLock.acquire());
    b.save = g.newer;
    assert.equal(b.as(() => b.store.save(b.save)), true, 'it is not older than what is stored');
    b.save.coins = 970;
    b.as(() => b.store.tradeCommit(b.save));
    assert.equal(br.stored().coins, 970);
  } finally {
    for (const t of [a, b]) t.as(() => t.store.tradeLock.release());
  }
});

test('one untouched copy is made before this version writes anything, and no later version or save changes it', () => {
  const old = saved({ coins: 123456, unknownKey: 'kept in the copy' });
  const br = browser(old);
  const a = br.open({ version: 'aaaaaaaaaaaa' });
  const copy = (id = BACKUP_ID) => br.m.get(`${SAVE_KEY}:backup:${id}`), infoOf = (id = BACKUP_ID) => JSON.parse(br.m.get(`${SAVE_KEY}:backup-info:${id}`));
  assert.equal(copy(), old, 'the stored text itself, before the first write');
  assert.equal(br.writes, 0);
  const info = infoOf();
  assert.deepEqual([info.id, info.version, info.rev], [BACKUP_ID, 'aaaaaaaaaaaa', 7]);
  assert.ok(Math.abs(Date.now() - info.at) < 5000);
  a.commit((s) => { s.coins = 1; });
  br.open({ version: 'aaaaaaaaaaaa' }).commit((s) => { s.coins = 2; });
  br.open({ version: 'bbbbbbbbbbbb' }).commit((s) => { s.coins = 3; });
  assert.equal(copy(), old, 'the first copy stays');
  assert.equal(infoOf().version, 'aaaaaaaaaaaa');
  const b = br.open().store.backup();
  assert.deepEqual([b.save.coins, b.at], [123456, info.at]);
  // a later rebuild with an id of its own makes a copy of its own
  br.open({ backupId: 'later', version: 'cccccccccccc' });
  assert.equal(JSON.parse(copy('later')).coins, 3);
  assert.deepEqual([infoOf('later').id, copy()], ['later', old], 'and the one before stays');
});

test('the 트로피 in a new unit: a fresh copy from just before it, beside the one of the build before; the stored save stays in the numbers that build reads', () => {
  const league = { ...L.newSave().league, lv: 4, peak: 4, tr: 115000000, ln: 22 };
  const text = saved({ coins: 900, league }), before = saved({ coins: 1 }), oldInfo = JSON.stringify({ id: '2026-12-overhaul', version: 'a0c2d21', at: 5, rev: 1 });
  const br = browser(text);
  br.m.set(`${SAVE_KEY}:backup`, before); br.m.set(`${SAVE_KEY}:backup-info`, oldInfo);
  const a = br.open();
  assert.equal(br.m.get(`${SAVE_KEY}:backup:${BACKUP_ID}`), text);
  assert.deepEqual([a.save.league.tr, a.save.league.ln], [575000, 23]);
  a.commit((s) => { s.league.tr += 2500; });
  assert.deepEqual([br.stored().league.tr, br.stored().league.ln, a.save.league.tr], [115500000, 22, 577500]);
  assert.deepEqual([br.open().save.league.tr, br.m.get(`${SAVE_KEY}:backup:${BACKUP_ID}`)], [577500, text], 'opened again: the same, and the copy stays');
  // an older build looks after its own copy only, and finds it
  assert.deepEqual([br.m.get(`${SAVE_KEY}:backup`), br.m.get(`${SAVE_KEY}:backup-info`)], [before, oldInfo]);
  assert.deepEqual([a.store.backup().save.coins, a.store.backup().save.league.tr], [900, 575000]);
  br.m.delete(`${SAVE_KEY}:backup:${BACKUP_ID}`);
  assert.deepEqual([a.store.backup().save.coins, a.store.backup().at], [1, 5], 'without the new copy the older one is offered');
});

test('no save, no copy; no room for a copy, no trouble', () => {
  const br = browser();
  const a = br.open();
  assert.equal([...br.m.keys()].some((k) => k.includes(':backup')), false);
  assert.equal(a.store.backup(), null);
  assert.equal(a.commit((s) => { s.coins = 5; }), true);
  const full = browser(saved({ coins: 500 }));
  full.full = (k) => k.includes(':backup');
  const b = full.open();
  assert.deepEqual([b.save.coins, b.store.unreadable(), b.store.backup()], [500, false, null]);
  assert.equal(b.commit((s) => { s.coins = 501; }), true);
  assert.equal(full.stored().coins, 501);
});

test('a save that cannot be read is never written over before the player has decided; the text stays', () => {
  const bad = saved({ coins: 777 }).slice(0, 400);
  for (const text of [bad, '[1,2,3]', 'null']) {
    const br = browser(text);
    const a = br.open();
    assert.equal(a.store.unreadable(), true);
    assert.equal(a.store.backup(), null, 'nothing to go back to');
    assert.equal(a.commit((s) => { s.coins += 5; }), true, 'the page goes on in memory');
    assert.deepEqual([br.m.get(SAVE_KEY), br.m.get(`${SAVE_KEY}:unreadable`), br.writes], [text, text, 0], 'but nothing is stored');
    // 새로 시작하기
    const fresh = a.as(() => a.store.startOver(L.newSave()));
    assert.deepEqual([a.store.unreadable(), br.stored().coins, br.stored().rev, fresh.rev], [false, L.START_COINS, 1, 1]);
    assert.equal(br.m.get(`${SAVE_KEY}:unreadable`), text, 'kept for a rescue by hand');
    a.save = fresh;
    assert.equal(a.commit((s) => { s.coins += 5; }), true);
    assert.equal(br.stored().rev, 2);
  }
});

test('다시 읽기 finds a save that is readable again; the backup is there to go on from', () => {
  const good = saved({ coins: 4321 });
  const br = browser(good);
  br.open();                               // the copy is made
  br.m.set(SAVE_KEY, good.slice(0, 300));  // damaged later
  const a = br.open();
  assert.equal(a.store.unreadable(), true);
  assert.equal(a.store.load().coins, L.START_COINS);
  assert.equal(a.store.unreadable(), true, 'still broken');
  assert.equal(a.store.backup().save.coins, 4321);
  const s = a.as(() => a.store.startOver(a.store.backup().save));
  assert.deepEqual([s.coins, br.stored().coins, br.stored().rev, a.store.unreadable()], [4321, 4321, 8, false]);
  // the other way: the text itself comes back
  const br2 = browser('{');
  const b = br2.open();
  br2.m.set(SAVE_KEY, good);
  assert.equal(b.store.load().coins, 4321);
  assert.equal(b.store.unreadable(), false);
  assert.equal(b.as(() => b.store.save(b.store.load())), true);
});

test('another tab that still holds the good save heals an unreadable one', () => {
  const br = browser(saved({ coins: 4321 }));
  const a = br.open();
  br.m.set(SAVE_KEY, '{');
  const b = br.open();
  assert.equal(b.store.unreadable(), true);
  assert.equal(a.commit((s) => { s.coins += 1; }), true, 'it writes over the broken text');
  br.deliver();
  assert.deepEqual([b.store.unreadable(), b.save.coins], [false, 4322]);
  assert.equal(b.commit((s) => { s.coins += 1; }), true);
});

/** The platform's save document (claude.ai), with every write noted. */
function cloud(data = null, setMs = 5) {
  const c = { sets: [], data };
  const doc = () => ({
    get: async () => ({ exists: c.data !== null, data: () => c.data, metadata: { fromCache: false } }),
    set: async (d) => { const copy = clone(d); await sleep(setMs); c.sets.push(copy); c.data = copy; },
  });
  globalThis.window = { claude: { use: async (n) => (n === 'db' ? { doc } : { id: async () => 'u1' }) } };
  return c;
}

test('claude.ai: the account\'s copy stands in for an unreadable save, and a blank game never goes to the account by itself', async () => {
  const br = browser('{');
  const a = br.open({ debounceMs: 5 });
  const c = cloud(JSON.parse(saved({ rev: 40, coins: 4321 })));
  let got = null;
  await a.store.connect((r) => { got = r; });
  assert.deepEqual([got && got.coins, a.store.unreadable(), br.stored().coins], [4321, false, 4321]);
  await sleep(30);
  assert.equal(c.sets.length, 0);
  // no copy in the account: nothing is written there before the player has decided
  const br2 = browser('{');
  const b = br2.open({ debounceMs: 5 });
  const c2 = cloud(null);
  await b.store.connect(() => assert.fail('nothing to adopt'));
  b.commit((s) => { s.coins = 1; });
  await sleep(40);
  assert.deepEqual([c2.sets.length, b.store.unreadable()], [0, true]);
  b.as(() => b.store.startOver(L.newSave()));
  await sleep(60);
  assert.deepEqual([c2.sets.length, c2.sets[0].coins], [1, L.START_COINS]);
});

test('claude.ai: a cloud write of an older save under way in one tab ends with the newer one taken over from the other', async () => {
  const br = browser(saved({ coins: 100 }));
  const c = cloud(JSON.parse(saved({ coins: 100 })), 40);
  const a = br.open({ debounceMs: 20 }), b = br.open({ debounceMs: 20 });
  await a.store.connect(() => {});
  a.commit((s) => { s.coins = 200; });   // rev 8 waits for its debounce
  br.deliver();
  b.commit((s) => { s.coins = 300; });   // rev 9 in the tab without a cloud
  br.deliver();                          // a takes it over before its write goes out
  await sleep(150);
  assert.deepEqual(c.sets.map((x) => [x.rev, x.coins]), [[9, 300]]);
  a.commit((s) => { s.coins = 400; });   // rev 10
  await sleep(30);                       // under way now
  b.sync();
  b.commit((s) => { s.coins = 500; });   // rev 11
  br.deliver();
  await sleep(200);
  assert.deepEqual([c.data.rev, c.data.coins], [11, 500], 'the account ends with the newest');
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failed += 1;
    console.log(`FAIL ${name}`);
    console.log(err && err.stack ? err.stack.split('\n').slice(0, 14).join('\n') : err);
  }
}
console.log(`\nstore.test.js: ${tests.length - failed}/${tests.length} tests passed`);
if (failed) process.exitCode = 1;
