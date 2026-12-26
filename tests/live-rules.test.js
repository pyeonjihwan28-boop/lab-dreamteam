// The rules of the hand-played match that came with MATCH_CONTRACT.md (2026-12-23): the wind-up and the contact, the acts,
// the events, what is pressed, the plans, the counting. node tests/live-rules.test.js
import assert from 'node:assert/strict';
import { ACTS, ACT_KINDS, COUNTS, DRIBBLE_S, EVENTS, EV_KEEP, FIELD, LATE_S, N, PASSES, PHASES, SHOTS, STOPS, TICK_HZ, WINDUP, bestPlayer, createMatch, frameOf, packStats, readInput, readStats, shirtNo, statsOf, step } from '../game/live-sim.js';
import { short } from './tools/way-in.mjs';
import { startAct } from '../game/live-base.js';
import { botInput } from '../game/live-ai.js';
import { AXES, LEVELS, LEVEL_EVEN, MOODS, MOOD_NAMES, MOOD_S, PLANS, PLAN_CODES, PLAN_EVEN, isLevel, moodOf, planCode, planOf, planSay, presetOf } from '../game/live-tactics.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const team = (ovr = 85, formation = '231') => ({ name: 'T', formation, players: Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, name: `선수${i}`, ovr })) });
const T = (s) => Math.round(s * TICK_HZ);
const MY = FIELD.h / 2;
/** In play, my slot 0 on the ball at (x, y), everybody else far away; `near` = [metres, metres] of an opponent from him. */
function setup(seed, { x = 80, y = MY, near = null } = {}) {
  const st = createMatch({ home: team(), away: team(), seed });
  for (let i = 0; i < T(3 + STOPS.start) && !(st.phase === 'play' && st.ko <= 0); i++) step(st, []);
  st.players.forEach((p, i) => { if (p.pos !== 'GK') Object.assign(p, { x: 6 + i, y: i < N ? 96 : 4, vx: 0, vy: 0, act: null }); });
  const me = st.players[0];
  Object.assign(me, { x, y, vx: 0, vy: 0, dx: 1, dy: 0 });
  if (near) Object.assign(st.players[N], { x: x + near[0], y: y + near[1] });
  Object.assign(st.ball, { x: x + 0.95, y, vx: 0, vy: 0, owner: 0, to: -1, last: 0, kick: 0, shot: -1, no: -1, noT: 0, safe: 0, rcv: null, dead: 0, deadBy: -1 });
  st.ctl[0] = 0; st.koTo = -1;
  step(st, [{}, {}]);
  return { st, me };
}
const since = (st, k) => st.ev.list.filter((e) => e.n > k);

test('a kick has a wind-up: the leg goes in the tick of the press, the ball at the contact, and one event says both', () => {
  for (const [press, kind, words, wind] of [[{ a: 1 }, 'pass', PASSES, WINDUP.pass], [{ b: 1, p: 80 }, 'shot', SHOTS, WINDUP.shot]]) {
    const { st, me } = setup(3);
    Object.assign(st.players[1], { x: 95, y: MY });
    const k = st.ev.n, from = st.tick;
    step(st, [{ mx: 1, my: 0, ...press }, {}]);
    assert.equal(me.act.kind, kind, 'the same tick');
    assert.equal(st.ball.owner, 0, 'the ball is still at his foot');
    let left = 0;
    for (let i = 0; i < T(0.3) && !left; i++) { step(st, [{ mx: 1, my: 0, ...press }, {}]); if (st.ball.owner < 0) left = st.tick; }
    const e = since(st, k).filter((q) => words.includes(q.name));
    assert.equal(e.length, 1);
    assert.equal(e[0].tick, left, 'the ball leaves in the tick of its event');
    assert.equal(left - from - 1, T(wind), `${wind} s after the press`);
    assert.ok(wind >= 0.06 && wind <= 0.12);
    assert.equal(me.act.kind, kind); assert.equal(me.act.t, me.act.hit, 'and of the contact of the act');
    assert.ok(e[0].power > 0.2 && e[0].power <= 1 && e[0].actor === 0);
    // the act ends by itself
    for (let i = 0; i < T(ACTS[kind].len) + 2; i++) step(st, [{ ...press }, {}]);
    assert.ok(!me.act || me.act.kind !== kind);
  }
});

