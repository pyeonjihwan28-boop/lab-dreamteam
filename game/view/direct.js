// view/direct.js - the man at the desk of the broadcast (the owner's "실제 축구 중계 처럼 선수 얼굴이나 경기화면 보여주고 클로즈업",
// 2026-12-25): what is shown while the ball rests. A moment (a great save, a big chance missed, the line-up, half time) is told by a few shots one
// after the other, hard cuts between them as on television, and then the match is on the screen again before the ball is live.
//
// Pure picture: nothing here knows the page, the keys, the network or the state of the match. show.js says what has happened and how much time there is,
// asks for the frame of every picture and writes the straps; a frame that comes from here has `story: 1` and `cam`, as any story's.

import { FIELD, N, TICK_HZ } from '../live-sim.js';
import { UP } from './camera.js';
import { venueOf } from './venues.js';

/**
 * How the shots are framed. face: head and chest; half: a step further away. Both are pictures of their own (closeup.js: frame.near says who and in which mood); the numbers here are where the match stands meanwhile. w, h = the least that must be seen (m), under = how far the middle of the
 * picture lies under the middle of the head: a little air over it. two: this much (m) round two men, and no wider than `most` (of the usual picture);
 * they stand beside each other, at least `apart` and not further than `deep` one behind the other: else one head is over the other's.
 * stand: a piece of the crowd over the boards. slow: a short piece of the match again, from nearer.
 */
export const FRAMES = Object.freeze({
  face: Object.freeze({ w: 5.4, h: 4.9, under: 0.55 }), half: Object.freeze({ w: 8, h: 7.4, under: 1.15 }),
  two: Object.freeze({ w: 9, h: 11.5, most: 0.33, apart: 4.5, deep: 2.6 }), stand: Object.freeze({ w: 38, h: 16, y: -4 }), slow: Object.freeze({ w: 40, h: 25 }),
});
/** He is never quite still, the man at the camera: so much nearer (part of the picture) it goes in a second, and so far aside (m). */
const PUSH = 0.028, ASIDE = 0.1;
/** The match is on the screen again so long (s) before the ball is live; after a key only so long. */
export const BACK_S = 0.7, CUT_BACK_S = 0.4;
/** The blade of a cut takes so long to stand over the whole stage, and as long to leave it (s): every story of the director begins and ends behind one, as the replay does (the owner's "리플레이처럼 화면 넘어가는 효과도 넣어 클로즈업시", 2026-12-25). */
export const WIPE_S = 0.26;
/** What a held match may cost: a story with its ways in and back (s), and how long (s of the clock) must have gone by since the last one; never in the last seconds, never in the first. */
export const HELD = Object.freeze({ most: 2.6, apart: 25, late: 16, early: 4, times: 5, fresh: 8 });

const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), mix = (a, b, u) => a + (b - a) * u, smooth = (u) => { const t = lim(u, 0, 1); return t * t * (3 - 2 * t); };
const sideOf = (i) => Math.floor(i / N), isKeeper = (i) => i % N === N - 1;

/** Is there a crowd worth a picture in this place? */
export const hasCrowd = (venue) => venueOf(venue).crowd >= 0.35;

/**
 * How much a chance that did not go in was worth, 0 .. 1: ev = its end (parry, catch, miss, post, bar), shot = { d (m to the middle of the goal), power } or null,
 * dive = the keeper threw himself at it. A story is told from GREAT on.
 */
export function worthOf(ev, shot, dive = false) {
  const near = shot ? lim((36 - shot.d) / 22, 0, 1) : 0.3, hard = shot ? lim((shot.power - 0.3) / 0.5, 0, 1) : 0.3;
  if (ev.name === 'post' || ev.name === 'bar') return 0.75 + 0.25 * near;
  if (ev.name === 'miss') return ev.extra > 70 ? 0 : lim(0.62 * near + 0.38 * lim((70 - ev.extra) / 55, 0, 1), 0, 1);
  if (ev.name !== 'parry' && ev.name !== 'catch') return 0;
  return ev.extra === 1 ? lim(0.42 * near + 0.24 * hard + (dive ? 0.3 : 0) + (ev.name === 'parry' ? 0.08 : 0), 0, 1) : 0;
}
export const GREAT = 0.36;

/**
 * Does the ball rest while it is played? Only when a keeper stands with it in his hands: nobody can take it from him. Not at anybody's foot, however calm it looks.
 */
