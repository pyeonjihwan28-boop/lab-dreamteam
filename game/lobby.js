// lobby.js - the main screen as a game lobby (SPEC 4.6b; the user's request of 2026-12-19, "메인화면을
// 이런식으로 디자인"). Classes are prefixed lob-. app.js owns the view (render / refresh / leave) and
// passes `x`, the few things only the shell knows: { tradeTile(), statusHTML(), cta: { label, sub, glyph } }.
//
// Layout, top to bottom: the league bar (badge, league, 트로피 and the way to the next league) with the
// coins "+" (shop); the stage - a column of big buttons on the left (도감, 상점, 베스트 XI, 거래소, 기록실),
// the hero art with the 대표 선수 (the 베스트 XI's strongest card) in the middle, and on the right the
// 스페셜 경기장 banner with its countdown, 토너먼트 and 경기장; then 보상 and 미션, the big 플레이 button
// (a draft; a finished team waiting for its 출전 gets its own button) and the small links (출석, 쿠폰,
// 확률표, 대회 현황). Our own content and look: the poster's green / black / paper, our icons and art.
// Every button is a stable element: a refresh only replaces the inside of the ones that changed, so
// keyboard focus stays where it is.

import { buildDB } from './data.js';
import * as L from './logic.js';
import * as G from './league.js';
import { esc, fmt, coinHTML, cardHTML, titleBadgeHTML, iconHTML } from './components.js';
import { leagueBadgeSVG, stadiumArtSVG } from './art.js';

const db = buildDB();

function ic(name, size = 24) {
  try { return iconHTML(name, { size }) || ''; } catch (err) { return ''; }
}
function safe(fn, fallback) {
  try { const v = fn(); return v === undefined ? fallback : v; } catch (err) { console.error('[lobby]', err); return fallback; }
}
const badge = (n, word) => (n ? `<span class="lob-badge"><span class="badge" aria-hidden="true">${esc(n)}</span><span class="sr-only">${esc(word)}</span></span>` : '');
const btnInner = (icon, name, meta = '', extra = '') => `<span class="lob-ic" aria-hidden="true">${ic(icon, 30)}</span><span class="lob-nm">${esc(name)}</span>${meta ? `<span class="lob-meta">${meta}</span>` : ''}${extra}`;

/** The 대표 선수: the strongest card of the 베스트 XI (with its stars), or null before the first draft. */
function starPlayer(save) {
  const v = safe(() => L.bestXIView(save), null);
  if (!v) return null;
  let best = null;
  for (const id of v.slots) {
    const c = db.byId[id];
    if (!c) continue;
    const ovr = L.enhancedOvr(save, id);
    if (!best || ovr > best.ovr) best = { card: c, ovr, level: L.enhLevel(save, id) };
  }
  return best ? { ...best, rating: v.stats.rating } : null;
}

