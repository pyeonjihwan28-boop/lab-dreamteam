// demo-feed.mjs - a match that was never played: about eighty seconds of frames and events written by hand, in exactly the
// shape of frameOf() (live-snap.js), for whoever draws or sounds a match and does not want to wait for the engine. It shows
// every act and every event of live-words.js, high balls, spin, dives to both sides and heights, a goal, an own goal, moods and
// plans, the full time, two kicks of a 승부차기. The same call gives the same frames, letter by letter.
//
//   import { demoFeed } from './tests/tools/demo-feed.mjs';          (in the page or in node)
//   const { hz, seconds, frames, teams, scenes } = demoFeed();
//   frames[n]    the moment n / hz seconds after the start; frames[n].events is the ring, as in a match
//   scenes       [{ name, at (s), say }] what is shown from when on: jump there with frames[Math.round(at * hz)]
//
// tests/tools/demo.html plays it in the browser. It says how things look and when they happen, not how football is played:
// nobody should tune the engine by it.

import { ACTS, FIELD, N, TICK_HZ, dangerOf, liveTeam, minuteOf } from '../../game/live-sim.js';
import { PLANS, PLAN_EVEN, moodOf } from '../../game/live-tactics.js';

const W = FIELD.w, MX = W / 2, MY = FIELD.h / 2, G = 9.8, STEP = 1 / TICK_HZ, LEN = 150;
const AWAY = N;            // the first man of the away side; 0 FW, 1..3 MF, 4 5 DF, 6 GK of each
const HOME_AT = [[70, 51], [48, 24], [45, 51], [48, 78], [28, 36], [28, 66], [3, 51]];
const BASE = [...HOME_AT, ...HOME_AT.map(([x, y]) => [W - x, FIELD.h - y])];
const side = (i) => (i < N ? 0 : 1);
/** The way of a runner: he is at his speed after a sixth of it and slows down over the last sixth. */
const ease = (u) => { const r = 1 / 6, q = 1 / (1 - r); return u <= 0 ? 0 : u >= 1 ? 1 : u < r ? (q * u * u) / (2 * r) : u > 1 - r ? 1 - (q * (1 - u) * (1 - u)) / (2 * r) : q * (u - r / 2); };
const mix = (a, b, u) => a + (b - a) * u;

const names = ['이하늘', '박서준', '최민재', '정도윤', '강시우', '조은호', '윤지호'];
const styles = [['power', 'rapid'], ['long'], [], ['finesse'], ['bruiser'], [], ['gkthrow']];
const teamOf = (name, from) => liveTeam({ name, formation: '231', players: names.map((n, i) => ({ id: `demo${from + i}`, name: from ? `상대 ${i + 1}` : n, ovr: 80 + ((i * 7) % 12), ps: styles[i] })) });

/** The script: every scene is told in its own seconds; what it says is only noted here and played below. */
class Script {
  constructor() { this.t = 0; this.scenes = []; this.moves = Array.from({ length: N * 2 }, () => []); this.acts = Array.from({ length: N * 2 }, () => []); this.legs = []; this.says = []; this.sets = []; }
  scene(name, seconds, say, tell) { this.scenes.push({ name, at: this.t, say }); tell(this); this.t += seconds; }
  /** Man i is at (x, y) from t on (a cut). */
  put(i, t, x, y, look) { this.moves[i].push({ t0: this.t + t, t1: this.t + t, x, y, look }); }
  /** Man i goes to (x, y) between t0 and t1. o = { run: 1 (he sprints), look: 'ball' | rad (else the way he goes) }. */
  go(i, t0, t1, x, y, o = {}) { this.moves[i].push({ t0: this.t + t0, t1: this.t + t1, x, y, ...o }); }
  /** Man i does `kind`, his contact at t (its beginning, when it has none). o = { v, dir, len, t0 }. */
  act(i, t, kind, o = {}) { const a = ACTS[kind]; this.acts[i].push({ kind, t0: this.t + (o.t0 ?? t - Math.max(0, a.hit)), len: o.len ?? a.len, hit: a.hit, dir: o.dir, v: o.v ?? 0 }); }
  /** From t on the ball is at the foot ('foot') or in the hands ('hands') of man i. */
  has(i, t, how = 'foot') { this.legs.push({ t0: this.t + t, how, i }); }
  /** The ball goes from where it is to (x, y) between t0 and t1. o = { z (height at the end), low (it does not fly), bend (m), side, back, to, shot (whose) }. */
  ball(t0, t1, x, y, o = {}) { this.legs.push({ t0: this.t + t0, t1: this.t + t1, how: 'way', x, y, z: 0, to: -1, side: 0, back: 0, shot: -1, ...o }); }
  say(t, name, o = {}) { this.says.push({ at: this.t + t, name, ...o }); }
  /** Something of the match itself changes: { phase, score, clock, plan, et, pk, win, goal, sta }. */
  set(t, o) { this.sets.push({ at: this.t + t, ...o }); }
  /** A cut: everybody stands where he would while side `att` attacks (who matters to the scene is put elsewhere after it). */
  shape(t, att = 0) {
    this.set(t, { cut: 1 });
    BASE.forEach(([, y], i) => {
      const own = side(i) === att, k = i % N, x = k === 6 ? 2.6 : own ? [128, 106, 98, 104, 76, 78][k] : W - [92, 116, 124, 118, 134, 136][k];
      this.put(i, t, side(i) ? W - x : x, own || k === 6 ? y : y + 3.5, side(i) ? Math.PI : 0);
    });
  }
  /** Everybody to his place of a kick-off, the ball with man k. */
  kickOff(t, k) {
    BASE.forEach(([x, y], i) => { const own = side(i) === 0 ? Math.min(x, MX - 3) : Math.max(x, MX + 3); this.put(i, t, i === k ? MX - (side(k) ? -1 : 1) * 0.95 : own, i === k ? MY : y, side(i) ? Math.PI : 0); });
    this.has(k, t);
  }
}

