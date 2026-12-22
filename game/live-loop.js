// live-loop.js - the time of a hand-played match on one screen: when steps are due (Ticker) and which moment is drawn (Film).
// Nothing here reads a clock or knows the page and the network: every `now` is handed in (ms), so it can be tested.

import { TICK_HZ, aheadOf, mixFrames } from './live-sim.js';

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

/**
 * How far behind the newest picture the guest's screen runs (ms): far enough that the next picture is nearly always there.
 * A screen that has to guess and is then put right makes the players tremble (70 did, 2026-12-20). The host guesses nothing: it
 * draws its newest step, carried on to this very moment.
 */
export const GUEST_BEHIND = 95;
/** A late picture: the movement goes on this far past the newest one (1 = up to it). */
const AHEAD = 1.2;
/** An event this old (s) when it could be told is not told any more (a line that had stopped brings many at once). */
const STALE_S = 0.5;
const KEEP = 8;

/** The newest frames of a match, and the one to draw. role: 'host' (its own steps) | 'guest' (pictures from the line). */
export class Film {
  constructor(role) {
    this.host = role === 'host';
    this.shots = [];      // [{ f, at }] oldest first; at = the moment on this screen's clock the frame stands for
    this.off = null;      // guest: my clock minus the match's (ms), from the quickest arrivals
    this.seen = 0;        // the number of the last event told
  }
  /** The newest frame, or null: the words on the screen and "do I have the ball" go by it. */
  get newest() { return this.shots.length ? this.shots[this.shots.length - 1].f : null; }

  /** A new frame. at = the moment its step was due (host), or the moment it arrived (guest). */
  push(f, at) {
    let t = at;
    if (!this.host) {
      // a picture belongs to the moment of its tick, not to the moment it arrived: ticks are evenly apart, arrivals are
      // not. `off` follows the quickest arrivals, so the players move evenly
      const ideal = f.tick * STEP, cand = at - ideal;
      this.off = this.off === null || Math.abs(cand - this.off) > 400 ? cand : Math.min(cand, this.off + 0.4);
      t = ideal + this.off;
      if (this.shots.length && t <= this.shots[this.shots.length - 1].at) return;   // an old picture
    }
    this.shots.push({ f, at: t });
    if (this.shots.length > (this.host ? 1 : KEEP)) this.shots.shift();
  }

  /** The frame to draw at `now`, or null before the first. */
  frame(now) {
    const l = this.shots, n = l.length;
    if (!n) return null;
    if (this.host) return aheadOf(l[0].f, Math.min(STEP, now - l[0].at) / 1000);
    const t = now - GUEST_BEHIND;
    if (n < 2 || t <= l[0].at) return l[0].f;
    let i = n - 2;
    while (i > 0 && l[i].at > t) i--;
    const a = l[i], b = l[i + 1];
    return mixFrames(a.f, b.f, (t - a.at) / Math.max(1, b.at - a.at), i === n - 2 && b.f.phase === 'play' ? AHEAD : 1);
  }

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
