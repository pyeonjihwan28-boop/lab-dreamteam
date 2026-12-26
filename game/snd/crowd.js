// snd/crowd.js - the people round the pitch. The owner had the crowd taken out once because it annoyed him, so: a quiet, warm
// murmur while nothing happens, more only when there is a reason, and every answer sinks back over seconds.
//
//   createCrowd(win, mixer, sounds) -> { begin(place), scene(s), say(name, o), leave(), cut(), state() }
//
// The murmur is laid from pieces of real grounds, a few seconds each, picked anywhere in the recording, one flowing into the
// next, two such streams left and right: nothing in it ever comes round again. Four depths of it lie over each other, from a
// calm evening to a ground on its feet, and `heat` (how dangerous it looks) moves between them, quickly up and slowly down.
// A place has a size (view/venues.js, crowd 0..1): behind the dormitory a handful of people, in the final a full bowl.
// Where no match is on (the scenes of the menus) the same people only answer, softer and shorter, and there is no murmur.

import { along } from './sounds.js';

/** The names its answers have for the rest of the game (sound.js play). */
export const ANSWERS = Object.freeze({ crowdLineup: 'lineup', crowdBegin: 'begin', crowdShot: 'shot', crowdNear: 'near', crowdWide: 'wide', crowdFrame: 'frame', crowdSave: 'save', crowdGoal: 'goal', crowdAgainst: 'against', crowdFine: 'fine', crowdLate: 'late', crowdExtra: 'extra', crowdPens: 'pens', crowdKick: 'kick', crowdEnd: 'end' });

const TICK = 120;                 // ms between two looks at it
const CALM = -39.3;               // LUFS of the murmur of a full ground with nothing going on
const OVERLAP = 1.6;              // seconds one piece flows into the next
const LAID = -20;                 // LUFS of the pieces as they are laid; the depth's own gain does the rest
const OFF = -60;
const GUEST = -4;                 // dB: the answers in the menus' scenes
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const amp = (dB) => (dB <= OFF ? 0 : 10 ** (dB / 20));
const dBof = (k) => 20 * Math.log10(Math.max(k, 1e-4));
/** How loud each depth is over the calm murmur (dB), by heat: together some 5 dB more at 0.45, 8 at 0.7, 11 at 1. */
const DEPTHS = { calm: [[0, 0], [0.5, -2], [1, -5]], warm: [[0, -15], [0.25, -3], [0.45, 2.4], [0.7, 5], [1, 6]], hot: [[0, OFF], [0.15, OFF], [0.3, -14], [0.5, -2], [0.7, 4.5], [1, 9]], few: [[0, 0], [0.45, 4.5], [0.7, 8], [1, 10]] };
const SWELL = [[0, 0], [0.25, 0.38], [0.5, 0.71], [0.75, 0.92], [1, 1]];   // equal power