test('a kick that has begun is played: no foot and no tackle takes the ball off him meanwhile', () => {
  let lost = 0, plain = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { st } = setup(seed, { near: [1.4, 0.2] });
    if (st.ball.owner !== 0) continue;   // (lost before he could press)
    st.ctl[1] = N;
    for (let i = 0; i < T(0.2) && st.ball.owner === 0; i++) step(st, [{ mx: 0, my: 1, b: 1, p: 50 }, { mx: -1, my: 0, a: i }]);   // (he presses from the next tick on)
    if (!st.ev.list.some((e) => SHOTS.includes(e.name))) lost += 1;
    const o = setup(seed, { near: [1.4, 0.2] }).st;
    o.ctl[1] = N;
    for (let i = 0; i < T(0.2) && o.ball.owner === 0; i++) step(o, [{ mx: 0, my: 1 }, { mx: -1, my: 0, a: i }]);
    if (o.ball.owner !== 0) plain += 1;
  }
  assert.equal(lost, 0);
  assert.ok(plain > 15, `(without the kick the tackler wins it: ${plain} of 40)`);
});

test('the kick key held at the ball draws the leg back; a pass let go then leaves at once, let go for nothing it comes down', () => {
  const { st, me } = setup(5);
  Object.assign(st.players[1], { x: 80, y: MY + 14 });
  for (let i = 0; i < T(0.1); i++) step(st, [{ mx: 0, my: 1, h: 1 }, {}]);
  assert.equal(me.act.kind, 'charge');
  const at = st.tick;
  while (st.ball.owner === 0) step(st, [{ mx: 0, my: 1, h: 0, a: 1 }, {}]);
  assert.ok(st.tick - at <= 1, `the wind-up is over already (${st.tick - at} ticks)`);
  assert.equal(me.act.kind, 'pass');
  const s = setup(5);
  for (let i = 0; i < T(1.5); i++) step(s.st, [{ h: 1 }, {}]);
  assert.equal(s.me.act.kind, 'charge', 'it waits for the key');
  step(s.st, [{ h: 0 }, {}]);
  assert.equal(s.me.act, null);
});

test('pressed a moment before the ball is there: the leg goes in that very tick, and the ball leaves as soon as both are ready', () => {
  for (const early of [1, 2, 3, 4, 8, 20]) for (const press of [{ a: 1 }, { b: 1, p: 60 }]) {
    const at = (when) => {   // a pass to slot 1; his press comes `when` ticks after it was played (null: none)
      const { st } = setup(11);
      Object.assign(st.players[1], { x: 82, y: MY + 14, dx: 0, dy: -1 });
      let seen = null;
      for (let i = 0; i < T(2); i++) {
        const on = when !== null && i >= when;
        step(st, [{ mx: 0, my: i < 6 ? 1 : 0, a: 1 + (on && press.a ? 1 : 0), b: on && press.b ? 1 : 0, p: 60 }, {}]);
        if (i === when) seen = { ...st.players[1].act, kicks: !!(st.players[1].act && st.players[1].act.job) };
        if (st.ball.owner === 1 || (i > 10 && st.ball.last === 1)) return { got: i, st, act: seen };
      }
      return null;
    };
    // (first time he meets it with his foot, later than it reaches the circle he catches it with: a press long before says when)
    const dry = at(Math.max(0, at(null).got - 20)), r = at(dry.got - early), wind = T(press.b ? WINDUP.shot : WINDUP.pass);
    assert.ok(r, 'he gets it');
    // (a ball that touches the circle is his since 2026-12-23, some ticks before his foot meets it: how early the press was for that)
    const ahead = r.got - (dry.got - early);
    if (ahead > 1 && ahead <= wind - 1) assert.ok(r.act && r.act.kicks && r.act.t === 0, `${early} ticks early: the leg starts with the press`);
    let k = 0;
    while (r.st.ball.owner === 1 && k < 12) { step(r.st, [{ mx: 0, my: 0, a: press.a ? 2 : 1, b: press.b ? 1 : 0, p: 60 }, {}]); k += 1; }
    // (caught at the edge of the circle the ball has a few ticks to his foot: who presses in the last tick waits for it)
    assert.ok(k <= Math.max(1, wind - ahead + (ahead > 1 ? 1 : 4)), `${early} ticks early, he kicks ${k} ticks after his touch`);
  }
});

