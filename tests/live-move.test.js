// The bodies and the hands of the hand-played match (live-move.js, 2026-12-23): starting, braking, turning, 전력 질주 and the
// breath it costs, shoulders, the lunge, who is steered and who is next, what a press means. node tests/live-move.test.js
import assert from 'node:assert/strict';
import { DRIBBLE_K, DRIBBLE_S, FIELD, N, SPRINT_K, SPRINT_S, TACKLE_R, TICK_HZ, createMatch as createWhole, readInput, step } from '../game/live-sim.js';
import { short } from './tools/way-in.mjs';
import { maxSpeed } from '../game/live-base.js';

const createMatch = (o) => short(createWhole(o));

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const team = (ovr = 85, formation = '231') => ({ name: 'T', formation, players: Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, name: `선수${i}`, ovr })) });
const T = (s) => Math.round(s * TICK_HZ);
const MY = FIELD.h / 2, hyp = Math.hypot;
const speed = (p) => hyp(p.vx, p.vy);

/**
 * My slot 0 stands at (60, middle) looking up the pitch and is steered; every other man is out of the way for good (`keep`:
 * those who may play). The ball: at his foot, or (ball: false) far away and nobody's.
 */
function lab({ seed = 3, ps = [], ovr = 85, ball = true, keep = [], x = 60 } = {}) {
  const st = createMatch({ home: team(ovr), away: team(), seed });
  for (let i = 0; i < T(4) && !(st.phase === 'play' && st.ko <= 0); i++) step(st, []);
  st.players.forEach((p, i) => Object.assign(p, { x: 4 + i, y: i < N ? 98 : 4, vx: 0, vy: 0, act: null, stun: keep.includes(i) || !i ? 0 : 1e8 }));
  const me = st.players[0];
  Object.assign(me, { x, y: MY, vx: 0, vy: 0, dx: 1, dy: 0, ps, sta: 1, gear: 0, spent: 0 });
  Object.assign(st.ball, ball ? { x: x + 0.95, y: MY, vx: 0, vy: 0, owner: 0, to: -1 } : { x: 150, y: 4, vx: 0, vy: 0, owner: -1, to: -1 }, { last: 0, kick: 0, shot: -1, no: -1, noT: 0, safe: 0, rcv: null, dead: 0, deadBy: -1 });
  st.ctl[0] = 0; st.swT[0] = ball ? 0 : 1e8; st.koTo = -1; st.seen = [null, null];
  step(st, [{}, {}]);
  return { st, me };
}
/** Goes on for so many seconds with that input (or input(t)); each(t) after every tick, true ends it. Gives the ticks it took. */
function go(st, seconds, input = {}, each = () => false) {
  for (let t = 1; t <= T(seconds); t++) { step(st, [typeof input === 'function' ? input(t) : input, {}]); if (each(t)) return t; }
  return T(seconds);
}
const TOP = maxSpeed({ pos: 'FW', ovr: 85 });

test('starting: my man has nine tenths of his speed after a sixth of a second, and the first metre does not wait', () => {
  for (const ball of [true, false]) {
    const { st, me } = lab({ ball });
    const x0 = me.x, t = go(st, 2, { mx: 1, my: 0 }, () => speed(me) >= 0.9 * TOP) / TICK_HZ;
    assert.ok(t >= 0.12 && t <= 0.2, `${t.toFixed(3)} s with${ball ? '' : 'out'} the ball`);
    assert.ok(me.x - x0 > 1, `${(me.x - x0).toFixed(2)} m on his way`);
    go(st, 1, { mx: 1, my: 0 });
    assert.ok(Math.abs(speed(me) - TOP) < 0.02, 'his full speed, the same with the ball and without');
  }
  // the hand sees it at once: he looks where the stick points and is on his way within three ticks
  const { st, me } = lab({ ball: false }), was = Math.atan2(me.dy, me.dx);
  go(st, 3 / TICK_HZ, { mx: 0, my: 1 });
  assert.ok(me.vy > 2.5 && Math.atan2(me.dy, me.dx) - was > 0.5, `${me.vy.toFixed(1)} m/s, turned by ${(Math.atan2(me.dy, me.dx) - was).toFixed(2)}`);
});

