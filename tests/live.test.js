// live.test.js - the hand-played 온라인 대전: the simulation (live-sim.js) and the two browsers' talk (live-net.js).
// Run: node tests/live.test.js
import assert from 'node:assert/strict';
import { FRAME_R, STOPS, createMatch as createWhole, step, snapOf, readSnap, mixFrames, PASSES, SHOTS, PHASES, liveTeam, liveResult, minuteOf, cleanLabel, FIELD, MATCH_TICKS, TICK_HZ, N, AIM_RANGE, PIERCE_R, DRIBBLE_S, DRIBBLE_CD, SHOT_POWER, PS, OVR_FX, ET_SECONDS, PK_PICK_S, PK_LEAD_S, PK_SHOW_S, PK_KICKS, PK_MAX, pensWinner, ROLE_KEEP, keepRole, FIRST_TIME_S, RECEIVE_S } from '../game/live-sim.js';
import { short } from './tools/way-in.mjs';
import { PLAYSTYLES, STYLE_IDS, BY_PERSON, STYLES_MAX, stylesOf, cleanStyles, styleInfo, stylesOfCard, styleLogoSVG, styleLogosHTML } from '../game/playstyle.js';
import { cardHTML } from '../game/components.js';
import { buildDB } from '../game/data.js';
import { createPeer, createCalls, createSession, createPractice, cleanCall, candidatesOf, linkWhy, kickSide, ICE_SERVERS, SDP_MAX, CALL_WAIT_MS, LINK_WAIT_MS, LOST_MS, OK_WAIT_MS, LIVE_VERSION, PAUSE_MAX, PAUSE_MS, BET_CHOICES, BET_MAX, cleanBet, END_EARLY_MS } from '../game/live-net.js';
import { fairTeam, startLive, resetLive, noteLeft, BEAT_FRESH_MS } from '../game/live.js';
import { faceDeg } from '../game/view/match-view.js';
import { SHAKE, SHAKE_MS, SHAKE_M, shakeAt } from '../game/view/camera.js';
import { playerSVG } from '../game/highlight.js';
import * as L from '../game/logic.js';
import * as G from '../game/league.js';

// The opening kick-off goes back to a team-mate by itself (2026-12-20). The tests below were written with the
// kicker keeping the ball at the start, so they start from a match whose opening kick-off is left to him; the
// kick-offs after goals, and the tests of the kick-off itself (createMatchKo), play it as the game does.
const createMatchKo = (o) => short(createWhole(o));
const createMatch = (o) => { const st = createMatchKo(o); st.ko = 0; return st; };

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed += 1; console.log(`ok - ${name}`); } catch (err) { failed += 1; console.error(`FAIL - ${name}\n  ${err && err.stack ? err.stack : err}`); }
}
const team = (ovr = 85, formation = '231', name = '팀') => ({ name, formation, players: Array.from({ length: 7 }, (_, i) => ({ id: `c${i}`, name: `선수${i}`, pos: 'MF', ovr })) });
const run = (st, n, inputs = []) => { for (let i = 0; i < n; i++) step(st, inputs); return st; };
/** A stretch of time given in the steps of 1/30 s that a match had until 2026-12-23. */
const S30 = (n) => Math.round((n * TICK_HZ) / 30);
/** What happened, without what is only for the ear and the counting; and the name of the last of it. */
const NOTES = ['touch', 'bounce', 'board', 'net', 'style', 'danger', 'late'];
const told = (st) => st.ev.list.filter((e) => !NOTES.includes(e.name));
const lastEv = (st) => { const l = told(st); return l.length ? l[l.length - 1].name : ''; };
/** A press and the steps until something comes of it: a kick leaves the foot a moment after it (WINDUP). */
const press = (st, inputs) => {
  const n = st.ev.n, done = () => st.ev.list.some((e) => e.n > n && (e.name === 'dribble' || PASSES.includes(e.name) || SHOTS.includes(e.name)));
  for (let i = 0; i < 8 && !done(); i++) step(st, inputs);
  return st;
};
// the middle of the pitch, and a place as far from the right goal as x was on the 105 m pitch (FIELD grew on 2026-12-21)
const MY = FIELD.h / 2;
const GX = (x) => x + (FIELD.w - 105);

/* fake time: timers that the test moves by hand */
function fakeTimers() {
  let now = 1000, seq = 0;
  const list = new Map();
  const api = {
    now: () => now,
    setTimeout: (fn, ms) => { const id = ++seq; list.set(id, { fn, at: now + ms, every: 0 }); return id; },
    clearTimeout: (id) => { list.delete(id); },
    setInterval: (fn, ms) => { const id = ++seq; list.set(id, { fn, at: now + ms, every: ms }); return id; },
    clearInterval: (id) => { list.delete(id); },
    running: () => [...list.values()].filter((t) => t.every).length,
    async advance(ms, stepMs = 10) {
      const end = now + ms;
      while (now < end) {
        now = Math.min(end, now + stepMs);
        for (const [id, t] of [...list]) {
          if (!list.has(id) || t.at > now) continue;
          if (t.every) t.at += t.every; else list.delete(id);
          t.fn();
        }
        for (let i = 0; i < 8; i++) await Promise.resolve();
      }
    },
  };
  return api;
}
/* two ends of a line that delivers on the next microtask */
function linkPair() {
  const mk = () => ({ open: true, onopen: () => {}, onmessage: () => {}, onclose: () => {}, sent: 0, other: null, cut: false,
    send(text) { if (!this.open || this.cut) return false; this.sent += 1; const o = this.other; Promise.resolve().then(() => { if (o.open) o.onmessage(text); }); return true; },
    close() { if (!this.open) return; this.open = false; this.onclose(true); const o = this.other; if (o.open) { o.open = false; o.onclose(true); } } });
  const a = mk(), b = mk();
  a.other = b; b.other = a;
  return [a, b];
}
/* a pair of fake RTCPeerConnections that find each other through the sdp text */
function fakeRTC() {
  const byId = new Map();
  let seq = 0;
  return class FakePC {
    constructor() { this.id = `pc${++seq}`; byId.set(this.id, this); this.iceGatheringState = 'new'; this.connectionState = 'new'; this.localDescription = null; this.ch = null; }
    createDataChannel() { this.ch = { send: (t) => { const o = this.remote.ch; Promise.resolve().then(() => o.onmessage && o.onmessage({ data: t })); }, close: () => {} }; return this.ch; }
    async createOffer() { return { type: 'offer', sdp: `offer:${this.id}` }; }
    async createAnswer() { return { type: 'answer', sdp: `answer:${this.id}` }; }
    async setLocalDescription(d) { this.localDescription = d; this.iceGatheringState = 'complete'; }
    async setRemoteDescription(d) {
      this.remote = byId.get(String(d.sdp).split(':')[1]);
      if (!this.remote) throw new Error('unknown peer');
      if (d.type === 'offer') {
        this.ch = { send: (t) => { const o = this.remote.ch; Promise.resolve().then(() => o.onmessage && o.onmessage({ data: t })); }, close: () => {} };
        Promise.resolve().then(() => this.ondatachannel && this.ondatachannel({ channel: this.ch }));
      } else {
        // the answer arrived: both ends open
        Promise.resolve().then(() => { this.remote.ch.onopen && this.remote.ch.onopen(); this.ch.onopen && this.ch.onopen(); });
      }
    }
    close() { this.connectionState = 'closed'; }
  };
}

await test('liveTeam: seven players in the formation slots, strange input made plain', () => {
  const t = liveTeam({ formation: '312', name: '<b>이름</b> 아주아주아주아주 긴 이름이에요', players: [{ id: 'a', name: '김\u0000규<승', ovr: 999 }, null, { ovr: 'x' }] });
  assert.equal(t.formation, '312');
  assert.equal(t.players.length, N);
  assert.deepEqual(t.players.map((p) => p.pos), ['FW', 'FW', 'MF', 'DF', 'DF', 'DF', 'GK']);
  assert.equal(t.players[0].ovr, 124);
  assert.equal(t.players[0].name, '김 규 승');
  assert.equal(t.players[1].ovr, 70);
  assert.ok(!/[<>]/.test(t.name) && Array.from(t.name).length <= 16);
  assert.equal(liveTeam(null).formation, '231');
  assert.equal(cleanLabel('  a\u200bb  '), 'a b');
});

await test('a new match: everybody in their own half, the home forward on the ball', () => {
  const st = createMatch({ home: team(), away: team(85, '222'), seed: 5 });
  assert.equal(st.players.length, N * 2);
  for (const p of st.players) assert.ok(p.side === 0 ? p.x <= FIELD.w / 2 : p.x >= FIELD.w / 2, 'own half');
  assert.equal(st.ball.owner, 0);
  assert.equal(st.ctl[0], 0);
  assert.equal(st.phase, 'ready');
  run(st, TICK_HZ * 2);
  assert.equal(st.phase, 'play');
  assert.ok(JSON.parse(JSON.stringify(st)), 'plain data');
});

await test('the stick moves only my player; a pass goes to a team-mate; a shot leaves the foot', () => {
  const st = createMatch({ home: team(), away: team(), seed: 9 });
  run(st, TICK_HZ * 2);
  const x0 = st.players[0].x;
  const others = st.players.slice(1, N).map((p) => [p.x, p.y]);
  run(st, S30(15), [{ mx: 1, my: 0, a: 0, b: 0 }, {}]);
  assert.ok(st.players[0].x > x0 + 1, 'my player ran to the right');
  assert.equal(st.ball.owner, 0, 'and kept the ball');
  // a pass backwards (the stick points at my own goal)
  press(st, [{ mx: -1, my: 0, a: 1, b: 0 }, {}]);
  assert.equal(st.ball.owner, -1);
  assert.ok(st.ball.to > 0 && st.ball.to < N, 'meant for a team-mate');
  assert.equal(st.ctl[0], st.ball.to, 'whom I now steer');
  assert.equal(lastEv(st), 'pass');
  const to = st.ball.to;
  run(st, TICK_HZ * 2, [{ mx: 0, my: 0, a: 1, b: 0 }, {}]);
  assert.equal(st.ball.owner, to, 'he ran to it and took it');
  // the same counter again is no new press
  const before = st.ev.n;
  run(st, S30(5), [{ mx: 0, my: 0, a: 1, b: 0 }, {}]);
  assert.equal(st.ev.n, before);
  // a shot
  press(st, [{ mx: 1, my: 0, a: 1, b: 1 }, {}]);
  assert.equal(lastEv(st), 'shot');
  assert.ok(st.ball.vx > 20, 'towards the goal on the right');
  assert.ok(Math.hypot(st.ball.vx, st.ball.vy) >= 26, 'a hard shot');
  assert.ok(others.length === N - 1);
});

await test('스루 패스: the stick forward at a team-mate ahead with space in front of him sends the ball into that space', () => {
  const st = createMatch({ home: team(), away: team(), seed: 12 });
  run(st, TICK_HZ * 2);
  // my midfielder has the ball, a forward stands ahead of him, the others' players are far away
  for (const p of st.players) if (p.side === 1) { p.x = FIELD.w - 3; p.y = 3 + p.slot * 2; }
  const mid = 2, fw = 0;
  Object.assign(st.players[mid], { x: 40, y: MY, vx: 0, vy: 0 });
  Object.assign(st.players[fw], { x: 55, y: 30, vx: 0, vy: 0 });
  for (let i = 1; i < N; i++) if (i !== mid) Object.assign(st.players[i], { x: 15, y: 10 + i * 8 });
  Object.assign(st.ball, { owner: mid, x: 41, y: MY });
  st.ctl[0] = mid;
  step(st, [{ mx: 1, my: -0.2, a: 0, b: 0 }, {}]);
  press(st, [{ mx: 1, my: -0.2, a: 1, b: 0 }, {}]);
  assert.equal(lastEv(st), 'through');
  assert.equal(st.ball.to, fw);
  assert.equal(st.ctl[0], fw, 'I steer the runner now');
  // the ball is aimed in front of the forward, not at his feet: he stands, so it is some 7 m, a little to the middle
  const t = (61.9 - st.ball.x) / st.ball.vx, at = st.ball.y + st.ball.vy * t;
  assert.ok(t > 0 && Math.abs(at - 31.4) < 2, `towards the space ahead of him (${at.toFixed(2)})`);
  run(st, TICK_HZ * 2, [{ mx: 0, my: 0, a: 1, b: 0 }, {}]);
  assert.equal(st.ball.owner, fw, 'he ran onto it');
  assert.ok(st.players[fw].x > 55.5, `further up the pitch than he stood (${st.players[fw].x.toFixed(1)})`);
  // backwards it is an ordinary pass
  const st2 = createMatch({ home: team(), away: team(), seed: 12 });
  run(st2, TICK_HZ * 2);
  run(st2, S30(2), [{ mx: -1, my: 0, a: 0, b: 0 }, {}]);
  press(st2, [{ mx: -1, my: 0, a: 1, b: 0 }, {}]);
  assert.equal(lastEv(st2), 'pass');
});

await test('a ball over the goal line between the posts is a goal; the other side kicks off; the boards send it back', () => {
  const st = createMatch({ home: team(), away: team(), seed: 3 });
  run(st, TICK_HZ * 2);
  // put the ball in front of the away goal, nobody near, rolling in
  for (const p of st.players) { p.x = p.side === 0 ? 20 : 30; p.y = 5 + p.slot * 2; }
  Object.assign(st.ball, { x: FIELD.w - 1, y: MY, vx: 20, vy: 0, owner: -1, to: -1, last: 2, kick: 2, no: -1 });
  run(st, S30(5));
  assert.deepEqual(st.score, [1, 0]);
  assert.equal(st.phase, 'goal');
  assert.deepEqual(st.goals[0], { side: 0, slot: 2, minute: minuteOf(st.clock) });
  for (let i = 0; i < TICK_HZ * 18 && st.ball.owner < 0; i++) step(st, []);   // (the celebration and its replays come first: 13.8 s since 2026-12-26)
  assert.equal(st.ball.owner, N, 'the away forward kicks off');
  for (let i = 0; i < TICK_HZ * 6 && (st.phase !== 'play' || st.ko > 0); i++) step(st, []);
  assert.equal(st.phase, 'play');
  // beside the goal: it comes back
  for (const p of st.players) { p.x = 50; p.y = 60; }
  Object.assign(st.ball, { x: 1, y: 10, vx: -20, vy: 0, owner: -1, to: -1, last: N, kick: N, shot: N, shotT: 60, no: -1 });
  run(st, S30(6));
  assert.deepEqual(st.score, [1, 0]);
  assert.ok(st.ball.x > 0 && st.ball.vx > 0, 'bounced');
  assert.equal(lastEv(st), 'miss', 'a shot past the goal is a miss');
  // 골대 (2026-12-22, round since 2026-12-23: tests/live-ball.test.js): full on the post it comes straight back
  for (const p of st.players) { p.x = 50; p.y = 60; }
  Object.assign(st.ball, { x: 1, y: FIELD.gy0 - FRAME_R, vx: -20, vy: 0, owner: -1, to: -1, last: N, kick: N, shot: N, shotT: 60, no: -1 });
  run(st, S30(6));
  assert.deepEqual(st.score, [1, 0], 'the post is no goal');
  assert.equal(lastEv(st), 'post');
  assert.ok(st.ball.vx > 20 * 0.6 && Math.abs(st.ball.vy) < 0.5, 'back into play');
  assert.ok(SHAKE.post > 0 && SHAKE.post < SHAKE.goal);
  // an own goal: a home player (slot 3) plays it into his own net; it counts for the away side and names him
  for (const p of st.players) { p.x = 50; p.y = 60; }
  Object.assign(st.ball, { x: 1, y: MY, vx: -20, vy: 0, owner: -1, to: -1, last: 3, kick: 3, shot: -1, no: -1 });
  run(st, S30(6));
  assert.deepEqual(st.score, [1, 1]);
  assert.equal(st.goals[1].side, 1);
  assert.equal(st.goals[1].slot, -4);
  assert.equal(lastEv(st), 'own');
  // a shot that comes off a defender on its way in is still the shooter's goal
  for (let i = 0; i < TICK_HZ * 20 && (st.phase !== 'play' || st.ko > 0); i++) step(st, []);
  for (const p of st.players) { p.x = 50; p.y = 60; }
  Object.assign(st.ball, { x: FIELD.w - 1, y: MY, vx: 20, vy: 0, owner: -1, to: -1, last: N + 4, kick: 1, shot: 1, shotT: 60, no: -1 });
  run(st, S30(5));
  assert.deepEqual(st.score, [2, 1]);
  assert.equal(st.goals[2].slot, 1);
});

await test('a tackle can win the ball; the same seed and inputs give the same match', () => {
  let won = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const st = createMatch({ home: team(), away: team(), seed });
    run(st, TICK_HZ * 2);
    const c = st.ctl[1];
    st.players[c].x = st.ball.x + 1.2; st.players[c].y = st.ball.y;
    // the stick is held (a steered player whose stick is at rest would press and tackle by himself)
    step(st, [{ mx: 0, my: 1, a: 0, b: 0 }, { mx: -1, my: 0, a: 0, b: 0 }]);
    st.players[c].x = st.ball.x + 1.2; st.players[c].y = st.ball.y;
    step(st, [{ mx: 0, my: 1, a: 0, b: 0 }, { mx: -1, my: 0, a: 1, b: 0 }]);
    if (st.ball.owner === c) won += 1;
  }
  assert.ok(won >= 10 && won <= 27, `some tackles win, some do not (${won}/30)`);
  const play = () => { const st = createMatch({ home: team(90), away: team(80, '312'), seed: 77, ai: [true, true] }); run(st, S30(2000)); return JSON.stringify(snapOf(st)); };
  assert.equal(play(), play());
});

