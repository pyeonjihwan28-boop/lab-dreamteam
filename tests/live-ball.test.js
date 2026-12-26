// The ball of the hand-played match as a body (live-ball.js, 2026-12-23): it falls, rolls, bends and bounces like a football, comes
// off the round frame and the boards, is held by the net, is passed through by nothing, and is never put anywhere.
// node tests/live-ball.test.js
import assert from 'node:assert/strict';
import { FIELD, N, TICK_HZ, createMatch, readSnap, snapOf, step } from '../game/live-sim.js';
import { DT } from '../game/live-base.js';
import { BALL_R, BOARD_H, BOARD_IN, FRAME_R, crossing, landing, moveBallFree, rollFor, scores, wayOf } from '../game/live-ball.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const team = (ovr = 85, formation = '231') => ({ name: 'T', formation, players: Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, name: `선수${i}`, ovr })) });
const T = (s) => Math.round(s * TICK_HZ), MY = FIELD.h / 2, hyp = Math.hypot;
const speed = (b) => hyp(b.vx, b.vy, b.vz);
const said = (st, name) => st.ev.list.filter((e) => !name || e.name === name);

/** A match in which nobody stands in the way (`men`: { index: { x, y, ... } } those who play), and a ball that somebody has just kicked. */
function lab(ball = {}, men = {}, { seed = 3, ovr = 85 } = {}) {
  const st = createMatch({ home: team(ovr), away: team(ovr), seed });
  Object.assign(st, { phase: 'play', ko: 0, ai: [false, false], seen: [null, null] });
  st.players.forEach((p, i) => Object.assign(p, { x: 8 + (i % N) * 2, y: i < N ? 101 : 1, vx: 0, vy: 0, act: null, stun: 1e8 }, men[i] ? { stun: 0, ...men[i] } : null));
  const { side = 0, back = 0, ...rest } = ball;
  Object.assign(st.ball, { x: 60, y: MY, z: 0, vx: 0, vy: 0, vz: 0, owner: -1, to: -1, last: 0, kick: 0, born: st.tick, eye: 0, shot: -1, shotT: 0, thru: 0, thruT: 0, no: -1, noT: 0, safe: 0, held: 0, spot: null, rcv: null }, rest);
  st.ball.spin.side = side; st.ball.spin.back = back;
  st.swT = [1e8, 1e8];
  return st;
}
/** Goes on for so many seconds; each(ball, tick) after every tick, true ends it. */
function go(st, seconds, each = () => false, inputs = [{}, {}]) {
  for (let t = 1; t <= T(seconds); t++) { step(st, inputs); if (each(st.ball, t)) return t; }
  return T(seconds);
}

test('the air and the grass: it falls as things fall, a fast one is slowed much more than a slow one, and a rolling ball runs out by itself', () => {
  // from ten metres it is down after 1.45 s (1.43 without air)
  const st = lab({ z: 10 }), t = go(st, 3, (b) => b.z <= 0.05) * DT;
  assert.ok(t > 1.4 && t < 1.52, `${t.toFixed(2)} s`);
  // the air takes with the square of the speed: twice as fast, four times as much
  const loses = (v) => { const s = lab({ z: 5, vx: v, x: 30 }), was = speed(s.ball); go(s, DT * 1.01); return (was - s.ball.vx) * TICK_HZ; };
  assert.ok(Math.abs(loses(36) / loses(18) - 4) < 0.15, `${loses(36).toFixed(1)} m/s² at 36, ${loses(18).toFixed(1)} at 18`);
  assert.ok(loses(18) > 3 * loses(6), 'and next to nothing at 6');
  // along the grass: 5 m/s runs out within some metres, and lies still then
  const roll = lab({ vx: 5, x: 40 });
  go(roll, 9);
  assert.ok(roll.ball.x > 44 && roll.ball.x < 50, `rolled ${(roll.ball.x - 40).toFixed(1)} m`);
  assert.equal(speed(roll.ball), 0);
  // rollFor() is the same way backwards: what it says is where the ball gets, as fast as was asked
  for (const [far, end] of [[8, 8], [20, 9], [30, 6]]) {
    const { v, t: s } = rollFor(far, end), r = lab({ vx: v, x: 40 }), k = go(r, 6, (b) => b.x >= 40 + far) * DT;
    assert.ok(Math.abs(r.ball.vx - end) < 0.35 && Math.abs(k - s) < 0.08, `${far} m: ${r.ball.vx.toFixed(2)} m/s after ${k.toFixed(2)} s, asked for ${end} after ${s.toFixed(2)}`);
  }
});

