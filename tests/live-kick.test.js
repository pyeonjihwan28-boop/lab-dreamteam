// What a kick does (live-kick.js, 2026-12-23): a pass is as strong as its way is long and finds the man who is marked, every pass
// has a flight of its own, a shot has the power it was held for and the way the stick says, and from inside 30 m it is on target.
// node tests/live-kick.test.js
import assert from 'node:assert/strict';
import { FIELD, N, PASSES, SHOTS, TICK_HZ, createMatch, step } from '../game/live-sim.js';
import { DT, T } from '../game/live-base.js';
import { BALL_R, crossing, scores } from '../game/live-ball.js';
import { AIM_RANGE, PIERCE_R, aimOf } from '../game/live-kick.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const MY = FIELD.h / 2, hyp = Math.hypot, mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const team = (ovr = 85) => ({ name: 'T', formation: '321', players: Array.from({ length: N }, (_, i) => ({ id: `c${i}`, name: `선수${i}`, ovr })) });
const GK = 13;

/** Man 0 has the ball at (x, y); men = who else takes part { index: { x, y, ... } }; everybody else sits in the corner behind him. */
function lab(x, y, men = {}, { seed = 5, ps = [], ovr = 85, z = 0, look = 0 } = {}) {
  const st = createMatch({ home: team(ovr), away: team(85), seed });
  Object.assign(st, { phase: 'play', ko: 0, ai: [false, false], seen: [null, null], swT: [1e8, 1e8], ctl: [0, GK] });
  st.players.forEach((p, i) => Object.assign(p, { x: 1 + (i % N) * 1.3, y: i < N ? 1 : 2.3, vx: 0, vy: 0, act: null, stun: 1e8 }, men[i] ? { stun: 0, ...men[i] } : null));
  Object.assign(st.players[0], { x, y, dx: Math.cos(look), dy: Math.sin(look), stun: 0, ps });
  Object.assign(st.ball, { x: x + 0.95 * Math.cos(look), y: y + 0.95 * Math.sin(look), z, vx: 0, vy: 0, vz: 0, owner: 0, to: -1, last: 0, kick: 0, dead: 0, deadBy: -1 });
  return st;
}
/** Presses `keys` and goes on until each(st, kick) is true or the time is over; the kick = the first one: { name, to, x, y, z, vx, vy, vz, v, tick, act }. */
function kick(st, keys, { seconds = 3, after = {}, each = () => false } = {}) {
  let k = null;
  if (!st.seen[0]) step(st, [{ ...keys, a: 0, b: 0, l: 0, g: 0 }, {}]);   // (presses are counted: from nothing to one)
  const n0 = st.ev.n;
  for (let t = 0; t < T(seconds); t++) {
    step(st, [k ? (typeof after === 'function' ? after(st) : after) : keys, {}]);
    const e = st.ev.list.find((q) => q.n > n0 && q.tick === st.tick && (PASSES.includes(q.name) || SHOTS.includes(q.name)));
    if (e && !k) { const b = st.ball, a = st.players[0].act; k = { name: e.name, to: e.other, last: b.last, power: e.power, x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, side: b.spin.side, back: b.spin.back, v: hyp(b.vx, b.vy, b.vz), tick: st.tick, act: a && { ...a } }; }
    if (k && each(st, k)) break;
  }
  return k;
}
const goalAt = (k) => crossing({ x: k.x, y: k.y, z: k.z, vx: k.vx, vy: k.vy, vz: k.vz, side: k.side, back: k.back }, FIELD.w);

test('a pass to his feet: the longer the way the harder the kick, and it is there at a speed he can play, along the grass', () => {
  let was = 0;
  for (const d of [6, 10, 15, 20, 26, 32]) {
    // (across the pitch: nobody runs onto it)
    const st = lab(60, 20, { 1: { x: 60, y: 20 + d } }, { look: Math.PI / 2 }), b = st.ball;
    let top = 0, fast = 0, at = 0;
    const k = kick(st, { mx: 0, my: 1, a: 1 }, { each: () => { top = Math.max(top, b.z); if (b.owner < 0) fast = hyp(b.vx, b.vy); else at = st.tick; return b.owner >= 0; } });
    assert.equal(k.name, 'pass'); assert.equal(k.to, 1); assert.equal(b.owner, 1, `${d} m: it is his`);
    assert.ok(fast > 6.5 && fast < 25, `${d} m: there at ${fast.toFixed(1)} m/s`);
    assert.ok(k.v > was * 1.03, `${d} m: leaves at ${k.v.toFixed(1)}, a shorter one at ${was.toFixed(1)}`);
    assert.equal(top, 0);
    assert.ok((at - k.tick) * DT < 0.45 + d * 0.05, `${d} m in ${((at - k.tick) * DT).toFixed(2)} s`);
    was = k.v;
  }
});

