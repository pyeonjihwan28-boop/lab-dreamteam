// view/reel.js - the scenes of a match that was not played by hand (토너먼트, 경기장, 친선, 대전 whose result the simulation has made) and
// the kicks of its 승부차기, in the same picture as a match one plays: the same place, men, ball, camera and stories.
//
// What happened stands in the stored match: who scored, for whom, when. How it looked does not, so it is played here by the match
// engine itself (live-sim.js): an attack begins with the ball at a midfielder's foot, somebody presses the attackers' keys (press), and
// of many such attacks the ones are shown that end as the stored match says. An attack is a number (its seed): the engine plays the
// same one again and again, so nothing has to be kept. Nothing here changes a result, and nothing is told that is not stored: the
// scorer is the one of the match, who passed to him is not said.
//
// Without a canvas (jsdom) createReel() gives null, and highlight.js draws its own scenes as before.

import { FORMATIONS } from '../data.js';
import { FIELD, N, SHOTS, STOPS, TICK_HZ, createMatch, frameOf, liveTeam, mixFrames, step } from '../live-sim.js';
import { createMatchSound, sceneOf } from '../snd/match-sound.js';
import { KIT, kitColor } from './figure.js';
import { KITS, createMatchView } from './match-view.js';
import { Glide } from './direct.js';
import { CALM_S, GOAL_S, createShow } from './show.js';
import { TIMES } from './lineup.js';
import { Tape } from './tape.js';

const FORMS = ['222', '231', '321'];
/** How strong attack and defence are while an attack is looked for: first like in a good match, later whatever scores. */
const ODDS = [[93, 77], [96, 72], [99, 66]];
/** A scene shows at most this much before its moment, and this much after a save or a miss (s). */
const BEFORE = 5.4, AFTER = 1.15;
/** ... and so long after a chance it stays quiet, where that is asked for (search `calm`). */
const CALM = 2.4;
/** ... and at the shot of a goal at most `men` stand within `m` metres of the ball (he and the keeper among them), or the best of the first `tries` attacks is taken: out of a crowd nobody sees who scored. */
const OPEN = Object.freeze({ m: 7, men: 3, tries: 14 });
/** An attack that takes longer than this is no scene (s). */
const LONGEST = 9;
/**
 * The build-up begins near the man on the ball: for so long (s), at least so long before the moment the picture is wide again, at least so much (m) is seen, and the ball is
 * never nearer to the edge than `edge` (part of the picture), or it is wide at once.
 */
const NEAR = Object.freeze({ s: 1.3, before: 2, w: 36, h: 23, edge: 0.13 });
/** After a chance that was held, in a short scene: so long (s) the picture still follows the ball, then it goes to the keeper, no wider than `zoom`. */
const STAY = Object.freeze({ s: 0.35, zoom: 0.8 });
const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
/** Chance that is the same every time for the same number. */
export const dice = (seed) => { let r = ((Math.abs(Math.trunc(seed)) % 2147483000) * 7919 + 13) % 2147483647 || 1; const next = () => { r = (r * 16807) % 2147483647; return r / 2147483647; }; next(); next(); return next; };

/** An attack of `side` that is about to begin: { st (the match), D (who presses its keys) }. forms = [home's, away's] or null. */
export function attack(side, seed, [oa, od] = ODDS[0], forms = null) {
  const rnd = dice(seed), some = () => FORMS[Math.floor(rnd() * FORMS.length)], shape = [some(), some()].map((f, i) => (forms && forms[i]) || f);
  const team = (o, formation) => ({ name: '', formation, players: Array.from({ length: N }, () => ({ name: '', ovr: o })) });
  const st = createMatch({ home: team(side ? od : oa, shape[0]), away: team(side ? oa : od, shape[1]), seed: (seed % 1e9) + 1, ai: [side === 1, side === 0], seconds: 600 });
  st.tick = 0; st.phaseT = 1;   // (no way in: the steps count from 0)
  for (let i = 0; i < 4 * TICK_HZ && !(st.phase === 'play' && !(st.ko > 0)); i++) step(st, []);
  // everybody where he would be when an attack comes over the halfway line; d = metres from the goal that is attacked
  const up = side ? -1 : 1, gx = side ? 0 : FIELD.w, near = (n) => (rnd() - 0.5) * n, deep = 44 + rnd() * 20;
  const OURS = { FW: deep - 20, MF: deep, DF: deep + 26 }, THEIRS = { DF: deep - 24, MF: deep - 8, FW: deep + 14 };
  st.players.forEach((p, i) => {
    const mine = Math.floor(i / N) === side, gk = p.pos === 'GK', d = gk ? (mine ? FIELD.w - 12 : 3) : (mine ? OURS : THEIRS)[p.pos] + near(8);
    Object.assign(p, { x: gx - up * d, y: gk ? FIELD.h / 2 : lim(p.bfy + near(12), 6, FIELD.h - 6), vx: gk ? 0 : up * 3, vy: 0, dx: mine ? up : -up, dy: 0, act: null });
  });
  const mids = []; st.players.forEach((p, i) => { if (Math.floor(i / N) === side && p.pos === 'MF') mids.push(i); });
  const own = mids[Math.floor(rnd() * mids.length)], q = st.players[own];
  Object.assign(st.ball, { x: q.x + up * 0.95, y: q.y, z: 0, vx: 0, vy: 0, vz: 0, owner: own, to: -1, last: own, kick: own, shot: -1, no: -1, noT: 0, safe: 0, rcv: null, dead: 0, deadBy: -1 });
  st.koTo = -1; st.ctl[side] = own;
  return { st, D: { side, up, gx, rnd, passes: 1 + Math.floor(rnd() * 3), keys: { mx: up, my: 0, a: 0, b: 0, g: 0, p: 70, s: 0 }, had: -1, t: 0, hold: 0.35 + rnd() * 0.5, corner: rnd() < 0.5 ? -1 : 1 } };
}

