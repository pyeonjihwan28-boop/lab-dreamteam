// meta.js - what the screens around the draft share: small helpers, reward words, the head of a screen, mounting and
// events, and the table of their dialogs. The screens themselves (2026-12-23, until then all in this file):
//   album.js 도감 and the card detail · bestxi.js 베스트 VII · shop.js 상점, card packs, 쿠폰, 확률표 ·
//   goals.js 미션, 업적, 출석 보상 · records.js 기록실
// They import this file, never the other way round (the one-file builder takes no circles), and each is loaded on its own
// by app.js: one that fails takes no other screen with it.
//
// Views render into the shell's #view root and bind events by assigning root.onclick / oninput / onchange (delegation with
// data-* attributes). Every handler is guarded so a stale one never acts on another view. The save is changed only through
// logic.js and then app.commit(); the single exception is clearing save.newIds (NEW badges), which SPEC 3.12 / 4.8 gives to
// these screens and for which logic.js has no function.

import { TIERS, LABS } from './data.js';
import * as logic from './logic.js';
import * as art from './art.js';
import * as ui from './components.js';

export const FUN_LINE = '포지션과 능력치는 대회 기록(골·MOM·결과)으로 재미 삼아 정한 값';
export const ALBUM_HOW = '드래프트, 카드 팩, 오늘의 스카우트로 얻은 카드는 모두 도감에 · 강한 카드는 베스트 VII에 자동 편성';

export const esc = (s) => ui.esc(s);
export const fmt = (n) => ui.fmt(n);
export const coin = (n) => ui.coinHTML(n);

export function ico(name, size = 20) {
  try {
    // components.iconHTML = art.icon plus 'pick' (카드 선택권) and 'crown' (칭호)
    return typeof ui.iconHTML === 'function' ? ui.iconHTML(name, { size }) : art.icon(name, { size });
  } catch (err) {
    console.error(err);
    return '';
  }
}

export const LAB_ORDER = Object.fromEntries(LABS.map((l, i) => [l.code, i]));
export const edRank = (ed) => (ed === 'B' ? 0 : Number(ed) || 99);

export const idxOf = (card) => {
  const n = Number(String(card.id).split('-').pop());
  return Number.isFinite(n) ? n : 0;
};

export const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0);
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const two = (n) => String(n).padStart(2, '0');
export const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