test('the bounce: a third of the height from two metres, less every time, two thirds and more of the way on, then it rolls', () => {
  const st = lab({ z: 2 }), tops = [];
  let was = 2, up = false;
  go(st, 6, (b) => { if (b.z > was) up = true; else if (up && b.z < was) { tops.push(was); up = false; } was = b.z; });
  assert.ok(tops[0] > 0.6 && tops[0] < 0.85, `up to ${tops[0].toFixed(2)} m`);
  for (let k = 1; k < tops.length; k++) assert.ok(tops[k] < tops[k - 1] * 0.7, tops.map((z) => z.toFixed(2)).join(' '));
  assert.equal(st.ball.z, 0);
  // a hard one keeps less of its height than a soft one, and it goes on across the grass
  const hop = (z) => { const s = lab({ z, vx: 14, x: 40 }); let before = 0, after = 0, top = 0; go(s, 3, (b) => { if (!after && b.vz > 0) after = b.vx; else if (!after) before = b.vx; if (after) top = Math.max(top, b.z); return after > 0 && b.vz < 0 && b.z < 0.2; }); return { k: after / before, up: top / z }; };
  const soft = hop(1), hard = hop(7);
  assert.ok(hard.up < soft.up, 'the higher it falls from, the smaller its share');
  assert.ok(soft.k > 0.65 && soft.k < 0.9, `${(100 * soft.k).toFixed(0)} % of its speed`);
});

test('the spin: side spin bends it to one side, more and more; back spin carries it and holds it back when it comes down', () => {
  const side = (s, vx) => { const o = { x: vx > 0 ? 100 : 60, y: MY, z: 0.3, vx, vy: 0, vz: 4, side: s }; return crossing(o, o.x + Math.sign(vx) * 25).y - MY; };
  assert.ok(side(1, 26) > 2 && side(1, 26) < 5, `${side(1, 26).toFixed(2)} m on 25 m`);
  assert.ok(Math.abs(side(1, 26) + side(-1, 26)) < 1e-6 && Math.abs(side(1, 26) + side(1, -26)) < 1e-6, 'the other spin and the other way: the other side');
  assert.equal(side(0, 26), 0);
  const o = { x: 100, y: MY, z: 0.3, vx: 26, vy: 0, vz: 4, side: 1 }, half = crossing(o, 112.5).y - MY, all = crossing(o, 125).y - MY;
  assert.ok(half / all > 0.15 && half / all < 0.35, `a quarter of it half way (${(100 * half / all).toFixed(0)} %)`);
  // back spin
  const lob = (back) => ({ x: 40, y: MY, z: 0, vx: 16, vy: 0, vz: 11, back });
  const far = (back) => landing(lob(back), 0).d;
  assert.ok(far(1) > far(0) * 1.1, `carries ${far(1).toFixed(1)} m against ${far(0).toFixed(1)}`);
  const after = (back) => { const st = lab(lob(back)); let v = 0, down = false; go(st, 5, (b) => { if (down && b.vz >= 0) v = b.vx; down = b.vz < 0; return v > 0; }); return v; };
  assert.ok(after(1) < after(0) * 0.75, `${after(1).toFixed(1)} m/s after the bounce against ${after(0).toFixed(1)}`);
});

test('a goal is what passes between the posts and under the bar; the frame is round and sends it where it was hit', () => {
  // kicked so that it is at (y, z) when it passes the line
  const rise = (o, z) => { let vz = 2; for (let k = 0; k < 12; k++) { const r = crossing({ ...o, vz }, FIELD.w); vz += (z - r.z) / r.t; } return vz; };
  const end = (y, z, v = 28, from = 20) => { const o = { x: FIELD.w - from, y, z: 0.3, vx: v, vy: 0 }, st = lab({ ...o, vz: rise(o, z), shot: 0, shotT: T(3) }); const was = st.score[0]; go(st, 1.6, () => st.phase !== 'play' || said(st).some((e) => ['post', 'bar', 'miss', 'board'].includes(e.name))); return { goal: st.score[0] - was, said: said(st).map((e) => e.name), b: st.ball }; };
  assert.equal(end(MY, 0.5).goal, 1);
  assert.equal(end(FIELD.gy0 + 0.25, 0.5).goal, 1, 'just inside the post');
  assert.ok(end(FIELD.gy0 - 0.1, 0.5).said.includes('post'));
  assert.ok(end(FIELD.gy1 + 0.6, 0.5).said.includes('post'));
  assert.ok(end(FIELD.gy1 + 1.4, 0.5).said.includes('miss'), 'past it, into the boards');
  assert.ok(end(MY, FIELD.bar + 0.2).said.includes('bar'));
  assert.ok(end(MY, FIELD.bar + 1.4).said.includes('miss'), 'over it');
  // where it is hit is where it goes: from right across to back the way it came
  const ways = [];
  for (let k = -4; k <= 4; k++) {
    const st = lab({ x: FIELD.w - 12, y: FIELD.gy0 - FRAME_R + k * 0.1, vx: 25 });
    go(st, 1, () => said(st, 'post').length > 0);
    assert.equal(said(st, 'post').length, 1, `${k * 10} cm beside its middle`);
    ways.push(Math.atan2(st.ball.vy, -st.ball.vx));
  }
  for (let k = 1; k < ways.length; k++) assert.ok(ways[k] > ways[k - 1] + 0.15, ways.map((a) => a.toFixed(2)).join(' '));
  assert.ok(Math.abs(ways[4]) < 0.05, 'full on: straight back');
  // the bar from below goes down, from above it goes up
  const bar = (z) => { const st = lab({ x: FIELD.w - 6, y: MY, z, vx: 25, vz: 1.1 }); go(st, 1, () => said(st, 'bar').length > 0); assert.equal(said(st, 'bar').length, 1); return st.ball.vz; };
  assert.ok(bar(FIELD.bar - 0.15) < -3 && bar(FIELD.bar + 0.55) > 3);
});

