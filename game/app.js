// app.js — shell agent (SPEC 4.6).
// Builds the one `app` object every view and modal receives: router with an error boundary,
// <dialog>-based dialog/confirm, toasts, clipboard copy with a fallback, a tiny WebAudio synth,
// fly() FLIP helper, header, settings modal, the lobby (title screen + tournament status) and boot
// (hot-reload snapshot, store wiring, visibilitychange: flush when hidden, adopt another tab's newer save when shown).
//
// draft.js, meta.js, cup.js (the 9경기 시뮬레이션, SPEC 3.19 / 4.10) and trade.js (the 거래소, card trading:
// docs/02-systems/card-trading.md) are loaded with dynamic import() so a failure in one of them shows an
// error panel for that view instead of blanking the whole app. trade.js also gets app.store (cloud handles,
// the one-tab trade lock, tradeCommit) and runs a background reconcile + settle after boot (bootTrade).

import * as D from './data.js';
import * as L from './logic.js';
import * as S from './store.js';
import * as A from './art.js';
import * as C from './components.js';
import { voices as uiVoices, installUiSounds, markPlayed } from './ui-sound.js';

/* ------------------------------------------------------------------ helpers */

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => C.esc(s);
const fmt = (n) => C.fmt(n);

let iconErrorLogged = false;
function ic(name, size = 24) {
  try {
    // components.iconHTML = art.icon plus the 'pick' (카드 선택권) and 'crown' glyphs
    return (typeof C.iconHTML === 'function' ? C.iconHTML(name, { size }) : A.icon(name, { size })) || '';
  } catch (err) {
    if (!iconErrorLogged) { iconErrorLogged = true; console.error('[shell] icon()', name, err); }
    return '';
  }
}
function emblem(code, size = 24) {
  try { return A.emblemSVG(code, { size }) || ''; } catch (err) { console.error('[shell] emblemSVG()', err); return ''; }
}
function brush(w, h, color) {
  try { return A.brushSVG({ w, h, color }) || ''; } catch (err) { console.error('[shell] brushSVG()', err); return ''; }
}
function safe(fn, fallback) {
  try { const v = fn(); return v === undefined ? fallback : v; } catch (err) { console.error('[shell]', err); return fallback; }
}

const VIEW_IDS = ['lobby', 'draft', 'album', 'shop', 'records', 'missions', 'cup', 'bestxi', 'trade'];
const SAVE_STATUS = { cloud: '계정에 저장됨', local: '이 기기에 저장됨', none: '저장되지 않음' };
const INV = [
  { key: 'reroll', name: '리롤 티켓', shopId: 'reroll1', icon: 'ticket' },
  { key: 'charm', name: '행운 부적', shopId: 'charm', icon: 'charm' },
  { key: 'mom', name: 'MOM 티켓', shopId: 'mom', icon: 'mom' },
  // DEC-0014: from the 베스트 XI goals (not sold); one gives a copy of any card in the 도감 card detail
  { key: 'pick', name: '카드 선택권', shopId: null, icon: 'pick' },
];

/* ------------------------------------------------------------------ state */

const db = D.buildDB();
const store = S.createStore();
let save = loadLocal();
let current = null;            // active view module
let currentParams = {};
let announced = new Set();     // done-but-unclaimed mission/achievement keys already toasted
let draftMod = null;
let metaMod = null;
let tradeMod = null;
const views = {};
const rmq = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

function loadLocal() {
  try {
    const s = store.load();
    if (s && typeof s === 'object') return s;
  } catch (err) { console.error('[shell] store.load', err); }
  return L.newSave(new Date());
}
function ensureSettings() {
  if (!save.settings || typeof save.settings !== 'object') save.settings = { sound: true, fast: false, formation: '321' };
}

/* ------------------------------------------------------------------ sound (WebAudio synth) */

let actx = null;
let master = null;
let noiseBuf = null;
let lastTick = 0;

function audioUnlock() {
  try {
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      actx = new AC();
      master = actx.createGain();
      // Louder at the user's request (2026-12-18 "소리 더 크게": 0.2 -> 0.45). A compressor after the
      // master keeps overlapping voices (fanfare, goal) from clipping at the higher level.
      master.gain.value = 0.45;
      let out = actx.destination;
      try {
        const comp = actx.createDynamicsCompressor();
        comp.threshold.value = -10;
        comp.knee.value = 6;
        comp.ratio.value = 8;
        comp.attack.value = 0.003;
        comp.release.value = 0.15;
        comp.connect(actx.destination);
        out = comp;
      } catch (e) { /* no compressor: plain output */ }
      master.connect(out);
      const len = Math.floor(actx.sampleRate * 0.6);
      noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    }
    if (actx.state === 'suspended') actx.resume().catch(() => {});
  } catch (err) {
    actx = null;
  }
}

function tone(freq, t0, dur, { type = 'triangle', vol = 0.4, to = 0, attack = 0.006 } = {}) {
  const o = actx.createOscillator();
  const g = actx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(attack, dur / 3));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  g.connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.03);
}

function noise(t0, dur, { vol = 0.3, freq = 1200, to = 0, q = 0.8, type = 'bandpass' } = {}) {
  const src = actx.createBufferSource();
  src.buffer = noiseBuf;
  const f = actx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t0);
  if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  f.Q.value = q;
  const g = actx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f);
  f.connect(g);
  g.connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.03);
}

const SFX = {
  click: (t) => tone(680, t, 0.05, { type: 'triangle', vol: 0.35 }),
  tick: (t) => tone(1250, t, 0.03, { type: 'square', vol: 0.12 }),
  spin: (t) => {
    noise(t, 0.45, { vol: 0.45, freq: 500, to: 2600, q: 1.2 });
    tone(180, t, 0.4, { type: 'sawtooth', vol: 0.08, to: 520 });
  },
  stop: (t) => {
    tone(190, t, 0.16, { type: 'sine', vol: 0.85, to: 70 });
    tone(900, t, 0.04, { type: 'square', vol: 0.12 });
  },
  reveal: (t) => {
    tone(587, t, 0.09, { vol: 0.42 });
    tone(880, t + 0.06, 0.16, { vol: 0.42 });
  },
  place: (t) => {
    tone(300, t, 0.11, { type: 'sine', vol: 0.7, to: 520 });
    noise(t, 0.06, { vol: 0.22, freq: 3200, type: 'highpass', q: 0.5 });
  },
  fanfare: (t) => {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.09, i === 3 ? 0.46 : 0.15, { vol: 0.5 }));
    [262, 330, 392, 523].forEach((f, i) => tone(f, t + i * 0.09, 0.14, { type: 'square', vol: 0.06 }));
  },
  record: (t) => {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.075, 0.16, { type: 'square', vol: 0.15 }));
    [1047, 1319, 1568].forEach((f) => tone(f, t + 0.4, 0.75, { vol: 0.26 }));
  },
  goal: (t) => {
    noise(t, 1.1, { vol: 0.42, freq: 900, to: 1500, q: 0.45 });
    [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, t + 0.05 + i * 0.07, 0.2, { type: 'square', vol: 0.15 }));
  },
  save: (t) => {
    tone(140, t, 0.2, { type: 'sine', vol: 0.9, to: 60 });
    noise(t, 0.12, { vol: 0.25, freq: 600 });
    tone(440, t + 0.1, 0.36, { vol: 0.3, to: 247 });
  },
  miss: (t) => tone(392, t, 0.5, { vol: 0.45, to: 165 }),
  coin: (t) => {
    tone(988, t, 0.07, { type: 'square', vol: 0.16 });
    tone(1319, t + 0.07, 0.26, { type: 'square', vol: 0.16 });
  },
  buy: (t) => {
    tone(784, t, 0.06, { type: 'square', vol: 0.15 });
    tone(1047, t + 0.06, 0.06, { type: 'square', vol: 0.15 });
    tone(1568, t + 0.12, 0.24, { type: 'square', vol: 0.15 });
  },
  error: (t) => {
    tone(155, t, 0.1, { type: 'square', vol: 0.2 });
    tone(155, t + 0.14, 0.13, { type: 'square', vol: 0.2 });
  },
};
// UI sounds the user asked for on 2026-12-18 ("사운드도"): hover / press / pay / open / toggle (ui-sound.js).
Object.assign(SFX, uiVoices(tone, noise));