/** What the attacking side presses now: a pass or two to whoever stands best, on past the defenders, a shot from where one shoots. */
function press(st, D) {
  const b = st.ball, me = st.ctl[D.side], p = st.players[me], k = D.keys, foes = st.players.slice((1 - D.side) * N, (1 - D.side) * N + N);
  const aim = (x, y, s) => { const l = Math.hypot(x, y) || 1; k.mx = x / l; k.my = y / l; k.s = s; };
  if (b.owner !== me) { D.t = 0; const x = b.x + b.vx * 0.3 - p.x, y = b.y + b.vy * 0.3 - p.y; if (b.owner < 0 && Math.hypot(x, y) > 1) aim(x, y, 1); else aim(D.up, 0, 1); return k; }
  if (D.had !== me) { D.had = me; D.t = 0; D.hold = 0.3 + D.rnd() * 0.45; }
  D.t += 1 / TICK_HZ;
  const x = D.gx - p.x, y = FIELD.h / 2 + D.corner * 7 - p.y, far = Math.hypot(x, FIELD.h / 2 - p.y), d = Math.hypot(x, y) || 1;
  if (D.passes > 0 && D.t > D.hold && far > 15) {
    let best = null, top = -Infinity;
    for (let i = D.side * N; i < D.side * N + N; i++) {
      const m = st.players[i], l = Math.hypot(m.x - p.x, m.y - p.y);
      if (i === me || m.pos === 'GK' || l < 9 || l > 46) continue;
      const v = (m.x - p.x) * D.up * 0.8 + Math.min(12, ...foes.map((o) => Math.hypot(o.x - m.x, o.y - m.y))) * 1.6 - l * 0.25;
      if (v > top) { top = v; best = m; }
    }
    if (best) { aim(best.x + D.up * 3 - p.x, best.y - p.y, 0); if ((best.x - p.x) * D.up > 9 && D.rnd() < 0.5) k.g += 1; else k.a += 1; D.passes -= 1; D.t = -0.4; return k; }
  }
  if (far < 26 && D.t > 0.12 && (far < 17 || D.t > 0.5)) { aim(x, y, 0); k.p = Math.round(62 + D.rnd() * 26); k.b += 1; D.t = -0.5; return k; }
  let sx = x / d, sy = y / d;
  for (const m of foes) { const ox = m.x - p.x, oy = m.y - p.y, l = Math.hypot(ox, oy); if (l < 9 && m.pos !== 'GK' && ox * sx + oy * sy > 0) { const w = ((9 - l) / 9) * 0.9 * (ox * sy - oy * sx > 0 ? 1 : -1), tx = sx; sx += sy * w; sy -= tx * w; } }
  aim(sx, sy, 1);
  return k;
}

/** One step of an attack; what it told is in st.ev as ever. */
export const go = (A) => { const ins = [{}, {}]; ins[A.D.side] = press(A.st, A.D); step(A.st, ins); };

/** What the attack A has come to in its last step: 'goal' 'save' 'post' 'miss' 'lost' or ''. A.seen, A.lost: kept in it. */
function outcome(A) {
  const { st, D } = A;
  for (const e of st.ev.list) {
    if (e.n <= (A.seen || 0)) continue;
    A.seen = e.n;
    if (e.name === 'goal') return e.extra === D.side ? 'goal' : 'lost';
    if (e.name === 'own') return 'lost';
    if ((e.name === 'parry' || e.name === 'catch') && e.extra === 1 && Math.floor(e.actor / N) !== D.side) { A.by = e.other >= 0 ? e.other : A.by; return 'save'; }
    if (e.name === 'post' || e.name === 'bar') { A.by = e.actor; return 'post'; }
    if (e.name === 'miss') { A.by = e.actor; return 'miss'; }
    if (SHOTS.includes(e.name)) { A.by = e.actor; A.crowd = st.players.filter((p) => Math.hypot(p.x - st.ball.x, p.y - st.ball.y) < OPEN.m).length; }
  }
  A.lost = st.ball.owner >= 0 && Math.floor(st.ball.owner / N) !== D.side ? (A.lost || 0) + 1 : 0;
  return A.lost > 20 ? 'lost' : '';
}

