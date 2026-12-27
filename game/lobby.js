// lobby.js - the main screen as a game lobby (SPEC 4.6b; the user's request of 2026-12-19, "메인화면을
// 이런식으로 디자인"). Classes are prefixed lob-. app.js owns the view (render / refresh / leave) and
// passes `x`, the few things only the shell knows: { tradeTile(), cta: { label, sub, glyph } }.
//
// Layout (the user's second request of 2026-12-19, "버튼 배치 이거랑 똑같게": the buttons sit where their
// reference screenshot has them, with our own buttons and look):
//   top     - left: the account chip (계정: avatar and name, opens the profile), the league (badge, name, 트로피
//             bar), 설정, 출석; right: 오늘의 스카우트, coins "+"
//   stage   - left: 기록실, 상점, 베스트 VII, 도감 stacked; on the hero's left edge 거래소 with 친구 under it; centre: the hero art
//             with the 베스트 VII on its pitch in the middle and the 대표 선수; right: the 스페셜 경기장 banner with its countdown, 토너먼트, 경기장
//   bottom  - left: the wide 보상 button with 미션 beside it; centre: four slots, the 승리 팩 보관함 (packs won
//             in the stadiums, each opening after its grade's wait); right: the league track above 플레이
//   links   - 쿠폰, 확률표, 대회 현황 (they have no place in the reference); on a phone they stand behind 더 보기, with
//             오늘의 스카우트 and the items, for which its top bar has no room
// Every button is a stable element: a refresh only replaces the inside of the ones that changed, so
// keyboard focus stays where it is.

import { buildDB } from './data.js';
import * as L from './logic.js';
import * as G from './league.js';
import { esc, fmt, coinHTML, cardHTML, miniCardHTML, titleBadgeHTML, iconHTML, pitchHTML } from './components.js';
import { leagueBadgeSVG, stadiumArtSVG, menuArtSVG, packArtSVG } from './art.js';
import { LEAGUES, trophyText } from './league-data.js';
import { mailCount, meChipHTML } from './social.js';
import { worldHTML } from './world.js';
import { awayNews, lobbyAway } from './away.js';
import { countSeen, lobbyDay, dayTurn } from './day-rules.js';
import { withTickets } from './ticket-view.js';
import { gain, lineup } from './team-gain.js';
import { calmHands } from './ui.js';
import { follow } from './goal-rules.js';
import { nextLine, opened } from './next-line.js';

const db = buildDB();

function ic(name, size = 24) {
  try { return iconHTML(name, { size }) || ''; } catch (err) { return ''; }
}
function safe(fn, fallback) {
  try { const v = fn(); return v === undefined ? fallback : v; } catch (err) { console.error('[lobby]', err); return fallback; }
}
const badge = (n, word) => (n ? `<span class="lob-badge"><span class="badge" aria-hidden="true">${esc(n)}</span><span class="sr-only">${esc(word)}</span></span>` : '');
const btnInner = (icon, name, meta = '', extra = '') => `<span class="lob-ic" aria-hidden="true">${ic(icon, 30)}</span><span class="lob-nm">${esc(name)}</span>${meta ? `<span class="lob-meta">${meta}</span>` : ''}${extra}`;

/** A menu button with a picture over its words, like the special stadium's banner (the user's request of 2026-12-20). */
const picInner = (pic, name, meta = '', extra = '') => `<span class="lob-pic" aria-hidden="true">${pic}</span><span class="lob-nm">${esc(name)}</span>${meta ? `<span class="lob-meta">${meta}</span>` : ''}${extra}`;
// the part of each picture that is drawn (x y width height of its 160 x 90): it stands whole in its tile whatever the tile's
// shape, and its dotted ground runs on to the tile's edges (2026-12-23; a low or narrow tile cut the cup and the cards)
const DRAWN = { records: '16 8 128 82', shop: '19 7 130 83', bestxi: '21 3 118 84', album: '16 3 128 84', trade: '28 3 104 84', friends: '34 10 106 70', arena: '32 6 100 72', tour: '4 4 152 78', online: '19 10 122 72', gift: '17 7 129 83', mission: '24 3 112 84' };
const wholeArt = (svg, box) => svg.replace('viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice"', `viewBox="${box}" preserveAspectRatio="xMidYMid meet" style="overflow:visible"`)
  .replace(/<rect x="0" y="0" width="160" height="90"/g, '<rect x="-400" y="-300" width="960" height="690"')
  .replace(/<rect x="0" y="(\d+)" width="160" height="1[24]"/g, '<rect x="-400" y="$1" width="960" height="300"');
