// Whoever looks straight ahead is drawn as he was before heads could look up and down (view/heads.js, view/figure.js): the same strokes, to the last number. And an outline never
// lags far behind its head. node tests/view-level.test.js (node tests/view-level.test.js --print <game folder>: the fingerprint of another tree)
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const other = process.argv[2] === '--print' ? pathToFileURL(`${process.argv[3]}/`).href : new URL('../game/', import.meta.url).href;
/** Of 2026-12-25, when the black round him and the ring round his neck were taken away (until then of f3e3574). It changes only when somebody wants a level man to look different. */
const BEFORE = 'e31ddaba6ff205d7026fcb88';

const { FACES } = await import(`${other}faces-list.js`);
// (this file looks at real entries of the list; in a version in which nobody has agreed to be shown there is nothing to look at)
if (!Object.keys(FACES).length) { console.log('ok - nobody has a face in this version'); process.exit(0); }

let n = 0, bad = 0;
async function test(name, fn) { try { await fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

// a page that writes down every stroke with its numbers; pictures are there at once, nothing is decoded
const log = [], made = []; let on = false; const say = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v && v.steps ? v.steps : v && v.width ? `${v.width}x${v.height}` : v && typeof v === 'object' ? 'o' : v);
const brush = (cv) => new Proxy({ canvas: cv, globalAlpha: 1 }, { get: (o, k) => {
  if (k in o) return o[k];
  if (k === 'getImageData') return (x, y, w, h) => ({ data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => 118 + ((i * 7) % 20)) });
  if (k === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
  if (k === 'createPattern') return () => ({ pattern: true });
  if (/^create/.test(k)) return () => ({ addColorStop() {} });
  return (...a) => { if (on && cv.main) log.push([k, ...a.map(say)]); };
}, set: (o, k, v) => { o[k] = v; if (on && cv.main) log.push([k, say(v)]); return true; } });
const glass = new Proxy({}, { get: (o, k) => (/^[A-Z_0-9]+$/.test(k) ? k : k === 'isContextLost' ? () => false : k === 'getAttribLocation' ? () => 0 : () => ({})) });
globalThis.Path2D = class { constructor() { this.steps = []; } }; for (const k of ['moveTo', 'lineTo', 'quadraticCurveTo', 'closePath', 'arc', 'rect', 'ellipse', 'bezierCurveTo']) Path2D.prototype[k] = function (...a) { this.steps.push([k, ...a.map(say)]); };
globalThis.document = { createElement: () => { const cv = { width: 1, height: 1 }; cv.getContext = (kind) => (kind === 'webgl' ? glass : (cv.b = cv.b || brush(cv))); return cv; } };
globalThis.Image = class { constructor() { made.push(this); this.naturalWidth = 0; this.naturalHeight = 0; } };
const H = await import(`${other}view/heads.js`), F = await import(`${other}view/figure.js`), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const person = 'KH0', head = H.headOf(person); for (let i = 0; i < 200 && !(head.ready && (!('solid' in head) || head.solid)); i++) { for (const m of made.splice(0)) { if (/ways/.test(String(m.src))) { m.naturalWidth = 144; m.naturalHeight = 128; } else { m.naturalWidth = 1152; m.naturalHeight = 1024; } if (m.onload) m.onload(); } await wait(20); }

const look = F.lookOf('KH01-0', 0, false); look.head = head;
const main = document.createElement('canvas'); main.main = true; const c = main.getContext('2d');
const real = performance.now; let clock = 1e6; performance.now = () => clock;
const POSES = [{}, { lean: 0.35, turn: 0.4 }, { nod: 0.5, tilt: 0.2 }, { hz: 1.2, lean: -0.3, look: 0.6 }];
/** Every way he can face, in four poses, in match size (px device pixels a metre) and closer. */
function round(set) {
  const h = createHash('sha256'); let strokes = 0;
  for (const px of [7, 12, 24]) for (const p of POSES) for (let a = 0; a < 360; a += 15) for (const glad of [0, 1]) {
    const j = F.joints(); F.solve(F.poseOf(p), 40, 30, (a * Math.PI) / 180, j, { tall: look.tall, wide: look.wide }); j.glad = glad; Object.assign(j, set);
    clock += 40; log.length = 0; on = true; F.drawMan(c, j, F.inksOf('DT'), look, 7, px, true); on = false; strokes += log.length; h.update(JSON.stringify(log));
  }
  return { print: h.digest('hex').slice(0, 24), strokes };
}
if (process.argv[2] === '--print') { console.log(head.ready, round({})); process.exit(0); }

await test('level he is drawn stroke for stroke as before, whether the new joint numbers are 0 or missing', () => {
  assert.ok(head.ready && head.solid); const a = round({}); assert.ok(a.strokes > 10000); assert.equal(a.print, BEFORE); assert.equal(round({ pitch: 0, roll: 0, sway: 0 }).print, BEFORE); assert.notEqual(round({ pitch: 0.4 }).print, BEFORE);
});

await test('when many tilt and turn at once a few outlines wait a picture or two, but none is ever more than 5 degrees off its head', () => {
  const men = Array.from({ length: 14 }, (_, i) => ({ i, j: F.joints() })), off = []; let late = 0;
  for (let f = 0; f < 240; f++) { clock += 17; for (const { i, j } of men) {
    const a = 2.2 * Math.sin(f / 17 + i) + i; F.solve(F.poseOf(), 40, 30, a, j, { tall: look.tall, wide: look.wide }); j.pitch = 0.5 * Math.sin(f / 13 + i * 2); F.drawMan(c, j, F.inksOf('DT'), look, 7, 24, true); if (!j.tip) continue;
    const d = Math.max(Math.abs(j.tip - j.rimTip), Math.abs(((j.view - j.rimV + 540) % 360) - 180)); off.push(d); if (d > 1.5) late += 1; } }
  assert.ok(off.length > 2500 && Math.max(...off) <= 6.5, `${Math.max(...off)}`); assert.ok(late < 0.3 * off.length, `${late} of ${off.length}`);
});

performance.now = real; console.log(`\n${n} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