await test('players do not flick round: nobody turns more than a little in one tick unless he kicks the ball', () => {
  const st = createMatch({ home: team(85), away: team(85, '312'), seed: 99, ai: [true, true] });
  let flips = 0, kicks = 0, n = 0;
  let prev = st.players.map((p) => [p.dx, p.dy]);
  for (let t = 0; t < S30(2400); t++) {
    step(st);
    for (const e of st.ev.list) if (e.n > n) { n = e.n; if (PASSES.includes(e.name) || SHOTS.includes(e.name)) kicks += 1; }
    if (st.phase === 'play') st.players.forEach((p, i) => { if (p.dx * prev[i][0] + p.dy * prev[i][1] < 0.5) flips += 1; });
    prev = st.players.map((p) => [p.dx, p.dy]);
  }
  assert.ok(flips <= kicks, `sharp turns ${flips}, kicks ${kicks}`);
});

await test('defence: the line stays behind the ball, a team-mate presses and tackles by himself, the ball does not slow its carrier', () => {
  // computer against computer: how often is every defender of the defending side in front of the ball in his own half?
  let open = 0, seen = 0;
  for (const seed of [3, 17, 91]) {
    const st = createMatch({ home: team(85), away: team(85), seed, ai: [true, true] });
    for (let t = 0; t < S30(3000); t++) {
      step(st);
      if (st.phase !== 'play' || st.ball.owner < 0) continue;
      const side = 1 - st.players[st.ball.owner].side;
      const fwd = (x) => (side === 0 ? x : FIELD.w - x);
      if (fwd(st.ball.x) > FIELD.w / 2 || fwd(st.ball.x) < 14) continue;
      seen += 1;
      const dfs = st.players.filter((p) => p.side === side && p.pos === 'DF');
      if (dfs.every((p) => fwd(p.x) > fwd(st.ball.x) + 1)) open += 1;
    }
  }
  assert.ok(seen > 500, `enough moments (${seen})`);
  assert.ok(open / seen < 0.12, `the space behind is rarely open (${open} of ${seen})`);
  // the players a side does not steer win the ball back by themselves, with a tackle or out of a pass, while the hand lies still
  let won = 0;
  for (const seed of [8, 21, 55, 89]) {
    const st = createMatch({ home: team(85), away: team(85), seed, ai: [false, true] });
    let n = 0;
    while (st.phase !== 'over') {
      const ctl = st.ctl[0];
      step(st, [{ mx: 0, my: 0 }, {}]);
      for (const e of st.ev.list) if (e.n > n) { n = e.n; if ((e.name === 'steal' || (e.name === 'touch' && e.other >= N)) && e.actor < N && e.actor !== ctl) won += 1; }
    }
  }
  assert.ok(won >= 4, `team-mates won the ball by themselves (${won} times in four matches)`);
  // with the ball he runs at his full speed (7.1 m/s at OVR 85; nine tenths of it before)
  const m = createMatch({ home: team(85), away: team(85), seed: 2 });
  run(m, TICK_HZ * 2);
  for (const p of m.players) if (p.side === 1) { p.x = FIELD.w - 2; p.y = 2 + p.slot; }
  const x0 = m.players[0].x;
  run(m, TICK_HZ, [{ mx: 1, my: 0, a: 0, b: 0 }, {}]);
  assert.equal(m.ball.owner, 0);
  assert.ok(m.players[0].x - x0 > 6.3, `one second with the ball: ${(m.players[0].x - x0).toFixed(2)} m`);
});

await test('computer against computer: matches end, goals happen, the better team wins more', () => {
  let goals = 0, strong = 0, weak = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const st = createMatch({ home: team(112), away: team(74), seed: seed * 101, ai: [true, true] });
    let guard = 0;
    while (st.phase !== 'over' && guard++ < MATCH_TICKS * 3) step(st);
    assert.equal(st.phase, 'over');
    assert.equal(st.clock, MATCH_TICKS);
    for (const p of st.players) assert.ok(Number.isFinite(p.x) && p.x >= 0 && p.x <= FIELD.w && p.y >= 0 && p.y <= FIELD.h);
    goals += st.score[0] + st.score[1];
    if (st.score[0] > st.score[1]) strong += 1;
    if (st.score[0] < st.score[1]) weak += 1;
  }
  assert.ok(goals >= 8, `goals happen (${goals} in 16 matches)`);
  assert.ok(strong > weak, `the better team wins more (${strong} against ${weak})`);
});