const pic = (kind) => safe(() => wholeArt(menuArtSVG(kind), DRAWN[kind]), '');

/** The 대표 선수: the strongest card of the 베스트 VII (with its stars), or null before the first draft. */
function starPlayer(save) {
  const v = safe(() => L.bestXIView(save), null), best = v && safe(() => L.starCard(save), null);
  return best ? { ...best, rating: v.stats.rating } : null;
}

/** The 베스트 XI as a pitch for the middle of the hero (the user's request of 2026-12-20), '' before the first draft. */
function bestXIPitch(save) {
  const v = safe(() => L.bestXIView(save), null);
  if (!v || !Array.isArray(v.slots)) return '';
  const ids = v.slots.slice(0, 7);
  if (ids.filter((id) => db.byId[id]).length < 7) return '';
  // the stars stand on one slot per card; a repeat is a plain copy (logic.slotStars, DEC-0018)
  const stars = safe(() => L.slotStars(save, ids), []);
  const enh = ids.map((id, i) => {
    const level = Number(stars[i]) || 0;
    return level ? { level, ovr: L.enhancedOvr(save, id), base: db.byId[id].ovr } : null;
  });
  return `${pitchHTML(v.formation, ids, { db, links: v.stats && v.stats.links, enh })}<span class="sr-only">베스트 VII 평점 ${esc(v.stats ? v.stats.rating : '')}</span>`;
}

