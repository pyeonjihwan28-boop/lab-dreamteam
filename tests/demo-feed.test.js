// The scripted match for the view and the sound (tests/tools/demo-feed.mjs) says what MATCH_CONTRACT.md says a match says.
// node tests/demo-feed.test.js
import assert from 'node:assert/strict';
import { ACT_KINDS, EVENTS, FIELD, N, PASSES, PHASES, SHOTS, createMatch, frameOf, step } from '../game/live-sim.js';
import { demoFeed } from './tools/demo-feed.mjs';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const feed = demoFeed(), { frames, hz } = feed;
const news = []; { let k = 0; for (const f of frames) for (const e of f.events) if (e.n > k) { assert.equal(e.n, k + 1); k = e.n; news.push({ ...e, f }); } }

test('the same frames every time, in the shape of a match', () => {
  assert.equal(JSON.stringify(demoFeed().frames), JSON.stringify(frames));
  const st = createMatch({ seed: 5, ai: [true, true] });
  for (let i = 0; i < 400 || !st.players.some((p) => p.act); i++) step(st, []);
  const real = frameOf(st), shape = (o) => (Array.isArray(o) ? [] : o && typeof o === 'object' ? Object.keys(o).sort() : typeof o);
  for (const f of frames) {
    const { hand, ...rest } = f;
    assert.ok(hand === null || (hand.power >= 0 && hand.power <= 1 && typeof hand.shot === 'boolean'));
    assert.deepEqual(shape(rest), shape(real));
    assert.deepEqual(shape(f.ball), shape(real.ball)); assert.deepEqual(shape(f.ball.spin), ['back', 'side']);
    assert.equal(f.players.length, N * 2);
    for (const p of f.players) { assert.deepEqual(shape(p), shape(real.players[0])); if (p.act) assert.deepEqual(shape(p.act), shape(real.players.find((q) => q.act).act)); }
    for (const e of f.events) assert.deepEqual(shape(e), shape(real.events[0]));
    assert.ok(PHASES.includes(f.phase));
    const bads = JSON.stringify(f).match(/null/g) || [];
    assert.ok(bads.length <= 14 + 2, 'no NaN');
  }
  assert.ok(feed.teams.length === 2 && feed.teams[0].players.length === N);
});

test('it shows every act and every event, a high ball, spin, dives to both sides and heights, the ends', () => {
  const acts = new Set(), dives = [];
  let top = 0, side = 0, back = 0;
  for (const f of frames) {
    top = Math.max(top, f.ball.z); side = Math.max(side, Math.abs(f.ball.spin.side)); back = Math.max(back, f.ball.spin.back);
    f.players.forEach((p) => { if (!p.act) return; acts.add(p.act.kind); if (p.act.kind === 'dive' && Math.abs(p.act.t - p.act.hit) < 1e-6) dives.push([Math.sign(p.act.dir), p.act.v]); });
  }
  assert.deepEqual(ACT_KINDS.filter((k) => !acts.has(k)), []);
  assert.deepEqual(EVENTS.filter((k) => !news.some((e) => e.name === k)), []);
  assert.ok(top > 6 && side >= 0.9 && back >= 0.6, `${top.toFixed(1)} m high`);
  assert.ok(dives.some((d) => d[0] < 0 && d[1] < 8) && dives.some((d) => d[0] > 0 && d[1] >= 17), JSON.stringify(dives));
  assert.deepEqual(new Set(frames.map((f) => f.phase)), new Set(PHASES));
  assert.deepEqual([frames.at(-1).phase, frames.at(-1).score, frames.at(-1).win], ['over', [1, 1], 0]);
  assert.ok(frames.some((f) => f.mood[0] === 'hold' && f.mood[1] === 'push') && frames.some((f) => f.plan[0] !== 121) && frames.some((f) => f.sta[0] < 0.7) && frames.some((f) => f.drb[0] < 0.5));
});

test('boot, ball and event agree on the moment; nobody and nothing moves faster than it could', () => {
  for (const e of news) if ([...PASSES, ...SHOTS].includes(e.name)) {
    const a = e.f.players[e.actor].act;
    assert.ok(a && Math.abs(a.t - a.hit) < 1.5 / hz, `${e.name} at ${(e.tick / hz).toFixed(2)} s: ${JSON.stringify(a)}`);
    const next = frames[e.tick + 1];
    assert.ok(Math.hypot(next.ball.vx, next.ball.vy) > 5 && next.ball.owner !== e.actor, `${e.name} at ${(e.tick / hz).toFixed(2)} s: the ball goes`);
  }
  let man = 0, ball = 0;
  frames.forEach((f, i) => {
    for (const p of f.players) man = Math.max(man, Math.hypot(p.vx, p.vy));
    ball = Math.max(ball, Math.hypot(f.ball.vx, f.ball.vy));
    if (i) { const l = frames[i - 1]; assert.ok(Math.hypot(f.ball.x - l.ball.x, f.ball.y - l.ball.y) < 1.2 || f.ball.vx === 0, `the ball jumps at ${(i / hz).toFixed(2)} s`); }
    assert.ok(f.ball.x > -4 && f.ball.x < FIELD.w + 4 && f.ball.y > 0 && f.ball.y < FIELD.h);
  });
  assert.ok(man < 16 && ball < 50, `men ${man.toFixed(1)} m/s, the ball ${ball.toFixed(1)} m/s`);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