test('nothing is passed through: the hardest ball against the posts, the bar, the boards and a body, from everywhere', () => {
  let hits = 0;
  const clear = (b) => { for (const y of [FIELD.gy0 - FRAME_R, FIELD.gy1 + FRAME_R]) if (hyp(b.x - FIELD.w, b.y - y) < FRAME_R + BALL_R - 0.02 && b.z < FIELD.bar) return false; return true; };
  for (let k = 0; k < 260; k++) {
    // at the frame and beside it, from all sides of the box
    const x = FIELD.w - 6 - (k % 7) * 4, y = MY + Math.sin(k * 1.7) * 24, ty = (k % 2 ? FIELD.gy1 + FRAME_R : FIELD.gy0 - FRAME_R) + ((k % 27) - 13) * 0.12, z = (k % 11) * 0.28, a = Math.atan2(ty - y, FIELD.w - x);
    const st = lab({ x, y, z, vx: Math.cos(a) * 45, vy: Math.sin(a) * 45, vz: 0.6 });
    go(st, 0.9, (b) => {
      if (st.phase !== 'play') return true;
      assert.ok(b.x <= FIELD.w && b.x >= 0 && b.y >= 0 && b.y <= FIELD.h, `out at ${b.x.toFixed(2)}, ${b.y.toFixed(2)} (${k})`);
      assert.ok(clear(b), `inside a post at ${b.x.toFixed(2)}, ${b.y.toFixed(2)} (${k})`);
      return false;
    });
    hits += said(st).filter((e) => ['post', 'bar'].includes(e.name)).length ? 1 : 0;
  }
  assert.ok(hits > 60, `${hits} times off the frame`);
  // a man eight metres away with his back to it: whatever comes at his body comes off it
  for (let off = -0.45; off <= 0.46; off += 0.09) {
    const st = lab({ x: 60, y: MY + off, z: 0.4, vx: 45, kick: 0, last: 0 }, { 8: { x: 68, y: MY, dx: 1, dy: 0 } });
    let past = false;
    go(st, 0.35, (b) => { past = b.x > 68.7 && Math.abs(b.y - MY - off) < 0.02 && b.vx > 40; return past; });
    assert.ok(!past, `${off.toFixed(2)} m beside his middle`);
    assert.equal(said(st, 'touch')[0].actor, 8);
  }
});

test('the boards give it back, the slack net above them lets it drop: nothing leaves the pitch', () => {
  const low = lab({ x: 60, y: 20, vy: -20 });
  go(low, 2, () => said(low, 'board').length > 0);
  assert.ok(low.ball.vy > 8 && low.ball.vy < 12 && Math.abs(low.ball.y - BOARD_IN) < 0.3, `back at ${low.ball.vy.toFixed(1)} m/s`);
  const high = lab({ x: 60, y: 15, z: 2.5, vy: -22, vz: 3 });
  go(high, 2, () => said(high, 'board').length > 0);
  assert.ok(high.ball.z > BOARD_H && high.ball.vy < 3, 'the net above them holds it');
  go(high, 2);
  assert.ok(high.ball.z < 0.4 && high.ball.y < 6 && high.ball.y >= BOARD_IN - 0.01, 'and it falls down there');
});

