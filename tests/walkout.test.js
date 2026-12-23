// node tests/walkout.test.js - the entrance of a player (game/walkout.js): which card of a spin and of a pack gets it, the clues and
// their order, when what happens in each of the five grades, how far his movement is, and when nothing plays.
import assert from 'node:assert/strict';
import * as W from '../game/walkout.js';
import { CLIPS, clipsOf, createMan, lookKey, moveOf, numberOf, faceLook, standLook, walkLook } from '../game/walkout-man.js';
import { CUT, MEANS, ROOM, createStage, layoutOf } from '../game/walkout-stage.js';
import { LABS, TIERS, buildDB } from '../game/data.js';
import { NAMES } from '../game/snd/sounds.js';
import { ANSWERS } from '../game/snd/crowd.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const GRADES = TIERS.map((t) => t.id), POS = ['FW', 'MF', 'DF', 'GK'];
const card = (tier, ovr, o = {}) => ({ id: o.id || `c-${tier}-${ovr}`, name: o.name || '선수', pos: o.pos || 'FW', lab: o.lab || LABS[0].code, tier, ovr });
const PICK = (c, o = {}) => ({ card: c, fresh: true, place: true, again: false, ...o });
const plan = (tier, o) => W.walkoutPlan(tier, W.walkoutClues(card(tier, 90)), o);

test('a spin: the best of the cards that are new and of every 스타 and 레전드', () => {
  const r = card('rook', 78), a = card('ace', 87), b = card('reg', 84), s = card('star', 90), l = card('leg', 95);
  const has = (...own) => (c) => own.includes(c);
  // none new
  assert.equal(W.rollPick([r, a, b], () => true), null);
  assert.equal(W.rollPick([], () => false), null);
  assert.equal(W.rollPick(null), null);
  // one new: it, also beside a better one that is owned
  assert.deepEqual(W.rollPick([r, a, b], has(a, b)), PICK(r));
  // several new: the highest OVR
  assert.deepEqual(W.rollPick([r, a, b], has()), PICK(a));
  assert.deepEqual(W.rollPick([r, a, b], has(a)), PICK(b));
  // an owned 스타 or 레전드 comes too, and wins over a new 루키 by its OVR; it is not called new
  assert.deepEqual(W.rollPick([r, s, b], has(s, b)), PICK(s, { fresh: false }));
  assert.deepEqual(W.rollPick([s, l], has(l)), PICK(l, { fresh: false }));
  assert.deepEqual(W.rollPick([r, a, s, b], () => true), PICK(s, { fresh: false }), 'all owned: a 스타 comes in all the same');
  assert.deepEqual(W.rollPick([undefined, null, { tier: 'none', ovr: 99 }, r], has()), PICK(r));
});

test('a spin: at equal OVR the higher grade, then the first', () => {
  const x = card('ace', 88, { id: 'x' }), y = card('ace', 88, { id: 'y' }), z = card('star', 88, { id: 'z' });
  assert.equal(W.rollPick([x, y]).card, x);
  assert.equal(W.rollPick([y, x]).card, y);
  assert.equal(W.rollPick([x, z, y]).card, z);
});

test('a spin: the highest OVR also when the team has no place for him; he who came in already lets the others go first', () => {
  const r = card('rook', 78), a = card('ace', 87), b = card('ace', 87, { id: 'b' }), l = card('leg', 95), only = (...c) => (x) => c.includes(x);
  // a new card is never passed over (the user's rule): it says that there is no place
  assert.deepEqual(W.rollPick([r, a], () => false, { place: only(r) }), PICK(a, { place: false }));
  assert.deepEqual(W.rollPick([a, b], () => false, { place: only(b) }), PICK(b), 'level: the one with a place');
  assert.deepEqual(W.rollPick([r, a], () => false, { seen: only(a) }), PICK(r));
  assert.deepEqual(W.rollPick([a], () => false, { seen: only(a) }), PICK(a, { again: true }), 'nobody else: he comes again');
  assert.deepEqual(W.rollPick([r, l], () => false, { seen: only(l) }), PICK(l, { again: true }), 'a 레전드 never waits');
});