function sfx(name) {
  try {
    markPlayed();
    if (!actx || !master || save?.settings?.sound === false) return;
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    const play = SFX[name];
    if (!play) return;
    const t = actx.currentTime + 0.005;
    if (name === 'tick') {
      if (t - lastTick < 0.035) return;
      lastTick = t;
    }
    play(t);
  } catch (err) {
    /* sound is optional */
  }
}

/* ------------------------------------------------------------------ dialogs */

let dlgSeq = 0;

function dialog({ title = '', en = '', body = '', actions = [], wide = false, onOpen } = {}) {
  const d = document.createElement('dialog');
  const tid = `dlg-t-${++dlgSeq}`;
  const acts = (Array.isArray(actions) ? actions : []).filter(Boolean);
  const kindOf = (a) =>
    a.kind === 'primary' || a.kind === 'ghost' || a.kind === 'danger' ? a.kind : acts.length === 1 ? 'primary' : 'ghost';
  d.className = `dlg${wide ? ' dlg-wide' : ''}`;
  d.setAttribute('aria-labelledby', tid);
  d.innerHTML =
    `<div class="dlg-head"><h2 id="${tid}">${esc(title)}</h2>` +
    (en ? `<span class="dlg-en" aria-hidden="true">${esc(en)}</span>` : '') +
    `<button type="button" class="dlg-x" data-dlg-x aria-label="닫기">${ic('close', 22)}</button></div>` +
    '<div class="dlg-body"></div>' +
    (acts.length
      ? `<div class="dlg-actions">${acts
          .map(
            (a, i) =>
              `<button type="button" class="btn btn-${kindOf(a)}" data-dlg-i="${i}"${a.id ? ` id="${esc(a.id)}"` : ''}${
                a.disabled ? ' disabled' : ''
              }>${esc(a.label ?? '')}</button>`,
          )
          .join('')}</div>`
      : '');
  const bodyEl = d.querySelector('.dlg-body');
  if (body && typeof body === 'object' && typeof body.nodeType === 'number') bodyEl.appendChild(body);
  else bodyEl.innerHTML = body == null ? '' : String(body);

  let settled = false;
  let picked = false;
  let value = null;
  let downOutside = false;
  let resolveFn = () => {};
  const p = new Promise((res) => { resolveFn = res; });
  const finish = () => {
    if (settled) return;
    settled = true;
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
  d.addEventListener('close', finish);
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
    if (e.target === d && downOutside && outside(e)) close(null);
  });
  document.body.appendChild(d);
  try {
    d.showModal();
  } catch (err) {
    d.setAttribute('open', '');
  }
  sfx('open');
  if (typeof onOpen === 'function') {
    try { onOpen(d, close); } catch (err) { console.error('[shell] dialog onOpen', err); }
  }
  p.el = d;
  p.close = close;
  return p;
}

async function confirmDialog({ title = '확인', text = '', ok = '확인', cancel = '취소', danger = false } = {}) {
  const v = await dialog({
    title,
    body: `<p class="dlg-text">${esc(text)}</p>`,
    actions: [
      { label: cancel, kind: 'ghost', value: false },
      { label: ok, kind: danger ? 'danger' : 'primary', value: true },
    ],
  });
  return v === true;
}

/* ------------------------------------------------------------------ toasts */

let popoverOK = false;

function initToasts() {
  const el = $('#toasts');
  if (!el) return;
  popoverOK = typeof el.showPopover === 'function';
  if (popoverOK) el.setAttribute('popover', 'manual');
}

// Keep the toast layer above any open modal <dialog> (both live in the top layer).
function raiseToasts() {
  const el = $('#toasts');
  if (!el || !popoverOK) return;
  try {
    const open = el.matches(':popover-open');
    if (open && !document.querySelector('dialog[open]')) return;
    if (open) el.hidePopover();
    el.showPopover();
  } catch (err) {
    /* no popover support: the fixed layer still shows */
  }
}

function toast(text, { kind = 'info', icon: iconName } = {}) {
  const el = $('#toasts');
  if (!el) return;
  const k = kind === 'good' || kind === 'bad' ? kind : 'info';
  const t = document.createElement('div');
  t.className = `toast toast-${k}`;
  const raw = iconName ? String(iconName).trim() : '';
  const glyph = raw ? (raw.startsWith('<') ? raw : ic(raw, 20)) : '';
  t.innerHTML = `${glyph ? `<span class="toast-ic" aria-hidden="true">${glyph}</span>` : ''}<span class="toast-tx">${esc(text)}</span>`;
  raiseToasts();
  el.appendChild(t);
  while (el.children.length > 3) el.firstElementChild.remove();
  const ttl = Math.min(5200, 2400 + String(text ?? '').length * 45);
  setTimeout(() => {
    t.classList.add('is-out');
    setTimeout(() => {
      t.remove();
      if (!el.children.length && popoverOK) {
        try { el.hidePopover(); } catch (err) { /* ignore */ }
      }
    }, app.reducedMotion ? 0 : 220);
  }, ttl);
}

/* ------------------------------------------------------------------ clipboard */

async function copy(text) {
  const s = String(text ?? '');
  let ok = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      const r = await Promise.race([
        navigator.clipboard.writeText(s).then(() => 'ok', () => 'no'),
        new Promise((res) => setTimeout(() => res('slow'), 1500)),
      ]);
      ok = r === 'ok';
    }
  } catch (err) {
    ok = false;
  }
  if (ok) {
    toast('복사했어요', { kind: 'good', icon: 'copy' });
    return true;
  }
  await dialog({
    title: '직접 복사',
    body:
      '<p class="dlg-text">복사가 막혔어요. 직접 복사해 주세요</p>' +
      `<textarea class="copy-ta" id="copy-fallback" readonly rows="7" spellcheck="false" aria-label="복사할 내용">${esc(s)}</textarea>`,
    actions: [{ label: '닫기', kind: 'primary', value: true }],
    onOpen: (d) => {
      const ta = d.querySelector('textarea');
      if (!ta) return;
      try {
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
      } catch (err) { /* ignore */ }
    },
  });
  return false;
}

