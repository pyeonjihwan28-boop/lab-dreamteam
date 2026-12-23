// app.js — shell agent (SPEC 4.6).
// Builds the one `app` object every view and modal receives: router with an error boundary, clipboard copy with a
// fallback, a tiny WebAudio synth, fly() FLIP helper, wallet, settings, the lobby's view and boot (hot-reload snapshot,
// store wiring, visibilitychange: flush when hidden, adopt another tab's newer save when shown). The frame round the
// screens - bar, foot, dialogs, questions, toasts - is shell.js.
//
// draft.js, the screens around it (album.js bestxi.js shop.js goals.js records.js over meta.js), stadium.js (the 경기장 리그, SPEC 3.19 / 4.10; it replaced cup.js on 2026-12-19) and trade.js (the 거래소, card trading:
// docs/02-systems/card-trading.md) are loaded with dynamic import() so a failure in one of them shows an
// error panel for that view instead of blanking the whole app. trade.js also gets app.store (cloud handles,
// the one-tab trade lock, tradeCommit) and runs a background reconcile + settle after boot (bootTrade).

import * as D from './data.js';
import * as L from './logic.js';
import * as S from './store.js';
import * as A from './art.js';
import * as C from './components.js';
import * as LB from './lobby.js';
import { setupShell, startFrame, bar, foot, dialog, confirmDialog, recentlyClosed, toast } from './shell.js';
import { amt, l, btnHTML, switchHTML, choiceHTML, choose, failHTML, installKeys, paintRanges, device, setDevice, applyDevice } from './ui.js';
import { syncSeason, seasonEndText } from './league.js';
import { startPresence } from './presence.js';
import { createProfiles, SEEN_BEAT_MS } from './profile.js';
import { startUpdates } from './update.js';
import { VERSION } from './version.js';
import { profileView, friendsView, rankView, mailView, chatView, renameMe } from './social.js';
import { openTutorial, tutorialDue } from './tutorial.js';
import { mountLab, openLab, labOpen, labSong } from './lab.js';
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
function safe(fn, fallback) {
  try { const v = fn(); return v === undefined ? fallback : v; } catch (err) { console.error('[shell]', err); return fallback; }
}

const VIEW_IDS = ['lobby', 'draft', 'album', 'shop', 'records', 'missions', 'stadium', 'bestxi', 'trade', 'profile', 'friends', 'rank', 'mail', 'chat', 'live', 'cup4'];
const INV = [
  { key: 'reroll', name: '리롤 티켓' },
  { key: 'charm', name: '행운 부적' },
  { key: 'mom', name: 'MOM 티켓' },
  // DEC-0014: from the 베스트 VII goals (not sold); one gives a copy of any card in the 도감 card detail
  { key: 'pick', name: '카드 선택권' },
];

/* ------------------------------------------------------------------ state */

