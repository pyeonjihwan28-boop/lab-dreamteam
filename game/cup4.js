// 온라인 토너먼트 (the user's "4명이서 온라인으로 4강 토너먼트도 할수 있게", 2026-12-21; called 온라인 4강 토너먼트 until the
// user's "왼쪽 이름을 오른쪽으로 바꾸고 오른쪽은 제거" the same day, when the automatic one left the screen): the screen and the
// flow. cup4-net.js says what the lines and the bracket are; the matches are live.js's hand-played matches.
//
//   the host picks three accounts that are in the game now (openCup4, from the 경기장's 온라인 대전 tab) -> each is
//   asked -> when all three said yes the host draws the bracket and tells it -> everybody is in the room (view
//   'cup4') -> in every pair the first one calls the other (cupCall), the room answers by itself -> the match ->
//   both tell its result to the others -> the two winners play the 결승 the same way.
//
// 참가비 (the user's "우승 보상 넣기", 2026-12-21): the host may set a fee in game coins (CUP_FEES; 0 = none). Each of
// the four pays it on entering the room and the champion takes all four (cupPrize). No 트로피 and no record move.
// The tournament lives in this page only: a reload, or leaving the room or a match for any other screen, means leaving
// the tournament (the rival goes through by 부전승, the fee is not given back). S is null from then on, so other
// matches can be played again; a page that is closed leaves a note for the next start of the game (live.js noteLeft).

import * as L from './logic.js';
import * as G from './league.js';
import { esc, fmt } from './components.js';
import { accountHTML } from './avatar.js';
import { icon } from './art.js';
import { tabler } from './tabler.js';
import { onCup, sendCup, cupCall, callBusy, moveCoins, noteLeft, ring, RING_MS } from './live.js';
import { CUP_JOIN_MS, CUP_RIVAL_MS, CUP_CALL_DELAY_MS, ROUND_NAMES, CUP_FEES, cleanFee, cupPrize, newCupId, drawBracket, createCup, pairOf, applyRes, champion, myNext, matchOutcome, tossWinner } from './cup4-net.js';

/** The caller tries again this often while the rival's browser is still busy (the last match's screen), for this long. */
export const CUP_RETRY_MS = 3000;
export const CUP_RETRY_FOR_MS = 60000;
/** A match that never began (the line broke before the kick-off) is set up again this many times. */
export const CUP_REPLAYS = 2;
/** How many accounts the chooser shows. */
const SHOWN = 30;

const ic = (name, size = 20) => icon(name, { size });

let S = null;     // the tournament I am in: { cup, myId, busy (a match of mine is being connected or played), due, callT, rivalT, since, told, call (the match being called: live.js's `cup`) }
let J = null;     // being put together: { t, role: 'host', want: [{ uid, name, power, state }], dlg, timer } | { t, role: 'guest', host, timer }
let room = null;  // { root, app, dlg (the open question before leaving) } while the room is on the screen
let APP = null;

async function myIdOf(app) {
  try { return (await app.profiles.myId()) || null; } catch (err) { return null; }
}
function myTeam(app) {
  const t = G.practiceTeam(app.save, G.BESTXI_AT);
  return t.ok ? t.team : null;
}
const coinsOf = (app) => Math.max(0, Math.floor(Number(app.save && app.save.coins) || 0));
/** "참가비 1,000 코인 · 우승 상금 4,000 코인" or the words for none. */
function feeText(fee) {
  return fee > 0 ? `참가비 ${fmt(fee)} 코인 · 우승 상금 ${fmt(cupPrize(fee))} 코인 (네 명의 참가비)` : '참가비 없음 · 코인 변동 없음';
}
function clearTimers() {
  if (!S) return;
  clearTimeout(S.callT);
  clearTimeout(S.rivalT);
  S.callT = 0;
  S.rivalT = 0;
}

/** Whether a tournament is on or being put together in this page. */
export function cup4Busy() {
  return !!(S || J);
}

