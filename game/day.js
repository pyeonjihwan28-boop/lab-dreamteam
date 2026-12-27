// day.js - the screen of 오늘의 드래프트 (go('day')); the rules are day-rules.js, what is stored and shared day-data.js. Classes: td- (day.css).
//
// Three pictures: 'open' (the news of the last day, today's board, the days before), 'pick' (seven rounds: one press looks, a second one takes) and
// 'table' (how my team did against everybody else's; right after the seventh card the matches are shown in the whole window, `T.show`). Other people's teams are drawn only for a day I have finished myself.
// It asks the shared store little: one count before the start, one list for the tables (app.profiles.dailyCount / dailyEntries), nothing while drafting.
// Without a store, or without those two, everything still goes on against the four lab teams.

import * as L from './logic.js';
import { LAB, hashStr } from './data.js';
import { esc, cardHTML, pitchHTML } from './components.js';
import { emblemSVG } from './art.js';
import { avatarHTML, myHTML } from './avatar.js';
import { headHTML, secHead, ico } from './meta.js';
import { takeNewest } from './hub.js';
import { awayDoor, awayHTML, awayRows, loadAway, playAway, sawRows } from './away.js';
import * as R from './day-rules.js';
import { LINES, FACES, NEAR, duel, planWord, richLine, lineOf } from './day-lines.js';
import { topHalf, linesOf, matchOfDay, matchesToShow, momentOf, duels, lesson, halves, sameCards, tales, weakest, whyOf, whysOf } from './day-story.js';
import { createReel } from './view/reel.js';

const T = { root: null, app: null, gen: 0, mode: 'open', d: 0, sel: -1, selAt: 0, quietTo: 0, all: false, wait: false, rows: null, stale: false, from: 0, me: '', count: null, last: null, asked: 0, turn: '', tick: 0, show: null, late: 0, past: false, awAll: false, awTop: false, born: -Infinity, later: new Map() };

const safe = (fn, fallback) => { try { const v = fn(); return v === undefined ? fallback : v; } catch (err) { console.error('[day]', err); return fallback; } };
const sfx = (name) => { try { T.app.sfx(name); } catch { /* no sound */ } };
const nowMs = () => { const t = new Date(T.app.now()).getTime(); return Number.isFinite(t) ? t : Date.now(); };
const status = () => R.dayStatus(T.app.save, nowMs());
const rowOf = (d) => { const day = T.app.save.day; return (day && Array.isArray(day.got) ? day.got : []).find((g) => g.d === d) || null; };
const isStill = () => !!T.app.reducedMotion || T.app.fast === true;

/* ------------------------------------------------------------------ words */

/** '3승 1무 2패 · 2위'; in the lower half the matches alone, never how far down. late: '했다면 3위'. */
export function headline(rows, late = false) {
  const me = rows.find((r) => r.me);
  if (!me) return '';
  const how = me.w || me.e ? [me.w ? `${me.w}승` : '', me.e ? `${me.e}무` : '', me.l ? `${me.l}패` : ''].filter(Boolean).join(' ') : me.gf ? `${rows.length - 1}경기 ${me.gf}골` : `${rows.length - 1}경기 끝`;
  return topHalf(me.k, rows.length) ? `${how} · ${late ? '했다면 ' : ''}${me.k}위` : how;
}
/** Its two halves each stay on one line. */
const wordHTML = (w) => w.split(' · ').map((x) => `<span>${esc(x)}</span>`).join(' · ');
/** A finished day in one line: '3위 / 9팀', in the lower half only the number of teams. */
export const placeText = (g) => (!g || !g.k ? '완료' : topHalf(g.k, g.of) ? `${g.k}위 / ${g.of}팀` : `${g.of}팀과 함께`);

/* ------------------------------------------------------------------ the people of a day */

/** The teams of day d out of the list the store gave, me from my own save (never from what was read). */
export function peopleOf(rows, d, mine, myUid, myName) {
  const b = R.dayBoard(d), out = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || !r.uid || r.uid === myUid) continue;
    const g = (Array.isArray(r.got) ? r.got : []).find((x) => x && x.d === d && R.reads(d, x.s));
    if (g && R.isTeam(b, g.p)) out.push({ uid: r.uid, name: L.cleanName(r.name) || '이름 없는 감독', face: r.face || '', p: g.p });
  }
  if (mine && R.reads(d, mine.s)) out.unshift({ uid: myUid || 'me', name: myName || '나', me: true, p: mine.p });
  return out;
}
const tableOf = (d) => R.dayTable(R.dayBoard(d), peopleOf(T.rows, d, rowOf(d), T.me, L.profileName(T.app.save)));
/** What each match of day d tells, and our meeting of the day before with the same people. */
function storyOf(d, rows) {
  const b = R.dayBoard(d), me = rows.find((r) => r.me), y = Array.isArray(T.rows) && d - 1 >= T.from ? new Map(peopleOf(T.rows, d - 1, null, T.me, '').map((r) => [r.uid, r.p])) : new Map(), g = rowOf(d - 1);
  const mine = g && !g.late && R.reads(d - 1, g.s) ? g.p : '';
  const lines = linesOf(b, me, rows, (r) => (mine && y.has(r.uid) ? R.meet(R.dayBoard(d - 1), mine, y.get(r.uid)) : null));
  const best = matchOfDay(b, me, rows, lines);
  // (under the three lines a row says why; which match is the one of the day still goes by the tale)
  if (me && me.v) for (const [uid, text] of whysOf(b, me, rows)) lines.set(uid, { ...lines.get(uid), text });
  return { lines, best };
}
const countOn = (d) => (Array.isArray(T.rows) ? peopleOf(T.rows, d, null, T.me, '').length : null);

