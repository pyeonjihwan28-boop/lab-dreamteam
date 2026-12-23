// The heads and the skin of the men (game/view/heads.js): which side of the head is seen, whose it is, and what happens while a picture is on its
// way or never comes. node tests/view-heads.test.js
import assert from 'node:assert/strict';
import { FACES } from '../game/faces-list.js';
import { personOf } from '../game/faces.js';

let n = 0, bad = 0;
async function test(name, fn) { try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

// a page that can make canvases and pictures, and writes down what is drawn; nothing is decoded: a test says when a picture is there
const made = [], drawn = [];
const brush = (cv) => new Proxy({ canvas: cv, globalAlpha: 1 }, { get: (o, k) => {
  if (k in o) return o[k];
  if (k === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) });
  if (k === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  if (k === 'createPattern') return () => ({ pattern: true });
  if (/^create/.test(k)) return () => ({ addColorStop() {} });
  return (...a) => { drawn.push(Object.assign([k, ...a], { on: cv })); };
}, set: (o, k, v) => { o[k] = v; return true; } });
// a graphics card that draws nothing and writes down what it was given; `gone` = a phone has taken it away
const card = { there: true, gone: false, cards: 0, up: 0, set: {}, shots: [] };
function cardOf() {
  if (!card.there) return null; card.cards += 1; card.gone = false;
  return new Proxy({}, { get: (o, k) => {
    if (/^[A-Z_0-9]+$/.test(k)) return k;
    if (k === 'isContextLost') return () => card.gone; if (k === 'getUniformLocation') return (_p, name) => name; if (k === 'getAttribLocation') return () => 0;
    if (k === 'texImage2D') return () => { card.up += 1; };
    if (/^uniform/.test(k)) return (name, ...v) => { card.set[name] = v[0] && v[0].length ? [...v[0]] : v; };
    if (k === 'drawArrays') return () => { card.shots.push({ ...card.set }); };
    return () => ({});
  } });
}
globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} closePath() {} arc() {} rect() {} ellipse() {} bezierCurveTo() {} };
globalThis.document = { createElement: () => { const cv = { width: 1, height: 1 }; cv.getContext = (kind) => (kind === 'webgl' ? cardOf() : (cv.b = cv.b || brush(cv))); return cv; } };
globalThis.Image = class { constructor() { made.push(this); this.naturalWidth = 0; this.naturalHeight = 0; } };
const B = await import('../game/view/between.js'), H = await import('../game/view/heads.js'), F = await import('../game/view/figure.js'), { Actors } = await import('../game/view/actors.js');
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const come = async (url, w = 1152, h = 1024) => { const i = made.filter((m) => String(m.src).endsWith(url)).pop(); assert.ok(i, `asked for ${url}`); i.naturalWidth = w; i.naturalHeight = h; i.onload(); await wait(180); };
const fail = async (url) => { made.filter((m) => String(m.src).endsWith(url)).pop().onerror(); await wait(); };
const look = (deg, o = {}) => ({ hx: Math.sin((deg * Math.PI) / 180), hy: Math.cos((deg * Math.PI) / 180), ...o });

const cellOf = (d) => { const l = [...Array(18).keys()].map((k) => k * 5).concat([...Array(18).keys()].map((k) => 90 + k * 10), [...Array(18).keys()].map((k) => 270 + k * 5)); return l.indexOf(d); };
await test('every single degree is a view of its own, all the way round, and nothing is mirrored: left and right are different views', () => {
  const seen = new Set(); for (let d = 0; d < 360; d++) { const v = H.viewOf(look(d)); assert.equal(v, d); seen.add(v); } assert.equal(seen.size, 360); assert.equal(H.viewOf(look(-30)), 330); assert.equal(H.mirrored, undefined);
  assert.equal(B.CELLS, 71); assert.equal(B.VIEWS, 521);
});

await test('a view lies between its two drawn neighbours: every 5 degrees while the face is seen, every 10 behind; round the back and over the front without a gap', () => {
  const degs = Array.from({ length: 54 }, (_, i) => [...Array(360).keys()].find((d) => cellOf(d) === i));
  for (let d = 0; d < 360; d++) {
    const a = degs[B.FROM[d]], b = degs[B.TO[d]], t = B.PART[d], gap = (b - a + 360) % 360; assert.ok(t >= 0 && t < 1); assert.ok(Math.abs(((a + t * gap) % 360) - d) < 1e-4, `${d}`);
    assert.ok(gap <= (d >= 90 && d < 270 ? 10 : 5), `${d}`); if (cellOf(d) >= 0) { assert.equal(B.FROM[d], cellOf(d)); assert.equal(t, 0, 'as it was drawn'); } else assert.ok(t > 0 && gap > 0);
    assert.ok([B.FROM[d], B.TO[d]].includes(B.nearest(d)));
  }
  for (let w = -80; w <= 80; w++) { const v = 440 + w, a = (B.FROM[v] - 54) * 10 - 80, b = (B.TO[v] - 54) * 10 - 80; assert.ok(Math.abs(a + B.PART[v] * (b - a) - w) < 1e-4); assert.ok(B.TO[v] < B.CELLS); }
});