/* ------------------------------------------------------------------ putting it together */

function wantHTML() {
  const yes = J.want.filter((w) => w.state === 'yes').length;
  return `<p class="dlg-text">${esc(`세 명 모두 수락하면 대진 추첨 후 바로 시작 · 수락 ${yes} / ${J.want.length}`)}</p><p class="dlg-text">${esc(feeText(J.fee))}</p>
    <ul class="c4-want">${J.want.map((w) => `<li class="${w.state === 'yes' ? 'is-yes' : ''}">${accountHTML(w.uid, w.name, { size: 'sm' })}<b>${esc(w.name)}</b><span>${w.state === 'yes' ? '수락' : '기다리는 중'}</span></li>`).join('')}</ul>`;
}

function hostCancel(app, text) {
  if (!J || J.role !== 'host') return;
  const j = J;
  J = null;
  clearTimeout(j.timer);
  for (const w of j.want) sendCup(app, w.uid, j.t, { y: 'off' });
  try { j.dlg.close(null); } catch (err) { /* closed */ }
  if (text) app.toast(text, { kind: 'bad' });
}

async function hostBegin(app) {
  const j = J;
  J = null;
  clearTimeout(j.timer);
  const team = myTeam(app);
  const me = { id: j.myId, name: L.profileName(app.save) || '플레이어', pw: team ? team.power : 0 };
  // my own fee went meanwhile: it does not take place
  if (j.fee > coinsOf(app)) {
    for (const w of j.want) sendCup(app, w.uid, j.t, { y: 'off' });
    try { j.dlg.close(null); } catch (err) { /* closed */ }
    app.toast('코인이 부족해서 온라인 토너먼트를 시작하지 못함', { kind: 'bad' });
    return;
  }
  const ps = drawBracket([me, ...j.want.map((w) => ({ id: w.uid, name: w.name, pw: w.power }))]);
  for (const w of j.want) sendCup(app, w.uid, j.t, { y: 'go', ps, b: j.fee });
  try { j.dlg.close(null); } catch (err) { /* closed */ }
  enter(app, createCup(j.t, ps, j.myId, j.fee), j.myId);
}

/**
 * The host's part: picks = three accounts ({ uid, name, power }), fee = the 참가비. Asks them and, when all three
 * said yes, starts.
 */
async function host(app, picks, fee = 0) {
  const myId = await myIdOf(app);
  if (!myId) { app.toast('온라인에 연결된 뒤에 다시', { kind: 'bad' }); return; }
  if (cup4Busy() || callBusy(app)) { app.toast('다른 대전이 진행 중', { kind: 'bad' }); return; }
  const t = newCupId();
  J = { t, role: 'host', myId, fee: cleanFee(fee), want: picks.map((p) => ({ uid: p.uid, name: p.name, power: p.power, state: 'wait' })), dlg: null, timer: 0 };
  const j = J;
  const body = document.createElement('div');
  body.id = 'c4-want-box';
  body.innerHTML = wantHTML();
  j.body = body;
  j.dlg = app.dialog({ title: '참가자의 응답을 기다리는 중', en: 'CUP', body, actions: [{ label: '취소', kind: 'ghost', value: 'cancel' }] });
  j.dlg.then(() => { if (J === j) hostCancel(app, ''); });
  j.timer = setTimeout(() => { if (J === j) hostCancel(app, '시간 안에 모두 수락하지 않아 시작하지 못함'); }, CUP_JOIN_MS);
  const name = L.profileName(app.save);
  const sent = await Promise.all(j.want.map((w) => sendCup(app, w.uid, t, { y: 'inv', name, b: j.fee })));
  if (J === j && sent.some((ok) => !ok)) hostCancel(app, '초대를 보내지 못함 · 잠시 뒤에 다시');
}