await test('the picture of a state: small, checked on arrival, mixed for the screen, turned into a result', () => {
  const st = createMatch({ home: team(), away: team(), seed: 4, ai: [true, true] });
  run(st, S30(600));
  const s = snapOf(st), f = readSnap(JSON.parse(JSON.stringify(s)));
  {
    // small on average (2026-12-23: one moment was looked at before, and that one may have five events and four men in an act)
    const m = createMatch({ home: team(), away: team(), seed: 4, ai: [true, true] });
    let sum = 0, many = 0;
    while (m.phase !== 'over') { step(m, []); if (m.tick % 60 === 0) { sum += JSON.stringify(snapOf(m)).length; many += 1; } }
    assert.ok(sum / many < 400, `small (${(sum / many).toFixed(0)} letters)`);
  }
  assert.deepEqual(f.players.map((p) => [Math.round(p.x * 100), Math.round(p.y * 100)]), st.players.map((p) => [Math.round(p.x * 100), Math.round(p.y * 100)]), 'to the centimetre');
  assert.equal(readSnap({ ...s, p: s.p.slice(2) }), null);
  assert.equal(readSnap({ ...s, b: ['x', 0, 0] }), null);
  assert.equal(readSnap(null), null);
  assert.equal(readSnap({ ...s, ph: 'weird' }), null);
  assert.equal(readSnap({ ...s, h: s.h.slice(1) }), null);
  const later = { ...f, tick: f.tick + 2, players: f.players.map((p) => ({ ...p, x: p.x + 0.1 })), ball: { ...f.ball, x: f.ball.x + 0.1 } };
  const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why || ''} ${a} ${b}`);
  near(mixFrames(f, later, 0.5).players[0].x, f.players[0].x + 0.05);
  assert.equal(mixFrames(f, { ...later, ball: { ...f.ball, x: f.ball.x + 50 } }, 0.5).ball.x, f.ball.x + 50, 'a jump is not slid through');
  near(mixFrames(f, later, 1.3).players[0].x, f.players[0].x + 0.1, 'never past the later picture unless asked');
  near(mixFrames(f, later, 1.3, 1.35).players[0].x, f.players[0].x + 0.13, 'a late picture: the movement is carried on a little');
  const r = liveResult([team(85, '231', '가'), team(85, '231', '나')], [2, 1], [[0, 0, 12], [1, 3, 40], [0, -3, 88]], 1);
  assert.deepEqual([r.gf, r.ga], [1, 2]);
  assert.deepEqual(r.scorers.map((g) => [g.team, g.name, g.minute]), [['OP', '선수0', 12], ['DT', '선수3', 40], ['OP', '자책골 선수2', 88]]);
});

await test('call items: only known shapes pass', () => {
  assert.deepEqual(cleanCall({ y: 'inv', m: 'abcdefgh12', name: ' 지환 ', pw: 91.4, extra: 1 }), { y: 'inv', m: 'abcdefgh12', name: '지환', pw: 91, f: 0, b: 0 });
  // a 코인 내기 names its stake: a whole number of coins, never below 0 or above BET_MAX
  assert.deepEqual([5000, 5000.9, '10000', -5, 'x', 1e12, undefined].map((b) => cleanCall({ y: 'inv', m: 'abcdefgh12', name: 'a', pw: 1, b }).b), [5000, 5000, 10000, 0, 0, BET_MAX, 0]);
  assert.equal(cleanCall({ y: 'no', m: 'abcdefgh12', why: 'poor' }).why, 'poor');
  assert.ok(BET_CHOICES[0] === 0 && BET_CHOICES.every((n, i) => i === 0 || n > BET_CHOICES[i - 1]), 'no stake first, then rising amounts');
  // a 친선 경기 says so with f: 1 (true is read the same); anything else is an ordinary 대전
  assert.equal(cleanCall({ y: 'inv', m: 'abcdefgh12', name: 'a', pw: 1, f: 1 }).f, 1);
  assert.equal(cleanCall({ y: 'inv', m: 'abcdefgh12', name: 'a', pw: 1, f: true }).f, 1);
  assert.equal(cleanCall({ y: 'inv', m: 'abcdefgh12', name: 'a', pw: 1, f: 'yes' }).f, 0);
  assert.equal(cleanCall({ y: 'acc', m: 'abcdefgh12' }), null);
  assert.equal(cleanCall({ y: 'acc', m: 'abcdefgh12', sdp: 'x'.repeat(SDP_MAX + 1) }), null);
  assert.equal(cleanCall({ y: 'zzz', m: 'abcdefgh12' }), null);
  assert.equal(cleanCall({ y: 'no', m: 'short' }), null);
  assert.deepEqual(cleanCall({ y: 'no', m: 'abcdefgh12', why: 'evil' }), { y: 'no', m: 'abcdefgh12', why: '' });
});

/* two browsers and the 우편함 between them */
function twoCallers(timers, { rtc = fakeRTC(), deliver = true } = {}) {
  const box = { A: null, B: null };
  const mk = (me, other) => createCalls({
    timers, makePeer: () => createPeer({ RTC: rtc, timers }),
    send: async (to, body) => { if (!deliver) return true; Promise.resolve().then(() => box[to].receive(me, JSON.parse(JSON.stringify(body)))); return true; },
  });
  box.A = mk('A', 'B'); box.B = mk('B', 'A');
  return box;
}

await test('a call: asked, accepted, and the two ends can talk', async () => {
  const timers = fakeTimers();
  const { A, B } = twoCallers(timers);
  let seen = null;
  B.onInvite = (inv) => { seen = inv; };
  const call = A.invite('B', { name: '지환', pw: 90 });
  await timers.advance(50);
  assert.ok(seen && seen.from === 'A' && seen.name === '지환' && seen.pw === 90);
  assert.equal(seen.f, 0, 'an ordinary 대전, not a 친선 경기');
  assert.ok(A.busy() && B.busy());
  const accepted = seen.accept();
  await timers.advance(200);
  const [ra, rb] = await Promise.all([call.done, accepted]);
  assert.ok(ra.ok && rb.ok, JSON.stringify([ra.reason, rb.reason]));
  assert.ok(!A.busy() && !B.busy());
  let got = '';
  rb.link.onmessage = (t) => { got = t; };
  assert.equal(ra.link.send('안녕'), true);
  await timers.advance(20);
  assert.equal(got, '안녕');
});

await test('a call for a 친선 경기 carries its mark to the other browser', async () => {
  const timers = fakeTimers();
  const { A, B } = twoCallers(timers);
  let seen = null;
  B.onInvite = (inv) => { seen = inv; inv.decline(); };
  const call = A.invite('B', { name: '지환', pw: 90, f: 1 });
  await timers.advance(50);
  assert.equal(seen.f, 1);
  assert.deepEqual(await call.done, { ok: false, reason: 'declined' });
});

await test('a call: declined, unanswered, taken back, busy, and a browser without WebRTC', async () => {
  let timers = fakeTimers();
  let pair = twoCallers(timers);
  pair.B.onInvite = (inv) => inv.decline();
  let r = pair.A.invite('B', {});
  await timers.advance(50);
  assert.deepEqual(await r.done, { ok: false, reason: 'declined' });
  assert.ok(!pair.A.busy() && !pair.B.busy());

  // nobody answers
  timers = fakeTimers();
  pair = twoCallers(timers);
  let gone = false;
  pair.B.onInvite = (inv) => { inv.onGone(() => { gone = true; }); };
  r = pair.A.invite('B', {});
  await timers.advance(CALL_WAIT_MS + 1000, 250);
  assert.deepEqual(await r.done, { ok: false, reason: 'timeout' });
  assert.equal(gone, true, 'the asked browser is told that it is over');
  assert.ok(!pair.B.busy());

  // taken back
  timers = fakeTimers();
  pair = twoCallers(timers);
  gone = false;
  pair.B.onInvite = (inv) => { inv.onGone(() => { gone = true; }); };
  r = pair.A.invite('B', {});
  await timers.advance(50);
  r.cancel();
  await timers.advance(50);
  assert.deepEqual(await r.done, { ok: false, reason: 'cancel' });
  assert.equal(gone, true);

  // a second invitation while one is open
  timers = fakeTimers();
  pair = twoCallers(timers);
  pair.B.onInvite = () => {};
  pair.A.invite('B', {});
  await timers.advance(50);
  const box2 = createCalls({ timers, send: async (to, body) => { Promise.resolve().then(() => pair[to].receive('C', body)); return true; } });
  pair.C = box2;
  const r2 = box2.invite('B', {});
  await timers.advance(50);
  assert.deepEqual(await r2.done, { ok: false, reason: 'busy' });

  // no WebRTC in the asked browser
  timers = fakeTimers();
  const box = { A: null, B: null };
  box.A = createCalls({ timers, makePeer: () => createPeer({ RTC: fakeRTC(), timers }), send: async (to, body) => { Promise.resolve().then(() => box[to].receive('A', body)); return true; } });
  box.B = createCalls({ timers, makePeer: () => createPeer({ RTC: undefined, timers }), send: async (to, body) => { Promise.resolve().then(() => box[to].receive('B', body)); return true; } });
  let inv = null;
  box.B.onInvite = (i) => { inv = i; };
  r = box.A.invite('B', {});
  await timers.advance(50);
  const acc = inv.accept();
  await timers.advance(50);
  assert.deepEqual(await acc, { ok: false, reason: 'nolink', why: 'nortc' }, 'this browser has no WebRTC');
  assert.deepEqual(await r.done, { ok: false, reason: 'nolink', why: 'peer' }, 'the caller hears that the other end could not');
});

await test('the kick-off always goes back (2026-12-20, "킥오프시 무조건 뒤로 보내게"): whatever is pressed, the ball goes to a team-mate behind the kicker, who is steered from then on', () => {
  for (const kick of [0, 1]) {
    for (const press of [{ mx: 1, my: 0, a: 1, b: 0 }, { mx: 1, my: 0, a: 0, b: 1, p: 100 }, { mx: 1, my: 0, a: 0, b: 0, c: 1 }, {}]) {
      const st = createMatchKo({ home: team(85), away: team(85), seed: 31, kick });
      const k = kick * N;
      const sgn = kick === 0 ? 1 : -1;
      assert.equal(st.ball.owner, k, 'the kicker stands on the ball');
      let n = 0;
      // the same keys held from before the whistle to after it
      const ins = kick === 0 ? [press, {}] : [{}, press];
      while (st.ball.owner === k && n++ < 200) step(st, ins);
      assert.equal(st.ball.owner, -1, 'the ball is on its way');
      assert.ok(sgn * st.ball.vx < -5, `it goes back (${st.ball.vx.toFixed(1)})`);
      assert.equal(st.ball.shot, -1, 'never a shot');
      const to = st.ball.to;
      assert.ok(to >= k && to < k + N && to !== k, 'to a team-mate');
      assert.notEqual(st.players[to].pos, 'GK');
      assert.ok(sgn * (st.players[to].x - st.players[k].x) < -2, 'who stands behind the kicker');
      assert.equal(st.ctl[kick], to, 'he is the one I steer now');
      assert.equal(lastEv(st), 'pass');
      let m = 0;
      while (st.ball.owner < 0 && m++ < S30(90)) step(st, [{}, {}]);
      assert.equal(st.ball.owner, to, 'and it reaches him');
      assert.equal(st.score[0] + st.score[1], 0);
    }
  }
  // after a goal too
  let backs = 0, kos = 0;
  for (let seed = 4; seed < 10; seed++) {   // (a match may well end without a goal)
    const st = createMatchKo({ home: team(85), away: team(85), seed, ai: [true, true] });
    for (let t = 0; t < S30(6000) && st.phase !== 'over'; t++) {
      const was = st.phase;
      step(st);
      if (was === 'ready' && st.phase === 'play') {
        kos += 1;
        const k = st.ball.owner;
        const sgn = k < N ? 1 : -1;
        for (let i = 0; i < S30(12) && st.ball.owner === k; i++) step(st);
        if (st.ball.owner === -1 && sgn * st.ball.vx < 0) backs += 1;
      }
    }
  }
  assert.ok(kos >= 8, `more than one kick-off in most matches (${kos} in six)`);
  assert.equal(backs, kos, 'every kick-off went back');
});

await test('the side that kicks off at the start is a coin toss (2026-12-20, "시작 킥오프를 진짜 랜덤으로 정하게")', async () => {
  assert.equal(kickSide(0), 0);
  assert.equal(kickSide(1), 1);
  let ones = 0;
  for (let i = 0; i < 400; i++) { const k = kickSide(); assert.ok(k === 0 || k === 1); ones += k; }
  assert.ok(ones > 140 && ones < 260, `about half each (${ones} of 400)`);
  // a match over the line starts with either side, and both browsers see the same kicker
  const seen = new Set();
  for (let i = 0; i < 24 && seen.size < 2; i++) {
    const timers = fakeTimers();
    const s = twoSessions(timers, { seed: 50 + i });
    await timers.advance(400);
    assert.ok(s.guest.last, 'the guest has a picture');
    const o = s.guest.last.ball.owner;
    assert.ok(o === 0 || o === N, `a forward stands on the ball (${o})`);
    seen.add(o);
    s.h.leave();
    await timers.advance(100);
  }
  assert.equal(seen.size, 2, 'both sides get the kick-off over a few matches');
});

await test('OVR counts for more (2026-12-20, "능력치에 따라 차이 더 크게"): the wider slopes, and the stronger side of two computer teams wins nearly always', () => {
  assert.deepEqual(OVR_FX, { top: 110, runMin: 8.4, runSpan: 4, thruErr: 0.0016, passErr: 0.002, shotErr: 0.0015, shotSpeed: 0.2, tackle: 0.017, steal: 0.0017, save: 0.009, touch: 0.015 });
  const flat = (ovr, name) => ({ name, formation: '231', players: ['FW', 'MF', 'MF', 'MF', 'DF', 'DF', 'GK'].map((pos, i) => ({ id: `${name}${i}`, name: `${name}${i}`, pos, ovr })) });
  const none = { mx: 0, my: 0, a: 0, b: 0, c: 0, p: SHOT_POWER };
  const play = (a, b, n) => {
    let w = 0, l = 0, gf = 0, ga = 0;
    for (let k = 0; k < n; k++) {
      const sw = k & 1;   // the sides change every match: the home side means nothing
      const st = createMatch({ home: flat(sw ? b : a, 'h'), away: flat(sw ? a : b, 'w'), seed: 300 + k, ai: [true, true], kick: k & 1 });
      for (let g = 0; st.phase !== 'over' && g < 20000; g++) step(st, [none, none]);
      const f = st.score[sw ? 1 : 0], x = st.score[sw ? 0 : 1];
      gf += f; ga += x; if (f > x) w += 1; else if (f < x) l += 1;
    }
    return { w, l, gf, ga };
  };
  const strong = play(95, 80, 48);
  assert.ok(strong.w >= 37 && strong.l <= 4, `OVR 95 beats OVR 80 nearly always (${JSON.stringify(strong)})`);
  assert.ok(strong.gf > strong.ga * 2.5, 'and by a clear margin');
  const even = play(85, 85, 24);
  assert.ok(Math.abs(even.w - even.l) <= 10, `equal teams stay even (${JSON.stringify(even)})`);
});

/* why a line did not open (2026-12-20, the user's "상대와 연결하는 중이에요 뜨고 연결 안되는 문제") */
const CAND = {
  host: 'a=candidate:1 1 udp 2122260223 0f3c.local 50001 typ host generation 0',
  srflx: 'a=candidate:2 1 udp 1686052607 203.0.113.7 50002 typ srflx raddr 0.0.0.0 rport 0 generation 0',
};
const sdpWith = (id, ...kinds) => `v=0:${id}:\r\n${kinds.map((k) => CAND[k]).join('\r\n')}\r\n`;

await test('a failed line says why: no way out here, none there, no STUN answer, or no way through', () => {
  assert.deepEqual(candidatesOf(sdpWith('x', 'host', 'srflx', 'host')), { host: 2, srflx: 1, relay: 0, n: 3 });
  assert.deepEqual(candidatesOf(null), { host: 0, srflx: 0, relay: 0, n: 0 });
  assert.equal(linkWhy(sdpWith('a'), sdpWith('b', 'host', 'srflx')), 'nocand');
  assert.equal(linkWhy(sdpWith('a', 'host', 'srflx'), sdpWith('b')), 'peercand');
  assert.equal(linkWhy(sdpWith('a', 'host'), sdpWith('b', 'host', 'srflx')), 'nostun');
  assert.equal(linkWhy(sdpWith('a', 'host', 'srflx'), sdpWith('b', 'host')), 'nostun');
  assert.equal(linkWhy(sdpWith('a', 'host', 'srflx'), sdpWith('b', 'host', 'srflx')), 'noroute');
  assert.ok(ICE_SERVERS.length >= 2 && ICE_SERVERS.every((x) => [].concat(x.urls).every((u) => /^stun:/.test(u))), 'STUN only: no relay of somebody else is used');
});

/* a pair of browsers whose descriptions name the given ways and whose channel never opens */
function deafRTC(kindsOf, { slow = false } = {}) {
  const byId = new Map();
  let seq = 0;
  return class DeafPC {
    constructor() { this.id = `pc${++seq}`; byId.set(this.id, this); this.iceGatheringState = 'new'; this.connectionState = 'new'; this.localDescription = null; }
    createDataChannel() { return { send() {}, close() {} }; }
    async createOffer() { return { type: 'offer', sdp: sdpWith(this.id, ...kindsOf('offer')) }; }
    async createAnswer() { return { type: 'answer', sdp: sdpWith(this.id, ...kindsOf('answer')) }; }
    async setLocalDescription(d) { this.localDescription = d; this.iceGatheringState = slow ? 'gathering' : 'complete'; }
    async setRemoteDescription(d) { if (!byId.get(String(d.sdp).split(':')[1])) throw new Error('unknown peer'); }
    close() { this.connectionState = 'closed'; }
  };
}

await test('a call whose line never opens ends as nolink with the reason on both ends', async () => {
  for (const [kinds, why] of [[() => ['host', 'srflx'], 'noroute'], [() => ['host'], 'nostun'], [(t) => (t === 'offer' ? [] : ['host', 'srflx']), null]]) {
    const timers = fakeTimers();
    const { A, B } = twoCallers(timers, { rtc: deafRTC(kinds) });
    let seen = null;
    B.onInvite = (inv) => { seen = inv; };
    const call = A.invite('B', {});
    await timers.advance(50);
    const acc = seen.accept();
    await timers.advance(LINK_WAIT_MS + 2000, 250);
    const [ra, rb] = await Promise.all([call.done, acc]);
    assert.equal(ra.reason, 'nolink'); assert.equal(rb.reason, 'nolink');
    if (why) { assert.equal(ra.why, why); assert.equal(rb.why, why); }
    else { assert.equal(rb.why, 'nocand', 'the asked browser found no way out'); assert.equal(ra.why, 'peercand', 'the caller sees that the other found none'); }
    assert.ok(!A.busy() && !B.busy());
  }
});

await test('the description waits a little longer for a public address before it goes out without one', async () => {
  const timed = async (kinds) => {
    const timers = fakeTimers();
    const peer = createPeer({ RTC: deafRTC(() => kinds, { slow: true }), timers });
    let at = -1; const t0 = timers.now();
    peer.offer().then(() => { at = timers.now() - t0; });
    await timers.advance(8000, 100);
    return at;
  };
  const withPublic = await timed(['host', 'srflx']);
  const without = await timed(['host']);
  assert.ok(withPublic >= 2400 && withPublic <= 2700, `sent after the first wait when a public address is known (${withPublic})`);
  assert.ok(without >= 4900 && without <= 5300, `and after the longer wait when none came (${without})`);
});

function twoSessions(timers, { seed = 11 } = {}) {
  const [la, lb] = linkPair();
  const out = { host: { snaps: 0, start: null, end: null }, guest: { snaps: 0, start: null, end: null, last: null }, la, lb };
  out.h = createSession({ role: 'host', link: la, team: team(90, '231', '홈'), name: '호스트', seed, timers,
    onStart: (x) => { out.host.start = x; }, onFrame: () => { out.host.snaps += 1; }, onEnd: (r) => { out.host.end = r; } });
  out.g = createSession({ role: 'guest', link: lb, team: team(88, '312', '원정'), name: '게스트', timers,
    onStart: (x) => { out.guest.start = x; }, onFrame: (s) => { out.guest.snaps += 1; out.guest.last = s; }, onEnd: (r) => { out.guest.end = r; } });
  return out;
}

await test('a match over the line: both start, the guest sees pictures, its presses reach the host', async () => {
  const timers = fakeTimers();
  const s = twoSessions(timers);
  await timers.advance(100);
  assert.ok(s.host.start && s.guest.start);
  assert.equal(s.host.start.me, 0);
  assert.equal(s.guest.start.me, 1);
  assert.deepEqual(s.guest.start.names, ['호스트', '게스트']);
  assert.equal(s.guest.start.teams[1].formation, '312');
  await timers.advance(3000, 11);
  assert.ok(s.host.snaps > 60, `the host draws every tick (${s.host.snaps})`);
  assert.ok(s.host.snaps > 2.7 * TICK_HZ * 0.9, `sixty steps a second (${s.host.snaps} in about 3 s)`);
  assert.ok(s.guest.snaps > s.host.snaps * 0.95, `and the guest gets every one of them (${s.guest.snaps} of ${s.host.snaps})`);
  assert.equal(s.guest.last.phase, 'ready', 'the teams walk out');
  await timers.advance((STOPS.start - 1) * 1000, 11);
  assert.equal(s.guest.last.phase, 'play');
  // the guest runs to the left: its steered player moves left on the host's pitch
  const c = s.guest.last.ctl[1];
  const x0 = s.guest.last.players[c].x;
  s.g.setInput({ mx: -1, my: 0, a: 0, b: 0 });
  await timers.advance(1500, 11);
  const c2 = s.guest.last.ctl[1];
  assert.ok(c2 !== c || s.guest.last.players[c].x < x0 - 0.2, 'moved');
});

await test('a match over the line: full time gives both the same score; leaving and a broken line are told apart', async () => {
  let timers = fakeTimers();
  let s = twoSessions(timers, { seed: 5 });
  await timers.advance(100);
  // play it to the end quickly: big steps of time, the host catches up five ticks a turn
  for (let i = 0; i < 400 && !s.host.end; i++) await timers.advance(2000, 20);
  assert.ok(s.host.end && s.guest.end, 'both ended');
  assert.equal(s.host.end.reason, 'full');
  assert.equal(s.guest.end.reason, 'full');
  assert.deepEqual(s.host.end.score, s.guest.end.score);
  assert.deepEqual(s.host.end.goals, s.guest.end.goals);
  assert.equal(s.host.end.started, true);

  timers = fakeTimers();
  s = twoSessions(timers);
  await timers.advance(1000, 11);
  s.g.leave();
  await timers.advance(100);
  assert.equal(s.guest.end.reason, 'quit');
  assert.equal(s.host.end.reason, 'left');

  timers = fakeTimers();
  s = twoSessions(timers);
  await timers.advance(1000, 11);
  s.la.cut = true; s.lb.cut = true;   // the line goes silent
  await timers.advance(LOST_MS + 1500, 50);
  assert.equal(s.host.end.reason, 'lost');
  assert.equal(s.guest.end.reason, 'lost');

  // the other browser runs another version of the game: no match, and both are told why
  timers = fakeTimers();
  {
    const [la, lb] = linkPair();
    let hostEnd = null;
    createSession({ role: 'host', link: la, team: team(), name: 'h', timers, onEnd: (r) => { hostEnd = r; } });
    const got = [];
    lb.onmessage = (t) => got.push(JSON.parse(t));
    lb.send(JSON.stringify({ y: 'hi', v: 1, name: 'old', team: team() }));
    await timers.advance(100);
    assert.equal(hostEnd.reason, 'version');
    assert.equal(hostEnd.started, false);
    assert.ok(got.some((m) => m.y === 'ver'), 'the other side is told');
  }

  // a match that never starts
  timers = fakeTimers();
  const [la] = linkPair();
  let end = null;
  createSession({ role: 'host', link: la, team: team(), name: 'x', timers, onEnd: (r) => { end = r; } });
  await timers.advance(13000, 100);
  assert.equal(end.reason, 'nostart');
  assert.equal(end.started, false);
});

await test('wait: the match kicks off only when both players have pressed 확인, and each side hears who has', async () => {
  const mk = (timers) => {
    const [la, lb] = linkPair();
    const o = { host: { snaps: 0, ready: [], start: null, end: null }, guest: { snaps: 0, ready: [], start: null, end: null } };
    o.h = createSession({ role: 'host', link: la, team: team(90, '231', '홈'), name: '호스트', seed: 5, timers, wait: true,
      onStart: (x) => { o.host.start = x; }, onReady: (r) => o.host.ready.push(r), onFrame: () => { o.host.snaps += 1; }, onEnd: (r) => { o.host.end = r; } });
    o.g = createSession({ role: 'guest', link: lb, team: team(88, '312', '원정'), name: '게스트', timers,
      onStart: (x) => { o.guest.start = x; }, onReady: (r) => o.guest.ready.push(r), onFrame: () => { o.guest.snaps += 1; }, onEnd: (r) => { o.guest.end = r; } });
    return o;
  };
  const lastOf = (a) => a[a.length - 1];
  let timers = fakeTimers();
  let s = mk(timers);
  await timers.advance(2000, 20);
  assert.ok(s.host.start && s.guest.start, 'both screens have the match');
  assert.equal(s.host.snaps, 0, 'but it stands still');
  assert.equal(s.guest.snaps, 0);
  assert.equal(s.h.waiting, true);
  assert.equal(s.g.waiting, true, 'the guest waits on the host\'s word');
  assert.deepEqual(lastOf(s.host.ready), { mine: false, theirs: false, go: false });
  // the guest presses: the host hears it, nothing moves yet
  s.g.ready();
  await timers.advance(1000, 20);
  assert.deepEqual(lastOf(s.host.ready), { mine: false, theirs: true, go: false });
  assert.deepEqual(lastOf(s.guest.ready), { mine: true, theirs: false, go: false });
  assert.equal(s.host.snaps, 0);
  // longer than the line's silence limit: the waiting is not a broken line
  await timers.advance(LOST_MS + 2000, 50);
  assert.equal(s.host.end, null);
  assert.equal(s.guest.end, null);
  // the host presses: kick-off on both sides
  s.h.ready();
  await timers.advance(1000, 11);
  assert.deepEqual(lastOf(s.host.ready), { mine: true, theirs: true, go: true });
  assert.deepEqual(lastOf(s.guest.ready), { mine: true, theirs: true, go: true });
  assert.equal(s.h.waiting, false);
  assert.equal(s.g.waiting, false);
  assert.ok(s.host.snaps > 5 && s.guest.snaps > 5, 'the match runs');
  s.h.destroy(); s.g.destroy();

  // a press before the match is on screen is kept; the other order of presses
  timers = fakeTimers();
  s = mk(timers);
  s.g.ready();
  s.h.ready();
  await timers.advance(1500, 11);
  assert.equal(lastOf(s.guest.ready).go, true);
  assert.ok(s.guest.snaps > 5);
  s.h.destroy(); s.g.destroy();

  // nobody presses: the match starts by itself after OK_WAIT_MS
  timers = fakeTimers();
  s = mk(timers);
  await timers.advance(OK_WAIT_MS - 2000, 50);
  assert.equal(s.host.snaps, 0);
  assert.equal(s.host.end, null);
  await timers.advance(4000, 11);
  assert.deepEqual(lastOf(s.host.ready), { mine: false, theirs: false, go: true });
  assert.equal(lastOf(s.guest.ready).go, true);
  assert.ok(s.host.snaps > 5 && s.guest.snaps > 5);
  s.h.destroy(); s.g.destroy();

  // without wait nothing is held (the tests and older callers)
  timers = fakeTimers();
  const plain = twoSessions(timers);
  await timers.advance(1000, 11);
  assert.ok(plain.host.snaps > 5);
  assert.equal(plain.h.waiting, false);
  plain.h.destroy(); plain.g.destroy();

  // 연습: the player's own press, or the same longest wait
  timers = fakeTimers();
  let snaps = 0; const ready = [];
  let pr = createPractice({ team: team(), rival: team(), timers, wait: true, onReady: (r) => ready.push(r), onFrame: () => { snaps += 1; } });
  await timers.advance(3000, 20);
  assert.equal(snaps, 0);
  assert.deepEqual(ready, [{ mine: false, theirs: true, go: false }]);
  pr.ready();
  await timers.advance(1000, 11);
  assert.ok(snaps > 5);
  assert.deepEqual(lastOf(ready), { mine: true, theirs: true, go: true });
  pr.destroy();
  timers = fakeTimers();
  snaps = 0;
  // patient (한 판): never by itself
  pr = createPractice({ team: team(), rival: team(), timers, wait: true, patient: true, onFrame: () => { snaps += 1; } });
  await timers.advance(OK_WAIT_MS * 20, 500); assert.equal(snaps, 0); assert.equal(pr.waiting, true); pr.ready(); await timers.advance(1500, 50); assert.ok(snaps > 5); pr.destroy(); snaps = 0;
  pr = createPractice({ team: team(), rival: team(), timers, wait: true, onFrame: () => { snaps += 1; } });
  await timers.advance(OK_WAIT_MS + 1500, 50);
  assert.ok(snaps > 5, 'starts by itself');
  pr.destroy();
});

await test('일시정지: either player stops the match for both; the one who stopped it lets it go on; it goes on by itself; three times each', async () => {
  let timers = fakeTimers();
  const [la, lb] = linkPair();
  const o = { host: { snaps: 0, pz: [], end: null }, guest: { snaps: 0, pz: [], end: null } };
  const h = createSession({ role: 'host', link: la, team: team(90, '231', '홈'), name: '호스트', seed: 5, timers,
    onPause: (r) => o.host.pz.push(r), onFrame: () => { o.host.snaps += 1; }, onEnd: (r) => { o.host.end = r; } });
  const g = createSession({ role: 'guest', link: lb, team: team(88, '312', '원정'), name: '게스트', timers,
    onPause: (r) => o.guest.pz.push(r), onFrame: () => { o.guest.snaps += 1; }, onEnd: (r) => { o.guest.end = r; } });
  const lastOf = (a) => a[a.length - 1];
  await timers.advance(1000, 11);
  assert.ok(o.host.snaps > 5);
  // the guest stops it: both hear it, nothing moves, the line stays alive past its silence limit
  g.pause(true);
  await timers.advance(300, 11);
  const n0 = o.host.snaps, g0 = o.guest.snaps;
  assert.equal(h.paused, true);
  assert.equal(g.paused, true);
  assert.deepEqual([lastOf(o.host.pz).on, lastOf(o.host.pz).by, lastOf(o.host.pz).mine], [true, 1, false]);
  assert.deepEqual([lastOf(o.guest.pz).on, lastOf(o.guest.pz).mine, lastOf(o.guest.pz).left], [true, true, PAUSE_MAX - 1]);
  await timers.advance(LOST_MS + 3000, 50);
  assert.equal(o.host.snaps, n0, 'the match stands still');
  assert.equal(o.guest.snaps, g0);
  assert.equal(o.host.end, null);
  assert.equal(o.guest.end, null);
  // the host cannot end the guest's stop; the guest can
  h.pause(false);
  await timers.advance(200, 11);
  assert.equal(h.paused, true);
  g.pause(false);
  await timers.advance(600, 11);
  assert.equal(h.paused, false);
  assert.equal(g.paused, false);
  assert.equal(lastOf(o.guest.pz).on, false);
  assert.ok(o.host.snaps > n0 + 5, 'it goes on');
  // the host stops it and does nothing more: after PAUSE_MS it goes on by itself
  h.pause(true);
  await timers.advance(300, 11);
  assert.equal(h.paused, true);
  assert.deepEqual([lastOf(o.host.pz).mine, lastOf(o.host.pz).left], [true, PAUSE_MAX - 1]);
  const n1 = o.host.snaps;
  await timers.advance(PAUSE_MS + 1500, 50);
  assert.equal(h.paused, false);
  assert.ok(o.host.snaps > n1, 'on again by itself');
  // three times a match each
  for (let k = 1; k < PAUSE_MAX; k++) { h.pause(true); await timers.advance(100, 11); assert.equal(h.paused, true, `stop ${k + 1}`); h.pause(false); await timers.advance(100, 11); }
  h.pause(true);
  await timers.advance(200, 11);
  assert.equal(h.paused, false, 'no fourth stop');
  h.destroy(); g.destroy();

  // 연습: as long as the player wants
  timers = fakeTimers();
  let snaps = 0; const pz = [];
  const pr = createPractice({ team: team(), rival: team(), timers, onPause: (r) => pz.push(r), onFrame: () => { snaps += 1; } });
  await timers.advance(1000, 11);
  pr.pause(true);
  const s0 = snaps;
  await timers.advance(PAUSE_MS * 2, 100);
  assert.equal(snaps, s0);
  assert.equal(pr.paused, true);
  pr.pause(false);
  await timers.advance(500, 11);
  assert.ok(snaps > s0);
  assert.deepEqual(pz.map((r) => r.on), [true, false]);
  pr.destroy();
});

// a shooter of side 0 with the ball at (x, y), everybody else out of the way; returns the opposing outfield player to place
function shotSetup(seed, x, y, ovr = 85) {
  const st = createMatch({ home: team(ovr), away: team(ovr), seed });
  run(st, TICK_HZ * 2);
  st.players.forEach((p, i) => { if (p.pos !== 'GK') { p.x = i < N ? 8 + i : 10 + i; p.y = 3 + (i % N) * 0.5; p.vx = 0; p.vy = 0; } });
  const me = st.players[0];
  Object.assign(me, { x, y, vx: 0, vy: 0 });
  Object.assign(st.ball, { x, y, vx: 0, vy: 0, owner: 0, to: -1, last: 0, kick: 0, shot: -1, shotT: 0, no: -1, noT: 0, safe: 0 });
  st.ctl[0] = 0;
  const def = st.players.findIndex((p, i) => i >= N && p.pos !== 'GK');
  return { st, me, def };
}

await test('the aim is corrected: from inside AIM_RANGE every shot is on target', () => {
  let n = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const x = FIELD.w - 6 - (seed % 5) * 5, y = MY - 24 + (seed % 9) * 6, my = (seed % 3) - 1;
    if (Math.hypot(FIELD.w - x, MY - y) > AIM_RANGE - 1) continue;
    const { st } = shotSetup(seed, x, y, 60);
    // with nobody there it goes in: between the posts, under the bar, however hard and however it bends
    st.players.forEach((p, i) => { if (i) { p.x = 10 + i; p.y = 3; p.stun = 1e6; } });
    press(st, [{ mx: seed % 2, my, a: 0, b: 1, p: (seed * 37) % 101 }, {}]);
    assert.ok(SHOTS.includes(lastEv(st)), lastEv(st));
    assert.ok(st.ball.vx > 0, 'towards the goal');
    run(st, TICK_HZ * 3, [{}, {}]);
    assert.deepEqual(st.score, [1, 0], `seed ${seed} from (${x}, ${y})`);
    n += 1;
  }
  assert.ok(n >= 60, `${n} shots looked at`);
});

await test('a shot from right in front of a defender goes through him; one further away can still stop it', () => {
  const lane = (dist, seed) => {
    const { st, me, def } = shotSetup(seed, FIELD.w - 28, MY);
    // on the line to the corner the stick asks for
    const tx = FIELD.w, ty = FIELD.gy1 - 0.8, d = Math.hypot(tx - me.x, ty - me.y);
    const q = st.players[def];
    Object.assign(q, { x: me.x + ((tx - me.x) / d) * dist, y: me.y + ((ty - me.y) / d) * dist, vx: 0, vy: 0, cd: 99 });
    const qx = q.x;
    press(st, [{ mx: 0.7, my: 0.7, a: 0, b: 1 }, {}]);
    assert.equal(lastEv(st), 'shot');
    let touched = false;
    for (let i = 0; i < S30(12) && st.ball.x < qx + 4; i++) { run(st, 1, [{}, {}]); if (st.ball.last === def || st.ball.owner === def) touched = true; }
    return touched;
  };
  let near = 0, far = 0;
  for (let seed = 1; seed <= 30; seed++) { if (lane(PIERCE_R - 1.1, seed)) near += 1; if (lane(PIERCE_R + 3.4, seed)) far += 1; }
  assert.equal(near, 0, 'the close defender never touched the ball');
  assert.ok(far >= 20, `the defender 6 m away stopped it ${far} times of 30`);
});

await test('the dribble: a burst through a defender who cannot take the ball; then a wait before the next', () => {
  // the defender stands right in my way and tackles every tick he can
  const go = (seed, dribbleNow) => {
    const { st, me, def } = shotSetup(seed, 50, MY);
    const q = st.players[def];
    Object.assign(q, { x: 51.6, y: MY, vx: 0, vy: 0, cd: 0 });
    st.ai = [false, false];
    st.ctl[1] = def;
    let lost = false, a = 0;
    const ticks = Math.round(DRIBBLE_S * TICK_HZ);
    for (let i = 0; i < ticks; i++) {
      if (i > 0) a += 1;   // the other side presses 태클 on every tick after the first (the dribble is under way then)
      run(st, 1, [{ mx: 1, my: 0, a: 0, b: 0, c: dribbleNow ? 1 : 0 }, { mx: -1, my: 0, a, b: 0 }]);
      if (st.ball.owner !== 0) lost = true;
    }
    return { st, me, q, lost };
  };
  let lostPlain = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const d = go(seed, true);
    assert.equal(d.lost, false, `seed ${seed}: the ball stayed with the dribbler`);
    assert.ok(d.me.x > d.q.x + 1, `seed ${seed}: he came out behind the defender (${d.me.x.toFixed(1)} past ${d.q.x.toFixed(1)})`);
    if (go(seed, false).lost) lostPlain += 1;
  }
  assert.ok(lostPlain >= 10, `without the dribble the tackler won it ${lostPlain} times of 20`);
  // the word of the moment, the speed and the wait
  const { st, me } = shotSetup(3, 40, 20);
  st.ai = [false, false];
  press(st, [{ mx: 1, my: 0, a: 0, b: 0, c: 1 }, {}]);
  assert.equal(lastEv(st), 'dribble');
  assert.ok(me.drb > 0 && me.drbCd > 0);
  const n0 = told(st).length;
  run(st, Math.round(DRIBBLE_S * TICK_HZ) + 2, [{ mx: 1, my: 0, a: 0, b: 0, c: 2 }, {}]);
  assert.equal(told(st).length, n0, 'a second press during the wait does nothing');
  assert.equal(me.drb, 0);
  run(st, Math.round(DRIBBLE_CD * TICK_HZ), [{ mx: 1, my: 0, a: 0, b: 0, c: 2 }, {}]);
  press(st, [{ mx: 1, my: 0, a: 0, b: 0, c: 3 }, {}]);
  assert.equal(lastEv(st), 'dribble', 'and after the wait he can again');
  // without the ball it is nothing
  const s2 = shotSetup(4, 40, 20).st;
  s2.ai = [false, false];
  Object.assign(s2.ball, { owner: -1, x: 80, y: 60 });
  const e0 = s2.ev.n;
  run(s2, 1, [{ mx: 1, my: 0, a: 0, b: 0, c: 1 }, {}]);
  assert.equal(s2.ev.n, e0);
});

await test('the gauges: a shot is as hard as its power says; the picture tells when the next dribble is ready', () => {
  const speedAt = (p) => {
    const { st } = shotSetup(5, 80, MY);
    press(st, [p === undefined ? { mx: 0, my: 0, a: 0, b: 1 } : { mx: 0, my: 0, a: 0, b: 1, p }, {}]);
    assert.equal(lastEv(st), 'shot');
    return Math.hypot(st.ball.vx, st.ball.vy, st.ball.vz);
  };
  const lo = speedAt(0), mid = speedAt(SHOT_POWER), hi = speedAt(100), none = speedAt(undefined);
  assert.ok(lo < mid && mid < hi, `${lo.toFixed(1)} < ${mid.toFixed(1)} < ${hi.toFixed(1)}`);
  assert.ok(Math.abs(none - mid) < 0.01, 'a shot without a power is the shot of before');
  assert.ok(hi / lo > 1.8 && hi / lo < 2.3, `all of it is ${(hi / lo).toFixed(2)} times a tap: that is felt`);
  assert.ok(Math.abs(speedAt(999) - hi) < 0.01 && Math.abs(speedAt(-5) - lo) < 0.01, 'a power out of range is cut');
  // the dribble's wait in the picture
  const { st } = shotSetup(6, 40, 20);
  st.ai = [false, false];
  const ready = () => readSnap(JSON.parse(JSON.stringify(snapOf(st)))).drb;
  assert.deepEqual(ready(), [1, 1]);
  press(st, [{ mx: 1, my: 0, a: 0, b: 0, c: 1 }, {}]);
  assert.ok(ready()[0] < 0.03 && ready()[1] === 1, `the wait starts (${ready()})`);
  run(st, Math.round((DRIBBLE_CD / 2) * TICK_HZ), [{ mx: 1, my: 0, a: 0, b: 0, c: 1 }, {}]);
  assert.ok(Math.abs(ready()[0] - 0.5) < 0.03, `half way (${ready()})`);
  run(st, Math.round((DRIBBLE_CD / 2) * TICK_HZ) + 1, [{ mx: 1, my: 0, a: 0, b: 0, c: 1 }, {}]);
  assert.equal(ready()[0], 1, 'and ends');
});

await test('플레이스타일: fourteen in six groups; who has which is the user\'s list (several for some, none for most)', () => {
  assert.equal(PLAYSTYLES.length, 14);
  // the user's list of 2026-12-20, in its order, without 게임 체인저 ("게임 체인저 뺴") and 롱 스로 ("롱 스로 없애")
  assert.ok(!STYLE_IDS.includes('gamechanger') && !STYLE_IDS.includes('lthrow'));
  assert.deepEqual(PLAYSTYLES.map((x) => x.name), ['감아차기', '데드 볼', '칩 슛', '파워 슛', '긴 패스', '예리한 패스', '래피드', '테크니컬', '가로채기', '견제', '끈기와 인내', '브루저', '퀵 스텝', '긴 스로우']);
  for (const x of PLAYSTYLES) assert.ok(x.desc.length >= 10 && x.desc.length <= 60 && styleInfo(x.id).groupName, x.name);
  assert.equal(styleInfo('quickstep').groupName, '피지컬');
  assert.equal(styleInfo('deadball').groupName, '득점');
  const db = buildDB();
  const named = (name) => stylesOf(db.persons.find((p) => p.name === name).id).map((id) => styleInfo(id).name);
  // the user's message, name by name
  const LIST = {
    김지우: ['테크니컬'], 민길현: ['파워 슛', '래피드'],
    전종우: ['예리한 패스'], 김규승: ['긴 패스', '끈기와 인내', '브루저', '퀵 스텝'], 김주영: ['테크니컬'],
    김현빈: ['감아차기'], 편지환: ['감아차기', '칩 슛', '테크니컬'], 김성국: ['데드 볼'],
    천서준: ['래피드', '퀵 스텝'], 이석진: ['예리한 패스'], 신모수: ['긴 스로우'], 박준현: ['끈기와 인내', '브루저'], 남경모: ['브루저'],
  };
  for (const [name, styles] of Object.entries(LIST)) assert.deepEqual(named(name), styles, name);
  for (const p of db.persons) {
    if (!LIST[p.name]) assert.deepEqual(stylesOf(p.id), [], `${p.name} has none`);
    for (const id of stylesOf(p.id)) assert.ok(STYLE_IDS.includes(id));
    if (stylesOf(p.id).includes('gkthrow')) assert.equal(p.pos, 'GK');
  }
  assert.equal(Object.keys(BY_PERSON).length, 13);
  for (const id of Object.keys(BY_PERSON)) assert.ok(db.personById[id], id);
  assert.deepEqual(stylesOf('nobody'), []);
  assert.deepEqual(stylesOf('__proto__'), []);
  stylesOf('SY1').push('x');
  assert.equal(stylesOf('SY1').length, 4, 'a copy is handed out');
  assert.equal(styleInfo('chip').groupName, '득점');
  assert.equal(styleInfo('gkthrow').groupName, '골키퍼');
  assert.equal(styleInfo('__proto__'), null);
  const card = db.cards.find((c) => c.person === 'KL1');
  assert.deepEqual(stylesOfCard(card).map((x) => x.name), ['감아차기', '칩 슛', '테크니컬']);
  assert.deepEqual(stylesOfCard(db.cards.find((c) => c.person === 'KL2')), []);
  assert.deepEqual(cleanStyles(['power', 'fly', 'power', 7, 'rapid']), ['power', 'rapid']);
  assert.equal(cleanStyles(['chip', 'power', 'long', 'sharp', 'rapid', 'tech', 'cut', 'grit']).length, STYLES_MAX);
  assert.deepEqual(cleanStyles('power'), []);
  // a live team carries them: as sent, or from the person; made-up ones are dropped
  const t = liveTeam({ formation: '231', players: [{ name: 'a', ovr: 80, ps: ['power', 'fly'] }, { name: 'b', ovr: 80, ps: 'power' }, { name: 'c', ovr: 80, person: 'SY1' }, { name: 'd', ovr: 80 }] });
  assert.deepEqual(t.players[0].ps, ['power']);
  assert.deepEqual(t.players[1].ps, []);
  assert.deepEqual(t.players[2].ps, ['long', 'grit', 'bruiser', 'quickstep']);
  assert.deepEqual(t.players[3].ps, []);
  const st = createMatch({ home: t, away: team(), seed: 1 });
  assert.deepEqual(st.players[2].ps, ['long', 'grit', 'bruiser', 'quickstep']);
  assert.deepEqual(st.players[N].ps, []);
  assert.ok(JSON.parse(JSON.stringify(st)), 'plain data');
});

await test('플레이스타일 in the match: shots and passes', () => {
  // the keeper has come out to him, as he does
  const cameOut = (st) => Object.assign(st.players.find((p) => p.side === 1 && p.pos === 'GK'), { x: FIELD.w - 10, y: MY, vx: 0, vy: 0 });
  const shot = (ps, x = FIELD.w - 30, y = MY) => {
    const { st } = shotSetup(5, x, y);
    st.players[0].ps = ps ? [ps] : [];
    if (ps === 'chip' && FIELD.w - x < 21) cameOut(st);
    press(st, [{ mx: 0, my: 0, a: 0, b: 1 }, {}]);
    return st;
  };
  const v = (st) => Math.hypot(st.ball.vx, st.ball.vy, st.ball.vz);
  const plain = shot('');
  // 파워 슛
  const power = shot('power');
  assert.equal(lastEv(power), 'power');
  assert.ok(Math.abs(v(power) / v(plain) - PS.powerSpeed) < 0.01, 'from outside the box');
  assert.ok(Math.abs(v(shot('power', FIELD.w - 10)) / v(shot('', FIELD.w - 10)) - PS.powerIn) < 0.01, 'inside it only a little');
  // 감아차기: into the corner by itself, round the keeper: it starts out wide and comes back in
  const fin = shot('finesse');
  assert.equal(lastEv(fin), 'finesse');
  const cross = (st) => { const b = st.ball, y0 = st.players[0].y, line = y0 + (b.vy / b.vx) * (FIELD.w - b.x); st.players.forEach((p, i) => { p.x = 10 + i; p.y = 3; }); while (st.ball.x < FIELD.w - 0.5) run(st, 1); return { at: Math.abs(st.ball.y - MY), line: Math.abs(line - MY) }; };
  const cf = cross(fin), cp = cross(plain);
  assert.ok(cf.at > cp.at + 1, `further into the corner (${cf.at.toFixed(2)} against ${cp.at.toFixed(2)})`);
  assert.ok(cf.line > cf.at + 1.5, `it set out ${cf.line.toFixed(1)} m from the middle and came in at ${cf.at.toFixed(1)}`);
  let gFin = 0, gPl = 0;
  for (let seed = 1; seed <= 80; seed++) {
    for (const ps of ['finesse', '']) {
      const { st } = shotSetup(seed, GX(86), MY - 8 + (seed % 5) * 4);
      st.players[0].ps = ps ? [ps] : [];
      st.ai = [false, false];
      press(st, [{ mx: 0, my: 0, a: 0, b: 1 }, {}]);
      run(st, S30(30), [{}, {}]);
      if (st.score[0] > 0) { if (ps) gFin += 1; else gPl += 1; }
    }
  }
  assert.ok(gFin > gPl + 5, `the curled shot beats the keeper more often (${gFin} to ${gPl} of 80)`);
  // 칩 슛: a keeper who has come out near him is lobbed; from far it is a shot like any other
  const chip = shot('chip', GX(85), MY);
  assert.equal(lastEv(chip), 'chip');
  run(chip, 3);
  assert.ok(chip.ball.z > 0 && snapOf(chip).b[2] > 0, 'in the air');
  assert.equal(lastEv(shot('chip', GX(70))), 'shot');
  let gChip = 0, gPlain = 0;
  for (let seed = 1; seed <= 60; seed++) {
    for (const ps of ['chip', '']) {
      const y = MY - 8 + (seed % 5) * 4, { st } = shotSetup(seed, GX(85), y);
      cameOut(st);
      st.players.find((p) => p.side === 1 && p.pos === 'GK').y = MY + (y - MY) / 2;   // (between the ball and the middle of his goal)
      st.players[0].ps = ps ? [ps] : [];
      st.ai = [false, false];
      press(st, [{ mx: 0, my: 0, a: 0, b: 1 }, {}]);
      run(st, S30(75), [{}, {}]);
      if (st.score[0] > 0) { if (ps) gChip += 1; else gPlain += 1; }
    }
  }
  assert.ok(gChip > gPlain + 5, `the chip beats the keeper more often (${gChip} to ${gPlain} of 60)`);
  // a pass of 30 m with an opponent standing in its way
  const passOf = (ps, seed, blocker = true) => {
    const { st, me, def } = shotSetup(seed, 40, MY);
    me.ps = ps ? [ps] : [];
    st.ai = [false, false];
    const mate = st.players[1];
    Object.assign(mate, { x: 70, y: MY, vx: 0, vy: 0 });
    if (blocker) Object.assign(st.players[def], { x: 55, y: MY, vx: 0, vy: 0, cd: 99 });
    press(st, [{ mx: 1, my: 0, a: 1, b: 0 }, {}]);
    const first = { k: lastEv(st), v: v(st) };
    let got = -1;
    for (let i = 0; i < S30(90) && got < 0; i++) { run(st, 1, [{}, {}]); if (st.ball.owner >= 0) got = st.ball.owner; else if (st.ball.last !== 0) got = st.ball.last; }
    return { first, got, def };
  };
  let longOk = 0, plainOk = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const L = passOf('long', seed);
    assert.equal(L.first.k, 'long');
    if (L.got === 1) longOk += 1;
    if (passOf('', seed).got === 1) plainOk += 1;
  }
  assert.ok(longOk >= 18, `the 긴 패스 flew over him ${longOk} times of 20`);
  assert.ok(plainOk <= 6, `a plain pass was cut off (${plainOk} of 20 arrived)`);
  // 예리한 패스 is quicker; a short pass of a 긴 패스 player stays on the ground
  const sharp = passOf('sharp', 3, false), flat = passOf('', 3, false);
  assert.equal(sharp.first.k, 'through');
  assert.ok(sharp.first.v > flat.first.v * 1.1, `${sharp.first.v.toFixed(1)} against ${flat.first.v.toFixed(1)}`);
  {
    const { st, me } = shotSetup(4, 40, MY);
    me.ps = ['long'];
    Object.assign(st.players[1], { x: 40, y: MY - 12, vx: 0, vy: 0 });
    press(st, [{ mx: 0, my: -1, a: 1, b: 0 }, {}]);
    assert.equal(lastEv(st), 'pass');
  }
  // 긴 스로우: the keeper's pass flies
  {
    const { st } = shotSetup(4, 40, MY);
    const gk = st.players.findIndex((p, i) => i < N && p.pos === 'GK');
    st.players[gk].ps = ['gkthrow'];
    Object.assign(st.players[1], { x: 45, y: MY, vx: 0, vy: 0 });
    Object.assign(st.ball, { owner: gk, held: TICK_HZ * 4, x: st.players[gk].x, y: st.players[gk].y });   // (in his hands)
    st.ctl[0] = gk;
    for (let i = 0; i < 2; i++) press(st, [{ mx: 1, my: 0, a: 1, b: 0 }, {}]);   // (his arm takes a moment longer)
    assert.equal(lastEv(st), 'throw');
    assert.ok(st.ball.vz > 3 && (st.ball.to === 0 || st.ball.to === 1), 'through the air to a team-mate far up the pitch');
  }
});

await test('플레이스타일 in the match: the ball at the feet, defending, the body', () => {
  // 래피드 is quicker with the ball and in the dribble; 테크니컬 dribbles longer and sooner again
  const runWith = (ps, c) => {
    const { st, me } = shotSetup(2, 30, MY);
    me.ps = ps ? [ps] : [];
    st.ai = [false, false];
    run(st, S30(20), [{ mx: 1, my: 0, a: 0, b: 0, c }, {}]);
    return { x: me.x, me };
  };
  assert.ok(runWith('rapid', 0).x > runWith('', 0).x + 0.15, 'quicker with the ball');
  assert.ok(runWith('rapid', 1).x > runWith('', 1).x + 0.3, 'and in the dribble');
  {
    const { st, me } = shotSetup(2, 30, MY);
    me.ps = ['tech'];
    st.ai = [false, false];
    press(st, [{ mx: 1, my: 0, a: 0, b: 0, c: 1 }, {}]);
    assert.ok(me.drb > DRIBBLE_S * TICK_HZ && me.drbCd < DRIBBLE_CD * TICK_HZ, `${me.drb} ticks, ${me.drbCd} to wait`);
  }
  // 퀵 스텝 is at speed at once; 끈기와 인내 runs faster without the ball
  {
    const go = (ps, ball) => {
      const { st, me } = shotSetup(2, 30, MY);
      me.ps = ps ? [ps] : [];
      st.ai = [false, false];
      if (!ball) Object.assign(st.ball, { owner: -1, x: 90, y: 60, vx: 0, vy: 0 });
      st.ctl[0] = 0;
      run(st, S30(4), [{ mx: 1, my: 0, a: 0, b: 0 }, {}]);
      const early = me.x;
      run(st, S30(26), [{ mx: 1, my: 0, a: 0, b: 0 }, {}]);
      return { early, late: me.x };
    };
    assert.ok(go('quickstep', true).early > go('', true).early + 0.25, 'off the mark with the ball');
    assert.ok(go('quickstep', false).early > go('', false).early + 0.25, 'and without it');
    assert.ok(go('grit', false).late > go('', false).late + 0.4, '끈기와 인내 covers more ground without the ball');
    assert.ok(Math.abs(go('grit', true).late - go('', true).late) < 0.05, 'but is no faster with it');
  }
  // 데드 볼: the kicker's first pass after the kick-off flies; a moment later it is a pass like any other
  {
    const kick = (ps, wait) => {
      const st = createMatch({ home: team(), away: team(), seed: 5 });
      st.players[0].ps = ps ? [ps] : [];
      st.ai = [false, false];
      while (st.phase !== 'play') step(st, [{}, {}]);
      step(st, [{}, {}]);   // the first tick only notes what is pressed
      for (let i = 0; i < wait; i++) { st.ball.safe = 9; step(st, [{}, {}]); }
      assert.equal(st.ball.owner, 0);
      press(st, [{ mx: -1, my: 0, a: 1, b: 0 }, {}]);
      return st;
    };
    const d = kick('deadball', 0);
    assert.equal(lastEv(d), 'long');
    assert.ok(d.ball.vz > 3, 'through the air');
    assert.equal(lastEv(kick('', 0)), 'pass');
    assert.equal(lastEv(kick('deadball', Math.round(PS.deadS * TICK_HZ) + 2)), 'pass', 'the dead ball is over after a while');
  }
  // two styles on one player both count (민길현: 파워 슛, 래피드; 편지환: 감아차기, 칩 슛, 테크니컬)
  {
    const { st, me } = shotSetup(2, 30, MY);
    me.ps = ['rapid', 'tech'];
    st.ai = [false, false];
    press(st, [{ mx: 1, my: 0, a: 0, b: 0, c: 1 }, {}]);
    assert.ok(me.drb > DRIBBLE_S * TICK_HZ, 'the longer dribble of 테크니컬');
    run(st, S30(10), [{ mx: 1, my: 0, a: 0, b: 0, c: 1 }, {}]);
    assert.ok(Math.hypot(me.vx, me.vy) > 11.5, `at the speed of 래피드 (${Math.hypot(me.vx, me.vy).toFixed(1)})`);
  }
  // tackles: how often the tackler wins the ball in 12 ticks of trying
  const duel = (tackler, holder) => {
    let won = 0, stun = 0, n = 0;
    for (let seed = 1; seed <= 80; seed++) {
      const { st, me, def } = shotSetup(seed, 50, MY);
      const q = st.players[def];
      me.ps = holder ? [holder] : []; q.ps = tackler ? [tackler] : [];
      Object.assign(q, { x: 51.3, y: MY, vx: 0, vy: 0, cd: 0 });
      st.ai = [false, false];
      st.ctl[1] = def;
      run(st, 1, [{}, { mx: 0, my: 0, a: 1, b: 0 }]);
      if (st.ball.owner === def) { won += 1; stun += me.stun; n += 1; }
    }
    return { won, stun: n ? stun / n : 0 };
  };
  const base = duel('', '');
  assert.ok(duel('jockey', '').won > base.won + 3, `견제 wins more tackles (${duel('jockey', '').won} to ${base.won} of 80)`);
  assert.ok(duel('', 'tech').won < base.won - 3, '테크니컬 loses the ball less');
  assert.ok(duel('', 'bruiser').won < base.won - 2, '브루저 holds the ball');
  assert.ok(duel('bruiser', '').stun > base.stun * 1.4, `a 브루저's tackle leaves him down longer (${duel('bruiser', '').stun.toFixed(1)} to ${base.stun.toFixed(1)} ticks)`);
  assert.ok(duel('', 'grit').stun < base.stun * 0.7, '끈기와 인내 is up again sooner');
  // 가로채기: a hard pass of the other side that runs 2.35 m past the man a hand steers (his circle ends before it), 1.6 m past another
  const cut = (ps, ai, off) => {
    let n = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { st, def } = shotSetup(seed, 40, MY);
      st.ai = [false, ai];
      const q = st.players[def];
      q.ps = ps ? [ps] : [];
      Object.assign(q, { x: 52, y: MY + off, vx: 0, vy: 0, cd: 99 });
      Object.assign(st.players[1], { x: 66, y: MY, vx: 0, vy: 0 });
      st.ctl[1] = st.players.findIndex((p, i) => i > def && p.pos !== 'GK');
      press(st, [{ mx: 1, my: 0, a: 1, b: 0 }, {}]);
      Object.assign(st.ball, { y: MY, vy: 0 });   // (by itself a pass keeps away from him: 패스 보정)
      for (let i = 0; i < S30(20); i++) { q.x = 52; q.y = MY + off; q.vx = 0; q.vy = 0; run(st, 1, [{}, {}]); if (st.ball.owner === def) { n += 1; break; } }
    }
    return n;
  };
  for (const [ai, off] of [[true, 1.6], [false, 2.35]]) { const a = cut('cut', ai, off), b = cut('', ai, off); assert.ok(a > b + 10, `가로채기 cuts it off (${a} to ${b} of 40, ${ai ? 'led by the game' : 'steered'})`); }
});

