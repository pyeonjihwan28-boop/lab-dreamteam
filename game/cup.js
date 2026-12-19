// cup.js - the 9경기 시뮬레이션 view (SPEC 3.19, 4.10). Classes are prefixed cup-.
// Setup (mode, finished dream team, lab it replaces) -> run: the 9 matches revealed one by one in
// the poster's results style (score ticking up, a goal flash, the league table re-sorting), the
// knockout ladder, the simulation's top scorers and a champion banner. Reduced motion or
// "결과 바로 보기" shows everything at once. Every timer, animation and listener ends in leave().
// The official dream run is committed when its reveal ends (or on skip / leave / page hide) so the
// header coins and the achievement toast do not give the result away.
// The 베스트 XI (DEC-0009) is one of the teams to pick (sim.finishedTeams, at -1): it plays as
// "베스트 XI" with an "XI" badge, practice runs only. The champion banner has "결과 복사" (pillar P5),
// and every run started here is reported once to logic.noteCupRun (playtest data H7).
// 선수 강화 (2026-12-18): the 베스트 XI's setup pitch and its squad block show each player's stars; its
// numbers are the 베스트 XI's (logic.bestXIStats; the cup OVRs come from sim.cupPractice).

import { LAB, LABS, MATCHES, FORMATIONS } from './data.js';
import * as L from './logic.js';
import * as S from './sim.js';
import { esc, fmt, labChipHTML, pitchHTML, starsHTML } from './components.js';
import { emblemSVG, icon, brushSVG } from './art.js';

/* ---------- constants ---------- */

const N = 9;                                  // matches
const N_GROUP = 6;
const MODES = ['rest', 'all', 'dream'];
const MODE_NAME = Object.fromEntries(S.CUP_MODES.map((m) => [m.id, m.name]));
const MODE_DESC = {
  rest: '01–04경기는 실제 결과 그대로 두고, 남은 05·06경기와 토너먼트 3경기를 예측해요.',
  all: '4개 연구실이 조별예선 6경기와 토너먼트 3경기를 처음부터 새로 치러요.',
  dream: '내가 완성한 드림팀이나 베스트 XI가 한 연구실 자리에 들어가 9경기를 치러요.',
};
// Who plays as 'DT' on the screen being drawn: a drafted team (드림팀) or the 베스트 XI. One cup
// screen is alive at a time; it sets this before it draws (setDT) and resets it in leave().
const DT_DRAFT = { name: '드림팀', mark: '드림' };
const DT_BEST_XI = { name: '베스트 XI', mark: 'XI' };
let dt = DT_DRAFT;
function setDT(bestXI) { dt = bestXI ? DT_BEST_XI : DT_DRAFT; }
const PLACE = { 1: '우승', 2: '준우승', 3: '3위', 4: '4위' };
const KO_SEEDS = [['조 3위', '조 4위'], ['조 2위', '3·4위전 승자'], ['조 1위', '2·3위전 승자']];
const KO_WIN = ['2·3위전 진출', '결승 진출', '우승'];
const KO_OUT = ['최종 4위', '최종 3위', '준우승'];
const POS_ORDER = { FW: 0, MF: 1, DF: 2, GK: 3 };
// reveal timing (ms): ~0.7 s a match; goals tick inside it; a breath before the knockout and the final
const T = { step: 720, lead: 160, goalSpan: 420, goalMin: 70, goalMax: 150, settle: 150, gap: 170, koPause: 320, finalPause: 560, banner: 420 };
const EASE = 'cubic-bezier(.2, .8, .2, 1)';

/* ---------- small helpers ---------- */

function ic(name, size = 20) {
  try { return icon(name, { size }); } catch (err) { return ''; }
}
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
const nameOf = (code) => (code === 'DT' ? dt.name : LAB[code] ? LAB[code].short : String(code || ''));