/** The inside of every part of the lobby, by element id. */
function parts(app, x) {
  const save = app.save;
  const now = app.now();
  const info = G.leagueInfo(save);
  const sp = safe(() => G.specialNow(save, now), null);
  const run = safe(() => G.cupRun(save), null);
  const waiting = safe(() => G.openTeamCount(save), 0);
  const claim = safe(() => L.claimableBreakdown(save, now), { daily: 0, missions: 0, achievements: 0, total: 0 });
  const ms = safe(() => L.missionsToday(save, now), []) || [];
  const owned = Number(safe(() => L.ownedCount(save), 0)) || 0;
  const fresh = Array.isArray(save.newIds) ? save.newIds.length : 0;
  const star = starPlayer(save);
  const title = safe(() => L.titleOf(save), '');
  const tt = safe(() => (typeof x.tradeTile === 'function' ? x.tradeTile() : null), null);
  const scout = (safe(() => L.featuredStatus(save, now), []) || []).filter((f) => !f.bought).length;
  const ds = safe(() => L.dailyStatus(save, now), null);
  const cta = x.cta || { label: '드림팀 드래프트', sub: '', glyph: 'play' };

  const next = info.next ? `${esc(info.next.name)}까지 <b class="num">${esc(fmt(info.toNext))}</b>` : '가장 높은 리그';
  const guard = info.shield > 0 ? `승격 보호 ${esc(info.shield)}경기` : info.relegAt !== null ? `강등선 ${esc(fmt(info.relegAt))}` : '';

  const out = {};
  out['lob-league'] = `<span class="lob-lg-badge" aria-hidden="true">${leagueBadgeSVG(info.lv, { size: 44 })}</span>`
    + `<span class="lob-lg-main"><span class="lob-lg-top"><b class="lob-lg-name">${esc(info.name)}</b><span class="lob-lg-tr">${ic('trophy', 18)}<b class="num">${esc(fmt(info.trophies))}</b><span class="sr-only">트로피</span></span></span>`
    + `<span class="bar" aria-hidden="true"><i style="width:${(info.progress * 100).toFixed(1)}%"></i></span>`
    + `<span class="lob-lg-note">${next}${guard ? `<i aria-hidden="true"> · </i>${guard}` : ''}</span></span>`;
  out['lob-coins'] = `${coinHTML(Math.max(0, Number(save.coins) || 0))}<span class="lob-plus" aria-hidden="true">${ic('plus', 18)}</span><span class="sr-only">상점 열기</span>`;

  // left column
  out['tile-album'] = btnInner('album', '도감', `<b class="num">${esc(owned)}</b> / ${esc(db.total)}`, badge(fresh, `새 카드 ${fresh}장`));
  out['tile-shop'] = btnInner('shop', '상점', scout ? `오늘의 스카우트 ${esc(scout)}장` : '카드 팩 · 아이템');
  out['tile-bestxi'] = btnInner('star', '베스트 XI', star ? `평점 <b class="num">${esc(star.rating)}</b>` : '첫 드래프트 뒤에');
  out['tile-trade'] = btnInner('reroll', '거래소', tt && typeof tt.meta === 'string' ? tt.meta : '<span class="lb-pct">거래소를 불러오지 못했어요</span>');
  out['tile-records'] = btnInner('records', '기록실', save.best ? `최고 평점 <b class="num">${esc(save.best.rating)}</b>` : '첫 기록을 세워 보세요');

  // centre: the 대표 선수
  if (star) {
    out['lob-star'] = `<span class="lob-star-card" aria-hidden="true">${cardHTML(star.card, { size: 'sm', enh: star.level ? { level: star.level, ovr: star.ovr, base: star.card.ovr } : null })}</span>`
      + `<span class="lob-star-tx"><small>대표 선수</small><b>${esc(star.card.name)}</b><span>베스트 XI 평점 <b class="num">${esc(star.rating)}</b></span>${title ? titleBadgeHTML(title, { cls: 'lb-title-badge' }) : ''}</span>`;
  } else {
    out['lob-star'] = `<span class="lob-star-card is-empty" aria-hidden="true">${cardHTML(null, { size: 'sm', back: true })}</span>`
      + '<span class="lob-star-tx"><small>대표 선수</small><b>아직 없어요</b><span>첫 드래프트를 마치면 생겨요</span></span>';
  }

  // right column
  if (sp) {
    out['tile-special'] = `<span class="lob-sp-art" aria-hidden="true">${stadiumArtSVG(sp.art)}</span>`
      + `<span class="lob-sp-k">스페셜<span class="lob-sp-k2"> 경기장</span></span><span class="lob-nm">${esc(sp.name)}</span>`
      + `<span class="lob-sp-left">${sp.open ? '' : `${ic('lock', 14)}`}<span>종료까지 <b id="lob-sp-left">${esc(sp.left)}</b></span></span>`
      + `<span class="lob-meta">${esc(sp.twistName)}${sp.open ? '' : ` · ${esc(sp.lockText)}`}</span>`;
  } else {
    out['tile-special'] = btnInner('flash', '스페셜 경기장');
  }
  out['tile-tour'] = btnInner('bracket', '토너먼트', run ? `${esc(run.def.name)} ${esc(run.roundName)}` : '보상 3개 · 8강부터', run ? '<span class="lob-badge"><span class="badge">진행 중</span></span>' : '');
  out['tile-stadium'] = btnInner('stadium', '경기장', waiting ? `출전 대기 ${esc(waiting)}팀` : '입장료 · 상금 · 트로피', badge(waiting, `출전을 기다리는 팀 ${waiting}팀`));

  // bottom
  const rewardBits = [];
  if (claim.daily) rewardBits.push('출석');
  if (claim.missions) rewardBits.push(`미션 ${claim.missions}`);
  if (claim.achievements) rewardBits.push(`업적 ${claim.achievements}`);
  out['tile-rewards'] = `<span class="lob-ic" aria-hidden="true">${ic('gift', 28)}</span><span class="lob-rw-tx"><b>${claim.total ? '보상을 받으세요' : '보상'}</b><small>${claim.total ? esc(rewardBits.join(' · ')) : '출석 · 미션 · 업적'}</small></span>${badge(claim.total, `받을 보상 ${claim.total}개`)}`;
  out['tile-missions'] = `<span class="lob-ic" aria-hidden="true">${ic('mission', 28)}</span><span class="lob-rw-tx"><b>미션</b><small>${ms.length ? `오늘 ${ms.filter((m) => m.done).length} / ${ms.length} 완료` : '오늘의 미션'}</small></span>`;
  out['btn-start'] = `<span class="lob-play-ic" aria-hidden="true">${ic(cta.glyph || 'play', 30)}</span><span class="lob-play-tx"><b>플레이</b><small>${esc(cta.label)}</small></span>`;
  out['lob-enter'] = waiting
    ? `<span class="lob-ic" aria-hidden="true">${ic('stadium', 26)}</span><span class="lob-rw-tx"><b>출전하기</b><small>기다리는 팀 ${esc(waiting)}팀 · 경기장으로</small></span>`
    : '';
  out['lob-sub'] = esc(cta.sub || '');

  // small links
  out['tile-daily'] = `${ic('calendar', 20)}<span>출석 보상</span>${ds && ds.canClaim ? '<span class="dot" aria-hidden="true"></span><span class="sr-only">받을 수 있어요</span>' : ''}`;
  out['tile-codes'] = `${ic('code', 20)}<span>쿠폰</span>`;
  out['tile-odds'] = `${ic('odds', 20)}<span>확률표</span>`;
  out['tile-status'] = `${ic('trophy', 20)}<span>대회 현황</span>`;
  return out;
}