function hostAnswer(app, from, c) {
  const w = J.want.find((x) => x.uid === from);
  if (!w || w.state !== 'wait') return;
  if (c.y === 'no') { hostCancel(app, c.why === 'busy' ? `${w.name} 님이 지금은 참가할 수 없어 취소` : c.why === 'poor' ? `${w.name} 님의 코인이 부족해 취소` : `${w.name} 님이 참가하지 않아 취소`); return; }
  w.state = 'yes';
  if (c.pw) w.power = c.pw;
  if (c.name) w.name = c.name;
  if (J.body) J.body.innerHTML = wantHTML();
  if (J.want.every((x) => x.state === 'yes')) hostBegin(app);
}

async function invited(app, from, t, c) {
  const team = myTeam(app);
  if (cup4Busy() || callBusy(app) || !team) { sendCup(app, from, t, { y: 'no', why: 'busy' }); return; }
  const name = c.name || '플레이어';
  const fee = cleanFee(c.b);
  // a fee I cannot pay: the host is told, and so am I
  if (fee > coinsOf(app)) {
    sendCup(app, from, t, { y: 'no', why: 'poor' });
    app.toast(`${name} 님의 온라인 토너먼트 초대 (참가비 ${fmt(fee)} 코인) · 코인이 부족해서 참가할 수 없음`, { kind: 'info', icon: 'info' });
    return;
  }
  // held while the question stands: a second invitation is told 'busy'
  J = { t, role: 'guest', host: from, fee, timer: 0, asking: true };
  const j = J;
  const dlg = app.dialog({
    title: `${name} 님의 온라인 토너먼트 초대`,
    en: 'CUP',
    body: `<p class="dlg-text">${esc(`네 명이 준결승과 결승을 직접 조작해서 겨루는 실시간 토너먼트 · 내 베스트 VII (경기력 ${fmt(team.power)}) 출전 · 동점이면 연장전과 승부차기 · 트로피 변동 없음`)}</p><p class="dlg-text" id="c4-inv-fee">${esc(feeText(fee))}</p>`,
    actions: [{ label: '거절', kind: 'ghost', value: false }, { label: '참가', kind: 'primary', value: true }],
  });
  const timer = setTimeout(() => { try { dlg.close(null); } catch (err) { /* closed */ } }, RING_MS);
  const quiet = ring(app, `온라인 토너먼트 초대 · ${name}`);
  j.close = () => { try { dlg.close(null); } catch (err) { /* closed */ } };
  const yes = await dlg;
  clearTimeout(timer);
  quiet();
  if (J !== j) return;   // the host took it back while the question stood
  if (yes !== true) { J = null; sendCup(app, from, t, { y: 'no', why: '' }); return; }
  j.asking = false;
  j.myId = await myIdOf(app);
  if (J !== j) return;
  if (!j.myId || !(await sendCup(app, from, t, { y: 'yes', name: L.profileName(app.save), pw: team.power }))) {
    if (J === j) J = null;
    app.toast('참가 응답을 보내지 못함', { kind: 'bad' });
    return;
  }
  if (J !== j) return;
  app.toast('참가 완료 · 다른 참가자를 기다리는 중', { kind: 'info', icon: 'info' });
  j.timer = setTimeout(() => { if (J === j) { J = null; app.toast('온라인 토너먼트가 시작되지 않음', { kind: 'bad' }); } }, CUP_JOIN_MS + 15000);
}

