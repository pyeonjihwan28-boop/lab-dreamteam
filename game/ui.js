// ui.js - the shared parts of "야간 경기 포스터" (styles: ui.css) and the settings that belong to this device.
//
// Builders are plain strings. Every text goes through esc(), so pass it raw. Only n(), nin() and l() take finished markup:
// a figure, an icon, an amt(). Nothing here knows the app; a screen reads the presses itself (id, data-act, data-k).

import { iconHTML, esc, fmt } from './components.js';
import { wordSVG } from './lettering.js';
import { SLASH } from './palette.js';
export { esc, fmt } from './components.js';
export { tabler } from './tabler.js';
export { wordSVG } from './lettering.js';

const cx = (...c) => c.filter(Boolean).join(' ');
const r2 = (v) => Math.round(v * 100) / 100;
/** Attributes from an object: true stands alone, false, null, undefined and '' are left out. */
const attr = (o) => Object.entries(o || {}).map(([k, v]) => (v === true ? ` ${k}` : v === false || v === null || v === undefined || v === '' ? '' : ` ${k}="${esc(v)}"`)).join('');

/* ------------------------------------------------------------------ signs, figures, words */

export const ic = (name, size = 22) => iconHTML(name, { size });

/** n slashes, `on` of them in the current colour, the rest in --k-off: the mark (3), picks (7), missions (3), dribble (5). */
export function steps(n = 3, on = n, { cls = '', label = '', w = 0.3, gap = 0.17, now = -1 } = {}) {
  const h = 100, W = h * w, G = h * gap, dx = h * SLASH, tot = n * W + (n - 1) * G + dx;
  let d = '';
  for (let i = 0; i < n; i++) {
    const x = i * (W + G);
    d += `<path d="M${r2(x + dx)} 0h${r2(W)}l${r2(-dx)} ${h}h${r2(-W)}z" fill="${i === now ? 'var(--k-field)' : i < on ? 'currentColor' : 'var(--k-off)'}"/>`;
  }
  return `<svg class="${cx('k-steps', cls)}" viewBox="0 0 ${r2(tot)} ${h}" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'} focusable="false">${d}</svg>`;
}

/** A figure on its own: the box is exactly its digits. */
export const n = (v, cls = '', size = '') => `<span class="${cx('k-n', cls)}"${size ? ` style="font-size:${size}"` : ''}>${v}</span>`;
/** A figure inside a line of Hangul. */
export const nin = (v) => `<span class="k-in">${v}</span>`;
/** A raw text with its figures set in the numeral face: amt('1억 8,412만'), amt('+80,000'), amt('38분'). */
export const amt = (t) => String(t ?? '').split(/([+−±]?\d[\d,.:]*)/).map((p, i) => (i % 2 ? `<span class="k-in">${p}</span>` : esc(p))).join('');
/** One line of Hangul that sits on the middle of its row. */
export const l = (t, cls = '') => `<span class="${cx('k-l', cls)}">${t}</span>`;

/** The slash meter, 0 to 1. from: where it stood before (a gain is gold, a loss red). label: what a screen reader says; without one it is decoration beside its figure. */
export function meter(v, { from = null, label = '', cls = '' } = {}) {
  const k = (x) => Math.max(0, Math.min(1, Number(x) || 0));
  const now = k(v), old = from === null ? now : k(from);
  return `<span class="${cx('k-meter', cls)}" ${label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"'}><i style="--v:${r2(Math.min(now, old) * 100) / 100}"></i>${from === null || now === old ? '' : `<i class="${now > old ? 'is-new' : 'is-lost'}" style="--from:${old};--v:${now}"></i>`}</span>`;
}

/** A count on the corner of a tile, with the words a screen reader says instead ("받을 보상 3개"). */
export const badge = (v, say) => `<span class="badge is-corner" aria-hidden="true">${esc(v)}</span><span class="sr-only">${esc(say)}</span>`;

/* ------------------------------------------------------------------ what is pressed */

const price = (v) => `<span class="k-price">${ic('coin', 20)}${n(esc(fmt(v)))}</span>`;

