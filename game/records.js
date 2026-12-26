// records.js - 기록실: the seasons, the league, the finished teams, the numbers and the playtest sheet (SPEC 3.14); 대회 현황.
// Was part of meta.js until 2026-12-23.

import { FORMATIONS, TIERS, LAB, TOURNAMENT, MATCHES, KNOCKOUT, SCORERS, standings } from './data.js';
import * as logic from './logic.js';
import * as art from './art.js';
import * as ui from './components.js';
import * as league from './league.js';
import { trophyText, trophyChange } from './league-data.js';
import { dayText } from './day-rules.js';
import { VISITS_MAX, daysInRow } from './profile.js';
import { safeStats, lineupHTML, entryState, bestHTML, bestXIHTML, bxBandClick, bestXISwap } from './bestxi.js';
import { esc, fmt, ico, pct, clamp, two, num, fmtAt, sfx, headHTML, secHead, mount, rerender, bind, emptyRecordsHTML, modals } from './meta.js';

/** The 레전드 시즌 that are over (league.seasonLog), newest first: "2027년 1월 골드 900,000"; '' before the first one. */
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

/** So many accounts a day are the goal of 2026-12-26: the row of days in a row counts them. */
const CAME_GOAL = 20;
/**
 * 하루에 온 계정: how many accounts came on each of the last days (profile.js visitDays). Asked for by a press only: it costs a read a day.
 * `r` = what visitDays answered, null before the first press, 'wait' meanwhile.
 */
