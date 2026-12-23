// shell.js - the frame round every screen: the bar over it, the foot under it, dialogs, questions and toasts (look: ui.css and
// base.css). app.js starts it (setupShell, startFrame) and hands the rest to the screens: app.bar, app.foot, app.dialog,
// app.confirm, app.toast. Settings, songs and saves are app.js's.

import { ic, esc, amt, l, n, fmt, paintRanges } from './ui.js';

const $ = (sel, el = document) => el.querySelector(sel);
const mq = (q) => (typeof window.matchMedia === 'function' ? window.matchMedia(q) : null);
const env = { sfx() {}, still: () => false, root: () => null };

/** Once. o: { sfx(name), still() (less motion is wanted), root() (the element of the screen that is shown) }. */
export function setupShell(o) {
  Object.assign(env, o);
  const box = $('#toasts');
  if (box && typeof box.showPopover === 'function') box.setAttribute('popover', 'manual');
  // what a screen puts into the bar or the foot lies outside its own element: its handlers get the presses all the same
  for (const el of [$('#btn-back'), $('#hdr-mid'), $('#foot-links')]) {
    for (const type of ['click', 'input', 'change']) el?.addEventListener(type, (e) => {
      const root = env.root(), on = root && root[`on${type}`];
      if (typeof on === 'function') on.call(root, e);
    });
  }
  for (const q of Object.values(FOLDS)) q?.addEventListener?.('change', refold);
  const more = $('#foot-more'), links = $('#foot-links');
  if (more && links) {
    more.onclick = () => { env.sfx('click'); showLinks(!links.classList.contains('is-open')); };
    links.addEventListener('click', (e) => { if (e.target.closest('button')) showLinks(false); });
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('#foot-links, #foot-more')) showLinks(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && links.classList.contains('is-open')) { showLinks(false); more.focus(); } });
  }
  // the keyboard of a phone covers the lower part of the page and the page is not told: --k-kb is how much
  const vv = window.visualViewport;
  let kb = 0;
  const onView = () => {
    const h = vv.scale > 1.05 ? 0 : Math.round(window.innerHeight - vv.height - vv.offsetTop);
    const now = h > 80 ? h : 0;
    if (now === kb) return;
    kb = now;
    if (kb) document.documentElement.style.setProperty('--k-kb', `${kb}px`);
    else document.documentElement.style.removeProperty('--k-kb');
  };
  if (vv) { vv.addEventListener('resize', onView); vv.addEventListener('scroll', onView); }
  // iOS shows :active only on a page that listens to touches
  document.addEventListener('touchstart', () => {}, { passive: true });
}

/** New inside for `box`, only when it changed; the control that had the focus (its id, or data-act and data-k) has it again. */
function put(box, html) {
  if (!box || box.__html === html) return;
  const f = document.activeElement, had = f && f !== box && box.contains(f) ? f : null;
  const same = had && (had.id ? `#${CSS.escape(had.id)}` : had.dataset.k !== undefined ? `[data-act="${CSS.escape(had.dataset.act || '')}"][data-k="${CSS.escape(had.dataset.k)}"]` : '');
  box.__html = html;
  box.innerHTML = html;
  if (same) box.querySelector(same)?.focus({ preventScroll: true });
}

/* ------------------------------------------------------------------ bar and foot */

const TITLES = { draft: '드래프트', album: '도감', shop: '상점', records: '기록실', missions: '미션', stadium: '경기장', bestxi: '베스트 VII', trade: '거래소', profile: '프로필', friends: '친구', rank: '순위표', mail: '우편함', chat: '채팅', cup4: '온라인 토너먼트' };
// coins stand where they are spent or won, tickets where they are bought or used
const COINS = ['shop', 'stadium', 'album', 'trade', 'draft', 'cup4', 'live'];
const TICKETS = ['shop', 'draft'];
const FOLDS = { short: mq('(max-width: 900px) and (min-height: 501px) and (max-height: 720px)'), side: mq('(max-height: 500px)') };

let barNow = {}, footNow = {};

