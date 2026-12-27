// away.js - 한 판: the ways into a match by hand against the best seven of somebody who is not there, and what they did against mine. The rules and what is kept are
// away-data.js, the asking profile.js rivals(), the match live.js; the rows stand on the 오늘의 드래프트 screen (day.js), the word about them in the lobby (lobby.js).
//
// - Nobody is asked to come: a result waits on the screen, with a word on the lobby's button until it was seen once. No list of the absent, no count of days.
// - Whom this browser has hidden is in none of it. Without a best seven of my own, without a connection or with nobody else in the game there is no section at all.
// - A name is whatever its account says: one that wears mine, a friend's or another row's has its friend code beside it (world.js doubtful).

import * as L from './logic.js';
import * as G from './league.js';
import { esc } from './components.js';
import { accountHTML } from './avatar.js';
import { codedName, friendCode } from './profile.js';
import { friendLabel, takeNewest } from './hub.js';
import { doubtful, hiddenAccounts } from './world.js';
import { playedElsewhere } from './live.js';
import { betweenUs, lostLast, newAwayOf, newsText, recordText, sawAway } from './away-data.js';

/** The rows shown at first, and with "다른 팀 보기". */
export const ROWS = 3;
export const ROWS_MAX = 10;
/** The lobby asks again after this; without an answer after the shorter one. */
export const LOBBY_MS = 600000;
const RETRY_MS = 20000;
/** At the start of a match the other's newest seven are asked for, but not waited for longer. */
const WAIT_MS = 2500;

// at = when the last answer came (null: none yet), tried = the last question, told = news that was shown here (uid -> its text): it stays for this visit of the game
const A = { rows: [], me: '', at: null, tried: -Infinity, ask: null, told: new Map(), busy: false };
/** For tests: as a page that has just been opened. */
export function resetAway() { Object.assign(A, { rows: [], me: '', at: null, tried: -Infinity, ask: null, busy: false }); A.told.clear(); }

const clock = () => Date.now();
const myTeam = (app) => { try { return G.bestXITeam(app.save); } catch (err) { console.error('[away]', err); return null; } };
const teamOf = (p) => { try { return p && p.xi ? G.xiTeam(p.xi) : null; } catch (err) { return null; } };
const plain = (p) => p.name || `플레이어 ${friendCode(p.uid)}`;

/** Asks who played against me and who was here last. Resolves true with an answer; what was known stays without one. */
export function loadAway(app, { fresh = false } = {}) {
  const ps = app.profiles;
  if (!myTeam(app) || !ps || typeof ps.rivals !== 'function') return Promise.resolve(false);
  if (A.ask) return A.ask;
  A.tried = clock();
  A.ask = (async () => {
    try {
      const r = await ps.rivals({ fresh });
      if (!r || !r.ok) return false;
      A.rows = r.rows; A.me = r.me; A.at = clock();
      return true;
    } catch (err) { console.warn('[away] rivals', err); return false; }
  })().finally(() => { A.ask = null; });
  return A.ask;
}

/** The rows, news first (the newest day first), then whose strength is nearest to mine: [{ uid, name, power, line, more, text, back }]. Read from the last answer. */
export function awayRows(app) {
  const mine = myTeam(app);
  if (!mine) return [];
  const save = app.save, hidden = hiddenAccounts(), rows = [];
  for (const { p, line } of A.rows) {
    if (!p || p.uid === A.me || hidden.has(p.uid)) continue;
    const t = teamOf(p);
    if (!t) continue;
    rows.push({ uid: p.uid, p, name: L.isFriend(save, p.uid) ? friendLabel(save, p.uid) : plain(p), power: t.power, line, more: newAwayOf(save, p.uid, line) });
  }
  const two = doubtful(rows.map((r) => ({ uid: r.uid, name: r.name })), save, A.me);
  for (const r of rows) {
    if (two.has(r.uid)) r.name = codedName(r.name, r.uid);
    const card = r.line && r.line.card && app.db.byId[r.line.card], news = r.more ? newsText(r.line, r.more, `${r.name} 님`, card ? card.name : '') : '';
    r.told = news || A.told.get(r.uid) || '';
    const all = r.told ? null : betweenUs(save, r.uid, r.line);
    r.text = r.told || (all ? `맞대결 ${recordText(all)}` : '');
    r.back = !!r.told && lostLast(r.line);
  }
  const near = (r) => Math.abs(r.power - mine.power);
  return rows.sort((a, b) => Number(!!b.told) - Number(!!a.told) || (a.told ? b.line.d - a.line.d : 0) || near(a) - near(b) || (a.uid < b.uid ? -1 : 1)).slice(0, ROWS_MAX);
}
/** Somebody played against my seven, and I have not read it yet. */
export const awayNews = (app) => awayRows(app).some((r) => r.more);