/** A tournament line arrived (live.js hands them over). */
function line(app, from, t, c) {
  if (!c || typeof from !== 'string') return;
  if (c.y === 'inv') { invited(app, from, t, c).catch((err) => { console.error('[cup4] invitation', err); if (J && J.t === t) J = null; }); return; }
  if (c.y === 'yes' || c.y === 'no') { if (J && J.role === 'host' && J.t === t) hostAnswer(app, from, c); return; }
  if (c.y === 'off') {
    if (J && J.role === 'guest' && J.t === t && J.host === from) {
      const j = J;
      J = null;
      clearTimeout(j.timer);
      if (j.close) j.close();
      app.toast('온라인 토너먼트가 취소됨', { kind: 'info', icon: 'info' });
    }
    return;
  }
  if (c.y === 'go') {
    if (J && J.role === 'guest' && !J.asking && J.t === t && J.host === from && c.b === J.fee && c.ps.some((p) => p.id === J.myId) && c.ps.some((p) => p.id === from)) {
      const j = J;
      J = null;
      clearTimeout(j.timer);
      // the fee I said yes to went meanwhile: I am not in it (the others go on; my rival goes through)
      if (j.fee > coinsOf(app)) { app.toast('코인이 부족해서 온라인 토너먼트에 들어가지 못함', { kind: 'bad' }); return; }
      enter(app, createCup(t, c.ps, j.myId, j.fee), j.myId);
    }
    return;
  }
  if (c.y === 'res' && S && S.cup.t === t) {
    if (applyRes(S.cup, from, c)) changed(app);
  }
}

/* ------------------------------------------------------------------ the tournament */

function enter(app, cup, myId) {
  S = { cup, myId, busy: false, due: -1, callT: 0, rivalT: 0, since: 0, told: false, soft: [0, 0, 0] };
  // the 참가비 is paid here, once; the champion's browser pays the four out at the end (step)
  if (cup.fee > 0) moveCoins(app, -cup.fee);
  try { app.sfx('open'); } catch (err) { /* no sound */ }
  app.go('cup4');
}

function cupParams(app, r) {
  const s = S;
  return {
    t: s.cup.t, r, fee: s.cup.fee,
    title: `온라인 토너먼트 · ${r === 2 ? '결승' : '준결승'}`,
    on: () => S === s,                                                                                    // I have not left it meanwhile
    still: () => { const next = S === s ? myNext(s.cup) : { out: true }; return !next.out && !next.done; },   // and it goes on for me
    done: (end, started) => { if (S === s) matchDone(app, r, end, started); },
    fail: () => { if (S === s) { s.busy = false; s.due = -1; step(app); } },
  };
}
const feeLost = (fee) => (fee > 0 ? ` · 참가비 ${fmt(fee)} 코인은 돌아오지 않음` : '');

/** live.js asks: is this call my tournament match? The live screen's `cup` then, else null. */
function matchFor(app, inv) {
  if (!S || S.busy || inv.t !== S.cup.t) return null;
  const next = myNext(S.cup);
  if (next.r === undefined || next.caller || S.cup.ps[next.rival].id !== inv.from) return null;
  S.busy = true;
  clearTimers();
  paint();
  return cupParams(app, next.r);
}

function report(app, r, w, s, x) {
  if (!S) return;
  const body = { y: 'res', r, w, s, x: x ? 1 : 0 };
  applyRes(S.cup, S.myId, body);
  for (const p of S.cup.ps) if (p.id !== S.myId) sendCup(app, p.id, S.cup.t, body);
  changed(app);
}

function matchDone(app, r, end, started) {
  if (!S) return;
  const pair = pairOf(S.cup, r);
  if (pair) {
    const mine = pair.indexOf(S.cup.me);
    const o = matchOutcome(S.cup.t, r, mine, end, started);
    S.busy = false;
    S.due = -1;
    if (o) report(app, r, pair[o.w], o.s, o.x);
    else {
      // it never began: once more (step sets it up again); after CUP_REPLAYS tries the pair's first player draws the lot
      S.soft[r] = (S.soft[r] || 0) + 1;
      if (S.soft[r] > CUP_REPLAYS && mine === 0) { app.toast('경기를 시작하지 못해 추첨으로 결정', { kind: 'info', icon: 'info' }); report(app, r, pair[tossWinner(S.cup.t, r)], [0, 0], 1); }
      else changed(app);
    }
  } else {
    S.busy = false;
  }
  const s = S;
  setTimeout(() => {
    if (S !== s) return;
    if (app.viewId === 'live') { app.go('cup4'); return; }
    if (app.viewId === 'cup4') return;
    // the match was left for another screen: that is leaving the tournament, and no room says what happened
    if (myNext(s.cup).out) app.toast(`온라인 토너먼트 탈락${feeLost(s.cup.fee)}`, { kind: 'bad' });
    quit(app);
  }, end && end.reason === 'full' ? 1600 : 500);
}