/**
 * Looks for an attack of `side` that ends in a goal (goal = true) or in anything else at the goal. A generator, so that it can be done a
 * little at a time: it yields now and then and returns { side, seed, odds, forms, kind, from, at (ticks: where the scene begins, its moment), slot
 * (who scored, 0..6, or -1), by (whose chance it was, 0..13, or -1) }, or null when it has found nothing.
 * inside = the scene begins this long before its moment (s), in the middle of an attack that is longer.
 * calm = after a chance that is no goal the attackers do not have the ball again near that goal while the scene may still be seen (nobody says "막았어요" beside the next shot);
 * and a goal is one that can be seen: not out of a crowd (OPEN).
 */
export function* search({ side, goal, seed, forms = null, tries = 260, inside = 0, calm = false }) {
  const least = (inside ? inside + 0.2 : 2.2) * TICK_HZ, before = Math.round((inside || BEFORE) * TICK_HZ);
  let plain = null, long = false, best = null, low = Infinity;
  for (let k = 0; k < tries; k++) {
    if (k >= OPEN.tries && low < 100) return best;
    const odds = ODDS[k < 50 ? 0 : k < 120 ? 1 : 2], A = attack(side, seed + k * 101, odds, forms), start = A.st.tick, tape = new Tape(0.1); let kind = '';
    yield;
    while (!kind && A.st.tick - start < LONGEST * TICK_HZ) { go(A); for (const e of A.st.ev.list) if (e.n > tape.seen) { tape.seen = e.n; tape.events.push(e); } kind = outcome(A); if (A.st.tick % 60 === 0) yield; }
    if (goal ? kind !== 'goal' : !['save', 'post', 'miss'].includes(kind)) continue;
    const at = A.st.tick, last = A.st.goals[A.st.goals.length - 1], found = { side, seed: seed + k * 101, odds, forms, kind, at, from: Math.max(start, at - before), slot: goal ? last.slot : -1, by: goal || A.by === undefined ? -1 : A.by };
    if (goal && (last.slot < 0 || A.st.players[side * N + last.slot].pos === 'GK')) continue;
    // (a save whose rebound goes in while the scene still runs is no save: the stored match knows nothing of that goal)
    if (!goal) {
      const till = at + (calm ? CALM : AFTER + 0.2) * TICK_HZ; let more = false;
      while (A.st.tick < till && A.st.phase === 'play' && !more) { go(A); more = calm && k < 90 && holds(A.st, side); }
      if (more || A.st.phase !== 'play') continue;
    }
    if (goal && calm) {
      const bad = (at - start > least ? 0 : 100) + (tape.story(side, at).passes.length ? 0 : 1) + Math.max(0, (A.crowd || 0) - OPEN.men);
      if (bad < low) { low = bad; best = found; }
      if (!bad || k > 60) return best;
      continue;
    }
    // a goal that came from a pass is the better scene; a man's way alone will do when no other comes soon
    if (!goal || at - start > least && tape.story(side, at).passes.length) return found;
    if (!plain || (inside && !long && at - start > least)) { plain = found; long = at - start > least; }
    if (k > 60) return plain;
  }
  return best || plain;
}

/** Has `side` the ball within 30 m of the goal it attacks? */
const holds = (st, side) => st.ball.owner >= 0 && Math.floor(st.ball.owner / N) === side && Math.hypot((side ? 0 : FIELD.w) - st.ball.x, FIELD.h / 2 - st.ball.y) < 30;

/** The attack `c` (of search) once more, up to where its scene begins. */
export function again(c) { const A = attack(c.side, c.seed, c.odds, c.forms); while (A.st.tick < c.from) go(A); A.seen = A.st.ev.n; return A; }

/** Where the men stand for a kick of `side`, the kicker being the nth of his side; the rest at the edge of the box (as live-pens.js sets them). */
function toSpot(st, side, nth) {
  const up = side ? -1 : 1, gx = side ? 0 : FIELD.w, spot = 11 * (FIELD.w / 105), mid = FIELD.h / 2, field = st.players.map((p, i) => i).filter((i) => Math.floor(i / N) === side && st.players[i].pos !== 'GK');
  const kicker = field[nth % field.length], keeper = st.players.findIndex((p, i) => Math.floor(i / N) !== side && p.pos === 'GK'); let row = 0;
  st.players.forEach((p, i) => {
    Object.assign(p, { vx: 0, vy: 0, stun: 0, cd: 0, act: null, dx: up, dy: 0 });
    if (i === kicker) Object.assign(p, { x: gx - up * (spot + 2.4), y: mid }); else if (i === keeper) Object.assign(p, { x: gx - up * 0.9, y: mid, dx: -up });
    else { Object.assign(p, { x: gx - up * (spot + 14 + (Math.floor(i / N) === side ? 0 : 3)), y: mid + ((row % 12) - 5.5) * 4.2 }); row += 1; }
  });
  Object.assign(st.ball, { x: gx - up * spot, y: mid, z: 0, vx: 0, vy: 0, vz: 0, spin: { side: 0, back: 0 }, owner: -1, to: -1, last: kicker, kick: kicker, shot: -1 });
  st.ctl[side] = kicker; st.ctl[1 - side] = keeper;
  Object.assign(st.pk, { side, kicker, keeper, stage: 0, t: 1e9, pick: [-1, -1], done: 0, held: 0 });
}

