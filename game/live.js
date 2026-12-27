// live.js - the hand-played 온라인 대전 on screen (the user's "온라인 대전에서는 진짜 상대도 나도 온라인 일때만 되게하고
// 직접 캐릭터 컨트롤 하게", then "두 사람이 동시에 조작", 2026-12-20).
//
//   startLive(app)                 once at start: listens to the 우편함 for invitations (hub.js onDuelLine) and shows them
//   inviteDuel(app, { rival, at }) asks `rival` ({ uid, name, power }) for a match with my team `at`; shows the wait,
//                                  goes to the match when the two browsers are connected. Resolves { ok } or
//                                  { ok: false, reason } ('nolink' = no direct line between the two browsers)
//   liveView                       the match: the whole pitch from above, the score, the clock, the controls.
//                                  go('live', { practice: true, at }) is a 연습 against the computer: the same
//                                  screen, the away side played by the game, nothing counted (live-net createPractice)
//                                  go('live', { hand: true, open: true }) plays the stadium or tournament match that waits in the save
//                                  (league.js handMatch) on that screen, with friend and at a 친선 경기 against his team: the
//                                  played score is the result (handOver)
//                                  go('live', { first: true }) is the 첫 경기 of a newcomer with a borrowed team (first.js): nothing is kept,
//                                  it ends after his first goal or when its time is over, and leads to the draft
//   liveBusy(), askLeave()         for every other way out of a match (the logo): is something at stake, and the question
//
// The match itself is live-sim.js; who runs it and how it travels is live-net.js; which moment of it is drawn when is
// live-loop.js; the keys and the touch controls are live-input.js; the picture is view/match-view.js and the sound
// snd/match-sound.js. This file is the screen round them: for every picture of the display it lets the match go on to this
// moment and shows it (frame), and it has the words of the match, its dialogs, the voices, and settles the result.
// What is at stake (a 코인 내기, a place in an 온라인 토너먼트) counts from the kick-off. Leaving in the middle by any way -
// the back button and the logo ask first (quit), another screen, a closed page - is a defeat; the other player leaving
// is a win; a line that breaks ends the match at the score so far. While a match runs its tab says so in localStorage
// (BEAT_KEY), for the other tabs of this browser and for the next start of the game.
// Every listener and timer ends in leave().

import * as L from './logic.js';
import * as G from './league.js';
import { esc, fmt } from './components.js';
import { calmHands, shakeOf } from './ui.js';
import { icon } from './art.js';
import { onDuelLine, sendDuelLine } from './hub.js';
import { BET_CHOICES, cleanBet, createCalls, createSession, createPractice } from './live-net.js';
import { tabler } from './tabler.js';
import { ET_SECONDS, N, PK_PICK_S, START_TICK, TICK_HZ, minuteOf, liveResult, liveTeam, cleanLabel } from './live-sim.js';
import { bestPlayer, ratingsOf } from './live-stats.js';
import { FORMATIONS, LAB } from './data.js';
import { MatchInput, HOLD_MS } from './live-input.js';
import { feltOf, padMenus, rumble } from './live-pad.js';
import { LEVELS, PLANS, isLevel, planSay } from './live-tactics.js';
import { Film, GuestFilm } from './live-loop.js';
import { KITS, createMatchView } from './view/match-view.js';
import { cpuFaces } from './faces.js';
import { warmHeads } from './view/heads.js';
import { createShow } from './view/show.js';
import { kitColor } from './view/figure.js';
import { lineOf } from './view/reel.js';
import { createMatchSound, sceneOf } from './snd/match-sound.js';
import { AGAINST_S, FIRST_REST, Guide, endHTML, firstDone, firstMatch, firstOpen, noteOffer } from './first.js';
import { noteHand, weekStatus } from './goal-rules.js';
import { beginAway, finishAway, leaveAway, levelAway, noteAway, topScorer } from './away-data.js';
import { kstDay } from './day-data.js';
import { handReport } from './match-facts.js';
import { COACH_BY_ITSELF } from './coach.js';

const ic = (name, size = 20) => icon(name, { size });
// 마이크 (2026-12-21): the two small pictures of the voice buttons, drawn here
const MIC_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" fill-opacity=".25"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/><path class="lv-voff" d="M4 4l16 16"/></svg>';
const SPK_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" fill-opacity=".25"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11"/><path class="lv-voff" d="M4 4l16 16"/></svg>';
const MIC_WHY = { denied: '브라우저에서 마이크 사용을 허용해 주세요', blocked: 'claude.ai 페이지 안에서는 브라우저가 마이크를 막아요 · GitHub 주소로 연 게임에서 사용', nomic: '마이크를 찾지 못했어요', none: '이 연결에서는 마이크를 쓸 수 없어요', error: '마이크를 켜지 못했어요' };
/** The words that show for a moment when something happens (English, like the user's example "Miss"), by the event. */
const POP = { finesse: 'Finesse shot!', chip: 'Chip shot!', power: 'Power shot!', long: 'Long pass', throw: 'Long throw', dribble: 'Dribble!', through: 'Through pass', shot: 'Shoot!', catch: 'Save!', parry: 'Save!', miss: 'Miss', post: 'Post!', steal: 'Tackle!', goal: 'Goal!', own: 'Own goal' };
POP.extra = '연장전 · 먼저 넣으면 승리';
POP.pens = '승부차기';
POP.pkin = 'GOAL!';
POP.pkno = 'SAVE!';
const POP_MS = 1100;
// 상대 소리 (voiceGraph): turned up towards this peak (0..1), at most this many times
const VOICE_PEAK = 0.35;
const VOICE_GAIN_MAX = 12;
/** Where a hand-played match is played (a key of the venue table, MATCH_CONTRACT.md "View"). */
const VENUE = 'night';
/** The tab of the 경기장 screen a 직접 하는 경기 comes from, by its kind. */
const TAB_OF = { s: 'stadium', x: 'special', c: 'cup', f: 'friendly' };
/** So often (s of the clock) the save is told where a match that counts stands. */
const NOTE_S = 10;

let calls = null;

/* ------------------------------------------------------------------ asking and being asked */

const FAIL_TEXT = {
  send: '지금은 대전 신청을 보낼 수 없어요. 잠시 뒤에 다시 해 주세요',
  declined: '상대가 대전을 거절했어요',
  busy: '상대가 지금은 대전을 받을 수 없어요',
  timeout: '상대가 응답하지 않았어요',
  nolink: '두 브라우저를 직접 연결하지 못했어요',
  poor: '상대의 코인이 내기 금액보다 적어요',
};

const BET_RULE = '트로피 변동 없음 · 동점이면 연장전, 그래도 동점이면 승부차기 · 중간에 나가면 패배';
/**
 * The one who asks chooses the stake (the user's "돈은 선택해서 걸게 요청한 사람이", "안거는거 0원도 지원하게",
 * 2026-12-21): one dialog with the amounts (0 = 내기 없음; those above my coins cannot be chosen). Resolves the
 * amount, or null when the dialog was closed. plain = what the match is without a stake.
 */
export async function askBet(app, { title = '', plain = '' } = {}) {
  const coins = Math.max(0, Math.floor(Number(app.save && app.save.coins) || 0));
  let bet = 0;
  const say = (n) => (n > 0 ? `코인 내기 ${fmt(n)} · 서로 ${fmt(n)} 코인을 걸고 이긴 쪽이 모두 가져감 · ${BET_RULE}` : plain);
  const chips = BET_CHOICES.map((n) => `<button type="button" class="lv-bet-chip${n === 0 ? ' is-on' : ''}" data-bet="${n}" aria-pressed="${n === 0 ? 'true' : 'false'}"${n > coins ? ' disabled' : ''}>${n ? esc(fmt(n)) : '내기 없음'}</button>`).join('');
  const v = await app.dialog({
    title,
    body: `<p class="lv-bet-h">코인 내기 <span>내 코인 ${esc(fmt(coins))}</span></p><div class="lv-bet-chips" role="group" aria-label="코인 내기 금액">${chips}</div><p class="dlg-text" id="lv-bet-say" role="status">${esc(say(0))}</p>`,
    actions: [{ label: '취소', kind: 'ghost', value: false }, { label: '신청', kind: 'primary', value: true }],
    onOpen: (d) => {
      d.addEventListener('click', (e) => {
        const b = e.target && e.target.closest ? e.target.closest('[data-bet]') : null;
        if (!b || b.disabled) return;
        bet = cleanBet(b.dataset.bet);
        for (const x of d.querySelectorAll('[data-bet]')) { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); }
        const line = d.querySelector('#lv-bet-say');
        if (line) line.textContent = say(bet);
        try { app.sfx('click'); } catch (err) { /* no sound */ }
      });
    },
  });
  return v === true ? (bet <= coins ? bet : 0) : null;
}

/**
 * Why the two browsers could not be connected, in the player's words, with a short code he can pass on
 * (live-net.js linkWhy and the call's `why`; 2026-12-20, "상대와 연결하는 중이에요 뜨고 연결 안되는 문제").
 */
const WHY = {
  nortc: ['A1', '이 앱·브라우저는 실시간 연결 불가 · 크롬 같은 브라우저에서 다시 시도'],
  rtc: ['A1', '이 앱·브라우저는 실시간 연결 불가 · 크롬 같은 브라우저에서 다시 시도'],
  nocand: ['A1', '이 앱·브라우저는 실시간 연결 불가 · 크롬 같은 브라우저에서 다시 시도'],
  peer: ['A2', '상대 기기에서 연결 실패 · 상대가 크롬 같은 브라우저로 열면 될 수 있음'],
  peercand: ['A2', '상대 기기에서 연결 실패 · 상대가 크롬 같은 브라우저로 열면 될 수 있음'],
  nostun: ['N1', '한쪽 네트워크가 연결 서버를 차단 · 같은 와이파이면 될 수 있음'],
  noroute: ['N2', '두 네트워크를 직접 이을 수 없음 (학교·회사 와이파이, 모바일 데이터에서 흔함) · 같은 와이파이면 될 수 있음'],
  store: ['S1', '연결 신호 전송 실패 · 잠시 뒤 다시'],
  silent: ['S2', '상대의 연결 신호 없음 · 다시 신청'],
};
export function linkFailText(why) {
  const w = WHY[why] || WHY.noroute;
  return { code: w[0], text: w[1] };
}

const FRIENDLY_FAIL = { declined: '친구가 친선 경기를 거절했어요', busy: '친구가 지금은 친선 경기를 받을 수 없어요' };

/* ---- a match under way, as the other tabs of this browser and the next start of the game see it ---- */

// { t (ms), k: 'bet' | 'cup' | '' (nothing at stake), n (the coins that went in), left: 1 (its page was closed) }. The tab
// that plays writes it every BEAT_MS and takes it away at the end, so a fresh one means "a match is on in another tab"
// and an old one "the game was closed in the middle of a match".
const BEAT_KEY = 'lab-dreamteam.live-beat';
export const BEAT_MS = 2000;
export const BEAT_FRESH_MS = 10000;
function readBeat() {
  try {
    const b = JSON.parse(window.localStorage.getItem(BEAT_KEY));
    return b && typeof b === 'object' && Number.isFinite(b.t) ? b : null;
  } catch (err) { return null; }
}
function writeBeat(b) {
  try { if (b) window.localStorage.setItem(BEAT_KEY, JSON.stringify({ ...b, t: Date.now() })); else window.localStorage.removeItem(BEAT_KEY); } catch (err) { /* not kept: nothing is told */ }
}
/** The page goes away in the middle of a match (or of a tournament, cup4.js): the next start of the game says what it cost. */
export function noteLeft(k, n) { writeBeat({ k, n, left: 1 }); }

/**
 * A stadium match is about to open in this tab. Said before its save is stored (stadium.js kickOff): the other windows look at the
 * match the moment they hear of that save, and would book one that nobody plays as given up.
 */
export function claimMatch() { writeBeat({ k: '', n: 0 }); }

/** A match is being played in another tab of this browser right now. */
export function playedElsewhere() {
  const b = readBeat();
  return !!b && !b.left && !screen && Math.abs(Date.now() - b.t) < BEAT_FRESH_MS;
}

/** Says what a match cost that this browser never finished, and closes an old one that is still open in the save. */
function lastMatch(app) {
  const b = readBeat();
  if (b && !b.left && Math.abs(Date.now() - b.t) < BEAT_FRESH_MS) {
    // it is being played in another tab: nothing is forfeited. (Or its page died a moment ago: a look when the beat is old.)
    setTimeout(() => lastMatch(app), BEAT_FRESH_MS);
    return;
  }
  try {
    if (G.forfeitLiveDuel(app.save, app.now()).ok) {
      app.commit();
      app.toast('지난 온라인 대전을 중간에 나가서 패배 처리', { kind: 'bad' });
    }
  } catch (err) { console.error('[live] forfeit', err); }
  leftAway(app);
  // a stadium match that broke off waits on the 경기장 screen
  if (G.handMatch(app.save)) app.toast('끝나지 않은 경기 있음 · 경기장에서 이어서 하기', { kind: 'info', icon: 'info' });
  if (!b) return;
  writeBeat(null);
  const n = Math.max(0, Math.floor(Number(b.n)) || 0);
  if (b.k === 'bet' && n) app.toast(`지난 코인 내기를 중간에 나가서 패배 · 코인 -${fmt(n)}`, { kind: 'bad' });
  else if (b.k === 'cup') app.toast(`지난 온라인 토너먼트를 중간에 나가서 탈락${n ? ` · 참가비 ${fmt(n)} 코인은 돌아오지 않음` : ''}`, { kind: 'bad' });
}

/** A 한 판 against the seven of somebody who is not there was closed in the middle: behind it is a defeat with that score, else nothing is kept (away-data.js). */
function leftAway(app) {
  try {
    if (typeof app.syncFromOtherTab === 'function') app.syncFromOtherTab();
    const run = app.save.away && app.save.away.run;
    if (!run) return;
    const lost = leaveAway(app.save, kstDay(app.now())) === 'loss';
    app.commit();
    if (lost) app.toast(`지난 한 판은 ${Math.max(1, run.m)}분 ${run.s[0]} : ${run.s[1]} 패배예요`, { kind: 'info', icon: 'info' });
  } catch (err) { console.error('[live] away', err); }
}

/**
 * Coins of a stake move on the newest save there is: another tab of this browser may have stored one meanwhile (app.js
 * syncFromOtherTab). A save that is refused all the same is taken over, and the coins move on that one. (Also the 참가비
 * and the prize of an 온라인 토너먼트, cup4.js.)
 */
export function moveCoins(app, n) {
  for (let k = 0; k < 3; k++) {
    try { if (typeof app.syncFromOtherTab === 'function') app.syncFromOtherTab(); } catch (err) { console.error('[live] sync', err); }
    const save = app.save;
    save.coins = Math.max(0, (Number(save.coins) || 0) + n);
    try { app.commit(); } catch (err) { console.error('[live] commit', err); }
    if (app.save === save) return;
  }
}

export function startLive(app) {
  if (calls) return;
  lastMatch(app);
  calls = createCalls({ send: (to, body) => sendDuelLine(to, body) });
  onDuelLine((from, body) => calls.receive(from, body));
  calls.onInvite = (inv) => { incoming(app, inv).catch((err) => { console.error('[live] invitation', err); try { inv.decline('busy'); } catch (e) { /* gone */ } }); };
  calls.onCup = (from, t, c) => { if (cupLine) cupLine(from, t, c); };
  // a gamepad goes over every screen of the game, and is the match's own while one is played
  padMenus(globalThis.window || globalThis, { taken: () => !!screen && screen.padIsMine(), back: () => !!screen && screen.unpause(), start: () => !!screen && screen.unpause() });
}

