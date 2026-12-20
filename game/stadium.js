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

import { LAB, FORMATIONS, TIERS } from './data.js';
import * as G from './league.js';
import { LEAGUES, CUP_ROUNDS, PROMO_SHIELD } from './league-data.js';
import { esc, fmt, coinHTML, miniCardHTML } from './components.js';
import { emblemSVG, icon, leagueBadgeSVG, stadiumArtSVG, goalSceneSVG, GOAL_GEOM } from './art.js';

const TABS = [
  { id: 'stadium', name: '경기장' },
  { id: 'special', name: '스페셜' },
  { id: 'cup', name: '토너먼트' },
];
const T = { lead: 500, goal: 620, end: 520 };   // reveal timing (ms)
const PK_T = { shot: 950, gap: 700, end: 900 }; // 승부차기: one kick, the pause before the opponent's, the pause after a pair (ms)
const POS_ORDER = { FW: 0, MF: 1, DF: 2, GK: 3 };

function ic(name, size = 20) {
  try { return icon(name, { size }); } catch (err) { return ''; }
}
const trophyHTML = (n) => `<span class="st-tr">${ic('trophy', 18)}<b class="num">${esc(fmt(n))}</b></span>`;
const signed = (n) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '0');

/** Paper badge with "드림": the drafted team has no lab emblem. */
function dtEmblem(size) {
  return `<svg class="st-dt" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">`
    + '<circle cx="20" cy="20" r="18" fill="#ffffff" stroke="#121212" stroke-width="2.5"/>'
    + '<text x="20" y="25.4" text-anchor="middle" font-family="Gothic A1,system-ui,sans-serif" font-weight="900"'
    + ' font-size="15" fill="#121212" textLength="25" lengthAdjust="spacingAndGlyphs">드림</text></svg>';
}

/* ---------- pieces ---------- */

function leagueHTML(info) {
  const notes = [];
  if (info.next) notes.push(`${esc(info.next.name)}까지 트로피 <b class="num">${esc(fmt(info.toNext))}</b>`);
  else notes.push('가장 높은 리그예요');
  if (info.shield > 0) notes.push(`승격 보호 <b class="num">${esc(info.shield)}</b>경기 남음`);
  else if (info.relegAt !== null) notes.push(`트로피 <b class="num">${esc(fmt(info.relegAt))}</b> 아래에서 지면 강등`);
  return `<section class="st-lg" aria-label="내 리그">
    <span class="st-lg-badge" aria-hidden="true">${leagueBadgeSVG(info.lv, { size: 72 })}</span>
    <div class="st-lg-main">
      <p class="st-lg-name"><b id="st-lg-name">${esc(info.name)}</b><span class="en" aria-hidden="true">${esc(info.en)} LEAGUE</span></p>
      <p class="st-lg-tr" id="st-lg-tr">${ic('trophy', 22)}<b class="num">${esc(fmt(info.trophies))}</b><span>트로피</span></p>
      <span class="bar" role="img" aria-label="${info.next ? `다음 리그까지 ${Math.round(info.progress * 100)}%` : '최고 리그'}"><i style="width:${(info.progress * 100).toFixed(1)}%"></i></span>
      <p class="st-lg-note">${notes.join('<i aria-hidden="true"> · </i>')}</p>
    </div>
  </section>`;
}