/** The inside of every part of the lobby, by element id. */
function parts(app, x) {
  const save = app.save;
  const now = app.now();
  const info = G.leagueInfo(save);
  const sp = safe(() => G.specialNow(save, now), null);
  const run = safe(() => G.cupRun(save), null);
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

  // the last league: its season instead of the way to the next one (league.seasonInfo)
  const ssn = info.next ? null : safe(() => G.seasonInfo(save, now), null);
  const way = info.next ? info.progress : ssn ? ssn.progress : 1;
  const next = info.next ? `${esc(info.next.name)}까지 <b class="num">${esc(trophyText(info.toNext))}</b>` : ssn ? `${esc(ssn.name)} <b>${esc(ssn.rank.name)}</b>` : '가장 높은 리그';
  const guard = info.shield > 0 ? `승격 보호 ${esc(info.shield)}경기` : info.relegAt !== null ? `강등선 ${esc(trophyText(info.relegAt))}` : '';

  const out = {};
  const trLine = `<b class="num">${esc(trophyText(info.trophies))}</b>${info.next ? `<span class="lob-lg-of"> / ${esc(trophyText(info.next.min))}</span>` : ''}`;
  out['lob-league'] = `<span class="lob-lg-badge" aria-hidden="true">${leagueBadgeSVG(info.lv, { size: 44 })}</span>`
    + `<span class="lob-lg-main"><span class="lob-lg-top"><b class="lob-lg-name">${esc(info.name)}</b>${guard ? `<span class="lob-lg-guard">${guard}</span>` : ''}</span>`
    + `<span class="bar" aria-hidden="true"><i style="width:${(way * 100).toFixed(1)}%"></i></span>`
    + `<span class="lob-lg-note"><span class="lob-lg-tr">${ic('trophy', 16)}<span class="sr-only">트로피 </span>${trLine}</span><span class="lob-lg-next">${next}</span></span></span>`;
  out['lob-set'] = `${ic('settings', 24)}<span class="sr-only">설정</span>`;
  // 우편함 beside 설정 and 출석 (the user's "여기 옆에 이메일 버튼 만들어서", 2026-12-20): what is unread wears a badge
  const mailN = safe(() => mailCount(app), 0);
  out['lob-mail'] = `${ic('mail', 24)}<span class="sr-only">우편함</span>${mailN ? `<span class="lob-badge"><span class="badge" aria-hidden="true">${esc(mailN > 99 ? '99+' : mailN)}</span><span class="sr-only">새 소식 ${esc(mailN)}개</span></span>` : ''}`;
  // 플레이어 순위표 above the 대표 선수 (their "여기 위에 플레이어 순위표 보는 버튼 만들기")
  out['lob-rank'] = `${ic('trophy', 20)}<span class="lob-rank-tx"><span class="lob-rank-k">플레이어 </span>순위표</span>`;
  out['lob-scout'] = out['lob-scout-m'] = `<span class="lob-ic" aria-hidden="true">${ic('pack', 24)}</span><span class="lob-scout-tx"><small>오늘의 스카우트</small><b>${scout ? `${esc(scout)}장 남음` : '모두 영입'}</b></span>`;
  // the tickets, in the top bar's free space (the user's "이공간 활용" on it, 2026-12-20; the header bar that showed them is gone)
  const inv = save.inv || {};
  out['lob-inv'] = out['lob-inv-m'] = [['reroll', '리롤 티켓', 'ticket'], ['charm', '행운 부적', 'charm'], ['mom', 'MOM 티켓', 'mom'], ['pick', '카드 선택권', 'star']].map(([key, name, icon]) => {
    const n = Math.max(0, Math.floor(Number(inv[key]) || 0));
    return `<span class="lob-chip${n ? '' : ' is-zero'}" title="${esc(name)} ${esc(fmt(n))}장"><span class="lob-ic" aria-hidden="true">${ic(icon, 22)}</span><span class="lob-chip-tx"><small>${esc(name)}</small><b class="num">${esc(fmt(n))}<span class="sr-only">장</span></b></span></span>`;
  }).join('') + '<span class="sr-only">상점 열기</span>';
  out['lob-coins'] = `${coinHTML(Math.max(0, Number(save.coins) || 0))}<span class="lob-plus" aria-hidden="true">${ic('plus', 18)}</span><span class="sr-only">경기장 열기</span>`;

  // left column
  out['tile-album'] = picInner(pic('album'), '도감', `<b class="num">${esc(owned)}</b> / ${esc(db.total)}`, badge(fresh, `새 카드 ${fresh}장`));
  out['tile-shop'] = picInner(pic('shop'), '상점'); // no line under the name (the user's "이거 삭제" on it, 2026-12-20)
  out['tile-bestxi'] = picInner(pic('bestxi'), '베스트 VII', star ? `평점 <b class="num">${esc(star.rating)}</b>` : '');
  out['tile-trade'] = picInner(pic('trade'), '거래소', tt && typeof tt.meta === 'string' ? tt.meta : '<span class="lb-pct">거래소를 불러오지 못했어요</span>');
  // 계정 (the user's "왼쪽 남는 공간에 계정 표시 넣어", 2026-12-20) and 친구 under the 거래소 ("그 밑에 친구 버튼 추가")
  const friendN = safe(() => L.friendList(save).length, 0);
  out['lob-me'] = safe(() => meChipHTML(app), '');
  out['tile-friends'] = picInner(pic('friends'), '친구', friendN ? `<b class="num">${esc(friendN)}</b>명` : '친구 추가');
  // 아레나, right of 친구 (the owner's "여기서 오른쪽 아래 빈공간에 옆버튼 이랑 동일한 크기로 넣어", 2026-12-26)
  const arRun = safe(() => G.arenaRun(save), null);
  out['tile-arena'] = picInner(pic('arena'), '아레나', arRun ? `<b class="num">${esc(arRun.k + 1)}</b>라운드` : '연속 대결');
  out['tile-records'] = picInner(pic('records'), '기록실', save.best ? `최고 평점 <b class="num">${esc(save.best.rating)}</b>` : '');

  // centre: the 대표 선수
  if (star) {
    out['lob-star'] = `<span class="lob-star-card" aria-hidden="true">${cardHTML(star.card, { size: 'sm', enh: star.level ? { level: star.level, ovr: star.ovr, base: star.card.ovr } : null })}</span>`
      // a phone has room for the small card only (the one the pitch uses)
      + `<span class="lob-star-mini" aria-hidden="true">${miniCardHTML(star.card, star.level ? { level: star.level, ovr: star.ovr, base: star.card.ovr } : null)}</span>`
      + `<span class="lob-star-tx"><small>대표 선수</small><b>${esc(star.card.name)}</b><span class="sr-only">베스트 VII 평점 ${esc(star.rating)}</span>${title ? titleBadgeHTML(title, { cls: 'lb-title-badge' }) : ''}</span>`;
  } else {
    out['lob-star'] = `<span class="lob-star-card is-empty" aria-hidden="true">${cardHTML(null, { size: 'sm', back: true })}</span>`
      + '<span class="lob-star-tx"><small>대표 선수</small><b>아직 없어요</b></span>';
  }

  out['lob-xi'] = safe(() => bestXIPitch(save), '');
  // 오늘의 드래프트 (day.js), under the words of the green field. While the 다음 line leads there, the button has no light of its own: one call for one thing
  const nl = drawn = nextOf(app, x), day = dayOf(app), lit = day.dot && !(nl && nl.action.view === 'day');
  out['lob-day'] = `<span class="lob-day-ic" aria-hidden="true">${ic('calendar', 22)}</span><span class="lob-day-tx"><b>${esc(day.k)}</b><small class="num">${esc(day.v)}</small></span>${lit ? '<i class="lob-day-dot" aria-hidden="true"></i>' : ''}`;

  // right column
  if (sp) {
    out['tile-special'] = `<span class="lob-sp-art" aria-hidden="true">${stadiumArtSVG(sp.art)}</span>`
      + `<span class="lob-sp-k">스페셜<span class="lob-sp-k2"> 경기장</span></span><span class="lob-nm">${esc(sp.name)}</span>`
      + `<span class="lob-sp-left">${sp.open ? '' : `${ic('lock', 14)}`}<span>종료까지 <b id="lob-sp-left">${esc(sp.left)}</b></span></span>`;
    // neither the twist's name nor the lock line is written here (the user's "트로피만 글자 삭제" and "이거 삭제")
  } else {
    out['tile-special'] = btnInner('flash', '스페셜 경기장');
  }
  out['tile-tour'] = picInner(pic('tour'), '토너먼트', run ? `${esc(run.def.name)} ${esc(run.roundName)}` : '', run ? '<span class="lob-badge"><span class="badge">진행 중</span></span>' : '');
  // 온라인 대전 (2026-12-20): one match or the 온라인 토너먼트, against other accounts' 베스트 VII
  const onRun = safe(() => G.onlineRun(save), null);
  out['tile-online'] = picInner(pic('online'), '온라인 대전', onRun ? `이전 토너먼트 ${esc(onRun.roundName)}` : '', onRun ? '<span class="lob-badge"><span class="badge">진행 중</span></span>' : '');
  out['tile-stadium'] = picInner(safe(() => stadiumArtSVG('bowl'), ''), '경기장', '입장료 · 상금 · 트로피'); // no count of waiting teams: the 베스트 VII always plays there (2026-12-26)

  // bottom
  const rewardBits = [];
  if (claim.daily) rewardBits.push('출석');
  if (claim.week) rewardBits.push('주간');
  if (claim.missions) rewardBits.push(`미션 ${claim.missions}`);
  if (claim.achievements) rewardBits.push(`업적 ${claim.achievements}`);
  out['tile-rewards'] = `<span class="lob-pic" aria-hidden="true">${pic('gift')}</span><span class="lob-rw-tx"><b>보상${claim.total ? '<span class="lob-rw-x">을 받으세요</span>' : ''}</b><small>${claim.total ? esc(rewardBits.join(' · ')) : '출석 · 미션 · 업적'}</small></span>${badge(claim.total, `받을 보상 ${claim.total}개`)}`;
  out['tile-missions'] = `<span class="lob-pic" aria-hidden="true">${pic('mission')}</span><span class="lob-nm">미션</span><span class="lob-ms-n">${ms.length ? `<b class="num">${ms.filter((m) => m.done).length}</b> / ${ms.length}` : ''}</span>`;
  out['btn-start'] = `<span class="lob-play-ic" aria-hidden="true">${ic(cta.glyph || 'play', 30)}</span><span class="lob-play-tx"><b>플레이</b><small>${esc(firstTeam(app, x) && !save.current ? '첫 드림팀 뽑기' : cta.label)}</small></span>`;
  // the four slots: the 승리 팩 보관함 (a won stadium match puts a pack here; it opens after its grade's wait). A held
  // pack shows as a pack picture in its grade's colours (the user's "이것도 이미지에 보이게" on a slot, 2026-12-20)
  const packs = safe(() => G.packSlots(save, now), []) || [];
  const held = packs.filter(Boolean).length;
  let slots = '';
  for (let k = 0; k < SLOTS; k++) {
    const p = packs[k];
    if (p) {
      slots += `<button type="button" class="lob-slot is-g${esc(p.grade)}${p.ready ? ' is-ready' : ''}" id="lob-slot-${k}" data-slot="${k}"${p.ready ? '' : ` data-open="${esc(p.openAt)}"`}><span class="lob-pk" aria-hidden="true">${packArtSVG(p.grade)}</span><b>${esc(p.name)}</b><small>${p.ready ? '열기' : esc(p.left)}</small>${p.ready ? '' : '<span class="sr-only"> 뒤에 열려요</span>'}</button>`;
    } else {
      slots += '<span class="lob-slot is-empty" aria-hidden="true"></span>';
    }
  }
  const full = held >= SLOTS;
  out['lob-slots'] = `<span class="lob-slots-k sr-only${full ? ' is-full' : ''}">승리 팩 보관함 <b class="num">${esc(held)}</b> / ${SLOTS}${full ? ' · 가득' : ''}</span><span class="lob-slots-row">${slots}</span>${held ? '' : '<span class="sr-only">경기장에서 이기면 팩이 여기에 쌓여요</span>'}`;
  // the league track above 플레이
  out['lob-track'] = `<span class="lob-track-k">리그</span><span class="lob-track-row">${LEAGUES.map((d) => `<span class="lob-step${d.lv === info.lv ? ' is-on' : d.lv < info.lv ? ' is-done' : ''}"><span aria-hidden="true">${leagueBadgeSVG(d.lv, { size: 30 })}</span><small class="num">${esc(trophyText(d.min))}</small></span>`).join('')}</span><span class="sr-only">지금 ${esc(info.name)}</span>`;
  // somebody new has the next thing to do in the place of the leagues (next-line.js; its class: lobbyHTML, refreshLobby)
  if (nl) out['lob-track'] = `<span class="lob-nx-k">다음</span><span class="lob-nx-tx"><b>${esc(nl.title)}</b><small>${esc(nl.why)}</small></span>${ic('chev-right', 20)}`;
  out['lob-sub'] = withTickets(cta.sub || '');

  // small links
  out['tile-daily'] = `${ic('calendar', 24)}<span class="sr-only">출석 보상</span>${ds && ds.canClaim ? '<span class="lob-badge"><span class="badge" aria-hidden="true">1</span><span class="sr-only">받을 수 있어요</span></span>' : ''}`;
  out['lob-more'] = `${MORE_SVG}<span class="sr-only">더 보기</span>`;
  out['tile-codes'] = `${ic('code', 20)}<span>쿠폰</span>`;
  out['tile-odds'] = `${ic('odds', 20)}<span>확률표</span>`;
  out['tile-status'] = `${ic('trophy', 20)}<span>대회 현황</span>`;
  return out;
}