export function atRest(f) {
  const o = f.ball.owner; if (f.phase !== 'play' || o < 0 || !isKeeper(o)) return false;
  const p = f.players[o], x = sideOf(o) ? FIELD.w - p.x : p.x;
  return x < FIELD.boxX && p.y > FIELD.boxY0 && p.y < FIELD.boxY1 && f.ball.z > 0.25 && !p.act;
}

/**
 * The ways a moment can be told, the best first: each a list of shots [kind, whom, seconds, mood]. whom: 'by' he who had the chance, 'gk' the keeper, 'mate' one of his side, 'both'.
 * held: in a match that waits for it (played by hand): one shot, so that a face has the time to come nearer and to move (two of 0.8 s each were a flicker). Without: a match that plays by itself.
 */
export const WAYS = Object.freeze({
  save: { held: [[['face', 'gk', 1.6, 'joy']], [['slow', 'both', 1.6, '']], [['half', 'by', 1.6, 'regret']]],
    free: [[['face', 'gk', 1.4, 'joy'], ['half', 'by', 1.4, 'regret']], [['slow', 'both', 1.9, ''], ['face', 'by', 1.4, 'regret']], [['half', 'by', 1.3, 'regret'], ['stand', 'by', 1.2, '']], [['two', 'both', 1.3, 'regret'], ['face', 'gk', 1.4, 'joy']]] },
  miss: { held: [[['half', 'by', 1.6, 'regret']], [['slow', 'both', 1.6, '']], [['face', 'by', 1.6, 'regret']]],
    free: [[['half', 'by', 1.6, 'regret'], ['stand', 'by', 1.2, '']], [['slow', 'both', 1.9, ''], ['face', 'by', 1.4, 'regret']], [['face', 'by', 1.5, 'regret'], ['half', 'gk', 1.2, 'focus']]] },
  // (after its replay, before the next scene: those it went against, or the people it went for)
  scored: { free: [[['half', 'gk', 1.4, 'regret']], [['stand', 'by', 1.3, '']], [['face', 'mate', 1.4, 'joy']]] },
});

/** Which way of telling is next: not the one of last time, and of a kind that can be shown here. used = the ways told so far (by their number), can(way) = it can be shown, spin = with which one it begins. */
export function wayFor(list, used, can, spin = 0) {
  const last = used[used.length - 1]; let best = null, least = Infinity;
  list.forEach((way, n) => { if (!can(way)) return; const cost = used.filter((k) => k === n).length * 10 + (n === last ? 100 : 0) + (n + spin) % list.length; if (cost < least) { least = cost; best = { way, n }; } });
  return best;
}

/**
 * o = { view (createMatchView), tape (Tape), reduced(), strap(shot) (writes who is seen; null: takes it away), again(event) (something of a slow piece is heard and seen again) }. A shot is
 *   { kind 'face' | 'half' | 'two' | 'stand' | 'slow', who (a man, 0 .. 13), with (a second one), s (seconds), mood 'joy' | 'hope' | 'regret' | 'focus' | '', at (x of a stand), from, rate (the piece of a slow one), say (its strap) }
 */
export class Director {
  constructor({ view, tape, reduced = () => false, strap = () => {}, again = () => {} }) {
    Object.assign(this, { view, tape, reduced, strap, again }); this.list = []; this.n = 0; this.t = 0; this.base = null; this.lead = 0; this.back = false; this.told = 0; this.done = null; this.number = 0; this.kind = '';
  }
  get on() { return !!this.base; }
  /** One of its shots has the picture (not the way back). */
  get shows() { return !!this.base && !this.back; }
  /** The shots that are still to come, the one that is on now first. */
  get ahead() { return this.shows ? this.list.slice(this.n) : []; }
  /** So long (s) until the last of them is over. */
  get rest() { return this.shows ? this.list.slice(this.n).reduce((s, q) => s + q.s, 0) - this.t : 0; }

  /** Tells `list` from the frame f on. lead = afterwards the last so many seconds of the match are seen once more, up to f itself (a match that waits); done() when it is over. */
  tell(list, f, { lead = 0, done = null } = {}) {
    if (!list.length) return false;
    this.list = list; this.n = 0; this.t = 0; this.base = f; this.lead = lead; this.back = false; this.done = done; this.enter(); return true;
  }
  enter() { const s = this.list[this.n]; this.number += 1; this.kind = s.kind; this.cut = null; this.told = s.from || 0; this.strap(s.say || null, s); }