/** Asks for everybody's days from `from` on; the picture stands meanwhile and is drawn again with the answer. */
async function load(from, fresh = false) {
  const gen = T.gen, ask = ++T.asked, ps = T.app.profiles;
  T.wait = T.wait || true;
  // a store that does not answer: the four lab teams are there anyway, the others join when they come
  clearTimeout(T.late); T.late = setTimeout(() => { if (gen === T.gen && ask === T.asked && T.wait && T.mode === 'table' && !T.show) { T.wait = 'long'; draw(); } }, 1500);
  let me = null, r = null;
  try {
    const list = ps && typeof ps.dailyEntries === 'function' ? ps.dailyEntries(from, { fresh }) : null;
    [me, r] = await Promise.all([ps && typeof ps.myId === 'function' ? ps.myId().catch(() => null) : null, list]);
  } catch (err) { console.warn('[day] entries', err); }
  if (gen !== T.gen || ask !== T.asked || !T.root) return;
  T.me = typeof me === 'string' ? me : '';
  T.rows = r && r.ok && Array.isArray(r.rows) ? r.rows : null;
  T.stale = !!(r && (r.stale || r.cut));
  T.from = from;
  T.wait = false; clearTimeout(T.late);
  safe(looked, null);
  note();
  if (T.show) { T.show.came = true; return; }     // the results are coming in: the others join them
  draw();
}
/** Keeps the places just seen: of the table that is open, and of the last day's final one. A day before the list begins is not whole in it, so it says nothing; nor does an old list. */
function note() {
  if (!Array.isArray(T.rows) || T.stale) return;
  let news = false;
  for (const d of new Set([T.mode === 'table' ? T.d : 0, T.last ? T.last.d : 0])) {
    const g = d && rowOf(d);
    if (!g || d < T.from || !R.reads(d, g.s)) continue;
    const rows = tableOf(d), me = rows.find((r) => r.me);
    if (me && R.notePlace(T.app.save, d, me.k, rows.length, nowMs() >= R.dayClose(d), nowMs())) news = true;
  }
  if (news) T.app.commit();
}
/** Who came after my last look at the open table, or at the last day's: told as long as this screen is open, and noted as seen. A list that is old or cut says nothing. */
function looked() {
  if (!Array.isArray(T.rows) || T.stale) return;
  let news = false;
  for (const d of new Set([T.mode === 'table' ? T.d : 0, T.last ? T.last.d : 0])) {
    const g = d && rowOf(d); if (!g || g.late || d < T.from || !R.reads(d, g.s)) continue;
    const uids = peopleOf(T.rows, d, null, T.me, '').map((r) => r.uid), more = R.cameLater(T.app.save, d, uids), had = T.later.get(d);
    if (more) T.later.set(d, had ? { n: had.n + more.n, uids: [...had.uids, ...more.uids] } : more);
    if (R.sawPeople(T.app.save, d, uids)) news = true;
    if (d === status().d) counted(d);
  }
  if (news) T.app.commit();
}
/** The store's own count at this moment, for the lobby to compare with (lobby.js): only when my own draft is in it already. */
async function counted(d) {
  const ps = T.app.profiles, save = T.app.save, rows = T.rows;
  if (!ps || typeof ps.dailyCount !== 'function' || !rows.some((r) => r && r.uid === T.me && r.got.some((g) => g && g.d === d))) return;
  let n = null; try { n = await ps.dailyCount(d); } catch { return; }
  const g = T.app && T.app.save === save && rowOf(d);
  if (g && Number.isInteger(n) && n > 0 && g.c !== n) { g.c = n; T.app.commit(); }
}
/** (HTML) '그 뒤 2명이 더 했어요 나 3 : 2 하준': the best of their matches with me; '' without news. Nothing about a place that went down. */
function laterText(d, rows) {
  const l = T.later.get(d), me = rows.find((r) => r.me); if (!l || !me) return '';
  const b = R.dayBoard(d), r = newRows(d, rows).pop(), s = r ? R.meet(b, me.p, r.p) : null;
  return `그 뒤 ${l.n}명이 더 했어요${r ? ` <span>나 ${s[0]} : ${s[1]} ${esc(r.name)}</span>` : ''}`;
}
/** Up to two of those who came later: the one I lost to first, the one I did best against last. */
function newRows(d, rows) {
  const l = T.later.get(d), me = rows.find((r) => r.me); if (!l || !me) return [];
  const b = R.dayBoard(d), by = rows.filter((r) => l.uids.includes(r.uid) && r.p !== me.p).map((r) => { const [g, h] = R.meet(b, me.p, r.p); return { r, v: g - h }; }).sort((x, y) => x.v - y.v);
  return (by.length > 2 ? [by[0], by[by.length - 1]] : by).map((x) => x.r);
}
async function askCount(d) {
  const gen = T.gen, ps = T.app.profiles;
  if (!ps || typeof ps.dailyCount !== 'function') return;
  let n = null;
  try { n = await ps.dailyCount(d); } catch { n = null; }
  if (gen !== T.gen || !T.root || T.mode !== 'open') return;
  T.count = Number.isInteger(n) ? n : null;
  const el = T.root.querySelector('#td-count');
  if (el) { el.textContent = countText(T.count); el.hidden = !el.textContent; }
}
const countText = (n) => (n > 0 ? `오늘 ${n}명이 했어요` : '');

/* ------------------------------------------------------------------ open */

function lastHTML(last) {
  const g = rowOf(last.d) || last, yesterday = last.d === status().d - 1;
  const rows = !T.wait && T.rows ? tableOf(last.d) : null;
  const word = rows ? headline(rows) : T.wait ? '순위를 불러와요' : placeText(g);
  const first = rows && rows.find((r) => r.k === 1);
  return `<section class="td-last" aria-labelledby="td-last-h">
    <div class="td-last-tx"><h2 id="td-last-h">${yesterday ? '어제 결과' : `${R.dayText(last.d)} 결과`}</h2>
      <p class="td-word" role="status">${wordHTML(word)}</p>
      <p class="td-sub">${rows ? `${rows.length}팀${first && !first.me ? ` · 1위 ${esc(first.name)}` : ''}` : T.wait ? '&nbsp;' : '지금은 연결이 안 돼요'}</p>${rows && laterText(last.d, rows) ? `<p class="td-say">${laterText(last.d, rows)}</p>` : ''}</div>
    <button type="button" class="btn btn-ghost btn-sm" data-act="table" data-d="${last.d}">표 보기</button>
  </section>`;
}

/** What is known of the others before I pick: the four lab teams and where each is weak; and the line in which people are strong most often. */
function foesHTML(b) {
  if (!R.hasLines(b.d)) return '';
  return `<div class="td-foes"><h3>오늘의 네 팀 <small>컴퓨터</small></h3><ul>${R.labTeams(b).map((t) => `<li><span class="td-em" aria-hidden="true">${emblemSVG(t.lab, { size: 26 })}</span><b>${esc(t.name)}</b> <span>${planWord(R.linesAt(b, t.p))}</span></li>`).join('')}</ul>
    <p class="td-sub">센 카드는 ${LINES[richLine(b)]}에 많아요</p></div>`;
}
/** The three sentences of the rules: the first time, and on the first days under the lines. */
const HOW = ['공격, 중앙, 수비 세 줄 가운데 두 줄을 이기면 거의 이겨요', '카드마다 오늘 힘을 보태는 줄이 하나 있어요', '내 공격은 상대 수비와, 중앙은 중앙과, 내 수비는 상대 공격과 붙어요'];
/** ... and how my three bars are read. To be had again at any time, from the bars themselves. */
const BARS = ['막대의 하얀 금은 네 팀의 맞은편 줄이에요. 넘으면 그 팀 로고가 켜져요', `테두리가 가는 로고는 아슬아슬하게(${NEAR} 안쪽) 앞선 거예요`, '같은 팀 로고가 두 줄에서 켜지면 ✓'];
function showRules() {
  sfx('click');
  T.app.dialog({ title: '세 줄로 싸워요', body: `<ol class="td-how">${[...HOW, ...BARS].map((x) => `<li>${x}</li>`).join('')}</ol>`, actions: [{ label: '확인', kind: 'primary', value: true }] });
}
const newRules = (st) => R.hasLines(st.d) && !(T.app.save.day && Array.isArray(T.app.save.day.got) ? T.app.save.day.got : []).some((g) => R.hasLines(g.d) && g.s === R.stampOf(g.d));

function todayHTML(st) {
  const b = st.board, done = st.state === 'done';
  const first = !done && (R.hasLines(st.d) ? newRules(st) : !st.n);
  const g = st.mine;
  const say = done ? `${placeText(g)} · 0시에 새 카드` : st.state === 'again' ? '새 판에서 한 번 더 할 수 있어요' : st.away > 7 ? '다시 반가워요 · 오늘 것부터 해요' : '';
  const n = T.rows ? countOn(st.d) : T.count;
  return `<section class="td-today" aria-labelledby="td-today-h">
    <div class="td-today-pitch" aria-hidden="true">${pitchHTML(b.form, done ? R.placed(b, g.p) : [], { db: T.app.db, compact: true })}</div>
    <div class="td-today-tx">
      <h2 id="td-today-h">${R.dayText(st.d)} 드래프트</h2>
      <dl class="td-facts"><div class="td-task"><dt>오늘의 조건</dt><dd>${esc(b.twist.text)}</dd></div><div><dt>포메이션</dt><dd class="num">${esc(b.name)}</dd></div><div><dt>OVR 합계 한도</dt><dd class="num">${b.limit}</dd></div></dl>
      ${first ? `<ol class="td-how">${(R.hasLines(st.d) ? [...(st.n ? [] : ['카드 넷 중 하나씩 일곱 번, 그다음 오늘 한 모두와 저절로 경기해요']), ...HOW] : ['카드 넷 중 하나씩, 일곱 번', 'OVR 합계는 한도 안에서, 오늘의 조건대로', '오늘 한 모두의 팀과 저절로 한 번씩 경기']).map((x) => `<li>${x}</li>`).join('')}</ol>` : '<p class="td-sub">모두 같은 카드 · 하루 한 번</p>'}
      ${done ? '' : foesHTML(b)}
      ${say ? `<p class="td-say">${esc(say)}</p>` : ''}
      ${done ? `<button type="button" class="btn btn-primary btn-lg" data-act="table" data-d="${st.d}">표 보기</button>`
        : `<button type="button" class="btn btn-primary btn-lg" id="td-start" data-act="start" data-d="${st.d}">${st.state === 'run' ? `이어서 ${st.at} / ${R.ROUNDS}` : '시작'}</button>`}
      <p class="td-sub" id="td-count" role="status"${n > 0 ? '' : ' hidden'}>${countText(n)}</p>
    </div>
  </section>`;
}

