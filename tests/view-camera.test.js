// What part of the pitch the picture shows (view/camera.js). node tests/view-camera.test.js
import assert from 'node:assert/strict';
import { FIELD, N, createMatch, frameOf, step } from '../game/live-sim.js';
import { CAM, Camera, SHAKE_M, SHAKE_MS, ZOOM, camFor, inWorld, raised, shakeOf } from '../game/view/camera.js';
import { WORLD } from '../game/view/ground.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const eye = (o = {}) => new Camera({ reduced: () => false, fx: () => true, me: 0, ...o });
const play = (seed, seconds) => { const st = createMatch({ seed, ai: [true, true] }), l = []; for (let i = 0; i < seconds * 60; i++) { step(st, []); l.push(frameOf(st)); } return l; };
const mid = (v) => [v.x + v.w / 2, v.y + v.h / 2];
const SIZES = [[115, 74], [54, 35], [92, 43]];        // a desktop, an upright phone, one held sideways
const FILMS = [3, 5, 7, 9, 11].map((k) => play(k, 60));

test('it never leaves the world, keeps the ball in the picture and never jumps while the ball does not', () => {
  for (const [w, h] of SIZES) for (const film of FILMS) {
    const c = eye();
    let last = null, was = null, far = 0;
    film.forEach((f, i) => {
      const v = c.follow(f, (i * 1000) / 60, w, h), [x, y] = raised(f.ball.x, f.ball.y, f.ball.z), m = mid(v);
      assert.ok(v.x >= WORLD.x - 1e-6 && v.y >= WORLD.y - 1e-6 && v.x + v.w <= WORLD.x + WORLD.w + 1e-6 && v.y + v.h <= WORLD.y + WORLD.h + 1e-6, `${i}`);
      assert.ok(x > v.x && x < v.x + v.w && y > v.y && y < v.y + v.h, `the ball is out of the picture at ${i} (${w} m)`);
      if (last && f.phase === 'play' && Math.hypot(f.ball.x - was.x, f.ball.y - was.y) < 5) far = Math.max(far, Math.hypot(m[0] - last[0], m[1] - last[1]) / w);
      last = m; was = f.ball;
    });
    assert.ok(far < 0.03, `${far.toFixed(3)} of its width in one frame`);
  }
});

test('the side that attacks has the larger part of the picture before it; my man and the one my pass goes to are in it', () => {
  for (const [w, h] of SIZES) {
    let at = 0, held = 0, me = 0, next = 0, asked = 0, all = 0;
    for (const film of FILMS) {
      const c = eye();
      film.forEach((f, i) => {
        const v = c.follow(f, (i * 1000) / 60, w, h);
        if (f.phase !== 'play') return;
        const see = (p) => p.x > v.x && p.x < v.x + v.w && p.y - 2 > v.y && p.y - 2 < v.y + v.h;
        all += 1; me += see(f.players[f.ctl[0]]);
        if (f.ball.owner >= 0 && f.ball.owner < N) { held += 1; at += (f.ball.x - v.x) / v.w; if (f.next[0] >= 0) { asked += 1; next += see(f.players[f.next[0]]); } }
      });
    }
    assert.ok(me / all > (w < 60 ? 0.955 : 0.98), `my man ${(me / all).toFixed(3)} (${w})`);
    // (a phone shows less of the pitch, and the passes are longer since 2026-12-23: who is outside is marked at the edge; since 2026-12-25 the wide men keep to their side)
    assert.ok(next / asked > (w < 60 ? 0.6 : w < 100 ? 0.73 : 0.92), `the next man ${(next / asked).toFixed(3)} (${w})`);
    assert.ok(at / held > 0.3 && at / held < 0.52, `the ball at ${(at / held).toFixed(2)} (${w})`);
  }
});

