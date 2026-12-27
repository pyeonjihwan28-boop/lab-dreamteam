// stadium.js - the 경기장 리그 screen (SPEC 3.19, 4.10; DEC-0016, the user's decisions of 2026-12-19).
// Classes are prefixed st-. One view, three tabs: 경기장 (the nine stadiums of the five leagues), 스페셜 (the
// special stadium open now, with its countdown) and 토너먼트 (the cups, their three prizes and the run in
// progress). Above them: the player's league (badge, 트로피, the way to the next league, the relegation
// line) and the finished team that plays next - one 출전 per draft.
// A match: league.js settles the whole result in the save first; this screen stores the save at once
// (app.store.save, so closing or reloading cannot undo a loss) and then shows the match - the score ticking
// up goal by goal, then the result with coins, 트로피 and any promotion or relegation. The header coins
// and the achievement toasts wait for the reveal's end (app.commit there, on skip, and in leave()).
// Every timer ends in leave(). Reduced motion or the 빠른 진행 setting shows the result at once.
// 승부차기 (2026-12-20): a knockout match that is level comes back unsettled (res.shootout). After the goals the
// result box holds the shootout instead: the player picks left / centre / right for each of their kicks
// (league.shootoutKick; the opponent's kick of the pair plays by itself), every kick is stored at once, and
// the last one brings the settled result. A shootout that waits is shown first whenever the screen opens.
// 온라인 토너먼트 · 친선 경기 (the user's "여기에 온라인 토너먼트 하고 친선 경기도 추가해" on the tabs, 2026-12-20): two more
// tabs. 온라인 토너먼트 reads other accounts' profiles once, when the player enters (app.profiles.top), and keeps the
// seven teams in the save; 친선 경기 lists the friends with their profiles (app.profiles.getMany) and plays one match
// that changes nothing. Both show their matches with the same reveal as every other match.

import { LAB, FORMATIONS, hashStr } from './data.js';
import * as L from './logic.js';
import * as G from './league.js';
import { LEAGUES, CUP_ROUNDS, PROMO_SHIELD, CUP_DAY_STEP, LEVEL_NAMES, trophyText, trophyChange } from './league-data.js';
import { LEVELS } from './live-tactics.js';
import { friendLabel } from './hub.js';
import { accountHTML, avatarHTML } from './avatar.js';
import { onlineState } from './profile.js';
import { esc, fmt, coinHTML, miniCardHTML } from './components.js';
import * as TK from './tickets.js';
import { ticketsHTML, gotTicketsHTML, ticketCellHTML, ticketIcon, withTickets } from './ticket-view.js';
import { emblemSVG, icon, leagueBadgeSVG, stadiumArtSVG, goalSceneSVG, GOAL_GEOM, packArtSVG } from './art.js';
import { buildScenes } from './highlight.js';
import { createReel } from './view/reel.js';
import { KITS } from './view/match-view.js';
import { inviteDuel, askBet, linkFailText, claimMatch, playedElsewhere, awayBack } from './live.js';
import { playAway } from './away.js';
import { calmHands } from './ui.js';
import { MATCH_SECONDS } from './live-sim.js';
import { openCup4 } from './cup4.js';

const TABS = [
  { id: 'stadium', name: '경기장' },
  { id: 'special', name: '스페셜' },
  { id: 'cup', name: '토너먼트' },
  { id: 'labcup', name: '연구실 대회' },   // the 베스트 VII's own 대회 (2026-12-26, the owner: "여기에 방금 말한 대회도 베스트 VII로 하는 새로운 창 만들어서 넣어")
  { id: 'online', name: '온라인 대전' },   // inside: 온라인 대전 (one match) and 온라인 토너먼트 (the user, 2026-12-20)
];
// 친선 경기 is no tab: the friends window opens it (go('stadium', { friendly: <friend id> })), the user's
// "친선경기는 친구 창에서 요청" (2026-12-20).
const T = { lead: 500, goal: 620, end: 520 };   // reveal timing (ms)
const PK_T = { shot: 950, gap: 700, end: 900 }; // 승부차기: one kick, the pause before the opponent's, the pause after a pair (ms)
const LIST_REST_MS = 400;                       // back from a result: the second half of a double press chooses nothing on the screen that comes (ms)
const REFRESH_GAP = 500;                        // 보상 갱신: a press this soon after one is a double click's second (ms)
const POS_ORDER = { FW: 0, MF: 1, DF: 2, GK: 3 };

function ic(name, size = 20) {
  try { return icon(name, { size }); } catch (err) { return ''; }
}
const trophyHTML = (n, sign = '') => `<span class="st-tr">${ic('trophy', 18)}<b class="num">${sign}${esc(trophyText(n))}</b></span>`;
const signed = (n) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '0');

/** Paper badge with "드림": the drafted team has no lab emblem. */
function dtEmblem(size) {
  return `<svg class="st-dt" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">`
    + '<circle cx="20" cy="20" r="18" fill="#ffffff" stroke="#121212" stroke-width="2.5"/>'
    + '<text x="20" y="25.4" text-anchor="middle" font-family="Gothic A1,system-ui,sans-serif" font-weight="900"'
    + ' font-size="15" fill="#121212" textLength="25" lengthAdjust="spacingAndGlyphs">드림</text></svg>';
}

/** Dark badge with "상대": another account's 베스트 VII has no lab emblem either. */
function rivalEmblem(size) {
  return `<svg class="st-dt st-rival" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">`
    + '<circle cx="20" cy="20" r="18" fill="#121212" stroke="#ffffff" stroke-width="2.5"/>'
    + '<text x="20" y="25.4" text-anchor="middle" font-family="Gothic A1,system-ui,sans-serif" font-weight="900"'
    + ' font-size="15" fill="#ffffff" textLength="25" lengthAdjust="spacingAndGlyphs">상대</text></svg>';
}
const oppEmblem = (opp, size) => (opp.player ? rivalEmblem(size) : emblemSVG(opp.lab, { size }));

/* ---------- pieces ---------- */

/** ssn = league.seasonInfo: the 레전드 시즌 of a player in the last league (its rank, the way to the next one, its last day). */
function leagueHTML(info, ssn = null) {
  const notes = [];
  if (info.next) notes.push(`${esc(info.next.name)}까지 트로피 <b class="num">${esc(trophyText(info.toNext))}</b>`);
  else if (ssn) {
    notes.push(`${esc(ssn.name)} <b id="st-ssn">${esc(ssn.rank.name)}</b>`);
    // at the last rank the best season of one's own is what is left to beat
    if (ssn.next) notes.push(`${esc(ssn.next.name)}까지 트로피 <b class="num">${esc(trophyText(ssn.toNext))}</b>`);
    else if (ssn.record > ssn.top) notes.push(`최고 기록까지 트로피 <b class="num">${esc(trophyText(ssn.record - ssn.top))}</b>`);
    if (ssn.more) notes.push(`등급 기록까지 <b class="num" id="st-ssn-more">${esc(ssn.more)}</b>경기`);
    notes.push(`${esc(ssn.end)}까지`);
  } else notes.push('가장 높은 리그예요');
  if (info.shield > 0) notes.push(`승격 보호 <b class="num">${esc(info.shield)}</b>경기 남음`);
  // the line counts for the 트로피 left after a loss, not for the ones before it (league.settleStadium); one line on a phone
  else if (info.relegAt !== null && !(ssn && ssn.top > 0)) notes.push(`패배\u00a0후\u00a0<b class="num">${esc(trophyText(info.relegAt))}</b>\u00a0미만이면\u00a0강등`);
  const way = info.next ? info.progress : ssn ? ssn.progress : 1;
  return `<section class="st-lg" aria-label="내 리그">
    <span class="st-lg-badge" aria-hidden="true">${leagueBadgeSVG(info.lv, { size: 72 })}</span>
    <div class="st-lg-main">
      <p class="st-lg-name"><b id="st-lg-name">${esc(info.name)}</b><span class="en" aria-hidden="true">${esc(info.en)} LEAGUE</span></p>
      <p class="st-lg-tr" id="st-lg-tr">${ic('trophy', 22)}<b class="num">${esc(trophyText(info.trophies))}</b><span>트로피</span></p>
      <span class="bar" role="img" aria-label="${info.next ? `다음 리그까지 ${Math.round(way * 100)}%` : ssn && ssn.next ? `시즌 ${esc(ssn.next.name)}까지 ${Math.round(way * 100)}%` : '최고 리그'}"><i style="width:${(way * 100).toFixed(1)}%"></i></span>
      <p class="st-lg-note st-lg-notes">${notes.map((n, i) => `<span>${i ? '<i aria-hidden="true"> · </i>' : ''}${n}</span>`).join('')}</p>
      ${ssn ? '<p class="st-lg-note" id="st-ssn-rule">매달 1일 새 시즌 · 레전드 기준을 넘은 트로피만 절반으로</p>' : ''}
    </div>
  </section>`;
}

/** teams = league.entryTeams: the drafted teams that have not played yet, then the 베스트 VII (half rewards). cup = on the 토너먼트 tab. */
function teamHTML(teams, at, run, save = null, cup = false) {
  // where its matches cost 티켓 (tickets.js; `save` is given there): how many of each kind there are, in the place of the count of a day that ended with them
  const bxDayText = () => (save
    ? `<span class="st-tk" id="st-tk">${ticketsHTML(save)}</span>`
    : `출전 무제한${cup && CUP_DAY_STEP ? ` · 같은 날 다시 참가하면 상대 전력 +${CUP_DAY_STEP}` : ''}`);
  if (!teams.length) {
    return `<section class="st-team is-empty" aria-label="출전할 팀">
      <div class="st-team-tx"><b>출전할 팀이 없어요</b><span id="st-team-note">드래프트한 팀으로 한 번 출전${run ? ' · 진행 중인 토너먼트는 아래' : ''}</span></div>
      <button type="button" id="st-draft" class="btn btn-primary" data-act="draft">${ic('play', 18)}<span>드래프트하러 가기</span></button>
    </section>`;
  }
  const cur = teams.find((t) => t.at === at) || teams[0];
  const drafted = teams.filter((t) => !t.bestxi).length;
  const pick = teams.length > 1
    // (2026-12-26, the owner on this select: "여기서 베스트 VII로 고정하고(그냥 선택창 없애)" - nobody sees it any more: the screen opens on the 베스트 VII, and only the
    //  draft's own "이 팀으로 경기장 출전" still brings its team here. It stays in the page, hidden, for that one way in)
    ? `<label class="st-team-pick" hidden><span class="sr-only">출전할 팀 고르기</span><select id="st-team-sel" tabindex="-1" aria-hidden="true">${teams.map((t) => `<option value="${esc(t.at)}"${t.at === cur.at ? ' selected' : ''}>${esc(t.label)} · 경기력 ${esc(t.power)}${t.bestxi && G.BESTXI_HALVES ? ' · 보상 절반' : ''}</option>`).join('')}</select></label>`
    : '';
  if (cur.bestxi) {
    return `<section class="st-team is-bx" aria-label="출전할 팀">
      <span class="st-team-em" aria-hidden="true">${dtEmblem(44)}</span>
      <div class="st-team-tx"><b>${esc(cur.label).replace(/ · 평점 .*$/, '<span class="st-team-rt">$&</span>')}</b>
        <span id="st-team-note"><span class="st-pw">경기력 <b class="num">${esc(cur.power)}</b></span><i class="st-dot"> · </i>${bxDayText()}${G.BESTXI_HALVES ? ` · <em class="st-half">입장료와 보상은 절반</em>${drafted ? '' : ' · 드래프트 팀은 보상 전부'}` : ''}</span>
      </div>${pick}${drafted ? '' : `<button type="button" id="st-draft" class="btn btn-ghost btn-sm" data-act="draft">${ic('play', 16)}<span>드래프트하러 가기</span></button>`}
    </section>`;
  }
  return `<section class="st-team" aria-label="출전할 팀">
    <span class="st-team-em" aria-hidden="true">${dtEmblem(44)}</span>
    <div class="st-team-tx"><b>${esc(cur.label)}</b>
      <span id="st-team-note">경기력 <b class="num">${esc(cur.power)}</b>${cur.power !== cur.rating ? ` <small>(강화 별 포함 · 드래프트 평점 ${esc(cur.rating)})</small>` : ''} · 이 팀의 출전은 한 번이에요${drafted > 1 ? ` · 기다리는 팀 ${esc(drafted)}팀` : ''}</span>
    </div>${pick}
  </section>`;
}

/** The prize of a stadium / special as the chosen team gets it (half = the 베스트 VII plays). */
function prizeLine(def, half = false) {
  const coins = half ? G.halfPrize(def.coins) : def.coins;
  const trophies = half ? G.halfPrize(def.trophies) : def.trophies;
  const parts = [];
  if (coins) parts.push(coinHTML(coins));
  parts.push(trophyHTML(trophies));
  return parts.join('<i class="st-plus" aria-hidden="true">+</i>') + (half && G.BESTXI_HALVES ? '<small class="st-half">절반</small>' : '');
}
/**
 * 추천 오버롤 (the user's "경기별 추천 오버롤도 넣어", 2026-12-20; made to fit at "경기장 별 추천 오버롤을 더 잘맞게",
 * 2026-12-21): league.recOvr of the stadium (its opponent's strength and its twist, from the measured win rates),
 * green when the chosen team (경기력 `power`, null without a team) reaches it; and under it that team's own
 * 예상 승률 there (`odds`, league.teamOdds: exactly what the engine gives that team).
 */
function recHTML(def, power, odds = null) {
  const rec = G.recOvr(def);
  const has = !(power === null || power === undefined);
  const cls = !has ? '' : power >= rec ? ' is-ok' : ' is-low';
  const mine = odds ? `<div class="st-odds${power >= rec ? ' is-ok' : odds.win >= 40 ? ' is-mid' : ' is-low'}"><dt>내 팀 예상 승률</dt><dd><b class="num">${esc(odds.win)}%</b><small>무 ${esc(odds.draw)}% · 패 ${esc(odds.loss)}%</small></dd></div>` : '';
  return `<div class="st-rec${cls}"><dt>추천 오버롤</dt><dd><b class="num">${esc(rec)}</b> 이상</dd></div>${mine}`;
}
/** 상대 전력: from the weakest to the strongest team that may come to the chosen one (league.oppRange), marked when it is raised. */
function oppHTML({ lo, hi, up }) {
  return `<div class="st-opp${up ? ' is-up' : ''}"><dt>상대 전력</dt><dd><b class="num">${esc(lo === hi ? lo : `${lo}~${hi}`)}</b>${up ? '<small>내 팀에 맞춰 상승</small>' : ''}</dd></div>`;
}
/**
 * 난이도 (2026-12-27, the owner's "쉬움, 보통, 어려움 있게 … 각 경기장별로 다 있게"): a row of three in the shape of the game's other choices. The one chosen there
 * last is on (logic.js groundLevel), with `save` the number of its 티켓 stands beside it; another one changes the numbers of the card at once, 출전 stays one press. `rows` = [{ v, name }].
 */
