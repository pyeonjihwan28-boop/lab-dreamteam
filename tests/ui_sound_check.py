"""Checks game/ui-sound.js (hover ticks, automatic press sounds, the extra synth voices) in the system Edge.

Usage (from anywhere):
  python -I tests/ui_sound_check.py                 # every harness check, exit 1 on any failure
  python -I tests/ui_sound_check.py --wav out.wav   # also write a listening preview of the voices
  python -I tests/ui_sound_check.py --game          # also play the real game (a temp copy, wired with
                                                    # the app.js lines if app.js is not wired yet)

How: serves the project root on a free localhost port, writes a small harness page to a temp folder
(served at /__ui_sound__/harness.html, so it imports ../game/ui-sound.js like a game module), and
drives it with real mouse, keyboard and touch input through Playwright. The page's fake sfx() calls
markPlayed() like app.js's sfx() will and records every play() call, so each check compares the
recorded sound names. The page's clock is fake (S.clock), so hover gaps are exact; a late hover tick
still waits real time. Listener counts come from the DevTools protocol. The voices are rendered
offline (OfflineAudioContext) through copies of app.js's tone()/noise() builders and measured:
audible length, peak, A-weighted loudness, loudness on small speakers, spectral likeness.
"""
import argparse
import base64
import functools
import os
import posixpath
import shutil
import sys
import tempfile
import threading
import urllib.parse
import wave
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PREFIX = "/__ui_sound__/"
MAX_LATE_TICK_MS = 240  # a late hover tick comes at most 225 ms after its entry

