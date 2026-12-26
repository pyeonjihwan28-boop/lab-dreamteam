// The hands of the hand-played match (live-input.js, live-pad.js) on a page that is only pretended: keys, buttons, the stick and a
// gamepad go in, the messages of MATCH_CONTRACT.md "Input" come out. node tests/live-input.test.js
import assert from 'node:assert/strict';
import { readInput } from '../game/live-sim.js';
import { BUTTONS, CHARGE_MS, HOLD_MS, KEYS, LOB_MS, MatchInput, namesOf } from '../game/live-input.js';
import { PAD, feltOf, padNames, stickOf, wayTo } from '../game/live-pad.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

/** A page with the controls the match screen has, a clock that is set by hand, and what the match would be sent. */
function page(over = {}) {
  const at = new Map(), target = () => { const l = {}; return { addEventListener: (k, f) => { l[k] = f; }, removeEventListener: (k) => { delete l[k]; }, fire: (k, e) => l[k] && l[k](e), has: (k) => !!l[k], style: {} }; };
  const pads = [], waits = [], clock = { now: 1000 };
  const doc = target(), win = { ...target(), performance: { now: () => clock.now }, navigator: { getGamepads: () => pads } };
  const box = { left: 0, top: 0, width: 100, height: 100 };
  const root = { ...target(), ownerDocument: doc, querySelector: (s) => { if (!at.has(s)) at.set(s, { ...target(), getBoundingClientRect: () => box, setPointerCapture() {} }); return at.get(s); } };
  const sent = [], asked = [], is = { ball: true, coming: false, still: false, story: false, pk: false, on: true };
  const host = {
    on: () => is.on, still: () => is.still, ball: () => is.ball, coming: () => is.coming, send: (m) => sent.push(m), gauge() {}, sig: (k, d) => asked.push([k, d]), first() {}, story: () => is.story,
    pkOpen: () => is.pk, pkChoose: (k) => { asked.push(['pk', k]); is.pk = false; }, pause: () => asked.push('pause'), mic: () => false, plan: (k, again) => asked.push(['plan', k, !!again]), plate: () => asked.push('plate'),
    device: (k) => asked.push(['device', k]), away: () => asked.push('away'), ...over,
  };
  // the gauge that is full and the lob go by themselves: their timers run on the page's clock
  const real = [globalThis.setTimeout, globalThis.clearTimeout], input = new MatchInput(root, win, host);
  const timed = (fn) => {
    globalThis.setTimeout = (f, ms) => { const w = { f, at: clock.now + ms }; waits.push(w); return w; };
    globalThis.clearTimeout = (w) => { if (waits.includes(w)) waits.splice(waits.indexOf(w), 1); };
    try { return fn(); } finally { [globalThis.setTimeout, globalThis.clearTimeout] = real; }
  };
  const run = (ms) => { const end = clock.now + ms; for (const w of waits.filter((x) => x.at <= end)) { clock.now = Math.max(clock.now, w.at); waits.splice(waits.indexOf(w), 1); timed(w.f); } clock.now = end; };
  const key = (type, code, o = {}) => timed(() => doc.fire(type, { type, code, target: null, preventDefault() {}, ...o }));
  const last = () => sent.at(-1), of = (letters) => letters.split('').map((k) => last()[k]).join('');
  return { input, is, sent, asked, clock, run, doc, win, root, pads, el: (s) => root.querySelector(s), on: (s, type, e) => timed(() => root.querySelector(s)[`on${type}`](e)), last, of, down: (c, o) => key('keydown', c, o), up: (c, o) => key('keyup', c, o), poll: () => timed(() => input.poll()) };
}
const ev = (x, y, id = 1) => ({ pointerId: id, clientX: x, clientY: y, preventDefault() {} });
const near = (a, b, d = 1e-9) => Math.abs(a - b) <= d;
/** The power of a shot whose own key was held for so long. */
const power = (ms) => Math.round((ms / (CHARGE_MS - HOLD_MS)) * 100);