function pastHTML(st) {
  const days = st.n ? R.pastDays(T.app.save, nowMs()) : [];     // the very first time there is one thing to do
  if (!days.length) return '';
  // after a long pause no row of empty boxes: one button
  if (!T.past && !days.some((x) => x.row || x.run)) return '<p class="td-btns"><button type="button" class="btn btn-ghost" data-act="past">지난 카드도 해 보기</button></p>';
  const cells = days.map((x) => {
    const old = x.row && !R.reads(x.d, x.row.s);
    const word = x.row ? (x.row.late && x.row.k ? (topHalf(x.row.k, x.row.of) ? `했다면 ${x.row.k}위` : '완료') : x.row.k && topHalf(x.row.k, x.row.of) ? `${x.row.k}위 / ${x.row.of}팀` : '완료') : x.run ? `이어서 ${x.run} / ${R.ROUNDS}` : '해 보기';
    return `<li><button type="button" class="td-day${x.row ? ' is-done' : ''}" data-act="${x.row ? 'table' : 'start'}" data-d="${x.d}"${old ? ' disabled' : ''}><b class="num">${R.dayText(x.d)}</b><span>${esc(word)}</span></button></li>`;
  }).join('');
  return `<section class="mt-sec td-past" aria-labelledby="td-past-h">${secHead('지난 7일', 'LAST 7 DAYS', 'td-past-h')}<ul class="td-days">${cells}</ul></section>`;
}

function openHTML() {
  const st = status();
  return `${headHTML('오늘의 드래프트', 'DAILY DRAFT')}
    ${T.last ? lastHTML(T.last) : ''}
    ${T.awTop ? awayPart() : ''}
    ${todayHTML(st)}
    ${T.awTop ? '' : awayPart()}
    ${pastHTML(st)}`;
}

/* ------------------------------------------------------------------ 한 판 (away.js): the matches by hand against the best seven of those who are not there */

const awayPart = () => safe(() => awayHTML(T.app, T.awAll), '');
/** News that is known already stands over the rest; what comes while the screen is open goes under it, so that nothing moves under a finger. */
function askAway(table = false, show = false) {
  const gen = T.gen;
  // (never over the results of the draft he has just finished; in a low window not over a day's draft that waits either: its 시작 would leave the first screen)
  const low = !table && typeof window !== 'undefined' && window.innerHeight < 600 && status().state !== 'done';
  T.awTop = !show && !low && safe(() => awayRows(T.app).some((r) => (table ? r.more : r.told)), false);
  loadAway(T.app).then((ok) => { if (ok && gen === T.gen && T.root && T.mode !== 'pick' && !T.show) draw(); });
}
/** Led here for a 한 판 (the lobby's 다음 line): its rows are brought into the window. */
function down() { const el = T.root && T.root.querySelector('.aw'); if (el && el.scrollIntoView) { el.scrollIntoView({ block: 'start' }); lookAway(); } }
/** The rows are in the window: their news has been told. */
function lookAway() {
  const el = T.root && !document.hidden && T.root.querySelector('.aw-rows');
  if (!el || typeof el.getBoundingClientRect !== 'function') return;
  const r = el.getBoundingClientRect();
  if (r.height > 0 && r.top < window.innerHeight - 60 && r.bottom > 60) safe(() => sawRows(T.app, T.awAll));
}

/* ------------------------------------------------------------------ pick */

const pickNow = () => { const r = T.app.save.day && T.app.save.day.run; return r && r.d === T.d ? r.p : ''; };

const whole = (x) => (x === null ? '–' : Math.round(x));
/** What decides the matches stands here as the team grows: attack and defence, 케미 in them already. */
function factsHTML(b, p) {
  const on = T.sel >= 0, q = on ? `${p}${T.sel}` : p, seen = R.roomOf(b, q), st = R.statsAt(b, q), w = R.powerOf(b, q);
  const lines = R.hasLines(b.d), cell = (k, v, small = '', next = on) => `<div${next ? ' class="is-next"' : ''}><dt>${k}</dt><dd><b class="num">${v}</b>${small ? `<small>${small}</small>` : ''}</dd></div>`;
  return cell('라운드', `${p.length + 1} / ${R.ROUNDS}`, '', false)
    + cell('남은 한도', seen.left, seen.rest ? `한 장에 ${Math.floor(seen.mean)}` : '')
    + (lines ? '' : cell('공격 · 수비', `${whole(w.atk)} · ${whole(w.def)}`))
    + cell('케미', st.chem, st.chemBonus ? `OVR +${st.chemBonus}` : '');
}
/** The most any lab team has in a line: the length of the bars, the same for all three. */
const fullLine = (b) => 1.12 * Math.max(...R.labTeams(b).flatMap((t) => R.linesAt(b, t.p)), 50);
/**
 * My three lines as they grow. A stroke stands where a lab team's opposite line ends; its badge is lit once mine is longer, half lit as long as the lead is no more than NEAR. Under the badges a mark for each team that two of my lines beat. With a card looked at: what it adds, in the lighter part of the bar.
 */
function linesHTML(b, p) {
  if (!R.hasLines(b.d)) return '';
  const now = R.linesAt(b, p), lit = (x, y) => (x > y + NEAR ? ' is-on' : x > y ? ' is-near' : ''), v = T.sel >= 0 ? R.linesAt(b, `${p}${T.sel}`) : now, foes = R.labTeams(b).map((t) => ({ ...t, v: R.linesAt(b, t.p) })), full = fullLine(b), at = (x) => `${Math.min(100, (100 * x) / full).toFixed(1)}%`;
  const two = foes.map((t) => LINES.filter((_, i) => v[i] > t.v[FACES[i]] + NEAR).length > 1), n = two.filter(Boolean).length;
  return `${LINES.map((k, i) => {
    const won = foes.filter((t) => v[i] > t.v[FACES[i]]).length, more = v[i] !== now[i];
    return `<div class="td-line${more ? ' is-next' : ''}"><dt><b>${k}</b><small>상대 ${LINES[FACES[i]]}</small></dt>
      <dd><span class="td-bar" aria-hidden="true"><i class="is-more" style="width:${at(v[i])}"></i><i style="width:${at(Math.min(v[i], now[i]))}"></i>${foes.map((t) => `<u style="left:${at(t.v[FACES[i]])}"></u>`).join('')}</span><b class="num">${v[i]}</b>
      <span class="td-beat" aria-hidden="true">${foes.map((t) => `<span class="td-em${lit(v[i], t.v[FACES[i]])}${v[i] > t.v[FACES[i]] && !(now[i] > t.v[FACES[i]]) ? ' is-new' : ''}">${emblemSVG(t.lab, { size: 20 })}</span>`).join('')}</span><span class="sr-only">컴퓨터 네 팀 가운데 ${won}팀에 앞서요</span></dd></div>`;
  }).join('')}<div class="td-line td-two${n ? ' is-some' : ''}"><dt>두 줄 앞선 팀</dt><dd><button type="button" class="td-help" data-act="rules" aria-label="규칙 보기">규칙</button><b class="num">${n}</b><span class="td-beat" aria-hidden="true">${two.map((x) => `<i${x ? ' class="is-on"' : ''}></i>`).join('')}</span></dd></div>`;
}
/** What card k adds to its line, 케미 of the others in it: '수비 +29'. */
function giveText(b, p, k) { const i = lineOf(b, p.length, k), a = R.linesAt(b, p), z = R.linesAt(b, `${p}${k}`), n = z[i] - a[i]; return `${LINES[i]} ${n < 0 ? `−${-n}` : `+${n}`}`; }
/** The four cards of the round to come, small: whether to spend now or to keep is asked here. */
function soonHTML(b, p) {
  const i = p.length + 1, r = b.rounds[i];
  if (!R.hasLines(b.d)) return '';
  return r ? `<p class="td-soon"><span>다음 ${r.pos}</span>${r.cards.map((c, k) => [c, LINES[lineOf(b, i, k)]]).sort((x, y) => y[0].ovr - x[0].ovr).map(([c, l]) => `<span><b class="num">${c.ovr}</b> ${l}</span>`).join('')}</p>` : '<p class="td-soon"><span>마지막 카드예요</span></p>';
}
function fieldHTML(b, p) {
  const seen = T.sel >= 0 ? `${p}${T.sel}` : p, ids = R.placed(b, seen);
  return pitchHTML(b.form, ids, { db: T.app.db, links: R.statsAt(b, seen).links, highlight: T.sel >= 0 ? [] : [b.rounds[p.length].slot] });
}
const goText = (b, p) => { const c = T.sel >= 0 ? b.rounds[p.length].cards[T.sel] : null; return c ? `${c.name} ${c.ovr} 넣기` : `${b.rounds[p.length].pos} 카드 고르기`; };