const SLOTS = 4;
const REST_MS = 400;   // as after a result (stadium.js LIST_REST_MS)
const LINKS = ['tile-codes', 'tile-odds', 'tile-status'];
const MORE_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><circle cx="5" cy="12" r="2.1"/><circle cx="12" cy="12" r="2.1"/><circle cx="19" cy="12" r="2.1"/></svg>';

// before the first team 플레이 itself is the next thing and says so ('첫 드림팀 뽑기'): no second line for it
const lineOf = (app, x) => safe(() => nextLine(app.save, app.now(), x), null);
const nextOf = (app, x) => { const l = lineOf(app, x); return l && l.id !== 'first' ? l : null; };
/** The line as it was drawn last: a press goes where the words said (the store may have answered since, up to a second before the next drawing). */
let drawn = null;
const firstTeam = (app, x) => { const l = lineOf(app, x); return !!l && l.id === 'first'; };
/** What the 오늘의 드래프트 button says: { k, v, dot, news }. The results of a day come first, then who has played against my seven (away.js), then the rest (day-rules.js lobbyDay). news = something has come that I have not read. */
function dayOf(app) {
  const ms = new Date(app.now()).getTime(), day = safe(() => lobbyDay(app.save, ms, moreToday(app.save, ms)), { k: '오늘의 드래프트', v: '', dot: false });
  if (/나왔어요$/.test(day.v)) return { ...day, news: true };
  return safe(() => awayNews(app), false) ? { ...day, v: '내 팀이 한 판 했어요', dot: true, news: true } : { ...day, news: false };
}
export const dayNews = (app) => dayOf(app).news;
/** A press on the 다음 line: there it goes, and what is known by that does not come again. */
function goNext(app, x, line) {
  const a = line.action;
  if (line.id === 'level' && a.params) safe(() => L.setGroundLevel(app.save, a.params.id, 1));   // (it says 보통: that is what stands chosen on the ground's card)
  if (opened(app.save, line.id)) app.commit();
  if (line.id === 'pack') { openSlot(app, x, a.params.pack); return; }
  app.sfx('click');
  if (a.lab) app.openLab(); else follow(app, a);
}