test('no key and no button means two things, and none of them is the browser\'s', () => {
  for (const table of [KEYS, BUTTONS]) { const all = Object.values(table).flat(); assert.equal(new Set(all).size, all.length); }
  assert.ok(!Object.values(KEYS).flat().some((c) => /^(Tab|F\d+|Enter|Meta|Alt|Control)/.test(c)));
  // whoever moves with W A S D has everything under the right hand, whoever moves with the arrows under the left
  for (const what of ['pass', 'shot', 'skill', 'other', 'through', 'lob']) { assert.equal(KEYS[what].length, 2, what); assert.ok(/^Key[JKLUIO]$/.test(KEYS[what][0]) && /^Key[ZXCQER]$/.test(KEYS[what][1]), what); }
  for (const d of ['keys', 'touch', 'pad']) assert.deepEqual(Object.keys(namesOf(d)).sort(), Object.keys(namesOf('keys')).sort(), d);
});

test('whatever goes down is told at once, for the picture to come back (view/show.js stir): a direction too, but not one that is held', () => {
  let n = 0; const p = page({ stir: () => { n += 1; } });
  p.down('ArrowRight'); assert.equal(n, 1); p.down('ArrowRight', { repeat: true }); assert.equal(n, 1); p.up('ArrowRight'); assert.equal(n, 1); p.down('KeyK'); assert.equal(n, 2); p.down('KeyP'); assert.equal(n, 3);
  p.root.fire('pointerdown', { pointerType: 'touch' }); assert.equal(n, 4); p.is.on = false; p.down('KeyK'); p.root.fire('pointerdown', { pointerType: 'touch' }); assert.equal(n, 4);
  const q = page(); q.down('KeyK');     // (a screen that knows nothing of it)
});

test('a story is told on a phone: the stick is not seen and feels the thumb all the same; 건너뛰기 counts where it lies under the stick, and nowhere else', () => {
  const p = page(), skip = p.el('.sh-skip'), at = (inside, x, y) => ({ pointerType: 'touch', clientX: x, clientY: y, target: { closest: (s) => (s === inside ? {} : null) } }); skip.hidden = false; skip.getBoundingClientRect = () => ({ left: 700, right: 800, top: 300, bottom: 344, width: 100, height: 44 });
  p.is.story = true;
  p.root.fire('pointerdown', at('.sh-skip', 1, 1)); assert.equal(p.last().x, 1, 'the words themselves');
  p.root.fire('pointerdown', at('.lv-pad', 750, 320)); assert.equal(p.last().x, 2, 'under the stick of a left-handed one');
  p.root.fire('pointerdown', at('.lv-pad', 60, 320)); p.root.fire('pointerdown', at('.lv-stage', 750, 320)); assert.equal(p.last().x, 2);
  p.is.story = false; p.root.fire('pointerdown', at('.lv-pad', 750, 320)); assert.equal(p.last().x, 2, 'nothing is told: the stick is the stick');
  // the thumb came down while the goal was told and rests there: the match has his way before it goes on, no new touch is needed
  p.is.story = true; p.on('#lv-stick', 'pointerdown', ev(50, 50)); p.on('#lv-stick', 'pointermove', ev(100, 50)); p.is.story = false; assert.ok(p.last().mx > 0.9, `${p.last().mx}`);
});

test('a message has every field the match reads, and nothing it does not know', () => {
  const p = page();
  p.down('ArrowRight');
  assert.deepEqual(Object.keys(p.last()).sort(), Object.keys(readInput(null)).sort());
  assert.deepEqual(readInput(p.last()), { ...readInput(null), mx: 1 });
  assert.deepEqual(readInput(JSON.parse(JSON.stringify(p.last()))), readInput(p.last()), 'as it comes over the line');
});

test('a picture that is drawn turned turns the ways of the hand with it: up on the glass is where my attack runs', () => {
  for (const [q, code, x, y] of [[3, 'ArrowUp', 1, 0], [3, 'ArrowRight', 0, 1], [1, 'ArrowUp', -1, 0], [1, 'ArrowLeft', 0, 1], [0, 'ArrowUp', 0, -1]]) {
    const p = page({ turned: () => q });
    p.down(code);
    assert.ok(near(p.last().mx, x) && near(p.last().my, y), `${q} quarters, ${code}: ${p.last().mx}, ${p.last().my}`);
  }
});

test('the way: arrows and WASD, two at once are no faster, a key let go is let go', () => {
  const p = page();
  p.down('KeyD'); p.down('ArrowUp');
  assert.ok(near(Math.hypot(p.last().mx, p.last().my), 1) && p.last().my < 0);
  p.up('KeyD'); assert.deepEqual([p.last().mx, p.last().my], [0, -1]);
  p.win.fire('blur'); assert.deepEqual([p.last().mx, p.last().my], [0, 0], 'the window lost the keyboard');
  assert.ok(p.asked.includes('away'));
});