test('two who end up in one another are moved apart quickly, never thrown apart in one step', () => {
  const { st, me } = setup(4);
  const q = st.players[N];
  Object.assign(q, { x: me.x + 0.05, y: me.y + 0.05, vx: 0, vy: 0, stun: 60 });
  Object.assign(me, { drb: 0 });
  let most = 0, ticks = 0;
  while (Math.hypot(q.x - me.x, q.y - me.y) < 0.99 && ticks < 30) {
    const was = [me.x, me.y, q.x, q.y];
    step(st, [{}, {}]); ticks += 1;
    most = Math.max(most, Math.hypot(me.x - was[0], me.y - was[1]), Math.hypot(q.x - was[2], q.y - was[3]));
  }
  assert.ok(ticks >= 2 && ticks <= T(0.1), `${ticks} ticks`);
  assert.ok(most < 0.3, `${most.toFixed(2)} m in one step`);
});

test("the computer's player takes a kick of the other side in no sooner than a man would, and does not answer the key", () => {
  // the same match twice, up to the tick in which the man with the ball passes in one of them: how long do the others play the same?
  const lags = [];
  for (let seed = 1; seed <= 12; seed++) {
    const run = (press) => {
      const st = short(createMatch({ home: team(), away: team(), seed, ai: [false, true] })), way = [];
      let at = false;
      for (let i = 0; i < T(9); i++) {
        // (with the ball at his foot: the key is a pass)
        at = at || (i >= T(4) && st.ball.owner >= 0 && st.ball.owner < N - 1);
        step(st, [{ mx: 0.3, my: Math.sin(i / 40), a: press && at ? 1 : 0 }, {}]);
        if (at) way.push(st.players.slice(N).map((p) => [p.x, p.y]));
      }
      return { way, st };
    };
    const a = run(false), b = run(true), k = a.way.findIndex((men, i) => men.some(([x, y], j) => j < N - 1 && Math.hypot(x - b.way[i][j][0], y - b.way[i][j][1]) > 0.2));   // (a hand's width: the body that turns for the kick is there to be seen)
    if (k >= 0) lags.push(k / 60);
  }
  assert.ok(lags.length > 3, `${lags.length} matches in which the pass changed something`);
  assert.ok(Math.min(...lags) >= 0.15, `the first of them moves otherwise after ${Math.min(...lags).toFixed(3)} s`);
});

test('what the bodies do: a touch, a dribble, a tackle won and lost, a save beside him and at his body, a goal', () => {
  const seen = new Set(), dives = [], ok = [];
  for (let seed = 1; seed <= 30; seed++) {
    const st = createMatch({ home: team(90), away: team(82, '312'), seed, ai: [true, true] });
    let k = 0;
    while (st.phase !== 'over') {
      step(st, []);
      for (const p of st.players) if (p.act) { seen.add(p.act.kind); assert.ok(ACT_KINDS.includes(p.act.kind)); assert.ok(p.act.t >= 0 && p.act.t < p.act.len + 1e-9 && Number.isInteger(p.act.t)); }
      for (const e of since(st, k)) {
        k = e.n;
        assert.ok(EVENTS.includes(e.name), e.name);
        assert.ok(e.power >= 0 && e.power <= 1 && Number.isInteger(e.extra) && e.extra >= 0 && e.tick === st.tick);
        const a = e.actor >= 0 ? st.players[e.actor].act : null;
        if (e.name === 'catch' || e.name === 'parry') { const p = st.players[e.actor], far = Math.hypot(e.x - p.x, e.y - p.y) > 1.25; ok.push(a.t === a.hit); if (far) dives.push(a.kind); }
        if (e.name === 'steal') assert.equal(st.players[e.other].side, 1 - st.players[e.actor].side);
        if (e.name === 'touch' && e.extra !== 2 && a) assert.ok(['trap', 'catch', 'dive', 'pass', 'shot', 'finesse', 'volley', 'header', 'tackle'].includes(a.kind), a.kind);
        if (e.name === 'goal') { assert.equal(a.kind, 'cheer'); assert.equal(a.v, 0); assert.ok(st.players.every((p) => p.act.kind === (p.side === e.extra ? 'cheer' : 'sad'))); }
      }
    }
  }
  for (const w of ['pass', 'shot', 'trap', 'skill', 'tackle', 'stumble', 'dive', 'catch', 'cheer', 'sad']) assert.ok(seen.has(w), `${w} is seen (${[...seen]})`);
  assert.ok(dives.length > 5 && dives.every((d) => d === 'dive'), 'a ball beside him: he dives');
  assert.ok(ok.every(Boolean), 'the hands are at the ball in the tick that says so');
});

