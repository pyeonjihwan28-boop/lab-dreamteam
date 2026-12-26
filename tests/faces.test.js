// The 3D faces of the players (faces.js): every picture that is named is there and no other, and whoever has none goes on as before. node tests/faces.test.js
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as D from '../game/data.js';
import { FACES } from '../game/faces-list.js';
import { cpuFaces, faceURL, hasFace, loadFace, personOf, skinFace } from '../game/faces.js';

let n = 0, bad = 0;
async function test(name, fn) { try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const db = D.buildDB(), at = (f) => new URL(`../game/${f}`, import.meta.url), persons = new Set(db.persons.map((p) => p.id)), all = [...persons];

const TAG = { small: '-s', turn: '-turn', turnBig: '-turnbig', ways: '-ways', act: '-act', actBig: '-actbig', actWays: '-actways', actMove: '-actmove', tex: '-skin' }, MOST = { small: 12e3, turn: 280e3, turnBig: 1400e3, ways: 24e3, act: 340e3, actBig: 1500e3, actWays: 30e3, actMove: 260e3, tex: 12e3 };
/** Width and height of a WebP as its first bytes say them. */
const sizeOf = (b) => { const k = b.toString('latin1', 12, 16); return k === 'VP8X' ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)] : k === 'VP8L' ? [1 + (b.readUInt32LE(21) & 0x3fff), 1 + ((b.readUInt32LE(21) >> 14) & 0x3fff)] : [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; };
await test('every man of a match has a head: all cards by their ids, and the men of the computer, who are never one of mine', () => {
  for (const c of db.cards) { assert.equal(personOf(c.id), c.person, c.id); assert.equal(hasFace(personOf(c.id)), c.person in FACES, c.id); }
  const mine = ['KH0', 'KH1', 'SY3', 'KL2', 'PP6', 'PP0', 'KL1'];
  for (let k = 0; k < 50; k++) { const l = cpuFaces(mine, 7, Math.random, null, all); assert.equal(new Set(l).size, 7); for (const p of l) { assert.ok(!mine.includes(p)); assert.equal(personOf(`cpu3:${p}`), p); } }
  assert.equal(personOf('cpu3'), ''); assert.equal(personOf('cpu3:XX'), '');
});
await test("the computer's men play where they belong: a keeper in goal and only there, the others in their own line as long as there are enough", () => {
  const posOf = (id) => db.personById[id].pos, of = (pos) => db.persons.filter((p) => p.pos === pos).map((p) => p.id);
  const teams = [[], ['KH2', 'KH3', 'KH5', 'KH1', 'KH4', 'SY0', 'KL1'], ['PP6', 'SY1', 'SY4', 'KL6', 'PP1', 'KL0', 'KL1'], db.persons.slice(0, 7).map((p) => p.id)];
  for (const [name, f] of Object.entries(D.FORMATIONS)) for (const mine of teams) for (let k = 0; k < 10; k++) {
    const want = f.slots.map((s) => s.pos), l = cpuFaces(mine, want, Math.random, posOf, all);
    assert.equal(new Set(l).size, 7); assert.ok(l.every((p) => persons.has(p) && !mine.includes(p)));
    l.forEach((p, i) => { assert.equal(posOf(p) === 'GK', want[i] === 'GK', `${name} ${l}`); if (want.filter((w) => w === want[i]).length <= of(want[i]).filter((q) => !mine.includes(q)).length) assert.equal(posOf(p), want[i], `${name} ${l}`); });
  }
  // all keepers in my team: somebody still stands in goal
  const l = cpuFaces(of('GK'), D.FORMATIONS['231'].slots.map((s) => s.pos), Math.random, posOf, all); assert.equal(new Set(l).size, 7); assert.ok(l.every(Boolean));
});
await test('the list names players of the game: the round picture, his 71 heads small and large, the ways between them, his skin; all of them there and nothing else in the folder', () => {
  const named = [];
  for (const [id, f] of Object.entries(FACES)) {
    assert.ok(persons.has(id), id); assert.ok(f.small, id); assert.deepEqual(Object.keys(f).filter((k) => k !== 'skin' && !(k in TAG)), [], id); assert.ok(!f.turnBig || f.turn, id); assert.equal(!!f.ways, !!f.turn, `${id}: a head and the ways between its views belong together`); assert.ok(['act', 'actWays', 'actMove'].every((k) => !!f[k] === !!f.act) && (!f.act || f.turn) && (!f.actBig || f.act), `${id}: his expressions and their ways belong together`);
    const { skin, ...pics } = f;
    if (skin) { assert.deepEqual(Object.keys(skin), ['base', 'light', 'shade', 'tex']); for (const k of ['base', 'light', 'shade']) assert.match(skin[k], /^#[0-9a-f]{6}$/); assert.deepEqual(skinFace(id), skin); pics.tex = skin.tex; }
    for (const [k, p] of Object.entries(pics)) {
      assert.match(p, new RegExp(`^faces/${id}${TAG[k]}-[0-9a-f]{6}\\.webp$`)); assert.ok(existsSync(at(p)), p); named.push(p.slice(6));
      const b = readFileSync(at(p)); assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP'); assert.ok(b.length < MOST[k], `${p} ${b.length}`);
      if (k === 'turn') assert.deepEqual(sizeOf(b), [1152, 1024], p); if (k === 'turnBig') { const [w, h] = sizeOf(b); assert.equal(w * 8, h * 9, p); assert.ok(h > 1024, p); } if (k === 'ways' || k === 'actWays') assert.deepEqual(sizeOf(b), [144, 128], p); if (k === 'act') assert.deepEqual(sizeOf(b), [1152, 1024], p); if (k === 'actBig') assert.deepEqual(sizeOf(b), [3456, 3072], p); if (k === 'actMove') { const [w, h] = sizeOf(b), P = w / 9; assert.ok(Number.isInteger(P) && P >= 16 && P <= 64 && (h === 8 * P || h === 10 * P), `${p} ${w} ${h}`); } if (k === 'tex') assert.deepEqual(sizeOf(b), [128, 128], p);
    }
  }
  assert.deepEqual(existsSync(at('faces')) ? readdirSync(at('faces')).sort() : [], named.sort());
});

await test('a card says whose it is by its id', () => {
  for (const c of db.cards) assert.equal(personOf(c.id), c.person);
  for (const x of ['', null, undefined, 'KH1', '우리3', 'KHB-12', '<b>-1']) assert.equal(personOf(x), '');
});

if (Object.keys(FACES).length) await test('whoever has no 3D face: no address, nothing to load, no surprise from a strange name', () => {
  for (const x of ['ZZ9', '', null, 'constructor', '__proto__', 'toString']) { assert.equal(hasFace(x), false); assert.equal(faceURL(x), ''); assert.equal(loadFace(x), null); assert.equal(faceURL(x, 'turn'), ''); assert.equal(faceURL(x, 'tex'), ''); assert.equal(skinFace(x), null); }
  const some = Object.keys(FACES)[0]; assert.equal(faceURL(some, 'skin'), '', 'the colours are no address');
  const id = Object.keys(FACES)[0]; assert.equal(faceURL(id, 'turn'), FACES[id].turn); assert.equal(faceURL(id), FACES[id].small); assert.equal(faceURL(id, 'sad'), '');
  assert.equal(loadFace(id), null, 'no page, no picture');
});

if (Object.keys(FACES).length) await test('a picture is fetched once, is ready when it is decoded, and is asked for again when it did not come; whoever waits is told once', async () => {
  const made = []; globalThis.Image = class { constructor() { made.push(this); this.naturalWidth = 768; } };
  const id = Object.keys(FACES)[0], a = loadFace(id, 'turn'); assert.equal(loadFace(id, 'turn'), a); assert.equal(made.length, 1); assert.equal(a.ready, false);
  const told = []; loadFace(id, 'turn', (ok) => told.push(ok)); assert.deepEqual(told, []);
  a.img.onload(); assert.equal(a.ready, true); assert.deepEqual(told, [true]);
  loadFace(id, 'turn', (ok) => told.push(ok)); await null; await null; assert.deepEqual(told, [true, true]);
  const b = loadFace(id, 'turnBig', (ok) => told.push(ok)); b.img.onerror(); assert.deepEqual(told, [true, true, false]); assert.notEqual(loadFace(id, 'turnBig'), b); delete globalThis.Image;
});

console.log(`\n${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