test('Space at the ball: short is a pass, held is a shot with the power of the gauge; without the ball it is a tackle at once', () => {
  const p = page();
  p.down('Space'); assert.equal(p.of('hab'), '100', 'the leg goes back at once');
  p.run(HOLD_MS - 20); p.up('Space'); assert.equal(p.of('hab'), '010');
  p.down('Space'); p.run((HOLD_MS + CHARGE_MS) / 2);
  assert.deepEqual([p.input.hand(p.clock.now).shot, Math.round(p.input.hand(p.clock.now).power * 100)], [true, Math.round((50 * (HOLD_MS + CHARGE_MS)) / CHARGE_MS)]);
  p.up('Space'); assert.deepEqual([p.last().a, p.last().b, p.last().p], [1, 1, 50]);
  p.down('Space'); p.run(CHARGE_MS); assert.deepEqual([p.last().b, p.last().p, p.last().h], [2, 100, 0], 'a full gauge kicks by itself');
  p.up('Space'); assert.equal(p.of('ab'), '12', '... once');
  const q = page(); q.is.ball = false;
  q.down('Space'); assert.equal(q.last().a, 1); q.up('Space'); assert.equal(q.last().a, 1);
  q.down('Space', { repeat: true }); assert.equal(q.last().a, 1, 'a key that repeats is one press');
});

test('a pass is on its way to my man: the kick key waits like for a ball at his foot, short or held', () => {
  const p = page(); p.is.ball = false; p.is.coming = true;
  p.down('Space'); assert.equal(p.of('ab'), '00', 'nothing yet'); p.run(90); p.up('Space'); assert.equal(p.of('ab'), '10');
  p.down('Space'); p.run(200); p.is.coming = false; p.is.ball = true; p.run(200); p.up('Space'); assert.equal(p.of('ab'), '11', 'held through the first touch: a shot');
});

test('Shift: he sprints while it is down, with the ball and without; its press is also the match\'s to make a dribble of, never another player', () => {
  const p = page();
  p.down('ShiftLeft'); assert.equal(p.of('srw'), '110'); p.run(60); p.up('ShiftLeft'); assert.equal(p.of('srw'), '010');
  p.is.ball = false; p.run(600);
  p.down('ShiftLeft'); assert.equal(p.of('s'), '1', 'defending'); p.run(60); p.up('ShiftLeft'); assert.equal(p.of('srw'), '020', 'a tap changes nobody');
  p.down('ShiftLeft'); p.run(900); assert.equal(p.of('s'), '1', 'as long as it is down'); p.up('ShiftLeft'); assert.equal(p.of('srw'), '030');
});

test('the extra keys: at the press, on both sides of the keyboard; a kick takes the place of the one being gathered', () => {
  const p = page();
  for (const c of ['KeyJ', 'KeyC', 'KeyE', 'KeyR', 'KeyQ']) { p.down(c); p.up(c); }
  assert.equal(p.of('acglw'), '11111');
  for (const c of ['KeyZ', 'KeyL', 'KeyI', 'KeyO', 'KeyU']) { p.down(c); p.down(c, { repeat: true }); p.up(c); }
  assert.equal(p.of('acglw'), '22222');
  p.down('KeyX'); p.run(100); assert.ok(p.input.hand(p.clock.now).shot, 'a key that only shoots has no pass in it'); p.up('KeyX'); assert.deepEqual([p.last().b, p.last().p], [1, power(100)]);
  p.down('Space'); p.run(300); p.down('KeyE'); assert.deepEqual([p.last().g, p.last().h], [3, 0]); p.up('Space'); assert.equal(p.of('ab'), '21', 'the shot is off');
  p.down('Space'); p.run(300); p.down('KeyC'); assert.equal(p.last().h, 1, 'a gauge fills on through a dribble'); p.up('Space'); assert.equal(p.last().b, 2);
  p.asked.length = 0;
  for (const c of ['Digit1', 'Digit4', 'KeyT', 'KeyP', 'Escape']) p.down(c);
  assert.deepEqual(p.asked, [['plan', 0, false], ['plan', 3, false], 'plate', 'pause', 'pause']);
});

