// ui.js - what every screen shares beside components.js: keys inside a group of tabs, and the settings that belong to this device.
// Looks are base.css's (.seg). Nothing here knows the app; a screen reads the presses itself (data-act, data-k).

import { esc } from './components.js';

const attr = (o) => Object.entries(o || {}).map(([k, v]) => (v === true ? ` ${k}` : v === false || v === null || v === undefined || v === '' ? '' : ` ${k}="${esc(v)}"`)).join('');

/** One of a few values, side by side (끔 / 약하게 / 보통). items: [{ k, label }]. The chosen one: aria-checked. */
export const choiceHTML = (items, on, { id = '', label = '', act = 'choose' } = {}) => `<div class="seg" role="radiogroup"${attr({ id, 'aria-label': label })}>${items.map((it) => { const me = String(it.k) === String(on); return `<button type="button" role="radio"${attr({ 'data-act': act, 'data-k': it.k, 'aria-checked': me ? 'true' : 'false', tabindex: me ? '0' : '-1' })}>${esc(it.label)}</button>`; }).join('')}</div>`;

/** Marks a pressed cell of choiceHTML() as the chosen one, without drawing the group again. */
export function choose(cellEl) {
  const box = cellEl && cellEl.closest('[role="tablist"], [role="radiogroup"]');
  for (const b of box ? box.children : []) {
    b.setAttribute(b.getAttribute('role') === 'tab' ? 'aria-selected' : 'aria-checked', String(b === cellEl));
    b.tabIndex = b === cellEl ? 0 : -1;
  }
}

/* ------------------------------------------------------------------ keys inside a group */

const GROUP = '[role="tablist"], [role="radiogroup"]';
const MEMBER = 'button:not(:disabled), a[href], [role="tab"], [role="radio"]';
const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** One listener for the whole game: the arrow keys walk inside tabs and choices, by where they stand on the screen, and press them on the way. */
export function installKeys(doc) {
  const membersOf = (box) => [...box.querySelectorAll(MEMBER)].filter((el) => el.closest(GROUP) === box && el.getClientRects().length);
  doc.addEventListener('keydown', (e) => {
    const go = DIR[e.key], el = e.target;
    if (!go || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !el || !el.closest || !el.matches(MEMBER)) return;
    const box = el.closest(GROUP);
    if (!box) return;
    const a = el.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, far = Infinity;
    for (const m of membersOf(box)) {
      if (m === el) continue;
      const b = m.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay;
      const on = dx * go[0] + dy * go[1], off = Math.abs(dx * go[1]) + Math.abs(dy * go[0]);
      if (on > 4 && on + off * 3 < far) { far = on + off * 3; best = m; }
    }
    // a single row or column also answers to the other pair of keys, and goes round at its end
    if (!best && box.matches('[role]')) {
      const all = membersOf(box), i = all.indexOf(el);
      best = all[(i + (go[0] + go[1]) + all.length) % all.length];
    }
    if (!best || best === el) return;
    e.preventDefault();
    best.focus();
    if (!best.matches('[role="tab"], [role="radio"]')) return;
    best.click();
    // a screen that draws itself again on the press: the focus goes on in the new row
    if (!best.isConnected && best.id) doc.getElementById(best.id)?.focus();
  });
}

/* ------------------------------------------------------------------ the focus stays where the player is */

const dataOf = (el) => JSON.stringify(Object.entries(el.dataset));
/** Remembers a button, so that the one drawn in its place can be found again: its id, or its data-act with all its other data. */
const mark = (el) => (el && el.matches && el.matches('button, a[href]') && (el.id || el.dataset.act) ? { el, id: el.id, act: el.dataset.act, data: dataOf(el), view: el.ownerDocument.body.dataset.view } : null);
/** When the pressed button was drawn again and nothing has the focus, its successor on the same screen gets it. (Not in a match played by
 *  hand: Space and Enter are the pass and the shot there.) */
function regain(doc, m) {
  const f = doc.activeElement;
  if (!m || (f && f !== doc.body) || m.view !== doc.body.dataset.view || m.view === 'live') return;
  const to = m.el.isConnected ? m.el : m.id ? doc.getElementById(m.id) : [...doc.querySelectorAll('[data-act]')].find((x) => x.dataset.act === m.act && dataOf(x) === m.data);
  if (to && !to.disabled && to.getClientRects().length) to.focus({ preventScroll: true });
}
/** One listener for the whole game: a press whose screen draws itself again at once does not lose the keyboard's place (tabs, filters). */
export function installFocus(doc) {
  let m = null;
  doc.addEventListener('click', (e) => { m = mark(e.target.closest && e.target.closest('button, a[href]')); }, true);
  doc.addEventListener('click', () => { const was = m; if (was) setTimeout(() => regain(doc, was), 0); });
}
/** For a dialog: called as it opens, gives what is to be called when it has gone. The browser gives the focus back only to the very same element. */
export function holdFocus(doc) {
  const m = mark(doc.activeElement);
  return () => { if (m) setTimeout(() => regain(doc, m), 0); };
}

