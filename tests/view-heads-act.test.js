// The faces in motion (game/view/heads.js with the pictures `act`): what the card is told, that nothing piles up, what happens without a card, and that a player who has
// no such pictures is drawn as before. (The pictures named here are made up: nothing is decoded.) node tests/view-heads-act.test.js
import assert from 'node:assert/strict';
import { FACES } from '../game/faces-list.js';

// (this file looks at real entries of the list; in a version in which nobody has agreed to be shown there is nothing to look at)
if (!Object.keys(FACES).length) { console.log('ok - nobody has a face in this version'); process.exit(0); }

let n = 0, bad = 0;
async function test(name, fn) { try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

// a page that can make canvases and pictures, and writes down what is drawn; nothing is decoded: a test says when a picture is there
const made = [], drawn = [], canvases = { n: 0 };
const brush = (cv) => new Proxy({ canvas: cv, globalAlpha: 1 }, { get: (o, k) => {
  if (k in o) return o[k];
  if (k === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) });
  if (k === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  if (k === 'createPattern') return () => ({ pattern: true });
  if (/^create/.test(k)) return () => ({ addColorStop() {} });
  return (...a) => { drawn.push(Object.assign([k, ...a], { on: cv })); };
}, set: (o, k, v) => { o[k] = v; return true; } });
// a graphics card that draws nothing and writes down what it was given; `gone` = a phone has taken it away
const card = { there: true, gone: false, cards: 0, up: 0, set: {}, shots: [], name: 'a real one', units: 16 };
function cardOf() {
  if (!card.there) return null; card.cards += 1; card.gone = false;
  return new Proxy({}, { get: (o, k) => {
    if (/^[A-Z_0-9]+$/.test(k)) return k;
    if (k === 'isContextLost') return () => card.gone; if (k === 'getUniformLocation') return (_p, name) => name; if (k === 'getAttribLocation') return () => 0;
    if (k === 'getExtension') return () => ({ UNMASKED_RENDERER_WEBGL: 1 }); if (k === 'getParameter') return (what) => (what === 'MAX_TEXTURE_IMAGE_UNITS' ? card.units : card.name);
    if (k === 'texImage2D') return () => { card.up += 1; };
    if (/^uniform/.test(k)) return (name, ...v) => { card.set[name] = v[0] && v[0].length ? [...v[0]] : v; };
    if (k === 'drawArrays') return () => { card.shots.push({ ...card.set }); };
    return () => ({});
  } });
}
globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} closePath() {} arc() {} rect() {} ellipse() {} bezierCurveTo() {} };
globalThis.document = { createElement: () => { canvases.n += 1; const cv = { width: 1, height: 1 }; cv.getContext = (kind) => (kind === 'webgl' ? cardOf() : (cv.b = cv.b || brush(cv))); return cv; } };
globalThis.Image = class { constructor() { made.push(this); this.naturalWidth = 0; this.naturalHeight = 0; } };
const B = await import('../game/view/between.js'), H = await import('../game/view/heads.js'), F = await import('../game/view/figure.js'), { Actors } = await import('../game/view/actors.js');
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const come = async (url, w = 1152, h = 1024) => { const i = made.filter((m) => String(m.src).endsWith(url)).pop(); assert.ok(i, `asked for ${url}`); i.naturalWidth = w; i.naturalHeight = h; i.onload(); await wait(180); };
const fail = async (url) => { made.filter((m) => String(m.src).endsWith(url)).pop().onerror(); await wait(); };
const look = (deg, o = {}) => ({ hx: Math.sin((deg * Math.PI) / 180), hy: Math.cos((deg * Math.PI) / 180), ...o });