function pickHTML() {
  const b = R.dayBoard(T.d), p = pickNow(), r = b.rounds[p.length];
  const cards = r.cards.map((c, k) => {
    const over = R.whyCard(b, p, k), me = T.sel === k;
    const html = cardHTML(c, { size: 'sm', button: true, state: over ? 'disabled' : '', cls: me ? 'is-selected' : '' })
      .replace('<button type="button"', `<button type="button" role="radio" aria-checked="${me}" data-k="${k}"`);
    return `<div class="td-c${over ? ' is-over' : ''}">${html}${over ? `<span class="td-over">${over === 'limit' ? '한도 초과' : esc(b.twist.no)}</span>` : ''}${R.hasLines(b.d) ? `<span class="td-give">${giveText(b, p, k)}</span>` : ''}</div>`;
  }).join('');
  return `<div class="td-top">
      <button type="button" class="td-back" data-act="home" aria-label="로비로">${ico('back', 22)}</button>
      <h1 class="sr-only">오늘의 드래프트 ${esc(R.dayText(T.d))}</h1>
      <dl class="td-facts td-now" id="td-now" aria-live="polite">${factsHTML(b, p)}</dl>
    </div>
    <div class="td-play${R.hasLines(b.d) ? ' has-lines' : ''}">
      ${R.hasLines(b.d) ? `<dl class="td-lines" id="td-lines" aria-label="내 세 줄">${linesHTML(b, p)}</dl>` : ''}
      <div class="td-field" id="td-field">${fieldHTML(b, p)}</div>
      <div class="td-side">
        <p class="td-rule"><span>오늘의 조건</span> <b>${esc(b.twist.text)}</b></p>
        <div class="td-hand" id="td-hand" role="radiogroup" aria-label="${esc(`${p.length + 1}번째 카드, ${r.pos}`)}">${cards}</div>
        ${soonHTML(b, p)}
        <button type="button" class="btn btn-primary btn-lg btn-block" id="td-go" data-act="take"${T.sel >= 0 ? '' : ' disabled'}>${esc(goText(b, p))}</button>
      </div>
    </div>`;
}
/** A card was looked at: only what changes is drawn, the cards and the focus stay. */
function look(k) {
  const b = R.dayBoard(T.d), p = pickNow();
  if (!R.mayTake(b, p, k)) { sfx('error'); return; }
  T.sel = k; T.selAt = performance.now();
  sfx('tick');
  const q = (s) => T.root.querySelector(s);
  T.root.querySelectorAll('#td-hand [data-k]').forEach((el) => { const me = Number(el.dataset.k) === k; el.classList.toggle('is-selected', me); el.setAttribute('aria-checked', String(me)); });
  q('#td-now').innerHTML = factsHTML(b, p);
  if (R.hasLines(b.d)) q('#td-lines').innerHTML = linesHTML(b, p);
  q('#td-field').innerHTML = fieldHTML(b, p);
  const go = q('#td-go'); go.disabled = false; go.textContent = goText(b, p);
}
function take() {
  const p = pickNow(), k = T.sel, d = T.d;
  if (k < 0) return;
  takeNewest(T.app);
  const r = R.takeCard(T.app.save, d, p, k, nowMs());
  T.sel = -1; T.quietTo = performance.now() + 260;
  if (!r.ok) {            // another window went on with it, or the day has new rules
    if (r.why === 'moved') T.app.toast('다른 창에서 이어 했어요', { kind: 'info', icon: 'info' });
    if (pickNow() || rowOf(d)) { if (rowOf(d) && !pickNow()) openTable(d); else draw(true); } else openFirst();
    return;
  }
  sfx('place');
  T.app.commit();
  if (!r.done) { draw(true); return; }
  finish(r.done);
  T.quietTo = performance.now() + 500;      // ('바로 보기' stands where 넣기 stood: the second half of a double press must not throw the evening away)
}
async function finish(row) {
  const gen = T.gen, ps = T.app.profiles, today = status().d;
  openTable(row.d, { ask: false, show: true });
  // what I have made goes out first, then the list is read anew: whoever looks next finds me
  if (!row.late && ps && typeof ps.publish === 'function') { try { await Promise.race([ps.publish(T.app.save, { force: true }), new Promise((r) => { setTimeout(r, 6000); })]); } catch { /* the next beat writes it */ } }
  if (gen !== T.gen || !T.root) return;
  await load(row.late ? row.d : Math.min(row.d, today - 1), true);
}

/* ------------------------------------------------------------------ the results come in */

