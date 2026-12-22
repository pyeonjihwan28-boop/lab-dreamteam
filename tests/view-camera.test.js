// What part of the pitch the picture shows (view/camera.js). node tests/view-camera.test.js
import assert from 'node:assert/strict';
import { FIELD, createMatch, frameOf, step } from '../game/live-sim.js';
import { CAM, Camera, camFor } from '../game/view/camera.js';
import { WORLD } from '../game/view/ground.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const eye = () => new Camera({ reduced: () => false, fx: () => true });
const play = (seed, seconds) => { const st = createMatch({ seed, ai: [true, true] }), l = []; for (let i = 0; i < seconds * 60; i++) { step(st, []); l.push(frameOf(st)); } return l; };

test('it never leaves the world, keeps the ball in the picture and never jumps while the ball does not', () => {
  const c = eye();
  let last = null, was = null, far = 0;
  play(3, 60).forEach((f, i) => {
    const cam = c.follow(f, (i * 1000) / 60), b = f.ball;
    assert.ok(cam.x >= WORLD.x - 1e-6 && cam.y >= WORLD.y - 1e-6 && cam.x + cam.w <= WORLD.x + WORLD.w + 1e-6 && cam.y + cam.h <= WORLD.y + WORLD.h + 1e-6, `${i}`);
    assert.ok(b.x > cam.x && b.x < cam.x + cam.w && b.y > cam.y - 0.5 && b.y < cam.y + cam.h + 0.5, `the ball is out of the picture at ${i}`);
    if (last && Math.hypot(b.x - was.x, b.y - was.y) < 5) far = Math.max(far, Math.hypot(cam.x + cam.w / 2 - last.x, cam.y + cam.h / 2 - last.y));
    last = { x: cam.x + cam.w / 2, y: cam.y + cam.h / 2 }; was = b;
  });
  assert.ok(far < 1.5, `${far.toFixed(2)} m in one frame`);
});

test('a story says where the picture stands; after it the camera is with the ball at once', () => {
  const c = eye(), f = play(4, 8).at(-1);
  for (let i = 0; i < 30; i++) c.follow(f, i * 16);
  assert.deepEqual(c.follow({ ...f, cam: { x: 20, y: 51, zoom: 0.5 } }, 500), camFor(20, 51, 0.5));
  const back = c.follow(f, 516), want = camFor(f.ball.x, f.ball.y, back.w / CAM.w);
  assert.ok(Math.abs(back.x - want.x) < 0.01 && Math.abs(back.y - want.y) < 0.01);
  assert.ok(FIELD.w > CAM.w);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