test('the stick on the screen: a middle that is still, a full run well before the rim, a sprint at it, and the middle follows the thumb', () => {
  const p = page(), way = () => [p.last().mx, p.last().my, p.last().s];
  p.on('#lv-stick', 'pointerdown', ev(100, 50)); assert.deepEqual(way(), [1, 0, 1]);
  p.on('#lv-stick', 'pointermove', ev(50, 400)); assert.ok(near(p.last().my, 1, 0.02) && p.last().s === 1, 'past the rim is the rim');
  p.on('#lv-stick', 'pointermove', ev(0, 50, 2)); assert.ok(p.last().my > 0.9, 'another finger is another finger');
  p.on('#lv-stick', 'pointermove', ev(50, 400 - 70)); assert.ok(p.last().my < 0, 'he turns round without the whole way back');
  p.on('#lv-stick', 'pointerup', ev(0, 0)); assert.deepEqual(way(), [0, 0, 0]);
  p.on('#lv-stick', 'pointerdown', ev(56, 44)); assert.deepEqual(way(), [0, 0, 0], 'a thumb that lands near the middle has found it');
  p.on('#lv-stick', 'pointermove', ev(56 + 20, 44)); assert.ok(p.last().mx > 0.4 && p.last().mx < 0.6, `slow is possible (${p.last().mx})`);
  p.on('#lv-stick', 'pointermove', ev(56 + 36, 44)); assert.deepEqual(way(), [1, 0, 0], 'a full run without a sprint');
  p.on('#lv-stick', 'pointermove', ev(56 + 49, 44)); assert.equal(p.last().s, 1);
  p.on('#lv-stick', 'pointermove', ev(56 + 44, 44)); assert.equal(p.last().s, 1, 'a thumb that trembles at the rim');
  p.on('#lv-stick', 'pointermove', ev(56 + 38, 44)); assert.equal(p.last().s, 0);
});

test('the touch buttons: every finger on its own; 패스 tapped, held and slid; without the ball 드리블 is another player', () => {
  const p = page();
  p.on('#lv-stick', 'pointerdown', ev(100, 50));
  p.on('#lv-a', 'pointerdown', ev(0, 0, 3)); assert.deepEqual([p.last().h, p.last().a, p.last().mx], [1, 0, 1], 'the leg goes back at once, and he runs on');
  p.on('#lv-c', 'pointerdown', ev(0, 0, 4)); p.on('#lv-a', 'pointerdown', ev(0, 0, 5)); p.on('#lv-a', 'pointerup', ev(0, 0, 5)); assert.equal(p.of('hac'), '101', 'a second finger on the same button is none');
  p.run(80); p.on('#lv-a', 'pointerup', ev(0, 0, 3)); assert.equal(p.of('hac'), '011');
  p.on('#lv-a', 'pointerdown', ev(0, 0, 3)); p.run(LOB_MS + 5); assert.equal(p.of('al'), '11', 'held: a lob, by itself'); p.on('#lv-a', 'pointerup', ev(0, 0, 3)); assert.equal(p.of('al'), '11');
  p.on('#lv-a', 'pointerdown', ev(0, 0, 3)); p.on('#lv-a', 'pointermove', ev(0, -40, 3)); assert.equal(p.of('alg'), '111', 'slid: a through ball'); p.on('#lv-a', 'pointerup', ev(0, -40, 3)); assert.equal(p.of('alg'), '111');
  p.on('#lv-b', 'pointerdown', ev(0, 0, 3)); p.run(200); p.on('#lv-b', 'pointerup', ev(0, 0, 3));
  assert.deepEqual([p.last().b, p.last().p], [1, power(200)]);
  p.on('#lv-b', 'pointerdown', ev(0, 0, 3)); p.run(200); p.on('#lv-b', 'pointercancel', ev(0, 0, 3)); assert.deepEqual([p.last().b, p.last().h], [1, 0], 'a finger that was taken away kicks nothing');
  p.on('#lv-c', 'pointerup', ev(0, 0, 4)); p.is.ball = false; p.run(500);
  p.on('#lv-c', 'pointerdown', ev(0, 0, 4)); assert.equal(p.of('cw'), '11');
  p.on('#lv-a', 'pointerdown', ev(0, 0, 3)); assert.equal(p.last().a, 2, 'the tackle at the press');
});

