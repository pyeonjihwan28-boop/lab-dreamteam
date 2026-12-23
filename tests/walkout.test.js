// node tests/walkout.test.js - the entrance of a player (game/walkout.js): which card of a spin and of a pack gets it, the clues and
// their order, when what happens in each of the five grades, how far his movement is, and when nothing plays.
import assert from 'node:assert/strict';
import * as W from '../game/walkout.js';
import { CLIPS, clipsOf, createMan, numberOf } from '../game/walkout-man.js';
import { MEANS, ROOM, layoutOf } from '../game/walkout-stage.js';
import { LABS, TIERS, buildDB } from '../game/data.js';
import { NAMES } from '../game/snd/sounds.js';
import { ANSWERS } from '../game/snd/crowd.js';

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

const GRADES = TIERS.map((t) => t.id), POS = ['FW', 'MF', 'DF', 'GK'];
const card = (tier, ovr, o = {}) => ({ id: o.id || `c-${tier}-${ovr}`, name: o.name || '선수', pos: o.pos || 'FW', lab: o.lab || LABS[0].code, tier, ovr });
const plan = (tier, o) => W.walkoutPlan(tier, W.walkoutClues(card(tier, 90)), o);

test('a spin: the best of the cards that are new and of every 스타 and 레전드', () => {
  const r = card('rook', 78), a = card('ace', 87), b = card('reg', 84), s = card('star', 90), l = card('leg', 95);
  const has = (...own) => (c) => own.includes(c);
  // none new
  assert.equal(W.rollPick([r, a, b], () => true), null);
  assert.equal(W.rollPick([], () => false), null);
  assert.equal(W.rollPick(null), null);
  // one new: it, also beside a better one that is owned
  assert.deepEqual(W.rollPick([r, a, b], has(a, b)), { card: r, fresh: true });
  // several new: the highest OVR
  assert.deepEqual(W.rollPick([r, a, b], has()), { card: a, fresh: true });
  assert.deepEqual(W.rollPick([r, a, b], has(a)), { card: b, fresh: true });
  // an owned 스타 or 레전드 comes too, and wins over a new 루키 by its OVR; it is not called new
  assert.deepEqual(W.rollPick([r, s, b], has(s, b)), { card: s, fresh: false });
  assert.deepEqual(W.rollPick([s, l], has(l)), { card: l, fresh: false });
  assert.deepEqual(W.rollPick([undefined, null, { tier: 'none', ovr: 99 }, r], has()), { card: r, fresh: true });
});

test('a spin: at equal OVR the higher grade, then the first', () => {
  const x = card('ace', 88, { id: 'x' }), y = card('ace', 88, { id: 'y' }), z = card('star', 88, { id: 'z' });
  assert.equal(W.rollPick([x, y]).card, x);
  assert.equal(W.rollPick([y, x]).card, y);
  assert.equal(W.rollPick([x, z, y]).card, z);
});

test('a pack: only a 스타 or a 레전드 gets it: the 레전드 before the 스타, then the higher OVR', () => {
  assert.deepEqual(W.WALKOUT_TIERS, ['star', 'leg']);
  assert.equal(W.walkoutPick([card('rook', 99), card('reg', 80), card('ace', 90)]), null);
  assert.equal(W.walkoutPick([]), null);
  assert.equal(W.walkoutPick(null), null);
  const s1 = card('star', 91), s2 = card('star', 93), l1 = card('leg', 90);
  assert.equal(W.walkoutPick([s1, s2, card('rook', 99)]), s2);
  assert.equal(W.walkoutPick([s2, l1, s1]), l1);
  assert.equal(W.walkoutPick([undefined, null, s1]), s1);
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
  near('rook', 1300, 1500); near('reg', 1700, 1900); near('ace', 2500, 2700); near('star', 3500, 4500); near('leg', 5000, 6500);
  assert.equal(plan('rook').end - plan('rook').open, 800, 'a 루키 goes by itself after 0.8 s');
});

test('beside the guide the last picture goes on by itself as soon as that of a 루키', () => {
  for (const t of GRADES) { const a = plan(t), b = plan(t, { brief: true }); assert.equal(b.open, a.open); assert.equal(b.end - b.open, 800); for (const s of b.steps) for (const c of s.cues) assert.ok(c.at < s.ms); }
});

test('never more than three flashes of the whole picture in a second', () => {
  for (const t of GRADES) {
    const at = plan(t).steps.flatMap((s) => s.cues.filter((c) => ['hit', 'burst', 'crack'].includes(c.do)).map((c) => s.at + c.at));
    for (const a of at) assert.ok(at.filter((b) => b >= a && b < a + 1000).length <= 3, t);
  }
});

test('every sound of it is one the game has', () => {
  GRADES.forEach((t, r) => { for (const pos of POS) for (const s of plan(t).steps) for (const c of s.cues) for (const [n, o] of W.SOUND[c.do] ? W.SOUND[c.do](r, c.p, pos) : []) {
    assert.ok(NAMES.includes(n) || n in ANSWERS, `${t} ${c.do} ${n}`);
    if (o && 'power' in o) assert.ok(o.power >= 0 && o.power <= 1, `${t} ${c.do} ${n} ${o.power}`);
  } });
});

test('his movement: he plays the ball at the cue, time never runs back, and he does not play behind his face and his card', () => {
  for (const t of GRADES) for (const pos of POS) {
    const p = plan(t), clips = clipsOf(t, pos);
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
  for (const pos of POS) for (const t of GRADES) {
    const man = createMan(db.cards.find((c) => c.pos === pos)), { act, joy } = clipsOf(t, pos);
    for (const clip of [act, joy, 'walk']) for (let s = -0.7; s < 0.9; s += 1 / 30) { man.film(clip, s); assert.ok([...man.j.x, ...man.j.y, man.root.x, man.root.y].every(Number.isFinite), `${clip} ${s}`); }
    man.stand(1, { up: 0.5 }); assert.ok([...man.j.x, ...man.j.y].every(Number.isFinite));
  }
});

test('in every window the card stands whole, OVR and position are free of him, the words fit', () => {
  for (const [w, h] of [[2560, 1440], [1920, 1080], [1366, 768], [1280, 720], [1024, 768], [844, 390], [390, 844], [360, 800]]) for (const fz of [1, 1.3]) for (const t of GRADES) for (const pos of POS) {
    const L = layoutOf(w, h, { clues: [1, 1], fz, lamps: MEANS[t].lamps, wide: ROOM[pos] }), c = L.card, where = `${w}x${h} ${t} ${pos}`;
    assert.ok(c.x - c.w / 2 >= 0 && c.x + c.w / 2 <= w && c.y - c.h / 2 >= 0 && c.y + c.h / 2 <= h, `card ${where}`);
    assert.ok(L.hero.feet <= h && L.hero.feet > c.y + c.h / 2 - 1, `feet ${where}`);
    // his hair ends under the line of the position; his body leaves the left half of the card, with OVR and name, free
    assert.ok(L.hero.feet - L.hero.h >= c.y - c.h / 2 + c.h * 0.2, `head ${where}`);
    assert.ok(L.hero.x - L.hero.h * 0.2 > c.x, `side ${where}`);
    assert.ok(L.bar >= 4, `plate ${where}`);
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

let pass = 0;
for (const [name, fn] of tests) {
  try { await fn(); pass += 1; } catch (err) { console.error(`FAIL ${name}\n`, err); }
}
console.log(`walkout.test.js: ${pass}/${tests.length} tests passed`);
process.exit(pass === tests.length ? 0 : 1);