test('it goes the same way at 30, 60 and 144 pictures a second', () => {
  const film = FILMS[0].slice(300, 1200), ways = [30, 60, 144].map((hz) => { const c = eye(), out = []; for (let i = 0; i < (15 * hz); i++) { const v = c.follow(film[Math.min(film.length - 1, Math.floor((i * 60) / hz))], (i * 1000) / hz); if (i % (hz / 2) === 0) out.push(mid(v)); } return out; });
  ways[1].forEach((p, i) => [0, 2].forEach((k) => assert.ok(Math.hypot(p[0] - ways[k][i][0], p[1] - ways[k][i][1]) < 1.6, `${i}: ${p} and ${ways[k][i]}`)));
});

test('it comes closer near a goal, goes back in the build-up, and nobody sees it do so', () => {
  const c = eye(); let last = 1, fast = 0, lo = 2, hi = 0;
  FILMS[0].forEach((f, i) => { const z = c.follow(f, (i * 1000) / 60).w / CAM.w; if (f.phase === 'play') { lo = Math.min(lo, z); hi = Math.max(hi, z); if (i && FILMS[0][i - 1].phase === 'play') fast = Math.max(fast, Math.abs(z - last) * 60); } last = z; });
  assert.ok(lo < 0.9 && hi > 1.02 && lo >= ZOOM.near - 0.01 && hi <= ZOOM.wide + 0.01, `${lo} ${hi}`);
  assert.ok(fast < 0.3, `${fast.toFixed(2)} a second`);
  const calm = eye({ reduced: () => true });
  FILMS[0].forEach((f, i) => assert.ok(f.phase !== 'play' || Math.abs(calm.follow(f, (i * 1000) / 60).w - CAM.w) < 1e-6));
});

test('a story says where the picture stands; after it the camera is with the ball at once', () => {
  const c = eye(), f = FILMS[0][900];
  for (let i = 0; i < 30; i++) c.follow(f, i * 16);
  assert.deepEqual(c.follow({ ...f, cam: { x: 20, y: 51, zoom: 0.5 } }, 500), camFor(20, 51, 0.5));
  assert.deepEqual(inWorld(80, 50, WORLD.w + 9, 40).x + (WORLD.w + 9) / 2, WORLD.x + WORLD.w / 2);
  const a = mid(c.follow(f, 516)), b = mid(c.follow(f, 532));
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3 && Math.abs(a[0] - f.ball.x) < CAM.w * 0.3);
  assert.ok(FIELD.w > CAM.w);
});

test('it shakes for hard things only, by how hard they were, as much as is wanted, and never past the world', () => {
  const f = { ...FILMS[0][900], cam: { x: 0, y: 0, zoom: 0.5 } }, most = (o, evs) => { const c = eye(o), still = mid(eye().follow(f, 0)); let m = 0; for (const [e, t] of evs) c.cue(e, t); for (let t = 0; t < 600; t += 4) { const v = c.follow(f, t); assert.ok(v.x >= WORLD.x && v.y >= WORLD.y); const q = mid(v); m = Math.max(m, Math.hypot(q[0] - still[0], q[1] - still[1])); } return m; };
  const goal = { name: 'goal', power: 1 }, full = most({}, [[goal, 0]]), half = most({ fx: () => 0.5 }, [[goal, 0]]);
  assert.ok(full > 0.1 && full < SHAKE_M, `${full}`);
  assert.ok(half < full * 0.75 && half > 0); assert.equal(most({ fx: () => false }, [[goal, 0]]), 0); assert.equal(most({}, [[{ ...goal, again: 1 }, 0]]), 0);
  assert.equal(most({}, [[{ name: 'pass', power: 1 }, 0], [{ name: 'shot', power: 1 }, 0]]), 0);
  assert.ok(shakeOf({ name: 'post', power: 1 }) > shakeOf({ name: 'post', power: 0.3 }));
  // a small one does not end a great one
  assert.equal(most({}, [[goal, 0], [{ name: 'power', power: 0.4 }, 20]]), full);
  assert.ok(SHAKE_MS < 500);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