async function call(app, r) {
  if (!S || S.busy) return;
  const s = S;
  const next = myNext(S.cup);
  if (next.r !== r || !next.caller) return;
  // my last match's screen is still up: a moment later
  if (app.viewId === 'live') { S.callT = setTimeout(() => call(app, r), 1000); return; }
  const p = S.cup.ps[next.rival];
  const pair = pairOf(S.cup, r);
  S.busy = true;
  paint();
  s.call = cupParams(app, r);
  const got = await cupCall(app, { rival: { uid: p.id, name: p.name, power: p.pw }, t: S.cup.t, cup: s.call });
  s.call = null;
  if (S !== s || got.ok) return;
  S.busy = false;
  const now = myNext(S.cup);
  if (now.r !== r) { changed(app); return; }   // decided meanwhile
  if (got.reason === 'nolink') { const w = tossWinner(S.cup.t, r); app.toast('두 기기를 직접 연결하지 못해 추첨으로 결정', { kind: 'info', icon: 'info' }); report(app, r, pair[w], [0, 0], 1); return; }
  if (got.reason === 'team') { report(app, r, next.rival, [0, 0], 1); return; }
  // busy, declined or not sent: the rival may still be on the last match's screen. Not there at all: mine by 부전승
  if (got.reason !== 'timeout' && Date.now() - S.since < CUP_RETRY_FOR_MS) { paint(); S.callT = setTimeout(() => call(app, r), CUP_RETRY_MS); return; }
  app.toast(`${p.name} 님과 연결되지 않아 부전승`, { kind: 'info', icon: 'info' });
  report(app, r, S.cup.me, [0, 0], 1);
}

/** Sets up what I do next (once per match). */
function step(app) {
  if (!S || S.busy) return;
  const next = myNext(S.cup);
  if (next.done) {
    clearTimers();
    if (!S.told) {
      S.told = true;
      const w = champion(S.cup);
      if (w === S.cup.me) {
        const prize = cupPrize(S.cup.fee);
        if (prize > 0) moveCoins(app, prize);
        try { app.sfx('fanfare'); } catch (err) { /* no sound */ }
        app.toast(prize > 0 ? `온라인 토너먼트 우승! 코인 +${fmt(prize)}` : '온라인 토너먼트 우승!', { kind: 'good', icon: 'trophy' });
      }
      else app.toast(`온라인 토너먼트 종료 · ${S.cup.ps[w].name} 님 우승`, { kind: 'info', icon: 'trophy' });
    }
    return;
  }
  if (next.r === undefined) { clearTimers(); return; }
  if (S.due === next.r) return;
  S.due = next.r;
  S.since = Date.now();
  clearTimers();
  const r = next.r;
  if (next.caller) S.callT = setTimeout(() => call(app, r), CUP_CALL_DELAY_MS);
  else {
    S.rivalT = setTimeout(() => {
      if (!S || S.busy) return;
      const now = myNext(S.cup);
      if (now.r !== r) return;
      app.toast(`${S.cup.ps[now.rival].name} 님이 오지 않아 부전승`, { kind: 'info', icon: 'info' });
      report(app, r, S.cup.me, [0, 0], 1);
    }, CUP_RIVAL_MS);
  }
}

function changed(app) {
  paint();
  step(app);
}

/**
 * Leaves the tournament: a match of mine that is not decided goes to the rival, also one that is just being connected
 * (its call is taken back; a match on the screen has told its result before it comes to this).
 */
