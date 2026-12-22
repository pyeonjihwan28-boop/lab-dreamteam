// snd/sounds.js - every sound of the game by its name: which recording, how loud for the ear, how bright, in what company.
//
// Loudness is written in LUFS of the loudest 400 ms, as it is heard with the volumes in the middle: the game with its songs
// stands at about -20, so a click is far below it and a goal just over. What is played often has several takes, the same one is
// never heard twice in a row, and every playing is a little higher or lower, louder or softer than the last.
//
//   createSounds(win, mixer) -> { names, play(name, o), warm(part), take(part, name), one(part, name, o), ground(key) }
//   o = { power (0..1, how hard), pan (-1..1), at (context time), lift (dB on top) }

import { BANK } from './bank.js';
import { createSynth } from './synth.js';

const RETRY_MS = 20000;
const GAPS = Object.freeze({ tick: 0.035, hover: 0.12, touch: 0.07, bounce: 0.05, net: 0.3, board: 0.08, step: 0.09, whistleGoal: 0.5, whistleEnd: 2, goal: 0.6, press: 0.05 });
const of01 = (v, none) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : none);
/** A soft kick is a dull knock, a hard one has the slap of leather on top. */
const bright = (p) => 1300 * 2 ** (p * 5);
const ui = (name, lu, more) => ({ part: 'ui', name, bus: 'ui', lu, wide: 0.02, ...more });
const pitch = (name, lu, more) => ({ part: 'pitch', name, bus: 'match', lu, wide: 0.035, ...more });