test('what comes again in a draft is short, a 스타 and a 레전드 never', () => {
  assert.equal(W.quickly(PICK(card('rook', 78)), 0), false); assert.equal(W.quickly(PICK(card('reg', 84)), 1), true); assert.equal(W.quickly(PICK(card('ace', 88)), 5), false);
  assert.equal(W.quickly(PICK(card('ace', 88), { place: false }), 0), true); assert.equal(W.quickly(PICK(card('ace', 88), { again: true }), 0), true);
  for (const t of ['star', 'leg']) assert.equal(W.quickly(PICK(card(t, 95), { place: false, again: true }), 5), false);
  assert.equal(W.quickly(null, 3), false);
  for (const t of ['rook', 'reg', 'ace']) {
    const p = plan(t, { quick: true }), cues = p.steps.flatMap((s) => s.cues.map((c) => c.do)), n = (k) => cues.filter((c) => c === k).length;
    assert.deepEqual(p.steps.map((s) => s.k), ['lab', 'face', 'final']); assert.equal(p.open, 900); assert.ok(p.end <= 1700, `${p.end}`);
    assert.equal(n('lamp'), MEANS[t].lamps); for (const k of ['slam', 'hit', 'burst', 'light', 'tint', 'sweep']) assert.equal(n(k), 1, `${t} ${k}`);
  }
  for (const t of ['star', 'leg']) assert.equal(plan(t, { quick: true }).open, plan(t).open);
});

test('the clues can be read: 연구실 stands at least 350 ms, 포지션 stays on its plate beside it', () => {
  for (const t of GRADES) { const s = plan(t).steps, pos = s.find((q) => q.k === 'pos'), lab = s.find((q) => q.k === 'lab'); assert.ok(lab.ms - W.CLUE_IN.hit - W.CLUE_IN.out >= 350, t); assert.equal(lab.at, pos.at + pos.ms); assert.ok(pos.ms + lab.ms >= 900, t); }
});

test('where he is shown from somewhere else the picture is shut over the cut, and nowhere else', () => {
  for (const t of GRADES) { const p = plan(t); p.steps.forEach((s, i) => {
    assert.equal(s.cut, s.k === 'joy' || (s.k === 'act' && t === 'star'), `${t} ${s.k}`);
    if (s.cut) { assert.equal(W.cutAt(p, i, 0), 0); assert.equal(W.cutAt(p, i - 1, p.steps[i - 1].ms - 10), -10); assert.equal(W.cutAt(p, i, CUT.open + 1), null); }
    assert.equal(W.cutAt(p, i, s.ms / 2), null);
  }); }
});

test('two movements for every position, never the same one twice running', () => {
  for (const t of GRADES) for (const pos of POS) { const [a, b] = [0, 1].map((m) => clipsOf(t, pos, m)); assert.notEqual(a.act, b.act); for (const c of [a, b]) assert.ok(CLIPS[c.act] && CLIPS[c.joy]); }
  const m = moveOf({ id: 'x' }); assert.equal(moveOf({ id: 'x' }), m); assert.equal(moveOf({ id: 'x' }, m), 1 - m); assert.equal(moveOf({ id: 'x' }, 1 - m), m);
  const all = buildDB().cards.map((c) => moveOf(c)); assert.ok(all.includes(0) && all.includes(1));
});

test('one man looks the same on every card of his', () => {
  const by = new Map(); for (const c of buildDB().cards) { const l = JSON.stringify(createMan(c).look), k = lookKey(c); assert.ok(!by.has(k) || by.get(k) === l, c.id); by.set(k, l); }
  assert.equal(by.size, 28);
});

