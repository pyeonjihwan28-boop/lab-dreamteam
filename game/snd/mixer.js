// snd/mixer.js - where every sound of the game but the songs comes together: three buses (the match, the crowd, the screen)
// with a volume each, a room for the grounds that have one, a limit of voices, and a ceiling nothing gets over.
//
//   voices -> their bus -+-> squeeze -> ceiling -> master (the 소리 switch) -> the loudspeaker
//                room  <-+
// The crowd goes through one more hand on its way: it steps back while the referee whistles (dip), whatever its volume is.
// The songs play beside it from their own element (bgm.js, music.js), so the ceiling leaves room for them: together they stay
// under -1 dBTP. The context is made at a press and never before one; while the switch is off it sleeps. In a page out of sight
// the pitch and the crowd are silent. Nothing is ever cut off: a voice that has to go, the switch and a hidden page all fade.

export const VOICES = Object.freeze({ match: 20, crowd: 14, ui: 6, bed: 24 });   // bed: the pieces of the crowd's murmur
const CEILING = 0.72;           // of full scale, -2.9 dB; less while a song is loud
const SQUEEZE = Object.freeze({ threshold: -8, knee: 6, ratio: 8, attack: 0.002, release: 0.16 });
const SHAPE = 2048;

/** The ceiling's curve: straight up to seven tenths of it, then rounder and rounder. In: -2..2 of the ceiling, out: -1..1. */
function shape() {
  const c = new Float32Array(SHAPE + 1);
  for (let i = 0; i <= SHAPE; i++) {
    const x = (i / SHAPE) * 4 - 2, a = Math.abs(x), k = 0.75;
    c[i] = Math.sign(x) * (a <= k ? a : k + (1 - k) * Math.tanh((a - k) / (1 - k)));
  }
  return c;
}

/**
 * What takes back the fixed gain a browser's compressor puts on top (Web Audio, "makeup gain": what a full signal loses in
 * it, to the power of 0.6). The curve above the threshold: a soft knee of `knee` dB, then `ratio` to 1.
 */
export function unmade({ threshold, knee, ratio } = SQUEEZE) {
  // the knee: y = T + (1 - e^(-k (x - T))) / k in amplitudes, with the k that makes its slope 1 / ratio at the knee's end
  const lin = (dB) => 10 ** (dB / 20), T = lin(threshold), end = lin(threshold + knee), y = (x, k) => T + (1 - Math.exp(-k * (x - T))) / k;
  const slope = (k) => { const x2 = end * 1.001, dB = (v) => 20 * Math.log10(v); return (dB(y(x2, k)) - dB(y(end, k))) / (dB(x2) - dB(end)); };
  let lo = 0.1, hi = 10000;
  for (let i = 0; i < 40; i++) { const k = Math.sqrt(lo * hi); if (slope(k) < 1 / ratio) hi = k; else lo = k; }
  const full = 20 * Math.log10(y(end, Math.sqrt(lo * hi))) - (threshold + knee) / ratio;
  return lin(full) ** 0.6;
}