test('events: numbered without a gap, none lost while the ring is read at least every EV_KEEP events; two in one tick are two', () => {
  const st = createMatch({ home: team(), away: team(), seed: 8, ai: [true, true] });
  let k = 0, twice = 0, counts = {};
  while (st.phase !== 'over') {
    step(st, []);
    const now = since(st, k);
    now.forEach((e, i) => assert.equal(e.n, k + 1 + i));
    if (now.length > 1) twice += 1;
    k += now.length;
    assert.ok(st.ev.list.length <= EV_KEEP && now.length < EV_KEEP);
    for (const e of now) counts[e.name] = (counts[e.name] || 0) + 1;
  }
  assert.ok(twice > 0);
  assert.equal(counts.end, 1); assert.equal(counts.late, 1); assert.equal((counts.goal || 0) + (counts.own || 0), st.score[0] + st.score[1]); assert.equal(counts.net || 0, st.goals.length);
  assert.equal(counts.whistle, 1 + st.goals.length - (st.goals.length && st.goals.at(-1).minute === 90 && counts.whistle === st.goals.length ? 1 : 0), 'one whistle for every kick-off');
  assert.ok(counts.danger > 2 && counts.touch > 20 && counts.pass + counts.through > 20);
});

test('danger rises towards a goal and is said once for each attack; the last seconds are said once', () => {
  const { st } = setup(2, { x: 30 });
  const v = [];
  for (const x of [30, 90, 110, 130, 150]) { Object.assign(st.players[0], { x, y: MY }); Object.assign(st.ball, { x: x + 0.95, y: MY }); v.push(frameOf(st).danger); }
  assert.ok(v.every((d, i) => i === 0 || d >= v[i - 1]) && v[0] === 0 && v.at(-1) === 1, `${v.map((d) => d.toFixed(2))}`);
  st.ball.owner = N; assert.ok(frameOf(st).danger <= 0, 'their ball at their own goal is no danger');
  const m = createMatch({ home: team(), away: team(), seed: 3, seconds: 40 });
  let late = 0, at = 0;
  for (let i = 0; i < T(60); i++) { const k = m.ev.n; step(m, []); if (since(m, k).some((e) => e.name === 'late')) { late += 1; at = m.clock; } }
  assert.deepEqual([late, m.phase], [1, 'over']);
  assert.ok(Math.abs(at - T(40 - LATE_S)) <= 1);
});

test('what is pressed is read strictly; everything but the stick may be missing', () => {
  const none = readInput(null);
  assert.deepEqual(none, { mx: 0, my: 0, a: 0, b: 0, c: 0, g: 0, l: 0, w: 0, x: 0, r: 0, p: 70, h: 0, s: 0, t: -1, k: 0, kn: -1 });
  for (const x of [undefined, 5, 'x', [], {}, { mx: NaN, my: 'x', a: {}, p: null, t: undefined }]) assert.deepEqual(readInput(x), none);
  const r = readInput({ mx: 9, my: -9, a: 3.7, b: -4, c: 1e99, g: 2, l: 1, w: 5, x: -1, r: 4, p: 900, h: 5, s: 1, t: 999, k: 9, kn: 500, evil: 1 });
  assert.deepEqual(r, { mx: 1, my: -1, a: 3, b: 0, c: 1e9, g: 2, l: 1, w: 5, x: 0, r: 4, p: 100, h: 1, s: 1, t: PLAN_CODES - 1, k: 3, kn: 99 });
  assert.equal(Object.keys(readInput({ __proto__: { mx: 1 } })).length, 16);
});

