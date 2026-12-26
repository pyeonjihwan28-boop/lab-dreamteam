// A hand-played match over a line that takes its time, loses and overtakes (live-net.js, live-loop.js GuestFilm, 2026-12-23): the
// guest's own man answers his thumb at once and is where the match will have him, the others move evenly, nothing jumps.
// Host, guest and the line between them run on one made-up clock. node tests/live-line.test.js
import assert from 'node:assert/strict';
import { createSession } from '../game/live-net.js';
import { GUEST_BEHIND, GuestFilm } from '../game/live-loop.js';
import { BY, bodyOf, readBody } from '../game/live-move.js';
import { TICK_HZ, createMatch, readInput, step } from '../game/live-sim.js';

let n = 0, bad = 0;
function test(name, fn) { try { fn(); n += 1; console.log(`ok - ${name}`); } catch (e) { bad += 1; console.log(`FAIL - ${name}\n  ${e && e.stack}`); } }
const hyp = Math.hypot;
const team = (ovr = 85, formation = '231') => ({ name: 'T', formation, players: Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, name: `선수${i}`, ovr })) });
const share = (list, p) => { const s = list.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

/** Two browsers and a line: `way` ms there and `way` back, up to `jitter` more, `lost` of the quick messages never arrive. */
function world({ way = 25, jitter = 6, lost = 0, seed = 5, kick = 1, wait = false } = {}) {
  let r = seed * 77 + 1; const rnd = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648; };
  const w = { now: 0, jobs: [], truth: new Map(), film: new GuestFilm(1), quick: 0, sure: 0 };
  let id = 0;
  const add = (at, fn, every = 0) => { w.jobs.push({ id: ++id, at, fn, every }); return id; }, drop = (t) => { const k = w.jobs.findIndex((j) => j.id === t); if (k >= 0) w.jobs.splice(k, 1); };
  const timers = { now: () => w.now, setTimeout: (fn, ms) => add(w.now + ms, fn), clearTimeout: drop, setInterval: (fn, ms) => add(w.now + ms, fn, ms), clearInterval: drop };
  w.until = (t) => {
    for (;;) {
      const j = w.jobs.filter((x) => x.at <= t).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!j) break;
      w.now = Math.max(w.now, j.at);
      if (j.every) j.at += j.every; else drop(j.id);
      j.fn();
    }
    w.now = t;
  };
  const end = () => ({ open: true, onmessage: () => {}, onclose: () => {}, close() {}, last: 0 });
  const a = end(), b = end();
  const wire = (from, to) => { from.send = (text, quick) => {
    w[quick ? 'quick' : 'sure'] += 1;
    if (quick && rnd() < lost) return true;
    let at = w.now + way + rnd() * jitter;
    if (!quick) { at = Math.max(at, from.last); from.last = at; }
    add(at, () => to.onmessage(text)); return true;
  }; };
  wire(a, b); wire(b, a);
  w.host = createSession({ role: 'host', link: a, team: team(), name: 'h', seed, kick, wait, timers, onFrame: (f) => { w.top = f; w.truth.set(f.tick, f); } });
  w.guest = createSession({ role: 'guest', link: b, team: team(), name: 'g', timers, onStart: (x) => w.film.start(x.teams), onFrame: (f, at) => w.film.push(f, at),
    onSent: (k, i, at) => w.film.sent(k, i, at), onPause: (p) => w.film.rest(p.on, w.now) });
  w.input = { ...readInput(null) };
  /** One picture of both screens: the guest presses w.input, and what his screen shows is given back. */
  w.picture = (ms = 1000 / 60) => { w.until(w.now + ms); w.guest.setInput({ ...w.input }); w.host.pump(); return w.film.frame(w.now); };
  w.run = (ms, each = () => false) => { const t = w.now + ms; let f = null; while (w.now < t) { f = w.picture(); if (f && each(f)) break; } return f; };
  return w;
}
/** Goes on until the guest's man has the ball in play and is free to run. */
function withBall(w) {
  w.run(60000, () => { const f = w.film.newest; return f.phase === 'play' && f.own && f.own.by === BY.hand && f.ball.owner === f.ctl[1]; });
  return w.film.newest.ctl[1];
}