// Right after the seventh card (never again by itself, never with 움직임 줄이기). The match picture fills the window (view/reel.js, the picture of the game's own matches), the score stands once, over it;
// below, or beside it where the window is wide: my three lines against theirs, one line of why, and the results of all. The results come in one after the other, then up to three matches are seen, a
// moment each (day-story.js matchesToShow, momentOf): a lost one, one won or held, and the match of the day at the end. '바로 보기' stands in the same place all the time and ends it at once.
// The four lab teams begin, so a slow store costs no wait. One picture serves the whole evening: painted once behind the results, then only the other team changes.
const SHOW = { open: 400, least: 160, most: 420, all: 2000, late: 2600, runs: [2, 2.8], joy: [950, 1500], held: 950, more: [320, 900], why: [1000, 1000], blade: 260, seen: 7000, get: 1500 };
const pause = (ms) => new Promise((ok) => { if (!T.show) { ok(); return; } T.show.ms = setTimeout(ok, ms); T.show.ok = ok; });
/** only: the uids of the matches to be seen again out of the table ('장면 보기', '새 경기 보기'); none: the evening. */
function startShow(only = null) {
  T.show = { met: new Set(), only, now: null, rows: [], my: null, film: null, scenes: [], came: !!only || !T.app.profiles, ms: 0, ok: null };
  const me = T.show; runShow(me).catch((err) => { console.error('[day] show', err); endShow(me); });
}
function endShow(me = T.show) {
  if (!me || T.show !== me) return;
  clearTimeout(me.ms); T.show = null; endFilm(me);
  if (T.wait) T.wait = 'long';      // the others are not there yet: the lab teams' table meanwhile
  if (T.root && T.root.isConnected && T.mode === 'table') { draw(); T.root.scrollTop = me.top || 0; }      // (where the finger was)
}
const scoreOf = (goals) => [true, false].map((mine) => goals.filter((g) => g.mine === mine).length);
async function runShow(me) {
  const on = () => T.show === me && T.root && T.root.isConnected && T.mode === 'table', b = R.dayBoard(T.d), t0 = performance.now();
  const plan = () => {
    const rows = tableOf(T.d), my = rows.find((r) => r.me); me.rows = rows.filter((r) => !r.me && (!me.only || me.only.includes(r.uid))); me.my = my;
    return me.only ? me.rows : matchesToShow(b, my, rows, storyOf(T.d, rows).best);
  };
  await pause(me.only ? 0 : SHOW.open);
  let list = [], film = null, wait = 0;
  const got = () => { if (!film) film = list.length ? filmOf(me, b, list) : Promise.resolve(null); return film; };
  while (on()) {
    list = plan();
    if (me.came) got();      // (everybody is there, so the matches are known: the picture is got ready behind the results)
    const rest = me.rows.filter((r) => !list.includes(r) && !me.met.has(r.uid)).sort((x, y) => Number(!x.lab) - Number(!y.lab));
    if (rest.length) {
      const r = rest[0]; me.met.add(r.uid); me.now = { r, score: R.meet(b, me.my.p, r.p) }; sfx('tick'); step(b);
      await pause(Math.max(SHOW.least, Math.min(SHOW.most, SHOW.all / (rest.length + me.met.size - 1)))); continue;
    }
    if (me.came || wait >= SHOW.late) break;
    step(b); await pause(100); wait += 100;
  }
  if (!on()) return;
  const all = me.only ? list : plan(); if (!film) list = all;
  const reel = await Promise.race([got(), new Promise((ok) => { setTimeout(() => ok(null), Math.max(SHOW.get, 4000 - (performance.now() - t0))); })]), scenes = me.scenes;
  for (const [i, f] of scenes.entries()) {
    if (!on()) return;
    const last = i === scenes.length - 1 ? 1 : 0, goal = f.m.kind === 'goal', home = f.m.side === 'home', score = scoreOf(f.m.before);
    me.now = { r: f.r, score, minute: f.m.minute, line: f.m.line, ours: home, live: true, best: !!last && !me.only };
    let come = () => {}; const there = new Promise((ok) => { come = ok; });
    me.seen = (kind) => {
      if (!on() || me.now.r !== f.r || me.now.word) return;
      if (goal) { score[home ? 0 : 1] += 1; me.now.hit = true; sfx(home ? 'place' : 'tick'); }
      me.now.word = f.m.word; me.now.good = home === goal; step(b); come(kind);
    };
    if (reel) {
      if (i) reel.change(rivalOf(b, f.r), f.m.before);
      me.film.box.classList.add('is-on'); me.run = reel.play([f.m]);
      const n = scenes[i + 1]; if (n) reel.ahead([n.m], { seed: seedOf(b, me.my, n.r), inside: SHOW.runs[i + 1 === scenes.length - 1 ? 1 : 0], away: rivalOf(b, n.r) });
    }
    step(b);
    await Promise.race([there, new Promise((ok) => { setTimeout(ok, reel ? SHOW.seen : 300); })]);
    if (!on()) return;
    me.seen(f.m.kind);        // (without a picture it is told all the same)
    await pause(goal ? SHOW.joy[last] : SHOW.held);
    // the goals that fell after this one
    const more = goal ? f.m.goals.slice(f.m.before.length + 1) : [];
    for (const x of more) { if (!on()) return; score[x.mine ? 0 : 1] += 1; me.now.minute = x.minute; me.now.word = x.mine ? '내 골이 더 나왔어요' : '상대 골이 더 나왔어요'; me.now.good = x.mine; me.now.line = -1; sfx('tick'); step(b); await pause(Math.min(SHOW.more[0], SHOW.more[1] / more.length)); }
    if (!on()) return;
    me.met.add(f.r.uid); me.now = { ...me.now, live: false, end: true }; step(b); sfx(score[0] > score[1] ? 'reveal' : 'tick');
    await pause(Math.max(400, SHOW.why[last] - (last ? 0 : Math.min(400, 100 * more.length))));
    if (!last && reel && on()) { reel.show.cut(performance.now() + SHOW.blade); await pause(SHOW.blade); if (!on()) return; if (reel.next) reel.next(); await me.run; }
  }
  if (on()) endShow(me);
}
/** Of two seeds nobody hears: the same moment looks the same whenever it is shown. */
const seedOf = (b, my, r) => hashStr(`${b.d}|${my.p}|${r.p}`);
const rivalOf = (b, r) => { const kit = R.kitLab(b, r); return { name: r.name, ...R.squadOf(b, r.p), lab: kit, color: LAB[kit].color }; };
/** The moments of the matches in `list` (me.scenes) and the picture they are played in, made ready under the pitch; null where nothing can be drawn. */
async function filmOf(me, b, list) {
  const told = []; me.scenes = list.slice().reverse().map((r) => ({ r, m: momentOf(b, me.my, r, told) })).reverse();     // (the match of the day chooses first)
  const at = T.root.querySelector('#td-stage'), first = me.scenes[0];
  if (typeof document.createElement !== 'function' || !at || typeof at.append !== 'function') return null;
  const box = document.createElement('div'); box.className = 'td-film'; at.append(box); me.film = { box };
  try {
    // (the crowd wears the colours of the last one, the match of the day)
    const tall = at.clientWidth < 500 ? 66 : at.clientHeight < 420 ? 62 : 84;
    const reel = me.film.reel = createReel({ box, home: { name: '나', ...R.squadOf(b, me.my.p), lab: '' }, away: rivalOf(b, list[list.length - 1]), venue: 'night', sfx, reduced: () => false, short: { man: tall, seen: (kind) => { if (me.seen) me.seen(kind); } } });
    if (!reel) { box.remove(); return null; }
    reel.change(rivalOf(b, first.r), first.m.before);
    return await reel.warm([first.m], { seed: seedOf(b, me.my, first.r), inside: SHOW.runs[me.scenes.length === 1 ? 1 : 0] }) ? reel : null;
  } catch (err) { console.error('[day] film', err); return null; }
}
function endFilm(me) {
  const f = me.film; me.film = null; if (!f) return;
  if (f.reel) { try { f.reel.destroy(); } catch { /* gone */ } }
  f.box.remove();
}
const kitDot = (c) => `<i class="tv-kit" style="background:${c}"></i>`;
/** Who against whom, the score, the minute; at the end whose it was. */
function boardHTML(b) {
  const n = T.show.now;
  if (!n) return `<p class="tv-lead">${T.show.only ? '경기 장면' : '내 팀, 경기 나가요'}</p>`;
  const [g, h] = n.score, res = Math.sign(g - h), done = !n.live, word = n.end ? ['졌어요', '비겼어요', '이겼어요'][res + 1] : n.live ? `${n.minute}분` : ['패', '무', '승'][res + 1];
  return `<p class="tv-score${done && res ? (res > 0 ? ' is-won' : ' is-lost') : ''}"><span class="tv-side${n.live && n.ours ? ' is-on' : ''}">${kitDot('#f7f7f2')}<b>나</b></span><b class="num${n.hit ? ' is-hit' : ''}">${g} : ${h}</b><span class="tv-side is-opp${n.live && !n.ours ? ' is-on' : ''}"><b>${esc(n.r.name)}</b>${kitDot(LAB[R.kitLab(b, n.r)].color)}</span></p>
    <p class="tv-min">${n.best ? '<em>오늘의 경기</em> · ' : ''}${word}</p>`;
}
/** My lines against those that stand opposite, and what the moment says of them. */
function whyHTML(b) {
  const { now: n, my } = T.show;
  if (!n || !my) return '';
  const l = my.v ? `<dl class="tv-lines">${LINES.map((k, i) => { const x = my.v[i], y = n.r.v[FACES[i]]; return `<div class="${x > y ? 'is-up' : x < y ? 'is-down' : ''}${n.live && n.line === i ? ' is-now' : ''}"><dt>${k}</dt><dd class="num"><b>${x}</b><i style="--p:${Math.round((100 * x) / Math.max(1, x + y))}%"></i><span>${y}</span></dd></div>`; }).join('')}</dl>` : '';
  const say = n.end ? esc(my.v ? whyOf(my, n.r, n.score) : tales(b, my, n.r)[0].text) : n.live ? (n.word ? `<b${n.good ? '' : ' class="is-bad"'}>${n.word}</b>` : `<span>${n.ours ? '내 공격' : '상대 공격'}</span>`) : '&nbsp;';
  return `${l}<p class="tv-why">${say}</p>`;
}
/** Everybody's result in small, in rows of the same length. */
function allHTML(b) {
  const { rows, met, my, now, only } = T.show;
  return only ? '' : rows.map((r) => { const s = met.has(r.uid) ? R.meet(b, my.p, r.p) : null; return `<li class="${s ? (s[0] > s[1] ? 'is-won' : s[0] < s[1] ? 'is-lost' : 'is-even') : ''}${now && now.r.uid === r.uid ? ' is-now' : ''}"><b class="num">${s ? `${s[0]}:${s[1]}` : '·'}</b><small>${esc(r.name)}</small></li>`; }).join('');
}
const allIn = (n) => Math.max(4, Math.ceil(n / Math.ceil(n / 7)));
/** What stands around the picture, anew; the picture itself is left alone. */
function step(b) {
  const q = (s) => T.root.querySelector(s), set = (s, html) => { const el = q(s); if (el) el.innerHTML = html; return el; };
  set('#tv-board', boardHTML(b)); set('#tv-why', whyHTML(b));
  const all = set('#tv-all', allHTML(b)); if (all && all.style) all.style.setProperty('--n', allIn(T.show.rows.length || 4));
}
function tvHTML(b) {
  const me = T.show, g = rowOf(T.d);
  return `<h1 class="sr-only">오늘의 드래프트 경기</h1><div class="tv${me.only ? ' is-only' : ''}">
    <div class="tv-board" id="tv-board">${boardHTML(b)}</div>
    <div class="tv-stage" id="td-stage"><div class="tv-pitch">${pitchHTML(b.form, R.placed(b, g.p), { db: T.app.db, links: R.statsAt(b, g.p).links })}</div></div>
    <div class="tv-why-box" id="tv-why">${whyHTML(b)}</div>
    <ol class="tv-all" id="tv-all" aria-label="모든 결과">${allHTML(b)}</ol>
    <button type="button" class="btn btn-ghost tv-skip" id="td-skip" data-act="skip">${me.only ? '표로' : '바로 보기'}</button></div>`;
}

