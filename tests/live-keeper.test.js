// The goalkeeper (live-keeper.js, 2026-12-23): where he stands, when he sees a kick, that he saves by being there, what his hands do
// with the ball, and how he deals with crosses, loose balls, a man through on goal, and a ball he holds.
// node tests/live-keeper.test.js
import assert from 'node:assert/strict';
import { FIELD, N, PASSES, SHOTS, TICK_HZ, createMatch, step } from '../game/live-sim.js';
import { DT, T } from '../game/live-base.js';
import { seesAfter } from '../game/live-keeper.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const MY = FIELD.h / 2, W = FIELD.w, BOX = FIELD.boxX, hyp = Math.hypot, mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const team = (ovr, gk = ovr) => ({ name: 'T', formation: '321', players: Array.from({ length: N }, (_, i) => ({ id: `c${i}`, name: `선수${i}`, ovr: i === 6 ? gk : ovr })) });
const G = 13, ENDS = ['goal', 'catch', 'parry', 'post', 'bar', 'miss'];
const said = (st, name) => st.ev.list.filter((e) => e.name === name);

/** The keeper of the right goal and man 0, d metres in front of it under `deg`, with the ball; nobody else but `men`. He has had time to take his place. */
function duel(d, deg = 0, { seed = 1, gk = 85, wait = 1.2, men = {}, ovr = 85 } = {}) {
  const st = createMatch({ home: team(ovr), away: team(85, gk), seed }), a = (deg * Math.PI) / 180;
  Object.assign(st, { phase: 'play', ko: 0, ai: [false, false], seen: [null, null], swT: [1e8, 1e8], ctl: [0, 7] });
  st.players.forEach((p, i) => { if (i !== 0 && i !== G) Object.assign(p, { x: 1 + (i % N) * 1.3, y: i < N ? 1 : 2.3, vx: 0, vy: 0, stun: 1e8 }, men[i] ? { stun: 0, ...men[i] } : null); });
  Object.assign(st.players[0], { x: W - d * Math.cos(a), y: MY + d * Math.sin(a), vx: 0, vy: 0, dx: 1, dy: 0 });
  Object.assign(st.ball, { x: st.players[0].x + 0.9, y: st.players[0].y, z: 0, owner: 0, to: -1, last: 0, kick: 0, dead: 0, deadBy: -1 });
  for (let t = 0; t < T(wait); t++) step(st, [{ mx: 0, my: 0 }, {}]);
  return st;
}
/** He shoots: corner = -1 | 1 | 0, 'far' the corner further from the keeper. How it ends, with the keeper's act and place in every tick. */
function shot(st, corner, p, each = () => false) {
  const k = st.players[G], side = corner === 'far' ? (k.y > MY ? -1 : 1) : corner, inp = { mx: side ? 0.71 : 1, my: side * 0.71, b: 1, p }, n0 = st.ev.n;
  let end = null, at = 0;
  for (let t = 0; t < T(3) && !end; t++) {
    step(st, [inp, {}]);
    for (const e of st.ev.list) if (e.n > n0 && e.tick === st.tick) { if (SHOTS.includes(e.name) && !at) at = st.tick; else if (at && ENDS.includes(e.name)) end = end || e; }
    if (at && each(st, st.tick - at)) break;
  }
  return { end: end ? end.name : 'none', e: end, s: end ? (end.tick - at) * DT : 0 };
}
const share = (count, f) => { let g = 0; for (let s = 0; s < count; s++) if (f(s) === 'goal') g += 1; return (100 * g) / count; };

