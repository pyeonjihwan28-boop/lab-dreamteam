// view/show.js - the stories round the play of a match: the way onto the pitch before the first whistle, a goal with its
// celebration and its replay, the last seconds, the end with its best man. MATCH_CONTRACT.md "Show" is the agreement. What is told
// here moves nothing in the match: it says where the picture stands (cam), shows kept frames again (tape.js) and puts words over the
// stage. Everything is told in the time of the match (f.tick), so a pause stops it and both screens of a line are at the same point.
//
// The words are HTML in one layer of the stage (.sh, highlight.css); while a story has words of its own the stage carries
// data-story and the banner and the pop word of the match stand back. Player-facing words: Korean, short, noun endings.

import { FORMATIONS } from '../data.js';
import { STADIUMS } from '../league-data.js';
import { FIELD, N, SHOTS, STOPS, TICK_HZ, bestPlayer, shirtNo } from '../live-sim.js';
import * as Stats from '../live-stats.js';
import { BACK_S, Director, GO, GREAT, Glide, HELD, PICTURE, WAYS, WIPE_S, hasCrowd, isCalm, isNear, wayFor, worthOf } from './direct.js';
import { meaning } from './cele-list.js';
import { FOOT, GATE, TIMES, cameraAt, glide, menAt, planLineup, underRow } from './lineup.js';
import { Tape } from './tape.js';
import { SIGN, SIGN_OUT_S, Title, WORD, leadOf, placeAt, titleOf } from './title.js';

/**
 * The parts of a goal's story (s): the ball in the net and a breath, the scorer on his way with the picture near him and his mates (his back and
 * his number), from `face` on he turns round to us and the picture goes near a second time, to his head and shoulders, whoever scored (the user's
 * "득점시 2차 카메라 확대도 다시 넣어", 2026-12-24, and "2차 확대 될때 자연스럽게 뒤 돌아보게"), a cut, the replay until the end of the stop.
 */
// (joy was 3.75 until 2026-12-26: the owner's "선수 얼굴 클로즈업이 좀 오랫동안 되는 감이 잇어" - his face is held half a second less before the replay)
export const GOAL_S = Object.freeze({ hit: 0.45, face: 1.62, pic: 2.32, joy: 3.25, cut: WIPE_S });
/** The picture of the close-up is at least so wide and so high (m), and its middle so far under the middle of his head. */
const FACE = Object.freeze({ w: 8, h: 7.2, under: 1.1 });
/** The parts of the end (s): winners and losers, then the best man. */
/** ... with one of the beaten seen from near, from `lost` on. */
export const END_S = Object.freeze({ all: 2.3, best: 3.2, lost: 1.25 });
/** 연장전: so long (s) the main man before the picture is wide again. 승부차기: so long after a kick is in or held whom it belongs to is seen, and till when at most. */
export const TOLD_S = Object.freeze({ extra: 1.3, pens: 0.5, kick: 0.85 });
/** The last seconds of a close match are counted from here on. */
const COUNT_FROM = 10;
const CHIP_S = 1.4;
/** So long (s) before the whistle the stick and the buttons are there again. */
export const HANDS_S = 0.45;
/** ... and so long after the change of picture the blade still lies over where they stand. */
export const UNDER_S = 0.17;
/** Before the first whistle with motion reduced: so long (s) the teams are named. */
export const CALM_S = 3.4;
/** ... and without: the blade of the cut stands over the stage until the faces of all fourteen are here, so long (s) at the most. */
export const COVER_S = 0.9;
/** The best man is seen from so much nearer than the others at the end. */
const CLOSER = 0.74;

