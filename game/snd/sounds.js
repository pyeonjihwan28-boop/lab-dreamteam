// snd/sounds.js - every sound of the game by its name: which recording, how loud for the ear, how bright, in what company.
//
// Loudness is written in LUFS of the loudest 400 ms, as it leaves the game with the volumes in the middle. The songs stand at
// about -19 in the menus and -27 in a match, so a button is well below them and a goal well over. What is played often has
// several takes, the same one is never heard twice in a row, and every playing is a little higher or lower, louder or softer.
//
//   createSounds(win, mixer) -> { names, play(name, o), warm(part), take(part, name), one(part, name, o), ground(key) }
//   o = { power (0..1, how hard), pan (-1..1), at (context time), lift (dB on top) }

import { BANK } from './bank.js';
import { createSynth } from './synth.js';

const RETRY_MS = 20000;
const GAPS = Object.freeze({ tick: 0.035, hover: 0.12, touch: 0.07, bounce: 0.05, slide: 0.4, fall: 0.15, scuff: 0.06, clash: 0.09, net: 0.3, board: 0.08, step: 0.09, whistleGoal: 0.5, whistleEnd: 2, goal: 0.6, press: 0.05 });
const of01 = (v, none) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : none);
/** A soft kick is a dull knock, a hard one has the slap of leather on top. */
const bright = (p) => 1300 * 2 ** (p * 5);
/** The value at x on a line through points [[x, y], ...], level beyond its ends. */
export const along = (pts, x) => { let a = pts[0]; for (const b of pts) { if (x <= b[0]) return b[0] === a[0] ? b[1] : a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]); a = b; } return a[1]; };
/**
 * How loud a kick or a knock is by its power (1 = 45 m/s; a short pass 0.2, a long ground pass 0.4, a shot 0.55 with the gauge
 * empty to 0.75 with it full, a ball that hops 0.05, one that drops from high up 0.2). Steeper than nature: a fifth more speed
 * is hardly louder, but a player who has filled the gauge wants to hear it.
 */
const LOUD = Object.freeze({
  pass: [[0.1, -34], [0.18, -30.8], [0.28, -28.3], [0.4, -26], [0.6, -24], [0.8, -22]], long: [[0.25, -30], [0.45, -26.5], [0.6, -24], [0.8, -22]], shot: [[0.3, -32], [0.5, -28], [0.6, -25.5], [0.7, -22.3], [0.78, -20], [1, -19]],
  chip: [[0.2, -31], [0.4, -27], [0.6, -24.5]], header: [[0.15, -31], [0.3, -27], [0.55, -24]], touch: [[0, -42], [0.08, -38], [0.18, -33.5], [0.35, -30], [0.5, -28], [0.7, -26]],
  bounce: [[0.02, -46], [0.04, -41.5], [0.07, -37.5], [0.12, -34], [0.2, -30.5], [0.3, -28], [0.5, -26]], clash: [[0.3, -33], [0.47, -30], [0.67, -28], [1, -25]],
});
const ui = (name, lu, more) => ({ part: 'ui', name, bus: 'ui', lu, wide: 0.02, ...more });
/** A sound that has no recording: the voice of synth.js by that name is all of it. */
const made = (name, lu, more) => ({ part: 'made', name, bus: 'ui', lu, ...more });
const pitch = (name, lu, more) => ({ part: 'pitch', name, bus: 'match', lu, wide: 0.035, ...more });