test('braking and turning cost something: a metre in a corner, a quarter of a second right round, and never a brick wall', () => {
  const full = () => { const o = lab({ ball: false }); go(o.st, 1.2, { mx: 1, my: 0 }); return o; };
  let most = 0;
  const each = (me) => { let v = [me.vx, me.vy]; return () => { most = Math.max(most, hyp(me.vx - v[0], me.vy - v[1]) * TICK_HZ); v = [me.vx, me.vy]; }; };
  { // right round
    const { st, me } = full(), look = each(me);
    const t = go(st, 2, { mx: -1, my: 0 }, () => { look(); return me.vx <= -0.8 * TOP; }) / TICK_HZ;
    assert.ok(t >= 0.18 && t <= 0.33, `${t.toFixed(2)} s`);
  }
  { // a corner
    const { st, me } = full(), look = each(me), x0 = me.x;
    go(st, 2, { mx: 0, my: 1 }, () => { look(); return Math.abs(me.vx) < 0.1 * TOP; });
    assert.ok(me.x - x0 >= 0.5 && me.x - x0 <= 1.6, `${(me.x - x0).toFixed(2)} m on in the old direction`);
  }
  { // the stick let go
    const { st, me } = full(), look = each(me), x0 = me.x;
    const t = go(st, 2, {}, () => { look(); return speed(me) < 0.4; }) / TICK_HZ;
    assert.ok(t > 0.12 && t < 0.4 && me.x - x0 > 0.45 && me.x - x0 < 1.6, `${t.toFixed(2)} s, ${(me.x - x0).toFixed(2)} m`);
  }
  assert.ok(most <= 115, `${most.toFixed(1)} m/s² at the most`);
  // a small change of direction costs next to nothing
  const { st, me } = full();
  let least = TOP;
  go(st, 0.5, { mx: Math.cos(0.5), my: Math.sin(0.5) }, () => { least = Math.min(least, speed(me)); });
  assert.ok(least > 0.94 * TOP, `${(least / TOP).toFixed(2)} of his speed left`);
});

test('전력 질주: 1.3 times as fast with and without the ball, paid from a breath that comes back; nobody ever becomes useless', () => {
  for (const ball of [true, false]) {
    const { st, me } = lab({ ball });
    go(st, 1, { mx: 1, my: 0, s: 1 });
    assert.ok(Math.abs(speed(me) / TOP - SPRINT_K) < 0.02 && SPRINT_K > 1.25 && SPRINT_K < 1.35, `${(speed(me) / TOP).toFixed(2)} times`);
    assert.equal(me.run, 1);
  }
  // round and round, so that the boards are not in the way
  const ring = (s) => (t) => ({ mx: Math.cos(t / 60), my: Math.sin(t / 60), s });
  const { st, me } = lab({ x: 80 });   // (with the ball: without it a hand's man needs none, see below)
  const t = go(st, 20, ring(1), () => me.sta <= 0) / TICK_HZ;
  assert.ok(Math.abs(t - SPRINT_S) < 0.6, `${t.toFixed(1)} s`);
  go(st, 1, ring(1));
  assert.ok(speed(me) > 1.22 * TOP && speed(me) < 1.29 * TOP, 'out of breath the key still gives him most of it');
  const low = me.sta;
  go(st, 4, ring(0));
  assert.ok(me.sta > low + 0.2, `jogging gives it back (${me.sta.toFixed(2)})`);
  go(st, 1, ring(1));
  assert.equal(me.run, 1, 'and he can sprint again');
  // tired: slower off the mark, as fast in the end
  const away = (sta) => { const o = lab({ ball: false }); o.me.sta = sta; o.me.spent = sta ? 0 : 1; const q = go(o.st, 2, { mx: 1, my: 0 }, () => speed(o.me) >= 0.9 * TOP); return q / TICK_HZ; };
  assert.ok(away(0) > away(1) + 0.04 && away(0) < 0.5, `${away(1).toFixed(2)} s fresh, ${away(0).toFixed(2)} s tired`);
  // a dribble is as fast as a sprint, both together are no faster
  const both = lab();
  go(both.st, 0.6, { mx: 1, my: 0, s: 1 });
  go(both.st, 0.3, { mx: 1, my: 0, s: 1, c: 1 });
  assert.ok(both.me.drb > 0 && speed(both.me) / TOP < Math.max(DRIBBLE_K, SPRINT_K) + 0.02, `${(speed(both.me) / TOP).toFixed(2)}`);
});

