// node tests/world.test.js - 전체 채팅 (game/world.js): the talk's documents, the merge, and two accounts
// talking through the stand-in store (tests/fake-db.js).
import assert from 'node:assert/strict';
import * as W from '../game/world.js';
import { createFakeDb } from './fake-db.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test('a line is cleaned and cut; a document keeps the last WORLD_LINES lines; anything stored is read safely', () => {
  assert.equal(W.cleanLine('  안녕\u200b  하세요\n\t!  '), '안녕 하세요 !');
  assert.equal(Array.from(W.cleanLine('가'.repeat(300))).length, W.WORLD_TEXT_MAX);
  assert.equal(W.cleanLine(7), '');
  const many = Array.from({ length: 9 }, (_, i) => ({ t: 100 + i, text: `m${i}` }));
  const d = W.buildDoc('  편지환  ', many);
  assert.equal(d.name, '편지환');
  assert.equal(d.lines.length, W.WORLD_LINES);
  assert.equal(d.t, 108);
  assert.deepEqual(d.lines.map((l) => l.text), ['m4', 'm5', 'm6', 'm7', 'm8']);
  // hostile or broken documents
  assert.equal(W.readDoc(null, 'a-1'), null);
  assert.equal(W.readDoc({ name: 'x', lines: [] }, 'BAD ID'), null);
  const r = W.readDoc({ name: '<b>x</b>'.repeat(20), lines: [{ t: 5, text: '<img onerror=1>' }, { t: 'x', text: 'no' }, { t: 5, text: 'twice' }, 7, null, { t: 9, text: '' }, { t: 6, text: '가'.repeat(500) }] }, 'a-1');
  assert.equal(r.uid, 'a-1');
  assert.ok(Array.from(r.name).length <= 12);
  assert.deepEqual(r.lines.map((l) => l.t), [5, 6]);
  assert.equal(Array.from(r.lines[1].text).length, W.WORLD_TEXT_MAX);
  assert.equal(W.readDoc({ lines: [{ t: 1, text: 'hi' }] }, 'a-1').name, '플레이어');
});

test('the talk is every account\'s lines by time, hidden accounts left out, the newest WORLD_SHOWN', () => {
  const docs = [
    { uid: 'a', name: '가', lines: [{ t: 1, text: 'a1' }, { t: 5, text: 'a2' }] },
    { uid: 'b', name: '나', lines: [{ t: 3, text: 'b1' }] },
  ];
  assert.deepEqual(W.mergeLines(docs).map((l) => l.text), ['a1', 'b1', 'a2']);
  assert.deepEqual(W.mergeLines(docs, new Set(['a'])).map((l) => l.text), ['b1']);
  assert.equal(W.mergeLines(docs)[0].key, 'a|1');
  const big = Array.from({ length: 30 }, (_, i) => ({ uid: `u${i}`, name: 'n', lines: Array.from({ length: 5 }, (_, k) => ({ t: i * 10 + k + 1, text: 'x' })) }));
  const m = W.mergeLines(big);
  assert.equal(m.length, W.WORLD_SHOWN);
  assert.equal(m[m.length - 1].t, 295);
  // the hidden list in a storage
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  assert.equal(W.readHidden(storage).size, 0);
  W.writeHidden(storage, new Set(['a-1', 'b-2']));
  assert.deepEqual([...W.readHidden(storage)], ['a-1', 'b-2']);
  mem.set([...mem.keys()][0], '{broken');
  assert.equal(W.readHidden(storage).size, 0);
  assert.equal(W.readHidden(null).size, 0);
});