/* ------------------------------------------------------------------ fly (FLIP) */

function fly(fromEl, toEl) {
  return new Promise((resolve) => {
    let clone = null;
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      const c = clone;
      clone = null;
      resolve();
      if (c) requestAnimationFrame(() => c.remove());
    };
    try {
      if (!fromEl || !toEl || app.reducedMotion || typeof fromEl.animate !== 'function') { done(); return; }
      const a = fromEl.getBoundingClientRect();
      const b = toEl.getBoundingClientRect();
      if (!a.width || !a.height || !b.width || !b.height) { done(); return; }
      clone = fromEl.cloneNode(true);
      clone.removeAttribute('id');
      clone.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
      clone.setAttribute('aria-hidden', 'true');
      clone.inert = true;
      clone.classList.add('fly-clone');
      Object.assign(clone.style, {
        position: 'fixed',
        left: `${a.left}px`,
        top: `${a.top}px`,
        width: `${a.width}px`,
        height: `${a.height}px`,
        margin: '0',
        zIndex: '2500',
        pointerEvents: 'none',
        transformOrigin: '0 0',
      });
      (fromEl.closest('dialog[open]') || document.body).appendChild(clone);
      const s = Math.min(b.width / a.width, b.height / a.height);
      const dx = b.left + (b.width - a.width * s) / 2 - a.left;
      const dy = b.top + (b.height - a.height * s) / 2 - a.top;
      const anim = clone.animate(
        [
          { transform: 'translate(0px, 0px) scale(1)' },
          { transform: `translate(${dx}px, ${dy - 18}px) scale(${(1 + s) / 2})`, offset: 0.45 },
          { transform: `translate(${dx}px, ${dy}px) scale(${s})` },
        ],
        { duration: 420, easing: 'cubic-bezier(.3,.7,.25,1)', fill: 'forwards' },
      );
      anim.onfinish = done;
      anim.oncancel = done;
      setTimeout(done, 1000);
    } catch (err) {
      done();
    }
  });
}

/* ------------------------------------------------------------------ header */

function initHeader() {
  const hdr = $('#hdr');
  if (!hdr) return;
  for (const item of INV) {
    const chip = hdr.querySelector(`[data-inv="${item.key}"] .hdr-ic`);
    if (!chip) continue;
    const shopIcon = item.shopId ? safe(() => (L.SHOP_ITEMS || []).find((s) => s.id === item.shopId)?.icon, null) : null;
    chip.dataset.icon = shopIcon || item.icon;
  }
  hdr.querySelectorAll('.hdr-ic[data-icon]').forEach((el) => {
    el.innerHTML = ic(el.dataset.icon, 24);
  });
  const home = $('#btn-home');
  const sound = $('#btn-sound');
  const settings = $('#btn-settings');
  if (home) home.onclick = () => { sfx('click'); go('lobby'); };
  if (sound) sound.onclick = toggleSound;
  if (settings) settings.onclick = () => { sfx('click'); openModal('settings'); };
  try { new MutationObserver(() => fitHeader()).observe(hdr, { childList: true }); } catch (err) { /* ignore */ }
  try {
    new ResizeObserver(() => fitHeader()).observe(hdr);
  } catch (err) {
    window.addEventListener('resize', fitHeader);
  }
  try { document.fonts?.ready?.then(() => fitHeader()); } catch (err) { /* ignore */ }
}

function toggleSound() {
  ensureSettings();
  const on = save.settings.sound !== false;
  save.settings.sound = !on;
  commit();
  if (!on) { audioUnlock(); sfx('click'); }
}

function bump(el) {
  if (!el || app.reducedMotion) return;
  el.classList.remove('is-bump');
  void el.offsetWidth;
  el.classList.add('is-bump');
}

function refreshHeader() {
  const hdr = $('#hdr');
  if (!hdr) return;
  const coins = Number(save.coins) || 0;
  const n = $('#hdr-coins-n');
  const pill = $('#hdr-coins');
  if (n) {
    const prev = n.dataset.v;
    n.textContent = fmt(coins);
    n.dataset.v = String(coins);
    if (prev !== undefined && Number(prev) !== coins) bump(pill);
  }
  if (pill) {
    pill.setAttribute('aria-label', `코인 ${fmt(coins)}`);
    pill.title = `코인 ${fmt(coins)}`;
  }
  const inv = save.inv || {};
  for (const item of INV) {
    const chip = hdr.querySelector(`[data-inv="${item.key}"]`);
    if (!chip) continue;
    const v = Math.max(0, Number(inv[item.key]) || 0);
    chip.hidden = v <= 0;
    const b = chip.querySelector('b');
    if (b) b.textContent = String(v);
    chip.setAttribute('aria-label', `${item.name} ${v}장`);
    chip.title = `${item.name} ${v}장`;
  }
  const on = save.settings?.sound !== false;
  const sb = $('#btn-sound');
  if (sb) {
    sb.setAttribute('aria-pressed', String(on));
    sb.title = on ? '소리 끄기' : '소리 켜기';
    const want = on ? 'sound' : 'mute';
    const holder = sb.querySelector('.hdr-ic');
    if (holder && holder.dataset.icon !== want) {
      holder.dataset.icon = want;
      holder.innerHTML = ic(want, 24);
    }
  }
  const cc = Math.max(0, Number(safe(() => L.claimableCount(save, app.now()), 0)) || 0);
  const badge = $('#hdr-claim');
  if (badge) {
    badge.hidden = cc <= 0;
    badge.textContent = cc > 9 ? '9+' : String(cc);
  }
  const home = $('#btn-home');
  if (home) home.setAttribute('aria-label', cc > 0 ? `연구실 드림팀 로비로, 받을 보상 ${cc}개` : '연구실 드림팀 로비로');
  fitHeader();
}

// Drop the inventory chips, then the brand text, when the row (plus anything the platform
// appends to <claude-header>) does not fit.
function fitHeader() {
  const hdr = $('#hdr');
  if (!hdr) return;
  hdr.classList.remove('is-tight', 'is-tighter');
  if (hdr.scrollWidth > hdr.clientWidth + 1) hdr.classList.add('is-tight');
  if (hdr.scrollWidth > hdr.clientWidth + 1) hdr.classList.add('is-tighter');
}

/* ------------------------------------------------------------------ router */

let navigated = false;