/** Seven men in the slots of a formation that has a place for each: the one named if it fits, else the first that does. */
export function lineOf(players, formation) {
  const count = (l) => ['GK', 'DF', 'MF', 'FW'].map((p) => l.filter((x) => x.pos === p).length).join(), want = count(players), all = Object.values(FORMATIONS);
  const f = [FORMATIONS[formation], ...all].find((x) => x && count(x.slots) === want) || FORMATIONS[formation] || all[0], left = players.slice();
  const men = f.slots.map((s) => { const k = left.findIndex((p) => p.pos === s.pos); return k < 0 ? null : left.splice(k, 1)[0]; });
  return { formation: f.id, players: men.map((m) => m || left.shift()) };
}

const WORD = { goal: '골', save: '선방', post: '골대', miss: '빗나감' };

/**
 * o = { box, home, away ({ name, players (7 of { id, name, pos, ovr }), formation, lab }), venue, cup, sfx(name), reduced() } -> the player
 * of scenes, or null where nothing can be drawn:
 *   play(scenes, { goal(i) })   the scenes (highlight.js buildScenes: kind, side, minute, shooter, goal) one after the other, before them the two
 *                               teams; goal(i) = the goal number i of the match has been seen. A touch on the picture goes on to the next.
 *   warm(scenes, { seed, inside })   for a reel that is still out of sight: looks for the scenes, paints the place and the first picture. Then (true) play() begins
 *                               at once inside the first attack, `inside` seconds before its moment: nobody stands at the kick-off and there is no cut before it.
 *   ahead(scenes, { seed, inside, away })   (after warm) the scenes of another match are looked for while the last one is still on the screen;
 *   change(away, before)        ... then the other side comes on, with the goals that fell before ([{ mine, id, minute }]). begin with change() too when something stood before the first scene
 *   end(r)                      the whistle: winners and losers (r = { score, win, pk })
 *   stand(side, nth)            승부차기: a kick of `side` is about to be taken by its nth man
 *   kick(k, still)              ... and is taken: k = { aim 0 up 1 middle 2 down, dive, goal, miss }
 *   destroy()
 * short = { man, seen(kind) }: a moment of a match, not its film (오늘의 드래프트): the men at least `man` px tall, the name of whoever has the ball, the scorer from head to foot, nothing shown a
 * second time and nothing told afterwards; it goes on when next() is called or it is over, never by a touch or a key. seen: its moment has come ('goal' 'save' 'post' 'miss').
 * All three come back as promises that never fail, at once after destroy().
 */
export function createReel(o) { const r = new Reel(o); if (r.view.ctx) return r; r.destroy(); return null; }

class Reel {
  constructor({ box, home, away, venue = 'stand', cup = false, sfx = () => {}, reduced = () => false, short = null }) {
    const doc = box.ownerDocument, el = this.el = doc.createElement('div'); this.win = doc.defaultView || globalThis;
    el.className = 'hl hl-film'; el.innerHTML = '<div class="hl-stage"></div><p class="hl-cap" role="status" aria-live="polite"><span class="hl-cap-min num"></span> <b class="hl-cap-what"></b> <span class="hl-cap-who"></span></p>';
    box.append(el);
    this.stage = el.querySelector('.hl-stage'); this.names = [home.name, away.name]; this.venue = venue; this.dead = false; this.reduced = reduced; this.short = short;
    const id = KIT[away.lab] && away.lab !== 'DT' ? away.lab : 'KL';
    this.kits = [KITS[0], { id, shirt: away.color ? kitColor(away.color) : KITS[1].shirt }];
    this.view = createMatchView(this.stage, { me: -1, kits: this.kits, venue, cup, quality: 'auto', reduced, fx: () => !reduced(), man: short ? short.man : 0, named: !!short });
    this.sound = createMatchSound({ sfx, me: 0 });
    this.show = createShow({ box: this.stage, view: this.view, sound: this.sound, me: 0, self: true, reduced, again: () => this.twice, whole: !!short });
    this.teams = [home, away].map((t) => liveTeam({ name: t.name, ...lineOf(t.players, t.formation) }));
    this.forms = this.teams.map((t) => t.formation);
    this.cast(this.teams);
    this.base = 0; this.n = 0; this.goals = []; this.score = [0, 0]; this.raf = 0; this.now = null; this.films = []; this.job = null; this.next = null; this.twice = true; this.shown = null; this.turn = 0; this.inside = 0;
    // (2026-12-25: a scene is left with Enter or a press on the words 건너뛰기, not with any key or a press anywhere - who touched a key lost the replay: the owner's "리플레이 바로 넘어가는 문제")
    this.tap = (e) => { if (this.next && e && e.target && e.target.closest && e.target.closest('.sh-skip')) this.next(); };
    this.key = (e) => { const t = e.target; if (!this.next || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.key !== 'Enter' || (t && /^(BUTTON|A|INPUT|SELECT|TEXTAREA|SUMMARY)$/.test(t.tagName))) return; e.preventDefault(); this.next(); };
    if (!short) { this.stage.addEventListener('pointerdown', this.tap); this.win.addEventListener('keydown', this.key); }
  }