  /** Any key: the match is on the screen again at once. */
  drop(lead = Math.min(this.lead, CUT_BACK_S)) {
    if (!this.base) return;
    if (this.back) return;
    this.lead = lead; this.home();
  }
  home() { this.back = true; this.t = 0; this.strap(null, null); if (!(this.lead > 0)) this.end(); }
  end() { const d = this.done; this.base = null; this.back = false; this.list = []; this.done = null; if (d) d(); }
  /** All of it goes at once, nobody is told (the match is over, another story begins). */
  stop() { if (!this.base) return; this.strap(null, null); this.end(); }

  /** The frame for this picture, dt (s) after the last one; null: the match itself (f) is to be drawn. */
  frame(f, dt) {
    if (!this.base) return null;
    this.t += dt;
    while (this.base && !this.back && this.t >= this.list[this.n].s) { this.t -= this.list[this.n].s; this.n += 1; if (this.n < this.list.length) this.enter(); else { const over = this.t; this.home(); this.t = over; } }
    if (!this.base) return null;
    if (this.back) {
      // the way back: the match as it ran up to where it waits, so that it runs on and does not stand there
      const tick = f.tick - (this.lead - this.t) * TICK_HZ, q = this.t < this.lead && this.tape ? this.tape.frame(Math.min(tick, this.tape.to)) : null;
      if (!q || tick >= this.tape.to) { if (this.t >= this.lead) this.end(); return null; }
      return { ...f, tick: q.tick, ball: q.ball, players: q.players, ctl: q.ctl, events: [] };
    }
    const s = this.list[this.n];
    return s.kind === 'slow' ? this.slow(s, f) : this.still(s, f);
  }

  /** The least part of the usual picture that shows w x h metres. */
  zoom(w, h) { const s = this.view.size(); return Math.max(w / s.w, h / s.h); }

  /** The men stand as the match left them; whom we look at is turned to us, and has this moment in his body and in his face. */
  still(s, f) {
    const b = this.base, t = this.t, calm = this.reduced(), who = s.who === undefined ? -1 : s.who, on = [who, s.with === undefined ? -1 : s.with].filter((i) => i >= 0), turn = who >= 0 && b.players[who].x > FIELD.w / 2 ? 1 : -1;     // (1: he looks to the left. Into the pitch, not off it)
    const looks = on.map((i, k) => {
      // (three quarters to us, and past the camera, as a man does who does not know of it: in regret away first)
      const o = s.kind === 'two' ? (b.players[on[1 - k]].x > b.players[i].x ? -1 : 1) : turn, far = s.kind === 'two' ? 0.75 : s.mood === 'regret' ? mix(0.62, 0.3, smooth(t / 1.1)) : mix(0.42, 0.2, smooth(t / 1.5));
      // (who regrets has his chin down first and comes up from it, who is glad holds it a little up)
      const up = s.mood === 'regret' ? (calm ? -0.1 : mix(-0.24, -0.04, smooth((t - 0.25) / 1))) : s.mood === 'joy' ? 0.06 : 0;
      return { i, a: Math.PI / 2 + o * (calm ? 0.3 : far), up, mood: k ? '' : s.mood };
    });
    const F = FRAMES[s.kind], z = on.length > 1 ? this.zoom(Math.abs(b.players[on[0]].x - b.players[on[1]].x) + F.w, Math.abs(b.players[on[0]].y - b.players[on[1]].y) + F.h) : this.zoom(F.w, F.h), size = this.view.size(), clear = { w: (size.w * z) / 2 + 5.5, h: size.h * z };
    // (round the middle of what is seen)
    const at = on.length > 1 ? [{ x: (b.players[on[0]].x + b.players[on[1]].x) / 2, y: (b.players[on[0]].y + b.players[on[1]].y) / 2 }] : on.map((i) => b.players[i]);
    const players = b.players.map((p, i) => {
      const k = on.indexOf(i);
      if (k >= 0) {
        const holds = b.ball.owner === i, dir = Math.PI / 2 + (looks[k].a - Math.PI / 2) * 1.25, act = holds || k ? null : s.mood === 'regret' ? { kind: 'sad', as: 'hips', t: 0.8 + t, len: 60, hit: -1, dir, v: 1 } : s.mood === 'joy' && s.kind !== 'face' ? { kind: 'cheer', as: 'fist', t: t + 0.2, len: 60, hit: -1, dir, v: 1 } : null;
        return { ...p, vx: 0, vy: 0, dir, run: 0, act };
      }
      // (the others walk on. Whoever would be cut by the edge of the picture, or stand before him, is outside it)
      let x = p.x + (calm ? 0 : Math.cos(p.dir) * 1.1 * t), y = p.y + (calm ? 0 : Math.sin(p.dir) * 1.1 * t);
      for (const q of at) { const dx = x - q.x, dy = y - q.y; if (dy > -clear.h - 4 && dy < clear.h && Math.abs(dx) < clear.w) x += (dx < 0 ? -1 : 1) * (clear.w - Math.abs(dx)); }
      return { ...p, x, y, vx: calm ? 0 : Math.cos(p.dir) * 1.1, vy: calm ? 0 : Math.sin(p.dir) * 1.1, run: 0, act: null };
    });
    const owner = on.includes(b.ball.owner) ? b.ball.owner : -1, ball = { ...b.ball, vx: 0, vy: 0, vz: 0, z: owner >= 0 ? b.ball.z : 0, owner, to: -1 };
    // (a ball nobody has lies outside a picture of one man: half a ball at its edge draws the eye)
    if (owner < 0 && at.length) { const q = at[0], dx = ball.x - q.x; if (Math.abs(dx) < clear.w) ball.x += (dx < 0 ? -1 : 1) * (clear.w - Math.abs(dx)); }
    // (a tick far from the one before: every shot is a cut, nobody is seen going into his place)
    return { ...f, tick: b.tick + this.number * 1e5 + t * TICK_HZ, phase: 'over', story: 1, danger: 0, events: [], ctl: [-1, -1], ball, players, looks, near: s.kind === 'face' || s.kind === 'half' ? { i: who, shot: this.number, mood: s.mood, kind: s.kind, t, s: s.s } : null, cam: this.camera(s, players, turn, calm ? 0 : t) };
  }