await test('a ball over the touchline comes back off the boards (no throw-ins)', () => {
  const { st } = shotSetup(3, 50, 30);
  Object.assign(st.ball, { owner: -1, x: 50, y: 2, vx: 0, vy: -20, last: 0, kick: 0, no: -1 });
  run(st, S30(8), [{}, {}]);
  assert.ok(st.ball.vy > 0 || st.ball.owner >= 0, 'it is coming back');
  assert.ok(st.ball.y > 0 && st.ball.y < FIELD.h);
});

await test('플레이스타일 logos: one for every style, on the card, and beside the player when a style is at work', () => {
  const seen = new Set();
  for (const x of PLAYSTYLES) {
    const svg = styleLogoSVG(x.id);
    assert.match(svg, /^<svg class="ps-logo"/, x.name);
    assert.ok(svg.includes(`aria-label="${x.name}"`) && svg.includes(`data-style="${x.id}"`));
    assert.ok(!/<text|undefined|NaN/.test(svg), 'a drawing, no words');
    const sign = svg.slice(svg.indexOf('<g '));
    assert.ok(!seen.has(sign), `${x.name} has a sign of its own`);
    seen.add(sign);
  }
  assert.equal(styleLogoSVG('fly'), '');
  assert.equal(styleLogoSVG('__proto__'), '');
  const db = buildDB();
  const mine = db.cards.find((c) => c.person === 'KL1'), none = db.cards.find((c) => c.person === 'KL2');
  assert.equal((styleLogosHTML(mine).match(/class="ps-logo"/g) || []).length, 3);
  assert.equal(styleLogosHTML(none), '');
  // on the card's face
  const face = cardHTML(mine, { size: 'md' });
  assert.equal((face.match(/class="ps-logo"/g) || []).length, 3, '편지환: 감아차기, 칩 슛, 테크니컬');
  assert.match(face, /card-styles/);
  assert.ok(!cardHTML(none, { size: 'md' }).includes('ps-logo'), 'a card without a style has no logo');
  assert.ok(!cardHTML(mine, { size: 'md', owned: false }).includes('ps-logo'), 'nor a card that is not collected yet');
  // in the match: the note of a style at work, and its way through the picture
  const { st, me } = shotSetup(2, 30, MY);
  me.ps = ['rapid', 'tech', 'power'];
  st.ai = [false, false];
  const notes = (m) => readSnap(JSON.parse(JSON.stringify(snapOf(m)))).events.filter((e) => e.name === 'style');
  const styles = (e) => STYLE_IDS.filter((id, k) => (e.extra >> k) & 1);
  assert.deepEqual(notes(st), []);
  press(st, [{ mx: 1, my: 0, a: 0, b: 0, c: 1 }, {}]);
  assert.equal(notes(st).length, 1);
  assert.equal(notes(st)[0].actor, 0, 'the dribbler');
  assert.deepEqual(styles(notes(st)[0]), ['rapid', 'tech']);
  // a shot from outside the box by a 파워 슛 player; a player without styles leaves no note
  press(st, [{ mx: 1, my: 0, a: 0, b: 1, c: 1 }, {}]);
  assert.deepEqual(styles(notes(st).pop()), ['power']);
  const plain = shotSetup(2, 30, MY).st;
  press(plain, [{ mx: 1, my: 0, a: 0, b: 1, c: 1 }, {}]);
  assert.deepEqual(notes(plain), []);
});