/**
 * A plate. kind: '' | 'primary' | 'quiet' | 'danger'. price: coins, they stand on the plate. off: true, or the reason, which
 * takes the place of the word ('코인 12,000 모자람'). busy: the word while it works ('여는 중').
 */
export function btnHTML({ label = '', kind = '', id = '', act = '', icon = '', price: cost = null, off = false, busy = '', small = false, block = false, cls = '', say = '', submit = false, attrs = {} } = {}) {
  const why = typeof off === 'string' ? off : '';
  const sign = busy ? '' : icon || (why ? 'lock' : '');
  const shown = cost !== null && !why && !busy, text = busy || why || label;
  return `<button type="${submit ? 'submit' : 'button'}" class="${esc(cx('btn', kind && `btn-${kind}`, shown && 'btn-price', small && 'btn-sm', block && 'btn-block', busy && 'is-busy', cls))}"${attr({ id, 'data-act': act, 'aria-label': say, 'aria-busy': busy ? 'true' : '', disabled: !!off || !!busy, ...attrs })}>${sign ? ic(sign, 20) : ''}${text === '' ? '' : l(amt(text))}${shown ? price(cost) : ''}</button>`;
}

/**
 * The paper key: the one next step of a screen. word: one of the drawn words (lettering.js WORDS), or label: a 900 line.
 * sub: what stands before the price ('입장료'). off: true or the reason. wait: '상대 확인 대기', the slashes run.
 */
export function keyHTML({ word = '', label = '', sub = '', price: cost = null, id = '', act = '', off = false, wait = '', cls = '', attrs = {} } = {}) {
  const why = typeof off === 'string' ? off : '';
  const text = wait || why || label;
  const right = wait ? steps(3) : off ? (why ? ic('lock', 24) : '') : `${sub || cost !== null ? `<span class="k-key-r">${sub ? l(amt(sub), 'k-sub') : ''}${cost !== null ? price(cost) : ''}</span>` : ''}${cost === null ? '<i class="k-go"></i>' : ''}`;
  return `<button type="button" class="${esc(cx('k-key', wait && 'is-wait', cls))}"${attr({ id, 'data-act': act, disabled: !!off, 'aria-disabled': wait ? 'true' : '', ...attrs })}>${text || !word ? `<b class="k-l">${amt(text || word)}</b>` : wordSVG(word)}${right}</button>`;
}

const cell = (it, on, role, mark, act) => `<button type="button" role="${role}"${attr({ id: it.id, 'data-act': act, 'data-k': it.k, [mark]: on ? 'true' : 'false', disabled: !!it.off, tabindex: on ? '0' : '-1', 'data-lab': it.lab, class: it.cls, ...it.attrs })}>${it.icon ? ic(it.icon, 20) : ''}${l(amt(it.label))}${it.sub ? l(amt(it.sub), 'k-sub') : ''}${it.n ? `<span class="badge" aria-hidden="true">${esc(it.n)}</span><span class="sr-only">${esc(it.say || `${it.n}개`)}</span>` : ''}</button>`;
const group = (items, on, role, inner, mark, { id, label, act, cls }) => {
  const list = items.filter(Boolean), open = list.some((it) => String(it.k) === String(on)) ? on : list[0] && list[0].k;
  return `<div class="${esc(cx('k-tabs', cls))}" role="${role}"${attr({ id, 'aria-label': label })}>${list.map((it) => cell(it, String(it.k) === String(open), inner, mark, act)).join('')}</div>`;
};
/** Tabs. items: [{ k, label, sub, n, say, icon, lab, off, id }]. A press carries data-act (act, 'tab') and data-k. One stop of Tab, arrow keys inside. */
export const tabsHTML = (items, on, { id = '', label = '', act = 'tab', cls = '' } = {}) => group(items, on, 'tablist', 'tab', 'aria-selected', { id, label, act, cls });
/** One of a few values, side by side (끔 / 약하게 / 보통). The same look and keys as tabs; chosen = aria-checked. */
export const choiceHTML = (items, on, { id = '', label = '', act = 'choose', cls = '' } = {}) => group(items, on, 'radiogroup', 'radio', 'aria-checked', { id, label, act, cls });