HARNESS = r"""<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ui-sound harness</title>
<link rel="icon" href="data:,">
<style>
* { box-sizing: border-box; }
body { margin: 0; font: 15px/1.2 system-ui, sans-serif; }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 40px; padding: 10px 24px; }
button, .rb, a.btn { width: 150px; height: 56px; display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 1px solid #555; background: #eee; color: #111; text-decoration: none; }
#b1 .ic, #b1 .tx { display: inline-block; height: 40px; line-height: 40px; }
#b1 .ic { width: 40px; background: #cde; }
#b1 .tx { width: 90px; background: #edc; }
#void { height: 56px; margin: 4px 24px; background: #f2f2f2; }
claude-header { display: flex; gap: 40px; padding: 10px 24px; background: #111; }
#hdr-tools { display: flex; gap: 40px; }
.switch { display: inline-flex; align-items: center; gap: 12px; height: 56px; cursor: pointer; }
.switch input { width: 40px; height: 24px; margin: 0; }
.switch span { display: inline-block; width: 90px; }
.seg { display: inline-flex; gap: 20px; padding: 4px; }
.seg > label { position: relative; display: inline-flex; width: 110px; height: 50px; align-items: center; justify-content: center; border: 1px solid #888; }
.seg input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; }
#lone { width: 30px; height: 30px; margin: 0; }
input[type=text], input[type=search], select, textarea { width: 150px; height: 40px; font-size: 16px; }
#lbl-q { display: inline-flex; gap: 10px; align-items: center; }
#lbl-q span { display: inline-block; width: 60px; }
#scroller { height: 120px; width: 220px; overflow-y: auto; border: 1px solid #888; }
#scroller button { display: flex; width: 200px; height: 50px; }
#pop { position: fixed; z-index: 5; }
#grid { display: grid; grid-template-columns: repeat(12, 64px); gap: 4px; }
#grid button { width: 64px; height: 44px; }
#draft, #more { gap: 16px; }
#draft button, #more button, #more .rb { width: 104px; height: 48px; }
#dr-cards, #dr-pitch .pitch, #dr-acts { display: flex; gap: 8px; }
x-pad { display: inline-flex; gap: 10px; padding: 6px; background: #ddd; }
#outer { width: 200px; height: 64px; justify-content: flex-start; padding-left: 8px; }
#outer #inner { width: 90px; height: 44px; }
dialog.dlg { padding: 16px; border: 1px solid #333; }
dialog.dlg button { width: 110px; height: 44px; margin: 4px; }
dialog.under { padding: 0; margin: 0; border: 0; position: fixed; }
dialog.under button { margin: 0; }
</style>
</head>
<body>
<claude-header id="hdr">
  <button type="button" id="btn-home">home</button>
  <div id="hdr-tools"><button type="button" id="btn-sound" aria-pressed="true">sound</button></div>
  <button type="button" id="plat-share">platform share</button>
</claude-header>
<div id="void">void</div>
<div class="row">
  <button type="button" id="b1"><span class="ic">I</span><span class="tx">silent</span></button>
  <button type="button" id="b2">silent two</button>
  <button type="button" id="loud">loud</button>
  <button type="button" id="later">microtask</button>
  <button type="button" id="deferred">deferred</button>
  <a class="btn" id="ab" href="#x">link button</a>
</div>
<div class="row">
  <button type="button" id="dis" disabled>disabled</button>
  <button type="button" id="adis" aria-disabled="true">aria-disabled</button>
  <div class="rb" id="rb" role="button" tabindex="0">role button</div>
  <div class="rb" id="rb2" role="button" tabindex="0">role loud</div>
  <div class="rb" id="rb3" role="button" tabindex="0">role clicks</div>
  <button type="button" id="pressed" aria-pressed="false">pressed</button>
  <div class="rb" id="rsw" role="switch" aria-checked="false" tabindex="0">role switch</div>
  <a class="rb" id="ra" role="button" tabindex="0">anchor, no href</a>
</div>
<div class="row">
  <label class="switch" id="sw"><input type="checkbox" id="chk"><span id="sw-text">switch</span></label>
  <label class="switch" id="sw-sound"><input type="checkbox" id="set-sound" checked><span id="sw-sound-text">sound</span></label>
  <div class="seg" role="radiogroup" aria-label="mode">
    <label id="opt-a"><input type="radio" name="m" value="a" id="rad-a" checked><span>A</span></label>
    <label id="opt-b"><input type="radio" name="m" value="b" id="rad-b"><span>B</span></label>
  </div>
  <input type="checkbox" id="lone" aria-label="lone">
</div>
<div class="row">
  <input type="text" id="txt" value="text">
  <select id="sel"><option>one</option><option>two</option></select>
  <textarea id="ta">t</textarea>
  <label id="lbl-q"><span>search</span><input type="search" id="q"></label>
</div>
<div class="row pitch">
  <button type="button" class="slot" id="slot-empty"><span class="slot-ring">GK</span></button>
  <button type="button" class="slot is-hl" id="slot-hl"><span class="slot-ring">FW</span></button>
  <button type="button" class="slot is-filled" id="slot-filled"><span class="mini">MF 80</span></button>
</div>
<div class="row">
  <div id="spot"><button type="button" id="swap">swap me</button></div>
  <div id="scroller"><button type="button" id="s0">s0</button><button type="button" id="s1">s1</button><button type="button" id="s2">s2</button><button type="button" id="s3">s3</button><button type="button" id="s4">s4</button><button type="button" id="s5">s5</button><button type="button" id="s6">s6</button><button type="button" id="s7">s7</button></div>
</div>
<div class="row"><div id="grid"></div></div>
<div class="row" id="draft">
  <div id="dr-acts"><button type="button" id="dr-reroll" class="btn">reroll</button></div>
  <div id="dr-cards">
    <div class="dr-cs is-up"><div class="dr-cs-c"><button type="button" class="card dr-card is-revealed" id="card-up">card up</button></div></div>
    <div class="dr-cs"><div class="dr-cs-c"><button type="button" class="card dr-card" id="card-down">face down</button></div></div>
    <div class="dr-cs is-out"><div class="dr-cs-c"><button type="button" class="card dr-card is-revealed" id="card-out">fading out</button></div></div>
  </div>
  <div id="dr-pitch" class="is-choosing"><div class="pitch">
    <button type="button" class="slot is-hl" id="ps-hl"><span class="slot-ring">lit</span></button>
    <button type="button" class="slot is-filled" id="ps-filled"><span class="mini">placed</span></button>
  </div></div>
  <button type="button" id="late-generic">late 200</button>
</div>
<div class="row" id="more">
  <button type="button" id="open-confirm">confirm</button>
  <button type="button" id="open-twice">two steps</button>
  <button type="button" id="open-defer">defer</button>
  <button type="button" id="open-stay">stay open</button>
  <button type="button" id="open-under">under</button>
  <button type="button" id="mute">mute</button>
  <x-pad id="xpad" role="button" tabindex="0"></x-pad>
  <div role="button" tabindex="0" id="outer" class="rb"><button type="button" id="inner">inner</button></div>
  <div id="rr"><button type="button" id="rerender">re-rendered</button></div>
</div>
<script type="module">
import * as UI from '../game/ui-sound.js';

customElements.define('x-pad', class extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML =
      '<style>button{width:80px;height:44px}</style><button type="button" id="sa">A</button><button type="button" id="sb">B</button>';
  }
});
const grid = document.getElementById('grid');
for (let i = 0; i < 24; i++) grid.insertAdjacentHTML('beforeend', `<button type="button" class="gb" id="g${i}">${i}</button>`);

const S = (window.S = { enabled: true, unlocked: true, clock: 1000, calls: [], at: [] });
// Like app.js sfx(): markPlayed() first, then the sound (recorded here, with the hovered control).
const sfx = (name) => {
  UI.markPlayed();
  S.calls.push(name);
  const h = [...document.querySelectorAll(':hover')].pop();
  S.at.push(h ? h.id || h.nodeName : '');
};
window.UI = UI;
window.sfx = sfx;
window.install = (extra = {}) => UI.installUiSounds({
  play: sfx, enabled: () => S.enabled, unlocked: () => S.unlocked, now: () => S.clock, ...extra,
});
window.uninstall = window.install();
// Resolves after the module's press decision has surely run (two hops, a dialog's close event + one).
window.settle = () => new Promise((r) => {
  let n = 0;
  const hop = () => (++n < 6 ? setTimeout(hop, 0) : setTimeout(r, 12));
  setTimeout(hop, 0);
});
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// A copy of app.js dialog(): showModal, a click closes it with a value, the promise resolves on the
// dialog's close event (a later task), then the dialog is removed.
let dlgSeq = 0;
function dialog({ title = '', body = '', actions = [], cls = '', style = null } = {}) {
  const d = document.createElement('dialog');
  d.className = `dlg ${cls}`;
  d.id = `dlg-${++dlgSeq}`;
  d.innerHTML = `<div class="dlg-head"><b>${title}</b><button type="button" class="dlg-x" data-dlg-x aria-label="닫기">X</button></div>`
    + `<div class="dlg-body">${body}</div><div class="dlg-actions">${actions.map((a, i) => `<button type="button" data-dlg-i="${i}" id="${a.id}">${a.label}</button>`).join('')}</div>`;
  if (style) Object.assign(d.style, style);
  let settled = false;
  let value = null;
  let resolveFn = () => {};
  const p = new Promise((res) => { resolveFn = res; });
  const finish = () => { if (settled) return; settled = true; d.remove(); resolveFn(value); };
  const close = (v) => { value = v; try { if (d.open) d.close(); else finish(); } catch (err) { finish(); } };
  d.addEventListener('close', finish);
  d.addEventListener('click', (e) => {
    if (e.target.closest('[data-dlg-x]')) { close(null); return; }
    const b = e.target.closest('[data-dlg-i]');
    if (b) { const a = actions[Number(b.dataset.dlgI)]; if (a && a.close !== false) close(a.value); }
  });
  document.body.appendChild(d);
  d.showModal();
  return p;
}
window.dialog = dialog;

const $ = (id) => document.getElementById(id);
const on = (id, fn) => $(id).addEventListener('click', fn);
on('loud', () => sfx('click'));
on('later', () => { Promise.resolve().then(() => sfx('coin')); });
on('deferred', () => { setTimeout(() => sfx('buy'), 0); });
on('b1', () => { if (window.killOnClick) { window.killOnClick = false; window.uninstall(); } });
const count = (el) => { el.dataset.n = String((Number(el.dataset.n) || 0) + 1); };
$('rb').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); count(e.currentTarget); } });
$('rb2').addEventListener('keydown', (e) => { if (e.key === 'Enter') sfx('click'); });
$('rb3').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.currentTarget.click(); });
$('rb3').addEventListener('click', (e) => count(e.currentTarget));
// Like draft.js: a reroll plays 'spin' after the old cards fade out (nothing under reduced motion);
// a pick plays 'place' when the card lands (at once under reduced motion).
on('dr-reroll', () => { if (!reduced()) setTimeout(() => sfx('spin'), 170); });
const land = () => { if (reduced()) Promise.resolve().then(() => sfx('place')); else setTimeout(() => sfx('place'), 420); };
on('card-up', land);
on('ps-hl', land);
on('late-generic', () => { setTimeout(() => sfx('coin'), 200); });
on('mute', () => { S.enabled = false; });
// Dialog flows like the shop's 스카우트 confirm, the settings reset (two confirms), a pick that defers.
on('open-confirm', async () => {
  const ok = await dialog({ title: 'buy?', actions: [{ id: 'dlg-no', label: '취소', value: false }, { id: 'dlg-yes', label: '확인', value: true }] });
  if (window.killAfterClose) { window.killAfterClose = false; window.uninstall(); }
  if (ok) sfx('buy');
});
on('open-twice', async () => {
  const first = await dialog({ title: 'step 1', actions: [{ id: 'dlg-cancel', label: '취소', value: false }, { id: 'dlg-next', label: '다음', value: true }] });
  if (!first) return;
  await dialog({ title: 'step 2', actions: [{ id: 'dlg-final', label: '모두 지우기', value: true }] });
});
on('open-defer', async () => {
  const v = await dialog({ title: 'defer', actions: [{ id: 'dlg-pick', label: 'pick', value: 'x' }] });
  if (v) setTimeout(() => sfx('coin'), 0);
});
on('open-stay', () => {
  dialog({ title: 'stays open', actions: [{ id: 'dlg-inside', label: 'inside', value: 1, close: false }, { id: 'dlg-done', label: 'done', value: 0 }] });
});
// A dialog whose button opens exactly where the opener was (it slides under the still pointer).
on('open-under', () => {
  const r = $('open-under').getBoundingClientRect();
  dialog({ cls: 'under', actions: [{ id: 'dlg-under', label: 'under', value: 1 }], style: { left: `${r.left}px`, top: `${r.top - 1}px` } })
    .then(() => {});
  const d = document.querySelector('dialog.under');
  const head = d.querySelector('.dlg-head');
  head.style.display = 'none';
  const b = d.querySelector('#dlg-under');
  Object.assign(b.style, { width: `${r.width}px`, height: `${r.height + 2}px` });
});
window.storm = (on) => {
  clearInterval(window.stormT);
  if (on) window.stormT = setInterval(() => { $('rr').innerHTML = '<button type="button" id="rerender">re-rendered</button>'; }, 30);
};

/* ---- voice analysis (offline render) ---- */
const SR = 48000;
// A-weighting IIR for 48 kHz (bilinear transform of the IEC 61672 curve).
const AW_B = [0.234301792299513, -0.468603584599026, -0.234301792299513, 0.937207168598053, -0.234301792299513, -0.468603584599026, 0.234301792299513];
const AW_A = [1, -4.113043408775871, 6.553121752655047, -4.990849294163381, 1.785737302937573, -0.246190595319487, 0.011224250033231];
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Copies of app.js's synth (master gain 0.2, tone(), noise()); keep in step with app.js.
function synth(ctx, out) {
  const master = ctx.createGain();
  master.gain.value = 0.2;
  master.connect(out);
  const len = Math.floor(ctx.sampleRate * 0.6);
  const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = noiseBuf.getChannelData(0);
  const r = rng(7);
  for (let i = 0; i < len; i++) ch[i] = r() * 2 - 1;
  function tone(freq, t0, dur, { type = 'triangle', vol = 0.4, to = 0, attack = 0.006 } = {}) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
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
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start(t0);
    src.stop(t0 + dur + 0.03);
  }
  return { tone, noise };
}
// The existing voices, copied from app.js SFX, to measure the new ones against.
const APP_SFX = (tone, noise) => ({
  click: (t) => tone(680, t, 0.05, { type: 'triangle', vol: 0.35 }),
  tick: (t) => tone(1250, t, 0.03, { type: 'square', vol: 0.12 }),
  spin: (t) => { noise(t, 0.45, { vol: 0.45, freq: 500, to: 2600, q: 1.2 }); tone(180, t, 0.4, { type: 'sawtooth', vol: 0.08, to: 520 }); },
  stop: (t) => { tone(190, t, 0.16, { type: 'sine', vol: 0.85, to: 70 }); tone(900, t, 0.04, { type: 'square', vol: 0.12 }); },
  reveal: (t) => { tone(587, t, 0.09, { vol: 0.42 }); tone(880, t + 0.06, 0.16, { vol: 0.42 }); },
  place: (t) => { tone(300, t, 0.11, { type: 'sine', vol: 0.7, to: 520 }); noise(t, 0.06, { vol: 0.22, freq: 3200, type: 'highpass', q: 0.5 }); },
  coin: (t) => { tone(988, t, 0.07, { type: 'square', vol: 0.16 }); tone(1319, t + 0.07, 0.26, { type: 'square', vol: 0.16 }); },
  buy: (t) => { tone(784, t, 0.06, { type: 'square', vol: 0.15 }); tone(1047, t + 0.06, 0.06, { type: 'square', vol: 0.15 }); tone(1568, t + 0.12, 0.24, { type: 'square', vol: 0.15 }); },
  error: (t) => { tone(155, t, 0.1, { type: 'square', vol: 0.2 }); tone(155, t + 0.14, 0.13, { type: 'square', vol: 0.2 }); },
  save: (t) => { tone(140, t, 0.2, { type: 'sine', vol: 0.9, to: 60 }); noise(t, 0.12, { vol: 0.25, freq: 600 }); tone(440, t + 0.1, 0.36, { vol: 0.3, to: 247 }); },
  miss: (t) => tone(392, t, 0.5, { vol: 0.45, to: 165 }),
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
});
// Two-note steps of a voice: its tones grouped by onset; a step goes from every note of one group
// (where a glide ends) to every note of the next, and a glide is a step of its own.
function steps(play) {
  const calls = [];
  play((f, t0, dur, o = {}) => calls.push({ t0: Math.round(t0 * 1000), f, to: o.to || 0 }), () => {});
  const groups = [];
  for (const k of calls.sort((a, b) => a.t0 - b.t0)) {
    const g = groups[groups.length - 1];
    if (g && g.t0 === k.t0) g.notes.push(k); else groups.push({ t0: k.t0, notes: [k] });
  }
  const out = [];
  groups.forEach((g, i) => {
    for (const k of g.notes) if (k.to) out.push([k.f, k.to]);
    const next = groups[i + 1];
    if (next) for (const a of g.notes) for (const b of next.notes) out.push([a.to || a.f, b.f]);
  });
  return out;
}
window.voiceSteps = () => {
  const of = (make, name) => steps((tone, noise) => make(tone, noise)[name](0));
  const old = {};
  for (const n of Object.keys(APP_SFX(() => {}, () => {}))) old[n] = of(APP_SFX, n);
  const neu = {};
  for (const n of Object.keys(UI.voices(() => {}, () => {}))) neu[n] = of(UI.voices, n);
  return { old, neu };
};
const START = 0.02;
// weighted: A-weighting; small: also two 2nd-order high-passes at 500 Hz (phone / laptop speakers).
async function render(names, { weighted = false, small = false, gap = 0.5, seconds = 0.8 } = {}) {
  const list = Array.isArray(names) ? names : [names];
  const ctx = new OfflineAudioContext(1, Math.ceil(SR * Math.max(seconds, START + gap * list.length)), SR);
  let out = ctx.destination;
  if (weighted || small) {
    const f = ctx.createIIRFilter(AW_B, AW_A);
    f.connect(ctx.destination);
    out = f;
  }
  if (small) {
    for (let i = 0; i < 2; i++) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 500;
      hp.Q.value = Math.SQRT1_2;
      hp.connect(out);
      out = hp;
    }
  }
  const { tone, noise } = synth(ctx, out);
  const table = { ...APP_SFX(tone, noise), ...UI.voices(tone, noise) };
  list.forEach((n, i) => table[n](START + i * gap));
  const buf = await ctx.startRendering();
  return buf.getChannelData(0);
}
function db(x) { return x > 0 ? 10 * Math.log10(x) : -200; }
// Loudest 20 ms window (5 ms hop), in dB.
function loudness(w) {
  const win = Math.round(SR * 0.02);
  const hop = Math.round(SR * 0.005);
  let best = 0;
  for (let s = 0; s + win <= w.length; s += hop) {
    let e = 0;
    for (let i = s; i < s + win; i++) e += w[i] * w[i];
    best = Math.max(best, e / win);
  }
  return db(best);
}
// Zero crossings per second inside [a, b] seconds.
function zcr(x, a, b) {
  const i0 = Math.floor(a * SR);
  const i1 = Math.min(x.length - 1, Math.floor(b * SR));
  let n = 0;
  for (let i = i0 + 1; i <= i1; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) n++;
  return n / Math.max(1e-9, b - a);
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const br = re[b] * cr - im[b] * ci;
        const bi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - br; im[b] = im[a] - bi;
        re[a] += br; im[a] += bi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}
// Energy in 1/3-octave bands from 100 Hz to 12 kHz (what a listener tells pitch regions apart by).
function bands(x) {
  const n = 32768;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < Math.min(n, x.length); i++) re[i] = x[i];
  fft(re, im);
  const out = [];
  for (let f = 100; f < 12000; f *= Math.pow(2, 1 / 3)) {
    const lo = Math.floor((f / Math.pow(2, 1 / 6)) * n / SR);
    const hi = Math.ceil((f * Math.pow(2, 1 / 6)) * n / SR);
    let e = 0;
    for (let k = lo; k < hi; k++) e += re[k] * re[k] + im[k] * im[k];
    out.push(e);
  }
  return out;
}
function cosine(a, b) {
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  return ab / Math.sqrt(aa * bb || 1);
}
window.analyzeVoices = async (names) => {
  const res = {};
  const spectra = {};
  for (const n of names) {
    const raw = await render(n);
    const w = await render(n, { weighted: true });
    const sm = await render(n, { small: true });
    let peak = 0;
    for (const v of raw) peak = Math.max(peak, Math.abs(v));
    let last = 0;
    for (let i = raw.length - 1; i >= 0; i--) if (Math.abs(raw[i]) > peak / 100) { last = i; break; }
    const dur = last / SR - START;
    spectra[n] = bands(raw);
    res[n] = {
      dur,
      peak: 20 * Math.log10(peak || 1e-12),
      loud: loudness(w),
      small: loudness(sm),
      early: zcr(raw, START + 0.004, START + 0.3 * dur),
      late: zcr(raw, START + 0.5 * dur, START + 0.9 * dur),
    };
  }
  const like = {};
  for (const a of names) for (const b of names) if (a < b) like[`${a}|${b}`] = cosine(spectra[a], spectra[b]);
  return { res, like };
};
// 16-bit PCM (base64) of the named voices, one every half second, for a listening preview.
window.previewPCM = async (names) => {
  const x = await render(names, { gap: 0.5 });
  const out = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767 * 3)));
  const bytes = new Uint8Array(out.buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { rate: SR, b64: btoa(s) };
};
window.harnessReady = true;
</script>
</body>
</html>
"""