const db = D.buildDB();
const store = S.createStore({ version: VERSION });
let save = loadLocal();
let current = null;            // active view module
let currentParams = {};
let announced = new Set();     // done-but-unclaimed mission/achievement keys already toasted
const mods = {};   // the screens' modules by file name, once they are loaded (modulesReady)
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
    toast('복사됨', { kind: 'good' });
    return true;
  }
  await dialog({
    title: '직접 복사',
    body: `<textarea class="copy-ta" id="copy-fallback" readonly rows="7" spellcheck="false" aria-label="복사할 내용">${esc(s)}</textarea>`,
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

/* ------------------------------------------------------------------ bar and foot: what is the shell's own in them */

function initHeader() {
  for (const el of document.querySelectorAll('#hdr [data-icon]')) el.innerHTML = ic(el.dataset.icon, 22);
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on('btn-home', goHome);
  on('btn-sound', toggleSound);
  on('bgm-now', () => { sfx('click'); openLab(); }); // the song and its keys stand in 랩's panel
}

// The /// leads to the lobby from anywhere. On the match screen it goes the way of the match's own back button right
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
  const coins = Number(save.coins) || 0;
  const n = $('#hdr-coins-n');
  const pill = $('#hdr-coins');
  if (n && pill) {
    const prev = n.dataset.v;
    n.textContent = fmt(coins);
    n.dataset.v = String(coins);
    pill.setAttribute('aria-label', `코인 ${fmt(coins)}`);
    if (prev !== undefined && Number(prev) !== coins) bump(pill);
  }
  const inv = save.inv || {};
  for (const item of INV) {
    const chip = $(`#hdr-inv [data-inv="${item.key}"]`);
    if (!chip) continue;
    const v = Math.max(0, Number(inv[item.key]) || 0);
    chip.hidden = v <= 0;
    chip.querySelector('b').textContent = String(v);
    chip.setAttribute('aria-label', `${item.name} ${v}장`);
    chip.title = `${item.name} ${v}장`;
  }
  const on = save.settings?.sound !== false;
  const sb = $('#btn-sound');
  if (sb) {
    sb.setAttribute('aria-pressed', String(on));
    sb.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
    const want = on ? 'sound' : 'mute';
    if (sb.dataset.icon !== want) { sb.dataset.icon = want; sb.innerHTML = ic(want, 22); }
  }
  labSong();
  const cc = Math.max(0, Number(safe(() => L.claimableCount(save, app.now()), 0)) || 0);
  const badge = $('#hdr-claim');
  if (badge) {
    badge.hidden = cc <= 0;
    badge.textContent = cc > 9 ? '9+' : String(cc);
  }
  $('#btn-home')?.setAttribute('aria-label', cc > 0 ? `로비로 · 받을 보상 ${cc}개` : '로비로');
}

// 실시간 접속자 수 (presence.js): the lobby shows it, only while the shared cloud answers.
let onlineNow = 0;
function showOnline(n) {
  onlineNow = Number.isInteger(n) && n >= 1 ? n : 0;
  paintLobbyOnline();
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
    title: '연결 안 됨',
    body: `<p class="dlg-text">인터넷 연결 확인 · 접속자 수, 거래소, 순위표, 온라인 대전이 쉬는 중</p><p class="dlg-text">나머지 게임은 그대로 가능</p>${moreHTML([t.title, t.text, t.why])}`,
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
  if (ok && !safe(() => firebaseProblemText(), { title: '' }).title) toast('연결됨', { kind: 'good' });
  else toast('아직 연결 안 됨', { kind: 'bad' });
}
/** What the machine said, folded behind 자세히: a player can pass it on, nobody has to read it. */
const moreHTML = (lines) => `<details class="k-more"><summary>${l('자세히')}</summary>${lines.filter(Boolean).map((x) => `<p class="k-raw">${esc(x)}</p>`).join('')}</details>`;

/* ------------------------------------------------------------------ router */

let navigated = false;
let drawn = null;             // the root of the screen that is shown

/** The first focus of a screen that was opened: its title, so that a second Enter by accident presses nothing. */
function focusScreen(id, root) {
  const f = document.activeElement;
  if (root.contains(f) && f !== root) return; // the screen chose something itself (the chat's field)
  const t = $('#hdr-title');
  const to = id !== 'lobby' && id !== 'live' && t && !t.hidden ? t : root;
  try { to.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
}

/** Opens a screen. keep: it is only drawn again (another tab's save), so the focus stays where it can. */
function go(viewId, params = {}, { keep = false } = {}) {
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
  drawn = root;
  startFrame(id, { frame: !!(view && view.frame) });
  const tag = $('#bgm-now');
  if (tag) tag.tabIndex = id === 'live' ? -1 : 0; // in a match the keys belong to the pitch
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
    paintRanges(root);
    // (not on the very first screen, so Tab starts at the top like on any page)
    const f = document.activeElement;
    if (navigated && (!keep || !f || f === document.body || !f.isConnected)) focusScreen(id, root);
  }
  navigated = true;
}

function renderError(root, err) {
  console.error('[shell] view render failed', err);
  if (!root || !root.isConnected) return;
  try {
    for (const on of ['onclick', 'oninput', 'onchange', 'onkeydown']) root[on] = null;
    root.className = 'view';
    startFrame(app.viewId);
    const at = [app.viewId, currentParams];
    root.innerHTML = `<div class="view-error">${failHTML({
      title: '화면을 열지 못함',
      line: '진행 상황은 저장됨',
      detail: String((err && (err.stack || err.message)) || err || '').slice(0, 600),
      key: { label: '다시 열기', act: 'again' },
      quiet: { label: '로비', act: 'home' },
    })}</div>`;
    root.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      sfx('click');
      if (b.dataset.act === 'home') go('lobby');
      else if (b.dataset.act === 'again') go(...at);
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
      if (!mods.draft || typeof mods.draft.openFormationPicker !== 'function') throw new Error('draft.js is not available');
      return await mods.draft.openFormationPicker(app, ...args);
    }
    const modals = mods.meta?.modals;
    if (!modals || typeof modals[name] !== 'function') throw new Error(`modal "${name}" is not available`);
    return await modals[name](app, ...args);
  } catch (err) {
    console.error('[shell] openModal', name, err);
    toast('창을 열지 못함 · 진행 상황은 저장됨', { kind: 'bad' });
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

// 지금 나오는 노래: the song that plays is named in the foot of every screen, as long as music plays (the user's "이거 항상
// 떠있게", 2026-12-21). A press opens 랩's panel with its keys. Without music (설정 > 배경음 off, no song) it is away.
const songLine = (n) => (n ? `${n.title}${n.artist ? ` · ${n.artist}` : ''}` : '');
function showTrack(n) {
  try {
    const el = document.getElementById('bgm-now');
    const on = !!n && !!(save && save.settings && save.settings.music !== false);
    labSong();
    const now = document.getElementById('set-song');
    if (now) now.textContent = songText();
    if (!el) return;
    if (!on) { el.classList.remove('is-on'); return; }
    if (el.dataset.file !== n.file) {
      el.innerHTML = `${ic('music', 20)}<span class="bgm-now-t"><small>지금 나오는 노래</small><b>${esc(n.title)}</b>${n.artist ? `<i>${esc(n.artist)}</i>` : ''}</span>`;
      el.dataset.file = n.file;
      el.setAttribute('aria-label', `지금 노래: ${songLine(n)}`);
      el.title = songLine(n);
    }
    el.classList.add('is-on');
  } catch (err) { /* no tag */ }
}
/** What 랩's panel shows of the song and the sound, and its keys (lab.js). */
const songKeys = {
  get line() { return save?.settings?.music === false ? '배경음 꺼짐' : songText(); },
  get plays() { return save?.settings?.music !== false && !!safe(() => bgm && bgm.now(), null); },
  get sound() { return save?.settings?.sound !== false; },
  turn(dir) { try { if (bgm) { if (dir > 0) bgm.next(); else bgm.prev(); } } catch (err) { /* no music */ } labSong(); },
  toggleSound: () => toggleSound(),
};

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
    go(app.viewId === 'draft' && !save.current && !save.lastResult ? 'lobby' : app.viewId, at ? { ...currentParams, ...at } : currentParams, { keep: true });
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

// Two columns: what is heard and what is stored, then what is seen and how a finger plays. 화면 흔들림 끔 is kept in the save (the
// pause of a match sets it too), the rest of the right column belongs to this device (ui.js device()).
// Not here any more, on the user's word: 빠른 공개, 백업 코드, 백업 불러오기, 처음부터 다시 (2026-12-20). logic.exportCode, importCode
// and newSave stay.
const shakeNow = () => (save.settings?.shake === false ? 'off' : device().shake === 'weak' ? 'weak' : 'normal');
const SAVED_AT = { cloud: '계정에 저장됨', local: '이 기기에 저장됨', none: '저장 안 됨 · 창을 닫으면 사라질 수 있음' };

function settingsHTML() {
  const d = device();
  const st = safe(() => store.status(), 'none');
  const key = SAVED_AT[st] ? st : 'none';
  const row = (label, inner, cls = '') => `<div class="set-row${cls ? ` ${cls}` : ''}"><span class="set-k">${l(label)}</span>${inner}</div>`;
  const icon = (id, name, say) => btnHTML({ id, icon: name, say, cls: 'is-sq' });
  return `<div class="set">
  <div class="set-col">
    ${switchHTML({ id: 'set-sound', label: '소리', on: save.settings?.sound !== false })}
    <p class="set-hint" id="set-hint" hidden>화면을 한 번 누르면 소리 켜짐</p>
    ${switchHTML({ id: 'set-music', label: '배경음', on: save.settings?.music !== false, note: bgm && bgm.state() === 'none' ? '노래 파일 없음' : '' })}
    <div class="set-vols" id="set-vols"></div>
    <div class="set-row" id="set-songs">
      <span class="set-song" id="set-song">${esc(songText())}</span>
      ${icon('set-song-prev', 'chev-left', '이전 곡')}${icon('set-song-next', 'chev-right', '다음 곡')}${icon('set-song-refresh', 'reroll', '노래 목록 새로 고침')}
    </div>
    ${row('저장', `<span class="set-status is-${key}" id="set-status"><i class="k-lamp${key === 'cloud' ? '' : key === 'local' ? ' is-gold' : ' is-bad'}"></i>${esc(SAVED_AT[key])}</span>`)}
  </div>
  <div class="set-col">
    ${row('화면 흔들림', choiceHTML([{ k: 'off', label: '끔' }, { k: 'weak', label: '약하게' }, { k: 'normal', label: '보통' }], shakeNow(), { id: 'set-shake', label: '화면 흔들림', act: 'shake' }), 'is-wide')}
    ${switchHTML({ id: 'set-still', label: '움직임 줄이기', on: d.still })}
    ${row('글자 크기', choiceHTML([{ k: '1', label: '보통' }, { k: '2', label: '크게' }, { k: '3', label: '더 크게' }], String(d.text), { id: 'set-text', label: '글자 크기', act: 'text' }), 'is-wide')}
    ${row('터치 버튼 크기', choiceHTML([{ k: '1', label: '보통' }, { k: '2', label: '크게' }], String(d.pad), { id: 'set-pad', label: '터치 버튼 크기', act: 'pad' }), 'is-wide')}
    ${switchHTML({ id: 'set-left', label: '왼손으로 조작', on: d.left })}
    <div class="set-row">${btnHTML({ id: 'set-tutorial', label: '튜토리얼 다시 보기', small: true })}${btnHTML({ id: 'set-intro', label: '인트로 다시 보기', small: true })}</div>
  </div>
</div>`;
}

function bindSettings(d, close) {
  const q = (sel) => d.querySelector(sel);
  // the browser holds the sound back until the page is pressed once
  const held = () => { q('#set-hint').hidden = !(save.settings.sound !== false && safe(() => !actx || actx.state !== 'running', false)); };
  setTimeout(() => { if (d.isConnected) held(); }, 400);
  const sound = q('#set-sound');
  sound.onchange = () => {
    ensureSettings();
    save.settings.sound = !!sound.checked;
    commit();
    if (sound.checked) { audioUnlock(); sfx('click'); }
    held();
  };
  const music = q('#set-music');
  music.onchange = () => {
    ensureSettings();
    save.settings.music = !!music.checked;
    commit();
    sfx('click');
    try { if (bgm) bgm.sync(); } catch (err) { /* no music */ }
    // the song line follows the switch (bgm.js says itself when a song starts or stops)
    try { showTrack(music.checked && bgm && bgm.state() === 'playing' ? bgm.now() : null); } catch (err) { /* no tag */ }
  };
  // 재생 목록: 이전 곡 / 다음 곡, and looking again for songs that were put in since
  const showSong = () => { q('#set-song').textContent = songText(); };
  const turn = (dir) => () => { sfx('click'); songKeys.turn(dir); showSong(); };
  q('#set-song-prev').onclick = turn(-1);
  q('#set-song-next').onclick = turn(1);
  const again = q('#set-song-refresh');
  again.onclick = async () => {
    sfx('click');
    again.disabled = true;
    let n = 0;
    try { n = bgm ? await bgm.refresh() : 0; } catch (err) { n = 0; }
    again.disabled = false;
    showSong();
    toast(n > 0 ? `노래 ${n}곡 찾음` : '노래 파일 없음', { kind: n > 0 ? 'good' : 'info' });
  };
  q('#set-still').onchange = (e) => { sfx('click'); setDevice({ still: e.target.checked }); };
  q('#set-left').onchange = (e) => { sfx('click'); setDevice({ left: e.target.checked }); };
  d.addEventListener('click', (e) => {
    const b = e.target.closest('[role="radio"]');
    if (!b) return;
    const k = b.dataset.k;
    choose(b);
    if (b.dataset.act === 'shake') {
      ensureSettings();
      if (L.setSetting(save, 'shake', k !== 'off')) commit();
      setDevice({ shake: k });
    } else if (b.dataset.act === 'text') setDevice({ text: Number(k) });
    else if (b.dataset.act === 'pad') setDevice({ pad: Number(k) });
  });
  const leave = (fn) => () => { sfx('click'); close(null); setTimeout(fn, 80); };
  q('#set-tutorial').onclick = leave(() => { openModal('tutorial'); });
  q('#set-intro').onclick = leave(() => { playIntro(app).catch(() => {}); });
  sound.focus({ preventScroll: true });
}

async function openSettings() {
  if (settingsOpen) return null;
  settingsOpen = true;
  try {
    return await dialog({ title: '설정', size: 'l', body: settingsHTML(), onOpen: bindSettings });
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

// What lobby.js needs from the shell: the 거래소 tile (trade.js) and the 플레이 button's state.
function lobbyCtx() {
  return {
    tradeTile: () => (mods.trade && typeof mods.trade.tradeTile === 'function' ? mods.trade.tradeTile(app) : null),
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
    // the lobby has a strap of its own at the top, with the coins
    $('#hdr')?.classList.add('is-lobby');
    root.innerHTML = LB.lobbyHTML(app, lobbyCtx());
    foot({ links: LB.lobbyLinks() });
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
  salesOf: (uid) => (mods.trade && typeof mods.trade.salesOf === 'function' ? mods.trade.salesOf(app, uid) : Promise.resolve(null)),
  openModal,
  // 직접 해 보는 튜토리얼 (coach.js): the coach beside the real screens
  startCoach: () => startCoach(app),
  coachActive,
  // the frame round the screen (shell.js)
  bar,
  foot,
  dialog,
  recentlyClosed,
  confirm: confirmDialog,
  toast,
  sfx,
  sfxWarm,
  /** The music is silent while `on` (live.js: my microphone is on), and comes back after. */
  holdMusic(on) { musicHold = !!on; try { if (bgm) bgm.sync(); } catch (err) { /* no music */ } },
  /** The song, its keys and the sound switch, for whoever shows them (lab.js). */
  song: songKeys,
  /** Less motion: the system asks for it, or the player's own switch (설정 > 움직임 줄이기). */
  get reducedMotion() { return !!(rmq && rmq.matches) || device().still; },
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

// The screens the lobby can do without, by file: { view id: exported name }. Each is loaded on its own, so one that fails
// takes no other with it (go() then says that the screen is not there).
const modulesReady = Promise.all([
  ['draft', import('./draft.js'), { draft: 'draftView' }],
  ['meta', import('./meta.js'), {}],
  ['album', import('./album.js'), { album: 'albumView' }],
  ['bestxi', import('./bestxi.js'), { bestxi: 'bestxiView' }],
  ['shop', import('./shop.js'), { shop: 'shopView' }],
  ['goals', import('./goals.js'), { missions: 'missionsView' }],
  ['records', import('./records.js'), { records: 'recordsView' }],
  ['stadium', import('./stadium.js'), { stadium: 'stadiumView' }],
  ['trade', import('./trade.js'), { trade: 'tradeView' }],
].map(async ([file, load, shown]) => {
  try {
    const m = await load;
    mods[file] = m;
    for (const [id, key] of Object.entries(shown)) {
      if (m[key] && typeof m[key].render === 'function') views[id] = m[key];
      else console.error(`[shell] ${file}.js does not export ${key}`);
    }
  } catch (err) {
    console.error(`[shell] ${file}.js failed to load`, err);
  }
}));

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
  const onMotion = () => document.documentElement.classList.toggle('is-reduced-motion', app.reducedMotion);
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
  window.addEventListener('ldt-device', onMotion);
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
    window.removeEventListener('ldt-device', onMotion);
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
      title: again ? '아직 읽지 못함' : '저장을 읽지 못함',
      body: `<p class="dlg-text">저장 내용은 지우지 않고 보관</p>${old ? `<div class="save-old"><span>${amt(`${day} 백업`)}<small>${amt(`코인 ${fmt(old.save.coins)} · 도감 ${fmt(safe(() => L.ownedCount(old.save), 0))}`)}</small></span>${btnHTML({ id: 'save-backup', label: '백업으로 열기' })}</div>` : ''}`,
      actions: [
        { label: '새로 시작하기', kind: 'danger', value: 'new', id: 'save-new' },
        { label: '다시 읽기', kind: 'primary', value: 'again', id: 'save-again' },
      ],
      onOpen: (d, close) => {
        const b = d.querySelector('#save-backup');
        if (b) b.onclick = () => close('backup');
      },
    });
    const v = await unreadableDlg;
    unreadableDlg = null;
    if (!store.unreadable()) break; // the account or another tab brought a readable one meanwhile
    if (v === 'new') {
      if (!await confirmDialog({ title: '새로 시작하기?', text: '코인, 카드, 트로피 없이 처음부터', ok: '새로 시작하기', danger: true })) continue;
      if (!store.unreadable()) break;
      save = store.startOver(L.newSave(new Date()));
    } else if (v === 'backup' && old) save = store.startOver(old.save);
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
  applyDevice();
  setupShell({ sfx, still: () => app.reducedMotion, root: () => drawn });
  installKeys(document);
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
    if (mods.trade && typeof mods.trade.bootTrade === 'function') mods.trade.bootTrade(app);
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