/** Marks a pressed cell of tabsHTML() or choiceHTML() as the chosen one, without drawing the group again. */
export function choose(cellEl) {
  const box = cellEl && cellEl.closest('[role="tablist"], [role="radiogroup"]');
  for (const b of box ? box.children : []) {
    b.setAttribute(b.getAttribute('role') === 'tab' ? 'aria-selected' : 'aria-checked', String(b === cellEl));
    b.tabIndex = b === cellEl ? 0 : -1;
  }
}

/** A switch with its name at the left. It is a checkbox: read .checked, listen to 'change'. */
export const switchHTML = ({ id = '', label = '', on = false, note = '', off = false, cls = '' } = {}) => `<label class="${esc(cx('switch', cls))}"><span class="switch-t">${l(amt(label))}${note ? `<small>${amt(note)}</small>` : ''}</span><input type="checkbox" role="switch"${attr({ id, checked: !!on, disabled: !!off })}></label>`;

/** A list to choose from (select-menu.js opens it). options: [[value, text], …]. Read .value, listen to 'change', like a <select>. */
export function pickHTML({ id = '', label = '', value = '', options = [], cls = '', attrs = {} } = {}) {
  const now = options.find((o) => String(o[0]) === String(value)) || options[0] || ['', ''];
  return `<button type="button" class="${esc(cx('k-field', 'k-pick', cls))}" role="combobox" aria-haspopup="listbox" aria-expanded="false"${attr({ id, 'aria-label': label ? `${label}: ${now[1]}` : '', 'data-say': label, ...attrs })} value="${esc(now[0])}" data-pick="${esc(JSON.stringify(options))}">${l(amt(now[1]))}<i class="k-caret"></i></button>`;
}

/** A line to type in. count: how many letters may stand in it (shown at the right end). */
export const fieldHTML = ({ id = '', label = '', value = '', hint = '', icon = '', max = 0, count = false, type = 'text', cls = '', attrs = {} } = {}) => `<label class="${esc(cx('k-field', cls))}">${icon ? ic(icon, 20) : ''}<input${attr({ id, type, 'aria-label': label, placeholder: hint, maxlength: max || '', autocomplete: 'off', spellcheck: 'false', ...attrs })} value="${esc(value)}">${count && max ? `<span class="k-count k-n k-dim" aria-hidden="true">${[...String(value)].length}/${max}</span>` : ''}</label>`;

/** While something works: the word on the plate changes, its width stays. Returns the way back. */
export function busy(el, word = '잠시만') {
  if (!el || el.classList.contains('is-busy')) return () => {};
  const was = el.innerHTML, off = el.disabled, w = el.getBoundingClientRect().width;
  el.style.minWidth = `${Math.ceil(w)}px`;
  el.classList.add('is-busy');
  el.setAttribute('aria-busy', 'true');
  el.disabled = true;
  el.innerHTML = l(amt(word));
  return () => { el.innerHTML = was; el.disabled = off; el.style.minWidth = ''; el.classList.remove('is-busy'); el.removeAttribute('aria-busy'); };
}

/* ------------------------------------------------------------------ facts */

/** One line of a list. pic, end: markup; the rest text. mine: green; on: chosen (paper); act: the whole line is pressed. */
export function rowHTML({ rank = '', pic = '', name = '', note = '', figure = '', end = '', mine = false, on = false, act = '', id = '', cls = '', attrs = {} } = {}) {
  const c = cx('k-row', mine && 'on-green', on && 'on-paper', act && 'is-press', cls);
  const inner = `${rank !== '' ? n(esc(rank), 'k-rank') : ''}${pic}<span class="k-grow">${l(esc(name), 'k-name')}${note ? l(amt(note), 'k-note') : ''}</span>${figure !== '' ? n(esc(figure)) : ''}${end}`;
  return act ? `<button type="button" class="${esc(c)}"${attr({ id, 'data-act': act, 'aria-pressed': on ? 'true' : '', ...attrs })}>${inner}</button>` : `<div class="${esc(c)}"${attr({ id, ...attrs })}>${inner}</div>`;
}