test('what the game leads never twitches: no change of direction by more than 120 degrees within a fifth of a second', () => {
  let flips = 0, minutes = 0, hard = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const st = createMatch({ home: team(85, '321'), away: team(85, '222'), seed, ai: [true, true] });
    let old = null, was = null, had = [];
    while (st.phase !== 'over') {
      const steered = had;
      step(st, []); had = st.ctl.slice();
      if (st.phase !== 'play') { old = null; was = null; continue; }
      const led = (p, i) => p.pos !== 'GK' && i !== st.ball.owner && st.ctl[p.side] !== i && steered[p.side] !== i && p.stun <= 0 && !(p.act && p.act.hold) && p.x > 1 && p.x < FIELD.w - 1 && p.y > 1 && p.y < FIELD.h - 1;   // (a slide throws him forward, the boards stop him)
      if (was) st.players.forEach((p, i) => { if (led(p, i) && !st.players.some((q, j) => j !== i && hyp(q.x - p.x, q.y - p.y) < 1.5)) hard = Math.max(hard, hyp(p.vx - was[i][0], p.vy - was[i][1]) * TICK_HZ); });
      was = st.players.map((p) => [p.vx, p.vy]);
      if (st.tick % T(0.2)) continue;
      if (old) st.players.forEach((p, i) => {
        if (!led(p, i)) return;
        minutes += 0.2 / 60;
        const [x, y] = old[i], a = hyp(x, y), b = speed(p);
        if (a > 2 && b > 2 && (x * p.vx + y * p.vy) / (a * b) < -0.5) flips += 1;
      });
      old = st.players.map((p) => [p.vx, p.vy]);
    }
  }
  assert.ok(flips / minutes < 1, `${(flips / minutes).toFixed(2)} a minute`);
  assert.ok(hard < 45, `never pushed harder than ${hard.toFixed(0)} m/s²`);
});

test('bodies do not overlap, and shoulders push: the stronger one shoves the other along', () => {
  const meet = (a, b) => {
    const { st, me } = lab({ ball: false, keep: [N], ovr: a.ovr || 85, ps: a.ps || [] });
    const q = st.players[N];
    Object.assign(q, { x: 63, y: MY + 0.1, vx: 0, vy: 0, ovr: b.ovr || 85, ps: b.ps || [] });
    st.ctl[1] = N; st.swT[1] = 1e8;
    let least = 9;
    for (let i = 0; i < T(0.8); i++) { step(st, [{ mx: 1, my: 0 }, { mx: -1, my: 0 }]); least = Math.min(least, hyp(q.x - me.x, q.y - me.y)); }
    return { least, way: (me.x + q.x) / 2 - 61.5, said: st.ev.list.filter((e) => e.name === 'clash') };
  };
  const even = meet({}, {}), strong = meet({ ovr: 110 }, { ovr: 60 }), heavy = meet({ ps: ['bruiser'] }, {});
  for (const m of [even, strong, heavy]) assert.ok(m.least > 0.7, `${m.least.toFixed(2)} m between them`);
  assert.ok(strong.way > even.way + 0.1 && heavy.way > even.way + 0.1, `${even.way.toFixed(2)}, ${strong.way.toFixed(2)}, ${heavy.way.toFixed(2)} m`);
  assert.equal(even.said.length, 1, 'one clash');
  assert.ok(even.said[0].actor >= 0 && even.said[0].other >= 0 && even.said[0].power > 0.3);
});

