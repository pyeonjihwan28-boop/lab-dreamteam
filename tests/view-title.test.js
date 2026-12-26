// The large word of a replay and its sign (view/title.js), and that every replay of a match has them (view/show.js). node tests/view-title.test.js
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { STOPS, TICK_HZ, createMatch, frameOf, liveTeam, step } from '../game/live-sim.js';
import { HELD, WAYS, WIPE_S } from '../game/view/direct.js';
import { GOAL_S, createShow } from '../game/view/show.js';
import { FORMS, SIGN_OUT_S, TITLES, Title, leadOf, phaseOf, placeAt, tailOf, titleOf, wordHtml } from '../game/view/title.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

/* a stage without a browser: elements that remember what they are told */
const node = () => { const kids = {}, on = {}; return { hidden: true, dataset: {}, textContent: '', innerHTML: '', className: '', style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, append() {}, remove() {}, querySelector: (s) => (kids[s] = kids[s] || node()), addEventListener: (k, f) => { on[k] = f; }, removeEventListener: (k) => { delete on[k]; } }; };
const shiftOf = (style) => { const m = /translateX\((-?[\d.]+)%\)/.exec(style.transform || ''); return m ? Number(m[1]) : null; };
/** A whole match by hand (it waits when it is asked to), nobody has a picture from near: a chance is told by the slow piece. look({ f, d, s, now, word, blade, sign }) at each picture; stop(q) ends the stop of a goal early. */
function run(seed, look, { reduced = false, stop = () => false } = {}) {
  let last = null, held = 0, now = 0; const win = { ...node(), requestAnimationFrame() {}, cancelAnimationFrame() {} }, box = { ...node(), ownerDocument: { createElement: () => node(), defaultView: win } };
  const view = { ctx: {}, venue: 'bowl', kits: [{ shirt: '#fff' }, { shirt: '#f70' }], size: () => ({ w: 115, h: 56 }), eye: () => ({ x: 80, y: 50, zoom: 1 }), home: () => ({ x: 78, y: 50, zoom: 1 }), standsAt: (i) => last.players[i], headOf: (i) => ({ x: last.players[i].x, y: last.players[i].y - 5.5 }), setFrame: (f) => { last = view.f = f; }, draw() {}, cue() {} };
  const st = createMatch({ seed, ai: [true, true] }), show = createShow({ box, view, sound: { event() {} }, me: 0, reduced: () => reduced, left: (f) => 150 - f.clock, hold: (ms) => { held = ms; return true; } });
  show.setTeams([liveTeam(null), liveTeam(null)], ['우리', '상대']);
  while (st.phase !== 'over') {
    now += 1000 / 60; if (held > 0) held -= 1000 / 60; else step(st, []);
    const f = frameOf(st), d = show.frame(f, now); view.setFrame(d);
    const q = { f, d, s: show, now, box, word: show.title.word.style, blade: show.$('.sh-wipe').style, sign: show.title.mark }; look(q); if (stop(q)) st.phaseT = 1;
  }
  return show;
}
const goalSeed = [4, 10, 14].find((seed) => { const st = createMatch({ seed, ai: [true, true] }); while (st.phase !== 'over' && !st.goals.length) step(st, []); return st.goals.length; });

test('one template, two words; the small line is safe to write; a kind nobody knows is an error, not an empty blade', () => {
  assert.equal(TITLES.replay.word, '리플레이'); assert.equal(TITLES.hyperlab.word, 'HYPERLAB');
  assert.equal(wordHtml('replay'), '<b>리플레이</b>'); assert.equal(wordHtml('hyperlab', '<i>시점'), '<b class="is-latin">HYPERLAB</b><small>&lt;i&gt;시점</small>');
  assert.throws(() => wordHtml('other'));
  assert.deepEqual(titleOf({ kind: 'slow' }), { kind: 'replay', small: '' }); assert.deepEqual(titleOf({ kind: 'pov', title: 'hyperlab', small: '정하람 시점' }), { kind: 'hyperlab', small: '정하람 시점' });
  assert.equal(titleOf({ kind: 'face' }), null); assert.equal(titleOf(null), null);
});