export function lobbyHTML(app, x) {
  const p = parts(app, x);
  const b = (id, cls, extra = '') => `<button type="button" id="${id}" class="${cls}"${extra}>${p[id]}</button>`;
  return `<div class="lob-fit"><div class="lob">
  <div class="lob-top">
    ${b('lob-me', 'lob-me', ' title="내 프로필"')}
    <span class="lob-top-br" aria-hidden="true"></span>
    ${b('lob-league', 'lob-league')}
    ${b('lob-set', 'lob-sq', ' title="설정"')}
    ${b('tile-daily', 'lob-sq', ' title="출석 보상"')}
    ${b('lob-mail', 'lob-sq', ' title="우편함"')}
    ${b('lob-inv', 'lob-inv', ' title="가진 아이템"')}
    <span class="lob-top-gap" aria-hidden="true"></span>
    <span class="lob-online" id="lob-online" role="status" hidden><i aria-hidden="true"></i><b class="num" id="lob-online-n">1</b><span class="lob-online-tx">명 접속 중</span></span>
    <button type="button" class="lob-online is-off" id="lob-online-off" title="접속자 수와 거래소가 연결되지 않았어요" hidden><i aria-hidden="true"></i><span>연결 안 됨</span></button>
    ${b('lob-scout', 'lob-scout')}
    ${b('lob-coins', 'lob-coins')}
  </div>
  <div class="lob-stage">
    <section class="lob-center on-green" aria-labelledby="lb-title">
      <div class="lob-art" aria-hidden="true"><img src="hero.webp" alt="" width="876" height="585" decoding="async" fetchpriority="high"></div>
      <div class="lob-copy">
        <p class="lob-eyebrow"><span aria-hidden="true">/// </span>LAB FOOTBALL CUP</p>
        <h1 class="lob-title sr-only" id="lb-title"><span>연구실</span> <span>드림팀</span></h1>
        ${b('lob-day', 'lob-day')}
      </div>
      <div class="lob-xi" id="lob-xi" title="베스트 VII"${p['lob-xi'] ? '' : ' hidden'}>${p['lob-xi']}</div>
      ${worldHTML()}
      ${b('lob-rank', 'lob-rank', ' title="플레이어 순위표"')}
      ${b('lob-star', 'lob-star')}
    </section>
    ${b('tile-records', 'lob-btn has-pic lob-l1')}
    ${b('tile-shop', 'lob-btn has-pic lob-l2')}
    ${b('tile-bestxi', 'lob-btn has-pic lob-l3')}
    ${b('tile-album', 'lob-btn has-pic lob-l4')}
    ${b('tile-trade', 'lob-btn has-pic lob-l5')}
    ${b('tile-friends', 'lob-btn has-pic lob-l6')}
    ${b('tile-arena', 'lob-btn has-pic lob-l7')}
    <div class="lob-right">
      ${b('tile-special', 'lob-btn lob-sp lob-r1')}
      ${b('tile-tour', 'lob-btn has-pic lob-r2')}
      ${b('tile-stadium', 'lob-btn has-pic lob-r3')}
      ${b('tile-online', 'lob-btn has-pic lob-r4')}
    </div>
  </div>
  <div class="lob-bottom">
    <div class="lob-rw">${b('tile-rewards', 'lob-wide lob-reward has-pic')}${b('tile-missions', 'lob-btn has-pic lob-ms')}</div>
    <div class="lob-slots" id="lob-slots">${p['lob-slots']}</div>
    <div class="lob-go">
      ${b('lob-track', `lob-track${nextOf(app, x) ? ' is-next' : ''}`)}
      ${b('btn-start', 'lob-play')}
      <p class="lob-sub lb-cta-sub" id="lob-sub"${p['lob-sub'] ? '' : ' hidden'}>${p['lob-sub']}</p>
    </div>
  </div>
  <div class="lob-foot">
    ${b('lob-more', 'lob-sq lob-more', ' title="더 보기" popovertarget="lob-links"')}
    <nav class="lob-links" id="lob-links" popover aria-label="더 보기">${b('lob-scout-m', 'lob-scout lob-only-m')}${b('lob-inv-m', 'lob-inv lob-only-m')}${LINKS.map((id) => b(id, 'lob-link')).join('')}</nav>
  </div>
</div></div>`;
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
    if (id === 'lob-sub' || id === 'lob-xi') el.hidden = !html;
    if (id === 'lob-track') el.classList.toggle('is-next', html.includes('lob-nx-tx'));
  }
}