export function createCrowd(win, mixer, sounds) {
  let layers = null, tone = null, timer = 0, was = 0, match = false, life = 0;
  let size = 0.6, heat = 0, aim = 0, lift = 0, liftFall = 5, hush = 0, clap = OFF, clapHold = 0, clapFall = 2, far = 0;
  let plus = 0, turn = 0, last = null, seen = 0, clock = -1, moved = 0, closing = 0, clapAt = 0, spoke = {}, loud = { until: 0, w: 0 };
  const now = () => win.performance.now();
  const big = () => smooth(0.22, 0.55, size), few = () => 1 - 0.72 * big();

  function build() {
    if (layers || !mixer.ctx) return !!layers;
    const ctx = mixer.ctx;
    tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 2600; tone.Q.value = 0.3; tone.connect(mixer.bus('crowd'));
    layers = {};
    for (const name of ['calm', 'warm', 'hot', 'few', 'claps']) {
      const g = ctx.createGain(); g.gain.value = 0; g.connect(tone);
      layers[name] = { name, g, dB: OFF, next: [0, 0], swing: Math.random() * 6.3, pace: 0.6 + Math.random() * 0.5 };
    }
    return true;
  }
  /** Keeps both streams of a depth supplied: the next piece is laid before the one that sounds ends. */
  function feed(l, t) {
    for (let side = 0; side < 2; side++) {
      for (let k = 0; k < 3 && l.next[side] < t + 0.7; k++) {
        const s = sounds.take('crowd', l.name);
        if (!s) return;
        const rate = 0.95 + Math.random() * 0.09, len = Math.min(3.8 + Math.random() * 2.6, (s.dur - 0.7) / rate), start = Math.max(t + 0.02, l.next[side]);
        const from = s.from + 0.32 + Math.random() * Math.max(0, s.dur - 0.64 - len * rate), up = SWELL.map(([a, v]) => [a * OVERLAP, v]), down = SWELL.map(([a, v]) => [len - a * OVERLAP, v]).reverse();
        mixer.start({ buf: s.buf, from, dur: len * rate, bus: 'bed', gain: 10 ** ((LAID - s.lu - 3) / 20), rate, pan: side ? 0.55 : -0.55, at: start, curve: [...up, ...down], to: l.g });
        l.next[side] = start + len - OVERLAP;
      }
    }
  }
  function set(l, dB, t, slow) {
    if (dB <= OFF + 6) dB = OFF;
    const on = dB > OFF;
    if (on && l.dB <= OFF) l.next = [t + 0.02, t + 0.05];
    if (Math.abs(dB - l.dB) > 0.15 || on !== l.dB > OFF) l.g.gain.setTargetAtTime(amp(dB), t, slow);
    l.dB = dB;
    if (on) feed(l, t);
  }

  function tick() {
    const ms = now(), dt = Math.min(0.5, Math.max(0.01, (ms - was) / 1000));
    was = ms;
    if (!mixer.live() || !build()) return;
    const t = mixer.time(), b = big(), f = few();
    if (ms > clapHold && clap > OFF) clap = Math.max(OFF, clap - (dt * 8.7) / clapFall);
    if (!match) { set(layers.claps, clap <= OFF + 8 ? OFF : clap - LAID, t, 0.16); tone.frequency.setTargetAtTime(6000, t, 0.2); if (clap <= OFF) rest(); return; }
    // the match stands still (a pause, a page out of sight): the ground is heard as through a door, and after a while not at all
    const still = closing ? 0 : ms - Math.min(seen, moved), stopped = still > 700;
    far += ((stopped ? 1 : 0) - far) * (1 - Math.exp(-dt / 0.25));
    let down = -13 * far - (stopped ? Math.max(0, still - 6000) * 0.008 : 0);
    if (closing) down -= Math.max(0, ms - closing - 1500) * 0.0045;
    if (down < -44) { rest(); return; }
    const goal = Math.max(aim, lift);
    heat += (goal - heat) * (1 - Math.exp(-dt / (goal > heat ? 0.7 : 2.6)));
    lift *= Math.exp(-dt / liftFall);
    hush = hush < 0.2 ? 0 : hush * Math.exp(-dt / 3.2);
    const place = CALM + 8 * (size - 0.6);
    for (const name of ['calm', 'warm', 'hot', 'few']) {
      const l = layers[name], part = name === 'few' ? f : b;
      l.swing += dt * l.pace;
      const breath = 1.1 * Math.sin(l.swing) + 0.6 * Math.sin(l.swing * 2.3 + 1);
      set(l, part < 0.03 ? OFF : place - LAID + along(DEPTHS[name], heat) + dBof(part) + (name === 'few' ? -1.5 : 0) + breath - hush + down, t, 0.22);
    }
    set(layers.claps, clap <= OFF + 8 ? OFF : clap - LAID + down, t, 0.16);
    tone.frequency.setTargetAtTime(far > 0.3 ? 700 : 2300 + 4200 * heat + (clap > -45 ? 2200 : 0), t, 0.3);
    if (closing || stopped || !last || last.phase !== 'play') { clapAt = 0; return; }
    together(t);
    // now and then somebody near by is heard for himself
    if (ms > life) { if (life && heat < 0.35 && !hush) sounds.one({ part: 'crowd', name: Math.random() < 0.6 ? 'clapsFew' : 'cheerFew', bus: 'crowd', lu: -45 + Math.random() * 3, low: 3200, pan: Math.random() * 1.6 - 0.8, from: Math.random() * 1.5, span: 1.2 + Math.random(), fall: 0.7 }); life = ms + 7000 + Math.random() * 12000; }
  }
  /** The last seconds of a close match: the ground claps in time, faster and faster. */
  function together(t) {
    const s = last;
    if (!(s.left > 0.4 && s.left < 15.5) || Math.abs(s.score[0] - s.score[1]) > 1) { clapAt = 0; return; }
    if (clapAt < t) clapAt = t + 0.06;
    for (; clapAt < t + 0.3; clapAt += (0.4 + 0.24 * smooth(0, 15, s.left)) * (1 + (Math.random() - 0.5) * 0.02)) {
      const lu = -38 + 6 * (1 - s.left / 15) - 2 * (1 - big());
      for (const pan of [-0.5, 0.5]) sounds.one({ part: 'crowd', name: 'clap', bus: 'crowd', lu: lu - 3, rate: 0.96 - 0.1 * big(), wide: 0.04, pan, at: clapAt + Math.random() * 0.018 });
    }
  }
  const run = () => { if (!timer) { was = now(); timer = win.setInterval(tick, TICK); } };
  function rest(tau = 0.12) {
    if (timer) win.clearInterval(timer);
    timer = 0; closing = 0; match = false; heat = lift = hush = aim = far = 0; clap = OFF; last = null; life = 0;
    if (layers) for (const l of Object.values(layers)) { l.dB = OFF; l.g.gain.setTargetAtTime(0, mixer.time(), tau); }
  }

  /** Two takes of an answer, one from the left and one from the right, a breath apart; the few people near by among them. */
  function voices(full, near, lu, o = {}) {
    const t = mixer.time() + (o.after || 0), b = big(), f = few(), x = { part: 'crowd', bus: 'crowd', span: o.span, fall: o.fall, from: o.from, low: o.low };
    lu += plus + (match ? 0 : GUEST);
    if (full && b > 0.05) for (const pan of [-0.5, 0.5]) sounds.one({ ...x, name: full, lu: lu - 3 + dBof(b), rate: (o.rate || 1) * (pan < 0 ? 0.985 : 1.015), pan, at: t + (pan < 0 ? 0 : 0.03 + Math.random() * 0.05) });
    if (near) sounds.one({ ...x, name: near, lu: lu - (b > 0.05 ? 3.5 : 1.5) + dBof(f), rate: o.rate, pan: (Math.random() - 0.5) * 0.7, at: t + 0.05 });
  }
  const applaud = (dB, hold, fall) => { clap = Math.max(clap, dB + plus + (match ? 0 : GUEST) - (big() < 0.3 ? 4 : 0)); clapHold = now() + hold * 1000; clapFall = fall; };
  const rise = (to, fall) => { lift = Math.max(lift, to); liftFall = fall; };
  /** Not the same answer again within so many seconds. */
  const often = (k, s) => { const t = now(), no = spoke[k] && t - spoke[k] < s * 1000; if (!no) spoke[k] = t; return no; };

  /** What the ground answers. o = { mine (it is good for my side), power, near (0..1: how close it was), won (1, 0, -1), lift (dB) } */
  const SAY = {
    // the teams come out: the ground gets up and claps them all the way to the row
    lineup() { applaud(-30, 3.6, 2.4); voices('roar', 'cheerFew', -31, { span: 3.6, fall: 2.4 }); rise(0.55, 5); },
    begin() { applaud(-32, 1.4, 1.6); voices(null, 'cheerFew', -33, { span: 3, fall: 2 }); rise(0.35, 4); },
    shot(o) { voices('gasp', 'oohFew', -34 + 6 * o.power + (o.mine ? 1 : 0), { span: 1.4, fall: 0.9 }); rise(0.62, 2.2); },
    near(o) { voices('ooh', 'oohFew', -26 + 4.5 * o.near + (o.mine ? 1 : -1), { fall: 1.2 }); rise(0.5, 3); if (o.near > 0.45) applaud(-36, 0.9, 1.4); },
    wide() { voices('groan', 'groanFew', -34, { span: 1.8, fall: 1.2, rate: 1.06 }); },
    frame() { voices('ooh', 'oohFew', -21.5, { fall: 1.3, rate: 1.05 }); rise(0.75, 3); },
    save(o) {
      // hands went to it: a short gasp, then the clapping, and with my own keeper a cheer in it
      voices('ooh', 'oohFew', o.mine ? -28 : -25.5, { span: 0.95, fall: 0.6, rate: 1.04 });
      applaud(o.mine ? -26.5 : -30.5, o.mine ? 2.6 : 1.5, 1.5); if (o.mine) voices(null, 'cheerFew', -28, { after: 0.35, span: 3, fall: 1.8 }); rise(o.mine ? 0.55 : 0.4, 3);
    },
    goal() {
      hush = 0; voices('roar', 'cheerFew', -19, match ? { from: 0.2, fall: 3.4 } : { from: 0.2, span: 4.2, fall: 2.6 });
      if (match) voices('roar', null, -25, { after: 3.2, from: 1.2, fall: 3.6, rate: 0.96 });
      applaud(-27, match ? 5.5 : 1.5, match ? 3 : 1.6); rise(1, 5.5);
    },
    against() {
      // my people fall silent; from the other end a few are heard who are glad
      lift = 0; heat = Math.min(heat, 0.25); aim = 0; clap = OFF; clapHold = 0; hush = match ? 13 : 0;
      voices('groan', 'groanFew', -25.5, { fall: 1.5 });
      sounds.one({ part: 'crowd', name: 'cheerFew', bus: 'crowd', lu: -38, low: 1100, pan: 0.7, at: mixer.time() + 0.9, span: 4.5, fall: 3 });
    },
    fine() { applaud(-36, 0.7, 1); rise(0.3, 2.5); },
    late() { rise(0.6, 6); applaud(-34, 1, 1.2); },
    extra() { voices('roar', 'cheerFew', -30, { span: 3, fall: 2 }); rise(0.6, 6); },
    pens() { hush = 6; rise(0.2, 3); },
    /** One kick of a 승부차기, good for my side or not: short, because the next man is on his way and everybody holds his breath. */
    kick(o) {
      if (o.mine) { hush = 3; voices('roar', 'cheerFew', -23, { from: 0.2, span: 2.7, fall: 1.9 }); applaud(-31, 1, 1.4); rise(0.45, 1.6); }
      else { hush = 9; lift = 0; voices('groan', 'groanFew', -28, { span: 2.4, fall: 1.4 }); }
    },
    end(o) {
      hush = 0;
      if (o.won > 0) { voices('roar', 'cheerFew', -20.5, { after: 0.9, fall: 3.8 }); voices('roar', 'cheerFew', -25, { after: 4.4, from: 0.8, fall: 4, rate: 0.95 }); applaud(-25, 6, 3.4); rise(0.95, 6); }
      else if (o.won < 0) { voices('groan', 'groanFew', -30, { after: 1, fall: 1.6 }); applaud(-32, 4, 2.6); rise(0.25, 4); }
      else { voices('ooh', 'cheerFew', -29, { after: 0.9, fall: 1.6 }); applaud(-27, 4.6, 3); rise(0.45, 5); }
    },
  };
  /** What must not be lost in a smaller answer that follows at once, and how soon the same may be heard again (s). */
  const WEIGHT = { goal: 4, against: 4, end: 5, kick: 4, frame: 3, near: 2, save: 2 }, AGAIN = { shot: 0.6, fine: 5, wide: 1.5, goal: 1.5 };

  return {
    /** A match begins at a place: { crowd (0..1) }. */
    begin(place = {}) { if (!match) rest(); size = typeof place.crowd === 'number' ? place.crowd : 0.6; match = true; closing = 0; spoke = {}; loud = { until: 0, w: 0 }; seen = moved = now(); sounds.warm('crowd'); run(); },
    /** Every picture of the match: { phase, danger, left, score, time }. */
    scene(s) {
      if (!match) this.begin({ crowd: size });
      const t = now();
      if (s.phase !== 'play' || s.time !== clock) moved = t;
      clock = s.time; last = s; seen = t; closing = 0;
      const tight = Math.abs(s.score[0] - s.score[1]) <= 1 && s.left < 30 ? 0.18 : 0;
      aim = s.phase === 'play' ? Math.min(0.85, 0.72 * Math.max(0, Math.min(1, Math.abs(s.danger))) + tight) : s.phase === 'pens' ? 0.2 : 0.12;
      run();
    },
    say(name, o = {}) {
      if (!SAY[name] || !mixer.live() || !build()) return;
      if (!match && ['fine', 'begin'].includes(name) && !o.power) return;
      const t = now(), w = WEIGHT[name] || 1;
      // the first answer of the evening fetches its recordings, and is still given when they are there soon enough
      if (!sounds.there('crowd')) { const mine = turn; sounds.warm('crowd').then((ok) => { if (ok && mine === turn && now() - t < 1500) this.say(name, o); }); return; }
      if ((t < loud.until && w < loud.w) || often(name, AGAIN[name] || 0.9)) return;
      if (w > 1) loud = { until: t + 1300, w };
      if (w >= 4) mixer.hush('crowd', 0.35);
      plus = o.lift || 0;
      SAY[name]({ mine: true, power: 0.6, near: 0.6, won: 1, ...o });
      run();
    },
    /** The match is over: what still sounds sinks by itself, and then the ground is empty. */
    leave() { if (timer && match) { closing = now(); last = null; aim = 0.1; } },
    /** The screen has gone: everything fades within so many seconds. */
    cut(s = 0.6) { turn += 1; mixer.hush('crowd', s); rest(s / 4); },
    state: () => ({ on: !!timer, match, size, heat, aim, lift, hush, clap }),
  };
}