test('a man on the run gets it in front of him, whichever way he runs: he need not stop or turn back for it', () => {
  for (const [vx, vy] of [[0, 8], [0, -8], [7, 0], [-6, 4]]) {
    const st = lab(60, MY, { 1: { x: 78, y: MY + 3, vx, vy, dx: vx / 8, dy: vy / 8 } });
    const m = st.players[1], x0 = m.x, y0 = m.y;
    // (he goes on by himself: a man whom nobody steers would run to his place)
    let got = null;
    for (let t = 0; t < T(0.1); t++) { m.vx = vx; m.vy = vy; step(st, [{ mx: 1, my: 0.1, a: 0 }, {}]); }
    kick(st, { mx: 1, my: 0.1, a: 1 }, { each: () => { if (st.ball.owner === 1) got = { x: m.x - x0, y: m.y - y0 }; return !!got; } });
    assert.ok(got, `${vx}, ${vy}: he has it`);
    assert.ok(got.x * vx + got.y * vy > 0, `${vx}, ${vy}: further on the way he ran (${got.x.toFixed(1)}, ${got.y.toFixed(1)})`);
  }
});

test('every pass has its own flight: short on the grass, long through the air, a lob over somebody, a through ball into the space', () => {
  const fly = (d, keys, men = {}, o = {}) => { const st = lab(50, MY, { 1: { x: 50 + d, y: MY }, ...men }, o); let top = 0, by = -1, spot = null; const k = kick(st, keys, { seconds: 5, each: () => { top = Math.max(top, st.ball.z); spot = spot || st.ball.spot; by = st.ball.owner; return by >= 0; } }); return { ...k, top, by, spot: k && spot, at: st.players[1].x - 50 - d }; };
  const R = { mx: 1, my: 0 }, back = { mx: -1, my: 0 };
  const long = fly(46, { ...R, a: 1 });
  assert.equal(long.name, 'long'); assert.ok(long.top > 3 && long.top < 14 && long.by === 1, `${long.top.toFixed(1)} m high`);
  assert.equal(long.act.kind, 'pass');
  // an opponent in the way of the short one: the lob passes over his head
  const wall = { 8: { x: 58, y: MY, dx: -1, dy: 0 } };
  const flat = fly(18, { ...R, a: 1 }, wall), lob = fly(18, { ...R, l: 1 }, wall);
  assert.notEqual(flat.by, 1, 'he cuts out the one along the grass');
  assert.equal(lob.name, 'lob'); assert.equal(lob.act.kind, 'long'); assert.equal(lob.by, 1); assert.ok(lob.top > 2.2 && lob.back > 0.2, 'over him and with back spin');
  // into the space in front of him, and he runs onto it
  const thru = fly(16, { ...R, g: 1 });
  assert.equal(thru.name, 'through'); assert.ok(thru.spot && thru.spot.x > 50 + 16 + 3); assert.equal(thru.by, 1); assert.ok(thru.at > 2, `met ${thru.at.toFixed(1)} m further on`);
  // nobody that way: into the space all the same, and nobody is promised
  const none = fly(16, { ...back, a: 1 });
  assert.equal(none.to, -1); assert.ok(none.vx < 0);
});

test('a cross: from the wing into the box through the air, at the height of a head, and the head answers for it', () => {
  let heads = 0, tried = 0;
  for (let seed = 1; seed <= 12; seed++) for (const my of [1, -1]) {
    const y = MY - my * 38, st = lab(FIELD.w - 14, y, { 1: { x: FIELD.w - 11, y: MY - my * 3 } }, { seed, look: (my * Math.PI) / 2 });
    tried += 1;
    const said = [];
    // the stick at him; the shot key goes down when the ball is nearly there
    kick(st, { mx: 0, my, l: 1 }, { after: (s) => ({ mx: 1, my: 0, l: 1, b: hyp(s.ball.x - s.players[1].x, s.ball.y - s.players[1].y) < 7 ? 1 : 0, p: 60 }), seconds: 3, each: (s) => { for (const e of s.ev.list) if (e.tick === s.tick && e.name === 'header') said.push({ ...e, act: s.players[e.actor].act && s.players[e.actor].act.kind, v: s.players[e.actor].act && s.players[e.actor].act.v }); return said.length > 0; } });
    if (said.length) { heads += 1; assert.equal(said[0].act, 'header'); assert.ok(said[0].z > 1.1 && said[0].z < 2.6, `at ${said[0].z} m`); assert.ok(Math.abs(said[0].v / 10 - said[0].z) < 0.25, 'the act knows how high'); }
  }
  assert.ok(heads >= tried * 0.7, `${heads} of ${tried} met with the head`);
});

