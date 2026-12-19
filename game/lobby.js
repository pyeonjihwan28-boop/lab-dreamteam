// lobby.js - the main screen as a game lobby (SPEC 4.6b; the user's request of 2026-12-19, "메인화면을
// 이런식으로 디자인"). Classes are prefixed lob-. app.js owns the view (render / refresh / leave) and
// passes `x`, the few things only the shell knows: { tradeTile(), statusHTML(), cta: { label, sub, glyph } }.
//
// Layout (the user's second request of 2026-12-19, "버튼 배치 이거랑 똑같게": the buttons sit where their
// reference screenshot has them, with our own buttons and look):
//   top     - left: the league (badge, name, 트로피 bar), 설정, 출석; right: 오늘의 스카우트, coins "+"
//   stage   - left: 기록실, 상점, 베스트 XI stacked, then 도감 and 거래소 side by side; centre: the hero art
//             with the 대표 선수; right: the 스페셜 경기장 banner with its countdown, 토너먼트, 경기장
//   bottom  - left: the wide 보상 button with 미션 beside it; centre: four slots (the drafted teams that
//             wait for their 출전); right: the league track above the big 플레이 button
//   links   - 쿠폰, 확률표, 대회 현황 (they have no place in the reference)
// Every button is a stable element: a refresh only replaces the inside of the ones that changed, so
// keyboard focus stays where it is.

import { buildDB } from './data.js';
import * as L from './logic.js';
import * as G from './league.js';
import { esc, fmt, coinHTML, cardHTML, titleBadgeHTML, iconHTML } from './components.js';
import { leagueBadgeSVG, stadiumArtSVG } from './art.js';
import { LEAGUES } from './league-data.js';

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
  const teams = safe(() => G.finishedTeams(save), []) || [];
  const waiting = teams.filter((t) => !t.used).length;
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
  const trLine = info.next ? `<b class="num">${esc(fmt(info.trophies))}</b> / ${esc(fmt(info.next.min))}` : `<b class="num">${esc(fmt(info.trophies))}</b>`;
  out['lob-league'] = `<span class="lob-lg-badge" aria-hidden="true">${leagueBadgeSVG(info.lv, { size: 44 })}</span>`
    + `<span class="lob-lg-main"><span class="lob-lg-top"><b class="lob-lg-name">${esc(info.name)}</b>${guard ? `<span class="lob-lg-guard">${guard}</span>` : ''}</span>`
    + `<span class="bar" aria-hidden="true"><i style="width:${(info.progress * 100).toFixed(1)}%"></i></span>`
    + `<span class="lob-lg-note"><span class="lob-lg-tr">${ic('trophy', 16)}<span class="sr-only">트로피 </span>${trLine}</span><span class="lob-lg-next">${next}</span></span></span>`;
  out['lob-set'] = `${ic('settings', 24)}<span class="sr-only">설정</span>`;
  out['lob-scout'] = `<span class="lob-ic" aria-hidden="true">${ic('pack', 24)}</span><span class="lob-scout-tx"><small>오늘의 스카우트</small><b>${scout ? `${esc(scout)}장 남음` : '모두 영입'}</b></span>`;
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
  out['tile-missions'] = `<span class="lob-ic" aria-hidden="true">${ic('mission', 28)}</span><span class="lob-nm">미션</span><span class="lob-ms-n">${ms.length ? `<b class="num">${ms.filter((m) => m.done).length}</b> / ${ms.length}` : ''}</span>`;
  out['btn-start'] = `<span class="lob-play-ic" aria-hidden="true">${ic(cta.glyph || 'play', 30)}</span><span class="lob-play-tx"><b>플레이</b><small>${esc(cta.label)}</small></span>`;
  // the four slots: the drafted teams that wait for their 출전, newest first
  const open = teams.filter((t) => !t.used);
  let slots = '';
  for (let k = 0; k < SLOTS; k++) {
    const t = open[k];
    if (t && k === SLOTS - 1 && open.length > SLOTS) {
      slots += `<button type="button" class="lob-slot is-more" id="lob-slot-${k}" data-at="${esc(t.at)}"><span class="lob-ic" aria-hidden="true">${ic('shirt', 22)}</span><b class="num">+${esc(open.length - SLOTS + 1)}</b><small>출전</small><span class="sr-only">출전을 기다리는 팀 ${esc(open.length - SLOTS + 1)}팀 더</span></button>`;
    } else if (t) {
      slots += `<button type="button" class="lob-slot" id="lob-slot-${k}" data-at="${esc(t.at)}"><span class="lob-ic" aria-hidden="true">${ic('shirt', 22)}</span><b class="num">${esc(t.rating)}</b><small>출전</small><span class="sr-only">평점 ${esc(t.rating)} 팀으로 경기장 출전</span></button>`;
    } else {
      slots += '<span class="lob-slot is-empty" aria-hidden="true"></span>';
    }
  }
  out['lob-slots'] = `<span class="lob-slots-k">${open.length ? `출전 대기 ${esc(open.length)}팀` : '출전 대기 팀'}</span><span class="lob-slots-row">${slots}</span>${open.length ? '' : '<span class="sr-only">출전을 기다리는 팀이 없어요</span>'}`;
  // the league track above 플레이
  out['lob-track'] = `<span class="lob-track-k">리그</span><span class="lob-track-row">${LEAGUES.map((d) => `<span class="lob-step${d.lv === info.lv ? ' is-on' : d.lv < info.lv ? ' is-done' : ''}"><span aria-hidden="true">${leagueBadgeSVG(d.lv, { size: 30 })}</span><small class="num">${esc(fmt(d.min))}</small></span>`).join('')}</span><span class="sr-only">지금 ${esc(info.name)}</span>`;
  out['lob-sub'] = esc(cta.sub || '');

  // small links
  out['tile-daily'] = `${ic('calendar', 24)}<span class="sr-only">출석 보상</span>${ds && ds.canClaim ? '<span class="lob-badge"><span class="badge" aria-hidden="true">1</span><span class="sr-only">받을 수 있어요</span></span>' : ''}`;
  out['tile-codes'] = `${ic('code', 20)}<span>쿠폰</span>`;
  out['tile-odds'] = `${ic('odds', 20)}<span>확률표</span>`;
  out['tile-status'] = `${ic('trophy', 20)}<span>대회 현황</span>`;
  return out;
}

