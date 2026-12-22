// meta.js - the meta screens: 도감 (album), 상점 (shop), 기록실 (records), 미션 (missions),
// 베스트 VII and the daily / codes / odds / pack odds / card modals (meta agent, SPEC 3.11-3.18, 4.8).
//
// Views render into the shell's #view root and bind events by assigning root.onclick /
// oninput / onchange (delegation with data-* attributes). Every handler is guarded so a
// stale one never acts on another view. The save is changed only through logic.js and then
// app.commit(); the single exception is clearing save.newIds (NEW badges), which SPEC 3.12 /
// 4.8 gives to this module and for which logic.js has no function.
//
// 도감 = the permanent card collection (the user's rule, 2026-12-18): every card drawn - a draft
// pick, a card pack card, a 오늘의 스카우트 purchase - is kept, and the same card again is one more
// copy. The 도감 grid says under every card how many it holds ("보유 3장" / "미보유", the user's
// request of 2026-12-18); the card detail and the pack reveal show the "×3" sticker. Any 도감 card
// can go into the 베스트 VII; copies never limit it.
// 선수 강화 (the user's request of 2026-12-18): the card detail has a 강화 panel (copies of the card +
// coins for a chance at one more star, logic.enhance); a card with stars shows them and its enhanced
// OVR in the 도감 grid, the card detail, the 베스트 VII pitch / lineup and the swap dialog (enhOf).
// 정점 재조정 (DEC-0014, the user's "1·2·3·5 적용" of 2026-12-18): 베스트 XI goals up to 평점 119 whose
// rewards are items (MOM 티켓, 카드 선택권) and the 칭호 "정점의 감독" (a goal ladder on the band, reward
// text everywhere a reward shows); 카드 선택권 (one copy of any card) in the card detail; the 베스트 VII
// 포메이션 바꾸기 dialog (logic's rebuild previewed, then applied); the MOM 티켓 odds link in the shop.
// 거래소에 팔기 (the user's decision of 2026-12-19, "아니 카드 교환 말고 카드를 코인 가격에 파는걸로", replacing
// DEC-0014's 사본 교환): an owned card's detail shows what the 거래소 would take - the 강화 카드 with its stars
// and the 일반 사본 (logic.tradeSellInfo) - and each button opens the 거래소 with that item:
// app.go('trade', { sell: { card, enh } }). Every new logic call is guarded (typeof), so a logic.js
// without them simply hides those controls.

import { POS_NAME, FORMATIONS, FORMATION_IDS, TIERS, LABS, LAB, MATCHES, SCORERS, standings } from './data.js';
import { stylesOfCard, styleLogoSVG } from './playstyle.js';
import * as logic from './logic.js';
import * as art from './art.js';
import * as ui from './components.js';
import { saveBestXIImage, warmDownloads } from './share-image.js';
import * as league from './league.js'; // 경기장 리그: which finished teams may still play, the records
import { LEAGUES as LEAGUE_LIST, trophyText, trophyChange } from './league-data.js';
import { playWalkout, walkoutPick } from './walkout.js';

const FUN_LINE = '포지션과 능력치는 대회 기록(골·MOM·결과)으로 재미 삼아 정한 값';
const ALBUM_HOW = '드래프트, 카드 팩, 오늘의 스카우트로 얻은 카드는 모두 도감에 · 강한 카드는 베스트 VII에 자동 편성';
const PER_PAGE = 48;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const esc = (s) => ui.esc(s);
const fmt = (n) => ui.fmt(n);
const coin = (n) => ui.coinHTML(n);

function ico(name, size = 20) {
  try {
    // components.iconHTML = art.icon plus 'pick' (카드 선택권) and 'crown' (칭호)
    return typeof ui.iconHTML === 'function' ? ui.iconHTML(name, { size }) : art.icon(name, { size });
  } catch (err) {
    console.error(err);
    return '';
  }
}

const LAB_ORDER = Object.fromEntries(LABS.map((l, i) => [l.code, i]));
const edRank = (ed) => (ed === 'B' ? 0 : Number(ed) || 99);
const idxOf = (card) => {
  const n = Number(String(card.id).split('-').pop());
  return Number.isFinite(n) ? n : 0;
};
const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const two = (n) => String(n).padStart(2, '0');
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