/* ---- 온라인 4강 토너먼트 (cup4.js): its lines travel with the calls', its matches are calls the room answers itself */
let cupLine = null;    // fn(from, t, body): a tournament line arrived
let cupMatch = null;   // fn(inv) -> params.cup for the live screen when this call is my tournament match, else null
let cupBusy = null;    // fn() -> I am in a tournament (or one is being put together): no other match is taken
/** cup4.js listens: onLine(from, t, body) for the tournament's lines, match(inv) for a call that carries a tournament id. */
export function onCup({ onLine = null, match = null, busy = null } = {}) {
  cupLine = typeof onLine === 'function' ? onLine : null;
  cupMatch = typeof match === 'function' ? match : null;
  cupBusy = typeof busy === 'function' ? busy : null;
}
/** Sends a tournament line: true when it was stored. */
export function sendCup(app, to, t, body) {
  if (!calls) startLive(app);
  return calls.sendCup(to, t, body);
}
/** Whether a call is being made or answered, or a match is on the screen: no other one is taken then (cup4.js). */
export function callBusy(app) {
  return !!(calls && calls.busy()) || app.viewId === 'live';
}
/**
 * Whether a match with something at stake is on the screen: a 코인 내기 after its kick-off, or a match of the 온라인
 * 토너먼트 (its 참가비 is paid) until the room is back. Whoever leads the player away from it asks first (askLeave).
 */
export function liveBusy() {
  return !!screen && (screen.asks() || screen.counts ? !screen.ended : screen.cup ? !screen.ended || screen.cupOn() : screen.started && !screen.ended && screen.bet > 0);
}
/**
 * The question of the match's own back button, for a way out that is not on the match screen (the logo in the top bar).
 * Resolves true when the match was left, false when the player stays (or it ended while the question stood).
 */
export function askLeave() {
  return screen ? screen.quit() : Promise.resolve(true);
}
/**
 * Calls `rival` for a tournament match (no dialog: the room shows what happens). { ok: true } once the match is on
 * the screen, else { ok: false, reason: 'nolink' | 'send' | 'declined' | 'busy' | 'timeout' | 'cancel' | 'team' }.
 */
export async function cupCall(app, { rival, t, cup } = {}) {
  if (typeof globalThis.RTCPeerConnection !== 'function') return { ok: false, reason: 'nolink' };
  if (!calls) startLive(app);
  const mine = G.practiceTeam(app.save, G.BESTXI_AT);
  if (!mine.ok) return { ok: false, reason: 'team' };
  if (calls.busy()) return { ok: false, reason: 'busy' };
  const call = calls.invite(rival.uid, { name: L.profileName(app.save), pw: mine.team.power, f: 0, b: 0, t });
  if (cup) cup.cancel = call.cancel;   // the room is left while it rings
  const r = await call.done;
  if (!r.ok) return { ok: false, reason: r.reason || 'nolink' };
  if (cup && typeof cup.on === 'function' && !cup.on()) { try { r.link.close(); } catch (err) { /* gone */ } return { ok: false, reason: 'cancel' }; }
  app.go('live', { link: r.link, role: 'host', at: G.BESTXI_AT, rival: { uid: rival.uid, name: rival.name, power: rival.power }, friendly: false, bet: 0, cup });
  return { ok: true };
}

/** How long the invitation stays on the invited player's screen (the caller waits CALL_WAIT_MS, a little longer). */
export const RING_MS = 40000;

/**
 * Calls the invited player back to the game while the invitation is up: a sound every two seconds and the tab's
 * title changing with the caller's name, so a player who is at another window or tab notices (the user's "다른 창에
 * 있기만 해도 ... 대전 신청 안되는 문제", 2026-12-21). Returns the function that ends it and puts the title back.
 */
export function ring(app, label) {
  const doc = typeof document !== 'undefined' ? document : null;
  const old = doc ? doc.title : '';
  let n = 0;
  const tick = () => {
    n += 1;
    try { app.sfx(n % 2 ? 'reveal' : 'open'); } catch (err) { /* no sound */ }
    try { if (doc) doc.title = n % 2 ? label : old; } catch (err) { /* no title */ }
  };
  tick();
  const t = setInterval(tick, 2000);
  return () => { clearInterval(t); try { if (doc) doc.title = old; } catch (err) { /* no title */ } };
}

/** The 조작법 card: how long it stays by itself, and how many matches count as a player's first ones. */
export const HOW_FIRST_MS = 15000;
export const HOW_LATER_MS = 6000;
export const HOW_FIRST_N = 3;
const HOW_KEY = 'lab-dreamteam.liveHow';
function howSeen() {
  try { return Math.max(0, Math.trunc(Number(window.localStorage.getItem(HOW_KEY))) || 0); } catch (err) { return 0; }
}
function howCount() {
  try { window.localStorage.setItem(HOW_KEY, String(Math.min(99, howSeen() + 1))); } catch (err) { /* not kept: the long card again */ }
}
function howHTML() {
  const row = (keys, text, key = false) => `<li${key ? ' class="is-key"' : ''}><span class="lv-how-k">${keys}</span><span class="lv-how-t">${text}</span></li>`;
  const k = (s) => `<kbd>${s}</kbd>`;
  // the middle scrolls where the card is short (a phone, a low window); the foot with 확인 - the match waits for it - never
  return `<div class="lv-how" id="lv-how" role="note" aria-label="조작법" hidden>
          <p class="lv-how-h"><b>조작법</b><span>고리가 있는 선수 = 내가 조종</span></p>
          <div class="lv-how-mid">
            <p class="lv-how-touch">터치 화면: 왼쪽 스틱 이동 · 오른쪽 버튼 패스, 슛, 드리블</p>
            <ul class="lv-how-list">
              ${row(`${k('←')}${k('↑')}${k('↓')}${k('→')} / ${k('W')}${k('A')}${k('S')}${k('D')}`, '이동', true)}
              ${row(`${k('스페이스')} 짧게`, '<b>패스</b> · 동료 쪽 방향을 누른 채면 스루 패스', true)}
              ${row(`${k('스페이스')} 길게`, '<b>슛</b> · 오래 누를수록 강함', true)}
              ${row(`공이 없을 때 ${k('스페이스')}`, '<b>태클</b>', true)}
              ${row(`공중볼에 <span class="lv-how-key">${k('스페이스')}</span><span class="lv-how-tap">버튼</span>`, '<b>점프 헤딩</b> · 골대 앞에서는 슛')}
              ${row(k('Shift'), '<b>전력 질주</b> · 수비할 때도 사용, 공을 가지고 누르면 <b>드리블</b> 돌파', true)}
              ${row('흰 원', '공이 원에 닿으면 <b>바로 잡음</b>')}
              ${row('노란 원', '상대가 공을 가졌을 때 <b>태클 범위</b>')}
              ${row('화면', '공을 따라 이동 · 화면 밖 우리 팀은 가장자리의 <b>화살표와 이름</b>')}
            </ul>
            <button type="button" class="lv-fxbtn" id="lv-fx" data-act="fx" aria-pressed="true">화면 흔들림과 번쩍임 켜짐</button>
          </div>
          <div class="lv-how-foot">
            <div class="lv-how-lv" id="lv-how-lv" hidden></div>
            <div class="lv-how-wait" id="lv-how-wait" role="status" aria-live="polite" hidden></div>
            <button type="button" class="btn btn-primary btn-sm" data-act="how-close" id="lv-how-ok">확인</button>
          </div>
        </div>`;
}

async function incoming(app, inv) {
  // a 친선 경기 (the user's "친선 경기도 자동으로 1대1로 하게", 2026-12-20): the same match with nothing at stake
  const friendly = inv.f === 1;
  const bet = cleanBet(inv.b);
  const mine = G.practiceTeam(app.save, G.BESTXI_AT);
  // a tab behind another window still gets the invitation (it rings); only a match under way or no team refuses
  if (app.viewId === 'live' || !mine.ok) { inv.decline('busy'); return; }
  // a match of the 온라인 4강 토너먼트 I am in: answered without a question (the room is waiting for it)
  if (inv.t) {
    const cup = cupMatch ? cupMatch(inv) : null;
    if (!cup) { inv.decline('busy'); return; }
    const got = await inv.accept();
    if (!got.ok) { if (typeof cup.fail === 'function') cup.fail(got); return; }
    // the tournament was left while the two browsers were connecting: he is not pulled into its match
    if (typeof cup.on === 'function' && !cup.on()) { try { got.link.close(); } catch (err) { /* gone */ } return; }
    app.go('live', { link: got.link, role: 'guest', at: G.BESTXI_AT, rival: { uid: inv.from, name: inv.name || '플레이어', power: inv.pw }, friendly: false, bet: 0, cup });
    return;
  }
  // in a tournament no other match is taken
  if (cupBusy && cupBusy()) { inv.decline('busy'); return; }
  const name = inv.name || '플레이어';
  // a stake I cannot pay: the asker is told, and so am I
  if (bet > (Number(app.save.coins) || 0)) { inv.decline('poor'); app.toast(`${name} 님의 코인 내기 신청 (${fmt(bet)} 코인) · 코인이 부족해서 받을 수 없음`, { kind: 'info', icon: 'info' }); return; }
  const text = bet > 0
    ? `직접 조작하는 실시간 경기 · 내 베스트 VII (경기력 ${fmt(mine.team.power)}) vs 상대 경기력 ${fmt(inv.pw)}. 코인 내기 ${fmt(bet)} · 서로 ${fmt(bet)} 코인을 걸고 이긴 쪽이 모두 가져감 · ${BET_RULE}`
    : friendly
    ? `친구와 직접 조작하는 실시간 경기 · 내 베스트 VII (경기력 ${fmt(mine.team.power)}) vs 상대 경기력 ${fmt(inv.pw)}. 코인과 트로피 변동 없음`
    : `직접 조작하는 실시간 경기 · 내 베스트 VII (경기력 ${fmt(mine.team.power)}) vs 상대 경기력 ${fmt(inv.pw)}. 내기 없음 · 코인과 트로피 변동 없음`;
  const dlg = app.dialog({
    title: bet > 0 ? `${name} 님의 코인 내기 신청 · ${fmt(bet)} 코인` : friendly ? `${name} 님의 친선 경기 신청` : `${name} 님의 온라인 대전 신청`,
    body: `<p class="dlg-text">${esc(text)}</p>`,
    actions: [{ label: '거절', kind: 'ghost', value: false }, { label: '수락', kind: 'primary', value: true }],
  });
  let gone = false;
  inv.onGone(() => { gone = true; try { dlg.close(null); } catch (err) { /* closed */ } });
  const timer = setTimeout(() => { try { dlg.close(null); } catch (err) { /* closed */ } }, RING_MS);
  const quiet = ring(app, `${bet > 0 ? '코인 내기 신청' : friendly ? '친선 경기 신청' : '대전 신청'} · ${name}`);
  const yes = await dlg;
  clearTimeout(timer);
  quiet();
  if (gone) { app.toast(`${name} 님이 신청을 취소했어요`, { kind: 'info', icon: 'info' }); return; }
  if (yes !== true) { inv.decline(''); return; }
  app.toast('상대와 연결하는 중이에요', { kind: 'info', icon: 'info' });
  const r = await inv.accept();
  if (!r.ok) {
    if (r.reason === 'cancel') { app.toast(`${name} 님이 신청을 취소했어요`, { kind: 'bad' }); return; }
    // it stays on the screen until it is read: the reason tells what to try next
    const w = linkFailText(r.why);
    app.dialog({
      title: '연결하지 못했어요',
      body: `<p class="dlg-text">${esc(w.text)}</p><p class="dlg-text">${esc(`오류 코드 ${w.code}`)}</p>`,
      actions: [{ label: '확인', kind: 'primary', value: true }],
    });
    return;
  }
  // the coins may have gone while the dialog stood
  if (bet > (Number(app.save.coins) || 0)) { try { r.link.close(); } catch (err) { /* gone */ } app.toast('코인이 부족해서 내기 경기를 시작할 수 없음', { kind: 'bad' }); return; }
  app.go('live', { link: r.link, role: 'guest', at: G.BESTXI_AT, rival: { uid: inv.from, name, power: inv.pw }, friendly, bet });
}

/**
 * Asks `rival` for a hand-played match with the team `at` and waits for the answer under a dialog. Resolves
 * { ok: true } once the two browsers are connected (the screen is the match then), else { ok: false, reason }.
 * friendly: a 친선 경기 (nothing at stake; a failure to reach the friend is not told here, the caller plays the
 * automatic match instead).
 */
export async function inviteDuel(app, { rival, at, friendly = false, bet, arena = false } = {}) {
  // a browser without WebRTC cannot open the line at all: no need to ask anybody
  if (typeof globalThis.RTCPeerConnection !== 'function') return { ok: false, reason: 'nolink', why: 'nortc' };
  if (!calls) startLive(app);
  // the stake: the caller's (the 온라인 대전 tab asks with its own words), else asked here
  let stake = bet === undefined ? null : cleanBet(bet);
  if (stake === null) {
    stake = await askBet(app, { title: `${rival.name} 님에게 ${friendly ? '친선 경기' : '대전'} 신청`, plain: friendly ? '내기 없는 친선 경기 · 코인과 트로피 변동 없음' : '내기 없는 온라인 대전 · 코인과 트로피 변동 없음' });
    if (stake === null) return { ok: false, reason: 'cancel', bet: 0 };
  }
  if (stake > (Number(app.save.coins) || 0)) stake = 0;
  const mine = G.practiceTeam(app.save, at);
  if (!mine.ok) { app.toast(mine.reason, { kind: 'bad' }); return { ok: false, reason: 'team', bet: stake }; }
  if (calls.busy()) { app.toast('다른 대전 신청이 진행 중이에요', { kind: 'bad' }); return { ok: false, reason: 'busy', bet: stake }; }
  const call = calls.invite(rival.uid, { name: L.profileName(app.save), pw: mine.team.power, f: friendly ? 1 : 0, b: stake });
  const dlg = app.dialog({
    title: '상대의 응답을 기다리는 중',
    body: `<p class="dlg-text">${esc(`${rival.name} 님에게 ${stake > 0 ? `코인 내기 ${fmt(stake)}` : friendly ? '친선 경기' : '온라인 대전'} 신청 · 수락하면 바로 시작`)}</p>`,
    actions: [{ label: '신청 취소', kind: 'ghost', value: 'cancel' }],
  });
  let answered = false;
  dlg.then(() => { if (!answered) call.cancel(); });
  const r = await call.done;
  answered = true;
  try { dlg.close(null); } catch (err) { /* closed */ }
  if (!r.ok) {
    const told = friendly ? r.reason === 'declined' || r.reason === 'busy' || r.reason === 'poor' : r.reason !== 'cancel' && r.reason !== 'nolink';
    if (told) { try { app.sfx('error'); } catch (err) { /* no sound */ } app.toast((friendly ? FRIENDLY_FAIL[r.reason] : '') || FAIL_TEXT[r.reason] || FAIL_TEXT.nolink, { kind: 'bad' }); }
    return { ok: false, reason: r.reason, why: r.why || '', bet: stake };
  }
  if (stake > (Number(app.save.coins) || 0)) { try { r.link.close(); } catch (err) { /* gone */ } app.toast('코인이 부족해서 내기 경기를 시작할 수 없음', { kind: 'bad' }); return { ok: false, reason: 'team', bet: stake }; }
  app.go('live', { link: r.link, role: 'host', at, rival: { uid: rival.uid, name: rival.name, power: rival.power }, friendly, bet: stake, arena: !!arena });
  return { ok: true };
}