test('the times: read for 0.5 to 0.8 s before a goal is seen again, and before a chance not one moment earlier than any other cut', () => {
  const still = (form) => { let s = 0; for (let t = -1; t < 1; t += 0.001) { const p = placeAt(form, t); if (p && Math.abs(p.word) < 0.12) s += 0.001; } return s; };
  assert.ok(still('full') >= 0.5 && still('full') <= 0.8, `${still('full')} s`); assert.ok(still('short') > 0.25, `${still('short')} s`);
  assert.ok(Math.abs(leadOf('plain') - WIPE_S) < 1e-9 && Math.abs(tailOf('plain') - WIPE_S) < 1e-9); assert.ok(leadOf('short') <= WIPE_S + 1e-9);
  // (he strikes the ball 0.12 s after the piece begins, at 0.45 of its speed: by then the last of the blade is gone)
  let gone = 0; for (let t = 0; t < 1; t += 0.001) { const p = placeAt('short', t); if (p && Math.abs(p.blade * 1.8) < 1.55) gone = t; } assert.ok(gone < 0.12 / 0.45, `${gone} s`);
  assert.ok(GOAL_S.joy - leadOf('full') > GOAL_S.face + 0.95, 'his face has come near before it');   // (1.15 until 2026-12-26, when the owner asked for a shorter close-up of the face)
});

test('the blade covers the whole stage at the change of picture and as long as the word stands; the word never leaves it', () => {
  for (const form of Object.keys(FORMS)) {
    const f = FORMS[form]; assert.equal(placeAt(form, -leadOf(form) - 0.001), null); assert.equal(placeAt(form, tailOf(form) + 0.001), null);
    for (let s = -f.before; s <= f.after; s += 0.01) { assert.equal(phaseOf(form, s), 0); assert.ok(Math.abs(placeAt(form, s).blade) < 1e-9); }
    let was = 9; for (let s = -leadOf(form) + 1e-6; s <= tailOf(form); s += 0.005) { const p = placeAt(form, s); assert.ok(p.blade <= was, 'one way only'); was = p.blade; assert.ok(Math.abs(p.word - p.blade * 1.8) < 0.02, 'with the blade'); }
    assert.ok(placeAt(form, -leadOf(form) + 1e-6).blade > 1.2 && placeAt(form, tailOf(form) - 1e-6).blade < -1.2, 'from beside the stage to beside it');
  }
});

test('every goal that is seen again: the word stands before it, is gone long before the shot, and the sign stays until it leaves with the cut to the kick-off', () => {
  assert.deepEqual([STOPS.goal, STOPS.again, STOPS.extra], [13.8, 1.2, 2.2], 'no stop is longer or shorter for it (the goal stop itself is 10.4 s since 2026-12-25, for the slower replay the owner asked for)');
  let goals = 0, seen = 0, films = 0, was = '';
  run(goalSeed, ({ f, s, word, blade, sign }) => {
    const g = s.goal, x = shiftOf(word), on = word.transform && word.opacity !== '.01';
    if (was !== 'goal' && f.phase === 'goal') goals += 1; was = f.phase;
    if (!g) { if (s.held || s.coming) return; assert.ok(!on && (sign.hidden || s.telling), 'nothing of it while it is played'); return; }
    const r = (f.tick - g.tick) / TICK_HZ - GOAL_S.joy;
    if (on) { seen += 1; assert.ok(r > -leadOf('full') - 0.02 && r < tailOf('full') + 0.02, `${r}`); if (Math.abs(r) < 0.28) { assert.ok(Math.abs(x) < 1.5); assert.ok(Math.abs(shiftOf(blade)) < 0.01); } assert.ok(s.title.text.innerHTML.includes('리플레이')); }
    if (r > STOPS.goal - GOAL_S.joy - SIGN_OUT_S - 0.02) { if (r > STOPS.goal - GOAL_S.joy - SIGN_OUT_S + 0.02) assert.equal(sign.hidden, true, 'it sets off before the cut: nothing of it lies over the kick-off'); }
    else if (r > 0.02) { assert.equal(sign.hidden, false); assert.ok(sign.innerHTML.includes('리플레이')); } else if (r < -0.02) assert.equal(sign.hidden, true);
    if (g.film && !g.film.told) { g.film.told = 1; films += 1; assert.ok(g.film.first >= 1.09, 'the slow part has the time it had'); assert.ok(tailOf('full') < g.film.first - 0.4, 'some of the run-up is seen'); }
  });
  assert.ok(goals > 0 && films === goals, `${films} of ${goals}`); assert.ok(seen / films > 60, `${seen} pictures`);
});