test('a dribbler goes past his man, shoulder to shoulder: not through his middle, and nothing slows him down', () => {
  for (const [off, foeRuns] of [[0, 0], [0.1, 0], [-0.4, 0], [0, -8], [0.2, -8], [0.9, 0]]) {
    const { st, me } = lab({ keep: [N] });
    const q = st.players[N];
    Object.assign(q, { x: 63.5 - foeRuns * 0.25, y: MY + off, vx: foeRuns, vy: 0, stun: 1e6 });
    go(st, 0.1, { mx: 1, my: 0 });
    let least = 9, slow = 99, side = 0;
    step(st, [{ mx: 1, my: 0, c: 1 }, {}]);
    for (let i = 0; i < T(DRIBBLE_S) - 2; i++) {
      step(st, [{ mx: 1, my: 0, c: 1 }, {}]);
      least = Math.min(least, hyp(q.x - me.x, q.y - me.y)); side = Math.max(side, Math.abs(me.y - MY));
      if (i > T(0.25)) slow = Math.min(slow, me.vx);
    }
    assert.ok(me.x > q.x + 1, `${off}, ${foeRuns}: past him`);
    assert.ok(least > 0.85, `${off}, ${foeRuns}: ${least.toFixed(2)} m from middle to middle`);
    assert.ok(slow > TOP * 1.2 && side < 0.6, `${off}, ${foeRuns}: never slower than ${slow.toFixed(1)} m/s, ${side.toFixed(2)} m off his line`);
  }
});

test('a tackle pressed a step too early is a lunge at the ball, not a waste', () => {
  const won = (d, input) => {
    let k = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { st, me } = lab({ seed, ball: false, keep: [N] });
      Object.assign(st.players[N], { x: 60 + d, y: MY, vx: 0, vy: 0, dx: 0, dy: 1 });
      Object.assign(st.ball, { x: 60 + d, y: MY + 0.95, vx: 0, vy: 0, owner: N, last: N, kick: N });
      Object.assign(me, { x: 60, vx: 0, vy: 0 });
      step(st, [input(0), {}]);
      for (let i = 0; i < T(0.4) && st.ball.owner !== 0; i++) step(st, [input(1), {}]);
      if (st.ball.owner === 0) k += 1;
    }
    return k;
  };
  const press = (a) => ({ mx: 1, my: 0, a });
  assert.ok(won(TACKLE_R + 0.9, press) > 15, `three metres away, running at him: he gets there (${won(TACKLE_R + 0.9, press)} of 40)`);
  assert.equal(won(TACKLE_R + 3.4, press), 0, 'from far off nothing happens');
  assert.equal(won(TACKLE_R + 0.9, (a) => ({ mx: -1, my: 0, a })), 0, 'the stick pulled away calls it off');
  // one press is one try
  const { st, me } = lab({ ball: false, keep: [N] });
  Object.assign(st.players[N], { x: 61.5, y: MY, drb: 1e6 });
  Object.assign(st.ball, { x: 61.5, y: MY + 0.95, owner: N, last: N, kick: N });
  step(st, [{ a: 1 }, {}]);
  assert.ok(me.stun > 0, 'a dribbler is not there any more: he goes into nothing');
  assert.equal(me.lunge, 0);
});