  camera(s, players, turn, t) {
    const near = 1 - PUSH * t, k = FRAMES[s.kind];
    if (s.kind === 'stand') return { x: lim(s.at === undefined ? FIELD.w / 2 : s.at, 20, FIELD.w - 20) + turn * 1.2 * t, y: k.y, zoom: this.zoom(k.w, k.h) * near };
    if (s.kind === 'two') { const a = players[s.who], b = players[s.with]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 3.3, zoom: this.zoom(Math.abs(a.x - b.x) + k.w, Math.abs(a.y - b.y) + k.h) * near }; }
    // (he looks to one side: there he has more room. Who jumps for joy has more over his head)
    return { on: s.who, shot: this.number, side: -turn * 0.07 * k.h + turn * ASIDE * t, up: (k.under - (s.mood === 'joy' && s.kind === 'half' ? 0.6 : 0)) * near, zoom: this.zoom(k.w, k.h) * near };
  }
  /** Do the two stand near enough to each other for one picture? */
  canTwo(f, a, b) { const p = f.players[a], q = f.players[b], k = FRAMES.two; return Math.abs(p.x - q.x) >= k.apart && Math.abs(p.y - q.y) <= k.deep && this.zoom(Math.abs(p.x - q.x) + k.w, Math.abs(p.y - q.y) + k.h) <= k.most; }

  /** A short piece of the match again, slowly, from nearer: the ball and the goal it went to. */
  slow(s, f) {
    const tick = s.from + this.t * s.rate * TICK_HZ, q = this.tape.frame(tick); if (!q) return this.still({ ...s, kind: 'stand' }, f);
    for (const e of this.tape.told(this.told, tick)) this.again({ ...e, again: 1 });
    this.told = tick;
    const k = FRAMES.slow, b = q.ball, z = this.zoom(k.w, k.h) * (this.reduced() ? 1 : 1 - PUSH * 1.4 * this.t), size = this.view.size(), x = mix(b.x, s.at, 0.42), high = b.y - UP * b.z * 0.6, y = mix(high, FIELD.h / 2, 0.3) - 2, w = size.w * z * 0.4, h = size.h * z * 0.38, to = { x: lim(x, b.x - w, b.x + w), y: lim(y, high - h, high + h) };
    // (heavy, as every camera)
    if (!this.cut) this.cut = { ...to, t: this.t }; else { const e = 1 - Math.exp(-Math.max(0, this.t - this.cut.t) / 0.2); this.cut.x += (to.x - this.cut.x) * e; this.cut.y += (to.y - this.cut.y) * e; this.cut.t = this.t; }
    return { ...q, story: 1, score: f.score, goals: f.goals, cam: { x: this.cut.x, y: this.cut.y, zoom: z } };
  }
}