/** name -> (power, o, the ground) -> the parts it is made of. */
const PLAY = {
  // the screens: cards, paper, wood. The owner turned these down three times on 2026-12-20: what is pressed all the time stays
  // within a few dB of where he left it, far under the songs
  click: () => [ui('click', -33)], press: () => [ui('press', -32)], hover: () => [ui('hover', -49)], tick: () => [ui('tick', -40)], toggle: () => [ui('toggle', -34)],
  open: () => [ui('open', -33)], close: () => [ui('close', -34)], flip: () => [ui('flip', -32)], place: () => [ui('place', -26)], stop: () => [ui('stop', -25)], spin: () => [ui('spin', -33)],
  coin: () => [ui('coin', -28.5)], pay: () => [ui('coin', -32, { rate: 0.92 })], buy: () => [ui('stamp', -28), ui('coin', -33, { after: 0.1 })], stamp: () => [ui('stamp', -27)], error: () => [ui('error', -28.5, { wide: 0 })],
  reveal: () => [ui('reveal', -26, { wide: 0 })], record: () => [ui('record', -22, { wide: 0 })], fanfare: () => [ui('fanfare', -21, { wide: 0 })],
  // the entrance of a player (walkout.js): a floodlight strikes, light swells, a word flies in and stands, the power fails, light breaks
  // through the dark, the great moment, a glint over the card
  lamp: (p) => [made('lamp', -29 + 5 * p)], glow: (p) => [made('glow', -31 + 6 * p)], rush: (p) => [made('rush', -35 + 7 * p)], slam: (p) => [made('slam', -31 + 9 * p)],
  blackout: () => [made('blackout', -23)], crack: () => [made('crack', -26)], burst: (p) => [made('burst', -28 + 8 * p)], shine: (p) => [made('shine', -36 + 7 * p, { after: 0.1 })],
  // the scenes of the menus, a match that plays itself, the penalty of the day: the ball's part (the crowd's is said in sound.js)
  goal: () => [pitch('net', -24)], save: () => [pitch('parry', -25)], miss: () => [pitch('whiz', -33)],
  // feet on the ball
  pass: (p) => [pitch('pass', along(LOUD.pass, p), { low: bright(p) * 1.3 })], through: (p) => [pitch('pass', along(LOUD.pass, p) + 0.5, { low: bright(p) * 1.6 })],
  lob: (p) => [pitch('long', along(LOUD.long, p) - 1, { low: 2800, rate: 1.05 })], long: (p) => [pitch('long', along(LOUD.long, p), { low: bright(p) * 1.3 })], punt: (p) => [pitch('long', along(LOUD.long, p) + 1, { rate: 0.95 })], throw: () => [pitch('scuff', -39, { low: 2200 })],
  shot: (p) => [pitch('shot', along(LOUD.shot, p), { low: bright(p) * 1.4 })], power: (p) => [pitch('shot', along(LOUD.shot, p) + 0.7, { rate: 0.94 })], volley: (p) => [pitch('shot', along(LOUD.shot, p), { rate: 1.07 })],
  finesse: (p) => [pitch('shot', along(LOUD.shot, p) - 1.5, { rate: 1.05, low: 5200 }), pitch('scuff', -38)], chip: (p) => [pitch('pass', along(LOUD.chip, p), { rate: 0.94 }), pitch('scuff', -36)], header: (p) => [pitch('head', along(LOUD.header, p))],
  touch: (p) => [pitch('touch', along(LOUD.touch, p), { low: bright(p) * 1.6 })], tap: (p) => [pitch('touch', -41 + 5 * p, { low: 2200, wide: 0.06 })], deflect: (p) => [pitch('tackle', -36 + 12 * p, { low: 2400 })],
  bounce: (p, o, g) => [pitch(g.hard ? 'bounceHard' : 'bounce', along(LOUD.bounce, p), { low: 900 * 2 ** (p * 9) }), ...(g.dirt ? [pitch('stepDirt', along(LOUD.bounce, p) - 7, { low: 5000 })] : [])],
  // men on the ground
  step: (p, o, g) => [pitch(g.hard ? 'stepHard' : g.dirt ? 'stepDirt' : 'step', -43 + 11.5 * p, { low: 2600 + 4200 * p, wide: 0.07, vary: 2.2 })], turn: (p, o, g) => [g.hall ? pitch('squeak', -39) : pitch('scuff', -38, { low: 4500 })],
  scuff: () => [pitch('scuff', -36)], lunge: () => [pitch('scuff', -30.5), pitch('tackle', -36, { low: 1500 })], slide: (p, o, g) => [pitch('slide', -28, { rate: g.hard ? 1.15 : 1 })], tackle: (p) => [pitch('tackle', -29 + 5 * p), pitch('scuff', -37)], clash: (p) => [pitch('clash', along(LOUD.clash, p))], fall: (p) => [pitch('fall', -34 + 6 * p)],
  // the frame, the net, the hands, the edge of the pitch
  post: (p) => [pitch('post', -26.5 + 8 * p)], bar: (p) => [pitch('bar', -26.5 + 8 * p)], net: (p) => [pitch('net', -27 + 8 * p)], catch: (p) => [pitch('catch', -31 + 8 * p)], parry: (p) => [pitch('parry', -29 + 8 * p)],
  board: (p, o, g) => [pitch(g.fence ? 'fence' : 'board', -34 + 13 * p, { low: bright(p) * 2 })], whiz: () => [pitch('whiz', -34)],
  // the referee, from the middle. The crowd steps back for him (over, in dB), so that he is heard through it
  whistleStart: () => [pitch('whistleStart', -24, { wide: 0.008, pan: 0, over: 5 })], whistleAgain: () => [pitch('whistleAgain', -26, { wide: 0.012, pan: 0, over: 3 })], whistleGoal: () => [pitch('whistleGoal', -21, { wide: 0.008, pan: 0, over: 7 })], whistleEnd: () => [pitch('whistleEnd', -21, { wide: 0.006, pan: 0, over: 11 })],
};
// names of the first sounds of the hand-played match, still asked for here and there
const OLD = { kick: ['shot', 0.6], kickSoft: ['pass', 0.35], whistle: ['whistleStart', 0], cheer: ['goal', 0], crowd: ['goal', 0] };
const POWER = { shot: 0.6, power: 0.7, volley: 0.6, finesse: 0.55, chip: 0.4, header: 0.4, pass: 0.25, through: 0.35, lob: 0.4, long: 0.5, punt: 0.6, touch: 0.3, bounce: 0.15, post: 0.6, bar: 0.6, net: 0.6, catch: 0.5, parry: 0.6, board: 0.4, step: 0.5 };
export const NAMES = Object.freeze([...Object.keys(PLAY), ...Object.keys(OLD)]);
/** Those that are a voice of synth.js and no recording (the entrance of a player). */
export const MADE = Object.freeze(['lamp', 'glow', 'rush', 'slam', 'blackout', 'crack', 'burst', 'shine']);
const GROUND = { dirt: { dirt: true }, track: {}, cage: { fence: true }, court: { hard: true, fence: true }, roof: { hard: true, fence: true }, hall: { hard: true, hall: true } };