NEW_VOICES = ["hover", "press", "pay", "open", "toggle"]
OLD_VOICES = ["click", "tick", "coin", "buy", "place", "reveal", "stop", "spin", "error", "save", "miss"]
MODULE_EVENTS = ["click", "keydown", "keyup", "pointerdown", "pointerenter", "pointerleave", "pointermove"]


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".html": "text/html; charset=utf-8",
    }
    harness_dir = ""

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def translate_path(self, path):
        p = urllib.parse.unquote(urllib.parse.urlsplit(path).path)
        if p.startswith(PREFIX):
            return os.path.join(self.harness_dir, posixpath.basename(p))
        return super().translate_path(path)


class Checks:
    def __init__(self):
        self.rows = []

    def eq(self, name, got, want):
        self.rows.append((got == want, name, f"got {got!r}, want {want!r}"))

    def ok(self, name, cond, detail=""):
        self.rows.append((bool(cond), name, detail))

    def report(self):
        for ok, name, detail in self.rows:
            print(f"{'PASS' if ok else 'FAIL'}  {name}" + ("" if ok else f"  ({detail})"))
        bad = [r for r in self.rows if not r[0]]
        print(f"\n{len(self.rows) - len(bad)}/{len(self.rows)} checks passed")
        return not bad


class Driver:
    """Real input on the harness page; take() returns (and clears) the recorded play() calls."""

    def __init__(self, page):
        self.page = page
        self.cdp = None

    def center(self, sel):
        b = self.page.locator(sel).first.bounding_box()
        return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2

    def move(self, sel, dx=0, dy=0, steps=1):
        x, y = self.center(sel)
        self.page.mouse.move(x + dx, y + dy, steps=steps)

    def click(self, sel, dx=0, dy=0):
        x, y = self.center(sel)
        self.page.mouse.click(x + dx, y + dy)

    def clock(self, ms):
        self.page.evaluate(f"S.clock += {ms}")

    def set(self, **kw):
        for k, v in kw.items():
            self.page.evaluate(f"S.{k} = {'true' if v else 'false'}")

    def take(self, wait_ms=0):
        if wait_ms:
            self.page.wait_for_timeout(wait_ms)
        self.page.evaluate("settle()")
        self.page.evaluate("S.at.splice(0)")
        return self.page.evaluate("S.calls.splice(0)")

    def take_at(self, wait_ms=0):
        """Like take(), but returns [name, id of the hovered element when it played] pairs."""
        if wait_ms:
            self.page.wait_for_timeout(wait_ms)
        self.page.evaluate("settle()")
        return self.page.evaluate("(() => { const out = S.calls.map((n, i) => [n, S.at[i]]); S.calls.length = 0; S.at.length = 0; return out; })()")

    def away(self):
        """Pointer to the empty strip, clock far ahead, any late hover tick dropped, calls cleared."""
        self.move("#void")
        self.clock(1000)
        self.page.wait_for_timeout(MAX_LATE_TICK_MS)
        self.take()

    def listeners(self, expr):
        """Event types of the listeners on the object `expr` evaluates to (DevTools protocol)."""
        if self.cdp is None:
            self.cdp = self.page.context.new_cdp_session(self.page)
        obj = self.cdp.send("Runtime.evaluate", {"expression": expr})["result"].get("objectId")
        if not obj:
            return None
        return sorted(item["type"] for item in self.cdp.send("DOMDebugger.getEventListeners", {"objectId": obj})["listeners"])