  /** Who is on the pitch. The numbers on the backs stay with the men, wherever a scene puts them. */
  cast(teams) { this.view.setTeams(teams); this.show.setTeams(teams, this.names); if (!this.nos) this.nos = new Map(this.teams.flatMap((t, s) => t.players.map((p, i) => [p, this.view.nos[s * N + i]]))); this.view.nos = teams.flatMap((t) => t.players.map((p) => this.nos.get(p))); }

  /** Runs `fn(now, dt)` before every picture until it says true (or the reel is over). */
  run(fn) {
    return new Promise((done) => {
      const loop = (now) => {
        if (this.dead) { done(); return; }
        const dt = this.now === null ? 0 : lim((now - this.now) / 1000, 0, 0.1); this.now = now;
        let end = true; try { end = fn(now, dt); } catch (err) { console.error('[reel]', err); }
        if (end) { this.raf = 0; done(); } else this.raf = this.win.requestAnimationFrame(loop);
      };
      this.over = done; this.raf = this.win.requestAnimationFrame(loop);
    });
  }

  /** Looks on for the attacks of the scenes to come, for so many ms. */
  look(ms) {
    const till = performance.now() + ms;
    while (this.job && performance.now() < till) { const q = this.job.find.next(); if (q.done) { this.films[this.job.i] = q.value; this.job = null; this.want(); } }
  }
  want() {
    const i = this.films.findIndex((f) => f === undefined);
    if (i < 0) return;
    const sc = this.list[i], side = sc.side === 'home' ? 0 : 1;
    this.job = { i, find: search({ side, goal: sc.kind === 'goal', seed: 1 + (this.seed + i * 7717) % 9e8, forms: this.forms, inside: this.inside, calm: !!this.short }) };
  }

  /** A frame of the engine as a frame of this match: its score, its clock, its place in the time of the reel. */
  put(f, sc, now, cam) {
    const shift = this.base, events = f.events.map((e) => ({ ...e, n: e.n + this.n, tick: e.tick + shift, other: e.name === 'goal' ? -1 : e.other }));
    const q = { ...f, tick: f.tick + shift, clock: sc ? (sc.minute / 90) * 150 : 0, events, score: this.score.slice(), goals: this.goals, et: 0 };
    if (cam) q.cam = cam;
    this.shown = q;
    for (const e of events) if (e.n > (this.told || 0) && e.tick <= q.tick) { this.told = e.n; this.view.cue(e); this.sound.event(e); }
    this.sound.scene(sceneOf(q, { me: 0, left: 60, venue: this.venue }));
    this.view.setFrame(this.show.frame(q, now)); this.view.draw(now); for (const m of this.view.heard()) this.sound.mark(m);
  }

  say(sc, what, who) { const $ = (s) => this.el.querySelector(s); $('.hl-cap-min').textContent = sc ? `${sc.minute}'` : ''; $('.hl-cap-what').textContent = what; $('.hl-cap-who').textContent = who; }

  begin(list, seed) { this.list = list; this.seed = Math.abs(Math.trunc(seed)) % 1e9; this.films = list.map(() => undefined); this.want(); }

  /** Everything the first picture needs, while the reel is out of sight (see createReel). False: there is no scene to show. */
  async warm(list, { seed = 1, inside = 3 } = {}) {
    this.inside = inside; this.begin(list, seed);
    let first = null, since = -1;
    await this.run((now) => {
      if (since < 0) since = now;
      this.look(8);
      if (this.films[0] === undefined) return false;
      if (!this.films[0]) return true;
      if (!first) { this.place(list[0], this.films[0], list[0].side === 'home' ? 0 : 1); first = frameOf(again(this.films[0]).st); first.tick += (STOPS.start + 20) * TICK_HZ; }
      this.view.setFrame(first); this.view.draw(now);
      return !(this.view.scenery.busy || this.view.waits()) || now - since > 2500;
    });
    this.now = null;
    return !this.dead && !!this.films[0];
  }