test('two accounts talk: each writes only its own document, both see the talk live, a line can be taken back', async () => {
  const fake = createFakeDb();
  let dev = 1000;
  const mk = (uid, level = 'interact') => W.createWorld({ cloud: async () => ({ db: fake.forViewer(uid, { level }), uid, canWrite: level !== 'view' }), now: () => dev, name: () => uid });
  const A = mk('acct-a');
  const B = mk('acct-b');
  const seenA = []; const seenB = [];
  const stopA = A.watch((s) => seenA.push(s));
  const stopB = B.watch((s) => seenB.push(s));
  await tick();
  assert.deepEqual(seenA[seenA.length - 1], { ok: true, uid: 'acct-a', docs: [], trying: false });
  const r1 = await A.say('  안녕  ', '가람');
  assert.equal(r1.ok, true);
  assert.deepEqual([r1.line.uid, r1.line.name, r1.line.text], ['acct-a', '가람', '안녕']);
  await tick();
  const talk = (seen) => W.mergeLines(seen[seen.length - 1].docs).map((l) => `${l.name}:${l.text}`);
  assert.deepEqual(talk(seenB), ['가람:안녕']);
  // too fast, empty
  assert.deepEqual(await A.say('또', '가람'), { ok: false, reason: 'fast' });
  assert.deepEqual(await A.say('   ', '가람'), { ok: false, reason: 'empty' });
  dev += W.WORLD_GAP_MS;
  fake.clock.advance(5000);
  assert.equal((await B.say('반가워', '나래')).ok, true);
  dev += W.WORLD_GAP_MS;
  fake.clock.advance(5000);
  assert.equal((await A.say('<b>굵게</b>', '가람')).ok, true);
  await tick();
  assert.deepEqual(talk(seenA), ['가람:안녕', '나래:반가워', '가람:<b>굵게</b>']);
  assert.deepEqual(talk(seenB), talk(seenA));
  // the store holds one document per account
  const all = await fake.forViewer('acct-a', { level: 'interact' }).collection(W.WORLD_COLLECTION).get();
  assert.deepEqual(all.docs.map((d) => d.id).sort(), ['acct-a', 'acct-b']);
  // more than WORLD_LINES lines: the oldest go
  for (let i = 0; i < W.WORLD_LINES; i++) { dev += W.WORLD_GAP_MS; fake.clock.advance(1000); assert.equal((await A.say(`줄 ${i}`, '가람')).ok, true); }
  await tick();
  const mineA = seenB[seenB.length - 1].docs.find((d) => d.uid === 'acct-a');
  assert.equal(mineA.lines.length, W.WORLD_LINES);
  assert.equal(mineA.lines[0].text, '줄 0');
  // a line taken back; the last one taken back removes the document
  assert.equal(await B.unsay(seenB[seenB.length - 1].docs.find((d) => d.uid === 'acct-b').lines[0].t), true);
  await tick();
  assert.equal(seenA[seenA.length - 1].docs.some((d) => d.uid === 'acct-b'), false);
  // a viewer who may not write
  const V = mk('acct-v', 'view');
  assert.deepEqual(await V.say('나도', '뷰'), { ok: false, reason: 'readonly' });
  // no store
  const N = W.createWorld({ cloud: async () => null });
  assert.deepEqual(await N.say('여기', 'x'), { ok: false, reason: 'offline' });
  const seenN = [];
  const stopN = N.watch((s) => seenN.push(s));
  await tick();
  assert.deepEqual(seenN[0], { ok: false, uid: null, docs: [], trying: true });
  stopA(); stopB(); stopN();
  const n = seenA.length;
  dev += W.WORLD_GAP_MS;
  await B.say('끝', '나래');
  await tick();
  assert.equal(seenA.length, n, 'a stopped watch hears nothing');
});

test('a store that is not there yet: the watch asks again by itself and the talk opens when it comes; a refusal is asked again too', async () => {
  const fake = createFakeDb();
  let ready = false;
  const A = W.createWorld({ cloud: async () => (ready ? { db: fake.forViewer('acct-a', { level: 'interact' }), uid: 'acct-a', canWrite: true } : null), retryQuickMs: 20, retryMs: 40 });
  const seen = [];
  const stop = A.watch((s) => seen.push(s));
  await tick(70);
  assert.ok(seen.length >= 2, 'asked more than once');
  assert.ok(seen.every((s) => s.ok === false && s.trying === true));
  ready = true;
  await tick(80);
  assert.deepEqual(seen[seen.length - 1], { ok: true, uid: 'acct-a', docs: [], trying: false });
  stop();
  // after WORLD_QUICK_TRIES misses it says so (trying false) and still asks
  let asks = 0;
  const N = W.createWorld({ cloud: async () => { asks += 1; return null; }, retryQuickMs: 10, retryMs: 10 });
  const seenN = [];
  const stopN = N.watch((s) => seenN.push(s));
  await tick(10 * (W.WORLD_QUICK_TRIES + 6) + 60);
  assert.equal(seenN[seenN.length - 1].trying, false);
  assert.ok(asks > W.WORLD_QUICK_TRIES + 1);
  stopN();
  const n = asks;
  await tick(60);
  assert.equal(asks, n, 'a stopped watch asks no more');
  // a store that refuses the path, then allows it (the owner added the rule)
  let refuse = true;
  const db = fake.forViewer('acct-b', { level: 'interact' });
  const wrapped = { doc: (p) => db.doc(p), now: db.now, collection(name) {
    const c = db.collection(name);
    if (!refuse) return c;
    return { orderBy: () => ({ limit: () => ({ onSnapshot: (next, err) => { setTimeout(() => err(new Error('permission-denied')), 0); return () => {}; } }) }) };
  } };
  const R = W.createWorld({ cloud: async () => ({ db: wrapped, uid: 'acct-b', canWrite: true }), retryQuickMs: 20, retryMs: 40 });
  const seenR = [];
  const stopR = R.watch((s) => seenR.push(s));
  await tick(60);
  assert.ok(seenR.length >= 1 && seenR.every((s) => s.ok === false && s.uid === 'acct-b'));
  refuse = false;
  await tick(80);
  assert.equal(seenR[seenR.length - 1].ok, true);
  stopR();
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`world.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
