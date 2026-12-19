// cup-harness.js - stub app for tests/cup-harness.html (cup agent's self-test page).
// Builds a save with finished drafts through logic.js, then mounts cup.js's cupView into a .view
// root exactly like the shell's router does. window.cupHarness exposes helpers for shoot.py --eval.

import * as D from '../game/data.js';
import * as L from '../game/logic.js';
import * as S from '../game/sim.js';
import { icon } from '../game/art.js';
import { esc, fmt } from '../game/components.js';
import { cupView } from '../game/cup.js';

const q = new URLSearchParams(location.search);
if (q.get('tall') === '1') document.documentElement.classList.add('tall');
const db = D.buildDB();
const rmq = window.matchMedia('(prefers-reduced-motion: reduce)');
const log = (...a) => console.log('[app]', ...a);

/* ---------- a save with finished drafts (bot: best OVR card that fits, seeded) ---------- */

function draft(save, formation, rng, now) {
  L.startDraft(save, formation);
  while (save.current) {
    const roll = L.spin(save, {}, rng);
    if (!roll) throw new Error('spin failed');
    let best = null;
    for (const id of roll.cards) {
      for (const slot of L.openSlotsFor(save, id)) {
        const c = db.byId[id];
        if (!best || c.ovr > best.ovr) best = { id, slot, ovr: c.ovr };
      }
    }
    const r = L.pick(save, best.id, best.slot);
    if (r.complete) L.finishDraft(save, now);
  }
}

let save = L.newSave(new Date());
const rng = D.mulberry32(Number(q.get('seed') || 7));
const drafts = Math.max(0, Math.min(12, Number(q.get('drafts') ?? 1)));
for (let d = 0; d < drafts; d++) draft(save, D.FORMATION_IDS[d % D.FORMATION_IDS.length], rng, new Date(2026, 11, 17, 9 + d, 7 * d));
if (q.get('stored') === '1' && save.history[0]) S.cupOfficial(save, save.history[0].at, q.get('replaced'), D.mulberry32(3));

/* ---------- stub shell ---------- */

const host = document.getElementById('view');
let current = null;
let currentParams = {};

function refreshHeader() {
  document.getElementById('hdr-coins-n').textContent = fmt(save.coins);
  document.getElementById('hz-coin').innerHTML = icon('coin', { size: 20 });
  const st = save.stats || {};
  document.getElementById('hz-stats').textContent = `cups ${st.cups | 0} · wins ${st.cupWins | 0}`;
}

function toast(text, { kind = 'info' } = {}) {
  log('toast', text);
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.innerHTML = `<span class="toast-ic">${icon(kind === 'bad' ? 'info' : 'check', { size: 20 })}</span><span>${esc(text)}</span>`;
  box.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

const app = {
  db,
  get save() { return save; },
  setSave(next) { save = next; refreshHeader(); app.go(app.viewId || 'cup', currentParams); },
  commit() {
    log('commit', JSON.stringify({ coins: save.coins, cups: save.stats.cups, cupWins: save.stats.cupWins }));
    refreshHeader();
  },
  go(viewId, params = {}) {
    if (current && typeof current.leave === 'function') current.leave(app);
    current = null;
    currentParams = params || {};
    app.viewId = viewId;
    host.textContent = '';
    const root = document.createElement('div');
    root.className = 'view';
    root.dataset.view = viewId;
    root.tabIndex = -1;
    host.appendChild(root);
    if (viewId !== 'cup') {
      log('go', viewId, JSON.stringify(params));
      root.innerHTML = `<p class="hz-other">app.go('${esc(viewId)}') - not part of this harness. <button type="button" class="btn btn-ghost btn-sm" id="hz-back">컵 화면으로</button></p>`;
      root.onclick = (e) => { if (e.target.closest('#hz-back')) app.go('cup', {}); };
      return;
    }
    current = cupView;
    try {
      cupView.render(root, currentParams, app);
    } catch (err) {
      console.error('[harness] render failed', err);
      root.textContent = String(err && err.stack ? err.stack : err);
    }
  },
  viewId: null,
  openModal(name, ...args) { log('openModal', name, ...args); return Promise.resolve(null); },
  dialog(opts) { log('dialog', opts && opts.title); return Promise.resolve(null); },
  confirm(opts) { log('confirm', opts && opts.title); return Promise.resolve(true); },
  toast,
  sfx(name) { log('sfx', name); },
  get reducedMotion() { return q.get('rm') === '1' || rmq.matches; },
  fly() { return Promise.resolve(); },
  copy(text) { log('copy', text); },
  now: () => new Date(),
};

/* ---------- mount ---------- */

refreshHeader();
const mode = q.get('mode') || 'setup';
const at = q.get('at') ? Number(q.get('at')) : save.history[0] ? save.history[0].at : null;
const params = mode === 'rest' || mode === 'all' ? { mode }
  : mode === 'dream' ? { mode: 'dream', at, ...(q.get('replaced') ? { replaced: q.get('replaced') } : {}) }
    : {};
app.go('cup', params);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
window.cupHarness = {
  app,
  get save() { return save; },
  go: (p) => app.go('cup', p || {}),
  click(sel) {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`no element ${sel}`);
    el.click();
    return true;
  },
  /** Check a radio / pick a select value and fire change like a user would. */
  pick(sel, value) {
    const el = document.querySelector(sel);
    if (!el) throw new Error(`no element ${sel}`);
    if (el.tagName === 'SELECT') el.value = value; else el.checked = true;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  },
  skip() { return window.cupHarness.click('#cup-skip'); },
  scroll(sel) {
    const v = document.querySelector('#view > .view');
    const el = sel ? document.querySelector(sel) : null;
    if (v && el) v.scrollTop += el.getBoundingClientRect().top - v.getBoundingClientRect().top - 8;
    return true;
  },
  sleep,
  /**
   * Overflow report: page / view scroll widths and the elements that stick out of the viewport
   * where it shows (decorative art clipped by an overflow:hidden parent and .sr-only are fine).
   */
  overflow() {
    const out = [];
    const W = document.documentElement.clientWidth;
    const v = document.querySelector('#view > .view');
    const clipped = (el) => {
      for (let p = el.parentElement; p && p !== v; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === 'hidden' || ox === 'clip') return true;
      }
      return false;
    };
    for (const el of document.querySelectorAll('#view *')) {
      if (el.closest('.sr-only') || (el instanceof SVGElement && el.tagName.toLowerCase() !== 'svg')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || (r.right <= W + 0.5 && r.left >= -0.5) || clipped(el)) continue;
      const cls = (el.getAttribute('class') || '').trim().split(/\s+/).filter(Boolean).join('.');
      out.push(`${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return { scrollWidth: document.documentElement.scrollWidth, viewScrollWidth: v ? v.scrollWidth : 0, innerWidth: window.innerWidth, out: out.slice(0, 30) };
  },
};