test('the number on a back: one to a man, the keeper has the 1', () => {
  for (const formation of ['222', '231', '312', '321']) {
    const t = createMatch({ home: { formation } }).teams[0], all = t.players.map((p, i) => shirtNo(t, i));
    assert.equal(new Set(all).size, N, `${formation}: ${all}`);
    t.players.forEach((p, i) => assert.ok(p.pos === 'GK' ? all[i] === 1 : p.pos === 'DF' ? all[i] >= 2 && all[i] <= 5 : p.pos === 'MF' ? all[i] >= 6 && all[i] <= 8 : all[i] >= 9 && all[i] <= 11, `${formation} ${p.pos} ${all[i]}`));
  }
});

test('건너뛰기: the start and a goal are cut short once everybody who plays by hand has asked, never by one of two', () => {
  const until = (st, ins, end, max = T(16)) => { let k = 0; while (!end(st) && k < max) { step(st, ins); k += 1; } return k; };
  const started = (st) => st.phase === 'play';
  // before the first whistle: against the computer my press is enough; of two people both must
  const alone = { ai: [false, true], seed: 9 }, two = { seed: 9 }, ask = [{ x: 1 }, { x: 1 }];
  assert.equal(until(createMatch(alone), [{}, {}], started), T(STOPS.start));
  assert.ok(until(createMatch(alone), [{ x: 1 }], started) <= T(0.4));
  assert.equal(until(createMatch(two), [{ x: 1 }, {}], started), T(STOPS.start), 'one of two waits');
  assert.ok(until(createMatch(two), ask, started) <= T(0.4));
  assert.equal(until(createMatch({ ...two, ai: [true, true] }), ask, started), T(STOPS.start), 'nobody plays by hand: nobody asks');
  // after a goal: what was pressed before it does not count
  const goal = (ins) => {
    const { st } = setup(12);
    step(st, [{ x: 3 }, { x: 3 }]);
    Object.assign(st.ball, { owner: -1, x: FIELD.w - 1, y: MY, vx: 30, vy: 0, kick: 0, last: 0 });
    Object.assign(st.players[N + 6], { x: 100, y: 10 });
    until(st, [{ x: 3 }, { x: 3 }], (s) => s.phase === 'goal');
    return until(st, ins, (s) => s.phase !== 'goal');
  };
  assert.equal(goal([{ x: 3 }, { x: 3 }]), T(STOPS.goal));
  assert.equal(goal([{ x: 4 }, { x: 3 }]), T(STOPS.goal));
  // (a goal: nor what is pressed in its first 3.9 s, by hands that still play; the replay is on by then. After that at once)
  assert.equal(goal([{ x: 4 }, { x: 4 }]), T(STOPS.goal));
  const { st } = setup(12); step(st, [{ x: 3 }, { x: 3 }]);
  Object.assign(st.ball, { owner: -1, x: FIELD.w - 1, y: MY, vx: 30, vy: 0, kick: 0, last: 0 }); Object.assign(st.players[N + 6], { x: 100, y: 10 });
  until(st, [{ x: 3 }, { x: 3 }], (s) => s.phase === 'goal'); for (let k = 0; k < T(4); k++) step(st, [{ x: 4 }, { x: 4 }]);
  assert.equal(st.phase, 'goal'); assert.ok(until(st, [{ x: 5 }, { x: 5 }], (s) => s.phase !== 'goal') <= T(0.4) + 1);
});