function quit(app, { toast = true } = {}) {
  if (!S) return;
  const next = myNext(S.cup);
  const s = S;
  clearTimers();
  S = null;
  if (s.call && typeof s.call.cancel === 'function') s.call.cancel();
  if (next.r !== undefined) {
    const body = { y: 'res', r: next.r, w: next.rival, s: [0, 0], x: 1 };
    for (const p of s.cup.ps) if (p.id !== s.myId) sendCup(app, p.id, s.cup.t, body);
  }
  if (toast && !next.done && !next.out) app.toast(`온라인 토너먼트에서 나감${feeLost(s.cup.fee)}`, { kind: 'info', icon: 'info' });
}

/* ------------------------------------------------------------------ the room */

function sideHTML(cup, r, k) {
  const pair = pairOf(cup, r);
  const res = cup.res[r];
  if (!pair) return `<li class="c4-side is-none"><b>${k === 0 ? '준결승 1 승자' : '준결승 2 승자'}</b></li>`;
  const p = cup.ps[pair[k]];
  const win = res && res.w === pair[k];
  const lose = res && !win;
  const score = res ? (res.x && res.s[0] === 0 && res.s[1] === 0 ? (win ? '부전승' : '') : String(res.s[k])) : '';
  return `<li class="c4-side${win ? ' is-win' : ''}${lose ? ' is-lose' : ''}${pair[k] === cup.me ? ' is-me' : ''}">`
    + `${accountHTML(p.id, p.name, { size: 'sm' })}<b>${esc(p.name)}</b>${pair[k] === cup.me ? '<span class="c4-me">나</span>' : ''}<small>경기력 <i class="num">${fmt(p.pw)}</i></small>`
    + `<span class="c4-sc num">${esc(score)}</span></li>`;
}

function tieHTML(cup, r) {
  const res = cup.res[r];
  const pair = pairOf(cup, r);
  const state = res ? '종료' : pair ? '진행 중' : '대기';
  return `<section class="c4-tie${r === 2 ? ' is-final' : ''}${res ? ' is-over' : ''}" data-r="${r}" aria-label="${ROUND_NAMES[r]}">
    <h2><span>${ROUND_NAMES[r]}</span><small>${state}</small></h2>
    <ul>${sideHTML(cup, r, 0)}${sideHTML(cup, r, 1)}</ul></section>`;
}

function sayText() {
  const cup = S.cup;
  const next = myNext(cup);
  if (next.done) { const w = champion(cup); return w === cup.me ? (cup.fee > 0 ? `우승! 축하해요 · 코인 +${fmt(cupPrize(cup.fee))}` : '우승! 축하해요') : `${cup.ps[w].name} 님 우승`; }
  if (next.out) return '탈락 · 남은 경기 결과는 여기에 표시';
  if (next.wait) return '결승 진출 · 다른 준결승이 끝나기를 기다리는 중';
  const who = cup.ps[next.rival].name;
  const round = next.r === 2 ? '결승' : '준결승';
  if (S.busy) return `${who} 님과 ${round} 연결하는 중`;
  return next.caller ? `곧 ${who} 님과 ${round} 시작` : `${who} 님과 ${round} · 상대의 연결을 기다리는 중`;
}

function paint() {
  if (!room || !room.root.isConnected || !S) return;
  const say = room.root.querySelector('#c4-say');
  const box = room.root.querySelector('#c4-bracket');
  if (say) say.textContent = sayText();
  if (box) box.innerHTML = `<div class="c4-semis">${tieHTML(S.cup, 0)}${tieHTML(S.cup, 1)}</div>${tieHTML(S.cup, 2)}`;
  const leave = room.root.querySelector('[data-act="leave"] span');
  const next = myNext(S.cup);
  if (leave) leave.textContent = next.done || next.out ? '나가기' : '토너먼트 나가기';
}

