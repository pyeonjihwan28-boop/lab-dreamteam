// ui-sound.js — UI sounds for 연구실 드림팀: a soft tick when the mouse enters a control, and an
// automatic press sound for controls whose own handlers stay silent. Goes with the hover-grow
// effects in fx.css.
//
// No imports: app.js injects everything, so this module runs alone in tests and bundles with
// tools/build-single.mjs (only `export function` / `export const` here).
//   voices(tone, noise)  five extra synth voices for app.js's SFX table (hover, press, pay, open,
//                        toggle), built only from app.js's own tone() and noise() helpers.
//   installUiSounds(o)   listeners on the document (capture phase, passive). Returns uninstall().
//   markPlayed()         app.js's sfx() calls it on every request, so a click whose handler already
//                        played something never gets a second, automatic sound.
//
// Platform rules (SPEC §2): this module never creates or resumes an AudioContext; it only calls the
// injected play(). A hover sound needs unlocked() (the context already exists and runs because the
// player clicked once), so nothing sounds before the first gesture. An automatic press is played
// only right after a real click or key press (a user gesture). Every path is wrapped in try/catch:
// sound is optional and must never break the game. Nothing here loops: the only timers are one-shot
// (the press decision, one late hover tick), and uninstall() clears them.

/**
 * Controls that make UI sounds (hover tick, automatic press). Every game control is a real
 * <button> (SPEC §2: CTA, lobby tiles, cards, chips, dialog buttons); toggles and segmented options
 * are labels that wrap a checkbox or radio (any such label counts, these classes are listed to match
 * the CSS). Pitch slots count only when they do something, as in fx.css: a glowing open slot or a
 * placed player (an empty slot that is not lit ignores clicks). Keep in step with fx.css.
 */
export const UI_SOUND_SELECTOR = [
  'button:not(.slot)',
  'button.slot.is-hl',
  'button.slot.is-filled',
  'a.btn',
  'summary',
  'input[type="button"]',
  'input[type="submit"]',
  'input[type="reset"]',
  'input[type="image"]',
  'input[type="checkbox"]',
  'input[type="radio"]',
  'label.switch',
  '.seg > label',
  '.mt-seg-opt',
  '.cup-rep',
  '[role="button"]',
  '[role="tab"]',
  '[role="switch"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="option"]',
].join(', ');

/**
 * No hover tick for these (a click still follows the press rule): the controls fx.css leaves
 * without a hover look because they are mid-animation or not a target right now - a draft card
 * still face down, one fading out (reroll) or flying to the pitch, and a placed player while a
 * picked card waits for a glowing slot.
 */
export const UI_SOUND_NO_HOVER = [
  'button.dr-card:not(.is-revealed)',
  '.dr-cs.is-out button',
  '.dr-cs.is-flying button',
  '.is-choosing > .pitch > button.slot.is-filled',
].join(', ');

/**
 * No UI sound at all inside these: explicit opt-outs, and whatever claude.ai appends to
 * <claude-header> after our tools (Share / Comment / People are not the game's controls).
 */
export const UI_SOUND_SKIP = '[data-ui-sound="off"], claude-header > :not(#btn-home):not(#hdr-tools)';

/**
 * No automatic press for these (the hover tick still plays): the sound toggles. Turning sound off
 * must be silent, and turning it on already plays app.js's own click.
 */
export const UI_SOUND_NO_PRESS = '#btn-sound, #set-sound, [data-ui-sound="no-press"]';

/**
 * Controls whose own handler plays its sound late, after an animation, so an automatic press would
 * come first and double it (draft.js: a reroll fades the old cards out and plays 'spin' 60-170 ms
 * later; picking a card or a glowing slot plays 'place' when the card lands, ~420 ms). No automatic
 * press for them while motion is allowed. Under prefers-reduced-motion the game skips those
 * animations (it plays at once, or nothing for a reroll), so the usual press rule applies.
 */
export const UI_SOUND_LATE = '#dr-reroll, #dr-cards button.dr-card, #dr-pitch button.slot.is-hl, [data-ui-sound="late"]';

