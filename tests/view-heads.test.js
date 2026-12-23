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
  return (...a) => { drawn.push([k, ...a]); };
}, set: (o, k, v) => { o[k] = v; return true; } });
globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} closePath() {} arc() {} rect() {} ellipse() {} bezierCurveTo() {} };
globalThis.document = { createElement: () => { const cv = { width: 1, height: 1 }; cv.getContext = () => (cv.b = cv.b || brush(cv)); return cv; } };
globalThis.Image = class { constructor() { made.push(this); this.naturalWidth = 0; this.naturalHeight = 0; } };
const H = await import('../game/view/heads.js'), F = await import('../game/view/figure.js'), { Actors } = await import('../game/view/actors.js');
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const come = async (url, w = 1024, h = 768) => { const i = made.filter((m) => String(m.src).endsWith(url)).pop(); assert.ok(i, `asked for ${url}`); i.naturalWidth = w; i.naturalHeight = h; i.onload(); await wait(180); };
const fail = async (url) => { made.filter((m) => String(m.src).endsWith(url)).pop().onerror(); await wait(); };
const look = (deg, o = {}) => ({ hx: Math.sin((deg * Math.PI) / 180), hy: Math.cos((deg * Math.PI) / 180), ...o });

await test('every 5 degrees another side of a head, right as they are and left mirrored; the front and the back are never mirrored', () => {
  for (const [deg, cell] of Array.from({ length: 37 }, (_, c) => [c * 5, c])) for (const side of [1, -1]) {
    const j = look(deg * side); assert.equal(H.viewOf(j), cell, `${deg}`); assert.equal(H.mirrored(j, cell), side < 0 && cell > 0 && cell < 36, `${deg * side}`);
  }
});

await test('nobody flickers: along a border the head stays as it is, asked again it says the same, and a real turn turns it', () => {
  const j = look(1); H.viewOf(j); let changes = 0, last = 0;
  for (let i = 0; i < 400; i++) { const l = look(2.5 + 0.9 * Math.sin(i / 5)); j.hx = l.hx; j.hy = l.hy; const v = H.viewOf(j); assert.equal(H.viewOf(j), v); if (v !== last) changes += 1; last = v; }
  assert.equal(changes, 0);
  const b = look(90); H.viewOf(b); Object.assign(b, look(0)); assert.equal(H.viewOf(b), 0); Object.assign(b, look(-1.5)); H.viewOf(b); assert.equal(b.flip, false, 'a small step over the middle does not mirror him'); Object.assign(b, look(-50)); H.viewOf(b); assert.equal(b.flip, true);
  const seen = []; const c = look(0); for (let a = 0; a < 360; a += 1) { Object.assign(c, look(a)); const v = H.viewOf(c); if (seen.at(-1) !== v) seen.push(v); } assert.deepEqual(seen, [...Array(37).keys(), ...[...Array(36).keys()].reverse()]);
});

await test('he is seen in joy while he cheers and shows his face, and only then', () => {
  assert.equal(H.viewOf(look(0, { glad: 1 })), 37); assert.equal(H.viewOf(look(40, { glad: 1 })), 41); assert.equal(H.viewOf(look(90, { glad: 1 })), 46); assert.equal(H.mirrored(look(-45, { glad: 1, flip: true }), 41), true);
  for (const a of [95, 135, 180]) assert.equal(H.viewOf(look(a, { glad: 1 })), a / 5);
});

const ids = ['KH01-0', 'SY02-1', 'KL01-2', 'PP02-3', 'KH01-4', 'SY02-5', 'KL01-6'], team = (l) => ({ players: l.map((id) => ({ id, name: id })) });
const frame = (tick, phase) => ({ tick, phase, players: Array.from({ length: 14 }, (_, i) => ({ x: 20 + i * 8, y: 50, vx: 0, vy: 0, dir: 0, act: null, run: 0 })), ball: { x: 5, y: 5, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, to: -1 }, ctl: [-1, -1], events: [], goals: [], score: [0, 0] });
const turnOf = (id) => FACES[personOf(id)].turn;

await test('a head that comes late is put on before a kick-off, behind a cut or outside the picture, never in open play', async () => {
  const A = new Actors(); A.setTeams([team(ids), team(ids.map((_, i) => `cpu${i}`))]);
  const [m, , k] = A.men; assert.equal(m.late, true); assert.ok(!m.look.head); assert.ok(m.look.skin.base.length, 'his skin needs no picture');
  A.update(frame(1, 'play'), 0); await come(turnOf(ids[0])); await come(turnOf(ids[2]));
  A.update(frame(2, 'play'), 17); assert.ok(!m.look.head, 'nobody changes before our eyes');
  k.unseen = true; A.update(frame(3, 'play'), 34); assert.ok(k.look.head, 'he was outside the picture'); assert.ok(!m.look.head);
  A.update(frame(4, 'ready'), 51); assert.ok(m.look.head); assert.equal(m.late, false);
  const b = A.men[1]; await come(turnOf(ids[1])); A.update(frame(5, 'play'), 68); assert.ok(!b.look.head); A.update(frame(900, 'play'), 90); assert.ok(b.look.head, 'behind a cut');
  assert.ok(!A.men[7].look.head && !A.men[7].look.skin && !A.men[7].late, 'the men of the computer are drawn as ever');
});