test('where he stands: on the line that halves the angle between the ball and his posts, further out the nearer the ball', () => {
  let was = 99;
  for (const d of [14, 20, 28, 38, 50]) {
    const outs = [];
    for (const deg of [-55, -25, 0, 25, 55]) {
      const st = duel(d, deg), k = st.players[G], b = st.ball, u = [[W - b.x, FIELD.gy0 - b.y], [W - b.x, FIELD.gy1 - b.y]].map(([x, y]) => [x / hyp(x, y), y / hyp(x, y)]), ux = u[0][0] + u[1][0], uy = u[0][1] + u[1][1], l = hyp(ux, uy);
      const off = Math.abs((k.x - b.x) * (uy / l) - (k.y - b.y) * (ux / l));
      assert.ok(off < 1.3, `${d} m, ${deg}: ${off.toFixed(2)} m beside it`);
      assert.ok(k.x < W - 0.5 && hyp(k.x - b.x, k.y - b.y) > 1.8);
      outs.push(W - k.x);
    }
    if (d > 14) assert.ok(outs[2] < was + 0.05, `${d} m: ${outs[2].toFixed(1)} m off his line, ${was.toFixed(1)} before`);
    was = outs[2];
  }
  assert.ok(was > 2 && was < 4, 'against a ball far away some steps, no more');
});

test('a man alone in front of him: he comes out, sets himself, and does not run past the ball', () => {
  const st = duel(48);
  let out = 0, min = 99;
  for (let t = 0; t < T(6) && st.ball.owner === 0 && st.phase === 'play'; t++) { step(st, [{ mx: 1, my: 0 }, {}]); const left = W - st.ball.x; if (left < 18 && !out) out = W - st.players[G].x; min = Math.min(min, hyp(st.players[G].x - st.ball.x, st.players[G].y - st.ball.y)); }
  assert.ok(out > 4 && out < 10, `${out.toFixed(1)} m off his line`);
  // who runs at him without a shot or a trick loses it to him in the end: he throws himself at his feet
  assert.equal(st.ball.owner, G);
  assert.equal(said(st, 'steal').pop().actor, G);
});

test('his eyes: before he has seen the kick he does nothing for it, then he goes; a better one a little sooner', () => {
  assert.ok(seesAfter({ ovr: 60 }) > seesAfter({ ovr: 100 }) + 0.03 && seesAfter({ ovr: 60 }) < 0.25 && seesAfter({ ovr: 124 }) > 0.07);
  const at = [];
  for (let s = 0; s < 24; s++) {
    const st = duel(30, (s % 3) * 15 - 15, { seed: 40 + s }), k = st.players[G];
    let vy0 = null, ty = 0, seen = 0, dove = 0;
    shot(st, 'far', 100, (q, t) => { if (vy0 === null) { vy0 = k.vy; ty = Math.sign(q.ball.vy * ((W - q.ball.x) / q.ball.vx) + q.ball.y - k.y); } if (!seen && ty * (k.vy - vy0) > 1) seen = t * DT; if (!dove && k.act && k.act.kind === 'dive') dove = t * DT; return false; });
    assert.ok(!seen || seen > 0.09, `after ${seen.toFixed(3)} s already`);
    if (seen) at.push(seen);
  }
  assert.ok(at.length >= 20 && mean(at) > 0.15 && mean(at) < 0.3, `${mean(at).toFixed(3)} s`);
});

test('no dice: near is harder than far at every distance, a corner harder than none, and a better keeper lets in clearly less', () => {
  const at = (bx, corner, gk = 85, c = 40) => share(c, (s) => shot(duel(bx * BOX, ((s % 5) - 2) * 20, { seed: 900 + s * 7, gk }), corner, s % 2 ? 60 : 100).end);
  const all = [0.5, 0.75, 1, 1.25, 1.5, 2].map((bx) => (at(bx, 0) + at(bx, 'far')) / 2);
  for (let i = 1; i < all.length; i++) assert.ok(all[i] <= all[i - 1] + 2, all.map((g) => g.toFixed(0)).join(' '));
  assert.ok(all[0] > 60 && all[2] > 18 && all[2] < 50 && all[4] < 20, all.map((g) => g.toFixed(0)).join(' '));
  assert.ok(at(1, 'far', 85, 120) > at(1, 0, 85, 120) + 3);
  const poor = at(1, 'far', 60, 120), good = at(1, 'far', 100, 120);
  assert.ok(good < poor * 0.65, `a 100 lets in ${good.toFixed(0)} %, a 60 ${poor.toFixed(0)}`);
});