/** At most one hover sound per this many ms, across all controls (longer while sweeping, see below). */
export const HOVER_GAP_MS = 90;

// Sweeping the mouse across a grid (the 도감 cards, the lobby tiles) enters a control every few tens
// of ms. Each control entry adds 1 to `heat`, which decays with this time constant; from the third
// quick entry on, the hover gap grows to HOVER_GAP_MS * (1 + SWEEP_STEP * min(heat - 2, SWEEP_CAP)),
// so a long sweep ticks about 4 times a second instead of 11, while moving from one control to the
// next keeps the plain 90 ms gap. A control entered too soon ticks late, once the gap allows, if
// the pointer is still on it: the control a sweep lands on is always heard.
const SWEEP_MS = 300;
const SWEEP_STEP = 0.5;
const SWEEP_CAP = 3;
const REPEAT_MS = 150; // a keyboard click this soon after an auto-repeated key press is a held key
const CLOSE_WAIT_MS = 200; // longest wait for the close event of a dialog the click just closed

const FINE_HOVER = '(hover: hover) and (pointer: fine)';
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
const TOGGLE_ROLES = /^(switch|checkbox|radio|menuitemcheckbox|menuitemradio)$/;
const BUTTON_INPUTS = /^(button|submit|reset|image)$/;
// Elements that turn Enter / Space into a click by themselves (the click listener handles those).
const NATIVE_KEYS = /^(BUTTON|INPUT|SELECT|TEXTAREA|A|SUMMARY|LABEL|OPTION)$/;

let played = 0; // bumped by markPlayed() for every sound the game itself asks for
let selfDepth = 0; // > 0 while this module is calling play(), so its own sounds are not counted
const installs = new WeakMap(); // root -> uninstall, so a second install replaces the first

/**
 * Call from app.js sfx() on every request (first line inside its try). Lets the automatic press
 * tell whether a click handler already played a sound. Never throws.
 */
export function markPlayed() {
  if (selfDepth > 0) return;
  played += 1;
}

/**
 * New voices for app.js's SFX table: Object.assign(SFX, voices(tone, noise)). Each takes the start
 * time t (AudioContext seconds) like the existing voices, uses only tone() / noise() with their
 * options, and is shorter than 0.35 s. None reuses the pitches of an existing jingle.
 * Measured (tests/ui_sound_check.py, A-weighted): hover about 11 dB under 'click'; press, open and
 * toggle 1.5-3.5 dB under it; pay about 4 dB under 'coin'.
 * @param {(freq:number, t0:number, dur:number, o?:object) => void} tone
 * @param {(t0:number, dur:number, o?:object) => void} noise
 */
export function voices(tone, noise) {
  const T = typeof tone === 'function' ? tone : () => {};
  const N = typeof noise === 'function' ? noise : () => {};
  return {
    // The pointer enters a control: a tiny glassy tick that glides up, far quieter than 'click'.
    hover: (t) => {
      T(1760, t, 0.032, { type: 'sine', vol: 0.065, to: 2093, attack: 0.002 });
    },
    // Automatic sound for a control with none of its own: a soft, low "tock" (a quick falling thump
    // with a narrow wooden tap), lower and rounder than 'click' and unlike 'place', which rises.
    press: (t) => {
      T(260, t, 0.05, { type: 'sine', vol: 0.45, to: 150, attack: 0.002 });
      N(t, 0.02, { vol: 0.08, freq: 1500, q: 2.5 });
    },
    // Coins leaving (the per-spin cost): the mirror of 'coin' (which rises B5 -> E6), two short
    // falling notes E6 -> B5 with a small droop at the end.
    pay: (t) => {
      T(1319, t, 0.05, { type: 'square', vol: 0.13 });
      T(988, t + 0.055, 0.14, { type: 'square', vol: 0.13, to: 880 });
    },
    // A dialog or panel opens: a short airy whoosh with a soft pop where it lands (B4 -> F#5, off
    // the notes 'reveal' and 'click' use).
    open: (t) => {
      N(t, 0.15, { vol: 0.15, freq: 600, to: 2400, q: 1 });
      T(494, t + 0.07, 0.08, { type: 'sine', vol: 0.22, to: 740 });
    },
    // A switch, checkbox or radio: a small mechanical click and a quick double tick D6 -> F#6
    // (not the C6 -> G6 that ends 'buy').
    toggle: (t) => {
      N(t, 0.018, { vol: 0.07, freq: 3800, q: 1.6 });
      T(1175, t, 0.024, { type: 'triangle', vol: 0.28 });
      T(1480, t + 0.045, 0.03, { type: 'triangle', vol: 0.23 });
    },
  };
}