const LEFT = ['tile-album', 'tile-shop', 'tile-bestxi', 'tile-trade', 'tile-records'];
const RIGHT = ['tile-special', 'tile-tour', 'tile-stadium'];
const LINKS = ['tile-daily', 'tile-codes', 'tile-odds', 'tile-status'];

export function lobbyHTML(app, x) {
  const p = parts(app, x);
  const b = (id, cls) => `<button type="button" id="${id}" class="${cls}">${p[id]}</button>`;
  return `<div class="lob">
  <div class="lob-top">
    ${b('lob-league', 'lob-league')}
    ${b('lob-coins', 'lob-coins')}
  </div>
  <div class="lob-stage">
    <nav class="lob-col lob-left" aria-label="메뉴">${LEFT.map((id) => b(id, 'lob-btn')).join('')}</nav>
    <section class="lob-center on-green" aria-labelledby="lb-title">
      <div class="lob-art" aria-hidden="true"><img src="hero.webp" alt="" width="876" height="585" decoding="async" fetchpriority="high"></div>
      <div class="lob-copy">
        <p class="lob-eyebrow"><span aria-hidden="true">/// </span>LAB FOOTBALL CUP</p>
        <h1 class="lob-title" id="lb-title"><span>연구실</span> <span>드림팀</span></h1>
      </div>
      ${b('lob-star', 'lob-star')}
    </section>
    <nav class="lob-col lob-right" aria-label="경기">${b('tile-special', 'lob-btn lob-sp')}${b('tile-tour', 'lob-btn')}${b('tile-stadium', 'lob-btn')}</nav>
  </div>
  <div class="lob-bottom">
    <div class="lob-rw">${b('tile-rewards', 'lob-wide')}${b('tile-missions', 'lob-wide')}</div>
    <div class="lob-go">
      <button type="button" id="lob-enter" class="lob-wide lob-enter"${p['lob-enter'] ? '' : ' hidden'}>${p['lob-enter']}</button>
      ${b('btn-start', 'lob-play')}
      <p class="lob-sub lb-cta-sub" id="lob-sub"${p['lob-sub'] ? '' : ' hidden'}>${p['lob-sub']}</p>
    </div>
  </div>
  <nav class="lob-links" aria-label="더 보기">${LINKS.map((id) => b(id, 'lob-link')).join('')}</nav>
</div>`;
}