/** name -> (power, o, the ground) -> the parts it is made of. */
const PLAY = {
  // the screens: cards, paper, wood
  click: () => [ui('click', -31)], press: () => [ui('press', -32)], hover: () => [ui('hover', -51)], tick: () => [ui('tick', -37)], toggle: () => [ui('toggle', -32)],
  open: () => [ui('open', -34)], close: () => [ui('close', -35)], flip: () => [ui('flip', -33)], place: () => [ui('place', -29)], stop: () => [ui('stop', -28)], spin: () => [ui('spin', -32)],
  coin: () => [ui('coin', -29)], pay: () => [ui('coin', -33, { rate: 0.92 })], buy: () => [ui('stamp', -29), ui('coin', -35, { after: 0.1 })], stamp: () => [ui('stamp', -28)], error: () => [ui('error', -28, { wide: 0 })],
  reveal: () => [ui('reveal', -28, { wide: 0 })], record: () => [ui('record', -25, { wide: 0 })], fanfare: () => [ui('fanfare', -24, { wide: 0 })],
  // the scenes of the menus, a match that plays itself, the penalty of the day: the ball's part (the crowd's is said in sound.js)
  goal: () => [pitch('net', -26)], save: () => [pitch('parry', -27)], miss: () => [pitch('whiz', -35)],
  // feet on the ball
  pass: (p) => [pitch('pass', -37 + 19 * p, { low: bright(p) })], through: (p) => [pitch('pass', -36 + 19 * p, { low: bright(p) * 1.2 })],
  lob: (p) => [pitch('long', -36 + 17 * p, { low: 2600, rate: 1.05 })], long: (p) => [pitch('long', -34 + 16 * p, { low: bright(p) })], punt: (p) => [pitch('long', -31 + 13 * p, { rate: 0.95 })], throw: () => [pitch('scuff', -42, { low: 2200 })],
  shot: (p) => [pitch('shot', -34.5 + 17 * p, { low: bright(p) * 1.6 })], power: (p) => [pitch('shot', -31 + 15 * p, { rate: 0.94 })], volley: (p) => [pitch('shot', -32 + 15 * p, { rate: 1.07 })],
  finesse: (p) => [pitch('shot', -36 + 16 * p, { rate: 1.05, low: 5200 }), pitch('scuff', -41)], chip: (p) => [pitch('pass', -36 + 15 * p, { rate: 0.94 }), pitch('scuff', -39)], header: (p) => [pitch('head', -34 + 16 * p)],
  touch: (p) => [pitch('touch', -42 + 15 * p, { low: bright(p) * 1.5 })], tap: () => [pitch('touch', -46, { low: 1500 })], deflect: (p) => [pitch('tackle', -38 + 12 * p, { low: 2400 })],
  bounce: (p, o, g) => [pitch(g.hard ? 'bounceHard' : 'bounce', Math.min(-28, -46 + 58 * p), { low: 700 * 2 ** (p * 9) }), ...(g.dirt ? [pitch('stepDirt', Math.min(-36, -54 + 58 * p), { low: 5000 })] : [])],
  // men on the ground
  step: (p, o, g) => [pitch(g.hard ? 'stepHard' : g.dirt ? 'stepDirt' : 'step', -49 + 9 * p, { low: 2600 + 4200 * p, wide: 0.07 })], turn: (p, o, g) => [g.hall ? pitch('squeak', -43) : pitch('scuff', -44, { low: 4500 })],
  scuff: () => [pitch('scuff', -38)], slide: (p, o, g) => [pitch('slide', -31, { rate: g.hard ? 1.15 : 1 })], tackle: (p) => [pitch('tackle', -30 + 5 * p), pitch('scuff', -39)], clash: (p) => [pitch('clash', -32 + 7 * p)], fall: () => [pitch('fall', -33)],
  // the frame, the net, the hands, the edge of the pitch
  post: (p) => [pitch('post', -27 + 8 * p)], bar: (p) => [pitch('bar', -27 + 8 * p)], net: (p) => [pitch('net', -28 + 8 * p)], catch: (p) => [pitch('catch', -32 + 8 * p)], parry: (p) => [pitch('parry', -30 + 8 * p)],
  board: (p, o, g) => [pitch(g.fence ? 'fence' : 'board', -35 + 13 * p, { low: bright(p) * 2 })], whiz: () => [pitch('whiz', -36)],
  whistleStart: () => [pitch('whistleStart', -27, { wide: 0.008, pan: 0 })], whistleAgain: () => [pitch('whistleAgain', -29, { wide: 0.012, pan: 0 })], whistleGoal: () => [pitch('whistleGoal', -29, { wide: 0.008, pan: 0 })], whistleEnd: () => [pitch('whistleEnd', -26, { wide: 0.006, pan: 0 })],
};
// names of the first sounds of the hand-played match, still asked for here and there
const OLD = { kick: ['shot', 0.6], kickSoft: ['pass', 0.35], whistle: ['whistleStart', 0], cheer: ['goal', 0], crowd: ['goal', 0] };
const POWER = { shot: 0.6, power: 0.7, volley: 0.6, finesse: 0.55, chip: 0.4, header: 0.4, pass: 0.35, through: 0.4, lob: 0.4, long: 0.5, punt: 0.6, touch: 0.3, bounce: 0.15, post: 0.6, bar: 0.6, net: 0.6, catch: 0.5, parry: 0.6, board: 0.4, step: 0.5 };
export const NAMES = Object.freeze([...Object.keys(PLAY), ...Object.keys(OLD)]);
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
   * One recording: x = { part, name, bus, lu, rate, wide (how far the pitch strays), low, pan, after (s), from (s into it),
   * span (only so many seconds of it), fall (s of fade at its end), at, to, curve }. Returns the mixer's voice, or null.
   */
  function one(x) {
    const s = take(x.part, x.name);
    if (!s) return null;
    const wide = x.wide === undefined ? 0.03 : x.wide, rate = (x.rate || 1) * (1 + (Math.random() * 2 - 1) * wide), from = x.from || 0;
    const dur = Math.min(s.dur - from, x.span ? x.span * rate : 1e9), len = dur / rate, at = (x.at || mixer.time() + 0.002) + (x.after || 0);
    const gain = 10 ** ((x.lu - s.lu + (wide ? (Math.random() * 2 - 1) * 1 : 0)) / 20);
    const fall = Math.min(x.fall || 0.05, len * 0.6), curve = x.curve || (x.span || from ? [[0, from ? 0 : 1], [Math.min(0.03, len * 0.2), 1], [len - fall, 1], [len - fall * 0.5, 0.42], [len, 0]] : null);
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