/* ------------------------------------------------------------------ helpers (never throw) */

function truthy(fn) {
  try { return !!fn(); } catch (err) { return false; }
}

function isSelector(sel) {
  if (typeof sel !== 'string' || !sel.trim()) return false;
  try {
    document.createElement('div').matches(sel);
    return true;
  } catch (err) {
    return false;
  }
}

// The given selector if it parses, else the default if that parses (an older engine may not know a
// default's syntax), else '' (matches nothing).
function validSelector(sel, fallback) {
  if (isSelector(sel)) return sel;
  return isSelector(fallback) ? fallback : '';
}

function isToggleInput(el) {
  return !!el && el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio');
}

// Checkboxes, radios and switches get 'toggle'. Buttons with aria-pressed do not: in this game that
// marks a current choice (the formation picker, a selected card) and clicking it commits.
function isToggle(el) {
  if (isToggleInput(el)) return true;
  return TOGGLE_ROLES.test((el.getAttribute('role') || '').trim().toLowerCase());
}

// Typing or picking from a list: never a sound.
function isTextual(el) {
  const tag = el.tagName;
  if (tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'OPTION' || tag === 'OPTGROUP') return true;
  if (tag === 'INPUT') return !isToggleInput(el) && !BUTTON_INPUTS.test(el.type || '');
  return !!el.isContentEditable;
}

function labelControl(label) {
  try { return label.control || null; } catch (err) { return null; }
}

/**
 * The control an event target belongs to: { el, control, toggle } or null.
 * el is the element the player sees (a label that wraps its input counts as the control, so the
 * label and its input are one thing for hover); control is the form control behind it, if any.
 */
function resolve(node, sel, pick) {
  const el = node && node.nodeType === 1 ? node : node && node.parentElement;
  if (!el || typeof el.closest !== 'function') return null;
  if (isTextual(el) || el.closest('select, textarea')) return null;
  let hit = el.closest(pick);
  while (hit) {
    if (hit.tagName === 'LABEL') {
      const c = labelControl(hit);
      if (c) {
        if (isToggleInput(c)) return { el: hit, control: c, toggle: true };
        if (c.tagName === 'INPUT' && BUTTON_INPUTS.test(c.type || '')) return { el: hit, control: c, toggle: false };
        return null; // the label of a text field, select or button: its own control speaks for it
      }
      if (hit.matches(sel)) return { el: hit, control: null, toggle: isToggle(hit) };
    } else if (hit.tagName === 'INPUT') {
      const lab = hit.closest('label');
      const face = lab && labelControl(lab) === hit ? lab : hit;
      return { el: face, control: hit, toggle: isToggleInput(hit) };
    } else {
      return { el: hit, control: null, toggle: isToggle(hit) };
    }
    hit = hit.parentElement ? hit.parentElement.closest(pick) : null;
  }
  return null;
}

function isDisabled(hit) {
  for (const x of [hit.el, hit.control]) {
    if (!x) continue;
    if (x.disabled === true) return true;
    try { if (x.matches(':disabled')) return true; } catch (err) { /* old engines */ }
    if (x.closest('[aria-disabled="true"], [inert]')) return true;
  }
  return false;
}

function within(hit, sel) {
  if (!sel) return false;
  return !!(hit.el.closest(sel) || (hit.control && hit.control.closest(sel)));
}

function media(win, query) {
  try { return win && typeof win.matchMedia === 'function' ? win.matchMedia(query) : null; } catch (err) { return null; }
}

function ms() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

/* ------------------------------------------------------------------ install */

