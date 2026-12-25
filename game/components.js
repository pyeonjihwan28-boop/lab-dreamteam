// components.js - HTML string builders for cards, mini cards, the pitch and small chips.
// Styles live in components.css. Every dynamic string goes through esc().
// 선수 강화 (2026-12-18): starsHTML draws the 5 star slots (ENH_MAX) with n filled; cardHTML /
// miniCardHTML / pitchHTML take the enhancement to show ({ level, ovr, base }) from the caller (meta.js
// and cup.js ask logic.js) and then show the enhanced OVR (3 digits fit at every size) with the stars.

import { buildDB, LAB, TIERS, FORMATIONS, POS_NAME } from './data.js';
import { styleLogosHTML } from './playstyle.js';
import { poseSVG, silhouetteSVG, cardBackSVG, emblemSVG, icon, pitchSVG } from './art.js';
import { ENH_MAX } from './logic.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape & < > " ' for HTML text and attribute values. null/undefined -> ''. */
export function esc(s) {
  return s == null ? '' : String(s).replace(/[&<>"']/g, (c) => ESC[c]);
}

const NF = new Intl.NumberFormat('ko-KR');

/** ko-KR number formatting (1,234). Non-numbers -> 0. */
export function fmt(n) {
  const v = Number(n);
  return NF.format(Number.isFinite(v) ? v : 0);
}

/** Coin icon + formatted number. */
export function coinHTML(amount) {
  return `<span class="coin">${icon('coin', { size: 18 })}<span class="coin-n">${fmt(amount)}</span></span>`;
}

// Glyphs art.js does not draw (DEC-0014, 2026-12-18), in art.icon's style (24 grid, currentColor, 2.2
// stroke): 'pick' = 카드 선택권 (a card picked from a stack, with a check), 'crown' = a 칭호, 'formation' =
// seven players on a tactics board (the 베스트 VII 포메이션 바꾸기).
const EXTRA_ICONS = {
  pick: '<path d="M4.6 16.6V5.4a2 2 0 0 1 2-2h7.6"/><rect x="8" y="6.6" width="11.6" height="14.4" rx="2" fill="currentColor" fill-opacity=".18"/><path d="M10.9 13.9l2.2 2.3 3.7-4.4" stroke-width="2"/>',
  crown: '<path d="M3.6 8.4l4.4 3.8L12 5l4 7.2 4.4-3.8-1.7 9.4H5.3z" fill="currentColor" fill-opacity=".25"/><path d="M5.4 21h13.2"/>',
  // 우편함 and 채팅 (2026-12-20)
  mail: '<rect x="3" y="5.4" width="18" height="13.2" rx="2.2"/><path d="M3.8 7.4l8.2 6 8.2-6"/>',
  chat: '<path d="M4 5.6h16a1.6 1.6 0 0 1 1.6 1.6v8.2a1.6 1.6 0 0 1-1.6 1.6h-7.2L8 20.6V17H4a1.6 1.6 0 0 1-1.6-1.6V7.2A1.6 1.6 0 0 1 4 5.6z"/><path d="M7.6 10h8.8M7.6 13h5.4"/>',
  music: '<path d="M9 17.6V6.2l10-2v11.2"/><circle cx="6.6" cy="17.6" r="2.4" fill="currentColor" fill-opacity=".25"/><circle cx="16.6" cy="15.4" r="2.4" fill="currentColor" fill-opacity=".25"/>',
  formation: '<rect x="2.6" y="2.6" width="18.8" height="18.8" rx="2.4" stroke-width="1.6" stroke-opacity=".6"/><g fill="currentColor" stroke="none"><circle cx="12" cy="6.4" r="1.9"/><circle cx="8" cy="11" r="1.9"/><circle cx="16" cy="11" r="1.9"/><circle cx="6.4" cy="15.6" r="1.9"/><circle cx="12" cy="15.6" r="1.9"/><circle cx="17.6" cy="15.6" r="1.9"/><circle cx="12" cy="19.4" r="1.7"/></g>',
};

/**
 * art.icon plus EXTRA_ICONS ('pick', 'crown', 'formation', 'mail', 'chat', 'music'); same markup (svg.icon.icon-<name>,
 * aria-hidden), so it can stand in for art.icon anywhere (the header chips, meta.js).
 */
export function iconHTML(name, o = {}) {
  const size = Number.isFinite(Number(o && o.size)) ? Number(o.size) : 24;
  if (Object.prototype.hasOwnProperty.call(EXTRA_ICONS, name)) {
    return `<svg class="icon icon-${name}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${EXTRA_ICONS[name]}</svg>`;
  }
  return icon(name, { size });
}

/**
 * An earned 칭호 (DEC-0014: "정점의 감독" for 베스트 VII 평점 119) as a badge: a black slanted tab, gold
 * crown and type ("칭호 정점의 감독"). '' without a title. o.cls extra classes (the 베스트 VII band, the
 * lobby tile, 미션).
 */
export function titleBadgeHTML(title, o = {}) {
  const t = title == null ? '' : String(title).trim();
  if (!t) return '';
  const cls = o && o.cls ? ` ${esc(o.cls)}` : '';
  return `<span class="title-badge${cls}"><span class="title-badge-ic" aria-hidden="true">${iconHTML('crown', { size: 18 })}</span>`
    + `<span class="title-badge-k">칭호</span><span class="title-badge-t">${esc(t)}</span></span>`;
}

const TIER = Object.fromEntries(TIERS.map((t) => [t.id, t]));
const SIZES = ['xs', 'sm', 'md', 'lg'];
const STATES = ['disabled', 'selected', 'new'];
const RESULT_CLS = { W: 'w', D: 'd', L: 'l' };

/** Small slanted label in the tier's colours ("레전드"). */
export function tierBadgeHTML(tierId) {
  const t = TIER[tierId];
  if (!t) return '';
  return `<span class="tier-badge tier-badge--${t.id}">${esc(t.name)}</span>`;
}

/** Lab emblem + short lab name. */
export function labChipHTML(labCode) {
  const lab = LAB[labCode];
  const name = lab ? lab.short : labCode;
  return `<span class="lab-chip">${emblemSVG(labCode, { size: 22 })}<span class="lab-chip-name">${esc(name)}</span></span>`;
}

function squadOf(card) {
  try {
    return buildDB().squadById[card.squad] || null;
  } catch (e) {
    return null;
  }
}

/**
 * The 5 star slots of 선수 강화 (ENH_MAX), `level` of them filled ("별로 표시", the user's request of
 * 2026-12-18). o.cls extra classes; o.label the accessible name (default "강화 n단계 (최대 5단계)"), or
 * false when the context already says it (then aria-hidden).
 */
export function starsHTML(level, o = {}) {
  o = o || {};
  const n = Math.max(0, Math.min(ENH_MAX, Math.floor(Number(level)) || 0));
  let slots = '';
  for (let i = 0; i < ENH_MAX; i++) slots += i < n ? '<i class="is-on"></i>' : '<i></i>';
  const a11y = o.label === false
    ? ' aria-hidden="true"'
    : ` role="img" aria-label="${esc(o.label || `강화 ${n}단계 (최대 ${ENH_MAX}단계)`)}"`;
  return `<span class="stars${o.cls ? ` ${esc(o.cls)}` : ''}" data-level="${n}"${a11y}>${slots}</span>`;
}

/**
 * The enhancement a card shows, normalised: { level 0..ENH_MAX, ovr, base, plus, always } or null when
 * there is nothing to show (no stars; `always` = show the empty slots too, the card detail).
 */
function enhView(card, e) {
  if (!card || !e || typeof e !== 'object') return null;
  const level = Math.max(0, Math.min(ENH_MAX, Math.floor(Number(e.level)) || 0));
  const base = Number.isFinite(Number(e.base)) && e.base !== null && e.base !== '' ? Number(e.base) : Number(card.ovr) || 0;
  const ovr = level && Number.isFinite(Number(e.ovr)) && e.ovr !== null && e.ovr !== '' ? Number(e.ovr) : base;
  const always = e.always === true;
  if (!level && !always) return null;
  return { level, base, ovr, plus: Math.max(0, ovr - base), always };
}

/** "강화 3단계, OVR 106 (기본 91)" for aria-labels. */
const enhSay = (v) => `강화 ${v.level}단계, OVR ${v.ovr} (기본 ${v.base})`;

function cardLabel(card, owned, back, badge, enh) {
  if (back) return '카드 뒷면';
  const lab = LAB[card.lab];
  const labName = lab ? lab.name : card.lab || '';
  let s;
  const v = (x) => (x == null ? '' : x);
  if (owned && enh && enh.level) {
    // an enhanced card says its stars and both OVRs instead of a leading number
    const t = TIER[card.tier];
    s = `${t ? t.name : ''} ${v(card.pos)} ${v(card.name)}, ${labName} ${v(card.label)}${card.mom ? ' MOM' : ''}, ${enhSay(enh)}`;
  } else if (owned) {
    const t = TIER[card.tier];
    s = `${v(card.ovr)} ${t ? t.name : ''} ${v(card.pos)} ${v(card.name)}, ${labName} ${v(card.label)}${card.mom ? ' MOM' : ''}`;
  } else {
    s = `미보유 카드, ${v(card.pos)} ${POS_NAME[card.pos] || ''}, ${labName} ${v(card.label)}`;
  }
  if (badge) s += `, ${badge}`;
  return s.replace(/\s+/g, ' ').replace(/\s+,/g, ',').replace(/^[\s,]+|[\s,]+$/g, '');
}

function badgeHTML(badge) {
  if (!badge) return '';
  const isNew = badge === 'NEW';
  return `<span class="card-badge${isNew ? ' card-badge--new' : ''}">${esc(badge)}</span>`;
}

function bandHTML(card, size, owned) {
  const sq = owned ? squadOf(card) : null;
  const res = sq && sq.resultText ? `<span class="card-res card-res--${RESULT_CLS[sq.result] || 'd'}">${esc(sq.resultText)}</span>` : '';
  const slashes = size === 'lg' ? '<span class="card-sl" aria-hidden="true">///</span>' : '';
  return `<span class="card-band">${slashes}<span class="card-ed">${esc(card.label || '')}</span>${res}</span>`;
}

/** The star row on a card (in the foot, above the name): the stars, then "+15" when there is room. */
function cardStarsHTML(enh) {
  if (!enh) return '';
  return `<span class="card-stars" aria-hidden="true">${starsHTML(enh.level, { label: false })}`
    + `${enh.plus ? `<span class="card-plus">+${esc(enh.plus)}</span>` : ''}</span>`;
}

function frontFace(card, size, badge, enh) {
  const mom = card.mom ? '<span class="card-mom">MOM</span>' : '';
  const posk = size === 'lg' ? `<span class="card-posk">${esc(POS_NAME[card.pos] || '')}</span>` : '';
  const ovr = enh ? enh.ovr : card.ovr;
  return '<span class="card-face card-front">'
    + `<span class="card-art">${poseSVG(card, { man: size === 'lg' || size === 'md' ? 'big' : 'small' })}</span>`
    + '<span class="card-top">'
    + `<span class="card-ovrbox"><span class="card-ovr">${esc(ovr)}</span></span>`
    + `<span class="card-posbox"><span class="card-pos">${esc(card.pos)}</span>${posk}${mom}${styleLogosHTML(card, 'card-styles')}</span>`
    + '</span>'
    + '<span class="card-foot">'
    + cardStarsHTML(enh)
    + `<span class="card-name-row"><span class="card-name">${esc(card.name)}</span><span class="card-em">${emblemSVG(card.lab, { size: 20 })}</span></span>`
    + bandHTML(card, size, true)
    + '</span>'
    + badgeHTML(badge)
    + '</span>';
}

function unownedFace(card, size, badge) {
  return '<span class="card-face card-front">'
    + `<span class="card-art">${silhouetteSVG()}</span>`
    + '<span class="card-top">'
    + '<span class="card-ovrbox"><span class="card-ovr">?</span></span>'
    + `<span class="card-posbox"><span class="card-pos">${esc(card.pos)}</span>${size === 'lg' ? `<span class="card-posk">${esc(POS_NAME[card.pos] || '')}</span>` : ''}</span>`
    + '</span>'
    + '<span class="card-foot">'
    + `<span class="card-name-row"><span class="card-em">${emblemSVG(card.lab, { size: 20 })}</span></span>`
    + bandHTML(card, size, false)
    + '</span>'
    + badgeHTML(badge)
    + '</span>';
}

const backFace = () => `<span class="card-face card-back">${cardBackSVG()}</span>`;

/**
 * A player card (SPEC 4.3). Fills its container's width (aspect-ratio 5/7).
 * o.size 'xs'|'sm'|'md'|'lg', o.owned, o.back, o.state ''|'disabled'|'selected'|'new',
 * o.badge, o.button, o.cls, o.flip (face-down until the root gets 'is-revealed').
 * o.enh { level, ovr, base, always? } (선수 강화, owned cards): with stars the card shows the enhanced
 * OVR, the 5 star slots and "+n", and says "강화 n단계, OVR x (기본 y)"; `always` shows the empty slots
 * of a card without stars too (the card detail). The tier (card style) stays the base one.
 */
export function cardHTML(card, o = {}) {
  o = o || {};
  const c = card || {};
  const size = SIZES.includes(o.size) ? o.size : 'md';
  const owned = o.owned !== false;
  const back = !!o.back || !card; // a missing card renders as a neutral card back
  const flip = !!o.flip && !back;
  const state = STATES.includes(o.state) ? o.state : '';
  const badge = o.badge != null && o.badge !== '' ? String(o.badge) : (state === 'new' ? 'NEW' : '');
  const tierId = TIER[c.tier] ? c.tier : 'rook';
  const enh = owned && !back ? enhView(c, o.enh) : null;

  const cls = ['card', `card--${size}`];
  if (back) cls.push('card--back');
  else if (!owned) cls.push('card--unowned');
  else {
    cls.push(`card--${tierId}`);
    if (c.mom) cls.push('card--mom');
    if (enh) cls.push('card--enh');
    if (String(enh ? enh.ovr : c.ovr).length >= 3) cls.push('card--ovr3');
  }
  if (flip) cls.push('flip');
  if (state) cls.push(`is-${state}`);
  if (o.cls) cls.push(String(o.cls));

  const label = cardLabel(c, owned, back, badge, enh);
  const face = back ? backFace() : owned ? frontFace(c, size, badge, enh) : unownedFace(c, size, badge);
  const inner = flip ? `<span class="card-flip">${face}${backFace()}</span>` : face;
  const id = c.id != null ? ` data-id="${esc(c.id)}"` : '';
  if (o.button) {
    const extra = (state === 'disabled' ? ' disabled' : '') + (state === 'selected' ? ' aria-pressed="true"' : '');
    return `<button type="button" class="${esc(cls.join(' '))}"${id}${extra} aria-label="${esc(label)}">${inner}</button>`;
  }
  return `<div class="${esc(cls.join(' '))}"${id} role="img" aria-label="${esc(label)}">${inner}</div>`;
}

/**
 * Compact card for a pitch slot: OVR, position, name, emblem, and the card's pose art (the same
 * art as the full card, on the right above the name plate - the user asked for it on 2026-12-18).
 * Scales with the slot. enh { level, ovr, base } (선수 강화): a card with stars shows the enhanced OVR
 * and its 5 star slots on a small black tab at the bottom-right of the art, just above the name plate.
 */
export function miniCardHTML(card, enh = null) {
  if (!card) return '';
  const tierId = TIER[card.tier] ? card.tier : 'rook';
  const e = enhView(card, enh && typeof enh === 'object' ? { ...enh, always: false } : null);
  const ovr = e ? e.ovr : card.ovr;
  const cls = `mini mini--${tierId}${card.mom ? ' mini--mom' : ''}${e ? ' mini--enh' : ''}${String(ovr).length >= 3 ? ' mini--ovr3' : ''}`;
  return `<span class="${cls}" data-id="${esc(card.id)}">`
    + `<span class="mini-art" aria-hidden="true">${poseSVG(card, { man: 'small', near: true })}</span>`
    + '<span class="mini-top">'
    + `<span class="mini-ovr">${esc(ovr)}</span>`
    + `<span class="mini-pos">${esc(card.pos)}</span>`
    + '</span>'
    + `<span class="mini-em">${emblemSVG(card.lab, { size: 18 })}</span>`
    + `<span class="mini-name">${esc(card.name)}</span>`
    + (card.mom ? '<span class="mini-mom">MOM</span>' : '')
    + (e ? `<span class="mini-stars" aria-hidden="true">${starsHTML(e.level, { label: false })}</span>` : '')
    + '</span>';
}

const LINK_SCORES = [1, 2, 3];
const vb = (s) => [s.x, s.y * 1.2];

/**
 * The tactics-board pitch with 7 slots (SPEC 4.3).
 * slotIds (cardId|null)[7]; o.db, o.interactive, o.highlight [indices], o.links, o.compact.
 * o.enh: 7 × ({ level, ovr, base } | null), the 베스트 VII's stars per slot (선수 강화; miniCardHTML).
 */
export function pitchHTML(formationId, slotIds, o = {}) {
  o = o || {};
  const F = FORMATIONS[formationId] || FORMATIONS['321'];
  const db = o.db || buildDB();
  const ids = Array.isArray(slotIds) ? slotIds : [];
  const hl = new Set(Array.isArray(o.highlight) ? o.highlight.map(Number) : []);
  const tag = o.interactive ? 'button' : 'div';
  const enhs = Array.isArray(o.enh) ? o.enh : [];

  // Faint formation edges (who connects to whom), then chemistry links on top.
  let lines = '';
  for (const [a, b] of F.edges) {
    const [x1, y1] = vb(F.slots[a]), [x2, y2] = vb(F.slots[b]);
    lines += `<line class="pitch-edge" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }
  for (const L of Array.isArray(o.links) ? o.links : []) {
    const a = Number(L && L.a), b = Number(L && L.b), score = Number(L && L.score);
    if (!F.slots[a] || !F.slots[b] || !LINK_SCORES.includes(score)) continue;
    const [x1, y1] = vb(F.slots[a]), [x2, y2] = vb(F.slots[b]);
    lines += `<line class="pitch-link link-${score}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }

  const slots = F.slots.map((s, i) => {
    const card = ids[i] != null ? db.byId[ids[i]] : null;
    const e = card ? enhView(card, enhs[i] && typeof enhs[i] === 'object' ? { ...enhs[i], always: false } : null) : null;
    const cls = `slot${card ? ' is-filled' : ''}${hl.has(i) ? ' is-hl' : ''}`;
    const style = `--x:${s.x}%;--y:${s.y}%`;
    const inner = card
      ? miniCardHTML(card, e)
      : `<span class="slot-ring"><span class="slot-pos">${esc(s.pos)}</span></span>`;
    let aria = '';
    if (tag === 'button') {
      const what = card
        ? (e ? `${card.pos} ${card.name}, ${enhSay(e)}` : `${card.pos} ${card.name} ${card.ovr}`)
        : `${s.pos} ${POS_NAME[s.pos] || ''} 빈 자리`;
      aria = ` type="button" aria-label="${esc(`${what}${hl.has(i) ? ', 놓을 수 있는 자리' : ''}`)}"`;
    }
    return `<${tag} class="${cls}" data-slot="${i}" data-pos="${esc(s.pos)}" style="${style}"${aria}>${inner}</${tag}>`;
  }).join('');

  return `<div class="pitch${o.compact ? ' pitch--compact' : ''}" data-formation="${esc(F.id)}" role="group" aria-label="포메이션 ${esc(F.name)}">`
    + `<div class="pitch-bg">${pitchSVG()}</div>`
    + `<svg class="pitch-links" viewBox="0 0 100 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">${lines}</svg>`
    + slots
    + '</div>';
}

/**
 * The place the card under the pointer would take is lit, and the links it would bring there are dashed. here: { slot, links (all of the team with the card), now (its links today) }; null takes the mark away.
 */
export function showPlace(root, here = null) {
  const pitch = root && root.querySelector('.pitch');
  if (!pitch) return;
  for (const n of pitch.querySelectorAll('.pitch-link.is-next')) n.remove();
  for (const n of pitch.querySelectorAll('.slot.is-here')) n.classList.remove('is-here');
  const F = FORMATIONS[pitch.dataset.formation], el = here && F ? pitch.querySelector(`.slot[data-slot="${Number(here.slot)}"]`) : null;
  if (!el) return;
  el.classList.add('is-here');
  const key = (l) => `${Math.min(l.a, l.b)}-${Math.max(l.a, l.b)}`;
  const had = new Set((here.now || []).filter((l) => l.score > 0).map(key));
  const lines = (here.links || []).filter((l) => l.score > 0 && !had.has(key(l)) && F.slots[l.a] && F.slots[l.b]).map((l) => {
    const [x1, y1] = vb(F.slots[l.a]), [x2, y2] = vb(F.slots[l.b]);
    return `<line class="pitch-link is-next" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join('');
  pitch.querySelector('.pitch-links')?.insertAdjacentHTML('beforeend', lines);
}
