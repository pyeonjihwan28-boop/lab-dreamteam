// What the faces of the match do (view/faces-act.js): the curves of a shot, of joy and regret, of the lids; in slow motion as at full speed; the men of a whole match;
// and that a player without pictures of it is drawn as before. Without a browser. node tests/view-faces-act.test.js
import assert from 'node:assert/strict';
import { N, createMatch, frameOf, step } from '../game/live-sim.js';
import { BLINK, EFFORT, JOY, KINDS, Mien, REGRET, SHOUT, STEP } from '../game/view/faces-act.js';
import { Actors } from '../game/view/actors.js';
import { createMan } from '../game/walkout-man.js';
import { buildDB } from '../game/data.js';
import { demoFeed } from './tools/demo-feed.mjs';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const QUIET = { act: null, effort: 0, tired: 0, ready: 0, aims: false, waits: false, meets: false, open: false }, MOST = 0.25;
/** The face over s seconds of the match, hz pictures for each: at(t) = what differs from a man who stands. */
function film(at, s, hz = 60, seed = 0.4, calm = false) { const m = new Mien(seed), out = []; for (let i = 0; i <= s * hz; i++) { const t = i / hz; m.go(i ? 1 / hz : 0, { ...QUIET, ...at(t) }, calm); out.push({ t, w: Array.from(m.w) }); } return out; }
/** An act that begins at `from`. */
const does = (kind, len, hit, from = 0.5, v = 0) => (t) => (t >= from - 1e-9 && t < from + len ? { act: { kind, len, hit, t: t - from, dir: 0, v } } : {});
const SHOT = does('shot', 0.45, 0.083), HIT = 0.583, at = (l, t) => l.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)).w;
const steps = (l) => Math.max(...l.slice(1).flatMap((q, i) => q.w.map((v, k) => Math.abs(v - l[i].w[k]))));
const mouths = (w) => w.filter((v, k) => k !== BLINK && v > 1e-6).length, face = (w) => w[EFFORT] + w[SHOUT] + w[REGRET] + w[JOY];

test('a shot: the effort is there before the ball is hit, whole round the contact, then the air goes out of him, then he hopes', () => {
  const l = film(SHOT, 3.4); assert.ok(at(l, HIT - 0.034)[EFFORT] > 0.6, `before ${at(l, HIT - 0.034)[EFFORT]}`);
  for (const d of [0, 0.03, 0.06]) assert.ok(at(l, HIT + d)[EFFORT] > 0.9, `${d}: ${at(l, HIT + d)[EFFORT]}`);
  const later = at(l, HIT + 0.42); assert.ok(later[SHOUT] > 0.45 && later[EFFORT] < 0.25, `breath ${later}`);
  const hope = at(l, HIT + 1.2); assert.ok(hope[SHOUT] + hope[REGRET] > 0.08 && hope[SHOUT] + hope[REGRET] < 0.5, `hope ${hope}`); assert.ok(face(at(l, 3.35)) < 0.3, 'and is calm again');
  const gathers = film((t) => (t < 0.1 ? {} : t < 0.5 ? { act: { kind: 'charge', t: t - 0.1, len: 1, hit: -1, dir: 0, v: 0 } } : SHOT(t)), 0.6); assert.ok(at(gathers, 0.45)[EFFORT] > 0.35 && at(gathers, 0.45)[EFFORT] < 0.75, 'the brows gather while he winds up');
});

test('no part of a face jumps, whatever he does: by a quarter at most in one picture; never two whole expressions, never three', () => {
  const kinds = [['shot', 0.45, 0.083], ['volley', 0.45, 0.1], ['finesse', 0.45, 0.083], ['header', 0.5, 0.12], ['long', 0.45, 0.1], ['pass', 0.3, 0.05], ['tackle', 0.35, 0], ['slide', 0.7, 0.12], ['block', 0.4, 0.05], ['dive', 0.8, 0.25], ['catch', 0.5, 0.05], ['parry', 0.5, 0.05], ['stumble', 0.6, -1], ['fall', 0.9, -1], ['cheer', 5, -1], ['sad', 5, -1]];
  for (const [kind, len, hit] of kinds) for (const seed of [0.1, 0.5, 0.93]) for (const v of [0, 1]) {
    const l = film(does(kind, len, hit, 0.5, v), 6, 60, seed); assert.ok(steps(l) <= MOST && STEP < MOST, `${kind}: ${steps(l)}`);
    for (const q of l) { assert.ok(mouths(q.w) <= 2, `${kind} ${q.t}: ${q.w}`); assert.ok(face(q.w) <= 1.0001 && q.w.every((x) => x >= 0 && x <= 1)); }
  }
});