/* ------------------------------------------------------------------ table */

const teamIcon = (r) => (r.lab ? `<span class="td-em" aria-hidden="true">${emblemSVG(r.lab, { size: 30 })}</span>` : r.me ? myHTML(T.app, r.name, { size: 'sm' }) : avatarHTML(r.name, { size: 'sm', face: T.app.db.byId[r.face] || null }));

/** What my team brings, in numbers: '공격 45 · 중앙 55 · 수비 30'. */
const mineText = (r) => (r.v ? LINES.map((k, i) => `${k} ${r.v[i]}`).join(' · ') : `공격 ${Math.round(r.str.atk)} · 수비 ${Math.round(r.str.def)}`);
/** A row; `low`: in the lower half, where neither place nor points are told but my own points. tale: what our match was like. */
function rowHTML(b, r, me, low = false, tale = '') {
  const s = me && !r.me ? R.meet(b, me.p, r.p) : null;
  const won = !s ? '' : s[0] > s[1] ? ' is-won' : s[0] < s[1] ? ' is-lost' : ' is-even', pts = !low || r.me;
  return `<li><button type="button" class="td-row${r.me ? ' is-me' : r.lab ? ' is-lab' : ''}${low ? ' is-low' : ''}" data-act="team" data-uid="${esc(r.uid)}">
    <span class="td-k num">${low ? '' : `${r.k}<span class="sr-only">위</span>`}</span>${teamIcon(r)}
    <span class="td-nm"><b>${esc(r.name)}${r.lab ? ' <i>컴퓨터</i>' : ''}</b><small>${esc(r.me ? mineText(r) : tale)}</small></span>
    <span class="td-vs num${won}">${s ? `<span class="sr-only">나와의 경기 </span>${s[0]} : ${s[1]}` : ''}</span>
    <span class="td-gd num">${pts ? `<span class="sr-only">골득실 </span>${r.gd > 0 ? `+${r.gd}` : r.gd < 0 ? `−${-r.gd}` : 0}` : ''}</span>
    <span class="td-pt num">${pts ? `<b>${r.pts}</b><span class="sr-only">점</span>` : ''}</span>
  </button></li>`;
}
/** Which rows a long table shows: of the upper half the first three and two on each side of me, below it me alone; everything when that is nearly all. */
export function shownRows(rows, all = false) {
  const { up, low } = halves(rows);
  if (all || rows.length <= 9) return { up, low };
  const at = up.findIndex((r) => r.me), want = new Set([0, 1, 2, ...(at < 0 ? [3, 4] : [at - 2, at - 1, at, at + 1, at + 2])]);
  return { up: up.filter((r, i) => want.has(i)), low: low.filter((r) => r.me) };
}
/** The upper half in its places, the others under a line of their own, by name. */
function listHTML(b, rows, me, lines = null, all = true) {
  const { up, low } = shownRows(rows, all), full = halves(rows).up, tale = (r) => (lines && lines.has(r.uid) ? lines.get(r.uid).text : r.lab ? r.way : ''), out = [];
  up.forEach((r, i) => { if (i && full.indexOf(r) !== full.indexOf(up[i - 1]) + 1) out.push('<li class="td-gap" aria-hidden="true">···</li>'); out.push(rowHTML(b, r, me, false, tale(r))); });
  if (low.length) out.push('<li class="td-gap is-low">함께한 팀</li>', ...low.map((r) => rowHTML(b, r, me, true, tale(r))));
  return out.join('');
}