function go(viewId, params = {}) {
  const host = $('#view');
  if (!host) return;
  if (current && typeof current.leave === 'function') {
    try { current.leave(app); } catch (err) { console.error('[shell] leave()', err); }
  }
  const id = VIEW_IDS.includes(viewId) ? viewId : 'lobby';
  const view = views[id] || null;
  current = view;
  currentParams = params && typeof params === 'object' ? params : {};
  app.viewId = id;
  document.body.dataset.view = id;
  host.textContent = '';
  const root = document.createElement('div');
  root.className = 'view';
  root.dataset.view = id;
  root.tabIndex = -1;
  host.appendChild(root);
  try {
    if (!view || typeof view.render !== 'function') throw new Error(`view "${id}" is not available`);
    const r = view.render(root, currentParams, app);
    if (r && typeof r.then === 'function') r.catch((err) => renderError(root, err));
  } catch (err) {
    renderError(root, err);
  }
  host.scrollTop = 0;
  if (root.isConnected) {
    root.scrollTop = 0;
    // After a navigation the clicked control is gone: keep keyboard focus in the new view.
    // (Not on the very first view, so Tab starts at the header like a normal page.)
    const ae = document.activeElement;
    if (navigated && (!ae || ae === document.body || !ae.isConnected)) {
      try { root.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
  }
  navigated = true;
}

function renderError(root, err) {
  console.error('[shell] view render failed', err);
  if (!root || !root.isConnected) return;
  try {
    root.onclick = null;
    root.oninput = null;
    root.onchange = null;
    root.onkeydown = null;
    root.className = 'view';
    root.innerHTML =
      '<div class="wrap"><div class="panel view-error" role="alert">' +
      '<p class="view-error-en">/// ERROR</p>' +
      '<h2>화면을 그리다 문제가 생겼어요</h2>' +
      '<p class="muted">진행 상황은 그대로 저장되어 있어요. 로비로 돌아가 다시 시도해 주세요.</p>' +
      '<button type="button" class="btn btn-primary" data-act="home">로비로</button>' +
      '</div></div>';
    root.onclick = (e) => {
      if (e.target.closest('[data-act="home"]')) go('lobby');
    };
  } catch (err2) {
    console.error('[shell] error panel', err2);
  }
}

async function openModal(name, ...args) {
  try {
    if (name === 'settings') return await openSettings();
    if (name === 'formation') {
      if (!draftMod || typeof draftMod.openFormationPicker !== 'function') throw new Error('draft.js is not available');
      return await draftMod.openFormationPicker(app, ...args);
    }
    const modals = metaMod?.modals;
    if (!modals || typeof modals[name] !== 'function') throw new Error(`modal "${name}" is not available`);
    return await modals[name](app, ...args);
  } catch (err) {
    console.error('[shell] openModal', name, err);
    toast('창을 여는 중 문제가 생겼어요', { kind: 'bad' });
    return null;
  }
}

/* ------------------------------------------------------------------ save: commit / setSave */

function doneMap() {
  const out = new Map();
  const now = app.now();
  let ms = [];
  let as = [];
  try { ms = L.missionsToday(save, now) || []; } catch (err) { console.error('[shell] missionsToday', err); }
  try { as = L.achievementList(save) || []; } catch (err) { console.error('[shell] achievementList', err); }
  const day = save.missions?.date || '';
  for (const m of ms) if (m && m.done && !m.claimed) out.set(`m:${day}:${m.id}`, { kind: 'm', text: m.text });
  for (const a of as) if (a && a.done && !a.claimed) out.set(`a:${a.id}`, { kind: 'a', text: a.text });
  return out;
}

function takeNewCompletions() {
  const map = doneMap();
  const fresh = [];
  for (const [k, v] of map) if (!announced.has(k)) fresh.push(v);
  announced = new Set(map.keys());
  return fresh;
}

function announce(fresh) {
  if (!fresh.length) return;
  if (fresh.length > 2) {
    toast(`미션 완료 ${fresh.length}개! 미션 화면에서 보상을 받으세요`, { kind: 'good', icon: 'mission' });
    return;
  }
  for (const f of fresh) {
    if (f.kind === 'a') toast(`업적 달성: ${f.text}`, { kind: 'good', icon: 'trophy' });
    else toast(`미션 완료: ${f.text}`, { kind: 'good', icon: 'mission' });
  }
}

function commit() {
  let fresh = [];
  try { fresh = takeNewCompletions(); } catch (err) { console.error('[shell] missions', err); }
  try { store.save(save); } catch (err) { console.error('[shell] store.save', err); }
  refreshHeader();
  if (app.viewId === 'lobby') {
    try { refreshLobby(); } catch (err) { console.error('[shell] lobby refresh', err); }
  }
  announce(fresh);
}

// Replace the whole save (import / remote / reset), persist it, re-render. Revs only grow.
function replaceSave(next, viewId) {
  let m = null;
  try { m = L.migrate(next); } catch (err) { console.error('[shell] migrate', err); }
  if (!m) return false;
  m.rev = Math.max(Number(m.rev) || 0, Number(save?.rev) || 0);
  save = m;
  try { store.save(save); } catch (err) { console.error('[shell] store.save', err); }
  try { announced = new Set(doneMap().keys()); } catch (err) { announced = new Set(); }
  refreshHeader();
  const id = viewId || app.viewId || 'lobby';
  go(id === 'draft' && !save.current && !save.lastResult ? 'lobby' : id, viewId ? {} : currentParams);
  return true;
}

function setSave(next) {
  return replaceSave(next);
}

/* ------------------------------------------------------------------ settings modal */

let settingsOpen = false;

function settingsHTML() {
  const sound = save.settings?.sound !== false;
  const fast = !!save.settings?.fast;
  const st = safe(() => store.status(), 'none');
  const key = SAVE_STATUS[st] ? st : 'none';
  const code = safe(() => L.exportCode(save), '');
  const note =
    key === 'cloud'
      ? '로그인한 계정에 저장돼요. 다른 기기에서도 이어서 할 수 있어요.'
      : key === 'local'
        ? '이 브라우저에만 저장돼요. 다른 기기로 옮길 때는 백업 코드를 쓰세요.'
        : '지금은 저장할 수 없어요. 백업 코드를 복사해 두면 안전해요.';
  return `<div class="set">
  <div class="set-group">
    <label class="switch"><input type="checkbox" id="set-sound"${sound ? ' checked' : ''}><span>소리<small>버튼, 스핀, 골 효과음</small></span></label>
    <label class="switch"><input type="checkbox" id="set-fast"${fast ? ' checked' : ''}><span>빠른 공개<small>스핀과 카드 공개 연출을 건너뛰어요</small></span></label>
  </div>
  <div class="set-group">
    <div class="set-row"><span class="set-k">저장 상태</span><span class="set-status is-${key}" id="set-status"><span class="dot" aria-hidden="true"></span>${esc(SAVE_STATUS[key])}</span></div>
    <p class="set-note">${esc(note)}</p>
  </div>
  <section class="set-group" aria-labelledby="set-h-backup">
    <h3 class="set-h" id="set-h-backup">백업 코드</h3>
    <p class="set-note">진행 상황 전체가 담긴 코드예요. 복사해서 보관하거나 다른 기기에서 불러오세요.</p>
    <textarea id="set-backup-text" class="set-ta" readonly rows="3" spellcheck="false" aria-labelledby="set-h-backup">${esc(code)}</textarea>
    <button type="button" id="set-backup-copy" class="btn btn-ghost btn-block">${ic('copy', 20)}<span>백업 코드 복사</span></button>
  </section>
  <section class="set-group">
    <h3 class="set-h"><label for="set-restore-text">백업 불러오기</label></h3>
    <p class="set-note">백업 코드를 붙여 넣으면 지금 진행 상황이 그 내용으로 바뀌어요.</p>
    <textarea id="set-restore-text" class="set-ta" rows="3" spellcheck="false" autocomplete="off" placeholder="LDT1. 로 시작하는 코드"></textarea>
    <p id="set-restore-msg" class="set-msg" role="status"></p>
    <button type="button" id="set-restore-btn" class="btn btn-ghost btn-block">백업 불러오기</button>
  </section>
  <section class="set-group set-danger">
    <h3 class="set-h">처음부터 다시</h3>
    <p class="set-note">코인, 도감, 기록, 미션이 모두 지워지고 처음 상태로 돌아가요.</p>
    <button type="button" id="set-reset" class="btn btn-danger btn-block">처음부터 다시</button>
  </section>
  <p class="set-foot">/// LAB FOOTBALL CUP · 연구실 드림팀</p>
</div>`;
}

function bindSettings(d, close) {
  const q = (sel) => d.querySelector(sel);
  const msg = (text) => {
    const el = q('#set-restore-msg');
    if (el) el.textContent = text;
  };
  const sound = q('#set-sound');
  const fast = q('#set-fast');
  if (sound) sound.onchange = () => {
    ensureSettings();
    save.settings.sound = !!sound.checked;
    commit();
    if (sound.checked) { audioUnlock(); sfx('click'); }
  };
  if (fast) fast.onchange = () => {
    ensureSettings();
    save.settings.fast = !!fast.checked;
    commit();
    sfx('click');
  };
  const copyBtn = q('#set-backup-copy');
  if (copyBtn) copyBtn.onclick = () => {
    const code = safe(() => L.exportCode(save), '');
    const ta = q('#set-backup-text');
    if (ta) ta.value = code;
    sfx('click');
    copy(code);
  };
  const restoreText = q('#set-restore-text');
  if (restoreText) restoreText.oninput = () => msg('');
  const restoreBtn = q('#set-restore-btn');
  if (restoreBtn) restoreBtn.onclick = async () => {
    const raw = (restoreText?.value || '').trim();
    if (!raw) { msg('백업 코드를 붙여 넣어 주세요'); sfx('error'); return; }
    let next = null;
    try { next = L.importCode(raw); } catch (err) { next = null; }
    if (!next) { msg('백업 코드를 읽을 수 없어요. 코드 전체를 그대로 붙여 넣어 주세요'); sfx('error'); return; }
    const ok = await confirmDialog({
      title: '백업 불러오기',
      text: '지금 진행 상황이 백업 코드의 내용으로 바뀌어요. 계속할까요?',
      ok: '불러오기',
      danger: true,
    });
    if (!ok) return;
    close('restore');
    if (setSave(next)) toast('백업을 불러왔어요', { kind: 'good', icon: 'check' });
    else toast('백업을 불러오지 못했어요', { kind: 'bad' });
  };
  const resetBtn = q('#set-reset');
  if (resetBtn) resetBtn.onclick = async () => {
    const first = await confirmDialog({
      title: '처음부터 다시',
      text: '코인, 도감, 기록, 미션이 모두 지워져요. 처음부터 다시 할까요?',
      ok: '다음',
      danger: true,
    });
    if (!first) return;
    const second = await confirmDialog({
      title: '마지막 확인',
      text: '지운 진행 상황은 되돌릴 수 없어요. 정말 모두 지우고 새로 시작할까요?',
      ok: '모두 지우기',
      danger: true,
    });
    if (!second) return;
    close('reset');
    if (replaceSave(L.newSave(app.now()), 'lobby')) {
      toast(`처음부터 다시 시작해요 · 코인 ${fmt(save.coins)}`, { kind: 'info', icon: 'coin' });
    }
  };
}

async function openSettings() {
  if (settingsOpen) return null;
  settingsOpen = true;
  try {
    return await dialog({
      title: '설정',
      en: 'SETTINGS',
      body: settingsHTML(),
      actions: [{ label: '닫기', kind: 'primary', value: 'close' }],
      onOpen: bindSettings,
    });
  } finally {
    settingsOpen = false;
  }
}

/* ------------------------------------------------------------------ lobby */

const TILES = [
  { id: 'bestxi', name: '베스트 XI', en: 'BEST XI', icon: 'star', wide: true },
  { id: 'album', name: '도감', en: 'COLLECTION', icon: 'album', wide: true },
  { id: 'trade', name: '카드 거래', en: 'TRADE', icon: 'reroll', wide: true },
  { id: 'cup', name: '9경기 시뮬레이션', en: 'CUP SIMULATION', icon: 'cup', wide: true },
  { id: 'shop', name: '상점', en: 'SHOP', icon: 'shop' },
  { id: 'records', name: '기록실', en: 'RECORDS', icon: 'trophy' },
  { id: 'missions', name: '미션', en: 'MISSIONS', icon: 'mission' },
  { id: 'daily', name: '출석 보상', en: 'DAILY', icon: 'calendar' },
  { id: 'codes', name: '쿠폰', en: 'CODES', icon: 'code' },
  { id: 'odds', name: '확률표', en: 'ODDS', icon: 'odds' },
];

function ctaInner() {
  let label = '드림팀 드래프트';
  let glyph = 'play';
  if (save.lastResult) {
    label = '결과 보기';
    glyph = 'trophy';
  } else if (save.current && Array.isArray(save.current.slots)) {
    const slots = save.current.slots;
    label = `이어하기 (${slots.filter(Boolean).length}/${slots.length || 7})`;
  }
  return `<span class="lb-cta-tx">${esc(label)}</span><span class="lb-cta-ic" aria-hidden="true">${ic(glyph, 22)}</span>`;
}

// One short line beside the draft button: what a spin costs (logic.spinCost, the user's rule of
// 2026-12-18, "스핀한번 하는데도 코인들게"), or that spins are free while the player has fewer coins.
// '' with a pending result (no spins left) or a logic.js without a spin price.
function ctaSubText() {
  if (save.lastResult || typeof L.spinCost !== 'function') return '';
  const p = safe(() => L.spinCost(save), null);
  const cost = Math.round(Number(p && p.cost));
  if (!(cost > 0)) return '';
  return p.free ? `코인 ${fmt(cost)} 미만 · 스핀 무료` : `스핀 1번에 ${fmt(cost)}코인`;
}

function missionInfo() {
  const now = app.now();
  const ms = safe(() => L.missionsToday(save, now), []) || [];
  const as = safe(() => L.achievementList(save), []) || [];
  const claim = ms.filter((m) => m.done && !m.claimed).length + as.filter((a) => a.done && !a.claimed).length;
  return { done: ms.filter((m) => m.done).length, total: ms.length, claim };
}

function tileInner(id) {
  const t = TILES.find((x) => x.id === id);
  let meta = '';
  let flag = '';
  let extra = '';
  if (id === 'bestxi') {
    // the 도감 is the permanent collection: every 도감 card can go into the 베스트 XI
    const v = safe(() => (typeof L.bestXIView === 'function' ? L.bestXIView(save) : null), null);
    const nv = Math.max(0, Number(safe(() => L.ownedCount(save), 0)) || 0);
    meta = v
      ? `<b class="lb-big">${esc(v.stats.rating)}</b><span class="lb-of">팀 평점</span><span class="lb-pct">도감 카드 ${esc(fmt(nv))}장</span>`
      : '<span class="lb-pct">첫 드래프트를 마치면 생겨요</span>';
    // the 칭호 earned with the last 베스트 XI goal (DEC-0014, logic.titleOf), as a badge in its own row
    const title = safe(() => (typeof L.titleOf === 'function' ? L.titleOf(save) : ''), '');
    if (title && typeof C.titleBadgeHTML === 'function') extra = C.titleBadgeHTML(title, { cls: 'lb-title-badge' });
  } else if (id === 'album') {
    const n = Number(safe(() => L.ownedCount(save), 0)) || 0;
    const tot = db.total || 84;
    const pct = tot ? Math.round((n / tot) * 100) : 0; // the same rounding as the 도감 and 기록실
    meta = `<b class="lb-big">${n}</b><span class="lb-of"> / ${tot}</span><span class="lb-pct">${pct}% 수집</span>`;
    extra = `<span class="bar" aria-hidden="true"><i style="width:${Math.min(100, (n / tot) * 100).toFixed(1)}%"></i></span>`;
  } else if (id === 'cup') {
    // one key figure: official dream team titles, else official runs, else the 9 matches themselves
    const st = save.stats || {};
    const cups = Math.max(0, Number(st.cups) || 0);
    const wins = Math.max(0, Number(st.cupWins) || 0);
    if (wins) meta = `<b class="lb-big">${esc(fmt(wins))}</b><span class="lb-of">회</span><span class="lb-pct">드림팀 우승</span>`;
    else if (cups) meta = `<b class="lb-big">${esc(fmt(cups))}</b><span class="lb-of">회</span><span class="lb-pct">공식 출전</span>`;
    else meta = '<b class="lb-big">9</b><span class="lb-of">경기</span><span class="lb-pct">리그 6 · 토너먼트 3</span>';
    // finished teams still on record that have not played their official cup (it pays coins once)
    const open = (Array.isArray(save.history) ? save.history : []).filter((h) => h && !h.cup).length;
    if (open) extra = `<span class="lb-tile-note">공식 경기를 기다리는 팀 <b class="num">${esc(open)}</b> · 코인 보상</span>`;
  } else if (id === 'shop') {
    meta = '카드 팩 · 오늘의 스카우트 · 아이템';
  } else if (id === 'trade') {
    // the 거래소 (trade.js): its connection status chip, a short line and the trade news not seen yet
    const tt = safe(() => (tradeMod && typeof tradeMod.tradeTile === 'function' ? tradeMod.tradeTile(app) : null), null);
    if (tt && typeof tt.meta === 'string') {
      meta = tt.meta;
      flag = typeof tt.flag === 'string' ? tt.flag : '';
    } else {
      meta = '<span class="lb-pct">거래소를 불러오지 못했어요</span>';
    }
  } else if (id === 'records') {
    meta = save.best ? `최고 평점 <b class="num">${esc(save.best.rating)}</b>` : '첫 기록을 세워 보세요';
  } else if (id === 'missions') {
    const mi = missionInfo();
    meta = mi.total ? `오늘 <b class="num">${mi.done}</b> / ${mi.total} 완료` : '오늘의 미션과 업적';
    if (mi.claim) flag = `<span class="badge" aria-hidden="true">${mi.claim}</span><span class="sr-only">받을 보상 ${mi.claim}개</span>`;
  } else if (id === 'daily') {
    const ds = safe(() => L.dailyStatus(save, app.now()), null);
    if (ds && ds.canClaim) {
      meta = `<span class="is-go">${esc(ds.day)}일차 보상 +${esc(fmt(ds.reward))}</span>`;
      flag = '<span class="dot" aria-hidden="true"></span><span class="sr-only">받을 수 있어요</span>';
    } else {
      meta = ds && ds.streak ? `연속 <b class="num">${esc(ds.streak)}</b>일 출석 완료` : '매일 코인 보상';
    }
  } else if (id === 'codes') {
    meta = '코드 입력하고 보상 받기';
  } else if (id === 'odds') {
    meta = '등급별 등장 확률';
  }
  return (
    `<span class="lb-tile-ic" aria-hidden="true">${ic(t.icon, 28)}</span>` +
    (flag ? `<span class="lb-tile-flag">${flag}</span>` : '') +
    `<span class="lb-tile-name">${esc(t.name)}</span>` +
    `<span class="lb-tile-en" aria-hidden="true">${esc(t.en)}</span>` +
    `<span class="lb-tile-meta">${meta}</span>${extra}`
  );
}

function signed(n) {
  const v = Number(n) || 0;
  return v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0';
}

function cupHTML() {
  const T = D.TOURNAMENT || {};
  const labShort = (code) => D.LAB?.[code]?.short || code;
  const person = (pid) => db.personById?.[pid] || null;
  const table = safe(() => D.standings(), []) || [];
  const matches = Array.isArray(D.MATCHES) ? D.MATCHES : [];
  const played = matches.filter((m) => m.played && m.goals);
  const upcoming = matches.filter((m) => !m.played);

  const rows = table
    .map(
      (r) =>
        `<tr><td class="c-rk">${esc(r.rank)}</td>` +
        `<td class="c-team"><span class="lb-team"><span aria-hidden="true">${emblem(r.code, 34)}</span><span>${esc(labShort(r.code))}</span></span></td>` +
        `<td class="c-n">${esc(r.played)}</td><td class="c-n lb-wide">${esc(r.w)}</td><td class="c-n lb-wide">${esc(r.d)}</td>` +
        `<td class="c-n lb-wide">${esc(r.l)}</td><td class="c-n">${esc(signed(r.gd))}</td><td class="c-pts">${esc(r.pts)}</td></tr>`,
    )
    .join('');

  const results = played
    .map((m) => {
      const [a, b] = m.teams;
      const mom = m.mom ? person(m.mom) : null;
      return (
        `<li class="lb-r"><span class="lb-r-no">${esc(m.no)}</span>` +
        `<span class="lb-r-t lb-r-a">${esc(labShort(a))}</span>` +
        `<span class="lb-r-sc">${esc(m.goals[a])}<i>:</i>${esc(m.goals[b])}</span>` +
        `<span class="lb-r-t lb-r-b">${esc(labShort(b))}</span>` +
        (mom ? `<span class="lb-r-mom"><span class="mom-box">MOM</span><b>${esc(mom.name)}</b></span>` : '') +
        '</li>'
      );
    })
    .join('');

  const groups = [];
  for (const s of Array.isArray(D.SCORERS) ? D.SCORERS : []) {
    const g = groups.find((x) => x.goals === s.goals);
    if (g) g.people.push(s.person);
    else groups.push({ goals: s.goals, people: [s.person], rankText: s.rankText || '' });
  }
  groups.sort((x, y) => y.goals - x.goals);
  const scorers = groups
    .map(
      (g, i) =>
        `<li><span class="lb-s-rk">${esc(g.rankText || `${g.people.length > 1 ? '공동 ' : ''}${i + 1}위`)}</span>` +
        `<span class="lb-s-nm">${g.people.map((p) => `<span>${esc(person(p)?.name || p)}</span>`).join('')}</span>` +
        `<span class="lb-s-g"><b class="num">${esc(g.goals)}</b>골</span></li>`,
    )
    .join('');

  const next = upcoming
    .map((m) => {
      const [a, b] = m.teams;
      const when = [m.date || '미정', m.time || ''].filter(Boolean).join(' ');
      return (
        `<li><span class="lb-n-no">${esc(m.no)}</span><span class="lb-n-date">${esc(when)}</span>` +
        `<span class="lb-n-vs"><span>${esc(labShort(a))}</span><i>VS</i><span>${esc(labShort(b))}</span></span></li>`
      );
    })
    .join('');
  const ko = (Array.isArray(D.KNOCKOUT) ? D.KNOCKOUT : [])
    .map((k) => `<li${k.name === '결승전' ? ' class="is-final"' : ''}><span>${esc(k.name)}</span><span>${esc(k.date || '미정')}</span></li>`)
    .join('');

  return `<section class="lb-cup" aria-labelledby="lb-cup-h">
  <div class="lb-cup-top">
    <div class="sec-head"><h2 id="lb-cup-h">대회 현황</h2><span class="en" aria-hidden="true">TOURNAMENT</span></div>
    <p class="lb-meta"><span><b>${esc(T.name || '')}</b> · ${esc(T.teams)}개 팀 / ${esc(T.players)}명 / ${esc(T.matches)}경기</span><span>${esc(T.asOf || '')}</span></p>
  </div>
  <div class="lb-block">
    <div class="sec-head"><h3>리그 순위</h3><span class="en" aria-hidden="true">STANDINGS</span></div>
    <div class="table-wrap"><table class="table lb-table">
      <thead><tr><th scope="col">순위</th><th scope="col" class="c-team">팀</th><th scope="col">경기</th><th scope="col" class="lb-wide">승</th><th scope="col" class="lb-wide">무</th><th scope="col" class="lb-wide">패</th><th scope="col">득실</th><th scope="col">승점</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="lb-note">승 3점 · 무 1점 · 패 0점 · 동점 시 골득실 순</p>
  </div>
  <div class="lb-block lb-green on-green">
    <span class="lb-brush" aria-hidden="true">${brush(520, 220, '#0e100f')}</span>
    <div class="lb-res-grid">
      <div class="lb-res">
        <div class="sec-head"><h3>경기 결과</h3><span class="en" aria-hidden="true">RESULTS</span></div>
        <ol class="lb-results">${results}</ol>
      </div>
      <div class="lb-sc">
        <div class="sec-head"><h3>득점 순위</h3><span class="en" aria-hidden="true">TOP SCORERS</span></div>
        <ol class="lb-scorers">${scorers}</ol>
      </div>
    </div>
  </div>
  <div class="lb-block">
    <div class="sec-head"><h3>다음 경기</h3><span class="en" aria-hidden="true">NEXT MATCHES</span></div>
    <ul class="lb-next">${next}</ul>
    <div class="sec-head lb-ko-head"><h4>토너먼트</h4><span class="en" aria-hidden="true">KNOCKOUT</span></div>
    <ul class="lb-ko">${ko}</ul>
    <button type="button" id="lb-cup-sim" class="lb-sim">
      <span class="lb-sim-ic" aria-hidden="true">${ic('cup', 26)}</span>
      <span class="lb-sim-tx"><b>9경기 시뮬레이션</b><small>남은 경기와 토너먼트를 미리 치러 봐요</small></span>
      <span class="lb-sim-go" aria-hidden="true">${ic('chev-right', 20)}</span>
    </button>
  </div>
</section>`;
}

function lobbyHTML() {
  const labs = Array.isArray(D.LABS) ? D.LABS.length : 4;
  const players = Array.isArray(db.persons) ? db.persons.length : 28;
  const cards = db.total || 84;
  const sub = ctaSubText();
  return `<div class="lb">
  <section class="lb-hero on-green" aria-labelledby="lb-title">
    <div class="lb-art" aria-hidden="true"><img src="hero.webp" alt="" width="876" height="585" decoding="async" fetchpriority="high"></div>
    <div class="lb-copy">
      <p class="lb-eyebrow"><span class="lb-slash" aria-hidden="true">///</span>${esc(D.TOURNAMENT?.eng || 'LAB FOOTBALL CUP')}</p>
      <h1 class="lb-title" id="lb-title"><span>연구실</span> <span>드림팀</span></h1>
      <p class="lb-lead">대회 선수 ${players}명으로 나만의 7인 드림팀을 뽑으세요.</p>
      <div class="lb-cta-row"><button type="button" id="btn-start" class="btn btn-dark btn-lg lb-cta">${ctaInner()}</button><span class="lb-cta-sub"${sub ? '' : ' hidden'}>${esc(sub)}</span></div>
    </div>
    <p class="lb-band"><span>${labs}개 연구실</span><i aria-hidden="true">/</i><span>${players}명</span><i aria-hidden="true">/</i><span>카드 ${cards}장</span></p>
  </section>
  <div class="lb-main wrap">
    <nav class="lb-tiles" aria-label="메뉴">${TILES.map(
      (t) => `<button type="button" id="tile-${t.id}" class="lb-tile${t.wide ? ' lb-tile-wide' : ''}">${tileInner(t.id)}</button>`,
    ).join('')}</nav>
    ${cupHTML()}
  </div>
</div>`;
}

function refreshLobby() {
  const root = $('#view > .view[data-view="lobby"]');
  if (!root) return;
  const cta = root.querySelector('#btn-start');
  if (cta) cta.innerHTML = ctaInner();
  const sub = root.querySelector('.lb-cta-sub');
  if (sub) {
    const text = ctaSubText();
    sub.textContent = text;
    sub.hidden = !text;
  }
  for (const t of TILES) {
    const el = root.querySelector(`#tile-${t.id}`);
    if (el) el.innerHTML = tileInner(t.id);
  }
}

function onLobbyClick(e) {
  const b = e.target.closest('button');
  if (!b || !e.currentTarget.contains(b)) return;
  switch (b.id) {
    case 'btn-start':
      sfx('click');
      if (save.lastResult || save.current) go('draft');
      else openModal('formation');
      break;
    case 'tile-bestxi': sfx('click'); go('bestxi'); break;
    case 'tile-album': sfx('click'); go('album'); break;
    case 'tile-trade': sfx('click'); go('trade'); break;
    case 'tile-cup': sfx('click'); go('cup'); break;
    // the 대회 현황 link: predict the real tournament's remaining matches straight away
    case 'lb-cup-sim': sfx('click'); go('cup', { mode: 'rest' }); break;
    case 'tile-shop': sfx('click'); go('shop'); break;
    case 'tile-records': sfx('click'); go('records'); break;
    case 'tile-missions': sfx('click'); go('missions'); break;
    case 'tile-daily': sfx('click'); openModal('daily'); break;
    case 'tile-codes': sfx('click'); openModal('codes'); break;
    case 'tile-odds': sfx('click'); openModal('odds'); break;
    default: break;
  }
}

const lobbyView = {
  id: 'lobby',
  render(root) {
    root.classList.add('lb-view');
    root.innerHTML = lobbyHTML();
    root.onclick = onLobbyClick;
  },
};
views.lobby = lobbyView;

/* ------------------------------------------------------------------ the app object */

const app = {
  db,
  get save() { return save; },
  setSave,
  commit,
  go,
  // the store (trade.js: cloud(), tradeLock, tradeCommit, otherTabSave) and a lobby tile refresh for
  // state that changes outside a commit (the 거래소 connection status)
  store,
  refreshLobby() {
    if (app.viewId !== 'lobby') return;
    try { refreshLobby(); } catch (err) { console.error('[shell] lobby refresh', err); }
  },
  viewId: null,
  openModal,
  dialog,
  confirm: confirmDialog,
  toast,
  sfx,
  get reducedMotion() { return !!(rmq && rmq.matches); },
  fly,
  copy,
  now: () => new Date(),
};

/* ------------------------------------------------------------------ boot */

const modulesReady = Promise.allSettled([import('./draft.js'), import('./meta.js'), import('./cup.js'), import('./trade.js')]).then(([dr, mt, cp, tr]) => {
  if (tr.status === 'fulfilled') {
    tradeMod = tr.value;
    if (tradeMod.tradeView && typeof tradeMod.tradeView.render === 'function') views.trade = tradeMod.tradeView;
    else console.error('[shell] trade.js does not export tradeView');
  } else {
    console.error('[shell] trade.js failed to load', tr.reason);
  }
  if (cp.status === 'fulfilled') {
    const { cupView } = cp.value;
    if (cupView && typeof cupView.render === 'function') views.cup = cupView;
    else console.error('[shell] cup.js does not export cupView');
  } else {
    console.error('[shell] cup.js failed to load', cp.reason);
  }
  if (dr.status === 'fulfilled') {
    draftMod = dr.value;
    if (draftMod.draftView && typeof draftMod.draftView.render === 'function') views.draft = draftMod.draftView;
    else console.error('[shell] draft.js does not export draftView');
  } else {
    console.error('[shell] draft.js failed to load', dr.reason);
  }
  if (mt.status === 'fulfilled') {
    metaMod = mt.value;
    for (const [id, key] of [['album', 'albumView'], ['shop', 'shopView'], ['records', 'recordsView'], ['missions', 'missionsView'], ['bestxi', 'bestxiView']]) {
      if (metaMod[key] && typeof metaMod[key].render === 'function') views[id] = metaMod[key];
      else console.error(`[shell] meta.js does not export ${key}`);
    }
  } else {
    console.error('[shell] meta.js failed to load', mt.reason);
  }
});

function flushStore() {
  try { store.flush(); } catch (err) { /* ignore */ }
}

// A tab coming back into view first takes what another tab of this browser saved meanwhile (store.otherTabSave):
// saves are last-writer-wins, so its next commit would otherwise write an older save over a newer one - and with it
// undo an offer's escrow and drop the 거래소 journal entry (a duplicated card; SPEC 3.20).
function adoptOtherTab() {
  const newer = safe(() => store.otherTabSave(), null);
  if (newer && setSave(newer)) toast('다른 탭에서 저장한 진행 상황을 불러왔어요', { kind: 'info' });
}

function initGlobalListeners() {
  const G = (window.__ldtShell = window.__ldtShell || {});
  if (typeof G.cleanup === 'function') {
    try { G.cleanup(); } catch (err) { /* ignore */ }
  }
  const onGesture = () => audioUnlock();
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') flushStore();
    else adoptOtherTab();
  };
  const onMotion = () => document.documentElement.classList.toggle('is-reduced-motion', !!(rmq && rmq.matches));
  document.addEventListener('pointerdown', onGesture, true);
  document.addEventListener('pointerup', onGesture, true);
  document.addEventListener('keydown', onGesture, true);
  // Hover ticks and a 'press' for silent controls (ui-sound.js); after onGesture so the context exists first.
  const offUiSounds = installUiSounds({
    play: sfx,
    enabled: () => save?.settings?.sound !== false,
    unlocked: () => !!actx && actx.state === 'running',
  });
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', flushStore);
  try { rmq?.addEventListener('change', onMotion); } catch (err) { /* ignore */ }
  onMotion();
  G.cleanup = () => {
    document.removeEventListener('pointerdown', onGesture, true);
    document.removeEventListener('pointerup', onGesture, true);
    document.removeEventListener('keydown', onGesture, true);
    offUiSounds();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', flushStore);
    try { rmq?.removeEventListener('change', onMotion); } catch (err) { /* ignore */ }
  };
}

let started = false;

function start(d) {
  if (started) return;
  started = true;
  boot(d).catch((err) => {
    console.error('[shell] boot failed', err);
    try { if (!app.viewId) go('lobby'); } catch (err2) { /* nothing left to try */ }
  });
}

async function boot(d) {
  try {
    const hs = d && typeof d === 'object' && d.save ? L.migrate(d.save) : null;
    if (hs && (Number(hs.rev) || 0) >= (Number(save.rev) || 0)) save = hs;
  } catch (err) {
    console.error('[shell] hot data', err);
  }
  initToasts();
  initHeader();
  initGlobalListeners();
  refreshHeader();
  await modulesReady;
  try { announced = new Set(doneMap().keys()); } catch (err) { announced = new Set(); }
  refreshHeader();
  go(save.lastResult || save.current ? 'draft' : 'lobby');
  try {
    const p = store.connect((remote) => {
      if (setSave(remote)) toast('계정에 저장된 진행 상황을 불러왔어요', { kind: 'good', icon: 'check' });
    });
    if (p && typeof p.catch === 'function') p.catch((err) => console.warn('[shell] store.connect', err));
  } catch (err) {
    console.warn('[shell] store.connect', err);
  }
  // 거래소: reconcile + settle in the background once the game is up (a seller is paid without opening the
  // 거래소). bootTrade waits a moment and store.cloud() waits for the first cloud read: the first paint is done.
  try {
    if (tradeMod && typeof tradeMod.bootTrade === 'function') tradeMod.bootTrade(app);
  } catch (err) {
    console.error('[shell] bootTrade', err);
  }
}

try {
  window.claude?.hot?.snapshot?.(() => ({ save }));
} catch (err) {
  console.warn('[shell] hot snapshot', err);
}
try {
  if (window.claude?.hot?.ready) window.claude.hot.ready(start);
  else start(window.claude?.hot?.data ?? {});
} catch (err) {
  console.error('[shell] boot', err);
  start({});
}