/** How many have finished 오늘의 드래프트 after I looked at its table: one count of the store when the lobby is back, then every ten minutes at most. No dot, no message: only the word on the button. */
const DAY = { d: 0, n: 0, at: -Infinity, ask: false };
const DAY_MS = 600000;
const moreToday = (save, ms) => { const s = countSeen(save, ms); return s && s.d === DAY.d ? Math.max(0, DAY.n - s.c) : 0; };
function askToday(app, done) {
  const ms = new Date(app.now()).getTime(), s = countSeen(app.save, ms), ps = app.profiles, t = Date.now();
  if (!s || DAY.ask || !ps || typeof ps.dailyCount !== 'function' || (s.d === DAY.d && t - DAY.at < DAY_MS) || (typeof document !== 'undefined' && document.hidden)) return;
  const had = moreToday(app.save, ms); DAY.ask = true; DAY.at = t; if (DAY.d !== s.d) { DAY.d = s.d; DAY.n = 0; }
  ps.dailyCount(s.d).then((n) => { if (Number.isInteger(n)) DAY.n = n; }, () => {}).finally(() => { DAY.ask = false; if (moreToday(app.save, ms) !== had) done(); });
}

/**
 * The countdowns, once a second (the lobby's timer calls it): the 보관함's waiting packs (seconds show under
 * an hour) and the special's; a pack that became ready or a new special redraws the lobby.
 */