/** How far (OVR on average) a rival's team may stand above the 경기력 of the invitation: a star or two since then. */
const FAIR_SLACK = 1;
/**
 * The guest's team as the host lets it play, or null when it is no line-up of real cards (no match then). The other
 * browser says what its team is, so a changed one could name any strength (seven players of OVR 124 beat an honest 94
 * in 60 matches out of 60; 2026-12-22): every card is looked up here - its name, its styles, and no more OVR than it
 * can have in this line-up with five stars - and a team stronger than the one that was invited comes down to it.
 */
export function fairTeam(raw, power = 0) {
  try {
    const t = liveTeam(raw);
    const ids = t.players.map((p) => p.id);
    // stars count once for a card that stands twice (logic.slotStars)
    const most = G.xiTeam({ formation: t.formation, ids, stars: ids.map((id, i) => (ids.indexOf(id) === i ? L.ENH_MAX : 0)) });
    if (!most) return null;
    const players = most.team.players.map((c, i) => ({ id: c.id, person: c.person, name: c.name, pos: t.players[i].pos, ovr: Math.min(t.players[i].ovr, c.ovr) }));
    const mean = players.reduce((s, p) => s + p.ovr, 0) / players.length;
    const over = power > 0 ? Math.ceil(mean - power - 0.5 - FAIR_SLACK) : 0;   // (경기력 is a rounded mean)
    if (over > 0) for (const p of players) p.ovr = Math.max(1, p.ovr - over);
    return { name: t.name, formation: t.formation, players };
  } catch (err) { return null; }
}

/* ------------------------------------------------------------------ the screen */

/** How long a key's tag stays after the key is let go (ms). */
export const KEY_SIG_MS = 900;

/** The way back to the screen a 한 판 was opened on ('profile:day' = a profile that was opened from there). */
export const awayBack = (from, uid) => (from === 'day' ? ['day', { mode: 'away' }] : from === 'mail' ? ['mail', { back: true }] : from.startsWith('profile') ? ['profile', { uid, from: from.slice(8) || 'lobby' }] : ['stadium', { tab: 'friendly', at: G.BESTXI_AT }]);

class LiveScreen {
  constructor(root, params, app) {
    this.root = root;
    this.app = app;
    // 연습 against the computer: the same screen, nothing counts and nobody else is in it
    // 직접 하는 경기: a stadium, special or tournament match that waits in the save (G.handMatch), or a 친선 경기 against a friend's team,
    // against the computer too; the score played here is its result. `counts`: something hangs on it
    this.hand = params.hand ? params.hand : null;
    this.counts = !!this.hand && !this.hand.friendly;
    this.first = !!this.hand && this.hand.first === true;   // 첫 경기 (first.js)
    this.doneAt = 0;   // ... the step at which it had run its course (firstDone)
    this.letIn = [0, 0];   // ... the goal against that is told now: how many there were, and its first step
    this.friend = this.hand && params.friend ? params.friend : null;
    // ... against the seven of somebody who is not there: no reward, but both can read how it ended (away-data.js). from = the screen it was opened on
    this.away = this.friend && !this.first ? { run: null, from: typeof params.from === 'string' ? params.from : '' } : null;
    this.lost = false;       // the match is another window's by now (league.js handBack): its beat is left alone
    this.notedAt = -1;
    this.noted = '';
    this.kept = this.counts ? G.handKept(app.save) : null;   // the match as it was opened: an older version in another tab may drop it from the save
    this.practice = !!params.practice || !!this.hand;
    // a 친선 경기 with a friend: two people play, and nothing counts either
    // 코인 내기: this many coins from each, taken at the kick-off; the winner gets both back at the end. Such a
    // match is played like a 친선 경기 otherwise (no trophies, no record: the user's "트로피는 안걸게", 2026-12-21)
    this.bet = this.practice ? 0 : cleanBet(params.bet);
    // a match of an 온라인 4강 토너먼트 (cup4.js): { title, fee, on(), done(end, started) }. It must have a winner and nothing is staked
    this.cup = !this.practice && params.cup && typeof params.cup.done === 'function' ? params.cup : null;
    if (this.cup) this.bet = 0;
    this.betTaken = false;
    this.betDone = false;
    this.fromFriends = !this.practice && !!params.friendly;
    // no match between two people counts for the league (the user's "코인을 내기하는거지 트로피 내기 아니야",
    // 2026-12-21): only a stake moves. `friendly` = such a match; fromFriends says which screen asked for it.
    this.friendly = !this.practice;
    this.free = this.practice || this.friendly;
    this.role = this.practice || params.role === 'host' ? 'host' : 'guest';
    // a round of the 아레나 against a player who is in the game (arena.js, 2026-12-26): for the one who asked it counts for his run (league.js arenaLiveBegin / arenaLiveEnd); for the other it is a match like any
    this.arena = !this.practice && !!params.arena && this.role === 'host';
    this.arenaRes = null;
    this.me = this.role === 'host' ? 0 : 1;
    this.at = params.at;
    this.rival = this.practice ? { uid: '', name: this.hand ? this.hand.opp.short : '컴퓨터', power: 0 } : { uid: String(params.rival.uid || ''), name: cleanLabel(params.rival.name, 16) || '플레이어', power: Number(params.rival.power) || 0 };
    this.film = this.role === 'host' ? new Film() : new GuestFilm(this.me);   // the newest frames of the match
    this.raf = 0;
    this.timers = [];
    this.popT = 0;
    this.started = false;
    this.ended = false;
    this.settled = false;
    this.leaveDlg = null;     // the question before leaving, while it is up
    this.closing = false;     // the page itself goes away
    this.beatT = 0;
    // the match kicks off when both players have pressed 확인 on the 조작법 card (live-net wait; the user's "두다 확인
    // 누르면 시작하고 이 사실을 알게 표시", 2026-12-21); the play-through tests start at once
    this.hold = app.fast !== true && !this.first;   // (the 첫 경기 says what to press on the pitch, first.js Guide)
    this.stirred = -1e9;   // when a key, a finger or a button last went down
    // the recorded effects (kick, net, whistle) are fetched before the first kick
    try { if (typeof app.sfxWarm === 'function') app.sfxWarm(); } catch (err) { /* sound is optional */ }
    this.okMine = false;
    this.okTheirs = false;
    this.teams = null;
    this.names = ['', ''];
    this.sound = createMatchSound({ sfx: (name) => this.sfx(name), me: this.me });
    this.win = root.ownerDocument.defaultView || globalThis;
    root.classList.add('lv-view');
    const h = this.hand, away = h && LAB[h.opp.lab] ? LAB[h.opp.lab] : null;
    this.kits = h ? [KITS[0], { id: away && h.opp.lab !== 'DT' ? h.opp.lab : 'KL', shirt: away ? kitColor(away.color) : KITS[1].shirt }] : KITS;
    this.venue = h ? h.def.art || (h.kind === 'c' ? (h.last ? 'final' : 'stand') : 'night') : VENUE;
    const mine = h ? { ok: true, half: h.half, team: h.team } : this.free ? G.practiceTeam(app.save, this.at) : G.liveDuelTeam(app.save, this.at);
    this.mine = mine;
    // their heads are on the way while the match is prepared (a rival of an 온라인 대전: when his team is here, onStart)
    if (mine && mine.ok) warmHeads([...mine.team.players, ...(h ? h.opp.players : [])]);
    this.draw();
    this.bind();
    const team = { name: this.first ? h.team.name : L.profileName(app.save), formation: mine.team.formation, players: mine.team.players.map((p) => ({ id: p.id, person: p.person, name: p.name, pos: p.pos, ovr: p.ovr })) };
    const common = {
      name: this.first ? h.team.name : L.profileName(app.save), team,
      seconds: app.fast === true ? 4 : h ? h.seconds : undefined,   // the play-through tests play a few seconds
      extra: app.fast === true ? 2 : undefined,
      wait: this.hold, onReady: (r) => this.onReady(r), onPause: (r) => { this.film.rest(!!r.on, this.clock()); this.onPause(r); }, bet: this.bet, decide: !!this.cup, plan: L.settingPlan(app.save),
      onStart: (x) => { this.film.start(x.teams); this.onStart(x); }, onFrame: (f, at) => this.onFrame(f, at), onEnd: (r) => this.onEnd(r),
      onSent: (n, i, at) => this.film.sent(n, i, at),
    };
    if (h) {
      const [a, b] = [team, { formation: h.opp.formation, players: h.opp.players }].map((t, side) => { const l = lineOf(side ? t.players : h.team.players, t.formation); return { ...l, name: side ? h.opp.short : team.name }; });
      const bench = [a, b].map((t) => t.players.flatMap((p, i) => (p.bench ? [i] : [])));
      this.session = createPractice({ ...common, patient: !!this.away, team: a, rival: b, rivalName: h.opp.short, edge: h.edge, level: h.level, bench, seed: h.seed, decide: h.ko, from: h.place, kick: h.place.clock > 0 ? 1 : 0 });   // (gone on with: the ball is theirs, or a reload would be worth a kick-off)
    } else if (this.practice) {
      // the computer's team: my own formation, strength and 플레이스타일, so the match is level
      // (its men are players who are not in mine, by head and by name: the user's "상대 얼굴도 경기시에 되게", "선수 이름 사용", 2026-12-23)
      const heads = cpuFaces(team.players.map((p) => p.person), FORMATIONS[team.formation].slots.map((s) => s.pos), Math.random, (id) => (app.db.personById[id] || {}).pos, app.db.persons.map((p) => p.id));
      const rival = { name: '컴퓨터', formation: team.formation, players: team.players.map((p, i) => ({ id: heads[i] ? `cpu${i}:${heads[i]}` : `cpu${i}`, person: p.person, name: (app.db.personById[heads[i]] || {}).name || `컴퓨터 ${i + 1}`, pos: p.pos, ovr: p.ovr })) };
      warmHeads(rival.players);
      this.level = L.settingLevel(app.save);
      this.session = createPractice({ ...common, rival, rivalName: '컴퓨터', level: this.level });
    } else {
      this.session = createSession({ ...common, role: this.role, link: params.link, onMic: (on) => this.theirMic(on), checkTeam: (x) => fairTeam(x, this.rival.power) });
      this.voiceUp(params.link);
    }
  }

  /* ----- 마이크 (the user's "온라인 1대1 대전 마이크도 되게", 2026-12-21) -----
     In a match between two people each can switch a microphone on and talk to the other over the match's own
     line (live-net.js voice). It is off until its owner presses 마이크 (or M); the browser then asks for the
     microphone. 상대 소리 mutes and unmutes the other's voice here. A 연습 has no voice. */

  voiceUp(link) {
    const v = link && link.voice ? link.voice : null;
    this.voice = v;
    this.micOn = false;
    this.micBusy = false;
    this.spkOn = true;
    this.theirMicOn = false;
    const bar = this.$('#lv-voice');
    if (!v || !bar) return;
    bar.hidden = !v.can;
    const play = (stream) => {
      try {
        if (!this.voiceEl) {
          // in the page, not a loose object: some browsers only play a call's sound from an element that is in the document
          const el = this.win.document.createElement('audio');
          el.autoplay = true;
          el.setAttribute('playsinline', '');
          el.hidden = true;
          this.root.appendChild(el);
          this.voiceEl = el;
        }
        this.voiceEl.volume = 1;
        this.voiceEl.srcObject = stream;
        this.voiceEl.muted = !this.spkOn || !!(this.vBoost && this.vBoost.on && this.vBoost.stream === stream);
        const p = this.voiceEl.play();
        if (p && typeof p.catch === 'function') p.catch(() => { /* starts at the next press */ });
      } catch (err) { /* no sound here */ }
    };
    v.onremote = play;
    this.voicePlay = play;
    if (v.remote) play(v.remote);
    this.drawVoice();
    // how loud my microphone and the other's sound are right now: two small bars, so that a silent line shows
    // where the sound stops (the user's "아직도 마이크 안됨", 2026-12-21)
    if (this.app.fast !== true) { this.voiceT = this.win.setInterval(() => this.voiceLevels(), 150); }
  }

  /** A meter on a sound stream: { an, buf } or null where the browser has no such thing. */
  meterOf(stream) {
    try {
      const AC = this.win.AudioContext || this.win.webkitAudioContext;
      if (!AC || !stream) return null;
      if (!this.vctx) this.vctx = new AC();
      const src = this.vctx.createMediaStreamSource(stream);
      const an = this.vctx.createAnalyser();
      an.fftSize = 256;
      src.connect(an);
      return { an, buf: new Uint8Array(an.fftSize), src, stream };
    } catch (err) { return null; }
  }

