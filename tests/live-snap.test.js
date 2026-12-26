// What the screen gets of a hand-played match (live-snap.js, live-loop.js): the frame, the small picture that travels, the
// moments in between, and when which of them is drawn. node tests/live-snap.test.js
import assert from 'node:assert/strict';
import { ACT_KINDS, EVENTS, FIELD, MATCH_TICKS, N, PHASES, PICTURE_MAX, TICK_HZ, aheadOf, createMatch as createWhole, frameOf, mixFrames, readSnap, snapOf, step } from '../game/live-sim.js';
import { short } from './tools/way-in.mjs';
import { CATCH_UP_S, Film, GUEST_BEHIND, GuestFilm, Ticker } from '../game/live-loop.js';

const createMatch = (o) => short(createWhole(o));

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const team = (ovr = 85, formation = '231') => ({ name: 'T', formation, players: Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, name: `선수${i}`, ovr })) });
const match = (o = {}) => createMatch({ home: team(), away: team(), seed: 4, ai: [true, true], ...o });
const run = (st, k) => { for (let i = 0; i < k; i++) step(st, []); return st; };
const wire = (st) => JSON.parse(JSON.stringify(snapOf(st)));
const near = (a, b, d, why) => assert.ok(Math.abs(a - b) <= d, `${why}: ${a} against ${b}`);
const turned = (a, b) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);

test('a picture read again is the frame it was made of: to the centimetre, a third of a degree, a hundredth', () => {
  for (const seed of [1, 2, 3]) {
    const st = match({ seed, plans: [67, 190] });
    for (let k = 0; k < 40; k++) {
      run(st, 97);
      const f = frameOf(st), g = readSnap(wire(st));
      assert.ok(g, 'readable');
      for (const key of ['tick', 'clock', 'phase', 'score', 'et', 'win', 'ctl', 'next', 'plan', 'mood', 'goals']) assert.deepEqual(g[key], f[key], key);
      near(g.ball.x, f.ball.x, 0.0051, 'ball x'); near(g.ball.y, f.ball.y, 0.0051, 'ball y'); near(g.ball.z, f.ball.z, 0.0051, 'ball z');
      assert.deepEqual([g.ball.owner, g.ball.to], [f.ball.owner, f.ball.to]);
      f.players.forEach((p, i) => {
        const q = g.players[i];
        near(q.x, p.x, 0.0051, 'x'); near(q.y, p.y, 0.0051, 'y'); near(turned(q.dir, p.dir), 0, 0.0026, 'where he looks');
        assert.equal(q.run, p.run);
        assert.equal(q.act ? q.act.kind : '', p.act ? p.act.kind : '');
        if (p.act) { for (const w of ['t', 'len', 'hit']) near(q.act[w], p.act[w], 1e-9, w); near(turned(q.act.dir, p.act.dir), 0, 0.0026, 'act dir'); assert.equal(q.act.v, p.act.v); }
      });
      // the events of the last quarter of a second travel, the newest five; those of the frame go further back
      const own = f.events.slice(-g.events.length || f.events.length);
      g.events.forEach((e, i) => { assert.deepEqual([e.n, e.tick, e.name, e.actor, e.other, e.extra], [own[i].n, own[i].tick, own[i].name, own[i].actor, own[i].other, own[i].extra]); near(e.x, own[i].x, 0.0051, 'event x'); near(e.power, own[i].power, 0.0051, 'power'); });
      for (const w of ['drb', 'sta']) for (const s of [0, 1]) near(g[w][s], f[w][s], 0.0051, w);
      near(g.danger, f.danger, 0.0051, 'danger');
    }
  }
});

