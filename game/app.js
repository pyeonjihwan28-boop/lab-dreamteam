// app.js — shell agent (SPEC 4.6).
// Builds the one `app` object every view and modal receives: router with an error boundary,
// <dialog>-based dialog/confirm, toasts, clipboard copy with a fallback, a tiny WebAudio synth,
// fly() FLIP helper, header, settings modal, the lobby (lobby.js: the game-style main screen; the tournament
// status is one of its dialogs) and boot
// (hot-reload snapshot, store wiring, visibilitychange: flush when hidden, adopt another tab's newer save when shown).
//
// draft.js, meta.js, stadium.js (the 경기장 리그, SPEC 3.19 / 4.10; it replaced cup.js on 2026-12-19) and trade.js (the 거래소, card trading:
// docs/02-systems/card-trading.md) are loaded with dynamic import() so a failure in one of them shows an
// error panel for that view instead of blanking the whole app. trade.js also gets app.store (cloud handles,
// the one-tab trade lock, tradeCommit) and runs a background reconcile + settle after boot (bootTrade).

import * as D from './data.js';
import * as L from './logic.js';
import * as S from './store.js';
import * as A from './art.js';
import * as C from './components.js';
import * as LB from './lobby.js';
import { syncSeason, seasonEndText } from './league.js';
import { startPresence } from './presence.js';
import { createProfiles, SEEN_BEAT_MS } from './profile.js';
import { startUpdates } from './update.js';
import { VERSION } from './version.js';
import { profileView, friendsView, rankView, mailView, chatView, renameMe } from './social.js';
import { openTutorial, tutorialDue } from './tutorial.js';
import { mountLab, openLab, labOpen } from './lab.js';
import { mountWorld } from './world.js';
import { playIntro, introDue } from './intro.js';
import { startCoach, resumeCoach, coachActive } from './coach.js';
import { startHub } from './hub.js';
import { liveView, startLive, askLeave, callBusy } from './live.js';
import { cup4View, startCup4, cup4Busy } from './cup4.js';
import { startBgm } from './bgm.js';
import { installFirebaseCloud, retryFirebaseCloud, firebaseProblem, firebaseProblemText } from './cloud-firebase.js';
import { installSelectMenus, closeSelectMenu } from './select-menu.js';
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

const VIEW_IDS = ['lobby', 'draft', 'album', 'shop', 'records', 'missions', 'stadium', 'bestxi', 'trade', 'profile', 'friends', 'rank', 'mail', 'chat', 'live', 'cup4'];
const SAVE_STATUS = { cloud: '계정에 저장됨', local: '이 기기에 저장됨', none: '저장되지 않음' };
const INV = [
  { key: 'reroll', name: '리롤 티켓', shopId: 'reroll1', icon: 'ticket' },
  { key: 'charm', name: '행운 부적', shopId: 'charm', icon: 'charm' },
  { key: 'mom', name: 'MOM 티켓', shopId: 'mom', icon: 'mom' },
  // DEC-0014: from the 베스트 VII goals (not sold); one gives a copy of any card in the 도감 card detail
  { key: 'pick', name: '카드 선택권', shopId: null, icon: 'pick' },
];

/* ------------------------------------------------------------------ state */

const db = D.buildDB();
const store = S.createStore({ version: VERSION });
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

/** Master level of the synth voices (every sfx goes through it). */
const SFX_MASTER = 0.38;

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
      // Louder at the user's request (2026-12-18 "소리 더 크게": 0.2 -> 0.45; 2026-12-20 "전체 소리 더 크게
      // 들리게": 0.45 -> 0.9; "소리 좀 줄여" the same day: 0.9 -> 0.65; "좀만 더줄여 소리": 0.65 -> 0.5; "더 줄이기": 0.5 -> 0.38). A compressor after the master keeps
      // overlapping voices (fanfare, goal) from clipping.
      master.gain.value = SFX_MASTER;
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

/**
 * 효과음 파일 (2026-12-22, the user's "이것도" on the pack of sounds they sent): three short recorded effects of the
 * hand-played match beside the game (sfx/*.wav: CC0, made with plinkfx; sfx/SOUNDS-LICENSE.txt). vol is low on
 * purpose (the user asked for quieter sound three times), and every one goes through the same master and the same
 * 소리 switch as the other effects. A file that is not there (the one-file version) or not loaded yet: `else` plays
 * in its place, or nothing. gap: the same sample not twice within this many seconds.
 */
const SAMPLES = {
  kick: { file: 'sfx/ball-kick.wav', vol: 0.26, else: 'stop', gap: 0.06 },
  kickSoft: { file: 'sfx/ball-kick.wav', vol: 0.11, else: '', gap: 0.12 },
  net: { file: 'sfx/net-swish.wav', vol: 0.28, else: '', gap: 0.3 },
  whistle: { file: 'sfx/whistle.wav', vol: 0.75, else: 'click', gap: 0.3 },
  // the crowd at my goal (the owner's "관중 함성도 있으면 쓰고", 2026-12-22): one short cheer, never a running crowd noise
  cheer: { file: 'sfx/crowd-cheer.wav', vol: 0.5, else: '', gap: 1.5 },
  post: { file: 'sfx/metal-clang.wav', vol: 0.2, else: 'miss', gap: 0.3 },
};
const sampleBuf = new Map();   // file -> AudioBuffer | null (asked for, not there yet or not there at all)
const sampleAt = new Map();    // name -> when it last played
function loadSample(file) {
  if (sampleBuf.has(file) || !actx || typeof fetch !== 'function') return;
  sampleBuf.set(file, null);
  fetch(file)
    .then((r) => (r && r.ok ? r.arrayBuffer() : null))
    .then((raw) => (raw ? actx.decodeAudioData(raw) : null))
    .then((buf) => { if (buf) sampleBuf.set(file, buf); })
    .catch(() => { /* the effect it stands in for plays */ });
}
/** Loads the match's effect files ahead of the first kick (the live screen calls it). */
function sfxWarm() {
  try { for (const k of Object.keys(SAMPLES)) loadSample(SAMPLES[k].file); } catch (err) { /* sound is optional */ }
}
/** Plays a sample: true when it sounded (or was held back as a repeat), false when its file is not there. */
function playSample(name, t) {
  const d = SAMPLES[name];
  const buf = sampleBuf.get(d.file);
  if (!buf) { loadSample(d.file); return false; }
  if (t - (sampleAt.get(name) || -9) < d.gap) return true;
  sampleAt.set(name, t);
  const src = actx.createBufferSource();
  src.buffer = buf;
  const g = actx.createGain();
  g.gain.value = d.vol;
  src.connect(g);
  g.connect(master);
  src.start(t);
  return true;
}