test('the man the stick means is the nearest to its way, a free one before a covered one; the keeper only when he is meant', () => {
  const st = lab(60, MY, { 1: { x: 75, y: MY - 2 }, 2: { x: 74, y: MY + 6 }, 3: { x: 50, y: MY }, 6: { x: 5, y: MY + 1 } });
  assert.equal(aimOf(st, 0, 1, 0), 1); assert.equal(aimOf(st, 0, 0.92, 0.39), 2); assert.equal(aimOf(st, 0, -1, 0), 3);
  Object.assign(st.players[9], { x: 67, y: MY - 1, stun: 0 });
  Object.assign(st.players[2], { x: 74, y: MY + 3 });
  assert.equal(aimOf(st, 0, 1, 0), 2, 'the way to the other one is closed');
  st.players[3].x = 1; st.players[3].y = 1;
  assert.equal(aimOf(st, 0, -1, 0), 6);
});

test('a shot is as hard as it was held: eight clear steps, a full gauge twice as fast as a tap and more, and higher', () => {
  const vs = [], zs = [];
  for (const p of [0, 14, 28, 43, 57, 71, 86, 100]) { const ks = [1, 2, 3, 4, 5, 6].map((seed) => kick(lab(130, MY, {}, { seed }), { mx: 1, my: 0, b: 1, p })); vs.push(mean(ks.map((k) => k.v))); zs.push(mean(ks.map((k) => goalAt(k).z))); }
  for (let i = 1; i < vs.length; i++) assert.ok(vs[i] > vs[i - 1] * 1.03, vs.map((v) => v.toFixed(1)).join(' '));
  assert.ok(vs[7] / vs[0] > 1.95 && vs[7] / vs[0] < 2.6, `${(vs[7] / vs[0]).toFixed(2)} times`);
  assert.ok(vs[7] < 62 && vs[7] > 44 && vs[0] > 20);
  assert.ok(zs[0] < 0.05 && zs[4] < zs[7] - 0.4 && zs[7] < 2.1, `low ${zs[0].toFixed(2)}, half ${zs[4].toFixed(2)}, full ${zs[7].toFixed(2)} m`);
  // ten points of rating are 1.2 m/s
  const at = (ovr) => mean([1, 2, 3, 4].map((seed) => kick(lab(130, MY, {}, { seed, ovr }), { mx: 1, my: 0, b: 1, p: 70 }).v));
  assert.ok(at(100) - at(70) > 2.5 && at(100) - at(70) < 8, `${(at(100) - at(70)).toFixed(2)} m/s`);
});