/**
 * The strap over a screen. What is left out stays as it is; every new screen starts with its own title, no middle, no arrow.
 *   title         text
 *   mid           markup between title and wallet: tabs, one figure. It may shrink to nothing, so nothing that is needed
 *   coins tickets whether the wallet shows them
 *   back          true or the words for a screen reader: an arrow before the title, for screens that were not opened from the
 *                 lobby. Its press is data-act="home". The /// always leads to the lobby
 * Presses in mid and on the arrow go to the root's own onclick / onchange / oninput. They come from outside root, so do not test
 * root.contains(e.target).
 */
export function bar(patch = {}) {
  barNow = { ...barNow, ...patch };
  const t = $('#hdr-title'), back = $('#btn-back');
  if (!t) return;
  const text = String(barNow.title || '');
  if (t.textContent !== text) t.innerHTML = l(esc(text));
  t.hidden = !text;
  if (back) { back.hidden = !barNow.back; back.setAttribute('aria-label', typeof barNow.back === 'string' ? barNow.back : '뒤로'); }
  put($('#hdr-mid'), barNow.mid || '');
  const c = $('#hdr-coins'), inv = $('#hdr-inv');
  if (c) c.hidden = !barNow.coins;
  if (inv) inv.hidden = !barNow.tickets;
  document.title = text ? `${text} · 연구실 드림팀` : '연구실 드림팀';
}

/**
 * The strap under a screen: the song, links, 랩.
 *   links   [{ id, act, label, icon, n, say }], or markup. On phones two and more fold into 더보기
 *   folds   'short' (low phones), 'side' (phones held sideways), 'both', '': where there is no room for it. Then the song line
 *           stands in the picture: songAt, or --k-song-at, -x, -y, -bg, -ink in the sheet of the screen (ui.css .is-folded)
 */
export function foot(patch = {}) {
  footNow = { ...footNow, ...patch };
  const f = $('#foot'), at = footNow.links || '';
  if (!f) return;
  put($('#foot-links'), Array.isArray(at) ? at.filter(Boolean).map((x) => `<button type="button" class="k-link"${x.id ? ` id="${esc(x.id)}"` : ''}${x.act ? ` data-act="${esc(x.act)}"` : ''}>${x.icon ? ic(x.icon, 20) : ''}${x.label ? l(amt(x.label)) : ''}${x.n ? `<span class="badge" aria-hidden="true">${esc(x.n)}</span>` : ''}${x.say ? `<span class="sr-only">${esc(x.say)}</span>` : ''}</button>`).join('') : String(at));
  if (footNow.songAt) f.style.setProperty('--k-song-at', footNow.songAt); else f.style.removeProperty('--k-song-at');
  showLinks(false);
  refold();
}
function refold() {
  const on = (k) => (footNow.folds === k || footNow.folds === 'both') && !!(FOLDS[k] && FOLDS[k].matches);
  $('#foot')?.classList.toggle('is-folded', on('short') || on('side'));
}
function showLinks(on) {
  const links = $('#foot-links');
  if (!links || links.classList.contains('is-open') === on) return;
  links.classList.toggle('is-open', on);
  $('#foot-more')?.setAttribute('aria-expanded', String(on));
  if (on) links.querySelector('button')?.focus({ preventScroll: true });
}

/** A new screen: its frame starts from what most of them want. frame: the screen lays itself out on the whole window (base.css). */
export function startFrame(id, { frame = false } = {}) {
  document.body.classList.toggle('is-frame', !!frame);
  bar({ title: TITLES[id] || '', mid: '', coins: COINS.includes(id), tickets: TICKETS.includes(id), back: false });
  foot({ links: '', folds: frame || id === 'lobby' || id === 'live' ? '' : 'side', songAt: '' });
}

/* ------------------------------------------------------------------ dialogs */

// The second click of a double click (or double tap) lands on what the first one brought up: it closed a dialog before
// anybody had seen it, or pressed its button and paid twice (F15, F22). So a new dialog takes the player's clicks only
// after it has stood for a moment, and a screen can ask whether a dialog closed just now (app.recentlyClosed).
const SETTLE_MS = 420;
let lastClose = -Infinity;
/** Whether a dialog closed within the last `ms`: a click that comes now was meant for it. */
export const recentlyClosed = (ms = 450) => performance.now() - lastClose < ms;

let seq = 0;
const finger = mq('(pointer: coarse)');

