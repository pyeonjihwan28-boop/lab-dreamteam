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

import { POS_NAME, FORMATIONS, FORMATION_IDS, TIERS, LAB, LABS } from './data.js';
import * as logic from './logic.js';
import * as art from './art.js';
import * as ui from './components.js';
import { saveBestXIImage, warmDownloads } from './share-image.js';
import * as league from './league.js';
import { trophyText, trophyChange } from './league-data.js';

export const FUN_LINE = '포지션과 능력치는 대회 기록(골·MOM·결과)으로 재미 삼아 정한 값';
const ALBUM_HOW = '드래프트, 카드 팩, 오늘의 스카우트로 얻은 카드는 모두 도감에 · 강한 카드는 베스트 VII에 자동 편성';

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
const two = (n) => String(n).padStart(2, '0');
export const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

function fmtAt(at) {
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
  if (!title && isAch && typeof logic.achTitle === 'function') { try { title = logic.achTitle(r.id) || ''; } catch (err) { title = ''; } }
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

function safeStats(formation, ids) {
  try {
    return logic.teamStats(formation, ids) || { links: [], chemBonus: 0 };
  } catch (err) {
    console.error(err);
    return { links: [], chemBonus: 0 };
  }
}

/**
 * The lineup as a list (FW, MF, DF, GK). withStars: the 베스트 VII's numbers (선수 강화: each card's
 * enhanced OVR and "★n"); drafted teams keep their base OVRs.
 */
/**
 * The 강화 of each slot of a 베스트 VII lineup (DEC-0018): a card's stars stand on ONE slot (logic.slotStars),
 * every other slot with that card is a plain copy: [enhOf | null].
 */
function slotEnh(app, ids) {
  let stars = null;
  try { stars = logic.slotStars(app.save, ids); } catch (err) { stars = null; }
  return ids.map((id, i) => (id && (!stars || stars[i]) ? enhOf(app, id) : null));
}

function lineupHTML(app, formation, ids, withStars = false) {
  const f = FORMATIONS[formation];
  if (!f) return '';
  const order = ['FW', 'MF', 'DF', 'GK'];
  const enh = withStars ? slotEnh(app, ids) : [];
  return `<ul class="mt-xi">${order.map((pos) => {
    const names = f.slots.map((s, i) => (s.pos === pos && app.db.byId[ids[i]] ? { c: app.db.byId[ids[i]], i } : null)).filter(Boolean);
    if (!names.length) return '';
    return `<li><b class="mt-pos">${pos}</b><span>${names.map(({ c, i }) => {
      const e = withStars ? enh[i] : null;
      return e
        ? `${esc(c.name)} <em>${e.ovr}</em><small class="mt-xi-st" aria-label="강화 ${e.level}단계">★${e.level}</small>`
        : `${esc(c.name)} <em>${c.ovr}</em>`;
    }).join(' · ')}</span></li>`;
  }).join('')}</ul>`;
}

// 경기장 리그 (SPEC 3.19, DEC-0016; it replaced the 9경기 시뮬레이션 on 2026-12-19): a finished team that is
// still in the history plays one 출전; league.finishedTeams says which ones have.
/** 'open' (may still play), 'used' (has played) or '' (no longer on record). */
function entryState(app, team) {
  const at = num(team && team.at, NaN);
  let t = null;
  try { t = league.finishedTeams(app.save).find((x) => x.at === at) || null; } catch (err) { t = null; }
  return t ? (t.used ? 'used' : 'open') : '';
}

function bestHTML(app, best) {
  const f = FORMATIONS[best.formation] || FORMATIONS['321'];
  const ids = Array.isArray(best.ids) ? best.ids : [];
  const ts = safeStats(f.id, ids);
  const entry = entryState(app, best);
  const entryHTML = entry === 'open'
    ? `<button type="button" class="btn btn-dark mt-cup-go" data-stadium="${esc(num(best.at))}">${ico('stadium', 20)}<span>이 팀으로 경기장 출전</span></button>`
    : entry === 'used' ? '<span class="mt-cup-res">이 팀은 경기장 출전을 마쳤어요</span>' : '';
  return `<section class="mt-band on-green mt-best" aria-label="최고 기록">
    ${brush()}
    <div class="mt-best-txt">
      <p class="mt-kicker">/// BEST TEAM</p>
      <p class="mt-fig"><b class="mt-big">${num(best.rating)}</b><span class="mt-fig-l">팀 평점<br><small>최고 기록</small></span></p>
      <p class="mt-slant"><span>평균 ${Math.round(num(best.avg))}</span><i>/</i><span>케미 ${num(best.chem)} (+${num(ts.chemBonus)})</span><i>/</i><span>${esc(f.name)}</span></p>
      ${lineupHTML(app, f.id, ids)}
      ${best.at ? `<p class="mt-best-at">${esc(fmtAt(best.at))} 기록</p>` : ''}
      <div class="mt-best-cup">${entryHTML}</div>
    </div>
    <div class="mt-best-pitch">${ui.pitchHTML(f.id, ids.slice(0, 7), { db: app.db, links: ts.links })}</div>
  </section>`;
}

/**
 * 베스트 VII band: since 2026-12-20 the lineup is automatic (logic.syncBestXI: the strongest cards of the
 * 도감, each in one slot); tap a player to open its card detail with the 강화 panel. The 베스트 VII plays in the
 * 경기장 리그 too, for half the rewards. Every number is the 베스트 VII's (logic.bestXIView: enhanced OVRs, no 99 cap); the
 * players show their stars.
 */
function bestXIHTML(app, view, best) {
  const f = FORMATIONS[view.formation] || FORMATIONS['321'];
  const ids = view.slots.slice(0, 7);
  const ts = view.stats || safeStats(f.id, ids);
  const owned = num(logic.ownedCount(app.save));
  const enh = slotEnh(app, ids);
  // the best drafted team's rating (its 출전 button is on its row in 최근 드래프트)
  const bestLine = best
    ? `<span class="mt-cup-res">최고 드래프트 기록 <b>${num(best.rating)}</b></span>`
    : '';
  // the 칭호 of the last goal (DEC-0014) and the 포메이션 바꾸기 control (logic's rebuild, previewed first)
  const title = titleOf(app);
  const formBtn = canChangeFormation()
    ? `<button type="button" class="btn btn-dark btn-sm mt-bx-form" id="bx-form" data-act="bx-form" aria-haspopup="dialog" aria-label="베스트 VII 포메이션 바꾸기, 지금 ${esc(f.name)}">${ico('formation', 18)}<span>포메이션 바꾸기</span></button>`
    : '';
  try { warmDownloads(); } catch (err) { /* the save button then asks when pressed */ }
  return `<section class="mt-band on-green mt-best mt-bx" aria-label="베스트 VII">
    ${brush()}
    <div class="mt-best-txt">
      <div class="mt-bx-top"><p class="mt-kicker">/// BEST VII</p>${titleBadge(title, 'mt-bx-title')}</div>
      <p class="mt-fig"><b class="mt-big">${num(ts.rating)}</b><span class="mt-fig-l">팀 평점<br><small>베스트 VII</small></span></p>
      <div class="mt-bx-line"><p class="mt-slant"><span>평균 ${Math.round(num(ts.avg))}</span><i>/</i><span>케미 ${num(ts.chem)} (+${num(ts.chemBonus)})</span><i>/</i><span>${esc(f.name)}</span></p>${formBtn}</div>
      ${bxGoalHTML(app)}
      ${lineupHTML(app, f.id, ids, true)}
      ${view.manual
        ? `<p class="mt-bx-note is-manual">직접 고른 라인업 · 선수를 누르면 교체 <button type="button" class="btn btn-dark btn-sm mt-bx-auto" id="bx-auto" data-act="bx-auto">${ico('reroll', 16)}<span>자동 편성</span></button></p>`
        : `<p class="mt-bx-note">도감 카드 <b>${fmt(owned)}장</b> 중 가장 강한 카드로 자동 편성 · 선수를 누르면 교체, 카드 정보, 강화</p>`}
      <div class="mt-best-cup mt-bx-acts">
        <button type="button" class="btn btn-dark mt-cup-go" data-act="stadium">${ico('stadium', 20)}<span>경기장 리그</span></button>
        <button type="button" id="bx-save" class="btn btn-ghost mt-bx-copy" data-act="bx-save">${ico('image', 20)}<span>이미지로 저장</span></button>
      </div>
      <p class="mt-bx-sub"><span class="mt-bx-prac">경기장 출전: 드래프트 팀 또는 베스트 VII (하루 15경기)</span>${bestLine}</p>
    </div>
    <div class="mt-best-pitch">${ui.pitchHTML(f.id, ids, { db: app.db, links: ts.links, interactive: true, enh })}</div>
  </section>`;
}

/**
 * "다음 목표" on the 베스트 VII band (SPEC 3.12b, DEC-0014): the next goal not reached yet with what it
 * gives ("다음 목표: 평점 100 · MOM 티켓 2장") and a meter from the previous one, or "모든 목표 달성";
 * then the whole ladder (평점 85 … 119, each received / ready / next / locked with its reward) and one
 * "달성 보상 받기" for every reached goal not claimed yet (they are also in 미션 > 업적).
 */
function bxGoalHTML(app) {
  let g = null;
  try {
    g = typeof logic.bestXIGoals === 'function' ? logic.bestXIGoals(app.save) : null;
  } catch (err) {
    console.error(err);
  }
  if (!g || !Array.isArray(g.goals) || !g.goals.length) return '';
  const rating = num(g.rating);
  const goals = g.goals.filter(isObj);
  const ready = goals.filter((x) => x.done && !x.claimed);
  const sum = rewardSum(ready);
  const claim = ready.length
    ? `<button type="button" class="btn btn-dark btn-sm mt-bx-claim" data-act="bx-claim" aria-label="베스트 VII 목표 ${ready.length}개 달성 보상 받기: ${esc(rewardWords(sum, false))}">${ico('trophy', 18)}<span>달성 보상 받기</span><span class="mt-bx-claim-r">${rewardHTML(sum, true)}</span></button>`
    : '';
  const reached = goals.filter((x) => x.done || x.claimed).length;
  const nextId = g.next && g.next.id;
  const ladder = `<ol class="mt-bxl" aria-label="베스트 VII 목표 ${goals.length}개 중 ${reached}개 달성">${goals.map((x) => {
    const to = num(x.target);
    const state = x.claimed ? 'is-got' : x.done ? 'is-ready' : x.id === nextId ? 'is-next' : 'is-locked';
    const say = x.claimed ? '받음' : x.done ? '달성, 보상을 받을 수 있어요' : x.id === nextId ? `다음 목표, ${Math.max(0, to - rating)}점 남음` : '아직';
    const mark = x.claimed ? ico('check', 14) : x.done ? '<b>달성</b>' : x.id === nextId ? '<b>다음</b>' : ico('lock', 13);
    return `<li class="mt-bxl-i ${state}">
      <span class="mt-bxl-t"><small aria-hidden="true">평점</small>${to}</span>
      <span class="mt-bxl-m" aria-hidden="true">${mark}</span>
      <span class="mt-bxl-r" aria-hidden="true">${rewardHTML(rewardOf(x), true)}</span>
      <span class="mt-sr">평점 ${to}, ${esc(rewardText(x))}, ${esc(say)}</span>
    </li>`;
  }).join('')}</ol>`;
  if (!g.next) {
    return `<div class="mt-bx-goal is-all">
      <p class="mt-bx-goal-t">${ico('check', 18)}<span>모든 목표 달성</span></p>
      ${ladder}
      ${claim}
    </div>`;
  }
  const i = goals.indexOf(g.next) >= 0 ? goals.indexOf(g.next) : goals.findIndex((x) => x.id === g.next.id);
  const from = i > 0 ? num(goals[i - 1].target) : 70; // 70 = the lowest rating a card can have
  const to = num(g.next.target);
  const p = clamp(Math.round(((rating - from) / Math.max(1, to - from)) * 100), 0, 100);
  const left = Math.max(0, to - rating);
  return `<div class="mt-bx-goal">
    <p class="mt-bx-goal-t"><span class="mt-bx-goal-k">다음 목표:</span> 평점 ${to} · ${esc(rewardText(g.next))}</p>
    <div class="mt-bx-goal-bar">
      <span class="mt-meter mt-meter-ink" role="progressbar" aria-label="다음 목표 평점 ${to}까지" aria-valuemin="${from}" aria-valuemax="${to}" aria-valuenow="${clamp(rating, from, to)}"><i style="width:${p}%"></i></span>
      <span class="mt-bx-goal-left">${left}점 남음</span>
    </div>
    ${ladder}
    ${claim}
  </div>`;
}

/** Claims every reached, unclaimed 베스트 VII goal: coins, MOM 티켓, 카드 선택권 and the 칭호. */
function claimBxGoals(app) {
  let goals = [];
  try { goals = logic.bestXIGoals(app.save).goals || []; } catch (err) { console.error(err); }
  const got = [];
  for (const goal of goals) {
    if (!isObj(goal) || !goal.done || goal.claimed) continue;
    const r = logic.claimAchievement(app.save, goal.id);
    if (r && r.ok) got.push(goal);
  }
  if (got.length) {
    const sum = rewardSum(got);
    sfx(app, sum.coins ? 'coin' : 'buy');
    app.commit();
    rewardToasts(app, '베스트 VII 목표 보상', sum);
  } else {
    sfx(app, 'error');
  }
}

/** Clicks on the 베스트 VII band shared by 기록실 and the 베스트 VII screen; true when handled. */
function bxBandClick(app, e, redraw) {
  const act = e.target.closest('[data-act]');
  if (!act) return false;
  if (act.dataset.act === 'bx-save') {
    // the 베스트 XI as a picture (the user's "이거 대신에 이미지로 저장으로", 2026-12-20); inside the click handler
    sfx(app, 'click');
    try { saveBestXIImage(app); } catch (err) { console.error(err); app.toast('이미지를 만들지 못했어요', { kind: 'bad' }); }
    return true;
  }
  if (act.dataset.act === 'bx-claim') {
    claimBxGoals(app);
    redraw();
    return true;
  }
  if (act.dataset.act === 'bx-form') {
    sfx(app, 'click');
    bxFormationDialog(app, redraw);
    return true;
  }
  if (act.dataset.act === 'bx-auto') {
    // back to the automatic lineup
    let res = null;
    try { res = logic.resetBestXIAuto(app.save); } catch (err) { console.error(err); }
    if (!res || !res.ok) { sfx(app, 'error'); app.toast('자동 편성으로 되돌리지 못했어요', { kind: 'bad' }); return true; }
    sfx(app, 'place');
    app.commit();
    redraw();
    app.toast(`자동 편성으로 되돌렸어요. 팀 평점 ${res.before} → ${res.after}`, { kind: 'good' });
    return true;
  }
  return false;
}

const canChangeFormation = () => typeof logic.autoBestXIPreview === 'function' && typeof logic.setAutoBestXIFormation === 'function';

/** "FW 2 · MF 1 · DF 3" (GK left out: every formation has one). */
function formationLine(fid) {
  const f = FORMATIONS[fid];
  if (!f) return '';
  const n = { FW: 0, MF: 0, DF: 0 };
  for (const s of f.slots) if (s.pos in n) n[s.pos] += 1;
  return ['FW', 'MF', 'DF'].filter((p) => n[p]).map((p) => `${p} ${n[p]}`).join(' · ');
}

/** logic's preview for each formation; the current one is the 베스트 VII as it is. */
function bxFormationPreviews(app, view) {
  const out = {};
  for (const fid of FORMATION_IDS) {
    if (!FORMATIONS[fid]) continue;
    if (fid === view.formation) {
      out[fid] = { ok: true, formation: fid, slots: view.slots.slice(0, 7), stats: view.stats, current: true };
      continue;
    }
    let p = null;
    try { p = logic.autoBestXIPreview(app.save, fid); } catch (err) { console.error(err); }
    if (!isObj(p)) p = { ok: false, reason: '이 포메이션은 지금 미리 볼 수 없어요' };
    else if (p.ok && (!Array.isArray(p.slots) || p.slots.length < 7)) p = { ok: false, reason: p.reason || '이 포메이션은 지금 미리 볼 수 없어요' };
    out[fid] = p;
  }
  return out;
}

const pvRating = (p) => (p && p.ok && p.stats ? num(p.stats.rating) : -Infinity);

function bxfOptionHTML(fid, p, before, on) {
  const f = FORMATIONS[fid];
  const d = pvRating(p) - before;
  let r;
  let say;
  if (p.current) {
    r = `<span class="mt-bxf-r is-cur">지금 · 평점 <b>${before}</b></span>`;
    say = `지금 포메이션, 팀 평점 ${before}`;
  } else if (p.ok) {
    r = `<span class="mt-bxf-r">평점 <b>${pvRating(p)}</b> <em class="${d > 0 ? 'is-up' : d < 0 ? 'is-down' : ''}">${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)}</em></span>`;
    say = `바꾸면 팀 평점 ${pvRating(p)}`;
  } else {
    r = '<span class="mt-bxf-r is-no">카드 부족</span>';
    say = `바꿀 수 없어요: ${p.reason || ''}`;
  }
  return `<button type="button" class="mt-bxf-opt${p.current ? ' is-cur' : ''}${p.ok ? '' : ' is-no'}" id="bxf-${esc(fid)}" data-bxf="${esc(fid)}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${esc(`${f.name} 포메이션, ${formationLine(fid)}, ${say}`)}">
    <span class="mt-bxf-name">${esc(f.name)}</span>
    <span class="mt-bxf-sub">${esc(formationLine(fid))}</span>
    ${r}
  </button>`;
}

/** The chosen formation: its lineup on a pitch (the cards that come in are lit), the rating change, the new cards. */
function bxfPreviewHTML(app, view, fid, p) {
  const f = FORMATIONS[fid];
  const before = num(view.stats && view.stats.rating);
  if (!p.ok) {
    return `<div class="mt-bxf-prev is-no">
      <p class="mt-bxf-h">${esc(f.name)} 포메이션으로는 바꿀 수 없어요</p>
      <p class="mt-bxf-why" id="bxf-why">${ico('info', 18)}<span>${esc(p.reason || '도감 카드가 모자라요')}</span></p>
      <p class="mt-note">그 포지션 카드를 모으면 이 포메이션 사용 가능</p>
    </div>`;
  }
  const slots = p.slots.slice(0, 7);
  const st = p.stats || {};
  const after = num(st.rating, before);
  const d = after - before;
  const was = new Set((view.slots || []).filter(Boolean));
  const fresh = [];
  slots.forEach((id, i) => { if (id && !was.has(id)) fresh.push(i); });
  const kept = slots.filter((id) => id && was.has(id)).length;
  const freshCards = [...new Set(fresh.map((i) => slots[i]))].map((id) => app.db.byId[id]).filter(Boolean);
  const enh = slotEnh(app, slots);
  const freshLine = freshCards.length
    ? `<p class="mt-bxf-in"><span class="mt-bxf-k">새로 들어오는 카드</span>${freshCards.map((c) => {
        const e = enhOf(app, c.id);
        return `<span class="mt-bxf-card"><b class="mt-pos">${esc(c.pos)}</b> ${esc(c.name)} <em>${e ? e.ovr : c.ovr}</em>${e ? `<small>★${e.level}</small>` : ''}</span>`;
      }).join('')}</p>`
    : '<p class="mt-bxf-in"><span class="mt-bxf-k">새로 들어오는 카드</span><span class="mt-dim">없어요 · 지금 선수들이 자리만 옮겨요</span></p>';
  return `<div class="mt-bxf-prev">
    <div class="mt-bxf-pitch">${ui.pitchHTML(fid, slots, { db: app.db, links: st.links, highlight: p.current ? [] : fresh, enh })}</div>
    <div class="mt-bxf-txt">
      <p class="mt-bxf-h">${p.current ? `지금 포메이션 ${esc(f.name)}` : `${esc(f.name)}로 바꾸면`}</p>
      <p class="mt-bxf-rate">${p.current
        ? `팀 평점 <b class="mt-bxf-to">${before}</b>`
        : `팀 평점 <b>${before}</b><i aria-hidden="true">→</i><span class="mt-sr">에서</span><b class="mt-bxf-to">${after}</b><em class="${d > 0 ? 'is-up' : d < 0 ? 'is-down' : ''}">${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)}</em>`}</p>
      <p class="mt-bxf-meta">평균 ${Math.round(num(st.avg))} · 케미 ${num(st.chem)} (+${num(st.chemBonus)}) · ${esc(formationLine(fid))}</p>
      ${p.current ? '<p class="mt-note">다른 포메이션을 골라 비교해 보세요.</p>' : `<p class="mt-bxf-kept">지금 선수 <b>${kept}명</b>은 맞는 자리에 그대로 서요.</p>${freshLine}`}
      ${lineupHTML(app, fid, slots, true)}
    </div>
  </div>`;
}