test('what the other browser is told of its man, and how strictly it reads it', () => {
  const st = createMatch({ home: team(), away: team(), seed: 2, ai: [true, true] });
  const seen = new Set();
  for (let k = 0; k < TICK_HZ * 60; k++) {
    step(st, []);
    const raw = JSON.parse(JSON.stringify(bodyOf(st, 1))), b = readBody(raw), p = st.players[st.ctl[1]];
    assert.ok(b, JSON.stringify(raw));
    seen.add(b.by);
    assert.ok(Math.abs(b.vx - p.vx) < 0.0051 && Math.abs(b.vy - p.vy) < 0.0051);
    assert.ok(JSON.stringify(raw).length < 40, 'short');
  }
  assert.ok([BY.nobody, BY.hand, BY.game].every((x) => seen.has(x)), [...seen].join());
  const good = bodyOf(st, 1);
  for (const x of [null, undefined, {}, 'x', [], good.slice(1), [...good, 0], good.with(0, 5), good.with(1, 4001), good.with(1, 0.5), good.with(3, -1), good.with(6, '1')]) assert.equal(readBody(x), null, JSON.stringify(x));
});

test('the guest\'s own man answers at once, whatever the line: a press shows two pictures later', () => {
  for (const [way, jitter, lost] of [[5, 2, 0], [25, 8, 0.01], [70, 20, 0.02]]) {
    const late = [];
    for (let seed = 1; seed <= 6; seed++) {
      const w = world({ way, jitter, lost, seed });
      const i = withBall(w);
      w.run(500);
      if (w.film.newest.own.by !== BY.hand || w.film.newest.ctl[1] !== i) continue;
      const x0 = w.film.frame(w.now).players[i];
      w.input.mx = -1;
      let k = 0;
      for (; k < 40; k++) { const p = w.picture().players[i]; if (hyp(p.x - x0.x, p.y - x0.y) > 0.1) break; }
      late.push(k);
    }
    assert.ok(late.length >= 3 && Math.max(...late) <= 3, `${way} ms there: after ${late.join()} pictures`);
  }
});

test('he is drawn where the match will have him when my press gets there; the others move evenly; the ball stays at his foot', () => {
  for (const [way, jitter, lost, most] of [[25, 8, 0.01, 0.35], [60, 25, 0.03, 0.9]]) {
    const off = [], jerk = [], foot = [], w = world({ way, jitter, lost, seed: 3 });
    let a = null, b = null, next = 0, r = 9; const rnd = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648; };
    w.run(75000, (f) => {
      if (w.now > next) { next = w.now + 300 + rnd() * 900; const d = Math.floor(rnd() * 8); w.input.mx = Math.cos((d * Math.PI) / 4); w.input.my = Math.sin((d * Math.PI) / 4); w.input.s = rnd() < 0.3 ? 1 : 0; if (rnd() < 0.2) w.input.a += 1; }
      const own = w.film.newest.own, i = w.film.newest.ctl[1];
      if (a && b && [a, b, f].every((x) => x.phase === 'play')) f.players.forEach((p, k) => { if (k !== i) jerk.push(hyp(p.x - 2 * b.players[k].x + a.players[k].x, p.y - 2 * b.players[k].y + a.players[k].y)); });
      if (own && own.by === BY.hand && f.phase === 'play') {
        const t = (w.now + w.film.lead - w.film.off) * TICK_HZ / 1000;
        off.push([Math.round(t), i, f.players[i].x, f.players[i].y]);
        if (f.ball.owner === i && w.film.newest.ball.owner === i) foot.push(hyp(f.ball.x - f.players[i].x, f.ball.y - f.players[i].y));
      }
      a = b; b = f;
      return false;
    });
    const wrong = off.filter(([t]) => w.truth.has(t) && w.truth.get(t).phase === 'play').map(([t, i, x, y]) => hyp(w.truth.get(t).players[i].x - x, w.truth.get(t).players[i].y - y));
    assert.ok(wrong.length > 1000 && share(wrong, 0.5) < 0.1 && share(wrong, 0.9) < most, `${way} ms: ${share(wrong, 0.5).toFixed(2)} m, one in ten more than ${share(wrong, 0.9).toFixed(2)} m`);
    assert.ok(share(jerk, 0.99) < 0.025, `${way} ms: the others never jerk (${(share(jerk, 0.99) * 100).toFixed(1)} cm)`);
    assert.ok(foot.length > 100 && share(foot, 0.98) < 1.8, `${way} ms: the ball is ${share(foot, 0.98).toFixed(2)} m from him`);
    assert.ok(w.film.behind >= GUEST_BEHIND[0] - 5 && w.film.behind < 70, `the others ${w.film.behind.toFixed(0)} ms late`);
  }
});

