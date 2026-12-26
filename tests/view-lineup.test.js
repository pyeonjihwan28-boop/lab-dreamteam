// The two teams before the first whistle (view/lineup.js, view/show.js enter): out of the tunnel in two files, one row, face by face, a cut, the kick-off. node tests/view-lineup.test.js
import assert from 'node:assert/strict';
import { FIELD, N, STOPS, TICK_HZ, createMatch, frameOf, liveTeam, readSnap, snapOf, step } from '../game/live-sim.js';
import { FORMATIONS } from '../game/data.js';
import { GATE, MID, ROW, TIMES, apart, cameraAt, fileOf, manAt, menAt, placeOf, planLineup, underRow } from '../game/view/lineup.js';
import { CALM_S, COVER_S, HANDS_S, createShow, starOf } from '../game/view/show.js';
import { short } from './tools/way-in.mjs';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

const forms = Object.keys(FORMATIONS), wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const team = (tag, formation = '231') => ({ name: tag, formation, players: Array.from({ length: N }, (_, i) => ({ id: `${tag}${i}`, name: `${tag}${i}`, ovr: 74 + ((i * 7 + tag.length * 3) % 20) })) });
const PAIRS = Array.from({ length: 16 }, (_, k) => [team(`집${k}`, forms[k % forms.length]), team(`손님${k}`, forms[(k * 3 + 1) % forms.length])]);
/** The way in ends here (s): the cut, and the men at their kick-off places. */
const KICK = STOPS.start - TIMES.kick, SIZES = { pc: { w: 109.3, h: 70.2 }, across: { w: 92.3, h: 42.7 }, up: { w: 50.6, h: 50.6 } };
const plans = [...PAIRS.map((t) => planLineup(t, t.map(starOf))), planLineup(PAIRS[0], [N - 1, N - 1]), planLineup([liveTeam(null), liveTeam(null)], [0, 3])];

/* a stage without a browser: elements that remember what they are told */
const node = () => { const kids = {}; return { hidden: true, dataset: {}, textContent: '', innerHTML: '', className: '', style: { setProperty() {} }, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, append() {}, remove() {}, querySelector: (s) => (kids[s] = kids[s] || node()), addEventListener() {}, removeEventListener() {} }; };
function stage(o = {}) {
  let last = null; const win = { ...node(), requestAnimationFrame: () => 1, cancelAnimationFrame() {} }, cues = [], heard = [], fronts = [], asked = [];
  const box = { ...node(), ownerDocument: { createElement: () => node(), defaultView: win } };
  const view = { ctx: {}, venue: 'bowl', kits: [{ shirt: '#fff' }, { shirt: '#f70' }], size: () => SIZES.pc, eye: () => ({ x: 80, y: 50, zoom: 1 }), home: () => ({ x: 78, y: 50, zoom: 1 }), standsAt: (i) => last.players[i], headOf: (i) => last.players[i], fronts: (l) => fronts.push(l), cue: (e) => cues.push(e), setFrame(f) { last = this.f = f; }, draw() {} };
  const show = createShow({ box, view, sound: { event: (e) => heard.push(e) }, me: 0, ask: () => asked.push(1), ...o }); show.setTeams([liveTeam(null), liveTeam(null)], ['우리', '상대']);
  return { box, view, show, cues, heard, fronts, asked };
}
const wipe = (s) => s.show.el.querySelector('.sh-wipe').style.transform || '';
const over = (s) => { const m = /translateX\((-?[\d.]+)%\)/.exec(wipe(s)); return m ? Math.abs(Number(m[1])) : 999; };

test('nobody stands in another at any moment, whoever plays', () => {
  for (const p of plans) for (let t = 0; t <= KICK; t += 1 / 30) {
    const m = menAt(p, t);
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) { const d = apart(m[i], m[j]); assert.ok(d > 0.7, `${i} and ${j} at ${t.toFixed(2)} s: ${d.toFixed(2)} m of a body`); }
  }
});

test('nobody jumps, slides back or spins: he walks at the pace of a man and comes to rest softly', () => {
  const h = 1 / 60;
  for (const p of plans) for (let i = 0; i < 2 * N; i++) {
    let a = manAt(p, i, 0), v0 = null;
    for (let t = h; t <= KICK; t += h) {
      const b = manAt(p, i, t), v = apart(a, b) / h;
      assert.ok(v < ROW.pace * 1.25, `man ${i} at ${t.toFixed(2)} s: ${v.toFixed(2)} m/s`);
      if (v0 !== null) assert.ok(Math.abs(v - v0) < 0.3, `man ${i} at ${t.toFixed(2)} s: from ${v0.toFixed(2)} to ${v.toFixed(2)} m/s`);
      assert.ok(Math.abs(wrap(b.dir - a.dir)) < 0.13, `man ${i} at ${t.toFixed(2)} s turns ${wrap(b.dir - a.dir).toFixed(2)} in a picture`); assert.ok(Math.abs(wrap(b.look - a.look)) < 0.1, `the head of man ${i} at ${t.toFixed(2)} s`);
      a = b; v0 = v;
    }
  }
});