  /** Looks for the scenes of the next match behind the one that is seen (change() puts its team on). */
  ahead(list, { seed = 1, inside = 3, away }) { this.inside = inside; this.forms = [this.forms[0], lineOf(away.players, away.formation).formation]; this.begin(list, seed); }
  change(away, before = []) {
    const line = lineOf(away.players, away.formation), id = KIT[away.lab] && away.lab !== 'DT' ? away.lab : 'KL';
    this.kits = [this.kits[0], { id, shirt: away.color ? kitColor(away.color) : KITS[1].shirt }]; this.view.dress(this.kits);
    if (this.show.el) this.show.el.style.setProperty('--sh-1', this.kits[1].shirt);
    this.forms = [this.forms[0], line.formation]; this.teams = [this.teams[0], liveTeam({ name: away.name, ...line })]; this.names = [this.names[0], away.name]; this.nos = null; this.cast(this.teams);
    this.score = [true, false].map((mine) => before.filter((g) => g.mine === mine).length);
    this.goals = before.map((g) => { const side = g.mine ? 0 : 1, man = this.teams[side].players.find((p) => p.id === g.id) || null; return { side, slot: Math.max(0, this.teams[side].players.indexOf(man)), minute: g.minute, ...(man ? { man } : {}) }; });
  }

  /** way = false: the teams do not walk out before the first scene (the film in the game's own opening, intro.js: it has no time for it). */
  async play(list, { goal = () => {}, seed = 1, way = true } = {}) {
    if (!this.inside) this.begin(list, seed);
    const last = list.map((s) => s.kind).lastIndexOf('goal'), pace = list.length > 5 ? 1.25 : 1;
    if (this.inside) this.base += (STOPS.start + 20) * TICK_HZ; else await this.enter(way);
    for (let i = 0; i < list.length && !this.dead; i++) {
      const sc = list[i], side = sc.side === 'home' ? 0 : 1;
      if (this.films[i] === undefined) { this.say(sc, `${this.names[side]}의 공격`, ''); await this.run(() => { this.look(12); return this.films[i] !== undefined; }); }
      if (this.dead) return;
      const film = this.films[i];
      // (the last goal and the first are shown twice, and all of them when there are three at most: the owner's "HYPERLAB 거의 안나오는 거 수정해", 2026-12-25 - his eyes are in the second showing)
      this.twice = i === last || i === list.findIndex((s) => s.kind === 'goal') || list.filter((s) => s.kind === 'goal').length < 4;
      if (this.short) this.twice = false;
      if (film && i && list[i - 1].minute <= 45 && sc.minute > 45) await this.tells((f) => this.show.half(f));
      if (film) await this.scene(sc, film, side, pace, goal); else if (sc.kind === 'goal') { this.count(sc, side, 0); goal(sc.goal); }
      // (now and then the other side of a goal: not after the last scene, nor where the half-time picture comes)
      const on = list[i + 1]; if (film && film.kind === 'goal' && this.goals.length % 2 && on && !(sc.minute <= 45 && on.minute > 45)) await this.tells((f) => this.show.after(f));
    }
  }

  /** The two teams before the first scene; the looking for the scenes goes on behind it. */
  async enter(way = true) {
    const st = createMatch({ home: this.teams[0], away: this.teams[1], ai: [true, true] }); const all = !way ? 1.2 : this.reduced() ? CALM_S : STOPS.start - TIMES.kick; let t = 0, left = false; this.next = () => { left = true; };
    this.say(null, this.names.join(' : '), '');
    await this.run((now, dt) => { t += dt; const f = frameOf(st); f.tick += Math.min(t, all - 0.001) * TICK_HZ; if (!way) f.soon = 1; this.put(f, null, now); this.look(5); if (left) this.show.cut(now); else if (t > all - GOAL_S.cut) this.show.cut(now + (all - t) * 1000); return left || t >= all; });
    this.next = null;
    this.base += (STOPS.start + 20) * TICK_HZ;
  }

  count(sc, side, slot) { this.score[side] += 1; this.goals = [...this.goals, { side, slot, minute: sc.minute }]; }

  /** Puts the men of the scene on the pitch and returns the place of its scorer in his team. */
  place(sc, film, side) {
    // the scorer of the match takes the place of the man who scores in this attack
    const team = this.teams[side], who = sc.shooter || {}, s = Math.max(0, team.players.findIndex((p) => (who.id && p.id === who.id) || p.name === who.name)), cast = this.teams.slice();
    if (film.slot >= 0 && s !== film.slot) { const l = team.players.slice(); [l[film.slot], l[s]] = [l[s], l[film.slot]]; cast[side] = { ...team, players: l }; }
    this.cast(cast);
    // (the goals before this one belong to men, not to places)
    this.goals = this.goals.map((g) => (g.man ? { ...g, slot: Math.max(0, cast[g.side].players.indexOf(g.man)) } : g));
    return s;
  }