/** Replaces the inside of the parts that changed (focus and scroll stay). */
export function refreshLobby(root, app, x) {
  const p = parts(app, x);
  for (const [id, html] of Object.entries(p)) {
    const el = root.querySelector(`#${id}`);
    if (!el) continue;
    if (el.__lobHTML !== html) {
      el.innerHTML = html;
      el.__lobHTML = html;
    }
    if (id === 'lob-enter' || id === 'lob-sub') el.hidden = !html;
  }
}

/** Only the special's countdown (the lobby's timer calls it; a new special redraws its banner). */
export function tickLobby(root, app, x) {
  const el = root.querySelector('#lob-sp-left');
  if (!el) return;
  const sp = safe(() => G.specialNow(app.save, app.now()), null);
  if (!sp) return;
  const name = root.querySelector('#tile-special .lob-nm');
  if (name && name.textContent !== sp.name) refreshLobby(root, app, x);
  else el.textContent = sp.left;
}

/** The lobby's clicks. x.start() = the 플레이 button (a draft: new, continued, or its result). */
export function onLobbyClick(e, app, x) {
  const b = e.target.closest('button');
  if (!b || !e.currentTarget.contains(b)) return;
  const go = (view, params) => { app.sfx('click'); app.go(view, params); };
  switch (b.id) {
    case 'btn-start': app.sfx('click'); x.start(); break;
    case 'lob-enter': go('stadium'); break;
    case 'lob-league': case 'tile-stadium': go('stadium', { tab: 'stadium' }); break;
    case 'tile-special': go('stadium', { tab: 'special' }); break;
    case 'tile-tour': go('stadium', { tab: 'cup' }); break;
    case 'lob-coins': case 'tile-shop': go('shop'); break;
    case 'lob-star': case 'tile-bestxi': go('bestxi'); break;
    case 'tile-album': go('album'); break;
    case 'tile-trade': go('trade'); break;
    case 'tile-records': go('records'); break;
    case 'tile-missions': go('missions'); break;
    case 'tile-rewards': {
      // the daily reward first (its own dialog), else the missions and achievements
      const daily = safe(() => L.dailyStatus(app.save, app.now()), null);
      app.sfx('click');
      if (daily && daily.canClaim) app.openModal('daily');
      else app.go('missions');
      break;
    }
    case 'tile-daily': app.sfx('click'); app.openModal('daily'); break;
    case 'tile-codes': app.sfx('click'); app.openModal('codes'); break;
    case 'tile-odds': app.sfx('click'); app.openModal('odds'); break;
    case 'tile-status':
      app.sfx('click');
      app.dialog({ title: '대회 현황', en: 'TOURNAMENT', body: `<div class="lb lob-status">${x.statusHTML()}</div>`, wide: true, actions: [{ label: '닫기', kind: 'primary', value: 'close' }] });
      break;
    default: break;
  }
}