test('the goal net takes the ball: it gives way, swings back and lets it drop, and nothing gets out of it', () => {
  for (const [v, vy, z] of [[34, 0, 1], [28, 14, 0.3], [20, -6, 1.9], [12, 0, 0], [38, 9, 1.6]]) {
    const st = lab({ x: FIELD.w + 0.05, y: MY + 3, z, vx: v, vy });
    let deep = 0, up = 0, last = null, out = false;
    for (let t = 1; t <= T(2.2); t++) {
      const b = st.ball, x = b.x, y = b.y;
      moveBallFree(st);
      deep = Math.max(deep, b.x - FIELD.w); up = Math.max(up, b.z); out = out || b.x < FIELD.w;
      assert.ok(hyp(b.x - x, b.y - y) <= v * DT * 1.3 + 0.1, 'it flies there, it is not put there');
      if (t === T(1)) last = speed(b);
    }
    assert.ok(deep > 1 && deep <= FIELD.net + 0.1, `${deep.toFixed(2)} m deep`);
    assert.ok(!out && up <= FIELD.bar + 0.3 && Math.abs(st.ball.y - MY) < 9.6, `${v} m/s: stays in it`);
    assert.ok(last < 5 && st.ball.z < 0.05, 'and lies in it soon');
    assert.ok(st.ball.x - FIELD.w <= FIELD.net - 0.4, 'the cords have swung back');
  }
});

test('who receives it is not handed it: it runs to his foot, round his legs when he turns, and is at no moment inside anybody', () => {
  for (const [vx, y, turn] of [[9, MY, 1], [14, MY + 0.8, -1], [6, MY - 1.4, -1], [11, MY, -1]]) {
    const st = lab({ x: 50, y, vx, to: 0, kick: 1, last: 1 }, { 0: { x: 62, y: MY, dx: -1, dy: 0 } }), me = st.players[0];
    st.ctl[0] = 0;
    const hold = [{}, {}];                                    // (he lets it come, and turns when he has it)
    let most = 0, near = 9, foot = -1, was = { x: st.ball.x, y: st.ball.y }, at = 0;
    go(st, 2.6, (b, t) => {
      most = Math.max(most, hyp(b.x - was.x, b.y - was.y)); was = { x: b.x, y: b.y };
      near = Math.min(near, hyp(b.x - me.x, b.y - me.y));
      if (b.owner === 0 && !at) { at = t; hold[0] = { mx: turn, my: 0 }; }
      if (at && foot < 0 && Math.abs(hyp(b.x - me.x, b.y - me.y) - 0.95) < 0.15) foot = t - at;
      return false;
    }, hold);
    assert.ok(at > 0 && st.ball.owner === 0, 'he has it');
    assert.ok(most < Math.max(vx, 9 + 7.8) * DT * 1.12, `at most ${most.toFixed(2)} m in a tick`);
    assert.ok(near > 0.3, `never nearer to his middle than ${near.toFixed(2)} m`);
    assert.ok(foot >= 0 && foot <= T(0.45), `at his foot after ${(foot * DT).toFixed(2)} s`);
  }
});

test('whom it is not meant for needs a moment to see it: a ball from close by hits him, one from further off he can step to', () => {
  const at = (far, off, v) => { const st = lab({ x: 60, y: MY + off, vx: v, to: 1, kick: 0, last: 0, no: 0, noT: 30 }, { 9: { x: 60 + far, y: MY, dx: -1, dy: 0 } }); st.ai = [false, true]; st.ctl[1] = 9; go(st, 1.2, (b) => b.owner === 9 || said(st, 'touch').length > 0 || b.x > 62 + far); return { own: st.ball.owner, extra: said(st, 'touch').map((e) => e.extra)[0] }; };
  assert.equal(at(2.2, 0.2, 18).extra, 2, 'off his shin');
  assert.equal(at(2.2, 0.8, 18).own, -1, 'past him, a step away');
  assert.equal(at(9, 0.8, 14).own, 9, 'from nine metres he gets a foot to it and has it');
});

