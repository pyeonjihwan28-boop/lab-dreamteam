// bestxi.js - 베스트 VII: the team of the strongest cards, its goals, its formation and who may stand where (SPEC 3.18).
// Was part of meta.js until 2026-12-23. records.js shows the same team and imports it from here, never the other way round.

import { POS_NAME, FORMATIONS, FORMATION_IDS, LAB } from './data.js';
import * as logic from './logic.js';
import * as ui from './components.js';
import { saveBestXIImage, warmDownloads } from './share-image.js';
import * as league from './league.js';
import { ALBUM_HOW, esc, fmt, ico, clamp, num, fmtAt, sfx, copiesOf, enhOf, totalCopies, isObj, rewardOf, rewardWords, rewardText, rewardSum, rewardHTML, titleOf, titleBadge, rewardToasts, headHTML, secHead, mount, rerender, bind, brush, emptyRecordsHTML, modals } from './meta.js';

export function safeStats(formation, ids) {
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

export function lineupHTML(app, formation, ids, withStars = false) {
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
export function entryState(app, team) {
  const at = num(team && team.at, NaN);
  let t = null;
  try { t = league.finishedTeams(app.save).find((x) => x.at === at) || null; } catch (err) { t = null; }
  return t ? (t.used ? 'used' : 'open') : '';
}

export function bestHTML(app, best) {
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
export function bestXIHTML(app, view, best) {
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
export function bxBandClick(app, e, redraw) {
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
export async function bestXISwap(app, slotIdx, redraw) {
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

export const bestxiView = { id: 'bestxi', render: bestxiRender };