test('from inside 30 m a shot is on target, whatever: every place, corner, strength, bend, pressure, pace, height of the ball and style', () => {
  let shots = 0, far = 0, wide = 0;
  const styles = [[], ['finesse'], ['power'], ['chip'], ['deadball']];
  for (let k = 0; k < 900; k++) {
    const a = ((k * 37) % 150) - 75, d = 5 + ((k * 7) % 25) * 0.96, x = FIELD.w - 0.6 - d * Math.cos((a * Math.PI) / 180), y = MY + d * Math.sin((a * Math.PI) / 180);
    if (hyp(FIELD.w - x - 0.95, MY - y) > AIM_RANGE - 1) continue;
    const near = k % 3 === 0 ? { 8: { x: x + 1.3, y: y + (k % 2 ? 0.8 : -0.8) } } : {}, sticks = [[1, 0], [0.71, 0.71], [0.71, -0.71], [0, 1], [0, -1], [-1, 0], [0, 0]], [mx, my] = sticks[k % 7];
    const st = lab(x, y, { ...near, [GK]: { x: FIELD.w - 4, y: MY + ((k % 9) - 4) } }, { seed: 100 + k, ps: styles[k % 5], ovr: 60 + (k % 5) * 14, z: 0, look: ((k * 53) % 360) * (Math.PI / 180) });
    const v = (k % 4) * 3; st.players[0].vx = v * Math.cos(k); st.players[0].vy = v * Math.sin(k);
    let bent = null;
    // the thumb pulls right across all the while
    const s = kick(st, { mx, my, b: 1, p: (k * 13) % 101 }, { after: { mx: 0, my: k % 2 ? 1 : -1 }, seconds: 0.6, each: (q, g) => { if (q.ball.owner < 0 && (q.tick - g.tick) * DT < 0.32 && q.ball.last === 0 && q.phase === 'play' && q.ball.x < FIELD.w - 1) bent = { ...q.ball, side: q.ball.spin.side, back: q.ball.spin.back }; return false; } });
    if (!s || !SHOTS.includes(s.name) || s.last !== 0) continue;   // (a keeper right in front of him has it at once)
    shots += 1;
    assert.ok(scores({ ...s }, FIELD.w), `shot ${k} from ${d.toFixed(1)} m under ${a} degrees (${s.name}) is off target`);
    // and still is when the stick has bent it
    if (bent && !scores({ x: bent.x, y: bent.y, z: bent.z, vx: bent.vx, vy: bent.vy, vz: bent.vz, side: bent.side, back: bent.back }, FIELD.w)) wide += 1;
  }
  assert.ok(shots > 700, `${shots} shots`);
  assert.equal(wide, 0, `${wide} bent off the goal by the thumb`);
  // from further away one may miss
  for (let s = 0; s < 200; s++) { const k = kick(lab(FIELD.w - 48, MY, {}, { seed: s }), { mx: 0.71, my: 0.71, b: 1, p: 100 }); if (!scores({ ...k }, FIELD.w)) far += 1; }
  assert.ok(far > 6, `${far} of 200 miss from 48 m`);
});

test('a poor moment makes it weaker and less well placed: an opponent at his side, his back to the goal, at a run', () => {
  const shots = (men, o, run = 0) => Array.from({ length: 60 }, (_, s) => { const st = lab(133, MY, men, { seed: 10 + s, ...o }); st.players[0].vx = run; const k = kick(st, { mx: 0.71, my: 0.71, b: 1, p: 70 }), g = goalAt(k); return { v: k.v, off: g.y - MY }; });
  const good = shots({}, {}), pressed = shots({ 8: { x: 134.2, y: MY - 1 } }, {}), turned = shots({}, { look: Math.PI });
  for (const [r, name, weak] of [[pressed, 'pressed', 0.9], [turned, 'turned', 0.93]]) {
    assert.ok(mean(r.map((q) => q.v)) < mean(good.map((q) => q.v)) * weak, `${name}: weaker`);
    assert.ok(mean(r.map((q) => q.off)) < mean(good.map((q) => q.off)) - 0.7, `${name}: further from the corner (${mean(r.map((q) => q.off)).toFixed(1)} against ${mean(good.map((q) => q.off)).toFixed(1)} m)`);
  }
});

test('the bend: the stick held right across the way to the goal bends a shot, for everybody; a diagonal only aims; 감아차기 does it by itself', () => {
  const at = (mx, my, ps = [], after = {}) => mean([1, 2, 3, 4].map((seed) => { const st = lab(130, MY, {}, { seed, ps }); let y = 0, k0 = null; kick(st, { mx, my, b: 1, p: 70 }, { seconds: 1.2, after, each: (q, k) => { k0 = k; y = q.ball.y; return q.ball.x > FIELD.w - 2 || q.phase !== 'play'; } });
    // how far from the straight line on which it left
    return y - (k0.y + (FIELD.w - 2 - k0.x) * (k0.vy / k0.vx)); }));
  assert.ok(Math.abs(at(0.71, 0.71)) < 0.15, 'a diagonal aims at the corner, no more');
  const down = at(0, 1), up = at(0, -1);
  assert.ok(down > 1.5 && up < -1.5, `${down.toFixed(1)} and ${up.toFixed(1)} m on 25`);
  assert.ok(Math.abs(at(0.71, 0.71, ['finesse'])) > 1.5, 'a 감아차기 player round the keeper with a plain diagonal');
  assert.ok(at(1, 0, [], { mx: 0, my: 1 }) > 0.7, 'and the thumb still bends one that has left');
  const k = kick(lab(130, MY), { mx: 0, my: 1, b: 1, p: 70 });
  assert.equal(k.name, 'finesse'); assert.equal(k.act.kind, 'finesse');
});