const lim = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), mix = (a, b, u) => a + (b - a) * u, smooth = (u) => { const t = lim(u, 0, 1); return t * t * (3 - 2 * t); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** The name of the ground with this key (league-data.js), or ''. */
export const placeName = (key) => PLACE[key] || (STADIUMS.find((x) => x.art === key) || { name: '' }).name;
/** The grounds of the special matches: there the table names the match, not the place. */
const PLACE = Object.freeze({ court: '옥상 풋살 코트', night: '야간 조명 구장', derby: '개교기념 더비 구장', hall: '명예의 전당' });
/** How strong a team is: the mean of its seven. */
export const powerOf = (team) => Math.round(team.players.reduce((s, p) => s + p.ovr, 0) / team.players.length);
/** The man a team is announced with: its strongest, a forward before a defender. */
export const starOf = (team) => { const w = { FW: 3, MF: 2, DF: 1, GK: 0 }; let best = 0; team.players.forEach((p, i) => { const b = team.players[best]; if (p.ovr > b.ovr || (p.ovr === b.ovr && w[p.pos] > w[b.pos])) best = i; }); return best; };

/**
 * What the last of `goals` ([{ side }] in their order) meant for the match: '선제골' '동점골' '역전골' '결승골' '추가골' '만회골' or '' (a
 * lead taken again). over = the match ends with it.
 */
export function goalWord(goals, over = false) {
  const s = [0, 0]; let behind = false;
  goals.forEach((g, i) => { if (i === goals.length - 1) return; s[g.side] += 1; });
  const last = goals[goals.length - 1];
  if (!last) return '';
  const run = [0, 0]; for (const g of goals.slice(0, -1)) { run[g.side] += 1; if (run[last.side] < run[1 - last.side]) behind = true; }
  const mine = s[last.side] + 1, theirs = s[1 - last.side];
  if (over && mine === theirs + 1) return '결승골';
  if (mine + theirs === 1) return '선제골';
  if (mine === theirs) return '동점골';
  if (mine === theirs + 1) return behind ? '역전골' : '';
  return mine > theirs ? '추가골' : '만회골';
}
/** How many the scorer of the last goal has now: 3 = '해트트릭', 2 = '멀티골', else ''. */
export function manWord(goals) {
  const last = goals[goals.length - 1], n = last && last.slot >= 0 ? goals.filter((g) => g.side === last.side && g.slot === last.slot).length : 0;
  return n === 3 ? '해트트릭' : n === 2 ? '멀티골' : n > 3 ? `${n}골` : '';
}


// The score takes precedence over a personal milestone. Both screens use the same goal history.
/** What his hands do, for each meaning of a goal (goalGesture): more than one way, so that the same photo is not the same picture every time (the owner's "상황별 손동작 넓히기", 2026-12-25). */
export const HAND_WAYS = Object.freeze({ roar: ['roar', 'arms', 'sky'], pump: ['pump', 'ear', 'clap'], one: ['one', 'pump', 'arms'], two: ['two', 'sky'], three: ['three'], wave: ['wave', 'clap', 'arms'], hurry: ['hurry'] });
/** ... and which of them it is for this goal: the first way the first time the match has this meaning, the next one the next time (a hurry and a hat-trick have one way). */
export function goalHands(goals, over = false) {
  const base = goalGesture(goals, over), ways = HAND_WAYS[base] || [base]; if (ways.length < 2) return ways[0];
  let before = 0; for (let n = 1; n < goals.length; n++) if (goalGesture(goals.slice(0, n), over) === base) before++;
  return ways[before % ways.length];
}
/** While he celebrates the picture is this near: so many metres round him alone, or round him and his mates; up = how far above his feet its middle is; push = nearer by this part a second; s = how heavy the camera is. */
// (2026-12-26, the owner's "세레머니할떄 몸 클로즈업해서 하게": nearer still - his body fills most of the picture - and the camera is there sooner. Before: solo 14.5 x 11.5, team 19 x 13.5, s 0.34)
export const CELE_CAM = Object.freeze({ solo: Object.freeze({ w: 10.4, h: 8.7, up: 3.1 }), team: Object.freeze({ w: 13.6, h: 10.2, up: 3 }), whole: Object.freeze({ w: 15, h: 12, up: 3 }), push: 0.03, s: 0.2 });
/** The way from there to his face takes so long (s) before he has turned to us ... */
export const PUSH_IN_S = 0.62;
/** HYPERLAB before a goal: it begins `lead` s before he gets the ball, at most `most` s before his strike; from `strike` s before the strike on it runs at `slow` of life. */
export const POV_FROM = Object.freeze({ lead: 0.3, most: 2.4, strike: 0.4 });
/** How fast a goal is seen again, of life: until the shot (he gets the ball, the passes), and from the action of the shot until the ball is in the net. The owner, 2026-12-25: "공 받는 거는 원래의 0.75배, 슈팅 하는 액션과 골까지는 0.5배", "리플레이도 마찬가지로". */
// (2026-12-26, the owner: "리플레이는 다시 속도 1배로 하고 하이퍼랩은 0.5대신 0.75" - the replay from above runs as life does again, HYPERLAB at LAB_RATE)
export const AGAIN_RATE = Object.freeze({ way: 1, shot: 1 });
/** How fast HYPERLAB shows a goal, of life: his way with the ball, and the action of the shot until the ball is in the net. */
export const LAB_RATE = Object.freeze({ way: 0.75, shot: 0.75 });
/** A goal is seen again twice: from above for `top` s (the whole replay), then through the scorer's eyes for the rest of the stop. */
export const AGAIN_S = Object.freeze({ top: 4.2 });
/**
 * Before HYPERLAB the picture goes to the man whose eyes come next (the owner, 2026-12-27: "세레머니랑 리플레이, 하이퍼랩이 들어갈때를 좀만 더 개선해줘"). The order and the lengths are as they were.
 * It sets off `at` s before the blade does, when the ball lies in the net, and has him `s` s later: w, h = so many metres round him, down = the middle of it so far below his head (he is seen from head to foot),
 * left = he stands so far left of the middle (part of the width): the blade comes from the right, and he is the last it covers.
 */
export const SEAM = Object.freeze({ at: 0.4, s: 0.6, w: 18, h: 12.5, down: 2.2, left: 0.2 });
/** A speed that changes at k s glides there over RAMP_S: how much of the time r counts for the new speed (0 before, r - k long after). */
export const RAMP_S = 0.24;
export const ramp = (r, k, w = RAMP_S) => { const u = Math.max(0, Math.min(1, (r - k) / w + 0.5)); return w * (u * u * u - (u * u * u * u) / 2) + Math.max(0, r - k - w / 2); };
/** The photos from near in the stories of a save, a miss, a goal against and the end (a whole picture of a man with a ground of its own): off. The owner, 2026-12-25: "그냥 그 고퀄리티 표정 안나오게 하고".
 * These moments are told the other ways they have (the piece again slowly, the stand, the picture on the pitch). The face of a scorer on his drawn head is another thing and stays. */
export const STORY_FACES = false;
/** So long his photo face takes to lie on his head (s): at the very beginning of the way to him, where his head is still small. */
export const FACE_IN_S = 0.22;
/** So long before his photo the pitch round him begins to get darker (match-view.js dusk). */
export const DUSK_S = 0.45;
/** HYPERLAB after a goal: the ball is in the net `hit` s after the goal, the piece ends `till` s after it and runs at `rate` of life from the net on; `turn` s after the goal he turns his head away and runs off to celebrate, and that is seen too
 * (the owner, 2026-12-25: "하이퍼랩에서 세레머니하러가는 것까지"). */
// (most: when his way with the ball was short there is time left at the end: then he is seen running off for so long instead, at most - the picture had stood still for up to a second there, 2026-12-27)
export const POV_NET = Object.freeze({ hit: 0.1, till: 2.3, most: 3.1, rate: 1, turn: 0.8 });
/** After a goal the tape runs on for `on` s, for HYPERLAB. So much longer it has to be: a goal without HYPERLAB is seen from above a second time and needs the last `before` s before it (the tape was 8 s long, its beginning was gone, and that replay stood still at its end). */
export const TAPE_S = Object.freeze({ on: POV_NET.most + 0.1, before: 5.4 });
/** A slow piece of a save or a miss reaches that moment so long (s) before the blade of the cut sets off: the gloves on the ball are seen, not the blade. For that it runs a little faster, at LAB_RATE.shot at the most; its length is the same. */
export const SAVE_S = 0.1;
/** ... and goes like this, 0 .. 1: softly away, then evenly, softly there (a plain smoothstep is over in its middle third: that was a jerk). */
export const pushIn = (v) => { const u = Math.max(0, Math.min(1, v)); return u * u * u * (u * (u * 6 - 15) + 10); };
export function goalGesture(goals, over = false) {
  const event = meaning(goals, { et: over });
  if (!event || event.kind === '자책골') return null;
  if (event.hurry) return 'hurry';
  if (event.kind === '역전골' || event.kind === '결승골') return 'roar';
  if (event.kind === '동점골') return 'pump';
  if (event.nth === 3) return 'three';
  if (event.nth === 2) return 'two';
  if (event.kind === '선제골') return 'one';
  return event.lead > 1 ? 'wave' : 'pump';
}

const LAYER = `<div class="sh-in"></div><div class="sh-strap" hidden></div>${SIGN}<p class="sh-chip" hidden></p><p class="sh-count num" hidden></p><p class="sh-skip" hidden>건너뛰기 <b>Enter</b></p><i class="sh-wipe"></i>${WORD}`;
const LAYER_TOUCH = LAYER.replace('건너뛰기 <b>Enter</b>', '건너뛰기');

/**
 * o = { box (the stage's element), view (createMatchView), sound (createMatchSound), me (0 | 1; -1 a scene of a simulated match, told
 * for the home side), reduced(), again(goals) -> whether this goal is shown again (else its celebration stays) }. What it can do:
 *   setTeams(teams, names)   who plays (live-sim liveTeam), and what the two sides are called
 *   frame(f, now)            the match stands at the frame f, `now` (ms) is this picture: the frame to draw - f itself, or one
 *                            of a story (it sees every frame that is drawn, so it can keep the last seconds for a replay)
 *   telling                  the director (direct.js) has the picture. In a match played by hand he may have it while the match waits: `hold(ms)` makes it wait
 *                            (0: go on), `free()` = the hand is at rest now, `left(f)` = the seconds still to play, `stands()` = 일시정지. Without `hold` he tells
 *                            something only in the stops that are there anyway: so in a match of two people
 *   coming                   ... or will have it in a moment: the blade of the cut is on its way
 *   stir()                   any key, touch or button: what the director shows is over at once
 *   react(f), after(f), half(f)   for the scenes of a match that plays by itself (reel.js, `self`): the chance that has just ended, a goal, the two halves
 *                            `ask()` presses 건너뛰기 for him: with motion reduced nobody waits before a still picture until the whistle (in a match of two both must want it, as ever)
 *                            `begins` = the step a match begins with (live-sim.js START_TICK): a screen that opens late has the teams where they are on every other one; left out, the first picture is the beginning
 *   skippable                a story is on that any key or touch may cut short. The match waits for it only as long as
 *                            live-sim.js STOPS says, and in a match of two people both must ask (readInput x)
 *   end(r, done)             the match is over (r = { score, win, pk, stats } as onEnd has them): winners and losers, then the best
 *                            man. It draws by itself; done() is called when it is over, at once where nothing can be shown.
 *                            A key or a touch cuts it short
 *   destroy()                takes away what it put on the stage
 * whole: after a goal the picture stays with the scorer from head to foot, whoever's goal it is, and does not go on to his face (a short scene, reel.js)
 */
export function createShow(o) { return new Show(o); }

class Show {
  constructor({ box, view, sound, me = 0, reduced = () => false, again = () => true, self = false, hold = null, free = () => true, left = () => Infinity, stands = () => false, ask = () => {}, begins = null, faces = STORY_FACES, whole = false } = {}) {
    this.faces = !!faces; this.whole = whole;
    Object.assign(this, { self, hold, free, left, stands, ask, begins });
    this.box = box; this.view = view; this.sound = sound; this.me = me; this.reduced = reduced; this.again = again; this.mine = Math.max(0, me);
    // (jsdom, or a canvas nobody gives us: no picture, no story)
    this.on = !!(box && view && view.ctx);
    this.teams = null; this.names = ['', '']; this.phase = ''; this.tick = NaN; this.seen = 0; this.tape = new Tape(TAPE_S.before + TAPE_S.on); this.kick = 0;
    this.intro = null; this.goal = null; this.last = null; this.late = null; this.chipOff = 0; this.cutAt = null; this.time = 0; this.tried = 0;
    this.chance = null; this.shot = null; this.rests = 0; this.held = null; this.due = null; this.shown = false; this.heldN = 0; this.heldAt = -Infinity; this.pk = null; this.own = false; this.ways = {};
    this.slowCount = { save: 0, miss: 0 }; this.labN = 0;
    this.spin = Math.floor(Math.random() * 4);   // (a match has a story or two: they shall not begin with the same one in every match)
    if (!this.on) return;
    this.dir = new Director({ view, tape: this.tape, reduced, strap: (say, s) => this.strap(say, s), again: (e) => { view.cue(e); if (sound) sound.event(e); } });
    const doc = box.ownerDocument, el = this.el = doc.createElement('div');
    el.className = 'sh'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = doc.defaultView.matchMedia && doc.defaultView.matchMedia('(pointer: coarse)').matches ? LAYER_TOUCH : LAYER;
    box.append(el);
    this.win = doc.defaultView || globalThis;
    this.$ = (s) => el.querySelector(s); this.title = new Title(el);
    for (const s of [0, 1]) el.style.setProperty(`--sh-${s}`, view.kits[s].shirt);
  }

  /** A cut that stands over the whole stage at `at` (ms, the clock of frame): asked for a little before it. */
  cut(at) { if (this.cutAt === null) this.cutAt = at; }
  /** ... that carries a large word (title.js TITLES): asked for leadOf(form) before it. small = a second line. The sign for the time after it: this.title.sign(kind, small). */
  titled(at, kind, o) { this.cutAt = at; this.title.arm(kind, at, o); }
  setTeams(teams, names) {
    this.teams = teams; this.names = (names || []).map((n, i) => n || teams[i].name);
  }
  get skippable() { return !!(this.intro || this.goal); }

  get telling() { return !!this.dir && this.dir.on; }
  get coming() { return !!this.due; }

  /**
   * A story of the director, behind a cut as the replay has it: the blade comes in, and when it stands over the whole stage the picture changes. A cut that stands there already is this one.
   * With motion reduced there is no blade, the picture simply changes; only the word of a replay fades in and out over the change. A slow piece comes with its word, in no more time.
   */
  story(shots, f, now, o = {}) {
    // (to one man the camera goes from where it is, as after a goal, and there is no cut: the time of the blade is his)
    if (this.opens(shots[0], f)) return this.dir.tell([{ ...shots[0], s: shots[0].s + WIPE_S }, ...shots.slice(1)], f, { ...o, open: true });
    const T = titleOf(shots[0]);
    if ((this.reduced() && !T) || (this.cutAt !== null && now >= this.cutAt - 20 && now - this.cutAt < 90)) return this.dir.tell(shots, f, o);
    if (this.cutAt === null || this.cutAt < now) this.cutAt = now + WIPE_S * 1000;
    if (T) this.title.arm(T.kind, this.cutAt, { small: T.small });
    this.due = { at: this.cutAt, shots, o }; return true;
  }
  /** Can the camera go to the man of this shot out of the picture that is on the stage now? Not out of a replay, nor across the whole pitch, nor while a cut is on. */
  opens(s, f) { if (!isNear(s.kind) || this.reduced() || this.cutAt !== null || f.phase === 'goal' || !this.there(s)) return false; const e = this.view.eye(), p = f.players[s.who]; return Math.hypot(p.x - e.x, p.y - e.y) < GO.reach; }
  /** The story that is on its way does not come: the stage is free at once. */
  cancel() { const d = this.due; if (!d) return; this.due = null; this.cutAt = null; if (d.o.done) d.o.done(); }
  /** The picture of the director for this moment, or null; the blade stands over the stage in the very picture in which it changes, there and back. */
  direct(f, now, dt) {
    // (a picture that has gone meanwhile, whatever the reason, is no shot: never the little man of the match drawn large)
    if (this.due && now >= this.due.at) { const d = this.due, l = d.shots.filter((s) => this.there(s)); if (!l.length) this.cancel(); else { this.due = null; this.title.move(this.cutAt, now); this.cutAt = now; this.dir.tell(l, f, d.o); } }
    if (this.dir.shows && !this.there(this.dir.ahead[0])) this.dir.drop();
    const calm = this.reduced(), D = this.dir;
    // (from one kind of picture into another inside a story: a cut too)
    if (!calm && D.shows && this.cutAt === null && !this.stands() && D.ahead.length > 1 && isNear(D.ahead[0].kind) !== isNear(D.ahead[1].kind) && D.ahead[0].s - D.t <= WIPE_S) this.cutAt = now + (D.ahead[0].s - D.t) * 1000;
    if (!calm && !D.soft && this.dir.shows && this.dir.remains <= WIPE_S && this.cutAt === null && !this.stands()) this.cutAt = now + this.dir.remains * 1000;
    if (D.shows && !D.soft && !calm && D.ahead[0].s - D.t <= SIGN_OUT_S && !this.stands()) this.title.sign('');
    const out = this.dir.on ? this.dir.frame(f, dt) : null, shows = this.dir.shows; if (this.shown && !shows && !calm && !D.soft) this.cutAt = now; this.shown = shows; return out;
  }
  /** Can this shot be shown now? */
  there(s) { return !isNear(s.kind) || this.isSharp(s.who, s.mood); }
  /** The pictures of a story that is told or on its way are needed: they are not let go, however long it is stopped. (Asking for them keeps them, closeup.js.) */
  keep() { for (const s of this.due ? this.due.shots : this.dir.ahead) if (isNear(s.kind)) this.isSharp(s.who, s.mood); }

  frame(f, now) {
    if (!this.on || !this.teams) return f;
    const still = this.stands(), dt = still ? 0 : lim((now - this.time) / 1000, 0, 0.1);
    // (일시정지 stops the blade too, wherever it is)
    if (still) { if (this.cutAt !== null) { const at = this.cutAt + now - this.time; this.title.move(this.cutAt, at); this.cutAt = at; } if (this.due) this.due.at += now - this.time; }
    this.time = now; this.keep();
    if (f.phase !== this.phase) this.turn(f, now);
    if (f.phase === 'play') this.tape.keep(f);
    else if (f.phase === 'goal' && this.goal && f.tick - this.goal.tick < TAPE_S.on * TICK_HZ) {
      // (after a goal the men of the match stand, and the picture has them celebrate: the tape keeps where the picture had them, so that HYPERLAB sees him run off)
      const led = this.view.actors && this.view.actors.party ? this.view.actors.party.p : null;
      this.tape.keep(led && led.some(Boolean) ? { ...f, players: f.players.map((p, i) => { const q = led[i]; if (!q) return p; const vx = q.vx || 0, vy = q.vy || 0; return { ...p, x: q.x, y: q.y, vx, vy, dir: q.dir === undefined ? p.dir : q.dir, act: Math.hypot(vx, vy) > 0.6 ? null : p.act }; }) } : f);
    }
    let out = f;
    if (this.intro) out = this.enter(f, now);
    else if (this.goal) out = this.scored(f, now, dt);
    else if (f.phase === 'play') out = this.playing(f, now);
    else if (f.phase === 'pens') this.kicks(f, now);
    // (a match that goes on again under a story it was to wait for: the story is over, whatever the reason)
    if (this.held && Math.abs(f.tick - this.held.tick) > 1.5) { this.cancel(); this.dir.stop(); }
    out = this.direct(out, now, dt) || out;
    if (this.tried > 3 || !this.rehearse()) this.sweep(now);
    this.hands(f);
    this.phase = f.phase; this.tick = f.tick;
    return out;
  }

  /** The match goes from one part into the next. */
  turn(f, now) {
    const was = this.phase; this.stood = f.tick;
    this.cancel(); this.dir.stop(); if (this.shown && !this.reduced()) this.cutAt = now; this.shown = false; this.chance = this.shot = this.pk = null; this.rests = 0;
    if (was === 'goal' && this.goal) {
      // a cut hides the way back to the places; asked for early, it comes at once
      if (this.cutAt === null || Math.abs(this.cutAt - now) > 400 || this.title.at !== null) this.cutAt = now;
      this.goal = null; this.tape.clear(); this.quiet();
    }
    if (was === 'ready') this.entered();
    if (f.phase === 'ready' && !f.clock && !f.goals.length && !this.intro) { if (this.begins !== null) this.stood = this.begins; this.intro = { tick: this.stood, plan: null, shown: false, open: false, size: null }; this.box.dataset.story = 'intro'; }
    else if (f.phase === 'ready' && f.et && was !== 'goal') { this.words({ big: '연장전', small: '먼저 넣으면 승리' }, 'extra'); this.cutAt = now; this.extra(f, now); }
    if (f.phase === 'goal') this.begin(f);
    if (f.phase === 'pens') { this.quiet(); this.cutAt = now; }
    if (f.phase !== 'play') this.off('.sh-count');
  }

  /**
   * The stick and the buttons of a touch screen stand back while a story is told (the owner's goal on a phone, 2026-12-26: the stick lay over the scorer's name; live.css data-hands): before the ball is live they are there
   * again, HANDS_S before the whistle at the latest. A close-up in the middle of play ('cut') hides them too, but a finger on them ends it, as ever.
   */
  hands(f) {
    const k = this.box.dataset.story, stop = f.phase === 'ready' ? (f.et ? STOPS.extra : STOPS.start) : Infinity, late = f.phase === 'ready' && (f.tick - this.stood) / TICK_HZ > stop - HANDS_S, was = this.box.dataset.hands === 'away';
    // (after the story they come out from under the blade, not on it)
    const under = was && f.phase === 'ready' && this.cutAt !== null && this.time >= this.cutAt - 1 && this.time - this.cutAt < UNDER_S * 1000, away = ((!!k && k !== 'cut') || under) && !late;
    if (away !== was) { if (away) this.box.dataset.hands = 'away'; else delete this.box.dataset.hands; }
  }

  /** No word of a story stays. */
  quiet() { this.title.gone(); for (const s of ['.sh-strap', '.sh-chip', '.sh-count', '.sh-skip']) this.off(s); this.$('.sh-in').innerHTML = ''; delete this.box.dataset.story; delete this.box.dataset.row; this.chipOff = 0; }
  off(s) { const e = this.$(s); if (!e.hidden) e.hidden = true; }

  /* ---------------------------------------------------------------- before the first whistle */

  /**
   * The two teams walk out, stand in a row and are seen one by one (lineup.js), a cut, and the men stand at their places for the kick-off. The match knows nothing of it: only the frame that is drawn has them there.
   * Cut short (f.soon: the whistle is near all at once), the cut comes at once.
   */
  enter(f, now) {
    const g = this.intro, t = (f.tick - g.tick) / TICK_HZ, kick = STOPS.start - TIMES.kick, calm = this.reduced(), names = calm ? [0.05, CALM_S - 0.4] : [TIMES.names, TIMES.end], el = this.$('.sh-in');
    if (f.soon || t >= kick) {
      if (!calm && (f.soon || this.cutAt === null || Math.abs(this.cutAt - now) > 60)) this.cutAt = now;
      this.entered(); return f;
    }
    if (!g.plan) {
      g.plan = planLineup(this.teams, this.teams.map(starOf)); this.$('.sh-skip').hidden = false;
      if (!calm) { const ev = { name: 'lineup', actor: -1, other: -1, x: GATE.x, y: 0, z: 0, power: 0, extra: 0 }; this.view.cue(ev); if (this.sound) this.sound.event(ev); if (this.view.fronts) this.view.fronts(g.plan.files[0].flatMap((slot, k) => [slot, N + g.plan.files[1][k]])); }
    }
    if (!g.shown && t >= names[0] && t < names[1]) { g.shown = true; g.size = this.view.size(); this.line(calm ? 0 : underRow(g.size)); }
    // (the phone was turned while the lists stand there: they go where the row is now)
    if (g.shown && !calm) { const s = this.view.size(); if (s.w !== g.size.w || s.h !== g.size.h) { g.size = s; el.style.setProperty('--sh-under', `${(underRow(s) * 100).toFixed(1)}%`); } }
    if (g.shown && t > names[1]) { el.classList.add('is-out'); this.box.dataset.row = '1'; }
    // (motion reduced: the men stand at their places from the beginning, the teams are named, and then it is quiet until the whistle)
    if (calm) { if (t < CALM_S) return { ...f, story: 1, cam: this.view.home(f) }; if (this.box.dataset.story) { delete this.box.dataset.story; this.ask(); } return f; }
    // (the picture opens as every cut does, the men on their way already and every face there)
    if (!g.open) { this.cutAt = now; g.open = !(t < COVER_S && this.view.waits && this.view.waits()); }
    if (kick - t <= WIPE_S) this.cut(now + (kick - t) * 1000);
    const men = menAt(g.plan, t);
    return { ...f, story: 1, gate: 1, cam: cameraAt(t, this.view.size(), this.view.W <= 480 ? FOOT.small : FOOT.wide), names: glide((t - TIMES.each) / 0.4), stars: g.plan.lead, players: men, looks: men.map((m, i) => ({ i, a: m.look, up: m.up, mood: m.mood })) };
  }

  /** The way in is over: no word of it stays, the faces from near are let go. */
  entered() { if (this.intro && this.intro.plan && this.view.fronts) this.view.fronts([]); this.intro = null; this.quiet(); }

  /** Both teams beside each other (under = where the grass under the row begins, 0 .. 1: they stand there and cover nobody): badge, name, strength and formation, the seven with their main man. */
  line(under = 0) {
    const side = (s) => {
      const t = this.teams[s], star = starOf(t), form = FORMATIONS[t.formation];
      const men = t.players.map((p, i) => `<li${i === star ? ' class="is-star"' : ''}><i>${p.pos}</i><b>${esc(p.name)}</b><em class="num">${p.ovr}</em></li>`).join('');
      return `<section class="sh-side is-${s ? 'away' : 'home'}"><h3><i class="sh-kit" style="background:${this.view.kits[s].shirt}"></i><b>${esc(this.names[s])}</b></h3><p>전력 <b class="num">${powerOf(t)}</b> · <span class="num">${form ? form.name : ''}</span></p><ol>${men}</ol></section>`;
    };
    const place = placeName(this.view.venue), el = this.$('.sh-in');
    el.classList.remove('is-out'); el.classList.toggle('is-under', under > 0); el.style.setProperty('--sh-under', `${(under * 100).toFixed(1)}%`);
    el.innerHTML = `${place ? `<p class="sh-place">${esc(place)}</p>` : ''}${side(0)}${side(1)}`;
  }

  /* ---------------------------------------------------------------- while it is played */

  /** The last seconds of a close match, and a word on a save or a near miss. */
  playing(f, now) {
    for (const e of f.events) {
      if (e.n <= this.seen || e.tick > f.tick) continue;
      this.seen = e.n;
      if (e.name === 'late') { this.late = { clock: f.clock, left: e.extra }; }
      const saved = (e.name === 'parry' || e.name === 'catch') && e.extra === 1, near = e.name === 'post' || e.name === 'bar', wide = e.name === 'miss' && e.extra < 45;
      if (e.actor >= 0 && (saved || near || wide)) this.chip(saved ? '선방' : near ? '골대' : '빗나감', e.actor, f.tick);
      if (SHOTS.includes(e.name)) this.shot = { by: e.actor, tick: e.tick, power: e.power, d: Math.hypot((e.actor < N ? FIELD.w : 0) - e.x, FIELD.h / 2 - e.y) };
      if (saved || near || e.name === 'miss') this.noted(e, f);
    }
    this.wait(f, now);
    if (this.chipOff && f.tick > this.chipOff) { this.chipOff = 0; this.off('.sh-chip'); }
    const L = this.late, left = L ? L.left - (f.clock - L.clock) : Infinity, close = Math.abs(f.score[0] - f.score[1]) < 2, count = this.$('.sh-count');
    // (연장전 may begin with him)
    if (L && left < 6 && f.score[0] === f.score[1] && !f.et) { const q = this.first(f); this.soon(q.who, q.mood); }
    if (!L || !close || left > L.left || left < 0.05) { if (!count.hidden) count.hidden = true; return f; }
    const n = Math.ceil(left);
    if (n <= COUNT_FROM && count.textContent !== String(n)) { count.hidden = false; count.textContent = n; count.classList.toggle('is-odd', n % 2 === 1); }
    return { ...f, tense: smooth((L.left - left) / 4) };
  }
  chip(word, i, tick) {
    const el = this.$('.sh-chip');
    el.innerHTML = `<i class="sh-kit" style="background:${this.view.kits[Math.floor(i / N)].shirt}"></i>${word} · ${esc(this.nameOf(i))}`; el.hidden = false; this.chipOff = tick + CHIP_S * TICK_HZ;
  }
  numberOf(i) { return (this.view.nos && this.view.nos[i]) || shirtNo(this.teams[Math.floor(i / N)], i % N); }
  nameOf(i) { return this.teams[Math.floor(i / N)].players[i % N].name; }

  /* ---------------------------------------------------------------- the director's part (direct.js) */

  /** The strap of a shot: who is seen and what he has done. It takes away only what it has put there. */
  strap(say, s) {
    if (say) { this.words(say, 'cut'); this.own = true; } else if (this.own) { this.off('.sh-strap'); this.own = false; }
    const T = titleOf(s); if (T) { this.off('.sh-chip'); this.title.sign(T.kind, T.small); } else if (!this.goal) this.title.gone();
    if (s) { if (!this.box.dataset.story) this.box.dataset.story = 'cut'; if (say) this.off('.sh-chip'); } else if (this.box.dataset.story === 'cut') delete this.box.dataset.story;
  }
  stir() { if (this.last || (this.held && !this.due && this.time - this.heldFrom < HELD.keep * 1000)) return; if (this.due) this.cancel(); else if (this.telling) this.dir.drop(); }

  /** A chance has ended without a goal: how it will be told, if it comes to that, is decided now, and the faces for it are fetched while it is played on. */
  noted(e, f) {
    const saved = e.name === 'parry' || e.name === 'catch', shot = this.shot && e.tick - this.shot.tick < 4 * TICK_HZ ? this.shot : null, by = saved ? (e.other >= 0 ? e.other : shot ? shot.by : -1) : e.actor;
    if (by < 0 || by % N === N - 1) return;
    const act = saved && f.players[e.actor].act, worth = worthOf(e, shot, !!act && act.kind === 'dive'), waits = this.hold !== null;
    if (!waits && !this.self) return;
    if (waits && (worth < HELD.worth || !this.may(f))) return;
    const c = { e, worth, by, strike: shot && shot.by === by ? shot.tick : null, gk: (by < N ? 2 * N : N) - 1, from: shot ? Math.max(shot.tick - 0.12 * TICK_HZ, e.tick - 0.72 * TICK_HZ) : e.tick - 0.6 * TICK_HZ, tick: e.tick, moment: saved ? 'save' : 'miss' }, way = this.way(c.moment, waits ? 'held' : 'free', c, f) || this.plain(c, waits ? 'held' : 'free');
    if (!way) return;
    c.way = way; this.chance = c; this.fetch(way.way, c);
  }
  /** The next way of telling a moment: not the last one again. */
  way(moment, key, c, f) {
    const used = this.ways[`${moment} ${key}`] || (this.ways[`${moment} ${key}`] = []);
    // (nor one that begins with the kind of shot that was seen last, as long as there is another)
    const can = (w) => w.every(([kind, whom, , mood]) => (isNear(kind) ? this.can(this.whom(whom, c), mood) : kind === 'stand' ? hasCrowd(this.view.venue) : kind === 'two' ? this.dir.canTwo(f, c.by, c.gk) : kind !== 'slow' || c.from > this.tape.from));
    // (first of all one in which a man is seen from near)
    const face = (w) => can(w) && w.some(([kind]) => isNear(kind));
    return wayFor(WAYS[moment][key], used, (w) => w[0][0] !== this.dir.kind && face(w), this.spin) || wayFor(WAYS[moment][key], used, face, this.spin) || wayFor(WAYS[moment][key], used, can, this.spin);
  }
  whom(whom, c) { return whom === 'gk' ? c.gk : whom === 'mate' ? c.mate : c.by; }
  fetch(way, c) { for (const [kind, whom, , mood] of way) if (isNear(kind)) this.soon(this.whom(whom, c), mood); }
  /** The picture of man i from near in this mood (his large head in the match, heads.js): he has one; its file is fetched, long before; it is made ready; it is here. Who has none is never shown from near: no blurred face. */
  // (goal = for the face of a scorer, which is laid on his drawn head; every other photo from near is off: STORY_FACES)
  can(i, mood, goal = false) { return (goal || this.faces) && !!this.view.canNear && this.view.canNear(i, mood); }
  bring(i, mood) { if (this.can(i, mood)) this.view.bring(i, mood); }
  soon(i, mood, goal = false) { if (this.can(i, mood, goal)) this.view.nearing(i, mood); }
  isSharp(i, mood) { return !!this.view.near && this.view.near(i, mood); }
  /** Are the pictures of this way here? */
  sharp(way, c) { return way.every(([kind, whom, , mood]) => !isNear(kind) || this.isSharp(this.whom(whom, c), mood)); }
  /** The scene that is played now ends at the goal without a goal (reel.js knows it before): `by` has the chance, their keeper may save it. What may be told of it is made ready meanwhile. */
  expect(by, moment) { this.soon(by, 'regret'); if (moment === 'save') this.soon((by < N ? 2 * N : N) - 1, 'joy'); }
  /** A way without a close-up, for pictures that have not come in time (a slow line): the piece again, or null. */
  plain(c, key) { const list = WAYS[c.moment][key], n = list.findIndex((w) => w[0][0] === 'slow'), slow = n >= 0 && c.from > this.tape.from && list[n].filter(([kind, whom, , mood]) => kind === 'slow' || this.isSharp(this.whom(whom, c), mood)); return slow && slow.length ? { way: slow, n } : null; }
  /** The shots of a way, with their straps. */
  shots(way, c) {
    const right = c.by < N, x = right ? FIELD.w : 0, words = c.moment === 'save' ? ['선방', '막힌 슛'] : c.moment === 'miss' ? ['', c.e.name === 'miss' ? '빗나간 슛' : '골대 맞은 슛'] : ['실점', ''];
    return way.map(([kind, whom, s, mood]) => {
      if (kind === 'stand') return { kind, s, at: right ? FIELD.w - 34 : 34 };
      if (kind === 'slow') {
        const rate = (from, least) => Math.max(least, Math.min(LAB_RATE.shot, (c.tick - from) / ((s - WIPE_S - SAVE_S) * TICK_HZ)));
        const slow = { kind, s, from: c.from, rate: rate(c.from, 0.45), at: x };
        const keep = c.moment === 'save', who = keep ? c.gk : c.by;
        if (this.view.preparePov && !this.reduced() && c.strike != null && c.strike >= this.tape.from &&
            c.tick - c.strike <= 1.8 * TICK_HZ && ++this.slowCount[c.moment] && this.labTurn()) {
          const from = Math.max(this.tape.from, c.strike - 0.22 * TICK_HZ);
          const pov = { who, keep, strike: c.strike, side: right ? 1 : 0, from, to: c.tick };
          this.view.preparePov(pov);
          return { ...slow, from, rate: rate(from, (c.tick - from) / (s * TICK_HZ)), title: 'hyperlab', small: this.nameOf(who) + ' 시점', pov };
        }
        return slow;
      }
      if (kind === 'two') return { kind, s, mood, who: c.by, with: c.gk };
      const who = this.whom(whom, c); return { kind, s, mood, who, say: this.card(who, words[whom === 'gk' ? 0 : whom === 'by' ? 1 : 2] || '') };
    });
  }
  card(i, head) { return { kit: Math.floor(i / N), ink: this.view.shirtOf && this.view.shirtOf(i), no: this.numberOf(i), big: this.nameOf(i), head }; }

  /** May a match played by hand wait for a story now? Seldom, and never when it is nearly over. */
  may(f) { return this.heldN < HELD.times && f.clock - this.heldAt >= HELD.apart && f.clock >= HELD.early && this.left(f) > HELD.late && !this.late; }
  /** Played by hand: the story is told when a keeper has the ball in his hands, and the match waits for it. If the hand is busy it is not told. */
  wait(f, now) {
    if (this.held && this.dir.shows && !this.free()) this.dir.drop();
    const c = this.chance; if (!c || this.hold === null || this.held || this.telling) return;
    if (f.tick - c.tick > HELD.fresh * TICK_HZ) { this.chance = null; return; }
    this.rests = isCalm(f) ? this.rests || f.tick : 0;
    if (!this.rests || f.tick - this.rests < 0.2 * TICK_HZ || f.tick - c.tick < 0.7 * TICK_HZ || !this.free() || !this.may(f)) return;
    // (a face that is still on its way is waited for a moment; then the moment is told without it, or not at all)
    if (this.view.late && f.tick - this.rests < 0.8 * TICK_HZ && c.way.way.some(([kind, whom, , mood]) => isNear(kind) && this.view.late(this.whom(whom, c), mood))) return;
    if (!this.sharp(c.way.way, c)) { if (f.tick - this.rests < 0.8 * TICK_HZ) return; c.way = this.plain(c, 'held'); if (!c.way) { this.chance = null; return; } }
    const shots = this.shots(c.way.way, c), all = (this.reduced() && !titleOf(shots[0]) ? 0 : WIPE_S) + shots.reduce((s, q) => s + q.s, 0) + BACK_S;
    this.chance = null; if (all > HELD.most + 1e-6 || this.hold(HELD.most * 1000 + 100) === false) return;
    this.held = f; this.heldFrom = now; this.heldN += 1; this.heldAt = f.clock; this.ways[`${c.moment} held`].push(c.way.n);
    this.story(shots, f, now, { lead: BACK_S, done: () => { this.held = null; this.hold(0); } });
  }

  first(f) { const last = f.goals[f.goals.length - 1], late = last && last.slot >= 0 && last.minute >= 80; return late ? { who: last.side * N + last.slot, mood: 'hope' } : { who: this.mine * N + starOf(this.teams[this.mine]), mood: 'focus' }; }
  /** 연장전 begins: the main man of my side, or he who has just made it level. */
  extra(f, now) {
    const { who, mood } = this.first(f); if (!this.isSharp(who, mood)) return;
    this.story([{ kind: 'face', who, s: TOLD_S.extra, mood }], f, now);
  }

  /** 승부차기: after a kick whom it belongs to. The next man's kick begins with the wide picture, and the choice is never behind a face. */
  kicks(f, now) {
    for (const e of f.events) {
      if (e.n <= this.seen || e.tick > f.tick) continue;
      this.seen = e.n; if (e.name !== 'pkin' && e.name !== 'pkno') continue;
      const held = e.name === 'pkno', sad = held && (this.missed = (this.missed || 0) + 1) % 2 === 0; this.pk = { tick: e.tick, who: held && !sad ? e.other : e.actor, mood: sad ? 'regret' : 'joy' };
      this.soon(this.pk.who, this.pk.mood);
    }
    // (the files of the kick that is chosen now: it goes in, or it is held and the one or the other is seen)
    if (f.pk && f.pk.stage === 0 && this.pkN !== f.pk.n) { this.pkN = f.pk.n; const k = f.ctl[f.pk.side], g = f.ctl[1 - f.pk.side], sad = ((this.missed || 0) + 1) % 2 === 0; if (k >= 0 && g >= 0) { this.bring(k, 'joy'); if (sad) this.bring(k, 'regret'); else this.bring(g, 'joy'); } }
    if (f.pk && f.pk.stage === 0) { if (this.due) this.cancel(); if (this.telling) this.dir.stop(); }
    const k = this.pk; if (!k || f.tick - k.tick < (TOLD_S.pens - (this.reduced() ? 0 : WIPE_S)) * TICK_HZ) return;
    if (f.pk && f.pk.stage === 1 && !this.isSharp(k.who, k.mood) && f.tick - k.tick < (TOLD_S.pens + 0.4) * TICK_HZ) return;
    this.pk = null; if ((!f.pk || f.pk.stage === 1) && this.isSharp(k.who, k.mood)) this.story([{ kind: 'half', who: k.who, s: TOLD_S.kick, mood: k.mood }], f, now);
  }

  /** The chance that has just ended, told as television does it; a small one by one shot only. False: there is nothing to tell. */
  react(f, now = this.time) {
    const c = this.chance; this.chance = null; if (!c) return false;
    if (!this.sharp(c.way.way, c) && !(c.way = this.plain(c, 'free'))) return false;
    // (two who have run apart since, or one behind the other, are no picture)
    const way = c.way.way.filter(([kind]) => kind !== 'two' || this.dir.canTwo(f, c.by, c.gk));
    const w = this.shots(c.worth >= GREAT ? way : way.slice(0, 1), c); this.ways[`${c.moment} free`].push(c.way.n); return this.story(w, f, now);
  }
  /** After a goal and its replay: the other side of it. */
  after(f) {
    const { c, w } = this.other(f); if (!w || !this.sharp(w.way, c)) return false;
    this.ways['scored free'].push(w.n); return this.story(this.shots(w.way, c), f, this.time);
  }
  /** Which other side that will be: asked while the replay runs, so that the face is here in time. */
  other(f) {
    const last = f.goals[f.goals.length - 1]; if (!last || last.slot < 0) return {};
    const c = { by: last.side * N + last.slot, gk: (2 - last.side) * N - 1, mate: last.side * N + (last.slot + 1 + f.goals.length % (N - 2)) % (N - 1), moment: 'scored' }, w = this.way('scored', 'free', c, f);
    return { c, w };
  }
  /** Between the halves of a match one watches: the people, and the score. */
  half(f) { const l = [{ kind: hasCrowd(this.view.venue) ? 'stand' : 'none', s: 1.6, say: { big: '전반 종료', small: this.names.join(' · '), score: f.score.slice() } }].filter((s) => s.kind !== 'none'); return !!l.length && this.story(l, f, this.time); }

  /* ---------------------------------------------------------------- a goal */

  begin(f) {
    const ev = f.events.filter((e) => e.name === 'goal' || e.name === 'own').pop(), last = f.goals[f.goals.length - 1], side = last ? last.side : ev ? ev.extra : 0;
    const own = !!last && last.slot < 0, who = last ? (own ? (1 - side) * N - last.slot - 1 : side * N + last.slot) : -1, tick = ev ? Math.min(ev.tick, f.tick) : f.tick;
    const gesture = goalHands(f.goals, !!f.et), mood = gesture === 'hurry' ? 'focus' : 'joy';
    this.goal = { tick, side, own, who, gesture, mood, assist: ev && ev.name === 'goal' ? ev.other : -1, minute: last ? last.minute : 0, right: f.ball.x > FIELD.w / 2, eye: new Glide(this.view.eye()), said: false, film: null, again: this.again(f.goals), goals: f.goals };
    this.off('.sh-chip'); this.off('.sh-count'); this.box.dataset.story = 'goal';
    if (!own && who >= 0 && this.view.soon && !this.reduced()) { this.view.soon(who, this.faceZoom()); this.soon(who, mood, true); if (this.view.prepareHands) this.view.prepareHands(who, gesture); }
  }
  /** How near the picture goes for the face of the scorer. */
  /** From when on the picture goes near the scorer (s after the goal): when his celebration allows it (cele.js: near). */
  nearFrom() { const t = this.view.nearFrom ? this.view.nearFrom() : NaN; return t > 0 ? t : GOAL_S.face; }
  faceZoom() { const s = this.view.size(); return Math.max(FACE.w / s.w, FACE.h / s.h); }

  /** Impact, a breath, the scorer and his mates (or, when it went in on my side, my keeper), then the way it came about once more. */
  scored(f, now, dt) {
    const g = this.goal, t = (f.tick - g.tick) / TICK_HZ, against = this.me >= 0 && g.side !== this.mine, far = this.view.size().w, close = far > 80 ? 0.54 : 0.74;
    // Tape.keep has received the goal by now. Require its real shot, never an inferred touch.
    if (g.again && !g.own && g.who >= 0 && !this.reduced() && this.view.preparePov && !g.checked && t >= 0) {
      g.checked = true;
      const shot = this.tape.events.findLast(e => e.tick <= g.tick && SHOTS.includes(e.name));
      if (shot && shot.actor === g.who && g.tick - shot.tick < 1.8 * TICK_HZ && shot.tick - this.tape.from >= 0.9 * TICK_HZ && this.labTurn()) {
        // (the owner, 2026-12-25: "하이퍼랩은 공이 골대에 출렁이는것까지 보여줘", "세레머니하러 고개 돌릴떄 딱 끊어 느낌있게": the piece goes on while the net moves, and in its last moment he turns his head away)
        const to = g.tick + POV_NET.till * TICK_HZ;
        // (it begins when he gets the ball, a moment before: the owner's "하이퍼랩 공받는 거 부터", 2026-12-25. Not longer ago than POV_FROM.most, and at least as early as before)
        const got = this.tape.heldSince(g.who, shot.tick), first = Math.max(this.tape.from, Math.min(shot.tick - 0.48 * TICK_HZ, Math.max(got - POV_FROM.lead * TICK_HZ, shot.tick - POV_FROM.most * TICK_HZ)));
        g.pov = { who: g.who, side: g.right ? 1 : 0, strike: shot.tick, keep: false,
          from: first, to, turn: g.tick + POV_NET.turn * TICK_HZ };
        this.view.preparePov(g.pov);
      }
    }
    if (!g.said && t > (this.reduced() ? 0 : 0.35)) { g.said = true; this.tell(f, against); }
    if (t >= STOPS.goal - SIGN_OUT_S && !this.reduced()) this.title.sign('');   // (it leaves before the cut, not over the kick-off)
    if (t >= STOPS.goal - GOAL_S.cut && this.cutAt === null) this.cutAt = now + Math.max(0, STOPS.goal - t) * 1000;
    if (g.again && t >= GOAL_S.joy - leadOf('full') && !g.cut) { g.cut = true; this.titled(now + Math.max(0, GOAL_S.joy - t) * 1000, 'replay', { form: 'full' }); }
    if (g.again && t >= GOAL_S.joy) return this.replay(f, t - GOAL_S.joy, dt);
    if (this.reduced()) return f;
    // Keep the full-body routine in view until its last beat. The camera starts to
    // move before that beat, but the portrait waits for it. Leave the POV replay intact.
    // (the scorer turns to us `turned` s before the beat, as before; the camera sets off earlier and goes all the way in one calm push: the owner's "세레머니후 카메라 확대에서 얼굴 초근접 클로즈업으로 훨씬 자연스럽게", 2026-12-25)
    const beat = this.nearFrom(), turned = Math.max(GOAL_S.face, beat - 0.5), from = Math.max(GOAL_S.hit + 0.3, turned - PUSH_IN_S);
    const picAt = Math.max(GOAL_S.pic, beat + 0.06);
    if (!g.own && g.who >= 0) f = { ...f, reaction: g.gesture, turn: t - turned };
    const eye = g.eye, home = { x: g.right ? FIELD.w - 6 : 6, y: FIELD.h / 2, zoom: Math.min(eye.zoom, close * 1.5) };
    if (t < GOAL_S.hit) return { ...f, cam: eye.go({ x: mix(eye.x, home.x, 0.4), y: eye.y, zoom: home.zoom }, dt, 0.5) };
    if (!g.own && g.who >= 0 && t >= from && !this.whole) {
      const V = this.view, { mood, gesture } = g, has = V.pictured && V.pictured(g.who, mood);
      const end = g.again ? GOAL_S.joy : STOPS.goal, s = V.size();
      const { x, y, h = 1.45 } = V.goalFrame ? V.goalFrame(g.who) : V.headOf(g.who);
      // Save the scorer's position in the last wide frame, including which side of the
      // stage he occupies. Leave space for both arms if we started across the pitch.
      if (!g.start) {
        const dx = (x - eye.x) / (s.w * eye.zoom), dy = (y - eye.y) / (s.h * eye.zoom);
        const room = Math.max(0, 0.5 - 0.57 * s.h / s.w);
        g.start = { dx, dy, zoom: eye.zoom, left: lim(dx, -room, room), down: lim(dy, -0.044, 0.04) };
      }
      // Interpolate distance logarithmically and screen position independently. A late
      // sheet gets the same approach as a warm one before the two images meet.
      const start = g.start, u = pushIn((t - from) / (picAt - from + 0.05));
      if (has && g.ready === undefined && end - t > 0.88) g.ready = t;
      const detail = has && g.ready !== undefined ? smooth((t - g.ready) / 0.18) : 0;
      const tight = h / (0.445 * s.h);
      const z = mix(this.faceZoom(), tight, detail), zoom = start.zoom * (z / start.zoom) ** u;
      const cam = {
        x: x - mix(start.dx, start.left * detail, u) * s.w * zoom,
        y: y - mix(start.dy, start.down * detail, u) * s.h * zoom + FACE.under * u * (1 - detail), zoom,
      };
      // (his photo face lies on his head from the moment the picture sets off to him: when it is there nothing changes any more but his look and his hands.
      //  The owner, 2026-12-25: "얼굴만 ... 확대하는 순간부터 바꿔놔", "손 올리는 건 유지")
      if (has && !g.pic && end - t > 0.7) g.pic = { i: g.who, shot: -1000 - g.goals.length, mood, gesture, kind: 'face', from: t, s: Math.max(0.7, end - Math.max(t, picAt)) };
      const P = has && g.pic, near = P ? { ...P, t: Math.max(0, t - Math.max(P.from, picAt)), a: lim((t - P.from) / FACE_IN_S, 0, 1) } : null;
      return { ...f, face: 1, near, cam };
    }
    // (an own goal has nobody who runs: the picture stays with the goal, on whoever put it in it does not dwell)
    const i = against && (!this.whole || g.own) ? this.mine * N + N - 1 : g.own ? -1 : g.who, m = i >= 0 ? this.view.standsAt(i) : { x: home.x, y: home.y };
    const plan = this.view.actors?.party?.plan;
    if ((!against || this.whole) && plan) {
      const size = this.view.size(), team = plan.c.cast.length || plan.crowd;
      // (near him while he celebrates: the owner's "세레머니할떄도 카메라 클로즈업", 2026-12-25. Room for a leap and for the mates who come to him, and it goes on nearer all the time)
      const K = this.whole ? CELE_CAM.whole : team ? CELE_CAM.team : CELE_CAM.solo, zoom = Math.max(K.w / size.w, K.h / size.h) * (1 - CELE_CAM.push * Math.min(t, 3));
      return { ...f, cam: eye.go({ x: m.x, y: m.y - K.up, zoom: Math.min(close, zoom) }, dt, CELE_CAM.s) };
    }
    return { ...f, cam: eye.go({ x: m.x, y: m.y - 1.5, zoom: against && !this.whole ? close * 1.12 : close }, dt, against && !this.whole ? 0.6 : 0.42) };
  }

  /** HYPERLAB comes every second time there is a moment for it - a goal, a save, a miss alike - beginning with the first (the owner, 2026-12-26: "하이퍼랩은 나올 상황 발생하면 2번중에 1번만"). */
  labTurn() { return this.labN++ % 2 === 0; }

  /** Name, minute, assist, and what the goal meant. */
  tell(f, against) {
    const g = this.goal, goals = f.goals, word = [manWord(goals), goalWord(goals, !!f.et)].filter(Boolean)[0] || '', pass = g.assist >= 0 ? `도움 ${this.nameOf(g.assist)}` : '';
    this.words({
      kit: g.side, no: g.who >= 0 ? this.numberOf(g.who) : 0, big: g.who >= 0 ? this.nameOf(g.who) : '', head: g.own ? '자책골' : against ? '실점' : 'GOAL',
      small: [`${g.minute}'`, pass, word].filter(Boolean).join(' · '), score: f.score,
    }, against ? 'against' : 'goal');
    this.$('.sh-skip').hidden = this.me < 0;
  }

  /** A strap in the lower left: { kit (whose), head, big, small, no (shirt), score }. */
  words(w, kind) {
    const el = this.$('.sh-strap');
    el.dataset.kind = kind;
    el.innerHTML = `${w.kit === undefined ? '' : `<span class="sh-shirt num" style="background:${w.ink || this.view.kits[w.kit].shirt}">${w.no || ''}</span>`}<span class="sh-who">${w.head ? `<em>${esc(w.head)}</em>` : ''}<b>${esc(w.big)}</b>${w.small ? `<small>${esc(w.small)}</small>` : ''}</span>${w.score ? `<span class="sh-score num">${w.score[0]}<i>:</i>${w.score[1]}</span>` : ''}`;
    el.hidden = false; this.box.dataset.story = kind;
  }

  /**
   * The replay: the last passes a little faster than life, the shot slowly, with another picture each time - close beside the ball, wide
   * with the goal in it all the way, or at the goal mouth. It is always the side the match is seen from: from the stand opposite the ball went into the
   * other goal (the user's "리플레이 골대가 반대로 나오는 문제", 2026-12-23). r = seconds since it began.
   */
  replay(f, r, dt) {
    const g = this.goal, room = STOPS.goal - GOAL_S.joy, calm = this.reduced(), kind = calm ? 0 : (g.goals.length + (g.who < 0 ? 0 : g.who)) % 3, eyes = !!g.pov && !calm;
    // (2026-12-26, the owner's "리플레이 전처럼 다 나오게": first the whole replay from above - the passes, the shot slowly, the net - for AGAIN_S.top; only then, after a cut with its word,
    //  the same goal through his eyes. Before, HYPERLAB took the replay's place a moment after it had begun. Where nobody's eyes can be had, the second part is the replay again, another way)
    const second = Math.min(room - 2, AGAIN_S.top + leadOf('lab'));
    if (!g.film) {
      g.film = this.filmOf(g, AGAIN_S.top, kind, true);
      this.off('.sh-strap'); this.title.sign('replay'); this.box.dataset.story = 'replay';
      if (this.self) { const { c, w } = this.other(f); if (w) this.fetch(w.way, c); }
    }
    if (!g.cut2 && r >= second - leadOf('lab')) {
      g.cut2 = true; const at = this.time + (second - r) * 1000;
      if (eyes) this.titled(at, 'hyperlab', { form: 'lab', small: this.nameOf(g.who) + ' 시점' }); else if (!calm) this.cutAt = at;
    }
    if (r < second) return this.into(this.above(f, g, g.film, r, dt), g, eyes ? r - (second - leadOf('lab') - SEAM.at) : -1);
    const r2 = r - second, room2 = room - second;
    if (!eyes) { if (!g.film2) g.film2 = this.filmOf(g, room2, (kind + 1) % 3, false); return this.above(f, g, g.film2, r2, dt); }
    if (!g.film2) {
      // (through his eyes: the way with the ball at LAB_RATE.way, the action of the shot and the flight at LAB_RATE.shot, the net and his run to the joy as they were - or a little
      //  slower, when the way with the ball was short. What does not fit is taken from the way with the ball)
      const P = g.pov, R = { pov: P, label: this.nameOf(g.who) + ' 시점' }; R.net = g.tick + POV_NET.hit * TICK_HZ; const last = this.tape.last ? this.tape.last.tick : P.to; R.end = Math.min(P.to, last);
      const lead = Math.max(P.from, Math.min(R.net - 1, P.strike - POV_FROM.strike * TICK_HZ)), S = (R.net - lead) / TICK_HZ, after = Math.max(0, R.end - R.net) / TICK_HZ, tail = after / POV_NET.rate;
      R.rate = Math.max(LAB_RATE.shot, S / Math.max(0.5, room2 - tail));
      const C = Math.max(0, Math.min((lead - P.from) / TICK_HZ, (room2 - tail - S / R.rate) * LAB_RATE.way));
      R.slow = R.from = R.at = P.from = lead - C * TICK_HZ; R.run = LAB_RATE.way; R.carry = C / R.run; R.mid = R.carry + S / R.rate;
      const left = Math.max(0.1, room2 - R.mid), on = Math.max(after, Math.min(left * POV_NET.rate, POV_NET.most - POV_NET.hit, (last - R.net) / TICK_HZ)); R.end = P.to = R.net + on * TICK_HZ;
      R.last = lim(on / left, 0.62, POV_NET.rate);
      g.film2 = R; this.title.sign('hyperlab', R.label);
    }
    const R = g.film2;
    // (the film does not change its speed at once: it glides from one speed to the next)
    const tick = Math.min(R.end, R.from + (r2 * R.run + (R.rate - R.run) * ramp(r2, R.carry) + (R.last - R.rate) * ramp(r2, R.mid)) * TICK_HZ), q = this.tape.frame(tick);
    if (!q) return f;
    const events = this.tape.told(R.at, tick);
    for (const e of events) { this.view.cue({ ...e, again: 1 }); if (this.sound) this.sound.event({ ...e, again: 1 }); }
    R.at = tick;
    return { ...q, story: 1, score: f.score, pov: R.pov, povCues: events };
  }

  /**
   * A film of the goal from above that lasts `room` s: the last passes at AGAIN_RATE.way of life, from `slow` on - a moment before the shot - at AGAIN_RATE.shot, until the ball has been in the net for a moment.
   * kind = where the picture stands (0 beside the ball, 1 wide with the goal in it, 2 at the goal mouth). on = it runs on after its end, while the cut to what follows comes in.
   */
  filmOf(g, room, kind, on) {
    const s = this.tape.story(g.side, g.tick), end = g.tick + 0.42 * TICK_HZ, slow = Math.max(s.shot - 0.14 * TICK_HZ, g.tick - 1.3 * TICK_HZ);
    const rate = Math.max(AGAIN_RATE.shot, (end - slow) / TICK_HZ / Math.max(0.6, room - 1.4)), fast = AGAIN_RATE.way, from = Math.max(this.tape.from, slow - (room - (end - slow) / TICK_HZ / rate) * fast * TICK_HZ);
    return { s, end: on && this.tape.last ? Math.max(end, Math.min(this.tape.last.tick, g.tick + 1.5 * TICK_HZ)) : end, slow, rate, fast, from, kind, at: from, eye: null, first: (slow - from) / TICK_HZ / fast };
  }

  /** s seconds after the picture has set off to the man whose eyes come next (SEAM): he slides to his place while it goes near him. */
  into(q, g, s) {
    if (!(s > 0) || !q.cam) return q;
    const V = this.view, S = V.size(), I = SEAM, c = q.cam, h = V.headOf(g.who), k = pushIn(s / I.s), zoom = c.zoom * (Math.min(c.zoom, Math.max(I.w / S.w, I.h / S.h)) / c.zoom) ** k;
    return { ...q, cam: { x: h.x + I.left * S.w * zoom * k - ((h.x - c.x) / c.zoom) * (1 - k) * zoom, y: h.y + I.down * k - ((h.y - c.y) / c.zoom) * (1 - k) * zoom, zoom } };
  }

  /** The picture of the film R (filmOf) r seconds after it began. */
  above(f, g, R, r, dt) {
    const tick = Math.min(R.end, r < R.first ? R.from + r * R.fast * TICK_HZ : R.slow + (r - R.first) * R.rate * TICK_HZ), q = this.tape.frame(tick);
    if (!q) return f;
    const events = this.tape.told(R.at, tick);
    for (const e of events) { this.view.cue({ ...e, again: 1 }); if (this.sound) this.sound.event({ ...e, again: 1 }); }
    R.at = tick;
    const marks = R.s.passes.filter((p) => p.tick <= tick).map((p, i) => ({ n: i + 1, x: p.x, y: p.y, x2: p.x2, y2: p.y2, u: lim((tick - p.tick) / Math.max(1, p.end - p.tick), 0, 1) }));
    // where the picture stands
    const far = this.view.size().w, big = far > 80, near = big ? 0.5 : 0.74, dir = g.right ? 1 : -1, b = q.ball, late = smooth((tick - R.slow) / (0.5 * TICK_HZ)), mouth = g.right ? FIELD.w - 11 : 11;
    let to;
    if (R.kind === 2) to = { x: mix(b.x + dir * far * near * 0.16, mouth, 0.35 + 0.65 * late), y: mix(b.y, FIELD.h / 2, 0.3 + 0.35 * late) - 2, zoom: near * mix(1.12, 0.92, late) };
    else if (R.kind === 1) to = { x: mix(b.x, mouth, 0.5 + 0.2 * late), y: mix(b.y, FIELD.h / 2, 0.3) - 2, zoom: near * mix(1.36, 1.02, late) };
    else to = { x: b.x + dir * far * near * mix(0.14, 0.06, late), y: b.y - 2, zoom: near * mix(1.2, 0.9, late) };
    // (nothing is cut off that matters: the ball stays in the picture)
    const w = far * to.zoom * 0.42; to.x = lim(to.x, b.x - w, b.x + w);
    if (!R.eye) R.eye = new Glide(to);
    return { ...q, story: 1, score: f.score, cam: this.reduced() ? { x: mouth, y: FIELD.h / 2, zoom: big ? 0.7 : 0.95 } : R.eye.go(to, dt, 0.3), marks };
  }

  /** The blade waits beside the stage, laid out: made anew for every cut it cost a second on a slow graphics card. */
  park(el) { if (el.style.transform) el.style.transform = ''; if (el.style.opacity) el.style.opacity = ''; }

  /**
   * The first pictures of the match: the blade and a strap lie over the stage, too thin to be seen. Painted for the first time each of them holds the graphics card for up to a tenth of a second
   * (measured 2026-12-25), and that would be in the middle of the first cut.
   */
  rehearse() {
    const u = this.tried++, el = this.$('.sh-wipe'), st = this.$('.sh-strap'), kept = this.box.dataset.story;
    if (!u) this.title.write('replay');   // (its letters are fetched with it, long before the first goal)
    // (nothing else in the game has the letters of HYPERLAB: asked for only with the blade, the first one stood there in others and changed them under one's eyes)
    if (!u) { const F = this.box.ownerDocument.fonts; if (F && F.load) F.load("400 40px Anton", 'HYPERLAB').catch(() => {}); }
    if (!u && st.hidden) { this.words(this.card(0, '선방'), 'try'); if (kept) this.box.dataset.story = kept; else delete this.box.dataset.story; st.style.animation = 'none'; st.style.opacity = '.01'; }
    // (before a match the blade stands over the stage itself: only the words are left to try)
    const calm = this.reduced(), there = !!this.intro && !calm;
    if (u < 3 && (there || this.cutAt === null)) { if (!calm) { if (!there) { el.style.transform = `translateX(${20 + 30 * u}%) skewX(-16deg)`; el.style.opacity = '.01'; } this.title.rehearse(); } return !there; }
    this.tried = 9; this.park(el); this.title.put(null); if (st.dataset.kind === 'try') { this.off('.sh-strap'); delete st.dataset.kind; } st.style.animation = st.style.opacity = ''; return false;
  }

  /** A cut: a dark blade runs over the stage, and what is behind it has changed when it is gone. With a word on it it stands there for a moment (title.js). */
  sweep(now) {
    const el = this.$('.sh-wipe'), T = this.title, s = this.cutAt === null ? 9 : (now - this.cutAt) / 1000, form = T.of(this.cutAt), p = placeAt(form, s), calm = this.reduced();
    if (T.at !== null && (form === 'plain' || (!p && s > 0))) T.off();
    if (!p) { if (s > 0) this.cutAt = null; this.park(el); return; }
    // (it comes in fast, stands over the whole stage at the cut, and leaves on the other side)
    if (calm) { el.style.transform = 'none'; el.style.opacity = String(p.seen); } else el.style.transform = `translateX(${(p.blade * 100).toFixed(1)}%) skewX(-16deg)`;
    if (form !== 'plain') T.put(p, calm);
  }

  /* ---------------------------------------------------------------- the end */

  end(r, done = () => {}) {
    const f = this.view && this.view.f;
    if (!this.on || !this.teams || !f || !r || !Array.isArray(r.score) || this.last) { done(); return; }
    this.cancel(); this.dir.stop(); this.shown = false; this.entered(); this.goal = null;
    const [a, b] = r.score, pk = Array.isArray(r.pk) ? r.pk : null, won = a !== b ? (a > b ? 0 : 1) : pk && pk[0] !== pk[1] ? (pk[0] > pk[1] ? 0 : 1) : r.win >= 0 ? r.win : -1;
    const best = r.stats && Array.isArray(r.stats.men) ? bestPlayer(r.stats) : -1, mine = this.me < 0 ? 0 : this.me;
    const L = this.last = { f, won, best, r, done, t: 0, told: 0, at: null, over: false, men: f.players.map((p) => ({ x: p.x, y: p.y, vx: 0, vy: 0, dir: p.dir })), ball: { x: f.ball.x, y: f.ball.y }, eye: new Glide(this.view.eye()) };
    const word = won < 0 ? '무승부' : this.me < 0 ? `${this.names[won]} 승리` : won === mine ? '승리' : '패배';
    this.box.dataset.hands = 'away';
    this.words({ big: word, small: pk ? `승부차기 ${pk[0]} : ${pk[1]}` : this.names.join(' · '), score: r.score }, won < 0 ? 'draw' : won === mine ? 'won' : 'lost');
    // whom the picture goes to: my own men whatever happened, the winners in a scene
    const side = this.me < 0 && won >= 0 ? won : mine; L.side = side;
    // (round the man who has his mates nearest: the picture shall show men, not the grass between them)
    const own = L.men.slice(side * N, side * N + N - 1), gap = (a) => own.map((b) => Math.hypot(a.x - b.x, a.y - b.y)).sort((p, q) => p - q).slice(0, 4).reduce((p, q) => p + q, 0);
    const hub = own.reduce((a, b) => (gap(b) < gap(a) ? b : a)); L.mid = { x: lim(hub.x, 14, FIELD.w - 14), y: lim(hub.y, 14, FIELD.h - 10) };
    // (one of the beaten: their main man, he is told apart soonest)
    L.sorry = won < 0 ? -1 : (1 - won) * N + starOf(this.teams[1 - won]); if (L.sorry === best) L.sorry = (2 - won) * N - 1; if (L.sorry >= 0) this.soon(L.sorry, 'regret'); if (best >= 0 && this.view.soon) this.view.soon(best, this.near() * CLOSER);
    const stop = L.stop = (e) => { if (L.t < 0.35 || (e && e.repeat)) return; if (e && e.preventDefault && e.cancelable) e.preventDefault(); this.finish(); };
    this.win.addEventListener('keydown', stop, true); this.box.addEventListener('pointerdown', stop, true);
    this.$('.sh-skip').hidden = false;
    const loop = (now) => { if (this.last !== L) return; L.raf = this.win.requestAnimationFrame(loop); this.close(now); };
    L.raf = this.win.requestAnimationFrame(loop);
  }

  /** One picture of the end. The men are walked here: the match has stopped. */
  close(now) {
    this.keep(); const L = this.last, dt = L.at === null ? 0 : lim((now - L.at) / 1000, 0, 0.05); L.at = now; L.t += dt;
    const t = L.t, calm = this.reduced(), all = END_S.all, show = L.best >= 0 ? L.best : -1;
    if (show >= 0 && t >= all && L.told < 1 && !L.over) { L.told = 1; this.cutAt = now + GOAL_S.cut * 1000; }
    if (L.told === 1 && !L.over && t >= all + GOAL_S.cut) {
      L.told = 2; const m = this.view.standsAt(show), at = L.men[show];
      // (behind the cut: nobody stands before the best man or half behind him, and the ball lies away from him)
      const off = (o, w) => { const dx = o.x - at.x; if (Math.abs(dx) < w && o.y - at.y > -3 && o.y - at.y < 11) { const to = at.x + (dx < 0 ? -w : w); o.x = to < 4 ? at.x + w : to > FIELD.w - 4 ? at.x - w : to; } }; L.men.forEach((o, i) => { if (i !== show) { off(o, 6.5); o.vx = o.vy = 0; } }); off(L.ball, 9);
      L.flip = m.x > FIELD.w - 12; this.best(show); L.eye = new Glide({ x: m.x + this.aside(), y: m.y - 2.6, zoom: this.near() * CLOSER * 1.12 }); }
    L.men.forEach((m, i) => {
      const s = Math.floor(i / N), k = i % N, glad = L.won === s, sorry = L.won === 1 - s; let tx = m.x, ty = m.y, top = 0;
      // the winners come together, the beaten ones walk a few steps and stop; after a draw both sides go towards the middle
      if (k !== N - 1 || glad) {
        const home = s === L.side ? L.mid : { x: FIELD.w - L.mid.x, y: L.mid.y }, a = 0.5 + k * 0.92, ring = glad ? 3.6 : 6 + 2 * (k % 3);
        tx = lim(home.x + Math.cos(a) * ring, 6, FIELD.w - 6); ty = lim(home.y + Math.sin(a) * ring * 0.62, 10, FIELD.h - 4); top = glad ? 9 : sorry ? 2 : 2.6;
      }
      if (t < 0.35 + 0.05 * k || t > all) top = Math.min(top, t > all && L.told < 2 ? 1.6 : 0);
      const dx = tx - m.x, dy = ty - m.y, d = Math.hypot(dx, dy), v = Math.min(top, d * 2.6), g = 1 - Math.exp(-dt / 0.2);
      m.vx += ((d > 0.1 ? (dx / d) * v : 0) - m.vx) * g; m.vy += ((d > 0.1 ? (dy / d) * v : 0) - m.vy) * g; m.x += m.vx * dt; m.y += m.vy * dt;
      if (Math.hypot(m.vx, m.vy) > 0.6) m.dir = Math.atan2(m.vy, m.vx); else if (glad) m.dir = 1.57 + 0.5 * Math.sin(i * 2.4);
    });
    const beat = (i, len) => (t + i * 0.37) % len, far = L.f, players = L.men.map((m, i) => {
      const s = Math.floor(i / N), glad = L.won === s || i === show && L.told > 1, still = Math.hypot(m.vx, m.vy) < 2.2, act = glad && still ? { kind: 'cheer', t: beat(i, 2.4), len: 2.4, hit: -1, dir: 1.57, v: i === show ? 0 : 1, as: i === show && L.told > 1 ? 'fist' : undefined } : L.won === 1 - s && still && t < all + 4 ? { kind: 'sad', t: Math.min(1.2, t), len: 2.4, hit: -1, dir: m.dir, v: 1 } : null;
      return { ...far.players[i], ...m, run: 0, act };
    });
    let cam;
    if (L.told > 1) { const m = this.view.standsAt(show); cam = L.eye.go({ x: m.x + this.aside(), y: m.y - 2.6, zoom: this.near() * CLOSER }, dt, 0.8); } else cam = L.eye.go({ x: L.mid.x, y: L.mid.y - 2, zoom: this.near() * (L.won === L.side ? 1.35 : 1.7) }, dt, 0.7);
    if (calm) cam = L.told > 1 ? { x: this.view.standsAt(show).x, y: this.view.standsAt(show).y - 2, zoom: this.near() * CLOSER } : undefined;
    const frame = { ...far, tick: far.tick + t * TICK_HZ, phase: 'over', story: 1, cam, looks: L.told > 1 ? [{ i: show, a: Math.PI / 2 + (L.flip ? 0.3 : -0.3), mood: 'joy' }] : undefined, ball: { ...far.ball, ...L.ball, z: Math.max(0, far.ball.z - 4.9 * t * t), vx: 0, vy: 0, vz: 0, owner: -1 }, players, danger: 0 };
    if (L.sorry >= 0 && !L.over && t >= END_S.lost - (calm ? 0 : WIPE_S) && t < all - 0.6 && show >= 0 && this.isSharp(L.sorry, 'regret')) { const who = L.sorry; L.sorry = -1; this.story([{ kind: 'half', who, s: all + (calm ? GOAL_S.cut : 0) - t, mood: 'regret' }], frame, now); }
    this.view.setFrame(this.direct(frame, now, dt) || frame); this.view.draw(now); this.sweep(now);
    if (!L.over && t >= all + (show >= 0 ? END_S.best : 0)) this.finish();
    // (the crowd goes on for a while behind the result, then the picture stands)
    if (t > 12) { this.win.cancelAnimationFrame(L.raf); }
  }
  near() { return this.view.size().w > 80 ? 0.4 : 0.6; }
  /** The best man stands beside his card, not behind it. */
  aside() { return this.view.size().w * this.near() * CLOSER * (this.last.flip ? -0.2 : 0.2); }

  /** The card of the best man: who he is and what he did, the three things he did most of. */
  best(i) {
    const L = this.last, m = L.r.stats.men[i], team = this.teams[Math.floor(i / N)], p = team.players[i % N], mark = typeof Stats.ratingOf === 'function' ? Stats.ratingOf(m, Math.floor(i / N), L.r.stats, i) : NaN;
    const all = [['골', m.goals, 9], ['도움', m.assists, 7], ['선방', m.saves, 5], ['공 탈취', m.steals, 2.4], ['유효 슛', m.on, 2], ['성공 패스', m.done, 1], ['최고 속도', m.top, 0.01]];
    const three = all.filter(([, n]) => n > 0).sort((a, b) => (b[2] >= 5) - (a[2] >= 5) || b[1] * b[2] - a[1] * a[2]).slice(0, 3);
    const el = this.$('.sh-in');
    el.classList.remove('is-out'); this.off('.sh-strap'); this.box.dataset.story = 'best';
    el.innerHTML = `<section class="sh-best${L.flip ? ' is-left' : ''}"><p>경기 최우수 선수</p><h3><span class="sh-shirt num" style="background:${this.view.kits[Math.floor(i / N)].shirt}">${this.numberOf(i)}</span><b>${esc(p.name)}</b></h3><p class="sh-from">${esc(this.names[Math.floor(i / N)])} · ${p.pos}${Number.isFinite(mark) ? ` · 활약 <b class="num">${mark.toFixed(1)}</b>` : ''}</p><dl>${three.map(([k, n]) => `<div><dt>${k}</dt><dd class="num">${n}</dd></div>`).join('')}</dl></section>`;
  }

  /** The story of the end is told (or cut short): the words go, the result may come. The picture stays with the men. */
  finish() {
    const L = this.last;
    if (!L || L.over) return;
    L.over = true; this.cancel(); this.dir.stop(); this.shown = false;
    this.win.removeEventListener('keydown', L.stop, true); this.box.removeEventListener('pointerdown', L.stop, true);
    this.quiet(); this.cutAt = null; this.title.off(); this.park(this.$('.sh-wipe')); this.box.dataset.story = 'done';
    L.done();
  }

  destroy() {
    const L = this.last;
    if (L) { this.win.cancelAnimationFrame(L.raf); this.win.removeEventListener('keydown', L.stop, true); this.box.removeEventListener('pointerdown', L.stop, true); this.last = null; }
    if (this.intro && this.intro.plan && this.view.fronts) this.view.fronts([]);
    if (this.el) { this.el.remove(); delete this.box.dataset.story; delete this.box.dataset.hands; }
    this.on = false;
  }
}