export const cup4View = {
  id: 'cup4',
  render(root, params, app) {
    room = { root, app };
    if (!S) {
      root.innerHTML = `<div class="wrap c4"><header class="view-head"><button type="button" data-act="home" aria-label="온라인 대전으로">${ic('back', 22)}</button><h1>온라인 토너먼트</h1><span class="en" aria-hidden="true">CUP</span></header>
        <p class="c4-say" role="status">진행 중인 온라인 토너먼트 없음</p></div>`;
      root.querySelector('[data-act="home"]').addEventListener('click', () => { app.sfx('click'); app.go('stadium', { tab: 'online' }); });
      return;
    }
    root.innerHTML = `<div class="wrap c4">
      <header class="view-head"><button type="button" data-act="home" aria-label="토너먼트 나가기">${ic('back', 22)}</button><h1>온라인 토너먼트</h1><span class="en" aria-hidden="true">CUP</span></header>
      <p class="c4-mark" aria-hidden="true">${tabler('tournament', 22)}<span>4명 · 준결승 2경기 · 결승</span></p>
      <p class="c4-say" id="c4-say" role="status" aria-live="polite"></p>
      <div class="c4-bracket" id="c4-bracket"></div>
      <p class="c4-prize">${tabler('trophy', 18)}<span id="c4-prize">${esc(feeText(S.cup.fee))}</span></p>
      <p class="c4-note">모든 경기 직접 조작 · 동점이면 연장전과 승부차기 · 트로피 변동 없음 · 이 화면을 나가면 탈락</p>
      <p class="c4-acts"><button type="button" class="btn btn-ghost" data-act="leave">${ic('back', 18)}<span>토너먼트 나가기</span></button></p>
    </div>`;
    const leave = async () => {
      app.sfx('click');
      const next = S ? myNext(S.cup) : { done: true };
      if (S && !next.done && !next.out) {
        const here = room;
        if (!here || here.dlg) return;
        const text = S.cup.fee > 0 ? '지금 나가면 탈락 · 상대는 부전승 · 참가비는 돌아오지 않음' : '지금 나가면 탈락 · 상대는 부전승';
        here.dlg = app.dialog({ title: '토너먼트를 나갈까요?', body: `<p class="dlg-text">${esc(text)}</p>`, actions: [{ label: '계속하기', kind: 'ghost', value: false }, { label: '나가기', kind: 'danger', value: true }] });
        const ok = (await here.dlg) === true;
        here.dlg = null;
        // (my match may have begun while the question stood: leave() has closed it, and the match has a question of its own)
        if (!ok || !root.isConnected) return;
      }
      quit(app);
      if (root.isConnected) app.go('stadium', { tab: 'online' });
    };
    for (const b of root.querySelectorAll('[data-act="home"], [data-act="leave"]')) b.addEventListener('click', leave);
    paint();
    step(app);
  },
  leave() {
    const app = room ? room.app : APP;
    if (room && room.dlg) { try { room.dlg.close(false); } catch (err) { /* closed */ } }
    room = null;
    // away from the room and not into a match: that is leaving the tournament, also while the next match is being connected
    setTimeout(() => { if (S && app && app.viewId !== 'cup4' && app.viewId !== 'live') quit(app); }, 0);
  },
};

/* ------------------------------------------------------------------ the way in */

/**
 * The 경기장's button: `list` = the accounts in the game now ({ uid, name, power }, without me). The host ticks three
 * and they are asked.
 */