  voiceLevels() {
    const v = this.voice;
    if (!v) return;
    const level = (m) => {
      if (!m) return 0;
      try { m.an.getByteTimeDomainData(m.buf); } catch (err) { return 0; }
      let pk = 0;
      for (let i = 0; i < m.buf.length; i++) { const d = Math.abs(m.buf[i] - 128); if (d > pk) pk = d; }
      return Math.min(1, pk / 90);
    };
    try {
      if (this.vctx && this.vctx.state === 'suspended') this.vctx.resume().catch(() => {});
      const mine = this.micOn ? v.stream : null;
      if (!mine) this.mMine = null; else if (!this.mMine || this.mMine.stream !== mine) this.mMine = this.meterOf(mine);
      // the other's sound is measured by the line itself (its count of what arrives), not by a second listener on
      // the stream: nothing but the loudspeaker element touches that stream
      const lv = this.vStat && this.vStat.level > 0 && Date.now() - (this.vGotAt || 0) < 2500 ? Math.min(1, this.vStat.level * 4) : 0;
      // the graph that turns a quiet voice up (voiceGraph): how loud the other's sound is at its ear
      const their = v.remote || null;
      if (their && (!this.vBoost || this.vBoost.stream !== their)) {
        if (this.vBoost) { try { this.vBoost.src.disconnect(); this.vBoost.gain.disconnect(); this.vBoost.comp.disconnect(); } catch (err) { /* gone */ } }
        this.vBoost = this.voiceGraph(their);
        try { if (this.voiceEl) this.voiceEl.muted = !this.spkOn; } catch (err) { /* ignore */ }
      }
      const gph = this.vBoost;
      let gpk = 0;
      if (gph) {
        try {
          gph.an.getFloatTimeDomainData(gph.buf);
          for (let i = 0; i < gph.buf.length; i++) { const d = Math.abs(gph.buf[i]); if (d > gpk) gpk = d; }
        } catch (err) { gpk = 0; }
        gph.peak = Math.max(gpk, gph.peak * 0.985);
        // it carries sound: from here the graph plays it and the element is silent
        if (!gph.on && gpk > 0.001) { gph.on = true; try { if (this.voiceEl) this.voiceEl.muted = true; } catch (err) { /* ignore */ } }
        if (gph.on) {
          gph.x = Math.max(1, Math.min(VOICE_GAIN_MAX, VOICE_PEAK / Math.max(gph.peak, 0.02)));
          try { gph.gain.gain.setTargetAtTime(this.spkOn ? gph.x : 0, this.vctx.currentTime, 0.25); } catch (err) { /* ignore */ }
        }
      }
      const a = level(this.mMine), b = Math.max(lv, gph && gph.on ? Math.min(1, gpk * gph.x * 1.6) : 0);
      // my own microphone: on for a while and next to nothing comes in (no microphone plugged in, the wrong input, its volume at 0)
      if (this.micOn && a > 0.05) this.micHeardAt = Date.now();
      const quietMic = this.micOn && Date.now() - (this.micAt || Date.now()) > 5000 && Date.now() - (this.micHeardAt || 0) > 5000;
      let micName = '';
      try { const tr = quietMic && mine && typeof mine.getAudioTracks === 'function' ? mine.getAudioTracks()[0] : null; micName = tr && tr.label ? cleanLabel(tr.label, 40) : ''; } catch (err) { micName = ''; }
      const set = (sel, x) => { const el = this.$(sel); if (el && el.firstChild) el.firstChild.style.width = `${Math.round(x * 100)}%`; };
      set('#lv-mic-lv', a);
      set('#lv-spk-lv', this.spkOn ? b : 0);
      // the other's microphone is on: does any sound arrive?
      const now = Date.now();
      // what the line itself counts, once a second: packets sent and received tell where the sound stops
      if (typeof v.stats === 'function' && !this.vStatBusy && now - (this.vStatAt || 0) >= 1000) {
        this.vStatAt = now;
        this.vStatBusy = true;
        v.stats().then((st) => {
          this.vStatBusy = false;
          const was = this.vStat || { sent: -1, got: -1 };
          if (st.got > was.got && was.got >= 0) this.vGotAt = Date.now();
          if (st.sent > was.sent && was.sent >= 0) this.vSentAt = Date.now();
          this.vStat = st;
        }, () => { this.vStatBusy = false; });
      }
      const theirsNow = v.remote || null;
      const known = !!this.vStat && this.vStat.got >= 0;
      const arriving = known && now - (this.vGotAt || 0) < 2500 && this.vStat.got > 0;
      // nothing arrives though the other's microphone is on: the line is described anew, a few times
      if (this.theirMicOn && known && !arriving && this.theirSince && now - this.theirSince > 3000 && (this.vRenew || 0) < 3 && now - (this.vRenewAt || 0) > 4000) {
        this.vRenew = (this.vRenew || 0) + 1;
        this.vRenewAt = now;
        try { if (typeof v.renew === 'function') v.renew(); } catch (err) { /* as it was */ }
      }
      // it arrives and the loudspeaker element stands still: started again
      if (arriving && this.voiceEl && this.voiceEl.paused) this.voiceKick();
      if (b > 0.04 || gpk > 0.01) this.heardAt = now;
      if (!this.theirMicOn) this.theirSince = 0; else if (!this.theirSince) this.theirSince = now;
      const quiet = now - this.theirSince > 6000 && !(this.heardAt > this.theirSince);
      const say = !this.theirMicOn ? ''
        : this.heardAt && now - this.heardAt < 4000 ? '상대 소리 들어오는 중'
          : !quiet ? ''
            : arriving && this.voiceEl && this.voiceEl.paused ? '상대 소리 도착 · 재생이 막힘 · 화면을 한 번 클릭'
              : arriving ? '상대 소리 도착 · 소리가 매우 작음 · 상대 마이크 확인'
                : known ? '상대 소리가 도착하지 않음 · 다시 연결하는 중'
                  : '상대 마이크 켜짐 · 아직 소리가 오지 않음';
      const out = this.micOn && this.vStat && this.vStat.sent >= 0 && now - (this.micAt || now) > 4000 && now - (this.vSentAt || 0) > 3000 ? ' · 내 소리가 나가지 않음' : '';
      const told = say || out ? `${say || (this.theirMicOn ? '상대가 마이크를 켰어요' : '말하면 상대에게 들려요')}${out}` : '';
      if (told !== (this.vSay || '')) { this.vSay = told; this.drawVoice(told || undefined); }
    } catch (err) { /* no meters here */ }
  }

  /**
   * The other's sound through the audio graph with a volume that follows how loud it is (the user's "소리가 매우
   * 작아", 2026-12-21): a quiet voice is turned up, up to VOICE_GAIN_MAX times, and a limiter keeps a loud one from
   * clipping. It only takes over once it is seen to carry sound (a browser whose graph stays silent keeps the
   * loudspeaker element); the element stays attached, silent, because some browsers feed the graph only then.
   */
  voiceGraph(stream) {
    try {
      const AC = this.win.AudioContext || this.win.webkitAudioContext;
      if (!AC || !stream) return null;
      if (!this.vctx) this.vctx = new AC();
      const ctx = this.vctx;
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -8; comp.knee.value = 6; comp.ratio.value = 12; comp.attack.value = 0.003; comp.release.value = 0.2;
      src.connect(gain); gain.connect(comp); comp.connect(ctx.destination);
      return { src, an, gain, comp, stream, buf: new Float32Array(an.fftSize), peak: 0, on: false, x: 1 };
    } catch (err) { return null; }
  }