/* ------------------------------------------------------------------ hands that still play */

const QUEUE_MS = 2000;   // so long a press may wait in the queue of a slow phone
/**
 * What comes up when a match played by hand is over takes no press at first: who taps at the whistle would press its button before
 * having seen the score. Space and Enter are dropped until they have been still for `ms`, a finger or the mouse for the first
 * `ms`; a gamepad asks for [data-calm] (live-pad.js) and says 'calm' for a press it dropped. A click made by a script goes through.
 * still: a finger or the mouse has to rest for `ms` as well. For one button that comes up where the hand is already pressing (리롤 in the
 * place of 스핀, the second press of 자동 판매): a double press, or somebody who taps while waiting, does not set it off.
 * What counts is when the finger pressed, not when the page got round to it: while a new screen is drawn for the first time a press waits in
 * the queue, and came through after the moment was over.
 */
export function calmHands(root, ms = 600, { still = false } = {}) {
  let until = performance.now() + ms;
  const more = () => { until = performance.now() + ms; };
  const drop = (e) => {
    if (e.type === 'click' ? !e.isTrusted : e.code !== 'Space' && e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
    const now = performance.now();
    if ((e.timeStamp > 0 ? Math.min(e.timeStamp, now) : now) >= until) return;
    if (still || e.type !== 'click') more();
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const kinds = ['click', 'keydown', 'keyup'];
  const look = () => {
    const left = until - performance.now();
    if (left > 0) { setTimeout(look, left); return; }
    root.removeEventListener('calm', more);
    root.removeAttribute('data-calm');
    setTimeout(() => { for (const k of kinds) root.removeEventListener(k, drop, true); }, QUEUE_MS);
  };
  for (const k of kinds) root.addEventListener(k, drop, true);
  root.addEventListener('calm', more);
  root.setAttribute('data-calm', '');
  setTimeout(look, ms);
}

/* ------------------------------------------------------------------ the settings of this device */

// They belong to the screen in front of the player, not to the account: a phone wants other buttons than the PC. The save knows
// nothing of them. Without storage they hold until the page closes.
const DEVICE_KEY = 'lab-dreamteam-device';
let dev = null;
const cleanDevice = (o) => {
  const d = o && typeof o === 'object' ? o : {};
  return Object.freeze({ text: d.text === 2 || d.text === 3 ? d.text : 1, shake: d.shake === 'off' || d.shake === 'weak' ? d.shake : 'normal', still: d.still === true, pad: d.pad === 2 ? 2 : 1, left: d.left === true });
};
/**
 * { text: 1 | 2 | 3 (글자 크기), shake: 'off' | 'weak' | 'normal' (화면 흔들림), still (움직임 줄이기), pad: 1 | 2 (터치 버튼 크기),
 *   left (왼손으로 조작) }
 */
export function device() {
  if (!dev) { let o = null; try { o = JSON.parse(window.localStorage.getItem(DEVICE_KEY)); } catch { o = null; } dev = cleanDevice(o); }
  return dev;
}
/** Changes some of them, keeps them, shows them at once and tells whoever listens (window 'ldt-device'). */
export function setDevice(patch) {
  dev = cleanDevice({ ...device(), ...patch });
  try { window.localStorage.setItem(DEVICE_KEY, JSON.stringify(dev)); } catch { /* until the page closes */ }
  applyDevice();
  try { window.dispatchEvent(new CustomEvent('ldt-device', { detail: dev })); } catch { /* nobody listens */ }
  return dev;
}
/** <html data-text="2" data-still data-pad="2" data-left>: what the style sheets read. base.css and live.css have the rules; index.html does the first two before the first picture. */
export function applyDevice(root = document.documentElement) {
  const d = device(), put = (k, v) => { if (v) root.dataset[k] = v === true ? '' : String(v); else delete root.dataset[k]; };
  put('text', d.text > 1 && d.text); put('still', d.still); put('pad', d.pad > 1 && d.pad); put('left', d.left);
}
/** How hard a match may shake the picture: 0, 0.5 or 1. 끔 in the save (settings.shake, the pause screen) still means 끔. */
export const shakeOf = (save) => (save && save.settings && save.settings.shake === false ? 0 : device().shake === 'weak' ? 0.5 : 1);
