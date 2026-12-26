// The close-ups of the players (view/closeup.js, closeups-list.js): what is named is there and nothing else, he is framed as on television on every stage, the shirt is dyed in the kit, and nothing is kept. node tests/view-closeup.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { CLOSEUPS } from '../game/closeups-list.js';
import { FACES } from '../game/faces-list.js';
import { KIT, inksOf } from '../game/view/figure.js';
import { WAY } from '../game/view/closeup-step.js';
import { AGAIN, Closeups, KEEP, MOOD, NEARER, SHOTS, dye, kitOf, pairOf, placeOf, sheetOf, whiteOf } from '../game/view/closeup.js';

const at = (p) => new URL(`../game/${p}`, import.meta.url), MOODS = ['joy', 'regret', 'focus'];
/** The size of a WebP, read from its head. */
const sizeOf = async (p) => { const { readFileSync } = await import('node:fs'), b = readFileSync(at(p)), k = b.toString('latin1', 12, 16); return k === 'VP8X' ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)] : k === 'VP8L' ? [1 + (b.readUInt32LE(21) & 0x3fff), 1 + ((b.readUInt32LE(21) >> 14) & 0x3fff)] : [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; };

test('the list and the folder are the same; every sheet holds what the list says, sharp and light', async () => {
  const named = []; let all = 0;
  for (const [id, moods] of Object.entries(CLOSEUPS)) {
    assert.ok(FACES[id], id); assert.deepEqual(Object.keys(moods).sort(), [...MOODS].sort(), `${id}: all three moods, or none of him`);
    for (const [mood, e] of Object.entries(moods)) {
      assert.ok(e.move && e.reach > 0 && e.reach < 60, `${id} ${mood}: how it goes from picture to picture (maker/flow.py)`); assert.deepEqual(await sizeOf(e.move), [WAY, WAY * (e.n - 1)], `${id} ${mood}`);
      const files = [e.src, ...(e.mask && e.mask !== 'side' ? [e.mask] : []), e.move], rows = Math.ceil(e.n / e.cols), wide = e.cols * e.w * (e.mask === 'side' ? 2 : 1); let kb = 0;
      for (const f of files) { assert.match(f, new RegExp(`^closeups/${id}-${mood}(-m|-mask|-f)?-[0-9a-f]{6,}\\.webp$`)); assert.ok(existsSync(at(f)), f); kb += statSync(at(f)).size; named.push(f.slice(9)); }
      all += kb; assert.ok(kb < 720e3, `${id} ${mood}: ${kb}`); assert.deepEqual(await sizeOf(e.src), [wide, rows * e.h], `${id} ${mood}`);
      if (files[2]) { const [w, h] = await sizeOf(files[1]); assert.ok(Math.abs(w / wide - h / (rows * e.h)) < 0.01, `${id} ${mood}: the mask has the same cells`); }
      assert.ok(e.n >= 12 && e.n / e.fps > 1.4 && e.n / e.fps < 2.6 && e.fps >= 12); assert.ok(e.head[2] >= 330 && e.h - e.head[1] > e.head[2] * 1.05, `${id} ${mood}: head ${e.head}`); assert.ok(e.look === undefined || Math.abs(e.look) === 1);
    }
  }
  assert.ok(all < 50e6, `${all}`); assert.deepEqual(existsSync(at('closeups')) ? readdirSync(at('closeups')).sort() : [], named.sort());
});

const E = { n: 27, cols: 6, w: 800, h: 800, fps: 15, mask: 'x', head: [400, 240, 380], look: 1 };
test('on every stage: his eyes in the upper part, the end of the picture never seen, nearer all the time, room where he looks', () => {
  for (const [W, H] of [[1366, 768], [1920, 1080], [2560, 1440], [844, 390], [390, 844], [390, 300], [360, 800], [1024, 768]]) for (const kind of ['face', 'half']) for (const look of [1, -1]) for (const head of [[400, 240, 380], [420, 300, 400], [380, 230, 330]]) {
    const e = { ...E, look, head }, was = placeOf(e, W, H, kind, 0), a = `${W}x${H} ${kind}`;
    let last = 0;
    for (let t = 0; t < 2.6; t += 0.05) {
      const there = t >= NEARER.s;
      const p = placeOf(e, W, H, kind, t), eye = (p.y + head[1] * p.s) / H, x = (p.x + head[0] * p.s) / W;
      assert.ok(p.y + e.h * p.s >= H - 0.01, `${a}: his end is seen`); assert.ok(eye > 0.3 && eye < (there ? 0.54 : 0.6), `${a}: eyes at ${eye}`); assert.ok((0.5 - x) * look > -0.001 && Math.abs(0.5 - x) < 0.12, `${a}: ${x}`);
      if (W > H && there) assert.ok(Math.abs(eye - 0.345) < 0.09, `${a}: eyes at ${eye}`); assert.ok(head[2] * p.s < W * 0.97 && head[2] * p.s > Math.min(W, H) * (there ? 0.4 : 0.24), `${a}: head ${head[2] * p.s}`);
      // (never at once at his full size, and never by leaps: "갑자기 보여주지 말고 점점 확대하게")
      if (t) assert.ok(p.s > last && p.s < last * 1.07, `${a}: ${t} s from ${last} to ${p.s}`); last = p.s;
    }
    if (W > H * 1.3) assert.ok(last > was.s * 1.3, `${a}: he comes nearer`);
    assert.deepEqual(placeOf(e, W, H, kind, 1, true), placeOf(e, W, H, kind, 0, true));
  }
  assert.ok(placeOf(E, 1366, 768, 'face').s > placeOf(E, 1366, 768, 'half').s * 1.1 && SHOTS.face.head > SHOTS.half.head);
});