  /** Starts the other's sound again where the browser held it back until a press. */
  voiceKick() {
    try {
      const el = this.voiceEl;
      if (!el || !el.srcObject || !el.paused) return;
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => { /* at the next press */ });
    } catch (err) { /* no sound here */ }
  }

  drawVoice(say) {
    const mic = this.$('#lv-mic'), spk = this.$('#lv-spk'), line = this.$('#lv-vsay');
    if (mic) {
      mic.setAttribute('aria-pressed', this.micOn ? 'true' : 'false');
      mic.classList.toggle('is-on', this.micOn);
      mic.disabled = !!this.micBusy;
      const t = mic.querySelector('span');
      const word = this.micBusy ? '마이크 여는 중' : this.micOn ? '마이크 켜짐' : '마이크 켜기';
      if (t) t.textContent = word;
      mic.setAttribute('aria-label', word); mic.title = word;   // a short row shows the picture alone
    }
    if (spk) {
      spk.setAttribute('aria-pressed', this.spkOn ? 'true' : 'false');
      spk.classList.toggle('is-on', this.spkOn);
      const t = spk.querySelector('span');
      const word = this.spkOn ? '상대 소리 켜짐' : '상대 소리 꺼짐';
      if (t) t.textContent = word;
      spk.setAttribute('aria-label', word); spk.title = word;
    }
    const shut = !!(this.voice && this.voice.blocked);
    if (line) line.textContent = say !== undefined ? say : this.theirMicOn ? '상대가 마이크를 켰어요' : this.micOn ? '말하면 상대에게 들려요' : shut ? '이 페이지는 마이크 불가 (듣기만) · GitHub 주소에서 사용' : '마이크는 눌러야 켜져요 (M)';
  }

  async toggleMic() {
    const v = this.voice;
    if (!v || this.micBusy || this.ended) return;
    if (this.micOn) {
      this.micOn = false;
      try { if (typeof this.app.holdMusic === 'function') this.app.holdMusic(false); } catch (err) { /* no music */ }
      this.drawVoice();
      try { await v.off(); } catch (err) { /* gone */ }
      try { this.session.mic(false); } catch (err) { /* gone */ }
      return;
    }
    this.micBusy = true;
    this.drawVoice();
    let r = { ok: false, why: 'error' };
    try { r = await v.on(); } catch (err) { r = { ok: false, why: 'error' }; }
    this.micBusy = false;
    if (this.ended || !this.root.isConnected) { try { await v.off(); } catch (err) { /* gone */ } return; }
    if (!r.ok) {
      this.drawVoice();
      this.app.toast(MIC_WHY[r.why] || MIC_WHY.error, { kind: 'bad' });
      return;
    }
    this.micOn = true;
    this.micAt = Date.now();
    this.micHeardAt = 0;
    // my own music goes silent while my microphone is on (the user's "소리 갈떄 노래 소리는 안가게", 2026-12-21):
    // what the loudspeakers play would travel with my voice
    try { if (typeof this.app.holdMusic === 'function') this.app.holdMusic(true); } catch (err) { /* no music */ }
    try { this.session.mic(true); } catch (err) { /* gone */ }
    this.drawVoice();
    this.app.toast('마이크 켜짐 · 켜 둔 동안 내 쪽 노래는 꺼짐 · 다시 누르면 꺼짐', { kind: 'good' });
  }

  toggleSpk() {
    this.spkOn = !this.spkOn;
    try { if (this.voiceEl) this.voiceEl.muted = !this.spkOn || !!(this.vBoost && this.vBoost.on); } catch (err) { /* ignore */ }
    try { if (this.vBoost && !this.spkOn) this.vBoost.gain.gain.value = 0; } catch (err) { /* ignore */ }
    this.voiceKick();
    this.drawVoice();
  }

  theirMic(on) {
    const was = this.theirMicOn;
    this.theirMicOn = !!on;
    // the sound is put on the loudspeaker anew: an element that was started on a silent line may stay silent
    if (on && !was) { try { const v = this.voice; if (v && v.remote && this.voicePlay) { if (this.voiceEl) this.voiceEl.srcObject = null; this.voicePlay(v.remote); } } catch (err) { /* as it was */ } this.vRenew = 0; this.vGotAt = Date.now(); }
    if (on) this.voiceKick();
    this.drawVoice();
    if (on && !was) this.app.toast(`${this.rival.name}님이 마이크를 켰어요${this.spkOn ? '' : '. 상대 소리가 꺼져 있어요'}`, { kind: 'info' });
  }

  voiceDown() {
    const v = this.voice;
    this.voice = null;
    if (this.micOn) { try { this.session.mic(false); } catch (err) { /* gone */ } }
    this.micOn = false;
    try { if (typeof this.app.holdMusic === 'function') this.app.holdMusic(false); } catch (err) { /* no music */ }
    try { if (v) { v.onremote = () => {}; const p = v.off(); if (p && typeof p.catch === 'function') p.catch(() => {}); } } catch (err) { /* gone */ }
    try { if (this.voiceT) this.win.clearInterval(this.voiceT); } catch (err) { /* ignore */ }
    this.voiceT = 0;
    try { if (this.vctx) this.vctx.close().catch(() => {}); } catch (err) { /* ignore */ }
    this.vctx = null; this.mMine = null; this.mTheirs = null; this.vBoost = null;
    try { if (this.voiceEl) { this.voiceEl.pause(); this.voiceEl.srcObject = null; this.voiceEl.remove(); } } catch (err) { /* ignore */ }
    this.voiceEl = null;
    const bar = this.$('#lv-voice');
    if (bar) bar.hidden = true;
  }

  $(sel) { return this.root.querySelector(sel); }
  sfx(name) { try { this.app.sfx(name); } catch (err) { /* no sound */ } }
  later(fn, ms) { this.timers.push(setTimeout(fn, ms)); }

  /**
   * The 조작법 card over the pitch (the user's "경기 처음할떄 조작법 사람들이 잘모르는 문재", 2026-12-21). It comes up
   * by itself when a match begins - HOW_FIRST_MS in a player's first HOW_FIRST_N matches, HOW_LATER_MS after - and
   * goes at 확인 or when its time is over; the 조작법 button of the header brings it back for as long as wanted
   * (ms 0). It covers the middle of the pitch only and takes no key, so the match goes on under it.
   */
  showHow(on, ms = 0) {
    this.paintFx();
    const el = this.$('#lv-how');
    if (!el) return;
    if (this.howT) { clearTimeout(this.howT); this.howT = null; }
    el.hidden = !on;
    this.moreHow();
    const btn = this.$('#lv-howbtn');
    if (btn) { btn.setAttribute('aria-expanded', on ? 'true' : 'false'); btn.classList.toggle('is-on', !!on); }
    if (on && ms > 0) { this.howT = setTimeout(() => { this.howT = null; this.showHow(false); }, ms); this.timers.push(this.howT); }
  }

  /** The card's words go on under its edge: they fade out there, so that a line cut in two does not look like the end (live.css is-more). */
  moreHow() {
    const m = this.$('.lv-how-mid');
    if (m) m.classList.toggle('is-more', m.scrollHeight - m.scrollTop - m.clientHeight > 6);
  }

  /**
   * 일시정지 (the user's "경기 중에 일시정지 추가", 2026-12-21): the 일시정지 button or P stops the match for both
   * players (live-net pause: three times a match each, thirty seconds at the most, then it goes on by itself); the
   * one who stopped it lets it go on. Against the computer it stands for as long as the player wants.
   */
  togglePause() {
    if (!this.started || this.ended || !this.session || typeof this.session.pause !== 'function' || this.hold) return;
    if (this.pz && this.pz.on) {
      if (this.pz.mine) this.session.pause(false);
      else this.app.toast('멈춘 사람만 계속할 수 있어요', { kind: 'info' });
      return;
    }
    if (this.pz && this.pz.left <= 0) { this.app.toast('일시정지는 한 경기에 3번까지', { kind: 'info' }); return; }
    this.sfx('click');
    this.session.pause(true);
  }

  /** 화면 흔들림과 번쩍임 (2026-12-22): the player's own switch (settings.shake, on unless turned off) and the system's "reduce motion". */
  fxWanted() { return shakeOf(this.app.save) > 0; }
  /** How hard: 0, 0.5 (설정 > 화면 흔들림 약하게) or 1. */
  fxOn() { return this.app.reducedMotion ? 0 : shakeOf(this.app.save); }
  setFx(on) {
    if (this.app.save) { L.setSetting(this.app.save, 'shake', !!on); try { this.app.commit(); } catch (err) { /* the switch still holds for this match */ } }
    this.paintFx();
  }
  paintFx() {
    const b = this.$('#lv-fx');
    if (!b) return;
    const on = this.fxWanted();
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.classList.toggle('is-off', !on);
    b.textContent = on ? '화면 흔들림과 번쩍임 켜짐' : '화면 흔들림과 번쩍임 꺼짐';
  }

  /** live-net's word on the 일시정지: { on, by, mine, left (how often I still may), ms (how long it lasts at most) }. */
  onPause(r) {
    this.pz = r;
    const box = this.$('#lv-paused'), text = this.$('#lv-paused-t'), go = this.$('#lv-resume'), btn = this.$('#lv-pause');
    if (btn) { btn.setAttribute('aria-pressed', r.on ? 'true' : 'false'); btn.classList.toggle('is-on', !!r.on); const t = btn.querySelector('span'), word = r.on && r.mine ? '계속하기' : '일시정지'; if (t) t.textContent = word; btn.title = word; btn.setAttribute('aria-label', word); const p = btn.querySelector('svg'); if (p) p.outerHTML = tabler(r.on && r.mine ? 'player-play' : 'player-pause', 18); }
    if (!box) return;
    if (this.first && !r.on) this.showHow(false);
    box.hidden = !r.on || (this.first && !this.$('#lv-how').hidden);   // (the 조작법 card stands there: it says how to go on)
    if (!r.on) return;
    const sec = Math.max(1, Math.ceil(r.ms / 1000));
    const who = this.rival && this.rival.name ? `${this.rival.name} 님` : '상대';
    if (text) text.textContent = this.practice ? '계속하기를 누르면 이어짐' : r.mine ? `내가 멈춤 · ${sec}초 뒤 자동으로 계속 · 남은 횟수 ${Number.isFinite(r.left) ? r.left : ''}` : `${who}이 멈춤 · ${sec}초 뒤 자동으로 계속`;
    if (go) go.hidden = !r.mine;
  }

  /** The card's line about the two 확인 presses, and its button (while the match waits for them). */
  drawHow() {
    const line = this.$('#lv-how-wait');
    const btn = this.$('#lv-how-ok');
    if (!line || !btn) return;
    line.hidden = !this.hold;
    btn.disabled = this.hold && this.okMine;
    btn.textContent = this.hold && this.okMine ? '확인 완료' : this.hold ? '확인 · 준비 완료' : '확인';
    this.drawLevel();
    if (!this.hold) return;
    const chip = (who, ok) => `<span class="lv-ok${ok ? ' is-on' : ''}">${who} ${ok ? '확인 완료' : '대기 중'}</span>`;
    line.innerHTML = this.practice
      ? `<b>확인을 누르면 경기 시작</b>${this.away ? '' : '<small>30초 뒤 자동 시작</small>'}${this.friend ? this.gapHTML() : ''}`
      : `<b>두 사람 모두 확인하면 경기 시작</b><span class="lv-oks">${chip('나', this.okMine)}${chip('상대', this.okTheirs)}</span><small>30초 뒤 자동 시작</small>`;
    this.moreHow();
  }

  /**
   * A 한 판 says before the 확인 how strong the computer plays the other seven: the same three as 연습 and 친선 경기, and the same choice (settings.level). Here and
   * nowhere else, because every way into the match comes past this card. No ticket: none is asked for one.
   */
  drawLevel() {
    const el = this.$('#lv-how-lv');
    if (!el) return;
    el.hidden = !(this.away && this.hold) || this.okMine;
    if (el.hidden) return;
    if (!el.childElementCount) el.innerHTML = `<span id="lv-how-lvk">난이도</span><div class="seg st-lv" role="group" aria-labelledby="lv-how-lvk">${LEVELS.map((l) => `<button type="button" data-act="level" data-v="${l.id}" aria-pressed="${l.id === this.hand.level}">${esc(l.name)}</button>`).join('')}</div>`;
    for (const b of el.querySelectorAll('[data-v]')) b.setAttribute('aria-pressed', String(b.dataset.v === this.hand.level));
  }
  setLevel(id) {
    if (!this.away || !this.hold || this.okMine || !isLevel(id) || !this.session.level(id)) return;
    this.sfx('click');
    this.hand.level = id;
    this.onNewest((save) => { L.setSetting(save, 'level', id); if (this.away.run) this.away.run = levelAway(save, this.away.run, LEVELS.findIndex((l) => l.id === id)); });   // (the match has begun behind the card)
    const t = this.$('#lv-title');
    if (t) t.textContent = this.titleOf();
    this.drawLevel();
  }
  /** What stands over a match by hand: the ground, the round, the 난이도. */
  titleOf() { const h = this.hand; return `${h.def.name}${h.roundName ? ` · ${h.roundName}` : ''}${h.first ? '' : levelWord(h.level)}`; }

  /** Against the seven of somebody who is not there: both teams' true strength, and that the difference counts half (league.js AWAY_GAP). */
  gapHTML() {
    const { team, opp } = this.hand, less = team.power !== opp.power;
    return `<span class="lv-how-vs">경기력 나 <b class="num">${esc(team.power)}</b> · ${esc(opp.short)} <b class="num">${esc(opp.power)}</b></span>${less ? '<span class="lv-how-vs">카드 차이는 반만 셈해요</span>' : ''}<small>결과와 난이도는 ${esc(this.friend.name)} 님도 볼 수 있어요</small>`;
  }

  /** live-net's word on the 확인 presses: { mine, theirs, go } (go = the match kicks off now). */
  onReady(r) {
    if (!this.hold) return;
    this.okMine = this.okMine || !!r.mine;
    this.okTheirs = !!r.theirs;
    // the line is open: the card says what the match waits for, the "연결하는 중" banner under it goes
    const banner = this.$('#lv-banner');
    if (banner && !r.go) banner.hidden = true;
    if (r.go) {
      this.hold = false;
      this.drawHow();
      // a player who did not press keeps the card a little longer - not where it lies on the touch controls
      const pad = this.$('#lv-pad');
      const onPad = !!pad && this.win.getComputedStyle(pad).display !== 'none';
      if (this.okMine || onPad) this.showHow(false); else this.showHow(true, HOW_LATER_MS);
      return;
    }
    this.drawHow();
  }

  draw() {
    const half = this.mine.half;
    this.root.innerHTML = `<div class="wrap lv">
      <header class="view-head"><button type="button" data-act="quit" aria-label="경기 나가기">${ic('back', 22)}</button><h1 id="lv-title">${this.hand ? esc(this.titleOf()) : this.practice ? `<span class="lv-wide">컴퓨터와 </span>${esc(`연습${levelWord(L.settingLevel(this.app.save))}`)}` : this.cup ? esc(this.cup.title || '온라인 토너먼트') : this.bet > 0 ? `코인 내기 ${fmt(this.bet)}` : this.fromFriends ? '친선 경기' : '온라인 대전'}</h1><span class="lv-keys" id="lv-keys" aria-hidden="true"><b>방향키</b>·<b>WASD</b> 이동 · <b>스페이스</b> 패스, 길게 슛 · <b>Shift</b> 드리블${this.practice ? '' : ' · <b>M</b> 마이크'}</span>
        ${this.practice ? '' : `<div class="lv-voice" id="lv-voice" hidden>
        <button type="button" class="lv-vbtn" id="lv-mic" data-act="mic" aria-pressed="false">${MIC_SVG}<span>마이크 켜기</span><i class="lv-vlv" id="lv-mic-lv" aria-hidden="true"><b></b></i></button>
        <button type="button" class="lv-vbtn is-on" id="lv-spk" data-act="spk" aria-pressed="true">${SPK_SVG}<span>상대 소리 켜짐</span><i class="lv-vlv" id="lv-spk-lv" aria-hidden="true"><b></b></i></button>
        <span class="lv-vsay" id="lv-vsay" role="status" aria-live="polite"></span>
      </div>`}
        <button type="button" class="lv-vbtn lv-pausebtn" id="lv-pause" data-act="pause" aria-pressed="false" title="일시정지" aria-label="일시정지">${tabler('player-pause', 18)}<span>일시정지</span></button>
        <button type="button" class="lv-vbtn lv-howbtn" id="lv-howbtn" data-act="how" aria-expanded="false" aria-controls="lv-how" title="조작법" aria-label="조작법">${tabler('device-gamepad-2', 18)}<span>조작법</span></button>
        <span class="en" aria-hidden="true">${this.hand ? 'MATCH' : this.practice ? 'PRACTICE' : this.cup ? 'CUP' : this.bet > 0 ? 'BET' : this.fromFriends ? 'FRIENDLY' : 'LIVE'}</span></header>
      <div class="lv-board" role="status" aria-live="polite">
        <span class="lv-team is-home"><i class="lv-kit" style="background:${this.kits[0].shirt}" aria-hidden="true"></i><b id="lv-n0"></b></span>
        <span class="lv-score"><b class="num" id="lv-s0">0</b><i aria-hidden="true">:</i><b class="num" id="lv-s1">0</b></span>
        <span class="lv-team is-away"><b id="lv-n1"></b><i class="lv-kit" style="background:${this.kits[1].shirt}" aria-hidden="true"></i></span>
        <span class="lv-clockbox">${tabler('stopwatch', 16)}<span class="lv-clock num" id="lv-clock">1'</span></span>
      </div>
      <div class="lv-stage" id="lv-stage">
        <p class="lv-pop" id="lv-pop" aria-hidden="true" hidden></p>
        <div class="lv-pk" id="lv-pk" hidden>
          <p class="lv-pk-h"><b>승부차기</b><span class="num" id="lv-pk-sc"></span></p>
          <p class="lv-pk-marks" id="lv-pk-marks" aria-hidden="true"></p>
          <p class="lv-pk-say" id="lv-pk-say" role="status" aria-live="polite"></p>
          <p class="lv-pk-view">골대를 정면으로 바라본 방향</p>
          <div class="lv-pk-btns" id="lv-pk-btns">
            <button type="button" class="lv-pk-b" data-act="pk" data-g="-1">왼쪽<small>A · ←</small></button>
            <button type="button" class="lv-pk-b" data-act="pk" data-g="0">가운데<small>스페이스</small></button>
            <button type="button" class="lv-pk-b" data-act="pk" data-g="1">오른쪽<small>D · →</small></button>
          </div>
        </div>
        <div class="lv-paused" id="lv-paused" role="status" aria-live="polite" style="max-height:100%;overflow:auto;padding:min(18px,1.2vw) 26px;gap:min(8px,1vw)" hidden><b>일시정지</b><span id="lv-paused-t"></span><div id="lv-vols" style="width:min(340px,70vw)"></div><button type="button" class="btn btn-primary btn-sm" data-act="pause" id="lv-resume">${tabler('player-play', 16)}<span>계속하기</span></button></div>
        <div class="lv-keysig" id="lv-keysig" aria-hidden="true"><span class="lv-kcap" id="lv-kcap-space" hidden><kbd>스페이스</kbd><b></b></span><span class="lv-kcap" id="lv-kcap-shift" hidden><kbd>Shift</kbd><b>드리블</b></span></div>
        <p class="lv-banner" id="lv-banner">${this.practice ? '준비' : '상대와 연결하는 중이에요'}</p>
        ${howHTML()}
        <div class="lv-end" id="lv-end" hidden><p class="lv-end-text" id="lv-end-text" role="status" tabindex="-1"></p><div class="lv-end-btns">${this.friendly ? '' : `<button type="button" class="btn btn-primary" data-act="again">${tabler('rotate-clockwise', 18)}<span>다시 연습</span></button>`}<button type="button" class="btn ${this.friendly ? 'btn-primary' : 'btn-ghost'}" data-act="back">${this.fromFriends ? '친구 목록으로' : '온라인 대전으로'}</button></div></div>
      </div>
      <div class="lv-pad" id="lv-pad">
        <div class="lv-stick" id="lv-stick" role="application" aria-label="이동 스틱"><i class="lv-knob" id="lv-knob" aria-hidden="true"></i></div>
        <div class="lv-btns">
          <button type="button" class="lv-btn is-c" id="lv-c">${tabler('run', 20)}드리블</button>
          <button type="button" class="lv-btn is-a" id="lv-a">${tabler('shoe', 20)}패스<small>태클</small></button>
          <button type="button" class="lv-btn is-b" id="lv-b">${tabler('ball-football', 20)}슛<small>태클</small></button>
        </div>
      </div>
      <p class="lv-help" id="lv-help"><span class="lv-help-k">이동 <b>방향키</b> 또는 <b>W A S D</b> · <b>스페이스</b> 짧게 누르면 패스, 길게 누르면 슛, 공이 없을 때는 태클, 공이 떠서 올 때는 점프 헤딩. 오래 누를수록 선수 아래의 슛 게이지가 차서 더 세게 차요. 앞에 있는 동료 쪽으로 방향을 누른 채 패스하면 스루 패스. 공을 가지고 <b>Shift</b>(또는 <b>C</b>)를 누르면 드리블로 수비수를 뚫고 나가요. 공이 없을 때 <b>Shift</b>를 누르고 있으면 전력 질주, <b>Q</b>는 선수 교체. 플레이스타일이 있는 선수는 이름 옆에 로고가 보이고, 발동되면 그 선수 옆에 로고가 떠요. </span>공을 가진 선수, 공에 가장 가까운 선수를 내가 움직여요${this.first ? '. 골을 넣으면 곧 끝나요. 빌린 팀이라 보상과 기록은 없어요' : this.hand ? (this.counts ? '. 이 점수가 그대로 경기 결과, 중간에 나가면 0 : 3 패배예요' : '. 친선 경기라서 코인과 트로피는 그대로예요') : this.practice ? '. 연습이라 보상과 기록은 없어요' : this.cup ? '. 온라인 토너먼트라서 지면 탈락이에요' : this.bet > 0 ? '. 이기면 건 코인을 모두 가져가요' : this.fromFriends ? '. 친선 경기라서 코인과 트로피는 그대로예요' : this.friendly ? '. 코인과 트로피는 그대로예요' : half && G.BESTXI_HALVES ? '. 베스트 VII라서 보상과 트로피가 절반이에요' : ''}.</p>
    </div>`;
    if (this.first) this.guide = new Guide(this.root);
    else {
      this.showHow(true, this.hold ? 0 : howSeen() < HOW_FIRST_N ? HOW_FIRST_MS : HOW_LATER_MS);
      this.drawHow();
      howCount();
    }
    const box = this.$('#lv-stage'), reduced = () => !!this.app.reducedMotion;
    if (this.app.volumeSliders) this.app.volumeSliders(this.$('#lv-vols'), 'lv');   // 음악 · 관중 · 효과음 · 화면 소리 (snd/volumes.js)
    this.view = createMatchView(box, { me: this.me, kits: this.kits, venue: this.venue, quality: 'auto', reduced, fx: () => this.fxOn(),
      // (a phone held sideways: the score lies over the top of the stage)
      cover: () => { const a = this.$('.lv-board').getBoundingClientRect(), b = box.getBoundingClientRect(); return a.height && a.top < b.bottom ? a.bottom - b.top : 0; } });
    // (a match of two people never waits for the picture: only a 연습 can, view/show.js)
    this.story = createShow({ box, view: this.view, sound: this.sound, me: this.me, reduced, stands: () => this.stopped(), left: (f) => this.left(f), ask: () => this.input.skip(), begins: START_TICK,
      again: (goals) => !this.first || goals[goals.length - 1].side === this.me,
      hold: this.practice ? (ms) => !!this.session && this.session.hold(ms) : null, free: () => !this.input.charge });
  }

  bind() {
    const shownAt = this.clock();
    this.input = new MatchInput(this.root, this.win, {
      on: () => !this.ended,
      still: () => !this.started || this.hold || this.stopped(),
      ball: () => this.onBall(),
      coming: () => this.onItsWay(),
      send: (m) => { if (this.session) this.session.setInput(m); },
      gauge: () => { if (!this.raf) this.frame(); },   // (a page that draws no frames)
      sig: (kind, down) => this.keySig(kind, down),
      first: () => this.voiceKick(),
      // the card waits for my 확인: the kick key is that button too (not the press that has just brought the card up)
      // (with the keyboard on one of the 난이도 it chooses that)
      ok: () => { if (!this.hold) return false; const at = this.root.ownerDocument.activeElement, lv = at && at.closest && at.closest('#lv-how-lv [data-v]'); if (lv && isLevel(lv.dataset.v)) { this.setLevel(lv.dataset.v); return true; } if (this.clock() - shownAt > 500) this.$('#lv-how-ok').click(); return true; },
      pkOpen: () => this.pkOpen,
      pkChoose: (k) => this.pkChoose(k), pkSide: (g) => this.pkSide(g),
      pause: () => this.togglePause(),
      mic: () => { if (!this.voice) return false; this.toggleMic(); return true; },
      plan: (n, again) => { const now = this.input.plan >= 0 ? this.input.plan : L.settingPlan(this.app.save), code = PLANS[again && PLANS[n].code === now ? 0 : n].code; this.setPlan(code); this.pop(`전술 ${planSay(code).name}`, 'plan'); },
      plate: () => this.pop(PLANS.map((x, i) => `${i + 1} ${x.name}`).join(' · '), 'plan'),   // (until the HUD has its plate)
      device: (kind, names) => this.playsWith(kind, names),
      away: () => { if (this.practice && this.started && !this.hold && !this.stopped()) this.session.pause(true); },
      stir: () => { this.stirred = this.clock(); this.story.stir(); },
      story: () => this.story.skippable,
    });
    this.root.dataset.in = this.input.device;
    this.$('.lv-how-mid').addEventListener('scroll', () => this.moreHow(), { passive: true });
    // the page goes away (closed, reloaded): that is leaving the match. The other player hears it at once - and has his
    // win, not "the line broke at 0 : 0" -, and what it cost me is told at the next start (noteLeft)
    // (a match of the 경기장 may be gone on with once: where it stands is noted, league.js handPlace)
    this.onHide = () => { if (this.counts && !this.ended) { this.note(true); if (!this.lost) writeBeat(null); } if (this.away && this.started && !this.ended) { this.noteAway(true); writeBeat(null); } if (this.practice || this.ended) return; this.closing = true; try { this.session.leave(); } catch (err) { /* gone */ } };
    this.win.addEventListener('pagehide', this.onHide);
    this.root.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'pause') { try { b.blur(); } catch (err) { /* ignore */ } this.togglePause(); return; }
      if (b.dataset.act === 'mic') { try { b.blur(); } catch (err) { /* ignore */ } this.toggleMic(); return; }
      if (b.dataset.act === 'spk') { try { b.blur(); } catch (err) { /* ignore */ } this.toggleSpk(); return; }
      if (b.dataset.act === 'how') { try { b.blur(); } catch (err) { /* ignore */ } if (this.first && this.started && !this.ended) { this.readHow(this.$('#lv-how').hidden); return; } this.showHow(this.hold || this.$('#lv-how').hidden, 0); return; }
      if (b.dataset.act === 'fx') { this.setFx(!this.fxWanted()); return; }
      if (b.dataset.act === 'level') { this.setLevel(b.dataset.v); try { b.blur(); } catch (err) { /* ignore */ } return; }   // (the kick key is the 확인 again)
      if (b.dataset.act === 'plan') { this.setPlan(Number(b.dataset.code)); return; }
      if (b.dataset.act === 'how-close') {
        if (this.first) { this.readHow(false); return; }
        if (!this.hold) { this.showHow(false); return; }
        // before kick-off the press is my 확인: the card stays and shows who the match waits for
        this.okMine = true;
        this.sfx('click');
        this.drawHow();
        if (this.session && typeof this.session.ready === 'function') this.session.ready();
        return;
      }
      if (b.dataset.act === 'quit') { if (this.ended || this.doneAt) this.home(); else this.quit(); }
      else if (b.dataset.act === 'again') this.app.go('live', { practice: true, at: this.at });
      else if (b.dataset.act === 'back') this.home();
      else if (b.dataset.act === 'first-again') { this.sfx('click'); this.app.go('live', { first: true }); }
      else if (b.dataset.act === 'first-draft') this.toDraft();
      else if (b.dataset.act === 'pk') this.pkSide(Number(b.dataset.g));
    };
  }

  /**
   * The key tag above the pitch: 스페이스 with what it does now (패스, 길게 누르면 슛 / 슛 모으는 중 / 태클) and Shift
   * with 드리블 or 질주. Up while the key is down, and for KEY_SIG_MS after. Without a `kind` both tags go at once.
   */
  keySig(kind, down) {
    if (!kind) {
      if (this.sig) { clearTimeout(this.sig.hold); clearTimeout(this.sig.t.space); clearTimeout(this.sig.t.shift); }
      for (const k of ['space', 'shift']) { const el = this.$(`#lv-kcap-${k}`); if (el) { el.hidden = true; el.classList.remove('is-down'); } }
      return;
    }
    const el = this.$(`#lv-kcap-${kind}`);
    if (!el) return;
    const lab = el.querySelector('b');
    this.sig = this.sig || { t: {}, hold: 0, at: 0, mine: false };
    clearTimeout(this.sig.t[kind]);
    if (down) {
      el.querySelector('kbd').textContent = this.input.names[kind === 'space' ? 'kick' : 'run'];
      if (kind === 'shift') lab.textContent = this.onBall() ? '드리블 · 질주' : '전력 질주';
      if (kind === 'space') {
        this.sig.mine = this.onBall();
        this.sig.at = this.clock();
        lab.textContent = this.sig.mine ? '패스 · 길게 누르면 슛' : this.inAir() ? '점프 · 헤딩' : '태클';
        clearTimeout(this.sig.hold);
        if (this.sig.mine) this.sig.hold = setTimeout(() => { if (this.input.spaceDown && el.isConnected) lab.textContent = '슛 모으는 중'; }, HOLD_MS);
      }
      el.hidden = false;
      el.classList.add('is-down');
      return;
    }
    if (el.hidden) return;
    if (kind === 'space') {
      clearTimeout(this.sig.hold);
      if (this.sig.mine) lab.textContent = this.clock() - this.sig.at >= HOLD_MS ? '슛' : '패스';
    }
    el.classList.remove('is-down');
    this.sig.t[kind] = setTimeout(() => { el.hidden = true; }, KEY_SIG_MS);
  }

  clock() { return this.win.performance && typeof this.win.performance.now === 'function' ? this.win.performance.now() : Date.now(); }

  /** The man I steer has the ball; a pass is on its way to him. */
  onBall() { const f = this.film.newest; return !!f && f.ball.owner === f.ctl[this.me]; }
  /** A ball that is nobody's is up in the air, not far from the man I steer: the kick key is his jump (live-kick.js jump). */
  inAir() { const f = this.film.newest, p = f && f.players && f.players[f.ctl[this.me]]; return !!p && f.ball.owner < 0 && (f.ball.z || 0) > 1.2 && Math.hypot(f.ball.x - p.x, f.ball.y - p.y) < 12; }
  onItsWay() { const f = this.film.newest; return !!f && f.ball.owner < 0 && f.ball.to >= 0 && f.ball.to === f.ctl[this.me]; }

  /** 일시정지 is on. */
  stopped() { return !!(this.pz && this.pz.on); }
  /** The gamepad is the match's (else it moves over the screen: the 확인 card, the pause, a question, the result). */
  padIsMine() { return this.started && !this.ended && !this.hold && !this.stopped() && !this.root.ownerDocument.querySelector('dialog[open]'); }
  /** B or Start while the match stands still lets it go on. */
  unpause() { if (!this.stopped() || this.ended) return false; this.togglePause(); return true; }

  /** Another device from now on ('keys' | 'touch' | 'pad'): the words name its buttons. A pad says once what is where. */
  playsWith(kind, names) {
    this.root.dataset.in = kind;
    this.keySig('', false);
    if (kind !== 'pad' || this.padTold) return;
    this.padTold = true;
    this.app.toast(`게임패드 연결 · ${names.pass} 패스와 태클 · ${names.shot} 슛 · ${names.run} 질주 · ${names.other} 선수 교체`, { kind: 'info' });
  }
  /** What the touch buttons do now: with the ball 드리블, 패스 and 슛, without it another player and two tackles. */
  padSays(f) {
    const b = f.ball, i = b.owner >= 0 ? b.owner : b.to, ball = i >= 0 && (i < 7 ? 0 : 1) === this.me;
    if (ball === this.padBall) return;
    this.padBall = ball;
    const pad = this.$('#lv-pad'), c = this.$('#lv-c');
    if (pad) pad.dataset.ball = ball ? '1' : '0';
    if (c) c.innerHTML = ball ? `${tabler('run', 20)}드리블` : `${tabler('arrows-exchange', 20)}교체`;
  }

  /** 전술: another plan from now on (a code of live-tactics.js), kept for the next match too. */
  setPlan(code) {
    this.input.setPlan(code);
    if (!this.first && L.setSetting(this.app.save, 'plan', code)) { try { this.app.commit(); } catch (err) { /* it still holds for this match */ } }
  }

  /** 승부차기: the ways are named as the goal is seen from the pitch, by the one who kicks: 왼쪽 · 가운데 · 오른쪽 (the owner, 2026-12-25: "왼쪽 오른쪽이 위 아래로 표시되는 문제").
   * g = -1 left, 0 middle, 1 right -> the way the match knows (1 = the side of the goal with the smaller y, 2 the middle, 3 the other). The side that kicks first shoots at the goal on the right: its left is the smaller y. */
  pkWay(g, pk) { return !g ? 2 : (pk.side === 0) === (g < 0) ? 1 : 3; }
  pkSide(g) { const pk = this.pkNow; if (pk && (g === -1 || g === 0 || g === 1)) this.pkChoose(this.pkWay(g, pk)); }
  /** 승부차기: my direction for the kick (1 · 2 가운데 · 3, as the match knows them), once. */
  pkChoose(k) {
    const pk = this.pkNow;
    if (!this.pkOpen || !pk || !(k >= 1 && k <= 3) || this.input.pkN === pk.n) return;
    this.sfx('click');
    this.input.pick(k, pk.n);
    this.pkPaint(pk);
  }

  /** The 승부차기 panel from the newest picture. */
  pkPaint(pk) {
    const box = this.$('#lv-pk');
    if (!box) return;
    this.pkNow = pk;
    if (!pk) { this.pkOpen = false; if (!box.hidden) box.hidden = true; return; }
    const me = this.me;
    const kicking = pk.side === me;
    const open = pk.stage === 0 && pk.t <= PK_PICK_S;
    const chosen = this.input.pkN === pk.n;
    this.pkOpen = open && !chosen && !this.ended;
    const set = (id, v) => { const el = this.$(id); if (el && el.textContent !== v) el.textContent = v; };
    set('#lv-pk-sc', `나 ${pk.sc[me]} : ${pk.sc[1 - me]} 상대`);
    const marks = (l) => l.map((g) => (g ? '●' : '×')).join(' ') || '·';
    set('#lv-pk-marks', `나 ${marks(pk.log[me])}   상대 ${marks(pk.log[1 - me])}`);
    const DIR = [1, 2, 3].map((k) => ['왼쪽', '가운데', '오른쪽'][[-1, 0, 1].find((g) => this.pkWay(g, pk) === k) + 1]);
    let say = '';
    if (pk.stage === 1) {
      const out = pk.goal ? (kicking ? '골!' : '실점') : (kicking ? '막혔어요' : '막았어요!');
      say = pk.t < 1.33 ? `${out} · 킥 ${DIR[pk.kd]} · 키퍼 ${DIR[pk.gd]}` : `킥 ${DIR[pk.kd]} · 키퍼 ${DIR[pk.gd]}`;
    } else if (!open) say = kicking ? '내가 찰 차례 · 곧 방향 선택' : '상대가 찰 차례 · 곧 막을 방향 선택';
    else {
      const sec = Math.max(1, Math.ceil(pk.t));
      say = chosen ? `${DIR[this.input.pkK - 1]} 선택 · 상대를 기다리는 중` : `${kicking ? '찰 방향 선택' : '막을 방향 선택'} · ${sec}초 · 안 고르면 가운데`;
    }
    set('#lv-pk-say', say);
    box.dataset.turn = kicking ? 'kick' : 'keep';
    for (const b of box.querySelectorAll('.lv-pk-b')) {
      const k = this.pkWay(Number(b.dataset.g), pk);
      b.disabled = !this.pkOpen;
      b.classList.toggle('is-on', chosen && pk.stage === 0 && this.input.pkK === k);
    }
    if (box.hidden) box.hidden = false;
  }

  onStart({ teams, names, seconds }) {
    this.seconds = seconds;
    const app = this.app;
    if (this.bet > 0 && !this.betTaken) {
      // the stake leaves the purse now: a game that is closed in the middle has lost it
      if ((Number(app.save.coins) || 0) < this.bet) { app.toast('코인이 부족해서 내기 경기를 시작할 수 없음', { kind: 'bad' }); this.session.leave(); return; }
      moveCoins(app, -this.bet);
      this.betTaken = true;
    }
    if (!this.free) {
      const r = G.startLiveDuel(app.save, this.at, app.now());   // the match counts from here
      if (!r.ok) { this.session.leave(); return; }
      try { app.store.save(app.save); } catch (err) { console.error('[live] store.save', err); }
    }
    if (this.arena) {
      const r = G.arenaLiveBegin(app.save, app.now());
      if (!r.ok) { app.toast(r.reason, { kind: 'bad' }); this.arena = false; } else { try { app.store.save(app.save); } catch (err) { console.error('[live] store.save', err); } }
    }
    this.started = true;
    if (!this.practice || this.counts || this.away) { this.beat(); this.beatT = setInterval(() => this.beat(), BEAT_MS); }
    this.teams = teams;
    this.names = names;
    // (after the beat: another window settles a match nobody plays)
    if (this.away) this.onNewest((save) => { this.away.run = beginAway(save, { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, uid: this.friend.uid, day: kstDay(app.now()), power: [this.hand.team.power, this.hand.opp.power], level: LEVELS.findIndex((l) => l.id === this.hand.level) }); });
    this.view.setTeams(teams);
    this.story.setTeams(teams, names);
    for (const side of [0, 1]) {
      const el = this.$(`#lv-n${side}`);
      if (el) el.textContent = side === this.me ? `${names[side]} (나)` : names[side];
    }
    this.sfx('spin');
    const loop = () => { this.raf = this.win.requestAnimationFrame(loop); this.frame(); };
    try { this.raf = this.win.requestAnimationFrame(loop); } catch (err) { this.raf = 0; }
  }

  /** What is at stake in this match, for BEAT_KEY: [kind, coins]. */
  stake() { return this.cup ? ['cup', Number(this.cup.fee) || 0] : this.bet > 0 ? ['bet', this.bet] : ['', 0]; }
  /** "This match is on", said again and again to the other tabs of this browser. */
  beat() { if (this.lost) return; const [k, n] = this.stake(); writeBeat({ k, n }); }
  beatOff() {
    if (!this.beatT) return;
    clearInterval(this.beatT);
    this.beatT = 0;
    if (this.lost) return;   // (the window that plays it now would lose it as given up)
    const [k, n] = this.stake();
    if (this.closing && k) noteLeft(k, n); else writeBeat(null);
  }

  /** The newest moment of the match (live-net): kept for the picture, which follows at its own pace (frame). */
  onFrame(f, at) {
    this.film.push(f, at);
    this.last = f;
    if (this.counts) this.note(false);
    if (this.away) this.noteAway(false);
    if (this.first && this.firstGoes(f)) return;
    if (!this.raf) this.frame();   // a page that draws no frames (a test) still shows the newest one
  }

  /** The match of this screen still waits in `save` for it (league.js handBack). */
  owns(save) { this.lost = !G.handBack(save, this.kept); return !this.lost; }

  /** Where the match stands goes into the save: at every goal, at a new part of it, every NOTE_S seconds, and when the page goes away. */
  note(now) {
    const f = this.last;
    if (!f || this.ended) return;
    const key = `${f.goals.length} ${f.et} ${f.phase === 'pens'}`;
    if (!now && key === this.noted && f.clock - this.notedAt < NOTE_S) return;
    this.noted = key; this.notedAt = f.clock;
    if (!this.owns(this.app.save) || !G.handPlace(this.app.save, { clock: f.clock, et: !!f.et, pens: f.phase === 'pens', goals: f.goals })) return;
    try { this.app.store.save(this.app.save); } catch (err) { console.error('[live] store.save', err); }
  }

  /** do(save) on the newest save there is, kept and shared: a save that is refused is taken over, and it is done on that one. Returns what it returned at last. */
  onNewest(fn) {
    const app = this.app;
    let out;
    for (let k = 0; k < 3; k++) {
      try { if (typeof app.syncFromOtherTab === 'function') app.syncFromOtherTab(); } catch (err) { console.error('[live] sync', err); }
      const save = app.save;
      try { out = fn(save); app.commit(); } catch (err) { console.error('[live] away', err); }
      if (app.save === save) return out;
    }
    return out;
  }

  /** Where a 한 판 stands at the frame f: the score, the minute, and which of their cards scored most. */
  awayAt(f) {
    const foe = this.hand.opp.players;
    return { score: [f.score[0], f.score[1]], minute: Math.min(90, minuteOf(f.clock, this.seconds)), card: topScorer(f.goals.filter((g) => g.side === 1 && g.slot >= 0).map((g) => (foe[g.slot] || {}).id)) };
  }
  /** ... goes into the save at every goal, every NOTE_S seconds while I am behind (the minute is told), and when the page goes away. */
  noteAway(now) {
    const f = this.last, run = this.away.run;
    if (!f || !run || this.ended) return;
    const key = `${f.goals.length}`, behind = f.score[0] < f.score[1];
    if (!now && key === this.noted && !(behind && f.clock - this.notedAt >= NOTE_S)) return;
    if (!now && this.noted === '' && !f.goals.length) { this.noted = key; return; }   // (0 : 0 is what the beginning wrote)
    this.noted = key; this.notedAt = f.clock;
    if (!noteAway(this.app.save, run, this.awayAt(f))) return;
    try { this.app.store.save(this.app.save); } catch (err) { console.error('[live] store.save', err); }
  }
  /** Leaving now costs or loses something: a 한 판 under way that is not level. */
  asks() { return !!this.away && this.started && !this.ended && !!this.last && this.last.score[0] !== this.last.score[1]; }

  /** One picture of the display: the match goes on to this moment, with what is pressed now, and this moment is shown. */
  frame() {
    if (!this.session || !this.root.isConnected) return;
    this.input.poll();
    this.session.pump();
    if (this.ended) return;   // that was its last step (onEnd has shown it)
    const now = this.clock(), f = this.film.frame(now);
    if (f) this.show(f, now);
  }

  /** A moment of the match: what has happened up to it - told once to the picture, the sound and the words -, and how it looks. */
  show(f, now) {
    f.hand = this.input.hand(now);
    for (const ev of this.film.news(f)) {
      this.view.cue(ev);
      this.sound.event(ev);
      if (POP[ev.name]) this.pop(POP[ev.name], ev.name);
      if (this.guide) this.guide.event(ev);
      const felt = this.input.device === 'pad' && this.fxOn() ? feltOf(ev, this.me, f.ctl[this.me]) : null;
      if (felt) rumble(this.win, ...felt);
    }
    this.padSays(f);
    this.sound.scene(sceneOf(f, { me: this.me, left: this.left(f), venue: this.venue }));
    this.view.setFrame(this.story.frame(f, now));
    if (this.guide) this.guide.frame(f, now, { ...this.guide.device(this.input), moving: this.input.moving, told: this.story.telling || this.story.skippable });
    this.view.draw(now); for (const m of this.view.heard()) this.sound.mark(m);
    this.words(f);
  }

  /** So many seconds of the match are still to be played at the frame f. */
  left(f) { return Math.max(0, this.seconds + (f.et ? ET_SECONDS : 0) - f.clock); }

  /** A word for what just happened, over the pitch for a moment (the user's "상황별 글자도 뜨게 (예 : Miss)", 2026-12-20). */
  pop(text, kind) {
    const el = this.$('#lv-pop');
    if (!el) return;
    if (this.popT) clearTimeout(this.popT);
    el.textContent = text;
    el.dataset.kind = kind;
    el.hidden = false;
    el.classList.remove('is-in');
    void el.offsetWidth;   // the animation starts again
    el.classList.add('is-in');
    this.popT = setTimeout(() => { this.popT = 0; el.hidden = true; }, POP_MS);
  }

  /** The match is over: its last moment is shown at rest, and the frame loop ends. */
  freeze() {
    try { if (this.raf) this.win.cancelAnimationFrame(this.raf); } catch (err) { /* ignore */ }
    this.raf = 0;
    const last = this.film.still();
    if (last && this.root.isConnected) this.show({ ...last, phase: 'over' }, this.clock());
    this.sound.stop();
  }

  /** The words over the picture: the score, the clock, the 승부차기 panel, the banner. */
  words(f) {
    const set = (id, v) => { const el = this.$(id); if (el && el.textContent !== v) el.textContent = v; };
    set('#lv-s0', String(f.score[0]));
    set('#lv-s1', String(f.score[1]));
    set('#lv-clock', f.pk ? 'PK' : f.et ? '연장' : f.phase !== 'over' && f.clock >= this.seconds ? '90+' : `${minuteOf(f.clock, this.seconds)}'`);   // (90+: the last attack, live-sim.js goesOn)
    this.pkPaint(f.phase === 'pens' ? f.pk : null);
    const banner = this.$('#lv-banner');
    if (!banner) return;
    let text = '';
    if (f.phase === 'ready') text = f.et ? '연장전 · 먼저 넣으면 승리' : '준비';
    else if (f.phase === 'goal' && f.goals.length && this.teams) {
      const g = f.goals[f.goals.length - 1], own = g.slot < 0;
      // an own goal: the one who put it in plays for the other side
      const pl = own ? this.teams[1 - g.side].players[-g.slot - 1] : this.teams[g.side].players[g.slot];
      text = `${own ? '자책골' : '골!'} ${pl.name}`;
    } else if (f.phase === 'over') text = '경기 종료';
    if (banner.textContent !== text) banner.textContent = text;
    if (banner.hidden !== !text) banner.hidden = !text;
    if (banner.dataset.kind !== f.phase) banner.dataset.kind = f.phase;
  }

  /** The tournament of this match goes on for me (cup4.js). */
  cupOn() { return !!this.cup && typeof this.cup.still === 'function' && this.cup.still(); }

  /** Off the match screen, back to where the match was asked. */
  home() {
    if (this.first) { this.app.go('lobby'); return; }
    if (this.away && this.away.from) { this.app.go(...awayBack(this.away.from, this.friend.uid)); return; }
    if (this.hand) { this.app.go('stadium', { tab: TAB_OF[this.hand.kind] || 'stadium' }); return; }
    if (this.cup) this.app.go('cup4');
    else if (this.arena || this.arenaRes) this.app.go('arena', { shown: this.arenaRes });
    else if (this.fromFriends) this.app.go('friends');
    else this.app.go('stadium', { tab: 'online' });
  }

  /** Leaves the match; where that costs something, or ends another player's match, it asks first. Resolves true when it was left. */
  async quit() {
    if (this.ended) {
      // it is over: nothing to ask. A tournament goes on in its room, and that is the way out of it
      if (!this.cupOn()) return true;
      this.home();
      return false;
    }
    if (this.leaveDlg) return false;
    const mine = this.asks();
    if ((!this.practice && (this.started || this.cup)) || this.counts || mine) {
      this.input.letGo();   // what is held now is let go over the question
      const stood = (this.counts || mine) && !this.stopped();
      if (stood) this.session.pause(true);
      const fee = this.cup ? this.stake()[1] : 0;
      const at = mine ? this.awayAt(this.last) : null;
      const text = mine ? (at.score[0] < at.score[1] ? `지금 나가면 ${at.minute}분 ${at.score[0]} : ${at.score[1]} 패배로 남고 ${this.friend.name} 님도 볼\u00a0수\u00a0있어요` : '지금 나가면 이 경기는 남지 않아요') : this.counts ? `${this.hand.def.name}${this.hand.roundName ? ` · ${this.hand.roundName}` : ''} · 지금 나가면 0 : 3 패배로 기록` : this.cup ? `온라인 토너먼트 · 지금 나가면 탈락${fee ? ' · 참가비는 돌아오지 않음' : ''}` : this.bet > 0 ? `코인 내기 ${fmt(this.bet)} · 지금 나가면 패배 · 건 코인을 잃음` : this.fromFriends ? '친선 경기 · 기록 없음. 친구의 경기도 함께 종료' : '온라인 대전 · 기록 없음. 상대의 경기도 함께 종료';
      const dlg = this.app.dialog({
        title: '경기를 나갈까요?',
        body: `<p class="dlg-text">${esc(text)}</p>`,
        actions: [{ label: '계속하기', kind: 'ghost', value: false }, { label: '나가기', kind: 'danger', value: true }],
      });
      this.leaveDlg = dlg;   // onEnd closes it when the match ends by itself
      const ok = (await dlg) === true;
      if (this.leaveDlg === dlg) this.leaveDlg = null;
      if (!ok || this.ended) { if (stood && !this.ended) this.session.pause(false); return false; }
    }
    this.session.leave();
    return true;
  }

  /** The match is over (or never began): settle it and show the result on the 경기장 screen. */
  onEnd(r) {
    if (this.ended) return;
    this.ended = true;
    // the match is over: the question before leaving, the keys, the picture and the microphone go off with it
    if (this.leaveDlg) { const dlg = this.leaveDlg; this.leaveDlg = null; try { dlg.close(false); } catch (err) { /* closed */ } }
    this.input.letGo();
    if (!this.counts) this.beatOff();   // (a match that counts: once its result is stored, or another window would book it as given up)
    this.voiceDown();
    this.hold = false;   // nothing waits for a 확인 any more
    this.drawHow();
    this.showHow(false);
    const stopped = this.$('#lv-paused');
    if (stopped) stopped.hidden = true;
    this.freeze();
    const app = this.app;
    if (this.first) { this.firstOver(r); return; }
    if (this.hand) { this.handOver(r); this.beatOff(); return; }
    if (this.practice) {
      // a 연습 changes nothing: its score stays on the screen with two ways on
      if (r.reason === 'quit') { this.later(() => { if (this.root.isConnected) app.go('stadium', { tab: 'online' }); }, 0); return; }
      const mine = r.score[0], theirs = r.score[1];
      const word = mine > theirs ? '승리' : mine < theirs ? '패배' : '무승부';
      const box = this.$('#lv-end'), text = this.$('#lv-end-text');
      const pad = this.$('#lv-pad'), help = this.$('#lv-help');
      if (pad) pad.hidden = true;
      if (help) help.hidden = true;
      const week = this.countPractice(r);
      this.sfx(mine > theirs ? 'record' : 'stop');
      this.lastStory(r, () => {
        if (text) text.textContent = `연습 종료 · ${mine} : ${theirs} ${word} · ${week || '보상과 기록 없음'}`;
        if (box) box.hidden = false;
        this.atEnd();
      });
      return;
    }
    if (this.cup) {
      // a tournament match: the room (cup4.js) counts it and comes back to the screen
      const banner = this.$('#lv-banner');
      if (banner) { banner.hidden = false; banner.textContent = '경기 종료'; banner.dataset.kind = 'over'; }
      this.pkPaint(null);
      try { this.cup.done(r, this.started); } catch (err) { console.error('[live] cup', err); }
      return;
    }
    if (this.friendly) {
      // a 친선 경기 changes nothing either: the score stays on the screen, with the way back to the friends
      const bet = this.betSettle(r);
      const home = () => { if (this.root.isConnected) this.home(); };
      if (!r.started || !this.started || r.reason === 'quit') {
        if (r.reason === 'version') app.toast('게임 버전이 달라요 · 두 기기 모두 새로 고침 후 다시', { kind: 'bad' });
        else if (r.reason === 'bet') app.toast('내기 금액이 서로 달라서 시작하지 않음', { kind: 'bad' });
        else if (r.reason === 'team') app.toast(this.role === 'host' ? '상대 팀을 확인할 수 없어 시작하지 않음 · 두 기기 모두 새로 고침 후 다시' : '내 팀을 확인할 수 없어 시작하지 않음 · 두 기기 모두 새로 고침 후 다시', { kind: 'bad' });
        else if (r.reason !== 'quit') app.toast(this.fromFriends ? '시작 실패 · 친구와 연결 끊김' : '시작 실패 · 상대와 연결 끊김', { kind: 'bad' });
        else if (bet && bet.out === 'loss' && !this.closing) app.toast(`경기를 나가서 패배 · 코인 -${fmt(bet.n)}`, { kind: 'bad' });
        // (an 아레나 round that kicked off and was left is a lost round)
        if (this.arena && this.started) this.arenaEnd(r.reason === 'quit' ? 'L' : 'void', r.score || [0, 0]);
        this.later(home, r.reason === 'quit' ? 0 : 50);
        return;
      }
      const sc = r.score || [0, 0];
      const mine = sc[this.me], theirs = sc[1 - this.me];
      const word = bet ? (bet.out === 'win' ? '승리' : bet.out === 'loss' ? '패배' : '무승부') : mine > theirs ? '승리' : mine < theirs ? '패배' : '무승부';
      const why = r.reason === 'left' ? (this.fromFriends ? ' 친구가 경기를 나갔어요.' : ' 상대가 경기를 나갔어요.') : r.reason === 'lost' ? ' 연결이 끊겨 그때 점수로 종료.' : '';
      const pkText = Array.isArray(r.pk) && mine === theirs ? ` (승부차기 ${r.pk[this.me]} : ${r.pk[1 - this.me]})` : '';
      const coin = bet ? (bet.out === 'win' ? `코인 +${fmt(bet.n)}` : bet.out === 'loss' ? `코인 -${fmt(bet.n)}` : '건 코인을 돌려받음') : '';
      const box = this.$('#lv-end'), text = this.$('#lv-end-text');
      this.pkPaint(null);
      if (this.arena) this.arenaEnd(r.void ? 'void' : r.reason === 'left' || mine > theirs ? 'W' : mine < theirs ? 'L' : 'D', sc);
      if (text) text.textContent = r.void ? `${bet ? '코인 내기' : this.fromFriends ? '친선 경기' : '온라인 대전'} 무효 · 상대와 연결이 끊김${bet ? ' · 건 코인을 돌려받음' : ''}` : bet ? `코인 내기 종료 · ${mine} : ${theirs}${pkText} ${word}.${why} ${coin} · 트로피 변동 없음` : `${this.fromFriends ? '친선 경기' : '온라인 대전'} 종료 · ${mine} : ${theirs} ${word}.${why} 코인과 트로피 변동 없음`;
      if (box) box.hidden = false;
      const pad = this.$('#lv-pad'), help = this.$('#lv-help');
      if (pad) pad.hidden = true;
      if (help) help.hidden = true;
      this.sfx(mine > theirs ? 'record' : 'stop');
      this.atEnd();
      return;
    }
    if (!r.started || !this.started) {
      if (r.reason === 'version') app.toast('게임 버전이 달라요 · 두 기기 모두 새로 고침 후 다시', { kind: 'bad' });
      else if (r.reason !== 'quit') app.toast('시작 실패 · 상대와 연결 끊김', { kind: 'bad' });
      this.later(() => { if (this.root.isConnected) app.go('stadium', { tab: 'online' }); }, 50);
      return;
    }
    const forfeit = r.reason === 'left' ? 'win' : r.reason === 'quit' ? 'loss' : '';
    const res = this.settle(r, forfeit);
    if (r.reason === 'left') app.toast('상대가 나가서 승리', { kind: 'good', icon: 'check' });
    else if (r.reason === 'lost') app.toast('연결이 끊겨 그때 점수로 종료', { kind: 'info', icon: 'info' });
    const banner = this.$('#lv-banner');
    if (banner) { banner.hidden = false; banner.textContent = '경기 종료'; banner.dataset.kind = 'over'; }
    this.later(() => { if (this.root.isConnected) app.go('stadium', { tab: 'online', shown: res && res.ok ? res : null }); }, r.reason === 'full' ? 1600 : 400);
  }

  /**
   * A 연습 that was played to its end counts for the goals that ask for one: 이번 주 도전 and the 감독 수첩 (goal-rules.js noteHand; no reward, no
   * record of the league). On the newest save there is, as every booking. Returns what it moved in the set of the week ('이번 주 도전 1 / 1'), or ''.
   */
  countPractice(r) {
    if (r.reason !== 'full') return '';
    const app = this.app, had = (save) => new Map(weekStatus(save, app.now()).goals.map((g) => [g.id, g.n]));
    try {
      for (let k = 0; k < 3; k++) {
        if (typeof app.syncFromOtherTab === 'function') app.syncFromOtherTab();
        const save = app.save, was = had(save);
        noteHand(save, { ...r, stats: { ...r.stats }, level: this.level }, app.now());   // (a copy of the numbers: the same match may be booked again on the save that took this one's place)
        const moved = weekStatus(save, app.now()).goals.find((g) => was.has(g.id) && g.n > was.get(g.id));
        app.commit();
        if (app.save === save) return moved ? `이번 주 도전 ${moved.n} / ${moved.of}` : '';
      }
    } catch (err) { console.error('[live] practice', err); }
    return '';
  }

  /** The 첫 경기 at its newest moment: a goal against is told short, and when it has run its course the card comes in the cut, before the match behind it stops. True: it has stopped. */
  firstGoes(f) {
    if (this.doneAt) { if (f.tick - this.doneAt >= FIRST_REST) { this.session.leave(); return true; } return false; }
    if (f.phase === 'goal' && f.goals[f.goals.length - 1].side !== this.me) {
      if (this.letIn[0] !== f.goals.length) this.letIn = [f.goals.length, f.tick];
      else if (this.letIn[1] && f.tick - this.letIn[1] > AGAINST_S * TICK_HZ) { this.letIn[1] = 0; this.input.skip(); }
    } else if (firstDone(f)) { this.doneAt = f.tick; this.firstCard(f.score, f.goals); }
    return false;
  }
  /** The card at the end of the 첫 경기. best: the place of the best of the borrowed seven, for a match without a goal of his. */
  firstCard(score, goals, best = -1) {
    const box = this.$('#lv-end');
    for (const q of ['#lv-pad', '#lv-help', '#lv-word']) { const el = this.$(q); if (el) el.hidden = true; }   // (the banner: live.css)
    this.guide = null;
    noteOffer(this.win, 'done');
    this.sfx(score[0] > score[1] ? 'record' : 'stop');
    if (box) { box.classList.add('is-first'); box.innerHTML = endHTML(score, goals, this.hand.team.players.map((p) => p.name), best); box.hidden = false; }
    this.atEnd();
  }
  /** The 첫 경기 is over: its card leads to the draft. Left before that: the lobby, where the same two ways are offered again (app.js greet). */
  firstOver(r) {
    if (this.doneAt) return;
    if (r.reason === 'quit') { this.later(() => { if (this.root.isConnected) this.home(); }, 0); return; }
    // (a goal in the last second: the blade of its cut would stand over the stage for good, so the picture goes on to when it has left)
    const last = this.film.still();
    if (last) this.show({ ...last, phase: 'over' }, this.clock() + 1000);
    const all = r.stats ? ratingsOf(r.stats).slice(0, 7) : [];
    this.firstCard(r.score, r.goals, all.indexOf(Math.max(...all)));
  }
  /** 조작법 in the 첫 경기: it stands still while he reads. */
  readHow(on) {
    this.showHow(on);
    if (on !== this.stopped()) this.session.pause(on); else this.$('#lv-paused').hidden = on || !this.stopped();
  }
  /** ... and on to the draft (with the tutorial beside it while that comes by itself, coach.js COACH_BY_ITSELF; the name is asked in the lobby later). */
  toDraft() {
    const app = this.app;
    this.sfx('click');
    app.go('draft');
    if (COACH_BY_ITSELF) { try { if (L.setSetting(app.save, 'tutorial', true)) app.commit(); app.startCoach(); } catch (err) { console.error('[live] coach', err); } }
  }

  /** The score on the pitch has the focus, not its first button: Space may still be under way for a pass. Tab leads to the buttons. */
  atEnd() {
    const box = this.$('#lv-end'), text = this.$('#lv-end-text');
    if (box && !this.app.fast) calmHands(box);
    if (text) { try { text.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
  }

  /**
   * A match against the computer that was played to its end closes as on television (view/show.js end: the winners, one of the beaten, the best man), then done(): the
   * result. Any key or touch goes there at once. Between two people the result comes as soon as ever.
   */
  lastStory(r, done) { if (r.reason !== 'full' || this.app.fast || !this.story) done(); else this.story.end(r, () => { if (this.root.isConnected) done(); }); }

  /** The end of a 직접 하는 경기: the played score is booked, once, and the 경기장 screen shows the result. Left in the middle it is a 0:3 defeat. */
  handOver(r) {
    if (this.settled) return;
    this.settled = true;
    const app = this.app, h = this.hand, full = r.reason === 'full', tab = TAB_OF[h.kind] || 'stadium';
    let res = null, kept = false;
    if (this.away) {
      kept = this.awayOver(r, full);
      if (!full) { this.later(() => { if (this.root.isConnected) this.home(); }, 0); return; }
    }
    if (full || this.counts) {
      const live = { ...liveResult(r.teams, r.score, r.goals, 0), pk: r.pk, mom: null };
      const best = full && r.stats ? bestPlayer(r.stats) : -1, man = best >= 0 ? r.teams[best < N ? 0 : 1].players[best % N] : null;
      if (man) live.mom = { team: best < N ? 'DT' : 'OP', id: man.id, name: man.name };
      res = !this.counts ? G.finishHandFriendly(app.save, this.at, this.friend, live) : this.book((save) => (full ? G.finishHandMatch(save, live, app.now()) : G.forfeitHandMatch(save, app.now())));
      if (this.counts && !res.ok) app.toast(`이 경기는 기록되지 않음 · 다른 탭에서 ${G.handMatch(app.save) ? '이어서 한' : '이미 끝난'} 경기`, { kind: 'bad' });
      else if (!full) app.toast('경기를 나가서 0 : 3 패배', { kind: 'bad' });
      if (this.away && res.ok) res.away = { uid: this.friend.uid, name: this.friend.name, xi: this.friend.xi, from: this.away.from, kept, tip: res.result === 'W' ? '' : (handReport(r).tip || { text: '' }).text };
    }
    const banner = this.$('#lv-banner');
    this.pkPaint(null);
    if (full) this.sfx(res && res.match && res.match.winner === 'DT' ? 'record' : 'stop');
    const go = (ms) => this.later(() => { if (this.root.isConnected) app.go('stadium', { tab, shown: res && res.ok ? res : null }); }, ms), at = this.clock();
    // (booked above, before the story: whoever leaves in it loses nothing. Where there is no picture: 1.6 s with the word, as before)
    this.lastStory(r, () => { const told = this.clock() - at > 200; if (banner && full && !told) { banner.hidden = false; banner.textContent = '경기 종료'; banner.dataset.kind = 'over'; } go(full && !app.fast && !told ? 1600 : 0); });
  }

  /** The end of a 한 판: played to its end it counts once; left, only a defeat stays (away-data.js). Nothing else of the save is touched. Returns whether the result is kept. */
  awayOver(r, full) {
    const run = this.away.run, app = this.app, day = kstDay(app.now());
    if (!run) return false;   // it never kicked off
    const at = this.awayAt(full ? { ...this.last, score: r.score, goals: r.goals } : this.last || { score: [0, 0], goals: [], clock: 0 });
    const kept = this.onNewest((save) => (full ? finishAway(save, run, at, day) : noteAway(save, run, at) && leaveAway(save, day) === 'loss'));
    if (full && !kept) app.toast('이 경기는 기록되지 않음 · 다른 탭에서 이미 끝난 경기', { kind: 'bad' });
    // the other one may look at once: not with the next beat of the profile (one write a match)
    if (kept) { try { app.profiles.publish(app.save, { force: true }).catch(() => {}); } catch (err) { /* no store: it goes out with a later write */ } }
    return !!kept;
  }

  /**
   * Books a match that counts, once, on the newest save there is: another tab may have stored one meanwhile, and an older version's
   * has lost the match (league.js handBack). A save that is refused all the same is taken over, and it is booked on that one.
   */
  book(settle) {
    const app = this.app;
    for (let k = 0; k < 3; k++) {
      try { if (typeof app.syncFromOtherTab === 'function') app.syncFromOtherTab(); } catch (err) { console.error('[live] sync', err); }
      const save = app.save;
      if (!this.owns(save)) break;
      const res = settle(save);
      try { app.store.save(save); } catch (err) { console.error('[live] store.save', err); }
      if (app.save === save) return res;
    }
    return { ok: false };
  }

  /**
   * 코인 내기: the stake taken at the kick-off is settled, once. { n, out: 'win' (both stakes come to me) | 'loss'
   * | 'back' (mine comes back: the line broke at a level score, the other side broke the match off where it could not be
   * over (r.void), or it never began) } or null without a stake.
   */
  betSettle(r) {
    if (!(this.bet > 0) || !this.betTaken || this.betDone) return null;
    this.betDone = true;
    const n = this.bet;
    let out = 'back';
    if (!r.started || !this.started || r.void) out = 'back';
    else if (r.reason === 'left') out = 'win';
    else if (r.reason === 'quit') out = 'loss';
    else {
      const sc = r.score || [0, 0];
      const mine = sc[this.me], theirs = sc[1 - this.me];
      if (mine !== theirs) out = mine > theirs ? 'win' : 'loss';
      else if (r.win === 0 || r.win === 1) out = r.win === this.me ? 'win' : 'loss';
    }
    if (out !== 'loss') moveCoins(this.app, out === 'win' ? n * 2 : n);
    return { n, out };
  }

  /** The 아레나 round this match was is booked in the run (once), and the way back shows it. */
  arenaEnd(out, sc) {
    if (!this.arena || this.arenaRes) return;
    const app = this.app;
    try {
      this.arenaRes = G.arenaLiveEnd(app.save, { uid: this.rival.uid, name: this.rival.name }, out, { gf: sc[this.me], ga: sc[1 - this.me] });
      app.store.save(app.save);
    } catch (err) { console.error('[live] arena', err); }
  }

  settle(r, forfeit) {
    if (this.settled) return null;
    this.settled = true;
    const app = this.app;
    const teams = r.teams || this.teams;
    const live = liveResult(teams, r.score, r.goals, this.me);
    const theirs = teams ? teams[1 - this.me] : { players: [] };
    const res = G.finishLiveDuel(app.save, { uid: this.rival.uid, name: this.rival.name, players: theirs.players }, live, forfeit, app.now());
    try { app.store.save(app.save); } catch (err) { console.error('[live] store.save', err); }
    return res;
  }

  destroy() {
    // the screen is left in the middle of the match by another way than its own buttons: that is leaving it too. onEnd
    // settles it, tells the tournament's room and says what it cost (its own way on ends with the timers below)
    if (!this.ended) { try { this.session.leave(); } catch (err) { console.error('[live] leave', err); } }
    this.beatOff();
    try { if (this.raf) this.win.cancelAnimationFrame(this.raf); } catch (err) { /* ignore */ }
    this.raf = 0;
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.input.destroy();
    this.sound.stop();
    this.story.destroy();
    this.view.destroy();
    if (this.popT) { clearTimeout(this.popT); this.popT = 0; }
    this.win.removeEventListener('pagehide', this.onHide);
    this.root.onclick = null;
    this.voiceDown();
  }
}

let screen = null;

/** " · 어려움" behind the name of a match against the computer, '' for one without a 난이도. */
function levelWord(id) { const l = LEVELS.find((x) => x.id === id); return l ? ` · ${l.name}` : ''; }

export const liveView = {
  id: 'live',
  render(root, params, app) {
    if (screen) { screen.destroy(); screen = null; }
    if (params && params.first) {
      const h = firstOpen(app.save) ? firstMatch(app.db) : null;
      if (!h) { root.innerHTML = '<div class="wrap lv"><p class="lv-help">로비로 이동</p></div>'; setTimeout(() => { if (root.isConnected) app.go('lobby'); }, 0); return; }
      screen = new LiveScreen(root, { hand: h, practice: true }, app);
      return;
    }
    if (params && params.hand) {
      // (always from the save: what was handed over may be an old one after a step back in the browser)
      const h = params.friend ? G.handFriendly(app.save, params.at, params.friend) : G.handMatch(app.save);
      if (h && h.ok && params.friend) h.level = isLevel(params.level) ? params.level : L.settingLevel(app.save);   // (the choice in the question before it, stadium.js how, or the last one)
      if (!h || !h.ok || (!params.friend && !params.open)) { root.innerHTML = '<div class="wrap lv"><p class="lv-help">경기장으로 이동</p></div>'; setTimeout(() => { if (root.isConnected) app.go('stadium'); }, 0); return; }
      params.open = false;
      screen = new LiveScreen(root, { ...params, hand: h, practice: true }, app);
      return;
    }
    const ok = params && (params.practice
      ? G.practiceTeam(app.save, params.at).ok
      : params.link && params.link.open && params.rival && G.practiceTeam(app.save, params.at).ok);
    if (!ok) {
      // nothing to play (a reload, a link that closed on the way): back to the 온라인 대전 tab, or to the tournament's room,
      // which sets the match up again
      try { if (params && params.link) params.link.close(); } catch (err) { /* gone */ }
      const cup = params && params.cup;
      root.innerHTML = `<div class="wrap lv"><p class="lv-help">${cup ? '경기를 열 수 없어 토너먼트로 이동' : '경기를 열 수 없어 온라인 대전으로 이동'}</p></div>`;
      if (cup && typeof cup.fail === 'function') { try { cup.fail({ ok: false, reason: 'nolink' }); } catch (err) { console.error('[live] cup', err); } }
      setTimeout(() => { if (root.isConnected) app.go(...(cup ? ['cup4'] : ['stadium', { tab: 'online' }])); }, 0);
      return;
    }
    try {
      screen = new LiveScreen(root, params, app);
    } catch (err) {
      // a screen that cannot be built is a match I cannot play: nobody waits for me, and the tournament's room does not
      // stay "in a match" for ever (every later invitation would be refused)
      const cup = params.cup;
      try { if (params.link) params.link.close(); } catch (e) { /* gone */ }
      if (cup && typeof cup.done === 'function') { try { cup.done({ started: false, reason: 'quit', me: params.role === 'host' ? 0 : 1 }, false); } catch (e) { console.error('[live] cup', e); } }
      throw err;
    }
  },
  leave() {
    if (screen) { screen.destroy(); screen = null; }
  },
};

/** For tests: forgets the calls of this page. */
export function resetLive() {
  calls = null;
  if (screen) { try { screen.destroy(); } catch (err) { /* ignore */ } screen = null; }
}