def open_harness(ctx, url, errors, tag):
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(f"[{tag}] pageerror: {e}"))
    page.on("console", lambda m: m.type == "error" and errors.append(f"[{tag}] console: {m.text}"))
    page.goto(url, wait_until="load")
    page.wait_for_function("window.harnessReady === true", timeout=10000)
    return page


def hover_checks(page, c):
    d = Driver(page)
    c.ok("desktop: (hover: hover) and (pointer: fine) matches",
         page.evaluate("matchMedia('(hover: hover) and (pointer: fine)').matches"))

    d.away()
    d.move("#b1")
    c.eq("hover: entering a silent button plays 'hover'", d.take(), ["hover"])
    d.move("#b1 .tx")
    d.move("#b1 .ic")
    d.move("#b1", 3, 2)
    c.eq("hover: moving between the button's children plays nothing more", d.take(wait_ms=MAX_LATE_TICK_MS), [])
    d.move("#void")
    d.clock(400)
    d.move("#b1")
    c.eq("hover: leaving and entering again (after a pause) plays again", d.take(), ["hover"])

    # The gap: a control entered too soon ticks once the gap allows, if the pointer is still on it.
    d.away()
    d.move("#b1")
    first = d.take()
    d.move("#b2")
    soon = d.take()
    late = d.take(wait_ms=MAX_LATE_TICK_MS)
    c.eq("gap: first hover plays", first, ["hover"])
    c.eq("gap: another control at once is silent at first", soon, [])
    c.eq("gap: ... and ticks once the gap has passed, the pointer still on it", late, ["hover"])
    d.away()
    d.move("#b1")
    d.take()
    d.move("#b2")
    d.move("#void")
    c.eq("gap: a control left before its gap passed never ticks", d.take(wait_ms=MAX_LATE_TICK_MS), [])
    d.away()
    d.move("#b1")
    d.take()
    d.move("#b2")
    page.mouse.down()
    page.mouse.up()
    c.eq("gap: clicking the control before its late tick drops the tick (no hover after the press)",
         d.take(wait_ms=MAX_LATE_TICK_MS), ["press"])
    d.away()
    d.move("#b1")
    d.take()
    d.clock(95)
    d.move("#b2")
    c.eq("gap: the next control 95 ms after a lone tick plays at once (plain 90 ms gap)", d.take(), ["hover"])
    d.clock(95)
    d.move("#loud")
    c.eq("gap: a third control 95 ms later still ticks (the sweep damping grows slowly)", d.take(wait_ms=MAX_LATE_TICK_MS), ["hover"])

    # Sweeping the grid (a control every 30 ms): damped, and the control it lands on is heard.
    d.away()
    for i in range(24):
        d.clock(30)
        d.move(f"#g{i}")
    d.move("#void")
    swept = d.take(wait_ms=MAX_LATE_TICK_MS)
    c.ok("sweep: 24 controls in 720 ms tick 2-4 times (a plain 90 ms gap would tick 8)",
         2 <= len(swept) <= 4 and set(swept) == {"hover"}, f"{swept!r}")
    d.away()
    for i in range(24):
        d.clock(30)
        d.move(f"#g{i}")
    landed = d.take_at(wait_ms=MAX_LATE_TICK_MS)
    c.ok("sweep: the control the sweep stops on ticks (late if need be)",
         landed and landed[-1] == ["hover", "g23"] and len(landed) <= 5, f"{landed!r}")
    d.away()
    for rep in range(3):  # back and forth over the lobby-like row, real speed, 20 ms a control
        for i in list(range(12)) + list(range(11, -1, -1)):
            d.clock(20)
            d.move(f"#g{i}")
    d.move("#void")
    swept = d.take(wait_ms=MAX_LATE_TICK_MS)
    c.ok("sweep: 72 entries in 1.4 s tick at most 7 times", 1 <= len(swept) <= 7, f"{len(swept)} ticks")

    d.away()
    d.move("#dis")
    dis = d.take()
    d.away()
    d.move("#adis")
    c.eq("hover: disabled button is silent", dis, [])
    c.eq("hover: aria-disabled button is silent", d.take(), [])

    d.away()
    d.move("#plat-share")
    c.eq("hover: platform control appended to <claude-header> is silent", d.take(), [])
    d.away()
    d.move("#btn-home")
    c.eq("hover: the game's own header button plays", d.take(), ["hover"])

    d.away()
    d.move("#sw-text")
    lab = d.take()
    d.clock(1000)
    d.move("#chk")
    c.eq("hover: switch label plays once", lab, ["hover"])
    c.eq("hover: moving onto the switch's own input (same label) plays nothing", d.take(wait_ms=MAX_LATE_TICK_MS), [])
    d.away()
    d.move("#opt-a")
    seg_a = d.take()
    d.clock(1000)
    d.move("#opt-b")
    c.eq("hover: segmented option plays once (label + covering radio are one control)", seg_a, ["hover"])
    c.eq("hover: next segmented option plays", d.take(), ["hover"])
    d.away()
    d.move("#txt")
    d.clock(1000)
    d.move("#sel")
    d.clock(1000)
    d.move("#q")
    c.eq("hover: text field, select and search field are silent", d.take(), [])
    d.away()
    d.move("#slot-empty")
    empty = d.take()
    d.clock(1000)
    d.move("#slot-hl")
    lit = d.take()
    d.clock(1000)
    d.move("#slot-filled")
    c.eq("hover: an empty pitch slot that is not lit is silent (as in fx.css)", empty, [])
    c.eq("hover: a lit (placeable) pitch slot plays", lit, ["hover"])
    c.eq("hover: a filled pitch slot plays", d.take(), ["hover"])
    got = {}
    for sel in ["#card-down", "#card-out", "#ps-filled", "#card-up", "#ps-hl"]:
        d.away()
        d.move(sel)
        got[sel] = d.take(wait_ms=MAX_LATE_TICK_MS)
    c.eq("hover: a face-down draft card, one fading out, and a placed player while choosing are silent (as in fx.css)",
         [got["#card-down"], got["#card-out"], got["#ps-filled"]], [[], [], []])
    c.eq("hover: a face-up draft card and a glowing slot play", [got["#card-up"], got["#ps-hl"]], [["hover"], ["hover"]])

    d.set(unlocked=False)
    d.away()
    d.move("#b1")
    c.eq("hover: unlocked() false (no click yet) is silent", d.take(), [])
    d.set(unlocked=True)
    d.set(enabled=False)
    d.away()
    d.move("#b1")
    off = d.take()
    d.set(enabled=True)
    d.move("#b1", 5, 3)
    c.eq("hover: enabled() false (sound off) is silent", off, [])
    c.eq("hover: turning sound on while inside does not tick until the next entry", d.take(wait_ms=MAX_LATE_TICK_MS), [])
    d.away()
    d.move("#b1")
    d.take()
    d.move("#b2")
    d.set(enabled=False)
    c.eq("hover: a late tick is dropped if sound goes off before it", d.take(wait_ms=MAX_LATE_TICK_MS), [])
    d.set(enabled=True)
    d.away()
    d.move("#b1")
    d.take()
    d.move("#b2")
    d.set(unlocked=False)
    c.eq("hover: a late tick is dropped if the audio is not running by then", d.take(wait_ms=MAX_LATE_TICK_MS), [])
    d.set(unlocked=True)

    d.away()
    page.evaluate("document.getElementById('b1').dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' })); 0")
    c.eq("hover: a scripted (untrusted) pointerenter is silent", d.take(), [])

    # A control that comes under a still pointer (re-render, overlay, dialog, scroll) does not tick.
    d.away()
    d.move("#swap")
    c.eq("came-under: hovering #swap plays", d.take(), ["hover"])
    page.evaluate("(() => { const o = document.getElementById('swap'); o.replaceWith(o.cloneNode(true)); })()")
    page.wait_for_timeout(120)
    d.clock(1000)
    x, y = d.center("#swap")
    page.mouse.move(x + 2, y + 1)
    c.eq("came-under: the same button re-rendered under the pointer stays silent", d.take(), [])
    d.away()
    rx, ry = d.center("#rerender")
    page.mouse.move(rx - 30, ry)
    c.eq("came-under: entering a button that keeps re-rendering plays once", d.take(), ["hover"])
    page.evaluate("storm(true)")
    for i in range(24):  # 24 small moves inside it while innerHTML is replaced every 30 ms
        d.clock(1000)
        page.mouse.move(rx - 30 + 2.5 * i, ry + (i % 3) - 1)
        page.wait_for_timeout(12)
    page.wait_for_timeout(150)
    storm = d.take()
    page.evaluate("storm(false)")
    c.eq("came-under: moving inside it while it is re-rendered every 30 ms stays silent", storm, [])
    d.away()
    d.move("#b2")
    d.take()
    page.evaluate("""(() => { const r = document.getElementById('b2').getBoundingClientRect();
      const b = document.createElement('button'); b.type = 'button'; b.id = 'pop'; b.textContent = 'pop';
      Object.assign(b.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      document.body.appendChild(b); })()""")
    page.wait_for_timeout(120)
    d.clock(1000)
    x, y = d.center("#b2")
    page.mouse.move(x + 2, y)
    c.eq("came-under: an overlay button appearing under the pointer stays silent", d.take(), [])
    page.evaluate("document.getElementById('pop').remove()")
    d.away()
    d.move("#s0")
    c.eq("came-under: hovering the first list button plays", d.take(), ["hover"])
    x0, y0 = d.center("#s0")  # where the pointer rests while the list scrolls under it
    d.clock(1000)
    page.mouse.wheel(0, 110)
    page.wait_for_timeout(450)
    scrolled = d.take()
    d.clock(1000)
    page.mouse.move(x0 + 2, y0 + 1)
    nudged = d.take()
    c.ok("came-under: scrolling buttons under a still pointer stays silent", scrolled == [] and nudged == [],
         f"after wheel {scrolled!r}, after a 2 px nudge {nudged!r}")
    c.ok("came-under: the list really scrolled", page.evaluate("document.getElementById('scroller').scrollTop") > 50)
    d.clock(1000)
    page.mouse.move(x0 + 2, y0 + 51)  # one button down: a real move into another control
    c.eq("came-under: really moving to another list button plays", d.take(), ["hover"])

    # Leaving the window: the next entry is a real one, even onto the same spot.
    d.away()
    d.move("#b1")
    d.take()
    x, y = d.center("#b1")
    page.mouse.move(-5, y)
    d.clock(1000)
    page.mouse.move(x, y)
    c.eq("window: leaving the window and coming back onto the same button plays again", d.take(), ["hover"])

    # Shadow DOM and nested controls.
    d.away()
    rects = page.evaluate("""[...document.getElementById('xpad').shadowRoot.querySelectorAll('button')]
      .map((b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })""")
    page.mouse.move(*rects[0])
    into = d.take()
    d.clock(1000)
    page.mouse.move(*rects[1])
    page.mouse.move(*rects[0])
    page.mouse.move(rects[0][0] + 4, rects[0][1] + 3)
    c.eq("shadow: entering a [role=button] host through its shadow button plays once", into, ["hover"])
    c.eq("shadow: moving between the shadow buttons plays nothing more", d.take(wait_ms=MAX_LATE_TICK_MS), [])
    d.away()
    d.move("#inner")
    nested = d.take(wait_ms=MAX_LATE_TICK_MS)
    for i in range(6):
        d.clock(30)
        d.move("#outer", 80 if i % 2 else -40, 0)
    burst = d.take(wait_ms=MAX_LATE_TICK_MS)
    c.ok("nested: entering a button inside a [role=button] ticks at most twice", 1 <= len(nested) <= 2, f"{nested!r}")
    c.ok("nested: moving in and out of the inner button 6 times in 180 ms ticks at most twice", len(burst) <= 2, f"{burst!r}")

    # Reduced motion and high contrast are not silence: hover keeps its tick.
    page.emulate_media(reduced_motion="reduce")
    d.away()
    d.move("#b1")
    c.eq("reduced motion: hover still ticks (sound is not motion)", d.take(), ["hover"])
    page.emulate_media(reduced_motion="no-preference", forced_colors="active")
    d.away()
    d.move("#b2")
    c.eq("forced colors (high contrast): hover still ticks", d.take(), ["hover"])
    page.emulate_media(forced_colors="none")