await test('a sheet that does not come, or is none: he is drawn as ever, and it is asked for again in the next match', async () => {
  H.headOf('PP3'); await fail(turnOf('PP02-3')); const A = new Actors(); const was = made.length; A.setTeams([team(ids), team(ids)]); assert.ok(made.length > was); assert.ok(!A.men[3].look.head);
  await come(turnOf('PP02-3'), 500, 500); A.update(frame(1, 'ready'), 0); assert.ok(!A.men[3].look.head); assert.equal(A.men[3].late, false);
  for (const x of ['', null, 'ZZ9', 'constructor']) { assert.equal(H.headOf(x), null); assert.equal(H.skinOf(x), null); }
});

const man = (l, px = 12, o = {}) => { const j = F.joints(), cv = document.createElement('canvas'); F.solve(F.poseOf(), 0, 0, o.a ?? Math.PI / 2, j, { tall: l.tall, wide: l.wide }); drawn.length = 0; F.drawMan(cv.getContext('2d'), j, F.inksOf('DT'), l, 7, px, true); return drawn.filter((d) => d[0] === 'drawImage'); };
await test('with a head one picture is drawn for it, from the cell of his view; without one none; no more strokes than a phone takes', async () => {
  const l = F.lookOf('KH01-0', 0, false); assert.equal(man(l).length, 0);
  l.head = H.headOf('KH0'); l.skin = H.skinOf('KH0'); assert.ok(l.head.ready);
  const p = man(l); assert.equal(p.length, 1); assert.ok(p[0][2] < p[0][1].width / 8 && p[0][3] < p[0][1].height / 6, 'the front'); const back = man(l, 12, { a: -Math.PI / 2 }); assert.deepEqual([Math.floor(back[0][2] / (back[0][1].width / 8)), Math.floor(back[0][3] / (back[0][1].height / 6))], [4, 4]);
  man(l); assert.ok(drawn.filter((d) => d[0] === 'stroke' || d[0] === 'fill').length <= 80);
});

await test('the size it is drawn from is never blown up and at most twice too large', () => {
  const l = F.lookOf('KH01-0', 0, false); l.head = H.headOf('KH0');
  for (const px of [5, 8, 12, 24, 40]) { const [d] = man(l, px); const k = d[8] ? (H.HEAD_H * F.UNIT * l.tall * px) / 150 : 0, s = d[4] / d[8]; assert.ok(s >= k * 0.999, `${px} ${s} ${k}`); assert.ok(s <= Math.max(0.125, 2 * k), `${px} ${s} ${k}`); }
});

await test('close by he is drawn from his large sheet, as soon as it is here: one view of it, no larger than it came; until then from the small one', async () => {
  const l = F.lookOf('KH01-0', 0, false); l.head = H.headOf('KH0'); H.sharpHead('KH0');
  const before = man(l, 200)[0]; await wait(); await come(FACES.KH0.turnBig, 3072, 2304); man(l, 200); await wait(90); const after = man(l, 200)[0];
  assert.ok(after[4] > before[4], 'more of him to see'); assert.ok(after[1].width < 2.2 * 204, 'one view'); assert.ok(after[2] < after[1].width / 2, 'it begins at its own edge');
  const small = man(l, 12)[0]; assert.ok(small[1].width > 8 * 20 && small[4] < after[4] / 4, 'far away the small one');
  for (const p of ['KH1', 'KH2', 'KH4', 'SY1']) H.sharpHead(p); assert.equal(H.headOf('KH0').big, null, 'only the last ones are kept'); H.sharpHead('ZZ9');
});

await test('the colours of a skin from a picture: middle, light and shade; nothing from a picture without skin', () => {
  const d = []; for (let i = 0; i < 400; i++) { const v = 120 + (i % 100); d.push(v, v * 0.7, v * 0.5, 255); } const s = H.inksFrom(d), g = (h) => parseInt(h.slice(1, 3), 16);
  assert.ok(g(s.shade) < g(s.base) && g(s.base) < g(s.light)); assert.equal(H.inksFrom(new Array(1600).fill(0)), null); assert.equal(H.inksFrom([200, 150, 120, 255]), null);
});

console.log(`\n${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