test('the switch key gives the next man, only without the ball, and he stays the one steered for a while', () => {
  const { st } = setup(4);
  Object.assign(st.ball, { owner: N + 2, x: 60, y: 30 }); Object.assign(st.players[N + 2], { x: 59, y: 30 });
  for (const [i, x] of [[1, 50], [2, 44], [3, 38]]) Object.assign(st.players[i], { x, y: 30 });
  st.ctl[0] = 1;
  st.players[N + 2].stun = 0;
  step(st, [{ w: 0 }, {}]);
  const next = st.next[0];
  assert.ok(next >= 0 && next !== 1, `the next one is known beforehand (${next})`);
  assert.deepEqual(frameOf(st).next[0], next);
  step(st, [{ w: 1 }, {}]);
  assert.equal(st.ctl[0], next);
  for (let i = 0; i < T(0.6); i++) { Object.assign(st.ball, { owner: N + 2 }); step(st, [{ w: 1 }, {}]); assert.equal(st.ctl[0], next); }
  // with the ball the key does nothing, though the next man is known: he is whom a pass finds
  const own = setup(4).st;
  Object.assign(own.players[2], { x: 95, y: MY + 6 });
  step(own, [{ mx: 1, my: 0 }, {}]);
  assert.equal(own.next[0], 2);
  step(own, [{ mx: 1, my: 0, w: 1 }, {}]);
  assert.equal(own.ctl[0], 0);
});

test('the man who is marked is the man the pass goes to, wherever the stick points', () => {
  let marked = 0, space = 0;
  for (let k = 0; k < 120; k++) {
    const { st } = setup(100 + k);
    const d = (i) => ((k * 7919 + i * 104729) % 1000) / 1000;
    for (let i = 1; i < 6; i++) Object.assign(st.players[i], { x: 45 + d(i) * 70, y: 15 + d(i + 9) * 72 });
    const a = d(20) * 2 * Math.PI, stick = k % 5 ? { mx: Math.cos(a), my: Math.sin(a) } : {};
    step(st, [stick, {}]);
    // (nobody is far enough on after the leg's four ticks to change the choice, unless two were as good)
    const said = [st.next[0]];
    let left = false;
    for (let i = 0; i < T(0.2) && !left; i++) { step(st, [{ ...stick, a: 1 }, {}]); left = st.ball.owner < 0; if (!left) said.push(st.next[0]); }
    assert.ok(left && said.includes(st.ball.to), `${k}: marked ${said}, played to ${st.ball.to}`);
    if (st.ball.to >= 0) marked += 1; else space += 1;
  }
  assert.ok(marked > 80 && space > 0, `${marked} to a man, ${space} into space`);
});

test('an act that has the body: he goes on the way he went, slower and slower, and does nothing else until it is over', () => {
  const { st, me } = setup(6);
  Object.assign(st.ball, { owner: -1, x: 20, y: 20 });
  Object.assign(me, { vx: 0, vy: 7, dx: 1, dy: 0 });
  startAct(st, 0, 'dive', { dir: Math.PI / 2, hold: true });
  const y0 = me.y, w = ACTS.dive.len;
  for (let i = 0; i < T(w) - 1; i++) { st.ctl[0] = 0; step(st, [{ mx: 1, my: -1, a: i, c: i }, {}]); assert.equal(me.act.kind, 'dive'); assert.ok(me.vx === 0 && me.dx === 1); }
  const way = me.y - y0;
  assert.ok(way > 1.8 && way < 7 * w && me.vy > 0.5 && me.vy < 2, `${way.toFixed(2)} m, ${me.vy.toFixed(1)} m/s at the end`);
  for (let i = 0; i < T(0.4); i++) { st.ctl[0] = 0; step(st, [{ mx: 1, my: 0 }, {}]); }
  assert.ok(!me.act && me.vx > 6, 'he is free again');
});