def click_checks(page, c):
    d = Driver(page)
    d.away()
    d.set(unlocked=False)  # hover off, so only click sounds are recorded
    d.take()
    for sel, want, name in [
        ("#b1", ["press"], "silent button gets 'press'"),
        ("#loud", ["click"], "button whose handler plays 'click' gets nothing extra"),
        ("#later", ["coin"], "handler that plays in a microtask gets nothing extra"),
        ("#deferred", ["buy"], "handler that plays in setTimeout(0) gets nothing extra"),
        ("#ab", ["press"], "link styled as a button gets 'press'"),
        ("#rb", ["press"], "[role=button] gets 'press'"),
        ("#pressed", ["press"], "aria-pressed button (a current choice, like the formation picker) gets 'press'"),
        ("#rsw", ["toggle"], "[role=switch] gets 'toggle'"),
        ("#lone", ["toggle"], "bare checkbox gets 'toggle'"),
        ("#chk", ["toggle"], "switch input gets 'toggle'"),
        ("#opt-b", ["toggle"], "segmented radio gets 'toggle'"),
        ("#slot-hl", ["press"], "lit pitch slot outside the draft gets 'press'"),
        ("#slot-empty", [], "empty pitch slot that is not lit is silent"),
        ("#txt", [], "text field is silent"),
        ("#ta", [], "textarea is silent"),
        ("#q", [], "search field is silent"),
        ("#lbl-q span", [], "label of a text field is silent"),
        ("#btn-sound", [], "sound toggle button is silent"),
        ("#sw-sound-text", [], "sound switch label is silent"),
        ("#set-sound", [], "sound switch input is silent"),
        ("#adis", [], "aria-disabled button is silent"),
        ("#dis", [], "disabled button is silent"),
        ("#plat-share", [], "platform control in <claude-header> is silent"),
        ("#void", [], "click on nothing interactive is silent"),
        ("#mute", [], "a button whose handler turns sound off is silent"),
    ]:
        d.click(sel)
        c.eq(f"click: {name}", d.take(), want)
        d.set(enabled=True)
    before = page.evaluate("document.getElementById('chk').checked")
    d.click("#sw-text")
    got = d.take()
    after = page.evaluate("document.getElementById('chk').checked")
    c.ok("click: switch label text gets exactly one 'toggle' (label + forwarded input click)",
         got == ["toggle"] and after != before, f"calls {got!r}, checked {before} -> {after}")
    d.click("#sel")
    page.wait_for_timeout(150)
    page.keyboard.press("Escape")
    c.eq("click: select is silent", d.take(), [])
    d.set(enabled=False)
    d.click("#b1")
    d.click("#chk")
    c.eq("click: enabled() false is silent", d.take(), [])
    d.set(enabled=True)
    page.evaluate("setTimeout(() => document.getElementById('b1').click(), 0); 0")
    c.eq("click: a scripted click from a timer (no user gesture) is silent", d.take(wait_ms=50), [])
    x, y = d.center("#xpad")
    rects = page.evaluate("""[...document.getElementById('xpad').shadowRoot.querySelectorAll('button')]
      .map((b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })""")
    page.mouse.click(*rects[1])
    c.eq("click: a shadow button of a [role=button] host gets one 'press'", d.take(), ["press"])

    # Handlers that play late. The game's own (UI_SOUND_LATE) get no automatic press while motion is on.
    for sel, wait, want, name in [
        ("#dr-reroll", 300, ["spin"], "reroll (its 'spin' comes 170 ms later) gets no extra press"),
        ("#card-up", 550, ["place"], "draft card (its 'place' comes when it lands) gets no extra press"),
        ("#ps-hl", 550, ["place"], "glowing draft slot (its 'place' comes when it lands) gets no extra press"),
        ("#late-generic", 300, ["press", "coin"], "known limit: a late sound the module cannot foresee still follows a press"),
    ]:
        d.click(sel)
        c.eq(f"late: {name}", d.take(wait_ms=wait), want)
    page.emulate_media(reduced_motion="reduce")
    d.click("#dr-reroll")
    rr = d.take(wait_ms=300)
    d.click("#card-up")
    c.eq("late, reduced motion: a reroll (silent in the game then) gets 'press'", rr, ["press"])
    c.eq("late, reduced motion: a card (its 'place' plays at once then) gets nothing extra", d.take(wait_ms=200), ["place"])
    page.emulate_media(reduced_motion="no-preference")

    # Dialogs: the click that closes a dialog is decided after the code awaiting the dialog has run.
    for rep in range(4):
        d.click("#open-confirm")
        opener = d.take()
        d.click("#dlg-yes")
        yes = d.take()
        c.ok(f"dialog [{rep}]: silent opener gets 'press', then '확인' plays only the awaiting code's 'buy'",
             opener == ["press"] and yes == ["buy"], f"opener {opener!r}, 확인 {yes!r}")
    d.click("#open-confirm")
    d.take()
    d.click("#dlg-no")
    c.eq("dialog: '취소' (nothing plays after it) gets 'press'", d.take(), ["press"])
    d.click("#open-confirm")
    d.take()
    d.click("dialog[open] .dlg-x")
    c.eq("dialog: the X gets 'press'", d.take(), ["press"])
    d.click("#open-twice")
    d.take()
    d.click("#dlg-next")
    nxt = d.take()
    d.click("#dlg-final")
    c.eq("dialog: '다음' that opens a second dialog gets one 'press'", nxt, ["press"])
    c.eq("dialog: the last step gets 'press'", d.take(), ["press"])
    d.click("#open-defer")
    d.take()
    d.click("#dlg-pick")
    c.eq("dialog: a pick whose awaiting code defers its sound with setTimeout(0) gets nothing extra", d.take(), ["coin"])
    d.click("#open-stay")
    d.take()
    before = d.listeners("document.querySelector('dialog[open]')")
    d.click("#dlg-inside")
    inside = d.take()
    after = d.listeners("document.querySelector('dialog[open]')")
    c.eq("dialog: a silent button that keeps its dialog open gets 'press'", inside, ["press"])
    c.ok("dialog: no listener is left on the dialog after the decision", before == after == ["click", "close"],
         f"before {before}, after {after}")
    d.click("#dlg-done")
    d.take()
    c.eq("dialog: every test dialog closed", page.evaluate("document.querySelectorAll('dialog').length"), 0)

    # A dialog that opens under the pointer: its button does not tick until the pointer really enters it.
    d.set(unlocked=True)
    d.away()
    d.move("#open-under")
    d.take()
    d.click("#open-under")
    opened = d.take()
    d.clock(1000)
    x, y = d.center("#dlg-under")
    page.mouse.move(x + 3, y + 1)
    page.mouse.move(x + 6, y + 2)
    still = d.take(wait_ms=MAX_LATE_TICK_MS)
    page.mouse.move(x + 200, y + 120)
    d.clock(1000)
    page.mouse.move(x, y)
    back = d.take()
    c.eq("dialog: the opener (silent) gets 'press'", opened, ["press"])
    c.eq("dialog: its button, opened under the still pointer, does not tick on small moves", still, [])
    c.eq("dialog: moving out and back onto it ticks", back, ["hover"])
    d.click("#dlg-under")
    d.take()
    d.set(unlocked=False)
    d.away()

    # Held keys: one sound per press, not one per auto-repeat.
    page.focus("#b1")
    page.keyboard.down("Enter")
    for _ in range(5):
        page.keyboard.down("Enter")
    page.keyboard.up("Enter")
    c.eq("held key: Enter held on a silent button (6 clicks) gives one 'press'", d.take(), ["press"])
    page.keyboard.down(" ")
    for _ in range(5):
        page.keyboard.down(" ")
    page.keyboard.up(" ")
    c.eq("held key: Space held on a silent button gives one 'press' on release", d.take(), ["press"])
    page.focus("#loud")
    page.keyboard.down("Enter")
    for _ in range(3):
        page.keyboard.down("Enter")
    page.keyboard.up("Enter")
    c.eq("held key: Enter held on a button that plays 'click' adds nothing", d.take(), ["click"] * 4)
    page.evaluate("document.getElementById('rad-a').checked = true; 0")
    page.focus("#rad-a")
    page.keyboard.down("ArrowRight")
    for _ in range(4):
        page.keyboard.down("ArrowRight")
    page.keyboard.up("ArrowRight")
    c.eq("held key: an arrow key held in a radio group gives one 'toggle'", d.take(), ["toggle"])
    page.keyboard.press("ArrowLeft")
    c.eq("held key: the next single arrow press gives its own 'toggle'", d.take(), ["toggle"])

    # Keyboard activation.
    page.evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur()")
    d.take()
    for _ in range(5):
        page.keyboard.press("Tab")
    c.eq("keys: Tab focus moves are silent", d.take(), [])
    for sel, key, want, name in [
        ("#b1", "Enter", ["press"], "Enter on a silent button gives 'press'"),
        ("#b1", "Space", ["press"], "Space on a silent button gives 'press'"),
        ("#loud", "Enter", ["click"], "Enter on a button that plays 'click' gives nothing extra"),
        ("#chk", "Space", ["toggle"], "Space on a checkbox gives 'toggle'"),
        ("#rb", "Enter", ["press"], "Enter on [role=button] (keydown handler) gives 'press'"),
        ("#rb", "Space", ["press"], "Space on [role=button] gives 'press'"),
        ("#rb2", "Enter", ["click"], "Enter on [role=button] whose handler plays 'click' gives nothing extra"),
        ("#rb3", "Enter", ["press"], "Enter on [role=button] that forwards to .click() gives one 'press'"),
        ("#rsw", "Space", ["toggle"], "Space on [role=switch] gives 'toggle'"),
        ("#ra", "Enter", ["press"], "Enter on an <a role=button> without href gives 'press'"),
        ("#card-up", "Enter", ["place"], "Enter on a draft card gives only its late 'place'"),
        ("#txt", "Enter", [], "Enter in a text field is silent"),
        ("#btn-sound", "Enter", [], "Enter on the sound toggle is silent"),
        ("#adis", "Enter", [], "Enter on an aria-disabled button is silent"),
    ]:
        page.focus(sel)
        page.keyboard.press(key)
        c.eq(f"keys: {name}", d.take(wait_ms=550 if sel == "#card-up" else 0), want)
    c.eq("keys: [role=button] handlers really ran", page.evaluate("[rb.dataset.n, rb3.dataset.n]"), ["2", "1"])
    page.evaluate("rb.dataset.n = '0'; 0")
    d.set(enabled=True, unlocked=True)
    d.away()
    d.move("#b2")
    page.mouse.down()
    page.mouse.up()
    c.eq("click: hover then click on a silent button gives 'hover', 'press'", d.take(), ["hover", "press"])


