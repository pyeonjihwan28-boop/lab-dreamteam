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
 * How the shots are framed. face: head and shoulders, as after a goal; half: a step further away. The camera of the match itself goes to him where he stands (the owner's "표정 보여줄때 경기에서 확대해서 보여주게, 골후 확대처럼", "확대해서 그 클로즈업 사진을 보여주라고", 2026-12-25), and when it is there his close-up (closeup.js: frame.near) takes over in the same place and size and goes on nearer. w, h = the least that must be seen (m), under = how far the middle of the
 * picture lies under the middle of the head: a little air over it. two: this much (m) round two men, and no wider than `most` (of the usual picture);
 * they stand beside each other, at least `apart` and not further than `deep` one behind the other: else one head is over the other's.
 * stand: a piece of the crowd over the boards. slow: a short piece of the match again, from nearer.
 */
export const FRAMES = Object.freeze({
  face: Object.freeze({ w: 5.6, h: 5, under: -0.15 }), half: Object.freeze({ w: 6.9, h: 6.2, under: -0.18 }),
  two: Object.freeze({ w: 9, h: 11.5, most: 0.33, apart: 4.5, deep: 2.6 }), stand: Object.freeze({ w: 38, h: 16, y: -4 }), slow: Object.freeze({ w: 40, h: 25 }),
});
/** He is never quite still, the man at the camera: so much nearer (part of the picture) it goes in a second, and so far aside (m). */
const PUSH = 0.028, ASIDE = 0.1;
/**
 * The way to a man: s = how heavy the camera is on it; from = after a cut it begins so many times as wide, `wide` at the most; over = on its way from one man to another it stays so wide that the way (m) is this part of the
 * picture; reach = whoever is further away (m) than this is gone to behind a cut. Who stands before him (dx, dy: m) steps aside, `step` s.
 */
export const GO = Object.freeze({ s: 0.24, from: 3.2, wide: 0.55, over: 1.1, reach: 52, dx: 3.7, dy: [-1.6, 8], step: 0.15 });
/** His close-up comes when the camera is there (its picture no more than `near` times as wide as at the end), `after` .. `till` (s) from when it set off, over `in` s, and leaves over `out` s; with less than `least` left of the shot it does not come. */
export const PICTURE = Object.freeze({ after: 0.5, till: 0.85, near: 1.3, in: 0.2, out: 0.18, least: 0.5 });
/** A man who is shown stands still so soon (s), and in a match that plays by itself runs out so far (s of his speed). */
const STOPS_S = 0.14, OUT_S = 0.25;
/** The match is on the screen again so long (s) before the ball is live; after a key only so long. */
export const BACK_S = 0.7, CUT_BACK_S = 0.4;
/** The blade of a cut takes so long to stand over the whole stage, and as long to leave it (s): every story of the director begins and ends behind one, as the replay does (the owner's "리플레이처럼 화면 넘어가는 효과도 넣어 클로즈업시", 2026-12-25). */
export const WIPE_S = 0.26;
/** What a held match may cost: a story with its ways in and back (s), and how long (s of the clock) must have gone by since the last one; never in the last seconds, never in the first. worth: from which chance on (the owner's "더 자주 되게", 2026-12-25). keep: a key ends it only so long (s) after it began, for whoever plays has a key down all the time; a pass or a shot ends it at once. */
export const HELD = Object.freeze({ most: 2.9, apart: 9, late: 12, early: 3, times: 12, fresh: 12, worth: 0.16, keep: 1.4 });

const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), mix = (a, b, u) => a + (b - a) * u, smooth = (u) => { const t = lim(u, 0, 1); return t * t * (3 - 2 * t); };
/** A point that follows another as a heavy camera does: { x, y, zoom } on a spring that never overshoots. */
export class Glide {
  constructor(at) { Object.assign(this, { x: at.x, y: at.y, zoom: at.zoom, v: { x: 0, y: 0, zoom: 0 } }); }
  go(to, dt, s = 0.36) {
    const o = 2 / s, e = Math.exp(-o * dt);
    for (const k of ['x', 'y', 'zoom']) { const d = this[k] - to[k], t = (this.v[k] + o * d) * dt; this.v[k] = (this.v[k] - o * t) * e; this[k] = to[k] + (d + t) * e; }
    return { x: this.x, y: this.y, zoom: this.zoom };
  }
}
/** Is this shot one of a single man, to whom the camera goes? */
export const isNear = (kind) => kind === 'face' || kind === 'half';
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