await test('마이크: the line carries a sound line that sends nothing until its owner switches the microphone on (2026-12-21)', async () => {
  // a pair of fake connections with a sound line each
  const byId = new Map();
  let seq = 0;
  const made = [];
  class VoicePC {
    constructor(cfg) { this.cfg = cfg; this.id = `v${++seq}`; byId.set(this.id, this); made.push(this); this.iceGatheringState = 'new'; this.connectionState = 'new'; this.localDescription = null; this.tx = null; }
    mkTx(direction) {
      const self = this;
      return { direction, receiver: { track: { kind: 'audio' } }, sender: { track: null, async replaceTrack(t) { this.track = t; const o = self.remote; if (t && o && o.ontrack) o.ontrack({ track: { kind: 'audio' }, streams: [{ from: self.id }] }); } } };
    }
    addTransceiver(kind, init) { assert.equal(kind, 'audio'); this.tx = this.mkTx(init.direction); return this.tx; }
    getTransceivers() { if (!this.tx) this.tx = this.mkTx('recvonly'); return [this.tx]; }
    createDataChannel() { this.ch = { send() {}, close() {} }; return this.ch; }
    async createOffer() { return { type: 'offer', sdp: `offer:${this.id}` }; }
    async createAnswer() { return { type: 'answer', sdp: `answer:${this.id}` }; }
    async setLocalDescription(d) { this.localDescription = d; this.iceGatheringState = 'complete'; }
    async setRemoteDescription(d) { this.remote = byId.get(String(d.sdp).split(':')[1]); }
    close() { this.connectionState = 'closed'; }
  }
  const mkMedia = (how = 'ok') => {
    const m = { asked: 0, tracks: [] };
    m.getUserMedia = async (c) => {
      m.asked += 1; m.last = c;
      if (how !== 'ok') { const e = new Error(how); e.name = how; throw e; }
      const t = { kind: 'audio', stopped: false, stop() { this.stopped = true; } };
      m.tracks.push(t);
      return { getAudioTracks: () => [t], getTracks: () => [t] };
    };
    return m;
  };
  const ma = mkMedia(), mb = mkMedia();
  const A = createPeer({ RTC: VoicePC, media: ma, iceWaitMs: 5, iceMoreMs: 0 });
  const B = createPeer({ RTC: VoicePC, media: mb, iceWaitMs: 5, iceMoreMs: 0 });
  assert.equal(made[0].cfg.bundlePolicy, 'max-bundle', 'the sound line shares the route');
  assert.equal(A.link.voice.can, false, 'no sound line before the handshake');
  const offer = await A.offer();
  const answer = await B.answer(offer);
  await A.finish(answer);
  assert.deepEqual([made[0].tx.direction, made[1].tx.direction], ['sendrecv', 'sendrecv'], 'both ends open the sound line both ways');
  assert.deepEqual([A.link.voice.can, B.link.voice.can, A.link.voice.sending, ma.asked, mb.asked], [true, true, false, 0, 0], 'nothing is asked of the microphone and nothing is sent yet');
  assert.equal(made[0].tx.sender.track, null);
  // A switches it on: the browser is asked, the sound goes on the line, B gets the stream
  let heard = null;
  B.link.voice.onremote = (st) => { heard = st; };
  assert.deepEqual(await A.link.voice.on(), { ok: true });
  assert.deepEqual([ma.asked, A.link.voice.sending, made[0].tx.sender.track === ma.tracks[0]], [1, true, true]);
  assert.deepEqual(ma.last.video, false);
  assert.ok(ma.last.audio && ma.last.audio.echoCancellation === true, 'echo cancelling is asked for');
  assert.deepEqual(heard, { from: 'v1' });
  assert.equal(B.link.voice.remote, heard);
  assert.deepEqual(await A.link.voice.on(), { ok: true });
  assert.equal(ma.asked, 1, 'on twice asks once');
  // off: the line sends nothing again and the microphone is let go
  await A.link.voice.off();
  assert.deepEqual([A.link.voice.sending, made[0].tx.sender.track, ma.tracks[0].stopped], [false, null, true]);
  // a refused microphone, and one that is not there
  const D = createPeer({ RTC: VoicePC, media: mkMedia('NotAllowedError'), iceWaitMs: 5, iceMoreMs: 0 });
  await D.offer();
  assert.deepEqual(await D.link.voice.on(), { ok: false, why: 'denied' });
  const E = createPeer({ RTC: VoicePC, media: mkMedia('NotFoundError'), iceWaitMs: 5, iceMoreMs: 0 });
  await E.offer();
  assert.deepEqual(await E.link.voice.on(), { ok: false, why: 'nomic' });
  // a page that is not allowed the microphone (a frame without that permission): said so, and nothing is asked
  {
    const keep = { nav: Object.getOwnPropertyDescriptor(globalThis, 'navigator'), doc: Object.getOwnPropertyDescriptor(globalThis, 'document') };
    const real = mkMedia();
    Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: real }, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: { featurePolicy: { allowsFeature: (f) => f !== 'microphone' } }, configurable: true, writable: true });
    try {
      const F = createPeer({ RTC: VoicePC, iceWaitMs: 5, iceMoreMs: 0 });
      await F.offer();
      assert.equal(F.link.voice.blocked, true);
      assert.deepEqual(await F.link.voice.on(), { ok: false, why: 'blocked' });
      assert.equal(real.asked, 0);
      F.close();
    } finally {
      if (keep.nav) Object.defineProperty(globalThis, 'navigator', keep.nav); else delete globalThis.navigator;
      if (keep.doc) Object.defineProperty(globalThis, 'document', keep.doc); else delete globalThis.document;
    }
  }
  // closing the line lets a live microphone go
  assert.deepEqual(await B.link.voice.on(), { ok: true });
  B.close();
  assert.equal(mb.tracks[0].stopped, true);
  assert.deepEqual(await B.link.voice.on(), { ok: false, why: 'none' });
  // a browser without the pieces (the older fakes): no voice, and the match line works as before
  const Plain = fakeRTC();
  const P1 = createPeer({ RTC: Plain, media: mkMedia(), iceWaitMs: 5, iceMoreMs: 0 });
  await P1.offer();
  assert.equal(P1.link.voice.can, false);
  assert.deepEqual(await P1.link.voice.on(), { ok: false, why: 'none' });
  // the session passes "my microphone is on / off" to the other side
  const [la, lb] = linkPair();
  const got = [];
  const host = createSession({ role: 'host', link: la, team: team(), name: '가', seconds: 2 });
  const guest = createSession({ role: 'guest', link: lb, team: team(), name: '나', seconds: 2, onMic: (on) => got.push(on) });
  await new Promise((r) => setTimeout(r, 30));
  host.mic(true); host.mic(false);
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(got, [true, false]);
  host.destroy(); guest.destroy();
});