def robustness_checks(page, c):
    d = Driver(page)
    # (Every evaluate below ends in a non-function: Playwright calls a string expression's value when
    # it is a function, which would run uninstall() at once.)
    d.set(unlocked=True)
    page.evaluate("window.uninstall()")
    page.evaluate("""window.uninstall = window.install({
        play: (n) => { S.calls.push('T:' + n); throw new Error('play boom'); },
        enabled: () => S.enabled, unlocked: () => true }); 0""")
    d.away()
    d.move("#b1")
    page.mouse.down()
    page.mouse.up()
    c.eq("robust: a play() that throws is called and contained", d.take(), ["T:hover", "T:press"])
    page.evaluate("window.uninstall()")
    page.evaluate("""window.uninstall = window.install({
        enabled: () => { S.calls.push('E'); throw new Error('x'); },
        unlocked: () => { S.calls.push('U'); throw new Error('y'); } }); 0""")
    d.away()
    d.move("#b1")
    page.mouse.down()
    page.mouse.up()
    c.eq("robust: unlocked()/enabled() that throw are asked, then mean silence", d.take(), ["U", "E"])
    page.evaluate("window.uninstall()")
    page.evaluate("""window.uninstall = window.install({ unlocked: () => true,
        now: () => { S.calls.push('N'); throw new Error('z'); } }); 0""")
    d.away()
    d.move("#b1")
    page.mouse.down()
    page.mouse.up()
    c.eq("robust: a now() that throws skips the hover only", d.take(), ["N", "press"])
    page.evaluate("window.uninstall()")
    page.evaluate("""window.uninstall = window.install({ selector: '!!bad((', skip: '%%', noPress: ']]',
        late: ':::', noHover: '[[' }); 0""")
    d.away()
    d.move("#b1")
    c.eq("robust: invalid selectors fall back to the defaults (hover)", d.take(), ["hover"])
    d.set(unlocked=False)
    d.click("#card-up")
    c.eq("robust: invalid selectors fall back to the defaults (late list)", d.take(wait_ms=550), ["place"])
    d.set(unlocked=True)
    page.evaluate("window.uninstall()")
    page.evaluate("window.uninstall = window.install(); window.install2 = window.install(); 0")
    d.away()
    d.move("#b1")
    c.eq("robust: installing twice on one root replaces the first (one sound per enter)", d.take(), ["hover"])
    page.evaluate("window.install2(); window.uninstall()")
    misc = page.evaluate("""(() => {
      const out = [];
      const tryIt = (name, fn) => { try { out.push([name, fn()]); } catch (e) { out.push([name, 'THREW ' + e]); } };
      tryIt('no args', () => typeof UI.installUiSounds());
      tryIt('null root', () => typeof UI.installUiSounds({ root: null, play: sfx }));
      tryIt('no play', () => typeof UI.installUiSounds({ root: document }));
      tryIt('markPlayed', () => { UI.markPlayed(); return 'ok'; });
      tryIt('voices()', () => Object.keys(UI.voices()).sort().join(','));
      tryIt('voices(1,2) run', () => { const v = UI.voices(1, 2); Object.values(v).forEach((f) => f(0)); return 'ok'; });
      tryIt('constants parse', () => [UI.UI_SOUND_SELECTOR, UI.UI_SOUND_NO_HOVER, UI.UI_SOUND_SKIP, UI.UI_SOUND_NO_PRESS, UI.UI_SOUND_LATE]
        .every((s) => { document.createElement('div').matches(s); return true; }) ? 'ok' : 'bad');
      return out;
    })()""")
    for name, val in misc:
        want = {"voices()": "hover,open,pay,press,toggle", "markPlayed": "ok", "voices(1,2) run": "ok",
                "constants parse": "ok"}.get(name, "function")
        c.eq(f"robust: {name}", val, want)
    d.take()