const levelsHTML = (rows, on, act, id = '', save = null) => `<div class="seg st-lv" role="group" aria-label="난이도">${rows.map((x) => `<button type="button" data-act="${act}"${id ? ` data-id="${esc(id)}"` : ''} data-v="${esc(x.v)}" aria-pressed="${x.v === on}">${esc(x.name)}${save ? ticketNo(save, x.v) : ''}</button>`).join('')}</div>`;
/** The tickets of a 난이도 on its button, where a match costs one. */
const ticketNo = (save, v) => { const n = TK.count(save, TK.kindOf(v)); return `${ticketIcon(TK.kindOf(v), 14)}<small class="num${n ? '' : ' is-out'}"><span class="sr-only">티켓 </span>${TK.shown(n)}</small>`; };
const GROUND_ROWS = LEVEL_NAMES.map((name, v) => ({ v, name }));
const HAND_ROWS = LEVELS.map((l) => ({ v: l.id, name: l.name }));
/** Over a button that nobody can press without a team: why, and the way out of it. */
const NO_TEAM = '<button type="button" class="st-lock st-noteam" data-act="draft"><span>팀이 없어요 · <u>드래프트하러 가기</u></span></button>';
/** The 출전 button of a stadium / special, or why it cannot be pressed. */
function goHTML(s, hasTeam, save = null) {
  if (!s.open) return `<p class="st-lock">${ic('lock', 18)}<span>${esc(s.lockText)}</span></p>`;
  const fee = s.free ? '무료' : coinHTML(s.fee);
  if (!hasTeam) return `${NO_TEAM}<button type="button" class="btn btn-primary st-go" disabled aria-describedby="st-team-note"><span>출전</span><i aria-hidden="true">·</i>${fee}</button>`;
  if (save && !TK.canPlay(save, s.level || 0)) {   // none of this 난이도: where they come from, and what can be played now
    const k = TK.kindOf(s.level), why = s.level ? `<p class="st-notk">${ticketIcon(k, 16)}<span><span class="sr-only">${esc(TK.NAME[k])} </span>없음 · ${esc(TK.sources(k))}</span></p>` : '';
    return why + (s.level && TK.canPlay(save, 0) ? `<button type="button" class="btn btn-primary st-go" data-act="lv" data-id="${esc(s.id)}" data-v="0"><span>쉬움으로 하기</span></button>`
      : `<button type="button" class="btn btn-primary st-go" data-act="draft"><span>${withTickets(`드래프트하고 쉬움 티켓 ${TK.T.draft.e}장 받기`, 17)}</span></button>`);
  }
  if (!s.canPay) return `<button type="button" class="btn st-go" disabled><span>코인 부족</span><i aria-hidden="true">·</i>${fee}</button>`;
  return `<button type="button" class="btn btn-primary st-go" data-act="play" data-id="${esc(s.id)}"><span>출전</span><i aria-hidden="true">·</i>${fee}</button>`;
}

/** The whole result in the window, clear of what floats at its foot (scroll-margin in stadium.css); one that is taller than the window from its first word. */
export function seeResult(box, root) {
  if (!box || !box.scrollIntoView) return;
  // (from the box that slides in, 6 px as it comes: measured from outside it, a result that fits was taken for too tall)
  const at = (e) => e.getBoundingClientRect(), top = box.querySelector('.st-res') || box, whole = (e) => at(e).bottom - at(top).top + 72 <= root.clientHeight;
  const big = box.querySelector('.btn-lg'), last = box.querySelector('.st-res-acts > :last-child');
  // on the narrowest phones 로비로 reaches into the corner of 랩's button: there it stands clear of it too, if the result still fits
  const see = last && at(last).right > root.clientWidth - 64 && whole(last) ? last : big, fits = !see || whole(see);
  try { (fits && see ? see : box).scrollIntoView({ block: fits ? 'nearest' : 'start' }); } catch (err) { /* ignore */ }
}

/**
 * The order of the list (2026-12-26; it was s1 to s9): the open ones from the player's own league down - those that can be paid
 * first, so nobody without coins looks for the free one - and then the locked ones, the next league first.
 */
export function listOrder(list) {
  const kind = (s) => (!s.open ? 2 : s.canPay ? 0 : 1);
  return list.map((s, i) => ({ s, i })).sort((a, b) => kind(a.s) - kind(b.s) || (a.s.open ? b.s.lv - a.s.lv : a.s.lv - b.s.lv) || a.i - b.i).map((x) => x.s);
}

/** Under 20 % the question before a match says so once. */
const HARD = (win) => (win < 20 ? '. 지금 팀으로는 이기기 어려워요' : '');
/** 입장료 as a line of its own: only where the 출전 button does not say it (a locked one, a free entry). */
const feeRow = (s) => (s.open && !s.free ? '' : `<div><dt>입장료</dt><dd>${coinHTML(s.baseFee)}</dd></div>`);

/** mine = { power, odds, opp } of the chosen team there (Screen.draw). */
function stadiumCardHTML(s, hasTeam, half, mine, save = null) {
  const lg = LEAGUES[s.lv - 1];
  return `<article class="st-card" data-id="${esc(s.id)}" aria-label="${esc(`${s.name}, ${lg.name}`)}">
    <div class="st-card-art" aria-hidden="true">${stadiumArtSVG(s.art)}<span class="st-card-lv">${leagueBadgeSVG(s.lv, { size: 34 })}</span></div>
    <div class="st-card-body">
      <div class="st-card-h"><h3>${esc(s.name)}</h3>
      <p class="st-card-lg">${esc(lg.name)}${s.free ? ' · 코인이 모자라 무료로 출전해요' : ''}</p></div>
      <dl class="st-kv">
        <div><dt>상금</dt><dd>${prizeLine(s, half)}</dd></div>
        ${feeRow(s)}
        ${oppHTML(mine.opp)}
        ${recHTML(s, mine.power, mine.odds)}
      </dl>
      ${levelsHTML(GROUND_ROWS, s.level || 0, 'lv', s.id, save)}
      ${goHTML(s, hasTeam, save)}
    </div>
  </article>`;
}
/** A stadium that is not open yet: a low card with what it takes to open it, what it pays and what it costs. */
function lockedCardHTML(s, half, mine) {
  const lg = LEAGUES[s.lv - 1];
  return `<article class="st-card is-locked" data-id="${esc(s.id)}" aria-label="${esc(`${s.name}, ${lg.name}`)}">
    <div class="st-card-art" aria-hidden="true">${stadiumArtSVG(s.art)}<span class="st-card-lv">${leagueBadgeSVG(s.lv, { size: 28 })}</span></div>
    <div class="st-card-body">
      <h3>${esc(s.name)}</h3>
      <p class="st-lock">${ic('lock', 16)}<span>${esc(s.lockText)}</span></p>
      <dl class="st-kv">
        <div><dt>상금</dt><dd>${prizeLine(s, half)}</dd></div>
        ${feeRow(s)}
        ${recHTML(s, mine.power)}
      </dl>
    </div>
  </article>`;
}

function specialHTML(sp, hasTeam, half, mine, save = null) {
  const lg = LEAGUES[sp.lv - 1];
  return `<article class="st-card st-sp${sp.open ? '' : ' is-locked'}" data-id="${esc(sp.id)}" aria-label="${esc(`스페셜 경기장 ${sp.name}`)}">
    <div class="st-card-art" aria-hidden="true">${stadiumArtSVG(sp.art)}<span class="st-card-lv">${leagueBadgeSVG(sp.lv, { size: 34 })}</span></div>
    <div class="st-card-body">
      <p class="st-sp-left">${ic('calendar', 18)}<span>종료까지 <b id="st-left">${esc(sp.left)}</b></span></p>
      <h3>${esc(sp.name)}</h3>
      <p class="st-card-lg">${esc(lg.name)} 스페셜</p>
      <p class="st-twist"><b>${esc(sp.twistName)}</b></p>
      <dl class="st-kv">
        <div><dt>상금</dt><dd>${prizeLine(sp, half)}</dd></div>
        ${feeRow(sp)}
        ${oppHTML(mine.opp)}
        ${recHTML(sp, mine.power, mine.odds)}
      </dl>
      ${sp.open ? levelsHTML(GROUND_ROWS, sp.level || 0, 'lv', sp.id, save) : ''}
      ${goHTML(sp, hasTeam, save)}
    </div>
  </article>
  <p class="st-sp-next">다음 스페셜: <b>${esc(sp.next.name)}</b> (${esc(sp.next.twistName)} · ${esc(LEAGUES[sp.next.lv - 1].name)}부터)</p>`;
}

const ITEM_ICON = { reroll: 'ticket', charm: 'charm', mom: 'mom', pick: 'star' };

/**
 * One tournament reward as a picture (the user's "요거 각 보상 이미지로" on the list, 2026-12-20): the card itself, a
 * sealed pack in its grade's card colours, or the item's icon. The count stands on its corner; the words follow below.
 */
function offerPicHTML(o, byId) {
  let pic = '';
  if (o.kind === 'card') {
    const card = byId && byId[o.cardId];
    pic = card ? miniCardHTML(card) : `<span class="st-of-item">${ic('album', 34)}</span>`;
  } else if (o.kind === 'pack') {
    pic = `<span class="st-of-pack">${packArtSVG(o.grade)}</span>`;
  } else {
    pic = `<span class="st-of-item is-${esc(o.key)}">${ic(ITEM_ICON[o.key] || 'gift', 38)}</span>`;
  }
  return `<span class="st-of-pic is-${esc(o.kind)}" aria-hidden="true">${pic}<b class="st-of-n num">×${esc(fmt(o.n))}</b></span>`;
}

/** A cup's three rewards in round order; the 트로피 are what winning that round adds (o.gain), as its result says. */
function offersHTML(offers, won = -1, byId = null, cupId = '', had = false) {
  return `<ol class="st-offers">${offers.map((o, i) => `<li class="${i < won ? 'is-won' : ''}">
      <span class="st-of-rd">${esc(CUP_ROUNDS[i])} 승리</span>
      ${offerPicHTML(o, byId)}
      <span class="st-of-tx">${esc(o.text)}</span>
      <span class="st-of-mile">${trophyHTML(o.gain, '+')}${i === CUP_ROUNDS.length - 1 && TK.ON && TK.T.cup[cupId] ? ticketCellHTML(TK.T.cup[cupId], had) : ''}</span>
    </li>`).join('')}</ol>`;
}

/** A further run at the same cup on one day meets stronger opponents (league.cupDay): "오늘 2번째 참가 · 상대 전력 +3", '' for the first. */
const cupAgain = (c) => (c && c.up > 0 && !c.running ? `오늘 ${c.today + 1}번째 참가 · 상대 전력 +${c.up}` : '');

function cupCardHTML(c, hasTeam, anyRun, byId, power = null, win = null) {
  const rec = G.cupRec(c);
  const lg = LEAGUES[c.lv - 1];
  let go;
  if (!c.open) go = `<p class="st-lock">${ic('lock', 18)}<span>${esc(c.lockText)}</span></p>`;
  else if (c.running) go = '<p class="st-lock is-run"><span>진행 중이에요. 위에서 이어 가요.</span></p>';
  else {
    const dis = !hasTeam || !c.canPay || anyRun;
    const why = anyRun ? '다른 토너먼트 진행 중' : !c.canPay ? '코인 부족' : '참가';
    const refresh = `<button type="button" class="btn btn-ghost btn-sm st-refresh" data-act="refresh" data-id="${esc(c.id)}"${anyRun ? ' disabled' : ''}>${ic('reroll', 16)}<span><span class="sr-only">보상 </span>갱신</span><i aria-hidden="true">·</i>${c.refreshFree ? '오늘 무료' : coinHTML(c.refreshCost)}</button>`;
    go = `${hasTeam ? '' : NO_TEAM}<div class="st-cup-acts">${refresh}<button type="button" class="btn btn-primary st-go"${dis ? ' disabled' : ` data-act="cup" data-id="${esc(c.id)}"`}${!hasTeam ? ' aria-describedby="st-team-note"' : ''}><span>${esc(why)}</span><i aria-hidden="true">·</i>${coinHTML(c.fee)}</button></div>`;
  }
  return `<article class="st-cup${c.open ? '' : ' is-locked'}" data-id="${esc(c.id)}" aria-label="${esc(`토너먼트 ${c.name}`)}">
    <header class="st-cup-head"><span aria-hidden="true">${leagueBadgeSVG(c.lv, { size: 34 })}</span><h3>${esc(c.name)}</h3><span class="st-cup-fee">입장료 ${coinHTML(c.fee)}</span></header>
    <p class="st-card-lg">${esc(lg.name)}부터 · 8강 → 4강 → 결승 · <span class="st-rec-in${power === null ? '' : power >= rec ? ' is-ok' : ' is-low'}">추천 오버롤 <b class="num">${esc(rec)}</b> 이상</span>${win === null ? '' : ` · <span class="st-odds-in">내 팀 우승 확률 <b class="num">${esc(win)}%</b></span>`}${cupAgain(c) ? ` · <span class="st-cup-up">${esc(cupAgain(c))}</span>` : ''}</p>
    ${offersHTML(c.offers, -1, byId, c.id, c.had)}
    ${c.open && !c.running ? levelsHTML(GROUND_ROWS, c.level || 0, 'lv', c.id) : ''}
    ${go}
  </article>`;
}

function runHTML(run, byId, had = false) {
  const steps = CUP_ROUNDS.map((r, i) => `<li class="${i < run.won ? 'is-done' : i === run.won ? 'is-now' : ''}"><span>${esc(r)}</span></li>`).join('');
  return `<section class="st-run" aria-label="진행 중인 토너먼트">
    <div class="sec-head"><h2>${esc(G.placeName(run.def))}</h2><span class="en" aria-hidden="true">IN PROGRESS</span></div>
    <ol class="st-run-steps">${steps}</ol>
    ${offersHTML(run.offers, run.won, byId, run.def.id, had)}
    <p class="st-hint">${run.bx && G.BESTXI_HALVES ? '베스트 VII 참가: 입장료·보상·트로피 절반 · ' : ''}같은 팀(경기력 <b class="num">${esc(run.power)}</b>)으로 결승까지 · 져도 받은 보상은 그대로</p>
    <button type="button" id="st-cup-next" class="btn btn-primary btn-lg btn-block" data-act="round">${ic('play', 20)}<span>${esc(run.roundName)} 경기 시작</span></button>
  </section>`;
}

/* ---------- 연구실 대회 (베스트 VII) ---------- */