test(`the longest picture there can be has at most ${PICTURE_MAX} letters`, () => {
  const st = match({ decide: true });
  run(st, 200);
  // everything at its longest: far places, every man in an act, five events at once, a dozen goals, a long 승부차기
  st.tick = 1e8 - 1; st.clock = MATCH_TICKS * 2 - 1; st.phase = 'pens'; st.et = 1; st.score = [25, 24]; st.win = -1;
  st.players.forEach((p, i) => { Object.assign(p, { x: FIELD.w + 2.5, y: FIELD.h, dx: -1, dy: -0.001, run: 1, sta: 1, drbCd: 0 }); p.act = { kind: ACT_KINDS[ACT_KINDS.length - 1], t: 140, len: 144, hit: 140, dir: 3, v: 35, job: null }; assert.ok(i < N * 2); });
  Object.assign(st.ball, { x: -2.55, y: 101.77, z: 12.34, owner: -1, to: 13 }); st.ball.spin.side = -1; st.ball.spin.back = -1;
  st.ctl = [6, 13]; st.next = [6, 13]; st.plan = [242, 242];
  st.ev = { n: 123456, list: Array.from({ length: 12 }, (_, i) => ({ n: 123445 + i, tick: st.tick, name: EVENTS[EVENTS.length - 1], actor: 13, other: 12, x: 150, y: 100, z: 9, power: 1, extra: 40000 })) };
  st.goals = Array.from({ length: 49 }, () => ({ side: 1, slot: 6, minute: 90 }));
  for (const pk of [null, { n: 19, side: 1, sc: [10, 10], stage: 1, t: 180, pick: [1, 1], kd: 2, gd: 2, done: true, goal: 1, log: [Array(10).fill(1), Array(10).fill(1)], toss: 1 }]) {
    st.pk = pk;
    const text = JSON.stringify(snapOf(st));
    console.log(`     (${pk ? 'in a 승부차기' : 'in play'}: ${text.length} letters, room for ${PICTURE_MAX - text.length})`);
    assert.ok(text.length <= PICTURE_MAX && text.length > 480, `${text.length} letters`);
    const f = readSnap(JSON.parse(text));
    assert.ok(f && f.events.length === (pk ? 3 : 5) && f.goals.length === 12 && (!pk || f.pk.log[0].length === 10) && f.players.every((p) => p.act));
  }
  // an ordinary one is a good deal shorter
  let top = 0, sum = 0, many = 0;
  const m = match({ seed: 9 });
  while (m.phase !== 'over') { run(m, 2); const l = JSON.stringify(snapOf(m)).length; top = Math.max(top, l); sum += l; many += 1; }
  assert.ok(sum / many < 340 && top < 560, `${(sum / many).toFixed(0)} letters on average, at most ${top}`);
});

test('a picture is read strictly: anything that snapOf() does not write is no picture; an unknown word alone is left out', () => {
  const st = match({ seed: 6 });
  run(st, 700);
  while (!st.players.some((p) => p.act) || !st.ev.list.some((e) => st.tick - e.tick < 10)) run(st, 1);
  const s = wire(st);
  assert.ok(readSnap(s));
  const no = (o, why) => assert.equal(readSnap({ ...s, ...o }), null, why);
  for (const x of [null, undefined, 7, 'x', [], {}]) assert.equal(readSnap(x), null);
  for (const key of ['n', 'c', 'ph', 'sc', 'p', 'h', 'b', 'ct', 'g', 'r', 'a', 'e', 'gl', 't']) {
    const { [key]: gone, ...rest } = s;
    assert.ok(gone !== undefined);
    assert.equal(readSnap(rest), null, `without ${key}`);
    for (const x of [null, 'ÿ', -1.5, NaN, [NaN], { length: 3 }, '<b>']) no({ [key]: x }, `${key} = ${JSON.stringify(x)}`);
  }
  no({ p: s.p.slice(1) }, 'a letter less'); no({ p: `${s.p}000000` }, 'a man more'); no({ p: `zzz${s.p.slice(3)}` }, 'far outside');
  no({ b: [...s.b.slice(0, 3), 14, -1, 0, 0] }, 'a player who is not there'); no({ ct: [7, 7, -1, -1] }, 'my man on the other side'); no({ t: [243, 121, 0, 0, 0] }, 'no such plan');
  no({ ph: [PHASES.length, 0, -1] }, 'no such phase'); no({ sc: [100, 0] }, 'a score nobody has'); no({ r: 2 ** 14 }, 'a fifteenth runner'); no({ e: [s.e[0], 'x'.repeat(18 * 6)] }, 'six events');
  // words of a page that is newer than this one
  const p0 = `0z${s.a.slice(2, 11)}`;
  const f = readSnap({ ...s, a: p0.padEnd(11, '0'), e: [s.e[0], `0zz${'0'.repeat(15)}${s.e[1].slice(-18)}`] });
  assert.ok(f, 'still a picture');
  assert.equal(f.players[0].act, null);
  assert.equal(f.events.length, 1);
  assert.equal(f.events[0].n, s.e[0], 'and the event that is known keeps its number');
});

test('between two frames, and a moment after one', () => {
  const st = match({ seed: 12 });
  run(st, 600);
  while (st.phase !== 'play' || st.ball.owner >= 0) run(st, 1);
  const a = readSnap(wire(st)); run(st, 2); const b = readSnap(wire(st));
  const m = mixFrames(a, b, 0.5);
  near(m.ball.x, (a.ball.x + b.ball.x) / 2, 1e-9, 'half way');
  near(m.tick, b.tick - 1, 1e-9, 'its tick');
  near(m.players[3].vx, (b.players[3].x - a.players[3].x) * (TICK_HZ / 2), 1e-9, 'its speed is that between the two');
  assert.equal(mixFrames(null, b, 0.5), b); assert.equal(mixFrames(a, a, 0.5), a);
  // a man who turned past the half circle goes the short way
  const p = JSON.parse(JSON.stringify(a)), q = JSON.parse(JSON.stringify(b));
  p.players[0].dir = 3.1; q.players[0].dir = -3.1;
  near(Math.abs(mixFrames(p, q, 0.5).players[0].dir), Math.PI, 0.001, 'the short way round');
  // everybody is put back for a kick-off: no way is drawn between the two places
  assert.equal(mixFrames({ ...a, phase: 'goal' }, { ...b, phase: 'ready' }, 0.5).ball.x, b.ball.x);
  // the host's screen: the newest step carried on, never past a goal line or a board
  const f = frameOf(st), g = aheadOf(f, 0.01);
  near(g.ball.x, f.ball.x + f.ball.vx * 0.01, 1e-9, 'a hundredth of a second further');
  assert.equal(aheadOf(f, 0), f);
  assert.equal(aheadOf({ ...f, ball: { ...f.ball, x: FIELD.w - 0.1, vx: 40 } }, 0.016).ball.x, FIELD.w);
  assert.equal(aheadOf({ ...f, phase: 'ready' }, 0.01).ball.x, f.ball.x, 'the ball waits for the whistle');
});