test('a save is where his hands are: the dive goes there with the speed of a body, and its contact is the tick of the save', () => {
  let dives = 0;
  for (let s = 0; s < 80; s++) {
    const st = duel(22 + (s % 4) * 4, ((s % 5) - 2) * 18, { seed: 300 + s }), k = st.players[G];
    let px = -1, py = 0, dive = 0, longest = 0;
    const r = shot(st, s % 3 ? 'far' : 0, 40 + (s % 7) * 10, () => { const v = px < 0 ? 0 : hyp(k.x - px, k.y - py) / DT; px = k.x; py = k.y; assert.ok(v < 14.5, `${v.toFixed(1)} m/s`); if (k.act && k.act.kind === 'dive') { dive += 1; assert.ok(k.act.dir !== undefined); } longest = Math.max(longest, dive); return false; });
    if (r.end !== 'catch' && r.end !== 'parry') continue;
    const far = hyp(r.e.x - k.x, r.e.y - k.y);
    assert.ok(far < 3.4, `${r.end} ${far.toFixed(2)} m from his middle`);
    assert.ok(['dive', 'catch', 'parry', 'punch', 'cheer', 'sad'].includes(k.act && k.act.kind), k.act && k.act.kind);
    if (k.act.kind === 'dive') { dives += 1; assert.ok(Math.abs(k.act.t - k.act.hit) <= 1, `the hands at ${k.act.hit}, the act at ${k.act.t}`); assert.ok(Math.abs(k.act.v / 10 - r.e.z) < 0.35, `at ${k.act.v / 10} and ${r.e.z} m`); }
    assert.ok(longest * DT < 0.6, `${(longest * DT).toFixed(2)} s in the air`);
  }
  assert.ok(dives > 12, `${dives} dives`);
});

test('his hands: what comes softly or at his body he holds, a hard one at full stretch goes wide, never back in front of the goal', () => {
  let held = 0, wide = 0, soft = 0;
  for (let s = 0; s < 120; s++) {
    const st = duel(26 + (s % 3) * 5, ((s % 5) - 2) * 15, { seed: 1200 + s }), r = shot(st, s % 2 ? 'far' : 0, s % 2 ? 100 : 20);
    if (r.end === 'catch') { held += 1; assert.equal(st.ball.owner, G); assert.ok(st.ball.held > 0); if (!(s % 2)) soft += 1; }
    if (r.end === 'parry') {
      wide += 1;
      const b = st.ball;
      // where it is a second later: not in the middle in front of the goal
      const y0 = b.y; for (let t = 0; t < T(0.7) && b.owner < 0 && st.phase === 'play'; t++) step(st, [{}, {}]);
      if (st.phase === 'play' && b.owner < 0) assert.ok(Math.abs(b.y - MY) > 3 || Math.abs(b.y - y0) > 3 || W - b.x > 14, `lies at ${(W - b.x).toFixed(1)}, ${(b.y - MY).toFixed(1)}`);
    }
  }
  assert.ok(held > 25 && wide > 15 && soft > 40, `${held} held (${soft} soft ones), ${wide} pushed away`);
});