function fmtAt(at) {
  const t = typeof at === 'number' ? at : Date.parse(at);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** "6시간 12분" until the next local midnight (daily missions / featured roll over then). */
function untilMidnight(now) {
  const t = new Date(now);
  const next = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1);
  const mins = Math.max(1, Math.ceil((next - t) / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}시간 ${m}분` : `${m}분`;
}

function isFast(app) {
  return !!(app.reducedMotion || app.fast === true);
}

function sfx(app, name) {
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
const pressHeld = (app, e) => e.isTrusted && (performance.now() - paidAt < PRESS_GAP_MS
  || (typeof app.recentlyClosed === 'function' && !!app.recentlyClosed()));

/** Run fn once the node is in the document (dialog bodies are attached by the shell). */
function whenAttached(node, fn) {
  let tries = 0;
  const tick = () => {
    if (node.isConnected) fn();
    else if (tries++ < 90) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/** Remove one card (or all) from the NEW list; true when the save changed. */
function clearNew(app, cardId) {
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

function tierById(id) {
  return TIERS.find((t) => t.id === id) || TIERS[0];
}

/** Copies of a card in the 도감 (0 = not in it); never throws. */
function copiesOf(app, cardId) {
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
function enhOf(app, cardId, always = false) {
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
function totalCopies(app) {
  try {
    return Math.max(0, Math.floor(num(logic.totalCopies(app.save))));
  } catch (err) {
    console.error(err);
    return num(logic.ownedCount(app.save));
  }
}

/** The "×3" sticker of a card with 2+ copies in the 도감 (card detail, pack reveal; not the grid). */
function copiesTag(n) {
  return n >= 2 ? `<span class="mt-copies" aria-hidden="true"><i>×</i>${fmt(n)}</span>` : '';
}

/** Adds ", 도감에 N장" to the aria-label of a cardHTML() string. */
function labelCopies(cardHtml, n) {
  return cardHtml.replace(/aria-label="([^"]*)"/, (m, label) => `aria-label="${label}, 도감에 ${n}장"`);
}

/**
 * Puts the copies sticker inside a cardHTML() string (it moves with the card) and adds the count
 * to the card's aria-label. Cards with fewer than 2 copies are returned as they are.
 */
function withCopies(cardHtml, n) {
  if (!(n >= 2)) return cardHtml;
  const html = labelCopies(cardHtml, n);
  const tag = copiesTag(n);
  if (html.endsWith('</button>')) return `${html.slice(0, -9)}${tag}</button>`;
  if (html.endsWith('</div>')) return `${html.slice(0, -6)}${tag}</div>`;
  return html + tag;
}

// ---------------------------------------------------------------------------
// Rewards (DEC-0014): an achievement gives coins (`reward`) or items (`rewardItems` { mom, pick }) and
// maybe a 칭호 (`rewardTitle`); logic's rows also say it in Korean (`rewardText`: "+300 코인", "MOM 티켓
// 2장", "카드 선택권 3장 · 칭호 정점의 감독"). Missions give coins only. Never throw.
// ---------------------------------------------------------------------------

const whole = (v) => Math.max(0, Math.floor(num(v)));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * What a row gives: { coins, mom, pick, title }, from the row's own reward fields (logic's achievementList /
 * bestXIGoals rows: reward, rewardItems, rewardTitle). isAch false: a mission row (its ids overlap the
 * achievements': r82) gives its coins only.
 */
function rewardOf(row, isAch = true) {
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
function rewardWords(r, plusCoins = true) {
  const parts = [];
  if (r.coins) parts.push(`${plusCoins ? '+' : ''}${fmt(r.coins)} 코인`);
  if (r.mom) parts.push(`MOM 티켓 ${fmt(r.mom)}장`);
  if (r.pick) parts.push(`카드 선택권 ${fmt(r.pick)}장`);
  for (const t of Array.isArray(r.titles) ? r.titles : r.title ? [r.title] : []) parts.push(`칭호 ${t}`);
  return parts.join(' · ');
}

/** A row's reward in words: logic's rewardText, or the same words built from its reward fields. */
function rewardText(row, isAch = true) {
  if (isAch && isObj(row) && typeof row.rewardText === 'string' && row.rewardText.trim()) return row.rewardText.trim();
  return rewardWords(rewardOf(row, isAch)) || '보상 없음';
}

/** Several rows together (claim-all buttons and toasts): { coins, mom, pick, titles, n }. */
function rewardSum(rows, isAch = true) {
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
function rewardHTML(r, compact = false) {
  const out = [];
  if (r.coins) out.push(`<span class="mt-rw is-coin">${coin(r.coins)}</span>`);
  if (r.mom) out.push(`<span class="mt-rw is-mom">${ico('mom', 16)}<span>${compact ? 'MOM' : 'MOM 티켓'} <b>${fmt(r.mom)}</b>장</span></span>`);
  if (r.pick) out.push(`<span class="mt-rw is-pick">${ico('pick', 16)}<span>${compact ? '선택권' : '카드 선택권'} <b>${fmt(r.pick)}</b>장</span></span>`);
  const titles = Array.isArray(r.titles) ? r.titles : r.title ? [r.title] : [];
  for (const t of titles) out.push(`<span class="mt-rw is-title">${ico('crown', 16)}<span>${compact ? '칭호' : `칭호 ${esc(t)}`}</span></span>`);
  return out.join('');
}

/** The earned 칭호 (logic.titleOf: the best one, '' for none); never throws. */
function titleOf(app) {
  try {
    if (typeof logic.titleOf === 'function') return String(logic.titleOf(app.save) || '').trim();
    const ts = app.save && Array.isArray(app.save.titles) ? app.save.titles.filter((t) => typeof t === 'string' && t.trim()) : [];
    return ts.length ? ts[ts.length - 1].trim() : '';
  } catch (err) {
    console.error(err);
    return '';
  }
}

function titleBadge(title, cls = '') {
  if (!title) return '';
  if (typeof ui.titleBadgeHTML === 'function') return ui.titleBadgeHTML(title, { cls });
  return `<span class="title-badge ${esc(cls)}"><span class="title-badge-k">칭호</span><span class="title-badge-t">${esc(title)}</span></span>`;
}

/** Toasts for one claim or a claim-all: the reward, then "칭호 획득!" with the fanfare for a new 칭호. */
function rewardToasts(app, lead, sum) {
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
function ownLineHTML(n, level = 0) {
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

// ---------------------------------------------------------------------------
// View scaffolding
// ---------------------------------------------------------------------------

function headHTML(title, eng) {
  return `<header class="view-head mt-head">
    <button type="button" data-act="home" aria-label="로비로">${ico('back', 22)}</button>
    <h1>${esc(title)}</h1>
    <span class="en">${esc(eng)}</span>
  </header>`;
}

function secHead(title, eng, id = '') {
  return `<div class="sec-head mt-sec-head"><h2${id ? ` id="${id}"` : ''}>${esc(title)}</h2><span class="en">${esc(eng)}</span></div>`;
}

/**
 * Fill the view root (the shell hands each render a fresh <div class="view">, which is the
 * scroll container) and return the element holding this view. Re-rendering the same view keeps
 * its scroll offset. A host that is not a .view gets one inside it.
 */
function mount(root, cls, html) {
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
function rerender(root, el, render) {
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
function bind(root, el, h) {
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

function brush(cls = '') {
  let svg = '';
  try {
    svg = art.brushSVG({ w: 600, h: 220, color: '#121212' });
  } catch (err) {
    console.error(err);
  }
  return `<div class="mt-brush ${cls}" aria-hidden="true">${svg}</div>`;
}

// ---------------------------------------------------------------------------
// 도감 (album)
// ---------------------------------------------------------------------------

const alb = { lab: '', edition: '', pos: '', tier: '', q: '', owned: false, enh: false, sort: 'ovr', page: 0 };
const SORTS = [
  { id: 'ovr', name: 'OVR 높은 순' },
  { id: 'lab', name: '연구실 순' },
  { id: 'edition', name: '에디션 순' },
];

function albumList(app) {
  const db = app.db;
  const save = app.save;
  const q = alb.q.trim().replace(/\s+/g, '');
  const list = db.cards.filter((c) => (!alb.lab || c.lab === alb.lab)
    && (!alb.edition || c.edition === alb.edition)
    && (!alb.pos || c.pos === alb.pos)
    && (!alb.tier || c.tier === alb.tier)
    && (!alb.owned || logic.has(save, c.id))
    && (!alb.enh || !!enhOf(app, c.id))
    && (!q || c.name.includes(q)));
  const byLab = (a, b) => LAB_ORDER[a.lab] - LAB_ORDER[b.lab];
  const byEd = (a, b) => edRank(a.edition) - edRank(b.edition);
  const byIdx = (a, b) => idxOf(a) - idxOf(b);
  // "OVR 높은 순" follows the OVR each card shows: a card with 강화 stars shows (and sorts by) its
  // enhanced OVR; the 등급 filter keeps the base grade
  const shown = new Map(list.map((c) => {
    const e = logic.has(save, c.id) ? enhOf(app, c.id) : null;
    return [c.id, e ? e.ovr : c.ovr];
  }));
  const cmp = {
    ovr: (a, b) => (shown.get(b.id) - shown.get(a.id)) || byLab(a, b) || byEd(a, b) || byIdx(a, b),
    lab: (a, b) => byLab(a, b) || byEd(a, b) || byIdx(a, b),
    edition: (a, b) => byEd(a, b) || byLab(a, b) || byIdx(a, b),
  }[alb.sort] || ((a, b) => b.ovr - a.ovr);
  return list.sort(cmp);
}

function filtersActive() {
  return !!(alb.lab || alb.edition || alb.pos || alb.tier || alb.q.trim() || alb.owned || alb.enh);
}

function albumBandHTML(app) {
  const db = app.db;
  const save = app.save;
  const n = logic.ownedCount(save);
  const total = db.total;
  const p = pct(n, total);
  const all = Math.max(n, totalCopies(app));
  const extra = all - n;
  const moms = db.cards.filter((c) => c.mom);
  const momOwned = moms.filter((c) => logic.has(save, c.id)).length;
  const legs = db.cards.filter((c) => c.tier === 'leg');
  const legOwned = legs.filter((c) => logic.has(save, c.id)).length;
  const fresh = Array.isArray(save.newIds) ? save.newIds.length : 0;
  const starred = db.cards.filter((c) => enhOf(app, c.id)).length; // cards with 강화 stars
  const labs = LABS.map((l) => {
    const squads = db.squads.filter((s) => s.lab === l.code);
    const tot = squads.reduce((s, q) => s + q.cardIds.length, 0);
    const got = squads.reduce((s, q) => s + num(logic.squadOwnedCount(save, q.id)), 0);
    return `<li class="mt-alb-lab">
      <span class="mt-alb-em">${art.emblemSVG(l.code, { size: 30 })}</span>
      <span class="mt-alb-ln">${esc(l.short)}</span>
      <b class="mt-alb-lc">${got}<small>/${tot}</small></b>
      <span class="mt-meter mt-meter-ink" aria-hidden="true"><i style="width:${pct(got, tot)}%"></i></span>
    </li>`;
  }).join('');
  // 수집 n/84 = distinct cards; 카드 총 m장 = every copy (the same card drawn again is one more copy)
  return `${brush()}
    <div class="mt-alb-main">
      <p class="mt-kicker">/// MY COLLECTION</p>
      <p class="mt-fig"><span class="mt-alb-k">수집</span><b class="mt-big">${n}</b><span class="mt-of">/ ${total}</span><span class="mt-pct">${p}%</span></p>
      <span class="mt-meter mt-meter-ink mt-meter-lg" role="progressbar" aria-label="도감 수집" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${n}"><i style="width:${p}%"></i></span>
      <p class="mt-alb-total"><span>카드 총 <b>${fmt(all)}</b>장</span>${extra ? `<small>같은 카드 사본 ${fmt(extra)}장 포함</small>` : ''}</p>
      <p class="mt-slant"><span>MOM ${momOwned}/${moms.length}</span><i>/</i><span>레전드 ${legOwned}/${legs.length}</span>${starred ? `<i>/</i><span>강화 ${starred}</span><i>/</i><span>별 ${fmt(logic.totalStars(save))}/${fmt(total * logic.ENH_MAX)}</span>` : ''}${fresh ? `<i>/</i><span>NEW ${fresh}</span>` : ''}</p>
    </div>
    <ul class="mt-alb-labs" aria-label="연구실별 수집">${labs}</ul>`;
}

function selectHTML(id, label, all, options, cur) {
  const opts = options.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');
  return `<label class="mt-sel mt-f-${id.slice(4)}" for="${id}"><span class="mt-sr">${esc(label)}</span>
    <select id="${id}" aria-label="${esc(label)}"><option value="">${esc(all)}</option>${opts}</select></label>`;
}

function albumFiltersHTML(app) {
  const db = app.db;
  const editions = [...new Set(db.squads.map((s) => s.edition))].sort((a, b) => edRank(a) - edRank(b));
  const edLabel = (ed) => (db.squads.find((s) => s.edition === ed) || {}).label || ed;
  const sortOpts = SORTS.map((s) => `<option value="${s.id}"${s.id === alb.sort ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
  return `<div class="mt-filters" role="search" aria-label="도감 필터">
    <label class="mt-q" for="alb-q"><span class="mt-sr">이름 검색</span>
      <input id="alb-q" class="mt-input" type="search" placeholder="이름 검색" autocomplete="off" spellcheck="false" enterkeyhint="search" value="${esc(alb.q)}"></label>
    ${selectHTML('alb-lab', '연구실', '연구실 전체', LABS.map((l) => [l.code, l.short]), alb.lab)}
    ${selectHTML('alb-edition', '에디션', '에디션 전체', editions.map((e) => [e, edLabel(e)]), alb.edition)}
    ${selectHTML('alb-pos', '포지션', '포지션 전체', ['FW', 'MF', 'DF', 'GK'].map((p) => [p, `${p} ${POS_NAME[p]}`]), alb.pos)}
    ${selectHTML('alb-tier', '등급', '등급 전체', TIERS.slice().reverse().map((t) => [t.id, `${t.name} ${t.min}+`]), alb.tier)}
    <label class="mt-sel mt-sort" for="alb-sort"><span class="mt-sr">정렬</span>
      <select id="alb-sort" aria-label="정렬">${sortOpts}</select></label>
    <div class="mt-fctl">
      <label class="switch mt-owned"><input type="checkbox" id="alb-owned"${alb.owned ? ' checked' : ''}><span>보유만</span></label>
      <label class="switch mt-owned mt-enh-only"><input type="checkbox" id="alb-enh"${alb.enh ? ' checked' : ''}><span>강화만</span></label>
      <button type="button" class="btn btn-ghost btn-sm mt-reset" data-act="alb-reset"${filtersActive() ? '' : ' disabled'}>초기화</button>
    </div>
  </div>`;
}

function albumDraw(el, app) {
  const save = app.save;
  const list = albumList(app);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  alb.page = clamp(alb.page, 0, pages - 1);
  const slice = list.slice(alb.page * PER_PAGE, (alb.page + 1) * PER_PAGE);
  const fresh = new Set(Array.isArray(save.newIds) ? save.newIds : []);
  const ownedHere = list.filter((c) => logic.has(save, c.id)).length;

  const count = el.querySelector('#mt-alb-count');
  if (count) {
    count.innerHTML = filtersActive()
      ? `<b class="num">${list.length}</b>장 찾음 <span class="mt-dim">· 보유 ${ownedHere}</span>`
      : `전체 <b class="num">${list.length}</b>장 <span class="mt-dim">· 보유 ${ownedHere}</span>`;
  }
  const page = el.querySelector('#mt-alb-page');
  if (page) page.textContent = `${alb.page + 1} / ${pages}`;
  const prev = el.querySelector('#alb-prev');
  const next = el.querySelector('#alb-next');
  if (prev) prev.disabled = alb.page <= 0;
  if (next) next.disabled = alb.page >= pages - 1;
  const reset = el.querySelector('[data-act="alb-reset"]');
  if (reset) reset.disabled = !filtersActive();

  const grid = el.querySelector('#mt-alb-grid');
  if (grid) {
    if (!slice.length) {
      grid.innerHTML = `<div class="mt-empty mt-empty-sm">
        <p class="mt-empty-t">조건에 맞는 카드가 없어요</p>
        <p class="mt-empty-d">필터를 바꾸거나 초기화해 보세요.</p>
        <button type="button" class="btn btn-primary" data-act="alb-reset">필터 초기화</button>
      </div>`;
    } else {
      // Every card says how many the 도감 holds right under it ("보유 N장" / "미보유"); the grid wears
      // no "×N" corner sticker (the card detail and the pack reveal still do).
      grid.innerHTML = slice.map((c) => {
        const owned = logic.has(save, c.id);
        const n = owned ? Math.max(1, copiesOf(app, c.id)) : 0;
        const isNew = owned && fresh.has(c.id);
        // a card with 강화 stars shows them and its enhanced OVR (선수 강화, 2026-12-18)
        const card = ui.cardHTML(c, {
          size: 'sm', owned, button: true, state: isNew ? 'new' : '', badge: isNew ? 'NEW' : '', enh: owned ? enhOf(app, c.id) : null,
        });
        const lv = owned ? Math.max(0, Math.floor(num(logic.enhLevel(save, c.id)))) : 0;
        return `<div class="mt-alb-cell">${owned ? labelCopies(card, n) : card}${ownLineHTML(n, lv)}</div>`;
      }).join('');
    }
  }
  const foot = el.querySelector('#mt-alb-foot');
  if (foot) {
    foot.innerHTML = pages > 1 ? `<div class="mt-pager mt-pager-foot">
      <button type="button" class="btn btn-ghost" data-act="page-prev"${alb.page <= 0 ? ' disabled' : ''}>${ico('chev-left', 20)}<span>이전</span></button>
      <span class="mt-pg-num">${alb.page + 1} / ${pages}</span>
      <button type="button" class="btn btn-ghost" data-act="page-next"${alb.page >= pages - 1 ? ' disabled' : ''}><span>다음</span>${ico('chev-right', 20)}</button>
    </div>` : '';
  }
}

function albumRender(root, params, app) {
  const el = mount(root, 'mt-album', `
    ${headHTML('도감', 'COLLECTION')}
    <section class="mt-band on-green mt-alb-band" id="mt-alb-band" aria-label="도감 수집 현황">${albumBandHTML(app)}</section>
    ${albumFiltersHTML(app)}
    <div class="mt-alb-tools">
      <p class="mt-alb-count" id="mt-alb-count" aria-live="polite"></p>
      <div class="mt-pager" role="group" aria-label="페이지">
        <button type="button" class="btn btn-ghost btn-sm mt-pg" id="alb-prev" aria-label="이전 페이지">${ico('chev-left', 20)}</button>
        <span class="mt-pg-num" id="mt-alb-page">1 / 1</span>
        <button type="button" class="btn btn-ghost btn-sm mt-pg" id="alb-next" aria-label="다음 페이지">${ico('chev-right', 20)}</button>
      </div>
    </div>
    <div class="mt-alb-grid" id="mt-alb-grid"></div>
    <div id="mt-alb-foot"></div>`);

  const draw = () => albumDraw(el, app);
  const refreshBand = () => {
    const band = el.querySelector('#mt-alb-band');
    if (band) band.innerHTML = albumBandHTML(app);
  };
  const goPage = (d) => {
    alb.page += d;
    sfx(app, 'click');
    draw();
    const tools = el.querySelector('.mt-alb-tools');
    if (tools && tools.scrollIntoView) tools.scrollIntoView({ block: 'start', behavior: isFast(app) ? 'auto' : 'smooth' });
  };
  const resetFilters = () => {
    Object.assign(alb, { lab: '', edition: '', pos: '', tier: '', q: '', owned: false, enh: false, page: 0 });
    for (const id of ['alb-lab', 'alb-edition', 'alb-pos', 'alb-tier']) {
      const s = el.querySelector(`#${id}`);
      if (s) s.value = '';
    }
    const q = el.querySelector('#alb-q');
    if (q) q.value = '';
    const o = el.querySelector('#alb-owned');
    if (o) o.checked = false;
    const eo = el.querySelector('#alb-enh');
    if (eo) eo.checked = false;
    draw();
  };

  draw();
  bind(root, el, {
    app,
    click(e) {
      const t = e.target;
      if (t.closest('#alb-prev')) return goPage(-1);
      if (t.closest('#alb-next')) return goPage(1);
      const act = t.closest('[data-act]');
      if (act) {
        const a = act.dataset.act;
        if (a === 'page-prev') return goPage(-1);
        if (a === 'page-next') return goPage(1);
        if (a === 'alb-reset') return resetFilters();
      }
      const cardBtn = t.closest('#mt-alb-grid [data-id]');
      if (cardBtn) {
        sfx(app, 'click');
        const id = cardBtn.dataset.id;
        Promise.resolve(modals.card(app, id)).finally(() => {
          if (!el.isConnected) return;
          draw();
          refreshBand();
          const again = el.querySelector(`#mt-alb-grid [data-id="${CSS.escape(id)}"]`);
          if (again && document.activeElement === document.body) again.focus({ preventScroll: true });
        });
      }
      return undefined;
    },
    input(e) {
      if (e.target.id === 'alb-q') {
        alb.q = e.target.value;
        alb.page = 0;
        draw();
      }
    },
    change(e) {
      const t = e.target;
      const map = { 'alb-lab': 'lab', 'alb-edition': 'edition', 'alb-pos': 'pos', 'alb-tier': 'tier', 'alb-sort': 'sort' };
      if (map[t.id]) {
        alb[map[t.id]] = t.value || (t.id === 'alb-sort' ? 'ovr' : '');
        alb.page = 0;
        draw();
      } else if (t.id === 'alb-owned') {
        alb.owned = !!t.checked;
        alb.page = 0;
        draw();
      } else if (t.id === 'alb-enh') {
        alb.enh = !!t.checked;
        alb.page = 0;
        draw();
      }
    },
  });
}

export const albumView = {
  id: 'album',
  render: albumRender,
  leave(app) {
    // NEW badges last until the 도감 is left (SPEC 3.12).
    if (clearNew(app)) app.commit();
  },
};

// ---------------------------------------------------------------------------
// Card detail modal
// ---------------------------------------------------------------------------

/** The 플레이스타일 row of a card's detail: each style's name, its group and what it does in a hand-played match. Nothing for a player without. */
function styleRow(c) {
  const list = stylesOfCard(c);
  if (!list.length) return '';
  return factRow('플레이스타일', `<ul class="mt-styles">${list.map((st) => `<li>${styleLogoSVG(st.id, { title: false })}<span><b>${esc(st.name)}</b> <span class="mt-dim">${esc(st.groupName)} · ${esc(st.desc)}</span></span></li>`).join('')}</ul>`);
}

function factRow(k, v) {
  return `<div class="mt-fact"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
}

function personRecordHTML(app, person) {
  const parts = [];
  // Goals are known only for the poster's top-scorer list, so nobody is shown with "0골".
  if (person.goals > 0) parts.push(`대회 ${person.goals}골`);
  if (person.moms > 0) parts.push(`MOM ${person.moms}회`);
  const sc = SCORERS.find((s) => s.person === person.id);
  const row = standings().find((r) => r.code === person.lab);
  const team = row ? `소속팀 리그 ${row.rank}위 · ${row.played}경기 ${row.gf}득점` : '';
  return `${parts.length ? `<b class="mt-rec">${esc(parts.join(' · '))}</b>` : ''}${sc ? ` <span class="mt-tag">득점 ${esc(sc.rankText)}</span>` : ''}${team ? `<span class="mt-rec-team">${esc(team)}</span>` : ''}`;
}

function editionHTML(app, card) {
  const sq = app.db.squadById[card.squad];
  if (!sq || card.edition === 'B') return '<b>기본</b> <span class="mt-dim">대회 기록 전체 기준</span>';
  const m = MATCHES.find((x) => x.no === card.edition);
  const opp = sq.opp && LAB[sq.opp] ? LAB[sq.opp].short : '';
  return `<b>${esc(sq.label)}</b> <span class="mt-res mt-res-${esc(sq.result || '')}">${esc(sq.resultText)}</span>${opp ? ` <span class="mt-dim">vs ${esc(opp)}${m && m.date ? ` · ${esc(m.date)}` : ''}</span>` : ''}`;
}

function cardDetailHTML(app, id, o = {}) {
  const db = app.db;
  const save = app.save;
  const c = db.byId[id];
  if (!c) return '<p class="mt-empty-d">카드를 찾을 수 없어요.</p>';
  const owned = logic.has(save, c.id);
  const lab = LAB[c.lab];
  const tier = tierById(c.tier);
  const pos = `<b class="mt-pos">${esc(c.pos)}</b> ${esc(POS_NAME[c.pos] || '')}`;

  if (!owned) {
    return `<div class="mt-cd is-unowned">
      <div class="mt-cd-card">${ui.cardHTML(c, { size: 'lg', owned: false, cls: 'mt-cd-big' })}</div>
      <div class="mt-cd-hero">
        <p class="mt-kicker mt-green">/// NOT YET</p>
        <h3 class="mt-cd-name">아직 모으지 않은 카드</h3>
        <p class="mt-cd-pos"><b class="mt-pos">${esc(c.pos)}</b> ${esc(POS_NAME[c.pos] || '')}</p>
      </div>
      <div class="mt-cd-body">
        <dl class="mt-facts">
          ${factRow('연구실', ui.labChipHTML(c.lab))}
          ${factRow('에디션', editionHTML(app, c))}
          ${styleRow(c)}
        </dl>
        <p class="mt-cd-how">드래프트에서 ${esc(lab ? lab.short : '')} ${esc(c.label)} 스쿼드로 획득 · 상점의 카드 팩에서도 나옴</p>
        ${pickHTML(app, c)}
      </div>
    </div>`;
  }
  const copies = Math.max(1, copiesOf(app, c.id));
  // 선수 강화: the big card shows its star slots (empty ones too) and its 베스트 VII OVR
  const enh = enhOf(app, c.id, true) || { level: 0, ovr: c.ovr, base: c.ovr, always: true };
  const plus = Math.max(0, num(enh.ovr) - c.ovr);

  const person = db.personById[c.person];
  const eds = (person && Array.isArray(person.cardIds) ? person.cardIds : db.cards.filter((x) => x.person === c.person).map((x) => x.id))
    .map((cid) => db.byId[cid]).filter(Boolean);
  const ownedEds = eds.filter((x) => logic.has(save, x.id)).length;
  const edCards = eds.map((x) => {
    const has = logic.has(save, x.id);
    const cur = x.id === c.id;
    const inner = ui.cardHTML(x, {
      size: 'xs', owned: has, state: cur ? 'selected' : '', button: has && !cur, enh: has ? enhOf(app, x.id) : null,
    });
    return `<div class="mt-cd-ed${cur ? ' is-cur' : ''}">${has ? withCopies(inner, copiesOf(app, x.id)) : inner}</div>`;
  }).join('');
  const copyNote = copies >= 2 ? '같은 카드 사본 포함 · 강하면 베스트 VII에 자동 편성' : '강하면 베스트 VII에 자동 편성';
  // a card that just came in through 카드 선택권 wears NEW in its detail (o.fresh)
  const fresh = !!o.fresh;

  return `<div class="mt-cd${fresh ? ' is-fresh' : ''}">
    <div class="mt-cd-card">${withCopies(ui.cardHTML(c, { size: 'lg', cls: 'mt-cd-big', enh, state: fresh ? 'new' : '', badge: fresh ? 'NEW' : '' }), copies)}</div>
    <div class="mt-cd-hero">
      <div class="mt-cd-top">
        <h3 class="mt-cd-name">${esc(c.name)}</h3>
        ${c.mom ? '<span class="mom-box mt-mom">MOM</span>' : ''}
        ${fresh ? '<span class="mt-cd-new">새 카드 · 도감에 들어갔어요</span>' : ''}
      </div>
      <div class="mt-cd-ovr">
        <b class="mt-big mt-green">${num(enh.ovr, c.ovr)}</b>
        <span class="mt-cd-ovr-l"><span class="mt-ovr-t">OVR</span>${ui.tierBadgeHTML(c.tier)}${plus ? `<span class="mt-cd-plus">기본 ${c.ovr} · 강화 <b>+${plus}</b></span>` : ''}</span>
      </div>
    </div>
    <div class="mt-cd-body">
      <dl class="mt-facts">
        ${factRow('연구실', ui.labChipHTML(c.lab))}
        ${factRow('에디션', editionHTML(app, c))}
        ${factRow('포지션', pos)}
        ${styleRow(c)}
        ${factRow('등급', `<b>${esc(tier.name)}</b> <span class="mt-dim">OVR ${tier.min}–${tier.max}</span>`)}
        ${factRow('대회 기록', personRecordHTML(app, person || { id: c.person, lab: c.lab, goals: 0, moms: 0 }))}
        ${factRow('도감', `<b class="mt-cd-copies">${fmt(copies)}장</b> <span class="mt-dim">${esc(copyNote)}</span>`)}
      </dl>
      ${enhPanelHTML(app, c, o)}
      ${pickHTML(app, c)}
      ${sellPanelHTML(app, c)}
      <div class="mt-cd-eds">
        <p class="mt-mini-head"><span>이 선수의 에디션</span><b>${ownedEds}/${eds.length} 보유</b></p>
        <div class="mt-cd-ed-row">${edCards}</div>
      </div>
    </div>
  </div>`;
}

/**
 * 선수 강화 panel of the card detail (the user's requests of 2026-12-18): the stars now, OVR base ->
 * with the stars and the next star's OVR, the next attempt's cost (copies of this card + coins, with
 * what the player holds) and its success chance, "강화하기 ★n → ★n+1" (disabled with the reason when it
 * cannot be done), "최대 강화" at ENH_MAX, and what a failure costs. Numbers from logic.enhanceInfo.
 */
/**
 * 강화 재료 of the 선수 강화 panel: the five places and the cards in them (a press takes one out). A press on an
 * empty green place opens the window to put a card in (#enh-mat-win; the user's "초록색 누르면 넣는 창 뜨게",
 * 2026-12-21): it stays up while cards go in and closes when the places are full, at 닫기 or at a press beside it.
 */
function enhMatsHTML(app, c, mats, open) {
  const db = app.db;
  const max = num(logic.ENH_MAT_MAX, 5);
  const cap = num(logic.ENH_MAT_BONUS_MAX, 20);
  let nowOvr = c.ovr;
  try { nowOvr = num(logic.enhancedOvr(app.save, c.id), c.ovr); } catch (err) { nowOvr = c.ovr; }
  let filled = 0;
  try { filled = num(logic.enhMatBonus(app.save, c.id, mats)); } catch (err) { filled = 0; }
  const ptsOf = (m) => { try { return num(logic.enhMatPoints(nowOvr, m.ovr)); } catch (err) { return 0; } };
  let list = [];
  try { list = logic.enhMaterialList(app.save, c.id, mats) || []; } catch (err) { console.error(err); list = []; }
  const inHTML = Array.from({ length: max }, (_, i) => {
    const m = db.byId[mats[i]];
    if (!m) return '<li class="mt-mat-slot is-empty"><button type="button" data-act="mat-open" aria-label="강화 재료 넣기"><i aria-hidden="true">+</i></button></li>';
    return `<li class="mt-mat-slot"><button type="button" data-act="mat-out" data-i="${i}" aria-label="${esc(`${m.name} ${m.label} 빼기`)}"><b>${esc(m.name)}</b><span>OVR ${m.ovr} · <em>+${ptsOf(m)}%</em></span><i aria-hidden="true">×</i></button></li>`;
  }).join('');
  const full = mats.length >= max;
  let min = 0;
  try { min = num(logic.enhMatMinOvr(app.save, c.id)); } catch (err) { min = 0; }
  const listHTML = !list.length
    ? `<p class="mt-mat-none">${mats.length ? '더 넣을 카드 없음' : `OVR ${min} 이상인 남는 카드 없음`}</p>`
    : `<ul class="mt-mat-list is-cards">${list.map((x) => {
      const m = db.byId[x.id];
      if (!m) return '';
      // the card itself, not a line of words (the user's "이렇게 텍스트 말고 카드 사진 나오게", 2026-12-21); a span, as it stands in a button
      const pic = ui.cardHTML(m, { size: 'sm' }).replace(/^<div /, '<span ').replace(/<\/div>$/, '</span>');
      return `<li><button type="button" data-act="mat-in" data-id="${esc(m.id)}" aria-label="${esc(`${m.name} ${m.label} OVR ${m.ovr} 넣기, 게이지 ${num(x.points)}%, 남는 사본 ${fmt(x.left)}장`)}">${pic}<strong class="mt-mat-pts">+${num(x.points)}%</strong><em>남는 사본 ${fmt(x.left)}장</em></button></li>`;
    }).join('')}</ul>`;
  const pick = !open || full ? '' : `<div class="mt-mat-win" id="enh-mat-win" role="dialog" aria-modal="true" aria-label="강화 재료 넣기">
        <div class="mt-mat-win-box">
          <p class="mt-mat-win-head"><b>강화 재료 넣기</b><span>${mats.length} / ${max} · <b class="mt-mat-fill">+${filled}%</b> / ${cap}%</span><button type="button" class="btn btn-ghost btn-sm" data-act="mat-close" id="enh-mat-close">닫기</button></p>
          ${listHTML}
        </div>
      </div>`;
  return `<div class="mt-mat" id="enh-mat">
      <p class="mt-mat-head"><b>강화 재료</b><span>${mats.length} / ${max} · 게이지 <b class="mt-mat-fill">+${filled}%</b> / ${cap}%</span></p>
      <span class="mt-meter mt-mat-meter" role="img" aria-label="${esc(`재료 게이지 ${filled}%, 최대 ${cap}%`)}"><i style="width:${clamp(Math.round((filled / Math.max(1, cap)) * 100), 0, 100)}%"></i></span>
      <ul class="mt-mat-in">${inHTML}</ul>
      ${pick}
      <p class="mt-mat-note">OVR <b>${min}</b> 이상인 카드만 · 한 장이 (재료 OVR − 이 선수 OVR ${nowOvr}) + 5% · 성공해도 실패해도 사라짐</p>
    </div>`;
}

function enhPanelHTML(app, c, o = {}) {
  let info = null;
  try { info = logic.enhanceInfo(app.save, c.id); } catch (err) { console.error(err); }
  if (!info) return '';
  const tier = tierById(c.tier);
  const lv = Math.max(0, Math.floor(num(info.level)));
  const max = Math.max(1, Math.floor(num(info.max, 5)));
  const base = num(info.base, c.ovr);
  const now = num(info.ovr, base);
  const stars = ui.starsHTML(lv, { cls: 'mt-enh-stars', label: `강화 ${lv}단계 (최대 ${max}단계)` });
  const ovrLine = lv
    ? `<span>OVR <b>${base}</b></span><i aria-hidden="true">→</i><span class="mt-sr">에서</span><span><b class="mt-green">${now}</b> <em>+${now - base}</em></span>`
    : `<span>OVR <b>${base}</b></span>`;
  let body;
  if (!info.next) {
    body = `<p class="mt-enh-maxed">${ico('check', 18)}<span><b>최대 강화</b> · 별 ${max}개를 모두 채웠어요</span></p>`;
  } else {
    const cost = num(info.next.copies);
    const coins = num(info.next.coins);
    const haveC = num(info.have && info.have.copies);
    const haveK = num(info.have && info.have.coins);
    const base = Math.round(num(info.rate) * 100);
    // 강화 재료 (2026-12-21): up to five other cards, each +4 points; chosen in the panel under the cost
    const mats = (Array.isArray(o.mats) ? o.mats : []).filter((id) => app.db.byId[id]);
    let rate = base;
    try { rate = Math.round(logic.enhRateWith(lv, logic.enhMatBonus(app.save, c.id, mats)) * 100); } catch (err) { rate = base; }
    const matHTML = base >= 100 ? '' : enhMatsHTML(app, c, mats, !!o.matOpen);
    const lack = (bad) => (bad ? ' class="is-lack"' : '');
    body = `<p class="mt-enh-next">다음 <b>★${lv + 1}</b> · OVR <b>${num(info.nextOvr)}</b> <em>+${num(info.gain)}</em></p>
      <dl class="mt-enh-cost">
        <div class="mt-enh-row"><dt>비용</dt><dd><b>사본 ${fmt(cost)}장 + ${fmt(coins)} 코인</b>
          <span class="mt-enh-have">보유 <span${lack(haveC < cost + 1)}>사본 ${fmt(haveC)}장</span> · <span${lack(haveK < coins)}>${fmt(haveK)} 코인</span></span></dd></div>
        <div class="mt-enh-row"><dt>성공률</dt><dd><b class="mt-enh-rate">${rate}%</b>${rate > base ? `<small class="mt-enh-plus">재료 +${rate - base}%</small>` : ''}<span class="mt-meter mt-enh-meter" aria-hidden="true"><i style="width:${clamp(rate, 0, 100)}%"></i></span></dd></div>
      </dl>
      ${matHTML}
      <button type="button" class="btn btn-primary btn-block mt-enh-go" id="enh-go" data-act="enhance"${info.can ? '' : ' disabled aria-describedby="enh-why"'}>${ico('star', 20)}<span>강화하기 ★${lv} → ★${lv + 1}</span></button>
      ${info.can ? '' : `<p class="mt-enh-why" id="enh-why">${esc(info.reason)}</p>`}`;
  }
  return `<section class="mt-enh${info.next ? '' : ' is-max'}" aria-labelledby="mt-enh-h" tabindex="-1">
    <p class="mt-mini-head"><span id="mt-enh-h">선수 강화</span><b>ENHANCE</b></p>
    <div class="mt-enh-now">${stars}<span class="mt-enh-lv"><b>★${lv}</b> / ${max}</span></div>
    <p class="mt-enh-ovr">${ovrLine}</p>
    ${body}
  </section>`;
}

// ---------------------------------------------------------------------------
// 카드 선택권 (DEC-0014) and 거래소에 팔기 (the user's decision of 2026-12-19) in the card detail.
// 카드 선택권 (from the 베스트 VII goals): one ticket = one copy of any of the 84 cards, 레전드 included.
// 거래소에 팔기 ("아니 카드 교환 말고 카드를 코인 가격에 파는걸로", then "거래소에 팔기"; it replaces DEC-0014's
// 사본 교환): an owned card's detail shows what the 거래소 would take, classified as logic.tradeSellInfo does
// ("강화한 카드는 다르게 분류해서 해결해"): the 강화 카드 - one copy carrying the card's stars, which go with it -
// and the 일반 사본 - the other copies, sold without stars (the player keeps them). A button the bank refuses
// is disabled with its reason under it (the last copy of a 베스트 VII card, ...). A button closes the detail and
// opens the 거래소 with that item: app.go('trade', { sell: { card, enh } }) (enh = the stars that go with it,
// 0 = a 일반 사본) - the contract with trade.js, which opens its sell dialog with that item chosen; the asking
// price (요구 금액) is set there, and the coins come in when another player buys at that price.
// ---------------------------------------------------------------------------

const pickReady = () => typeof logic.usePick === 'function';
const sellReady = () => typeof logic.tradeSellInfo === 'function';

function pickCount(app) {
  return whole(app.save && app.save.inv && app.save.inv.pick);
}

/** "카드 선택권으로 받기 (n장 보유)" while the player holds a 카드 선택권 (any card, owned or not). */
function pickHTML(app, c) {
  const n = pickCount(app);
  if (!(n > 0) || !pickReady()) return '';
  const owned = logic.has(app.save, c.id);
  return `<section class="mt-pick" aria-label="카드 선택권">
    <button type="button" class="btn btn-primary btn-block mt-pick-go" id="pick-go" data-act="use-pick">${ico('pick', 20)}<span>카드 선택권으로 받기 (${fmt(n)}장 보유)</span></button>
    <p class="mt-pick-note">선택권 1장으로 이 카드를 ${owned ? '한 장 더' : '바로'} 획득 · 레전드도 가능</p>
  </section>`;
}

/** logic.tradeSellInfo for a card in the 도감 (null when it is not in it or logic cannot say); never throws. */
function sellInfo(app, c) {
  if (!sellReady() || !c || !logic.has(app.save, c.id)) return null;
  try {
    const info = logic.tradeSellInfo(app.save, c.id);
    return isObj(info) && isObj(info.plain) ? info : null;
  } catch (err) {
    console.error(err);
    return null;
  }
}

/** The particle after "★n" (n read 영 일 이 삼 사 오 육 칠 팔 구: a final consonant for 0 1 3 6 7 8). */
const starJosa = (n, withFinal, without) => ([0, 1, 3, 6, 7, 8].includes(Math.abs(Math.trunc(n)) % 10) ? withFinal : without);

/**
 * One item of 거래소에 팔기: its name (`head`, ready HTML), what it is (`body`), a note, then its button
 * [data-act="sell-market"][data-enh] - disabled, with the bank's reason under it (aria-describedby), when
 * the item cannot be sold now.
 */
function sellItemHTML(it) {
  const id = `sell-${it.kind}`;
  const note = it.note ? `<p class="mt-sell-note" id="${id}-note">${esc(it.note)}</p>` : '';
  const desc = it.ok ? (it.note ? ` aria-describedby="${id}-note"` : '') : ` disabled aria-describedby="${id}-why"`;
  return `<div class="mt-sell-item is-${it.kind}${it.ok ? '' : ' is-no'}">
    <p class="mt-sell-k">${it.head}</p>
    ${it.body || ''}
    ${note}
    <button type="button" class="btn ${it.ok ? 'btn-primary' : 'btn-ghost'} btn-block mt-sell-go" id="${id}-go" data-act="sell-market" data-enh="${whole(it.enh)}"${desc}>${ico('coin', 20)}<span>${esc(it.label)}</span></button>
    ${it.ok ? '' : `<p class="mt-sell-why" id="${id}-why">${esc(it.reason || '지금은 팔 수 없어요')}</p>`}
  </div>`;
}

/**
 * 거래소에 팔기 section of an owned card's detail (the user's decision of 2026-12-19), from logic.tradeSellInfo:
 * the 강화 카드 when the card has stars (its star row and "+k" like the 도감 card, "1장 · OVR x", "팔면 ★n도 함께
 * 넘어가요", 강화 카드 팔기) and the 일반 사본 ("일반 사본 n장" / 일반 사본 팔기; "사본 n장" / 사본 팔기 at ★0),
 * then how the price works. '' for a card that is not in the 도감.
 */
function sellPanelHTML(app, c) {
  const info = sellInfo(app, c);
  if (!info) return '';
  const level = whole(info.level);
  const base = num(info.base, c.ovr);
  const ovr = num(info.ovr, base);
  const items = [];
  const st = level > 0 && isObj(info.starred) ? info.starred : null;
  if (st) {
    const plus = Math.max(0, ovr - base);
    items.push(sellItemHTML({
      kind: 'enh', enh: level, ok: !!st.ok, reason: st.reason, label: '강화 카드 팔기',
      head: '강화 카드',
      body: `<p class="mt-sell-what"><span class="mt-sell-st" role="img" aria-label="${esc(`강화 ${level}단계, OVR +${plus}`)}">${ui.starsHTML(level, { label: false })}${plus ? `<em>+${plus}</em>` : ''}</span><span class="mt-sell-n">1장 · OVR <b>${ovr}</b></span></p>`,
      note: `팔면 ★${level}도 함께 넘어가요`,
    }));
  }
  const pl = info.plain;
  const count = whole(pl.count);
  const ok = !!pl.ok && count > 0;
  items.push(sellItemHTML({
    kind: 'plain', enh: 0, ok, reason: pl.reason || '팔 수 있는 일반 사본이 없어요',
    label: level > 0 ? '일반 사본 팔기' : '사본 팔기',
    head: level > 0 ? `일반 사본 <b>${fmt(count)}장</b>` : `사본 <b>${fmt(whole(info.copies))}장</b>`,
    note: level > 0 && ok ? `별 없이 넘어가요 · 내 ★${level}${starJosa(level, '은', '는')} 그대로예요` : '',
  }));
  return `<section class="mt-sell" aria-labelledby="mt-sell-h" tabindex="-1">
    <p class="mt-mini-head"><span id="mt-sell-h">거래소에 팔기</span><b>SELL</b></p>
    <div class="mt-sell-items">${items.join('')}</div>
    <p class="mt-sell-line">요구 금액은 거래소에서 설정 · 팔리면 코인 입금</p>
  </section>`;
}

function openCardModal(app, cardId) {
  const db = app.db;
  let id = db.byId[cardId] ? cardId : null;
  let fresh = null; // a card that just came in new through 카드 선택권: its detail wears NEW
  let closeDlg = null; // the dialog's close(value) (app.dialog's onOpen)
  let sellTo = null; // 거래소에 팔기: the 거래소's params, used once the dialog has closed for it
  let mats = [];      // 강화 재료 chosen for the next attempt (card ids, one per copy)
  let matOpen = false; // the list to add from is open
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-cd-wrap';
  const draw = () => {
    if (clearNew(app, id)) app.commit();
    node.innerHTML = id ? cardDetailHTML(app, id, { fresh: fresh === id, mats, matOpen }) : '<p class="mt-empty-d">카드를 찾을 수 없어요.</p>';
    // the title follows the card: an unowned card can come in through 카드 선택권 (then its 상점 가기
    // action has nothing left to do)
    const dlg = node.closest('dialog');
    const h = dlg ? dlg.querySelector('.dlg-head h2') : null;
    const has = !!id && logic.has(app.save, id);
    if (h && id) h.textContent = has ? '선수 카드' : '미보유 카드';
    const shop = has && dlg ? dlg.querySelector('#cd-shop') : null;
    if (shop) shop.hidden = true;
  };
  const focusIn = (...sels) => {
    for (const sel of sels) {
      const el = node.querySelector(sel);
      if (el) { try { el.focus({ preventScroll: false }); } catch (err) { /* ignore */ } return; }
    }
  };
  // 카드 선택권 (DEC-0014): a confirm that says what it costs and what comes in, then one copy of this
  // card; the header chips, the copies, the panels and (after the dialog) the 도감 grid update
  let pending = false;
  const gained = (c, res) => {
    app.commit();
    fresh = res.isNew ? c.id : null;
    draw();
    sfx(app, c.tier === 'leg' ? 'fanfare' : 'reveal');
    const copies = Math.max(1, whole(res.copies) || copiesOf(app, c.id));
    app.toast(`카드 선택권으로 ${c.name} ${c.label} 카드를 받았어요 · ${res.isNew ? '새 카드' : `도감 ${fmt(copies)}장`}`, { kind: 'good', icon: 'pick' });
  };
  const usePickNow = async () => {
    const c = id ? db.byId[id] : null;
    if (!c || pending || !pickReady()) return;
    const n = pickCount(app);
    if (!(n > 0)) {
      sfx(app, 'error');
      app.toast('카드 선택권이 없어요', { kind: 'bad' });
      draw();
      return;
    }
    pending = true;
    try {
      const had = logic.has(app.save, c.id) ? copiesOf(app, c.id) : 0;
      const ok = await app.confirm({
        title: '카드 선택권',
        text: `카드 선택권 1장으로 ${c.name} (${c.label} · ${tierById(c.tier).name} · OVR ${c.ovr}) 카드를 받을까요? ${had
          ? `도감에 한 장 더 쌓여요 (지금 ${fmt(had)}장).` : '도감에 새 카드로 들어가요.'} 남는 선택권 ${fmt(n - 1)}장.`,
        ok: '선택권 쓰기',
      });
      if (!ok || !node.isConnected) return;
      let res = null;
      try { res = logic.usePick(app.save, c.id); } catch (err) { console.error(err); }
      if (!res || !res.ok) {
        sfx(app, 'error');
        app.toast((res && res.reason) || '카드 선택권을 쓸 수 없어요', { kind: 'bad' });
        draw();
        return;
      }
      gained(c, res);
      focusIn('#pick-go', '.mt-cd-card');
    } finally {
      pending = false;
    }
  };
  // 거래소에 팔기 (the user's decision of 2026-12-19): the item as logic sees it right now (a stale detail never
  // sends a refused item), then the detail closes and the 거래소 opens with it - app.go('trade', { sell: { card,
  // enh } }) once the dialog is gone (enh = the stars that go with the card, 0 = a 일반 사본)
  const sellNow = (enh) => {
    const c = id ? db.byId[id] : null;
    if (!c || pending) return;
    const info = sellInfo(app, c);
    const level = info ? whole(info.level) : 0;
    const item = !info ? null : enh > 0 ? (enh === level ? info.starred : null) : info.plain;
    if (!isObj(item) || !item.ok || (!(enh > 0) && !(whole(item.count) > 0))) {
      sfx(app, 'error');
      app.toast((isObj(item) && item.reason) || '지금은 이 카드를 팔 수 없어요', { kind: 'bad' });
      draw();
      return;
    }
    sfx(app, 'click');
    sellTo = { sell: { card: c.id, enh: enh > 0 ? level : 0 } };
    if (typeof closeDlg === 'function') closeDlg('sell');
  };
  // 선수 강화: one attempt per click (a short lock stops an accidental double click from paying twice),
  // then the header coins and the copies count update at once; a new star pops in (sfx 'record'), a
  // failure shakes the stars (sfx 'miss'); both static under reduced motion (components.css)
  let busy = false;
  const enhanceNow = () => {
    const c = id ? db.byId[id] : null;
    if (!c || busy) return;
    busy = true;
    setTimeout(() => { busy = false; }, 450);
    let res = null;
    const used = mats.slice();
    mats = [];
    try { res = logic.enhance(app.save, c.id, Math.random, app.now(), used); } catch (err) { console.error(err); }
    if (!res || !res.ok) {
      sfx(app, 'error');
      app.toast((res && res.reason) || '강화할 수 없어요', { kind: 'bad' });
      draw();
      return;
    }
    app.commit();
    draw();
    const rows = node.querySelectorAll('.mt-cd-card .stars, .mt-enh .stars');
    if (res.success) {
      sfx(app, 'record');
      for (const row of rows) {
        const star = row.children[res.level - 1];
        if (star) star.classList.add('is-pop');
      }
      app.toast(`${c.name} ${c.label} ★${res.level} 강화 성공! · OVR ${res.before} → ${res.ovr}`, { kind: 'good', icon: 'star' });
    } else {
      sfx(app, 'miss');
      for (const row of rows) row.classList.add('is-shake');
      app.toast(`강화 실패 · 사본 ${fmt(res.spent.copies)}장과 ${fmt(res.spent.coins)} 코인${res.spent.mats ? `, 재료 ${fmt(res.spent.mats)}장` : ''}을 썼어요 (${res.level ? `★${res.level}` : '별 없음'} 유지)`, { kind: 'bad' });
    }
    const next = node.querySelector('#enh-go:not([disabled])') || node.querySelector('.mt-enh');
    if (next) { try { next.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  };
  draw();
  // the window's first card (or its 닫기) takes the focus, without the page jumping
  const matFocus = () => {
    const el = node.querySelector('#enh-mat-win [data-act="mat-in"]') || node.querySelector('#enh-mat-close');
    if (el) { try { el.focus({ preventScroll: true }); } catch (err) { /* no focus, no harm */ } }
  };
  node.onclick = (e) => {
    if (pressHeld(app, e)) return; // 선택권 쓰기 pressed twice must not reach 강화하기 behind the question
    const go = e.target.closest('[data-act="enhance"]');
    if (go) {
      if (!go.disabled) enhanceNow();
      return;
    }
    const matIn = e.target.closest('[data-act="mat-in"]');
    if (matIn) {
      if (db.byId[matIn.dataset.id] && mats.length < num(logic.ENH_MAT_MAX, 5)) {
        mats.push(matIn.dataset.id);
        matOpen = mats.length < num(logic.ENH_MAT_MAX, 5); // the window stays up until the places are full
        sfx(app, 'place');
        draw();
        matFocus();
      }
      return;
    }
    // a green place: the window to put a card in
    if (e.target.closest('[data-act="mat-open"]')) { matOpen = true; sfx(app, 'click'); draw(); matFocus(); return; }
    // 닫기, or a press beside the window
    if (e.target.closest('[data-act="mat-close"]') || (e.target.id === 'enh-mat-win')) { matOpen = false; sfx(app, 'click'); draw(); return; }
    const matOut = e.target.closest('[data-act="mat-out"]');
    if (matOut) {
      const i = whole(matOut.dataset.i);
      if (i >= 0 && i < mats.length) { mats.splice(i, 1); sfx(app, 'click'); draw(); }
      return;
    }
    const pk = e.target.closest('[data-act="use-pick"]');
    if (pk) {
      if (!pk.disabled) { sfx(app, 'click'); usePickNow(); }
      return;
    }
    const sell = e.target.closest('[data-act="sell-market"]');
    if (sell) {
      if (!sell.disabled) sellNow(whole(sell.dataset.enh));
      return;
    }
    const b = e.target.closest('.mt-cd-ed button[data-id]');
    if (!b || !db.byId[b.dataset.id]) return;
    id = b.dataset.id;
    mats = [];
    matOpen = false;
    sfx(app, 'click');
    draw();
    const cur = node.querySelector('.mt-cd-card');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
  };
  const c = id ? db.byId[id] : null;
  const owned = c && logic.has(app.save, c.id);
  const actions = owned
    ? [{ label: '닫기', kind: 'primary', value: 'ok' }]
    : [{ label: '상점 가기', kind: 'ghost', value: 'shop', id: 'cd-shop' }, { label: '닫기', kind: 'primary', value: 'ok' }];
  const dlg = app.dialog({
    title: owned ? '선수 카드' : '미보유 카드', en: 'PLAYER CARD', body: node, wide: true, actions,
    onOpen: (d, close) => { closeDlg = close; },
  });
  if (!closeDlg && dlg && typeof dlg.close === 'function') closeDlg = dlg.close;
  return Promise.resolve(dlg).then((v) => {
    if (v === 'shop') app.go('shop');
    else if (v === 'sell' && sellTo) app.go('trade', sellTo); // the detail is closed: then the 거래소
    return v;
  });
}

// ---------------------------------------------------------------------------
// 상점 (shop)
// ---------------------------------------------------------------------------

const INV_OF = (itemId) => (String(itemId).startsWith('reroll') ? 'reroll' : itemId === 'charm' ? 'charm' : itemId === 'mom' ? 'mom' : null);
const INV_NAME = { reroll: '리롤 티켓', charm: '행운 부적', mom: 'MOM 티켓', pick: '카드 선택권' };

function itemHTML(app, it) {
  const save = app.save;
  const price = it.price;
  const afford = num(save.coins) >= price;
  const invKey = INV_OF(it.id);
  const have = invKey ? `<span class="mt-item-own">보유 <b>${fmt(num(save.inv?.[invKey]))}</b></span>` : '';
  // MOM 티켓: its own odds (the odds dialog in its MOM mode; pillar P3, no hidden odds - DEC-0014)
  const odds = it.id === 'mom'
    ? `<button type="button" class="mt-item-odds" data-odds-mode="mom" aria-haspopup="dialog">${ico('odds', 18)}<span>MOM 티켓 확률 보기</span></button>`
    : '';
  return `<li class="mt-item">
    <span class="mt-item-ic" aria-hidden="true">${ico(it.icon || 'shop', 30)}</span>
    <div class="mt-item-txt">
      <h3 class="mt-item-name">${esc(it.name)}</h3>
      <p class="mt-item-desc">${esc(it.desc)}</p>
      ${have || odds ? `<p class="mt-item-more">${have}${odds}</p>` : ''}
    </div>
    <button type="button" class="btn ${afford ? 'btn-primary' : 'btn-ghost'} mt-buy" data-buy="${esc(it.id)}"${afford ? '' : ' disabled'} aria-label="${esc(it.name)} ${fmt(price)} 코인${afford ? '에 사기' : ' · 코인 부족'}">
      <span class="mt-buy-p">${coin(price)}</span>${afford ? '' : '<span class="mt-buy-lack">코인 부족</span>'}
    </button>
  </li>`;
}

const PACK_EN = { rook: 'ROOKIE', reg: 'REGULAR', ace: 'ACE', star: 'STAR', leg: 'LEGEND' };
// Crimped foil-packet edges (zigzag top and bottom) as a clip-path polygon.
const PACK_CRIMP = (() => {
  const n = 18;
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(`${((i * 100) / n).toFixed(2)}% ${i % 2 ? 3.2 : 0}%`);
  for (let i = n; i >= 0; i--) pts.push(`${((i * 100) / n).toFixed(2)}% ${i % 2 ? 96.8 : 100}%`);
  return `polygon(${pts.join(',')})`;
})();

/**
 * A card pack drawn like a sealed foil packet in its grade's card style (루키 charcoal, 주전 paper,
 * 에이스 green, 스타 black with a green frame, 레전드 foil with a moving light band), then its
 * name, what it guarantees and the price.
 */
function packHTML(app, it) {
  const afford = num(app.save.coins) >= it.price;
  const g = Math.max(1, Math.min(5, num(it.pack)));
  const tier = TIERS[g - 1] || TIERS[0];
  const dark = tier.id === 'rook' || tier.id === 'star';
  let streaks = '';
  try { streaks = art.brushSVG({ w: 240, h: 300, color: dark ? '#ffffff' : '#121212' }); } catch (err) { console.error(err); }
  return `<li class="mt-pack pk-${g} pk--${esc(tier.id)}">
    <div class="mt-pk-wrap" aria-hidden="true">
      <div class="mt-pk-art card--${esc(tier.id)}" style="clip-path:${PACK_CRIMP}">
        <span class="mt-pk-streaks">${streaks}</span>
        <span class="mt-pk-frame"></span>
        <span class="mt-pk-shine"></span>
        <span class="mt-pk-top"><b>///</b> LAB CUP</span>
        <span class="mt-pk-tier">${esc(tier.name)}</span>
        <span class="mt-pk-en">${esc(PACK_EN[tier.id] || '')} PACK</span>
        <span class="mt-pk-bars">${'<i></i>'.repeat(g)}${'<i class="is-off"></i>'.repeat(5 - g)}</span>
        <span class="mt-pk-count">3 CARDS</span>
      </div>
    </div>
    <div class="mt-pack-head">
      <h3 class="mt-pack-name">${esc(it.name)}</h3>
      <button type="button" class="mt-pack-odds" data-odds-pack="${g}" aria-label="${esc(it.name)} 등급별 확률 보기">${ico('odds', 18)}<span>확률</span></button>
    </div>
    <p class="mt-pack-desc">${esc(it.desc)}</p>
    <button type="button" class="btn ${afford ? 'btn-primary' : 'btn-ghost'} mt-buy" data-buy="${esc(it.id)}"${afford ? '' : ' disabled'} aria-label="${esc(it.name)} ${fmt(it.price)} 코인${afford ? '에 사기' : ' · 코인 부족'}">
      <span class="mt-buy-p">${coin(it.price)}</span>${afford ? '' : '<span class="mt-buy-lack">코인 부족</span>'}
    </button>
  </li>`;
}

/**
 * 오늘의 스카우트 status for the shop: logic.featuredStatus (bought today / copies / affordable),
 * or the same shape built from featured() if it is missing or throws.
 */
function scoutStatus(app) {
  const now = app.now();
  try {
    if (typeof logic.featuredStatus === 'function') {
      const st = logic.featuredStatus(app.save, now);
      if (Array.isArray(st)) return st.filter((f) => f && app.db.byId[f.id]);
    }
  } catch (err) {
    console.error(err);
  }
  const coins = num(app.save.coins);
  return (logic.featured(now) || []).filter((f) => app.db.byId[f.id]).map((f) => ({
    id: f.id, price: f.price, bought: false, copies: copiesOf(app, f.id), affordable: coins >= f.price,
  }));
}

/**
 * One 오늘의 스카우트 card: buying adds one more copy to the 도감 (also for a card already there),
 * each featured card once per day. Shows the copies you have ("도감 ×2" / "새 카드") and the day's
 * state ("오늘 데려옴").
 */
function featHTML(app, f) {
  const c = app.db.byId[f.id];
  if (!c) return '';
  const bought = !!f.bought;
  const afford = f.affordable != null ? !!f.affordable : num(app.save.coins) >= f.price;
  const copies = Math.max(0, Math.floor(num(f.copies)));
  const lab = LAB[c.lab];
  const own = copies > 0
    ? `<span class="mt-feat-own">도감 <b>×${fmt(copies)}</b></span>`
    : '<span class="mt-feat-own is-new">새 카드</span>';
  const label = bought
    ? `${c.name} 오늘 데려왔어요`
    : `${c.name} ${fmt(f.price)} 코인${afford ? '에 영입' : ' · 코인 부족'}${copies ? `, 도감에 ${copies}장` : ', 새 카드'}`;
  return `<article class="mt-feat-item${bought ? ' is-bought' : ''}">
    <div class="mt-feat-card">${ui.cardHTML(c, { size: 'md', badge: bought ? '오늘 데려옴' : '' })}</div>
    <p class="mt-feat-meta">${esc(lab ? lab.short : '')} · ${esc(c.label)}</p>
    <p class="mt-feat-st">${own}</p>
    <button type="button" class="btn ${bought || !afford ? 'btn-ghost' : 'btn-primary'} btn-block mt-buy" data-feat="${esc(c.id)}"${bought || !afford ? ' disabled' : ''} aria-label="${esc(label)}">
      ${bought ? `${ico('check', 18)}<span>영입 완료</span>` : `<span class="mt-buy-p">${coin(f.price)}</span>${afford ? '' : '<span class="mt-buy-lack">코인 부족</span>'}`}
    </button>
  </article>`;
}

function shopRender(root, params, app) {
  const save = app.save;
  const all = Array.isArray(logic.SHOP_ITEMS) ? logic.SHOP_ITEMS : [];
  const items = all.filter((it) => !it.pack);
  const packs = all.filter((it) => it.pack);
  const feats = scoutStatus(app);
  const inv = save.inv || {};
  const invChip = (k, ic) => `<li class="${num(inv[k]) ? '' : 'is-zero'}">${ico(ic, 20)}<span>${INV_NAME[k]}</span><b>${fmt(num(inv[k]))}</b></li>`;
  // 카드 선택권 (DEC-0014: from the 베스트 VII goals, used in the 도감 card detail) once the save knows it
  const pickChip = inv.pick != null || pickCount(app) > 0 ? invChip('pick', 'pick') : '';
  const el = mount(root, 'mt-shop', `
    ${headHTML('상점', 'SHOP')}
    <section class="mt-paper mt-wallet" aria-label="보유 코인">
      <span class="mt-paper-tag">보유 코인</span>
      <div class="mt-paper-body">
        <p class="mt-wallet-coins">${ico('coin', 34)}<b class="mt-wallet-n">${fmt(num(save.coins))}</b></p>
        <ul class="mt-wallet-inv">${invChip('reroll', 'ticket')}${invChip('charm', 'charm')}${invChip('mom', 'mom')}${pickChip}</ul>
      </div>
    </section>
    <p class="mt-note">모든 아이템은 게임 코인으로 구매 · 코인은 드래프트, 미션, 출석으로 획득</p>
    ${packs.length ? `<section class="mt-sec mt-packs-sec" aria-labelledby="mt-packs-h">
      ${secHead('카드 팩', 'PACKS', 'mt-packs-h')}
      <p class="mt-sub">높은 등급 팩일수록 좋은 카드 확정 · 뽑은 카드는 모두 도감에, 있는 카드는 사본으로 추가. <span style="white-space:nowrap">도감 <b>${fmt(logic.ownedCount(save))}</b>/${app.db.total}</span></p>
      <ul class="mt-packs">${packs.map((it) => packHTML(app, it)).join('')}</ul>
    </section>` : ''}
    <div class="mt-shop-cols">
      <section class="mt-sec" aria-labelledby="mt-items-h">
        ${secHead('아이템', 'ITEMS', 'mt-items-h')}
        <ul class="mt-items">${items.map((it) => itemHTML(app, it)).join('')}</ul>
      </section>
      <section class="mt-sec mt-feat-sec" aria-labelledby="mt-feat-h">
        ${secHead('오늘의 스카우트', "TODAY'S SCOUT", 'mt-feat-h')}
        <p class="mt-sub"><span class="mt-slant mt-slant-sm"><span>OVR 85+</span><i>/</i><span>3명</span><i>/</i><span>매일 교체</span></span> <span class="mt-dim">새 선수까지 ${esc(untilMidnight(app.now()))}</span></p>
        <p class="mt-note">데려온 카드는 도감에 추가 · 있는 선수도 사본으로 가능 · 선수마다 하루 한 번</p>
        <div class="mt-feat">${feats.map((f) => featHTML(app, f)).join('')}</div>
      </section>
    </div>`);

  const redraw = () => rerender(root, el, () => shopRender(root, params, app));
  bind(root, el, {
    app,
    click(e) {
      if (pressHeld(app, e)) return;
      const b = e.target.closest('[data-buy]');
      if (b && !b.disabled) {
        buyItem(app, b.dataset.buy, redraw);
        return;
      }
      const o = e.target.closest('[data-odds-pack]');
      if (o) {
        sfx(app, 'click');
        packOddsModal(app, Number(o.dataset.oddsPack));
        return;
      }
      const om = e.target.closest('[data-odds-mode]');
      if (om) {
        sfx(app, 'click');
        oddsModal(app, om.dataset.oddsMode);
        return;
      }
      const f = e.target.closest('[data-feat]');
      if (f && !f.disabled) buyFeat(app, f.dataset.feat, redraw);
    },
  });
}

async function buyItem(app, itemId, redraw) {
  const it = (logic.SHOP_ITEMS || []).find((x) => x.id === itemId);
  const res = logic.buy(app.save, itemId);
  if (!res || !res.ok) {
    sfx(app, 'error');
    app.toast(res?.reason || '살 수 없어요', { kind: 'bad' });
    return;
  }
  paidAt = performance.now();
  sfx(app, 'buy');
  app.commit();
  redraw();
  if (Array.isArray(res.pack) && res.pack.length) {
    const again = await packReveal(app, res, itemId);
    if (again === 'again') buyItem(app, itemId, redraw);
  } else {
    app.toast(`${it ? it.name : '아이템'} 구매 완료`, { kind: 'good', icon: it?.icon });
  }
}

async function buyFeat(app, cardId, redraw) {
  const c = app.db.byId[cardId];
  const f = scoutStatus(app).find((x) => x.id === cardId);
  if (!c || !f) return;
  if (f.bought) {
    sfx(app, 'error');
    app.toast('오늘 이미 데려왔어요', { kind: 'bad' });
    return;
  }
  const had = Math.max(0, Math.floor(num(f.copies)));
  const ok = await app.confirm({
    title: '오늘의 스카우트',
    text: `${c.name} (${c.label} · OVR ${c.ovr}) 카드를 ${fmt(f.price)} 코인에 영입할까요? ${had
      ? `도감에 한 장 더 쌓여요 (지금 ${fmt(had)}장).`
      : '도감에 새 카드로 들어가요.'}`,
    ok: '영입하기',
  });
  if (!ok) return;
  const res = logic.buyFeatured(app.save, cardId, app.now());
  if (!res || !res.ok) {
    sfx(app, 'error');
    app.toast(res?.reason || '영입할 수 없어요', { kind: 'bad' });
    redraw();
    return;
  }
  paidAt = performance.now();
  sfx(app, 'buy');
  app.commit();
  redraw();
  const isNew = res.isNew != null ? !!res.isNew : !had;
  const copies = Math.max(1, Math.floor(num(res.copies, had + 1)));
  revealDialog(app, {
    title: '스카우트 완료',
    en: "TODAY'S SCOUT",
    items: [{ id: cardId, isNew, copies, note: isNew ? '새 카드 · 도감에 들어갔어요' : `도감 ×${fmt(copies)} · 한 장 더` }],
    summary: isNew
      ? `${c.name} 카드 영입!`
      : `${c.name} 카드 영입 · 도감에 한 장 추가 (${fmt(copies)}장).`,
    actions: [{ label: '확인', kind: 'primary', value: 'ok' }],
  });
}

// Rarity flourish of the reveal (pillar P3 "뽑는 손맛"): a 스타 or 레전드 card gets a label and a
// ring burst as it flips (a 레전드 also a second ring, a glow and the fanfare, once per pack).
const FLOURISH = { star: '스타!', leg: '레전드!' };

/**
 * Cards face-down that flip one by one (instant under reduced motion / 빠른 공개, where the rarity
 * label is static and nothing bursts). A 레전드 holds the sequence a moment longer.
 * items: [{ id, isNew, copies, note }]: a card new to the 도감 gets the NEW sticker, a card already
 * there the "×N" sticker (its copies after this pack) once it is face up.
 */
function revealDialog(app, { title, en, items, summary, actions }) {
  const db = app.db;
  const fast = isFast(app);
  const cards = items.map((it) => db.byId[it.id]).filter(Boolean);
  const hasBurst = cards.some((c) => FLOURISH[c.tier]);
  const node = document.createElement('div');
  node.className = `mt-dlg mt-reveal${items.length === 1 ? ' is-single' : ''}${fast ? ' is-fast' : ''}${hasBurst ? ' has-burst' : ''}`;
  node.innerHTML = `<div class="mt-reveal-cards">${items.map((it, i) => {
    const c = db.byId[it.id];
    if (!c) return '';
    const label = FLOURISH[c.tier] || '';
    const fx = !label ? '' : `<span class="mt-reveal-ring" aria-hidden="true"></span>${c.tier === 'leg'
      ? '<span class="mt-reveal-ring is-2" aria-hidden="true"></span><span class="mt-reveal-glow" aria-hidden="true"></span>' : ''}`;
    const copies = it.isNew ? 1 : Math.max(2, Math.floor(num(it.copies, 2)));
    return `<div class="mt-reveal-slot${label ? ` has-burst is-${esc(c.tier)}` : ''}" style="--i:${i}" data-tier="${esc(c.tier)}">
        <div class="mt-reveal-card">
          ${fx}
          ${ui.cardHTML(c, { size: 'md', flip: true, state: it.isNew ? 'new' : '', badge: it.isNew ? 'NEW' : '', cls: fast ? 'is-instant' : '' })}
          ${it.isNew ? '' : copiesTag(copies)}
          ${label ? `<span class="mt-reveal-burst" aria-hidden="true">${esc(label)}</span>` : ''}
        </div>
        <p class="mt-reveal-note ${it.isNew ? 'is-new' : 'is-dup'}">${esc(it.note)}</p>
      </div>`;
  }).join('')}</div>
    <p class="mt-reveal-sum" role="status">${esc(summary)}</p>`;

  const slots = [...node.querySelectorAll('.mt-reveal-slot')];
  const flipOf = (slot) => slot.querySelector('.flip') || slot.firstElementChild;
  const show = (slot) => {
    const f = flipOf(slot);
    if (f) f.classList.add('is-revealed');
    slot.classList.add('is-shown');
  };
  const isLeg = (slot) => slot.dataset.tier === 'leg';
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    if (fast) {
      slots.forEach(show);
      node.classList.add('is-done');
      if (slots.some(isLeg)) sfx(app, 'fanfare');
      return;
    }
    let fanfared = false;
    let t = 320;
    slots.forEach((slot, i) => {
      setTimeout(() => {
        show(slot);
        if (!node.isConnected) return; // closed early: no more sounds
        if (isLeg(slot) && !fanfared) {
          fanfared = true;
          sfx(app, 'fanfare');
        } else {
          sfx(app, 'reveal');
        }
        if (i === slots.length - 1) {
          setTimeout(() => node.classList.add('is-done'), isLeg(slot) ? 760 : 420);
        }
      }, t);
      t += isLeg(slot) ? 780 : 420; // let a 레전드 land before the next card flips
    });
  };
  if (fast) start();
  whenAttached(node, start);
  return app.dialog({
    title, en, body: node, wide: items.length > 1, actions,
    onOpen: (d) => {
      d.addEventListener('click', (e) => { if (pressHeld(app, e)) e.stopImmediatePropagation(); }, true);
      start();
    },
  });
}

/**
 * The pack result: every card is in the 도감 now - a card new to it says NEW, a card it already
 * had says "×N" (its copies after this pack). No coins come back for copies (the user's rule).
 */
function packReveal(app, res, itemId) {
  const pack = res.pack.filter((p) => app.db.byId[p.id]);
  const dups = pack.filter((p) => !p.isNew).length;
  const fresh = pack.length - dups;
  let summary;
  if (!dups) summary = `새 카드 ${fresh}장 도감 등록`;
  else if (!fresh) summary = `${dups}장 모두 보유 카드 · 한 장씩 추가`;
  else summary = `새 카드 ${fresh}장 · ${dups}장은 사본 추가`;
  const item = (logic.SHOP_ITEMS || []).find((x) => x.id === itemId) || (logic.SHOP_ITEMS || []).find((x) => x.pack);
  const canAgain = item && num(app.save.coins) >= item.price;
  const actions = canAgain
    ? [{ label: `한 팩 더 (${fmt(item.price)})`, kind: 'ghost', value: 'again' }, { label: '확인', kind: 'primary', value: 'ok' }]
    : [{ label: '확인', kind: 'primary', value: 'ok' }];
  // a 스타 or 레전드 in the pack comes out first, alone, one clue at a time (walkout.js); then the whole pack
  const best = walkoutPick(pack.map((p) => app.db.byId[p.id]));
  const open = () => revealDialog(app, {
    title: item ? item.name : '카드 팩',
    en: 'CARD PACK',
    items: pack.map((p) => {
      const copies = Math.max(p.isNew ? 1 : 2, Math.floor(num(p.copies, p.isNew ? 1 : copiesOf(app, p.id))));
      // a card that came with stars says so first (logic.addPackCard)
      const base = p.isNew ? '새 카드' : `한 장 더 · ×${fmt(copies)}`;
      return { id: p.id, isNew: !!p.isNew, copies, note: p.stars ? `★${p.stars} 강화 카드 · ${base}` : base };
    }),
    summary,
    actions,
  });
  if (!best || isFast(app)) return open();
  return playWalkout(app, best).then(open, open);
}

// ---------------------------------------------------------------------------
// 기록실 (records)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// 베스트 VII 포메이션 바꾸기 (DEC-0014): the 4 formations, each with the team rating logic's rebuild would
// give (current cards stay where the position fits, the open slots get the best 도감 cards); the chosen
// one is previewed - lineup on a pitch, the rating before -> after, which cards come in - and applied
// only on confirm. A formation the 도감 cannot fill shows logic's reason ("도감에 미드필더 카드가 없어요").
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// 미션 (missions + achievements)
// ---------------------------------------------------------------------------

function misRowHTML(m, kind) {
  const target = Math.max(1, num(m.target, 1));
  const prog = clamp(num(m.prog), 0, target);
  const p = pct(prog, target);
  const can = !!m.done && !m.claimed;
  const attr = kind === 'm' ? 'data-claim-m' : 'data-claim-a';
  const state = m.claimed ? 'is-claimed' : m.done ? 'is-done' : '';
  const label = m.claimed ? '받음' : m.done ? '받기' : '진행 중';
  // an achievement may give items and a 칭호 instead of coins (DEC-0014: the 베스트 VII goals past 95)
  const r = rewardOf(m, kind !== 'm');
  const items = !!(r.mom || r.pick || r.title);
  const words = kind === 'm' ? `${fmt(r.coins)} 코인` : rewardText(m).replace(/^\+/, '');
  return `<li class="mt-mis ${state}${items ? ' has-items' : ''}">
    <span class="mt-mis-ic" aria-hidden="true">${ico(m.claimed ? 'check' : kind === 'm' ? 'mission' : 'trophy', 22)}</span>
    <div class="mt-mis-body">
      <p class="mt-mis-text">${esc(m.text)}</p>
      <div class="mt-mis-prog"><span class="mt-meter" aria-hidden="true"><i style="width:${p}%"></i></span><span class="mt-mis-n">${fmt(prog)} / ${fmt(target)}</span></div>
    </div>
    <div class="mt-mis-side">
      <span class="mt-mis-rw">${items || !r.coins ? rewardHTML(r) || esc(rewardText(m, kind !== 'm')) : coin(r.coins)}</span>
      <button type="button" class="btn ${can ? 'btn-primary' : 'btn-ghost'} btn-sm mt-claim" ${attr}="${esc(m.id)}"${can ? '' : ' disabled'} aria-label="${esc(m.text)} 보상 ${esc(words)} ${label}">${m.claimed ? ico('check', 16) : ''}<span>${label}</span></button>
    </div>
  </li>`;
}

function claimAll(app) {
  const got = [];
  const gotM = [];
  for (const m of logic.missionsToday(app.save, app.now()) || []) {
    if (m.done && !m.claimed) {
      const r = logic.claimMission(app.save, m.id, app.now());
      if (r && r.ok) gotM.push(m);
    }
  }
  for (const a of logic.achievementList(app.save) || []) {
    if (a.done && !a.claimed) {
      const r = logic.claimAchievement(app.save, a.id);
      if (r && r.ok) got.push(a);
    }
  }
  const n = got.length + gotM.length;
  if (n) {
    const sum = rewardSum(got);
    sum.coins += rewardSum(gotM, false).coins;
    sfx(app, sum.coins ? 'coin' : 'buy');
    app.commit();
    const words = rewardWords(Object.assign({}, sum, { titles: [] }), false);
    app.toast(words ? `보상 ${n}개 · ${words}을 받았어요` : `보상 ${n}개를 받았어요`, { kind: 'good', icon: sum.coins ? 'coin' : 'trophy' });
    for (const t of sum.titles) {
      sfx(app, 'fanfare');
      app.toast(`칭호 획득! ${t}`, { kind: 'good', icon: ico('crown', 20) });
    }
  }
}

function missionsRender(root, params, app) {
  const now = app.now();
  const ms = logic.missionsToday(app.save, now) || [];
  const ach = logic.achievementList(app.save) || [];
  const ds = logic.dailyStatus(app.save, now) || {};
  const readyM = ms.filter((m) => m.done && !m.claimed);
  const readyA = ach.filter((a) => a.done && !a.claimed);
  const ready = [...readyM, ...readyA];
  const readySum = rewardSum(readyA);
  readySum.coins += rewardSum(readyM, false).coins;
  const msDone = ms.filter((m) => m.done).length;
  const achDone = ach.filter((a) => a.done || a.claimed).length; // reached, its reward taken or not
  const title = titleOf(app);

  const el = mount(root, 'mt-missions', `
    ${headHTML('미션', 'MISSIONS')}
    <section class="mt-paper mt-mis-band" aria-label="받을 보상">
      <span class="mt-paper-tag">받을 보상</span>
      <div class="mt-paper-body">
        ${ready.length ? `<p class="mt-ready"><b class="mt-ready-n">${ready.length}</b><span>개</span><span class="mt-ready-c">${rewardHTML(readySum, true)}</span></p>
          <button type="button" class="btn btn-dark mt-claim-all" data-act="claim-all">${ico('check', 18)}<span>모두 받기</span></button>`
        : `<p class="mt-ready is-none">지금 받을 보상은 없어요 <span class="mt-dim-ink">미션을 깨면 여기서 받아요</span></p>`}
      </div>
    </section>
    <div class="mt-daily-row${ds.canClaim ? ' is-ready' : ''}">
      <span class="mt-daily-ic" aria-hidden="true">${ico('calendar', 24)}</span>
      <p class="mt-daily-t">${ds.canClaim ? `<b>출석 보상 ${num(ds.day, 1)}일째</b> <span class="mt-daily-c">${coin(num(ds.reward))}</span>` : `<b>오늘 출석 완료</b> <span class="mt-dim">연속 ${num(ds.streak)}일</span>`}</p>
      <button type="button" class="btn ${ds.canClaim ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="daily">${ds.canClaim ? '받으러 가기' : '출석 보기'}</button>
    </div>
    <div class="mt-mis-cols">
      <section class="mt-sec" aria-labelledby="mt-daily-h">
        ${secHead('오늘의 미션', 'DAILY', 'mt-daily-h')}
        <p class="mt-sub"><span class="mt-slant mt-slant-sm"><span>${msDone} / ${ms.length} 완료</span></span> <span class="mt-dim">새 미션까지 ${esc(untilMidnight(now))}</span></p>
        <ul class="mt-mis-list">${ms.map((m) => misRowHTML(m, 'm')).join('')}</ul>
      </section>
      <section class="mt-sec" aria-labelledby="mt-ach-h">
        ${secHead('업적', 'ACHIEVEMENTS', 'mt-ach-h')}
        <p class="mt-sub"><span class="mt-slant mt-slant-sm"><span>${achDone} / ${ach.length} 달성</span></span> <span class="mt-dim">업적 보상은 한 번씩 받아요</span>${titleBadge(title, 'mt-mis-title')}</p>
        <ul class="mt-mis-list">${ach.map((a) => misRowHTML(a, 'a')).join('')}</ul>
      </section>
    </div>`);

  const redraw = () => rerender(root, el, () => missionsRender(root, params, app));
  bind(root, el, {
    app,
    click(e) {
      const m = e.target.closest('[data-claim-m]');
      if (m && !m.disabled) {
        const r = logic.claimMission(app.save, m.dataset.claimM, app.now());
        if (r && r.ok) {
          sfx(app, 'coin');
          app.commit();
          app.toast(`미션 보상 +${fmt(num(r.reward))} 코인`, { kind: 'good', icon: 'coin' });
        } else {
          sfx(app, 'error');
          app.toast(r?.reason || '아직 받을 수 없어요', { kind: 'bad' });
        }
        redraw();
        return;
      }
      const a = e.target.closest('[data-claim-a]');
      if (a && !a.disabled) {
        const row = (logic.achievementList(app.save) || []).find((x) => x && x.id === a.dataset.claimA);
        const r = logic.claimAchievement(app.save, a.dataset.claimA);
        if (r && r.ok) {
          // coins, MOM 티켓 / 카드 선택권 and a 칭호 (DEC-0014): the row says what it gave
          const sum = rewardSum(row ? [row] : []);
          if (!row) sum.coins = whole(r.reward);
          sfx(app, sum.coins ? 'coin' : 'buy');
          app.commit();
          rewardToasts(app, '업적 보상', sum);
        } else {
          sfx(app, 'error');
          app.toast(r?.reason || '아직 받을 수 없어요', { kind: 'bad' });
        }
        redraw();
        return;
      }
      const act = e.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'claim-all') {
        claimAll(app);
        redraw();
      } else if (act.dataset.act === 'daily') {
        sfx(app, 'click');
        Promise.resolve(modals.daily(app)).finally(redraw);
      }
    },
  });
}

// ---------------------------------------------------------------------------
// Modals
// ---------------------------------------------------------------------------

function dailyModal(app) {
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-daily';
  const draw = () => {
    const st = logic.dailyStatus(app.save, app.now()) || {};
    const rewards = Array.isArray(logic.DAILY_REWARDS) ? logic.DAILY_REWARDS : [];
    const day = clamp(num(st.day, 1), 1, rewards.length || 7);
    const doneUpTo = st.canClaim ? day - 1 : day;
    node.innerHTML = `
      <p class="mt-daily-lead">${st.canClaim
    ? `<b class="mt-green">${day}일째</b> 출석 보상을 받을 수 있어요`
    : '오늘 출석 보상을 받았어요. 내일 또 만나요'}</p>
      <ol class="mt-strip" aria-label="7일 출석 보상">${rewards.map((r, i) => {
    const d = i + 1;
    const state = d <= doneUpTo ? (d === day && !st.canClaim ? 'is-today is-done' : 'is-done') : (d === day && st.canClaim ? 'is-today' : '');
    const label = `${d}일째 ${fmt(r)} 코인${d <= doneUpTo ? ' 받음' : d === day && st.canClaim ? ' 오늘' : ''}`;
    return `<li class="mt-day ${state}${d === rewards.length ? ' is-big' : ''}" aria-label="${esc(label)}">
          <span class="mt-day-d">DAY ${d}</span>
          <span class="mt-day-ic">${ico(d <= doneUpTo ? 'check' : 'coin', d === rewards.length ? 30 : 24)}</span>
          <b class="mt-day-r">${fmt(r)}</b>
        </li>`;
  }).join('')}</ol>
      <p class="mt-daily-streak"><span class="mt-slant mt-slant-sm"><span>연속 ${num(st.streak)}일째</span></span> <span class="mt-dim">7일을 채우면 다시 1일째 · 하루를 거르면 1일째로</span></p>
      <button type="button" id="daily-claim" class="btn ${st.canClaim ? 'btn-primary' : 'btn-ghost'} btn-lg btn-block"${st.canClaim ? '' : ' disabled'}>
        ${st.canClaim ? `<span>받기</span> ${coin(num(st.reward))}` : '<span>내일 다시 받을 수 있어요</span>'}
      </button>`;
  };
  draw();
  node.onclick = (e) => {
    const b = e.target.closest('#daily-claim');
    if (!b || b.disabled) return;
    const r = logic.claimDaily(app.save, app.now());
    if (r && r.ok) {
      sfx(app, 'coin');
      app.commit();
      app.toast(`출석 보상 ${num(r.day, 1)}일째 · ${fmt(num(r.reward))} 코인`, { kind: 'good', icon: 'coin' });
    } else {
      sfx(app, 'error');
    }
    draw();
    const nb = node.querySelector('#daily-claim');
    if (nb) nb.focus({ preventScroll: true });
  };
  return app.dialog({ title: '출석 보상', en: 'DAILY', body: node, actions: [{ label: '닫기', kind: 'ghost', value: 'close' }] });
}

function codesModal(app) {
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-codes';
  const usedHTML = () => {
    const used = Array.isArray(app.save.codes) ? app.save.codes : [];
    return used.length
      ? `<p class="mt-codes-used"><span class="mt-dim">사용한 코드</span> ${used.map((c) => `<span class="chip mt-chip">${esc(c)}</span>`).join(' ')}</p>`
      : '';
  };
  node.innerHTML = `
    <p class="mt-codes-hint">처음이라면 <b class="mt-green">LABCUP</b>을 입력해 보세요</p>
    <div class="mt-codes-row">
      <label class="mt-sr" for="code-input">쿠폰 코드</label>
      <input id="code-input" class="mt-input mt-code-in" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" placeholder="코드 입력" enterkeyhint="done" autofocus>
      <button type="button" id="code-go" class="btn btn-primary">입력</button>
    </div>
    <p class="mt-codes-msg" id="mt-code-msg" role="status" aria-live="polite"></p>
    <div class="mt-codes-usedwrap">${usedHTML()}</div>`;
  const input = node.querySelector('#code-input');
  const msg = node.querySelector('#mt-code-msg');
  const submit = () => {
    const raw = input.value;
    if (!raw.trim()) {
      msg.className = 'mt-codes-msg is-bad';
      msg.textContent = '코드를 입력해 주세요';
      input.focus();
      return;
    }
    const r = logic.redeemCode(app.save, raw) || { ok: false, msg: '없는 코드예요' };
    msg.className = `mt-codes-msg ${r.ok ? 'is-good' : 'is-bad'}`;
    msg.textContent = r.msg || (r.ok ? '코드를 사용했어요' : '없는 코드예요');
    if (r.ok) {
      sfx(app, 'coin');
      app.commit();
      app.toast(r.msg || '코드를 사용했어요', { kind: 'good', icon: 'code' });
      input.value = '';
      node.querySelector('.mt-codes-usedwrap').innerHTML = usedHTML();
    } else {
      sfx(app, 'error');
      input.select();
    }
  };
  node.onclick = (e) => {
    if (e.target.closest('#code-go')) submit();
  };
  node.onkeydown = (e) => {
    if (e.key === 'Enter' && e.target === input) {
      e.preventDefault();
      submit();
    }
  };
  whenAttached(node, () => {
    try { input.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
  });
  return app.dialog({ title: '쿠폰 코드', en: 'CODE', body: node, actions: [{ label: '닫기', kind: 'ghost', value: 'close' }] });
}

/** "강화 카드: ★1 3% · ..." under a pack's odds (pillar P3: no hidden odds); '' where packs give none. */
function packStarsLine() {
  const odds = Array.isArray(logic.PACK_STAR_ODDS) ? logic.PACK_STAR_ODDS : [];
  if (!odds.length) return '';
  const pct = (p) => `${Math.round(p * 10000) / 100}%`;
  return `<p class="mt-odds-desc mt-pkstars" id="mt-pkstars"><b>강화 카드</b> · 카드 한 장마다 ${odds.map((p, i) => `★${i + 1} ${pct(p)}`).join(' · ')}</p>`;
}

const ODDS_MODES = [
  { id: 'base', name: '기본' },
  { id: 'charm', name: '행운 부적' },
  { id: 'mom', name: 'MOM 티켓' },
];

function oddsDesc(app, mode) {
  const sq = app.db.squads;
  if (mode === 'charm') return '행운 부적: 강한 스쿼드 확률 상승 · 드래프트마다 1개 사용';
  if (mode === 'mom') return `MOM 티켓: MOM이 나온 경기 스쿼드 ${sq.filter((s) => s.mom).length}개 중 하나 · 카드 4장 중 1장은 그 경기 MOM 카드 100%`;
  return `기본 스핀: ${sq.length}개 스쿼드(연구실 × 에디션) 동일 확률`;
}

function oddsModal(app, mode = 'base') {
  let cur = ODDS_MODES.some((m) => m.id === mode) ? mode : 'base';
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-odds';
  const segHTML = ODDS_MODES.map((m) => `<label class="mt-seg-opt"><input type="radio" name="odds-mode" id="odds-${m.id}" value="${m.id}"${m.id === cur ? ' checked' : ''}><span>${esc(m.name)}</span></label>`).join('');
  node.innerHTML = `
    <div class="seg mt-seg" role="radiogroup" aria-label="스핀 종류">${segHTML}</div>
    <p class="mt-odds-desc" id="mt-odds-desc"></p>
    <ul class="mt-odds-bars" id="mt-odds-bars" aria-live="polite"></ul>
    <div class="mt-odds-lg" id="mt-odds-lg" hidden></div>
    <button type="button" class="btn btn-ghost btn-block mt-odds-packs" data-act="pack-odds">${ico('pack', 20)}<span>카드 팩 확률 보기</span></button>`;
  const draw = () => {
    let rows = [];
    let luck = 1;
    try { luck = typeof logic.draftLuck === 'function' ? num(logic.draftLuck(app.save)) || 1 : 1; } catch (err) { luck = 1; }
    // MOM 티켓: the grade of the MOM card the ticket always gives; the other three cards are shown under it
    const momMode = cur === 'mom';
    let restRows = [];
    try {
      // with the player's 리그 보너스 (logic.draftLuck), so the table is what this player's spins really give
      rows = logic.oddsTable(momMode ? 'momCard' : cur, luck) || [];
      if (momMode) restRows = logic.oddsTable('momRest', luck) || [];
    } catch (err) {
      console.error(err);
    }
    const sum = rows.reduce((s, r) => s + num(r.p), 0);
    const scale = sum > 1.5 ? 1 : 100; // accept p as a fraction or as a percentage
    const byTier = Object.fromEntries(rows.map((r) => [r.tier, Number.isFinite(r.pct) ? r.pct : num(r.p) * scale]));
    node.querySelector('#mt-odds-desc').textContent = oddsDesc(app, cur) + (luck > 1 ? ` · 내 리그 보너스: 에이스 이상 ×${luck}` : '');
    const rowOf = (t, v) => `<li class="mt-odds-row${v <= 0 ? ' is-zero' : ''}">
        <span class="mt-odds-t">${ui.tierBadgeHTML(t.id)}<span class="mt-odds-r">${t.min}–${t.max}</span></span>
        <span class="mt-odds-bar" aria-hidden="true"><i style="width:${clamp(v, 0, 100)}%"></i></span>
        <b class="mt-odds-p">${v.toFixed(1)}%</b>
      </li>`;
    const sure = momMode ? `<li class="mt-odds-row is-sure" id="mt-odds-mom">
        <span class="mt-odds-t"><b class="mt-odds-mom">MOM 카드</b><span class="mt-odds-r">4장 중 1장</span></span>
        <span class="mt-odds-bar" aria-hidden="true"><i style="width:100%"></i></span>
        <b class="mt-odds-p">100%</b>
      </li>
      <li class="mt-odds-sub">MOM 카드의 등급</li>` : '';
    const restPct = Object.fromEntries(restRows.map((r) => [r.tier, Number.isFinite(r.pct) ? r.pct : num(r.p) * 100]));
    const rest = momMode ? `<li class="mt-odds-sub" id="mt-odds-rest">나머지 3장의 등급</li>${TIERS.slice().reverse().map((t) => rowOf(t, restPct[t.id] || 0)).join('')}` : '';
    node.querySelector('#mt-odds-bars').innerHTML = sure + TIERS.slice().reverse().map((t) => {
      const v = byTier[t.id] || 0;
      return `<li class="mt-odds-row${v <= 0 ? ' is-zero' : ''}">
        <span class="mt-odds-t">${ui.tierBadgeHTML(t.id)}<span class="mt-odds-r">${t.min}–${t.max}</span></span>
        <span class="mt-odds-bar" aria-hidden="true"><i style="width:${clamp(v, 0, 100)}%"></i></span>
        <b class="mt-odds-p">${v.toFixed(1)}%</b>
      </li>`;
    }).join('') + rest;
    // every league's 리그 보너스 beside the table, mine marked (the user's "티어 따라 확률 좋아지는데 옆에 티어 각각
    // 표시하게", 2026-12-21): the factor on 에이스 or better, and what it makes of this table
    const lg = node.querySelector('#mt-odds-lg');
    if (lg) {
      let list = [];
      try {
        const table = Array.isArray(logic.DRAFT_LUCK) ? logic.DRAFT_LUCK : [];
        let myLv = 0;
        try { myLv = num(league.leagueInfo(app.save).lv); } catch (err) { myLv = 0; }
        if (!momMode && table.length > 1) {
          list = LEAGUE_LIST.map((d) => {
            const k = num(table[d.lv]) || 1;
            const rs = logic.oddsTable(cur, k) || [];
            const high = rs.filter((r) => r.tier === 'ace' || r.tier === 'star' || r.tier === 'leg').reduce((a, r) => a + (Number.isFinite(r.pct) ? r.pct : num(r.p) * 100), 0);
            return { name: d.name, k, high, me: d.lv === myLv };
          });
        }
      } catch (err) { console.error(err); list = []; }
      lg.hidden = !list.length;
      lg.innerHTML = list.length ? `<p class="mt-odds-lg-h"><b>리그 보너스</b><span>에이스 이상이 나올 확률</span></p>
        <ul class="mt-odds-lgs">${list.map((x) => `<li class="${x.me ? 'is-me' : ''}"><b>${esc(x.name)}</b><span>×${esc(x.k)}</span><em>${x.high.toFixed(1)}%</em>${x.me ? '<i>내 리그</i>' : ''}</li>`).join('')}</ul>` : '';
    }
  };
  draw();
  node.onchange = (e) => {
    if (e.target.name === 'odds-mode' && e.target.checked) {
      cur = e.target.value;
      sfx(app, 'click');
      draw();
    }
  };
  node.onclick = (e) => {
    if (!e.target.closest('[data-act="pack-odds"]')) return;
    sfx(app, 'click');
    packOddsModal(app, 1);
  };
  return app.dialog({ title: '확률표', en: 'ODDS', body: node, actions: [{ label: '닫기', kind: 'ghost', value: 'close' }] });
}

/** "12.3%", "<0.1%" for a tiny non-zero chance (p in 0..1, one decimal like oddsTable). */
function oddsPct(p) {
  const v = num(p) * 100;
  if (!(v > 0)) return '0%';
  if (v < 0.05) return '<0.1%';
  return `${v.toFixed(1)}%`;
}

/**
 * 카드 팩 확률 (pillar P3: no hidden odds): for one of the 5 graded packs (segmented 루키 … 레전드),
 * the grade odds of the guaranteed card ("확정 1장") and of each of the other two ("나머지 2장"),
 * from logic.packOdds. Grades that never come out of that pack are left out.
 */
function packOddsModal(app, grade = 1) {
  const packs = (Array.isArray(logic.SHOP_ITEMS) ? logic.SHOP_ITEMS : []).filter((it) => it.pack);
  let cur = clamp(Math.round(num(grade, 1)) || 1, 1, Math.max(1, packs.length));
  const node = document.createElement('div');
  node.className = 'mt-dlg mt-odds mt-pkodds';
  const short = (it) => String(it.name || '').replace(/\s*팩$/, '');
  const segHTML = packs.map((it) => `<label class="mt-seg-opt"><input type="radio" name="pack-odds" id="pack-odds-${esc(it.pack)}" value="${esc(it.pack)}"${it.pack === cur ? ' checked' : ''}><span>${esc(short(it))}</span></label>`).join('');
  node.innerHTML = `
    <div class="seg mt-seg mt-pkodds-seg" role="radiogroup" aria-label="카드 팩">${segHTML}</div>
    <div class="mt-pkodds-body" id="mt-pkodds-body" aria-live="polite"></div>
    <p class="mt-note">한 팩에 같은 카드는 한 장만 · 뽑은 카드는 모두 도감에, 있는 카드는 사본으로 추가</p>
    <p class="mt-note">${esc(FUN_LINE)}</p>`;
  const draw = () => {
    const it = packs.find((x) => x.pack === cur) || packs[0];
    let odds = null;
    try {
      odds = typeof logic.packOdds === 'function' ? logic.packOdds(cur) : null;
    } catch (err) {
      console.error(err);
    }
    const body = node.querySelector('#mt-pkodds-body');
    if (!body) return;
    if (!it || !odds || !Array.isArray(odds.guaranteed) || !Array.isArray(odds.others)) {
      body.innerHTML = '<p class="mt-empty-d">확률을 불러오지 못했어요.</p>';
      return;
    }
    const byTier = (rows) => Object.fromEntries(rows.map((r) => [r.tier, num(r.p)]));
    const g = byTier(odds.guaranteed);
    const o = byTier(odds.others);
    const rows = TIERS.slice().reverse().filter((t) => (g[t.id] || 0) > 0 || (o[t.id] || 0) > 0);
    const cell = (p) => (p > 0
      ? `<b class="mt-pkodds-p">${esc(oddsPct(p))}</b>`
      : '<b class="mt-pkodds-p is-zero" aria-hidden="true">–</b><span class="mt-sr">0%</span>');
    body.innerHTML = `
      <p class="mt-odds-desc mt-pkodds-desc"><b>${esc(it.name)}</b> · ${coin(it.price)}<br>${esc(it.desc)}</p>
      ${packStarsLine()}
      <table class="mt-pkodds-t">
        <caption class="mt-sr">${esc(it.name)} 등급별 확률</caption>
        <thead><tr><th scope="col">등급</th><th scope="col">확정 1장</th><th scope="col">나머지 2장</th></tr></thead>
        <tbody>${rows.map((t) => `<tr>
          <th scope="row"><span class="mt-odds-t">${ui.tierBadgeHTML(t.id)}<span class="mt-odds-r">${t.min}–${t.max}</span></span></th>
          <td>${cell(g[t.id] || 0)}</td>
          <td>${cell(o[t.id] || 0)}</td>
        </tr>`).join('')}</tbody>
      </table>
      <p class="mt-odds-foot">확정 1장은 팩 이름의 등급 이상으로 나오는 카드, 나머지 2장은 다른 두 장 각각이 그 등급일 확률이에요.</p>`;
  };
  draw();
  node.onchange = (e) => {
    if (e.target.name === 'pack-odds' && e.target.checked) {
      cur = Number(e.target.value) || 1;
      sfx(app, 'click');
      draw();
    }
  };
  return app.dialog({ title: '카드 팩 확률', en: 'PACK ODDS', body: node, actions: [{ label: '닫기', kind: 'ghost', value: 'close' }] });
}

// ---------------------------------------------------------------------------
// 베스트 VII (its own screen, from the lobby tile): the band with the swap dialog, then the 도감 that
// feeds it (the 도감 is the permanent collection: counts by position, how many slots a 도감 card
// could raise right now, and the way to the 도감 and the shop).
// ---------------------------------------------------------------------------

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

export const shopView = { id: 'shop', render: shopRender };
export const recordsView = { id: 'records', render: recordsRender };
export const missionsView = { id: 'missions', render: missionsRender };
export const bestxiView = { id: 'bestxi', render: bestxiRender };

export const modals = {
  daily(app) {
    return dailyModal(app);
  },
  codes(app) {
    return codesModal(app);
  },
  odds(app, mode = 'base') {
    return oddsModal(app, mode);
  },
  /** 카드 팩 확률 for grade 1..5 (루키 팩 … 레전드 팩). */
  packOdds(app, grade = 1) {
    return packOddsModal(app, grade);
  },
  card(app, cardId) {
    return openCardModal(app, cardId);
  },
};
