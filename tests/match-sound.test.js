// What a match sounds like (snd/match-sound.js): what it is told, and that nothing it is told can hurt it.
// node tests/match-sound.test.js
import assert from 'node:assert/strict';
import { EVENTS, createMatch, frameOf, step } from '../game/live-sim.js';
import { createMatchSound, sceneOf } from '../game/snd/match-sound.js';
import { demoFeed } from './tools/demo-feed.mjs';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }

test('sceneOf: what the sound is told of a frame', () => {
  const st = createMatch({ seed: 5, ai: [false, true] });
  st.phaseT = 96;   // (a short way in: STOPS.start is not this test's business)
  for (let i = 0; i < 160; i++) step(st, [{ mx: 1, my: 0, s: 1 }]);
  const f = frameOf(st), s = sceneOf(f, { me: 0, left: 148, venue: 'dirt' }), my = f.players[f.ctl[0]];
  assert.deepEqual(s, { phase: 'play', danger: f.danger, possession: f.ball.owner < 0 ? -1 : f.ball.owner < 7 ? 0 : 1, score: [0, 0], time: f.clock, left: 148, pace: Math.hypot(my.vx, my.vy), run: true, venue: 'dirt', man: f.ctl[0], has: f.ball.owner === f.ctl[0], men: f.players, ball: [f.ball.x, f.ball.y], win: -1 });
  assert.deepEqual([sceneOf(f, { me: -1, left: 0, venue: 'dirt' }).pace, sceneOf(f, { me: -1, left: 0, venue: 'dirt' }).run], [0, false], 'a scene has no man of mine');
});

test('a goal of mine and one against me are told apart, from both sides; a word nobody knows plays nothing', () => {
  const heard = (me, ev) => { const l = []; createMatchSound({ sfx: (k) => l.push(k), me }).event(ev); return l.join(' '); };
  const goal = { name: 'goal', actor: 2, other: -1, extra: 0, power: 1 };
  assert.notEqual(heard(0, goal), heard(1, goal));
  assert.equal(heard(1, { ...goal, name: 'own', actor: 2, extra: 1 }), heard(1, { ...goal, actor: 9, extra: 1 }));
  assert.equal(heard(0, { name: 'nobody knows', actor: -1, other: -1, extra: 0, power: 0 }), '');
});

test('the whole scripted match goes through it, with every word there is', () => {
  const heard = [], feed = demoFeed(), seen = new Set();
  const sound = createMatchSound({ sfx: (k) => heard.push(k), me: 0 });
  let told = 0;
  for (const f of feed.frames) {
    for (const ev of f.events) if (ev.n > told) { told = ev.n; seen.add(ev.name); sound.event(ev); }
    sound.scene(sceneOf(f, { me: 0, left: Math.max(0, 150 - f.clock), venue: 'night' }));
  }
  assert.deepEqual(EVENTS.filter((k) => !seen.has(k)), []);
  sound.stop();
  assert.ok(heard.length > 40, `${heard.length} sounds`);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