let turn = '';
export function tickLobby(root, app, x) {
  // midnight passed with the lobby open: 오늘의 드래프트 has new cards
  const t = safe(() => dayTurn(new Date(app.now()).getTime()), turn);
  if (t !== turn) { const first = !turn; turn = t; if (!first) refreshLobby(root, app, x); }
  safe(() => lobbyAway(app, () => { if (root.isConnected && app.viewId === 'lobby') refreshLobby(root, app, x); }), null);
  safe(() => askToday(app, () => { if (root.isConnected && app.viewId === 'lobby') refreshLobby(root, app, x); }), null);
  const waiting = root.querySelectorAll('#lob-slots button.lob-slot[data-open]');
  if (waiting.length) {
    const now = safe(() => new Date(app.now()).getTime(), Date.now());
    let due = false;
    for (const b of waiting) {
      const left = (Number(b.dataset.open) || 0) - now;
      if (left <= 0) { due = true; break; }
      const small = b.querySelector('small');
      const text = G.countdownText(left);
      if (small && small.textContent !== text) small.textContent = text;
    }
    if (due) refreshLobby(root, app, x);
  }
  const el = root.querySelector('#lob-sp-left');
  if (!el) return;
  const sp = safe(() => G.specialNow(app.save, app.now()), null);
  if (!sp) return;
  const name = root.querySelector('#tile-special .lob-nm');
  if (name && name.textContent !== sp.name) refreshLobby(root, app, x);
  else el.textContent = sp.left;
}

