// view/tape.js - the last seconds of a match as they were drawn, for the replay after a goal: Tape keeps copies of the frames
// (live-snap.js frameOf) and of what happened, and finds the way the goal came about: its passes, one after the other.
// It works from what is on the screen, so the guest's replay is his own match and nothing has to travel for it.

import { FIELD, N, PASSES, SHOTS, TICK_HZ, mixFrames } from '../live-sim.js';

const MEN = 2 * N;
/** What a man does with the ball: there an attack goes on, or ends when the other side does it. */
const PLAYS = [...PASSES, ...SHOTS, 'touch', 'dribble', 'steal', 'catch'];
/** Heard and seen again in a replay: the ball and the bodies, not the whistle or the words of the moment. */
const AGAIN = new Set([...PASSES, ...SHOTS, 'touch', 'bounce', 'board', 'post', 'bar', 'net', 'catch', 'parry', 'steal', 'slide', 'clash']);
const blank = () => ({ tick: 0, clock: 0, phase: 'play', score: [0, 0], ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1 }, players: Array.from({ length: MEN }, () => ({ x: 0, y: 0, vx: 0, vy: 0, dir: 0, run: 0, act: null, a: { kind: '', t: 0, len: 0, hit: 0, dir: 0, v: 0 } })), ctl: [0, N] });

export class Tape {
  /** seconds = how much it remembers. Every frame it will ever need is made once and written over: a match leaves no rubbish behind. */
  constructor(seconds = 8) { this.size = Math.round(seconds * TICK_HZ); this.ring = []; this.at = -1; this.n = 0; this.events = []; this.seen = 0; }

  clear() { this.at = -1; this.n = 0; this.events = []; }

  /** The frame f was drawn. Not more than one a step of the match is kept, however fast the screen is. */
  keep(f) {
    const last = this.n ? this.ring[this.at] : null;
    if (last && (f.tick < last.tick || f.tick - last.tick > TICK_HZ)) this.clear();
    for (const e of f.events) if (e.n > this.seen && e.tick <= f.tick + 1e-6) { this.seen = e.n; if (AGAIN.has(e.name) || e.name === 'dribble') this.events.push({ ...e }); }
    if (this.events.length && this.events[0].tick < f.tick - this.size) this.events = this.events.filter((e) => e.tick >= f.tick - this.size);
    if (this.n && f.tick - this.ring[this.at].tick < 0.95) return;
    this.at = (this.at + 1) % this.size; this.n = Math.min(this.size, this.n + 1);
    const o = this.ring[this.at] || (this.ring[this.at] = blank()), b = o.ball, q = f.ball;
    o.tick = f.tick; o.clock = f.clock; o.score[0] = f.score[0]; o.score[1] = f.score[1]; o.ctl[0] = f.ctl[0]; o.ctl[1] = f.ctl[1];
    b.x = q.x; b.y = q.y; b.z = q.z; b.vx = q.vx; b.vy = q.vy; b.vz = q.vz; b.spin.side = q.spin.side; b.spin.back = q.spin.back; b.owner = q.owner; b.to = q.to;
    for (let i = 0; i < MEN; i++) {
      const p = o.players[i], m = f.players[i], a = m.act;
      p.x = m.x; p.y = m.y; p.vx = m.vx; p.vy = m.vy; p.dir = m.dir; p.run = m.run; p.act = a ? p.a : null;
      if (a) { p.a.kind = a.kind; p.a.t = a.t; p.a.len = a.len; p.a.hit = a.hit; p.a.dir = a.dir; p.a.v = a.v; }
    }
  }

  /** The k-th kept frame, 0 = the oldest. */
  get(k) { return this.ring[(this.at - this.n + 1 + k + 2 * this.size) % this.size]; }
  get from() { return this.n ? this.get(0).tick : NaN; }
  get to() { return this.n ? this.get(this.n - 1).tick : NaN; }

  /** The match as it stood at `tick`, a frame of its own (between two kept ones where need be), or null when nothing is kept. */
  frame(tick) {
    if (!this.n) return null;
    let lo = 0, hi = this.n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.get(mid).tick <= tick) lo = mid; else hi = mid - 1; }
    const a = this.get(lo), b = this.get(Math.min(lo + 1, this.n - 1)), u = b === a ? 0 : Math.max(0, Math.min(1, (tick - a.tick) / (b.tick - a.tick)));
    const f = b === a ? { ...a } : mixFrames(a, b, u);
    return { ...f, next: [-1, -1], drb: [1, 1], sta: [1, 1], plan: [121, 121], mood: ['', ''], danger: 0, et: 0, win: -1, goals: [], events: [], pk: null, score: f.score.slice(), ctl: f.ctl.slice(), ball: { ...f.ball }, players: f.players.map((p) => ({ x: p.x, y: p.y, vx: p.vx, vy: p.vy, dir: p.dir, run: p.run, act: p.act ? { ...p.act } : null })) };
  }

  /** What was told after tick a, up to b. */
  told(a, b) { return this.events.filter((e) => e.tick > a && e.tick <= b); }

  /**
   * How the goal of `side` at `tick` came about: { from (the tick its attack began), shot (the tick of the shot or of the last touch),
   * passes: [{ tick, x, y, x2, y2, end }] from the first to the one before the goal }: the last ones in one row of that side.
   */
  story(side, tick) {
    const plays = this.events.filter((e) => e.tick <= tick && PLAYS.includes(e.name) && e.actor >= 0);
    const ours = (e) => Math.floor(e.actor / N) === side, passes = [];
    // (a lone touch of the other side is no end of an attack when the ball comes straight back)
    const lone = (k) => plays[k].name === 'touch' && k > 0 && ours(plays[k - 1]) && k + 1 < plays.length && ours(plays[k + 1]);
    let first = plays.length;
    while (first > 0 && (ours(plays[first - 1]) || lone(first - 1))) first -= 1;
    const mine = plays.slice(first).filter(ours);
    mine.forEach((e, k) => {
      if (!PASSES.includes(e.name)) return;
      // (a ball he plays on for himself is no pass)
      const got = mine[k + 1];
      if (got && got.actor !== e.actor) passes.push({ tick: e.tick, x: e.x, y: e.y, x2: got.x, y2: got.y, end: got.tick, by: e.actor, to: got.actor });
    });
    const shot = mine.filter((e) => SHOTS.includes(e.name)).pop();
    return { from: mine.length ? mine[0].tick : tick, shot: shot ? shot.tick : Math.max(this.from || 0, tick - 0.6 * TICK_HZ), passes: passes.slice(-4) };
  }
}

/** The same moment seen from the stand opposite: the pitch turned by half a turn, everybody and the ball with it. */
export function turned(f) {
  const w = FIELD.w, h = FIELD.h, b = f.ball;
  return { ...f, ball: { ...b, x: w - b.x, y: h - b.y, vx: -b.vx, vy: -b.vy }, players: f.players.map((p) => ({ ...p, x: w - p.x, y: h - p.y, vx: -p.vx, vy: -p.vy, dir: p.dir + Math.PI, act: p.act ? { ...p.act, dir: p.act.dir + Math.PI } : null })) };
}
/** ... and an event of it. What says "upper or lower", "left or right" says the other. */
export const turnedEvent = (e) => ({ ...e, x: FIELD.w - e.x, y: FIELD.h - e.y, extra: e.name === 'post' ? 1 - e.extra : e.name === 'board' ? e.extra ^ 1 : e.extra });
