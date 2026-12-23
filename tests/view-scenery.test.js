// The place a match is played in (view/venues.js, view/scenery.js) and the one rule for heights (view/camera.js raised), on a
// canvas that only notes what is painted. node tests/view-scenery.test.js
import assert from 'node:assert/strict';
import * as D from '../game/league-data.js';
import * as Ball from '../game/live-ball.js';
import { FIELD } from '../game/live-sim.js';
import { LEAN, UP, raised } from '../game/view/camera.js';
import { WORLD, drawLines, pitchLines } from '../game/view/ground.js';
import { FRAME } from '../game/view/goal.js';
import { createScenery } from '../game/view/scenery.js';
import { VENUES, venueOf } from '../game/view/venues.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

/** A 2d context that keeps the places it is given (in metres, as the caller's transform is not applied). */
function paper() {
  const said = [], ctx = new Proxy({}, {
    get: (o, k) => (k in o ? o[k] : (...a) => { said.push([k, ...a]); }),
    set: (o, k, v) => { o[k] = v; return true; },
  });
  return { ctx, said, points: () => said.filter((c) => c[0] === 'lineTo' || c[0] === 'moveTo').map((c) => [c[1], c[2]]) };
}

test('every venue of the game has its place in the table; a strange key is the evening pitch', () => {
  const arts = new Set();
  const walk = (v) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (typeof v.art === 'string') arts.add(v.art); Object.values(v).forEach(walk); } };
  Object.values(D).forEach(walk);
  assert.ok(arts.size >= 10, `${arts.size} kinds of stadium are named in league-data.js`);
  for (const a of arts) assert.ok(VENUES[a], `no place for ${a}`);
  assert.equal(Object.keys(VENUES).length, 13);
  for (const v of Object.values(VENUES)) {
    for (const c of [v.a, v.b, v.shade, v.line]) assert.match(c, /^#[0-9a-f]{6}$/);
    assert.ok(v.back && v.far && v.crowd > 0 && v.crowd <= 1 && ['day', 'dusk', 'night', 'beams', 'final'].includes(v.light));
  }
  for (const k of ['', 'toString', undefined, null]) assert.equal(venueOf(k), VENUES.night);
});

test('heights: straight up in the middle, outwards at the goals, and the goal\'s frame where the ball meets it', () => {
  assert.deepEqual(raised(30, 40, 0), [30, 40]);
  assert.deepEqual(raised(FIELD.w / 2, 40, 2), [FIELD.w / 2, 40 - 2 * UP]);
  const l = raised(0, 50, FIELD.bar), r = raised(FIELD.w, 50, FIELD.bar);
  assert.ok(Math.abs(-l[0] - (r[0] - FIELD.w)) < 1e-9 && r[0] - FIELD.w > 1 && Math.abs((r[0] - FIELD.w) / (50 - r[1]) - LEAN) < 1e-9);
  // the frame that is painted passes through that very place
  const p = paper(), s = createScenery({ canvas: () => null });
  s.fit(9);
  s.over(p.ctx, { x: 100, y: 20, w: 60, h: 40 }, null, 0);
  const posts = p.points();
  const top = raised(FIELD.w, FIELD.gy0 - FRAME, FIELD.bar + FRAME);         // (the post stands right outside the mouth, the bar lies on it)
  assert.ok(posts.some(([x, y]) => Math.abs(x - top[0]) < 1e-9 && Math.abs(y - top[1]) < 1e-9));
  assert.ok(Math.abs(FRAME - (Ball.FRAME_R ?? FRAME)) < 1e-9, 'as thick as the ball feels it');
  assert.ok(posts.every(([x]) => x >= FIELD.w - 1), 'only the goal that shows is painted');
});

test('the still parts are painted once for a size, a little in every picture; then they are only copied', () => {
  const made = [], canvas = (w, h) => { const p = paper(), c = { width: w, height: h, getContext: () => p.ctx }; made.push(c); return c; };
  const s = createScenery({ venue: 'dirt', canvas }), p = paper(), cam = { x: 20, y: 10, w: 115, h: 74 };
  s.fit(4, 1);
  assert.deepEqual([made[0].width, made[0].height], [Math.ceil(WORLD.w * 4), Math.ceil(WORLD.h * 4)]);
  let i = 0;
  while (s.busy && i < 2000) s.under(p.ctx, cam, null, (i += 1) * 16);
  assert.ok(!s.busy, 'the place is finished at some time');
  const all = made.length, before = p.said.length;
  for (let q = 0; q < 5; q++) { s.under(p.ctx, cam, null, 40000 + q * 16); s.over(p.ctx, cam, null, 40000 + q * 16); }
  assert.equal(made.length, all, 'nothing is painted anew');
  assert.equal(p.said.slice(before).filter((c) => c[0] === 'drawImage' && c[1] === made[0]).length, 5);
  s.destroy();
});

test('without a canvas everything stays silent', () => {
  const p = paper(), s = createScenery({ canvas: () => null }), cam = { x: 20, y: 10, w: 115, h: 74 };
  s.fit(4); s.cue({ name: 'net', x: 158, y: 50, z: 1, power: 0.7, extra: 0 }, null, 0); s.under(p.ctx, cam, null, 10); s.over(p.ctx, cam, null, 10); s.destroy();
  assert.equal(p.said.filter((c) => c[0] === 'drawImage').length, 0);
});

test('the markings that are painted are those the view publishes', () => {
  const p = paper(), all = Object.entries(pitchLines()).filter(([k]) => k !== 'nets' && k !== 'goals').flatMap(([, l]) => l);
  drawLines(p.ctx, '#ffffff', 0.3);
  assert.equal(p.said.filter((c) => c[0] === 'beginPath').length, all.length);
  assert.deepEqual(p.points(), all.filter((l) => l[0].length === 2).flat());
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