test('a ball he holds: in his hands, nobody takes it, he moves on, and within four seconds he has given it on, by hand or foot', () => {
  const names = new Set();
  for (let s = 0; s < 6; s++) {
    const st = duel(40, 0, { seed: 60 + s, men: { 7: { x: W - 30, y: MY - 14 }, 8: { x: W - 34, y: MY + 12 }, 9: { x: W - 50, y: MY + 9 } } });
    st.ai = [false, true];
    let t = 0;
    shot(st, 0, 0);
    while (st.ball.owner !== G && t++ < T(4)) step(st, [{}, {}]);
    assert.equal(st.ball.owner, G);
    let z = 0, hold = 0;
    const n0 = st.ev.n;
    for (; st.ball.owner === G && hold < T(6); hold++) { step(st, [{ mx: 1, my: 0 }, {}]); z = Math.max(z, st.ball.owner === G ? st.ball.z : 0); }
    assert.ok(hold <= T(4.4), `${(hold * DT).toFixed(1)} s`);
    if (z > 0.5) assert.ok(z < 2.1);
    const e = st.ev.list.find((q) => q.n > n0 && PASSES.includes(q.name));
    assert.ok(e && e.actor === G, 'he has played it himself'); names.add(e.name);
  }
  assert.ok([...names].every((x) => ['throw', 'punt', 'pass', 'long', 'lob', 'through'].includes(x)), [...names].join(' '));
});

test('a cross and a loose ball in his box: he comes for what he gets to first, and stays when an opponent is there before him', () => {
  const cross = (foe) => { let his = 0; for (let s = 0; s < 10; s++) { const st = duel(60, 0, { seed: s, men: foe }), b = st.ball; Object.assign(b, { owner: -1, x: W - 9, y: MY - 34, z: 0.2, vx: 0.6, vy: 19 + s * 0.2, vz: 8.4, last: 0, kick: 0, to: -1, born: st.tick, no: 0, noT: 30 }); for (let t = 0; t < T(3) && b.owner < 0 && st.phase === 'play' && !said(st, 'parry').length && !said(st, 'header').length; t++) step(st, [{}, {}]); if (b.owner === G || said(st, 'parry').some((e) => e.actor === G)) his += 1; } return his; };
  assert.ok(cross({}) >= 9, `${cross({})} of 10 are his`);
  const loose = (foe) => { const st = duel(60), b = st.ball; if (foe) Object.assign(st.players[1], foe); Object.assign(b, { owner: -1, x: W - 16, y: MY + 4, vx: 3, vy: 0, last: 0, kick: 0, to: -1, born: st.tick - 60, no: 0, noT: 30 }); let far = 0; for (let t = 0; t < T(1.6) && b.owner < 0; t++) { step(st, [{}, {}]); far = Math.max(far, W - st.players[G].x); } return { by: b.owner, far }; };
  assert.equal(loose(null).by, G, 'a ball that rolls into his box is his');
  assert.notEqual(loose({ x: W - 18, y: MY + 4, vx: 0, vy: 0, stun: 0 }).by, G);
});

test('a high ball in a crowd he punches, and the ball goes far away', () => {
  let fists = 0;
  for (let s = 0; s < 14; s++) {
    const st = duel(60, 0, { seed: s }), b = st.ball, k = st.players[G];
    // two opponents stand on his feet when it comes down
    const crowd = () => { for (const [i, dy] of [[1, 1.3], [2, -1.3]]) Object.assign(st.players[i], { x: k.x - 0.5, y: k.y + dy, stun: 0, vx: 0, vy: 0 }); };
    Object.assign(b, { owner: -1, x: k.x - 9, y: k.y - 1, z: 2.4, vx: 13, vy: 1.4, vz: 2.6, last: 0, kick: 0, to: -1, born: st.tick - 60, no: 0, noT: 30 });
    for (let t = 0; t < T(1.2) && b.owner < 0 && !(k.act && k.act.kind === 'punch') && st.phase === 'play'; t++) { crowd(); step(st, [{}, {}]); }
    if (k.act && k.act.kind === 'punch') { fists += 1; assert.equal(k.act.t, k.act.hit); assert.ok(b.vx < -7 && b.vz > 3, 'up and away'); }
  }
  assert.ok(fists >= 5, `${fists} of 14`);
});