const signed = (v) => (v > 0 ? `+${fmt(v)}` : v < 0 ? `−${fmt(-v)}` : '0');
const inkOf = (v) => (v > 0 ? 'k-plus' : v < 0 ? 'k-minus' : 'k-zero');
/**
 * Win, draw and loss side by side instead of a paragraph. rows: [{ word: '승', p: 75, coins: 40000, trophies: 80000 }, …];
 * say(trophies) writes a trophy figure (league.js trophyText).
 */
export const outHTML = (rows, { say = fmt, cls = '' } = {}) => `<div class="${esc(cx('k-out', cls))}">${rows.map((r) => `<div><span class="k-out-h">${l(esc(r.word))}${r.p === undefined ? '' : l(amt(`${r.p}%`), 'k-dim')}</span>${r.coins === undefined ? '' : `<span>${ic('coin', 18)}${n(esc(signed(r.coins)), inkOf(r.coins))}</span>`}${r.trophies === undefined ? '' : `<span>${ic('trophy', 18)}${l(amt(`${r.trophies > 0 ? '+' : r.trophies < 0 ? '−' : ''}${say(Math.abs(r.trophies))}`), inkOf(r.trophies))}</span>`}</div>`).join('')}</div>`;

/** Chances as lines: [{ name, p, pic, note, on }], p in per cent. The meter is measured against the largest chance. */
export function oddsHTML(rows, { digits = 1, cls = '' } = {}) {
  const top = Math.max(...rows.map((r) => Number(r.p) || 0), 0.0001);
  return `<ul class="${esc(cx('k-odds', cls))}">${rows.map((r) => `<li class="${r.on ? 'is-on' : ''}">${r.pic || ''}${l(amt(r.name))}${meter((Number(r.p) || 0) / top)}${n(`${esc((Number(r.p) || 0).toFixed(digits))}<i class="of">%</i>`)}${r.note ? l(amt(r.note), 'k-note') : ''}</li>`).join('')}</ul>`;
}

/* ------------------------------------------------------------------ empty, waiting, failed */

/** Nothing here yet: halftone, one line, where it comes from, one button. key: a btnHTML() argument. */
export const emptyHTML = ({ title = '', line = '', key = null, cls = '' } = {}) => `<div class="${esc(cx('k-half', 'k-empty', cls))}"><b class="k-title">${amt(title)}</b>${line ? `<p class="k-text">${amt(line)}</p>` : ''}${key ? btnHTML(key) : ''}</div>`;

/** Under way: three slashes light one after another. It stays unseen for the first 400 ms, so a quick answer does not flicker. */
export const waitHTML = (word = '불러오는 중', { cls = '' } = {}) => `<div class="${esc(cx('k-wait', cls))}" role="status">${steps(3)}<span class="k-l">${amt(word)}</span></div>`;

/**
 * Something did not work: what, one line on what stays or what to do, the way on (key) and the way out (quiet), both btnHTML()
 * arguments. detail: what the machine said; it stands folded behind 자세히, so a player can pass it on.
 */
export const failHTML = ({ title = '', line = '', key = null, quiet = null, detail = '', cls = '' } = {}) => `<div class="${esc(cx('k-fail', cls))}" role="alert"><b class="k-title">${amt(title)}</b>${line ? `<p class="k-text">${amt(line)}</p>` : ''}${detail ? `<details class="k-more"><summary>${l('자세히')}</summary><p class="k-raw">${esc(detail)}</p></details>` : ''}${key || quiet ? `<div class="k-acts">${quiet ? btnHTML({ kind: 'quiet', ...quiet }) : ''}${key ? btnHTML({ kind: 'primary', ...key }) : ''}</div>` : ''}</div>`;
/**
 * ... the one everybody meets: no connection. again: the btnHTML() argument of 다시 연결. what: the first line. line: what the player
 * can do and what happens by itself, only what is true of that screen ('15초마다 다시 시도', '연결되면 바로 열림').
 */