def memory_checks(page, c):
    d = Driver(page)
    page.evaluate("window.uninstall()")
    none = d.listeners("document")
    win_before = d.listeners("window")  # (Playwright keeps a few of its own there)
    page.evaluate("window.uninstall = window.install(); 0")
    on = d.listeners("document")
    c.eq("memory: no listeners on the document without an install", none, [])
    c.eq("memory: an install adds exactly its 7 capture listeners to the document", on, MODULE_EVENTS)
    c.eq("memory: an install adds nothing to window", d.listeners("window"), win_before)
    # Hover, click and re-render a lot, then look at the elements themselves.
    d.set(unlocked=True)
    d.away()
    for i in range(12):
        d.clock(200)
        d.move(f"#g{i}")
    d.click("#g3")
    d.move("#rerender")
    page.evaluate("storm(true)")
    page.wait_for_timeout(200)
    page.evaluate("storm(false)")
    d.take(wait_ms=MAX_LATE_TICK_MS)
    c.eq("memory: no per-element listeners on hovered / clicked controls",
         [d.listeners("document.getElementById('g3')"), d.listeners("document.getElementById('rerender')")], [[], []])

    page.evaluate("window.uninstall = window.install(); 0")
    d.away()
    d.move("#b1")
    d.click("#b1")
    c.eq("uninstall: (baseline) the fresh install sounds", d.take(), ["hover", "press"])
    d.away()
    page.evaluate("window.killOnClick = true")
    d.move("#b1")
    d.take()
    d.click("#b1")
    c.eq("uninstall: removing listeners during the click cancels its pending press", d.take(), [])
    page.evaluate("window.uninstall = window.install(); 0")
    d.away()
    d.move("#b1")
    d.take()
    d.move("#b2")
    page.evaluate("window.uninstall()")
    c.eq("uninstall: a late hover tick waiting when uninstall() runs never plays", d.take(wait_ms=MAX_LATE_TICK_MS), [])
    page.evaluate("window.uninstall = window.install(); 0")
    d.away()
    d.click("#open-confirm")
    d.take()
    page.evaluate("window.killAfterClose = true")
    d.click("#dlg-no")
    c.eq("uninstall: run by the code awaiting a dialog, it cancels the waiting press; the dialog is gone",
         [d.take(), page.evaluate("document.querySelectorAll('dialog').length")], [[], 0])
    page.evaluate("window.uninstall = window.install(); 0")
    d.away()
    d.move("#b2")
    c.eq("uninstall: (baseline) reinstalled", d.take(), ["hover"])
    d.away()
    page.evaluate("window.uninstall()")
    d.move("#b1")
    d.click("#b2")
    page.focus("#rb")
    page.keyboard.press("Enter")
    page.focus("#b1")
    page.keyboard.press("Enter")
    d.click("#chk")
    c.eq("uninstall: no hover, click or key sounds afterwards", d.take(wait_ms=MAX_LATE_TICK_MS), [])
    c.eq("uninstall: every listener is gone from the document", d.listeners("document"), [])
    c.eq("uninstall: calling it twice is harmless", page.evaluate("(() => { window.uninstall(); return 'ok'; })()"), "ok")
    page.wait_for_timeout(600)
    c.eq("idle: nothing plays without input (no loops)", d.take(), [])


def touch_checks(page, c):
    d = Driver(page)
    c.ok("touch: (hover: hover) and (pointer: fine) does not match",
         not page.evaluate("matchMedia('(hover: hover) and (pointer: fine)').matches"))
    d.take()
    for sel, want, name in [
        ("#b1", ["press"], "tap on a silent button gives 'press' and no hover"),
        ("#loud", ["click"], "tap on a button that plays 'click' gives nothing extra"),
        ("#sw-text", ["toggle"], "tap on a switch label gives one 'toggle'"),
        ("#txt", [], "tap on a text field is silent"),
    ]:
        page.tap(sel)
        c.eq(f"touch: {name}", d.take(wait_ms=350), want)
    d.clock(1000)
    d.move("#void")
    d.clock(1000)
    d.move("#b2")
    c.eq("touch: a mouse move with a coarse primary pointer gives no hover", d.take(wait_ms=MAX_LATE_TICK_MS), [])


def hybrid_checks(page, c):
    """A laptop with a touch screen: the mouse is the primary (fine) pointer, taps come as touch."""
    d = Driver(page)
    cdp = page.context.new_cdp_session(page)
    d.away()

    def tap(sel):
        x, y = d.center(sel)
        cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

    tap("#b2")
    c.eq("touch laptop: a tap gives 'press' and no hover", d.take(wait_ms=300), ["press"])
    d.clock(1000)
    tap("#b1")
    c.eq("touch laptop: a tap on another button: 'press' only", d.take(wait_ms=300), ["press"])
    d.away()
    d.move("#b2")
    c.eq("touch laptop: the mouse still ticks on hover", d.take(), ["hover"])


def voice_checks(page, c):
    names = NEW_VOICES + OLD_VOICES
    r = page.evaluate("names => analyzeVoices(names)", names)
    m, like = r["res"], r["like"]
    click, coin, click_s = m["click"]["loud"], m["coin"]["loud"], m["click"]["small"]
    print("voice    length   peak dBFS   dB(A) vs click   vs coin   small speakers vs click")
    for n in names:
        v = m[n]
        print(f"{n:<8} {v['dur'] * 1000:5.0f} ms   {v['peak']:7.1f}      {v['loud'] - click:+5.1f}       "
              f"{v['loud'] - coin:+5.1f}       {v['small'] - click_s:+5.1f}")
    print()
    pairs = lambda n: sorted(((like["|".join(sorted([n, o]))], o) for o in names if o != n), reverse=True)
    for n in NEW_VOICES:
        print(f"{n:<8} most alike (1/3-octave spectra): " + ", ".join(f"{o} {s:.2f}" for s, o in pairs(n)[:3]))
    print()
    st = page.evaluate("voiceSteps()")
    near = lambda a, b: abs(a[0] - b[0]) <= 0.01 * b[0] and abs(a[1] - b[1]) <= 0.01 * b[1]
    for n in NEW_VOICES:
        v = m[n]
        c.ok(f"voice {n}: audible (peak above -60 dBFS)", v["peak"] > -60, f"{v['peak']:.1f} dBFS")
        c.ok(f"voice {n}: shorter than 0.35 s", v["dur"] <= 0.35, f"{v['dur'] * 1000:.0f} ms")
        s, o = pairs(n)[0]
        c.ok(f"voice {n}: spectrum unlike every other voice (cosine < 0.9; closest {o})", s < 0.9, f"{s:.3f}")
        shared = [f"{o}: {a[0]:.0f}->{a[1]:.0f} Hz" for o, old in st["old"].items() for a in st["neu"][n] if any(near(a, b) for b in old)]
        c.ok(f"voice {n}: repeats no two-note step of an existing voice (same pitches, same order)", not shared, "; ".join(shared))
    c.ok("voice hover: at least 9 dB(A) under 'click'", m["hover"]["loud"] <= click - 9,
         f"{m['hover']['loud'] - click:+.1f} dB")
    for n in ["press", "toggle", "open"]:
        rel = m[n]["loud"] - click
        c.ok(f"voice {n}: within -6 .. +0.5 dB(A) of 'click' (an automatic sound stays under the game's own)",
             -6 <= rel <= 0.5, f"{rel:+.1f} dB")
    for n in ["press", "toggle"]:
        rel = m[n]["small"] - click_s
        c.ok(f"voice {n}: still heard on small speakers (within 11 dB of 'click')", rel >= -11, f"{rel:+.1f} dB")
    rel = m["pay"]["loud"] - coin
    c.ok("voice pay: within -6 .. +0.5 dB(A) of 'coin'", -6 <= rel <= 0.5, f"{rel:+.1f} dB")
    c.ok("voice pay: pitch falls (coins leaving)", m["pay"]["early"] > m["pay"]["late"] * 1.15,
         f"early {m['pay']['early']:.0f}/s, late {m['pay']['late']:.0f}/s zero crossings")
    c.ok("voice coin: pitch rises (sanity check of the measure)", m["coin"]["early"] * 1.15 < m["coin"]["late"],
         f"early {m['coin']['early']:.0f}/s, late {m['coin']['late']:.0f}/s zero crossings")


def write_wav(page, path):
    order = ["click", "press", "toggle", "hover", "hover", "hover", "open", "reveal", "coin", "pay", "buy", "place", "spin"]
    pcm = page.evaluate("names => previewPCM(names)", order)
    data = base64.b64decode(pcm["b64"])
    os.makedirs(os.path.dirname(os.path.abspath(path)) or ".", exist_ok=True)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(pcm["rate"])
        w.writeframes(data)
    print(f"wrote {path}: {', '.join(order)} (one every 0.5 s, +9.5 dB preview gain)")


# --------------------------------------------------------------------------- the real game (--game)