test('all fourteen stand in one row, evenly, home left and away right of the middle, turned to us, before the picture goes along them', () => {
  for (const p of plans) {
    assert.ok(p.still < TIMES.left, `the last one stands at ${p.still.toFixed(2)} s`);
    for (const t of [p.still + 0.05, TIMES.left, TIMES.right, KICK]) {
      const m = menAt(p, t), xs = m.map((q) => q.x).sort((a, b) => a - b), mid = xs[N] - xs[N - 1];
      for (const [i, q] of m.entries()) { assert.ok(Math.abs(q.y - ROW.y) < 1e-3 && Math.hypot(q.vx, q.vy) < 1e-6, `man ${i} stands in the row`); assert.ok(i < N ? q.x < MID : q.x > MID); assert.ok(t < TIMES.left || Math.abs(wrap(q.dir - Math.PI / 2)) < 1e-6, `man ${i} is turned to us`); assert.ok(Math.abs(wrap(q.look - Math.PI / 2)) < 0.85, `man ${i} shows his face`); }
      for (let i = 1; i < xs.length; i++) if (i !== N) assert.ok(Math.abs(xs[i] - xs[i - 1] - ROW.gap) < 1e-6); assert.ok(Math.abs(mid - ROW.gap - ROW.mid) < 1e-6); assert.ok(Math.abs(xs[0] + xs[2 * N - 1] - FIELD.w) < 1e-6);
    }
  }
});

test('the captain leads, the keeper is behind him, everybody comes once; all come from the tunnel', () => {
  for (const f of forms) for (let c = 0; c < N; c++) { const l = fileOf(team('ㄱ', f), c); assert.equal(l[0], c); assert.ok(c === N - 1 || l[1] === N - 1); assert.deepEqual([...l].sort(), [...Array(N).keys()]); }
  for (const p of plans) for (const [s, l] of p.files.entries()) l.forEach((slot, k) => { const a = manAt(p, s * N + slot, 0), at = placeOf(k, s ? 1 : -1), b = manAt(p, s * N + slot, KICK); assert.ok(Math.abs(a.x - GATE.x) < GATE.w / 2 && a.y < ROW.fan + 2, 'from the tunnel'); assert.ok(Math.hypot(b.x - at.x, b.y - at.y) < 1e-6); });
});

test('the picture glides, shows every face large on its way along the row, and the lists stand on the grass under the row', () => {
  for (const [name, size] of Object.entries(SIZES)) {
    let a = cameraAt(0, size), was = 0; const h = 1 / 60, seen = new Set(), row = menAt(plans[0], TIMES.right);
    for (let t = h; t <= KICK; t += h) {
      const c = cameraAt(t, size), w = size.w * c.zoom, v = Math.hypot(c.x - a.x, c.y - a.y) / Math.max(w, size.h * c.zoom), z = Math.abs(Math.log(c.zoom / a.zoom));
      assert.ok(v < 0.03 && z < 0.045, `${name} at ${t.toFixed(2)} s: ${v.toFixed(3)} of the picture, ${z.toFixed(3)} nearer`); assert.ok(Math.abs(v - was) < 0.004, `${name} at ${t.toFixed(2)} s: a jerk`); was = v; a = c;
      if (t > TIMES.left && t < TIMES.right + 0.05) row.forEach((m, i) => { if (Math.abs(m.x - c.x) < w / 2 - 1.2 && w < 24) seen.add(i); });
    }
    assert.equal(seen.size, 2 * N, `${name}: every face from near`);
    const u = underRow(size); assert.ok(u > 0.4 && u < 0.8, `${name}: ${u}`);
    for (let t = TIMES.wide; t < TIMES.near; t += 0.1) { const c = cameraAt(t, size), hh = size.h * c.zoom; for (const m of menAt(plans[0], t)) assert.ok((m.y - c.y) / hh + 0.5 < u + 0.005 && Math.abs(m.x - c.x) < (size.w * c.zoom) / 2, `${name}: his boots lie over the lists`); }
  }
});

test('it ends before the whistle, behind the blade, and the men are where the match has them', () => {
  const s = stage(), st = createMatch({ seed: 3, ai: [true, true] }); let now = 0, was = true, end = -1, k = 0;
  while (st.phase === 'ready') {
    step(st, []); k += 1; now += 1000 / 60; const f = frameOf(st), d = s.show.frame(f, now); s.view.setFrame(d); if (f.phase !== 'ready') break;
    if (was && !d.gate) { end = k / 60; assert.equal(d, f, 'the frame of the match itself'); assert.ok(over(s) < 1, `the blade stands over it: ${wipe(s)}`); } assert.ok(was || !d.gate, 'it does not come again'); was = !!d.gate;
  }
  assert.ok(Math.abs(end - KICK) < 0.05 && STOPS.start - end > HANDS_S, `${end} s`); assert.ok(STOPS.start >= 7 && STOPS.start <= 8.5);
  assert.deepEqual(s.cues.map((e) => e.name), ['lineup']); assert.deepEqual(s.heard.filter((e) => e.name === 'lineup').length, 1); assert.equal(s.fronts[0].length, 2 * N); assert.deepEqual(s.fronts.at(-1), [], 'the faces are let go');
});

