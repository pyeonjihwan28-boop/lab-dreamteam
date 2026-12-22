// The hands of the hand-played match (live-input.js) on a page that is only pretended: keys, buttons and the stick go in, the
// messages of MATCH_CONTRACT.md "Input" come out. node tests/live-input.test.js
import assert from 'node:assert/strict';
import { readInput } from '../game/live-sim.js';
import { CHARGE_MS, HOLD_MS, MatchInput } from '../game/live-input.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

/** A page with the controls the match screen has, a clock that is set by hand, and what the match would be sent. */
function page(over = {}) {
  const at = new Map(), target = () => { const l = {}; return { addEventListener: (k, f) => { l[k] = f; }, removeEventListener: (k) => { delete l[k]; }, fire: (k, e) => l[k] && l[k](e), has: (k) => !!l[k], style: {} }; };
  const doc = target(), clock = { now: 1000 }, win = { ...target(), performance: { now: () => clock.now } };
  const box = { left: 0, top: 0, width: 100, height: 100 };
  const root = { ...target(), ownerDocument: doc, querySelector: (s) => { if (!at.has(s)) at.set(s, { ...target(), getBoundingClientRect: () => box, setPointerCapture() {} }); return at.get(s); } };
  const sent = [], asked = [];
  const host = { on: () => true, ball: () => true, send: (m) => sent.push(m), gauge() {}, sig: (k, d) => asked.push([k, d]), first() {}, pkOpen: () => false, pkChoose: (k) => asked.push(['pk', k]), pause: () => asked.push('pause'), mic: () => false, story: () => false, ...over };
  const input = new MatchInput(root, win, host);
  const key = (type, code, o = {}) => doc.fire(type, { type, code, target: null, preventDefault() {}, ...o });
  return { input, sent, asked, clock, doc, win, root, el: (s) => root.querySelector(s), last: () => sent.at(-1), down: (c, o) => key('keydown', c, o), up: (c, o) => key('keyup', c, o) };
}
const ev = (x, y, id = 1) => ({ pointerId: id, clientX: x, clientY: y, preventDefault() {} });

test('a message has every field the match reads, and nothing it does not know', () => {
  const p = page();
  p.down('ArrowRight');
  const known = Object.keys(readInput(null));
  assert.deepEqual(Object.keys(p.last()).filter((k) => !known.includes(k)), []);
  assert.deepEqual(readInput(p.last()), { ...readInput(null), mx: 1 });
  assert.deepEqual(readInput(JSON.parse(JSON.stringify(p.last()))), readInput(p.last()), 'as it comes over the line');
});

test('the way: arrows and WASD, two at once are no faster, a key let go is let go', () => {
  const p = page();
  p.down('KeyD'); p.down('ArrowUp');
  assert.ok(Math.abs(Math.hypot(p.last().mx, p.last().my) - 1) < 1e-9 && p.last().my < 0);
  p.up('KeyD'); assert.deepEqual([p.last().mx, p.last().my], [0, -1]);
  p.win.fire('blur'); assert.deepEqual([p.last().mx, p.last().my], [0, 0], 'the window lost the keyboard');
});

test('Space at the ball: short is a pass, held is a shot with the power of the gauge; without the ball it is a tackle at once', () => {
  const p = page();
  p.down('Space'); assert.deepEqual([p.last().h, p.last().a, p.last().b], [1, 0, 0], 'the leg goes back at once');
  p.clock.now += HOLD_MS - 20; p.up('Space'); assert.deepEqual([p.last().h, p.last().a, p.last().b], [0, 1, 0]);
  p.down('Space'); p.clock.now += (HOLD_MS + CHARGE_MS) / 2;
  assert.deepEqual([p.input.hand(p.clock.now).shot, Math.round(p.input.hand(p.clock.now).power * 100)], [true, Math.round((50 * (HOLD_MS + CHARGE_MS)) / CHARGE_MS)]);
  p.up('Space'); assert.deepEqual([p.last().a, p.last().b, p.last().p], [1, 1, 50]);
  const q = page({ ball: () => false });
  q.down('Space'); assert.equal(q.last().a, 1); q.up('Space'); assert.equal(q.last().a, 1);
  q.down('Space', { repeat: true }); assert.equal(q.last().a, 1, 'a key that repeats is one press');
});

test('the touch controls: the stick to its rim, the three buttons', () => {
  const p = page();
  p.el('#lv-stick').onpointerdown(ev(100, 50)); assert.deepEqual([p.last().mx, p.last().my], [1, 0]);
  p.el('#lv-stick').onpointermove(ev(50, 400)); assert.deepEqual([p.last().mx, p.last().my], [0, 1], 'past the rim is the rim');
  p.el('#lv-stick').onpointermove(ev(0, 50, 2)); assert.deepEqual([p.last().mx, p.last().my], [0, 1], 'another finger is another finger');
  p.el('#lv-a').onpointerdown(ev(0, 0, 3)); p.el('#lv-c').onpointerdown(ev(0, 0, 4));
  assert.deepEqual([p.last().a, p.last().c, p.last().my], [1, 1, 1]);
  p.el('#lv-b').onpointerdown(ev(0, 0, 3)); p.clock.now += 300; p.el('#lv-b').onpointerup(ev(0, 0, 3));
  assert.ok(p.last().b === 1 && p.last().p > 40 && p.last().p < 50, `power ${p.last().p}`);
  p.el('#lv-stick').onpointerup(ev(0, 0)); assert.deepEqual([p.last().mx, p.last().my], [0, 0]);
});

test('건너뛰기 is any key or touch, only while a story is told; a plan and a way in the 승부차기 go out at once', () => {
  let story = true;
  const p = page({ story: () => story });
  p.down('KeyT'); assert.equal(p.last().x, 1);
  p.down('KeyT', { repeat: true }); p.up('KeyT'); assert.equal(p.last().x, 1);
  p.root.fire('pointerdown', ev(5, 5)); assert.equal(p.last().x, 2);
  p.down('KeyP'); assert.equal(p.last().x, 2, 'P is the pause');
  story = false; p.down('ArrowLeft'); assert.deepEqual([p.last().x, p.last().mx], [2, -1]);
  p.input.setPlan(134); assert.equal(p.last().t, 134);
  p.input.pick(3, 4); assert.deepEqual([p.last().k, p.last().kn], [3, 4]);
  p.input.destroy(); assert.ok(!p.doc.has('keydown') && !p.win.has('blur') && !p.root.has('pointerdown'), 'nothing is left on the page');
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