export async function openCup4(app, list) {
  if (cup4Busy()) { if (S) app.go('cup4'); else app.toast('온라인 토너먼트를 준비하는 중', { kind: 'info', icon: 'info' }); return; }
  if (!myTeam(app)) { app.toast('베스트 VII이 있어야 참가 가능', { kind: 'bad' }); return; }
  const all = Array.isArray(list) ? list : [];
  if (all.length < 3) {
    app.dialog({
      title: '참가자가 부족해요',
      body: `<p class="dlg-text">${esc(`온라인 토너먼트는 나 말고 접속 중인 플레이어가 3명 이상일 때 가능 · 지금 ${all.length}명`)}</p>`,
      actions: [{ label: '확인', kind: 'primary', value: true }],
    });
    return;
  }
  const shown = all.slice(0, SHOWN);
  const picked = new Set();
  const coins = coinsOf(app);
  let fee = 0;
  const body = document.createElement('div');
  body.className = 'c4-pick';
  body.innerHTML = `<p class="dlg-text" id="c4-pick-say">초대할 3명 고르기 · 접속 중 ${fmt(all.length)}명</p>
    <div class="c4-pick-list" role="group" aria-label="접속 중인 플레이어">
      ${shown.map((r, i) => `<button type="button" class="c4-pk" data-pk="${i}" aria-pressed="false">${accountHTML(r.uid, r.name, { size: 'sm' })}<b>${esc(r.name)}</b><span>경기력 <i class="num">${fmt(r.power)}</i></span></button>`).join('')}
    </div>
    <p class="lv-bet-h">참가비 <span>내 코인 ${esc(fmt(coins))}</span></p>
    <div class="lv-bet-chips" role="group" aria-label="참가비">${CUP_FEES.map((n) => `<button type="button" class="lv-bet-chip${n === 0 ? ' is-on' : ''}" data-fee="${n}" aria-pressed="${n === 0 ? 'true' : 'false'}"${n > coins ? ' disabled' : ''}>${n ? esc(fmt(n)) : '참가비 없음'}</button>`).join('')}</div>
    <p class="dlg-text" id="c4-fee-say" role="status">${esc(feeText(0))}</p>
    <p class="c4-pick-go"><button type="button" class="btn btn-primary" id="c4-pick-go" disabled>${ic('play', 18)}<span>초대 보내기 (0 / 3)</span></button></p>`;
  const p = app.dialog({ title: '온라인 토너먼트', en: 'CUP', body, actions: [{ label: '취소', kind: 'ghost', value: null }] });
  let go = false;
  body.addEventListener('click', (ev) => {
    const el = ev.target instanceof Element ? ev.target : null;
    const b = el ? el.closest('.c4-pk[data-pk]') : null;
    const send = body.querySelector('#c4-pick-go');
    const chip = el ? el.closest('[data-fee]') : null;
    if (chip) {
      if (chip.disabled) return;
      fee = cleanFee(chip.dataset.fee);
      for (const x of body.querySelectorAll('[data-fee]')) { const on = x === chip; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); }
      body.querySelector('#c4-fee-say').textContent = feeText(fee);
      try { app.sfx('click'); } catch (err) { /* no sound */ }
      return;
    }
    if (b) {
      const i = Number(b.dataset.pk);
      if (picked.has(i)) picked.delete(i);
      else if (picked.size < 3) picked.add(i);
      else { app.toast('3명까지 선택 가능', { kind: 'info', icon: 'info' }); return; }
      try { app.sfx('click'); } catch (err) { /* no sound */ }
      b.setAttribute('aria-pressed', picked.has(i) ? 'true' : 'false');
      send.disabled = picked.size !== 3;
      send.querySelector('span').textContent = `초대 보내기 (${picked.size} / 3)`;
      return;
    }
    if (el && el.closest('#c4-pick-go') && picked.size === 3) {
      go = true;
      if (typeof p.close === 'function') p.close('go');
    }
  });
  await p;
  if (!go) return;
  await host(app, [...picked].map((i) => shown[i]), fee <= coinsOf(app) ? fee : 0);
}

/** Once, when the game starts: the tournament's lines and matches come from live.js. */
export function startCup4(app) {
  APP = app;
  onCup({ onLine: (from, t, c) => line(app, from, t, c), match: (inv) => matchFor(app, inv), busy: cup4Busy });
  // the page is closed or reloaded in the middle of it: the others hear it, and the next start says what it cost
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => {
      if (!S) return;
      const next = myNext(S.cup);
      if (!next.done && !next.out) noteLeft('cup', S.cup.fee);
      quit(app, { toast: false });
    });
  }
}

/** For tests: forgets the tournament of this page. */
export function resetCup4() {
  clearTimers();
  if (J) clearTimeout(J.timer);
  S = null;
  J = null;
  room = null;
}