test('a high ball that comes to him he jumps for: his feet leave the ground before it is there, and the catch is the top of the jump; a low one he takes standing, a mate\'s ball not with his hands', () => {
  // (2026-12-26, the owner: "골키퍼도 점프해서 ... 공 잡기")
  const lob = (z, vz, by = 0) => {
    const st = duel(60, 0, { seed: 3 }), b = st.ball, k = st.players[G];
    Object.assign(b, { owner: -1, x: k.x - 8, y: k.y - 0.3, z, vx: 12, vy: 0.45, vz, last: by, kick: by, to: -1, born: st.tick - 60, no: 0, noT: 30 });
    let rose = 0, hit = -1;
    for (let t = 0; t < T(1.2) && b.owner < 0 && st.phase === 'play'; t++) { step(st, [{}, {}]); const a = k.act; if (a && a.kind === 'catch' && b.owner < 0 && a.t < a.hit) rose += 1; }
    const a = k.act;
    if (b.owner === G && a && a.kind === 'catch') hit = a.hit - a.t;
    return { by: b.owner, rose, hit, v: a ? a.v : 0, held: b.held > 0 };
  };
  const high = lob(2.6, 3.2);
  assert.equal(high.by, G, 'he has it'); assert.ok(high.held, 'in his hands');
  assert.ok(high.rose >= T(0.1), `he was in the air for ${high.rose} ticks before it came`);
  assert.equal(high.hit, 0, 'the contact is the tick of the catch'); assert.ok(high.v > 19, `as high as ${high.v / 10} m: the view lets him jump`);
  const low = lob(0.9, 1.2);
  assert.equal(low.by, G); assert.equal(low.rose, 0, 'no jump for a ball at his chest');
  const mate = lob(2.6, 3.2, G - 1);
  assert.equal(mate.rose, 0, 'not for what his own side kicked'); assert.equal(mate.held, false);
});

test('after a dive he is on the ground, gets up and is back in his place; a rebound he can still go for', () => {
  let checked = 0;
  for (let s = 0; s < 30 && checked < 8; s++) {
    const st = duel(28, 15, { seed: 500 + s }), k = st.players[G], r = shot(st, 'far', 100);
    if (r.end !== 'parry' || !k.act || k.act.kind !== 'dive') continue;
    checked += 1;
    let up = false; Object.assign(st.ball, { x: 60, y: MY, vx: 0, vy: 0, vz: 0, z: 0 });
    let t = 0; for (; t < T(3); t++) { step(st, [{}, {}]); if (k.act && k.act.kind === 'getup') up = true; if (up && !k.act) break; }
    assert.ok(up && t * DT < 1.2, `on his feet after ${(t * DT).toFixed(2)} s`);
    for (t = 0; t < T(2); t++) step(st, [{}, {}]);
    assert.ok(Math.abs(k.y - MY) < 1.5 && W - k.x < 9);
  }
  assert.ok(checked >= 5, `${checked} parried at full stretch`);
});

test('a ball chipped over him: he turns and runs back, and does not dive after what is past him and out of his reach', () => {
  let goals = 0, back = 0;
  for (let s = 0; s < 20; s++) {
    const st = duel(24, 0, { seed: 700 + s, wait: 0.05 }), k = st.players[G], b = st.ball;
    Object.assign(k, { x: W - 12, y: MY, vx: 0, vy: 0, act: null });
    let was = k.act;
    const r = shot(st, 0, 5, () => {
      if (k.act && k.act !== was && k.act.kind === 'dive') assert.ok(b.x < k.x + 1 || hyp(b.x - k.x, b.y - k.y) < 4, `dives at a ball ${(b.x - k.x).toFixed(1)} m behind him`);
      was = k.act; if (b.x > k.x + 2 && k.vx > 2) back += 1; return false;
    });
    if (r.end === 'goal') goals += 1;
  }
  assert.ok(goals >= 12, `${goals} of 20 over a keeper 12 m off his line`); assert.ok(back > 100, `ran back in ${back} ticks`);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exit(1);