const LC_PLACE = ['', '우승', '준우승', '3위', '4위'];
/** The tab of the 베스트 VII's 연구실 대회: what it costs and pays, or the run under way with its table, its matches and the button for the next one. */
function labCupHTML(run, offer) {
  const prizes = `<ul class="st-lc-prizes"><li><span>예선 승리</span>${coinHTML(offer.prizes.group)}</li><li><span>예선 무승부</span>${coinHTML(offer.prizes.draw)}</li>
    <li><span>3·4위전 승리</span>${coinHTML(offer.prizes.po[0])}</li><li><span>2·3위전 승리</span>${coinHTML(offer.prizes.po[1])}</li><li><span>결승 승리</span>${coinHTML(offer.prizes.po[2])}</li></ul>`;
  const rules = '<p class="st-hint">연구실 세 팀과 예선 세 경기 · 순위에 따라 4위와 3위가 3·4위전, 이긴 팀이 2위와 2·3위전, 이긴 팀이 1위와 결승 · 크게 이기면 상금이 조금 더 많아요 · ' + withTickets('쉬움 티켓 1장으로 결승까지 가요') + '</p>';
  if (!run || run.done) {
    const last = run && run.done ? `<p class="st-lc-last">지난 대회 <b>${esc(LC_PLACE[run.place] || '')}</b> · 받은 상금 ${coinHTML(run.won)}</p>` : '';
    const why = !offer.team ? '베스트 VII가 아직 없어요. 카드를 7장 모아 주세요' : !offer.ticket ? `쉬움 티켓이 없어요. 드래프트하면 ${TK.T.draft.e}장 받아요` : !offer.canPay ? '코인이 부족해요' : '';
    return `<section class="st-lc" aria-label="연구실 대회">
      <div class="sec-head"><h2>연구실 대회</h2><span class="en" aria-hidden="true">LAB CUP</span></div>
      ${last}
      <p class="st-lc-fee">참가비 ${coinHTML(offer.fee)}${offer.team ? ` · 베스트 VII 경기력 <b class="num">${esc(offer.team.power)}</b>` : ''}</p>
      ${prizes}${rules}
      <button type="button" id="st-lc-start" class="btn btn-primary btn-lg btn-block" data-act="lc-start"${why ? ' disabled' : ''}>${ic('play', 20)}<span>대회 참가</span></button>
      ${why ? `<p class="st-hint" id="st-lc-why">${withTickets(why)}</p>` : ''}
    </section>`;
  }
  const table = `<table class="st-lc-table"><thead><tr><th>순위</th><th>팀</th><th>경기</th><th>승</th><th>무</th><th>패</th><th>득실</th><th>승점</th></tr></thead><tbody>${run.table.map((t, i) => `<tr class="${t.id === -1 ? 'is-me' : ''}"><td class="num">${i + 1}</td><td>${esc(t.name)}</td><td class="num">${t.p}</td><td class="num">${t.w}</td><td class="num">${t.d}</td><td class="num">${t.l}</td><td class="num">${t.gf - t.ga > 0 ? '+' : ''}${t.gf - t.ga}</td><td class="num"><b>${t.pts}</b></td></tr>`).join('')}</tbody></table>`;
  const sc = (a, b) => (Number.isFinite(a) ? `<b class="num">${a} : ${b}</b>` : '<i>예정</i>');
  const days = run.days.map((d) => `<li><span class="st-lc-no">예선 ${d.no}차전</span><span class="is-me">드림팀 ${sc(d.mine.gf, d.mine.ga)} ${esc(d.mine.opp)}</span><span>${esc(d.other.a)} ${sc(d.other.ga, d.other.gb)} ${esc(d.other.b)}</span></li>`).join('');
  const steps = run.steps.map((p) => `<li><span class="st-lc-no">${esc(p.name)}</span><span class="${p.mine ? 'is-me' : ''}">${esc(p.a)} ${sc(p.ga, p.gb)} ${esc(p.b)}${p.pk ? ` <small>(승부차기 ${p.pk[0]}:${p.pk[1]})</small>` : ''}</span><span>${esc(p.w)} 승리</span></li>`).join('');
  const next = run.next ? `<button type="button" id="st-lc-next" class="btn btn-primary btn-lg btn-block" data-act="lc-play">${ic('play', 20)}<span>${esc(run.next.name)} · ${esc(run.next.opp.short)} (전력 ${esc(run.next.opp.power)}) 경기 시작</span></button>` : '';
  return `<section class="st-lc" aria-label="진행 중인 연구실 대회">
    <div class="sec-head"><h2>연구실 대회</h2><span class="en" aria-hidden="true">IN PROGRESS</span></div>
    <p class="st-lc-fee">지금까지 받은 상금 ${coinHTML(run.won)}</p>
    ${table}
    <ol class="st-lc-days">${days}${steps}</ol>
    ${next}
    ${rules}
  </section>`;
}

/* ---------- 온라인 토너먼트 ---------- */

function onPrizesHTML(prizes, won = -1) {
  return `<ol class="st-on-prizes">${prizes.map((p, i) => `<li class="${i < won ? 'is-won' : ''}">
      <span class="st-of-rd">${esc(CUP_ROUNDS[i])} 승리</span>
      <span class="st-on-gain">${coinHTML(p.coins)}<i class="st-plus" aria-hidden="true">+</i>${trophyHTML(p.trophies)}</span>
    </li>`).join('')}</ol>`;
}

/** How many accounts the 대전's 상대 고르기 lists at most (the nearest by 경기력). */
const RIVALS_SHOWN = 12;

/** 온라인 대전: one match against another account's 베스트 VII. offer = G.duelOffer(half); `loading` = a rival is being looked for. */
function duelHTML(offer, hasTeam, half, loading, canPractice, level) {
  let go;
  if (loading) go = '<button type="button" id="st-duel-go" class="btn btn-primary st-go" disabled><span>상대를 찾는 중</span></button>';
  else if (!hasTeam) go = `${NO_TEAM}<button type="button" id="st-duel-go" class="btn btn-primary st-go" disabled aria-describedby="st-team-note"><span>상대 찾기</span></button>`;
  else go = `<button type="button" id="st-duel-go" class="btn btn-primary st-go" data-act="duel">${ic('play', 18)}<span>상대 찾기</span></button>`;
  return `<article class="st-cup st-on st-duel" aria-label="온라인 대전">
    <header class="st-cup-head"><span aria-hidden="true">${ic('ball', 30)}</span><h3>온라인 대전</h3><span class="st-cup-fee">입장료 없음</span></header>
    <p class="st-card-lg">지금 접속 중인 플레이어 가운데 내 경기력과 비슷한 상대와 한 경기 · 두 사람이 선수를 직접 조작하는 실시간 경기 · 코인을 걸 수 있음</p>
    <dl class="st-kv">
      <div><dt>코인 내기</dt><dd>신청할 때 금액 선택 · 내기 없음 가능</dd></div>
      <div><dt>승리</dt><dd>건 코인을 모두 가져감</dd></div>
      <div><dt>트로피</dt><dd>변동 없음</dd></div>
    </dl>
    ${go}
    <div class="st-prac">${levelsHTML(HAND_ROWS, level, 'plv')}
      <button type="button" id="st-practice" class="btn btn-ghost st-go"${canPractice ? ' data-act="practice"' : ' disabled'}><span>컴퓨터와 연습</span></button></div>
  </article>`;
}

/** 온라인 4강 토너먼트 (cup4.js; the user's "4명이서 온라인으로 4강 토너먼트도 할수 있게", 2026-12-21): four people, live matches. */
function cup4HTML(hasTeam, loading) {
  const go = loading ? '<button type="button" id="st-cup4-go" class="btn btn-primary st-go" disabled><span>접속 중인 플레이어 확인 중</span></button>'
    : !hasTeam ? '<button type="button" id="st-cup4-go" class="btn btn-primary st-go" disabled aria-describedby="st-team-note"><span>참가자 3명 초대</span></button>'
      : `<button type="button" id="st-cup4-go" class="btn btn-primary st-go" data-act="cup4">${ic('bracket', 18)}<span>참가자 3명 초대</span></button>`;
  return `<article class="st-cup st-cup4" aria-label="온라인 토너먼트">
    <header class="st-cup-head"><span aria-hidden="true">${ic('bracket', 30)}</span><h3>온라인 토너먼트</h3><span class="st-cup-fee">참가비 선택</span></header>
    <p class="st-card-lg">접속 중인 플레이어 3명을 초대해 네 명이 겨루는 실시간 토너먼트 · 준결승 2경기와 결승 · 모든 경기 직접 조작</p>
    <dl class="st-kv">
      <div><dt>대진</dt><dd>모두 수락하면 추첨</dd></div>
      <div><dt>동점</dt><dd>연장전, 그래도 동점이면 승부차기</dd></div>
      <div><dt>참가비</dt><dd>방장이 선택 · 없음 가능</dd></div>
      <div><dt>우승</dt><dd>네 명의 참가비를 모두 가져감</dd></div>
      <div><dt>트로피</dt><dd>변동 없음</dd></div>
    </dl>
    ${go}
  </article>`;
}

/** The card of the tab while no run is in progress. `loading` = the other players are being read. */
function onlineIntroHTML(offer, hasTeam, half, loading) {
  let go;
  if (loading) go = '<button type="button" id="st-on-go" class="btn btn-primary st-go" disabled><span>다른 플레이어를 불러오는 중</span></button>';
  else if (!hasTeam) go = `<button type="button" id="st-on-go" class="btn btn-primary st-go" disabled aria-describedby="st-team-note"><span>참가</span><i aria-hidden="true">·</i>${coinHTML(offer.fee)}</button>`;
  else if (!offer.canPay) go = `<button type="button" id="st-on-go" class="btn st-go" disabled><span>코인 부족</span><i aria-hidden="true">·</i>${coinHTML(offer.fee)}</button>`;
  else go = `<button type="button" id="st-on-go" class="btn btn-primary st-go" data-act="online"><span>참가</span><i aria-hidden="true">·</i>${coinHTML(offer.fee)}</button>`;
  return `<article class="st-cup st-on" aria-label="온라인 토너먼트">
    <header class="st-cup-head"><span aria-hidden="true">${ic('bracket', 30)}</span><h3>온라인 토너먼트</h3><span class="st-cup-fee">입장료 ${coinHTML(offer.fee)}</span></header>
    <p class="st-card-lg">다른 플레이어 7명의 베스트 VII와 8강 → 4강 → 결승</p>
    ${onPrizesHTML(offer.prizes)}
    ${go}
  </article>`;
}

/** One side of a tie in the bracket. i = G.ONLINE_ME or a seat index; state '' | 'win' | 'out'. */
function onSideHTML(save, run, i, state) {
  const me = i === G.ONLINE_ME;
  const seat = me ? null : run.seats[i];
  const name = me ? '드림팀 (나)' : seat.name;
  const sub = me ? `경기력 ${run.power}` : `${seat.player ? '플레이어' : '연구실 팀'} · 경기력 ${seat.power}`;
  return `<span class="st-br-side${me ? ' is-me' : ''}${state ? ` is-${state}` : ''}">${me ? avatarHTML(name, { face: L.faceCard(save), size: 'sm' }) : seat.uid ? accountHTML(seat.uid, name, { size: 'sm' }) : avatarHTML(name, { size: 'sm' })}<b>${esc(name)}</b><small>${esc(sub)}</small></span>`;
}
function onTieHTML(save, run, pair, winner, known, now) {
  const st = (i) => (known ? (i === winner ? 'win' : 'out') : '');
  return `<li class="st-br-tie${now ? ' is-now' : ''}">${onSideHTML(save, run, pair[0], st(pair[0]))}<i aria-hidden="true">vs</i><span class="sr-only">대</span>${onSideHTML(save, run, pair[1], st(pair[1]))}</li>`;
}
/** The bracket as far as it is known: a round's winners show once the player has won that round. */
function bracketHTML(save, run) {
  const b = run.bracket;
  const rounds = [`<div class="st-br-rd"><h3>8강</h3><ol>${b.quarters.map((pair, i) => onTieHTML(save, run, pair, b.quarterWinners[i], run.won >= 1, run.won === 0 && i === 0)).join('')}</ol></div>`];
  if (run.won >= 1) rounds.push(`<div class="st-br-rd"><h3>4강</h3><ol>${b.semis.map((pair, i) => onTieHTML(save, run, pair, b.semiWinners[i], run.won >= 2, run.won === 1 && i === 0)).join('')}</ol></div>`);
  if (run.won >= 2) rounds.push(`<div class="st-br-rd"><h3>결승</h3><ol>${onTieHTML(save, run, b.final, null, false, true)}</ol></div>`);
  return `<div class="st-br" aria-label="대진표">${rounds.join('')}</div>`;
}

function onlineRunHTML(save, run) {
  const steps = CUP_ROUNDS.map((r, i) => `<li class="${i < run.won ? 'is-done' : i === run.won ? 'is-now' : ''}"><span>${esc(r)}</span></li>`).join('');
  const players = run.seats.filter((x) => x.player).length;
  return `<section class="st-run st-on-run" aria-label="진행 중인 이전 토너먼트">
    <div class="sec-head"><h2>이전 토너먼트 (자동 경기)</h2><span class="en" aria-hidden="true">IN PROGRESS</span></div>
    <ol class="st-run-steps">${steps}</ol>
    ${bracketHTML(save, run)}
    ${onPrizesHTML(run.prizes, run.won)}
    <p class="st-hint">${run.bx && G.BESTXI_HALVES ? '베스트 VII 참가: 입장료·보상 절반 · ' : ''}플레이어 <b class="num">${esc(players)}</b>명${players < run.seats.length ? `, 연구실 팀 <b class="num">${esc(run.seats.length - players)}</b>팀` : ''} 참가 · 다음 상대 <b>${esc(run.next.name)}</b> (경기력 <b class="num">${esc(run.next.power)}</b>)</p>
    <button type="button" id="st-on-next" class="btn btn-primary btn-lg btn-block" data-act="oround">${ic('play', 20)}<span>${esc(run.roundName)} 경기 시작</span></button>
  </section>`;
}

/* ---------- 친선 경기 ---------- */