test('a tackle pressed too early waits for him: what cannot reach anything costs nothing, what comes while he is not ready is played when he is', () => {
  const beside = (seed = 3) => {
    const o = lab({ seed, ball: false, keep: [N] });
    Object.assign(o.st.players[N], { x: 61.4, y: MY, vx: 0, vy: 0 });
    Object.assign(o.st.ball, { x: 61.4, y: MY + 0.5, vx: 0, vy: 0, owner: N, last: N, kick: N });
    return o;
  };
  // far from the ball nothing happens, and the next press counts at once
  const far = lab({ ball: false, keep: [N] });
  step(far.st, [{ a: 1 }, {}]);
  assert.ok(far.me.cd === 0 && !far.me.act);
  // a fifth of a second before he is ready again
  const o = beside();
  o.me.cd = T(0.2);
  step(o.st, [{ a: 1 }, {}]);
  assert.ok(!o.me.act, 'not yet');
  const t = go(o.st, 0.5, { a: 1 }, () => !!(o.me.act && o.me.act.kind === 'tackle'));
  assert.ok(t >= T(0.15) && t <= T(0.2) + 1, `after ${t} ticks, by itself`);
  assert.ok(o.me.stun > 0 || o.st.ball.owner === 0, 'and it was one real tackle');
  // half a second before it is too old, and one press is never two tackles
  const old = beside();
  old.me.cd = T(0.6);
  step(old.st, [{ a: 1 }, {}]);
  go(old.st, 1, { a: 1 }, () => { assert.ok(!old.me.act || old.me.act.kind !== 'tackle'); return old.st.ball.owner === 0; });
});

test('슬라이딩: a tackle out of reach at a sprint; it frees the ball more often than not and costs him a second on the grass', () => {
  const at = (seed, d, sprint) => {
    const { st, me } = lab({ seed, ball: false, keep: [N], x: 40 });
    go(st, 0.9, { mx: 1, my: 0, s: sprint });
    Object.assign(st.players[N], { x: me.x + d, y: MY, vx: 0, vy: 0, dx: 0, dy: 1 });
    Object.assign(st.ball, { x: me.x + d, y: MY + 0.9, vx: 0, vy: 0, owner: N, last: N, kick: N });
    const from = me.x, k = st.ev.n;
    let slid = 0, up = 0, taken = -1, end = from;
    go(st, 1.8, { mx: 1, my: 0, s: sprint, a: 1 }, () => {
      if (me.act && me.act.kind === 'slide') { slid += 1; end = me.x; if (slid === 1) assert.ok(speed(me) > 1.2 * TOP); }
      if (slid && !me.act && !up) up = st.tick;
      if (slid && st.ball.owner === 0 && taken < 0) taken = up;
      return false;
    });
    const e = st.ev.list.filter((x) => x.n > k && x.name === 'slide');
    assert.ok(e.length <= 1, 'one slide is one chance');
    return { slid, e: e[0], far: end - from, taken, foe: st.players[N], st };
  };
  let won = 0, met = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const o = at(seed, 3.6, 1);
    assert.ok(o.slid >= T(0.6), 'he is down for the whole of it');
    if (o.e) { met += 1; won += o.e.extra; assert.deepEqual([o.e.actor, o.e.other], [0, N]); }
    if (o.e && o.e.extra) assert.notEqual(o.taken, 0, 'the ball rolls free: he has to get up for it');
  }
  assert.ok(met >= 55 && won > 0.55 * met && won < 0.92 * met, `${won} of ${met}`);
  assert.equal(at(1, 3.6, 0).slid, 0, 'who only runs does not slide');
  assert.equal(at(1, 1.6, 1).slid, 0, 'nor who is there already');
  const wide = at(1, 5.8, 1);
  assert.ok(wide.far > 3 && wide.far < 7, `a slide has an end (${wide.far.toFixed(1)} m)`);
});