test('a press in the first moment: every lamp burns in the last picture', () => {
  const brush = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : /Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : k === 'measureText' ? () => ({ width: 1 }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const canvas = () => { const g = brush(); return { width: 1, height: 1, getContext: () => g }; };
  globalThis.document = { createElement: canvas }; globalThis.window = { devicePixelRatio: 1 }; const had = globalThis.Path2D; if (!had) globalThis.Path2D = class { constructor() { return new Proxy(this, { get: () => () => {} }); } };
  try {
    for (const t of GRADES) {
      const c = card(t, 90), p = plan(t), stage = createStage(canvas(), canvas(), { tier: t, card: c, plan: p });
      stage.resize(320, 200, layoutOf(320, 200, { lamps: MEANS[t].lamps }));
      assert.ok(stage.burning().every((b) => b === 0), `${t}: dark at first`);
      for (const s of p.steps) for (const q of s.cues) if (q.do === 'lamp' || q.do === 'tint') stage.cue(q.do, q.p, true);
      const last = p.steps.at(-1); stage.draw({ k: 'final', s: p.turn, ms: last.ms, dt: 0, film: null, turn: p.turn });
      assert.equal(stage.burning().length, MEANS[t].lamps); assert.ok(stage.burning().every((b) => b >= 1), `${t}: ${stage.burning()}`);
    }
  } finally { delete globalThis.document; delete globalThis.window; if (!had) delete globalThis.Path2D; }
});

test('a pack: of its new cards the highest OVR, and every 스타 and 레전드 even when owned; nobody else', () => {
  assert.deepEqual(W.WALKOUT_TIERS, ['star', 'leg']);
  const all = { a: card('rook', 70), b: card('reg', 80), c: card('ace', 88), s: card('star', 91), l: card('leg', 95) }; for (const k in all) all[k] = { ...all[k], id: k };
  const pick = (...l) => { const r = W.packPick(l.map((x) => ({ id: x[0], isNew: x[1] === '+' })), (id) => all[id]); return r && [r.card.id, r.fresh]; };
  assert.deepEqual(pick('a+', 'b+', 'c-'), ['b', true]); assert.equal(pick('a-', 'b-', 'c-'), null); assert.deepEqual(pick('c+', 's-'), ['s', false]); assert.deepEqual(pick('s+', 'l-'), ['l', false]);
  assert.equal(W.packPick([], () => null), null); assert.equal(W.packPick(null, () => null), null); assert.equal(pick('x+'), null);
});

test('packs one after the other: the first 루키 or 주전 comes in whole, the next ones short; a 스타 and a 레전드 always whole; after a rest it begins anew', () => {
  const all = Object.fromEntries(['rook', 'reg', 'ace', 'star', 'leg'].map((t) => [t, { ...card(t, 80), id: t }])), row = { at: -1e12, low: 0 };
  const quick = (t, at) => W.packPick([{ id: t, isNew: true }], (id) => all[id], row, at).quick;
  assert.deepEqual([quick('rook', 0), quick('reg', 1e4), quick('ace', 2e4), quick('star', 3e4), quick('leg', 4e4), quick('rook', 5e4)], [false, true, false, false, false, true]);
  assert.equal(quick('rook', 5e4 + 4 * 60000), false);
});

test('two clues, 포지션 and then 연구실; nothing about age', () => {
  const lab = LABS[1], clues = W.walkoutClues(card('leg', 95, { pos: 'GK', lab: lab.code }));
  assert.deepEqual(clues.map((q) => [q.k, q.label, q.big, q.sub]), [['pos', '포지션', 'GK', '골키퍼'], ['lab', '연구실', lab.mark, lab.name]]);
  assert.equal(clues[1].color, lab.color);
  assert.deepEqual(W.walkoutClues(null), []);
  assert.equal(W.PLAYER_YEARS, undefined);
  assert.deepEqual(W.halves('GK'), ['G', 'K']);
  assert.deepEqual(W.halves(LABS[0].mark).join(''), LABS[0].mark);
});

test('every grade: 포지션, 연구실, his face, the last picture, in this order', () => {
  for (const t of GRADES) {
    const p = plan(t), order = p.steps.map((s) => s.k);
    assert.equal(p.tier, t);
    assert.deepEqual(order.filter((k) => ['pos', 'lab', 'face', 'final'].includes(k)), ['pos', 'lab', 'face', 'final'], t);
    assert.equal(order.at(-1), 'final');
    assert.equal(order.at(-2), 'face', 'nothing between his face and his card');
    // the steps follow one another without a gap, and every cue lies in its step
    let at = 0;
    for (const s of p.steps) { assert.equal(s.at, at); at += s.ms; let c0 = 0; for (const c of s.cues) { assert.ok(c.at >= c0 && c.at < s.ms, `${t} ${s.k} ${c.do}`); c0 = c.at; } }
    assert.equal(p.end, at);
    assert.equal(p.open, p.steps.at(-1).at + p.turn);
    const cues = p.steps.flatMap((s) => s.cues.map((c) => c.do)), n = (k) => cues.filter((c) => c === k).length;
    assert.equal(n('lamp'), MEANS[t].lamps, 'every lamp strikes once');
    for (const k of ['hit', 'burst', 'light', 'tint', 'sweep']) assert.equal(n(k), 1, `${t} ${k}`);
    assert.equal(n('slam'), 2);
  }
  assert.ok(plan('leg').steps.some((s) => s.k === 'dark'), 'the dark is only for a 레전드');
  assert.ok(!plan('star').steps.some((s) => s.k === 'dark'));
});

test('every grade is longer than the one below and has no less of anything', () => {
  let open = 0, end = 0, was = null;
  for (const t of GRADES) {
    const p = plan(t), m = MEANS[t];
    assert.ok(p.open > open * 1.2 && p.end > end, t);
    if (was) { for (const k of ['lamps', 'crowd', 'sparks', 'rays', 'rings', 'haze', 'flashes', 'shake']) assert.ok(m[k] >= was[k], `${t} ${k}`); assert.ok(m.sparks > was.sparks || t === 'reg'); }
    open = p.open; end = p.end; was = m;
  }
  const near = (t, a, b) => { const o = plan(t).open; assert.ok(o >= a && o <= b, `${t} ${o}`); };
  near('rook', 1400, 1550); near('reg', 1700, 1900); near('ace', 2500, 2700); near('star', 3500, 4500); near('leg', 5000, 6500);
  assert.equal(plan('rook').end - plan('rook').open, 700, 'a 루키 goes by itself after 0.7 s');
});

test('beside the guide the last picture goes on by itself as soon as that of a 루키', () => {
  for (const t of GRADES) { const a = plan(t), b = plan(t, { brief: true }); assert.equal(b.open, a.open); assert.equal(b.end - b.open, 700); for (const s of b.steps) for (const c of s.cues) assert.ok(c.at < s.ms); }
});

test('never more than three flashes of the whole picture in a second', () => {
  for (const t of GRADES) {
    const at = plan(t).steps.flatMap((s) => s.cues.filter((c) => ['hit', 'burst', 'crack'].includes(c.do)).map((c) => s.at + c.at));
    for (const a of at) assert.ok(at.filter((b) => b >= a && b < a + 1000).length <= 3, t);
  }
});

test('every sound of it is one the game has', () => {
  GRADES.forEach((t, r) => { for (const pos of POS) for (const move of [0, 1]) for (const s of plan(t).steps) for (const c of s.cues) for (const [n, o] of W.SOUND[c.do] ? W.SOUND[c.do](r, c.p, clipsOf(t, pos, move).act) : []) {
    assert.ok(NAMES.includes(n) || n in ANSWERS, `${t} ${c.do} ${n}`);
    if (o && 'power' in o) assert.ok(o.power >= 0 && o.power <= 1, `${t} ${c.do} ${n} ${o.power}`);
  } });
});

test('his movement: he plays the ball at the cue, time never runs back, and he does not play behind his face and his card', () => {
  for (const t of GRADES) for (const pos of POS) for (const move of [0, 1]) for (const quick of [false, true]) {
    const p = plan(t, { move, quick }), clips = clipsOf(t, pos, move);
    assert.ok(CLIPS[clips.act] && CLIPS[clips.joy], `${t} ${pos}`);
    p.steps.forEach((s, i) => {
      const hit = s.cues.find((c) => c.do === 'hit');
      if (hit) { const f = W.filmAt(p, i, hit.at, pos); assert.equal(f.clip, clips.act); assert.ok(Math.abs(f.t) < 1e-9, `${t} ${f.t}`); assert.ok(W.filmAt(p, i, hit.at - 50, pos).t < 0 && W.filmAt(p, i, hit.at + 300, pos).t > 0); }
      let was = null;
      for (let q = 0; q < s.ms; q += 16) { const f = W.filmAt(p, i, q, pos); if (['face', 'final', 'dark'].includes(s.k)) { assert.equal(f, null); continue; } assert.ok(!was || (f.clip === was.clip && f.t >= was.t)); was = f; }
    });
  }
});

test('the man is the one of the match: his number, his place, joints that are numbers all the way', () => {
  const db = buildDB(), seen = new Set();
  for (const c of db.cards) { const k = `${c.lab}${c.name}`; if (seen.has(k)) continue; seen.add(k); const n = numberOf(c); assert.ok(n >= { GK: 1, DF: 2, MF: 6, FW: 9 }[c.pos] && n <= 14, `${c.pos} ${n}`); }
  for (const pos of POS) for (const t of GRADES) for (const move of [0, 1]) {
    const man = createMan(db.cards.find((c) => c.pos === pos)), { act, joy } = clipsOf(t, pos, move);
    for (const clip of [act, joy, 'walk']) for (let s = -0.7; s < 0.9; s += 1 / 30) { man.film(clip, s); assert.ok([...man.j.x, ...man.j.y, man.root.x, man.root.y].every(Number.isFinite), `${clip} ${s}`); }
    man.stand(1, { up: 0.5 }); assert.ok([...man.j.x, ...man.j.y].every(Number.isFinite));
  }
});

test('in every window the card stands whole, he covers less than a fifth of it, the words fit', () => {
  // the widest of the 28 as they stand there, elbows and outline with them: metres from his root, and 7 of them are his height (STOOD)
  // he turns his head through every angle, and ends with his eyes on us (the user's "고개 자연스럽게 회전")
  for (const [name, f, from, to, dt, most] of [['walk', walkLook, -1.7, 1.2, 1 / 60, 0.17], ['face', faceLook, 0, 1, 1 / 26, 0.13], ['stand', standLook, 0, 12800, 1000 / 60, 0.1]]) {
    let last = f(from), left = 0, right = 0; for (let t = from; t <= to + 1e-9; t += dt) { const a = f(t); assert.ok(Math.abs(a - last) < most, `${name}: ${Math.abs(a - last).toFixed(2)} rad in one picture`); left = Math.max(left, a); right = Math.min(right, a); last = a; }
    assert.ok(left > 0.7 && (name === 'face' || right < -0.5), name); assert.ok(Math.abs(last) < 0.01, `${name} ends with us`);
  }
  for (const t of GRADES) for (const o of [{}, { brief: true }, { quick: true }]) {
    const p = plan(t, o), stay = p.end - p.open, dt = 1000 / 60, where = `${t} ${JSON.stringify(o)}`; let was = faceLook(0, p.face), far = 0;
    for (let ms = dt; ms < p.face + dt; ms += dt) { const a = faceLook(ms / p.face, p.face); assert.ok(Math.abs(a - was) < 0.125, `${where}: his face turns ${Math.abs(a - was).toFixed(2)} rad in one picture`); was = a; }
    for (let ms = 0; ms <= stay; ms += dt) far = Math.max(far, Math.abs(standLook(ms, stay)));
    assert.ok(Math.abs(standLook(stay, stay)) < 0.01, `${where} closes while he looks away`); if (stay > 1700) assert.ok(far > 0.9, where);
  }
  { const m = createMan(buildDB().cards[0]), at = (o) => { m.stand(1, o); return Math.atan2(m.j.hy, m.j.hx); }; assert.ok(at({ look: 0.9 }) - at({ look: 0 }) > 0.8); m.film('walk', -0.15); assert.ok(m.j.hx < -0.3, 'he looks to one side as he comes out'); m.film('walk', 0.3); assert.ok(m.j.hx > 0.2, 'and to the other'); }
  let wide = 0; for (const c of buildDB().cards) { const m = createMan(c); m.stand(0); wide = Math.max(wide, ...[...m.j.x].map((x) => Math.abs(x - m.root.x) * 0.95 + 0.5)); }
  for (const [w, h] of [[2560, 1440], [1920, 1080], [1366, 768], [1280, 720], [1024, 768], [844, 390], [390, 844], [360, 800]]) for (const fz of [1, 1.3]) for (const t of GRADES) for (const pos of POS) {
    const L = layoutOf(w, h, { clues: [1, 1], fz, lamps: MEANS[t].lamps, wide: ROOM[pos] }), c = L.card, where = `${w}x${h} ${t} ${pos}`;
    assert.ok(c.x - c.w / 2 >= 0 && c.x + c.w / 2 <= w && c.y - c.h / 2 >= 0 && c.y + c.h / 2 <= h, `card ${where}`);
    assert.ok(L.hero.feet <= h && L.hero.feet > c.y + c.h / 2 - 1, `feet ${where}`);
    // his hair ends under the line of the position; his body leaves the left half of the card, with OVR and name, free
    assert.ok(L.hero.feet - L.hero.h >= c.y - c.h / 2 + c.h * 0.2, `head ${where}`);
    const half = (L.hero.h / 7) * wide; assert.ok(L.hero.x - half >= c.x + c.w * 0.3, `side ${where} ${((c.x + c.w / 2 - L.hero.x + half) / c.w).toFixed(2)}`); assert.ok(L.hero.x - half < c.x + c.w / 2, `before it ${where}`); assert.ok(L.hero.x + half <= w, `whole ${where}`);
    assert.ok(L.bar >= 4 && L.type.ay > 0, `plate ${where}`);
    for (const q of L.words) assert.ok(q.gap / 2 + q.size <= w / 2, `words ${where}`);
    assert.equal(L.lamps.length, MEANS[t].lamps);
  }
});

test('nothing plays without a page, with reduced motion or 빠른 공개', async () => {
  assert.equal(await W.playWalkout({}, card('leg', 95)), null, 'no document here');
  assert.equal(await W.playWalkout({ reducedMotion: true }, card('leg', 95)), null);
  assert.equal(await W.playWalkout({ fast: true }, card('star', 95)), null);
  assert.equal(W.walkoutUp(), false);
});

test('an entrance cannot be skipped: a press closes it only once he has stood before his card', () => {
  for (const tier of ['rook', 'reg', 'ace', 'star', 'leg']) for (const o of [{}, { quick: true }, { brief: true }]) {
    const plan = W.walkoutPlan(tier, W.walkoutClues({ pos: 'MF', lab: 'KH', tier }), o), last = plan.steps.length - 1;
    for (let i = 0; i < last; i++) assert.equal(W.closes(plan, i, 1e6), false, `${tier} step ${i}`);
    assert.equal(W.closes(plan, last, plan.turn + W.LOOK_MS - 1), false);
    assert.equal(W.closes(plan, last, plan.turn + W.LOOK_MS), true);
    assert.ok(plan.steps[last].ms > plan.turn + W.LOOK_MS, `${tier}: there is time to press before it closes by itself`);
  }
});

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`walkout.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