test('the score over the stage does not lie over his hair; in a short shot he is near in time', () => {
  for (const kind of ['face', 'half']) for (const t of [0.4, 0.8, 1.2, 1.6]) { const top = 44, e = { ...E, head: [402, 219, 394], w: 768, h: 758 }, p = placeOf(e, 844, 390, kind, t, false, { top }), hair = p.y + (219 - 394 * 0.53) * p.s; assert.ok(hair > top, `${kind} ${t}: ${hair}`); assert.ok(p.y + e.h * p.s >= 390 - 0.01); }
  assert.ok(placeOf(E, 1366, 768, 'half', 0.83, false, { long: 1.15 }).s > placeOf(E, 1366, 768, 'half', 3).s * 0.93); assert.deepEqual(placeOf(E, 1366, 768, 'face', 0.7, false, { long: 1.6 }), placeOf(E, 1366, 768, 'face', 0.7));
});

test('from picture to picture without a step, and the last one stays', () => {
  let was = 0; for (let t = 0; t < 3; t += 1 / 60) { const q = pairOf(E, t), v = q.a + q.u; assert.ok(q.a >= 0 && q.b < E.n && q.u >= 0 && q.u < 1 && v >= was && v - was < 0.3); was = v; } assert.deepEqual(pairOf(E, 9), { a: E.n - 1, b: E.n - 1, u: 0 }); assert.equal(was, E.n - 1);
});

/** A small man: skin above, grey cloth below, a trim between them. */
const small = () => { const W = 60, H = 60, px = new Uint8ClampedArray(W * H * 4), mk = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, z = y < 30 ? [220, 170, 140] : y < 33 ? [190, 190, 190] : x === 5 ? [95, 95, 95] : [200, 200, 200]; px.set([...z, x < 2 ? 0 : 255], i); mk.set(y < 30 ? [0, 0, 0, 255] : y < 33 ? [0, 255, 0, 255] : [255, 0, 0, 255], i); } return { W, H, px, mk, at: (x, y) => [...px.slice((y * W + x) * 4, (y * W + x) * 4 + 4)] }; };
test('the shirt has the colours of the kit he plays in, its folds stay, his skin and what is empty is not touched', () => {
  for (const id of Object.keys(KIT)) {
    const kit = kitOf(inksOf(id)), q = small(), white = whiteOf(q.px, q.mk); assert.equal(white, 200); dye(q.px, q.mk, q.W, q.H, kit, [30, 15, 25], white);
    const near = (a, b, d = 14) => b.every((v, i) => Math.abs(a[i] - v) <= d); assert.deepEqual(q.at(30, 10), [220, 170, 140, 255]); assert.equal(q.at(0, 50)[3], 0); assert.ok(near(q.at(30, 31), kit.trim, 18), `${id} trim ${q.at(30, 31)}`);
    const lit = (z) => (Math.min(...z) > 225 ? z.map((v) => v * 0.87) : z);     // (white cloth stands under white where the light is as usual: it has folds then, and is no bright patch)
    const seen = new Set(); let cloth = 0; for (let y = 34; y < 60; y++) for (let x = 8; x < 52; x++) { const p = q.at(x, y); if (near(p, lit(kit.shirt))) { seen.add('shirt'); cloth += 1; } else if (near(p, kit.ink)) seen.add('ink'); }
    assert.ok(cloth > 26 * 44 * 0.3, `${id}: ${cloth}`); assert.equal(seen.has('ink'), !!kit.pat, id); const fold = q.at(5, 40), flat = q.at(6, 40); assert.ok(fold[0] + fold[1] + fold[2] < (flat[0] + flat[1] + flat[2]) * 0.8, id);
  }
  const other = kitOf(inksOf('KL', '#123456')); assert.deepEqual(other.shirt, [0x12, 0x34, 0x56]);
});