test('the picture opens when every face is there, and does not wait for ever for one', () => {
  for (const [here, opens] of [[0, 0], [0.4, 0.4], [99, COVER_S]]) {
    const s = stage(), st = createMatch({ seed: 3 }); let now = 0; s.view.waits = () => now / 1000 < here;
    for (let k = 1; k < 120; k++) { step(st, []); now += 1000 / 60; const t = k / 60, d = s.show.frame(frameOf(st), now); s.view.setFrame(d); assert.equal(d.gate, 1); if (t < opens - 0.02) assert.ok(over(s) < 1, `${here}: open at ${t}`); if (t > opens + 0.32) assert.equal(wipe(s), '', `${here}: still shut at ${t}`); }
  }
});

test('it may be cut short at any moment: a cut at once, the places of the kick-off, nothing left of it', () => {
  for (const at of [0.02, 0.5, 1.7, 2.4, 3.3, 4.5, 5.2, 6.6, 7.5]) {
    const s = stage(), st = createMatch({ seed: 5, ai: [false, true] }); let now = 0, cut = -1, k = 0;
    while (st.phase === 'ready' && k < 700) {
      k += 1; now += 1000 / 60; step(st, [{ x: k / 60 >= at ? 1 : 0 }]); const f = frameOf(st), d = s.show.frame(f, now); s.view.setFrame(d);
      if (cut < 0 && !d.gate) { cut = k / 60; if (f.phase === 'ready') assert.ok(over(s) < 1, `${at}: ${wipe(s)}`); } if (cut >= 0) { assert.ok(!d.gate && !d.looks); assert.equal(s.show.skippable, false); }
    }
    assert.ok(cut >= 0 && cut - at < 0.06, `asked at ${at}, gone at ${cut}`); assert.ok(k / 60 - at < 0.6, `the whistle ${(k / 60 - at).toFixed(2)} s after it`); assert.equal(s.box.dataset.story, undefined); assert.deepEqual(s.fronts.at(-1), []);
  }
  // two people: one alone does not cut it, and what they see comes with the picture that travels
  const st = createMatch({ seed: 5 }); for (let k = 0; k < 60; k++) step(st, [{ x: 1 }, {}]); assert.equal(frameOf(st).soon, 0); step(st, [{ x: 1 }, { x: 1 }]); assert.equal(frameOf(st).soon, 1);
  const got = readSnap(JSON.parse(JSON.stringify(snapOf(st)))); assert.ok(got); assert.equal(got.soon, 1); assert.equal(got.et, 0); assert.equal(got.tick, st.tick);
});

test('it is a picture and no more: the same seed plays the same match, seen or not, waited for or cut short', () => {
  const key = (st) => JSON.stringify([st.players, st.ball, st.score, st.goals, st.clock, st.tick, st.rs]);
  for (const seed of [2, 7]) {
    const o = { home: team('집'), away: team('손님', '312'), seed, ai: [true, true] }, a = createMatch(o), b = createMatch(o), c = short(createMatch(o)), s = stage(); let now = 0;
    const places = JSON.stringify(a.players); while (a.phase === 'ready') { assert.equal(JSON.stringify(a.players), places); step(a, []); } assert.equal(a.tick, Math.round(1.6 * TICK_HZ), 'the whistle is the step it was before the teams walked out');
    while (b.phase === 'ready') { step(b, []); now += 1000 / 60; const f = frameOf(b), t = JSON.stringify(f.players); s.view.setFrame(s.show.frame(f, now)); assert.equal(JSON.stringify(f.players), t, 'the frame of the match is not touched'); }
    while (c.phase === 'ready') step(c, []);
    for (let k = 0; k < 3000 && a.phase !== 'over'; k++) { step(a, []); step(b, []); step(c, []); if (k % 100 === 0) { assert.equal(key(b), key(a), `${k}`); assert.equal(key(c), key(a), `${k}`); } }
    assert.equal(key(b), key(a)); assert.equal(key(c), key(a));
  }
});

test('with motion reduced: the men at their places, the teams are named, nothing moves, and nobody waits longer than that', () => {
  const s = stage({ reduced: () => true }), st = createMatch({ seed: 3 }); let now = 0, cams = new Set(), told = 0;
  while (st.phase === 'ready') { step(st, []); now += 1000 / 60; const f = frameOf(st), d = s.show.frame(f, now); s.view.setFrame(d); assert.ok(!d.gate && d.players === f.players); if (d.cam) { told += 1; cams.add(JSON.stringify(d.cam)); assert.equal(s.asked.length, 0); } }
  assert.equal(cams.size, 1); assert.ok(Math.abs(told / 60 - CALM_S) < 0.05); assert.equal(s.asked.length, 1, '건너뛰기 is pressed for him, once'); assert.ok(!/translate/.test(wipe(s)));
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