await test('마이크: switching it on describes the line anew over the open channel; the match never sees those words (2026-12-21)', async () => {
  // two fake connections whose channels carry text to each other and whose state follows the handshake
  const byId = new Map();
  let seq = 0;
  const made = [];
  class PC {
    constructor() { this.id = `r${++seq}`; byId.set(this.id, this); made.push(this); this.iceGatheringState = 'new'; this.connectionState = 'new'; this.signalingState = 'stable'; this.localDescription = null; this.tx = null; this.log = []; }
    mkTx(direction) { return { direction, receiver: { track: { kind: 'audio' } }, sender: { track: null, streams: null, async replaceTrack(t) { this.track = t; }, setStreams(st) { this.streams = st; } } }; }
    addTransceiver(kind, init) { this.tx = this.mkTx(init.direction); return this.tx; }
    getTransceivers() { if (!this.tx) this.tx = this.mkTx('recvonly'); return [this.tx]; }
    createDataChannel() { this.ch = { send: (t) => { const o = this.peerCh; if (o && o.onmessage) Promise.resolve().then(() => o.onmessage({ data: t })); }, close() {} }; return this.ch; }
    async createOffer() { return { type: 'offer', sdp: `offer:${this.id}:${this.log.length}` }; }
    async createAnswer() { return { type: 'answer', sdp: `answer:${this.id}:${this.log.length}` }; }
    async setLocalDescription(d) { this.localDescription = d; this.iceGatheringState = 'complete'; this.signalingState = d.type === 'offer' ? 'have-local-offer' : 'stable'; this.log.push(`L:${d.type}`); }
    async setRemoteDescription(d) { this.remote = byId.get(String(d.sdp).split(':')[1]); this.signalingState = d.type === 'offer' ? 'have-remote-offer' : 'stable'; this.log.push(`R:${d.type}`); }
    async getStats() { return new Map([['o', { type: 'outbound-rtp', kind: 'audio', packetsSent: 40 }], ['i', { type: 'inbound-rtp', kind: 'audio', packetsReceived: 7, audioLevel: 0.2 }], ['v', { type: 'inbound-rtp', kind: 'video', packetsReceived: 999 }]]); }
    close() { this.connectionState = 'closed'; }
  }
  const media = () => ({ getUserMedia: async () => { const t = { kind: 'audio', stop() {} }; return { id: 'mic', getAudioTracks: () => [t], getTracks: () => [t] }; } });
  const A = createPeer({ RTC: PC, media: media(), iceWaitMs: 5, iceMoreMs: 0 });
  const B = createPeer({ RTC: PC, media: media(), iceWaitMs: 5, iceMoreMs: 0 });
  const offer = await A.offer();
  // B's channel: what the browser would hand over in ondatachannel
  const pa = made[0], pb = made[1];
  const answer = await B.answer(offer);
  const chB = { send: (t) => { if (pa.ch.onmessage) Promise.resolve().then(() => pa.ch.onmessage({ data: t })); }, close() {} };
  pb.ondatachannel({ channel: chB });
  pa.peerCh = chB;
  await A.finish(answer);
  pa.ch.onopen(); chB.onopen();
  const seenA = [], seenB = [];
  A.link.onmessage = (t) => seenA.push(t);
  B.link.onmessage = (t) => seenB.push(t);
  const wait = () => new Promise((r) => setTimeout(r, 20));
  pa.log.length = 0; pb.log.length = 0;
  // A's microphone goes on: a new offer travels over the channel, B answers, both are stable again
  assert.deepEqual(await A.link.voice.on(), { ok: true });
  await wait();
  assert.deepEqual(pa.log, ['L:offer', 'R:answer']);
  assert.deepEqual(pb.log, ['R:offer', 'L:answer']);
  assert.deepEqual([pa.signalingState, pb.signalingState], ['stable', 'stable']);
  assert.equal(pa.tx.sender.streams.id, 'mic', 'the sound is named in the new description');
  // the match's own words still pass, the line's words never reach it
  A.link.send('{"y":"in"}');
  await wait();
  assert.deepEqual([seenA, seenB], [[], ['{"y":"in"}']]);
  // both at once: the side that made the first offer (A) gives way, and says its own again afterwards
  pa.log.length = 0; pb.log.length = 0;
  A.link.voice.renew(); B.link.voice.renew();
  await wait(); await wait();
  assert.deepEqual([pa.signalingState, pb.signalingState], ['stable', 'stable']);
  assert.ok(pb.log.join(' ').startsWith('L:offer R:answer'), `B's stands: ${pb.log}`);
  assert.ok(pa.log.includes('R:offer') && pa.log.includes('L:answer'), `A takes it: ${pa.log}`);
  assert.ok(pa.log.filter((x) => x === 'L:offer').length >= 2, 'and A says its own again');
  // nonsense on the channel under the line's name changes nothing
  chB.send('\u0001rtc{"t":"offer"}'); chB.send('\u0001rtcnot json'); chB.send(`\u0001rtc${JSON.stringify({ t: 'offer', sdp: 'x'.repeat(SDP_MAX + 1) })}`);
  await wait();
  assert.deepEqual([pa.signalingState, seenA.length], ['stable', 0]);
  // what the line counts
  assert.deepEqual(await A.link.voice.stats(), { sent: 40, got: 7, level: 0.2 });
  A.close(); B.close();
  assert.deepEqual(await A.link.voice.stats(), { sent: -1, got: -1, level: -1 });
});

await test('a match that must have a winner: 연장전 at a level score, its first goal wins; an ordinary match ends level (2026-12-21)', () => {
  const T = (sec) => Math.round(sec * TICK_HZ);
  // an ordinary match ends at full time, level or not, and names no winner when level
  const plain = createMatchKo({ home: team(), away: team(), seed: 3, seconds: 3 });
  for (let i = 0; i < T(60) && plain.phase !== 'over'; i++) step(plain, []);   // (an attack under way at full time is played out)
  assert.deepEqual([plain.phase, plain.score, plain.win, plain.et, plain.pk], ['over', [0, 0], -1, 0, null]);
  // the same with decide: the clock goes on for ET_SECONDS, the other side kicks off
  const st = createMatchKo({ home: team(), away: team(), seed: 3, seconds: 3, decide: true });
  for (let i = 0; i < T(60) && !st.et; i++) step(st, []);
  assert.deepEqual([st.phase, st.et, st.len, lastEv(st), st.kick], ['ready', 1, T(3) + T(ET_SECONDS), 'extra', 1 - st.kick0]);
  assert.equal(readSnap(snapOf(st)).et, 1);
  // a goal in the 연장전 ends the match: the ball is put over the away line
  run(st, T(4));
  assert.equal(st.phase, 'play');
  Object.assign(st.ball, { x: FIELD.w - 0.3, y: MY, vx: 30, vy: 0, owner: -1, to: -1 });
  for (let i = 0; i < T(20) && st.phase !== 'over'; i++) step(st, []);   // (celebrated and shown again first)
  assert.deepEqual([st.phase, st.score, st.win], ['over', [1, 0], 0]);
  assert.equal(st.goals[0].minute, 90, 'a goal after the ninety minutes reads 90');
  assert.equal(readSnap(snapOf(st)).win, 0);
  // a decided match that is not level at full time has no 연장전
  const lead = createMatchKo({ home: team(), away: team(), seed: 3, seconds: 4, decide: true });
  run(lead, T(2.5));
  Object.assign(lead.ball, { x: 0.3, y: MY, vx: -30, vy: 0, owner: -1, to: -1 });
  for (let i = 0; i < T(60) && lead.phase !== 'over'; i++) step(lead, []);
  assert.deepEqual([lead.phase, lead.score, lead.win, lead.et], ['over', [0, 1], 1, 0]);
});

await test('승부차기: both choose a way within three seconds; the same way is a save, no choice is the middle (2026-12-21)', () => {
  const T = (sec) => Math.round(sec * TICK_HZ);
  const start = (seed = 4) => {
    const st = createMatchKo({ home: team(), away: team(), seed, seconds: 2, extra: 1, decide: true });
    for (let i = 0; i < T(30) && st.phase !== 'pens'; i++) step(st, []);
    assert.equal(st.phase, 'pens');
    return st;
  };
  const st = start();
  assert.deepEqual([st.pk.n, st.pk.sc, st.pk.stage, lastEv(st)], [0, [0, 0], 0, 'pens']);
  // the kicker stands behind the ball at the spot, the other keeper on his line, between the posts
  const kicker = st.players[st.pk.kicker], keeper = st.players[st.pk.keeper];
  assert.equal(kicker.side, st.pk.side); assert.equal(keeper.side, 1 - st.pk.side);
  assert.ok(Math.abs(keeper.x - (st.pk.side === 0 ? FIELD.w : 0)) < 1.5 && Math.abs(keeper.y - MY) < 0.01);
  assert.ok(Math.abs(st.ball.y - MY) < 0.01 && st.ball.owner === -1);
  // one kick: what each side sends, and what came of it
  const kick = (m, kickerK, keeperK, { early = false, kn } = {}) => {
    const n = m.pk.n, side = m.pk.side;
    const inp = [null, null];
    inp[side] = kickerK ? { k: kickerK, kn: kn ?? n } : null;
    inp[1 - side] = keeperK ? { k: keeperK, kn: kn ?? n } : null;
    const before = [m.pk.sc[0], m.pk.sc[1]];
    let ticks = 0, shownAt = -1;
    while (m.phase === 'pens' && m.pk.n === n && ticks < T(20)) {
      step(m, early || ticks > T(PK_LEAD_S) + 2 ? inp : []);
      ticks += 1;
      if (shownAt < 0 && m.pk.stage === 1) shownAt = ticks;
    }
    return { side, scored: m.pk.sc[side] - before[side], other: m.pk.sc[1 - side] - before[1 - side], shownAt, kd: m.pk.kd, gd: m.pk.gd };
  };
  // different ways: a goal, shown as soon as both have chosen (well before the three seconds are over)
  let r = kick(st, 1, 3);
  assert.deepEqual([r.scored, r.other], [1, 0]);
  assert.ok(r.shownAt < T(PK_LEAD_S) + T(1), `no waiting once both have chosen: ${r.shownAt}`);
  // the same way: saved
  r = kick(st, 3, 3);
  assert.deepEqual([r.scored, r.other], [0, 0]);
  // only the kicker chooses: the keeper stands in the middle after the three seconds - a goal at the side, a save in the middle
  r = kick(st, 1, 0);
  assert.equal(r.scored, 1);
  assert.ok(r.shownAt >= T(PK_PICK_S + PK_LEAD_S) - 1, `the full time was given: ${r.shownAt}`);
  r = kick(st, 2, 0);
  assert.equal(r.scored, 0, 'the middle at a keeper who stands there');
  // only the keeper chooses: the ball goes to the middle - in, unless he stayed there
  r = kick(st, 0, 3);
  assert.equal(r.scored, 1);
  r = kick(st, 0, 2);
  assert.equal(r.scored, 0);
  // a choice sent before the choosing opens counts once it opens; one that names another kick never does
  const m2 = start(9);
  r = kick(m2, 1, 3, { early: true });
  assert.equal(r.scored, 1);
  r = kick(m2, 1, 3, { kn: 77 });
  assert.equal(r.scored, 0, 'both stood for the middle: saved');
  // the picture: the ways are not told while they are being chosen
  const m3 = start(5);
  const s3 = m3.pk.side;
  const inp3 = [null, null];
  inp3[s3] = { k: 3, kn: 0 };
  for (let i = 0; i < T(PK_LEAD_S) + 6; i++) step(m3, inp3);
  let pic = readSnap(JSON.parse(JSON.stringify(snapOf(m3)))).pk;
  assert.deepEqual([pic.stage, pic.picked[s3], pic.picked[1 - s3], pic.kd, pic.gd], [0, true, false, 1, 1], 'chosen, but not which way');
  while (m3.pk.stage === 0) step(m3, inp3);
  for (let i = 0; i < T(1); i++) step(m3, inp3);
  pic = readSnap(snapOf(m3)).pk;
  assert.deepEqual([pic.stage, pic.kd, pic.gd, pic.goal, pic.sc[s3], pic.log[s3]], [1, 2, 1, 1, 1, [1]]);
  assert.equal(readSnap({ ...snapOf(m3), pk: [1, 'x'] }), null);
  // who has won: ahead by more than the other can still score in the first five, then one each until one is ahead
  const W = (a, b) => pensWinner({ sc: [a.filter(Boolean).length, b.filter(Boolean).length], log: [a, b] });
  assert.equal(W([1, 1, 1], [0, 0, 0]), 0);
  assert.equal(W([1, 1, 1], [0, 0]), -1, 'three behind with three to come');
  assert.equal(W([1, 0, 1], [1, 1, 1, 1]), -1);
  assert.equal(W([1, 0, 0, 0], [1, 1, 1, 1]), 1);
  assert.equal(W([1, 1, 1, 1, 1], [1, 1, 1, 1, 1]), -1);
  assert.equal(W([1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1]), -1, 'the other has his kick still');
  assert.equal(W([1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 0]), 0);
  assert.equal(PK_KICKS, 5);
  // computers: every match gets its winner, and it is the one ahead in the 승부차기
  for (let seed = 1; seed <= 12; seed++) {
    const m = createMatchKo({ home: team(), away: team(), seed, ai: [true, true], seconds: 3, extra: 1, decide: true });
    for (let i = 0; i < T(600) && m.phase !== 'over'; i++) step(m, []);
    assert.equal(m.phase, 'over', `seed ${seed}`);
    assert.ok(m.win === 0 || m.win === 1);
    if (m.pk && !m.pk.toss) assert.equal(m.pk.sc[m.win] > m.pk.sc[1 - m.win], true);
    else if (!m.pk) assert.ok(m.score[m.win] > m.score[1 - m.win]);
  }
  // two players who never choose: every kick is saved, and after PK_MAX each a coin is tossed
  const idle = start(6);
  for (let i = 0; i < T(600) && idle.phase !== 'over'; i++) step(idle, []);
  assert.deepEqual([idle.phase, idle.pk.sc, idle.pk.log[0].length, idle.pk.log[1].length, idle.pk.toss], ['over', [0, 0], PK_MAX, PK_MAX, 1]);
  assert.ok(idle.win === 0 || idle.win === 1);
  assert.ok(PK_SHOW_S > 0.6);
});