/**
 * Hover and press sounds for every control under root. Returns uninstall() (idempotent).
 *   play(name)   plays a voice (app.js sfx, which calls markPlayed itself)
 *   enabled()    the sound setting is on
 *   unlocked()   the AudioContext exists and runs (the player has clicked once)
 *   selector     what counts as a control (default UI_SOUND_SELECTOR)
 *   now()        ms clock for the hover gap (default performance.now)
 *   skip, noPress, late, noHover, gap   override UI_SOUND_SKIP, UI_SOUND_NO_PRESS, UI_SOUND_LATE,
 *                UI_SOUND_NO_HOVER, HOVER_GAP_MS
 *
 * Hover: a mouse (or hovering pen) entering a control plays 'hover' once per entry (moving between
 * its children does not count), only when unlocked() and enabled(), never for disabled or
 * aria-disabled controls, never on touch, never when the control came under a still pointer
 * (scrolling, a re-render, a dialog opening), and at most once per `gap` ms (more while sweeping).
 * Click: after the whole click has been handled (two setTimeout 0 hops; for a click that closed its
 * <dialog>, after the dialog's close event and the code awaiting it), if the game played no sound
 * for it, play 'press' ('toggle' for checkboxes, radios and switches). Enter / Space on a native
 * control arrive as clicks; on a non-native one ([role=button] etc.) the keydown counts. A held key
 * plays once. Text fields, selects and the sound toggles stay silent; nothing plays while enabled()
 * is false.
 */