function tableHTML() {
  const b = R.dayBoard(T.d), g = rowOf(T.d), st = status(), today = T.d === st.d;
  const head = headHTML(today ? '오늘의 드래프트' : T.d === st.d - 1 ? '어제의 드래프트' : `${R.dayText(T.d)} 드래프트`, 'DAILY DRAFT');
  if (!g || !R.reads(T.d, g.s)) return `${head}<p class="td-say">판이 바뀌어서 이 표는 볼 수 없어요</p><p><button type="button" class="btn btn-primary" data-act="open">오늘의 드래프트</button></p>`;
  if (T.show) return tvHTML(b);
  const rows = tableOf(T.d), me = rows.find((r) => r.me), final = nowMs() >= R.dayClose(T.d), blank = T.wait === true;
  const { lines, best } = storyOf(T.d, rows), shown = shownRows(rows, T.all), some = shown.up.length + shown.low.length < rows.length;
  const tail = T.wait ? (blank ? '' : '다른 팀을 불러와요') : !T.rows ? '지금은 연구실 팀과만 견줘요' : g.late ? '나중에 한 것은 나만 봐요' : final ? '최종 순위' : today ? '내일 0시에 최종 순위와 새 카드' : '곧 최종 순위';
  const again = st.state !== 'done', next = R.twistOf(st.d + 1), why = g.late ? '' : R.hasLines(T.d) ? weakest(b, rows) : lesson(rows);
  const [x, y] = best ? R.meet(b, me.p, best.p) : [0, 0], later = blank ? '' : laterText(T.d, rows);
  return `${head}${T.awTop ? awayPart() : ''}
    <div class="td-res">
      <section class="td-mine" aria-label="내 팀">
        <div class="td-mine-tx"><p class="td-word" role="status">${wordHTML(blank ? '순위를 불러와요' : headline(rows, !!g.late))}</p>
          <p class="td-sub">${blank ? '&nbsp;' : `${rows.length}팀${why ? ` · <span>${esc(why)}</span>` : ''}`}</p>
          ${later ? `<p class="td-say">${later}</p>${isStill() || !newRows(T.d, rows).length ? '' : '<button type="button" class="btn btn-ghost btn-sm td-new" data-act="new">새 경기 보기</button>'}` : ''}
          ${blank || !best ? '' : `<button type="button" class="td-best" data-act="team" data-uid="${esc(best.uid)}"><small>${today ? '오늘의 경기' : '그날의 경기'}</small><span><b class="num">${x} : ${y}</b> ${esc(best.name)}</span><small>${esc(lines.get(best.uid).text)}</small></button>`}</div>
        <div class="td-mine-pitch">${pitchHTML(b.form, me.ids, { db: T.app.db, links: me.stats.links })}</div>
      </section>
      <section class="td-tb" aria-label="순위"${blank ? ' aria-busy="true"' : ''}>
        <p class="td-cols" aria-hidden="true"><span>팀</span><span>나와</span><span>골득실</span><span>승점</span></p>
        <ol class="td-rows${blank ? ' is-wait' : ''}">${blank ? rows.map(() => '<li class="td-blank"></li>').join('') : listHTML(b, rows, me, lines, T.all)}</ol>
        ${!blank && some ? `<button type="button" class="btn btn-ghost btn-sm" data-act="all">${rows.length}팀 모두 보기</button>` : ''}
        ${tail ? `<p class="td-sub td-tail">${tail}</p>` : ''}
        ${today && !again ? `<p class="td-rule">${next.id === 'free' ? '<b>내일은 조건 없이 자유롭게 골라요</b>' : `<span>내일의 조건</span> <b>${esc(next.text)}</b>`}</p>` : ''}
        <p class="td-btns">${again ? `<button type="button" class="btn btn-primary" data-act="start" data-d="${st.d}">${st.state === 'run' ? `오늘 것 이어서 ${st.at} / ${R.ROUNDS}` : '오늘 것 하기'}</button>` : '<button type="button" class="btn btn-primary" data-act="home">로비로</button>'}
          <button type="button" class="btn btn-ghost" data-act="open">지난 7일</button></p>
      </section>
    </div>${T.awTop ? '' : awayPart()}`;
}

/** Our matches of the last seven days up to day d: '최근 맞대결 2승 1무', '' with fewer than two. Read from the list that is there already. */
function lately(uid, d) {
  const them = Array.isArray(T.rows) ? T.rows.find((r) => r && r.uid === uid) : null;
  if (!them) return '';
  let n = 0; const c = [0, 0, 0];
  for (const x of Array.isArray(them.got) ? them.got : []) {
    const g = x && x.d <= d && R.reads(x.d, x.s) ? rowOf(x.d) : null;
    if (!g || g.late || !R.reads(x.d, g.s) || !R.isTeam(R.dayBoard(x.d), x.p)) continue;
    const [a, z] = R.meet(R.dayBoard(x.d), g.p, x.p); n += 1; c[a > z ? 0 : a === z ? 1 : 2] += 1;
  }
  return n > 1 ? `최근 맞대결 ${['승', '무', '패'].map((w, i) => (c[i] ? `${c[i]}${w}` : '')).filter(Boolean).join(' ')}` : '';
}
/** One team near: its seven, and our match. */
function showTeam(uid) {
  const b = R.dayBoard(T.d), rows = tableOf(T.d), r = rows.find((x) => x.uid === uid), me = rows.find((x) => x.me);
  if (!r || !me) return;
  const m = r.me ? null : R.meeting(b, me.p, r.p), k = m && !me.v ? duels(me, r, m.score) : null, same = m ? sameCards(me.p, r.p) : 0;
  const goals = (mine) => m.goals.filter((x) => x.mine === mine).map((x) => `<li><b class="num">${x.minute}분</b> ${esc(x.name)}</li>`).join('');
  const pair = (l, w, [x, y]) => `<div><dt>${l}</dt><dd class="num${x > y ? ' is-up' : ''}">${x}</dd><dd class="num${y > x ? ' is-up' : ''}">${y}</dd><dt>${w}</dt></div>`;
  // under the lines: mine and the one that stands against it, face to face, and what they say together
  const face = () => { const l = duel(me.v, r.v); return `<dl class="td-duel is-lines">${LINES.map((x, i) => `<div class="${l[i] > 0 ? 'is-won' : l[i] < 0 ? 'is-lost' : ''}"><dt>내 ${x}</dt><dd class="num${l[i] > 0 ? ' is-up' : ''}">${me.v[i]}</dd><dd class="num${l[i] < 0 ? ' is-up' : ''}">${r.v[FACES[i]]}</dd><dt>상대 ${LINES[FACES[i]]}</dt></div>`).join('')}</dl><p class="td-say">${esc(whyOf(me, r, m.score))}</p>`; };
  const door = r.lab || r.me ? null : awayDoor(T.app, r.uid);     // what is drawn here is his team of that day; the match is against his best seven, and the button says so
  const film = !!m && !isStill() && me.p !== r.p;
  sfx('click');
  const answer = T.app.dialog({
    title: r.lab ? `${r.name} · 컴퓨터` : r.name,
    body: `<div class="td-team">${m ? `<p class="td-score${m.score[0] > m.score[1] ? ' is-won' : m.score[0] < m.score[1] ? ' is-lost' : ''}"><span>나</span><b class="num">${m.score[0]} : ${m.score[1]}</b><span>${esc(r.name)}</span></p>
      ${m.goals.length ? `<div class="td-goals"><ul aria-label="내 골">${goals(true)}</ul><ul aria-label="상대 골">${goals(false)}</ul></div>` : ''}
      ${k ? `<dl class="td-duel">${pair('내 공격', '상대 수비', k.atk)}${pair('내 수비', '상대 공격', k.def)}</dl>
      <p class="td-say">${esc(k.word)}</p>` : face()}
      <p class="td-sub">${[lately(r.uid, T.d), same ? `같은 카드 ${same}장` : '다른 카드 일곱 장', r.v ? planWord(r.v) : r.lab ? esc(r.way) : ''].filter(Boolean).join(' · ')}</p>`
    : r.v ? `<p class="td-sub">${LINES.map((x, i) => `${x} <b class="num">${r.v[i]}</b>`).join(' · ')} · 케미 <b class="num">${esc(r.stats.chem)}</b></p>` : `<p class="td-sub">공격 <b class="num">${Math.round(r.str.atk)}</b> · 수비 <b class="num">${Math.round(r.str.def)}</b> · 케미 <b class="num">${esc(r.stats.chem)}</b></p>`}
      <div class="td-team-pitch">${pitchHTML(b.form, r.ids, { db: T.app.db, links: r.stats.links })}</div>${door ? `<p class="td-sub">베스트 VII 경기력 나 <b class="num">${door.mine}</b> · 상대 <b class="num">${door.theirs}</b></p>` : ''}</div>`,
    actions: [{ label: '닫기', kind: door || film ? 'ghost' : 'primary', value: true }, ...(film ? [{ label: '장면 보기', kind: door ? 'ghost' : 'primary', value: 'scene' }] : []), ...(door ? [{ label: '베스트 VII로 한 판', kind: 'primary', value: 'play' }] : [])],
  });
  Promise.resolve(answer).then((v) => { if (v === 'play') play(r.uid); else if (v === 'scene' && T.root && T.mode === 'table' && !T.show) again([r.uid]); });
}