function sfx(name) {
  try {
    markPlayed();
    if (!actx || !master || save?.settings?.sound === false) return;
    if (actx.state === 'suspended') actx.resume().catch(() => {});
    const t0 = actx.currentTime + 0.005;
    if (SAMPLES[name]) {
      if (playSample(name, t0)) return;
      name = SAMPLES[name].else;
    }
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

// The second click of a double click (or double tap) lands on what the first one brought up: it closed a dialog before
// anybody had seen it, or pressed its button and paid twice (F15, F22). So a new dialog takes the player's clicks only
// after it has stood for a moment, and a screen can ask whether a dialog closed just now (app.recentlyClosed).
const DLG_SETTLE_MS = 420;
let lastDialogClose = -Infinity;
/** Whether a dialog closed within the last `ms`: a click that comes now was meant for it. */
const recentlyClosed = (ms = 450) => performance.now() - lastDialogClose < ms;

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
    lastDialogClose = performance.now();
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
    if (!e.isTrusted || performance.now() - openedAt >= DLG_SETTLE_MS) return;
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
  if (home) home.onclick = goHome;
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

// The logo leads to the lobby from anywhere. On the match screen it goes the way of the match's own back button right
// under it (live.js askLeave: a question while a match against somebody runs, none in a 연습 or after the end): one slip
// cost the coins at stake or the tournament without a word (F35). false: the player stays, or the match leads on itself.
// The room of an 온라인 토너먼트 is left through its own button for the same reason: it asks, and the fee is gone after it.
async function goHome() {
  const room = app.viewId === 'cup4' && safe(() => cup4Busy(), false) ? $('#view [data-act="leave"]') : null;
  if (room) { room.click(); return; }
  sfx('click');
  if (app.viewId === 'live') {
    try { if (await askLeave() !== true) return; } catch (err) { console.error('[shell] askLeave', err); }
  }
  go('lobby');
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
// 실시간 접속자 수 in the header (presence.js): shown only while the shared cloud answers.
let onlineNow = 0; // the last count, for the lobby's own pill (the lobby has no header bar)
function showOnline(n) {
  const ok = Number.isInteger(n) && n >= 1;
  onlineNow = ok ? n : 0;
  paintLobbyOnline();
  const el = $('#hdr-online');
  const num = $('#hdr-online-n');
  if (!el || !num) return;
  if (ok) {
    num.textContent = fmt(n);
    el.setAttribute('aria-label', `지금 ${fmt(n)}명 접속 중`);
  }
  if (el.hidden === ok) {
    el.hidden = !ok;
    fitHeader();
  }
}
function paintLobbyOnline() {
  const el = $('#lob-online');
  const num = $('#lob-online-n');
  if (!el || !num) return;
  if (onlineNow >= 1) {
    num.textContent = fmt(onlineNow);
    el.setAttribute('aria-label', `지금 ${fmt(onlineNow)}명 접속 중`);
  }
  el.hidden = !(onlineNow >= 1);
  // the GitHub Pages copy whose Firebase project does not answer: say so where the count would be
  const off = $('#lob-online-off');
  if (off) off.hidden = onlineNow >= 1 || !safe(() => firebaseProblem(), null);
}
/** Why the count and the 거래소 are closed on the GitHub Pages copy, with one more attempt on request. */
let presence = null;
async function showFirebaseHelp() {
  const t = safe(() => firebaseProblemText(), { title: '', text: '', why: '' });
  if (!t.title) return;
  const again = await dialog({
    title: t.title,
    body: `<p class="dlg-text">${esc(t.text)}</p>${t.why ? `<p class="dlg-text">${esc(t.why)}</p>` : ''}<p class="dlg-text">나머지 게임은 그대로 할 수 있어요.</p>`,
    actions: [
      { label: '닫기', kind: 'ghost', value: false },
      { label: '다시 연결', kind: 'primary', value: true },
    ],
  });
  if (again !== true) return;
  let ok = false;
  try { ok = await retryFirebaseCloud(); } catch (err) { ok = false; }
  try { if (presence) await presence.beat(); } catch (err) { /* the next round */ }
  paintLobbyOnline();
  refreshLobby();
  const now = safe(() => firebaseProblemText(), { title: '' });
  if (ok && !now.title) toast('연결됐어요', { kind: 'good', icon: 'check' });
  else toast(now.title || '아직 연결되지 않았어요', { kind: 'bad', icon: 'info' });
}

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
  try { closeSelectMenu(false); } catch (err) { /* ignore */ }
  clearTimeout(redrawT);
  staleView = false; // this draws the save as it is now
  const relined = syncBestXI();
  if ((closeSeason() || relined) && !adopting) {
    try { store.save(save); } catch (err) { console.error('[shell] store.save', err); }
  }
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
      '<p class="muted">진행 상황은 저장돼 있어요. 로비에서 다시 시도하세요.</p>' +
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
    if (name === 'tutorial') return await openTutorial(app);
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

// The 베스트 VII is always the strongest lineup of the 도감 (logic.syncBestXI, 2026-12-20): put it there whenever
// the save may have changed - before every commit and before every screen. true = the lineup changed.
function syncBestXI() {
  try { return !!L.syncBestXI(save).changed; } catch (err) { console.error('[shell] syncBestXI', err); return false; }
}

// 레전드 시즌 (league.js syncSeason, 2026-12-22): a month that is over is closed before a screen is drawn or a change is
// stored; its rank is told once. true = the save changed.
function closeSeason() {
  try {
    const r = syncSeason(save, app.now());
    if (r) toast(seasonEndText(r), { kind: 'good', icon: 'trophy' });
    return !!r;
  } catch (err) { console.error('[shell] syncSeason', err); return false; }
}

function commit() {
  if (adopting) { refreshHeader(); return; } // only drawing what another tab stored: that writes nothing
  syncBestXI();
  closeSeason();
  let fresh = [];
  try { fresh = takeNewCompletions(); } catch (err) { console.error('[shell] missions', err); }
  const mine = save;
  try { store.save(save); } catch (err) { console.error('[shell] store.save', err); }
  if (save !== mine) return; // refused: another tab's newer save took its place (onNewer), what was done here is gone
  refreshHeader();
  if (app.viewId === 'lobby') {
    try { refreshLobby(); } catch (err) { console.error('[shell] lobby refresh', err); }
  }
  announce(fresh);
  shareProfileSoon();
}

// 계정: what others see of this account (profile.js) follows the save. A change is written a few seconds after
// the last commit (one write for a burst of commits); profiles.publish itself skips a document that did not
// change and keeps writes at least 15 s apart ('wait': asked again then).
// 배경음 (bgm.js): the owner's songs beside the game (bgm.mp3, music/), when there are any
let bgm = null;
// held: silent for a while whatever the setting says (a microphone that is on would send the music along)
let musicHold = false;

// 지금 나오는 노래: the song that plays is named in a small tag at the lower left. It stays up for as long as music
// plays (the user's "이거 항상 떠있게", 2026-12-21; at first it showed for five seconds as a song started) and
// flashes once when the next song starts. It takes no presses. Without music (설정 > 배경음 off, no song) it is away.
const songLine = (n) => (n ? `${n.title}${n.artist ? ` · ${n.artist}` : ''}` : '');
function showTrack(n) {
  try {
    let el = document.getElementById('bgm-now');
    const on = !!n && !!(save && save.settings && save.settings.music !== false);
    if (!on) { if (el) el.classList.remove('is-on', 'is-new'); return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'bgm-now';
      el.className = 'bgm-now';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
    }
    const html = `${ic('music', 22)}<span class="bgm-now-t"><small>지금 나오는 노래</small><b>${esc(n.title)}</b>${n.artist ? `<i>${esc(n.artist)}</i>` : ''}</span>`;
    const fresh = el.dataset.file !== n.file;
    if (fresh) { el.innerHTML = html; el.dataset.file = n.file; }
    el.classList.add('is-on');
    if (fresh) { el.classList.remove('is-new'); void el.offsetWidth; el.classList.add('is-new'); }
  } catch (err) { /* no tag */ }
}

let profileT = 0;
function shareProfileSoon(ms = 4000) {
  clearTimeout(profileT);
  profileT = setTimeout(async () => {
    let r = 'error';
    try { r = await app.profiles.publish(save); } catch (err) { r = 'error'; }
    if (r === 'wait') shareProfileSoon(16000);
  }, ms);
}

// Replace the whole save (import / remote / reset), persist it, re-render. Revs only grow.
function setSave(next) {
  let m = null;
  try { m = L.migrate(next); } catch (err) { console.error('[shell] migrate', err); }
  if (!m) return false;
  m.rev = Math.max(Number(m.rev) || 0, Number(save?.rev) || 0);
  save = m;
  try { store.save(save); } catch (err) { console.error('[shell] store.save', err); }
  tookSave();
  redraw();
  return true;
}

/* ------------------------------------------------------------------ another tab's save */

// Every tab of this browser holds the save in memory and writes the same localStorage key. The newest one counts (the
// highest rev): a tab takes it over the moment another tab has stored it (the storage event; F04, F33, F47), and
// store.save() refuses to write over one this tab has not taken yet. Taking over writes nothing (store.adoptOtherTab
// says why), so while the screen is drawn from it (`adopting`) commits are held back too.
const SYNC_TOLD_MS = 60000;
let adopting = false;
let redrawT = 0;
let staleView = false;       // taken over while this tab was hidden: drawn when it is shown again
let syncToldAt = -Infinity;
let unreadableDlg = null;    // the open question about a save that could not be read (askUnreadable)

/** The save in memory is another one now: what was announced, the music (설정 > 배경음) and the header follow it. */
function tookSave() {
  try { if (bgm) bgm.sync(); } catch (err) { /* no music */ }
  try { announced = new Set(doneMap().keys()); } catch (err) { announced = new Set(); }
  refreshHeader();
  if (unreadableDlg && !store.unreadable()) unreadableDlg.close(null);
}

/** Whether two saves differ in anything but when they were written. */
function differs(a, b) {
  const text = (x) => JSON.stringify({ ...x, rev: 0, savedAt: 0 });
  try { return text(a) !== text(b); } catch (err) { return true; }
}

/**
 * Takes over what another tab of this browser has stored since, when it is newer; true when it did. The screen is
 * drawn again from it, but not a running match: that goes on, what it settles lands on the newer save, and leaving it
 * draws the rest. refused: store.save() turned down a save of this tab, so the last thing done here is gone; the
 * caller may still be at work on its screen, so that is drawn a moment later.
 */
function syncFromOtherTab({ refused = false } = {}) {
  const next = safe(() => store.adoptOtherTab(), null);
  if (!next) return false;
  const changed = differs(save, next);
  save = next;
  tookSave();
  if (!changed || !app.viewId || app.viewId === 'live') return true;
  if (document.visibilityState === 'hidden') { staleView = true; return true; } // drawn, and said, when it is shown again
  if (refused) {
    clearTimeout(redrawT);
    redrawT = setTimeout(redraw, 0);
    toast('다른 탭에서 먼저 저장했어요 · 방금 한 것은 저장되지 않았어요', { kind: 'bad', icon: 'info' });
  } else {
    redraw();
    tellSynced();
  }
  return true;
}
function tellSynced() {
  if (performance.now() - syncToldAt < SYNC_TOLD_MS) return; // two windows side by side: not at every step
  syncToldAt = performance.now();
  toast('다른 탭에서 저장한 진행 상황을 불러왔어요', { kind: 'info' });
}

/** Draws the current screen again from the save, where the player was: the scroll and a half-typed line stay. */
function redraw() {
  clearTimeout(redrawT);
  if (!app.viewId || app.viewId === 'live') return;
  if (document.visibilityState === 'hidden') { staleView = true; return; }
  staleView = false;
  adopting = true;
  try {
    // the lobby changes in place (its chat stays connected and open)
    if (app.viewId === 'lobby') { refreshLobby(); return; }
    const old = $('#view > .view');
    const top = old ? old.scrollTop : 0;
    const f = document.activeElement;
    const typed = f && f.id && old && old.contains(f) && f.matches('textarea, input:not([type="checkbox"]):not([type="radio"])') ? { id: f.id, value: f.value } : null;
    // what the player chose on it (stadium.js place: the open tab, the team); else the same params object as before
    const at = current && typeof current.place === 'function' ? safe(() => current.place(), null) : null;
    go(app.viewId === 'draft' && !save.current && !save.lastResult ? 'lobby' : app.viewId, at ? { ...currentParams, ...at } : currentParams);
    const now = $('#view > .view');
    if (now) now.scrollTop = top;
    const again = typed ? document.getElementById(typed.id) : null;
    if (again && again.value !== undefined) {
      again.value = typed.value;
      again.focus({ preventScroll: true });
      again.dispatchEvent(new Event('input', { bubbles: true })); // the view's button beside it follows the text
    }
  } catch (err) {
    console.error('[shell] redraw', err);
  } finally {
    adopting = false;
  }
}

/* ------------------------------------------------------------------ settings modal */

let settingsOpen = false;

// "제목 · 가수 (2 / 5)" of the song that plays, or that there is none
function songText() {
  const n = safe(() => (bgm ? bgm.now() : null), null);
  if (!n || (bgm && bgm.state() === 'none')) return '노래 없음';
  return `${songLine(n)}${n.count > 1 ? ` (${n.index} / ${n.count})` : ''}`;
}

function settingsHTML() {
  const sound = save.settings?.sound !== false;
  // 빠른 공개 is gone from here and from the draft screen (the user's "빠른 공개 없애", 2026-12-20)
  const st = safe(() => store.status(), 'none');
  const key = SAVE_STATUS[st] ? st : 'none';
  // 백업 코드, 백업 불러오기 and 처음부터 다시 were taken out of this dialog on the user's word (2026-12-20,
  // "이거 3개는 없애"). logic.exportCode / importCode and newSave stay: only the controls are gone.
  const note =
    key === 'cloud'
      ? '계정에 저장 · 다른 기기에서도 이어서 가능'
      : key === 'local'
        ? '이 브라우저에만 저장돼요.'
        : '저장 불가 · 창을 닫으면 진행 상황이 사라질 수 있음';
  return `<div class="set">
  <div class="set-group">
    <label class="switch"><input type="checkbox" id="set-sound"${sound ? ' checked' : ''}><span>소리<small>버튼, 스핀, 골 효과음</small></span></label>
    <label class="switch"><input type="checkbox" id="set-music"${save.settings.music !== false ? ' checked' : ''}><span>배경음<small>${bgm && bgm.state() === 'none' ? '노래 파일이 아직 없어요' : '게임 폴더에 넣은 노래가 나와요'}</small></span></label>
  </div>
  <div class="set-group" id="set-songs">
    <div class="set-row"><span class="set-k">지금 노래</span><span class="set-song" id="set-song">${esc(songText())}</span></div>
    <div class="set-row set-song-btns">
      <button type="button" class="btn btn-ghost btn-sm" id="set-song-prev">이전 곡</button>
      <button type="button" class="btn btn-ghost btn-sm" id="set-song-next">다음 곡</button>
      <button type="button" class="btn btn-ghost btn-sm" id="set-song-refresh">노래 목록 새로 고침</button>
    </div>
    <p class="set-note">music 폴더에 노래 파일을 넣으면 섞어서 재생</p>
  </div>
  <div class="set-group">
    <div class="set-row"><span class="set-k">게임 방법</span><button type="button" class="btn btn-ghost btn-sm" id="set-tutorial">튜토리얼 다시 보기</button></div>
    <div class="set-row"><span class="set-k">인트로</span><button type="button" class="btn btn-ghost btn-sm" id="set-intro">인트로 보기</button></div>
  </div>
  <div class="set-group">
    <div class="set-row"><span class="set-k">저장 상태</span><span class="set-status is-${key}" id="set-status"><span class="dot" aria-hidden="true"></span>${esc(SAVE_STATUS[key])}</span></div>
    <p class="set-note">${esc(note)}</p>
  </div>
  <p class="set-foot">/// LAB FOOTBALL CUP · 연구실 드림팀</p>
</div>`;
}

function bindSettings(d, close) {
  const q = (sel) => d.querySelector(sel);
  const sound = q('#set-sound');
  if (sound) sound.onchange = () => {
    ensureSettings();
    save.settings.sound = !!sound.checked;
    commit();
    if (sound.checked) { audioUnlock(); sfx('click'); }
  };
  const intro = q('#set-intro');
  if (intro) intro.onclick = () => {
    sfx('click');
    try { if (typeof close === 'function') close(null); } catch (err) { /* ignore */ }
    setTimeout(() => { playIntro(app).catch(() => {}); }, 80);
  };
  const tut = q('#set-tutorial');
  if (tut) tut.onclick = () => {
    sfx('click');
    try { if (typeof close === 'function') close(null); } catch (err) { /* ignore */ }
    setTimeout(() => { openModal('tutorial'); }, 60);
  };
  const music = q('#set-music');
  if (music) music.onchange = () => {
    ensureSettings();
    save.settings.music = !!music.checked;
    commit();
    sfx('click');
    try { if (bgm) bgm.sync(); } catch (err) { /* no music */ }
    // the song tag follows the switch (bgm.js says itself when a song starts or stops)
    try { showTrack(music.checked && bgm && bgm.state() === 'playing' ? bgm.now() : null); } catch (err) { /* no tag */ }
  };
  // 재생 목록: 이전 곡 / 다음 곡, and looking again for songs that were put in since
  const song = q('#set-song');
  const showSong = () => { if (song) song.textContent = songText(); };
  const turn = (dir) => () => {
    sfx('click');
    try { if (bgm) { if (dir > 0) bgm.next(); else bgm.prev(); } } catch (err) { /* no music */ }
    showSong();
  };
  if (q('#set-song-prev')) q('#set-song-prev').onclick = turn(-1);
  if (q('#set-song-next')) q('#set-song-next').onclick = turn(1);
  const again = q('#set-song-refresh');
  if (again) again.onclick = async () => {
    sfx('click');
    again.disabled = true;
    let n = 0;
    try { n = bgm ? await bgm.refresh() : 0; } catch (err) { n = 0; }
    again.disabled = false;
    showSong();
    toast(n > 0 ? `노래 ${n}곡을 찾았어요` : '노래 파일을 찾지 못했어요', { kind: n > 0 ? 'good' : 'info', icon: 'music' });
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

// The 플레이 button: what a press does next (a new draft, the draft in progress, or its result).
function ctaState() {
  let label = '드림팀 드래프트';
  let glyph = 'play';
  if (save.lastResult) {
    label = '결과 보기';
    glyph = 'trophy';
  } else if (save.current && Array.isArray(save.current.slots)) {
    const slots = save.current.slots;
    label = `이어하기 (${slots.filter(Boolean).length}/${slots.length || 7})`;
  }
  return { label, glyph, sub: ctaSubText() };
}

// One short line under the 플레이 button: what a spin costs (logic.spinCost, the user's rule of
// 2026-12-18, "스핀한번 하는데도 코인들게"), and that the coins are short when they are (no free spin since 2026-12-19).
// '' with a pending result (no spins left) or a logic.js without a spin price.
function ctaSubText() {
  if (save.lastResult || typeof L.spinCost !== 'function') return '';
  const p = safe(() => L.spinCost(save), null);
  const cost = Math.round(Number(p && p.cost));
  if (!(cost > 0)) return '';
  // the plain price line is gone (the user's "이거 삭제" on it, 2026-12-20); only the warning stays
  return p.short ? `스핀 1번에 ${fmt(cost)}코인 · 지금은 코인이 모자라요` : '';
}

function signed(n) {
  const v = Number(n) || 0;
  return v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0';
}

// 대회 현황: the real tournament's table, results, scorers and next matches (the lobby's dialog).
function statusHTML() {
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
    <span class="lb-brush" aria-hidden="true">${brush(520, 220, '#121212')}</span>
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
  </div>
</section>`;
}

// What lobby.js needs from the shell: the 거래소 tile (trade.js), the 대회 현황 panel, the 플레이 button's state.
function lobbyCtx() {
  return {
    tradeTile: () => (tradeMod && typeof tradeMod.tradeTile === 'function' ? tradeMod.tradeTile(app) : null),
    statusHTML,
    cta: ctaState(),
    start() {
      if (save.lastResult || save.current) go('draft');
      else openModal('formation');
    },
  };
}

function refreshLobby() {
  const root = $('#view > .view[data-view="lobby"]');
  if (!root) return;
  LB.refreshLobby(root, app, lobbyCtx());
}

let lobbyTick = 0;
// When the game opens (the first time the lobby shows in this tab's session): the 튜토리얼 for a new player, then
// the request for a name while the account has none (the user's "게임 열때마다 이름 설정 요청띄워", 2026-12-20).
// Once per opened tab: a reload inside the tab (the automatic update) does not ask again; a new tab or window does.
const GREET_KEY = 'lab-dreamteam.greeted';
let greeted = false;
function greetSoon() {
  if (greeted) return;
  greeted = true;
  let seen = false;
  try { seen = window.sessionStorage.getItem(GREET_KEY) === '1'; } catch (err) { seen = false; }
  if (seen) return;
  // a very first visit opens with the intro at once; other greetings let the lobby settle first
  setTimeout(() => {
    greet().catch((err) => console.error('[shell] greet', err));
  }, introDue(save, safe(() => window.localStorage, null)) ? 0 : 450);
}
async function greet() {
  const quiet = () => app.viewId === 'lobby' && !document.querySelector('dialog[open]');
  if (!quiet()) { greeted = false; return; } // something else is up: the next time the lobby shows
  const first = tutorialDue(save);
  // the very first visit: the intro (intro.js), before anything is asked
  if (introDue(save, safe(() => window.localStorage, null))) { try { await playIntro(app); } catch (err) { console.error('[shell] intro', err); } }
  if (!L.profileName(save)) {
    if (!quiet()) { greeted = false; return; }
    if (await renameMe(app, { first: true })) {
      app.refreshLobby();
      if (app.profiles) app.profiles.publish(save, { force: true }).catch(() => {});
    }
  }
  if (first && !quiet()) { greeted = false; return; }
  // only now, with its dialogs through: a reload in the middle of them (an update, F5) greets again (F57)
  try { window.sessionStorage.setItem(GREET_KEY, '1'); } catch (err) { /* asks again after a reload */ }
  // a new player: the hands-on tutorial (coach.js) starts by itself, after the name request so that no dialog
  // comes up in the middle of it (the user's "처음 사용자한테는 그 화면 튜토리얼 자동으로 하게", 2026-12-21). 끝내기
  // ends it; the explanation in ten scenes stays in 설정 and in the 우편함's 공지.
  if (first && !coachActive()) {
    try { if (L.setSetting(save, 'tutorial', true)) commit(); } catch (err) { /* asked again next time */ }
    startCoach(app);
  }
}

let worldStop = () => {};   // stops the lobby's 전체 채팅 watch
const lobbyView = {
  id: 'lobby',
  render(root) {
    root.classList.add('lob-view');
    // the lobby's own top bar shows the coins (with the shop's +): the header's pill would be a second one
    $('#hdr')?.classList.add('is-lobby');
    root.innerHTML = LB.lobbyHTML(app, lobbyCtx());
    paintLobbyOnline();
    try { worldStop(); } catch (err) { /* ignore */ }
    try { worldStop = mountWorld(app, root); } catch (err) { worldStop = () => {}; console.error('[shell] world chat', err); }   // 전체 채팅 (world.js)
    root.onclick = (e) => {
      if (e.target && e.target.closest && e.target.closest('#lob-online-off')) { showFirebaseHelp(); return; }
      LB.onLobbyClick(e, app, lobbyCtx());
    };
    greetSoon();
    clearInterval(lobbyTick);
    // the countdowns: the 보관함's packs (seconds under an hour) and the special stadium's
    lobbyTick = setInterval(() => {
      try { if (root.isConnected) LB.tickLobby(root, app, lobbyCtx()); } catch (err) { /* ignore */ }
    }, 1000);
  },
  leave() {
    clearInterval(lobbyTick);
    lobbyTick = 0;
    try { worldStop(); } catch (err) { /* ignore */ }
    worldStop = () => {};
    $('#hdr')?.classList.remove('is-lobby');
  },
};
views.lobby = lobbyView;

/* ------------------------------------------------------------------ the app object */

const app = {
  db,
  get save() { return save; },
  openLab() { openLab(); },   // 랩's panel (lab.js): the 공지's "랩에게 물어보기"
  setSave,
  commit,
  /** Takes over a newer save of another tab, without writing; true when it did (the screen was drawn again). */
  syncFromOtherTab: () => syncFromOtherTab(),
  go,
  // the store (trade.js: cloud(), tradeLock, tradeCommit, otherTabSave) and a lobby tile refresh for
  // state that changes outside a commit (the 거래소 connection status)
  store,
  refreshLobby() {
    if (app.viewId !== 'lobby') return;
    try { refreshLobby(); } catch (err) { console.error('[shell] lobby refresh', err); }
  },
  viewId: null,
  // 계정: the profiles of the shared store (profile.js) and an account's open 판매 (trade.js)
  profiles: createProfiles({ cloud: () => store.cloud(), db }),
  salesOf: (uid) => (tradeMod && typeof tradeMod.salesOf === 'function' ? tradeMod.salesOf(app, uid) : Promise.resolve(null)),
  openModal,
  // 직접 해 보는 튜토리얼 (coach.js): the coach beside the real screens
  startCoach: () => startCoach(app),
  coachActive,
  dialog,
  recentlyClosed,
  confirm: confirmDialog,
  toast,
  sfx,
  sfxWarm,
  /** The music is silent while `on` (live.js: my microphone is on), and comes back after. */
  holdMusic(on) { musicHold = !!on; try { if (bgm) bgm.sync(); } catch (err) { /* no music */ } },
  get reducedMotion() { return !!(rmq && rmq.matches); },
  // 빠른 공개 was a setting until 2026-12-20 (the user's "빠른 공개 없애"): no player can switch reveals off any more, and
  // save.settings.fast is not read. The play-through tests still skip the waits, with this key in localStorage.
  fast: (() => { try { return window.localStorage.getItem('lab-dreamteam.dev-fast') === '1'; } catch (err) { return false; } })(),
  fly,
  copy,
  now: () => new Date(),
};

/* ------------------------------------------------------------------ boot */

views.profile = profileView;
views.friends = friendsView;
views.rank = rankView;
views.mail = mailView;
views.chat = chatView;
views.live = liveView;   // the hand-played 온라인 대전 (live.js)
views.cup4 = cup4View;   // the room of an 온라인 4강 토너먼트 (cup4.js)

const modulesReady = Promise.allSettled([import('./draft.js'), import('./meta.js'), import('./stadium.js'), import('./trade.js')]).then(([dr, mt, sd, tr]) => {
  if (tr.status === 'fulfilled') {
    tradeMod = tr.value;
    if (tradeMod.tradeView && typeof tradeMod.tradeView.render === 'function') views.trade = tradeMod.tradeView;
    else console.error('[shell] trade.js does not export tradeView');
  } else {
    console.error('[shell] trade.js failed to load', tr.reason);
  }
  if (sd.status === 'fulfilled') {
    const { stadiumView } = sd.value;
    if (stadiumView && typeof stadiumView.render === 'function') views.stadium = stadiumView;
    else console.error('[shell] stadium.js does not export stadiumView');
  } else {
    console.error('[shell] stadium.js failed to load', sd.reason);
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

// Errors nobody caught: logged, and said in one calm line at most once a minute, so that neither the player nor a tester
// is left with a button that does nothing for no reason. No line about what the game does without or cannot help: the
// network, a refused Firebase, song or font request, a sound the browser holds back, a browser extension.
const ERR_TOLD_MS = 60000;
const ERR_QUIET_RE = /firebase|firestore|identitytoolkit|securetoken|googleapis|fetch|load failed|network|timeout|abort|not ?allowed|resizeobserver loop|^script error/i;
const ERR_ELSEWHERE_RE = /firebase|gstatic\.com|googleapis\.com|extension:\/\//i;
let errToldAt = -Infinity;
function onUncaught(e) {
  try {
    const err = e.type === 'unhandledrejection' ? e.reason : e.error || e.message;
    const what = `${(err && err.name) || ''} ${(err && err.code) || ''} ${(err && err.message) || err || ''}`.trim();
    if (!what || ERR_QUIET_RE.test(what) || ERR_ELSEWHERE_RE.test(`${e.filename || ''} ${(err && err.stack) || ''}`)) {
      console.warn('[shell] uncaught', err);
      return;
    }
    console.error('[shell] uncaught', err);
    if (performance.now() - errToldAt < ERR_TOLD_MS) return;
    errToldAt = performance.now();
    toast('작은 문제가 있었어요 · 화면이 이상하면 새로 고침', { kind: 'info', icon: 'info' });
  } catch (err2) { /* never an error about an error */ }
}

function initGlobalListeners() {
  const G = (window.__ldtShell = window.__ldtShell || {});
  if (typeof G.cleanup === 'function') {
    try { G.cleanup(); } catch (err) { /* ignore */ }
  }
  const onGesture = () => audioUnlock();
  // A tab coming back into view shows what another tab of this browser saved meanwhile, before the player goes on
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') { flushStore(); return; }
    syncFromOtherTab();
    if (staleView) { redraw(); if (!staleView) tellSynced(); }
  };
  const onStorage = (e) => { if (e.key === S.SAVE_KEY) syncFromOtherTab(); };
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
  window.addEventListener('storage', onStorage);
  store.onNewer(() => syncFromOtherTab({ refused: true }));
  window.addEventListener('error', onUncaught);
  window.addEventListener('unhandledrejection', onUncaught);
  window.addEventListener('pagehide', flushStore);
  try { rmq?.addEventListener('change', onMotion); } catch (err) { /* ignore */ }
  onMotion();
  G.cleanup = () => {
    document.removeEventListener('pointerdown', onGesture, true);
    document.removeEventListener('pointerup', onGesture, true);
    document.removeEventListener('keydown', onGesture, true);
    offUiSounds();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('storage', onStorage);
    store.onNewer(null);
    window.removeEventListener('error', onUncaught);
    window.removeEventListener('unhandledrejection', onUncaught);
    window.removeEventListener('pagehide', flushStore);
    try { rmq?.removeEventListener('change', onMotion); } catch (err) { /* ignore */ }
  };
}

/**
 * Whether the automatic update may reload the page now: only from the lobby with nothing under way there - no dialog,
 * no open talk (랩, 전체 채팅), no field being typed in (F58), no match or tournament being called together.
 */
function canReload() {
  if (app.viewId !== 'lobby' || document.querySelector('dialog[open]')) return false;
  if (labOpen() || document.querySelector('#lob-chat-panel:not([hidden])')) return false;
  const f = document.activeElement;
  if (f && f.matches('input, textarea, select, [contenteditable="true"]')) return false;
  return !safe(() => cup4Busy(), false) && !safe(() => callBusy(app), false);
}

/** The account's save on claude.ai (store.connect: once per page, whoever asks first). */
const connectStore = () => store.connect((remote) => {
  if (setSave(remote)) toast('계정에 저장된 진행 상황을 불러왔어요', { kind: 'good', icon: 'check' });
});

/**
 * A save is stored but cannot be read. Never a new game without a word (it looked as if the whole collection was gone):
 * the player reads it again, goes on from the backup where there is one (store.js), or starts over. Until then
 * nothing is stored, and the unreadable text stays in this browser either way.
 */
async function askUnreadable() {
  try { window.__ldtBooted = true; } catch (err) { /* ignore */ } // the game runs and waits: no rescue reload (index.html)
  // on claude.ai the account keeps a copy of its own: with that nothing is lost and nothing to ask
  if (window.claude && typeof window.claude.use === 'function') await Promise.race([connectStore(), new Promise((r) => setTimeout(r, 2500))]);
  let again = false;
  while (store.unreadable()) {
    const old = safe(() => store.backup(), null);
    const day = old ? safe(() => new Date(old.at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }), '') : '';
    unreadableDlg = dialog({
      title: again ? '아직 읽지 못했어요' : '저장을 읽지 못했어요',
      en: 'SAVE',
      body: `<p class="dlg-text">저장된 진행 상황이 깨져 있어요 · 내용은 지우지 않고 보관했어요</p>${old ? `<p class="dlg-text">${esc(day)} 백업 · 코인 ${esc(fmt(old.save.coins))} · 도감 ${esc(fmt(safe(() => L.ownedCount(old.save), 0)))}장</p><p class="dlg-text"><button type="button" class="btn btn-ghost btn-block" id="save-backup">백업으로 이어 하기</button></p>` : ''}`,
      actions: [
        { label: '새로 시작하기', kind: 'ghost', value: 'new', id: 'save-new' },
        { label: '다시 읽기', kind: 'primary', value: 'again', id: 'save-again' },
      ],
      onOpen: (d, close) => {
        const b = d.querySelector('#save-backup');
        if (b) b.onclick = () => close('backup');
        try { d.querySelector('#save-again').focus(); } catch (err) { /* ignore */ }
      },
    });
    const v = await unreadableDlg;
    unreadableDlg = null;
    if (!store.unreadable()) break; // the account or another tab brought a readable one meanwhile
    if (v === 'new') save = store.startOver(L.newSave(new Date()));
    else if (v === 'backup' && old) save = store.startOver(old.save);
    else { save = loadLocal(); again = true; }
  }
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
  if (!store.unreadable()) refreshHeader();
  await modulesReady;
  if (store.unreadable()) await askUnreadable();
  tookSave();
  // The game always opens on the main screen (the user's "새로고침 하면 요거말고 메인화면 뜨게", 2026-12-20; until
  // then a draft in progress or a waiting result opened first). The 플레이 button says 이어하기 or 결과 보기 and
  // leads back: nothing of the draft is lost.
  go('lobby');
  // 자동 새로 고침 (update.js): the game has started (index.html's rescue stands down); a newer version on the
  // server replaces this one now, before the player has done anything, and later only from the lobby
  try { window.__ldtBooted = true; } catch (err) { /* ignore */ }
  // a coach that was running before a reload inside this tab goes on
  try { resumeCoach(app); } catch (err) { console.error('[shell] coach', err); }
  try { mountLab(app); } catch (err) { console.error('[shell] lab', err); }   // 랩, the helper at the lower right (lab.js)
  try { bgm = startBgm({ win: window, wanted: () => !musicHold && !!(save && save.settings && save.settings.music !== false), onTrack: showTrack }); } catch (err) { console.warn('[shell] bgm', err); }
  try {
    const updates = startUpdates({
      win: window,
      canReload,
      onNotice: (text) => toast(text, { kind: 'info', icon: 'info' }),
    });
    updates.check({ boot: true }).catch(() => {});
  } catch (err) {
    console.warn('[shell] updates', err);
  }
  // Outside claude.ai (github.io): the owner's Firebase project stands in for the platform's shared store, for the
  // visitor count and the 거래소 (cloud-firebase.js). false at once on claude.ai and while no project is set.
  try { await installFirebaseCloud(); } catch (err) { console.warn('[shell] firebase', err); }
  try {
    const p = connectStore();
    if (p && typeof p.catch === 'function') p.catch((err) => console.warn('[shell] store.connect', err));
  } catch (err) {
    console.warn('[shell] store.connect', err);
  }
  try { installSelectMenus(document); } catch (err) { console.warn('[shell] select menus', err); }
  try {
    presence = startPresence({
      // a Firebase start that failed is tried again with the count's rounds (at most every three minutes)
      cloud: async () => { try { await retryFirebaseCloud({ minGapMs: 180000 }); } catch (err) { /* no cloud */ } return store.cloud(); },
      onCount: showOnline, storage: safe(() => window.localStorage, null), doc: document, win: window,
    });
    shareProfileSoon(6000); // 계정: this account's profile, once the shared store answers
    // 친구 접속 표시 (2026-12-20): while the game is open the profile is written again every SEEN_BEAT_MS, so
    // friends see 접속 중 (profile.onlineState reads the profile's time). Also in a tab behind another window
    // (2026-12-21, the user's "나간게 아니라 다른 창에 있기만 해도"): that player has not left and can be invited. For the
    // first PRESENCE_HIDDEN_MS only: after that publish() writes nothing ('hidden'), and hub.js writes at once when the
    // tab is shown again.
    setInterval(() => {
      syncFromOtherTab(); // what others see of this account is never an older save's name or trophies
      try {
        const p = app.profiles.publish(save, { force: true });
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (err) { /* the next round */ }
    }, SEEN_BEAT_MS);
    // closing the game says so at once (best effort: the browser may cut the write short), coming back too
    window.addEventListener('pagehide', () => { try { const p = app.profiles.publish(save, { force: true, away: true }); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (err) { /* gone */ } });
    window.addEventListener('pageshow', (e) => { if (!e || !e.persisted) return; try { const p = app.profiles.publish(save, { force: true }); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch (err) { /* the next beat */ } });
    startHub(app);          // 우편함: friend requests, chats and 공지 (hub.js)
    startLive(app);         // 온라인 대전: invitations to a hand-played match arrive through the 우편함 (live.js)
    startCup4(app);         // 온라인 4강 토너먼트: its lines come with the calls' (cup4.js)
  } catch (err) {
    console.warn('[shell] presence', err);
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