  scene(sc, film, side, pace, goal) {
    const team = this.teams[side], s = this.place(sc, film, side);
    const A = again(film), first = A.st.tick; let a = frameOf(A.st), b = a, t = 0, at = 0, cut = false, left = false;
    this.n = (this.told || 0) + 1000; this.told = this.n + A.st.ev.n;
    this.say(sc, `${this.names[side]}의 공격`, '');
    this.next = () => { left = true; };
    // (whoever may be seen from near afterwards is fetched while the attack runs)
    if (film.by >= 0) this.show.expect(film.by, film.kind === 'save' ? 'save' : 'miss');
    let asked = false;
    // (every other build-up, when there is time for it)
    let near = !this.reduced() && !this.inside && film.at - first > (NEAR.s * pace + NEAR.before) * TICK_HZ && this.turn++ % 2 === 0 ? {} : null;
    const seen = () => { if (at) return; at = t; if (this.short) this.short.seen(film.kind); this.say(sc, WORD[film.kind], film.kind === 'goal' ? team.players[s].name : ''); if (film.kind === 'goal') { this.count(sc, side, film.slot); this.goals[this.goals.length - 1].man = team.players[s]; goal(sc.goal); } };
    // (a moment ends with the man who held it: the picture that followed the ball away showed empty grass and the crowd)
    const keeper = (1 - side) * N + N - 1, held = this.short && film.kind !== 'goal'; let eye = null;
    const stay = (f, dt) => { if (!eye) eye = new Glide(this.view.eye()); const p = f.players[keeper]; return eye.go({ x: p.x, y: p.y - 1.5, zoom: Math.min(eye.zoom, STAY.zoom) }, dt, 0.5); };
    const wide = () => { this.base += b.tick - first + 90 * TICK_HZ; this.next = null; return true; };
    return this.run((now, dt) => {
      // (what is told of the chance: the scene stands still behind it)
      if (this.show.telling) { if (left) this.show.stir(); this.put(b, sc, now); this.look(5); return this.show.telling ? false : wide(); }
      const slow = at ? 1 : pace; t += dt * slow;
      while (b.tick < first + t * TICK_HZ) { a = b; go(A); b = frameOf(A.st); if (A.st.tick >= film.at) seen(); if (A.st.phase === 'ready') break; }
      const f = b.tick === a.tick ? b : mixFrames(a, b, lim(1 - (b.tick - first - t * TICK_HZ) / (b.tick - a.tick), 0, 1));
      const all = !at ? Infinity : film.kind !== 'goal' ? at + AFTER : at + (this.twice ? STOPS.goal : GOAL_S.joy);
      const cam = near && !at && t < NEAR.s * pace && !left ? this.close(f, near, dt) : null; if (!cam) near = null;
      this.put(f, sc, now, cam || (held && at && t - at > STAY.s ? stay(f, dt) : null));
      this.look(at ? 5 : 2);
      if (!cut && !this.short && film.kind === 'goal' && all - t < GOAL_S.cut) { cut = true; this.show.cut(now + (all - t) * 1000); }
      if (left) { this.show.stir(); seen(); this.show.cut(now); return wide(); }
      // (the scene runs on while the blade of the cut comes in)
      if (!asked && !this.short && film.kind !== 'goal' && t >= all - (this.reduced() ? 0 : GOAL_S.cut)) { asked = true; this.show.react(this.shown); }
      return t < all || this.short || this.show.coming || this.show.telling ? false : wide();
    });
  }

  /** The director tells something about what was shown last (show.js), and the scenes wait. A touch or a key goes on. */
  tells(what) {
    if (this.dead || !this.shown) return Promise.resolve();
    const q = { ...this.shown, phase: 'play', events: [], cam: undefined }; let told = false; this.next = () => { this.show.stir(); };
    return this.run((now) => {
      if (!told) { told = true; this.show.frame(q, now); if (!what(q)) { this.next = null; return true; } }
      this.view.setFrame(this.show.frame(q, now)); this.view.draw(now); for (const m of this.view.heard()) this.sound.mark(m); this.look(3); if (this.show.telling || this.show.coming) return false; this.next = null; return true;
    });
  }

  /** The first moments of a build-up from near: { x, y, zoom } for the frame f, or null when it is time for the wide picture, or the ball gets away. */
  close(f, go, dt) {
    const s = this.view.size(), zoom = Math.max(NEAR.w / s.w, NEAR.h / s.h), b = f.ball, who = b.owner >= 0 ? f.players[b.owner] : b, to = { x: b.x + lim(who.vx, -6, 6) * 0.7, y: b.y - 2 + lim(who.vy, -6, 6) * 0.3, zoom };
    const at = go.eye ? go.eye.go(to, dt, 0.4) : ((go.eye = new Glide(to)), to), w = s.w * zoom * (0.5 - NEAR.edge), h = s.h * zoom * (0.5 - NEAR.edge);
    return zoom > 0.85 || Math.abs(b.x - at.x) > w || Math.abs(b.y - at.y) > h ? null : at;
  }