export function createMixer(win) {
  let ctx = null, N = null, hall = null, sleepT = 0;
  const level = { match: 1, crowd: 1, ui: 1 };
  const voices = { match: new Set(), crowd: new Set(), ui: new Set(), bed: new Set() };
  let on = true, hidden = false, song = 0.26, roomOf = '';

  function build() {
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const master = gain(0, ctx.destination), top = gain(CEILING, master), bend = ctx.createWaveShaper(), into = gain(1 / (2 * CEILING), bend);
    bend.curve = shape(); bend.oversample = '2x'; bend.connect(top);
    const sum = gain(1), room = gain(1, sum);
    try {
      const press = ctx.createDynamicsCompressor(), back = gain(unmade(), into);
      for (const k of Object.keys(SQUEEZE)) press[k].value = SQUEEZE[k];
      sum.connect(press); press.connect(back);
    } catch (e) { sum.connect(into); }
    const dip = gain(1, sum);
    N = { master, top, into, sum, room, dip, send: gain(0), match: gain(level.match, sum), crowd: gain(level.crowd, dip), ui: gain(level.ui, sum) };
    ceil();
  }
  /** The songs take their part of the ceiling: what is left is for the rest. */
  function ceil() {
    if (!N) return;
    const c = Math.max(0.25, Math.min(CEILING, 0.86 - song)), t = ctx.currentTime;
    N.top.gain.setTargetAtTime(c, t, 0.05); N.into.gain.setTargetAtTime(1 / (2 * c), t, 0.05);
  }
  /** The buses at their volumes; those of the pitch are shut while the page is out of sight. */
  function volumes(slow) {
    if (!N) return;
    for (const k of ['match', 'crowd', 'ui']) N[k].gain.setTargetAtTime(hidden && k !== 'ui' ? 0 : level[k], ctx.currentTime, slow);
  }
  /** Follows the switch: in with a short rise, out with a fade, then asleep. */
  function follow() {
    if (!ctx) return;
    win.clearTimeout(sleepT); sleepT = 0;
    const g = N.master.gain, t = ctx.currentTime;
    if (on) { if (ctx.state !== 'running') wake(); g.setTargetAtTime(1, t, 0.02); return; }
    g.setTargetAtTime(0, t, 0.05);
    sleepT = win.setTimeout(() => { sleepT = 0; if (!on && ctx.state === 'running') { const p = ctx.suspend(); if (p && p.catch) p.catch(() => {}); } }, 700);
  }
  function wake() { try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* the next press tries again */ } }

  /** At a press: makes the context, or wakes it. Without a press nothing happens (some browsers complain, all stay silent). */
  function unlock() {
    try {
      const ua = win.navigator && win.navigator.userActivation;
      if (ua && !ua.isActive) return;
      if (!ctx) {
        const AC = win.AudioContext || win.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        build(); follow();
      }
      if (on && ctx.state !== 'running') wake();
    } catch (err) { ctx = null; N = null; }
  }

  /** An echo of `seconds`, `wet` of the sound; '' or 0: open air. Only the match and the crowd are in it. */
  function room(key, seconds = 0, wet = 0, dark = 2600) {
    if (!ctx || roomOf === key) return;
    roomOf = key;
    try {
      if (hall) { const h = hall; hall = null; N.send.gain.setTargetAtTime(0, ctx.currentTime, 0.1); win.setTimeout(() => { try { N.send.disconnect(h); h.disconnect(); } catch (e) { /* gone */ } }, 1200); }
      if (!(seconds > 0)) return;
      const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(2, n, ctx.sampleRate), k = Math.exp((-2 * Math.PI * dark) / ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c); let y = 0;
        for (let i = 0; i < n; i++) { y = y * k + (Math.random() * 2 - 1) * (1 - k); d[i] = i < 0.012 * ctx.sampleRate ? 0 : y * Math.exp((-6.9 * i) / n); }
      }
      hall = ctx.createConvolver(); hall.buffer = buf; hall.connect(N.room);
      N.send.connect(hall); N.send.gain.setTargetAtTime(wet, ctx.currentTime, 0.1);
      for (const b of [N.match, N.dip]) b.connect(N.send);
    } catch (e) { hall = null; }
  }

  /** The crowd steps back by `dB` from `at` on for `hold` seconds, and comes back within about `back`. */
  function dip(dB, at, hold, back = 0.5) {
    if (!N) return;
    const g = N.dip.gain, t = Math.max(ctx.currentTime, at || 0);
    try { g.cancelScheduledValues(t); g.setTargetAtTime(10 ** (-Math.abs(dB) / 20), t, 0.03); g.setTargetAtTime(1, t + hold, back / 3); } catch (e) { g.value = 1; }
  }

  /** Lets a voice go: it fades within `s` seconds. */
  function end(v, s = 0.03) {
    if (!v || v.over) return;
    v.over = true;
    const t = ctx.currentTime;
    try {
      const g = v.out.gain, now = g.value;
      g.cancelScheduledValues(t); g.setValueAtTime(now, t); g.setTargetAtTime(0, t, s / 4);
      v.src.stop(t + s * 1.6);
    } catch (e) { /* over already */ }
  }

  /**
   * One sound. o = { buf, from, dur (seconds in the file), bus, gain, rate, pan (-1..1), at (context time), low (Hz: what lies
   * above is dulled), curve ([seconds, factor] pairs), to (a node instead of the bus) }. Returns the voice, or null.
   */
  function start(o) {
    if (!ctx || !o.buf) return null;
    const bus = voices[o.bus] ? o.bus : 'match', set = voices[bus], t = Math.max(ctx.currentTime, o.at || 0), rate = o.rate || 1, dur = o.dur / rate;
    if (set.size >= VOICES[bus]) { let first = null; for (const v of set) if (!v.over && (!first || v.until < first.until)) first = v; if (first) end(first); }
    const src = ctx.createBufferSource(), out = ctx.createGain();
    src.buffer = o.buf; src.playbackRate.value = rate;
    let node = src;
    if (o.low && o.low < ctx.sampleRate * 0.45) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.low; f.Q.value = 0.5; node.connect(f); node = f; }
    node.connect(out); node = out;
    // every sound goes through a panner, so that one from the middle is as loud as one from the side
    const loud = ctx.createStereoPanner ? o.gain : o.gain * Math.SQRT1_2;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan || 0)); node.connect(p); node = p; }
    node.connect(o.to || N[bus] || N.crowd);
    if (o.curve) {
      out.gain.setValueAtTime(o.curve[0][1] * loud, t);
      for (const [s, k] of o.curve.slice(1)) out.gain.linearRampToValueAtTime(k * loud, t + s);
    } else out.gain.value = loud;
    const v = { src, out, until: t + dur, over: false };
    set.add(v);
    src.onended = () => { set.delete(v); try { src.disconnect(); out.disconnect(); node.disconnect(); } catch (e) { /* gone */ } };
    src.start(t, Math.max(0, o.from), o.dur);
    return v;
  }

  return {
    unlock, start, end, room, dip,
    get ctx() { return ctx; },
    /** A node of the graph, for a sound that is made here and now: 'match', 'crowd' or 'ui'. */
    bus: (k) => (N ? N[k] : null),
    time: () => (ctx ? ctx.currentTime : 0),
    /** Whether a sound asked for now is to be heard (a context that is only just waking up plays it in a moment). */
    live: () => !!ctx && on,
    switchTo(v) { v = !!v; if (v !== on) { on = v; follow(); } },
    hide(v) { v = !!v; if (v !== hidden) { hidden = v; volumes(hidden ? 0.05 : 0.15); } },
    set(bus, k) { if (level[bus] !== k) { level[bus] = k; volumes(0.03); } },
    /** How loud the songs' element stands (0..1). */
    beside(v) { if (Math.abs(v - song) > 0.005) { song = v; ceil(); } },
    count: (bus) => voices[bus].size,
    hush(bus, s = 0.25) { for (const v of [...voices[bus]]) end(v, s); },
  };
}