test('in slow motion the same face at the same moment of the match, and with 144 pictures a second; a pause holds it', () => {
  for (const f of [SHOT, does('header', 0.5, 0.12), does('dive', 0.8, 0.25)]) { const a = film(f, 2.4, 60); for (const hz of [150, 300, 30]) { const b = film(f, 2.4, hz); for (const q of a) if (Math.round(q.t * 60) % 2 === 0) q.w.forEach((v, k) => { if (k !== BLINK) assert.ok(Math.abs(v - at(b, q.t)[k]) < (hz === 30 ? 0.3 : 0.13), `${hz} ${q.t} ${k}: ${v} ${at(b, q.t)[k]}`); }); } }
  const m = new Mien(0.3); for (let i = 0; i < 36; i++) m.go(1 / 60, { ...QUIET, ...SHOT(i / 60) }); const was = Array.from(m.w); for (let i = 0; i < 90; i++) m.go(0, { ...QUIET, ...SHOT(35 / 60) }); assert.deepEqual(Array.from(m.w), was);
});

test('he blinks every two to six seconds, each man in his own time, shut for a moment and never while he strikes the ball', () => {
  const all = [0.13, 0.37, 0.71, 0.92].map((seed) => { const l = film(() => ({}), 60, 60, seed), b = l.filter((q, i) => i && q.w[BLINK] > 0.5 && l[i - 1].w[BLINK] <= 0.5).map((q) => q.t); assert.ok(b.length >= 10 && b.length <= 34, `${b.length}`); const shut = l.filter((q) => q.w[BLINK] > 0.5).length / b.length; assert.ok(shut >= 3 && shut < 12, `${shut} pictures`); return b; });
  for (let i = 1; i < all.length; i++) assert.ok(all[i].filter((t) => all[0].some((u) => Math.abs(u - t) < 0.05)).length < 6, 'not in step');
  for (let s = 0; s < 40; s++) { const l = film(SHOT, 0.75, 60, s / 40); assert.ok(l.filter((q) => q.t > 0.54 && q.t < 0.72).every((q) => q.w[BLINK] < 0.35), `seed ${s / 40}`); }
});

test('who throws his head round blinks more often than who looks ahead, but not at every turn and never twice within a second for it', () => {
  const count = (turns) => { let n = 0; for (let s = 0; s < 12; s++) { const l = film((t) => ({ turns: turns(t) }), 60, 60, s / 12 + 0.01); n += l.filter((q, i) => i && q.w[BLINK] > 0.5 && l[i - 1].w[BLINK] <= 0.5).length; } return n; };
  const still = count(() => 0), quick = count((t) => (t % 1.5 < 0.25 ? 6 : 0)), slow = count((t) => (t % 1.5 < 0.25 ? 1 : 0));
  assert.equal(slow, still); assert.ok(quick > still * 1.12 && quick < still * 2.2, `${still} ${quick}`);
});

test('who scores shouts and beams by turns and is never frozen; who lets one in regrets it; two men are not in step', () => {
  const l = film(does('cheer', 6, -1), 6), a = l.filter((q) => q.t > 1); assert.ok(a.some((q) => q.w[JOY] > 0.8) && l.some((q) => q.w[SHOUT] > 0.8)); assert.ok(a.filter((q) => q.w[SHOUT] > 0.5 && q.w[SHOUT] < 0.95).length > 5);
  const b = film(does('cheer', 6, -1, 0.5, 1), 6, 60, 0.2), c = film(does('cheer', 6, -1, 0.5, 1), 6, 60, 0.8); assert.ok(b.filter((q, i) => Math.abs(q.w[SHOUT] - c[i].w[SHOUT]) > 0.3).length > 30, 'not in step');
  const s = film(does('sad', 6, -1), 5); assert.ok(at(s, 1.6)[REGRET] > 0.75 && s.every((q) => q.w[JOY] < 0.05));
});

test('with "less motion" the faces are calmer: weaker, no double blinks, no change of joy and shout', () => {
  const l = film(does('cheer', 6, -1), 6, 60, 0.4, true).filter((q) => q.t > 1); assert.ok(Math.max(...l.map((q) => q.w[JOY])) - Math.min(...l.map((q) => q.w[JOY])) < 0.05 && l.every((q) => q.w[SHOUT] < 0.05));
  assert.ok(Math.max(...film(SHOT, 2, 60, 0.4, true).map((q) => q.w[EFFORT])) <= 0.61);
  const b = film(() => ({}), 90, 60, 0.4, true), t = b.filter((q, i) => i && q.w[BLINK] > 0.5 && b[i - 1].w[BLINK] <= 0.5).map((q) => q.t); assert.ok(t.slice(1).every((x, i) => x - t[i] > 2.5), 'no two at once');
});