/** "1 : 0", "내 팀" and "1승 1무 3패" stay on one line. */
const whole = (t) => t.replace(/ : /g, '&nbsp;:&nbsp;').replace(/내 팀 /g, '내&nbsp;팀 ').replace(/(\d[승무]) (?=\d)/g, '$1&nbsp;');
/** How many rows stand there before the button is pressed: three, but one in a low window with news, which stands over the day's draft there. */
const few = (rows) => (rows.some((r) => r.told) && typeof window !== 'undefined' && window.innerHeight < 600 ? 1 : ROWS);
/** The section of the 오늘의 드래프트 screen, '' where there is nobody. all = every row. */
export function awayHTML(app, all = false) {
  const rows = awayRows(app), mine = myTeam(app);
  if (!rows.length || !mine) return '';
  const n = all ? ROWS_MAX : few(rows), more = rows.slice(n).filter((r) => r.more).length;
  // one frame, not three: on whom there is to answer, else on the first news
  const lit = rows.some((r) => r.back) ? (r) => r.back : (r) => r.told && r === rows[0];
  const row = (r) => `<li class="td-row aw-row${r.told ? ' is-news' : ''}${r.back ? ' is-back' : ''}${lit(r) ? ' is-lit' : ''}">${accountHTML(r.uid, r.name)}
      <button type="button" class="aw-who" data-act="away-who" data-uid="${esc(r.uid)}"><b>${esc(r.name)}</b><small>경기력 나 <span class="num">${esc(mine.power)}</span> · 상대 <span class="num">${esc(r.power)}</span></small>${r.text ? `<span class="aw-say">${whole(esc(r.text))}</span>` : ''}</button>
      <button type="button" class="btn ${r.back ? 'btn-primary' : 'btn-ghost'} btn-sm" data-act="away-play" data-uid="${esc(r.uid)}">${r.back ? '되갚기' : '한 판'}<span class="sr-only"> ${esc(r.name)}</span></button></li>`;
  const news = rows.slice(0, n).some((r) => r.told);
  return `<section class="mt-sec aw" aria-labelledby="aw-h"><div class="sec-head mt-sec-head"><h2 id="aw-h">한 판</h2><span class="en">MATCH</span></div>
    <p class="td-sub">${news ? '없는 동안 컴퓨터가 내 팀을 움직였어요' : '다른 사람의 베스트 VII와 직접 하는 경기'}</p>
    <ul class="aw-rows">${rows.slice(0, n).map(row).join('')}</ul>
    ${rows.length > n ? `<button type="button" class="btn btn-ghost btn-sm aw-more" data-act="away-all">${more ? `새 소식 ${more}개 더 보기` : '다른 팀 보기'}</button>` : ''}</section>`;
}
/** The rows on the screen have been seen: their news is told once. Stored with the save. */
export function sawRows(app, all = false) {
  const all10 = awayRows(app), rows = all10.slice(0, all ? ROWS_MAX : few(all10)).filter((r) => r.more);
  if (!rows.length) return;
  for (const r of rows) A.told.set(r.uid, r.text);
  takeNewest(app);
  let news = false;
  for (const r of rows) news = sawAway(app.save, r.uid, r.line) || news;
  if (news) app.commit();
}

/** The lobby, once a second: asks where that is due. done() = something may have to be drawn anew. */
export function lobbyAway(app, done) {
  const t = clock();
  if (A.ask || (A.at !== null && t - A.at < LOBBY_MS) || t - A.tried < RETRY_MS || (typeof document !== 'undefined' && document.hidden) || !myTeam(app)) return;
  const had = awayNews(app);
  loadAway(app).then((ok) => { if (ok && awayNews(app) !== had) done(); });
}

const later = (ms) => new Promise((r) => { setTimeout(() => r(null), ms); });
/**
 * A match against the seven of `uid`, straight to the pitch. from = the screen it goes back to (live.js awayBack). xi = their seven as far as they are known.
 * btn = the button that was pressed: it says so while the other's seven are on their way. Resolves true when the match screen has it.
 */
export async function playAway(app, uid, { from = '', name = '', xi = null, btn = null } = {}) {
  if (A.busy) return false;
  A.busy = true;
  const said = btn ? btn.innerHTML : '', slow = btn ? setTimeout(() => { btn.setAttribute('aria-busy', 'true'); btn.textContent = '여는 중'; }, 200) : 0;
  const no = (text) => { try { app.sfx('error'); } catch (err) { /* no sound */ } app.toast(text, { kind: 'info', icon: 'info' }); return false; };
  try {
    const at = app.viewId;
    takeNewest(app);
    if (playedElsewhere()) return no('다른 탭에서 진행 중인 경기');
    if (!myTeam(app)) return no('베스트 VII가 아직 없어요. 카드를 7장 모아 주세요');
    const ps = app.profiles, known = ps && typeof ps.peek === 'function' ? ps.peek(uid) : undefined;
    const r = ps && typeof ps.get === 'function' ? await Promise.race([ps.get(uid, { fresh: true }).catch(() => null), later(WAIT_MS)]) : null;
    if (app.viewId !== at) return false;   // he went somewhere else meanwhile
    const p = r && r.ok ? r.profile : known, seven = r && r.ok ? (p && p.xi) || null : (p && p.xi) || xi;
    if (!seven || !teamOf({ xi: seven })) return no('상대의 베스트 VII가 아직 없어요');
    const row = awayRows(app).find((x) => x.uid === uid);
    const friend = { uid, name: name || (row ? row.name : L.isFriend(app.save, uid) || !p ? friendLabel(app.save, uid) : plain(p)), xi: seven };
    const h = G.handFriendly(app.save, G.BESTXI_AT, friend);
    if (!h.ok) return no(h.reason);
    A.told.delete(uid);   // what they did is answered: from now on 맞대결 says how it stands
    try { app.sfx('click'); } catch (err) { /* no sound */ }
    app.go('live', { hand: true, at: G.BESTXI_AT, friend, from });
    return true;
  } finally {
    A.busy = false; clearTimeout(slow);
    if (btn && btn.getAttribute('aria-busy')) { btn.removeAttribute('aria-busy'); btn.innerHTML = said; }
  }
}

/** What a side door needs: { mine, theirs } (the strength of the two sevens), or null where there is no match to be had (hidden, me, no seven on one side). */
export function awayDoor(app, uid) {
  try {
    const ps = app.profiles, p = ps && typeof ps.peek === 'function' ? ps.peek(uid) : null, mine = myTeam(app), theirs = teamOf(p);
    return mine && theirs && !hiddenAccounts().has(uid) && !(typeof ps.mine === 'function' && ps.mine() === uid) ? { mine: mine.power, theirs: theirs.power } : null;
  } catch (err) { return null; }
}