test('Shift is never lost: held through a lost focus, or its own message swallowed, he sprints all the same', () => {
  const p = page();
  p.down('ArrowRight'); p.down('ShiftLeft'); assert.equal(p.last().s, 1);
  p.win.fire('blur'); assert.deepEqual([p.last().s, p.last().mx], [0, 0]);
  p.win.fire('focus'); p.down('ShiftLeft', { repeat: true }); assert.equal(p.last().s, 1);
  p.down('ArrowRight', { repeat: true }); assert.equal(p.last().mx, 1);
  p.up('ShiftLeft'); assert.equal(p.last().s, 0); p.up('ArrowRight');
  p.down('ArrowUp', { shiftKey: true }); assert.equal(p.last().s, 1); p.up('ShiftLeft'); assert.equal(p.last().s, 0);
});

test('a lost focus lets go of everything, and no kick comes of it; nothing pressed while the match stands still is played later', () => {
  const p = page();
  p.down('ArrowRight'); p.down('ShiftLeft'); p.down('Space'); p.on('#lv-stick', 'pointerdown', ev(100, 50)); p.run(400);
  p.win.fire('blur');
  assert.deepEqual([p.last().mx, p.last().s, p.last().h, p.last().a, p.last().b], [0, 0, 0, 0, 0]);
  p.up('Space'); p.up('ShiftLeft'); p.run(1000); assert.deepEqual([p.of('abrw'), p.last().mx], ['0010', 0]);
  p.is.still = true;
  p.down('ArrowLeft'); p.down('Space'); p.up('Space'); p.down('KeyJ'); p.down('KeyQ'); p.down('ShiftLeft'); p.up('ShiftLeft');
  p.is.still = false; p.down('ArrowUp'); assert.deepEqual([p.of('abcglwr'), p.last().mx < 0], ['0000001', true], 'the way that is held holds');
});

test('a gamepad: found by its first press, the same three things and the rest; what was held for a menu is not for the match', () => {
  const p = page(), set = (o = {}) => { p.pads[0] = { id: 'Xbox', connected: true, timestamp: p.clock.now, axes: [o.x || 0, o.y || 0, o.rx || 0, o.ry || 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: (o.on || []).includes(i), value: (o.on || []).includes(i) ? 1 : 0 })) }; p.poll(); };
  p.poll(); set({ on: [PAD.A] }); set({ on: [PAD.A] }); set(); assert.ok(p.sent.every((m) => m.a === 0 && m.h === 0), 'A was held from before');
  set({ x: 1 }); assert.deepEqual([p.last().mx, p.last().my, p.input.device], [1, 0, 'pad']);
  set({ x: 0.1, y: 0.1 }); assert.deepEqual([p.last().mx, p.last().my], [0, 0]);
  set({ on: [PAD.A] }); assert.equal(p.of('ha'), '10'); p.run(80); set(); assert.equal(p.of('ha'), '01');
  set({ on: [PAD.A] }); p.run(LOB_MS + 1); set(); assert.equal(p.of('al'), '11');
  set({ on: [PAD.B] }); p.run(240); set(); assert.deepEqual([p.last().b, p.last().p], [1, power(240)]);
  set({ on: [PAD.X] }); set({ on: [PAD.X, PAD.RT], y: -1 }); assert.deepEqual([p.last().h, p.last().s, p.last().r, p.last().my], [1, 1, 1, -1], 'everything at once'); p.run(100); set(); assert.equal(p.of('bs'), '20');
  set({ on: [PAD.Y, PAD.LT] }); set(); assert.equal(p.of('gc'), '11');
  set({ rx: 1 }); set({ rx: 1 }); set(); assert.equal(p.last().c, 2, 'the right stick flicked once');
  p.is.ball = false; p.run(500); set({ on: [PAD.LB] }); set({ on: [PAD.RB] }); set({ ry: 1 }); set(); assert.equal(p.last().w, 3);
  p.asked.length = 0; set({ on: [PAD.UP] }); set(); set({ on: [PAD.BACK] }); set({ on: [PAD.START] }); assert.deepEqual(p.asked, [['plan', 3, true], 'plate', 'pause']);
  p.is.still = true; set({ on: [PAD.A], x: 1 }); p.is.still = false; const a = p.last().a; set({ on: [PAD.A], x: 1 }); set({ x: 1 }); assert.deepEqual([p.last().a, p.last().mx], [a, 1], 'A pressed 계속하기');
  p.is.pk = true; set({ y: -1 }); set({ y: -1 }); assert.ok(p.is.pk, 'a stick that was held already chooses nothing'); set(); set({ y: 1 }); assert.deepEqual(p.asked.at(-1), ['pk', 3]);
  set({ x: 1 }); p.pads.length = 0; p.poll(); assert.equal(p.last().mx, 0, 'unplugged');
});