export function fmtAt(at) {
  const t = typeof at === 'number' ? at : Date.parse(at);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** "6시간 12분" until the next local midnight (daily missions / featured roll over then). */
export function untilMidnight(now) {
  const t = new Date(now);
  const next = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
  const mins = Math.max(1, Math.ceil((next - t) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}시간 ${m}분` : `${m}분`;
}

export function isFast(app) {
  return !!(app.reducedMotion || app.fast === true);
}

export function sfx(app, name) {
  try {
    app.sfx(name);
  } catch (err) {
    /* sound is optional */
  }
}

// One payment per press (강화's 450 ms, SPEC 3.12c, for all that pays here). The second half of a quick double press used
// to pay again: on a reveal's 한 팩 더 it met the same button of the next reveal, whose cards were never seen, and on 확인
// it fell through to what was behind. So a press this soon after a purchase, or after a dialog closed (app.recentlyClosed,
// the shell's clock), does nothing. A script's click (isTrusted false: the play-through tests) is no slip of the hand.
const PRESS_GAP_MS = 450;
let paidAt = -Infinity; // performance.now() of the last purchase
/** A purchase went through: the next press waits (pressHeld). */
export function markPaid() { paidAt = performance.now(); }

export const pressHeld = (app, e) => e.isTrusted && (performance.now() - paidAt < PRESS_GAP_MS
  || (typeof app.recentlyClosed === 'function' && !!app.recentlyClosed()));

/** Run fn once the node is in the document (dialog bodies are attached by the shell). */
export function whenAttached(node, fn) {
  let tries = 0;
  const tick = () => {
    if (node.isConnected) fn();
    else if (tries++ < 90) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Remove one card (or all) from the NEW list; true when the save changed. */
export function clearNew(app, cardId) {
  const s = app.save;
  if (!s || !Array.isArray(s.newIds) || !s.newIds.length) return false;
  if (cardId == null) {
    s.newIds = [];
    return true;
  }
  if (!s.newIds.includes(cardId)) return false;
  s.newIds = s.newIds.filter((id) => id !== cardId);
  return true;
}

export function tierById(id) {
  return TIERS.find((t) => t.id === id) || TIERS[0];
}

/** Copies of a card in the 도감 (0 = not in it); never throws. */
export function copiesOf(app, cardId) {
  try {
    return Math.max(0, Math.floor(num(logic.copiesOf(app.save, cardId))));
  } catch (err) {
    console.error(err);
    return logic.has(app.save, cardId) ? 1 : 0;
  }
}

/**
 * A 도감 card's 선수 강화 for the card builders (components cardHTML / pitchHTML `enh`): { level, ovr,
 * base } with ovr = its 베스트 VII OVR, or null without stars - unless `always` (the card detail shows
 * the empty star slots too). Never throws.
 */
export function enhOf(app, cardId, always = false) {
  try {
    const c = app.db.byId[cardId];
    if (!c) return null;
    const level = Math.max(0, Math.floor(num(logic.enhLevel(app.save, cardId))));
    if (!level && !always) return null;
    return { level, ovr: level ? num(logic.enhancedOvr(app.save, cardId), c.ovr) : c.ovr, base: c.ovr, always };
  } catch (err) {
    console.error(err);
    return null;
  }
}

/** Every copy in the 도감 together; never throws. */
export function totalCopies(app) {
  try {
    return Math.max(0, Math.floor(num(logic.totalCopies(app.save))));
  } catch (err) {
    console.error(err);
    return num(logic.ownedCount(app.save));
  }
}

/** The "×3" sticker of a card with 2+ copies in the 도감 (card detail, pack reveal; not the grid). */
export function copiesTag(n) {
  return n >= 2 ? `<span class="mt-copies" aria-hidden="true"><i>×</i>${fmt(n)}</span>` : '';
}

/** Adds ", 도감에 N장" to the aria-label of a cardHTML() string. */
export function labelCopies(cardHtml, n) {
  return cardHtml.replace(/aria-label="([^"]*)"/, (m, label) => `aria-label="${label}, 도감에 ${n}장"`);
}

/**
 * Puts the copies sticker inside a cardHTML() string (it moves with the card) and adds the count
 * to the card's aria-label. Cards with fewer than 2 copies are returned as they are.
 */
export function withCopies(cardHtml, n) {
  if (!(n >= 2)) return cardHtml;
  const html = labelCopies(cardHtml, n);
  const tag = copiesTag(n);
  if (html.endsWith('</button>')) return `${html.slice(0, -9)}${tag}</button>`;
  if (html.endsWith('</div>')) return `${html.slice(0, -6)}${tag}</div>`;
  return html + tag;
}

export const whole = (v) => Math.max(0, Math.floor(num(v)));
export const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * What a row gives: { coins, mom, pick, title }, from the row's own reward fields (logic's achievementList /
 * bestXIGoals rows: reward, rewardItems, rewardTitle). isAch false: a mission row (its ids overlap the
 * achievements': r82) gives its coins only.
 */
export function rewardOf(row, isAch = true) {
  const r = isObj(row) ? row : {};
  const items = isObj(r.rewardItems) ? r.rewardItems : {};
  // the row's own reward title, or the 칭호 its achievement leaves (logic.TITLE_DEFS, 2026-12-21)
  let title = typeof r.rewardTitle === 'string' ? r.rewardTitle : '';
  if (!title && isAch && r.id && typeof logic.achTitle === 'function') { try { title = logic.achTitle(r.id) || ''; } catch (err) { title = ''; } }
  return {
    coins: whole(r.reward),
    mom: isAch ? whole(items.mom) : 0,
    pick: isAch ? whole(items.pick) : 0,
    title: isAch ? String(title).trim() : '',
  };
}

/** "+300 코인 · MOM 티켓 2장 · 카드 선택권 3장 · 칭호 정점의 감독" from { coins, mom, pick, title(s) }. */
export function rewardWords(r, plusCoins = true) {
  const parts = [];
  if (r.coins) parts.push(`${plusCoins ? '+' : ''}${fmt(r.coins)} 코인`);
  if (r.mom) parts.push(`MOM 티켓 ${fmt(r.mom)}장`);
  if (r.pick) parts.push(`카드 선택권 ${fmt(r.pick)}장`);
  for (const t of Array.isArray(r.titles) ? r.titles : r.title ? [r.title] : []) parts.push(`칭호 ${t}`);
  return parts.join(' · ');
}

/** A row's reward in words: logic's rewardText, or the same words built from its reward fields. */
export function rewardText(row, isAch = true) {
  if (isAch && isObj(row) && typeof row.rewardText === 'string' && row.rewardText.trim()) return row.rewardText.trim();
  return rewardWords(rewardOf(row, isAch)) || '보상 없음';
}

/** Several rows together (claim-all buttons and toasts): { coins, mom, pick, titles, n }. */
export function rewardSum(rows, isAch = true) {
  const sum = { coins: 0, mom: 0, pick: 0, titles: [], n: 0 };
  for (const row of rows || []) {
    const r = rewardOf(row, isAch);
    sum.coins += r.coins;
    sum.mom += r.mom;
    sum.pick += r.pick;
    if (r.title && !sum.titles.includes(r.title)) sum.titles.push(r.title);
    sum.n += 1;
  }
  return sum;
}

/**
 * The reward with icons: the coin amount, MOM 티켓 / 카드 선택권 counts, the 칭호. compact: short words
 * (the goal ladder, claim buttons); the full words go in an aria-label next to it.
 */
export function rewardHTML(r, compact = false) {
  const out = [];
  if (r.coins) out.push(`<span class="mt-rw is-coin">${coin(r.coins)}</span>`);
  if (r.mom) out.push(`<span class="mt-rw is-mom">${ico('mom', 16)}<span>${compact ? 'MOM' : 'MOM 티켓'} <b>${fmt(r.mom)}</b>장</span></span>`);
  if (r.pick) out.push(`<span class="mt-rw is-pick">${ico('pick', 16)}<span>${compact ? '선택권' : '카드 선택권'} <b>${fmt(r.pick)}</b>장</span></span>`);
  const titles = Array.isArray(r.titles) ? r.titles : r.title ? [r.title] : [];
  for (const t of titles) out.push(`<span class="mt-rw is-title">${ico('crown', 16)}<span>${compact ? '칭호' : `칭호 ${esc(t)}`}</span></span>`);
  return out.join('');
}

/** The earned 칭호 (logic.titleOf: the best one, '' for none); never throws. */
export function titleOf(app) {
  try {
    if (typeof logic.titleOf === 'function') return String(logic.titleOf(app.save) || '').trim();
    const ts = app.save && Array.isArray(app.save.titles) ? app.save.titles.filter((t) => typeof t === 'string' && t.trim()) : [];
    return ts.length ? ts[ts.length - 1].trim() : '';
  } catch (err) {
    console.error(err);
    return '';
  }
}

export function titleBadge(title, cls = '') {
  if (!title) return '';
  if (typeof ui.titleBadgeHTML === 'function') return ui.titleBadgeHTML(title, { cls });
  return `<span class="title-badge ${esc(cls)}"><span class="title-badge-k">칭호</span><span class="title-badge-t">${esc(title)}</span></span>`;
}

/** Toasts for one claim or a claim-all: the reward, then "칭호 획득!" with the fanfare for a new 칭호. */
export function rewardToasts(app, lead, sum) {
  const words = rewardWords(Object.assign({}, sum, { titles: [] }));
  app.toast(words ? `${lead} ${words}` : lead, { kind: 'good', icon: sum.coins ? 'coin' : sum.pick ? 'pick' : sum.mom ? 'mom' : 'trophy' });
  for (const t of sum.titles || []) {
    sfx(app, 'fanfare');
    app.toast(`칭호 획득! ${t}`, { kind: 'good', icon: ico('crown', 20) });
  }
}

/**
 * The line under a 도감 grid card (the user's request of 2026-12-18, "보유 장수도 도감에서 바로 표시되게
 * 각 카드별"): "보유 N장" for a card in the 도감 (2+ stand out), "미보유" for the rest. The card's own
 * aria-label says the same ("도감에 N장" / "미보유 카드"), so the line is hidden from screen readers.
 */
export function ownLineHTML(n, level = 0) {
  // the second line is the card's 강화 단계 (the user's request of 2026-12-20: "도감에서 카드별 강화 등급도 뜨게"),
  // ★0 to ★5 on every owned card; a card not owned keeps an empty line of the same height, so rows stay aligned
  if (!(n >= 1)) return '<p class="mt-alb-enh is-none" aria-hidden="true">&nbsp;</p><p class="mt-alb-own is-none" aria-hidden="true">미보유</p>';
  const lv = Math.max(0, Math.floor(num(level)));
  // the 강화한 card and the plain copies are told apart (the user's request of 2026-12-20: "도감에서도 다르게 분류하게
  // 해"): of n copies one carries the stars, the others are 일반 사본 - the split the 거래소 already sells by
  const plain = lv > 0 ? n - 1 : n;
  return `<p class="mt-alb-enh${lv > 0 ? ' is-on' : ''}">강화 <b>★${fmt(lv)}</b><span class="sr-only">단계</span>${lv > 0 ? ' <span class="mt-alb-n">1장</span>' : ''}</p>`
    + `<p class="mt-alb-own${plain >= 2 ? ' is-multi' : ''}${plain ? '' : ' is-zero'}">일반 <b>${fmt(plain)}</b>장</p>`;
}

export function headHTML(title, eng) {
  return `<header class="view-head mt-head">
    <button type="button" data-act="home" aria-label="로비로">${ico('back', 22)}</button>
    <h1>${esc(title)}</h1>
    <span class="en">${esc(eng)}</span>
  </header>`;
}

export function secHead(title, eng, id = '') {
  return `<div class="sec-head mt-sec-head"><h2${id ? ` id="${id}"` : ''}>${esc(title)}</h2><span class="en">${esc(eng)}</span></div>`;
}

/**
 * Fill the view root (the shell hands each render a fresh <div class="view">, which is the
 * scroll container) and return the element holding this view. Re-rendering the same view keeps
 * its scroll offset. A host that is not a .view gets one inside it.
 */
export function mount(root, cls, html) {
  let el = root;
  if (!root.classList.contains('view')) {
    el = root.querySelector(':scope > .view.mt-view');
    if (!el) {
      root.textContent = '';
      el = document.createElement('div');
      el.className = 'view';
      root.appendChild(el);
    }
  }
  const top = el.dataset.mt === cls ? el.scrollTop : 0;
  el.classList.remove('mt-album', 'mt-shop', 'mt-records', 'mt-missions', 'mt-bestxi');
  el.classList.add('mt-view', cls);
  el.dataset.mt = cls;
  el.innerHTML = `<div class="wrap mt-wrap">${html}</div>`;
  if (top) el.scrollTop = top;
  return el;
}

/**
 * Re-render a view in place if it is still the one on screen; when focus was inside it (a
 * claim / buy button that the re-render replaces), keep it in the view instead of <body>.
 */
export function rerender(root, el, render) {
  if (!el.isConnected) return;
  const hadFocus = el.contains(document.activeElement);
  render();
  const ae = document.activeElement;
  if (hadFocus && (!ae || ae === document.body || !ae.isConnected)) {
    const host = root.classList.contains('view') ? root : root.querySelector('.mt-view');
    if (host) {
      if (!host.hasAttribute('tabindex')) host.tabIndex = -1;
      try { host.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
  }
}

/** Delegated handlers on the root; inert once this view's element is gone or shows another view. */
export function bind(root, el, h) {
  const cls = el.dataset.mt;
  const guard = (fn) => (fn ? (e) => {
    if (el.isConnected && root.contains(el) && el.dataset.mt === cls) fn(e);
  } : null);
  root.onclick = guard((e) => {
    if (e.target.closest('[data-act="home"]')) {
      sfx(h.app, 'click');
      h.app.go('lobby');
      return;
    }
    if (h.click) h.click(e);
  });
  root.oninput = guard(h.input);
  root.onchange = guard(h.change);
}

export function brush(cls = '') {
  let svg = '';
  try {
    svg = art.brushSVG({ w: 600, h: 220, color: '#121212' });
  } catch (err) {
    console.error(err);
  }
  return `<div class="mt-brush ${cls}" aria-hidden="true">${svg}</div>`;
}

export const pickReady = () => typeof logic.usePick === 'function';

export function pickCount(app) {
  return whole(app.save && app.save.inv && app.save.inv.pick);
}

export function emptyRecordsHTML(app) {
  const db = app.db;
  const cur = app.save.current;
  const picked = cur && Array.isArray(cur.slots) ? cur.slots.filter(Boolean).length : 0;
  const cta = cur ? `이어하기 (${picked}/7)` : app.save.lastResult ? '결과 보기' : '드림팀 드래프트';
  return `<section class="mt-band on-green mt-best mt-best-empty" aria-label="최고 기록">
    ${brush()}
    <div class="mt-best-txt">
      <p class="mt-kicker">/// NO RECORD YET</p>
      <h2 class="mt-empty-title">아직 기록이 없어요</h2>
      <p class="mt-empty-lead">첫 드래프트를 마치면 최고 팀과 평점, 케미 기록</p>
      <button type="button" class="btn btn-dark btn-lg" data-act="draft">${ico('play', 20)}<span>${esc(cta)}</span></button>
    </div>
    <div class="mt-best-pitch is-ghost">${ui.pitchHTML('321', Array(7).fill(null), { db, compact: true })}</div>
  </section>`;
}

/** The dialogs of these screens by name, for app.openModal(name). Each file adds its own: Object.assign(modals, { … }). */
export const modals = {};