const page = (o = {}) => { const asked = [], win = { fetch: (u) => { asked.push(u); return o.fetch ? o.fetch(u, asked.length) : Promise.resolve({ ok: true, blob: () => Promise.resolve({ u }) }); }, createImageBitmap: async () => ({ width: 10, close() {} }), setTimeout }; return { asked, doc: { baseURI: o.base || 'http://127.0.0.1/game/', defaultView: win } }; };
const LIST = { KH1: { joy: { ...E, n: 1, w: 4, h: 4, src: 'a.webp', mask: 'b.webp' }, regret: { ...E, src: 'c.webp' }, focus: { ...E, src: 'd.webp' } } }, KITTED = kitOf(inksOf('DT')), tick = () => new Promise((f) => { setTimeout(f, 5); });
test('only who has a sheet, and only where files can be fetched; each file once, and again when it did not come', async () => {
  assert.equal(sheetOf('KH1', 'hope', LIST).src, 'a.webp'); assert.equal(sheetOf('KH1', '', LIST).src, 'd.webp'); assert.equal(sheetOf('constructor', 'joy', LIST), null); assert.equal(sheetOf('', 'joy', LIST), null); assert.deepEqual([...new Set(Object.values(MOOD))].sort(), ['focus', 'joy', 'regret']);
  const disk = new Closeups({ doc: page({ base: 'file:///x.html' }).doc, list: LIST, sheet: () => null }); assert.equal(disk.has('KH1', 'joy'), false); disk.soon('KH1', 'joy', KITTED, 700); assert.equal(disk.sets.size, 0);
  let clock = 0; const p = page({ fetch: (u, n) => (n <= 2 ? Promise.reject(new Error('no line')) : Promise.resolve({ ok: false, status: 404 })) }), c = new Closeups({ doc: p.doc, list: LIST, sheet: () => null, now: () => clock }); assert.equal(c.has('KH1', 'joy'), true); assert.equal(c.has('PP6', 'joy'), false);
  c.soon('KH1', 'joy', KITTED, 700); c.soon('KH1', 'joy', KITTED, 700); assert.deepEqual(p.asked, ['a.webp', 'b.webp']); await tick(); assert.equal(c.ready('KH1', 'joy', KITTED), false); assert.equal(c.sets.size, 0);
  // (a line that is gone is not asked in every picture)
  assert.equal(c.has('KH1', 'joy'), false); assert.equal(c.has('KH1', 'regret'), true); for (let i = 0; i < 50; i++) c.soon('KH1', 'joy', KITTED, 700); assert.equal(p.asked.length, 2); clock += AGAIN + 1;
  c.soon('KH1', 'joy', KITTED, 700); assert.equal(p.asked.length, 4); await tick(); assert.equal(c.ready('KH1', 'joy', KITTED), false); c.destroy(); assert.equal(c.has('KH1', 'joy'), false);
});

test('it is let go: soon after it was seen, after a while when it was not, and all of it at the end', async () => {
  let now = 0, open = 0; const brush = new Proxy({}, { get: (o, k) => (k === 'getImageData' ? () => ({ data: new Uint8ClampedArray(64) }) : k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true }), sheet = (w, h) => ({ width: w, height: h, getContext: () => brush });
  const p = page(); p.doc.defaultView.createImageBitmap = async () => { open += 1; return { width: 8, close() { open -= 1; } }; }; const c = new Closeups({ doc: p.doc, list: LIST, sheet, now: () => now }), done = async () => { for (let i = 0; i < 40 && !c.ready('KH1', 'joy', KITTED); i++) await tick(); assert.ok(c.ready('KH1', 'joy', KITTED)); };
  const near = { shot: 1, person: 'KH1', mood: 'joy', kit: KITTED, kind: 'face', t: 0.2 };
  assert.equal(c.draw(brush, 800, 450, near), false, 'nothing instead of a blurred face'); c.soon('KH1', 'joy', KITTED, 700); await done(); let painted = 0; const step = () => c.behind(1, 800, 450, () => { painted += 1; }, near);
  for (let i = 0; i < 6; i++) step(); c.behind(1, 800, 450, () => { painted += 1; }); assert.equal(painted, 1, 'what is behind him is painted once'); assert.equal(c.draw(brush, 800, 450, near), true); now += KEEP.seen + 100; c.tidy(); assert.equal(c.sets.size, 0); assert.equal(open, 0); assert.equal(c.back, null);
  c.soon('KH1', 'joy', KITTED, 700); await done(); assert.equal(p.asked.length, 2, 'the file was still here'); now += KEEP.ms + 1; c.tidy(); assert.equal(open, 0); now += KEEP.file; for (let i = 0; i < 4; i++) c.tidy(); assert.equal(c.files.size, 0);
  c.soon('KH1', 'joy', KITTED, 700); await done(); c.destroy(); assert.equal(open, 0);
});
