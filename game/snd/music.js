// snd/music.js - the songs' fader. bgm.js chooses the songs and plays them on one <audio> element, as it always did. It is given
// the window made here, whose Audio is that element with a hand on the fader: a song that is stopped, changed or switched off
// fades out first, one that goes on fades in. How loud it is: the level bgm.js sets (the owner's own, BGM_VOLUME) x the player's
// slider x how far it steps back for a match.
//
//   createDeck(win) -> { win, volume(k), back(k, seconds), level(), unlock() }

const OUT = 0.28, IN = 0.4, START = 0.03;   // seconds: a song stops, goes on, begins at its beginning
const STEP = 10;                            // ms between two moves of the fader

export function createDeck(win, { moved = () => {} } = {}) {
  let el = null, base = 0.26, slider = 1, to = 1, now = 1, tau = 0.3;    // to: how far back it is to step, now: how far it has
  let want = false, going = 0, fade = 1, rise = IN, next = null, wait = null, timer = 0, at = 0;   // going: -1 it fades out
  let fixed = null, line = null;                                          // a phone that lets no page set a song's volume: line = its own way out
  const ears = {};
  const tell = (type, e) => { for (const f of ears[type] || []) { try { f(e || { type }); } catch (err) { /* the listener's own trouble */ } } };
  const level = () => Math.min(1, Math.max(0, base * slider * now));

  function put() {
    if (!el) return;
    const v = level() * fade * fade;
    if (line) line.gain.gain.setTargetAtTime(v, line.ctx.currentTime, 0.01);
    else { try { if (Math.abs(el.volume - v) > 0.0005 || (v === 0 && el.volume)) el.volume = v; } catch (e) { /* as it is */ } }
    moved(want ? level() : 0);
  }
  function step() {
    const t = win.performance.now(), dt = Math.min(1.2, (t - at) / 1000);
    at = t;
    now += (to - now) * (1 - Math.exp(-dt / tau));
    if (Math.abs(to - now) < 0.002) now = to;
    fade = going < 0 ? Math.max(0, fade - dt / OUT) : Math.min(1, fade + dt / rise);
    put();
    if (going < 0 && fade <= 0) over();
    if (going < 0 || (want && (fade < 1 || now !== to))) return;
    now = to; win.clearInterval(timer); timer = 0;
  }
  const run = () => { if (!timer) { at = win.performance.now(); timer = win.setInterval(step, STEP); } };
  /** It has faded out: what was asked for meanwhile happens now. */
  function over() {
    going = 0;
    const n = next, w = wait;
    next = wait = null;
    if (n && n.src === undefined && want) { try { el.currentTime = n.at; } catch (e) { /* from where it is */ } rise = START; run(); if (w) w.ok(); return; }
    try { el.pause(); } catch (e) { /* ignore */ }
    if (n) load(n);
    if (want) { const p = begin(); if (w) p.then(w.ok, w.no); else p.catch(() => {}); } else if (w) w.ok();
  }
  function load(n) {
    if (n.loop !== undefined) el.loop = n.loop;
    if (n.src !== undefined) el.src = n.src;
    if (n.at > 0) { try { el.currentTime = n.at; } catch (e) { /* from the top */ } }
  }
  function begin() {
    let top = true;
    try { top = !(el.currentTime > 0.05); } catch (e) { /* as if from the top */ }
    fade = 0; going = 1; rise = top ? START : IN;
    put(); run(); plug();
    let p;
    try { p = el.play(); } catch (e) { p = Promise.reject(e); }
    p = p && typeof p.then === 'function' ? p : Promise.resolve();
    p.catch(() => { if (el.paused) want = false; });
    return p;
  }
  const audible = () => want && !el.paused && fade > 0.02;

  /** What bgm.js holds for its Audio element. */
  const face = {
    get paused() { return !want; },
    get volume() { return base; }, set volume(v) { base = Math.min(1, Math.max(0, Number(v) || 0)); put(); },
    get loop() { return el.loop; }, set loop(v) { if (going < 0) next = { ...next, loop: v }; else el.loop = v; },
    get preload() { return el.preload; }, set preload(v) { el.preload = v; },
    get src() { return el.src; },
    set src(v) {
      if (going < 0) next = { ...next, src: v, at: 0 };
      else if (audible()) { next = { src: v, at: 0 }; going = -1; run(); } else el.src = v;
    },
    get currentTime() { return next && next.at !== undefined ? next.at : el.currentTime; },
    set currentTime(v) {
      if (going < 0 && next) next.at = v;
      else if (audible()) { next = { at: v }; going = -1; run(); } else el.currentTime = v;
    },
    get duration() { return el.duration; }, get error() { return el.error; }, get readyState() { return el.readyState; },
    play() {
      want = true;
      if (going < 0) {
        if (next) return new Promise((ok, no) => { wait = { ok, no }; });
        going = 1; rise = IN; run(); // it was only on its way out: it comes back as it is
        Promise.resolve().then(() => tell('playing'));
        return Promise.resolve();
      }
      return begin();
    },
    pause() {
      want = false;
      if (wait) { wait.ok(); wait = null; }
      if (el.paused || going < 0) return;
      if (fade <= 0) { over(); return; }
      going = -1; run();
    },
    addEventListener(type, f) { (ears[type] = ears[type] || []).push(f); },
    removeEventListener(type, f) { ears[type] = (ears[type] || []).filter((x) => x !== f); },
  };
  function Audio() {
    if (el) return face;
    el = new win.Audio();
    for (const type of ['error', 'playing', 'ended', 'pause']) el.addEventListener(type, (e) => { if (type === 'pause' && el.paused && going >= 0) want = false; tell(type, e); });
    try { el.volume = 0.5; fixed = Math.abs(el.volume - 0.5) > 0.01; } catch (e) { fixed = true; }
    put();
    return face;
  }

  /** Where the volume of a song cannot be set (iPhone), it goes through a graph of its own: only once that is seen to run. */
  function plug() {
    if (!fixed || line || !el || !own || own.state !== 'running') return;
    try { const g = own.createGain(); g.gain.value = 0; own.createMediaElementSource(el).connect(g); g.connect(own.destination); line = { ctx: own, gain: g }; put(); } catch (e) { fixed = false; }
  }
  let own = null;
  const page = {
    Audio,
    get document() { return win.document; }, get location() { return win.location; }, get localStorage() { return win.localStorage; }, get BroadcastChannel() { return win.BroadcastChannel; },
    get fetch() { return typeof win.fetch === 'function' ? win.fetch.bind(win) : undefined; },
    addEventListener: (...a) => win.addEventListener(...a), removeEventListener: (...a) => win.removeEventListener(...a),
  };
  return {
    win: page,
    /** The player's slider, as a factor (volumes.js gainOf). */
    volume(k) { slider = k; put(); },
    /** It steps back to `k` of its level within about `seconds` (1: back to where it was). */
    back(k, seconds = 0.6) { if (k === to) return; to = k; tau = seconds / 3; run(); },
    level: () => (want ? level() : 0),
    /** At a press: only a phone that needs the way round gets a context for it. */
    unlock() {
      if (!fixed) return;
      try {
        const AC = win.AudioContext || win.webkitAudioContext;
        if (!own && AC) { own = new AC(); own.onstatechange = plug; }
        if (own && own.state !== 'running') { const p = own.resume(); if (p && p.then) p.then(plug, () => {}); } else plug();
      } catch (e) { own = null; }
    },
  };
}