/**
 * A dialog; a promise of the value of the pressed action (null: closed), with .el and .close(value).
 *   body      markup or a node
 *   actions   [{ label, value, kind: 'primary' | 'ghost' | 'danger', id, disabled, price }], the way back first, the deed last.
 *             With a 'danger' one something is lost for good: the red deed stands left, the way back is the paper button at the
 *             right and has the focus. A lone 닫기 is left out: the X says it already
 *   size      'm' (720, a row of cells), 'l' (1080, two columns; also wide: true). Else 460. Phones: always the whole screen
 *   flush     no margin round the body
 *   onOpen(el, close)   after it is up. Focus: what onOpen chose, else the first field (not under a finger), else the main action
 */
export function dialog({ title = '', body = '', actions = [], wide = false, size = '', flush = false, cls = '', onOpen } = {}) {
  const d = document.createElement('dialog');
  const tid = `dlg-t-${++seq}`;
  const acts = (Array.isArray(actions) ? actions : []).filter(Boolean);
  let row = acts.map((a, i) => ({ a, i, kind: ['primary', 'ghost', 'danger'].includes(a.kind) ? a.kind : acts.length === 1 ? 'primary' : 'ghost' }));
  if (row.length === 1 && row[0].a.label === '닫기' && !row[0].a.id) row = [];
  const deed = row.length > 1 && row.find((x) => x.kind === 'danger');
  if (deed) {
    row = [deed, ...row.filter((x) => x !== deed)];
    row[row.length - 1].kind = 'primary';
  }
  const main = row.length > 1 ? row.filter((x) => x.kind === 'primary').pop() || null : null;
  const sz = size || (wide ? 'l' : '');
  d.className = `dlg k-dlg${sz === 'l' ? ' is-l' : sz === 'm' ? ' is-m' : ''}${cls ? ` ${cls}` : ''}`;
  d.setAttribute('aria-labelledby', tid);
  d.innerHTML = `<div class="dlg-head k-dlg-h"><h2 id="${tid}">${amt(title)}</h2><button type="button" class="dlg-x k-dlg-x" data-dlg-x aria-label="닫기">${ic('close', 24)}</button></div>`
    + `<div class="dlg-body k-dlg-b${flush ? ' is-flush' : ''}"></div>`
    + (row.length ? `<div class="dlg-actions k-dlg-a">${row.map((x) => `<button type="button" class="btn btn-${x.kind}${x === main ? ' is-main' : ''}${x.a.price !== undefined ? ' btn-price' : ''}" data-dlg-i="${x.i}"${x.a.id ? ` id="${esc(x.a.id)}"` : ''}${x.a.disabled ? ' disabled' : ''}>${l(amt(x.a.label ?? ''))}${x.a.price !== undefined ? `<span class="k-price">${ic('coin', 20)}${n(esc(fmt(x.a.price)))}</span>` : ''}</button>`).join('')}</div>` : '');
  const host = d.querySelector('.k-dlg-b');
  if (body && typeof body === 'object' && typeof body.nodeType === 'number') host.appendChild(body);
  else host.innerHTML = body == null ? '' : String(body);

  let settled = false;
  let picked = false;
  let value = null;
  let downOutside = false;
  let resolveFn = () => {};
  const p = new Promise((res) => { resolveFn = res; });
  const finish = () => {
    if (settled) return;
    settled = true;
    lastClose = performance.now();
    const v = picked ? value : d.returnValue ? d.returnValue : null;
    d.remove();
    resolveFn(v === undefined ? null : v);
  };
  const close = (v) => {
    if (settled) return;
    picked = true;
    value = v;
    try {
      if (d.open) d.close();
      else finish();
    } catch (err) {
      finish();
    }
  };
  const outside = (e) => {
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let openedAt = performance.now();
  d.addEventListener('close', finish);
  d.addEventListener('click', (e) => {
    // a click a script makes (isTrusted false: the play-through tests) is never a slip of the hand
    if (!e.isTrusted || performance.now() - openedAt >= SETTLE_MS) return;
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);
  d.addEventListener('pointerdown', (e) => { downOutside = e.target === d && outside(e); });
  d.addEventListener('click', (e) => {
    const x = e.target.closest('[data-dlg-x]');
    if (x && x.closest('dialog') === d) { close(null); return; }
    const b = e.target.closest('[data-dlg-i]');
    if (b && b.closest('dialog') === d) {
      if (b.disabled) return;
      const a = acts[Number(b.dataset.dlgI)];
      close(a ? (a.value !== undefined ? a.value : a.label) : null);
      return;
    }
    if (e.target === d && downOutside && outside(e) && !(e.detail > 1)) close(null);
  });
  document.body.appendChild(d);
  try {
    d.showModal();
  } catch (err) {
    d.setAttribute('open', '');
  }
  openedAt = performance.now();
  env.sfx('open');
  if (typeof onOpen === 'function') {
    try { onOpen(d, close); } catch (err) { console.error('[shell] dialog onOpen', err); }
  }
  paintRanges(d);
  const f = document.activeElement;
  if (d.isConnected && (!f || !d.contains(f) || f === d || f.matches('.k-dlg-x'))) {
    const field = finger && finger.matches ? null : host.querySelector('input:not([type="checkbox"], [type="radio"], [type="range"], :disabled), textarea:not(:disabled)');
    const to = host.querySelector('[autofocus]') || field || d.querySelector('.k-dlg-a > .is-main:not(:disabled)') || d.querySelector('.k-dlg-a > .btn:not(:disabled)');
    try { to?.focus({ preventScroll: true }); } catch (err) { /* the X has it */ }
  }
  p.el = d;
  p.close = close;
  return p;
}

/**
 * A question; true for the deed. danger: only when something is lost and nothing comes back for it (지우기, 포기, 나가기); a deal
 * is no danger, it shows its price instead (price: coins, body: markup in place of the text).
 */
export async function confirmDialog({ title = '확인', text = '', body = '', ok = '확인', cancel = '취소', danger = false, price, size = '' } = {}) {
  const v = await dialog({
    title,
    size,
    body: body || (text ? `<p class="dlg-text">${amt(text)}</p>` : ''),
    actions: [
      { label: cancel, kind: 'ghost', value: false },
      { label: ok, kind: danger ? 'danger' : 'primary', value: true, price },
    ],
  });
  return v === true;
}

/* ------------------------------------------------------------------ toasts */

const STAND_MS = 1200;      // one is read before the next takes its place
const T = { now: null, at: 0, t: 0, wait: [] };

/**
 * One line at the edge of the screen. kind: 'good' (done), 'gold' (received), 'bad' (failed), 'info'. A new one takes the place of
 * the one that stands, at the earliest when that has stood for STAND_MS.
 */
export function toast(text, { kind = 'info', icon = '' } = {}) {
  const box = $('#toasts');
  if (!box) return;
  const k = ['good', 'bad', 'gold'].includes(kind) ? kind : 'info';
  const el = document.createElement('div');
  el.className = `toast toast-${k} k-toast`;
  el.hidden = true;
  el.innerHTML = `<i class="k-lamp is-${k === 'good' && /^(coin|gift|pick|mom|ticket|charm)$/.test(icon) ? 'gold' : k}"></i><span class="toast-tx">${amt(text)}</span>`;
  el.__ms = Math.max(3000, Math.min(5200, 2200 + String(text ?? '').length * 45));
  box.appendChild(el);
  T.wait.push(el);
  while (T.wait.length > 3) T.wait.shift().remove(); // a flood: the newest say most
  clearTimeout(T.t);
  if (T.now) T.t = setTimeout(nextToast, Math.max(0, STAND_MS - (performance.now() - T.at)));
  else nextToast();
}
function nextToast() {
  clearTimeout(T.t);
  const was = T.now, el = T.wait.shift() || null;
  T.now = el;
  if (was && el) was.remove();
  else if (was) {
    was.classList.add('is-out');
    setTimeout(() => { was.remove(); lowerToasts(); }, env.still() ? 0 : 200);
  }
  if (!el) return;
  raiseToasts();
  el.hidden = false;
  T.at = performance.now();
  T.t = setTimeout(nextToast, T.wait.length ? STAND_MS : el.__ms);
}
// over an open modal <dialog>: both live in the top layer, the last one shown is above
function raiseToasts() {
  const box = $('#toasts');
  try {
    const open = box.matches(':popover-open');
    if (open && !document.querySelector('dialog[open]')) return;
    if (open) box.hidePopover();
    box.showPopover();
  } catch (err) { /* no popover: the fixed layer shows all the same */ }
}
function lowerToasts() {
  const box = $('#toasts');
  if (T.now || !box) return;
  try { box.hidePopover(); } catch (err) { /* ignore */ }
}