test('sent roughly at the man with the ball he goes at him: eight keys reach somebody who runs', () => {
  // their man runs across, 9 m ahead; I hold one key. How near does my man come?
  const near = (mx, my, foe = true) => {
    const { st, me } = lab({ ball: false, keep: [N], x: 60 });
    const q = st.players[N], l = hyp(mx, my);
    Object.assign(q, { x: 69, y: MY - 1, vx: 0, vy: 4 });
    Object.assign(st.ball, foe ? { x: 69, y: MY, vx: 0, vy: 4, owner: N, last: N, kick: N, safe: 1e8 } : {});
    let d = 99, turn = 0;
    for (let i = 0; i < T(1.2); i++) {
      step(st, [{ mx: mx / l, my: my / l }, { mx: 0, my: 0.5 }]);
      d = Math.min(d, hyp(q.x - me.x, q.y - me.y));
      if (speed(me) > 4) turn = Math.max(turn, Math.abs(Math.atan2(me.vy, me.vx) - Math.atan2(my, mx)));
    }
    return { d, turn, me };
  };
  const at = near(1, 0);
  assert.ok(at.d < 2, `he meets him (${at.d.toFixed(1)} m)`);
  assert.ok(at.turn < 0.7, `and goes no more than ${(at.turn * 57.3).toFixed(0)} degrees beside the key`);
  const past = near(0, -1);
  assert.ok(past.turn < 0.01, 'sent somewhere else he goes there, to the letter');
  const loose = near(1, 0, false);
  assert.ok(loose.turn < 0.01, 'and always where he is told while nobody has the ball');
});

test('the key one runs with is a dribble when somebody is there to be passed, and else only a sprint: no waiting to find out', () => {
  const press = (near) => {
    const { st, me } = lab({ keep: near ? [N] : [] });
    if (near) Object.assign(st.players[N], { x: 60 + near[0], y: MY + near[1], vx: near[2] || 0, vy: 0 });
    step(st, [{ mx: 1, my: 0, s: 1, r: 1 }, {}]);
    return me;
  };
  assert.ok(press([2.6, 0.4]).drb > 0, 'at him');
  assert.ok(press([5, 0, -6]).drb > 0, 'and one who comes at him');
  const free = press(null);
  assert.ok(free.drb === 0 && free.drbCd === 0 && free.run === 1);
  assert.equal(press([12, 0]).drb, 0);
  assert.equal(press([-5, 0]).drb, 0, 'one who is behind is none');
  // the dribble's own key works anywhere
  const { st, me } = lab();
  step(st, [{ mx: 1, my: 0, c: 1 }, {}]);
  assert.ok(me.drb > 0);
});

test('the press of the run key waits for its man: held on the way to him, after the last dribble, once for one press', () => {
  const run = { mx: 1, my: 0, s: 1, r: 1 }, meet = (x) => { const { st, me } = lab({ keep: [N] }); Object.assign(st.players[N], { x, y: MY, vx: 0, vy: 0 }); return { st, me }; };
  const a = meet(74); step(a.st, [run, {}]); assert.equal(a.me.drb, 0, 'nobody there yet');
  go(a.st, 2, run, () => a.me.drb > 0); assert.ok(a.me.drb > 0, 'held until he is there');
  // let go long before: only a sprint
  const l = meet(80); step(l.st, [run, {}]); go(l.st, 3, { mx: 1, my: 0, r: 1 }, () => l.me.drb > 0); assert.equal(l.me.drb, 0);
  // too early after the last one: as soon as he may again
  const w = meet(62.6); w.me.drbCd = T(0.5); step(w.st, [{ ...run, mx: 0 }, {}]); assert.equal(w.me.drb, 0);
  let n = 0, was = 0; go(w.st, 6, { ...run, mx: 0 }, () => { if (w.me.drb > 0 && !was) n += 1; was = w.me.drb > 0; Object.assign(w.st.players[N], { x: w.me.x + 2.6, y: w.me.y, vx: 0, vy: 0, cd: 60, stun: 0 }); return false; });
  assert.equal(n, 1, 'one press, one dribble');
});