test('every chance that is seen again has them too, in no more time; with motion reduced the word fades and nothing flies', () => {
  assert.ok(Object.values(WAYS).some((w) => Object.values(w).flat(2).some((q) => q[0] === 'slow')));
  for (const reduced of [false, true]) {
    let slow = 0, words = 0, full = 0;
    for (const seed of [5, 16, 6]) { let prev = null; run(seed, ({ f, s, word, sign }) => {
      if (s.goal || f.phase !== 'play') { prev = null; return; }
      const is = s.dir.shows && s.dir.list[s.dir.n].kind === 'slow', on = !!word.transform && word.opacity !== '.01';
      const left = is ? s.dir.list[s.dir.n].s - s.dir.t : 0, leaves = !reduced && is && left < SIGN_OUT_S + 0.04;
      if (!leaves) assert.equal(sign.hidden, !is, `seed ${seed} at ${f.clock}`); else if (left < SIGN_OUT_S - 0.02) assert.equal(sign.hidden, true, 'it has set off before the cut'); if (is) slow += 1; if (on) { words += 1; assert.ok(s.held, 'only in the stop'); }
      if (on && reduced) { assert.equal(word.transform, 'none'); assert.ok(Number(word.opacity) >= 0 && Number(word.opacity) <= 1); }
      if (is && !prev) { full += 1; assert.ok(on, 'the picture changes behind the word'); assert.ok(reduced ? Number(word.opacity) === 1 : Math.abs(shiftOf(word)) < 1); }
      prev = is;
    }, { reduced }); }
    assert.ok(slow > 60 && full > 0 && words / full > 15, `${slow} ${full} ${words}`);
  }
  assert.ok(leadOf('short') + 1.6 + 0.7 <= HELD.most + 1e-9);
});

test('a goal with motion reduced: the word fades in and out over the change, and does not move', () => {
  let top = 0, moved = 0; run(goalSeed, ({ s, word, blade }) => { if (!s.goal || !word.transform) return; if (word.transform !== 'none' || /translate/.test(blade.transform || '')) moved += 1; top = Math.max(top, Number(word.opacity)); }, { reduced: true });
  assert.equal(moved, 0); assert.equal(top, 1);
});

test('whoever skips it while the word stands is back in the match at once, without the word', () => {
  let cut = 0, after = 0;
  run(goalSeed, ({ f, s, word, blade, sign }) => {
    if (!cut || after || s.goal) return;
    after = f.tick - cut; assert.equal(word.transform || '', ''); assert.equal(sign.hidden, true); assert.ok(Math.abs(shiftOf(blade)) < 1, 'behind the plain blade');
  }, { stop: ({ f, s, word }) => { const r = s.goal ? (f.tick - s.goal.tick) / TICK_HZ - GOAL_S.joy : -9; if (r < 0.1 || cut) return false; assert.ok(word.transform); cut = f.tick; return true; } });
  assert.ok(cut > 0 && after > 0 && after < 4, `${after} steps`);
});

test('the word is put beside the stage when its cut is over or another one comes; its cut may be moved', () => {
  const el = node(), t = new Title(el); t.arm('hyperlab', 1000, { form: 'full', small: '정하람 시점' }); assert.equal(t.of(1000), 'full'); assert.equal(t.of(1001), 'plain'); assert.equal(t.of(null), 'plain');
  t.move(1000, 1016); assert.equal(t.of(1016), 'full'); t.move(5, 9); assert.equal(t.at, 1016); t.put(placeAt('full', 0)); assert.equal(t.word.style.transform, 'translateX(0.00%)'); t.off(); assert.equal(t.word.style.transform, ''); assert.equal(t.of(1016), 'plain');
  t.sign('hyperlab', '정하람 시점'); assert.equal(t.mark.hidden, false); assert.ok(t.mark.innerHTML.includes('HYPERLAB') && t.mark.innerHTML.includes('정하람 시점')); t.sign(''); assert.equal(t.mark.hidden, true);
});

test('no small "다시 보기" is left in the match, and the look has the template', () => {
  const dir = new URL('../game/view/', import.meta.url), read = (f) => readFileSync(new URL(f, dir), 'utf8');
  for (const f of [...readdirSync(dir).filter((x) => x.endsWith('.js')), '../live.js', '../highlight.js', '../highlight.css', '../live.css']) { assert.ok(!read(f).includes('다시 보기'), f); assert.ok(!/sh-tag/.test(read(f)), f); }
  const css = read('../highlight.css'); for (const k of ['.sh-title', '.sh-sign', '.is-latin']) assert.ok(css.includes(k), k);
  assert.ok(css.includes(`sh-sign-out ${String(SIGN_OUT_S).replace('0.', '.')}s`), 'the sign is away when the cut comes');
});

console.log(`\n${n} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