test('the chip: a soft tap goes over a keeper who has come out, 칩 슛 at any strength; past one on his line it stays a shot', () => {
  const over = (out, p, ps = []) => { let chips = 0, high = 0; for (let s = 0; s < 20; s++) { const st = lab(133, MY + 2, { [GK]: { x: 133 + out, y: MY + 1.5, dx: -1 } }, { seed: s, ps }); const k = kick(st, { mx: 1, my: 0, b: 1, p }); if (k.name === 'chip') { chips += 1; assert.ok(k.back > 0.3 && k.vz > 4, 'lifted, with back spin'); high += 1; } } return chips; };
  assert.ok(over(11, 5) >= 14); assert.equal(over(11, 70), 0); assert.ok(over(11, 70, ['chip']) >= 14); assert.equal(over(22, 5), 0);
});

test('out of the air: a shot at a bouncing ball is a volley, at one as high as his head a header, and both say how high', () => {
  const hit = (z, vz) => { const st = lab(130, MY, {}, {}), b = st.ball; Object.assign(b, { owner: -1, x: 125.6, y: MY, z, vx: 11, vy: 0, vz, to: 0, last: 1, kick: 1, no: 1, noT: 30, born: st.tick }); let act = null; const k = kick(st, { mx: 0, my: 0, b: 1, p: 60 }, { each: () => true }); return { ...k, act: k && k.act }; };
  let volley = 0, header = 0;
  for (const [z, vz] of [[1.2, 1], [0.9, 1.5], [1, 1.2]]) { const k = hit(z, vz); if (k.name === 'volley') { volley += 1; assert.equal(k.act.kind, 'volley'); assert.ok(k.act.v >= 4 && k.act.v <= 13, `v ${k.act.v}`); } }
  for (const [z, vz] of [[1.8, 2.6], [2, 2.2], [1.7, 3]]) { const k = hit(z, vz); if (k.name === 'header') { header += 1; assert.equal(k.act.kind, 'header'); assert.ok(k.act.v >= 12 && k.act.v <= 26, `v ${k.act.v}`); assert.ok(k.v < 27, 'no head hits as hard as a boot'); } }
  assert.ok(volley >= 2 && header >= 2, `${volley} volleys, ${header} headers of 3 each`);
});

test("the owner's rule: a shot goes through who stands closer than 2.6 m to the shooter, and is stopped by a body further off", () => {
  const through = (far) => { let past = 0; for (let s = 0; s < 20; s++) { const st = lab(125, MY, { 8: { x: 125.95 + far, y: MY + (4.4 * far) / 31, dx: -1 } }, { seed: s }); let max = 0; kick(st, { mx: 1, my: 0, b: 1, p: 80 }, { seconds: 1.2, each: (q) => { max = Math.max(max, q.ball.x); return false; } }); if (max > 125.95 + far + 5) past += 1; } return past; };
  assert.equal(through(PIERCE_R - 0.95 - 0.4), 20);
  assert.ok(through(5) <= 12, 'in its way it hits him, unless it goes to the side of him');
});

test('a kick is said once, in the tick the ball leaves, with its strength; the ball is never moved for it', () => {
  for (const [keys, x] of [[{ mx: 1, my: 0, a: 1 }, 60], [{ mx: 1, my: 0, b: 1, p: 90 }, 135], [{ mx: 1, my: 0, l: 1 }, 60], [{ mx: 1, my: 0, g: 1 }, 60]]) {
    const st = lab(x, MY, { 1: { x: x + 15, y: MY + 4 } }), b = st.ball;
    let px = -1, py = 0, said = 0, most = 0;
    const k = kick(st, keys, { seconds: 0.6, each: () => { const e = st.ev.list.filter((q) => q.tick === st.tick && (PASSES.includes(q.name) || SHOTS.includes(q.name))); said += e.length; if (px >= 0) most = Math.max(most, hyp(b.x - px, b.y - py)); px = b.x; py = b.y; return false; } });
    assert.equal(said, 1); assert.ok(Math.abs(k.power - k.v / 45) < 0.02);
    assert.equal(k.act.t, k.act.hit, 'the boot is there in that tick');
    assert.ok(most <= k.v * DT + 0.05, `at most ${most.toFixed(2)} m in a tick`);
  }
  assert.ok(BALL_R > 0.1 && BALL_R < 0.12);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exit(1);