await test('the edge of a head is read from the blue of his ways: ray by ray, in half units, each cell its own', () => {
  const wide = 9 * 16, d = new Uint8ClampedArray(wide * 8 * 16 * 4); const put = (c, k, v) => { d[((Math.floor(c / 9) * 16 + Math.floor(k / 16)) * wide + (c % 9) * 16 + (k % 16)) * 4 + 2] = v; };
  put(0, 0, 100); put(0, 55, 140); put(70, 17, 151); const e = B.edgesFrom(d, 9); assert.equal(e.length, 71); assert.equal(e[0].length, B.RAYS);
  assert.equal(e[0][0], 50); assert.equal(e[0][55], 70); assert.equal(e[70][17], 75.5); assert.equal(e[1][0], 0);
});

await test('nobody flickers: along a border the head stays as it is, asked again it says the same, and a real turn turns it degree by degree', () => {
  const j = look(2.2); H.viewOf(j); let changes = 0, last = j.view;
  for (let i = 0; i < 400; i++) { const l = look(2.5 + 0.15 * Math.sin(i / 5)); j.hx = l.hx; j.hy = l.hy; const v = H.viewOf(j); assert.equal(H.viewOf(j), v); if (v !== last) changes += 1; last = v; }
  assert.ok(changes <= 1, `${changes}`);
  const c = look(0); let was = H.viewOf(c); for (let a = 0.5; a < 720; a += 0.5) { Object.assign(c, look(a)); const v = H.viewOf(c), d = (v - was + 360) % 360; assert.ok(d === 0 || d === 1, `${a}: ${was} ${v}`); was = v; }
});

await test('he is seen in joy while he cheers and shows his face, and only then', () => {
  for (const w of [-80, -33, 0, 7, 80]) assert.equal(H.viewOf(look(w, { glad: 1 })), 440 + w);
  for (const a of [95, 135, 180, 270]) assert.equal(H.viewOf(look(a, { glad: 1 })), a);
});

const ids = ['KH01-0', 'SY02-1', 'KL01-2', 'PP02-3', 'KH01-4', 'SY02-5', 'KL01-6'], team = (l) => ({ players: l.map((id) => ({ id, name: id })) });
const frame = (tick, phase) => ({ tick, phase, players: Array.from({ length: 14 }, (_, i) => ({ x: 20 + i * 8, y: 50, vx: 0, vy: 0, dir: 0, act: null, run: 0 })), ball: { x: 5, y: 5, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, to: -1 }, ctl: [-1, -1], events: [], goals: [], score: [0, 0] });
const turnOf = (id) => FACES[personOf(id)].turn, whole = async (id) => { await come(turnOf(id)); await come(FACES[personOf(id)].ways, 144, 128); };

await test('a head that comes late is put on before a kick-off, behind a cut or outside the picture, never in open play', async () => {
  const A = new Actors(); A.setTeams([team(ids), team(ids.map((_, i) => `cpu${i}`))]);
  const [m, , k] = A.men; assert.equal(m.late, true); assert.ok(!m.look.head); assert.ok(m.look.skin.base.length, 'his skin needs no picture');
  A.update(frame(1, 'play'), 0); await whole(ids[0]); await come(turnOf(ids[2])); assert.equal(H.headOf('KL2').ready, false, 'his ways are still to come'); await fail(FACES.KL2.ways); assert.ok(H.headOf('KL2').ready, 'or never: he has the drawn views');
  A.update(frame(2, 'play'), 17); assert.ok(!m.look.head, 'nobody changes before our eyes');
  k.unseen = true; A.update(frame(3, 'play'), 34); assert.ok(k.look.head, 'he was outside the picture'); assert.ok(!m.look.head);
  A.update(frame(4, 'ready'), 51); assert.ok(m.look.head); assert.equal(m.late, false);
  const b = A.men[1]; await whole(ids[1]); A.update(frame(5, 'play'), 68); assert.ok(!b.look.head); A.update(frame(900, 'play'), 90); assert.ok(b.look.head, 'behind a cut');
  assert.ok(!A.men[7].look.head && !A.men[7].look.skin && !A.men[7].late, 'the men of the computer are drawn as ever');
});