/** fr = { state: 'loading' | 'ready' | 'none', map: Map(uid -> profile | null) }. */
/** A 직접 하는 경기 that broke off: where it stands, and its two ways on. elsewhere: another tab of this browser plays it. */
function handHTML(h, elsewhere) {
  const g = h.place.goals, mine = g.filter((x) => x.side === 0).length, min = Math.min(90, Math.floor((h.place.clock / MATCH_SECONDS) * 90) + 1);
  return `<section class="st-run" id="st-hand" aria-label="끝나지 않은 경기">
    <div class="sec-head"><h2>${esc(G.placeName(h.def))}${h.roundName ? ` · ${esc(h.roundName)}` : ''}</h2><span class="en" aria-hidden="true">IN PROGRESS</span></div>
    <p class="st-hand-now"><b>${esc(h.opp.short)}</b> 상대 · <b class="num">${mine} : ${g.length - mine}</b> · ${h.place.et ? '연장전' : `<span class="num">${min}'</span>`}</p>
    <p class="st-hint">${elsewhere ? '다른 탭에서 진행 중인 경기 · 그 탭에서 계속하기' : '점수와 시간 그대로 한 번만 이어서 가능 · 또 나가면 0 : 3 패배'}</p>
    ${elsewhere ? '' : `<button type="button" id="st-hand-go" class="btn btn-primary btn-lg btn-block" data-act="hand">${ic('play', 20)}<span>이어서 하기</span></button>
    <button type="button" id="st-hand-out" class="btn btn-ghost btn-block" data-act="hand-out"><span>경기 포기 · 0 : 3 패배</span></button>`}
  </section>`;
}
function friendlyHTML(save, fr, hasTeam, only = '') {
  const all = L.friendList(save);
  const friends = only && all.some((f) => f.id === only) ? all.filter((f) => f.id === only) : all;
  if (!friends.length) {
    return `<div class="st-fr-empty"><p><b>아직 친구가 없어요</b><span>친구를 추가하면 친선 경기 가능</span></p>
      <button type="button" id="st-fr-add" class="btn btn-primary" data-act="friends">${ic('plus', 18)}<span>친구 추가하러 가기</span></button></div>`;
  }
  const rows = friends.map((f) => {
    const p = fr.map.get(f.id);
    const name = friendLabel(save, f.id);
    let line;
    let go;
    if (p) {
      const lg = LEAGUES[Math.max(1, Math.min(LEAGUES.length, p.lv)) - 1];
      const x = p.xi ? G.xiTeam(p.xi) : null;
      line = `<span>${esc(lg.name)}</span><span>트로피 <b class="num">${esc(trophyText(p.trophies))}</b></span>${x ? `<span>베스트 VII 평점 <b class="num">${esc(p.xi.rating)}</b></span><span>경기력 <b class="num">${esc(x.power)}</b></span>` : ''}`;
      if (!x) go = '<span class="st-fr-why">베스트 VII가 아직 없어요</span>';
      else if (!hasTeam) go = `<button type="button" class="btn btn-primary btn-sm" disabled aria-describedby="st-team-note"><span>친선 경기</span></button>`;
      else go = `<button type="button" class="btn btn-primary btn-sm" data-act="friendly" data-id="${esc(f.id)}">${ic('play', 16)}<span>친선 경기</span></button>`;
    } else {
      line = `<span>${fr.state === 'loading' ? '불러오는 중' : fr.state === 'none' ? '지금은 프로필을 불러올 수 없어요' : '프로필이 아직 없어요'}</span>`;
      go = '';
    }
    return `<li class="st-fr-row" data-id="${esc(f.id)}">${accountHTML(f.id, name, { friend: true })}<div class="st-fr-tx"><b>${esc(name)}</b><p class="st-fr-line">${line}</p></div>${go}</li>`;
  }).join('');
  return `<ul class="st-fr-list" id="st-fr-list" aria-label="친구">${rows}</ul>
    <div class="st-fr-foot"><p class="st-hint">코인·트로피 없음 · 티켓 없이. 친구가 접속 중이면 직접 조작 1대1, 아니면 컴퓨터가 움직이는 친구 팀과 경기</p>
    <button type="button" id="st-fr-reload" class="btn btn-ghost btn-sm" data-act="fr-reload"${fr.state === 'loading' ? ' disabled' : ''}>${ic('reroll', 16)}<span>새로 고침</span></button></div>`;
}

function sideHTML(cls, em, name, sub) {
  return `<div class="st-side ${cls}"><span class="st-side-em" aria-hidden="true">${em}</span><b>${esc(name)}</b><small>${sub}</small></div>`;
}

function lineupHTML(players) {
  const rows = players.slice().sort((a, b) => (POS_ORDER[a.pos] - POS_ORDER[b.pos]) || (b.ovr - a.ovr));
  return `<ul class="st-lineup">${rows.map((p) => `<li><span class="st-pos">${esc(p.pos)}</span><span class="st-pn">${esc(p.name)}${p.stars ? `<small class="st-st" aria-label="강화 ${esc(p.stars)}단계">★${esc(p.stars)}</small>` : ''}</span><b class="num">${esc(p.ovr)}</b></li>`).join('')}</ul>`;
}

/* ---------- 승부차기 scene (the goal of the bonus penalty: art.goalSceneSVG) ---------- */

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Wraps #pk-keeper / #pk-ball in our own groups, so our transforms never fight theirs. */
function prepGoalScene(box) {
  for (const id of ['pk-keeper', 'pk-ball']) {
    const g = box.querySelector(`#${id}`);
    if (!g || !g.parentNode) continue;
    const w = document.createElementNS(SVG_NS, 'g');
    w.setAttribute('class', `st-pk-mv st-pk-mv-${id === 'pk-ball' ? 'ball' : 'keeper'}`);
    g.parentNode.insertBefore(w, g);
    w.appendChild(g);
  }
}
/** Moves the ball to `k.aim` and the keeper to `k.dive`: in, saved (bounces back) or wide. still = no animation. */
function animateShot(box, k, still) {
  const ball = box.querySelector('.st-pk-mv-ball');
  const keeper = box.querySelector('.st-pk-mv-keeper');
  const { goal, ball: b0, aims } = GOAL_GEOM;
  const gw = goal.x1 - goal.x0;
  const gh = goal.y1 - goal.y0;
  const aim = k.aim;
  let tx = (aims[aim] || aims[1]).x;
  let ty = (aims[aim] || aims[1]).y;
  if (k.goal && aim !== 1) { tx = aim === 0 ? goal.x0 + gw * 0.11 : goal.x1 - gw * 0.11; ty = goal.y0 + gh * 0.3; }
  if (k.miss) { tx = aim === 0 ? goal.x0 - 20 : goal.x1 + 20; ty = goal.y0 - 6; }
  const dx = tx - b0.x;
  const dy = ty - b0.y;
  const saved = !k.goal && !k.miss;
  const kdx = [-gw * 0.3, 0, gw * 0.3][k.dive] || 0;
  const krot = [-68, 0, 68][k.dive] || 0;
  const kEnd = `translate(${kdx}px, ${k.dive === 1 ? -7 : 10}px) rotate(${krot}deg)`;
  let frames;
  if (saved) {
    const sx = dx * 0.84;
    const sy = dy * 0.84;
    const bounce = aim === 0 ? 26 : aim === 2 ? -26 : 0;
    frames = [{ transform: 'translate(0px, 0px) scale(1)' }, { transform: `translate(${sx}px, ${sy}px) scale(.62)`, offset: 0.62 }, { transform: `translate(${sx + bounce}px, ${sy + 46}px) scale(.7)` }];
  } else {
    frames = [{ transform: 'translate(0px, 0px) scale(1)' }, { transform: `translate(${dx}px, ${dy}px) scale(.56)` }];
  }
  const rest = () => {
    if (ball) ball.style.transform = frames[frames.length - 1].transform;
    if (keeper) keeper.style.transform = kEnd;
  };
  if (still) { rest(); return; }
  try {
    if (ball) ball.animate(frames, { duration: 820, easing: 'cubic-bezier(.2,.7,.35,1)', fill: 'forwards' });
    if (keeper) keeper.animate([{ transform: 'translate(0px, 0px) rotate(0deg)' }, { transform: kEnd }], { duration: 560, delay: 140, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'forwards' });
  } catch (err) {
    rest();
  }
}
/** The kicks of one side as dots: scored, missed, still to come (at least five). */
function pkDotsHTML(kicks) {
  const n = Math.max(5, kicks.length + (kicks.length >= 5 ? 1 : 0));
  let out = '';
  for (let i = 0; i < n; i++) out += `<i class="${i < kicks.length ? (kicks[i] ? 'is-goal' : 'is-miss') : ''}"></i>`;
  return out;
}

/* ---------- the screen ---------- */

class Screen {
  constructor(root, params, app) {
    this.root = root;
    this.app = app;
    this.only = typeof params.friendly === 'string' ? params.friendly : '';   // 친선 경기 with this friend (from the friends window)
    this.tab = params.friendly ? 'friendly' : TABS.some((t) => t.id === params.tab) ? params.tab : (G.cupRun(app.save) ? 'cup' : G.onlineRun(app.save) ? 'online' : 'stadium');
    // (without a team named the 베스트 VII plays: the select that chose another is hidden since 2026-12-26)
    this.at = params.at !== null && params.at !== undefined && params.at !== '' && Number.isFinite(Number(params.at)) ? Number(params.at) : G.bestXITeam(app.save) ? G.BESTXI_AT : null;
    if ((this.tab === 'online' || this.tab === 'friendly') && G.bestXITeam(app.save)) this.at = G.BESTXI_AT;   // as at the tab's press
    this.res = null;          // the match on screen (playStadium / playCupRound result)
    this.timers = [];
    this.tickId = 0;
    this.dirty = false;       // a settled result whose commit (header, toasts) still waits for the reveal
    this.busy = false;
    this.spId = '';           // the special on the tabs as they were drawn (tick draws again when the next one opens)
    this.refreshedAt = -REFRESH_GAP;   // when the last 보상 갱신 was made (performance.now: no clock change moves it)
    this.dead = false;        // set in destroy(): an answer of the shared store that comes later is dropped
    this.fr = { state: 'idle', map: new Map() };   // 친선 경기: the friends' profiles
    this.onLoading = false;   // 온라인 토너먼트: the other players are being read
    this.duelLoading = false; // 온라인 대전: a rival is being looked for
    this.spot = null;         // where the list stood when a match was opened from it: { tab, top, id } (backToList)
    this.filmRun = 0;         // counts films: an older one's awaits end when it changed
    // a match played by hand that has just ended (live.js): its settled result, shown without a reveal. `played` = the hands may still be at it
    this.played = false;
    if (params.shown && params.shown.ok && params.shown.match) { this.played = true; this.res = params.shown; this.revealed = true; this.dirty = true; }
    root.classList.add('st-view');
    root.onclick = (e) => this.onClick(e);
    root.onchange = (e) => this.onChange(e);
    // a match that was just played elsewhere and is shown here with its 주요 장면 (draft.js: a 드래프트 대회 match)
    if (!this.res && params.film && params.film.ok && params.film.match) this.show(params.film); else this.draw();
    // opened for one ground or cup (the lobby's 다음 line, 랩): its card in the window, once app.js go() has put the screen at its top
    if (params.id && !this.res) queueMicrotask(() => { if (this.dead || this.res) return; this.spot = { tab: this.tab, top: 0, id: params.id }; this.backToList(null); });
    this.tickId = setInterval(() => this.tick(), 1000);
  }

  $(sel) { return this.root.querySelector(sel); }
  sfx(name) { try { this.app.sfx(name); } catch (err) { /* ignore */ } }
  later(fn, ms) { this.timers.push(setTimeout(fn, ms)); }
  clearTimers() { for (const t of this.timers) clearTimeout(t); this.timers = []; }

  destroy() {
    this.dead = true;
    this.endFilm();
    this.endPens();
    this.clearTimers();
    clearInterval(this.tickId);
    this.flush();
    this.root.onclick = null;
    this.root.onchange = null;
  }