await test('코인 내기 over the line: both must name the same stake; a level match goes on to a winner that both hear (2026-12-21)', async () => {
  assert.deepEqual([0, 1000, 999.9, -1, 'a', 9e9].map(cleanBet), [0, 1000, 999, 0, 0, BET_MAX]);
  const mk = (timers, hb, gb, extra = {}) => {
    const [la, lb] = linkPair();
    const out = { host: { end: null, start: null }, guest: { end: null, start: null, last: null } };
    out.h = createSession({ role: 'host', link: la, team: team(85, '231', '홈'), name: '호스트', seed: 7, timers, bet: hb, seconds: 2, extra: 1, ...extra,
      onStart: (x) => { out.host.start = x; }, onEnd: (r) => { out.host.end = r; } });
    out.g = createSession({ role: 'guest', link: lb, team: team(85, '231', '원정'), name: '게스트', timers, bet: gb, seconds: 2,
      onStart: (x) => { out.guest.start = x; }, onFrame: (s) => { out.guest.last = s; }, onEnd: (r) => { out.guest.end = r; } });
    return out;
  };
  // different stakes: no match on either side
  let timers = fakeTimers();
  let s = mk(timers, 5000, 1000);
  await timers.advance(300);
  assert.deepEqual([s.host.start, s.guest.start], [null, null]);
  assert.deepEqual([s.host.end.reason, s.host.end.started, s.guest.end.reason, s.guest.end.started], ['bet', false, 'bet', false]);
  // the same stake: the match is level after two seconds and one more, so it goes to the 승부차기; the guest always
  // shoots and dives 위, the host never chooses (the middle): the guest scores every kick and saves none of the
  // host's middle kicks... the host's go in (위 against the middle), so the guest must win by the saves it makes not
  timers = fakeTimers();
  s = mk(timers, 5000, 5000);
  await timers.advance(100);
  assert.ok(s.host.start && s.guest.start);
  for (let i = 0; i < 600 && !s.host.end; i++) {
    const pk = s.guest.last ? s.guest.last.pk : null;
    // the guest: 위 when it kicks, 가운데 when it keeps (where the host's unchosen kicks go)
    if (pk) s.g.setInput({ k: pk.side === 1 ? 1 : 2, kn: pk.n });
    await timers.advance(500, 20);
  }
  assert.ok(s.host.end && s.guest.end, 'both ended');
  assert.deepEqual([s.host.end.reason, s.guest.end.reason], ['full', 'full']);
  assert.deepEqual(s.host.end.score, s.guest.end.score);
  assert.equal(s.host.end.score[0], s.host.end.score[1], 'level in the match itself');
  assert.deepEqual([s.host.end.win, s.guest.end.win], [1, 1], 'the guest won it, and both know');
  assert.deepEqual(s.host.end.pk, s.guest.end.pk);
  assert.deepEqual(s.host.end.pk, [0, 3], 'three in, three saved: over after six kicks');
  // without a stake the same match simply ends level
  timers = fakeTimers();
  s = mk(timers, 0, 0);
  await timers.advance(100);
  for (let i = 0; i < 200 && !s.host.end; i++) await timers.advance(500, 20);
  assert.deepEqual([s.host.end.reason, s.host.end.win, s.host.end.pk, s.guest.end.win, s.guest.end.pk], ['full', -1, null, -1, null]);
  // a match of the 온라인 4강 토너먼트 (2026-12-21): no stake, and still it must have a winner (the host's decide)
  timers = fakeTimers();
  s = mk(timers, 0, 0, { decide: true });
  await timers.advance(100);
  for (let i = 0; i < 600 && !s.host.end; i++) {
    const pk = s.guest.last ? s.guest.last.pk : null;
    if (pk) s.g.setInput({ k: pk.side === 1 ? 1 : 2, kn: pk.n });
    await timers.advance(500, 20);
  }
  assert.deepEqual([s.host.end.reason, s.guest.end.reason], ['full', 'full']);
  assert.deepEqual([s.host.end.win, s.guest.end.win], [1, 1], 'a winner without a stake');
  assert.deepEqual(s.host.end.pk, s.guest.end.pk);
});

await test('a helper role stays with its player until another is clearly nearer (2026-12-22): no swapping tick by tick', () => {
  assert.equal(ROLE_KEEP, 2.5);
  const mk = (ax, bx) => ({ ctl: [0, N], players: [{ side: 0, pos: 'MF', x: ax, y: 0, stun: 0 }, { side: 0, pos: 'MF', x: bx, y: 0, stun: 0 }, { side: 0, pos: 'GK', x: 1, y: 0, stun: 0 }, { side: 1, pos: 'MF', x: 0, y: 0, stun: 0 }] });
  // the ball at 0: player 0 had the role; player 1 is nearer by less than ROLE_KEEP -> he keeps it; by more -> it goes over
  let st = mk(10, 9); st.ctl = [3, N];
  assert.equal(keepRole(st, 0, 0, 1, 0, 0), 0);
  st = mk(10, 7.6); st.ctl = [3, N];
  assert.equal(keepRole(st, 0, 0, 1, 0, 0), 0);
  st = mk(10, 7.4); st.ctl = [3, N];
  assert.equal(keepRole(st, 0, 0, 1, 0, 0), 1);
  // nobody had it, or the same one: the nearest
  st = mk(10, 9); st.ctl = [3, N];
  assert.equal(keepRole(st, 0, -1, 1, 0, 0), 1);
  assert.equal(keepRole(st, 0, 1, 1, 0, 0), 1);
  assert.equal(keepRole(st, 0, 0, -1, 0, 0), -1);
  // the one who had it cannot have it any more: steered now, stunned, a keeper, the other side
  st = mk(10, 9); st.ctl = [0, N];
  assert.equal(keepRole(st, 0, 0, 1, 0, 0), 1, 'the player a side steers has no role');
  st = mk(10, 9); st.ctl = [3, N]; st.players[0].stun = 5;
  assert.equal(keepRole(st, 0, 0, 1, 0, 0), 1);
  assert.equal(keepRole(st, 0, 2, 1, 0, 0), 1, 'never the keeper');
  assert.equal(keepRole(st, 0, 3, 1, 0, 0), 1, 'never the other side');
  // in a match: over a long stretch of play a side's presser changes far less often than every tick
  let swaps = 0, ticks = 0;
  for (const seed of [5, 23]) {
    const m = createMatch({ home: team(85), away: team(85), seed, ai: [true, true] });
    let last = [-1, -1];
    for (let t = 0; t < S30(2400); t++) {
      step(m);
      if (m.phase !== 'play') { last = [-1, -1]; continue; }
      for (let side = 0; side < 2; side++) {
        const pr = m.mind[side].roles[0];   // (the presser, be he led or the computer's own man)
        if (pr >= 0 && last[side] >= 0) { ticks += 1; if (pr !== last[side]) swaps += 1; }
        last[side] = pr;
      }
    }
  }
  assert.ok(ticks > 500, `pressing happened (${ticks})`);
  assert.ok(swaps / ticks < 0.05, `the presser changed on ${swaps} of ${ticks} ticks`);
});

await test('a pass pressed while a pass is on its way to my player is played first time; a press too early is forgotten (2026-12-22)', () => {
  assert.equal(FIRST_TIME_S, 0.5);
  const start = () => {
    const st = createMatch({ home: team(), away: team(), seed: 9 });
    run(st, TICK_HZ * 2);
    for (const p of st.players) if (p.side === 1) { p.x = FIELD.w - 6; p.y = 4 + p.slot * 3; }   // nobody of the other side near
    press(st, [{ mx: -1, my: 0, a: 1, b: 0 }, {}]);
    assert.ok(st.ball.owner === -1 && st.ball.to > 0, 'a pass back is on its way');
    return st;
  };
  // without a second press he takes the ball and keeps it
  let st = start();
  const to = st.ball.to;
  let n0 = st.ev.n;
  run(st, TICK_HZ * 2, [{ mx: 0, my: 0, a: 1, b: 0 }, {}]);
  assert.equal(st.ball.owner, to);
  assert.deepEqual(told(st).filter((e) => e.n > n0), []);
  // pressed again just before it arrives: kept (st.buf), and played the tick he has it
  st = start();
  n0 = st.ev.n;
  let pressed = false, held = 0, passed2 = false;
  for (let t = 0; t < TICK_HZ * 2 && !passed2; t++) {
    const d = Math.hypot(st.ball.x - st.players[st.ball.to >= 0 ? st.ball.to : 0].x, st.ball.y - st.players[st.ball.to >= 0 ? st.ball.to : 0].y);
    if (!pressed && st.ball.owner < 0 && st.ball.to >= 0 && d < 6) pressed = true;
    step(st, [{ mx: 1, my: 0, a: pressed ? 2 : 1, b: 0 }, {}]);
    if (pressed && st.buf[0]) held += 1;
    if (pressed && st.ev.list.some((e) => e.n > n0 && PASSES.includes(e.name))) passed2 = true;
  }
  assert.ok(pressed, 'the press came while the pass was on its way');
  assert.ok(held >= 1, 'it was kept');
  assert.ok(passed2, 'and the ball was played on without another press');
  assert.equal(st.buf[0], null);
  assert.notEqual(st.ball.owner, to, 'he did not keep it');
  // the leg went back while the ball was still on its way: it left again next to at once
  {
    const l = st.ev.list, got = l.findIndex((e) => e.n > n0 && e.name === 'touch'), on = l.findIndex((e) => e.n > n0 && PASSES.includes(e.name));
    assert.ok(got >= 0 && on > got && l[on].tick - l[got].tick <= 2, `touched and played on in ${got >= 0 && on > got ? l[on].tick - l[got].tick : '?'} ticks`);
  }
  // pressed, and the ball never comes (it lies still far away): forgotten after FIRST_TIME_S
  st = start();
  Object.assign(st.ball, { vx: 0, vy: 0, x: 5, y: 5 });
  const rcv = st.players[st.ball.to];
  rcv.x = 80; rcv.y = 80;
  step(st, [{ mx: 0, my: 0, a: 2, b: 0 }, {}]);
  assert.ok(st.buf[0], 'kept at first');
  for (let t = 0; t < TICK_HZ * FIRST_TIME_S + 2; t++) { rcv.x = 80; rcv.y = 80; rcv.vx = 0; rcv.vy = 0; Object.assign(st.ball, { vx: 0, vy: 0, x: 5, y: 5 }); step(st, [{ mx: 0, my: 0, a: 2, b: 0 }, {}]); }
  assert.equal(st.buf[0], null, 'forgotten');
  // a press without the ball that is not a pass to him is the tackle it always was: nothing is kept
  st = createMatch({ home: team(), away: team(), seed: 9 });
  run(st, TICK_HZ * 2);
  step(st, [{}, { mx: 0, my: 0, a: 1, b: 0 }]);
  step(st, [{}, { mx: 0, my: 0, a: 2, b: 0 }]);
  assert.equal(st.buf[1], null);
});

await test('a ball that is over the goal line is a goal even when a keeper stands beside its way behind the line (2026-12-22)', () => {
  const st = createMatch({ home: team(), away: team(), seed: 3 });
  run(st, TICK_HZ * 2);
  for (const p of st.players) { p.x = p.side === 0 ? 20 : 30; p.y = 5 + p.slot * 2; p.vx = 0; p.vy = 0; }
  const gk = st.players.find((p) => p.side === 1 && p.pos === 'GK');
  // the ball crosses the line 0.6 m beside the middle, steeply; the keeper stands 4.2 m to the side, right on his
  // line: nearer than his reach to where the ball is after the tick (behind the line), further than it from the
  // stretch up to the line
  gk.x = FIELD.w - 0.05; gk.y = MY + 4.2;
  Object.assign(st.ball, { x: FIELD.w - 0.3, y: MY, vx: 30, vy: 60, owner: -1, to: -1, last: 2, kick: 2, no: -1, shot: -1 });
  st.ctl = [0, N];
  step(st);
  assert.deepEqual(st.score, [1, 0]);
  assert.equal(st.phase, 'goal');
  // a keeper in its way before the line still gets to it
  const st2 = createMatch({ home: team(), away: team(), seed: 3 });
  run(st2, TICK_HZ * 2);
  for (const p of st2.players) { p.x = p.side === 0 ? 20 : 30; p.y = 5 + p.slot * 2; p.vx = 0; p.vy = 0; }
  const gk2 = st2.players.find((p) => p.side === 1 && p.pos === 'GK');
  gk2.x = FIELD.w - 1.5; gk2.y = MY;
  Object.assign(st2.ball, { x: FIELD.w - 3, y: MY, vx: 60, vy: 0, owner: -1, to: -1, last: 2, kick: 2, no: -1, shot: -1 });
  step(st2);
  assert.deepEqual(st2.score, [0, 0], 'saved or pushed away, not through him');
  assert.ok(['catch', 'parry'].includes(lastEv(st2)));
});

await test('the picture\'s shake: strongest at a goal, gone after SHAKE_MS, never more than SHAKE_M (2026-12-22)', () => {
  assert.ok(SHAKE.goal === 1 && SHAKE.own === 1 && SHAKE.catch < SHAKE.goal && SHAKE.parry === SHAKE.catch && SHAKE.power < SHAKE.catch);
  assert.ok(!('pass' in SHAKE) && !('shot' in SHAKE) && !('steal' in SHAKE), 'only the big moments');
  assert.ok(SHAKE_MS <= 500 && SHAKE_M <= 1);
  assert.deepEqual(shakeAt(1, SHAKE_MS), { x: 0, y: 0 });
  assert.deepEqual(shakeAt(1, 9999), { x: 0, y: 0 });
  assert.deepEqual(shakeAt(0, 10), { x: 0, y: 0 });
  assert.deepEqual(shakeAt(1, -5), { x: 0, y: 0 });
  let top = 0, late = 0, moved = false;
  for (let ms = 0; ms < SHAKE_MS; ms += 5) {
    const o = shakeAt(1, ms);
    const d = Math.hypot(o.x, o.y);
    top = Math.max(top, d);
    if (ms > SHAKE_MS * 0.8) late = Math.max(late, d);
    if (d > 0.05) moved = true;
    assert.ok(Math.abs(o.x) <= SHAKE_M && Math.abs(o.y) <= SHAKE_M);
    const weak = shakeAt(SHAKE.power, ms);
    assert.ok(Math.hypot(weak.x, weak.y) <= d + 1e-9, 'a weaker moment shakes less');
  }
  assert.ok(moved && top <= SHAKE_M * 1.25);
  assert.ok(late < 0.06, `it fades out (${late})`);
});

await test('every player is drawn facing the way he runs (2026-12-22: all fourteen ran backwards)', () => {
  // the drawing itself looks up: a keeper holds his gloves out in front of him
  const glove = /hl-p-h1" cx="[-\d.]+" cy="([-\d.]+)"/.exec(playerSVG({ key: 'gk', team: 'att', role: '' }, '#ffffff', '#121212'));
  assert.ok(Number(glove[1]) < -0.5, 'drawn facing up');
  // up (0, -1), turned clockwise by what the view puts into the sprite's rotate(); the picture says the way in radians
  const front = (m, i) => { const a = (faceDeg(readSnap(snapOf(m)).players[i].dir) * Math.PI) / 180; return [Math.sin(a), -Math.cos(a)]; };
  // a steered player holds one of the four arrows
  for (const [mx, my] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const st = createMatch({ home: team(), away: team(), seed: 21 });
    run(st, TICK_HZ * 2);
    st.players.forEach((p, i) => { if (i) { p.x = 5 + i; p.y = 4; } });
    Object.assign(st.players[0], { x: 80, y: MY });
    run(st, TICK_HZ, [{ mx, my }, {}]);
    const p = st.players[st.ctl[0]];
    assert.ok(p.vx * mx + p.vy * my > 6, 'he runs that way');
    const f = front(st, st.ctl[0]);
    assert.ok(f[0] * mx + f[1] * my > 0.99, `running (${mx}, ${my}) he looks (${f.map((v) => v.toFixed(2))})`);
  }
  // in a match: everybody who runs, not in the middle of a turn
  const st = createMatch({ home: team(), away: team(90, '312'), seed: 8, ai: [true, true] });
  const off = [];
  for (let t = 0; t < S30(2400); t++) {
    step(st);
    if (st.phase !== 'play' || t % 5) continue;
    st.players.forEach((p, i) => { const v = Math.hypot(p.vx, p.vy); if (v < 5) return; const f = front(st, i); off.push((Math.acos(Math.max(-1, Math.min(1, (f[0] * p.vx + f[1] * p.vy) / v))) * 180) / Math.PI); });
  }
  off.sort((a, b) => a - b);
  assert.ok(off.length > 1000, `enough runs (${off.length})`);
  assert.ok(off[off.length >> 1] < 3, `half of them within 3 degrees (${off[off.length >> 1].toFixed(1)})`);
  assert.ok(off.filter((d) => d > 90).length < off.length * 0.03, 'next to nobody runs backwards');
});