/** ... or is it calm enough for a match that waits to be stopped and to go on again: with a keeper, or at the foot of a man who does nothing else and has no opponent within CALM m (the owner's "더 자주 되게", 2026-12-25)? */
export const CALM = 3.5;
export function isCalm(f) {
  if (atRest(f)) return true; const o = f.ball.owner; if (f.phase !== 'play' || o < 0 || f.ball.z > 0.4) return false;
  const p = f.players[o]; return !p.act && f.players.every((q, i) => sideOf(i) === sideOf(o) || Math.hypot(q.x - p.x, q.y - p.y) > CALM);
}

/**
 * The ways a moment can be told, the best first: each a list of shots [kind, whom, seconds, mood]. whom: 'by' he who had the chance, 'gk' the keeper, 'mate' one of his side, 'both'.
 * held: in a match that waits for it (played by hand): one shot, so that a face has the time to come nearer and to move (two of 0.8 s each were a flicker). Without: a match that plays by itself.
 */
export const WAYS = Object.freeze({
  save: { held: [[['face', 'gk', 1.9, 'joy']], [['slow', 'both', 1.6, '']], [['half', 'by', 1.9, 'regret']]],
    free: [[['face', 'gk', 1.7, 'joy'], ['half', 'by', 1.8, 'regret']], [['slow', 'both', 1.9, ''], ['face', 'by', 1.8, 'regret']], [['half', 'by', 1.7, 'regret'], ['stand', 'by', 1.2, '']], [['two', 'both', 1.3, 'regret'], ['face', 'gk', 1.8, 'joy']]] },
  miss: { held: [[['half', 'by', 1.9, 'regret']], [['slow', 'both', 1.6, '']], [['face', 'by', 1.9, 'regret']]],
    free: [[['half', 'by', 1.7, 'regret'], ['stand', 'by', 1.2, '']], [['slow', 'both', 1.9, ''], ['face', 'by', 1.8, 'regret']], [['face', 'by', 1.7, 'regret'], ['half', 'gk', 1.7, 'focus']]] },
  // (after its replay, before the next scene: those it went against, or the people it went for)
  scored: { free: [[['half', 'gk', 1.8, 'regret']], [['stand', 'by', 1.3, '']], [['face', 'mate', 1.8, 'joy']]] },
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
    this.eye = null; this.run = 0; this.jump = 0; this.open = this.soft = false; this.off = []; this.pic = null;
  }
  get on() { return !!this.base; }
  /** One of its shots has the picture (not the way back). */
  get shows() { return !!this.base && !this.back; }
  /** The shots that are still to come, the one that is on now first. */
  get ahead() { return this.shows ? this.list.slice(this.n) : []; }
  /** So long (s) until the last of them is over. (Its name was that of the method below until 2026-12-27, which took its place: the blade never came in before the end of a story, the picture went black at one blow.) */
  get remains() { return this.shows ? this.list.slice(this.n).reduce((s, q) => s + q.s, 0) - this.t : 0; }

  /** Tells `list` from the frame f on. open = the picture of the match goes over into it: no cut, the camera goes to the man from where it is. lead = afterwards the last so many seconds of the match are seen once more, up to f itself (a match that waits); done() when it is over. */
  tell(list, f, { lead = 0, done = null, open = false } = {}) {
    if (!list.length) return false;
    this.open = open && !this.reduced(); this.soft = this.open && lead > 0 && list.every((s) => isNear(s.kind)); this.eye = this.open ? new Glide(this.view.eye()) : null; this.run = 0; this.jump = 0; this.off = f.players.map(() => 0); this.pic = null;
    this.list = list; this.n = 0; this.t = 0; this.base = f; this.lead = lead; this.back = false; this.done = done; this.enter(); return true;
  }
  enter() {
    const s = this.list[this.n], was = this.list[this.n - 1], joined = isNear(s.kind) && (this.n ? isNear(was.kind) : this.open); this.number += 1;
    // (a tick far from the one before is a cut: nobody is seen going into his place)
    if (!joined) { this.jump = this.number * 1e5; this.eye = null; this.off.fill(0); this.pic = null; }
    this.kind = s.kind; this.cut = null; this.told = s.from || 0; this.strap(s.say || null, s);
  }

  /** Any key: the match is on the screen again at once. */
  drop(lead = Math.min(this.lead, CUT_BACK_S)) {
    if (!this.base) return;
    if (this.back) return;
    this.lead = lead; this.home();
  }
  home() { this.back = true; this.t = 0; this.strap(null, null); if (!(this.lead > 0)) this.end(); }
  end() { const d = this.done; this.base = null; this.back = false; this.list = []; this.done = null; if (d) d(); }
  /** All of it goes at once, nobody is told (the match is over, another story begins). */
  stop() { this.soft = false; if (!this.base) return; this.strap(null, null); this.end(); }

  /** The frame for this picture, dt (s) after the last one; null: the match itself (f) is to be drawn. */
  frame(f, dt) {
    if (!this.base) return null;
    this.t += dt; this.run += dt;
    while (this.base && !this.back && this.t >= this.list[this.n].s) { this.t -= this.list[this.n].s; this.n += 1; if (this.n < this.list.length) this.enter(); else { const over = this.t; this.home(); this.t = over; } }
    if (!this.base) return null;
    if (this.back && this.soft) { if (this.t < this.lead) return this.leave(f, dt); this.end(); return null; }
    if (this.back) {
      // the way back: the match as it ran up to where it waits, so that it runs on and does not stand there
      const tick = f.tick - (this.lead - this.t) * TICK_HZ, q = this.t < this.lead && this.tape ? this.tape.frame(Math.min(tick, this.tape.to)) : null;
      if (!q || tick >= this.tape.to) { if (this.t >= this.lead) this.end(); return null; }
      return { ...f, tick: q.tick, ball: q.ball, players: q.players, ctl: q.ctl, events: [] };
    }
    const s = this.list[this.n];
    return s.kind === 'slow' ? this.slow(s, f) : isNear(s.kind) ? this.nears(s, f, dt) : this.still(s, f);
  }

  /** The least part of the usual picture that shows w x h metres. */
  zoom(w, h) { const s = this.view.size(); return Math.max(w / s.w, h / s.h); }

  /** Where he looks who is seen from near, t (s) after it began: three quarters to us, and past the camera, as a man does who does not know of it; in regret away first, his chin down, and up from it; glad a little up. */
  looksOf(s, t, turn, calm) {
    const far = s.mood === 'regret' ? mix(0.62, 0.3, smooth(t / 1.1)) : mix(0.42, 0.2, smooth(t / 1.5)), up = s.mood === 'regret' ? (calm ? -0.1 : mix(-0.24, -0.04, smooth((t - 0.25) / 1))) : s.mood === 'joy' ? 0.06 : 0;
    return { i: s.who, a: Math.PI / 2 + turn * (calm ? 0.3 : far), up, mood: s.mood };
  }

  /** The men where the match left them: they come to rest, who stands before man `who` steps aside (and back again: -1). */
  rest(who, dt) {
    const b = this.base, on = this.reduced(), T = on ? 9 : this.run, e = Math.exp(-T / STOPS_S), q = who >= 0 ? b.players[who] : null, held = this.lead > 0, part = on ? 1 : 1 - Math.exp(-dt / GO.step), out = held || on ? 0 : OUT_S * (1 - Math.exp(-T / OUT_S)), v = held || on ? e : Math.exp(-T / OUT_S);
    return b.players.map((p, i) => {
      let to = 0;
      if (q && i !== who) { const dx = p.x - q.x + (p.vx - q.vx) * out, dy = p.y - q.y + (p.vy - q.vy) * out; if (dy > GO.dy[0] && dy < GO.dy[1] && Math.abs(dx) < GO.dx) to = (dx < 0 || (!dx && i % 2) ? -1 : 1) * (GO.dx - Math.abs(dx)); }
      const was = this.off[i], off = this.off[i] = was + (to - was) * part, vx = on || !(dt > 0) ? 0 : (off - was) / dt;
      return { ...p, x: p.x + off + p.vx * out, y: p.y + p.vy * out, vx: p.vx * v + vx, vy: p.vy * v, run: 0, act: i === who || !p.act ? null : p.act };
    });
  }

  /** One man from near, in the match itself: the camera goes to him, he turns round to us and has this moment in his body and in his face. */
  nears(s, f, dt) {
    const b = this.base, t = this.t, calm = this.reduced(), side = this.view.facing ? this.view.facing(s.who, s.mood) : 0, turn = side ? -side : b.players[s.who].x > FIELD.w / 2 ? 1 : -1, look = this.looksOf(s, t, turn, calm), players = this.rest(s.who, dt), me = players[s.who], holds = b.ball.owner === s.who, dir = Math.PI / 2 + (look.a - Math.PI / 2) * 1.25;
    const act = holds ? null : s.mood === 'regret' ? { kind: 'sad', as: 'hips', t: 0.1 + t, len: 60, hit: -1, dir, v: 1 } : s.mood === 'joy' && s.kind !== 'face' ? { kind: 'cheer', as: 'fist', t: t + 0.1, len: 60, hit: -1, dir, v: 1 } : null;
    players[s.who] = { ...me, dir, act };
    return { ...f, tick: b.tick + this.jump + this.run * TICK_HZ, phase: 'over', story: 1, held: this.soft ? 1 : 0, danger: 0, events: [], ctl: [-1, -1], ball: this.ball(players), players, looks: [look], near: this.picture(s, dt, calm), cam: this.go(s, me, turn, calm, dt) };
  }
  /** His close-up over the match: { i, shot, mood, kind, t, s, a (how much of it is there, 0 .. 1) }, or null. s = the shot that is on, null: on the way back. */
  picture(s, dt, calm = false) {
    const V = this.view, P = this.pic, there = !!s && (!this.eye || this.t >= PICTURE.till || this.eye.zoom <= PICTURE.near * this.zoom(FRAMES[s.kind].w, FRAMES[s.kind].h)), now = !!s && (calm || (this.t >= PICTURE.after && (there || (!!P && P.shot === this.number))));
    if (s && !now && V.behind) V.behind(s.who, this.number, s.mood);
    if (now && (!P || P.shot !== this.number) && (!P || P.a <= 0) && s.s - this.t >= PICTURE.least && V.pictured && V.pictured(s.who, s.mood)) this.pic = { i: s.who, shot: this.number, mood: s.mood, kind: s.kind, t: 0, s: s.s - this.t, a: calm ? 1 : 0 };
    const Q = this.pic; if (!Q) return null;
    const on = now && Q.shot === this.number && V.pictured(Q.i, Q.mood); Q.t += dt; Q.a = lim(Q.a + (on ? dt / PICTURE.in : -dt / PICTURE.out), 0, 1); if (!on && Q.a <= 0) { this.pic = null; return null; }
    return { ...Q };
  }
  /** The ball meanwhile: with whom it is, or it rolls out where it is. */
  ball(players) {
    const b = this.base.ball, o = b.owner, T = this.run, e = Math.exp(-T / OUT_S), out = this.lead > 0 || o >= 0 || this.reduced() ? 0 : OUT_S * (1 - e);
    if (o >= 0) { const p = this.base.players[o]; return { ...b, x: b.x + players[o].x - p.x, y: b.y + players[o].y - p.y, vx: 0, vy: 0, vz: 0, to: -1 }; }
    return { ...b, x: b.x + b.vx * out, y: b.y + b.vy * out, vx: b.vx * e, vy: b.vy * e, vz: 0, z: b.z * Math.exp(-T / 0.12), to: -1 };
  }
  /** Where the camera stands on its way to him. */
  go(s, me, turn, calm, dt) {
    const k = FRAMES[s.kind], z = this.zoom(k.w, k.h) * (calm ? 1 : 1 - PUSH * this.t), new1 = !calm && !this.eye, head = new1 || calm ? { x: me.x, y: me.y - 5.6 } : this.view.headOf(s.who);
    // (he looks to one side: there he has more room. The same place his close-up begins in, closeup.js placeOf)
    const to = { x: head.x - turn * 0.034 * this.view.size().w * z, y: head.y + k.under, zoom: z };
    if (calm) return { ...to, on: s.who };
    if (new1) this.eye = new Glide({ ...to, zoom: Math.max(z, Math.min(GO.wide, z * GO.from)) });
    const way = Math.hypot(to.x - this.eye.x, to.y - this.eye.y) / (this.view.size().w * GO.over);
    return { ...this.eye.go({ ...to, zoom: Math.max(z, Math.min(1, way)) }, dt, GO.s), on: s.who };
  }
  /** The way back in a match that waits: the men stand where they stood, the camera goes to where it will be when the ball is live. */
  leave(f, dt) {
    const players = this.rest(-1, dt), u = lim(this.t / this.lead, 0, 1), home = this.view.home(f), e = this.eye ? this.eye.go(home, dt, this.lead * 0.36) : home, w = u ** 3;
    return { ...f, tick: this.base.tick + this.jump + this.run * TICK_HZ, held: 1, events: [], ball: this.ball(players), players, near: this.picture(null, dt), cam: { x: mix(e.x, home.x, w), y: mix(e.y, home.y, w), zoom: mix(e.zoom, home.zoom, w) } };
  }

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
    return { ...f, tick: b.tick + this.jump + this.run * TICK_HZ, phase: 'over', story: 1, danger: 0, events: [], ctl: [-1, -1], ball, players, looks, cam: this.camera(s, players, turn, calm ? 0 : t) };
  }

  camera(s, players, turn, t) {
    const near = 1 - PUSH * t, k = FRAMES[s.kind];
    if (s.kind === 'stand') return { x: lim(s.at === undefined ? FIELD.w / 2 : s.at, 20, FIELD.w - 20) + turn * 1.2 * t, y: k.y, zoom: this.zoom(k.w, k.h) * near };
    const a = players[s.who], b = players[s.with]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 3.3, zoom: this.zoom(Math.abs(a.x - b.x) + k.w, Math.abs(a.y - b.y) + k.h) * near };
  }
  /** Do the two stand near enough to each other for one picture? */
  canTwo(f, a, b) { const p = f.players[a], q = f.players[b], k = FRAMES.two; return Math.abs(p.x - q.x) >= k.apart && Math.abs(p.y - q.y) <= k.deep && this.zoom(Math.abs(p.x - q.x) + k.w, Math.abs(p.y - q.y) + k.h) <= k.most; }

  /** A short piece of the match again, slowly, from nearer: the ball and the goal it went to. */
  slow(s, f) {
    const tick = s.from + this.t * s.rate * TICK_HZ, q = this.tape.frame(tick); if (!q) return this.still({ ...s, kind: 'stand' }, f);
    const events = this.tape.told(this.told, tick);
    for (const e of events) this.again({ ...e, again: 1 });
    this.told = tick;
    if (s.pov && !this.reduced()) return { ...q, story: 1, score: f.score, goals: f.goals, pov: s.pov, povCues: events };
    const k = FRAMES.slow, b = q.ball, z = this.zoom(k.w, k.h) * (this.reduced() ? 1 : 1 - PUSH * 1.4 * this.t), size = this.view.size(), x = mix(b.x, s.at, 0.42), high = b.y - UP * b.z * 0.6, y = mix(high, FIELD.h / 2, 0.3) - 2, w = size.w * z * 0.4, h = size.h * z * 0.38, to = { x: lim(x, b.x - w, b.x + w), y: lim(y, high - h, high + h) };
    // (heavy, as every camera)
    if (!this.cut) this.cut = { ...to, t: this.t }; else { const e = 1 - Math.exp(-Math.max(0, this.t - this.cut.t) / 0.2); this.cut.x += (to.x - this.cut.x) * e; this.cut.y += (to.y - this.cut.y) * e; this.cut.t = this.t; }
    return { ...q, story: 1, score: f.score, goals: f.goals, cam: { x: this.cut.x, y: this.cut.y, zoom: z } };
  }
}