  /** The commit a reveal held back: header coins, lobby, toasts. */
  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    try { this.app.commit(); } catch (err) { console.error('[stadium] commit', err); }
  }

  /** Once a second: the special's countdown on its card and on its tab, whichever tab is open. */
  tick() {
    if (this.res) return;   // a match is on screen: no tabs there
    if (this.handWait && !playedElsewhere()) { this.draw(); return; }   // the other tab has ended it, or is gone
    const { def, msLeft } = G.currentSpecial(this.app.now());
    if (def.id !== this.spId) {   // the next special opened while the screen was open
      if (!this.busy) this.draw();   // not under an open question: the next second looks again
      return;
    }
    const left = G.countdownText(msLeft);
    for (const el of [this.$('#st-left'), this.$('#st-tab-special small')]) if (el && el.textContent !== left) el.textContent = left;
  }

  team() {
    const teams = G.entryTeams(this.app.save);
    const cur = teams.find((t) => t.at === this.at) || teams[0] || null;
    this.at = cur ? cur.at : null;
    return { teams, cur };
  }

  /**
   * The 난이도 a card stands on: the one chosen there last. Without a ticket for it the next one below that has some (never one above); the one just pressed
   * stays to be looked at.
   */
  levelAt(id, half) {
    const v = L.groundLevel(this.app.save, id);
    if (!half || !TK.ON || /^t/.test(id) || (this.peek && this.peek.id === id && this.peek.v === v)) return v;
    let k = v;
    while (k > 0 && !TK.canPlay(this.app.save, k)) k -= 1;
    return k;
  }

  draw() {
    if (!this.res) {
      // a 승부차기 that waits comes first: its match is on screen again, straight at the shootout
      let pend = null;
      try { pend = G.pendingMatch(this.app.save); } catch (err) { console.error('[stadium] pendingMatch', err); }
      if (pend) { this.res = pend; this.revealed = true; }
    }
    // a 직접 하는 경기 that can not be gone on with is a defeat; one that can is asked about before anything else
    const h = this.res ? null : G.handMatch(this.app.save), elsewhere = !!h && playedElsewhere();
    if (h && !elsewhere && (!h.left || h.broken)) { this.giveUp(); return; }
    if (this.res) return this.drawMatch();
    const app = this.app;
    const save = app.save;
    this.handWait = elsewhere;
    const info = G.leagueInfo(save);
    const { teams, cur } = this.team();
    const run = G.cupRun(save);
    const hasTeam = !!cur;
    const byId = app.db ? app.db.byId : null;
    const half = !!cur && !!cur.bestxi;
    const onRun = G.onlineRun(save);
    // the level chosen there last (난이도), and what a card says of the chosen team there: its 경기력, its exact odds, and the opponents that may come
    const pays = half && TK.ON ? save : null;   // a match of the 베스트 VII at a stadium or a special costs a ticket: its cards show how many there are
    const at = (def) => G.atLevel(def, def.running ? run.v : def.open ? this.levelAt(def.id, half) : 0);
    const mine = (def) => ({ power: cur ? cur.power : null, odds: cur ? G.teamOdds(save, def, cur) : null, opp: G.oppRange(save, def, cur) });
    let body;
    if (h) {
      body = handHTML(h, elsewhere);
    } else if (this.tab === 'online') {
      body = `<div class="st-cups st-online">${duelHTML(G.duelOffer(half, save), hasTeam, half, this.duelLoading, G.practiceTeam(save, this.team().cur ? this.team().cur.at : G.BESTXI_AT).ok, L.settingLevel(save))}${cup4HTML(G.practiceTeam(save, G.BESTXI_AT).ok, this.cup4Loading)}</div>
        ${onRun ? onlineRunHTML(save, onRun) : ''}`;
    } else if (this.tab === 'friendly') {
      if (this.fr.state === 'idle') this.loadFriends(false);
      body = `<div class="sec-head"><h2>친선 경기</h2><span class="en" aria-hidden="true">FRIENDLY</span></div>${friendlyHTML(save, this.fr, hasTeam, this.only)}`;
    } else if (this.tab === 'special') {
      const now1 = at(G.specialNow(save, app.now(), half));
      body = `<div class="st-list st-list-sp">${specialHTML(now1, hasTeam, half, mine(now1), pays)}</div>`;
    } else if (this.tab === 'labcup') {
      body = labCupHTML(G.labCup(save), G.labCupOffer(save, app.now()));
    } else if (this.tab === 'cup') {
      const had = (id) => TK.ON && !TK.waiting(save, TK.T.cup[id], id, app.now());   // its tickets come once a day
      const cups = G.cupList(save, app.now(), half).map((c) => ({ ...at(c), had: had(c.id) }));
      body = `${run ? runHTML(run, byId, had(run.def.id)) : ''}<div class="st-cups">${cups.map((c) => cupCardHTML(c, hasTeam, !!run, byId, cur ? cur.power : null, cur ? G.teamCupOdds(save, c, cur) : null)).join('')}</div>`;
    } else {
      const list = listOrder(G.stadiumList(save, half)).map(at);
      const open = list.filter((s) => s.open), shut = list.filter((s) => !s.open);
      body = `<div class="st-list">${open.map((s) => stadiumCardHTML(s, hasTeam, half, mine(s), pays)).join('')}</div>${shut.length
        ? `<div class="st-list st-list-low">${shut.map((s) => lockedCardHTML(s, half, mine(s))).join('')}</div>` : ''}`;
    }
    const sp = G.specialNow(save, app.now());
    this.spId = sp.id;
    this.root.innerHTML = `<div class="wrap st">
      <header class="view-head"><button type="button" data-act="home" aria-label="로비로">${ic('back', 22)}</button><h1>경기장 리그</h1><span class="en" aria-hidden="true">LEAGUE</span></header>
      <div class="st-top">${leagueHTML(info, G.seasonInfo(save, app.now()))}
      ${h ? '' : teamHTML(teams, this.at, run, this.tab === 'stadium' || this.tab === 'special' || this.tab === 'labcup' ? (TK.ON ? save : null) : null, this.tab === 'cup')}</div>
      ${h ? '' : `<div class="seg st-tabs" role="tablist" aria-label="경기 종류">${TABS.map((t) => `<button type="button" role="tab" id="st-tab-${t.id}" data-act="tab" data-tab="${t.id}" aria-selected="${t.id === this.tab}">${esc(t.name)}${t.id === 'special' ? `<small>${esc(sp.left)}</small>` : ''}${t.id === 'cup' && run ? '<small>진행 중</small>' : ''}${t.id === 'online' && onRun ? '<small>진행 중</small>' : ''}</button>`).join('')}</div>`}
      <div class="st-body"${h ? '' : ` role="tabpanel" aria-labelledby="st-tab-${this.tab}"`}>${body}</div>
    </div>`;
  }

  /* ----- events ----- */

  onChange(e) {
    const sel = e.target.closest('#st-team-sel');
    if (!sel) return;
    this.at = Number(sel.value);
    this.draw();
  }

  onClick(e) {
    const b = e.target.closest('button');
    if (!b || !this.root.contains(b) || b.disabled) return;
    const act = b.dataset.act || b.id;
    switch (act) {
      case 'home': {
        const host = this.res && (this.root.parentElement || this.root);   // (플레이 of the lobby comes up where 로비로 of a result was)
        this.sfx('click');
        this.app.go('lobby');
        if (host && !this.app.fast) calmHands(host, LIST_REST_MS);
        return;
      }
      case 'tab':
        this.sfx('click');
        this.tab = b.dataset.tab;
        // 온라인 대전과 친선 경기: the 베스트 VII is the chosen team whenever the tab opens, and it has no day limit there
        // (the user's "베스트 VII, 온라인 대전에선 스쿼드 선택에서 항상 활성화 하고 횟수제한 없게", 2026-12-21)
        if ((this.tab === 'online' || this.tab === 'friendly') && G.bestXITeam(this.app.save)) this.at = G.BESTXI_AT;
        this.draw();
        return;
      case 'draft': case 'st-again': this.sfx('click'); this.goDraft(); return;
      case 'play': this.play(b.dataset.id); return;
      case 'cup': this.enterCup(b.dataset.id); return;
      case 'refresh': this.refresh(b.dataset.id); return;
      case 'round': this.round(); return;
      case 'lc-start': this.labCupStart(); return;
      case 'lc-play': this.labCupPlay(); return;
      case 'dc-play': { this.endFilm(); const res = G.playDraftCup(this.app.save, Math.random); if (!res.ok) { this.sfx('error'); this.app.toast(res.reason, { kind: 'bad' }); this.res = null; this.app.go('draft'); return; } this.show(res); return; }
      case 'dc-draft': this.sfx('click'); this.flush(); this.endFilm(); this.res = null; this.app.go('draft'); return;
      case 'hand': this.goOn(); return;
      case 'hand-out': this.askGiveUp(); return;
      case 'online': this.enterOnline(); return;
      case 'duel': this.duel(); return;
      case 'cup4': this.cup4(); return;
      case 'lv': this.sfx('click'); L.setGroundLevel(this.app.save, b.dataset.id, Number(b.dataset.v)); this.peek = { id: b.dataset.id, v: Number(b.dataset.v) }; this.pressed(b); return;
      case 'plv': this.sfx('click'); L.setSetting(this.app.save, 'level', b.dataset.v); this.pressed(b); return;
      case 'practice': this.practice(); return;
      case 'oround': this.onlineRound(); return;
      case 'friendly': this.friendly(b.dataset.id); return;
      case 'away-again': { const a = this.res && this.res.away; if (a) playAway(this.app, a.uid, { from: a.from, name: a.name, xi: a.xi }).catch((err) => console.error('[stadium] away', err)); return; }
      case 'friends': this.sfx('click'); this.flush(); this.app.go('friends'); return;
      case 'fr-reload': this.sfx('click'); this.loadFriends(true); this.draw(); return;
      case 'pk': this.kick(Number(b.dataset.aim)); return;
      case 'st-skip': this.sfx('click'); this.finishReveal(); return;
      case 'st-list': {
        const host = this.root.parentElement || this.root;     // (the way back may lead to another screen, in the same frame)
        this.toList();
        if (!this.app.fast) calmHands(host, LIST_REST_MS);
        return;
      }
      default: break;
    }
  }

  /** The button under a result: to the list, or to the screen the match was opened from. */
  toList() {
    this.sfx('click');
    this.flush();
    const last = this.res;
    const away = this.res && this.res.away;
    const wasFriendly = !!(this.res && this.res.friendly), wasDraftCup = !!(this.res && this.res.labcup && this.res.labcup.draft);
    this.endFilm();
    this.res = null;
    if (away && away.from) { this.app.go(...awayBack(away.from, away.uid)); return; }   // a 한 판 goes back to where it was opened
    if (wasFriendly) { this.app.go('friends'); return; }   // a friendly came from the friends window
    if (wasDraftCup) { this.app.go('draft'); return; }      // a 드래프트 대회 match came from the draft screen
    this.draw();
    this.backToList(last);
  }

  /**
   * From a result back to the list: it stands where it stood when the match was opened (fifty matches a day at the same
   * stadium, 2026-12-26), with that match's card in the window. At the top where the league has changed: the list begins with the new one.
   */
  backToList(res) {
    const at = this.spot, run = this.$('.st-run');
    this.spot = null;
    // (a tournament under way stands at the top, with the button of its next round)
    const same = at && at.tab === this.tab && !run && !(res && (res.promoted || res.relegated));
    this.root.scrollTop = same ? at.top : 0;
    const card = run || (same && at.id ? this.$(`.st-body article[data-id="${at.id}"]`) : null);
    if (!card) return;
    if (!run) {
      const box = this.root.getBoundingClientRect(), go = (card.querySelector('.st-go') || card).getBoundingClientRect();
      if (go.top < box.top || go.bottom > box.bottom) card.scrollIntoView({ block: 'center' });
    }
    // the keyboard goes on from here; not on the button itself: a held Enter would open the next match
    card.tabIndex = -1;
    card.focus({ preventScroll: true });
  }

  /** A level was chosen (난이도): kept, and the card says its numbers; the list and the keyboard stay where they are. */
  pressed(b) {
    const { act, id, v } = b.dataset, top = this.root.scrollTop;
    this.app.commit();
    this.draw();
    this.root.scrollTop = top;
    const again = [...this.root.querySelectorAll(`[data-act="${act}"]`)].find((x) => x.dataset.id === id && x.dataset.v === v);
    if (again) again.focus({ preventScroll: true });
  }

  goDraft() {
    this.flush();
    const save = this.app.save;
    if (save.current || save.lastResult) this.app.go('draft');
    else this.app.openModal('formation');
  }

  async play(id) {
    if (this.busy) return;
    const app = this.app;
    const { cur } = this.team();
    const bx = !!(cur && cur.bestxi); // the 베스트 VII pays half the fee and wins half the prize
    const level = this.levelAt(id, bx), s = G.atLevel([...G.stadiumList(app.save, bx), G.specialNow(app.save, app.now(), bx)].find((x) => x.id === id), level);
    if (!s || !cur) return;
    this.busy = true;
    try {
      this.sfx('click');
      // a loss takes 트로피 from a free entry too, and the league when they fall under its line
      const loss = G.lossAt(app.save, id, bx);
      const lossTr = loss.trophies ? `트로피 ${trophyText(loss.trophies)}` : '';
      const lose = s.free
        ? (lossTr ? `지면 ${lossTr} 손실, 코인은 그대로` : '져도 손실 없음')
        : `지면 입장료${lossTr ? `와 ${lossTr}` : ''} 손실`;
      const down = loss.down ? `. ${`이번에 지면 ${loss.down.name}로 강등`.replace(/ /g, '\u00a0')}` : '';   // kept on one line
      const half = !!cur.bestxi;
      const pc = half ? G.halfPrize(s.coins) : s.coins;
      const pt = half ? G.halfPrize(s.trophies) : s.trophies;
      const win = pc ? `이기면 코인 ${fmt(pc)}과 트로피 ${trophyText(pt)}` : `이기면 트로피 ${trophyText(pt)}`;
      const draw = s.twist === 'nodraw' ? '비기면 승부차기' : s.free ? '비기면 변동 없음' : '비기면 입장료 반환';
      const ok = await app.confirm({
        title: `${G.placeName(s)}에 출전할까요?`,
        text: `입장료 ${s.free ? '무료' : `${fmt(s.fee)}코인`}. ${win}, ${draw}. ${lose}. ${half ? (G.BESTXI_HALVES ? '베스트 VII: 입장료·보상 절반' : `${TK.NAME[TK.kindOf(level)]} 1장 사용`) : '이 팀은 한 번만 출전'}${down}${HARD(G.teamOdds(app.save, s, cur).win)}`,
        ok: '출전', cancel: '취소',
      });
      // (another window saved while the question stood open: the screen under it is a new one, and what was asked may no longer be so)
      if (ok && !this.root.isConnected && app.viewId === 'stadium') app.toast('다른 탭에서 진행 상황이 바뀌었어요 · 경기장을 다시 골라 주세요', { kind: 'bad', icon: 'info' });
      if (!ok || !this.root.isConnected) return;
      this.peek = null;
      const res = G.playStadium(app.save, cur.at, id, Math.random, app.now(), level);
      if (res.ok && level !== L.groundLevel(app.save, id)) L.setGroundLevel(app.save, id, level);   // (played on the one below: it stays there when tickets come)
      if (!res.ok) { this.sfx('error'); app.toast(res.reason, { kind: 'bad' }); this.draw(); return; }
      this.show(res);
    } finally {
      this.busy = false;
    }
  }

  /** 친선 경기: 직접 하기 (on the level chosen here, L.settingLevel) or 자동 경기: 'hand' | 'auto' | null (not at all). (A league and a 토너먼트 match are always automatic: play(), round().) */
  how(title, text) {
    const app = this.app;
    return app.dialog({
      title, body: `<p class="dlg-text">${esc(text)}</p><div class="st-how"><span>직접 하기 난이도</span>${levelsHTML(HAND_ROWS, L.settingLevel(app.save), 'plv')}</div>`,
      onOpen: (d) => d.addEventListener('click', (e) => {
        const b = e.target instanceof Element ? e.target.closest('[data-act="plv"]') : null;
        if (!b) return;
        this.sfx('click');
        L.setSetting(app.save, 'level', b.dataset.v);
        app.commit();
        for (const x of b.parentElement.children) x.setAttribute('aria-pressed', String(x === b));
      }),
      actions: [{ label: '취소', kind: 'ghost', value: null }, { label: '자동 경기', kind: 'ghost', value: 'auto' }, { label: '직접 하기', kind: 'primary', value: 'hand' }],
    });
  }

  /** The match that waits in the save is stored and opened on the match screen. */
  kickOff() {
    const app = this.app, save = app.save;
    claimMatch();
    try { app.store.save(save); } catch (err) { console.error('[stadium] store.save', err); }
    if (app.save !== save) return;   // refused: another window had stored a newer save, and the screen is drawn again from that one
    this.dirty = false;
    app.commit();
    app.go('live', { hand: true, open: true });
  }

  /** 이어서 하기: once. */
  goOn() {
    if (this.busy) return;
    this.sfx('click');
    const r = playedElsewhere() ? { ok: false, reason: '다른 탭에서 진행 중인 경기' } : G.resumeHandMatch(this.app.save);
    if (!r.ok) { this.app.toast(r.reason, { kind: 'bad' }); this.draw(); return; }
    this.kickOff();
  }

  async askGiveUp() {
    if (this.busy || this.inOtherTab()) return;
    this.busy = true;
    try {
      this.sfx('click');
      const ok = await this.app.confirm({ title: '경기를 포기할까요?', text: '0 : 3 패배로 기록', ok: '포기', cancel: '취소' });
      if (ok && this.root.isConnected && !this.dead) this.giveUp();
    } finally {
      this.busy = false;
    }
  }

  /** The match that waits is being played in another window: nothing is done to it here. */
  inOtherTab() {
    if (!playedElsewhere()) return false;
    this.app.toast('다른 탭에서 진행 중인 경기', { kind: 'bad' });
    this.draw();
    return true;
  }

  /** The match that waits is lost 0:3, and its result is shown. */
  giveUp() {
    if (this.inOtherTab()) return;   // (it may have been opened there while the question stood here)
    const res = G.forfeitHandMatch(this.app.save, this.app.now());
    if (res.ok) this.show(res, false); else this.draw();
  }

  async enterCup(id) {
    if (this.busy) return;
    const app = this.app;
    const { cur } = this.team();
    const level = L.groundLevel(app.save, id), c = G.atLevel(G.cupList(app.save, app.now(), !!(cur && cur.bestxi)).find((x) => x.id === id), level);
    if (!c || !cur) return;
    this.busy = true;
    try {
      this.sfx('click');
      const ok = await app.confirm({
        title: `${G.placeName(c)}에 참가할까요?`,
        text: `입장료 ${fmt(c.fee)}코인 · 같은 팀으로 8강, 4강, 결승. 이길 때마다 보상과 트로피, 지면 탈락. 입장료는 반환 없음.${cupAgain(c) ? ` ${cupAgain(c)}, 내일 다시 처음부터.` : ''}${cur.bestxi && G.BESTXI_HALVES ? ' 베스트 VII: 입장료·보상 개수·트로피 절반' : ''}`,
        ok: '참가', cancel: '취소',
      });
      if (!ok || !this.root.isConnected) return;
      const r = G.startCup(app.save, cur.at, id, Math.random, app.now(), level);
      if (!r.ok) { this.sfx('error'); app.toast(r.reason, { kind: 'bad' }); this.draw(); return; }
      this.sfx('buy');
      app.commit();
      this.tab = 'cup';
      this.draw();
      this.root.scrollTop = 0;
    } finally {
      this.busy = false;
    }
  }

  /**
   * 보상 갱신. A paid one asks first. A press right after a 갱신 is dropped: the paid button then stands where the free
   * one was, under the second press of a double click.
   */
  async refresh(id) {
    if (this.busy || performance.now() - this.refreshedAt < REFRESH_GAP) return;
    const app = this.app;
    const c = G.cupList(app.save, app.now()).find((x) => x.id === id);
    if (!c) return;
    this.busy = true;
    try {
      if (!c.refreshFree) {
        if ((Number(app.save.coins) || 0) < c.refreshCost) { this.sfx('error'); app.toast('코인이 부족해요', { kind: 'bad' }); return; }
        this.sfx('click');
        const ok = await app.confirm({
          title: '보상을 갱신할까요?',
          text: `${c.name} 보상 3개를 새로 뽑기 · ${fmt(c.refreshCost)}코인`,
          ok: '갱신', cancel: '취소',
        });
        if (!ok || !this.root.isConnected || this.dead) return;
      }
      const r = G.refreshCup(app.save, id, app.now());
      if (!r.ok) { this.sfx('error'); app.toast(r.reason, { kind: 'bad' }); return; }
      this.refreshedAt = performance.now();
      this.sfx(r.cost ? 'buy' : 'reveal');
      app.commit();
      app.toast(r.cost ? `보상을 갱신했어요 · ${fmt(r.cost)}코인` : '보상을 갱신했어요 · 오늘의 무료 갱신', { kind: 'good', icon: 'reroll' });
      this.draw();
    } finally {
      this.busy = false;
    }
  }

  /** The next round of the tournament: automatic, with its 주요 장면 (the user's "토너먼트도 직접플레이하지마", 2026-12-23). */
  round() {
    if (this.busy) return;
    const app = this.app;
    const res = G.playCupRound(app.save, Math.random, app.now());
    if (!res.ok) { this.sfx('error'); app.toast(res.reason, { kind: 'bad' }); this.draw(); return; }
    this.show(res);
  }

  /** 연구실 대회: the entry is asked about and paid, and the run stands in the tab. */
  async labCupStart() {
    if (this.busy) return;
    const app = this.app, offer = G.labCupOffer(app.save, app.now());
    this.busy = true;
    try {
      this.sfx('click');
      const ok = await app.confirm({ title: '연구실 대회에 참가할까요?', text: `${TK.ON ? '쉬움 티켓 1장과 ' : ''}참가비 ${fmt(offer.fee)}코인. 베스트 VII로 연구실 세 팀과 예선 세 경기를 하고 순위 결정전으로 우승팀을 정해요. 이길 때마다 상금을 받아요.`, ok: '참가', cancel: '취소' });
      if (!ok || !this.root.isConnected) return;
      const r = G.startLabCup(app.save, Math.random, app.now());
      if (!r.ok) { this.sfx('error'); app.toast(r.reason, { kind: 'bad' }); this.draw(); return; }
      try { app.store.save(app.save); } catch (err) { console.error('[stadium] store.save', err); }
      this.tab = 'labcup';
      this.draw();
    } finally { this.busy = false; }
  }

  /** 연구실 대회: the next match of the run, automatic, with its 주요 장면. */
  labCupPlay() {
    if (this.busy) return;
    const app = this.app;
    this.endFilm();
    const res = G.playLabCup(app.save, Math.random, app.now());
    if (!res.ok) { this.sfx('error'); app.toast(res.reason, { kind: 'bad' }); this.res = null; this.draw(); return; }
    this.tab = 'labcup';
    this.show(res);
  }

  /* ----- 온라인 토너먼트 · 친선 경기 ----- */

  /** The profiles of those who are in the game now, without me (one query, profile.js online()), or null when they cannot be read. */
  async loadHere() {
    const ps = this.app.profiles;
    if (!ps || typeof ps.online !== 'function') return null;
    try {
      const [me, r] = await Promise.all([ps.myId().catch(() => null), ps.online()]);
      return r && r.ok ? r.profiles.filter((p) => p.uid !== me) : null;
    } catch (err) {
      return null;
    }
  }

  /** Other accounts' profiles for a new 온라인 토너먼트 (the two rankings, without me: they need not be here now), or null when the store cannot be read. */
  async loadPool() {
    const ps = this.app.profiles;
    if (!ps || typeof ps.top !== 'function') return null;
    let me = null;
    let lists = [];
    try {
      [me, ...lists] = await Promise.all([
        typeof ps.myId === 'function' ? ps.myId().catch(() => null) : null,
        ps.top('tr', { limit: 100 }).catch(() => null),
        ps.top('r', { limit: 100 }).catch(() => null),
      ]);
    } catch (err) {
      return null;
    }
    if (!lists.some((r) => r && r.ok)) return null;
    const seen = new Set();
    const out = [];
    for (const r of lists) {
      for (const p of r && r.ok && Array.isArray(r.profiles) ? r.profiles : []) {
        if (!p || typeof p.uid !== 'string' || p.uid === me || seen.has(p.uid)) continue;
        seen.add(p.uid);
        out.push(p);
      }
    }
    return out;
  }

  async enterOnline() {
    if (this.busy) return;
    const app = this.app;
    const { cur } = this.team();
    if (!cur) return;
    this.busy = true;
    try {
      this.sfx('click');
      const offer = G.onlineOffer(app.save, !!cur.bestxi);
      const ok = await app.confirm({
        title: '온라인 토너먼트에 참가할까요?',
        text: `입장료 ${fmt(offer.fee)}코인 · 다른 플레이어들의 베스트 VII와 8강, 4강, 결승. 이길 때마다 코인과 트로피, 지면 탈락. 입장료는 반환 없음.${cur.bestxi ? (G.BESTXI_HALVES ? ' 베스트 VII: 입장료·보상 절반' : '') : ' 이 팀은 이번 한 번만 출전'}`,
        ok: '참가', cancel: '취소',
      });
      if (!ok || !this.root.isConnected || this.dead) return;
      this.onLoading = true;
      if (!this.res && this.tab === 'online') this.draw();
      let pool = null;
      try { pool = await this.loadPool(); } finally { this.onLoading = false; }
      if (!this.root.isConnected || this.dead) return;
      if (!pool) {
        this.sfx('error');
        app.toast('지금은 다른 플레이어를 불러올 수 없어요. 잠시 뒤에 다시 해 주세요', { kind: 'bad' });
        if (!this.res) this.draw();
        return;
      }
      const r = G.startOnline(app.save, cur.at, pool, Math.random, app.now());
      if (!r.ok) { this.sfx('error'); app.toast(r.reason, { kind: 'bad' }); if (!this.res) this.draw(); return; }
      this.sfx('buy');
      app.commit();
      const seats = r.run.seats.length;
      if (r.players < seats) {
        app.toast(r.players ? `플레이어 ${fmt(r.players)}명이 참가했어요. 남은 ${fmt(seats - r.players)}자리는 연구실 팀이 채웠어요` : '플레이어가 없어 연구실 팀으로 채움', { icon: 'bracket' });
      }
      this.tab = 'online';
      this.draw();
      this.root.scrollTop = 0;
    } finally {
      this.busy = false;
    }
  }

  /** 온라인 대전: finds a rival near the chosen team's 경기력, asks, plays. */
  async duel() {
    if (this.busy) return;
    const app = this.app;
    const { cur } = this.team();
    if (!cur) return;
    this.busy = true;
    try {
      this.sfx('click');
      this.duelLoading = true;
      if (!this.res && this.tab === 'online') this.draw();
      let pool = null;
      try { pool = await this.loadHere(); } finally { this.duelLoading = false; }
      if (!this.root.isConnected || this.dead) return;
      if (!pool) {
        this.sfx('error');
        app.toast('지금은 다른 플레이어를 불러올 수 없어요. 잠시 뒤에 다시 해 주세요', { kind: 'bad' });
        if (!this.res) this.draw();
        return;
      }
      // only accounts that are in the game right now (the user's "진짜 상대도 나도 온라인 일때만 되게", 2026-12-20):
      // that is what online() asks for. I am online by reading the store at all.
      // several are in the game: the player says whom (the user's "접속자수 여러명이면 선택하게", 2026-12-21)
      const here = G.duelRivals(pool, cur.power);
      if (!this.res) this.draw();
      let rival = here.length ? here[0] : null;
      if (here.length >= 2) {
        rival = await this.chooseRival(here, cur.power);
        if (!rival || !this.root.isConnected || this.dead) return;
      }
      if (!rival) {
        // nobody to play: a 연습 against the computer instead (the user's "다른 플레이어가 없으면 컴퓨터랑 연습하기도 지원하게")
        const go = await app.confirm({
          title: '지금 접속 중인 상대가 없어요',
          text: '대신 컴퓨터와 연습할까요? 보상과 기록은 없어요.',
          ok: '컴퓨터와 연습', cancel: '닫기',
        });
        if (go && this.root.isConnected && !this.dead) this.practice();
        return;
      }
      // one dialog: what the match is, and the stake the asker chooses (0 = 내기 없음)
      const bet = await askBet(app, {
        title: `${rival.name} 님과 대전할까요?`,
        plain: `직접 조작하는 실시간 경기 · 상대가 수락하면 시작. 상대 경기력 ${fmt(rival.power)}, 내 경기력 ${fmt(cur.power)}. 내기 없음 · 코인과 트로피 변동 없음`,
      });
      const ok = bet !== null;
      if (!ok || !this.root.isConnected || this.dead) return;
      // the hand-played match (the user's "직접 캐릭터 컨트롤 하게 … 두 사람이 동시에 조작", 2026-12-20): live.js asks the
      // rival and, once the two browsers are connected, goes to the match; its result comes back as params.shown
      const live = await inviteDuel(app, { rival, at: cur.at, bet });
      if (live.ok || !this.root.isConnected || this.dead) return;
      if (live.reason !== 'nolink') { if (!this.res) this.draw(); return; }
      // the 온라인 대전 is played by hand or not at all (2026-12-21: no automatic match with trophies in its place)
      const w = linkFailText(live.why);
      await app.dialog({
        title: '직접 연결하지 못했어요',
        body: `<p class="dlg-text">${esc(w.text)}</p><p class="dlg-text">${esc(`오류 코드 ${w.code}`)}</p>`,
        actions: [{ label: '확인', kind: 'primary', value: true }],
      });
      if (this.root.isConnected && !this.dead && !this.res) this.draw();
    } finally {
      this.busy = false;
    }
  }

  /** 온라인 4강 토너먼트: the accounts in the game now are read, the host picks three (cup4.js asks them). */
  async cup4() {
    if (this.busy) return;
    const app = this.app;
    this.busy = true;
    try {
      this.sfx('click');
      this.cup4Loading = true;
      if (!this.res && this.tab === 'online') this.draw();
      let pool = null;
      try { pool = await this.loadHere(); } finally { this.cup4Loading = false; }
      if (!this.root.isConnected || this.dead) return;
      if (!this.res) this.draw();
      if (!pool) {
        this.sfx('error');
        app.toast('지금은 다른 플레이어를 불러올 수 없어요. 잠시 뒤에 다시 해 주세요', { kind: 'bad' });
        return;
      }
      const mine = G.practiceTeam(app.save, G.BESTXI_AT);
      await openCup4(app, G.duelRivals(pool, mine.ok ? mine.team.power : 0));
    } finally {
      this.busy = false;
    }
  }

  /** The accounts in the game right now, to pick the 대전's rival from; 아무나 draws one of the nearest. null = closed. */
  async chooseRival(list, myPower) {
    const app = this.app;
    const shown = list.slice(0, RIVALS_SHOWN);
    const body = document.createElement('div');
    body.className = 'st-rvs';
    body.innerHTML = `<p class="st-rvs-lead">접속 중 ${fmt(list.length)}명 · 내 경기력 ${fmt(myPower)}</p>
      <div class="st-rvs-list" role="group" aria-label="접속 중인 상대">
        <button type="button" class="st-rv is-any" data-rv="any"><b>아무나</b><span>경기력이 비슷한 상대로</span></button>
        ${shown.map((r, i) => `<button type="button" class="st-rv" data-rv="${i}">${accountHTML(r.uid, r.name, { size: 'sm' })}<b>${esc(r.name)}</b><span>경기력 <i class="num">${fmt(r.power)}</i></span></button>`).join('')}
      </div>`;
    let chosen = null;
    const p = app.dialog({ title: '상대 고르기', en: 'RIVAL', body, actions: [{ label: '취소', kind: 'ghost', value: null }] });
    body.addEventListener('click', (ev) => {
      const b = ev.target instanceof Element ? ev.target.closest('.st-rv[data-rv]') : null;
      if (!b || chosen) return;
      chosen = b.dataset.rv === 'any' ? G.duelRival(list, myPower, Math.random) : shown[Number(b.dataset.rv)] || null;
      this.sfx('click');
      if (p && typeof p.close === 'function') p.close('picked');
      else { const d = body.closest('dialog'); if (d) d.close(); }
    });
    await p;
    return chosen;
  }

  /** 연습: the hand-played match against the computer (live.js). Nothing is counted or used up. */
  practice() {
    const app = this.app;
    const { cur } = this.team();
    const at = cur ? cur.at : G.BESTXI_AT;
    const t = G.practiceTeam(app.save, at);
    if (!t.ok) { this.sfx('error'); app.toast(t.reason, { kind: 'bad' }); return; }
    this.sfx('click');
    app.go('live', { practice: true, at: t.team.at });
  }

  onlineRound() {
    if (this.busy) return;
    const app = this.app;
    const res = G.playOnlineRound(app.save, Math.random, app.now());
    if (!res.ok) { this.sfx('error'); app.toast(res.reason, { kind: 'bad' }); this.draw(); return; }
    this.show(res);
  }

  /** Reads the friends' profiles (fresh = past the cache) and draws the tab again when they are there. */
  async loadFriends(fresh) {
    const app = this.app;
    const ids = L.friendList(app.save).map((f) => f.id);
    this.fr = { state: 'loading', map: this.fr.map };
    let map = null;
    try {
      const ps = app.profiles;
      if (ps && ids.length) {
        if (fresh && typeof ps.get === 'function') await Promise.all(ids.slice(0, 60).map((id) => ps.get(id, { fresh: true }).catch(() => null)));
        map = await ps.getMany(ids);
      }
    } catch (err) {
      map = null;
    }
    if (this.dead) return;
    // getMany holds what could be read: nothing at all for friends means the shared store did not answer
    this.fr = { state: map && (map.size > 0 || !ids.length) ? 'ready' : 'none', map: map || new Map() };
    if (this.tab === 'friendly' && !this.res) this.draw();
  }

  /**
   * 친선 경기 with a friend. When the friend is in the game right now it is the hand-played 1대1 match, asked at once
   * (the user's "친선 경기도 자동으로 1대1로 하게", 2026-12-20); when he is not, or the two browsers cannot be
   * connected, or he does not answer, it is a match against his 베스트 VII led by the computer, by hand or 자동 경기.
   */
  async friendly(uid) {
    if (this.busy) return;
    const app = this.app;
    const { cur } = this.team();
    const p = this.fr.map.get(uid);
    if (!cur || !p) return;
    this.busy = true;
    try {
      this.sfx('click');
      const x = p.xi ? G.xiTeam(p.xi) : null;
      if (x && onlineState(p, Date.now()).online) {
        const live = await inviteDuel(app, { rival: { uid, name: friendLabel(app.save, uid), power: x.power }, at: cur.at, friendly: true });
        if (live.ok || !this.root.isConnected || this.dead) return;
        // he said no, I took it back, or my team cannot play: that is the end of it
        if (live.reason === 'declined' || live.reason === 'busy' || live.reason === 'cancel' || live.reason === 'team' || live.reason === 'poor') return;
        // a 코인 내기 is only played by hand
        if (live.bet > 0) { app.toast(live.reason === 'timeout' ? '친구 응답 없음 · 코인 내기는 직접 연결될 때만 가능' : '친구와 직접 연결 실패 · 코인 내기는 직접 연결될 때만 가능', { kind: 'bad' }); return; }
        app.toast(live.reason === 'timeout' ? '친구 응답 없음 · 컴퓨터가 움직이는 친구 팀과 경기' : live.reason === 'nolink' ? `친구와 직접 연결 실패 · 컴퓨터가 움직이는 친구 팀과 경기 (오류 코드 ${linkFailText(live.why).code})` : '친구와 직접 연결 실패 · 컴퓨터가 움직이는 친구 팀과 경기', { kind: 'info', icon: 'info' });
      }
      const friend = { uid, name: friendLabel(app.save, uid), xi: p.xi };
      const way = await this.how(`${friend.name}의 팀과 친선 경기`, `컴퓨터가 움직이는 친구의 베스트 VII와 경기 · 코인과 트로피 변동 없음${x && x.power !== cur.power ? ` · 경기력 나 ${cur.power}, 친구 ${x.power}. 직접 하면 카드 차이는 반만 셈해요` : ''}`);
      if (!way || !this.root.isConnected || this.dead) return;
      if (way === 'hand') {
        if (playedElsewhere()) { this.sfx('error'); app.toast('다른 탭에서 진행 중인 경기', { kind: 'bad' }); return; }   // (two windows would book over each other)
        const h = G.handFriendly(app.save, cur.at, friend);
        if (!h.ok) { this.sfx('error'); app.toast(h.reason, { kind: 'bad' }); return; }
        app.go('live', { hand: true, at: cur.at, friend, level: L.settingLevel(app.save) });
        return;
      }
      const res = G.playFriendly(app.save, cur.at, friend, Math.random);
      if (!res.ok) { this.sfx('error'); app.toast(res.reason, { kind: 'bad' }); return; }
      this.show(res);
    } finally {
      this.busy = false;
    }
  }

  /* ----- the match ----- */

  /** A settled result: store it now, show it, commit (header, toasts) when the reveal ends. */
  show(res, film = true) {
    const app = this.app;
    try { app.store.save(app.save); } catch (err) { console.error('[stadium] store.save', err); }
    this.dirty = true;
    const next = !!this.res;
    if (!next) this.spot = { tab: this.tab, top: this.root.scrollTop || 0, id: res.def ? res.def.id : '' };   // (the next round starts on the result of the one before)
    this.res = res;
    this.revealed = false;
    this.played = false;
    this.drawMatch();
    this.root.scrollTop = 0;
    // a league and a 토너먼트 match show their 주요 장면 (the user's "일반 리그는 직접하기 전처럼", "토너먼트도 직접플레이하지마", 2026-12-23); 자동 경기
    // in a 친선 경기 gives the result at once, and so does a match that was given up: nobody played its 0:3
    if (!film || res.friendly || app.reducedMotion || app.fast === true) { this.finishReveal(); return; }
    // the button for the next round stood where 결과 바로 보기 comes up: a double press would skip the whole match
    if (next) calmHands(this.root, LIST_REST_MS);
    this.sfx('spin');
    this.film();
  }

  /** The scenes of the match on screen one after another, the goals counted as they fall; without a picture the goals alone. */
  async film() {
    const run = (this.filmRun += 1), m = this.res.match, box = this.$('#st-hl');
    const alive = () => !this.dead && run === this.filmRun && !this.revealed && this.root.isConnected;
    const { home, away } = this.matchShow(), seed = hashStr(JSON.stringify([m.scorers, this.res.team.ids, this.res.opp.short, this.res.opp.power]));
    this.shown = 0;
    this.$('#st-skip').hidden = false;
    let scenes = [];
    try { scenes = buildScenes({ scorers: m.scorers, home, away, seed }); } catch (err) { console.error('[stadium] buildScenes', err); }
    if (box && scenes.length) { box.hidden = false; this.reel = this.reelFor(box); }
    if (this.reel) {
      const reel = this.reel;
      // the score and the whole picture on the screen, whatever stands above them
      try { reel.el.scrollIntoView({ block: 'end' }); } catch (err) { /* ignore */ }
      try {
        await reel.play(scenes, { seed: hashStr(JSON.stringify(m.scorers)), goal: (i) => { if (alive() && i >= this.shown) this.addGoal(i); } });
        // (a match that goes on with the 승부차기 has not ended yet)
        if (alive() && !this.res.shootout) await reel.end({ score: [m.gf, m.ga], win: -1, pk: m.pk, stats: null });
      } catch (err) { console.error('[stadium] film', err); }
      if (alive()) this.finishReveal();
      return;
    }
    if (box) box.hidden = true;
    m.scorers.forEach((g, i) => this.later(() => { if (alive()) this.addGoal(i); }, T.lead + i * T.goal));
    this.later(() => { if (alive()) this.finishReveal(); }, T.lead + m.scorers.length * T.goal + T.end);
  }

  endFilm() {
    this.filmRun += 1;
    if (this.reel) { try { this.reel.destroy(); } catch (err) { /* ignore */ } }
    this.reel = null;
    const box = this.root && this.root.querySelector('#st-hl');
    if (box) { box.hidden = true; box.innerHTML = ''; }
  }

  /** The two teams of the match on screen as view/reel.js wants them (승부차기). */
  matchShow() {
    const r = this.res;
    const home = { name: '드림팀', short: '드림팀', players: r.team.players };
    const away = { name: r.opp.short, short: r.opp.short, players: r.opp.players, color: !r.opp.player && LAB[r.opp.lab] ? LAB[r.opp.lab].color : undefined };
    return { home, away };
  }

  /** The two teams of the match on screen as view/reel.js wants them, and where it is played: a stadium of its own, the great one for a cup's last round. */
  reelFor(box) {
    const r = this.res, last = this.isCup() && r.round === CUP_ROUNDS.length, { home, away } = this.matchShow();
    try {
      return createReel({ box, home: { ...home, formation: r.team.formation }, away: { ...away, lab: r.opp.lab, formation: r.opp.formation }, venue: r.def.art || (last ? 'final' : this.isCup() ? 'stand' : 'night'), cup: last,
        sfx: (name) => this.sfx(name), reduced: () => !!this.app.reducedMotion });
    } catch (err) { console.error('[stadium] createReel', err); return null; }
  }

  isCup() { return typeof this.res.round === 'number'; }

  drawMatch() {
    const r = this.res;
    const cup = this.isCup();
    const where = cup ? `${G.placeName(r.def)} · ${r.roundName}` : r.friendly || r.duel ? `${r.def.name} · ${r.opp.short}` : G.placeName(r.def);
    const twist = !cup && r.def.twistName ? `<span class="chip">${esc(r.def.twistName)}</span>` : '';
    this.root.innerHTML = `<div class="wrap st">
      <header class="view-head"><button type="button" data-act="home" aria-label="로비로">${ic('back', 22)}</button><h1>${r.online ? '온라인 토너먼트' : cup ? '토너먼트' : r.friendly ? '친선 경기' : r.duel ? '온라인 대전' : r.labcup ? (r.labcup.draft ? '드래프트 대회' : '연구실 대회') : r.kind === 'x' ? '스페셜 경기장' : '경기장 리그'}</h1><span class="en" aria-hidden="true">MATCH</span></header>
      <section class="st-match${r.away ? ` is-away${r.match.scorers.length > 3 ? ' is-long' : ''}` : ''}" aria-label="경기">
        ${r.away ? '' : `<p class="st-m-where"><b>${esc(where)}</b>${twist}</p>`}
        <div class="st-score">
          ${sideHTML('is-me', dtEmblem(52), this.myName(), `경기력 <b class="num">${esc(r.team.power)}</b>`)}
          <div class="st-nums" id="st-nums" role="status" aria-live="polite"><b class="num" id="st-gf">0</b><i aria-hidden="true">:</i><b class="num" id="st-ga">0</b><small id="st-pk" hidden></small></div>
          ${sideHTML('is-opp', oppEmblem(r.opp, 52), r.opp.short, `${r.away ? '' : `${esc(r.opp.label)} · `}${r.opp.player ? '경기력' : '전력'} <b class="num">${esc(r.opp.power)}</b>`)}
        </div>
        <div class="st-hl" id="st-hl" hidden></div>
        <ol class="st-goals" id="st-goals" aria-label="득점"></ol>
        <button type="button" id="st-skip" class="btn btn-ghost btn-sm" hidden>결과 바로 보기</button>
        <div id="st-result" role="group" aria-label="경기 결과" tabindex="-1" hidden></div>
        <details class="st-squads"><summary>두 팀 선수 보기</summary>
          <div class="st-squads-in"><div><p>${esc(this.myName())} (${esc(FORMATIONS[r.team.formation] ? FORMATIONS[r.team.formation].name : '')})</p>${lineupHTML(r.team.players)}</div>
          <div><p>${esc(r.opp.player ? r.opp.short : LAB[r.opp.lab] ? LAB[r.opp.lab].short : '')} ${esc(r.opp.label)}</p>${lineupHTML(r.opp.players)}</div></div>
        </details>
      </section>
    </div>`;
    if (this.revealed) this.finishReveal();
  }

  /** My side of the match on screen; in a 한 판 by my name, as on the pitch. */
  myName() { return this.res.away ? `${L.profileName(this.app.save)} (나)` : '드림팀'; }

  /** After a 한 판, where the same player may stand on both sides: the colour a team played in, and its name for who can not see it. */
  kitHTML(mine) {
    return this.res.away ? `<i class="st-kit" style="background:${KITS[mine ? 0 : 1].shirt}" aria-hidden="true"></i><span class="sr-only">${esc(mine ? this.myName() : this.res.opp.short)}</span>` : '';
  }

  goalHTML(g) {
    const mine = g.team === 'DT';
    return `<li class="${mine ? 'is-me' : 'is-opp'}"><span class="st-g-min num">${esc(g.minute)}'</span>${this.kitHTML(mine)}<span class="st-g-nm">${esc(g.name)}</span><span class="st-g-ball" aria-hidden="true">${ic('ball', 16)}</span></li>`;
  }

  addGoal(i) {
    const goals = this.res.match.scorers;
    const g = goals[i];
    const list = this.$('#st-goals');
    if (!g || !list) return;
    this.shown = i + 1;
    list.insertAdjacentHTML('beforeend', this.goalHTML(g));
    const gf = goals.slice(0, i + 1).filter((x) => x.team === 'DT').length;
    const elF = this.$('#st-gf'), elA = this.$('#st-ga');
    if (elF) elF.textContent = String(gf);
    if (elA) elA.textContent = String(i + 1 - gf);
    this.sfx(g.team === 'DT' ? 'goal' : 'tick');
  }

  finishReveal() {
    if (!this.res) return;
    this.clearTimers();
    // the second half of a double press on 건너뛰기 leaves no result unseen and takes no kick of a shootout
    if (!this.revealed && !this.played && !this.app.fast) calmHands(this.root, LIST_REST_MS);
    this.revealed = true;
    this.endFilm();
    const r = this.res;
    const m = r.match;
    const list = this.$('#st-goals');
    if (list) list.innerHTML = m.scorers.length ? m.scorers.map((g) => this.goalHTML(g)).join('') : m.gf + m.ga ? '' : '<li class="is-none">골 없이 끝났어요</li>';
    const elF = this.$('#st-gf'), elA = this.$('#st-ga'), pk = this.$('#st-pk');
    if (elF) elF.textContent = String(m.gf);
    if (elA) elA.textContent = String(m.ga);
    if (pk && m.pk) { pk.hidden = false; pk.textContent = `승부차기 ${m.pk[0]}:${m.pk[1]}`; }
    const skip = this.$('#st-skip');
    if (skip) skip.hidden = true;
    const box = this.$('#st-result');
    if (r.shootout) {
      // level after normal time: the result box holds the shootout until its last kick
      if (pk) { pk.hidden = false; pk.textContent = '승부차기'; }
      this.drawShootout();
      this.sfx('stop');
      return;
    }
    if (box) { box.hidden = false; box.innerHTML = this.resultHTML(); }
    const cup = this.isCup();
    const won = cup ? r.won : r.result === 'W';
    this.sfx(won ? (r.promoted || r.champion || (r.labcup && r.labcup.champion) ? 'fanfare' : 'record') : (cup ? !r.won : r.result === 'L') ? 'miss' : 'stop');
    this.flush();
    // straight from a match the result itself has the focus, not its first button: Space may still be under way for a pass
    if (this.played && !this.app.fast) calmHands(this.root);
    const first = this.played ? box : this.$('#st-result .btn');
    if (first) { try { first.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    seeResult(box, this.root);
  }

  /* ----- 승부차기 ----- */

  /** The shootout in the result box: the kicks so far, the goal, three aims. `say` = the line under the goal. */
  drawShootout(say) {
    const box = this.$('#st-result');
    const st = G.shootout(this.app.save);
    if (!box || !st) return;
    const r = this.res;
    const oppName = r && r.opp ? r.opp.short : '상대';
    // (2026-12-26, the owner's "키퍼도 방향 설정해서 막을수 잇게": after the player's kick the same three buttons ask which way his keeper goes for the opponent's kick of the pair)
    const keep = st.turn === 'keep';
    const line = say || (keep ? `상대 ${st.op.length + 1}번째 킥 · 막을 방향을 골라 주세요` : `${st.sudden ? '서든데스 · ' : ''}${st.no}번째 킥 · 찰 방향을 골라 주세요`);
    // the picture of the match, kept from kick to kick; where nothing can be drawn the goal from the front (then the aims are left and right)
    const kept = this.pens && this.pens.el, seen = !!kept || (this.pens === undefined && !!document.createElement('canvas').getContext && !!window.CanvasRenderingContext2D);
    // (2026-12-26: the picture is seen through the kicker's eyes, reel.js stand - so the ways are left and right there too. Only with motion reduced it is still the picture from above, with up and down)
    const above = seen && (this.pens ? !this.pens.eyes : !!this.app.reducedMotion);
    const aims = above ? [['위', 'chev-left', 90], ['가운데', ''], ['아래', 'chev-left', -90]] : [['왼쪽', 'chev-left'], ['가운데', ''], ['오른쪽', 'chev-right']];
    box.hidden = false;
    box.innerHTML = `<div class="st-pk" id="st-pk-box">
      <p class="st-pk-h">승부차기</p>
      <div class="st-pk-board" id="st-pk-board" role="img" aria-label="${esc(`승부차기 드림팀 ${st.score[0]}, ${oppName} ${st.score[1]}`)}">
        <div class="st-pk-row is-me"><b>드림팀</b><span class="st-pk-dots" id="st-pk-my">${pkDotsHTML(st.my)}</span><b class="num" id="st-pk-m">${esc(st.score[0])}</b></div>
        <div class="st-pk-row is-opp"><b>${esc(oppName)}</b><span class="st-pk-dots" id="st-pk-op">${pkDotsHTML(st.op)}</span><b class="num" id="st-pk-o">${esc(st.score[1])}</b></div>
      </div>
      <div class="st-pk-scene${seen ? ' is-film' : ''}" id="st-pk-scene">${seen ? '' : goalSceneSVG()}</div>
      <p class="st-pk-say" id="st-pk-say" role="status" aria-live="polite">${esc(line)}</p>
      <div class="st-pk-aim${keep ? ' is-keep' : ''}" role="group" aria-label="${keep ? '막을 방향' : '슛 방향'}">
        ${aims.map(([name, mark, turn], i) => `<button type="button" id="st-pk-${i}" class="btn btn-primary" data-act="pk" data-aim="${i}">${mark ? `<i class="st-pk-to"${turn ? ` style="rotate:${turn}deg"` : ''}>${ic(mark, 18)}</i>` : ''}<span>${name}</span></button>`).join('\n        ')}
      </div>
      <p class="st-hint">${keep ? '상대가 차는 쪽으로 뛰면 막아요 · 키퍼 눈으로 본 방향' : '방향을 골라 차기 · 5번씩, 동점이면 한 번씩 더'}</p>
    </div>`;
    const scene = this.$('#st-pk-scene');
    if (kept) scene.append(kept);
    else if (seen) this.pens = this.reelFor(scene);
    if (this.pens) this.pens.stand(keep ? 1 : 0, keep ? st.op.length : st.my.length); else if (seen) { this.pens = null; this.drawShootout(say); } else prepGoalScene(box);
  }

  /** The picture of the 승부차기 goes. */
  endPens() { if (this.pens) { try { this.pens.destroy(); } catch (err) { /* ignore */ } } this.pens = undefined; }

  /** One pair of kicks: the player's (aim), then the opponent's; stored before anything moves. */
  async kick(aim) {
    if (this.busy) return;
    const app = this.app;
    const box = this.$('#st-pk-box');
    if (!box) return;
    const now0 = G.shootout(app.save);
    if (now0 && now0.turn === 'keep') { this.keep(aim); return; }
    this.busy = true;
    try {
      const out = G.shootoutKick(app.save, aim, Math.random, app.now(), { hold: true });
      if (!out.ok) { this.sfx('error'); app.toast(out.reason, { kind: 'bad' }); this.res = null; this.draw(); return; }
      try { app.store.save(app.save); } catch (err) { console.error('[stadium] store.save', err); }
      this.dirty = true;
      const still = !!app.reducedMotion || app.fast === true;
      const wait = (ms) => new Promise((done) => { if (still) done(); else this.later(done, ms); });
      const say = (text, cls) => { const el = this.$('#st-pk-say'); if (el) { el.textContent = text; el.className = `st-pk-say${cls ? ` ${cls}` : ''}`; } };
      const mark = (rowId, numId, kicks, n) => {
        const row = this.$(rowId), num = this.$(numId);
        if (row) row.innerHTML = pkDotsHTML(kicks);
        if (num) num.textContent = String(n);
      };
      const st0 = out.state || null;
      box.querySelectorAll('[data-aim]').forEach((b) => { b.disabled = true; if (Number(b.dataset.aim) === aim) b.classList.add('is-aim'); });
      // my kick
      this.sfx('click');
      say('슛!');
      if (this.pens) await this.pens.kick(out, still); else { animateShot(box, out, still); await wait(PK_T.shot); }
      if (!this.root.isConnected) return;
      this.sfx(out.goal ? 'goal' : out.miss ? 'miss' : 'save');
      say(out.goal ? '골!' : out.miss ? '빗나갔어요' : '막혔어요', out.goal ? 'is-goal' : 'is-miss');
      const myKicks = st0 ? st0.my : null;
      if (myKicks) mark('#st-pk-my', '#st-pk-m', out.opp ? myKicks : myKicks, out.score[0]);
      else { const num = this.$('#st-pk-m'); if (num) num.textContent = String(out.score[0]); }
      // the opponent's kick of the pair
      if (out.opp) {
        await wait(PK_T.gap);
        if (!this.root.isConnected) return;
        const scene = this.$('#st-pk-scene');
        if (this.pens) this.pens.stand(1, st0 ? Math.max(0, st0.op.length - 1) : out.score[1]); else if (scene) { scene.innerHTML = goalSceneSVG(); prepGoalScene(scene); }
        say('상대가 차요');
        if (this.pens) { await wait(PK_T.gap); await this.pens.kick(out.opp, still); } else { animateShot(box, out.opp, still); await wait(PK_T.shot); }
        if (!this.root.isConnected) return;
        this.sfx(out.opp.goal ? 'tick' : 'save');
        say(out.opp.goal ? '상대 골' : out.opp.miss ? '상대 킥이 빗나갔어요' : '우리 키퍼가 막았어요!', out.opp.goal ? 'is-miss' : 'is-goal');
        if (st0) mark('#st-pk-op', '#st-pk-o', st0.op, out.score[1]);
        else { const num = this.$('#st-pk-o'); if (num) num.textContent = String(out.score[1]); }
      }
      await wait(PK_T.end);
      if (!this.root.isConnected) return;
      if (out.done) {
        // settled: the usual result, with the shootout's score under the match score
        this.endPens();
        this.res = out.final;
        this.revealed = true;
        this.drawMatch();
        return;
      }
      this.drawShootout();
      const first = this.$('#st-pk-1');
      if (first) { try { first.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    } finally {
      this.busy = false;
    }
  }

  /** The opponent's kick of the pair: the player's keeper goes `dive`; stored before anything moves. */
  async keep(dive) {
    if (this.busy) return;
    const app = this.app, box = this.$('#st-pk-box');
    if (!box) return;
    this.busy = true;
    try {
      const out = G.shootoutDive(app.save, dive, Math.random, app.now());
      if (!out.ok) { this.sfx('error'); app.toast(out.reason, { kind: 'bad' }); this.draw(); return; }
      try { app.store.save(app.save); } catch (err) { console.error('[stadium] store.save', err); }
      this.dirty = true;
      const still = !!app.reducedMotion || app.fast === true;
      const wait = (ms) => new Promise((done) => { if (still) done(); else this.later(done, ms); });
      const say = (text, cls) => { const el = this.$('#st-pk-say'); if (el) { el.textContent = text; el.className = `st-pk-say${cls ? ` ${cls}` : ''}`; } };
      box.querySelectorAll('[data-aim]').forEach((b) => { b.disabled = true; if (Number(b.dataset.aim) === dive) b.classList.add('is-aim'); });
      this.sfx('click');
      say('상대가 차요');
      if (this.pens) await this.pens.kick(out, still); else { animateShot(box, out, still); await wait(PK_T.shot); }
      if (!this.root.isConnected) return;
      this.sfx(out.goal ? 'tick' : 'save');
      say(out.goal ? '상대 골' : out.miss ? '상대 킥이 빗나갔어요' : '막았어요!', out.goal ? 'is-miss' : 'is-goal');
      const st1 = out.state || null, row = this.$('#st-pk-op'), num = this.$('#st-pk-o');
      if (row && st1) row.innerHTML = pkDotsHTML(st1.op);
      if (num) num.textContent = String(out.score[1]);
      await wait(PK_T.end);
      if (!this.root.isConnected) return;
      if (out.done) { this.endPens(); this.res = out.final; this.revealed = true; this.drawMatch(); return; }
      this.drawShootout();
      const first = this.$('#st-pk-1');
      if (first) { try { first.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    } finally {
      this.busy = false;
    }
  }

  /** The shared store has this account, and there is a network: a result is with the other one as soon as he looks. */
  told() {
    try { return !!(this.app.profiles && this.app.profiles.mine()) && !(typeof navigator !== 'undefined' && navigator.onLine === false); } catch (err) { return false; }
  }

  resultHTML() {
    const r = this.res;
    const cup = this.isCup();
    const m = r.match;
    const key = cup ? (r.won ? 'w' : 'l') : r.result.toLowerCase();
    const lc = r.labcup || null;
    const word = lc ? (lc.champion ? '우승!' : lc.done ? `${lc.name} 패배 · ${LC_PLACE[lc.place] || ''}` : lc.stage === 'po' ? `${lc.name} 승리` : { W: `${lc.name} 승리`, D: `${lc.name} 무승부`, L: `${lc.name} 패배` }[r.result])
      : cup ? (r.champion ? '우승!' : r.won ? `${r.roundName} 승리` : `${r.roundName} 탈락`) : { W: '승리', D: '무승부', L: '패배' }[r.result];
    const rows = [];
    if (r.online) {
      // 온라인 토너먼트: coins and 트로피 for the round that was won
      rows.push(`<li><span>코인</span><b class="num ${r.coins > 0 ? 'is-up' : ''}">${esc(signed(r.coins))}</b></li>`);
      rows.push(`<li><span>트로피</span><b class="num ${r.trophies > 0 ? 'is-up' : ''}">${esc(trophyChange(r.trophies))}</b></li>`);
      if (r.half && G.BESTXI_HALVES && r.won) rows.push('<li class="is-note"><span>베스트 VII로 참가해서 보상이 절반이에요</span></li>');
      if (!r.won) rows.push('<li class="is-note"><span>탈락 · 받은 보상은 그대로</span></li>');
    } else if (lc) {
      rows.push(`<li><span>상금</span><b class="num ${lc.prize > 0 ? 'is-up' : ''}">${esc(signed(lc.prize))}</b></li>`);
      rows.push(`<li class="is-note"><span>${lc.done ? `대회 종료 · 최종 ${esc(LC_PLACE[lc.place] || '')}` : lc.draft ? (lc.needDraft ? '다음 예선은 새로 드래프트한 팀으로 해요' : '드래프트 화면에서 순위를 보고 카드를 강화할 수 있어요') : '연구실 대회 탭에서 순위와 다음 경기를 볼 수 있어요'}</span></li>`);
    } else if (r.friendly) {
      rows.push('<li class="is-note"><span>친선 경기 · 코인과 트로피 변동 없음</span></li>');
      if (r.away && r.away.kept) rows.push(`<li class="is-note" id="st-away"><span>${esc(this.told() ? `${r.away.name} 님이 다음에 열면 볼 수 있어요` : `연결되면 ${r.away.name} 님에게 전해져요`)}</span></li>`);
      if (r.away && r.away.tip) rows.push(`<li class="is-note" id="st-tip"><span>다음에는: ${esc(r.away.tip)}</span></li>`);
    } else if (cup) {
      if (r.prize) {
        rows.push(`<li><span>보상</span><b>${esc(r.prize.text)}</b></li>`);
        if (r.prize.cards.length) {
          const names = r.prize.cards.slice(0, 6).map((c) => {
            const card = this.app.db.byId[c.id];
            return card ? `${esc(card.name)} ${esc(card.label)}${c.isNew ? ' <em>NEW</em>' : ''}` : '';
          }).filter(Boolean);
          const more = r.prize.cards.length > 6 ? ` 외 ${r.prize.cards.length - 6}장` : '';
          rows.push(`<li class="is-cards"><span>도감에 들어간 카드</span><b>${names.join(' · ')}${esc(more)}</b></li>`);
        }
      }
      rows.push(`<li><span>트로피</span><b class="num">${esc(trophyChange(r.trophies))}</b></li>`);
      if (r.half && G.BESTXI_HALVES && r.won) rows.push('<li class="is-note"><span>베스트 VII 참가 · 보상과 트로피 절반</span></li>');
    } else {
      rows.push(`<li><span>코인</span><b class="num ${r.coins > 0 ? 'is-up' : r.coins < 0 ? 'is-down' : ''}">${esc(signed(r.coins))}</b></li>`);
      rows.push(`<li><span>트로피</span><b class="num ${r.trophies > 0 ? 'is-up' : r.trophies < 0 ? 'is-down' : ''}">${esc(trophyChange(r.trophies))}</b></li>`);
      if (r.result === 'D' && !r.duel) rows.push('<li class="is-note"><span>입장료를 돌려받았어요</span></li>');
      if (r.result === 'D' && r.duel) rows.push('<li class="is-note"><span>비겨서 코인과 트로피는 그대로예요</span></li>');
      if (r.forfeit === 'win') rows.push('<li class="is-note"><span>상대가 경기를 나가서 승리로 기록됐어요</span></li>');
      if (r.forfeit === 'loss') rows.push('<li class="is-note"><span>경기를 중간에 나가서 패배로 기록됐어요</span></li>');
      if (r.half && G.BESTXI_HALVES && r.result === 'W') rows.push('<li class="is-note"><span>베스트 VII 출전 · 상금과 트로피 절반</span></li>');
      if (r.pack && r.pack.got) rows.push(`<li><span>승리 팩</span><b>${esc(r.pack.name)} <small class="st-pack-wait">${esc(r.pack.wait)} 뒤에 열려요</small></b></li>`);
      else if (r.pack && r.pack.full) rows.push('<li class="is-note"><span>보관함이 꽉 차서 승리 팩 없음 · 로비에서 팩을 열어 비우세요</span></li>');
    }
    if (r.tickets) rows.push(`<li><span>티켓</span><b class="tk-row">${gotTicketsHTML(r.tickets)}</b></li>`);
    let lg = '';
    if (r.promoted) lg = `<p class="st-res-lg is-up">${leagueBadgeSVG(r.after.lv, { size: 40 })}<span><b>${esc(r.after.name)}</b> 승격! ${esc(PROMO_SHIELD)}경기 동안 강등 없음</span></p>`;
    else if (r.relegated) lg = `<p class="st-res-lg is-down">${leagueBadgeSVG(r.after.lv, { size: 40 })}<span><b>${esc(r.after.name)}</b>로 강등 · 트로피 ${esc(trophyText(LEAGUES[r.before.lv - 1].min))}부터 다시 승격</span></p>`;
    else if (r.season) lg = `<p class="st-res-lg is-up">${leagueBadgeSVG(r.after.lv, { size: 40 })}<span>시즌 <b>${esc(r.season.name)}</b> 달성!</span></p>`;
    else if (r.shieldUsed) lg = `<p class="st-res-lg">승격 보호로 ${esc(r.after.name)} 유지 · 보호 ${esc(r.after.shield)}경기 남음</p>`;
    // (nothing of the league moves in a 한 판: its line would only push the buttons out of a small window)
    const now = r.away ? '' : `<p class="st-res-now">${esc(r.after.name)} · ${ic('trophy', 16)}<b class="num">${esc(trophyText(r.after.trophies))}</b>${r.after.next ? ` · ${esc(r.after.next.name)}까지 <b class="num">${esc(trophyText(r.after.toNext))}</b>` : ''}</p>`;
    // the month turned while the screen was open: the match found the season over
    const over = r.seasonEnd ? `<p class="st-res-lg" id="st-ssn-end">${esc(G.seasonEndText(r.seasonEnd))}</p>` : '';
    const mom = m.mom && m.mom.name ? `<p class="st-mom"><span class="mom-box">MOM</span>${this.kitHTML(m.mom.team === 'DT')}<b>${esc(m.mom.name)}</b></p>` : '';
    const next = lc ? (lc.done ? '' : lc.draft && lc.needDraft ? `<button type="button" id="st-dc-draft" class="btn btn-primary btn-lg" data-act="dc-draft">${ic('spin', 22)}<span>다음 드래프트</span></button>` : `<button type="button" id="st-lc-next" class="btn btn-primary btn-lg" data-act="${lc.draft ? 'dc-play' : 'lc-play'}">${ic('play', 20)}<span>다음 경기 시작</span></button>`) : cup && !r.done
      ? (r.online
        ? `<button type="button" id="st-on-next" class="btn btn-primary btn-lg" data-act="oround">${ic('play', 20)}<span>${esc(CUP_ROUNDS[r.round])} 경기 시작</span></button>`
        : `<button type="button" id="st-cup-next" class="btn btn-primary btn-lg" data-act="round">${ic('play', 20)}<span>${esc(CUP_ROUNDS[r.round])} 경기 시작</span></button>`)
      : r.away ? `<button type="button" id="st-away-again" class="btn btn-primary btn-lg" data-act="away-again">${ic('play', 20)}<span>한 번 더</span></button>`
      : r.half || r.friendly ? '' : `<button type="button" id="st-again" class="btn btn-primary btn-lg">${ic('spin', 22)}<span>다시 드래프트</span></button>`;
    const listBig = lc ? lc.done : !(cup && !r.done) && !r.away && (r.half || r.friendly);
    return `<div class="st-res is-${key}">
      <p class="st-res-word">${esc(word)}</p>
      ${mom}
      <ul class="st-res-rows">${rows.join('')}</ul>
      ${over}${lg}${now}
      <div class="st-res-acts">
        ${next}
        <button type="button" id="st-list" class="btn ${listBig ? 'btn-primary btn-lg' : 'btn-ghost'}">${ic(r.away && r.away.from ? 'back' : 'stadium', 20)}<span>${r.away && r.away.from ? '돌아가기' : r.friendly ? '친구 목록' : lc ? (lc.draft ? '드래프트 화면' : '대회 순위표') : r.duel || r.online ? '온라인 대전 목록' : '경기장 목록'}</span></button>
        <button type="button" class="btn btn-ghost" data-act="home">${ic('home', 20)}<span>로비로</span></button>
      </div>
    </div>`;
  }
}

let screen = null;

export const stadiumView = {
  id: 'stadium',
  render(root, params, app) {
    if (screen) { try { screen.destroy(); } catch (err) { /* ignore */ } }
    screen = new Screen(root, params || {}, app);
  },
  /** What the player has chosen here, as params: app.js draws the screen again when another tab has stored a newer save. */
  place() {
    if (!screen) return null;
    const { tab, at, only, played, res } = screen;
    // the result of a match played by hand stays while it is on screen, and does not come back once it was left
    return { tab, shown: played ? res : null, friendly: tab === 'friendly' ? only : '', id: '', ...(at === null ? {} : { at }) };
  },
  leave() {
    if (screen) { try { screen.destroy(); } catch (err) { console.error('[stadium] leave', err); } }
    screen = null;
  },
};
