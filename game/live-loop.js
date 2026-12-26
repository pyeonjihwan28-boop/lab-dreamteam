// live-loop.js - the time of a hand-played match on one screen: when steps are due (Ticker) and which moment is drawn (Film: the
// screen where the match is made; GuestFilm: the one to which it comes over the line).
// Nothing here reads a clock or knows the page and the network: every `now` is handed in (ms), so it can be tested.

import { DT, FIELD, N, T, clamp, hyp } from './live-base.js';
import { BY, LUNGE_R, beside, dribbleFor, replay } from './live-move.js';
import { ACTS, TICK_HZ, aheadOf, createMatch, mixFrames, readInput } from './live-sim.js';

const STEP = 1000 / TICK_HZ;   // ms

/** After a stall (a hidden tab, a hitch) at most this much is made up for (s); for the rest of it the match stood still. */
export const CATCH_UP_S = 0.25;

/** How many steps the wall clock asks for. */
export class Ticker {
  constructor() { this.at = null; }
  /** The match goes on from `now` (a kick-off, the end of a pause). */
  reset(now) { this.at = now; }
  /** The steps due at `now`; `at` is then the moment the newest of them stands for. */
  due(now) {
    if (this.at === null || now < this.at) this.at = now;
    if (now - this.at > CATCH_UP_S * 1000) this.at = now - CATCH_UP_S * 1000;
    const n = Math.floor((now - this.at) / STEP + 1e-6);
    this.at += n * STEP;
    return n;
  }
}

/** An event this old (s) when it could be told is not told any more (a line that had stopped brings many at once). */
const STALE_S = 0.5;

/** The newest frame of a match and the moment to draw: its newest step carried on to this very instant. */
export class Film {
  constructor() {
    this.shots = [];   // [{ f, at }] oldest first; at = the moment on this screen's clock the step was due
    this.seen = 0;     // the number of the last event told
  }
  /** The newest frame, or null: the words on the screen and "do I have the ball" go by it. */
  get newest() { return this.shots.length ? this.shots[this.shots.length - 1].f : null; }
  /** The match begins with these teams. */
  start() {}
  /** Input number n went over the line at `at`. */
  sent() {}
  /** 일시정지 since `now`, or over. */
  rest() {}
  /** A new frame, whose step was due at `at`. */
  push(f, at) { this.shots = [{ f, at }]; }
  /** The frame to draw at `now`, or null before the first. */
  frame(now) { const s = this.shots[0]; return s ? aheadOf(s.f, Math.min(STEP, now - s.at) / 1000) : null; }

  /** What has happened up to the frame that is drawn: its events, each told once, in their order. */
  news(f) {
    const out = [];
    for (const e of f ? f.events : []) {
      if (e.n <= this.seen || e.tick > f.tick + 1e-6) continue;
      this.seen = e.n;
      if (f.tick - e.tick <= STALE_S * TICK_HZ) out.push(e);
    }
    return out;
  }

  /** The match is over: only its last moment stays. */
  still() { const f = this.newest; this.shots = f ? [{ f, at: Infinity }] : []; return f; }
}

/* ------------------------------------------------------------------ the screen at the other end of the line */

/**
 * How far behind the quickest pictures of its line the guest's screen draws the others (ms): one step and as much as one
 * picture in twenty is late, at least and at most so much. (95 for everybody until 2026-12-23: he always saw them a tenth of a
 * second too late, because a screen that guessed made them tremble. Now what was guessed wrong is eased out.)
 */