const SLOTS = 4;
const LINKS = ['tile-codes', 'tile-odds', 'tile-status'];

export function lobbyHTML(app, x) {
  const p = parts(app, x);
  const b = (id, cls, extra = '') => `<button type="button" id="${id}" class="${cls}"${extra}>${p[id]}</button>`;
  return `<div class="lob">
  <div class="lob-top">
    ${b('lob-league', 'lob-league')}
    ${b('lob-set', 'lob-sq', ' title="설정"')}
    ${b('tile-daily', 'lob-sq', ' title="출석 보상"')}
    <span class="lob-top-gap" aria-hidden="true"></span>
    ${b('lob-scout', 'lob-scout')}
    ${b('lob-coins', 'lob-coins')}
  </div>
  <div class="lob-stage">
    <section class="lob-center on-green" aria-labelledby="lb-title">
      <div class="lob-art" aria-hidden="true"><img src="hero.webp" alt="" width="876" height="585" decoding="async" fetchpriority="high"></div>
      <div class="lob-copy">
        <p class="lob-eyebrow"><span aria-hidden="true">/// </span>LAB FOOTBALL CUP</p>
        <h1 class="lob-title" id="lb-title"><span>연구실</span> <span>드림팀</span></h1>
      </div>
      ${b('lob-star', 'lob-star')}
    </section>
    ${b('tile-records', 'lob-btn lob-l1')}
    ${b('tile-shop', 'lob-btn lob-l2')}
    ${b('tile-bestxi', 'lob-btn lob-l3')}
    ${b('tile-album', 'lob-btn lob-l4')}
    ${b('tile-trade', 'lob-btn lob-l5')}
    ${b('tile-special', 'lob-btn lob-sp lob-r1')}
    ${b('tile-tour', 'lob-btn lob-r2')}
    ${b('tile-stadium', 'lob-btn lob-r3')}
  </div>
  <div class="lob-bottom">
    <div class="lob-rw">${b('tile-rewards', 'lob-wide lob-reward')}${b('tile-missions', 'lob-btn lob-ms')}</div>
    <div class="lob-slots" id="lob-slots">${p['lob-slots']}</div>
    <div class="lob-go">
      ${b('lob-track', 'lob-track')}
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
    if (id === 'lob-sub') el.hidden = !html;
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
  if (b.classList.contains('lob-slot')) { go('stadium', { tab: 'stadium', at: Number(b.dataset.at) }); return; }
  switch (b.id) {
    case 'btn-start': app.sfx('click'); x.start(); break;
    case 'lob-league': case 'lob-track': case 'tile-stadium': go('stadium', { tab: 'stadium' }); break;
    case 'lob-set': app.sfx('click'); app.openModal('settings'); break;
    case 'tile-special': go('stadium', { tab: 'special' }); break;
    case 'tile-tour': go('stadium', { tab: 'cup' }); break;
    case 'lob-coins': case 'lob-scout': case 'tile-shop': go('shop'); break;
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