export function createSounds(win, mixer) {
  const synth = createSynth(mixer), files = new Map(), last = new Map(), when = new Map();
  let ground = {};

  const bytes = (file) => {
    if (!file.startsWith('data:')) return win.fetch(file).then((r) => (r && r.ok ? r.arrayBuffer() : null));
    // the one-file version carries its sounds with it; read by hand, because a page in a frame may not be allowed to fetch
    const s = win.atob(file.slice(file.indexOf(',') + 1)), b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return Promise.resolve(b.buffer);
  };
  const decode = (raw) => new Promise((ok, no) => { const p = mixer.ctx.decodeAudioData(raw, ok, no); if (p && p.catch) p.catch(no); });
  /** Where the file's sounds begin: a short burst stands at its head, and every decoder puts its own silence before it. */
  function head(buf) {
    const d = buf.getChannelData(0), n = Math.min(d.length, Math.floor(buf.sampleRate * 0.28));
    let at = 0, top = 0;
    for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > top) { top = a; at = i; } }
    return at / buf.sampleRate;
  }
  /** Gets a part's file ready: 'ui', 'pitch' or 'crowd'. Resolves to whether it is there. */
  function warm(part) {
    const f = files.get(part);
    if (f && (f.buf || f.wait || Date.now() - f.at < RETRY_MS)) return f.wait || Promise.resolve(!!f.buf);
    if (!BANK[part] || !mixer.ctx) return Promise.resolve(false);
    const it = { buf: null, head: 0, at: Date.now(), wait: null };
    files.set(part, it);
    it.wait = Promise.resolve().then(() => bytes(BANK[part].file)).then((raw) => (raw ? decode(raw) : null)).then((buf) => { if (buf) { it.head = head(buf); it.buf = buf; } return !!buf; }).catch(() => false).then((ok) => { it.wait = null; it.at = Date.now(); return ok; });
    return it.wait;
  }
  const there = (part) => { const f = files.get(part); return !!(f && f.buf); };
  /** The next take of a sound: any but the one before. */
  function take(part, name) {
    const f = files.get(part), all = BANK[part] && BANK[part].items[name];
    if (!f || !f.buf || !all) return null;
    const k = `${part}/${name}`, n = all.length;
    let i = Math.floor(Math.random() * n);
    if (n > 1 && i === last.get(k)) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
    last.set(k, i);
    return { buf: f.buf, from: f.head + all[i][0], dur: all[i][1], lu: all[i][2] };
  }
  /**
   * One recording: x = { part, name, bus, lu, rate, wide (how far the pitch strays), vary (dB up or down, 1),
   * low, pan, after (s), from (s into it),
   * span (only so many seconds of it), fall (s of fade at its end), at, to, curve, over (dB the crowd steps back for it) }.
   * Returns the mixer's voice, or null.
   */
  function one(x) {
    const s = take(x.part, x.name);
    if (!s) return null;
    const wide = x.wide === undefined ? 0.03 : x.wide, rate = (x.rate || 1) * (1 + (Math.random() * 2 - 1) * wide), from = x.from || 0;
    const dur = Math.min(s.dur - from, x.span ? x.span * rate : 1e9), len = dur / rate, at = (x.at || mixer.time() + 0.002) + (x.after || 0);
    const gain = 10 ** ((x.lu - s.lu + (wide ? (Math.random() * 2 - 1) * (x.vary || 1) : 0)) / 20);
    const fall = Math.min(x.fall || 0.05, len * 0.6), curve = x.curve || (x.span || from ? [[0, from ? 0 : 1], [Math.min(0.03, len * 0.2), 1], [len - fall, 1], [len - fall * 0.5, 0.42], [len, 0]] : null);
    if (x.over) mixer.dip(x.over, at, len);
    return mixer.start({ buf: s.buf, from: s.from + from, dur, bus: x.bus, gain, rate, pan: x.pan, at, low: x.low, curve, to: x.to });
  }
  /** Plays a sound by its name. True when it is heard (or held back as a repeat of a moment ago), false when there is none. */
  function play(name, o = {}) {
    let p = o.power;
    if (OLD[name]) { if (p === undefined) p = OLD[name][1]; name = OLD[name][0]; }
    const make = PLAY[name];
    if (!make || !mixer.live()) return false;
    const t = o.at || mixer.time(), gap = GAPS[name] || 0.02;
    if (Math.abs(t - (when.has(name) ? when.get(name) : -9)) < gap) return true;
    when.set(name, t);
    for (const x of make(of01(p, POWER[name] === undefined ? 0.5 : POWER[name]), o, ground)) {
      const pan = x.pan === undefined ? o.pan || 0 : x.pan;
      if (there(x.part)) { one({ ...x, pan, at: o.at, lu: x.lu + (o.lift || 0) }); continue; }
      warm(x.part);
      // -23: about what the made voices are as they stand
      if (!synth.play(x.name, x.bus, 10 ** ((x.lu + 23) / 20), t + (x.after || 0))) synth.play(name, x.bus, 10 ** ((x.lu + 23) / 20), t + (x.after || 0));
    }
    return true;
  }
  return {
    names: NAMES, play, warm, there, take, one,
    /** The ground the match is played on: a venue's key (view/venues.js). */
    ground(key) { ground = GROUND[key] || {}; return ground; },
  };
}