/** Paper badge with a black ring and "드림" ("XI" for the 베스트 XI): the dream team has no lab emblem in art.js. */
function dtEmblem(size) {
  const mark = dt === DT_BEST_XI
    ? '<text x="20.2" y="26.7" text-anchor="middle" font-family="Barlow Condensed,Arial Narrow,system-ui,sans-serif"'
      + ' font-style="italic" font-weight="900" font-size="19.5" letter-spacing="-0.4" fill="#0e100f">XI</text>'
    : '<text x="22.6" y="25.6" text-anchor="middle" transform="skewX(-8)" font-family="Black Han Sans,Gothic A1,system-ui,sans-serif"'
      + ' font-size="15.5" fill="#0e100f" textLength="25" lengthAdjust="spacingAndGlyphs">드림</text>';
  return `<svg class="emblem cup-dt-em" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40" role="img" aria-label="${esc(dt.name)}">`
    + '<circle cx="20" cy="20" r="18.3" fill="#fbf8ee" stroke="#0e100f" stroke-width="3.4"/>'
    + '<circle cx="20" cy="20" r="14.3" fill="none" stroke="#0e100f" stroke-width="0.9" stroke-dasharray="1.6 1.4" opacity="0.45"/>'
    + `${mark}</svg>`;
}
function teamEm(code, size) {
  if (code === 'DT') return dtEmblem(size);
  try { return emblemSVG(code, { size }); } catch (err) { return ''; }
}
/** Emblem + short name (the emblem is decorative next to the name). */
function teamHTML(code, size = 22, cls = '') {
  return `<span class="cup-tm${code === 'DT' ? ' is-dt' : ''}${cls ? ` ${cls}` : ''}"><span class="cup-em" aria-hidden="true">${teamEm(code, size)}</span>`
    + `<span class="cup-tm-n">${esc(nameOf(code))}</span></span>`;
}
const placeholderHTML = (text) => `<span class="cup-tm is-tbd"><span class="cup-tm-n">${esc(text)}</span></span>`;
function head(tag, ko, en, id = '') {
  return `<div class="sec-head"><${tag}${id ? ` id="${id}"` : ''}>${esc(ko)}</${tag}><span class="en" aria-hidden="true">${esc(en)}</span></div>`;
}
function whenOf(at) {
  const d = new Date(Number(at));
  if (!(Number(at) > 0) || !Number.isFinite(d.getTime())) return '';   // 0: unknown, -1: the 베스트 XI
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/* ---------- derived cup state after k finished matches ---------- */

function tableAfter(cup, k) {
  if (k >= N_GROUP) return cup.table;
  const codes = Object.keys(cup.teams);
  const rows = codes.map((code, order) => ({ code, order, rank: 0, played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0 }));
  const by = Object.fromEntries(rows.map((r) => [r.code, r]));
  for (const m of cup.matches.slice(0, k)) {
    const [a, b] = m.teams;
    const ga = m.goals[a], gb = m.goals[b];
    by[a].played += 1; by[b].played += 1;
    by[a].gf += ga; by[a].ga += gb; by[b].gf += gb; by[b].ga += ga;
    if (ga > gb) { by[a].w += 1; by[b].l += 1; } else if (gb > ga) { by[b].w += 1; by[a].l += 1; } else { by[a].d += 1; by[b].d += 1; }
  }
  for (const r of rows) { r.gd = r.gf - r.ga; r.pts = 3 * r.w + r.d; }
  rows.sort((x, y) => (y.pts - x.pts) || (y.gd - x.gd) || (y.gf - x.gf) || (x.order - y.order));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

function scorersAfter(cup, k) {
  if (k >= N) return cup.scorers;
  const codes = Object.keys(cup.teams);
  const tally = new Map();
  for (const m of cup.matches.slice(0, k)) {
    for (const g of m.scorers) {
      const key = `${g.team}|${g.id}`;
      const row = tally.get(key) || { id: g.id, name: g.name, team: g.team, goals: 0 };
      row.goals += 1;
      tally.set(key, row);
    }
  }
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
  return [...tally.values()].sort((x, y) => (y.goals - x.goals) || cmp(x.name, y.name)
    || (codes.indexOf(x.team) - codes.indexOf(y.team)) || cmp(x.id, y.id));
}

/* ---------- markup: results rows ---------- */

/** Scorers of one side of a match ("천서준 3′ 18′"), from the first `n` goals in minute order. */
function sideHTML(m, code, n = Infinity) {
  const by = new Map();
  m.scorers.slice(0, n).forEach((g) => {
    if (g.team !== code) return;
    const e = by.get(g.id) || { name: g.name, mins: [] };
    e.mins.push(g.minute);
    by.set(g.id, e);
  });
  return [...by.values()].map((e) => `<span class="cup-g">${esc(e.name)} ${e.mins.map((x) => `<i>${x}′</i>`).join(' ')}</span>`).join('');
}

/** "PK 4:3" in the row's team order; level numbers mean the coin flip after sudden death decided it. */
function pkText(m) {
  const [a, b] = m.teams;
  return `PK ${m.pk[a]}:${m.pk[b]}${m.pk[a] === m.pk[b] ? ' · 동전 던지기' : ''}`;
}

/** One match row. mode 'wait' (schedule, VS), 'live' (score 0:0, goals tick in), 'done'. */
function rowHTML(cup, i, mode, k) {
  const m = cup.matches[i];
  const ko = m.stage === 'ko';
  const j = i - N_GROUP;
  const known = !ko || k >= i;
  const [a, b] = m.teams;
  const done = mode === 'done';
  const live = mode === 'live';
  const cls = ['cup-r', ko ? 'cup-r--ko' : 'cup-r--group', `is-${mode}`];
  if (known && (a === 'DT' || b === 'DT')) cls.push('has-dt');
  if (m.real) cls.push('is-real');
  if (ko && j === 2) cls.push('is-final');
  const win = (code) => (done && m.winner === code ? ' is-win' : done && m.winner && m.winner !== code ? ' is-lose' : '');

  const no = ko ? `<span class="cup-r-no cup-r-tag">${esc(m.label)}</span>` : `<span class="cup-r-no">${esc(m.no)}</span>`;
  const ta = known ? teamHTML(a, 22) : placeholderHTML(KO_SEEDS[j][0]);
  const tb = known ? teamHTML(b, 22) : placeholderHTML(KO_SEEDS[j][1]);
  let sc;
  if (done || live) {
    const ga = live ? 0 : m.goals[a], gb = live ? 0 : m.goals[b];
    sc = `<span class="cup-r-sc"><b class="cup-r-ga">${ga}</b><i>:</i><b class="cup-r-gb">${gb}</b></span>`;
  } else {
    sc = '<span class="cup-r-sc is-vs"><i>VS</i></span>';
  }
  let note = '';
  if (m.real && done) note = '<span class="cup-r-pk cup-r-real">실제 결과</span>';
  else if ((done || live) && m.pk) note = `<span class="cup-r-pk">${esc(pkText(m))}</span>`;
  const mom = (done || live) && m.mom
    ? `<span class="cup-r-mom"><span class="mom-box">MOM</span><b>${esc(m.mom.name)}</b></span>` : '';
  const sides = (done || live) && !m.real
    ? `<span class="cup-r-sa">${done ? sideHTML(m, a) : ''}</span><span class="cup-r-sb">${done ? sideHTML(m, b) : ''}</span>` : '';
  return `<li class="${cls.join(' ')}" data-i="${i}">${no}`
    + `<span class="cup-r-t cup-r-a${win(a)}">${ta}</span>${sc}<span class="cup-r-t cup-r-b${win(b)}">${tb}</span>`
    + `${note}${sides}${mom}</li>`;
}

/* ---------- markup: table, ladder, scorers, squad ---------- */

function tableHTML(cup, k) {
  const rows = tableAfter(cup, k);
  const body = rows.map((r) => `<tr data-code="${esc(r.code)}"${r.code === 'DT' ? ' class="is-dt"' : ''}>`
    + `<td class="c-rk">${r.rank}</td><td class="c-team">${teamHTML(r.code, 28)}</td>`
    + `<td class="c-n">${r.played}</td><td class="c-n cup-wide">${r.w}</td><td class="c-n cup-wide">${r.d}</td><td class="c-n cup-wide">${r.l}</td>`
    + `<td class="c-n cup-wide2">${r.gf}</td><td class="c-n cup-wide2">${r.ga}</td>`
    + `<td class="c-n">${esc(signed(r.gd))}</td><td class="c-pts"><b>${r.pts}</b></td></tr>`).join('');
  return '<table class="table cup-table"><thead><tr><th scope="col">순위</th><th scope="col" class="c-team">팀</th><th scope="col">경기</th>'
    + '<th scope="col" class="cup-wide">승</th><th scope="col" class="cup-wide">무</th><th scope="col" class="cup-wide">패</th>'
    + '<th scope="col" class="cup-wide2">득점</th><th scope="col" class="cup-wide2">실점</th><th scope="col">득실</th><th scope="col">승점</th></tr></thead>'
    + `<tbody>${body}</tbody></table>`;
}

function ladderHTML(cup, k) {
  const steps = [2, 1, 0].map((j) => {
    const i = N_GROUP + j;
    const m = cup.matches[i];
    const known = k >= i;
    const done = k > i;
    const line = (code, seed) => {
      if (!known) return `<div class="cup-st-row is-tbd"><span class="cup-st-seed">${esc(seed)}</span>${placeholderHTML('미정')}</div>`;
      const won = done && m.winner === code;
      const out = done && !won;
      const g = done ? `<b class="cup-st-g">${m.goals[code]}${m.pk ? `<small>(${m.pk[code]})</small>` : ''}</b>` : '';
      const res = done ? `<span class="cup-st-res">${esc(won ? KO_WIN[j] : KO_OUT[j])}</span>` : '';
      return `<div class="cup-st-row${won ? ' is-win' : ''}${out ? ' is-out' : ''}"><span class="cup-st-seed">${esc(seed)}</span>${teamHTML(code, 24)}${g}${res}</div>`;
    };
    const state = done ? ' is-done' : known ? ' is-next' : '';
    return `<li class="cup-st cup-st--${j}${state}"><span class="cup-st-tag">${esc(S.CUP_KO[j])}</span>`
      + `${line(m.teams[0], KO_SEEDS[j][0])}${line(m.teams[1], KO_SEEDS[j][1])}</li>`;
  });
  return `<ol class="cup-ladder" aria-label="토너먼트 대진 (결승전이 맨 위)">${steps.join('')}</ol>`;
}

function scorersHTML(cup, k) {
  const list = scorersAfter(cup, k);
  if (!list.length) return `<p class="cup-none">${k === 0 || (cup.mode === 'rest' && k <= 4) ? '경기가 시작되면 골이 집계돼요.' : '아직 골이 없어요.'}</p>`;
  const top = list.filter((s, idx) => idx < 6 || s.goals === list[5].goals).slice(0, 8);
  return `<ol class="cup-scorers">${top.map((s) => {
    const rank = 1 + list.filter((x) => x.goals > s.goals).length;
    const tie = list.filter((x) => x.goals === s.goals).length > 1;
    return `<li><span class="cup-sc-rk">${tie ? '공동 ' : ''}${rank}위</span>`
      + `<span class="cup-sc-nm"><span class="cup-em" aria-hidden="true">${teamEm(s.team, 20)}</span><b>${esc(s.name)}</b><small>${esc(nameOf(s.team))}</small></span>`
      + `<span class="cup-sc-g"><b class="num">${s.goals}</b>골</span></li>`;
  }).join('')}</ol>`;
}

/**
 * The poster's 팀 명단 SQUADS block for one team (players sorted FW, MF, DF, GK). levelOf(cardId): the
 * 베스트 XI's 강화 stars (선수 강화), shown under the name of a player who has some; the OVR is the cup's.
 */
function squadHTML(team, note, name = team.short, levelOf = null) {
  const ps = team.players.slice().sort((x, y) => (POS_ORDER[x.pos] - POS_ORDER[y.pos]) || (y.ovr - x.ovr));
  const row = (p) => {
    let lv = 0;
    try { lv = levelOf ? Math.max(0, Math.floor(Number(levelOf(p.id)) || 0)) : 0; } catch (err) { lv = 0; }
    const who = lv
      ? `<span class="cup-sq-nm"><b>${esc(p.name)}</b>${starsHTML(lv, { cls: 'cup-sq-st' })}</span>`
      : `<b>${esc(p.name)}</b>`;
    return `<li><span class="cup-pos">${esc(p.pos)}</span>${who}<span class="num">${p.ovr}</span></li>`;
  };
  return `<div class="cup-squad"><p class="cup-squad-h"><span aria-hidden="true">${ic('shirt', 20)}</span><b>${esc(name)}</b>${note ? `<small>${esc(note)}</small>` : ''}</p>`
    + `<ul class="cup-squad-list">${ps.map(row).join('')}</ul></div>`;
}

/** The 베스트 XI's 강화 per slot for pitchHTML (o.enh): { level, ovr, base } | null; never throws. */
function bxEnh(save, ids, db) {
  return ids.map((id) => {
    try {
      const level = L.enhLevel(save, id);
      const c = db.byId[id];
      return level && c ? { level, ovr: L.enhancedOvr(save, id), base: c.ovr } : null;
    } catch (err) {
      return null;
    }
  });
}

/* ---------- markup: banner ---------- */

/** Inside of the LIVE scoreboard: match i with its score so far (null = not kicked off), k matches finished. */
function liveInnerHTML(cup, i, k, score = null) {
  const m = cup.matches[Math.min(i, N - 1)];
  const [a, b] = m.teams;
  const label = m.stage === 'group' ? `${m.no}경기` : m.label;
  const sc = score
    ? `<span class="cup-live-sc"><b data-side="a">${score[0]}</b><i>:</i><b data-side="b">${score[1]}</b></span>`
    : '<span class="cup-live-sc is-vs"><i>VS</i></span>';
  return `<span class="cup-live-lb">${esc(label)}</span>`
    + `<span class="cup-live-m"><span class="cup-live-t cup-live-a">${teamHTML(a, 22)}</span>${sc}<span class="cup-live-t cup-live-b">${teamHTML(b, 22)}</span></span>`
    + `<span class="cup-live-n"><b class="num">${Math.min(k, N)}</b><i>/</i>${N}</span>`;
}

/** The sticky LIVE scoreboard with the skip button (only #cup-live-c and the bar change while it plays). */
function liveHTML(cup, i, k, score = null) {
  return '<div class="cup-live"><div class="wrap cup-live-in">'
    + '<span class="cup-live-tag" aria-hidden="true"><i></i>LIVE</span>'
    + `<div class="cup-live-c" id="cup-live-c" aria-hidden="true">${liveInnerHTML(cup, i, k, score)}</div>`
    + `<button type="button" id="cup-skip" class="btn btn-sm cup-live-skip">${ic('flash', 18)}<span>결과 바로 보기</span></button></div>`
    + `<span class="cup-live-bar" aria-hidden="true"><i id="cup-live-bar" style="transform:scaleX(${(Math.min(k, N) / N).toFixed(3)})"></i></span></div>`;
}

function prizeHTML(run) {
  const cup = run.cup;
  if (cup.mode !== 'dream') return '';
  const place = cup.dreamPlace;
  const word = `${nameOf('DT')} ${PLACE[place]}`;
  let sub;
  const rec = run.record;
  if (run.bestXI) sub = '<span>연습 경기 · 코인 없음</span>';
  else if (run.kind === 'official') sub = `<span class="cup-prize-c">${ic('coin', 20)}<b class="num">+${fmt(run.coins)}</b></span><span>공식 기록 보상</span>`;
  else if (run.kind === 'replay' && rec && rec.place !== place) {
    // The stored cup is { seed, replaced, place }: a replay recomputes it with today's ratings.
    sub = `<span>공식 기록은 ${esc(PLACE[rec.place] || '')} · 그 뒤 능력치가 바뀌어 다시 보기 결과가 달라졌어요</span>`;
  } else if (run.kind === 'replay') sub = '<span>공식 기록 다시 보기 · 코인은 처음 한 번만</span>';
  else sub = '<span>연습 경기 · 코인 없음</span>';
  return `<p class="cup-prize${place === 1 ? ' is-win' : ''}"><b>${esc(word)}</b>${sub}</p>`;
}

function bannerHTML(run) {
  const cup = run.cup;
  const champ = cup.champion;
  const F = cup.matches[N - 1];
  const opp = F.teams[0] === champ ? F.teams[1] : F.teams[0];
  const score = `결승 ${F.goals[champ]}:${F.goals[opp]}${F.pk ? ` (PK ${F.pk[champ]}:${F.pk[opp]})` : ''}`;
  // "드림팀 우승!" / "베스트 XI 우승!": two unbreakable pieces, so a narrow banner wraps between them
  const title = champ === 'DT'
    ? `<span class="cup-ban-nm">${esc(nameOf('DT'))}</span> <span class="cup-ban-nm">우승!</span>`
    : `<span class="cup-ban-k">우승</span> <span class="cup-ban-nm">${esc(nameOf(champ))}</span>`;
  const band = [score, `vs ${nameOf(opp)}`];
  if (F.mom) band.push(`결승 MOM ${F.mom.name}`);
  const places = cup.places.map((code, i) => `<li class="cup-pl cup-pl--${i + 1}${code === 'DT' ? ' is-dt' : ''}">`
    + `<span class="cup-pl-n">${i + 1}</span>${teamHTML(code, 22)}<span class="cup-pl-w">${esc(PLACE[i + 1])}</span></li>`).join('');
  return `<section class="cup-ban on-green" aria-labelledby="cup-ban-t">`
    + `<span class="cup-ban-bg" aria-hidden="true">${brushSVG({ w: 900, h: 260, color: '#0e100f' })}</span>`
    + `<div class="wrap cup-ban-in"><div class="cup-ban-l">`
    + `<p class="cup-kicker" aria-hidden="true">/// CHAMPION</p>`
    + `<h2 class="cup-ban-t" id="cup-ban-t">${title}</h2>`
    + `<p class="cup-band">${band.map((x) => `<span>${esc(x)}</span>`).join('<i aria-hidden="true">/</i>')}</p>`
    + `${prizeHTML(run)}`
    + `<p class="cup-ban-acts"><button type="button" id="cup-copy" class="btn btn-dark btn-sm cup-copy">${ic('copy', 18)}<span>결과 복사</span></button></p></div>`
    + `<span class="cup-ban-em" aria-hidden="true">${teamEm(champ, 120)}</span>`
    + `<ol class="cup-places" aria-label="최종 순위">${places}</ol></div></section>`;
}

/* ---------- markup: setup ---------- */

function scheduleHTML(mode, replaced) {
  const code = (lab) => (mode === 'dream' && lab === replaced ? 'DT' : lab);
  const rows = S.CUP_GROUP.map((g) => {
    const real = mode === 'rest' ? MATCHES.find((m) => m.no === g.no && m.played && m.goals) : null;
    const info = MATCHES.find((m) => m.no === g.no);
    const [a, b] = g.teams;
    const mid = real
      ? `<span class="cup-sd-sc">${real.goals[a]}<i>:</i>${real.goals[b]}</span>`
      : '<span class="cup-sd-vs">VS</span>';
    return `<li class="${real ? 'is-real' : ''}"><span class="cup-sd-no">${esc(g.no)}</span>`
      + `<span class="cup-sd-when">${esc(info ? [info.date, info.time].filter(Boolean).join(' ') : '미정')}</span>`
      + `<span class="cup-sd-a">${teamHTML(code(a), 20)}</span>${mid}<span class="cup-sd-b">${teamHTML(code(b), 20)}</span>`
      + `${real ? '<span class="cup-sd-tag">실제</span>' : ''}</li>`;
  }).join('');
  const ko = S.CUP_KO.map((name, j) => `<li${j === 2 ? ' class="is-final"' : ''}><span>${esc(name)}</span>`
    + `<span class="cup-sd-ko">${esc(KO_SEEDS[j][0])} <i>VS</i> ${esc(KO_SEEDS[j][1])}</span></li>`).join('');
  return `<section class="cup-sched" aria-labelledby="cup-sched-h">${head('h2', '조별예선 일정', 'GROUP STAGE', 'cup-sched-h')}`
    + `<ol class="cup-sd">${rows}</ol>`
    + `<div class="cup-sched-ko">${head('h3', '토너먼트 일정', 'KNOCKOUT')}<ol class="cup-sd-k">${ko}</ol></div>`
    + '<p class="cup-note">승 3 · 무 1 · 패 0, 동점이면 골득실 · 다득점 · 승자승 순. 토너먼트 무승부는 승부차기로 가려요.</p></section>';
}

/* ---------- the screen ---------- */

class CupScreen {
  constructor(root, app, params) {
    this.root = root;
    this.app = app;
    this.params = params && typeof params === 'object' ? params : {};
    this.alive = true;
    this.state = 'setup';           // 'setup' | 'run'
    this.sel = { mode: 'rest', at: null, replaced: null };
    this.run = null;                // { cup, kind: 'official'|'replay'|'practice', coins, mode, at, replaced, record, bestXI }
    this.k = 0;                     // finished matches shown
    this.revealing = false;
    this.userScrolled = false;      // the player scrolled during the reveal: stop following
    this.pending = false;           // official run not committed yet
    this.announce = false;          // official run not toasted yet
    this.timers = new Set();
    this.anims = new Set();
    this.onClick = this.onClick.bind(this);
    this.onChange = this.onChange.bind(this);
    this.onHide = this.onHide.bind(this);
  }

  $(sel) { return this.root.querySelector(sel); }

  mount() {
    this.root.classList.add('cup-view');
    this.root.onclick = this.onClick;
    this.root.onchange = this.onChange;
    // the player scrolling themselves stops the reveal from following the live row
    const mine = () => { this.userScrolled = true; };
    this.root.onwheel = mine;
    this.root.ontouchstart = mine;
    this.root.onkeydown = (e) => { if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(e.key)) mine(); };
    window.addEventListener('pagehide', this.onHide);
    document.addEventListener('visibilitychange', this.onHide);
    const p = this.params;
    const teams = this.teams();
    if (p.mode === 'rest' || p.mode === 'all') {
      this.sel.mode = p.mode;
      this.pickTeam(null, null);
      this.start();
      return;
    }
    if (p.mode === 'dream') {
      this.sel.mode = 'dream';
      this.pickTeam(p.at, p.replaced);     // at -1: the 베스트 XI
    } else {
      this.sel.mode = teams.length ? 'dream' : 'rest';
      this.pickTeam(null, null);           // no team given: the latest drafted team
    }
    this.renderSetup();
  }

  leave() {
    this.alive = false;
    this.stopAll();
    setDT(false);
    window.removeEventListener('pagehide', this.onHide);
    document.removeEventListener('visibilitychange', this.onHide);
    this.flush();
    this.root.onclick = null;
    this.root.onchange = null;
    this.root.onwheel = null;
    this.root.ontouchstart = null;
    this.root.onkeydown = null;
  }

  /* ----- timers / animations ----- */

  later(fn, ms) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      if (this.alive) fn();
    }, ms);
    this.timers.add(id);
  }

  anim(el, frames, opts) {
    if (!el || typeof el.animate !== 'function' || this.app.reducedMotion) return;
    try {
      const a = el.animate(frames, opts);
      this.anims.add(a);
      a.onfinish = () => this.anims.delete(a);
      a.oncancel = () => this.anims.delete(a);
    } catch (err) { /* ignore */ }
  }

  stopAll() {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    for (const a of this.anims) { try { a.cancel(); } catch (err) { /* ignore */ } }
    this.anims.clear();
    this.revealing = false;
  }

  /** Commit an official run that has not been committed yet. */
  flush() {
    if (!this.pending) return;
    this.pending = false;
    try { this.app.commit(); } catch (err) { console.error('[cup] commit', err); }
  }

  /** Persist a pending official run when the page goes away (the reveal may still be running). */
  onHide(e) {
    if ((e && e.type === 'pagehide') || document.visibilityState === 'hidden') this.flush();
  }

  sfx(name) {
    try { this.app.sfx(name); } catch (err) { /* ignore */ }
  }

  /* ----- selection ----- */

  teams() {
    try { return S.finishedTeams(this.app.save); } catch (err) { console.error('[cup] finishedTeams', err); return []; }
  }

  team() {
    return this.teams().find((t) => t.at === this.sel.at) || null;
  }

  /**
   * Select a finished team (by at; -1 = the 베스트 XI) and the lab it replaces (given, its stored
   * official lab, or the default). No or an unknown `at` -> the latest drafted team (largest at: the
   * pending result, else the newest draft on record), so its official run stays the default; the
   * 베스트 XI only when it is the only team.
   */
  pickTeam(at, replaced) {
    const teams = this.teams();
    const want = at === null || at === undefined || at === '' ? NaN : Number(at);
    let latest = null;
    for (const x of teams) if (!x.bestXI && (!latest || x.at > latest.at)) latest = x;
    const t = teams.find((x) => x.at === want) || latest || teams[0] || null;
    this.sel.at = t ? t.at : null;
    if (!t) { this.sel.replaced = null; return; }
    if (typeof replaced === 'string' && LAB[replaced]) this.sel.replaced = replaced;
    else if (t.cup) this.sel.replaced = t.cup.replaced;
    else this.sel.replaced = S.defaultReplaced(t.ids, this.app.db);
  }

  /** 'official' (first dream run of a team in the history), 'replay' (its stored cup) or 'practice' (the 베스트 XI always). */
  kindFor(t, replaced) {
    if (!t || !t.inHistory || t.bestXI) return 'practice';
    if (!t.cup) return 'official';
    return t.cup.replaced === replaced ? 'replay' : 'practice';
  }

  /** Playtest data (H7): one count per simulation started here; logic.js never lets it break the game. */
  noteRun(official) {
    try {
      if (typeof L.noteCupRun === 'function') L.noteCupRun(this.app.save, official === true);
    } catch (err) { /* ignore */ }
  }

  /* ----- setup ----- */

  renderSetup() {
    this.stopAll();
    this.state = 'setup';
    const focusId = document.activeElement && this.root.contains(document.activeElement) ? document.activeElement.id : '';
    const { mode } = this.sel;
    const teams = this.teams();
    const t = this.team();
    const replaced = mode === 'dream' && t ? this.sel.replaced : null;
    setDT(mode === 'dream' && !!t && !!t.bestXI);

    const seg = MODES.map((id) => `<label><input type="radio" name="cup-mode" id="cup-mode-${id}" value="${id}"${mode === id ? ' checked' : ''}>`
      + `<span>${esc(MODE_NAME[id])}</span></label>`).join('');

    let body = '';
    let startLabel = '시뮬레이션 시작';
    let canStart = true;
    if (mode === 'dream' && !t) {
      canStart = false;
      body = `<div class="cup-empty"><span class="cup-empty-ic" aria-hidden="true">${ic('trophy', 34)}</span>`
        + '<h3>아직 완성한 드림팀이 없어요</h3>'
        + '<p>드래프트로 7명을 모두 뽑아 팀을 완성하면, 그 팀으로 9경기에 나갈 수 있어요.</p>'
        + `<button type="button" class="btn btn-primary" data-act="draft">${ic('play', 18)}<span>드림팀 드래프트</span></button></div>`;
    } else if (mode === 'dream') {
      // the 베스트 XI plays with its 강화 stars (enhanced OVRs, its rating with no 99 cap); drafted teams
      // with their own cards as drafted
      let ts = L.teamStats(t.formation, t.ids);
      let enh = null;
      if (t.bestXI) {
        try { ts = L.bestXIStats(this.app.save, t.formation, t.ids); } catch (err) { console.error('[cup] bestXIStats', err); }
        enh = bxEnh(this.app.save, t.ids, this.app.db);
      }
      const starred = enh ? enh.filter(Boolean).length : 0;
      const f = FORMATIONS[t.formation] || FORMATIONS['321'];
      const kind = this.kindFor(t, replaced);
      if (t.bestXI) startLabel = '베스트 XI로 연습 시작';
      else if (kind === 'official') startLabel = '공식 시뮬레이션 시작';
      else if (kind === 'replay') startLabel = '공식 기록 다시 보기';
      else startLabel = '연습 시뮬레이션 시작';
      const opts = teams.map((x) => `<option value="${esc(x.key)}"${x.key === t.key ? ' selected' : ''}>${esc(x.label)}${x.cup ? ` · 공식 ${PLACE[x.cup.place]}` : ''}</option>`).join('');
      const count = Object.fromEntries(LABS.map((l) => [l.code, 0]));
      for (const id of t.ids) { const c = this.app.db.byId[id]; if (c) count[c.lab] += 1; }
      const def = S.defaultReplaced(t.ids, this.app.db);
      const reps = LABS.map((l) => `<label class="cup-rep${replaced === l.code ? ' is-on' : ''}">`
        + `<input type="radio" name="cup-rep" id="cup-rep-${l.code}" value="${l.code}"${replaced === l.code ? ' checked' : ''}>`
        + `${labChipHTML(l.code)}<span class="cup-rep-n">${esc(nameOf('DT'))}에 ${count[l.code]}명${l.code === def ? ' · 추천' : ''}</span></label>`).join('');
      let status;
      if (t.bestXI) {
        status = '<p class="cup-status is-bestxi"><b>베스트 XI 출전</b><span>도감 카드로 바꾼 선수 그대로 나가요. 연습 경기라 코인은 없어요.</span></p>';
      } else if (kind === 'official') {
        status = '<p class="cup-status is-official"><b>공식 기록</b><span>이 팀의 첫 시뮬레이션은 공식 기록으로 남고, 드림팀 순위에 따라 코인을 받아요.</span>'
          + `<span class="cup-prizes">${[1, 2, 3, 4].map((p) => `<span>${PLACE[p]} <b>${fmt(S.CUP_PRIZES[p])}</b></span>`).join('')}</span></p>`;
      } else if (kind === 'replay') {
        status = `<p class="cup-status is-replay"><b>공식 기록 ${esc(PLACE[t.cup.place])}</b><span>${esc(nameOf(t.cup.replaced))} 자리로 치른 공식 기록이 있어요. 시작하면 같은 경기를 다시 봐요 (코인 없음).</span></p>`;
      } else if (t.cup && t.inHistory) {
        status = `<p class="cup-status"><b>연습 경기</b><span>공식 기록(${esc(PLACE[t.cup.place])})은 ${esc(nameOf(t.cup.replaced))} 자리로 남아 있어요. 다른 연구실을 고르면 연습 경기라 코인은 없어요.</span></p>`;
      } else {
        status = '<p class="cup-status"><b>연습 경기</b><span>기록실의 최근 드래프트 목록에 없는 팀이라 코인 없이 연습 경기로 치러요.</span></p>';
      }
      const when = whenOf(t.at);
      body = `<div class="cup-field">${head('h2', '출전 팀', 'DREAM TEAM')}`
        + `<label class="cup-lbl" for="cup-team">완성한 드림팀</label><div class="cup-select"><select id="cup-team">${opts}</select><span aria-hidden="true">${ic('chev-right', 18)}</span></div>`
        + `<div class="cup-team"><div class="cup-team-pitch">${pitchHTML(t.formation, t.ids, { db: this.app.db, links: ts.links, compact: true, enh })}</div>`
        + '<div class="cup-team-info">'
        + `<p class="cup-team-r"><b class="num">${esc(t.rating)}</b><span>${t.bestXI ? '베스트 XI 평점' : '팀 평점'}</span></p>`
        + `<p class="cup-band cup-band--sm"><span>${esc(f.name)}</span><i aria-hidden="true">/</i><span>평균 ${esc(Math.round(ts.avg))}</span><i aria-hidden="true">/</i><span>케미 ${ts.chem} (+${ts.chemBonus})</span></p>`
        + `<p class="cup-note">${ts.chemBonus
          ? `케미 보너스 +${ts.chemBonus}: 시뮬레이션에서 ${esc(nameOf('DT'))} 선수 모두의 OVR이 ${ts.chemBonus}씩 올라가요.`
          : '케미 보너스는 없어요. 같은 연구실·스쿼드끼리 이어 두면 시뮬레이션 OVR이 올라가요.'}${when ? ` · ${esc(when)} 완성` : ''}</p>`
        + (starred ? `<p class="cup-note cup-note--enh"><span class="cup-note-ic" aria-hidden="true">${ic('star', 16)}</span><span>강화한 선수 ${starred}명은 별만큼 오른 OVR로 뛰어요 (99를 넘을 수 있어요).</span></p>` : '')
        + '</div></div></div>'
        + `<div class="cup-field" role="radiogroup" aria-labelledby="cup-rep-h">${head('h2', '바꿀 연구실', 'REPLACE', 'cup-rep-h')}`
        + `<div class="cup-reps">${reps}</div>`
        + `<p class="cup-note cup-note--hl">${esc(nameOf('DT'))} 선수도 자기 연구실 경기에는 그대로 뛰어요.</p></div>`
        + status;
    } else {
      body = `<p class="cup-status"><b>재미로 보는 예측</b><span>${mode === 'rest' ? '실제 결과 4경기는 그대로 두고' : '4개 연구실의 기본 카드 능력치로'} 경기를 시뮬레이션해요. 코인은 없어요.</span></p>`;
    }

    this.root.innerHTML = `<div class="cup cup--setup">
  <div class="wrap"><header class="view-head"><button type="button" data-act="home" aria-label="로비로">${ic('back', 22)}</button><h1>9경기 시뮬레이션</h1><span class="en" aria-hidden="true">CUP SIMULATION</span></header></div>
  <section class="cup-hero on-green" aria-label="대회 방식">
    <span class="cup-hero-bg" aria-hidden="true">${brushSVG({ w: 900, h: 260, color: '#0e100f' })}</span>
    <div class="wrap cup-hero-in">
      <p class="cup-kicker" aria-hidden="true">/// LAB FOOTBALL CUP</p>
      <p class="cup-hero-t">누가 우승할까?</p>
      <p class="cup-hero-lead">조별예선 6경기에 3·4위전, 2·3위전, 결승전까지. 대회 9경기를 미리 치러 봐요.</p>
      <p class="cup-band"><span>4개 팀</span><i aria-hidden="true">/</i><span>9경기</span><i aria-hidden="true">/</i><span>스텝래더 토너먼트</span></p>
      <span class="cup-hero-teams" aria-hidden="true">${LABS.map((l) => {
        const code = replaced === l.code ? 'DT' : l.code;
        return `<span class="cup-hero-em${code === 'DT' ? ' is-dt' : ''}">${teamEm(code, 96)}</span>`;
      }).join('')}</span>
    </div>
  </section>
  <div class="wrap cup-setup">
    <div class="cup-form">
      <div class="cup-field" role="radiogroup" aria-labelledby="cup-mode-h">${head('h2', '모드', 'MODE', 'cup-mode-h')}
        <div class="seg cup-seg">${seg}</div>
        <p class="cup-desc">${esc(MODE_DESC[mode])}</p>
      </div>
      ${body}
      ${canStart ? `<button type="button" id="cup-start" class="btn btn-primary btn-lg btn-block cup-start">${ic('play', 22)}<span>${esc(startLabel)}</span></button>` : ''}
    </div>
    ${scheduleHTML(mode, replaced)}
  </div>
</div>`;
    if (focusId) {
      const el = this.root.querySelector(`#${CSS.escape(focusId)}`);
      if (el) { try { el.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    }
  }

  /* ----- run ----- */

  start() {
    const save = this.app.save;
    const { mode } = this.sel;
    let res = null;
    let kind = 'practice';
    let record = null;
    let bestXI = false;
    try {
      if (mode === 'dream') {
        const t = this.team();
        if (!t) { this.renderSetup(); return; }
        bestXI = !!t.bestXI;
        kind = this.kindFor(t, this.sel.replaced);
        if (kind === 'practice') {
          res = S.cupPractice(save, { mode: 'dream', at: t.at, replaced: this.sel.replaced });
        } else {
          res = S.cupOfficial(save, t.at, this.sel.replaced);
          if (res) kind = res.stored ? 'replay' : 'official';
          if (res && res.stored) record = t.cup;
        }
      } else {
        res = S.cupPractice(save, { mode });
      }
    } catch (err) {
      console.error('[cup] simulate', err);
      res = null;
    }
    if (!res || !res.cup) {
      this.app.toast('시뮬레이션을 시작하지 못했어요', { kind: 'bad' });
      this.renderSetup();
      return;
    }
    this.sfx('click');
    this.pending = kind === 'official';
    this.announce = this.pending;
    // playtest data (H7): the paid first run is official, every other new run practice; replaying a
    // stored official record is not a new run. Committed with the official run (practice runs keep
    // writing nothing now and reach the store with the next commit).
    if (kind !== 'replay') this.noteRun(kind === 'official');
    this.run = { cup: res.cup, kind, coins: res.coins || 0, mode, at: this.sel.at, replaced: res.cup.replaced, record, bestXI };
    this.begin();
  }

  again() {
    const r = this.run;
    if (!r) return;
    let res = null;
    try {
      res = r.mode === 'dream'
        ? S.cupPractice(this.app.save, { mode: 'dream', at: r.at, replaced: r.replaced })
        : S.cupPractice(this.app.save, { mode: r.mode });
    } catch (err) {
      console.error('[cup] simulate', err);
    }
    if (!res || !res.cup) { this.app.toast('시뮬레이션을 시작하지 못했어요', { kind: 'bad' }); return; }
    this.flush();
    this.sfx('click');
    this.noteRun(false);
    this.run = { cup: res.cup, kind: 'practice', coins: 0, mode: r.mode, at: r.at, replaced: res.cup.replaced, record: null, bestXI: !!r.bestXI };
    this.begin();
  }

  /** "결과 복사" (pillar P5): sim.cupShareText of the cup on screen, from inside the click handler. */
  copyResult() {
    const r = this.run;
    if (!r || !r.cup || this.revealing) return;
    let text = '';
    try { text = S.cupShareText(r.cup, { kind: r.kind, bestXI: !!r.bestXI, record: r.record }); } catch (err) { text = ''; }
    if (!text) { this.app.toast('결과를 복사하지 못했어요', { kind: 'bad' }); return; }
    this.sfx('click');
    try {
      const p = this.app.copy(text);
      if (p && typeof p.catch === 'function') p.catch((err) => console.error('[cup] copy', err));
    } catch (err) {
      console.error('[cup] copy', err);
    }
  }

  begin() {
    this.stopAll();
    this.state = 'run';
    setDT(!!this.run.bestXI);
    const cup = this.run.cup;
    const k0 = cup.matches.findIndex((m) => !m.real);
    const instant = !!this.app.reducedMotion;
    this.renderRun(instant ? N : k0, !instant);
    this.root.scrollTop = 0;
    this.userScrolled = false;
    if (instant) { this.finish(false); return; }
    this.revealing = true;
    const skip = this.$('#cup-skip');
    if (skip) { try { skip.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    this.later(() => this.step(k0), 380);
  }

  renderRun(k, revealing) {
    const run = this.run;
    const cup = run.cup;
    this.k = k;
    const chips = [`<span class="chip cup-chip">${esc(run.bestXI ? '베스트 XI 출전' : MODE_NAME[cup.mode])}</span>`];
    if (cup.mode === 'dream') {
      chips.push(`<span class="chip cup-chip">${teamHTML('DT', 18)}<span>${esc(nameOf(cup.replaced))} 자리</span></span>`);
      const kindText = { official: '공식 기록', replay: '공식 기록 다시 보기', practice: '연습 경기' }[run.kind];
      chips.push(`<span class="chip cup-chip${run.kind === 'practice' ? '' : ' is-on'}">${esc(kindText)}</span>`);
    } else if (cup.mode === 'rest') {
      chips.push('<span class="chip cup-chip">01–04 실제 결과</span>');
    }
    const groupRows = cup.matches.slice(0, N_GROUP).map((m, i) => rowHTML(cup, i, i < k ? 'done' : 'wait', k)).join('');
    const koRows = cup.matches.slice(N_GROUP).map((m, j) => rowHTML(cup, N_GROUP + j, N_GROUP + j < k ? 'done' : 'wait', k)).join('');
    // the squad block is the grid's third child: last on narrow screens, under the results on wide ones.
    // The 베스트 XI's players show their 강화 stars (their OVR here already has them, sim.cupPractice)
    let levelOf = null;
    if (run.bestXI) {
      const save = this.app.save;
      levelOf = (id) => L.enhLevel(save, id);
    }
    const starred = levelOf ? cup.teams.DT.players.some((p) => { try { return levelOf(p.id) > 0; } catch (err) { return false; } }) : false;
    const squad = cup.mode === 'dream'
      ? `<section class="cup-blk cup-sq" aria-labelledby="cup-sq-h">${head('h3', `${nameOf('DT')} 명단`, 'SQUAD', 'cup-sq-h')}`
        + `${squadHTML(cup.teams.DT, `${nameOf(cup.replaced)} 자리 · OVR에 ${starred ? '강화·' : ''}케미 보너스 포함`, nameOf('DT'), levelOf)}</section>` : '';
    const top = revealing || k < N ? liveHTML(cup, k, k) : bannerHTML(run);
    this.root.innerHTML = `<div class="cup cup--run">
  <div class="wrap"><header class="view-head"><button type="button" data-act="home" aria-label="로비로">${ic('back', 22)}</button><h1>9경기 시뮬레이션</h1><span class="en" aria-hidden="true">CUP SIMULATION</span></header></div>
  <div class="cup-top${revealing ? ' is-live' : ''}" id="cup-top">${top}</div>
  <div class="wrap">
    <div class="cup-bar"><div class="cup-chips">${chips.join('')}</div><div class="cup-acts" id="cup-acts">${this.actsHTML(revealing)}</div></div>
    <div class="cup-grid">
      <section class="cup-res on-green" aria-labelledby="cup-res-h">
        <span class="cup-res-bg" aria-hidden="true">${brushSVG({ w: 520, h: 220, color: '#0e100f' })}</span>
        ${head('h2', '경기 결과', 'RESULTS', 'cup-res-h')}
        <ol class="cup-rows" id="cup-rows-g">${groupRows}</ol>
        <div class="cup-ko-head">${head('h3', '토너먼트', 'KNOCKOUT')}</div>
        <ol class="cup-rows cup-rows--ko" id="cup-rows-k">${koRows}</ol>
        ${cup.mode === 'rest' ? '<p class="cup-res-note">01–04경기는 실제 결과예요. 득점 순위에는 시뮬레이션 골만 들어가요.</p>' : ''}
      </section>
      <div class="cup-side">
        <section class="cup-blk" aria-labelledby="cup-tb-h">${head('h3', '리그 순위', 'STANDINGS', 'cup-tb-h')}
          <div class="table-wrap cup-tw" id="cup-table">${tableHTML(cup, k)}</div>
          <p class="cup-note">1위 결승 직행 · 2위 2·3위전 · 3·4위 3·4위전부터</p></section>
        <section class="cup-blk" aria-labelledby="cup-ld-h">${head('h3', '토너먼트 대진', 'LADDER', 'cup-ld-h')}<div id="cup-ladder">${ladderHTML(cup, k)}</div></section>
        <section class="cup-blk" aria-labelledby="cup-sc-h">${head('h3', '득점 순위', 'TOP SCORERS', 'cup-sc-h')}<div id="cup-scorers">${scorersHTML(cup, k)}</div></section>
      </div>
      ${squad}
    </div>
  </div>
  <p class="sr-only" id="cup-sr" aria-live="polite"></p>
</div>`;
  }

  actsHTML(revealing) {
    if (revealing) return '';
    return `<button type="button" id="cup-again" class="btn btn-primary btn-sm">${ic('reroll', 18)}<span>다시 시뮬레이션</span></button>`
      + `<button type="button" id="cup-setup" class="btn btn-ghost btn-sm">${ic('settings', 18)}<span>설정 바꾸기</span></button>`
      + `<button type="button" class="btn btn-ghost btn-sm" data-act="home">${ic('home', 18)}<span>로비로</span></button>`;
  }

  /** Reveal match i: the row goes live, goals tick in, then it settles and the table follows. */
  step(i) {
    if (!this.revealing) return;
    if (i >= N) { this.later(() => this.finish(true), T.banner); return; }
    const cup = this.run.cup;
    const m = cup.matches[i];
    this.setLive(i, i, [0, 0]);
    const row = this.$(`.cup-r[data-i="${i}"]`);
    if (row) {
      row.outerHTML = rowHTML(cup, i, 'live', i);
      const el = this.$(`.cup-r[data-i="${i}"]`);
      this.anim(el, [{ opacity: 0.4, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE });
      this.follow(el);
    }
    const n = m.scorers.length;
    const gap = n ? Math.max(T.goalMin, Math.min(T.goalMax, Math.round(T.goalSpan / n))) : 0;
    m.scorers.forEach((g, idx) => this.later(() => this.goal(i, idx), T.lead + idx * gap));
    const end = T.lead + n * gap + T.settle;
    this.later(() => this.settle(i), end);
    let next = Math.max(T.step, end + T.gap);
    if (i === N_GROUP - 1) next += T.koPause;
    if (i === N - 2) next += T.finalPause;
    this.later(() => this.step(i + 1), next);
  }

  goal(i, idx) {
    const m = this.run.cup.matches[i];
    const g = m.scorers[idx];
    const row = this.$(`.cup-r[data-i="${i}"]`);
    if (!row || !g) return;
    const [a, b] = m.teams;
    const side = g.team === a ? 'a' : 'b';
    const count = m.scorers.slice(0, idx + 1).filter((x) => x.team === g.team).length;
    const digit = row.querySelector(`.cup-r-g${side}`);
    if (digit) {
      digit.textContent = String(count);
      this.anim(digit, [{ transform: 'scale(1.7)', opacity: 0.6 }, { transform: 'scale(1)', opacity: 1 }], { duration: 300, easing: EASE });
    }
    const list = row.querySelector(`.cup-r-s${side}`);
    if (list) list.innerHTML = sideHTML(m, g.team, idx + 1);
    const band = this.$(`#cup-top .cup-live-sc b[data-side="${side}"]`);
    if (band) {
      band.textContent = String(count);
      this.anim(band, [{ transform: 'scale(1.8)' }, { transform: 'scale(1)' }], { duration: 320, easing: EASE });
    }
    const bt = this.$(`#cup-top .cup-live-${side}`);
    if (bt) {
      bt.classList.remove('is-scored');
      void bt.offsetWidth;
      bt.classList.add('is-scored');
    }
    const t = row.querySelector(`.cup-r-${side}`);
    if (t) {
      t.classList.remove('is-scored');
      void t.offsetWidth;
      t.classList.add('is-scored');
      this.later(() => { t.classList.remove('is-scored'); if (bt) bt.classList.remove('is-scored'); }, 520);
    }
    this.sfx('tick');
  }

  settle(i) {
    const cup = this.run.cup;
    const m = cup.matches[i];
    const row = this.$(`.cup-r[data-i="${i}"]`);
    if (row) {
      row.outerHTML = rowHTML(cup, i, 'done', i + 1);
      const el = this.$(`.cup-r[data-i="${i}"]`);
      if (el) {
        for (const x of el.querySelectorAll('.cup-r-mom, .cup-r-pk')) {
          this.anim(x, [{ opacity: 0, transform: 'translateY(6px) scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE });
        }
      }
    }
    this.k = i + 1;
    if (i < N_GROUP) this.updateTable(m.teams);
    if (i >= N_GROUP - 1) {
      const ladder = this.$('#cup-ladder');
      if (ladder) {
        ladder.innerHTML = ladderHTML(cup, this.k);
        this.anim(ladder.querySelector('.cup-st.is-next') || ladder.querySelector(`.cup-st--${i - N_GROUP}`), [{ opacity: 0.5, transform: 'translateX(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE });
      }
    }
    // the next knockout row learns its teams
    if (this.k >= N_GROUP && this.k < N) {
      const next = this.$(`.cup-r[data-i="${this.k}"]`);
      if (next && next.classList.contains('is-wait')) next.outerHTML = rowHTML(cup, this.k, 'wait', this.k);
    }
    const sc = this.$('#cup-scorers');
    if (sc) sc.innerHTML = scorersHTML(cup, this.k);
    const [a, b] = m.teams;
    this.setLive(i, this.k, [m.goals[a], m.goals[b]]);
    this.say(`${m.stage === 'group' ? `${m.no}경기` : m.label} ${nameOf(a)} ${m.goals[a]} 대 ${m.goals[b]} ${nameOf(b)}${m.pk ? `, 승부차기 ${m.pk[a]} 대 ${m.pk[b]}` : ''}`);
  }

  /** Re-render the standings and slide rows to their new places (FLIP), popping the two teams' points. */
  updateTable(played) {
    const host = this.$('#cup-table');
    if (!host) return;
    const before = new Map();
    for (const tr of host.querySelectorAll('tbody tr')) before.set(tr.dataset.code, tr.getBoundingClientRect().top);
    host.innerHTML = tableHTML(this.run.cup, this.k);
    for (const tr of host.querySelectorAll('tbody tr')) {
      const y0 = before.get(tr.dataset.code);
      const dy = y0 === undefined ? 0 : y0 - tr.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) this.anim(tr, [{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 420, easing: EASE });
      if (played.includes(tr.dataset.code)) {
        tr.classList.add('is-hot');
        this.anim(tr.querySelector('.c-pts b'), [{ transform: 'scale(1.6)' }, { transform: 'scale(1)' }], { duration: 360, easing: EASE });
      }
    }
  }

  skip() {
    if (this.state !== 'run' || !this.revealing) return;
    this.stopAll();
    this.renderRun(N, false);
    this.finish(false);
  }

  finish(animated) {
    this.stopAll();
    this.k = N;
    const run = this.run;
    const top = this.$('#cup-top');
    if (top) {
      top.classList.remove('is-live');
      top.innerHTML = bannerHTML(run);
      if (animated) {
        this.anim(top.querySelector('.cup-ban-in'), [{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
        this.anim(top.querySelector('.cup-ban-em'), [{ transform: 'rotate(-30deg) scale(.4)', opacity: 0 }, { transform: 'rotate(-8deg) scale(1)', opacity: 1 }], { duration: 560, delay: 120, easing: 'cubic-bezier(.2, .8, .3, 1.35)', fill: 'backwards' });
      }
    }
    const acts = this.$('#cup-acts');
    if (acts) acts.innerHTML = this.actsHTML(false);
    const again = this.$('#cup-again');
    const ae = document.activeElement;
    if (again && (!ae || ae === document.body || !ae.isConnected || ae === this.root)) {
      try { again.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
    }
    this.sfx('fanfare');
    const cup = run.cup;
    this.say(`${cup.champion === 'DT' ? `${nameOf('DT')} 우승` : `우승 ${nameOf(cup.champion)}`}${cup.mode === 'dream' ? `, ${nameOf('DT')} 최종 ${PLACE[cup.dreamPlace]}` : ''}`);
    this.flush();
    if (this.announce) {
      this.announce = false;
      this.app.toast(`공식 기록: 드림팀 ${PLACE[cup.dreamPlace]} · 코인 +${fmt(run.coins)}`, { kind: 'good', icon: 'trophy' });
    }
  }

  /** Update the LIVE scoreboard in place (keeps focus on the skip button). */
  setLive(i, k, score) {
    const c = this.$('#cup-live-c');
    if (c) c.innerHTML = liveInnerHTML(this.run.cup, i, k, score);
    const bar = this.$('#cup-live-bar');
    if (bar) bar.style.transform = `scaleX(${(Math.min(k, N) / N).toFixed(3)})`;
  }

  /** Single-column layouts: keep the live row in view, unless the player has scrolled themselves. */
  follow(el) {
    if (!el || this.userScrolled || window.innerWidth >= 1000) return;
    const v = this.root.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const below = r.bottom - (v.bottom - 16);
    if (below <= 0) return;
    try {
      this.root.scrollTo({ top: this.root.scrollTop + below, behavior: this.app.reducedMotion ? 'auto' : 'smooth' });
    } catch (err) {
      this.root.scrollTop += below;
    }
  }

  say(text) {
    const el = this.$('#cup-sr');
    if (el) el.textContent = text;
  }

  /* ----- events ----- */

  onClick(e) {
    const b = e.target.closest('button');
    if (!b || !this.root.contains(b) || b.disabled) return;
    if (b.dataset.act === 'home') { this.sfx('click'); this.app.go('lobby'); return; }
    if (b.dataset.act === 'draft') { this.sfx('click'); this.app.openModal('formation'); return; }
    switch (b.id) {
      case 'cup-start': this.start(); break;
      case 'cup-skip': this.sfx('click'); this.skip(); break;
      case 'cup-again': this.again(); break;
      case 'cup-copy': this.copyResult(); break;
      case 'cup-setup':
        this.sfx('click');
        this.flush();
        if (this.run && this.run.mode === 'dream') this.pickTeam(this.run.at, this.run.replaced);
        this.renderSetup();
        this.root.scrollTop = 0;
        break;
      default: break;
    }
  }

  onChange(e) {
    const el = e.target;
    if (!el || this.state !== 'setup') return;
    if (el.name === 'cup-mode' && MODES.includes(el.value)) {
      this.sel.mode = el.value;
      if (el.value === 'dream' && this.sel.at === null) this.pickTeam(null, null);
      this.sfx('click');
      this.renderSetup();
    } else if (el.id === 'cup-team') {
      // option values are finishedTeams keys: String(at) of a drafted team, 'bestxi' for the 베스트 XI
      const t = this.teams().find((x) => x.key === el.value);
      this.pickTeam(t ? t.at : null, null);
      this.sfx('click');
      this.renderSetup();
    } else if (el.name === 'cup-rep' && LAB[el.value]) {
      this.sel.replaced = el.value;
      this.sfx('click');
      this.renderSetup();
    }
  }
}

/* ---------- view object ---------- */

let live = null;

export const cupView = {
  id: 'cup',
  render(root, params, app) {
    if (live) { try { live.leave(app); } catch (err) { /* ignore */ } }
    live = new CupScreen(root, app, params);
    live.mount();
  },
  leave(app) {
    if (!live) return;
    const s = live;
    live = null;
    s.leave(app);
  },
};