const ACTS = { act: 'faces/T-act.webp', actWays: 'faces/T-actways.webp', actMove: 'faces/T-actmove.webp' };
for (const p of Object.keys(FACES)) for (const k of [...Object.keys(ACTS), 'actBig']) delete FACES[p][k];
/** The calm pictures of a player come, and those of his expressions where he has some. */
async function here(p, acts) {
  if (acts) for (const [k, f] of Object.entries(ACTS)) FACES[p][k] = f.replace('T', p); H.headOf(p); await come(FACES[p].ways, 144, 128); await come(FACES[p].turn);
  if (acts) { await wait(300); await come(FACES[p].actWays, 144, 128); await come(FACES[p].actMove, 288, acts * 32); await wait(300); await come(FACES[p].act); for (let i = 0; i < 100 && !H.headOf(p).act.ready && !H.headOf(p).act.lost; i++) await wait(30); }
  return H.headOf(p);
}
const lookOf = (p) => { const l = F.lookOf('KH01-0', 0, false); l.head = H.headOf(p); return l; };
/** One man drawn: j is his own from picture to picture. */
function man(l, j, deg, px, mien, o = {}) { const cv = document.createElement('canvas'); F.solve(F.poseOf(), 0, 0, Math.PI / 2, j, { tall: l.tall, wide: l.wide }); Object.assign(j, look(deg), { pitch: 0, roll: 0, sway: 0, mien }, o); drawn.length = 0; F.drawMan(cv.getContext('2d'), j, F.inksOf('DT'), l, 7, px, true); return drawn.filter((d) => d[0] === 'drawImage' && d.on === cv); }
const mien = (...w) => Float32Array.from(w);
let clock = 0; const real = performance.now.bind(performance); performance.now = () => real() + clock;

await test('a player without pictures of it: his face stays as it was, whatever he feels, and joy is his joy as before', async () => {
  const h = await here('KH0', 0), l = lookOf('KH0'); for (let i = 0; i < 100 && !h.ready; i++) await wait(30); assert.ok(h.ready && !h.act);
  const say = (d) => d.map((q) => q.slice(2).map((v) => (typeof v === 'number' ? Math.round(v * 1e3) / 1e3 : v))); assert.deepEqual(say(man(l, F.joints(), 0, 24, mien(1, 0, 0, 1, 0))), say(man(l, F.joints(), 0, 24, null)));
  const j = F.joints(); man(l, j, 0, 24, mien(0, 0, 0, 0, 1), { glad: 1 }); assert.equal(H.viewOf(j), B.GLAD + B.JOY_TO); assert.ok(card.shots.every((s) => !s.s1));
});

await test('with them the card is told both expressions and the lids, between which views, and how much of each; joy is one of them; all calm it is the calm view', async () => {
  const h = await here('KH1', 10), l = lookOf('KH1'), j = F.joints(); assert.ok(h.act && h.act.ready, 'ready'); assert.equal(h.act.fields.wide, 288); assert.equal(h.act.fields.high, 128 + 320);
  man(l, j, 0, 40, mien(0, 0, 0, 0, 0)); await wait(20); card.shots.length = 0; clock += 40; man(l, j, 33, 40, mien(0.6, 0.4, 0, 1, 0)); const s = card.shots.at(-1); assert.ok(s, 'made');
  const near = (a, b) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) < 1e-5), `${a} ${b}`); near([s.s1[0], s.s1[1]], [0.3, 0.6]); near([s.s2[0], s.s2[1]], [0.3, 0.4]); near([s.s3[0], s.s3[1]], [0.3, 1]);
  clock += 40; man(l, j, 0, 40, mien(0, 0, 0, 0, 0.8), { glad: 1 }); assert.equal(H.viewOf(j, true), 0, 'a calm view, with joy in it'); const t = card.shots.at(-1); near([t.s1[1]], [0.8]); assert.equal(t.s2[1], 0); assert.equal(t.s3[1], 0);
  const before = card.shots.length; clock += 40; man(l, j, 0, 40, mien(0, 0, 0, 0, 0)); assert.equal(card.shots.length, before, 'calm: as it was drawn');
});

await test('round to the side it goes back to the calm face, behind that nothing is made; far off neither', async () => {
  const l = lookOf('KH1'), at = (deg, px) => { const j = F.joints(); man(l, j, deg, px, mien(0, 0, 0, 0, 0)); clock += 40; card.shots.length = 0; man(l, j, deg, px, mien(1, 0, 0, 0, 0)); const s = card.shots.filter((q) => q.s1 && q.s1[1] > 0).at(-1); part = s ? s.s1[0] : 0; return s ? s.s1[1] : 0; }; let part = 0;
  assert.equal(at(60, 40), 1); assert.equal(at(-85, 40), 1, 'from the side it still moves'); assert.ok(Math.abs(part - 9) < 1e-5, 'the last view, a step round to the left'); assert.equal(at(85, 40), 1); assert.ok(Math.abs(part - 11) < 1e-5, `to the right ${part}`); const a = at(90, 40), b = at(96, 40); assert.ok(a < 1 && a > b && b > 0, `${a} ${b}`); for (const d of [101, 140, 180, 255]) { card.set = {}; assert.equal(at(d, 40), 0, `${d}`); } card.set = {}; assert.equal(at(0, 1), 0, 'far off');
});