test('a dribble is not lost: pressed while the leg goes back it holds the kick, pressed for a ball on its way it is kept', () => {
  const { st, me } = lab();
  step(st, [{ mx: 1, my: 0, b: 1, p: 50 }, {}]);
  assert.equal(me.act.kind, 'shot');
  step(st, [{ mx: 1, my: 0, b: 1, p: 50, c: 1 }, {}]);
  assert.ok(me.drb > 0 && me.act.kind === 'skill');
  go(st, 0.3, { mx: 1, my: 0, b: 1, p: 50, c: 1 });
  assert.equal(st.ball.owner, 0, 'the kick is off');
  const o = lab();
  Object.assign(o.st.ball, { x: 66, y: MY, vx: -14, vy: 0, owner: -1, to: 0, last: 1, kick: 1, no: 1, noT: 10, rcv: { t: T(0.9), x: 0, y: 0 } });
  step(o.st, [{ c: 1 }, {}]);
  assert.equal(o.me.drb, 0);
  go(o.st, 1, { c: 1 }, () => o.st.ball.owner === 0);
  step(o.st, [{ c: 1 }, {}]);
  assert.ok(o.me.drb > 0 && o.me.drb >= T(DRIBBLE_S) - 2, 'at his first touch');
  assert.equal(o.st.buf[0], null, 'once');
});

test('who hammers at the tackle key and wins the ball does not pass it away with the next press', () => {
  let tried = 0, away = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const { st, me } = lab({ seed, ball: false, keep: [N, 1] });
    Object.assign(st.players[1], { x: 72, y: MY });
    Object.assign(st.players[N], { x: 61.6, y: MY, vx: 0, vy: 0, dx: -1, dy: 0 });
    Object.assign(st.ball, { x: 60.7, y: MY, owner: N, last: N, kick: N });
    Object.assign(me, { x: 60, vx: 0, vy: 0 });
    const k = st.ev.n;
    let a = 0, won = 0;
    for (let i = 0; i < T(0.8); i++) {
      if (i % T(0.1) === 0) a += 1;
      step(st, [{ mx: 1, my: 0, a }, {}]);
      if (st.ball.owner === 0 && !won) won = i;
      if (won && i - won > T(0.25)) break;
    }
    if (won) tried += 1;
    if (st.ev.list.some((e) => e.n > k && e.actor === 0 && (e.name === 'pass' || e.name === 'through'))) away += 1;
  }
  assert.ok(tried > 15, `${tried} won`);
  assert.equal(away, 0);
  // a press for a ball he did not fight for is a pass, however early
  const { st } = lab({ keep: [1] });
  Object.assign(st.players[1], { x: 72, y: MY });
  step(st, [{ mx: 1, my: 0, a: 1 }, {}]);
  assert.equal(go(st, 0.3, { mx: 1, my: 0, a: 1 }, () => st.ball.owner < 0) < T(0.15), true);
});

/** My side defends: their man N has the ball at (80, middle) and stands; my men at these places (slots 0..5; the others far away). */
function defend(places, seed = 5) {
  const st = createMatch({ home: team(85, '222'), away: team(), seed });
  for (let i = 0; i < T(4) && !(st.phase === 'play' && st.ko <= 0); i++) step(st, []);
  st.players.forEach((p, i) => Object.assign(p, { x: i < N ? 6 : 150, y: 8 + i * 6, vx: 0, vy: 0, act: null, stun: i < N ? 0 : 1e8 }));
  places.forEach(([x, y], i) => Object.assign(st.players[i], { x, y }));
  Object.assign(st.players[N], { x: 80, y: MY, stun: 0 });
  Object.assign(st.ball, { x: 80, y: MY + 0.95, vx: 0, vy: 0, owner: N, to: -1, last: N, kick: N, no: -1, noT: 0, safe: 1e8, rcv: null });
  st.ctl[1] = N; st.swT = [0, 1e8]; st.seen = [null, null];
  return st;
}