WIRING = [
    ("import * as C from './components.js';\n",
     "import * as C from './components.js';\nimport { voices as uiVoices, installUiSounds, markPlayed } from './ui-sound.js';\n"),
    ("\nfunction sfx(name) {\n", "\nObject.assign(SFX, uiVoices(tone, noise));\n\nfunction sfx(name) {\n"),
    ("function sfx(name) {\n  try {\n", "function sfx(name) {\n  try {\n    markPlayed();\n"),
    ("  document.addEventListener('keydown', onGesture, true);\n",
     "  document.addEventListener('keydown', onGesture, true);\n"
     "  const offUiSounds = installUiSounds({\n"
     "    play: sfx,\n"
     "    enabled: () => save?.settings?.sound !== false,\n"
     "    unlocked: () => !!actx && actx.state === 'running',\n"
     "  });\n"),
    ("    document.removeEventListener('keydown', onGesture, true);\n",
     "    document.removeEventListener('keydown', onGesture, true);\n    offUiSounds();\n"),
]
PROBE = ("    play(t);\n  } catch (err) {\n",
         "    (window.__sfxLog = window.__sfxLog || []).push([name, Math.round(performance.now())]);\n"
         "    play(t);\n  } catch (err) {\n")


def game_copy(tmp):
    """game/ copied to tmp, app.js wired (unless it already is) and probed; returns the copy's root."""
    dst = os.path.join(tmp, "proj")
    shutil.copytree(os.path.join(ROOT, "game"), os.path.join(dst, "game"))
    app = os.path.join(dst, "game", "app.js")
    with open(app, encoding="utf-8") as f:
        src = f.read()
    if "installUiSounds" not in src:
        for old, new in WIRING:
            if src.count(old) != 1:
                raise SystemExit(f"--game: app.js anchor not found once: {old!r}")
            src = src.replace(old, new)
    if src.count(PROBE[0]) != 1:
        raise SystemExit("--game: sfx() probe anchor not found")
    src = src.replace(PROBE[0], PROBE[1]).replace("const app = {\n", "window.__app = () => app;\nconst app = {\n", 1)
    with open(app, "w", encoding="utf-8") as f:
        f.write(src)
    html = os.path.join(dst, "game", "index.html")
    with open(html, encoding="utf-8") as f:
        page = f.read()
    if "fx.css" not in page and os.path.exists(os.path.join(dst, "game", "fx.css")):
        page = page.replace('<link rel="stylesheet" href="cup.css">\n', '<link rel="stylesheet" href="cup.css">\n<link rel="stylesheet" href="fx.css">\n')
        with open(html, "w", encoding="utf-8") as f:
            f.write(page)
    return dst


def game_checks(p, url, c, errors):
    b = p.chromium.launch(channel="msedge", headless=True)
    try:
        ctx = b.new_context(viewport={"width": 1280, "height": 1400})
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(f"[game] pageerror: {e}"))
        pg.on("console", lambda m: m.type == "error" and errors.append(f"[game] console: {m.text}"))
        pg.goto(url)
        pg.evaluate("try { localStorage.clear(); } catch (e) {}")
        pg.goto(url)
        pg.wait_for_selector("#btn-start", timeout=15000)

        def log(wait=600):
            pg.wait_for_timeout(wait)
            return [n for n, _ in pg.evaluate("(window.__sfxLog || []).splice(0)")]

        def center(sel):
            loc = pg.locator(sel).first
            loc.scroll_into_view_if_needed()
            bb = loc.bounding_box()
            return bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2

        def click(sel):
            x, y = center(sel)
            pg.mouse.move(x, y, steps=3)
            log(0)
            pg.mouse.click(x, y)

        tiles = pg.evaluate("[...document.querySelectorAll('button[id^=\"tile-\"]')].map((e) => '#' + e.id)")
        for t in tiles:
            x, y = center(t)
            pg.mouse.move(x, y, steps=2)
        c.eq("game: no sound at all before the first click", log(100), [])
        click("#lb-title")
        log(200)
        pg.evaluate("(() => { const a = __app(); a.save.coins = 99999; a.save.inv = Object.assign({}, a.save.inv, { reroll: 9 }); a.commit(); })()")
        pg.mouse.move(5, 400)
        log(300)
        for t in tiles:
            x, y = center(t)
            pg.mouse.move(x, y, steps=2)
        sweep = log(400)
        c.ok(f"game: a fast sweep over the {len(tiles)} lobby tiles ticks, fewer times than tiles", 1 <= len(sweep) < len(tiles) and set(sweep) == {"hover"},
             f"{sweep!r}")
        click("#btn-start")
        log(500)
        click("dialog[open] .dr-fopt")
        log(900)
        click("#dr-spin")
        first = log(300)
        pg.wait_for_timeout(5500)
        log(0)
        # A paid spin plays 'pay' (its coins leave, draft.js doSpin) right before 'spin'; a free spin only 'spin'.
        c.ok("game: 스핀 starts with 'pay'+'spin' (paid) or 'spin' (free) and gets no press",
             first[:2] in (["pay", "spin"], ["spin"]) or first[:1] == ["spin"], f"{first!r}")
        c.ok("game: 스핀 never gets a press", "press" not in first, f"{first!r}")
        if pg.locator("#dr-reroll:not([disabled])").count():
            click("#dr-reroll:not([data-calm])")
            rr = log(700)
            c.ok("game: 리롤 plays its late 'spin' with no press in front", rr[:1] == ["spin"] and "press" not in rr, f"{rr!r}")
            pg.wait_for_timeout(5500)
            log(0)
        else:
            c.ok("game: 리롤 available", False, "no enabled #dr-reroll")
        click("#dr-cards .dr-cs[data-card] button.dr-card:not([disabled])")
        pick = log(900)
        c.ok("game: picking a card plays 'click' or its late 'place', no press", pick[:1] in (["click"], ["place"]) and "press" not in pick,
             f"{pick!r}")
        if pg.locator("#dr-pitch button.slot.is-hl").count():
            click("#dr-pitch button.slot.is-hl")
            put = log(900)
            c.ok("game: placing on a glowing slot plays only 'place'", put[:1] == ["place"] and "press" not in put, f"{put!r}")
        click("[data-act='home']")
        c.eq("game: 로비로 (silent in the game) gets 'press'", log(500)[:1], ["press"])
        click("#tile-shop")
        log(700)
        click("[data-feat]:not([disabled])")
        log(500)
        click("dialog[open] .dlg-actions .btn-primary")
        c.eq("game: 스카우트 confirm '영입하기' plays 'buy' with no press in front", log(500)[:1], ["buy"])
        click("dialog[open] .dlg-actions .btn-primary")
        c.eq("game: the reveal's '확인' (silent in the game) gets 'press'", log(600), ["press"])
        click("#btn-home")
        log(500)
        click("#tile-album")
        log(800)
        cards = pg.locator("#mt-alb-grid [data-id]")
        pts = []
        for i in range(cards.count()):
            bb = cards.nth(i).bounding_box()
            if bb and bb["y"] >= 0 and bb["y"] + bb["height"] <= 1400:
                pts.append((bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2))
        pg.mouse.move(5, 300)
        log(300)
        t0 = pg.evaluate("performance.now()")
        for x, y in pts + pts[::-1] + pts:
            pg.mouse.move(x, y, steps=3)
        ms = pg.evaluate("performance.now()") - t0
        album = log(400)
        c.ok(f"game: 3 sweeps over {len(pts)} 도감 cards ({ms:.0f} ms) tick under 5.5 times a second (a plain 90 ms gap: 11)",
             len(pts) >= 8 and 1 <= len(album) <= max(3, ms / 180) and set(album) == {"hover"},
             f"{len(album)} ticks: {album!r}")
        ctx.close()
    finally:
        b.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--wav", default=None, help="also write a listening preview of the voices to this .wav")
    ap.add_argument("--game", action="store_true", help="also play the real game (temp copy, wired if needed)")
    a = ap.parse_args()
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

    tmp = tempfile.mkdtemp(prefix="ui-sound-check-")
    with open(os.path.join(tmp, "harness.html"), "w", encoding="utf-8") as f:
        f.write(HARNESS)
    Handler.harness_dir = tmp
    srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_address[1]}{PREFIX}harness.html"
    game_srv = None
    c = Checks()
    errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="msedge", headless=True)
            try:
                ctx = browser.new_context(viewport={"width": 1280, "height": 1100})
                page = open_harness(ctx, url, errors, "desktop")
                hover_checks(page, c)
                click_checks(page, c)
                robustness_checks(page, c)
                memory_checks(page, c)
                voice_checks(page, c)
                if a.wav:
                    write_wav(page, a.wav)
                ctx.close()
                hctx = browser.new_context(viewport={"width": 1280, "height": 1100})
                hybrid_checks(open_harness(hctx, url, errors, "touch laptop"), c)
                hctx.close()
                tctx = browser.new_context(viewport={"width": 1280, "height": 1100}, has_touch=True, is_mobile=True)
                touch_checks(open_harness(tctx, url, errors, "touch"), c)
                tctx.close()
            finally:
                browser.close()
            if a.game:
                proj = game_copy(tmp)
                game_srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=proj))
                threading.Thread(target=game_srv.serve_forever, daemon=True).start()
                game_checks(p, f"http://127.0.0.1:{game_srv.server_address[1]}/game/index.html", c, errors)
    finally:
        srv.shutdown()
        if game_srv:
            game_srv.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)
    c.ok("no page errors or console errors", not errors, "; ".join(errors))
    sys.exit(0 if c.report() else 1)


if __name__ == "__main__":
    main()