function write() {
  const s = new Script();
  s.scene('kickoff', 3.4, '킥오프: 휘슬, 뒤로 보내는 첫 패스, 트래핑', (k) => {
    k.kickOff(0, 0); k.set(0, { phase: 'ready', clock: 0 });
    k.set(1.2, { phase: 'play' }); k.say(1.2, 'whistle', { extra: 1 });
    k.act(0, 1.5, 'pass', { dir: Math.PI }); k.ball(1.5, 2.5, 47, 51, { to: 2, low: 1 }); k.say(1.5, 'pass', { actor: 0, other: 2, power: 0.35, extra: 1 });
    k.act(2, 2.5, 'trap'); k.has(2, 2.5); k.say(2.5, 'touch', { actor: 2, other: 0, power: 0.3, extra: 1 });
    k.go(2, 2.6, 3.4, 49.5, 48.5); k.go(1, 1.4, 3.4, 60, 20); k.go(0, 1.8, 3.4, 86, 46); k.go(AWAY, 1.5, 3.4, 80, 56, { look: 'ball' }); k.go(AWAY + 1, 1.5, 3.4, 106, 74);
  });
  s.scene('passing', 8.2, '짧은 패스, 전력 질주, 높고 긴 패스(회전), 가슴 트래핑, 바운드', (k) => {
    k.act(2, 0.3, 'pass'); k.ball(0.3, 1.45, 68, 17, { to: 1, low: 1 }); k.say(0.3, 'pass', { actor: 2, other: 1, power: 0.45 });
    k.go(1, 0, 1.45, 67, 17); k.act(1, 1.45, 'trap'); k.has(1, 1.45); k.say(1.45, 'touch', { actor: 1, other: 2, power: 0.4, extra: 1 });
    k.go(1, 1.5, 3.4, 84, 13, { run: 1 }); k.set(1.5, { sta: [0.62, 1], over: 1.9 });
    k.act(1, 3.0, 'charge', { len: 0.52 }); k.act(1, 3.6, 'long', { dir: 1.6 }); k.ball(3.6, 6.1, 84, 86, { z: 1.3, to: 3, side: 0.35, back: 0.6 }); k.say(3.6, 'long', { actor: 1, other: 3, power: 0.75 }); k.say(3.6, 'style', { actor: 1, extra: 1 << 4 });
    k.go(3, 0.8, 6, 83.2, 86); k.act(3, 6.1, 'trap', { v: 13 }); k.say(6.1, 'touch', { actor: 3, other: 1, power: 0.5, extra: 1 });
    k.ball(6.1, 6.62, 86, 87, { back: 0.2 }); k.say(6.62, 'bounce', { actor: 3, power: 0.12 }); k.ball(6.62, 6.95, 87.4, 88); k.has(3, 6.95); k.say(6.95, 'touch', { actor: 3, other: 3, power: 0.1, extra: 1 }); k.act(3, 6.95, 'trap');
    k.go(3, 6.2, 8.2, 94, 85); k.go(0, 0, 4, 98, 50); k.go(0, 4, 8, 102, 56); k.go(2, 1, 8, 84, 60);
    k.go(AWAY + 1, 2, 8, 93, 79, { look: 'ball' }); k.go(AWAY + 2, 1, 8, 96, 60, { look: 'ball' }); k.go(AWAY + 3, 1, 8, 98, 44, { look: 'ball' }); k.go(AWAY + 4, 0, 6, 108, 70, { look: 'ball' }); k.go(AWAY + 5, 0, 6, 114, 46, { look: 'ball' });
  });
  s.scene('duel', 7.6, '드리블과 속은 태클, 슬라이딩에 넘어지고 일어남, 몸싸움, 몸으로 막기, 뺏기', (k) => {
    k.act(3, 0.4, 'skill', { v: 0 }); k.say(0.4, 'dribble', { actor: 3, power: 0.5 }); k.set(0.4, { drb: 0 }); k.go(3, 0.1, 1.5, 105, 81, { run: 1 });
    k.go(AWAY + 1, 0.05, 0.75, 97.6, 80.6, { run: 1 }); k.act(AWAY + 1, 0.75, 'tackle', { dir: 0.6 }); k.act(AWAY + 1, 1.05, 'stumble');
    k.go(AWAY + 4, 0.5, 1.75, 106, 78.8, { run: 1 }); k.act(AWAY + 4, 1.75, 'slide', { dir: 1.9 }); k.say(1.75, 'slide', { actor: AWAY + 4, other: 3, power: 0.85, extra: 1 });
    k.act(3, 1.8, 'fall', { dir: 0.3 }); k.act(3, 2.7, 'getup'); k.act(AWAY + 4, 2.7, 'getup');
    k.ball(1.75, 2.6, 99, 71, { low: 1 }); k.go(0, 0.9, 2.65, 98, 69.8); k.go(AWAY + 2, 1.2, 2.65, 99.6, 69.2);
    k.say(2.65, 'clash', { actor: 0, other: AWAY + 2, power: 0.6 }); k.act(0, 2.65, 'stumble', { dir: 2.6 }); k.act(AWAY + 2, 2.65, 'stumble', { len: 0.3 });
    k.ball(2.6, 3.2, 95, 65, { low: 1 }); k.go(2, 1.6, 3.2, 94.4, 64.4); k.has(2, 3.2); k.act(2, 3.2, 'trap'); k.say(3.2, 'touch', { actor: 2, other: AWAY + 4, power: 0.2 });
    k.go(2, 3.3, 4.2, 100, 61.6); k.act(2, 3.9, 'charge', { len: 0.32 }); k.act(2, 4.3, 'shot', { dir: -0.2 }); k.ball(4.3, 4.52, 107.4, 60, { z: 0.8, shot: 2 }); k.say(4.3, 'shot', { actor: 2, power: 0.8 });
    k.go(AWAY + 5, 2.4, 4.4, 108, 59.8, { look: 'ball' }); k.act(AWAY + 5, 4.52, 'block', { v: 8, dir: Math.PI }); k.say(4.52, 'touch', { actor: AWAY + 5, other: 2, power: 0.8, extra: 2 });
    k.ball(4.52, 5.5, 97, 50); k.go(0, 3.4, 5.5, 96.4, 50.6, { run: 1 }); k.has(0, 5.5); k.act(0, 5.5, 'trap'); k.say(5.5, 'touch', { actor: 0, other: AWAY + 5, power: 0.3 });
    k.go(AWAY + 3, 5, 6.4, 97.2, 49.2, { look: 'ball' }); k.act(AWAY + 3, 6.4, 'tackle', { dir: 2.2 }); k.has(AWAY + 3, 6.4); k.act(0, 6.42, 'stumble'); k.say(6.4, 'steal', { actor: AWAY + 3, other: 0, power: 0.6, extra: 1 });
    k.go(AWAY + 3, 6.5, 7.6, 92, 44);
  });
  s.scene('keeper', 15.6, '키퍼: 왼쪽 낮은 다이빙 쳐냄, 오른쪽 높은 다이빙 잡음, 던지기, 정면 쳐냄과 잡기, 길게 차기', (k) => {
    const gk = AWAY + 6, cut = (t, i, x, y) => { k.shape(t); k.put(i, t, x, y); k.has(i, t); };
    // low to one side: pushed round, out to the boards
    cut(0, 0, 133, 47); k.act(0, 0.35, 'charge', { len: 0.45 }); k.act(0, 0.9, 'shot'); k.ball(0.9, 1.5, W - 2.2, 45.2, { z: 0.3, shot: 0 }); k.say(0.9, 'shot', { actor: 0, power: 0.85 }); k.say(0.6, 'danger', { power: 0.62, extra: 0 });
    k.act(gk, 1.5, 'dive', { dir: -Math.PI / 2, v: 3 }); k.go(gk, 1, 1.6, W - 2.4, 46.4, { look: Math.PI }); k.say(1.5, 'parry', { actor: gk, other: 0, power: 0.8, extra: 1 });
    k.ball(1.5, 2.1, W - 0.3, 33, { z: 0.2 }); k.say(2.1, 'board', { power: 0.35, extra: 1 }); k.ball(2.1, 3, 149, 28, { low: 1 }); k.act(gk, 2.4, 'getup');
    // high to the other: held
    cut(3.4, 3, 134, 56); k.act(3, 4.1, 'shot'); k.ball(4.1, 4.75, W - 2.2, 57.4, { z: 2, shot: 3 }); k.say(4.1, 'shot', { actor: 3, power: 0.7 });
    k.act(gk, 4.75, 'dive', { dir: Math.PI / 2, v: 20 }); k.go(gk, 4.2, 4.85, W - 2.4, 56.2, { look: Math.PI }); k.has(gk, 4.75, 'hands'); k.say(4.75, 'catch', { actor: gk, other: 3, power: 0.7, extra: 1 }); k.act(gk, 5.55, 'getup');
    k.go(gk, 6, 6.85, 150, 54); k.act(gk, 6.9, 'throw', { dir: Math.PI }); k.ball(6.9, 7.9, 128, 70, { z: 0, to: AWAY + 5, back: 0.2 }); k.say(6.9, 'throw', { actor: gk, other: AWAY + 5, power: 0.5 }); k.say(6.9, 'style', { actor: gk, extra: 1 << 13 });
    k.put(AWAY + 5, 3.4, 121, 66); k.go(AWAY + 5, 6.4, 7.9, 128.8, 70); k.has(AWAY + 5, 7.9); k.act(AWAY + 5, 7.9, 'trap'); k.say(7.9, 'touch', { actor: AWAY + 5, other: gk, power: 0.4, extra: 1 });
    // straight at him: pushed back, held at the second try, then far up the pitch
    cut(8.4, 2, 130, 51); k.act(2, 8.8, 'shot'); k.ball(8.8, 9.4, W - 3.2, 51.2, { z: 1.4, shot: 2 }); k.say(8.8, 'shot', { actor: 2, power: 0.75 }); k.act(gk, 9.4, 'parry', { v: 14 }); k.say(9.4, 'parry', { actor: gk, other: 2, power: 0.75, extra: 1 });
    k.ball(9.4, 10.2, 139, 49.6, { low: 1 }); k.go(2, 8.9, 10.2, 138.2, 49.4, { run: 1 }); k.has(2, 10.2); k.say(10.2, 'touch', { actor: 2, other: gk, power: 0.2 });
    k.act(2, 10.5, 'shot'); k.ball(10.5, 11, W - 3.2, 51.2, { z: 1.2, shot: 2 }); k.say(10.5, 'shot', { actor: 2, power: 0.6 }); k.act(gk, 11, 'catch', { v: 12 }); k.has(gk, 11, 'hands'); k.say(11, 'catch', { actor: gk, other: 2, power: 0.6, extra: 1 });
    k.act(gk, 11.9, 'punt', { dir: Math.PI }); k.ball(11.9, 14.8, 92, 40, { to: AWAY, back: 0.5 }); k.say(11.9, 'punt', { actor: gk, other: AWAY, power: 0.9 });
    k.go(AWAY, 11.6, 14.6, 91.4, 40, { look: 'ball' }); k.put(4, 8.4, 78, 43); k.go(4, 11.6, 14.6, 89, 41.4, { look: 'ball' }); k.say(14.8, 'bounce', { actor: gk, power: 0.32 }); k.ball(14.8, 15.6, 88, 39, { z: 0.4 });
  });
  s.scene('cross', 7.6, '올려 준 공, 주먹으로 쳐냄, 헤딩이 크로스바, 떨어진 공을 발리로, 빗나감', (k) => {
    const gk = AWAY + 6;
    k.shape(0); k.put(1, 0, 138, 14); k.put(0, 0, 143, 40); k.put(2, 0, 132, 56); k.put(3, 0, 140, 68); k.put(AWAY + 4, 0, 146, 44); k.put(AWAY + 5, 0, 145, 60); k.has(1, 0);
    k.act(1, 0.5, 'long', { dir: 1.2 }); k.ball(0.5, 2.1, 151.4, 50, { z: 2.6, to: 0, side: -0.4 }); k.say(0.5, 'lob', { actor: 1, other: 0, power: 0.55 }); k.go(gk, 1, 2.05, 152, 50, { look: 'ball' });
    k.act(gk, 2.1, 'punch', { v: 26, dir: Math.PI }); k.say(2.1, 'parry', { actor: gk, other: 1, power: 0.45 }); k.ball(2.1, 3.3, 137, 26, { to: 1 }); k.go(1, 1, 3.2, 136.4, 26); k.go(gk, 2.6, 4, W - 2.4, MY + 1, { look: 'ball' });
    k.act(1, 3.45, 'long', { dir: 1.1 }); k.ball(3.3, 3.45, 137.4, 26.4); k.say(3.3, 'touch', { actor: 1, other: gk, power: 0.3 }); k.ball(3.45, 4.75, 147, 46, { z: 2.3, to: 0 }); k.say(3.45, 'lob', { actor: 1, other: 0, power: 0.5 });
    k.go(0, 2, 4.7, 146.6, 45.6); k.act(0, 4.75, 'header', { v: 23, dir: 0.4 }); k.ball(4.75, 5.2, W, 51.6, { z: 2.44, shot: 0 }); k.say(4.75, 'header', { actor: 0, power: 0.45 }); k.say(5.2, 'bar', { actor: 0, power: 0.45 });
    k.ball(5.2, 6.0, 146, 57, { z: 0.7 }); k.go(2, 4.6, 6, 145.2, 57.2, { run: 1 }); k.act(2, 6.0, 'volley', { v: 7, dir: 0.5 }); k.ball(6.0, 6.45, W, 63.4, { z: 1.5, shot: 2 }); k.say(6.0, 'volley', { actor: 2, power: 0.8 }); k.say(6.45, 'miss', { actor: 2, power: 0.7, extra: 34 });
    k.ball(6.45, 7.4, 150, 68, { z: 0 });
  });
  s.scene('curl', 7, '감아차기(옆 회전) 골대, 키퍼를 넘기는 칩은 빗나감', (k) => {
    const gk = AWAY + 6;
    k.shape(0); k.put(3, 0, 132, 34); k.put(gk, 0, W - 2.6, MY - 2, Math.PI); k.put(AWAY + 4, 0, 139, 40); k.has(3, 0);
    k.act(3, 0.3, 'charge', { len: 0.5 }); k.act(3, 0.9, 'finesse', { dir: 0.62 }); k.ball(0.9, 1.9, W, 60.2, { z: 1.1, bend: 3.4, side: -0.9, shot: 3 }); k.say(0.9, 'finesse', { actor: 3, power: 0.7 }); k.say(0.9, 'style', { actor: 3, extra: 1 << 0 });
    k.act(gk, 1.9, 'dive', { dir: Math.PI / 2, v: 10 }); k.go(gk, 1.15, 1.95, W - 2.6, 54.6, { look: Math.PI }); k.say(1.9, 'post', { actor: 3, power: 0.7, extra: 1 }); k.ball(1.9, 2.95, 142, 72, { z: 0 }); k.act(gk, 2.8, 'getup');
    k.shape(3.4); k.put(2, 3.4, 138, 50); k.put(gk, 3.4, 148, 51, Math.PI); k.has(2, 3.4);
    k.act(2, 4.1, 'shot'); k.ball(4.1, 5.5, W + 1, 49, { z: 3.1, back: 0.8, shot: 2 }); k.say(4.1, 'chip', { actor: 2, power: 0.4 }); k.go(gk, 4.2, 5.4, 154, 49.6, { look: 'ball' }); k.say(5.45, 'miss', { actor: 2, power: 0.35, extra: 7 }); k.ball(5.5, 6.4, W + 3, 48.6, { z: 0 });
  });
  s.scene('goal', 8.6, '스루 패스, 강한 슛, 골망, 환호와 실망, 킥오프', (k) => {
    const gk = AWAY + 6;
    k.shape(0); k.put(3, 0, 104, 62); k.put(0, 0, 121, 46); k.put(AWAY + 4, 0, 125, 41); k.put(AWAY + 5, 0, 124, 62); k.has(3, 0); k.set(0, { clock: 96 });
    k.act(3, 0.5, 'pass'); k.ball(0.5, 1.7, 133, 45, { to: 0, low: 1 }); k.say(0.5, 'through', { actor: 3, other: 0, power: 0.6 }); k.go(0, 0.4, 1.7, 132.3, 45, { run: 1 }); k.go(AWAY + 4, 0.6, 2.1, 131, 43, { run: 1 });
    k.has(0, 1.7); k.act(0, 1.7, 'trap'); k.say(1.7, 'touch', { actor: 0, other: 3, power: 0.5, extra: 1 }); k.say(1.75, 'danger', { power: 0.7, extra: 0 }); k.go(0, 1.8, 2.35, 135.4, 45.8);
    k.act(0, 2.42, 'shot', { dir: 0.35 }); k.ball(2.42, 3.0, W, 57.6, { z: 1.7, shot: 0 }); k.say(2.42, 'power', { actor: 0, power: 1 }); k.say(2.42, 'style', { actor: 0, extra: 1 << 3 });
    k.act(gk, 3.05, 'dive', { dir: Math.PI / 2, v: 17 }); k.go(gk, 2.6, 3.15, W - 2.4, 54.6, { look: Math.PI });
    k.say(3.0, 'goal', { actor: 0, other: 3, power: 1, extra: 0 }); k.say(3.0, 'net', { actor: 0, power: 1, extra: 0 }); k.set(3.0, { phase: 'goal', score: [1, 0], goal: { side: 0, slot: 0 } });
    k.ball(3.0, 3.25, W + 2.1, 58.3, { z: 0.9 }); k.ball(3.25, 4.2, W + 1.7, 58.6);
    BASE.forEach((b, i) => k.act(i, 3.05, side(i) ? 'sad' : 'cheer', { v: i === 0 ? 0 : 1 + (i % 2) }));
    k.go(0, 3.1, 5, 145, 59, { run: 1 }); for (const [i, x, y] of [[1, 119, 34], [2, 114, 56], [3, 120, 62]]) k.go(i, 3.2, 5.35, x, y);
    k.kickOff(5.4, AWAY); k.set(5.4, { phase: 'ready', cut: 1 }); k.set(6.6, { phase: 'play' }); k.say(6.6, 'whistle');
    k.act(AWAY, 6.85, 'pass', { dir: 0 }); k.ball(6.85, 7.85, W - 47, 51, { to: AWAY + 2, low: 1 }); k.say(6.85, 'pass', { actor: AWAY, other: AWAY + 2, power: 0.35, extra: 1 }); k.has(AWAY + 2, 7.85); k.act(AWAY + 2, 7.85, 'trap'); k.say(7.85, 'touch', { actor: AWAY + 2, other: AWAY, power: 0.3, extra: 1 });
  });
  s.scene('late', 9.4, '마지막 15초, 전술 바꿈, 분위기(총공격 · 지키기), 측면 돌파, 자책골', (k) => {
    k.shape(0, 1); k.put(AWAY + 1, 0, 38, 84); k.put(AWAY, 0, 30, 60); k.put(4, 0, 15, 47); k.put(5, 0, 18, 66); k.put(3, 0, 41, 76); k.has(AWAY + 1, 0); k.set(0, { clock: LEN - 24 });
    k.set(0.8, { plan: [PLANS[4].code, null] }); k.set(1.4, { plan: [null, PLANS[3].code] });
    k.go(AWAY + 1, 0, 2.6, 16, 88, { run: 1 }); k.go(3, 0.2, 2.7, 20, 83, { run: 1 }); k.go(AWAY, 0.4, 3.2, 13, 58); k.go(4, 0.4, 3.3, 5.4, 53.4, { look: 'ball' }); k.go(6, 1, 3, 2.4, 53, { look: 'ball' });
    k.set(1, { clock: LEN - 15 }); k.say(1, 'late', { extra: 15 }); k.say(2, 'danger', { power: 0.65, extra: 1 });
    k.act(AWAY + 1, 2.6, 'pass', { dir: -1.9 }); k.ball(2.6, 3.55, 5.6, 54.2, { z: 0.2, to: AWAY }); k.say(2.6, 'pass', { actor: AWAY + 1, other: AWAY, power: 0.7 });
    k.act(4, 3.55, 'block', { v: 2, dir: 2.6 }); k.ball(3.55, 3.95, 0, 49.4, { z: 0.6 }); k.say(3.55, 'touch', { actor: 4, other: AWAY + 1, power: 0.7, extra: 2 }); k.act(6, 4, 'dive', { dir: -Math.PI / 2, v: 5 }); k.go(6, 3.7, 4.05, 2.2, 50.6, { look: 0 });
    k.say(3.95, 'own', { actor: 4, power: 0.5, extra: 1 }); k.say(3.95, 'net', { actor: 4, power: 0.5, extra: 1 }); k.set(3.95, { phase: 'goal', score: [1, 1], goal: { side: 1, slot: -5 } }); k.ball(3.95, 4.4, -1.9, 48.8, { z: 0 });
    BASE.forEach((b, i) => k.act(i, 4.05, side(i) ? 'cheer' : 'sad', { v: i === AWAY ? 0 : 1 + (i % 2) }));
    k.kickOff(6.35, 0); k.set(6.35, { phase: 'ready', cut: 1, clock: LEN - 5 }); k.set(7.55, { phase: 'play' }); k.say(7.55, 'whistle');
    k.act(0, 7.8, 'pass', { dir: Math.PI }); k.ball(7.8, 8.8, 47, 51, { to: 2, low: 1 }); k.say(7.8, 'pass', { actor: 0, other: 2, power: 0.35, extra: 1 }); k.has(2, 8.8); k.act(2, 8.8, 'trap'); k.say(8.8, 'touch', { actor: 2, other: 0, power: 0.3, extra: 1 });
  });
  s.scene('extra', 3.8, '동점이라 연장전: 다시 킥오프, 첫 골이 이김', (k) => {
    k.kickOff(0, AWAY); k.set(0, { phase: 'ready', et: 1, clock: LEN, cut: 1 }); k.say(0, 'extra'); k.set(2.2, { phase: 'play' }); k.say(2.2, 'whistle');
    k.act(AWAY, 2.45, 'pass', { dir: 0 }); k.ball(2.45, 3.4, W - 47, 51, { to: AWAY + 2, low: 1 }); k.say(2.45, 'pass', { actor: AWAY, other: AWAY + 2, power: 0.35, extra: 1 }); k.has(AWAY + 2, 3.4); k.act(AWAY + 2, 3.4, 'trap'); k.say(3.4, 'touch', { actor: AWAY + 2, other: AWAY, power: 0.3, extra: 1 });
  });
  s.scene('pens', 9, '승부차기: 한 번은 골, 한 번은 막힘', (k) => {
    const log = [[], []], sc = [0, 0];
    [[0, 0, 2, 1], [1, 2, 2, 0]].forEach(([who, way, dive, goal], n) => {
      const t = n * 4.4, sg = who ? -1 : 1, gx = who ? 0 : W, kicker = who * N, gk = (1 - who) * N + 6, y = (d) => MY + (d - 1) * 6.4;
      BASE.forEach((b, i) => { if (i !== kicker && i !== gk) k.put(i, t, gx - sg * (30 + (side(i) === who ? 0 : 3)), MY + ((i % 7) - 3) * 5 + side(i) * 2, who ? Math.PI : 0); });
      k.put(kicker, t, gx - sg * 18.9, MY, who ? Math.PI : 0); k.put(gk, t, gx - sg * 0.9, MY, who ? 0 : Math.PI);
      k.legs.push({ t0: k.t + t, how: 'spot', x: gx - sg * 16.5, y: MY });
      const pk = (at, stage, left, o = {}) => k.set(at, { pk: { n, side: who, sc: sc.slice(), stage, t: left, picked: [false, false], kd: 1, gd: 1, goal: 0, log: log.map((l) => l.slice()), toss: 0, ...o } });
      if (!n) { k.set(t, { phase: 'pens', cut: 1 }); k.say(t, 'pens'); } else k.set(t, { cut: 1 });
      pk(t, 0, 4.2); pk(t + 1.6, 0, 2.6, { picked: [true, false] });
      k.go(kicker, t + 1.7, t + 2.35, gx - sg * 17.4, MY); k.act(kicker, t + 2.4, 'shot'); k.act(gk, t + 2.75, 'dive', { dir: dive ? Math.PI / 2 : -Math.PI / 2, v: 8 }); k.go(gk, t + 2.3, t + 2.85, gx - sg * 0.9, y(dive), { look: who ? 0 : Math.PI });
      k.ball(t + 2.4, t + 2.85, goal ? gx + sg * 1.6 : gx - sg * 1.3, y(way), { z: 0.6 }); k.say(t + 2.4, 'shot', { actor: kicker, other: gk, power: 0.9, extra: 1 });
      pk(t + 2.4, 1, 1.8, { kd: way, gd: dive, goal, picked: [true, true] });
      sc[who] += goal; log[who].push(goal);
      pk(t + 2.85, 1, 1.35, { kd: way, gd: dive, goal, picked: [true, true] }); k.say(t + 2.85, goal ? 'pkin' : 'pkno', { actor: kicker, other: gk, power: 1 });
    });
  });
  s.scene('over', 3, '경기 끝: 휘슬, 이긴 쪽의 환호', (k) => {
    k.set(0, { phase: 'over', win: 0 }); k.say(0, 'end');
    BASE.forEach((b, i) => k.act(i, 0.05, side(i) ? 'sad' : 'cheer', { v: 1 + (i % 3) }));
  });
  return s;
}