test('Ticker: sixty steps a second whatever the display does; a hitch is made up for, a stall is not', () => {
  for (const hz of [30, 59.94, 60, 75, 120, 144, 165]) {
    const t = new Ticker(); t.reset(1000);
    let steps = 0;
    for (let now = 1000; now <= 11000 + 1e-6; now += 1000 / hz) steps += t.due(now);
    assert.ok(Math.abs(steps - 600) <= 2, `${hz} pictures a second: ${steps} steps in ten seconds`);
  }
  const t = new Ticker(); t.reset(0);
  t.due(500);
  // nothing is lost by a hitch of a tenth of a second
  let steps = t.due(1000) ; steps = t.due(1100) + t.due(1116.7) + t.due(1133.4);
  assert.ok(Math.abs(steps - 8) <= 1, `${steps} steps for 133 ms`);
  // two seconds away: a quarter of a second is played at once at most, and then it goes on at its pace
  assert.ok(t.due(3133.4) <= CATCH_UP_S * TICK_HZ + 1);
  assert.equal(t.due(3133.4), 0);
  assert.ok(Math.abs(t.due(3233.4) - 6) <= 1);
  // a clock that goes back (it never should) stops nothing for long
  assert.equal(t.due(100), 0); assert.ok(t.due(200) >= 5);
});

test('Film: the host sees its newest step at once, the guest a moment that is always between two pictures; each event is told once', () => {
  const st = match({ seed: 21 });
  const host = new Film(), guest = new GuestFilm(1);
  assert.equal(host.frame(0), null); assert.equal(guest.frame(0), null); assert.deepEqual(host.news(null), []);
  let told = 0, toldG = [], last = 0, worst = 0, jump = 0, was = null;
  const line = [];   // pictures under way: [arrives at, picture]
  let seed = 5; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let k = 1; k < TICK_HZ * 40; k++) {
    const now = k * (1000 / TICK_HZ);
    step(st, []);
    host.push(frameOf(st), now);
    const f = host.frame(now + 9);
    worst = Math.max(worst, Math.abs(f.tick - (st.tick + 0.54)));
    for (const e of host.news(f)) { assert.ok(e.n === last + 1, `no event is missed (${last} -> ${e.n})`); last = e.n; told += 1; }
    if (st.tick % 2 === 0) line.push([now + 40 + rnd() * 30, wire(st)]);
    line.sort((a, b) => a[0] - b[0]);
    while (line.length && line[0][0] <= now) { const [at, s] = line.shift(); guest.push(readSnap(s), at); }
    const g = guest.frame(now);
    if (g) {
      for (const e of guest.news(g)) toldG.push(e.n);
      if (was && g.phase === 'play' && was.phase === 'play') jump = Math.max(jump, Math.abs(g.tick - was.tick - 1));
      was = g;
    }
  }
  assert.ok(worst <= 0.5, `the host draws within a step of now (${worst.toFixed(2)})`);
  assert.ok(told > 30);
  assert.ok(jump < 0.7, `the guest's moment goes on evenly although its pictures come in jumps (${jump.toFixed(2)} ticks off)`);
  assert.deepEqual(toldG, Array.from({ length: toldG.length }, (_, i) => toldG[0] + i), 'every event once and in order there too');
  assert.ok(toldG.length > told - 8, `${toldG.length} of ${told}`);
  near(guest.newest.tick - was.tick, 2, 4, 'as near to the newest one as this line allows');
  assert.ok(guest.behind > GUEST_BEHIND[0] && guest.behind <= GUEST_BEHIND[1], `${guest.behind.toFixed(0)} ms`);
  // after a stall the old news is not told in one go
  const late = new Film(); const f = frameOf(st);
  late.push({ ...f, events: f.events.map((e) => ({ ...e, tick: f.tick - TICK_HZ })) }, 0);
  assert.deepEqual(late.news(late.frame(0)), []);
  assert.equal(late.still(), late.newest);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