test('plans: five parts of three steps in one number, five with a name, and what each gives and costs in a few words', () => {
  assert.equal(PLAN_CODES, 243);
  assert.deepEqual(planOf(PLAN_EVEN), { mentality: 1, line: 1, press: 1, width: 1, tempo: 1 });
  for (let c = 0; c < PLAN_CODES; c++) assert.equal(planCode(planOf(c)), c);
  for (const x of [-1, 243, 1.5, NaN, null, '7']) assert.deepEqual(planOf(x), planOf(PLAN_EVEN));
  assert.equal(planCode(null), PLAN_EVEN); assert.equal(planCode({ line: 9, press: 'x', width: 2 }), planCode({ width: 2 }));
  assert.deepEqual(PLANS.map((p) => p.name), ['균형', '점유', '역습', '압박', '수비']);
  assert.equal(new Set(PLANS.map((p) => p.code)).size, 5);
  assert.equal(PLANS[0].code, PLAN_EVEN); assert.equal(presetOf(PLANS[3].code), PLANS[3]); assert.equal(presetOf(0), null);
  for (const a of AXES) { assert.equal(a.steps.length, 3); assert.equal(a.steps[1], '보통'); assert.ok(a.say.every((w) => w.length === 2 && w.every((t) => t.length >= 3 && t.length <= 12))); }
  const names = new Set();
  for (let c = 0; c < PLAN_CODES; c++) { const s = planSay(c); assert.ok(s.name && s.gives && s.costs && `${s.gives}${s.costs}`.length <= 44, `${c}: ${s.gives} / ${s.costs}`); names.add(s.name); }
  assert.equal(names.size, 6);
  assert.deepEqual([moodOf(-1, 10), moodOf(1, 10), moodOf(0, 10), moodOf(-2, MOOD_S + 1)], ['push', 'hold', '', '']);
  assert.deepEqual(MOODS.map((m) => MOOD_NAMES[m] || ''), ['', '총공격', '지키기']);
  assert.deepEqual(LEVELS.map((l) => l.name), ['쉬움', '보통', '어려움']);
  assert.ok(isLevel(LEVEL_EVEN) && !isLevel('x') && !isLevel(undefined));
});

test('a plan is taken over during play and travels in the frame; plans and levels change how the match goes, strange ones are the even ones', () => {
  const play = (o, t) => {
    const st = createMatch({ home: team(), away: team(), seed: 31, ai: [false, true], ...o });
    for (let i = 0; i < T(40); i++) step(st, [{ mx: Math.sin(i / 50), my: Math.cos(i / 70), a: Math.floor(i / 90), b: Math.floor(i / 200), t }, {}]);
    return st;
  };
  const even = play({ plans: [undefined, PLAN_EVEN] }), other = play({ plans: [90, 134] }, 190), hard = play({ level: 'hard', plans: [undefined, PLAN_EVEN] }), odd = play({ plans: ['x', PLAN_EVEN], level: 'normal' });
  assert.deepEqual(even.plan, [PLAN_EVEN, PLAN_EVEN]); assert.deepEqual(other.plan, [190, 134]); assert.deepEqual(frameOf(other).plan, [190, 134]);
  assert.deepEqual([even.lv, hard.lv, odd.lv, odd.plan[0]], [1, 2, 1, PLAN_EVEN]);
  assert.equal(createMatch({ level: 'x' }).lv, 0);
  assert.deepEqual([odd.players, odd.ball], [even.players, even.ball]);
  for (const st of [other, hard]) assert.notDeepEqual(st.players, even.players);
});