/** The whole feed: { hz, seconds, frames, teams, scenes }. */
export function demoFeed(note) {
  const s = write(), n = Math.round(s.t * TICK_HZ);
  const at = (l) => l.sort((a, b) => a.at - b.at || 0);
  at(s.says); at(s.sets);
  s.moves.forEach((l) => l.sort((a, b) => a.t0 - b.t0));
  s.acts.forEach((l) => l.sort((a, b) => a.t0 - b.t0));
  s.legs.sort((a, b) => a.t0 - b.t0);
  const men = BASE.map(([x, y], i) => ({ x, y, dir: side(i) ? Math.PI : 0, k: -1, fx: x, fy: y, to: null, run: 0, act: null, vx: 0, vy: 0 }));
  const ball = { x: MX, y: MY, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1 };
  const m = { phase: 'ready', clock: 0, score: [0, 0], et: 0, win: -1, plan: [PLAN_EVEN, PLAN_EVEN], goals: [], pk: null, ctl: [0, AWAY], drb: [1, 1], sta: [1, 1], want: [1, 1], rate: 0 };
  const ring = [], frames = [];
  let iSay = 0, iSet = 0, leg = -1, start = null, shot = -1, evN = 0, snap = false;
  for (let f = 0; f < n; f++) {
    const t = f * STEP, eps = 1e-6;
    let cut = f === 0;
    // the match itself
    while (iSet < s.sets.length && s.sets[iSet].at <= t + eps) {
      const o = s.sets[iSet++];
      for (const w of ['phase', 'score', 'clock', 'et', 'win']) if (o[w] !== undefined) m[w] = o[w];
      if (o.phase === 'over') m.pk = null;
      if (o.pk) m.pk = { ...o.pk };
      if (o.plan) m.plan = m.plan.map((p, i) => o.plan[i] ?? p);
      if (o.goal) m.goals = m.goals.concat({ ...o.goal, minute: minuteOf(m.clock, LEN) });
      if (o.drb !== undefined) m.drb = [o.drb, m.drb[1]];
      if (o.sta) { m.want = o.sta; m.rate = 1 / (o.over || 1); }
      if (o.cut) cut = true;
    }
    if (m.phase === 'play') m.clock += f ? STEP : 0;
    if (m.pk && m.pk.t > 0) m.pk = { ...m.pk, t: Math.max(0, m.pk.t - STEP) };
    m.drb = m.drb.map((v) => Math.min(1, v + STEP / 2.5));
    m.sta = m.sta.map((v, i) => { const d = m.want[i] - v; return Math.abs(d) < STEP * m.rate * 0.5 ? m.want[i] : v + Math.sign(d) * STEP * m.rate * 0.4; });
    if (m.want[0] < 1 && Math.abs(m.sta[0] - m.want[0]) < 0.01) { m.want = [1, 1]; m.rate = 0.12; }
    // the men: where the script has them
    men.forEach((p, i) => {
      const l = s.moves[i];
      let put = false;
      while (p.k + 1 < l.length && l[p.k + 1].t0 <= t + eps) { p.k += 1; p.to = l[p.k]; p.fx = p.x; p.fy = p.y; put = p.to.t0 === p.to.t1; if (put) { p.x = p.to.x; p.y = p.to.y; } else if (note) note(i, p.to, Math.hypot(p.to.x - p.x, p.to.y - p.y) / (p.to.t1 - p.to.t0), p); }
      const g = p.to, u = g ? (put ? 1 : ease((t - g.t0) / Math.max(STEP, g.t1 - g.t0))) : 1;
      const x = g ? mix(p.fx, g.x, u) : p.x, y = g ? mix(p.fy, g.y, u) : p.y;
      p.vx = put || cut ? 0 : (x - p.x) / STEP; p.vy = put || cut ? 0 : (y - p.y) / STEP;
      p.x = x; p.y = y; p.run = g && g.run && u < 1 ? 1 : 0; p.put = put;
      while (s.acts[i].length && s.acts[i][0].t0 <= t + eps) { const a = s.acts[i].shift(); p.act = { ...a }; }
      if (p.act && t - p.act.t0 >= p.act.len) p.act = null;
    });
    // the ball: at a foot, in the hands, on its way
    const old = { x: ball.x, y: ball.y, z: ball.z };
    let jump = false;
    while (leg + 1 < s.legs.length && s.legs[leg + 1].t0 <= t + eps) {
      leg += 1; const g = s.legs[leg]; start = { x: ball.x, y: ball.y, z: ball.z };
      ball.owner = g.how === 'foot' || g.how === 'hands' ? g.i : -1; ball.to = g.how === 'way' ? g.to : -1; ball.spin = { side: g.side || 0, back: g.back || 0 };
      shot = g.how === 'way' ? g.shot : -1;
      if (ball.owner >= 0) { m.ctl = m.ctl.map((c, sd) => (sd === side(ball.owner) ? ball.owner : c)); if (men[ball.owner].put) jump = true; }
      if (ball.to >= 0) m.ctl = m.ctl.map((c, sd) => (sd === side(ball.to) ? ball.to : c));
      if (g.how === 'spot') jump = true;
      snap = jump || cut;
    }
    const g = s.legs[leg];
    if (g && g.how === 'way') {
      const D = g.t1 - g.t0, u = Math.min(1, (t - g.t0) / D), e = (1 - Math.exp(-0.3 * u)) / (1 - Math.exp(-0.3));
      const dx = g.x - start.x, dy = g.y - start.y, l = Math.hypot(dx, dy) || 1, off = (g.bend || 0) * Math.sin(Math.PI * u);
      ball.x = start.x + dx * e - (dy / l) * off; ball.y = start.y + dy * e + (dx / l) * off;
      const flown = u * D, z0 = start.z, vz = (g.z - z0 + 0.5 * G * D * D) / D;
      ball.z = g.low ? 0 : Math.max(0, z0 + vz * flown - 0.5 * G * flown * flown);
    } else if (g && g.how === 'spot') { ball.x = g.x; ball.y = g.y; ball.z = 0; }
    // where everybody looks: the way he goes, else at the ball; nobody turns faster than a body can
    men.forEach((p, i) => {
      const v = Math.hypot(p.vx, p.vy), look = p.to ? p.to.look : undefined;
      let want = typeof look === 'number' ? look : v > 1.2 && look !== 'ball' ? Math.atan2(p.vy, p.vx) : ball.owner === i ? p.dir : Math.atan2(ball.y - p.y, ball.x - p.x);
      if (p.act && p.act.hit >= 0 && t - p.act.t0 <= p.act.hit + eps && p.act.dir !== undefined && !['dive', 'block', 'slide', 'tackle'].includes(p.act.kind)) want = p.act.dir;
      let d = want - p.dir; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      p.dir = p.put || cut ? want : p.dir + Math.max(-12 * STEP, Math.min(12 * STEP, d));
      if (p.dir > Math.PI) p.dir -= 2 * Math.PI; if (p.dir < -Math.PI) p.dir += 2 * Math.PI;
    });
    if (ball.owner >= 0) { const p = men[ball.owner], hands = g.how === 'hands', d = hands ? 0.6 : 0.95; ball.x = p.x + Math.cos(p.dir) * d; ball.y = p.y + Math.sin(p.dir) * d; ball.z = hands ? 1.1 : 0;
      // (it is taken along over a tenth of a second)
      const u = snap ? 1 : Math.min(1, (t - g.t0) / 0.1); ball.x = mix(start.x, ball.x, u); ball.y = mix(start.y, ball.y, u); ball.z = mix(start.z, ball.z, u); }
    const still = cut || jump;
    ball.vx = still ? 0 : (ball.x - old.x) / STEP; ball.vy = still ? 0 : (ball.y - old.y) / STEP; ball.vz = still ? 0 : (ball.z - old.z) / STEP;
    // what is said now, where the ball is unless the script knows better
    while (iSay < s.says.length && s.says[iSay].at <= t + eps) {
      const e = s.says[iSay++]; evN += 1;
      const who = e.name === 'style' || e.name === 'dribble' ? men[e.actor] : ball;
      ring.push({ n: evN, tick: f, name: e.name, actor: e.actor ?? -1, other: e.other ?? -1, x: who.x, y: who.y, z: who === ball ? ball.z : 0, power: e.power ?? 0, extra: e.extra ?? 0 });
      if (ring.length > 12) ring.shift();
    }
    const left = LEN - m.clock, lead = m.score[0] - m.score[1], c = men[m.ctl[0]];
    // (whom a pass finds: the nearest to a spot 15 m on in the way the man on the ball looks; else who is nearest to the ball)
    const next = m.ctl.map((i, sd) => { const k = ball.owner >= 0 ? ball.owner : ball.to, on = k >= 0 && side(k) === sd ? men[k] : null; return on ? nearest(men, sd, { x: on.x + Math.cos(on.dir) * 15, y: on.y + Math.sin(on.dir) * 15 }, k) : nearest(men, sd, ball, i); });
    const act = (p) => (p.act ? { kind: p.act.kind, t: Math.round((t - p.act.t0) * TICK_HZ) * STEP, len: p.act.len, hit: p.act.hit, dir: p.act.dir ?? p.dir, v: p.act.v } : null);
    frames.push({
      tick: f, clock: m.clock, phase: m.phase, score: m.score.slice(), et: m.et, soon: 0, win: m.win,
      ball: { ...ball, spin: { ...ball.spin } },
      players: men.map((p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, dir: p.dir, run: p.run, act: act(p) })),
      ctl: m.ctl.slice(), next, drb: m.drb.slice(), sta: m.sta.slice(), plan: m.plan.slice(), mood: m.et ? ['', ''] : [moodOf(lead, left), moodOf(-lead, left)],
      danger: dangerOf({ phase: m.phase, ball: { ...ball, shot, shotT: 1 }, players: men.map((p, i) => ({ side: side(i) })) }),
      goals: m.goals.map((q) => ({ ...q })), events: ring.map((e) => ({ ...e })), pk: m.pk ? { ...m.pk, t: m.pk.t } : null,
      // (live.js adds this one: the kick my man is gathering while the key is held)
      hand: c.act && c.act.kind === 'charge' ? { power: Math.min(1, Math.max(0, (t - c.act.t0) / 0.68)), shot: t - c.act.t0 > 0.05 } : null,
    });
  }
  return { hz: TICK_HZ, seconds: s.t, frames, teams: [teamOf('드림팀', 0), teamOf('상대', N)], scenes: s.scenes };
}

const nearest = (men, sd, b, skip) => { let best = -1, d = Infinity; for (let i = sd * N; i < sd * N + N - 1; i++) { const q = Math.hypot(men[i].x - b.x, men[i].y - b.y); if (i !== skip && q < d) { d = q; best = i; } } return best; };