export const offlineHTML = ({ what = '연결 안 됨', line = '인터넷 연결 확인', again = null, quiet = null, detail = '', cls = '' } = {}) => failHTML({ title: what, line, key: again ? { label: '다시 연결', ...again } : null, quiet, detail, cls: cx('is-off', cls) });

/* ------------------------------------------------------------------ the talk between two players */

/** 마이크 and 상대 소리 of a match between two people: two plates with a sign and three slashes for the level. No words here, the words are their names (aria-label). */
export const voice = ({ mic = false, spk = true, lv = [0, 0] } = {}) => `<div class="k-voice" id="lv-voice" role="group" aria-label="음성">${[['lv-mic', 'mic', mic, 'mic', 'mic-off', ['마이크 켜기', '마이크 켜짐'], lv[0]], ['lv-spk', 'spk', spk, 'sound', 'mute', ['상대 소리 꺼짐', '상대 소리 켜짐'], lv[1]]].map(([id, act, on, a, b, t, v]) => `<button type="button" id="${id}" data-act="${act}" aria-pressed="${on}" aria-label="${t[+on]}">${ic(on ? a : b, 22)}${steps(3, on ? v : 0)}</button>`).join('')}</div>`;

/* ------------------------------------------------------------------ keys inside a group */

const GROUP = '[role="tablist"], [role="radiogroup"], [data-arrows]';
const MEMBER = 'button:not(:disabled), a[href], [role="tab"], [role="radio"]';
const DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const litTo = (el) => { const lo = Number(el.min) || 0, hi = el.max === '' ? 100 : Number(el.max); el.style.setProperty('--at', `${r2(((Number(el.value) - lo) / (hi - lo || 1)) * 100)}%`); };
/** Lights the track of every slider in `root` up to its knob. The shell does it for screens and dialogs; call it after sliders of your own came in later or were set by a script. */
export const paintRanges = (root = document) => { for (const el of root.querySelectorAll('input[type="range"]')) litTo(el); };

/**
 * One listener for the whole game: tabs, choices and every [data-arrows] block (tiles of a column, a grid of cards) are one stop
 * of Tab each, and the arrow keys walk inside, by where things stand on the screen. Tabs and choices are pressed on the way.
 */
export function installKeys(doc) {
  const membersOf = (box) => [...box.querySelectorAll(MEMBER)].filter((el) => el.closest(GROUP) === box && el.getClientRects().length);
  // what follows the hand by itself: the lit part of a slider, the count of a field
  doc.addEventListener('input', (e) => {
    const el = e.target;
    if (el.type === 'range') litTo(el);
    const c = el.maxLength > 0 && el.closest('.k-field') ? el.closest('.k-field').querySelector('.k-count') : null;
    if (c) c.textContent = `${[...el.value].length}/${el.maxLength}`;
  });
  doc.addEventListener('focusin', (e) => {
    const el = e.target, box = el && el.closest ? el.closest('[data-arrows]') : null;
    if (!box || !el.matches(MEMBER)) return;
    for (const m of box.querySelectorAll(MEMBER)) if (m.closest(GROUP) === box) m.tabIndex = m === el ? 0 : -1;
  });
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
    if (best.matches('[role="tab"], [role="radio"]')) best.click();
  });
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
/** <html data-text="2" data-still data-pad="2" data-left>: what the style sheets read. index.html does the first two before the first picture. */
export function applyDevice(root = document.documentElement) {
  const d = device(), put = (k, v) => { if (v) root.dataset[k] = v === true ? '' : String(v); else delete root.dataset[k]; };
  put('text', d.text > 1 && d.text); put('still', d.still); put('pad', d.pad > 1 && d.pad); put('left', d.left);
}
/** How hard a match may shake the picture: 0, 0.5 or 1. 끔 in the save (settings.shake, the pause screen) still means 끔. */
export const shakeOf = (save) => (save && save.settings && save.settings.shake === false ? 0 : device().shake === 'weak' ? 0.5 : 1);