test('the counting after the match: it adds up with the score and the events, travels strictly, and names one best man', () => {
  let assists = 0, all = 0, saves = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const st = createMatch({ home: team(95), away: team(82), seed, ai: [true, true] });
    let k = 0; const c = {}; const note = (w, i) => { c[w] = c[w] || Array(14).fill(0); c[w][i] += 1; };
    while (st.phase !== 'over') { step(st, []); for (const e of since(st, k)) { k = e.n; if (PASSES.includes(e.name) && e.extra !== 1) note('passes', e.actor); if (SHOTS.includes(e.name)) note('shots', e.actor); if (e.name === 'goal') note('goals', e.actor); } }
    const s = statsOf(st), sum = (w, side) => s.men.reduce((a, m, i) => a + (side === undefined || Math.floor(i / N) === side ? m[w] : 0), 0);
    assert.equal(s.men.length, 14);
    for (const side of [0, 1]) assert.equal(sum('goals', side) + st.goals.filter((g) => g.side === side && g.slot < 0).length, st.score[side]);
    s.men.forEach((m, i) => {
      assert.deepEqual(Object.keys(m), [...COUNTS]);
      assert.equal(m.passes, (c.passes || [])[i] || 0); assert.equal(m.goals, (c.goals || [])[i] || 0); assert.ok(m.shots >= ((c.shots || [])[i] || 0));
      assert.ok(m.done <= m.passes && m.on <= m.shots && m.goals <= m.on, `${i}: ${JSON.stringify(m)}`);
      assert.ok(m.dist > 5 && m.dist < 2000 && m.top > 1 && m.top < 18, `${m.dist} m, ${m.top} m/s`);
    });
    assists += sum('assists'); all += sum('goals'); saves += sum('saves');
    assert.ok(sum('assists') <= sum('goals')); assert.ok(s.own >= 0 && s.own <= 100);
    const b = readStats(JSON.parse(JSON.stringify(packStats(s))), st.score);
    assert.deepEqual(b, s);
    assert.ok(JSON.stringify(packStats(s)).length < 700);
    const best = bestPlayer(s);
    assert.ok(best >= 0 && best < 14 && Number.isInteger(best));
  }
  assert.ok(assists > 0 && all > 10 && saves > 15, `${assists} assists, ${all} goals, ${saves} saves`);
  // the best man: the one with the goals; of two alike the winner's
  const men = Array.from({ length: 14 }, () => Object.fromEntries(COUNTS.map((w) => [w, 0])));
  men[9].goals = 2; men[9].on = 2; men[1].goals = 1; men[1].on = 1; men[1].done = 6; men[1].passes = 7;
  assert.equal(bestPlayer({ men, score: [1, 2] }), 9);
  men[1].goals = 2; men[1].on = 2; men[1].done = 0; men[1].passes = 0;
  assert.equal(bestPlayer({ men, score: [3, 2] }), 1); assert.equal(bestPlayer({ men, score: [2, 3] }), 9);
  // strictly read: it comes from the other browser
  const good = packStats(statsOf(createMatch({ home: team(), away: team() })));
  assert.ok(readStats(good, [0, 0]));
  for (const x of [null, 5, [], [50], [50, []], [101.5, good[1]], [50, good[1].slice(1)], [50, [...good[1].slice(1), [1, 2]]], [50, [...good[1].slice(1), Array(10).fill(-1)]], [50, [...good[1].slice(1), Array(10).fill('1')]]]) assert.equal(readStats(x, [0, 0]), null, JSON.stringify(x));
});

test('the words: a place in a list never changes (older and newer pages read the same picture)', () => {
  assert.deepEqual(ACT_KINDS, ['charge', 'pass', 'long', 'shot', 'finesse', 'volley', 'header', 'trap', 'skill', 'tackle', 'slide', 'block', 'stumble', 'fall', 'getup', 'dive', 'catch', 'parry', 'punch', 'throw', 'punt', 'cheer', 'sad']);
  assert.deepEqual(EVENTS.slice(0, 41), ['pass', 'through', 'lob', 'long', 'throw', 'punt', 'shot', 'finesse', 'power', 'chip', 'volley', 'header', 'touch', 'bounce', 'board', 'post', 'bar', 'net', 'catch', 'parry', 'steal', 'slide', 'clash', 'dribble', 'style', 'miss', 'whistle', 'danger', 'goal', 'own', 'late', 'end', 'extra', 'pens', 'pkin', 'pkno'].slice(0, 41));
  assert.deepEqual(PHASES, ['ready', 'play', 'goal', 'over', 'pens']);
  assert.ok(ACT_KINDS.length <= 36 && EVENTS.length <= 36 * 36);
  for (const [k, a] of Object.entries(ACTS)) assert.ok(a.len > 0 && a.len <= 3.4 && a.hit < a.len, k);
  assert.equal(ACTS.skill.len, DRIBBLE_S);
  assert.deepEqual([ACTS.pass.hit, ACTS.shot.hit], [WINDUP.pass, WINDUP.shot]);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