// my slot 1 has the ball at (75, 45), a free team-mate (slot 2) stands `d` metres off about in the direction (mx, my) - the
// arrows know eight directions, he stands `aside` metres beside that line -; nobody else is near
function passSetup(seed, mx, my, d, aside = d * 0.3) {
  const st = createMatch({ home: team(), away: team(), seed });
  run(st, TICK_HZ * 2);
  st.players.forEach((p, i) => { Object.assign(p, { x: i < N ? 20 + i : 6 + i, y: i < N ? 96 : 3, vx: 0, vy: 0 }); if (i >= N) p.stun = 1e6; });
  Object.assign(st.players[1], { x: 75, y: 45, dx: mx, dy: my });
  Object.assign(st.players[2], { x: 75 + mx * d + my * aside, y: 45 + my * d + mx * aside });
  Object.assign(st.ball, { x: 76, y: 45, vx: 0, vy: 0, owner: 1, to: -1, no: -1, noT: 0, safe: 0, dead: 0, deadBy: -1 });
  st.ctl[0] = 1;
  step(st, [{ mx, my }, {}]);
  press(st, [{ mx, my, a: 1 }, {}]);
  assert.equal(st.ball.to, 2, 'the pass is meant for him');
  assert.equal(st.ctl[0], 2, 'whom I steer now');
  return st;
}
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

await test('a pass reaches its man although the arrow is still held (2026-12-22: he ran away from the ball)', () => {
  for (const [mx, my] of DIRS) for (const d of [9, 14, 20, 27]) for (const [name, hand] of [['held', { mx, my }], ['let go', {}], ['turned round', { mx: -mx, my: -my }], ['turned aside', { mx: my, my: mx }]]) {
    const st = passSetup(40 + d, mx, my, d);
    let t = 0;
    while (st.ball.owner < 0 && t++ < TICK_HZ * 4) step(st, [{ ...(t < 4 ? { mx, my } : hand), a: 1 }, {}]);
    assert.equal(st.ball.owner, 2, `${d} m towards (${mx}, ${my}), the arrow ${name}`);
  }
  // the kick-off goes back by itself while a newcomer holds "forwards" (or anything else): his side keeps the ball
  for (const formation of ['321', '231', '222', '312']) for (const kick of [0, 1]) for (const [mx, my] of DIRS) {
    const st = createMatchKo({ home: team(85, formation), away: team(85, formation), seed: 60, kick, ai: [kick === 1, kick === 0] });
    const ins = kick ? [{}, { mx, my }] : [{ mx, my }, {}];
    let t = 0;
    while (t++ < S30(300) && !(st.phase === 'play' && st.ko <= 0 && st.ball.owner >= 0)) step(st, ins);
    assert.equal(Math.floor(st.ball.owner / N), kick, `${formation}, (${mx}, ${my}) held at my kick-off`);
  }
});

await test('receive assist: the hand has the player back at his first touch, when the time is over, or when it calls him off', () => {
  assert.equal(RECEIVE_S, 0.9);
  // his first touch: from there he goes where the arrow points (the pass came down to him, he turns up with it)
  let st = passSetup(3, 0, 1, 14);
  while (st.ball.owner < 0) step(st, [{ mx: 0, my: -1, a: 1 }, {}]);
  const y0 = st.players[2].y;
  run(st, TICK_HZ, [{ mx: 0, my: -1, a: 1 }, {}]);
  assert.equal(st.ball.owner, 2);
  assert.ok(st.players[2].y < y0 - 5, 'he goes where the stick points');
  // a ball that does not come: after RECEIVE_S (here the line is cut: it lies still far away) he is the hand's again,
  // and another team-mate goes for it
  st = passSetup(3, 0, 1, 14);
  const still = { x: 75, y: 20, vx: 0, vy: 0 };
  Object.assign(st.players[3], { x: 80, y: 14 });
  let back = 0;
  for (let t = 1; t <= TICK_HZ * 3 && !back; t++) {
    Object.assign(st.ball, still);
    const p = st.players[2], vy = p.vy;
    if (t === S30(10)) assert.equal(st.hp[0][2], -1, 'while the pass is his nobody else runs for it');
    step(st, [{ mx: 0, my: 1, a: 1 }, {}]);
    if (p.vy > vy + 0.2) back = t;   // (his way changes; since 2026-12-23 he has to brake first)
  }
  assert.ok(back >= TICK_HZ * RECEIVE_S - 1 && back <= TICK_HZ * 2, `the stick has him back after ${(back / TICK_HZ).toFixed(2)} s`);
  assert.equal(st.hp[0][2], 3, 'a team-mate goes for the ball from then on');
  for (let t = 0; t < TICK_HZ * 2 && st.ball.owner < 0; t++) { Object.assign(st.ball, st.ball.owner < 0 ? still : {}); step(st, [{ mx: 0, my: 1, a: 1 }, {}]); }
  assert.equal(st.ball.owner, 3, 'the ball is not left to nobody');
  // called off: the arrow is turned right round, and that way is not where the ball is: his at once
  st = passSetup(3, 0, 1, 14);
  Object.assign(st.ball, { x: 75, y: 90, vx: 0, vy: 0 });
  run(st, S30(4), [{ mx: 0, my: 1, a: 1 }, {}]);
  assert.ok(st.ball.rcv.t > 0);
  run(st, S30(12), [{ mx: 0, my: -1, a: 1 }, {}]);
  assert.equal(st.ball.rcv.t, 0);
  assert.ok(st.players[2].vy < -4, 'he runs the way the stick says');
  // all of it is plain data: a copy of the state in the middle of a pass plays on the same
  st = passSetup(9, 1, 0, 20);
  const copy = JSON.parse(JSON.stringify(st));
  for (const m of [st, copy]) run(m, TICK_HZ * 2, [{ mx: 1, my: 0.4, a: 1 }, { mx: -1, my: 0 }]);
  assert.equal(JSON.stringify(copy), JSON.stringify(st));
});

await test('the guest believes an "end" only when its own clock is at the end (2026-12-22: 9:0 a second after the kick-off took the stake)', async () => {
  // a guest whose "host" is the test: it sends whatever it likes
  const mk = (timers, o = {}) => {
    const [la, lb] = linkPair();
    const out = { end: null, say: (m) => la.send(JSON.stringify(m)), la };
    out.g = createSession({ role: 'guest', link: lb, team: team(), name: '게스트', timers, bet: 5000, ...o, onEnd: (r) => { out.end = r; } });
    out.say({ y: 'go', v: LIVE_VERSION, teams: [team(), team()], names: ['호스트', '게스트'], len: o.len || MATCH_TICKS, w: o.w || 0, b: 5000 });
    return out;
  };
  const m = createMatch({ home: team(), away: team(), seed: 1 });
  run(m, S30(60));
  const pic = (o) => ({ y: 's', s: { ...snapOf(m), ...o } });
  const OVER = PHASES.indexOf('over'), end = { y: 'end', g: [], st: null };
  let timers = fakeTimers();
  let s = mk(timers);
  await timers.advance(1000, 50);
  s.say(pic({}));
  s.say({ ...end, sc: [9, 0], w: 0 });
  await timers.advance(100);
  assert.deepEqual([s.end.reason, s.end.void, s.end.score, s.end.win], ['lost', true, [0, 0], -1], 'a match broken off, its score is nothing');
  // the same with a last picture that says "over", and with a match that is said to be two seconds long
  for (const len of [MATCH_TICKS, TICK_HZ * 2]) {
    timers = fakeTimers();
    s = mk(timers, { len });
    for (let k = 0; k < 10; k++) { await timers.advance(1000, 100); s.say(pic({ n: 200 + k })); }
    s.say(pic({ n: 500, ph: [OVER, 0, 0], c: len, sc: [9, 0] }));
    s.say(end);
    await timers.advance(100);
    assert.deepEqual([s.end.reason, s.end.void], ['lost', true], `said to last ${len} ticks`);
  }
  // no "over" picture before it: broken off too, however late
  timers = fakeTimers();
  s = mk(timers);
  for (let k = 0; k < 155; k++) { await timers.advance(1000, 250); s.say(pic({ n: 200 + k })); }
  s.say(end);
  await timers.advance(100);
  assert.deepEqual([s.end.reason, s.end.void], ['lost', true]);
  // the real thing: a whole match on the guest's clock; the wait for 확인 and a stop do not count towards it
  for (const cheat of [true, false]) {
    timers = fakeTimers();
    s = mk(timers, { w: 1 });
    let n = 1000;
    const play = async (sec, ph) => { for (let k = 0; k < sec; k++) { await timers.advance(1000, 250); s.say(ph === 'wait' ? { y: 'w', ok: [0, 0] } : ph === 'stop' ? { y: 'pz', on: 1, by: 0, left: [2, 3], ms: 9000 } : pic({ n: (n += 2) })); } };
    await play(20, 'wait');
    s.say({ y: 'k', ok: [1, 1] });
    await play(60);
    await play(25, 'stop');
    s.say({ y: 'pz', on: 0, by: 0, left: [2, 3], ms: 0 });
    await play(cheat ? 80 : 90);
    s.say(pic({ n: 1e6, ph: [OVER, 0, 0], c: MATCH_TICKS, sc: [2, 1] }));
    s.say(end);
    await timers.advance(100);
    if (cheat) assert.deepEqual([s.end.reason, s.end.void], ['lost', true], `140 of 150 s, ${END_EARLY_MS} ms are let pass`);
    else assert.deepEqual([s.end.reason, s.end.void, s.end.score, s.end.win], ['full', false, [2, 1], 0]);
  }
  // an ordinary end is never void
  timers = fakeTimers();
  const plain = twoSessions(timers);
  await timers.advance(500, 11);
  plain.h.leave();
  await timers.advance(100);
  assert.deepEqual([plain.host.end.void, plain.guest.end.void, plain.guest.end.reason], [false, false, 'left']);
});

await test('the guest\'s team is looked at before the match begins: real cards, no more OVR than they can have, no stronger than the invited one (2026-12-22)', async () => {
  const save = L.newSave();
  for (const c of buildDB().cards) L.addCopy(save, c.id);
  save.bestXI = { formation: '321', slots: L.autoBestXISlots(save, '321'), at: 0, auto: true };
  const mine = G.practiceTeam(save, G.BESTXI_AT).team;
  const sent = liveTeam({ name: '게스트', formation: mine.formation, players: mine.players });
  const mean = (t) => t.players.reduce((s, p) => s + p.ovr, 0) / t.players.length;
  // an honest team plays as it is
  const same = liveTeam(fairTeam(sent, mine.power));
  assert.deepEqual(same, sent);
  // seven times 124: brought down to the 경기력 of the invitation, and to what each card can have at all
  const big = { ...sent, players: sent.players.map((p) => ({ ...p, ovr: 124, name: '<b>가짜</b>', ps: ['power', 'finesse', 'chip'] })) };
  const cut = fairTeam(big, mine.power);
  assert.ok(mean(cut) <= mine.power + 1.5 && mean(cut) > mine.power - 2, `${mean(big)} came down to ${mean(cut).toFixed(1)} (invited: ${mine.power})`);
  assert.deepEqual(liveTeam(cut).players.map((p) => [p.name, p.ps]), sent.players.map((p) => [p.name, p.ps]), 'names and styles come from the cards');
  const db = buildDB();
  for (const p of fairTeam(big, 0).players) { const c = db.byId[p.id]; assert.ok(p.ovr <= Math.min(124, c.ovr + 3 + 5 * L.enhGain(c.id)), 'never above the card with its chemistry and five stars'); }
  // stars that the invitation knew of stay
  const starred = JSON.parse(JSON.stringify(save));
  for (const id of new Set(mine.ids)) starred.enh[id] = 2;
  const strong = G.practiceTeam(starred, G.BESTXI_AT).team;
  assert.ok(strong.power > mine.power);
  assert.deepEqual(fairTeam(liveTeam({ formation: strong.formation, players: strong.players }), strong.power).players.map((p) => p.ovr), strong.players.map((p) => p.ovr));
  // no line-up of real cards: no team
  for (const junk of [null, {}, { formation: mine.formation, players: [] }, { ...sent, players: sent.players.slice(0, 6) }, { ...sent, players: sent.players.map((p, i) => (i ? p : { ...p, id: 'no-such-card' })) }]) assert.equal(fairTeam(junk, 90), null);

  // over the line: the team that was looked at is the one both play with; a refused one ends it before anything starts
  const meet = async (checkTeam) => {
    const timers = fakeTimers();
    const [la, lb] = linkPair();
    const out = { host: { start: null, end: null }, guest: { start: null, end: null } };
    const g = createSession({ role: 'guest', link: lb, team: big, name: '게스트', timers, onStart: (x) => { out.guest.start = x; }, onEnd: (r) => { out.guest.end = r; } });
    const h = createSession({ role: 'host', link: la, team: team(), name: '호스트', timers, checkTeam, onStart: (x) => { out.host.start = x; }, onEnd: (r) => { out.host.end = r; } });
    await timers.advance(1200);
    out.running = timers.running();
    h.destroy(); g.destroy();
    return out;
  };
  let r = await meet((x) => fairTeam(x, mine.power));
  assert.deepEqual(r.host.start.teams[1], liveTeam(cut));
  assert.deepEqual(r.guest.start.teams[1], liveTeam(cut));
  r = await meet(() => null);
  assert.deepEqual([r.host.start, r.guest.start, r.host.end.reason, r.host.end.started, r.guest.end.reason, r.guest.end.started], [null, null, 'team', false, 'team', false]);
  assert.equal(r.running, 0);
});

await test('a screen that leaves in the moment of the kick-off (the stake is gone) leaves no match running behind it (2026-12-22)', async () => {
  const timers = fakeTimers();
  const [la, lb] = linkPair();
  let snaps = 0, hostEnd = null, guestEnd = null;
  const h = createSession({ role: 'host', link: la, team: team(), name: '호스트', timers, onStart: () => h.leave(), onFrame: () => { snaps += 1; }, onEnd: (r) => { hostEnd = r; } });
  createSession({ role: 'guest', link: lb, team: team(), name: '게스트', timers, onEnd: (r) => { guestEnd = r; } });
  await timers.advance(3000, 20);
  assert.deepEqual([hostEnd.reason, guestEnd.reason, snaps, timers.running()], ['quit', 'left', 0, 0]);
});

await test('the next start of the game: a match that another tab is playing is left alone, one whose page was closed is told, once (2026-12-22)', () => {
  const KEY = 'lab-dreamteam.live-beat';
  const box = new Map();
  const realTimeout = globalThis.setTimeout;
  const later = [];
  globalThis.window = { localStorage: { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) } };
  globalThis.setTimeout = (fn, ms) => { later.push({ fn, ms }); return 0; };
  // a game that starts: its save still holds a 온라인 대전 of the older rules that was never settled (league.dl)
  const start = (beat, open = true) => {
    box.clear(); later.length = 0;
    if (beat) box.set(KEY, typeof beat === 'string' ? beat : JSON.stringify(beat));
    const save = L.newSave();
    for (const c of buildDB().cards) L.addCopy(save, c.id);
    save.bestXI = { formation: '321', slots: L.autoBestXISlots(save, '321'), at: 0, auto: true };
    if (open) assert.equal(G.startLiveDuel(save, G.BESTXI_AT).ok, true);
    const app = { save, toasts: [], commits: 0, viewId: 'lobby', now: () => new Date(), commit() { app.commits += 1; }, toast: (text) => app.toasts.push(text) };
    resetLive();
    startLive(app);
    return app;
  };
  try {
    // nobody plays it any more: a defeat, as before
    let app = start(null);
    assert.equal(G.liveDuelPending(app.save), null);
    assert.deepEqual([app.toasts, later.length], [['지난 온라인 대전을 중간에 나가서 패배 처리'], 0]);
    // a fresh beat: another tab is in the middle of it. Nothing is touched; looked at again later
    app = start({ t: Date.now() - 1500, k: 'bet', n: 5000 });
    assert.ok(G.liveDuelPending(app.save));
    assert.deepEqual([app.toasts, app.commits, later.map((x) => x.ms), box.has(KEY)], [[], 0, [BEAT_FRESH_MS], true]);
    // its tab ended it meanwhile (the beat is gone, and the other tab has settled the save): nothing to say
    box.delete(KEY); app.save.league.dl = null; later[0].fn();
    assert.deepEqual([app.toasts, later.length], [[], 1]);
    // or that tab is dead: the beat grew old
    app = start({ t: Date.now() - 1500, k: 'bet', n: 5000 }, false);
    box.set(KEY, JSON.stringify({ t: Date.now() - BEAT_FRESH_MS - 1, k: 'bet', n: 5000 })); later[0].fn();
    assert.deepEqual([app.toasts, box.has(KEY)], [['지난 코인 내기를 중간에 나가서 패배 · 코인 -5,000'], false]);
    // the page said itself that it was closed: told at once, and only once
    noteLeft('bet', 10000);
    app = start(box.get(KEY), false);
    assert.deepEqual([app.toasts, box.has(KEY), later.length], [['지난 코인 내기를 중간에 나가서 패배 · 코인 -10,000'], false, 0]);
    assert.deepEqual(start(null, false).toasts, []);
    assert.deepEqual(start({ t: 1, k: 'cup', n: 1000, left: 1 }, false).toasts, ['지난 온라인 토너먼트를 중간에 나가서 탈락 · 참가비 1,000 코인은 돌아오지 않음']);
    assert.deepEqual(start({ t: 1, k: 'cup', n: 0, left: 1 }, false).toasts, ['지난 온라인 토너먼트를 중간에 나가서 탈락']);
    // a match with nothing at stake, junk: nothing to say
    for (const beat of [{ t: 1, k: '', n: 0 }, { t: 'x' }, 'not json', '5', 'null']) assert.deepEqual(start(beat, false).toasts, [], JSON.stringify(beat));
  } finally {
    globalThis.setTimeout = realTimeout;
    delete globalThis.window;
    resetLive();
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