  end(r) { this.say(null, '경기 종료', ''); this.next = null; return new Promise((done) => { this.over = done; if (this.dead) done(); else { this.sound.event({ n: 1e9, name: 'end', actor: -1, other: -1, x: FIELD.w / 2, y: FIELD.h / 2, z: 0, power: 1, extra: 0, tick: 0 }); this.show.end(r, done); } }); }

  /* ---------------------------------------------------------------- 승부차기 */

  /** Is the 승부차기 seen through our man's eyes (then its ways are left and right)? */
  get eyes() { return !this.reduced() && !!this.view.ctx; }

  stand(side, nth) {
    if (!this.st) { this.st = createMatch({ home: this.teams[0], away: this.teams[1], ai: [true, true] }); this.st.phase = 'pens'; this.st.pk = { n: 0, side, sc: [0, 0], log: [[], []], gd: 1, kd: 1, goal: 0 }; this.el.classList.add('is-pens'); }
    const st = this.st; toSpot(st, side, nth); st.pk.n += 1; this.base += 60;
    this.now = null; const now = performance.now();
    const f = frameOf(st); f.pk = null; f.tick += this.base;
    // (2026-12-26, the owner's "여기서 위아래말고 왼쪽 오른쪽으로": the kick is seen through the eyes of our man - who kicks it, or who keeps our goal - so that left is left on the screen.
    //  The home side is ours: its man is st.ctl[0] either way. Where motion is reduced it stays the picture from above)
    this.piece = this.eyes ? { who: st.ctl[0], side: side ? 0 : 1, keep: side === 1, aim: side === 0, from: f.tick } : null; if (this.piece) { f.pov = this.piece; f.povCues = []; }
    this.stood = f; this.view.setFrame(f); this.view.draw(now);
    // (the ground is painted a little in every picture, and so is what he sees of himself)
    // (... but never for long: a face that does not come must not hold the kick up)
    let since = -1;
    return this.run((t) => { if (since < 0) since = t; if (this.piece && this.view.loadingPov) this.view.setFrame(f); this.view.draw(t); return (!this.view.scenery.busy && !(this.piece && this.view.loadingPov)) || t - since > 1600; });
  }

  kick(k, still = false) {
    const st = this.st, pk = st.pk, side = pk.side, up = side ? -1 : 1, t0 = st.tick; let t = 0, a = frameOf(st), b = a, off = false;
    pk.sc = [0, 0]; pk.pick = []; pk.pick[side] = k.aim; pk.pick[1 - side] = k.miss && k.dive === k.aim ? 2 - k.aim : k.dive;
    pk.log = [[], []];
    const one = () => {
      const before = st.ev.n; step(st, []); if (st.phase !== 'pens') st.phase = 'pens';
      // a kick past the post: the engine knows none, so the ball is sent there and the kick is neither in nor held
      if (k.miss && !off && pk.stage === 1) { off = true; pk.done = 1; pk.goal = 0; const fly = (up > 0 ? FIELD.w - st.ball.x : st.ball.x) / Math.abs(st.ball.vx || 1); st.ball.vy = (Math.sign(k.aim - 1 || 1) * 13.5) / fly; }
      const l = st.ev.list.filter((e) => e.n > before); if (off && st.tick - t0 === 30) l.push({ n: st.ev.n + 0.5, name: 'miss', tick: st.tick, actor: pk.kicker, other: pk.keeper, x: st.ball.x, y: st.ball.y, z: 1, power: 0.6, extra: 60 });
      for (const e of l) { this.view.cue(e); this.sound.event({ ...e, n: 1e6 + st.tick }); if (this.piece) { if (e.name === 'shot') this.piece.strike = e.tick + this.base; seen.push({ ...e, tick: e.tick + this.base }); } }
    };
    const seen = [], eyes = (f) => { if (this.piece) { f.pov = this.piece; f.povCues = seen.splice(0); } return f; };
    if (still) { for (let i = 0; i < 1.2 * TICK_HZ; i++) one(); const f = frameOf(st); f.pk = null; f.tick += this.base; this.view.setFrame(eyes(f)); this.view.draw(performance.now()); return Promise.resolve(); }
    this.now = null;
    return this.run((now, dt) => {
      t += dt; while (b.tick < t0 + t * TICK_HZ) { a = b; one(); b = frameOf(st); }
      const f = { ...(a.tick === b.tick ? b : mixFrames(a, b, lim(1 - (b.tick - t0 - t * TICK_HZ) / (b.tick - a.tick), 0, 1))) }; f.tick += this.base; f.pk = null; f.phase = 'pens';
      this.view.setFrame(eyes(f)); this.view.draw(now);
      return t > 1.95;   // (the stroke of the shot has dried by then: nothing half gone stays in the still picture)
    });
  }

  destroy() {
    if (this.dead) return;
    this.dead = true; if (this.raf) this.win.cancelAnimationFrame(this.raf);
    this.stage.removeEventListener('pointerdown', this.tap); this.win.removeEventListener('keydown', this.key); this.show.destroy(); this.view.destroy(); this.sound.stop(); this.el.remove();
    if (this.over) this.over();
  }
}