export function cameHTML(r) {
  const btn = (label, off = false) => `<button type="button" class="btn btn-ghost btn-sm" data-act="came"${off ? ' disabled' : ''}>${label}</button>`;
  const head = '<h3 class="mt-came-h">하루에 온 계정</h3>';
  if (!r || r === 'wait') return `${head}${btn(r ? '세고 있어요' : '세어 보기', !!r)}`;
  if (!r.ok) return `${head}<p class="mt-came-say" role="status">${r.reason === 'none' ? '연결된 곳에서만 셀 수 있어요' : '지금은 셀 수 없어요'}</p>${btn('다시 세기')}`;
  return `${head}
    <dl class="mt-came-sum" role="status"><div><dt>${CAME_GOAL}명 이상 이어진 날</dt><dd><b>${daysInRow(r.days, CAME_GOAL)}</b>일</dd></div><div><dt>지금까지 연 계정</dt><dd><b>${fmt(num(r.all))}</b></dd></div></dl>
    <ol class="mt-came-days">${r.days.map((x, i) => `<li${x.n >= CAME_GOAL ? ' class="is-goal"' : ''}><span>${i ? esc(dayText(x.d)) : '오늘'}</span><b>${fmt(num(x.n))}</b></li>`).join('')}</ol>
    <p class="mt-play-note">계정 수예요. 기기를 바꾸면 둘로 세고, 옛 판을 켜 둔 사람은 빠져요. 지난 날도 조금 바뀔 수 있어요. 이 판이 나온 날부터예요.</p>`;
}
async function askCame(app, box) {
  if (!box || box.dataset.wait) return;
  box.dataset.wait = '1';
  box.innerHTML = cameHTML('wait');
  let r = { ok: false, reason: 'none' };
  try { if (app.profiles) r = await app.profiles.visitDays(VISITS_MAX); } catch { r = { ok: false, reason: 'error' }; }
  delete box.dataset.wait;
  if (box.isConnected) box.innerHTML = cameHTML(r);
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
      <div class="mt-came" id="mt-came">${cameHTML(null)}</div>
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
      if (act && act.dataset.act === 'came') {
        sfx(app, 'click');
        askCame(app, act.closest('#mt-came'));
        return;
      }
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

function signed(n) {
  const v = Number(n) || 0;
  return v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0';
}

/** 대회 현황: the real tournament's table, results, scorers and next matches. */
function statusHTML(app) {
  const T = TOURNAMENT || {};
  const labShort = (code) => LAB[code]?.short || code;
  const person = (pid) => app.db.personById?.[pid] || null;
  const table = standings();
  const matches = MATCHES;
  const played = matches.filter((m) => m.played && m.goals);
  const upcoming = matches.filter((m) => !m.played);

  const rows = table
    .map(
      (r) =>
        `<tr><td class="c-rk">${esc(r.rank)}</td>` +
        `<td class="c-team"><span class="lb-team"><span aria-hidden="true">${art.emblemSVG(r.code, { size: 34 })}</span><span>${esc(labShort(r.code))}</span></span></td>` +
        `<td class="c-n">${esc(r.played)}</td><td class="c-n lb-wide">${esc(r.w)}</td><td class="c-n lb-wide">${esc(r.d)}</td>` +
        `<td class="c-n lb-wide">${esc(r.l)}</td><td class="c-n">${esc(signed(r.gd))}</td><td class="c-pts">${esc(r.pts)}</td></tr>`,
    )
    .join('');

  const results = played
    .map((m) => {
      const [a, b] = m.teams;
      const mom = m.mom ? person(m.mom) : null;
      return (
        `<li class="lb-r"><span class="lb-r-no">${esc(m.no)}</span>` +
        `<span class="lb-r-t lb-r-a">${esc(labShort(a))}</span>` +
        `<span class="lb-r-sc">${esc(m.goals[a])}<i>:</i>${esc(m.goals[b])}</span>` +
        `<span class="lb-r-t lb-r-b">${esc(labShort(b))}</span>` +
        (mom ? `<span class="lb-r-mom"><span class="mom-box">MOM</span><b>${esc(mom.name)}</b></span>` : '') +
        '</li>'
      );
    })
    .join('');

  const groups = [];
  for (const s of SCORERS) {
    const g = groups.find((x) => x.goals === s.goals);
    if (g) g.people.push(s.person);
    else groups.push({ goals: s.goals, people: [s.person], rankText: s.rankText || '' });
  }
  groups.sort((x, y) => y.goals - x.goals);
  const scorers = groups
    .map(
      (g, i) =>
        `<li><span class="lb-s-rk">${esc(g.rankText || `${g.people.length > 1 ? '공동 ' : ''}${i + 1}위`)}</span>` +
        `<span class="lb-s-nm">${g.people.map((p) => `<span>${esc(person(p)?.name || p)}</span>`).join('')}</span>` +
        `<span class="lb-s-g"><b class="num">${esc(g.goals)}</b>골</span></li>`,
    )
    .join('');

  const next = upcoming
    .map((m) => {
      const [a, b] = m.teams;
      const when = [m.date || '미정', m.time || ''].filter(Boolean).join(' ');
      return (
        `<li><span class="lb-n-no">${esc(m.no)}</span><span class="lb-n-date">${esc(when)}</span>` +
        `<span class="lb-n-vs"><span>${esc(labShort(a))}</span><i>VS</i><span>${esc(labShort(b))}</span></span></li>`
      );
    })
    .join('');
  const ko = KNOCKOUT
    .map((k) => `<li${k.name === '결승전' ? ' class="is-final"' : ''}><span>${esc(k.name)}</span><span>${esc(k.date || '미정')}</span></li>`)
    .join('');

  return `<section class="lb-cup" aria-labelledby="lb-cup-h">
  <div class="lb-cup-top">
    <div class="sec-head"><h2 id="lb-cup-h">대회 현황</h2><span class="en" aria-hidden="true">TOURNAMENT</span></div>
    <p class="lb-meta"><span><b>${esc(T.name || '')}</b> · ${esc(T.teams)}개 팀 / ${esc(T.players)}명 / ${esc(T.matches)}경기</span><span>${esc(T.asOf || '')}</span></p>
  </div>
  <div class="lb-block">
    <div class="sec-head"><h3>리그 순위</h3><span class="en" aria-hidden="true">STANDINGS</span></div>
    <div class="table-wrap"><table class="table lb-table">
      <thead><tr><th scope="col">순위</th><th scope="col" class="c-team">팀</th><th scope="col">경기</th><th scope="col" class="lb-wide">승</th><th scope="col" class="lb-wide">무</th><th scope="col" class="lb-wide">패</th><th scope="col">득실</th><th scope="col">승점</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="lb-note">승 3점 · 무 1점 · 패 0점 · 동점 시 골득실 순</p>
  </div>
  <div class="lb-block lb-green on-green">
    <span class="lb-brush" aria-hidden="true">${art.brushSVG({ w: 520, h: 220, color: 'currentColor' })}</span>
    <div class="lb-res-grid">
      <div class="lb-res">
        <div class="sec-head"><h3>경기 결과</h3><span class="en" aria-hidden="true">RESULTS</span></div>
        <ol class="lb-results">${results}</ol>
      </div>
      <div class="lb-sc">
        <div class="sec-head"><h3>득점 순위</h3><span class="en" aria-hidden="true">TOP SCORERS</span></div>
        <ol class="lb-scorers">${scorers}</ol>
      </div>
    </div>
  </div>
  <div class="lb-block">
    <div class="sec-head"><h3>다음 경기</h3><span class="en" aria-hidden="true">NEXT MATCHES</span></div>
    <ul class="lb-next">${next}</ul>
    <div class="sec-head lb-ko-head"><h4>토너먼트</h4><span class="en" aria-hidden="true">KNOCKOUT</span></div>
    <ul class="lb-ko">${ko}</ul>
  </div>
</section>`;
}

export const recordsView = { id: 'records', render: recordsRender };

Object.assign(modals, {
  /** 대회 현황, from the lobby. */
  status(app) {
    return app.dialog({ title: '대회 현황', en: 'TOURNAMENT', body: `<div class="lb lob-status">${statusHTML(app)}</div>`, wide: true, actions: [{ label: '닫기', kind: 'primary', value: 'close' }] });
  },
});