/** A 보관함 slot: a pack still waiting says how long; a ready one opens (three cards into the 도감). */
function openSlot(app, x, k) {
  const slot = (safe(() => G.packSlots(app.save, app.now()), []) || [])[k];
  if (!slot) return;
  if (!slot.ready) {
    app.sfx('click');
    app.toast(`${slot.name}: ${slot.left} 뒤에 열 수 있어요`);
    return;
  }
  const was = safe(() => lineup(app.save), null);
  const res = safe(() => G.openWinPack(app.save, k, Math.random, app.now()), null);
  if (!res || !res.ok) { app.toast(res && res.reason ? res.reason : '팩을 열지 못했어요'); return; }
  app.commit();
  app.sfx('fanfare');
  app.openModal('pack', { ...res, gain: safe(() => gain(was, lineup(app.save)), null) }); // shop.js: what was in it, and what it did to the team
}

/** The lobby's clicks. x.start() = the 플레이 button (a draft: new, continued, or its result). */
export function onLobbyClick(e, app, x) {
  // the second tap on a dialog's button: the dialog is gone, and the tile under it was never meant
  if (e.isTrusted && app.recentlyClosed && app.recentlyClosed()) return;
  const host = e.currentTarget.parentElement;   // (the lobby itself is gone after go)
  // the second half of a double press must not choose anything on the screen that comes: on the 다음 line it had set a ground to 보통
  const rest = () => { if (host && !app.fast) calmHands(host, REST_MS); };
  const go = (view, params) => { app.sfx('click'); app.go(view, params); rest(); };
  // the 베스트 VII pitch in the middle of the hero opens the 베스트 VII screen
  const xi = e.target.closest('#lob-xi');
  if (xi && e.currentTarget.contains(xi)) { go('bestxi'); return; }
  const b = e.target.closest('button');
  if (!b || !e.currentTarget.contains(b)) return;
  const more = b.closest('#lob-links');
  if (more && more.hidePopover) safe(() => more.hidePopover());
  if (b.classList.contains('lob-slot')) { openSlot(app, x, Number(b.dataset.slot)); return; }
  switch (b.id) {
    case 'btn-start': app.sfx('click'); x.start(); if (app.viewId !== 'lobby') rest(); break;   // (a card of the draft lies there on a narrow phone)
    // from the lobby the 베스트 VII is the team chosen first (the stadium falls back to a drafted team when there is none)
    // the "+" beside the coins leads to where coins are won (the user's "+누르면 상점 말고 경기장 메뉴 가게", 2026-12-21)
    case 'lob-track': { if (drawn) { goNext(app, x, drawn); if (app.viewId !== 'lobby') rest(); } else go('stadium', { tab: 'stadium', at: G.BESTXI_AT }); break; }
    case 'lob-league': case 'tile-stadium': case 'lob-coins': go('stadium', { tab: 'stadium', at: G.BESTXI_AT }); break;
    case 'lob-set': app.sfx('click'); app.openModal('settings'); break;
    case 'tile-special': go('stadium', { tab: 'special' }); break;
    case 'tile-tour': go('stadium', { tab: 'cup' }); break;
    case 'tile-online': go('stadium', { tab: 'online' }); break;
    case 'lob-scout': case 'lob-inv': case 'lob-scout-m': case 'lob-inv-m': case 'tile-shop': go('shop'); break;
    case 'lob-star': case 'tile-bestxi': go('bestxi'); break;
    case 'tile-album': go('album'); break;
    case 'tile-trade': go('trade'); break;
    case 'tile-friends': go('friends'); break;
    case 'tile-arena': go('arena'); break;
    case 'lob-day': go('day', safe(() => awayNews(app), false) ? { mode: 'away' } : undefined); break;   // (a draft under way opens at once otherwise)
    case 'lob-me': go('profile', { from: 'lobby' }); break;
    case 'lob-mail': go('mail'); break;
    case 'lob-rank': go('rank'); break;
    case 'tile-records': go('records'); break;
    case 'tile-missions': go('missions'); break;
    case 'tile-rewards': {
      // the daily reward first (its own dialog), else the missions and achievements
      const daily = safe(() => L.dailyStatus(app.save, app.now()), null);
      app.sfx('click');
      if (daily && daily.canClaim) app.openModal('daily');
      else { app.go('missions'); rest(); }
      break;
    }
    case 'tile-daily': app.sfx('click'); app.openModal('daily'); break;
    case 'tile-codes': app.sfx('click'); app.openModal('codes'); break;
    case 'tile-odds': app.sfx('click'); app.openModal('odds'); break;
    case 'tile-status': app.sfx('click'); app.openModal('status'); break;
    default: break;
  }
}