await test('a sheet that does not come, or is none: he is drawn as ever, and it is asked for again in the next match', async () => {
  H.headOf('PP3'); await fail(turnOf('PP02-3')); const A = new Actors(); const was = made.length; A.setTeams([team(ids), team(ids)]); assert.ok(made.length > was); assert.ok(!A.men[3].look.head);
  await come(turnOf('PP02-3'), 500, 500); A.update(frame(1, 'ready'), 0); assert.ok(!A.men[3].look.head); assert.equal(A.men[3].late, false);
  for (const x of ['', null, 'ZZ9', 'constructor']) { assert.equal(H.headOf(x), null); assert.equal(H.skinOf(x), null); }
});

const man = (l, px = 12, o = {}) => { const j = F.joints(), cv = document.createElement('canvas'); F.solve(F.poseOf(), 0, 0, o.a ?? Math.PI / 2, j, { tall: l.tall, wide: l.wide }); drawn.length = 0; F.drawMan(cv.getContext('2d'), j, F.inksOf('DT'), l, 7, px, true); return drawn.filter((d) => d[0] === 'drawImage' && d.on === cv); };
await test('with a head one picture is drawn for it, from the cell of his view; without one none; no more strokes than a phone takes', async () => {
  const l = F.lookOf('KH01-0', 0, false); assert.equal(man(l).length, 0);
  l.head = H.headOf('KH0'); l.skin = H.skinOf('KH0'); assert.ok(l.head.ready);
  const p = man(l); assert.equal(p.length, 1); assert.ok(p[0][2] < p[0][1].width / 9 && p[0][3] < p[0][1].height / 8, 'the front'); const back = man(l, 12, { a: -Math.PI / 2 }); assert.deepEqual([Math.floor(back[0][2] / (back[0][1].width / 9)), Math.floor(back[0][3] / (back[0][1].height / 8))], [0, 3]);
  man(l); assert.ok(drawn.filter((d) => d[0] === 'stroke' || d[0] === 'fill').length <= 80);
});

const at = (deg) => ({ a: Math.PI / 2 - (deg * Math.PI) / 180 });
await test('between two drawn views one is made on the graphics card, once, and kept: from the right two cells, so far on as he has turned', async () => {
  const l = F.lookOf('KH01-0', 0, false); l.head = H.headOf('KH0'); assert.ok(l.head.ways); await wait(); card.shots.length = 0;
  const one = man(l, 12, at(7))[0][1]; assert.ok(one.width < 110, 'a view by itself'); const v = l.head.sizes.flatMap((z) => z.made.flatMap((m, d) => (m === one ? [d] : [])))[0]; assert.ok([7, 353].includes(v), `${v}`);
  const s = card.shots[0], cell = (q) => Math.round(q[0] * 9) + 9 * Math.round(q[1] * 8); assert.equal(cell(s.a), B.FROM[v]); assert.equal(cell(s.b), B.TO[v]); assert.equal(cell(s.w), B.FROM[v]); assert.ok(Math.abs(s.t[0] - B.PART[v]) < 1e-6);
  assert.equal(man(l, 12, at(7))[0][1], one); assert.equal(card.shots.length, 1, 'made once'); await wait(8); assert.notEqual(man(l, 12, at(8))[0][1], one, 'the next degree is another one');
  assert.ok(man(l, 12)[0][1].width > 200, 'to us: as it was drawn');
});

await test('when many turn at once only a few views are made in one picture, and the others have the nearest one there is', async () => {
  const l = F.lookOf('KH01-0', 0, false); l.head = H.headOf('KH0'); await wait(20); card.shots.length = 0; const real = performance.now; const t0 = performance.now(); performance.now = () => t0;
  try { for (let d = 20; d < 90; d++) assert.equal(man(l, 12, at(d)).length, 1); } finally { performance.now = real; }
  assert.ok(card.shots.length >= 1 && card.shots.length <= 3, `${card.shots.length}`);
});