/** One or two matches of the open table once more, a moment each; then the table again. */
function again(uids) { const top = T.root.scrollTop; startShow(uids); T.show.top = top; draw(); T.root.scrollTop = 0; }
const play = (uid, btn = null) => playAway(T.app, uid, { from: 'day', btn }).catch((err) => console.error('[day] away', err));

/* ------------------------------------------------------------------ going about */

function draw(next = false) {
  if (!T.root || !T.root.isConnected) return;
  const had = T.root.contains(document.activeElement) && document.activeElement !== T.root, top = T.root.scrollTop, was = T.root.dataset.td;
  T.root.dataset.td = T.mode;
  T.root.innerHTML = `<div class="wrap mt-wrap td td-${T.mode}${next && !isStill() ? ' is-next-round' : ''}">${T.mode === 'pick' ? pickHTML() : T.mode === 'table' ? tableHTML() : openHTML()}</div>`;
  T.root.scrollTop = was === T.mode ? top : 0;
  const to = T.mode === 'pick' ? T.root.querySelector('#td-hand [data-k]:not(:disabled)') : had ? T.root : null;
  if (to) { try { to.focus({ preventScroll: true }); } catch { /* the page has it */ } }
  lookAway();
}

/** 0 o'clock passed with the screen open (or the table of the day before became final): drawn anew. A draft under way is let be, it still counts for its day for ten minutes. */
function turned() {
  const t = R.dayTurn(nowMs());
  if (t === T.turn) return false;
  T.turn = t;
  if (T.mode === 'pick' || T.show) return false;
  if (T.mode === 'table') openTable(T.d); else openFirst();
  return true;
}
function openFirst() {
  const st = status(), day = T.app.save.day;
  stopShow();
  if (day && !day.met) { day.met = 1; T.app.commit(); }
  T.mode = 'open'; T.d = st.d; T.sel = -1; T.all = false; T.last = st.last; askAway();
  // the last day's table is asked for together with today's; without one a count is enough
  const ask = !!st.last || (st.state === 'done' && !T.rows);
  T.wait = ask;
  draw();
  if (ask) load(st.last ? st.last.d : st.d - 1); else if (!T.rows) askCount(st.d);
}
function stopShow() { if (T.show) { const me = T.show; clearTimeout(me.ms); T.show = null; endFilm(me); } clearTimeout(T.late); }
function openTable(d, { ask = true, show = false } = {}) {
  stopShow();
  T.mode = 'table'; T.d = d; T.sel = -1; T.all = false;
  T.wait = true; askAway(true, show);
  if (show && !isStill()) startShow();
  draw();
  if (ask) load(Math.min(d, status().d - 1));
}
function openPick(d) {
  takeNewest(T.app);
  const why = R.whyNot(T.app.save, d, nowMs());
  if (why) { sfx('error'); T.app.toast(why, { kind: 'info', icon: 'info' }); if (rowOf(d)) openTable(d); else openFirst(); return; }
  const was = T.app.save.day && T.app.save.day.run, had = was ? JSON.stringify(was) : '', old = !!was && was.d === d && !!was.p && was.s !== R.stampOf(d);
  const run = R.beginDay(T.app.save, d, nowMs());
  if (!run) { openFirst(); return; }
  if (JSON.stringify(run) !== had) T.app.commit();
  // (begun on a page of before the lines: its picks went by other rules)
  if (old) T.app.toast('새 규칙이라 처음부터 골라요', { kind: 'info', icon: 'info' });
  stopShow();
  T.mode = 'pick'; T.d = d; T.sel = -1;
  draw(true);
}

/** A card pressed: the first press looks at it, the second one takes it (not the second half of a double press; keys, `hand` false, are never that). */
function press(k, hand) {
  const t = performance.now();
  if (hand && t < T.quietTo) return;
  if (T.sel !== k) { look(k); return; }
  if (hand && t - T.selAt < 260) return;
  take();
}

function onClick(e) {
  const app = T.app;
  if (e.isTrusted && app.recentlyClosed && app.recentlyClosed()) return;
  const b = e.target.closest('button');
  if (!b || !T.root.contains(b) || b.disabled) return;
  if (b.dataset.k !== undefined && T.mode === 'pick') { press(Number(b.dataset.k), e.isTrusted && e.detail > 0); return; }
  const d = Number(b.dataset.d);
  if (b.dataset.act !== 'home' && turned()) return;      // the page slept over midnight: first the new day, then the press
  switch (b.dataset.act) {
    case 'home': if (Date.now() - T.born < 450) break; sfx('click'); app.go('lobby'); break;     // (the second of two quick presses that left a 한 판: its back button stood in the same place)
    case 'start': sfx('click'); openPick(d); break;
    case 'table': sfx('click'); openTable(d); break;
    case 'open': sfx('click'); openFirst(); break;
    case 'take': if (!(e.isTrusted && performance.now() < T.quietTo)) take(); break;
    case 'all': sfx('click'); T.all = true; draw(); break;
    case 'skip': if (!(e.isTrusted && performance.now() < T.quietTo)) endShow(); break;
    case 'rules': showRules(); break;
    case 'new': { const l = newRows(T.d, tableOf(T.d)); if (l.length && !T.show) again(l.map((r) => r.uid)); break; }
    case 'past': sfx('click'); T.past = true; draw(); break;
    case 'away-play': play(b.dataset.uid, b); break;
    case 'away-who': sfx('click'); app.go('profile', { uid: b.dataset.uid, from: 'day' }); break;
    case 'away-all': sfx('click'); T.awAll = true; draw(); break;
    case 'team': if (!T.show) showTeam(b.dataset.uid); break;
    default: break;
  }
}
/** 1 to 4 press the cards, wherever the focus is. */
function onKey(e) {
  if (T.mode !== 'pick' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || !/^[1-4]$/.test(e.key)) return;
  const el = T.root.querySelector(`#td-hand [data-k="${Number(e.key) - 1}"]`);
  if (!el) return;
  e.preventDefault();
  if (el.disabled) { sfx('error'); return; }
  el.focus({ preventScroll: true });
  press(Number(el.dataset.k), false);
}

export const dayView = {
  id: 'day',
  render(root, params, app) {
    root.classList.add('mt-view');
    Object.assign(T, { root, app, gen: T.gen + 1, sel: -1, all: false, wait: false, rows: null, stale: false, count: null, last: null, past: false, awAll: false, awTop: false, later: new Map(), born: (params || {}).mode === 'away' ? Date.now() : -Infinity });
    stopShow();
    root.onclick = onClick; root.onkeydown = onKey; root.onscroll = lookAway;
    T.turn = R.dayTurn(nowMs());
    clearInterval(T.tick); T.tick = setInterval(() => { if (T.root && !document.hidden) turned(); }, 15000);
    const st = status(), p = params || {};
    // drawn again (another window's save, a new day): where it stood
    if (p.mode === 'pick' && app.save.day && app.save.day.run && app.save.day.run.d === p.d) { T.mode = 'pick'; T.d = p.d; draw(); return; }
    if (p.mode === 'table' && rowOf(p.d)) { openTable(p.d); return; }
    // (mode 'away': back from a 한 판, whose rows stand on the first screen and under the table, not beside a draft)
    if (p.mode !== 'open' && p.mode !== 'away' && st.state === 'run') { openPick(st.d); return; }
    if (p.mode !== 'open' && st.state === 'done' && !st.last) { openTable(st.d); if (p.down) down(); return; }
    openFirst(); if (p.down) down();
  },
  /** What app.js keeps when it draws the screen again. */
  place: () => ({ mode: T.mode, d: T.d }),
  leave() { stopShow(); T.gen += 1; T.root = null; clearInterval(T.tick); T.tick = 0; },
};