async function bxFormationDialog(app, redraw) {
  if (!canChangeFormation()) return;
  let view = null;
  try { view = logic.bestXIView(app.save); } catch (err) { console.error(err); }
  if (!view) return;
  const before = num(view.stats && view.stats.rating);
  const pv = bxFormationPreviews(app, view);
  const alts = FORMATION_IDS.filter((fid) => pv[fid] && fid !== view.formation);
  // start on the best formation the 도감 can fill (ties: the picker's order)
  const okAlts = alts.filter((fid) => pv[fid].ok);
  let sel = okAlts.length ? okAlts.reduce((b, fid) => (pvRating(pv[fid]) > pvRating(pv[b]) ? fid : b), okAlts[0]) : (alts[0] || view.formation);
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-bxf';
  node.innerHTML = `<p class="mt-bxf-lead">포메이션을 바꾸면 가장 강한 도감 카드로 자동 편성</p>
    <div class="mt-bxf-opts" role="group" aria-label="포메이션">${FORMATION_IDS.filter((fid) => pv[fid]).map((fid) => bxfOptionHTML(fid, pv[fid], before, fid === sel)).join('')}</div>
    <div class="mt-bxf-body" id="bxf-prev" aria-live="polite"></div>`;
  let goBtn = null;
  const canGo = () => !!pv[sel] && pv[sel].ok && !pv[sel].current;
  const show = () => {
    for (const b of node.querySelectorAll('[data-bxf]')) b.setAttribute('aria-pressed', b.dataset.bxf === sel ? 'true' : 'false');
    const body = node.querySelector('#bxf-prev');
    if (body) body.innerHTML = bxfPreviewHTML(app, view, sel, pv[sel]);
    if (goBtn) {
      goBtn.disabled = !canGo();
      goBtn.textContent = pv[sel] && pv[sel].current ? '지금 포메이션이에요' : `${FORMATIONS[sel].name}로 바꾸기`;
      if (goBtn.disabled && pv[sel] && !pv[sel].ok) goBtn.setAttribute('aria-describedby', 'bxf-why');
      else goBtn.removeAttribute('aria-describedby');
    }
  };
  node.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('[data-bxf]') : null;
    if (!b || !pv[b.dataset.bxf] || b.dataset.bxf === sel) return;
    sel = b.dataset.bxf;
    sfx(app, 'click');
    show();
  });
  show();
  const v = await app.dialog({
    title: '베스트 VII 포메이션',
    en: 'FORMATION',
    body: node,
    wide: true,
    actions: [
      { label: '취소', kind: 'ghost', value: null, id: 'bxf-cancel' },
      { label: '바꾸기', kind: 'primary', value: 'go', id: 'bxf-go' },
    ],
    onOpen: (d) => {
      goBtn = d.querySelector('#bxf-go');
      show();
      const on = node.querySelector('[data-bxf][aria-pressed="true"]');
      if (on) { try { on.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    },
  });
  if (v !== 'go' || !canGo()) return;
  const fid = sel;
  let res = null;
  try { res = logic.setAutoBestXIFormation(app.save, fid); } catch (err) { console.error(err); }
  if (!res || !res.ok) {
    sfx(app, 'error');
    app.toast((res && res.reason) || '포메이션을 바꾸지 못했어요', { kind: 'bad' });
    redraw();
    return;
  }
  const from = Number.isFinite(Number(res.before)) ? Number(res.before) : before;
  const to = Number.isFinite(Number(res.after)) ? Number(res.after) : pvRating(pv[fid]);
  sfx(app, to > from ? 'record' : 'place');
  app.commit();
  redraw();
  app.toast(`베스트 VII 포메이션 ${FORMATIONS[fid].name} · 평점 ${from} → ${to}`, { kind: to >= from ? 'good' : 'info', icon: ico('formation', 20) });
  const again = document.querySelector('.mt-bx #bx-form');
  const ae = document.activeElement;
  if (again && (!ae || ae === document.body || !ae.isConnected)) {
    try { again.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  }
}

/**
 * A player of the 베스트 XI: the 교체 dialog (the user's "자동으로 설정되긴 하는데 원하면 선수 바꿀수 있게도 지원하게",
 * 2026-12-20). The card in the slot with the way to its card detail (강화), then the 도감 cards that may stand
 * there (logic.bestXISwapList: a card stands as often as the 도감 has copies), best team rating first. A pick
 * makes the lineup the player's own (logic.swapBestXI); 자동 편성 on the band puts the automatic one back.
 */
async function bestXISwap(app, slotIdx, redraw) {
  const view = logic.bestXIView(app.save);
  if (!view) return;
  const f = FORMATIONS[view.formation];
  const pos = f.slots[slotIdx] ? f.slots[slotIdx].pos : '';
  const posName = POS_NAME[pos] || pos;
  const cur = app.db.byId[view.slots[slotIdx]];
  const cands = (logic.bestXISwapList(app.save, slotIdx) || []).filter((c) => c && app.db.byId[c.id]);
  const elsewhere = new Set(view.slots.filter((id, i) => id && i !== slotIdx));
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-swap';
  const curEnh = cur ? enhOf(app, cur.id) : null;
  const canEnh = !!cur && logic.has(app.save, cur.id);
  const curHTML = cur
    ? `<div class="mt-swap-cur"><span class="mt-swap-thumb">${ui.cardHTML(cur, { size: 'xs', enh: curEnh })}</span>`
      + `<span class="mt-swap-cur-t">지금 <b>${esc(cur.name)}</b>${curEnh ? ` ${ui.starsHTML(curEnh.level, { cls: 'mt-swap-st' })}` : ''} · OVR ${num(curEnh ? curEnh.ovr : cur.ovr)} · ${esc(posName)} 자리 · 팀 평점 <b>${num(view.stats.rating)}</b></span>`
      + (canEnh ? `<button type="button" class="btn btn-ghost btn-sm mt-swap-enh" data-bx-enh="${esc(cur.id)}" aria-label="${esc(cur.name)} 카드 정보와 강화 열기">${ico('star', 18)}<span>카드 정보 · 강화</span></button>` : '')
      + '</div>'
    : '';
  const how = cands.length
    ? `<p class="mt-swap-how">이 자리에 넣을 수 있는 ${esc(posName)} 카드 <b>${fmt(cands.length)}장</b> · 팀 평점 높은 순. 직접 바꾸면 자동 편성은 멈춤</p>`
    : '';
  const list = cands.length
    ? `<ul class="mt-swap-list">${cands.map((c) => {
        const card = app.db.byId[c.id];
        const lab = LAB[card.lab];
        const d = num(c.delta);
        const n = Math.max(1, Math.floor(num(c.copies, copiesOf(app, c.id))));
        const also = elsewhere.has(c.id);
        const meta = [lab ? lab.short : '', card.label].filter(Boolean).join(' · ');
        const e = enhOf(app, c.id);
        const ovrSay = e ? `OVR ${num(c.ovr, e.ovr)} (강화 ${e.level}단계, 기본 ${card.ovr})` : `OVR ${num(card.ovr)}`;
        return `<li><button type="button" class="mt-swap-item" data-bx-pick="${esc(c.id)}" aria-label="${esc(card.name)} ${esc(ovrSay)}, 도감에 ${n}장${also ? ', 다른 자리에도 있어요' : ''}, 넣으면 팀 평점 ${num(c.rating)}">
          <span class="mt-swap-thumb">${ui.cardHTML(card, { size: 'xs', enh: e })}</span>
          <span class="mt-swap-txt"><span class="mt-swap-name"><b>${esc(card.name)}</b>${e ? ui.starsHTML(e.level, { cls: 'mt-swap-st', label: false }) : ''}${n >= 2 ? `<span class="mt-copies-inline" aria-hidden="true">×${fmt(n)}</span>` : ''}</span><small>${esc(meta)}</small>${also ? '<small class="mt-swap-also">다른 자리에도 있어요</small>' : ''}</span>
          <span class="mt-swap-r">팀 평점 <b>${num(c.rating)}</b> <em class="${d > 0 ? 'is-up' : d < 0 ? 'is-down' : ''}">${d > 0 ? '+' : ''}${d}</em></span>
        </button></li>`;
      }).join('')}</ul>`
    : `<div class="mt-empty mt-empty-sm"><p class="mt-empty-t">이 자리에 넣을 수 있는 다른 카드가 없어요</p>
        <p class="mt-empty-d">${esc(posName)} 카드를 드래프트, 카드 팩, 오늘의 스카우트로 모으면 도감에 쌓이고, 이 자리에 넣을 수 있어요.</p></div>`;
  node.innerHTML = curHTML + how + list;
  const actions = cands.length
    ? [{ label: '닫기', kind: 'ghost', value: null }]
    : [{ label: '상점 가기', kind: 'primary', value: 'shop' }, { label: '닫기', kind: 'ghost', value: null }];
  const v = await app.dialog({
    title: '베스트 VII 교체', en: 'BEST VII', body: node, wide: true, actions,
    onOpen: (d, close) => d.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bx-pick]');
      if (b) { close(`pick:${b.dataset.bxPick}`); return; }
      const x = e.target.closest('[data-bx-enh]');
      if (x) close(`enh:${x.dataset.bxEnh}`);
    }),
  });
  if (v === 'shop') { app.go('shop'); return; }
  if (typeof v === 'string' && v.startsWith('enh:')) {
    // 강화 of the card in this slot: its card detail (the 강화 panel), then the band shows the new numbers
    // and the keyboard focus goes back to that slot
    sfx(app, 'click');
    await modals.card(app, v.slice(4));
    redraw();
    const ae = document.activeElement;
    const slotBtn = document.querySelector(`.mt-bx [data-slot="${slotIdx}"]`);
    if (slotBtn && (!ae || ae === document.body || !ae.isConnected || !ae.closest('.mt-bx'))) {
      try { slotBtn.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
    return;
  }
  if (typeof v !== 'string' || !v.startsWith('pick:')) return;
  const res = logic.swapBestXI(app.save, slotIdx, v.slice(5));
  if (!res || !res.ok) {
    sfx(app, 'error');
    app.toast(res?.reason || '바꿀 수 없어요', { kind: 'bad' });
    return;
  }
  sfx(app, 'place');
  app.commit();
  redraw();
  app.toast(`베스트 VII 팀 평점 ${res.before} → ${res.after}`, { kind: res.after >= res.before ? 'good' : 'info' });
}

function emptyRecordsHTML(app) {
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

/** The 레전드 시즌 that are over (league.seasonLog), newest first: "2027년 1월 골드 1억 8,000만"; '' before the first one. */
function seasonRecHTML(app) {
  let log = [];
  try { log = league.seasonLog(app.save); } catch (err) { console.error(err); }
  if (!log.length) return '';
  return `<p class="mt-slant mt-lg-ssn" id="mt-lg-ssn"><span>레전드 시즌</span>${log.slice(0, 12).map((e) => `<i>/</i><span>${esc(e.name)} ${esc(e.rank)} ${esc(trophyText(e.top))}</span>`).join('')}</p>`;
}

/**
 * 기록실 > 경기장 리그: the league and 트로피, matches won / drawn / lost, promotions, tournaments, coins,
 * and the last matches (league.leagueSummary).
 */
function leagueRecHTML(app) {
  let sum = null;
  try { sum = league.leagueSummary(app.save); } catch (err) { console.error(err); }
  if (!sum) return '';
  const { info, stat, winRate, log } = sum;
  const tiles = [
    { k: '리그', v: esc(info.name) },
    { k: '트로피', v: trophyText(info.trophies), long: true },
    { k: '경기', v: fmt(num(stat.p)), u: '회' },
    { k: '승 · 무 · 패', v: `${fmt(num(stat.w))} · ${fmt(num(stat.d))} · ${fmt(num(stat.l))}` },
    { k: '승률', v: winRate === null ? '–' : `${winRate}`, u: winRate === null ? '' : '%' },
    { k: '승격 · 강등', v: `${fmt(num(stat.up))} · ${fmt(num(stat.down))}` },
    { k: '토너먼트 우승', v: `${fmt(num(stat.cw))}`, u: ` / ${fmt(num(stat.cp))}회` },
    { k: '받은 상금', v: trophyText(num(stat.won)), long: true }, // coins, nine digits too
  ];
  const rows = log.length
    ? `<ol class="mt-lg-log">${log.slice(0, 10).map((e) => `<li class="is-${esc(String(e.result).toLowerCase())}">
        <span class="mt-lg-r">${esc(e.word)}</span>
        <span class="mt-lg-n"><b>${esc(e.name)}${e.round ? ` ${esc(e.round)}` : ''}</b><small>${esc(e.opp)} · ${esc(e.when)}</small></span>
        <b class="mt-lg-sc">${esc(e.score)}</b>
        <span class="mt-lg-d">${e.kind === 'c' ? '' : `코인 ${e.coins > 0 ? '+' : e.coins < 0 ? '−' : ''}${fmt(Math.abs(e.coins))} · `}트로피 ${trophyChange(e.trophies)}</span>
      </li>`).join('')}</ol>`
    : `<div class="mt-empty mt-empty-sm"><p class="mt-empty-t">아직 경기장 경기가 없어요</p>
      <p class="mt-empty-d">드래프트 팀으로 경기장에 출전하면 여기에 기록</p></div>`;
  return `<div class="mt-lg">
    <div class="mt-lg-top"><span aria-hidden="true">${art.leagueBadgeSVG(info.lv, { size: 56 })}</span>
      <ul class="mt-stats mt-lg-stats">${tiles.map((t) => `<li class="mt-stat${t.long ? ' is-long' : ''}"><span class="mt-stat-k">${esc(t.k)}</span><span class="mt-stat-v"><b>${t.v}</b>${t.u ? `<small>${esc(t.u)}</small>` : ''}</span></li>`).join('')}</ul>
    </div>
    ${seasonRecHTML(app)}
    ${rows}
    <button type="button" class="btn btn-ghost" data-act="stadium">${ico('stadium', 20)}<span>경기장 리그로</span></button>
  </div>`;
}

function histHTML(app, hist, best) {
  if (!hist.length) {
    return `<div class="mt-empty mt-empty-sm"><p class="mt-empty-t">최근 드래프트가 없어요</p>
      <p class="mt-empty-d">최근 드래프트 12개까지 기록</p></div>`;
  }
  return `<ol class="mt-hist">${hist.map((h, i) => {
    const isBest = !!best && h.at === best.at && h.rating === best.rating;
    const f = FORMATIONS[h.formation];
    const r = num(h.rating);
    const entry = entryState(app, h);
    // the row opens the team; the button next to it takes it to the 경기장 리그 (one 출전 per draft)
    const entryBtn = entry === 'open'
      ? `<button type="button" class="mt-hist-cup is-p1" data-stadium="${esc(num(h.at))}" aria-label="경기장 출전: ${i + 1}번째 최근 드래프트 팀">${ico('stadium', 20)}<span>출전</span></button>`
      : `<span class="mt-hist-cup is-done" aria-label="${i + 1}번째 최근 드래프트 팀은 출전을 마쳤어요">${ico('check', 20)}<span>출전 완료</span></span>`;
    return `<li class="mt-hist-item"><button type="button" class="mt-hist-row${isBest ? ' is-best' : ''}" data-hist="${i}" aria-label="${i + 1}번째 최근 드래프트, 팀 평점 ${r}${isBest ? ', 최고 기록' : ''}${entry === 'open' ? ', 출전 대기' : ''}">
      <span class="mt-hist-no">${two(i + 1)}</span>
      <b class="mt-hist-r">${r}</b>
      <span class="mt-hist-bar" aria-hidden="true"><i style="width:${clamp(r, 0, 100)}%"></i></span>
      <span class="mt-hist-meta">평균 ${Math.round(num(h.avg))} · 케미 ${num(h.chem)} · ${esc(f ? f.name : '')}${isBest ? ' <b class="mt-best-tag">BEST</b>' : ''}</span>
      <span class="mt-hist-at">${esc(fmtAt(h.at))}</span>
    </button>${entryBtn}</li>`;
  }).join('')}</ol>`;
}

function statsHTML(app) {
  const save = app.save;
  const st = save.stats || {};
  const drafts = num(st.drafts);
  const owned = num(logic.ownedCount(save));
  const total = app.db.total;
  const penT = num(st.penTaken);
  const penG = num(st.penGoals);
  const tiles = [
    { k: '드래프트', v: fmt(drafts), u: '회' },
    { k: '평균 평점', v: drafts ? (num(st.ratingSum) / drafts).toFixed(1) : '–' },
    { k: 'MOM 카드 영입', v: fmt(num(st.moms)), u: '장' },
    { k: '도감 수집률', v: String(pct(owned, total)), u: '%', bar: pct(owned, total), sub: `${owned}/${total}` },
    { k: '누적 코인', v: fmt(num(st.coinsEarned)), ic: 'coin' },
    { k: '페널티 성공률', v: penT ? String(pct(penG, penT)) : '–', u: penT ? '%' : '', bar: penT ? pct(penG, penT) : null, sub: penT ? `${penG}/${penT}` : '아직 없음' },
  ];
  return `<ul class="mt-stats">${tiles.map((t) => `<li class="mt-stat">
      <span class="mt-stat-k">${esc(t.k)}</span>
      <span class="mt-stat-v">${t.ic ? ico(t.ic, 22) : ''}<b>${esc(t.v)}</b>${t.u ? `<small>${esc(t.u)}</small>` : ''}</span>
      ${t.bar != null ? `<span class="mt-meter" aria-hidden="true"><i style="width:${t.bar}%"></i></span>` : ''}
      ${t.sub ? `<span class="mt-stat-sub">${esc(t.sub)}</span>` : ''}
    </li>`).join('')}</ul>`;
}

function albumBestHTML(app) {
  let abt = null;
  try {
    abt = logic.albumBestTeam(app.save, '321');
  } catch (err) {
    console.error(err);
  }
  const slots = abt && Array.isArray(abt.slots) ? abt.slots.slice(0, 7) : Array(7).fill(null);
  while (slots.length < 7) slots.push(null);
  const filled = slots.filter(Boolean).length;
  if (!filled) {
    return `<div class="mt-empty mt-empty-sm"><p class="mt-empty-t">도감이 비어 있어요</p>
      <p class="mt-empty-d">카드를 모으면 가장 강한 3-2-1 팀 자동 편성</p>
      <button type="button" class="btn btn-primary" data-act="shop">${ico('shop', 18)}<span>상점 가기</span></button></div>`;
  }
  const ts = safeStats('321', slots);
  if (abt && Array.isArray(abt.links)) ts.links = abt.links;
  const full = filled === 7;
  const rating = full ? num(abt.rating, ts.rating) : null;
  return `<div class="mt-ab">
    <div class="mt-ab-pitch">${ui.pitchHTML('321', slots, { db: app.db, links: ts.links })}</div>
    <div class="mt-ab-txt">
      <p class="mt-kicker mt-green">/// FORMATION 3-2-1</p>
      <p class="mt-fig"><b class="mt-big mt-green">${full ? rating : `${filled}<small>/7</small>`}</b><span class="mt-fig-l">${full ? '팀 평점' : '명 채움'}</span></p>
      <p class="mt-ab-meta">평균 <b>${Math.round(num(abt?.avg, ts.avg))}</b> · 케미 <b>${num(abt?.chem, ts.chem)}</b></p>
      <p class="mt-dim mt-ab-note">${full ? '포지션별 최고 OVR 카드 · 같은 선수는 한 번만' : '빈 자리는 그 포지션 카드를 모으면 채움'}</p>
    </div>
  </div>`;
}

/** "3분 12초" (or "45초") from milliseconds. */
function minSec(ms) {
  const s = Math.max(0, Math.round(num(ms) / 1000));
  const m = Math.floor(s / 60);
  return m ? `${m}분 ${s % 60}초` : `${s}초`;
}

/**
 * 플레이 데이터 PLAYTEST (SPEC 3.13b): one row per hypothesis of the design docs that the game can
 * measure (H1, H3-H7; H2 and H8 need other sources), from save.metrics plus stats.rerolls /
 * stats.cups, each with a short note on what it tells the designer.
 */
function playtestHTML(app) {
  const save = app.save;
  const m = save.metrics && typeof save.metrics === 'object' ? save.metrics : {};
  const st = save.stats || {};
  const n = (k) => Math.max(0, Math.floor(num(m[k])));
  const picks = n('picks');
  const nonTop = Math.min(n('nonTopPicks'), picks);
  const drafts = n('drafts');
  const timed = n('timedDrafts');
  const sawLeg = Math.min(n('draftsSawLegend'), drafts);
  const allDrafts = Math.max(0, num(st.drafts));
  const rerolls = Math.max(0, num(st.rerolls));
  const packs = TIERS.map((t, i) => ({ name: t.name, id: t.id, n: Math.max(0, Math.floor(num(Array.isArray(m.packsByGrade) ? m.packsByGrade[i] : 0))) }));
  const packTotal = packs.reduce((s, p) => s + p.n, 0);
  const packMax = Math.max(1, ...packs.map((p) => p.n));
  // H7 (2026-12-19): the 경기장 리그's matches took the 9경기's place
  const lgSt = league.leagueSummary(save).stat;
  const lgP = Math.max(0, num(lgSt.p));
  const lgW = Math.max(0, num(lgSt.w));
  const fig = (v, u = '') => `<b>${esc(v)}</b>${u ? `<small>${esc(u)}</small>` : ''}`;
  const rows = [
    {
      h: 'H1', k: '고민한 픽 비율',
      v: picks ? fig(pct(nonTop, picks), '%') : fig('–'),
      bar: picks ? pct(nonTop, picks) : null,
      sub: picks ? `픽 ${fmt(picks)}번 중 ${fmt(nonTop)}번${allDrafts ? ` · 리롤 판당 ${(rerolls / allDrafts).toFixed(1)}회` : ''}` : '아직 고른 카드가 없어요',
      note: '놓을 수 있는 카드 중 OVR이 가장 높은 카드를 두고 다른 카드를 고른 비율이에요. 높을수록 매 픽이 고민거리라는 뜻이에요.',
    },
    {
      h: 'H3', k: '평균 한 판 시간',
      v: timed ? fig(minSec(n('draftMs') / timed)) : fig('–'),
      sub: timed ? `시간을 잰 판 ${fmt(timed)}번` : '아직 시간을 잰 판이 없어요',
      note: '목표는 2~4분이에요. 길면 한 판이 무겁고, 너무 짧으면 고민할 거리가 적다는 신호예요.',
    },
    {
      h: 'H4', k: '레전드를 본 판 비율',
      v: drafts ? fig(pct(sawLeg, drafts), '%') : fig('–'),
      bar: drafts ? pct(sawLeg, drafts) : null,
      sub: drafts ? `${fmt(drafts)}판 중 ${fmt(sawLeg)}판` : '아직 마친 판이 없어요',
      note: '한 판 동안 레전드 카드를 한 번이라도 본 비율이에요. 루키가 흔한 확률에서도 설레는 순간이 있는지 봐요.',
    },
    {
      h: 'H5', k: '베스트 VII 교체 횟수 · 플레이한 날',
      v: `${fig(fmt(n('bestXISwaps')), '번')}<i>·</i>${fig(fmt(n('activeDays')), '일')}`,
      sub: '플레이한 날은 드래프트나 팩을 연 날이에요',
      note: '베스트 VII를 키우는 재미가 다시 들어올 이유가 되는지 봐요.',
    },
    {
      h: 'H6', k: '팩 구매 (등급별)',
      v: fig(fmt(packTotal), '팩'),
      packs: `<ul class="mt-play-packs" aria-label="등급별 팩 구매">${packs.map((p) => `<li class="pk--${esc(p.id)}"><span class="mt-play-pk-bar" aria-hidden="true"><i style="height:${pct(p.n, packMax)}%"></i></span><b>${fmt(p.n)}</b><small>${esc(p.name)}</small></li>`).join('')}</ul>`,
      note: '어느 등급의 팩이 모을 만하다고 느껴지는지, 코인이 어디로 가는지 봐요.',
    },
    {
      h: 'H7', k: '경기장 경기 (출전/승리)',
      v: `${fig(fmt(lgP), '출전')}<i>/</i>${fig(fmt(lgW), '승')}`,
      sub: `출전 ${fmt(lgP)}번 · 승리 ${fmt(lgW)}번`,
      note: '드래프트한 팀을 경기장에 내보내는지, 드래프트에서 끝나는지 봐요.',
    },
  ];
  return `<ol class="mt-play">${rows.map((r) => `<li class="mt-play-row">
      <span class="mt-play-h">${esc(r.h)}</span>
      <h3 class="mt-play-k">${esc(r.k)}</h3>
      <p class="mt-play-v">${r.v}</p>
      ${r.bar != null ? `<span class="mt-meter mt-play-bar" aria-hidden="true"><i style="width:${clamp(r.bar, 0, 100)}%"></i></span>` : ''}
      ${r.packs || ''}
      ${r.sub ? `<p class="mt-play-sub">${esc(r.sub)}</p>` : ''}
      <p class="mt-play-note">${esc(r.note)}</p>
    </li>`).join('')}</ol>`;   // the 플레이 데이터 복사 button and its line left on 2026-12-20 (the user's "이거 제거")
}

/** 플레이 데이터 복사 (inside the click handler: clipboard rule, SPEC 2). */
function copyPlaytest(app) {
  sfx(app, 'click');
  let text = '';
  try {
    text = typeof logic.metricsText === 'function' ? logic.metricsText(app.save, app.now()) : '';
  } catch (err) {
    console.error(err);
  }
  if (text) app.copy(text);
  else app.toast('플레이 데이터를 만들지 못했어요', { kind: 'bad' });
}

function teamDialog(app, h, i) {
  const f = FORMATIONS[h.formation] || FORMATIONS['321'];
  const ids = Array.isArray(h.ids) ? h.ids.slice(0, 7) : [];
  const ts = safeStats(f.id, ids);
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-team';
  node.innerHTML = `<div class="mt-team-pitch">${ui.pitchHTML(f.id, ids, { db: app.db, links: ts.links, compact: true })}</div>
    <div class="mt-team-txt">
      <p class="mt-fig"><b class="mt-big mt-green">${num(h.rating)}</b><span class="mt-fig-l">팀 평점</span></p>
      <p class="mt-ab-meta">평균 <b>${Math.round(num(h.avg))}</b> · 케미 <b>${num(h.chem)}</b> (+${num(ts.chemBonus)}) · ${esc(f.name)}</p>
      ${lineupHTML(app, f.id, ids)}
      ${h.at ? `<p class="mt-dim">${esc(fmtAt(h.at))}</p>` : ''}
    </div>`;
  return app.dialog({ title: `최근 드래프트 ${two(i + 1)}`, en: 'RECENT', body: node, actions: [{ label: '닫기', kind: 'primary', value: 'ok' }] });
}

function recordsRender(root, params, app) {
  const save = app.save;
  const hist = Array.isArray(save.history) ? save.history.filter((h) => h && Array.isArray(h.ids)) : [];
  const best = save.best && Array.isArray(save.best.ids)
    ? save.best
    : hist.reduce((b, h) => (!b || num(h.rating) > num(b.rating) ? h : b), null);
  let bx = null;
  try { bx = logic.bestXIView(save); } catch (err) { console.error(err); }
  const el = mount(root, 'mt-records', `
    ${headHTML('기록실', 'RECORDS')}
    ${bx ? bestXIHTML(app, bx, best) : best ? bestHTML(app, best) : emptyRecordsHTML(app)}
    <section class="mt-sec mt-lg-sec" aria-labelledby="mt-lg-h">
      ${secHead('경기장 리그', 'STADIUM LEAGUE', 'mt-lg-h')}
      ${leagueRecHTML(app)}
    </section>
    <div class="mt-rec-cols">
      <section class="mt-sec" aria-labelledby="mt-hist-h">
        ${secHead('최근 드래프트', 'RECENT', 'mt-hist-h')}
        ${histHTML(app, hist, best)}
      </section>
      <div class="mt-rec-side">
        <section class="mt-sec" aria-labelledby="mt-stats-h">
          ${secHead('통계', 'STATS', 'mt-stats-h')}
          ${statsHTML(app)}
        </section>
        <section class="mt-sec" aria-labelledby="mt-ab-h">
          ${secHead('도감 베스트 7', 'ALBUM BEST 7', 'mt-ab-h')}
          ${albumBestHTML(app)}
        </section>
      </div>
    </div>
    <section class="mt-sec mt-play-sec" aria-labelledby="mt-playtest-h">
      ${secHead('플레이 데이터', 'PLAYTEST', 'mt-playtest-h')}
      ${playtestHTML(app)}
    </section>`);

  const redraw = () => rerender(root, el, () => recordsRender(root, params, app));
  bind(root, el, {
    app,
    click(e) {
      // 베스트 VII: a player on its pitch opens the swap dialog
      const bxSlot = e.target.closest('.mt-bx [data-slot]');
      if (bxSlot) {
        sfx(app, 'click');
        bestXISwap(app, Number(bxSlot.dataset.slot), redraw);
        return;
      }
      if (bxBandClick(app, e, redraw)) return;
      const act = e.target.closest('[data-act]');
      if (act && act.dataset.act === 'play-copy') {
        copyPlaytest(app);
        return;
      }
      if (act && act.dataset.act === 'draft') {
        sfx(app, 'click');
        // like the lobby CTA: continue a draft in progress (or its result) instead of starting over
        if (app.save.current || app.save.lastResult) app.go('draft');
        else app.openModal('formation');
        return;
      }
      if (act && act.dataset.act === 'shop') {
        sfx(app, 'click');
        app.go('shop');
        return;
      }
      // 경기장 출전 with the best team or a recent draft (SPEC 4.8), or just the league screen
      const stBtn = e.target.closest('[data-stadium]');
      if (stBtn) {
        sfx(app, 'click');
        app.go('stadium', { at: Number(stBtn.dataset.stadium) });
        return;
      }
      if (act && act.dataset.act === 'stadium') {
        sfx(app, 'click');
        app.go('stadium');
        return;
      }
      const row = e.target.closest('[data-hist]');
      if (row) {
        const i = Number(row.dataset.hist);
        const h = hist[i];
        if (h) {
          sfx(app, 'click');
          teamDialog(app, h, i);
        }
      }
    },
  });
}

function bxCollectionHTML(app, view) {
  const save = app.save;
  const db = app.db;
  const owned = num(logic.ownedCount(save));
  const all = Math.max(owned, totalCopies(app));
  const ids = (() => {
    try { return logic.ownedIds(save) || []; } catch (err) { console.error(err); return []; }
  })();
  const byPos = { FW: 0, MF: 0, DF: 0, GK: 0 };
  for (const id of ids) {
    const c = db.byId[id];
    if (c && c.pos in byPos) byPos[c.pos] += 1;
  }
  const tip = view
    ? `<p class="mt-bxc-tip">${ico('check', 18)}<span>도감에서 가장 강한 카드로 자동 편성 중</span></p>`
    : '';
  return `<div class="mt-bxc">
    <p class="mt-bxc-fig"><span>수집 <b>${fmt(owned)}</b>/${db.total}</span><i aria-hidden="true">/</i><span>카드 총 <b>${fmt(all)}</b>장</span></p>
    <ul class="mt-bxc-pos" aria-label="포지션별 도감 카드">${['FW', 'MF', 'DF', 'GK'].map((p) => `<li><b class="mt-pos">${p}</b><span>${esc(POS_NAME[p] || '')}</span><em>${fmt(byPos[p])}<small>장</small></em></li>`).join('')}</ul>
    ${tip}
    <p class="mt-sub">${esc(ALBUM_HOW)}</p>
    <p class="mt-bxc-enh">${ico('star', 18)}<span>같은 카드 사본으로 <b>강화</b> · 선수를 누른 뒤 <b>강화</b>, 또는 도감에서 카드 선택</span></p>
    <div class="mt-bxc-acts">
      <button type="button" class="btn btn-primary" data-act="album">${ico('album', 20)}<span>도감 보기</span></button>
      <button type="button" class="btn btn-ghost" data-act="shop">${ico('shop', 20)}<span>상점 가기</span></button>
    </div>
  </div>`;
}

function bestxiRender(root, params, app) {
  const save = app.save;
  let bx = null;
  try { bx = typeof logic.bestXIView === 'function' ? logic.bestXIView(save) : null; } catch (err) { console.error(err); }
  const best = save.best && Array.isArray(save.best.ids) ? save.best : null;
  const top = bx ? bestXIHTML(app, bx, best) : emptyRecordsHTML(app).replace('/// NO RECORD YET', '/// BEST VII').replace('첫 드래프트를 마치면 최고 팀과 평점, 케미 기록', '첫 드래프트 팀이 베스트 VII · 더 높은 평점 팀을 뽑으면 교체');
  const el = mount(root, 'mt-bestxi', `
    ${headHTML('베스트 VII', 'BEST VII')}
    ${top}
    <section class="mt-sec" aria-labelledby="mt-bxc-h">
      ${secHead('도감 카드', 'COLLECTION', 'mt-bxc-h')}
      ${bxCollectionHTML(app, bx)}
    </section>`);
  const redraw = () => rerender(root, el, () => bestxiRender(root, params, app));
  bind(root, el, {
    app,
    click(e) {
      const bxSlot = e.target.closest('.mt-bx [data-slot]');
      if (bxSlot) {
        sfx(app, 'click');
        bestXISwap(app, Number(bxSlot.dataset.slot), redraw);
        return;
      }
      if (bxBandClick(app, e, redraw)) return;
      const act = e.target.closest('[data-act]');
      if (act && act.dataset.act === 'draft') {
        sfx(app, 'click');
        if (app.save.current || app.save.lastResult) app.go('draft');
        else app.openModal('formation');
        return;
      }
      if (act && act.dataset.act === 'shop') {
        sfx(app, 'click');
        app.go('shop');
        return;
      }
      if (act && act.dataset.act === 'album') {
        sfx(app, 'click');
        app.go('album');
        return;
      }
      if (act && act.dataset.act === 'stadium') {
        sfx(app, 'click');
        app.go('stadium');
      }
    },
  });
}

export const recordsView = { id: 'records', render: recordsRender };

export const bestxiView = { id: 'bestxi', render: bestxiRender };

/** The dialogs of these screens by name, for app.openModal(name). Each file adds its own: Object.assign(modals, { … }). */
export const modals = {};