await test('without a graphics card, or when a phone takes it away, he has the drawn views; it is asked for again', async () => {
  const l = F.lookOf('KH01-0', 0, false); l.head = H.headOf('KH0'); await wait(20); card.gone = true;
  const had = card.cards; assert.ok(man(l, 12, at(-33))[0][1].width > 200, 'from the sheet'); await wait(20);
  assert.equal(card.cards, had + 1, 'the drawing itself asks for a new one'); assert.ok(man(l, 12, at(-33))[0][1].width < 110, 'and every degree is back');
  card.gone = true; card.there = false; man(l, 12, at(-38)); await wait(20); assert.ok(man(l, 12, at(-39))[0][1].width > 200); assert.equal(card.cards, had + 1);
  card.there = true; await wait(1600); assert.equal(card.cards, had + 2, 'asked for again a little later'); assert.ok(man(l, 12, at(-39))[0][1].width < 110);
});

await test('his ways do not come: nothing of him is cut off, and they are asked for again', async () => {
  const h = H.headOf('PP5'); await come(FACES.PP5.turn); await fail(FACES.PP5.ways); await wait(120); assert.ok(h.ready); assert.equal(h.ways, null);
  const l = F.lookOf('PP02-5', 0, false); l.head = h; const d = man(l, 12, at(90))[0], cell = d[1].width / 9; assert.ok(d[4] >= cell * 0.99, 'the whole width of his cell');
  const n = made.length; H.headOf('PP5'); assert.ok(made.length > n); await come(FACES.PP5.ways, 144, 128); assert.ok(h.ways && h.far);
});

await test('three men close by do not take the large sheets from each other in every picture', async () => {
  let cuts = 0; globalThis.createImageBitmap = async (_i, _x, _y, w, h) => { cuts += 1; return { width: w, height: h, close() {} }; };
  const l = ['PP4', 'PP6', 'SY3'].map((p) => { const k = F.lookOf('KH01-0', 0, false); k.head = H.headOf(p); return k; });
  for (const p of ['PP4', 'PP6', 'SY3']) { await come(FACES[p].turn); await come(FACES[p].ways, 144, 128); }
  await wait(800); for (const k of l) man(k, 66);
  for (const p of ['PP4', 'PP6']) await come(FACES[p].turnBig, 3456, 3072);
  for (let i = 0; i < 40; i++) { for (const k of l) man(k, 66); await wait(4); }
  assert.ok(cuts <= 24, `${cuts} pieces cut`); assert.ok(l[0].head.big && l[0].head.big.src && l[1].head.big.src); assert.equal(l[2].head.big, null);
  await wait(720); man(l[2], 66); assert.ok(l[2].head.big, 'as soon as one is not needed any more it is his turn'); delete globalThis.createImageBitmap;
});

await test('the size it is drawn from is never blown up and at most twice too large', () => {
  const l = F.lookOf('KH01-0', 0, false); l.head = H.headOf('KH0');
  for (const px of [5, 8, 12, 24, 40]) { const [d] = man(l, px); const k = d[8] ? (H.HEAD_H * F.UNIT * l.tall * px) / 150 : 0, s = d[4] / d[8]; assert.ok(s >= k * 0.999, `${px} ${s} ${k}`); assert.ok(s <= Math.max(26 / 204, 2 * k), `${px} ${s} ${k}`); }
});

await test('close by he is drawn from his large sheet, as soon as it is here: one view of it, no larger than it came; until then from the small one', async () => {
  const l = F.lookOf('KH01-0', 0, false); l.head = H.headOf('KH0'); H.sharpHead('KH0');
  const before = man(l, 200)[0]; await wait(); await come(FACES.KH0.turnBig, 3456, 3072); man(l, 200); await wait(90); const after = man(l, 200)[0];
  assert.ok(after[4] > before[4], 'more of him to see'); assert.ok(after[1].width < 2.2 * 204, 'one view'); assert.ok(after[2] < after[1].width / 2, 'it begins at its own edge');
  const small = man(l, 12)[0]; assert.ok(small[1].width > 9 * 20 && small[4] < after[4] / 4, 'far away the small one');
  for (const p of ['KH1', 'KH2', 'KH4', 'SY1']) H.sharpHead(p); assert.equal(H.headOf('KH0').big, null, 'only the last ones are kept'); H.sharpHead('ZZ9');
});

await test('the colours of a skin from a picture: middle, light and shade; nothing from a picture without skin', () => {
  const d = []; for (let i = 0; i < 400; i++) { const v = 120 + (i % 100); d.push(v, v * 0.7, v * 0.5, 255); } const s = H.inksFrom(d), g = (h) => parseInt(h.slice(1, 3), 16);
  assert.ok(g(s.shade) < g(s.base) && g(s.base) < g(s.light)); assert.equal(H.inksFrom(new Array(1600).fill(0)), null); assert.equal(H.inksFrom([200, 150, 120, 255]), null);
});

console.log(`\n${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