export const GUEST_BEHIND = Object.freeze([20, 80]);
/** A picture that is still missing: everybody goes on as he went for so long (s). Bodies have weight: after 50 ms it is wrong by 5 cm. */
const CARRY_S = 0.1;
/** My own man is never drawn further ahead of the newest picture than this (s). */
const AHEAD_S = 0.3;
/** What a newer picture puts right is eased out as by a damped spring of this many ms (the ball: a quicker one): nobody jerks. A step longer than NEW (m) is a new place. */
const EASE = 48, EASE_BALL = 28, NEW = 6;
/** The line is judged by its last pictures (1.5 s). */
const LOOK = 90;
const KEEP = 12;
const MEN = N * 2;
/** Acts with which a foot, a head or a hand sends the ball away: it is seen to leave when the line says so. */
const STRIKES = ['pass', 'long', 'shot', 'finesse', 'volley', 'header', 'throw', 'punt'];
/** The counters of an input whose press moves a leg: the ball is kicked, or without it tackled. */
const KICKS = ['a', 'b', 'g', 'l'];
const changed = (a, b, keys) => keys.some((k) => a[k] !== b[k]);
const turn = (d) => { let a = d; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/**
 * The guest's screen. The others are drawn a moment behind the newest picture; the man I steer - and the ball at his foot -
 * where my hand has him NOW: from the newest picture on he runs by the engine's own rules (live-move.js replay) with what I
 * have pressed since. So the way over the line and back is not felt in running, only in what the ball does.
 */
export class GuestFilm extends Film {
  constructor(side = 1) {
    super();
    this.side = side;
    this.men = null;          // the fourteen as the engine knows them: how fast they are, their styles
    this.line = [];           // of the last pictures: when it came minus the time of its tick (ms)
    this.off = null;          // my clock minus the match's, as the quickest of them has it
    this.late = 0;            // how late one in twenty of them is
    this.behind = GUEST_BEHIND[0]; this.drawn = null;
    this.hand = [{ n: 0, at: -Infinity, i: readInput(null) }];   // what I pressed; first of all what the newest picture knows of it
    this.asked = []; this.ahead = null;   // a press of mine at my time t is in the match at tick (t + ahead) / STEP: the last answers, and their middle
    this.wrong = Array.from({ length: MEN + 1 }, () => new Float64Array(6));   // still to be eased out: x, y, turn of every man and of the ball, and how fast each goes
    this.easedAt = 0;
    this.stands = false;
  }
  start(teams) { this.men = createMatch({ home: teams[0], away: teams[1] }).players; }
  sent(n, i, at) { this.hand.push({ n, i, at }); if (this.hand.length > 200) this.hand.splice(1, 1); }

  /** A picture has arrived at `at`. An old one (they may overtake each other) is none. */
  push(f, at) {
    if (this.newest && f.tick <= this.newest.tick) return;
    this.learn(at, () => {
      this.judge(at - f.tick * STEP);
      this.shots.push({ f, at });
      if (this.shots.length > KEEP) this.shots.shift();
      if (f.own) this.answered(f);
    });
  }
  /** While the match stands nobody is carried on. */
  rest(on, now) { if (on !== this.stands) this.learn(now, () => { this.stands = on; }); }

  /** Something new is known at `at`: where everybody was drawn, against where he is at the same instant as is known now, is eased out. */
  learn(at, news) {
    const was = this.shots.length ? this.place(at) : null;
    news();
    if (!was) return;
    const is = this.place(at);
    this.ease(at);
    this.wrong.forEach((w, k) => {
      const a = k < MEN ? was.players[k] : was.ball, b = k < MEN ? is.players[k] : is.ball;
      w[0] += a.x - b.x; w[1] += a.y - b.y;
      if (k < MEN) w[2] = turn(w[2] + a.dir - b.dir);
      if (hyp(w[0], w[1]) > NEW) w.fill(0);
    });
  }

  /** What the line is like now, from how long this picture was on its way. */
  judge(way) {
    const l = this.line;
    if (this.off !== null && Math.abs(way - this.off) > 400) l.length = 0;
    l.push(way);
    if (l.length > LOOK) l.shift();
    // six in a row later than ever: the match stood still for a moment, its clock is another one now
    if (l.length > 6 && Math.min(...l.slice(-6)) - this.off > 50) l.splice(0, l.length - 6);
    const s = l.slice().sort((a, b) => a - b), step = this.off === null ? 1e9 : s[0] - this.off;
    this.off = s[0];
    this.late = s[Math.floor((s.length - 1) * 0.95)] - s[0];
    // a better clock, and yet the drawn time goes on evenly: the delay takes the difference and gives it back slowly
    if (Math.abs(step) < 100) this.behind = Math.min(this.behind - step, GUEST_BEHIND[1] + 20);
  }
  /** The picture says which of my presses it has: so long do they take. */
  answered(f) {
    const h = this.hand, first = h[0];
    while (h.length > 1 && h[1].n <= f.own.n) h.shift();
    if (h[0] === first) return;
    this.asked.push(f.tick * STEP - h[0].at);
    if (this.asked.length > 11) this.asked.shift();
    const mid = this.asked.slice().sort((a, b) => a - b)[this.asked.length >> 1], d = this.ahead === null ? 0 : mid - this.ahead;
    this.ahead = this.ahead === null || Math.abs(d) > 40 ? mid : this.ahead + d * 0.3;
  }
  /** From a press to the picture that has it (ms): there and back. */
  get lead() { return this.ahead === null ? null : this.ahead + this.off; }
  /** Lets what was wrong fade until `now`. */
  ease(now) {
    const ms = Math.max(0, now - this.easedAt);
    this.easedAt = Math.max(now, this.easedAt);
    if (!ms) return;
    this.wrong.forEach((w, i) => {
      const o = 1 / (i < MEN ? EASE : EASE_BALL), k = Math.exp(-o * ms);
      for (let j = 0; j < 3; j++) { const x = w[j], v = w[j + 3], c = v + o * x; w[j] = (x + c * ms) * k; w[j + 3] = (v - o * c * ms) * k; }
    });
  }

  frame(now) {
    if (!this.shots.length) return null;
    // the delay follows the line, too slowly to be seen (quicker when it is far off: after a hitch)
    const ms = clamp(now - (this.drawn === null ? now : this.drawn), 0, 100), more = clamp(STEP + this.late + 2, ...GUEST_BEHIND) - this.behind, far = Math.abs(more) / 500;
    this.behind += clamp(more, -(0.02 + far) * ms, (0.1 + far) * ms);
    this.drawn = now;
    const f = this.place(now);
    this.ease(now);
    f.players.forEach((p, i) => { const w = this.wrong[i]; p.x += w[0]; p.y += w[1]; p.dir = turn(p.dir + w[2]); });
    f.ball.x += this.wrong[MEN][0]; f.ball.y += this.wrong[MEN][1];
    return f;
  }

  /** Everybody's place at `now` as far as it is known: a frame of its own. */
  place(now) {
    const l = this.shots, n = l.length, last = l[n - 1].f, t = this.stands || l[0].at === Infinity ? last.tick : (now - this.behind - this.off) / STEP;
    let i = Math.max(0, n - 2);
    while (i > 0 && l[i].f.tick > t) i--;
    let a = l[i].f, b = l[Math.min(i + 1, n - 1)].f;
    // (a place is a whole centimetre: from pictures a little further apart the speed is truer)
    if (t > last.tick) a = l[Math.max(0, n - 4)].f;
    const span = Math.max(1, b.tick - a.tick), max = b.phase === 'play' ? 1 + (CARRY_S * TICK_HZ) / span : 1;
    const m = t <= a.tick ? a : mixFrames(a, b, (t - a.tick) / span, max);
    const f = { ...m, ball: { ...m.ball }, players: m.players.map((p) => ({ ...p })), ctl: [...last.ctl], next: [...last.next], drb: [...m.drb], sta: [...m.sta] };
    if (t > last.tick && max > 1 && n > 1) {
      // the ball: as it went last, but not through the boards
      const o = l[n - 2].f.ball, q = last.ball, on = Math.min(t - last.tick, CARRY_S * TICK_HZ) / (last.tick - l[n - 2].f.tick), x = q.x + (q.x - o.x) * on;
      if (hyp(q.x - o.x, q.y - o.y) < 3) Object.assign(f.ball, { x: q.x > 0 && q.x < FIELD.w ? clamp(x, 0, FIELD.w) : x, y: clamp(q.y + (q.y - o.y) * on, 0, FIELD.h), z: Math.max(0, q.z + (q.z - o.z) * on) });
    }
    const c = l[Math.max(0, i - 1)].f, d = l[Math.min(n - 1, i + 2)].f, s = (d.tick - c.tick) * DT;
    if (s > 0 && c.phase === d.phase) f.players.forEach((p, k) => { const x = (d.players[k].x - c.players[k].x) / s, y = (d.players[k].y - c.players[k].y) / s; if (hyp(x, y) < 25) { p.vx = x; p.vy = y; } });
    if (!this.stands && last.own && last.own.by !== BY.nobody && this.ahead !== null && this.men && last.phase === 'play') this.mine(f, last, now);
    return f;
  }

  /** Puts the man I steer where he is now, with the ball if he has it. */
  mine(f, last, now) {
    const o = last.own, i = last.ctl[this.side], m = last.players[i], h = this.hand, has = last.ball.owner === i, man = this.men[i];
    const ticks = clamp((now + this.ahead) / STEP - last.tick, 0, AHEAD_S * TICK_HZ);
    const p = { ...man, x: m.x, y: m.y, vx: o.vx, vy: o.vy, dx: Math.cos(m.dir), dy: Math.sin(m.dir), run: m.run, sta: last.sta[this.side], gear: o.gear, spent: o.spent, plant: o.plant, drb: has ? o.drb : 0, act: null };
    // the opponent with the ball, where he is drawn: at him my man closes in by himself (live-move.js led)
    const q = last.ball.owner >= 0 && this.men[last.ball.owner].side !== this.side ? f.players[last.ball.owner] : null, foe = q && { x: q.x, y: q.y, vx: q.vx, vy: q.vy };
    let k = 0, skill = -1;
    for (let j = 1; j <= ticks; j++) {
      const due = (last.tick + j) * STEP - this.ahead;
      while (k + 1 < h.length && h[k + 1].at <= due) {
        k += 1;
        // a dribble begins under the thumb too
        const is = h[k].i, was = h[k - 1].i;
        if (has && o.by === BY.hand && p.drb <= 0 && last.drb[this.side] >= 1 && !m.act && (is.c !== was.c || (is.r !== was.r && this.past(f, i, p)))) { p.drb = T(dribbleFor(man)); skill = j; }
      }
      replay(p, o.by, h[k].i, last.ball, has, foe);
    }
    const rest = (ticks - Math.floor(ticks)) * DT, me = f.players[i], act = this.act(f, last, i, ticks, now, has);
    Object.assign(me, { x: p.x + p.vx * rest, y: p.y + p.vy * rest, vx: p.vx, vy: p.vy, dir: Math.atan2(p.dy, p.dx), run: p.run, act: skill < 0 ? act : { kind: 'skill', t: (ticks - skill) * DT, len: dribbleFor(man), hit: -1, dir: 0, v: 0 } });
    f.sta[this.side] = p.sta;
    if (skill >= 0) f.drb[this.side] = 0;
    // the switch key: the ring goes to the next man at once
    const who = last.ball.owner >= 0 ? last.ball.owner : last.ball.to, w = h[h.length - 1].i.w !== h[0].i.w && !(who >= 0 && this.men[who].side === this.side) ? last.next[this.side] : -1;
    if (w >= 0) f.ctl[this.side] = w;
    if (!has) return;
    // the ball stays where it is to his foot
    const a = Math.atan2(p.dy, p.dx) - m.dir, x = last.ball.x - m.x, y = last.ball.y - m.y, c = Math.cos(a), s = Math.sin(a);
    Object.assign(f.ball, { x: me.x + x * c - y * s, y: me.y + x * s + y * c, z: last.ball.z, vx: p.vx, vy: p.vy, vz: 0, owner: i, to: -1 });
  }
  /** Is there somebody for a dribble to go past? */
  past(f, i, p) { return beside({ players: f.players.map((q, k) => ({ ...q, side: this.men[k].side, pos: this.men[k].pos, stun: 0, ...(k === i ? { x: p.x, y: p.y, vx: p.vx, vy: p.vy } : null) })) }, i); }

  /** What he does: his act as the match has it, further on by the way of the line; and a press that is still on its way already moves his leg. */
  act(f, last, i, ticks, now, has) {
    const a = last.players[i].act, d = f.players[i].act;
    // the boot waits for the ball, which leaves when the line says so
    if (a && STRIKES.includes(a.kind)) return d && d.kind === a.kind && d.t >= d.hit ? d : { ...a, t: Math.min(a.t + ticks * DT, a.hit - DT) };
    if (a && a.kind !== 'trap' && a.t + ticks * DT < a.len) return { ...a, t: a.t + ticks * DT };
    const h = this.hand, k = h.findIndex((e, j) => j > 0 && (changed(e.i, h[j - 1].i, KICKS) || (e.i.h && !h[j - 1].i.h)));
    if (k > 0 && last.own.by === BY.hand) {
      const t = (now - h[k].at) / 1000, b = last.ball, me = f.players[i];
      if (has) return { kind: 'charge', t: Math.min(t, ACTS.charge.len), len: ACTS.charge.len, hit: -1, dir: 0, v: 0 };
      if (changed(h[k].i, h[k - 1].i, KICKS) && t < ACTS.tackle.len && last.own.cd <= ticks && b.owner >= 0 && this.men[b.owner].side !== this.side && hyp(b.x - me.x, b.y - me.y) < LUNGE_R) {
        return { kind: 'tackle', t, len: ACTS.tackle.len, hit: 0, dir: Math.atan2(b.y - me.y, b.x - me.x), v: 0 };
      }
    }
    return a && a.t + ticks * DT < a.len ? { ...a, t: a.t + ticks * DT } : null;
  }
}