await test('nothing piles up: a thousand different faces of one man need one picture of his own, and few are made at once', async () => {
  const l = lookOf('KH1'), j = F.joints(); man(l, j, 0, 40, mien(0, 0, 0, 0, 0)); man(l, j, 0, 40, mien(0.5, 0, 0, 0, 0)); const n0 = canvases.n, own = j.own.pic, up = card.up; let mine = 0;
  for (let i = 0; i < 1000; i++) { clock += 17; mine += 1; man(l, j, (i * 7) % 60, 40, mien(0.55 + 0.45 * Math.sin(i), 0, 0, i % 50 ? 0 : 1, 0)); } assert.equal(j.own.pic, own); assert.ok(canvases.n - n0 - mine < 8, `${canvases.n - n0 - mine} canvases more`); assert.ok(card.up - up < 8, `${card.up - up} pictures more on the card`);
  const men = Array.from({ length: 14 }, () => F.joints()); for (const m of men) { man(l, m, 5, 40, mien(0, 0, 0, 0, 0)); man(l, m, 5, 40, mien(0.4, 0, 0, 0, 0)); } let most = 0;
  for (let i = 0; i < 40; i++) { clock += 40; card.shots.length = 0; for (const m of men) man(l, m, 5, 40, mien(0.4 + 0.5 * Math.abs(Math.sin(i)), 0, 0, 0, 0)); most = Math.max(most, card.shots.length); } assert.ok(most >= 4 && most <= 14, `${most} in one picture`);
});

await test('his face does not change in the middle of an expression when the pictures come: only out of a calm moment', async () => {
  const l = lookOf('KH1'), j = F.joints(); j.acts = null; card.set = {}; card.shots.length = 0; clock += 40; man(l, j, 0, 40, mien(1, 0, 0, 0, 0)); assert.ok(card.shots.every((s) => !s.s1)); man(l, j, 0, 40, mien(0, 0, 0, 0, 0)); clock += 40; man(l, j, 0, 40, mien(1, 0, 0, 0, 0)); assert.ok(card.shots.some((s) => s.s1 && s.s1[1] === 1));
});

await test('pictures that do not come, or of another size: he goes on as before', async () => {
  for (const [k, f] of Object.entries(ACTS)) FACES.KL2[k] = f.replace('T', 'KL2'); H.headOf('KL2'); await come(FACES.KL2.ways, 144, 128); await come(FACES.KL2.turn); await wait(300); await come(FACES.KL2.actWays, 100, 100); await come(FACES.KL2.actMove, 288, 256); await wait(200);
  const h = H.headOf('KL2'), l = lookOf('KL2'), j = F.joints(); assert.ok(h.ready && h.act.lost && !h.act.ready); assert.ok(man(l, j, 0, 24, mien(1, 0, 0, 0, 0)).length >= 1); man(l, j, 0, 24, null, { glad: 1 }); assert.equal(H.viewOf(j), B.GLAD + B.JOY_TO);
});

await test('without a graphics card the drawn view of the strongest expression is laid over the calm one, and nothing is made', async () => {
  const l = lookOf('KH1'), j = F.joints(); man(l, j, 0, 40, mien(0, 0, 0, 0, 0)); card.gone = true; card.there = false; clock += 200; man(l, j, 3, 40, mien(0.5, 0, 0, 0, 0)); await wait(20); card.shots.length = 0;
  const calm = man(l, j, 0, 40, mien(0, 0, 0, 0, 0)).length, d = man(l, j, 0, 40, mien(0.9, 0, 0, 0, 0)); assert.equal(d.length, calm + 1); assert.equal(card.shots.length, 0);
});

console.log(`\n${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