test('건너뛰기 is Enter or a press on its own words, only while a story is told (2026-12-25: no other key, so that who plays on sees the replay); a plan and a way in the 승부차기 go out at once', () => {
  const p = page(); p.is.story = true;
  p.down('KeyT'); p.down('Space'); p.up('Space'); assert.ok(!p.sent.some((s) => s.x), 'the keys of the match do not skip');
  p.down('Enter'); assert.equal(p.last().x, 1);
  p.down('Enter', { repeat: true }); p.up('Enter'); assert.equal(p.last().x, 1);
  p.root.fire('pointerdown', ev(5, 5)); assert.equal(p.last().x, 1, 'nor a press anywhere');
  p.root.fire('pointerdown', { ...ev(5, 5), target: { closest: (s) => (s === '.sh-skip' ? {} : null) } }); assert.equal(p.last().x, 2);
  p.down('KeyP'); assert.equal(p.last().x, 2, 'P is the pause');
  p.is.story = false; p.down('ArrowLeft'); assert.deepEqual([p.last().x, p.last().mx], [2, -1]);
  p.input.setPlan(134); assert.equal(p.last().t, 134);
  p.input.pick(3, 4); assert.deepEqual([p.last().k, p.last().kn], [3, 4]);
  p.is.pk = true; p.down('Space'); assert.deepEqual([p.asked.at(-1), p.last().h], [['pk', 2], 0]);
  p.input.destroy(); assert.ok(!p.doc.has('keydown') && !p.doc.has('visibilitychange') && !p.win.has('blur') && !p.root.has('pointerdown'), 'nothing is left on the page');
});

test('the 확인 that starts a match is also the kick key; the device in use is named', () => {
  let waits = true;
  const p = page({ ok: () => { if (!waits) return false; p.asked.push('ok'); return true; } });
  p.down('Space'); assert.deepEqual([p.asked, p.sent.length], [['ok'], 0]); waits = false; p.up('Space'); p.down('Space'); assert.equal(p.last().h, 1);
  p.on('#lv-c', 'pointerdown', ev(0, 0)); assert.deepEqual([p.asked.at(-1), p.input.names.kick], [['device', 'touch'], '패스']);
  p.down('ArrowUp'); assert.deepEqual([p.asked.at(-1), p.input.names.kick], [['device', 'keys'], '스페이스']);
  assert.deepEqual([namesOf('pad', 'DualSense (Vendor: 054c)').shot, namesOf('pad', 'Xbox 360').shot, padNames('Nintendo Switch Pro')[PAD.A]], ['○', 'B', 'B']);
});

test('a stick has a round dead zone and no favoured way; the focus moves to what lies that way; the hands feel the big moments', () => {
  assert.deepEqual(stickOf(0.12, 0.12), { x: 0, y: 0 });
  assert.ok(near(Math.hypot(...Object.values(stickOf(0.7, 0.7))), 1) && near(stickOf(0.3, 0.3).x, stickOf(0.3, 0.3).y) && stickOf(0.25, 0).x < 0.12);
  const box = (l, t, w = 100, h = 40) => ({ left: l, top: t, right: l + w, bottom: t + h }), a = box(200, 200);
  assert.equal(wayTo(a, box(0, 200), 1, 0), Infinity, 'behind');
  assert.ok(wayTo(a, box(400, 205), 1, 0) < wayTo(a, box(330, 320), 1, 0), 'straight on before a little nearer and aside');
  assert.ok(wayTo(a, box(210, 260), 0, 1) < wayTo(a, box(210, 400), 0, 1));
  const f = (name, o) => feltOf({ name, actor: -1, other: -1, power: 0.5, extra: 0, ...o }, 0, 3);
  assert.ok(f('goal', { extra: 0 })[0] > f('goal', { extra: 1 })[0] && f('shot', { actor: 3 }) && !f('shot', { actor: 4 }) && !f('pass', { actor: 3 }) && f('steal', { actor: 9, other: 3, extra: 1 })[1] > f('steal', { actor: 3, other: 9, extra: 1 })[1]);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