/** teams = league.entryTeams: the drafted teams that have not played yet, then the 베스트 XI (half rewards). */
function teamHTML(teams, at, run) {
  if (!teams.length) {
    return `<section class="st-team is-empty" aria-label="출전할 팀">
      <div class="st-team-tx"><b>출전할 팀이 없어요</b><span id="st-team-note">드래프트를 마치면 그 팀으로 한 번 출전할 수 있어요.${run ? ' 진행 중인 토너먼트는 아래에서 이어 가요.' : ''}</span></div>
      <button type="button" id="st-draft" class="btn btn-primary" data-act="draft">${ic('play', 18)}<span>드래프트하러 가기</span></button>
    </section>`;
  }
  const cur = teams.find((t) => t.at === at) || teams[0];
  const drafted = teams.filter((t) => !t.bestxi).length;
  const pick = teams.length > 1
    ? `<label class="st-team-pick"><span class="sr-only">출전할 팀 고르기</span><select id="st-team-sel">${teams.map((t) => `<option value="${esc(t.at)}"${t.at === cur.at ? ' selected' : ''}>${esc(t.label)} · 경기력 ${esc(t.power)}${t.bestxi ? ' · 보상 절반' : ''}</option>`).join('')}</select></label>`
    : '';
  if (cur.bestxi) {
    return `<section class="st-team is-bx" aria-label="출전할 팀">
      <span class="st-team-em" aria-hidden="true">${dtEmblem(44)}</span>
      <div class="st-team-tx"><b>${esc(cur.label)}</b>
        <span id="st-team-note">경기력 <b class="num">${esc(cur.power)}</b> · 몇 번이든 출전할 수 있어요 · <em class="st-half">보상은 절반</em>이에요${drafted ? '' : ' · 드래프트한 팀으로 나가면 보상을 다 받아요'}</span>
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

/** The prize of a stadium / special as the chosen team gets it (half = the 베스트 XI plays). */
function prizeLine(def, half = false) {
  const coins = half ? G.halfPrize(def.coins) : def.coins;
  const trophies = half ? G.halfPrize(def.trophies) : def.trophies;
  const parts = [];
  if (coins) parts.push(coinHTML(coins));
  parts.push(trophyHTML(trophies));
  return parts.join('<i class="st-plus" aria-hidden="true">+</i>') + (half ? '<small class="st-half">절반</small>' : '');
}
/** The 출전 button of a stadium / special, or why it cannot be pressed. */
function goHTML(s, hasTeam) {
  if (!s.open) return `<p class="st-lock">${ic('lock', 18)}<span>${esc(s.lockText)}</span></p>`;
  const fee = s.free ? '무료' : coinHTML(s.fee);
  if (!hasTeam) return `<button type="button" class="btn btn-primary st-go" disabled aria-describedby="st-team-note"><span>출전</span><i aria-hidden="true">·</i>${fee}</button>`;
  if (!s.canPay) return `<button type="button" class="btn st-go" disabled><span>코인 부족</span><i aria-hidden="true">·</i>${fee}</button>`;
  return `<button type="button" class="btn btn-primary st-go" data-act="play" data-id="${esc(s.id)}"><span>출전</span><i aria-hidden="true">·</i>${fee}</button>`;
}

function stadiumCardHTML(s, hasTeam, half = false) {
  const lg = LEAGUES[s.lv - 1];
  return `<article class="st-card${s.open ? '' : ' is-locked'}" data-id="${esc(s.id)}" aria-label="${esc(`${s.name}, ${lg.name}`)}">
    <div class="st-card-art" aria-hidden="true">${stadiumArtSVG(s.art)}<span class="st-card-lv">${leagueBadgeSVG(s.lv, { size: 34 })}</span></div>
    <div class="st-card-body">
      <h3>${esc(s.name)}</h3>
      <p class="st-card-lg">${esc(lg.name)}${s.free && s.open ? ' · 코인이 모자라 무료로 출전해요' : ''}</p>
      <dl class="st-kv">
        <div><dt>상금</dt><dd>${prizeLine(s, half)}</dd></div>
        <div><dt>입장료</dt><dd>${coinHTML(s.baseFee)}</dd></div>
        <div><dt>상대 전력</dt><dd><b class="num">${esc(s.opp)}</b></dd></div>
      </dl>
      ${goHTML(s, hasTeam)}
    </div>
  </article>`;
}

function specialHTML(sp, hasTeam, half = false) {
  const lg = LEAGUES[sp.lv - 1];
  return `<article class="st-card st-sp${sp.open ? '' : ' is-locked'}" data-id="${esc(sp.id)}" aria-label="${esc(`스페셜 경기장 ${sp.name}`)}">
    <div class="st-card-art" aria-hidden="true">${stadiumArtSVG(sp.art)}<span class="st-card-lv">${leagueBadgeSVG(sp.lv, { size: 34 })}</span></div>
    <div class="st-card-body">
      <p class="st-sp-left">${ic('calendar', 18)}<span>종료까지 <b id="st-left">${esc(sp.left)}</b></span></p>
      <h3>${esc(sp.name)}</h3>
      <p class="st-card-lg">${esc(lg.name)} 스페셜</p>
      <p class="st-twist"><b>${esc(sp.twistName)}</b><span>${esc(sp.twistText)}</span></p>
      <dl class="st-kv">
        <div><dt>상금</dt><dd>${prizeLine(sp, half)}</dd></div>
        <div><dt>입장료</dt><dd>${coinHTML(sp.baseFee)}</dd></div>
        <div><dt>상대 전력</dt><dd><b class="num">${esc(sp.opp)}</b></dd></div>
      </dl>
      ${goHTML(sp, hasTeam)}
    </div>
  </article>
  <p class="st-sp-next">다음 스페셜: <b>${esc(sp.next.name)}</b> (${esc(sp.next.twistName)} · ${esc(LEAGUES[sp.next.lv - 1].name)}부터)</p>
  <p class="st-hint">스페셜 경기장은 이틀마다 바뀌어요. 지면 입장료와 그만큼의 트로피를 잃는 것은 다른 경기장과 같아요.</p>`;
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
    const g = Math.max(1, Math.min(5, Math.trunc(Number(o.grade)) || 1));
    const tier = TIERS[g - 1] || TIERS[0];
    pic = `<span class="st-of-pack card--${esc(tier.id)}"><i class="st-of-pk-crimp"></i><b>${esc(tier.name)}</b><small>PACK</small><span class="st-of-pk-bars">${'<i></i>'.repeat(g)}${'<i class="is-off"></i>'.repeat(5 - g)}</span><i class="st-of-pk-crimp"></i></span>`;
  } else {
    pic = `<span class="st-of-item is-${esc(o.key)}">${ic(ITEM_ICON[o.key] || 'gift', 38)}</span>`;
  }
  return `<span class="st-of-pic is-${esc(o.kind)}" aria-hidden="true">${pic}<b class="st-of-n num">×${esc(fmt(o.n))}</b></span>`;
}

function offersHTML(offers, won = -1, byId = null) {
  return `<ol class="st-offers">${offers.map((o, i) => `<li class="${i < won ? 'is-won' : ''}">
      <span class="st-of-rd">${esc(CUP_ROUNDS[i])} 승리</span>
      ${offerPicHTML(o, byId)}
      <span class="st-of-tx">${esc(o.text)}</span>
      <span class="st-of-mile">${trophyHTML(o.mile)}</span>
    </li>`).join('')}</ol>`;
}

function cupCardHTML(c, hasTeam, anyRun, byId) {
  const lg = LEAGUES[c.lv - 1];
  let go;
  if (!c.open) go = `<p class="st-lock">${ic('lock', 18)}<span>${esc(c.lockText)}</span></p>`;
  else if (c.running) go = '<p class="st-lock is-run"><span>진행 중이에요. 위에서 이어 가요.</span></p>';
  else {
    const dis = !hasTeam || !c.canPay || anyRun;
    const why = anyRun ? '다른 토너먼트 진행 중' : !c.canPay ? '코인 부족' : '참가';
    const refresh = `<button type="button" class="btn btn-ghost btn-sm st-refresh" data-act="refresh" data-id="${esc(c.id)}"${anyRun ? ' disabled' : ''}>${ic('reroll', 16)}<span>보상 갱신</span><i aria-hidden="true">·</i>${c.refreshFree ? '오늘 무료' : coinHTML(c.refreshCost)}</button>`;
    go = `<div class="st-cup-acts">${refresh}<button type="button" class="btn btn-primary st-go"${dis ? ' disabled' : ` data-act="cup" data-id="${esc(c.id)}"`}${!hasTeam ? ' aria-describedby="st-team-note"' : ''}><span>${esc(why)}</span><i aria-hidden="true">·</i>${coinHTML(c.fee)}</button></div>`;
  }
  return `<article class="st-cup${c.open ? '' : ' is-locked'}" data-id="${esc(c.id)}" aria-label="${esc(`토너먼트 ${c.name}`)}">
    <header class="st-cup-head"><span aria-hidden="true">${leagueBadgeSVG(c.lv, { size: 34 })}</span><h3>${esc(c.name)}</h3><span class="st-cup-fee">입장료 ${coinHTML(c.fee)}</span></header>
    <p class="st-card-lg">${esc(lg.name)}부터 · 8강 → 4강 → 결승</p>
    ${offersHTML(c.offers, -1, byId)}
    ${go}
  </article>`;
}

function runHTML(run, byId) {
  const steps = CUP_ROUNDS.map((r, i) => `<li class="${i < run.won ? 'is-done' : i === run.won ? 'is-now' : ''}"><span>${esc(r)}</span></li>`).join('');
  return `<section class="st-run" aria-label="진행 중인 토너먼트">
    <div class="sec-head"><h2>${esc(run.def.name)}</h2><span class="en" aria-hidden="true">IN PROGRESS</span></div>
    <ol class="st-run-steps">${steps}</ol>
    ${offersHTML(run.offers, run.won, byId)}
    <p class="st-hint">${run.bx ? '베스트 XI로 참가해서 보상과 트로피가 절반이에요. ' : ''}같은 팀(경기력 <b class="num">${esc(run.power)}</b>)으로 끝까지 가요. 지면 여기서 끝나지만 받은 보상과 트로피는 그대로예요.</p>
    <button type="button" id="st-cup-next" class="btn btn-primary btn-lg btn-block" data-act="round">${ic('play', 20)}<span>${esc(run.roundName)} 경기 시작</span></button>
  </section>`;
}

function sideHTML(cls, em, name, sub) {
  return `<div class="st-side ${cls}"><span class="st-side-em" aria-hidden="true">${em}</span><b>${esc(name)}</b><small>${sub}</small></div>`;
}

function lineupHTML(players) {
  const rows = players.slice().sort((a, b) => (POS_ORDER[a.pos] - POS_ORDER[b.pos]) || (b.ovr - a.ovr));
  return `<ul class="st-lineup">${rows.map((p) => `<li><span class="st-pos">${esc(p.pos)}</span><span class="st-pn">${esc(p.name)}</span><b class="num">${esc(p.ovr)}</b></li>`).join('')}</ul>`;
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
    this.tab = TABS.some((t) => t.id === params.tab) ? params.tab : (G.cupRun(app.save) ? 'cup' : 'stadium');
    this.at = Number.isFinite(Number(params.at)) ? Number(params.at) : null;
    this.res = null;          // the match on screen (playStadium / playCupRound result)
    this.timers = [];
    this.tickId = 0;
    this.dirty = false;       // a settled result whose commit (header, toasts) still waits for the reveal
    this.busy = false;
    root.classList.add('st-view');
    root.onclick = (e) => this.onClick(e);
    root.onchange = (e) => this.onChange(e);
    this.draw();
    this.tickId = setInterval(() => this.tick(), 20000);
  }

  $(sel) { return this.root.querySelector(sel); }
  sfx(name) { try { this.app.sfx(name); } catch (err) { /* ignore */ } }
  later(fn, ms) { this.timers.push(setTimeout(fn, ms)); }
  clearTimers() { for (const t of this.timers) clearTimeout(t); this.timers = []; }

  destroy() {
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

  tick() {
    const el = this.$('#st-left');
    if (!el) return;
    const sp = G.specialNow(this.app.save, this.app.now());
    const card = this.$('.st-sp');
    if (card && card.dataset.id !== sp.id) this.draw();   // the special changed while the screen was open
    else el.textContent = sp.left;
  }

  team() {
    const teams = G.entryTeams(this.app.save);
    const cur = teams.find((t) => t.at === this.at) || teams[0] || null;
    this.at = cur ? cur.at : null;
    return { teams, cur };
  }

  draw() {
    if (!this.res) {
      // a 승부차기 that waits comes first: its match is on screen again, straight at the shootout
      let pend = null;
      try { pend = G.pendingMatch(this.app.save); } catch (err) { console.error('[stadium] pendingMatch', err); }
      if (pend) { this.res = pend; this.revealed = true; }
    }
    if (this.res) return this.drawMatch();
    const app = this.app;
    const save = app.save;
    const info = G.leagueInfo(save);
    const { teams, cur } = this.team();
    const run = G.cupRun(save);
    const hasTeam = !!cur;
    const byId = app.db ? app.db.byId : null;
    const half = !!cur && !!cur.bestxi;
    const halfHint = half ? ' 베스트 XI로 나가면 상금과 트로피를 절반만 받아요.' : '';
    let body;
    if (this.tab === 'special') {
      body = `<div class="st-list st-list-sp">${specialHTML(G.specialNow(save, app.now()), hasTeam, half)}</div>`;
    } else if (this.tab === 'cup') {
      const cups = G.cupList(save, app.now(), half);
      body = `${run ? runHTML(run, byId) : ''}<div class="st-cups">${cups.map((c) => cupCardHTML(c, hasTeam, !!run, byId)).join('')}</div>
        <p class="st-hint">토너먼트는 코인 상금 대신 보상과 트로피를 줘요. 라운드를 이길 때마다 그 줄의 보상을 받고, 트로피가 그 수만큼 올라가요. 비기면 승부차기로 가요.${half ? ' 베스트 XI로 참가하면 보상 개수와 트로피가 절반이에요.' : ''}</p>`;
    } else {
      const list = G.stadiumList(save);
      body = `<div class="st-list">${list.map((s) => stadiumCardHTML(s, hasTeam, half)).join('')}</div>
        <p class="st-hint">이기면 상금 코인과 같은 수의 트로피를 받고, 비기면 입장료를 돌려받아요. 지면 입장료와 그만큼의 트로피를 잃어요. 드래프트 카드에 강화 별이 있으면 그 OVR로 뛰어요.${halfHint}</p>`;
    }
    const sp = G.specialNow(save, app.now());
    this.root.innerHTML = `<div class="wrap st">
      <header class="view-head"><button type="button" data-act="home" aria-label="로비로">${ic('back', 22)}</button><h1>경기장 리그</h1><span class="en" aria-hidden="true">LEAGUE</span></header>
      ${leagueHTML(info)}
      ${teamHTML(teams, this.at, run)}
      <div class="seg st-tabs" role="tablist" aria-label="경기 종류">${TABS.map((t) => `<button type="button" role="tab" id="st-tab-${t.id}" data-act="tab" data-tab="${t.id}" aria-selected="${t.id === this.tab}">${esc(t.name)}${t.id === 'special' ? `<small>${esc(sp.left)}</small>` : ''}${t.id === 'cup' && run ? '<small>진행 중</small>' : ''}</button>`).join('')}</div>
      <div class="st-body" role="tabpanel" aria-labelledby="st-tab-${this.tab}">${body}</div>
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
      case 'home': this.sfx('click'); this.app.go('lobby'); return;
      case 'tab': this.sfx('click'); this.tab = b.dataset.tab; this.draw(); return;
      case 'draft': case 'st-again': this.sfx('click'); this.goDraft(); return;
      case 'play': this.play(b.dataset.id); return;
      case 'cup': this.enterCup(b.dataset.id); return;
      case 'refresh': this.refresh(b.dataset.id); return;
      case 'round': this.round(); return;
      case 'pk': this.kick(Number(b.dataset.aim)); return;
      case 'st-skip': this.sfx('click'); this.finishReveal(); return;
      case 'st-copy': this.sfx('click'); this.app.copy(G.matchShareText(this.res)); return;
      case 'st-list': this.sfx('click'); this.flush(); this.res = null; this.draw(); this.root.scrollTop = 0; return;
      default: break;
    }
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
    const s = [...G.stadiumList(app.save), G.specialNow(app.save, app.now())].find((x) => x.id === id);
    if (!s || !cur) return;
    this.busy = true;
    try {
      this.sfx('click');
      const lose = s.free ? '져도 코인은 잃지 않아요' : `지면 입장료와 트로피 ${fmt(s.baseFee)}을 잃어요`;
      const half = !!cur.bestxi;
      const pc = half ? G.halfPrize(s.coins) : s.coins;
      const pt = half ? G.halfPrize(s.trophies) : s.trophies;
      const win = pc ? `이기면 코인 ${fmt(pc)}과 트로피 ${fmt(pt)}` : `이기면 트로피 ${fmt(pt)}`;
      const draw = s.twist === 'nodraw' ? '비기면 승부차기로 가요' : '비기면 입장료를 돌려받아요';
      const ok = await app.confirm({
        title: `${s.name}에 출전할까요?`,
        text: `입장료 ${s.free ? '무료' : `${fmt(s.fee)}코인`}. ${win}, ${draw}. ${lose}. ${half ? '베스트 XI라서 보상은 절반이에요.' : '이 팀의 출전은 한 번이에요.'}`,
        ok: '출전', cancel: '취소',
      });
      if (!ok || !this.root.isConnected) return;
      const res = G.playStadium(app.save, cur.at, id, Math.random, app.now());
      if (!res.ok) { this.sfx('error'); app.toast(res.reason, { kind: 'bad' }); this.draw(); return; }
      this.show(res);
    } finally {
      this.busy = false;
    }
  }

  async enterCup(id) {
    if (this.busy) return;
    const app = this.app;
    const { cur } = this.team();
    const c = G.cupList(app.save, app.now()).find((x) => x.id === id);
    if (!c || !cur) return;
    this.busy = true;
    try {
      this.sfx('click');
      const ok = await app.confirm({
        title: `${c.name}에 참가할까요?`,
        text: `입장료 ${fmt(c.fee)}코인. 같은 팀으로 8강, 4강, 결승을 치러요. 이길 때마다 보상과 트로피를 받고, 지면 거기서 끝나요. 입장료는 돌아오지 않아요.${cur.bestxi ? ' 베스트 XI라서 보상 개수와 트로피는 절반이에요.' : ''}`,
        ok: '참가', cancel: '취소',
      });
      if (!ok || !this.root.isConnected) return;
      const r = G.startCup(app.save, cur.at, id, Math.random, app.now());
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

  refresh(id) {
    const app = this.app;
    const r = G.refreshCup(app.save, id, app.now());
    if (!r.ok) { this.sfx('error'); app.toast(r.reason, { kind: 'bad' }); return; }
    this.sfx(r.cost ? 'buy' : 'reveal');
    app.commit();
    app.toast(r.cost ? `보상을 갱신했어요 · ${fmt(r.cost)}코인` : '보상을 갱신했어요 · 오늘의 무료 갱신', { kind: 'good', icon: 'reroll' });
    this.draw();
  }

  round() {
    if (this.busy) return;
    const app = this.app;
    const res = G.playCupRound(app.save, Math.random, app.now());
    if (!res.ok) { this.sfx('error'); app.toast(res.reason, { kind: 'bad' }); this.draw(); return; }
    this.show(res);
  }

  /* ----- the match ----- */

  /** A settled result: store it now, show it, commit (header, toasts) when the reveal ends. */
  show(res) {
    const app = this.app;
    try { app.store.save(app.save); } catch (err) { console.error('[stadium] store.save', err); }
    this.dirty = true;
    this.res = res;
    this.shown = 0;
    this.revealed = false;
    this.drawMatch();
    this.root.scrollTop = 0;
    const fast = !!app.reducedMotion || !!(app.save.settings && app.save.settings.fast);
    if (fast) { this.finishReveal(); return; }
    this.sfx('spin');
    const goals = res.match.scorers;
    goals.forEach((g, i) => this.later(() => this.addGoal(i), T.lead + i * T.goal));
    this.later(() => this.finishReveal(), T.lead + goals.length * T.goal + T.end);
  }

  isCup() { return typeof this.res.round === 'number'; }

  drawMatch() {
    const r = this.res;
    const cup = this.isCup();
    const where = cup ? `${r.def.name} · ${r.roundName}` : r.def.name;
    const twist = !cup && r.def.twistName ? `<span class="chip">${esc(r.def.twistName)}</span>` : '';
    this.root.innerHTML = `<div class="wrap st">
      <header class="view-head"><button type="button" data-act="home" aria-label="로비로">${ic('back', 22)}</button><h1>${cup ? '토너먼트' : r.kind === 'x' ? '스페셜 경기장' : '경기장 리그'}</h1><span class="en" aria-hidden="true">MATCH</span></header>
      <section class="st-match" aria-label="경기">
        <p class="st-m-where"><b>${esc(where)}</b>${twist}</p>
        <div class="st-score">
          ${sideHTML('is-me', dtEmblem(52), '드림팀', `경기력 <b class="num">${esc(r.team.power)}</b>`)}
          <div class="st-nums" id="st-nums" role="status" aria-live="polite"><b class="num" id="st-gf">0</b><i aria-hidden="true">:</i><b class="num" id="st-ga">0</b><small id="st-pk" hidden></small></div>
          ${sideHTML('is-opp', emblemSVG(r.opp.lab, { size: 52 }), r.opp.short, `${esc(r.opp.label)} · 전력 <b class="num">${esc(r.opp.power)}</b>`)}
        </div>
        <ol class="st-goals" id="st-goals" aria-label="득점"></ol>
        <button type="button" id="st-skip" class="btn btn-ghost btn-sm">결과 바로 보기</button>
        <div id="st-result" hidden></div>
        <details class="st-squads"><summary>두 팀 선수 보기</summary>
          <div class="st-squads-in"><div><p>드림팀 (${esc(FORMATIONS[r.team.formation] ? FORMATIONS[r.team.formation].name : '')})</p>${lineupHTML(r.team.players)}</div>
          <div><p>${esc(LAB[r.opp.lab] ? LAB[r.opp.lab].short : '')} ${esc(r.opp.label)}</p>${lineupHTML(r.opp.players)}</div></div>
        </details>
      </section>
    </div>`;
    if (this.revealed) this.finishReveal();
  }

  goalHTML(g) {
    const mine = g.team === 'DT';
    return `<li class="${mine ? 'is-me' : 'is-opp'}"><span class="st-g-min num">${esc(g.minute)}'</span><span class="st-g-nm">${esc(g.name)}</span><span class="st-g-ball" aria-hidden="true">${ic('ball', 16)}</span></li>`;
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
    this.revealed = true;
    const r = this.res;
    const m = r.match;
    const list = this.$('#st-goals');
    if (list) list.innerHTML = m.scorers.length ? m.scorers.map((g) => this.goalHTML(g)).join('') : '<li class="is-none">골 없이 끝났어요</li>';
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
    this.sfx(won ? (r.promoted || r.champion ? 'fanfare' : 'record') : (cup ? !r.won : r.result === 'L') ? 'miss' : 'stop');
    this.flush();
    const first = this.$('#st-result .btn');
    if (first) { try { first.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }

  /* ----- 승부차기 ----- */

  /** The shootout in the result box: the kicks so far, the goal, three aims. `say` = the line under the goal. */
  drawShootout(say) {
    const box = this.$('#st-result');
    const st = G.shootout(this.app.save);
    if (!box || !st) return;
    const r = this.res;
    const oppName = r && r.opp ? r.opp.short : '상대';
    const line = say || `${st.sudden ? '서든데스 · ' : ''}${st.no}번째 킥 · 찰 방향을 골라 주세요`;
    box.hidden = false;
    box.innerHTML = `<div class="st-pk" id="st-pk-box">
      <p class="st-pk-h">승부차기</p>
      <div class="st-pk-board" id="st-pk-board" role="img" aria-label="${esc(`승부차기 드림팀 ${st.score[0]}, ${oppName} ${st.score[1]}`)}">
        <div class="st-pk-row is-me"><b>드림팀</b><span class="st-pk-dots" id="st-pk-my">${pkDotsHTML(st.my)}</span><b class="num" id="st-pk-m">${esc(st.score[0])}</b></div>
        <div class="st-pk-row is-opp"><b>${esc(oppName)}</b><span class="st-pk-dots" id="st-pk-op">${pkDotsHTML(st.op)}</span><b class="num" id="st-pk-o">${esc(st.score[1])}</b></div>
      </div>
      <div class="st-pk-scene" id="st-pk-scene">${goalSceneSVG()}</div>
      <p class="st-pk-say" id="st-pk-say" role="status" aria-live="polite">${esc(line)}</p>
      <div class="st-pk-aim" role="group" aria-label="슛 방향">
        <button type="button" id="st-pk-0" class="btn btn-primary" data-act="pk" data-aim="0">${ic('chev-left', 18)}<span>왼쪽</span></button>
        <button type="button" id="st-pk-1" class="btn btn-primary" data-act="pk" data-aim="1"><span>가운데</span></button>
        <button type="button" id="st-pk-2" class="btn btn-primary" data-act="pk" data-aim="2"><span>오른쪽</span>${ic('chev-right', 18)}</button>
      </div>
      <p class="st-hint">차는 방향만 고르면 돼요. 상대 킥은 자동으로 진행돼요. 다섯 번씩 차고, 그래도 같으면 한 번씩 더 차요.</p>
    </div>`;
    prepGoalScene(box);
  }

  /** One pair of kicks: the player's (aim), then the opponent's; stored before anything moves. */
  async kick(aim) {
    if (this.busy) return;
    const app = this.app;
    const box = this.$('#st-pk-box');
    if (!box) return;
    this.busy = true;
    try {
      const out = G.shootoutKick(app.save, aim, Math.random, app.now());
      if (!out.ok) { this.sfx('error'); app.toast(out.reason, { kind: 'bad' }); this.res = null; this.draw(); return; }
      try { app.store.save(app.save); } catch (err) { console.error('[stadium] store.save', err); }
      this.dirty = true;
      const still = !!app.reducedMotion || !!(app.save.settings && app.save.settings.fast);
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
      animateShot(box, out, still);
      await wait(PK_T.shot);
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
        if (scene) { scene.innerHTML = goalSceneSVG(); prepGoalScene(scene); }
        say('상대가 차요');
        animateShot(box, out.opp, still);
        await wait(PK_T.shot);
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

  resultHTML() {
    const r = this.res;
    const cup = this.isCup();
    const m = r.match;
    const key = cup ? (r.won ? 'w' : 'l') : r.result.toLowerCase();
    const word = cup ? (r.champion ? '우승!' : r.won ? `${r.roundName} 승리` : `${r.roundName} 탈락`) : { W: '승리', D: '무승부', L: '패배' }[r.result];
    const rows = [];
    if (cup) {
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
      rows.push(`<li><span>트로피</span><b class="num">${esc(signed(r.trophies))}</b></li>`);
      if (r.half && r.won) rows.push('<li class="is-note"><span>베스트 XI로 참가해서 보상과 트로피가 절반이에요</span></li>');
    } else {
      rows.push(`<li><span>코인</span><b class="num ${r.coins > 0 ? 'is-up' : r.coins < 0 ? 'is-down' : ''}">${esc(signed(r.coins))}</b></li>`);
      rows.push(`<li><span>트로피</span><b class="num ${r.trophies > 0 ? 'is-up' : r.trophies < 0 ? 'is-down' : ''}">${esc(signed(r.trophies))}</b></li>`);
      if (r.result === 'D') rows.push('<li class="is-note"><span>입장료를 돌려받았어요</span></li>');
      if (r.half && r.result === 'W') rows.push('<li class="is-note"><span>베스트 XI로 출전해서 상금과 트로피를 절반만 받았어요</span></li>');
      if (r.pack && r.pack.got) rows.push(`<li><span>승리 팩</span><b>${esc(r.pack.name)} <small class="st-pack-wait">${esc(r.pack.wait)} 뒤에 열려요</small></b></li>`);
      else if (r.pack && r.pack.full) rows.push('<li class="is-note"><span>팩 보관함이 꽉 차서 승리 팩을 받지 못했어요. 로비에서 팩을 열어 칸을 비워 주세요</span></li>');
    }
    let lg = '';
    if (r.promoted) lg = `<p class="st-res-lg is-up">${leagueBadgeSVG(r.after.lv, { size: 40 })}<span><b>${esc(r.after.name)}</b>로 승격했어요! ${esc(PROMO_SHIELD)}경기 동안 강등되지 않아요.</span></p>`;
    else if (r.relegated) lg = `<p class="st-res-lg is-down">${leagueBadgeSVG(r.after.lv, { size: 40 })}<span><b>${esc(r.after.name)}</b>로 내려왔어요. 트로피 ${esc(fmt(LEAGUES[r.before.lv - 1].min))}을 모으면 다시 올라가요.</span></p>`;
    else if (r.shieldUsed) lg = `<p class="st-res-lg">승격 보호 덕분에 ${esc(r.after.name)}에 남았어요. 보호 ${esc(r.after.shield)}경기 남음.</p>`;
    const now = `<p class="st-res-now">${esc(r.after.name)} · ${ic('trophy', 16)}<b class="num">${esc(fmt(r.after.trophies))}</b>${r.after.next ? ` · ${esc(r.after.next.name)}까지 <b class="num">${esc(fmt(r.after.toNext))}</b>` : ''}</p>`;
    const mom = m.mom && m.mom.name ? `<p class="st-mom"><span class="mom-box">MOM</span><b>${esc(m.mom.name)}</b></p>` : '';
    const next = cup && !r.done
      ? `<button type="button" id="st-cup-next" class="btn btn-primary btn-lg" data-act="round">${ic('play', 20)}<span>${esc(CUP_ROUNDS[r.round])} 경기 시작</span></button>`
      : r.half ? '' : `<button type="button" id="st-again" class="btn btn-primary btn-lg">${ic('spin', 22)}<span>다시 드래프트</span></button>`;
    return `<div class="st-res is-${key}">
      <p class="st-res-word">${esc(word)}</p>
      ${mom}
      <ul class="st-res-rows">${rows.join('')}</ul>
      ${lg}${now}
      <div class="st-res-acts">
        ${next}
        <button type="button" id="st-copy" class="btn btn-ghost">${ic('copy', 20)}<span>결과 복사</span></button>
        <button type="button" id="st-list" class="btn ${!(cup && !r.done) && r.half ? 'btn-primary btn-lg' : 'btn-ghost'}">${ic('stadium', 20)}<span>경기장 목록</span></button>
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
  leave() {
    if (screen) { try { screen.destroy(); } catch (err) { console.error('[stadium] leave', err); } }
    screen = null;
  },
};