test('who is steered in defence: the one who can do something, and he stays mine while I steer him', () => {
  // the ball has just come to their man: mine is the one who stands best, one between him and my goal rather than one behind him
  let st = defend([[85, MY], [74, MY], [40, 20]]);
  st.ctl[0] = 2;
  step(st, [{}, {}]);
  assert.equal(st.ctl[0], 1);
  // I steer him away from the ball: he stays mine although another is nearer by some metres, until it is a good deal
  st = defend([[74, MY], [66, 60]]);
  st.ctl[0] = 0; step(st, [{ mx: 0, my: -1 }, {}]);
  let gone = 0;
  go(st, 3, { mx: -0.3, my: -1 }, () => { const d = (i) => hyp(st.players[i].x - st.ball.x, st.players[i].y - st.ball.y); if (st.ctl[0] !== 0) return true; gone = d(0) - Math.min(...[1, 2, 3, 4, 5].map(d)); return false; });
  assert.ok(gone > 6, `${gone.toFixed(1)} m further away than another before he was taken from me`);
  // one who is off his feet for a moment is still mine while the stick is held
  st = defend([[76, MY], [66, 60]]);
  st.ctl[0] = 0; step(st, [{ mx: 1, my: 0 }, {}]);
  st.players[0].stun = T(0.45);
  go(st, 0.4, { mx: 1, my: 0 });
  assert.equal(st.ctl[0], 0);
});

test('the switch key: the next man at once, on to a third when pressed again, and the choice is kept', () => {
  const st = defend([[74, MY], [70, 58], [66, 40], [40, 20]]);
  st.ctl[0] = 0;
  step(st, [{ mx: 0, my: 1 }, {}]);
  const seen = [st.ctl[0]];
  for (let w = 1; w <= 2; w++) {
    const next = st.next[0];
    step(st, [{ mx: 0, my: 1, w }, {}]);
    assert.equal(st.ctl[0], next, 'the one who was marked');
    assert.ok(!seen.includes(next), `${seen} then ${next}`);
    seen.push(next);
    go(st, 0.15, { mx: 0, my: 1, w });
  }
  const mine = st.ctl[0];
  go(st, 1.5, { mx: 0, my: 0.2, w: 2 });
  assert.equal(st.ctl[0], mine, 'he is not taken away again');
  // the mark of the next man does not jump to and fro between two who are about as near
  const o = defend([[74, MY], [70, 56], [70, 46.2]]);
  let jumps = 0, was = -2;
  go(o, 2, (t) => ({ mx: 0, my: Math.sin(t / 9) }), () => { if (was >= 0 && o.next[0] !== was) jumps += 1; was = o.next[0]; });
  assert.ok(jumps <= 1, `${jumps} changes`);
});

test('a run key and all counters are read strictly, and an older page that sends none of it plays on', () => {
  assert.equal(readInput({ r: 7.9 }).r, 7);
  assert.equal(readInput({ r: -3 }).r, 0);
  const { st, me } = lab();
  go(st, 1, { mx: 1, my: 0, a: 0, b: 0, c: 0 });
  assert.ok(Math.abs(speed(me) - TOP) < 0.05 && me.sta === 1);
});

test('a kick-off: everybody stands, and has most of his breath again', () => {
  const st = createMatch({ home: team(), away: team(), seed: 8 });
  st.players.forEach((p) => { p.sta = 0; p.spent = 1; p.gear = 1; p.lunge = 9; });
  st.phase = 'goal'; st.phaseT = 1;
  step(st, []);
  assert.equal(st.phase, 'ready');
  assert.ok(st.players.every((p) => p.sta >= 0.3 && !p.spent && !p.gear && !p.lunge && !p.vx));
});

// the user's "수비시에 shift 눌러도 가속하게" (2026-12-23): the man one takes over in defence has mostly run himself out
test('전력 질주 without the ball needs no breath: a man who has none sprints as long as the key is down, and has some back for the ball', () => {
  const { st, me } = lab({ ball: false }); me.sta = 0; me.spent = 1; st.swT = [1e8, 1e8];
  for (let i = 0; i < T(1); i++) step(st, [{ mx: 1, my: 0, s: 1 }, {}]);
  assert.ok(speed(me) > maxSpeed(me) * SPRINT_K * 0.97, `${speed(me).toFixed(1)} m/s`);
  for (let i = 0; i < T(3); i++) step(st, [{ mx: 1, my: 0, s: 1 }, {}]);
  assert.ok(!me.spent && me.sta > 0.2, `breath ${me.sta.toFixed(2)}`);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