test('its way is known beforehand, whoever asks and however often: a match goes on the same from a copy and without a question', () => {
  const st = createMatch({ home: team(80), away: team(84), seed: 11, ai: [true, true] });
  for (let i = 0; i < T(9); i++) step(st, [null, null]);
  const a = JSON.parse(JSON.stringify(st)), b = JSON.parse(JSON.stringify(st));
  for (let i = 0; i < T(12); i++) {
    step(a, [null, null]);
    if (i % 7 === 0) { const w = wayOf(b); w.at(T(2)); w.at(3); }
    step(b, [null, null]);
    if (i % 60 === 0) assert.equal(JSON.stringify(a), JSON.stringify(b), `after ${i} ticks`);
  }
  // and it goes where that said
  const c = lab({ x: 60, y: MY, vx: 18, vy: -9, vz: 8, side: 0.7, back: 0.4 }), w = wayOf(c), j = w.at(T(1.5)), x = w.x[j], y = w.y[j], z = w.z[j];
  go(c, 1.5);
  assert.ok(hyp(c.ball.x - x, c.ball.y - y, c.ball.z - z) < 1e-9);
  assert.ok(!scores({ x: 60, y: MY, z: 0, vx: 5, vy: 0, vz: 0 }, FIELD.w) && scores({ x: 140, y: MY, z: 0, vx: 25, vy: 0, vz: 1 }, FIELD.w));
});

test('a ball that a post holds back does not stay the man\'s who has run on without it: it is loose, still where it was, and the next one plays it', () => {
  for (const side of [0, 1]) for (const low of [0, 1]) {
    // on the run along the goal line he has just passed the post; the ball is still on its other side, between post and line
    const line = side ? 0 : FIELD.w, out = side ? 1 : -1, to = low ? -1 : 1, post = low ? FIELD.gy1 + FRAME_R : FIELD.gy0 - FRAME_R, i = side * N, foe = (1 - side) * N, name = `side ${side}, ${low ? 'lower' : 'upper'} post`;
    const st = lab({ x: line + out * 0.3, y: post - to * 0.36, owner: i, last: i, kick: i }, { [i]: { x: line + out * 0.7, y: post + to * 0.3, vy: to * 7, dx: 0, dy: to } }), b = st.ball, hand = [{}, {}];
    st.ctl[side] = i; hand[side] = { mx: 0, my: to };
    let far = 0, hop = 0, x = b.x, y = b.y, free = -1;
    go(st, 2, (q, t) => {
      hop = Math.max(hop, hyp(q.x - x, q.y - y)); x = q.x; y = q.y;
      if (q.owner === i) far = Math.max(far, hyp(q.x - st.players[i].x, q.y - st.players[i].y)); else if (free < 0) free = t;
      return false;
    }, hand);
    assert.ok(free > 0 && b.owner === -1, `${name}: nobody's`);
    assert.ok(far < 2.6, `${name}: his while he was ${far.toFixed(1)} m away`);
    assert.ok(hop < 0.2, `${name}: it is put nowhere (${hop.toFixed(2)} m in a tick)`);
    assert.ok(hyp(b.x - line, b.y - post) < 0.6 && speed(b) === 0 && st.phase === 'play', `${name}: it lies at the post`);
    // the other browser is told so in the picture it has always read
    assert.equal(readSnap(snapOf(st)).ball.owner, -1);
    // an opponent who comes for it has it
    Object.assign(st.players[foe], { x: line + out * 6, y: post - to * 3, stun: 0 }); st.ctl[1 - side] = foe;
    hand[side] = {}; hand[1 - side] = { mx: -out * 0.9, my: to * 0.4 };
    go(st, 2, (q) => q.owner === foe, hand);
    assert.equal(b.owner, foe, `${name}: the next one plays it`);
  }
});

test('a kick does not wait for ever for a ball that a post keeps from his foot: he stands two metres away with his leg drawn back, and after half a second it is anybody\'s', () => {
  for (const side of [0, 1]) for (const low of [0, 1]) {
    const line = side ? 0 : FIELD.w, out = side ? 1 : -1, to = low ? -1 : 1, post = low ? FIELD.gy1 + FRAME_R : FIELD.gy0 - FRAME_R, i = side * N, name = `side ${side}, ${low ? 'lower' : 'upper'} post`;
    const st = lab({ x: line + out * 0.01, y: post - to * (FRAME_R + BALL_R + 0.002), owner: i, last: i, kick: i }, { [i]: { x: line + out * 0.6, y: post + to * 1.5, dx: 0, dy: to } }), b = st.ball, hand = [{}, {}];
    st.ctl[side] = i;
    go(st, 0.1, undefined, hand);
    hand[side] = { b: 1, p: 70 };
    const t = go(st, 3, (q) => q.owner < 0, hand);
    assert.ok(b.owner === -1 && t * DT < 1.2, `${name}: loose after ${(t * DT).toFixed(1)} s`);
    assert.ok(hyp(b.x - line, b.y - post) < 0.6 && st.phase === 'play', `${name}: it lies at the post`);
    go(st, 0.1, undefined, hand);
    assert.ok(b.owner === -1 && !(st.players[i].act && st.players[i].act.job), `${name}: his kick has come to nothing`);
  }
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exit(1);