export function installUiSounds({
  root = typeof document !== 'undefined' ? document : null,
  play,
  enabled = () => true,
  unlocked = () => false,
  selector,
  now,
  skip,
  noPress,
  late,
  noHover,
  gap = HOVER_GAP_MS,
} = {}) {
  const noop = () => {};
  try {
    if (!root || typeof root.addEventListener !== 'function' || typeof play !== 'function') return noop;
    try { const prev = installs.get(root); if (prev) prev(); } catch (err) { /* ignore */ }

    const sel = validSelector(selector, UI_SOUND_SELECTOR);
    const pick = `${sel}, label`;
    const skipSel = validSelector(skip, UI_SOUND_SKIP);
    const quietSel = validSelector(noPress, UI_SOUND_NO_PRESS);
    const lateSel = validSelector(late, UI_SOUND_LATE);
    const noHoverSel = validSelector(noHover, UI_SOUND_NO_HOVER);
    const minGap = Number.isFinite(gap) && gap >= 0 ? gap : HOVER_GAP_MS;
    const clock = typeof now === 'function' ? now : ms;
    const doc = root.nodeType === 9 ? root : root.ownerDocument || document;
    const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
    const fine = media(win, FINE_HOVER);
    const still = media(win, REDUCED_MOTION);

    let dead = false;
    let current = null; // the control the mouse is inside (set on enter, cleared on leave)
    let hasLast = false; // lastX / lastY: client position of the latest mouse / pen move or press
    let lastX = 0;
    let lastY = 0;
    let lastHover = -Infinity; // clock() of the latest hover tick
    let lastEntry = -Infinity; // clock() of the latest control entry (for the sweep heat)
    let heat = 0;
    let deferred = null; // a control entered too soon after a tick: it ticks later if still hovered
    let deferTimer = 0;
    let repeatAt = -Infinity; // ms() of the latest auto-repeated keydown (a held key)
    let pending = null; // the latest click whose press is not decided yet

    const say = (name) => {
      selfDepth += 1;
      try { play(name); } catch (err) { /* sound is optional */ } finally { selfDepth -= 1; }
    };

    /* ----- hover ----- */

    const hoverable = (e) => {
      const type = e.pointerType;
      if (!e.isTrusted || type === 'touch' || e.buttons) return false;
      if (fine) return !!fine.matches;
      return type === 'mouse' || type === 'pen';
    };

    // The control slid under a pointer that did not move into it (scroll, re-render, dialog): the
    // pointer's previous position is already over the control.
    const cameUnder = (t) => {
      if (!hasLast) return false;
      let at = null;
      try { at = doc.elementFromPoint(lastX, lastY); } catch (err) { at = null; }
      return !!at && (at === t || t.contains(at));
    };

    // Still worth a tick right now? (shared by the entry and the late tick)
    const tickable = (t, hit) => {
      if (!hit || hit.el !== t) return false;
      if (within(hit, skipSel) || within(hit, noHoverSel) || isDisabled(hit)) return false;
      return truthy(unlocked) && truthy(enabled);
    };

    const tick = (n) => {
      deferred = null;
      if (deferTimer) { clearTimeout(deferTimer); deferTimer = 0; }
      lastHover = n;
      say('hover');
    };

    const onDeferred = () => {
      deferTimer = 0;
      try {
        const t = deferred;
        deferred = null;
        if (dead || !t || t !== current || !t.isConnected) return;
        if (!tickable(t, resolve(t, sel, pick))) return;
        const n = Number(clock());
        tick(Number.isFinite(n) ? n : lastHover);
      } catch (err) { /* sound is optional */ }
    };

    const onEnter = (e) => {
      try {
        if (dead || !hoverable(e)) return;
        const t = e.target;
        if (!t || t.nodeType !== 1) return;
        if (current && !current.isConnected) current = null; // re-rendered away: no leave event
        const hit = resolve(t, sel, pick);
        if (!hit || hit.el !== t || current === t) return;
        current = t;
        if (cameUnder(t) || !tickable(t, hit)) return;
        const n = Number(clock());
        if (!Number.isFinite(n)) return;
        heat = heat * Math.exp(-Math.max(0, n - lastEntry) / SWEEP_MS) + 1;
        lastEntry = n;
        const wait = lastHover + minGap * (1 + SWEEP_STEP * Math.min(Math.max(heat - 2, 0), SWEEP_CAP)) - n;
        if (wait <= 0) { tick(n); return; }
        deferred = t; // too soon: tick once the gap allows, if the pointer is still on it
        if (deferTimer) clearTimeout(deferTimer);
        deferTimer = setTimeout(onDeferred, Math.min(wait, minGap * (1 + SWEEP_STEP * SWEEP_CAP)));
      } catch (err) { /* sound is optional */ }
    };

    const onLeave = (e) => {
      try {
        if (e.target === current) current = null;
        // Leaving the window (or the frame): the next entry is a real one wherever it lands.
        if (!e.relatedTarget && e.target === doc.documentElement && e.pointerType !== 'touch') {
          hasLast = false;
          current = null;
        }
      } catch (err) { /* ignore */ }
    };

    const onMove = (e) => {
      try {
        if (e.pointerType === 'touch') return;
        lastX = e.clientX;
        lastY = e.clientY;
        hasLast = true;
      } catch (err) { /* ignore */ }
    };

    // A press makes a late hover tick pointless (it would sound after the click's own sound).
    const onDown = (e) => {
      deferred = null;
      if (deferTimer) { clearTimeout(deferTimer); deferTimer = 0; }
      onMove(e);
    };

    /* ----- press ----- */

    // One decision per click: { toggle, base, fresh, timer, dlg, onClose, closed, waiting, done }.
    const settle = (p) => {
      p.done = true;
      if (p.timer) { clearTimeout(p.timer); p.timer = 0; }
      if (p.dlg && p.onClose) {
        try { p.dlg.removeEventListener('close', p.onClose); } catch (err) { /* ignore */ }
      }
      p.dlg = null;
      p.onClose = null;
      if (pending === p) pending = null;
    };

    const finish = (p) => {
      if (!p || p.done) return;
      settle(p);
      try {
        if (dead) return;
        if (played !== p.base) return; // the game's own handler made a sound for this click
        if (!truthy(enabled)) return;
        say(p.toggle ? 'toggle' : 'press');
      } catch (err) { /* sound is optional */ }
    };

    const decide = (p) => {
      p.timer = 0;
      if (dead || p.done) return;
      try {
        // The click closed its dialog. The dialog's close event, and the code that awaits the
        // dialog (it may play 'buy' or 'place'), come in a later task: decide after them.
        if (p.dlg && !p.closed && !p.dlg.open) {
          p.waiting = true;
          p.timer = setTimeout(() => finish(p), CLOSE_WAIT_MS);
          return;
        }
      } catch (err) { /* decide now */ }
      finish(p);
    };

    const queue = (hit, trusted) => {
      const prev = pending;
      if (prev && prev.fresh) { // same task (a label forwarding its click to the input): one decision
        if (hit.toggle) prev.toggle = true;
        return;
      }
      if (!trusted) return;
      if (within(hit, skipSel) || within(hit, quietSel) || isDisabled(hit)) return;
      if (within(hit, lateSel) && !(still && still.matches)) return;
      if (prev) finish(prev); // an older click still waiting for its dialog to close: settle it now
      const p = { toggle: hit.toggle, base: played, fresh: true, timer: 0, dlg: null, onClose: null, closed: false, waiting: false, done: false };
      const dlg = hit.el.closest('dialog');
      if (dlg && dlg.open) {
        p.dlg = dlg;
        p.onClose = () => {
          p.closed = true;
          if (p.waiting && !p.done && !dead) {
            if (p.timer) clearTimeout(p.timer);
            p.timer = setTimeout(() => finish(p), 0); // one more hop for what the awaiting code defers
          }
        };
        dlg.addEventListener('close', p.onClose);
      }
      pending = p;
      // Decide after the whole dispatch (label forwarding, change/input events, microtasks) and one
      // more task, so a handler that defers its own sound with setTimeout(0) is still seen.
      p.timer = setTimeout(() => {
        p.fresh = false;
        p.timer = dead || p.done ? 0 : setTimeout(() => decide(p), 0);
      }, 0);
    };

    const onClick = (e) => {
      try {
        if (dead) return;
        // Enter held down clicks a button again on every auto-repeat, and a held arrow key walks a
        // radio group: only the first press counts.
        if (e.detail === 0 && ms() - repeatAt < REPEAT_MS) return;
        const hit = resolve(e.target, sel, pick);
        if (hit) queue(hit, e.isTrusted);
      } catch (err) { /* sound is optional */ }
    };

    const onKey = (e) => {
      try {
        if (dead) return;
        repeatAt = e.repeat ? ms() : -Infinity;
        const k = e.key;
        if (k !== 'Enter' && k !== ' ' && k !== 'Spacebar') return;
        if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
        const t = e.target;
        if (!t || t.nodeType !== 1 || t.isContentEditable) return;
        if (NATIVE_KEYS.test(t.tagName) && (t.tagName !== 'A' || t.hasAttribute('href'))) return;
        const hit = resolve(t, sel, pick);
        if (hit && hit.el === t) queue(hit, e.isTrusted);
      } catch (err) { /* sound is optional */ }
    };

    // Space clicks on key-up, after its own auto-repeats: that click is the one press.
    const onKeyUp = () => { repeatAt = -Infinity; };

    const listeners = [
      ['pointerenter', onEnter],
      ['pointerleave', onLeave],
      ['pointermove', onMove],
      ['pointerdown', onDown],
      ['click', onClick],
      ['keydown', onKey],
      ['keyup', onKeyUp],
    ];
    const opts = { capture: true, passive: true };
    for (const [type, fn] of listeners) {
      try { root.addEventListener(type, fn, opts); } catch (err) { /* ignore */ }
    }

    const uninstall = () => {
      if (dead) return;
      dead = true;
      for (const [type, fn] of listeners) {
        try { root.removeEventListener(type, fn, true); } catch (err) { /* ignore */ }
      }
      try { if (deferTimer) clearTimeout(deferTimer); } catch (err) { /* ignore */ }
      try { if (pending) settle(pending); } catch (err) { /* ignore */ }
      deferTimer = 0;
      pending = null;
      deferred = null;
      current = null;
      try { if (installs.get(root) === uninstall) installs.delete(root); } catch (err) { /* ignore */ }
    };
    try { installs.set(root, uninstall); } catch (err) { /* ignore */ }
    return uninstall;
  } catch (err) {
    return noop;
  }
}