test('two whole matches: every man has a face, none jumps, all of it lives, and the match does not know of it', () => {
  const feed = demoFeed();
  for (const seed of [7, 41]) {
    const run = (withFaces) => {
      const st = createMatch({ seed, ai: [true, true] }), A = withFaces ? new Actors({ reduced: () => false }) : null, top = new Float64Array(KINDS), seen = {}; let told = 0, worst = 0, was = null; if (A) A.setTeams(feed.teams);
      for (let i = 0; i < 60 * 60 * 8 && st.phase !== 'over'; i++) {
        step(st, []); if (!A) continue; const f = frameOf(st); let cut = false; for (const e of f.events) if (e.n > told) { A.hear(e); told = e.n; seen[e.name] = 1; }
        const ph = f.phase; cut = was && was.ph !== ph; A.update(f, (i * 1000) / 60);
        const now = A.men.map((m) => Array.from(m.j.mien)); for (const w of now) { assert.ok(w.every((v) => v >= 0 && v <= 1.0001), `${w}`); assert.ok(mouths(w) <= 2 && face(w) <= 1.0001); w.forEach((v, k) => { top[k] = Math.max(top[k], v); }); }
        if (was && !cut) now.forEach((w, m) => w.forEach((v, k) => { const d = Math.abs(v - was.now[m][k]); if (d > worst) worst = d; })); was = { ph, now };
      }
      return { st, top, worst };
    };
    const a = run(true), b = run(false); assert.ok(a.worst <= MOST, `the greatest step ${a.worst}`); assert.ok(a.top[EFFORT] > 0.9 && a.top[SHOUT] > 0.5 && a.top[REGRET] > 0.5 && a.top[BLINK] > 0.8, `${a.top}`);
    assert.equal(JSON.stringify(frameOf(a.st)), JSON.stringify(frameOf(b.st)));
  }
});

test('what happens is seen in the faces of those it goes to', () => {
  const look = (ev, who) => { const A = new Actors({ reduced: () => false }); A.setTeams(demoFeed().teams); const st = createMatch({ seed: 3, ai: [true, true] }), f = frameOf(st); f.phase = 'play'; f.players.forEach((p) => { p.act = null; }); const top = new Float64Array(KINDS); for (let i = 0; i < 90; i++) { if (i === 5) A.hear(ev); A.update({ ...f, tick: i }, (i * 1000) / 60); A.men[who].j.mien.forEach((v, k) => { top[k] = Math.max(top[k], v); }); } return top; };
  assert.ok(look({ name: 'miss', actor: 3, extra: 10 }, 3)[REGRET] > 0.7); assert.ok(look({ name: 'post', actor: 3 }, 3)[REGRET] > 0.7); assert.ok(look({ name: 'catch', actor: N, other: 3, extra: 1 }, 3)[REGRET] > 0.6); assert.ok(look({ name: 'pkin', actor: 3, other: N }, 3)[JOY] > 0.7); assert.ok(look({ name: 'pkno', actor: 3, other: N }, N)[JOY] > 0.7); assert.ok(look({ name: 'miss', actor: -1, extra: 10 }, 3)[REGRET] < 0.3, 'nobody: nothing');
});

test('the man before his card has a living face too', () => {
  const men = buildDB().cards.filter((c) => c.pos !== 'GK').slice(0, 30).map((c) => createMan(c)), smiles = [];
  for (const man of men) { const top = new Float64Array(KINDS); let was = null, worst = 0; for (let i = 0; i < 60 * 9; i++) { man.stand(i / 60, { up: Math.min(1, i / 40) }); const w = Array.from(man.j.mien); w.forEach((v, k) => { top[k] = Math.max(top[k], v); if (was) worst = Math.max(worst, Math.abs(v - was[k])); }); was = w; } assert.ok(top[BLINK] > 0.8, 'he blinks'); assert.ok(worst <= MOST, `${worst}`); assert.ok(top[JOY] < 0.5 && top[EFFORT] < 0.45 && top[SHOUT] < 0.2, `small: ${top}`); smiles.push(top[JOY] > 0.3); }
  assert.ok(smiles.includes(true) && smiles.includes(false), 'some smile, some mean it');
  const m = men[0]; m.film('walk', 0.2); assert.equal(m.j.mien.length, KINDS);
});

await test('with the goal before him his brows go down before he shoots; who goes for the next ball has done with the last one', () => {
  const m = new Mien(0.3), top = (o, n) => { let e = 0; for (let i = 0; i < n; i++) e = Math.max(e, m.go(1 / 60, { act: null, effort: 0, tired: 0, ready: 0, near: 0, ...o })[EFFORT]); return e; };
  top({}, 30); assert.ok(top({ near: 1 }, 40) > 0.35);
  m.feel(REGRET, 1, 0, 2); for (let i = 0; i < 40; i++) m.go(1 / 60, { act: null, effort: 0, tired: 0, ready: 0 }); assert.ok(m.w[REGRET] > 0.8, `${m.w[REGRET]}`);
  for (let i = 0; i < 14; i++) m.go(1 / 60, { act: { kind: 'header', t: i / 60, len: 0.6, hit: 0.12, dir: 0, v: 0 }, effort: 0, tired: 0, ready: 0 }); assert.ok(m.w[EFFORT] > 0.6 && m.w[REGRET] < 0.3, `${m.w}`);
});

console.log(`\n${n} passed, ${bad} failed`); if (bad) process.exitCode = 1;