test('the kick: the leg goes back under the thumb, the boot meets the ball when the ball leaves', () => {
  const w = world({ way: 40, jitter: 5, seed: 4 });
  const i = withBall(w);
  w.input.mx = -1; w.run(400);
  assert.equal(w.film.newest.ball.owner, i, 'he still has it');
  w.input.h = 1;
  let f = w.picture(); f = w.picture();
  assert.equal(f.players[i].act && f.players[i].act.kind, 'charge', 'two pictures later the leg is back');
  // the kick itself, from a leg that is back already and from one that is not
  for (const gathered of [true, false]) {
    const v = world({ way: 40, jitter: 5, seed: 4 }), k = withBall(v);
    v.input.mx = -1; v.run(400);
    if (gathered) { v.input.h = 1; v.run(150); v.input.h = 0; }
    v.input.a += 1;
    let before = 0, gone = null;
    v.run(700, (g) => {
      const act = g.players[k].act, mine = g.ball.owner === k;
      if (mine && act && act.kind === 'pass') { before += 1; assert.ok(act.t < act.hit || !act.hit, 'not through the ball yet'); }
      if (!mine) gone = act;
      return !mine;
    });
    assert.ok(gone && gone.kind === 'pass' && gone.t >= gone.hit - 0.02 && gone.t < gone.hit + 0.09, `${gathered}: ${JSON.stringify(gone)}`);
    assert.ok(gathered || before > 0, 'the leg swings before the ball goes');
  }
});

test('일시정지: nobody is carried on while the match stands, and afterwards nobody jumps', () => {
  const w = world({ way: 25, jitter: 5, seed: 6 });
  withBall(w);
  w.input.mx = -1; w.input.my = 0.3; w.run(600);
  w.guest.pause(true); w.run(400);
  const a = w.picture(); w.run(1500); const b = w.picture();
  a.players.forEach((p, k) => assert.ok(hyp(p.x - b.players[k].x, p.y - b.players[k].y) < 0.01, `man ${k}`));
  w.guest.pause(false);
  let was = b, most = 0;
  w.run(700, (f) => { f.players.forEach((p, k) => { most = Math.max(most, hyp(p.x - was.players[k].x, p.y - was.players[k].y)); }); was = f; return false; });
  assert.ok(most < 0.45, `${most.toFixed(2)} m in one picture`);
});

test('pictures and presses may overtake each other or be lost: the newest counts, no press is played twice or never', () => {
  const w = world({ way: 20, jitter: 60, lost: 0.15, seed: 8 });
  withBall(w);
  let kicks = 0;
  for (let k = 0; k < 12; k++) {
    const before = w.film.newest.events.length ? w.film.newest.events[w.film.newest.events.length - 1].n : 0;
    w.input.t = 121 + k; w.input.a += 1; w.run(260);
    assert.equal(w.top.plan[1], 121 + k, 'what he chose is in the match');
    if (w.film.newest.events.some((e) => e.n > before)) kicks += 1;
  }
  assert.ok(kicks > 0);
  assert.ok(w.quick > 300 && w.sure < 10, `${w.quick} quick messages, ${w.sure} sure ones`);
});

test('a hitch of the host, which moves the clock of the match: two seconds later the guest has found the time again', () => {
  const w = world({ way: 25, jitter: 5, seed: 9 });
  w.run(9000);
  // the host's page hangs for a second: a quarter of it is made up for, the rest is lost
  const jobs = w.jobs; w.jobs = []; w.now += 1000; w.jobs = jobs.map((j) => ({ ...j, at: Math.max(j.at, w.now) }));
  w.run(2000);
  const f = w.picture();
  assert.ok(Math.abs(w.film.newest.tick - f.tick) < 5, `${(w.film.newest.tick - f.tick).toFixed(1)} ticks behind the newest picture`);
  assert.ok(w.film.lead > 40 && w.film.lead < 110, `there and back ${w.film.lead.toFixed(0)} ms`);
});

console.log(`\n${n} passed, ${bad} failed`);
if (bad) process.exitCode = 1;
