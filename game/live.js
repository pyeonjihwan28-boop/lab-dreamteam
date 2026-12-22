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
//   liveBusy(), askLeave()         for every other way out of a match (the logo): is something at stake, and the question
//
// The match itself is live-sim.js; who runs it and how it travels is live-net.js. This file draws the newest
// pictures (a little behind, sliding from one to the next, so the screen is smooth although pictures come 15 or
// 30 times a second) and reads the keyboard and the touch controls:
//   move  방향키 or W A S D / the stick
//   space  everything else (the user's "패스 슈팅 다 스페이스로", "그리고 수비도 스페이스", 2026-12-20): with the ball a short
//          press passes and a press held for HOLD_MS shoots; without the ball a press tackles
//   (J or Z still pass / tackle and K or X still shoot / tackle; a touch screen has the 패스 and 슛 buttons)
// What is at stake (a 코인 내기, a place in an 온라인 토너먼트) counts from the kick-off. Leaving in the middle by any way -
// the back button and the logo ask first (quit), another screen, a closed page - is a defeat; the other player leaving
// is a win; a line that breaks ends the match at the score so far. While a match runs its tab says so in localStorage
// (BEAT_KEY), for the other tabs of this browser and for the next start of the game.
// Every listener and timer ends in leave().

import * as L from './logic.js';
import * as G from './league.js';
import { esc, fmt } from './components.js';
import { icon } from './art.js';
import { playerSVG, trimOf } from './highlight.js';
import { onDuelLine, sendDuelLine } from './hub.js';
import { BET_CHOICES, cleanBet, createCalls, createSession, createPractice } from './live-net.js';
import { STYLE_IDS, styleLogoSVG } from './playstyle.js';
import { tabler } from './tabler.js';
import { FIELD, N, TICK_HZ, SNAP_K, DRIBBLE_CD, TACKLE_R, CATCH_R, PK_PICK_S, SHAKE, SHAKE_MS, shakeAt, mixSnap, minuteOf, liveResult, liveTeam, cleanLabel, readPk } from './live-sim.js';

const ic = (name, size = 20) => icon(name, { size });
// 마이크 (2026-12-21): the two small pictures of the voice buttons, drawn here
const MIC_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" fill-opacity=".25"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/><path class="lv-voff" d="M4 4l16 16"/></svg>';
const SPK_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor" fill-opacity=".25"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.6 7.6 0 0 1 0 11"/><path class="lv-voff" d="M4 4l16 16"/></svg>';
const MIC_WHY = { denied: '브라우저에서 마이크 사용을 허용해 주세요', blocked: 'claude.ai 페이지 안에서는 브라우저가 마이크를 막아요 · GitHub 주소로 연 게임에서 사용', nomic: '마이크를 찾지 못했어요', none: '이 연결에서는 마이크를 쓸 수 없어요', error: '마이크를 켜지 못했어요' };
const KITS = ['#ffffff', '#ff5a36'];
// The pitch is larger than the screen since 2026-12-21 (the user's "필드 크기를 ... 늘려, 근데 그러면 필드가 한 화면에 다
// 안담기는데 그게 맞아"): VIEW is the whole world (the pitch and its edge), CAM what the screen shows of it - as many
// metres as it showed of the smaller pitch, so the players are as large as they were. The camera follows the ball
// and closes in near a goal (CAM_ZOOM of the view, as the scenes of the other matches do at a shot: the user's "경기시
// 사용하는 카메라 클로즈업도 여기에 긁어와서 사용").
const VIEW = { x: -5, y: -3, w: FIELD.w + 10, h: FIELD.h + 6 };
const CAM = { w: 115, h: 74 };
export const CAM_ZOOM = 0.84;
const CAM_NEAR = 34;        // metres from a goal's middle within which the camera closes in
const LINE_K = FIELD.boxX / 16.5;   // the pitch's markings grew with it
/** What the camera wants to show for a ball at (bx, by): { x, y, w, h } inside VIEW. zoom 1 = CAM, less = closer. */
export function camFor(bx, by, zoom = 1) {
  const w = CAM.w * zoom, h = CAM.h * zoom;
  const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  return { x: cl(bx - w / 2, VIEW.x, VIEW.x + VIEW.w - w), y: cl(by - h / 2, VIEW.y, VIEW.y + VIEW.h - h), w, h };
}
/**
 * Where the mark for a player outside the picture stands: null when (x, y) is inside `cam`, else { u, v (0..1 of the
 * picture, kept off its edge), deg (the way from the mark to him, 0 = to the right, clockwise) }.
 */
export function offMark(cam, x, y) {
  const u = (x - cam.x) / cam.w, v = (y - cam.y) / cam.h;
  if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return null;
  const cu = Math.max(0.05, Math.min(0.95, u)), cv = Math.max(0.09, Math.min(0.91, v));
  const deg = (Math.atan2((v - cv) * cam.h, (u - cu) * cam.w) * 180) / Math.PI;
  return { u: cu, v: cv, deg };
}
const SPRITE = 0.85;                // the highlight's player drawing, at this size on the whole pitch
/** How far the player drawing is turned (degrees) for a picture's heading h (snapOf: steps of 2 degrees, 0 = to the right, clockwise): it is drawn facing up. */
export const faceDeg = (h) => h * 2 + 90;
/**
 * At a player's feet the ball is drawn this much further ahead of him (m) than the match has it (.95 m), or it would lie
 * on his face now that he looks where he runs. The step comes and goes within a tenth of a second: no touch and no kick
 * makes the ball jump. (Drawing only; a keeper holds it in his gloves.)
 */
const BALL_AHEAD = 0.85;
const TAG_UP = 1.1;                 // the name tags stand this much higher (m): clear of a ball that is carried upwards
// How far behind the newest picture the screen runs (ms). Far enough that the next picture is nearly always there:
// a screen that has to guess ahead and is then put right makes the players tremble (40 / 70 did, 2026-12-20).
const DELAY = { host: 60, guest: 95 };
/** The words that show for a moment when something happens (English, like the user's example "Miss"). */
const POP = { finesse: 'Finesse shot!', chip: 'Chip shot!', power: 'Power shot!', long: 'Long pass', lthrow: 'Long throw', dribble: 'Dribble!', through: 'Through pass', shot: 'Shoot!', save: 'Save!', miss: 'Miss', post: 'Post!', tackle: 'Tackle!', goal: 'Goal!', own: 'Own goal' };
POP.extra = '연장전 · 먼저 넣으면 승리';
POP.pens = '승부차기';
POP.pkin = 'GOAL!';
POP.pkno = 'SAVE!';
const POP_MS = 1100;
// 상대 소리 (voiceGraph): turned up towards this peak (0..1), at most this many times
const VOICE_PEAK = 0.35;
const VOICE_GAIN_MAX = 12;
const AHEAD = 1.2;                      // a late picture: the movement is carried on this far past the newest one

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
  if (!b) return;
  writeBeat(null);
  const n = Math.max(0, Math.floor(Number(b.n)) || 0);
  if (b.k === 'bet' && n) app.toast(`지난 코인 내기를 중간에 나가서 패배 · 코인 -${fmt(n)}`, { kind: 'bad' });
  else if (b.k === 'cup') app.toast(`지난 온라인 토너먼트를 중간에 나가서 탈락${n ? ` · 참가비 ${fmt(n)} 코인은 돌아오지 않음` : ''}`, { kind: 'bad' });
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
  return !!screen && (screen.cup ? !screen.ended || screen.cupOn() : screen.started && !screen.ended && screen.bet > 0);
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
              ${row(k('Shift'), '<b>드리블</b> · 수비수 돌파, 게이지가 차야 다시 사용', true)}
              ${row('노란 원', '상대가 공을 가졌을 때 <b>태클 범위</b> · 공이 흐를 때 <b>공 잡는 범위</b>')}
              ${row('화면', '공을 따라 이동 · 화면 밖 우리 팀은 가장자리의 <b>화살표와 이름</b>')}
            </ul>
            <button type="button" class="lv-fxbtn" id="lv-fx" data-act="fx" aria-pressed="true">화면 흔들림과 번쩍임 켜짐</button>
          </div>
          <div class="lv-how-foot">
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
export async function inviteDuel(app, { rival, at, friendly = false, bet } = {}) {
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
  app.go('live', { link: r.link, role: 'host', at, rival: { uid: rival.uid, name: rival.name, power: rival.power }, friendly, bet: stake });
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

/* ------------------------------------------------------------------ the pitch */

/**
 * Two drawings over each other: the pitch, which never changes (the browser keeps it as a picture), and the
 * players, the ball and my ring, which move every frame. One drawing for both made the whole pitch be painted
 * again 60 times a second (the user's "렉이 좀 걸림", 2026-12-20).
 */
/** How deep a goal's net is drawn (m), and its frame: straight, or bulging by `env` where the ball went in. */
const NET_D = 2.8;
function netPath(x, dir, env, y) {
  const far = x + dir * NET_D;
  return `M${x} ${FIELD.gy0}H${far}Q${(far + dir * 3.4 * env).toFixed(2)} ${y.toFixed(1)} ${far} ${FIELD.gy1}H${x}`;
}

export function pitchSVG() {
  const W = FIELD.w, H = FIELD.h, V = VIEW, MY = H / 2;
  const stripes = [];
  const STRIPES = Math.round(W / 10.5);
  for (let i = 0; i < STRIPES; i++) stripes.push(`<rect x="${i * 10.5}" y="0" width="10.5" height="${H}" fill="${i % 2 ? '#2b8e45' : '#25803d'}"/>`);
  // the goals as in the scenes of the other matches: a dark mouth, a mesh, the frame (which bulges on a goal) and two posts
  const goal = (x, dir, side) => {
    const far = x + dir * NET_D;
    const mesh = [];
    for (let y = FIELD.gy0 + 1.5; y < FIELD.gy1 - 0.5; y += 1.5) mesh.push(`<line x1="${x}" y1="${y}" x2="${far}" y2="${y}"/>`);
    for (let d = 0.9; d < NET_D; d += 0.9) mesh.push(`<line x1="${(x + dir * d).toFixed(2)}" y1="${FIELD.gy0}" x2="${(x + dir * d).toFixed(2)}" y2="${FIELD.gy1}"/>`);
    return `<g class="lv-goal">
      <path d="M${x} ${FIELD.gy0}H${far}V${FIELD.gy1}H${x}Z" fill="#0b1f12" fill-opacity=".55"/>
      <g stroke="#fff" stroke-opacity=".34" stroke-width=".16">${mesh.join('')}</g>
      <path class="lv-net" data-side="${side}" d="${netPath(x, dir, 0, MY)}" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width=".42" stroke-linejoin="round"/>
      <path d="M${x} ${FIELD.gy0}V${FIELD.gy1}" stroke="#fff" stroke-width=".9" stroke-linecap="round"/>
      <circle cx="${x}" cy="${FIELD.gy0}" r=".8" fill="#fff"/><circle cx="${x}" cy="${FIELD.gy1}" r=".8" fill="#fff"/>
    </g>`;
  };
  const box = (x, dir) => `<path d="M${x} ${FIELD.boxY0}H${x + dir * FIELD.boxX}V${FIELD.boxY1}H${x}"/><path d="M${x} ${(MY - 9.16 * LINE_K).toFixed(2)}H${x + dir * 5.5 * LINE_K}V${(MY + 9.16 * LINE_K).toFixed(2)}H${x}"/>`;
  // the boards along both touchlines
  const boards = [];
  for (let i = 0; i < STRIPES; i++) {
    for (const y of [-2.5, H + 0.8]) boards.push(`<rect x="${(i * 10.5 + 0.25).toFixed(2)}" y="${y}" width="10" height="1.7" rx=".3" fill="${i % 2 ? '#181818' : '#232323'}"/><rect x="${(i * 10.5 + 1.6).toFixed(2)}" y="${(y + 0.62).toFixed(2)}" width="${i % 3 ? 4.4 : 6.8}" height=".46" rx=".23" fill="${i % 2 ? '#1ed760' : '#ffffff'}" fill-opacity="${i % 2 ? '.75' : '.5'}"/>`);
  }
  const players = [];
  for (let i = 0; i < N * 2; i++) {
    const side = i < N ? 0 : 1;
    const kit = KITS[side];
    // the outer group is moved, the inner one turned: the shadow stays where the light puts it
    players.push(`<g class="lv-p" data-i="${i}"><ellipse class="lv-p-sh" cx=".4" cy=".7" rx="${(2.6 * SPRITE).toFixed(2)}" ry="${(1.9 * SPRITE).toFixed(2)}" fill="#000" opacity=".3"/><g class="lv-p-in" transform="scale(${SPRITE})">${playerSVG({ key: `p${i}`, team: side ? 'def' : 'att', role: '' }, kit, trimOf(kit))}</g></g>`);
  }
  return `<svg class="lv-pitch" xmlns="http://www.w3.org/2000/svg" viewBox="${V.x} ${V.y} ${V.w} ${V.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="lv-vig" cx="50%" cy="46%" r="78%"><stop offset="55%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".42"/></radialGradient>
      <linearGradient id="lv-sun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".08"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></linearGradient>
    </defs>
    <rect x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" fill="#1b6a31"/>
    <g>${boards.join('')}</g>
    <g class="lv-grass">${stripes.join('')}</g>
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#lv-sun)"/>
    <g fill="none" stroke="#f4fff6" stroke-opacity=".88" stroke-width=".45" stroke-linecap="round" stroke-linejoin="round">
      <rect x="0" y="0" width="${W}" height="${H}"/>
      <path d="M${W / 2} 0V${H}"/>
      <circle cx="${W / 2}" cy="${MY}" r="${(9.15 * LINE_K).toFixed(2)}"/>
      ${box(0, 1)}${box(W, -1)}
      <path d="M${FIELD.boxX} ${(MY - 7.31 * LINE_K).toFixed(2)}A${(9.15 * LINE_K).toFixed(2)} ${(9.15 * LINE_K).toFixed(2)} 0 0 1 ${FIELD.boxX} ${(MY + 7.31 * LINE_K).toFixed(2)}"/>
      <path d="M${W - FIELD.boxX} ${(MY - 7.31 * LINE_K).toFixed(2)}A${(9.15 * LINE_K).toFixed(2)} ${(9.15 * LINE_K).toFixed(2)} 0 0 0 ${W - FIELD.boxX} ${(MY + 7.31 * LINE_K).toFixed(2)}"/>
      <path d="M0 1.6A1.6 1.6 0 0 0 1.6 0M${W - 1.6} 0A1.6 1.6 0 0 0 ${W} 1.6M${W} ${H - 1.6}A1.6 1.6 0 0 0 ${W - 1.6} ${H}M1.6 ${H}A1.6 1.6 0 0 0 0 ${H - 1.6}"/>
    </g>
    <circle cx="${W / 2}" cy="${MY}" r=".7" fill="#f4fff6"/><circle cx="${11 * LINE_K}" cy="${MY}" r=".6" fill="#f4fff6"/><circle cx="${W - 11 * LINE_K}" cy="${MY}" r=".6" fill="#f4fff6"/>
    ${goal(0, -1, 0)}${goal(W, 1, 1)}
    <rect x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" fill="url(#lv-vig)" pointer-events="none"/>
  </svg><svg class="lv-actors" xmlns="http://www.w3.org/2000/svg" viewBox="${V.x} ${V.y} ${V.w} ${V.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false">
    <circle class="lv-reach lv-reach-t" r="${TACKLE_R}" fill="#ffd23f" fill-opacity=".16" stroke="#ffd23f" stroke-width=".28" opacity="0"/>
    <circle class="lv-reach lv-reach-c" r="${CATCH_R}" fill="#ffd23f" fill-opacity=".1" stroke="#ffd23f" stroke-width=".28" stroke-dasharray=".7 .5" opacity="0"/>
    <circle class="lv-ring" r="3" fill="none" stroke="#ffd23f" stroke-width=".5" stroke-dasharray="1.6 1" opacity="0"/>
    <g class="lv-players">${players.join('')}</g>
    <line class="lv-trail" x1="0" y1="0" x2="0" y2="0" stroke="#fff" stroke-width=".85" stroke-linecap="round" opacity="0"/>
    <ellipse class="lv-ball-sh" rx="1" ry=".65" fill="#000" opacity=".4"/>
    <g class="lv-ball"><g class="lv-ball-in"><circle r="1" fill="#fff" stroke="#121212" stroke-width=".22"/><path d="M0 -.53L.5 -.16L.31 .43H-.31L-.5 -.16Z" fill="#121212"/><path d="M0 -.53V-1M.5 -.16L.95 -.31M.31 .43L.59 .81M-.31 .43L-.59 .81M-.5 -.16L-.95 -.31" stroke="#121212" stroke-width=".15"/></g></g>
    <rect class="lv-flash" x="${V.x}" y="${V.y}" width="${V.w}" height="${V.h}" fill="#fff" opacity="0" pointer-events="none"/>
  </svg>`;
}

/* ------------------------------------------------------------------ the screen */

const KEY_DIR = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
const KEY_A = ['KeyJ', 'KeyZ'];
const KEY_B = ['KeyK', 'KeyX'];
/** 드리블 (2026-12-20): Shift, or L / C. */
const KEY_C = ['ShiftLeft', 'ShiftRight', 'KeyL', 'KeyC'];
/** Space held this long with the ball is a shot; let go sooner it is a pass (ms). */
/** The keys shown above the pitch as they are pressed (the user's "스페이스나 shift누르면 뜨게위에 표시", 2026-12-21). */
const SHIFT_KEYS = ['ShiftLeft', 'ShiftRight'];
/** How long a key's tag stays after the key is let go (ms). */
export const KEY_SIG_MS = 900;
export const HOLD_MS = 220;
/** The shot gauge is full after this long (ms); the shot then goes by itself. Its power grows from HOLD_MS on. */
export const CHARGE_MS = 900;
/** How long the logo of a style at work stays beside its player (ms). */
const FX_MS = 1500;

class LiveScreen {
  constructor(root, params, app) {
    this.root = root;
    this.app = app;
    // 연습 against the computer: the same screen, nothing counts and nobody else is in it
    this.practice = !!params.practice;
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
    this.pkK = 0;
    this.pkN = -1;
    this.role = this.practice || params.role === 'host' ? 'host' : 'guest';
    this.me = this.role === 'host' ? 0 : 1;
    this.at = params.at;
    this.rival = this.practice ? { uid: '', name: '컴퓨터', power: 0 } : { uid: String(params.rival.uid || ''), name: cleanLabel(params.rival.name, 16) || '플레이어', power: Number(params.rival.power) || 0 };
    this.keys = new Set();
    this.stick = { mx: 0, my: 0, id: null };
    this.press = { a: 0, b: 0, c: 0 };
    this.power = 70;
    this.charge = null;
    this.snaps = [];          // [{ s, at }] the newest pictures
    this.off = null;          // my clock minus the match's clock (ms), from the quickest arrivals
    this.shown = null;
    this.ang = new Array(N * 2).fill(0);
    this.lead = { x: 0, y: 0, m: 0, t: 0 };   // how far ahead of the picture's place the ball is drawn (BALL_AHEAD)
    this.prev = null;
    this.raf = 0;
    this.timers = [];
    this.spaceDown = false;
    this.popT = 0;
    this.started = false;
    this.ended = false;
    this.settled = false;
    this.leaveDlg = null;     // the question before leaving, while it is up
    this.closing = false;     // the page itself goes away
    this.beatT = 0;
    // the match kicks off when both players have pressed 확인 on the 조작법 card (live-net wait; the user's "두다 확인
    // 누르면 시작하고 이 사실을 알게 표시", 2026-12-21); the play-through tests start at once
    this.hold = app.fast !== true;
    // the recorded effects (kick, net, whistle) are fetched before the first kick
    try { if (typeof app.sfxWarm === 'function') app.sfxWarm(); } catch (err) { /* sound is optional */ }
    this.okMine = false;
    this.okTheirs = false;
    this.teams = null;
    this.names = ['', ''];
    this.lastEv = 0;
    this.win = root.ownerDocument.defaultView || globalThis;
    root.classList.add('lv-view');
    const mine = this.free ? G.practiceTeam(app.save, this.at) : G.liveDuelTeam(app.save, this.at);
    this.mine = mine;
    this.draw();
    this.bind();
    const team = { name: L.profileName(app.save), formation: mine.team.formation, players: mine.team.players.map((p) => ({ id: p.id, person: p.person, name: p.name, pos: p.pos, ovr: p.ovr })) };
    const common = {
      name: L.profileName(app.save), team,
      seconds: app.fast === true ? 4 : undefined,   // the play-through tests play a few seconds
      extra: app.fast === true ? 2 : undefined,
      wait: this.hold, onReady: (r) => this.onReady(r), onPause: (r) => this.onPause(r), bet: this.bet, decide: !!this.cup,
      onStart: (x) => this.onStart(x), onSnap: (s) => this.onSnap(s), onEnd: (r) => this.onEnd(r),
    };
    if (this.practice) {
      // the computer's team: my own formation, strength and 플레이스타일, so the match is level
      const rival = { name: '컴퓨터', formation: team.formation, players: team.players.map((p, i) => ({ id: `cpu${i}`, person: p.person, name: `컴퓨터 ${i + 1}`, pos: p.pos, ovr: p.ovr })) };
      this.session = createPractice({ ...common, rival, rivalName: '컴퓨터' });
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
    const btn = this.$('#lv-howbtn');
    if (btn) { btn.setAttribute('aria-expanded', on ? 'true' : 'false'); btn.classList.toggle('is-on', !!on); }
    if (on && ms > 0) { this.howT = setTimeout(() => { this.howT = null; this.showHow(false); }, ms); this.timers.push(this.howT); }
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
  fxWanted() { const s = this.app.save && this.app.save.settings; return !(s && s.shake === false); }
  fxOn() { return !this.app.reducedMotion && this.fxWanted(); }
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
    box.hidden = !r.on;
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
    if (!this.hold) return;
    const chip = (who, ok) => `<span class="lv-ok${ok ? ' is-on' : ''}">${who} ${ok ? '확인 완료' : '대기 중'}</span>`;
    line.innerHTML = this.practice
      ? '<b>확인을 누르면 경기 시작</b><small>30초 뒤 자동 시작</small>'
      : `<b>두 사람 모두 확인하면 경기 시작</b><span class="lv-oks">${chip('나', this.okMine)}${chip('상대', this.okTheirs)}</span><small>30초 뒤 자동 시작</small>`;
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
      <header class="view-head"><button type="button" data-act="quit" aria-label="경기 나가기">${ic('back', 22)}</button><h1>${this.practice ? '컴퓨터와 연습' : this.cup ? esc(this.cup.title || '온라인 토너먼트') : this.bet > 0 ? `코인 내기 ${fmt(this.bet)}` : this.fromFriends ? '친선 경기' : '온라인 대전'}</h1><span class="lv-keys" id="lv-keys" aria-hidden="true"><b>방향키</b>·<b>WASD</b> 이동 · <b>스페이스</b> 패스, 길게 슛 · <b>Shift</b> 드리블${this.practice ? '' : ' · <b>M</b> 마이크'}</span>
        ${this.practice ? '' : `<div class="lv-voice" id="lv-voice" hidden>
        <button type="button" class="lv-vbtn" id="lv-mic" data-act="mic" aria-pressed="false">${MIC_SVG}<span>마이크 켜기</span><i class="lv-vlv" id="lv-mic-lv" aria-hidden="true"><b></b></i></button>
        <button type="button" class="lv-vbtn is-on" id="lv-spk" data-act="spk" aria-pressed="true">${SPK_SVG}<span>상대 소리 켜짐</span><i class="lv-vlv" id="lv-spk-lv" aria-hidden="true"><b></b></i></button>
        <span class="lv-vsay" id="lv-vsay" role="status" aria-live="polite"></span>
      </div>`}
        <button type="button" class="lv-vbtn lv-pausebtn" id="lv-pause" data-act="pause" aria-pressed="false" title="일시정지" aria-label="일시정지">${tabler('player-pause', 18)}<span>일시정지</span></button>
        <button type="button" class="lv-vbtn lv-howbtn" id="lv-howbtn" data-act="how" aria-expanded="false" aria-controls="lv-how" title="조작법" aria-label="조작법">${tabler('device-gamepad-2', 18)}<span>조작법</span></button>
        <span class="en" aria-hidden="true">${this.practice ? 'PRACTICE' : this.cup ? 'CUP' : this.bet > 0 ? 'BET' : this.fromFriends ? 'FRIENDLY' : 'LIVE'}</span></header>
      <div class="lv-board" role="status" aria-live="polite">
        <span class="lv-team is-home"><i class="lv-kit" style="background:${KITS[0]}" aria-hidden="true"></i><b id="lv-n0"></b></span>
        <span class="lv-score"><b class="num" id="lv-s0">0</b><i aria-hidden="true">:</i><b class="num" id="lv-s1">0</b></span>
        <span class="lv-team is-away"><b id="lv-n1"></b><i class="lv-kit" style="background:${KITS[1]}" aria-hidden="true"></i></span>
        <span class="lv-clockbox">${tabler('stopwatch', 16)}<span class="lv-clock num" id="lv-clock">1'</span></span>
      </div>
      <div class="lv-stage" id="lv-stage"><div class="lv-world" id="lv-world" style="width:${((VIEW.w / CAM.w) * 100).toFixed(3)}%;height:${((VIEW.h / CAM.h) * 100).toFixed(3)}%">${pitchSVG()}
        <span class="lv-tag" id="lv-tag" hidden></span>
        <span class="lv-tag is-opp" id="lv-tag-opp" hidden></span>
        <div class="lv-gauges" id="lv-gauges" aria-hidden="true" hidden>
          <div class="lv-gauge is-shot" id="lv-gauge-shot"><i><b id="lv-g-shot"></b><u></u></i></div>
          <div class="lv-gauge is-drb" id="lv-gauge-drb"><i><b id="lv-g-drb"></b></i></div>
        </div></div>
        <div class="lv-offs" id="lv-offs" aria-hidden="true">${Array.from({ length: N }, () => '<span class="lv-off" hidden><i></i><b></b></span>').join('')}</div>
        <p class="lv-pop" id="lv-pop" aria-hidden="true" hidden></p>
        <div class="lv-pk" id="lv-pk" hidden>
          <p class="lv-pk-h"><b>승부차기</b><span class="num" id="lv-pk-sc"></span></p>
          <p class="lv-pk-marks" id="lv-pk-marks" aria-hidden="true"></p>
          <p class="lv-pk-say" id="lv-pk-say" role="status" aria-live="polite"></p>
          <div class="lv-pk-btns" id="lv-pk-btns">
            <button type="button" class="lv-pk-b" data-act="pk" data-k="1">위<small>W · ↑</small></button>
            <button type="button" class="lv-pk-b" data-act="pk" data-k="2">가운데<small>스페이스</small></button>
            <button type="button" class="lv-pk-b" data-act="pk" data-k="3">아래<small>S · ↓</small></button>
          </div>
        </div>
        <div class="lv-paused" id="lv-paused" role="status" aria-live="polite" hidden><b>일시정지</b><span id="lv-paused-t"></span><button type="button" class="btn btn-primary btn-sm" data-act="pause" id="lv-resume">${tabler('player-play', 16)}<span>계속하기</span></button></div>
        <div class="lv-keysig" id="lv-keysig" aria-hidden="true"><span class="lv-kcap" id="lv-kcap-space" hidden><kbd>스페이스</kbd><b></b></span><span class="lv-kcap" id="lv-kcap-shift" hidden><kbd>Shift</kbd><b>드리블</b></span></div>
        <p class="lv-banner" id="lv-banner">${this.practice ? '준비' : '상대와 연결하는 중이에요'}</p>
        ${howHTML()}
        <div class="lv-end" id="lv-end" hidden><p class="lv-end-text" id="lv-end-text" role="status"></p><div class="lv-end-btns">${this.friendly ? '' : `<button type="button" class="btn btn-primary" data-act="again">${tabler('rotate-clockwise', 18)}<span>다시 연습</span></button>`}<button type="button" class="btn ${this.friendly ? 'btn-primary' : 'btn-ghost'}" data-act="back">${this.fromFriends ? '친구 목록으로' : '온라인 대전으로'}</button></div></div>
      </div>
      <div class="lv-pad" id="lv-pad">
        <div class="lv-stick" id="lv-stick" role="application" aria-label="이동 스틱"><i class="lv-knob" id="lv-knob" aria-hidden="true"></i></div>
        <div class="lv-btns">
          <button type="button" class="lv-btn is-c" id="lv-c">${tabler('run', 20)}드리블</button>
          <button type="button" class="lv-btn is-a" id="lv-a">${tabler('shoe', 20)}패스<small>태클</small></button>
          <button type="button" class="lv-btn is-b" id="lv-b">${tabler('ball-football', 20)}슛<small>태클</small></button>
        </div>
      </div>
      <p class="lv-help" id="lv-help">이동 <b>방향키</b> 또는 <b>W A S D</b> · <b>스페이스</b> 짧게 누르면 패스, 길게 누르면 슛, 공이 없을 때는 태클. 오래 누를수록 선수 아래의 슛 게이지가 차서 더 세게 차요. 앞에 있는 동료 쪽으로 방향을 누른 채 패스하면 스루 패스. 공을 가지고 <b>Shift</b>(또는 <b>C</b>)를 누르면 드리블로 수비수를 뚫고 나가요. 플레이스타일이 있는 선수는 이름 옆에 로고가 보이고, 발동되면 그 선수 옆에 로고가 떠요. 공을 가진 선수, 공에 가장 가까운 선수를 내가 움직여요${this.practice ? '. 연습이라 보상과 기록은 없어요' : this.cup ? '. 온라인 토너먼트라서 지면 탈락이에요' : this.bet > 0 ? '. 이기면 건 코인을 모두 가져가요' : this.fromFriends ? '. 친선 경기라서 코인과 트로피는 그대로예요' : this.friendly ? '. 코인과 트로피는 그대로예요' : half && G.BESTXI_HALVES ? '. 베스트 VII라서 보상과 트로피가 절반이에요' : ''}.</p>
    </div>`;
    this.showHow(true, this.hold ? 0 : howSeen() < HOW_FIRST_N ? HOW_FIRST_MS : HOW_LATER_MS);
    this.drawHow();
    howCount();
    const svg = this.$('.lv-actors');
    this.nodes = Array.from(svg.querySelectorAll('.lv-p'));
    this.inner = this.nodes.map((g) => g.querySelector('.lv-p-in'));
    this.ballEl = svg.querySelector('.lv-ball');
    this.ballSh = svg.querySelector('.lv-ball-sh');
    this.ring = svg.querySelector('.lv-ring');
    this.world = this.$('#lv-world');
    this.offEls = Array.from(this.root.querySelectorAll('#lv-offs .lv-off'));
    this.cam = null;
    this.camMove(camFor(FIELD.w / 2, FIELD.h / 2), 0);
    this.reachT = svg.querySelector('.lv-reach-t');
    this.reachC = svg.querySelector('.lv-reach-c');
    this.ballIn = svg.querySelector('.lv-ball-in');
    this.trail = svg.querySelector('.lv-trail');
    this.flash = svg.querySelector('.lv-flash');
    this.nets = [0, 1].map((side) => this.root.querySelector(`.lv-net[data-side="${side}"]`));
    this.limb = this.inner.map((g) => this.limbsOf(g));
    this.spin = 0;
    this.hist = [];
    this.goalFx = null;
    // my own players stand out a little: the others' are drawn first
    const box = svg.querySelector('.lv-players');
    for (const g of this.nodes) if ((Number(g.dataset.i) < N ? 0 : 1) === this.me) box.appendChild(g);
  }

  bind() {
    const doc = this.root.ownerDocument;
    this.onKey = (e) => {
      // after full time the keys are the page's again: Space presses the button that has the focus
      if (this.ended) return;
      const down = e.type === 'keydown';
      if (down && (e.altKey || e.ctrlKey || e.metaKey)) return;
      const t = e.target;
      if (t && t.closest && t.closest('input, textarea, select, dialog')) {
        // a key let go in a dialog is let go (nothing is kicked with it): else the player would run on afterwards
        if (!down) { if (this.keys.delete(e.code)) this.push(); if (e.code === 'Space') this.spaceDown = false; }
        return;
      }
      if (down && !e.repeat) this.voiceKick();
      if (this.pkOpen) {
        const k = e.code === 'KeyW' || e.code === 'ArrowUp' ? 1 : e.code === 'Space' ? 2 : e.code === 'KeyS' || e.code === 'ArrowDown' ? 3 : 0;
        if (k) { e.preventDefault(); if (down && !e.repeat) this.pkChoose(k); return; }
      }
      if (KEY_DIR[e.code]) { if (down) this.keys.add(e.code); else this.keys.delete(e.code); e.preventDefault(); this.push(); return; }
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { this.keySig('space', down); this.space(down); } return; }
      if (KEY_B.includes(e.code)) { e.preventDefault(); if (down && !e.repeat) this.chargeStart(true); else if (!down) this.chargeEnd(); return; }
      // M: my microphone on and off (a match between two people)
      if (e.code === 'KeyP') { if (down && !e.repeat) { e.preventDefault(); this.togglePause(); } return; }
      if (e.code === 'KeyM') { if (down && !e.repeat && this.voice) { e.preventDefault(); this.toggleMic(); } return; }
      if (SHIFT_KEYS.includes(e.code) && !e.repeat) this.keySig('shift', down);
      if (!down || e.repeat) { if (KEY_A.includes(e.code) || KEY_C.includes(e.code)) e.preventDefault(); return; }
      if (KEY_A.includes(e.code)) { this.press.a += 1; e.preventDefault(); this.push(); }
      else if (KEY_C.includes(e.code)) { this.press.c += 1; e.preventDefault(); this.push(); }
    };
    this.onBlur = () => this.letGo();
    // the page goes away (closed, reloaded): that is leaving the match. The other player hears it at once - and has his
    // win, not "the line broke at 0 : 0" -, and what it cost me is told at the next start (noteLeft)
    this.onHide = () => { if (this.practice || this.ended) return; this.closing = true; try { this.session.leave(); } catch (err) { /* gone */ } };
    doc.addEventListener('keydown', this.onKey);
    doc.addEventListener('keyup', this.onKey);
    this.win.addEventListener('blur', this.onBlur);
    this.win.addEventListener('pagehide', this.onHide);
    const stick = this.$('#lv-stick');
    const knob = this.$('#lv-knob');
    const move = (e) => {
      const r = stick.getBoundingClientRect();
      const rad = Math.max(1, r.width / 2);
      let x = (e.clientX - (r.left + rad)) / rad, y = (e.clientY - (r.top + r.height / 2)) / rad;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      this.stick.mx = Math.abs(x) < 0.12 && Math.abs(y) < 0.12 ? 0 : x;
      this.stick.my = Math.abs(x) < 0.12 && Math.abs(y) < 0.12 ? 0 : y;
      knob.style.transform = `translate(${(x * rad * 0.55).toFixed(1)}px, ${(y * rad * 0.55).toFixed(1)}px)`;
      this.push();
    };
    stick.onpointerdown = (e) => { this.stick.id = e.pointerId; try { stick.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } move(e); e.preventDefault(); };
    stick.onpointermove = (e) => { if (this.stick.id === e.pointerId) { move(e); e.preventDefault(); } };
    const up = (e) => {
      if (this.stick.id !== e.pointerId) return;
      this.stick.id = null; this.stick.mx = 0; this.stick.my = 0;
      knob.style.transform = '';
      this.push();
    };
    stick.onpointerup = up;
    stick.onpointercancel = up;
    this.$('#lv-a').onpointerdown = (e) => { this.press.a += 1; e.preventDefault(); this.push(); };
    const bBtn = this.$('#lv-b');
    bBtn.onpointerdown = (e) => { e.preventDefault(); this.chargeStart(true); };
    bBtn.onpointerup = () => this.chargeEnd();
    bBtn.onpointercancel = () => this.chargeEnd();
    bBtn.onpointerleave = () => this.chargeEnd();
    this.$('#lv-c').onpointerdown = (e) => { this.press.c += 1; e.preventDefault(); this.push(); };
    this.root.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'pause') { try { b.blur(); } catch (err) { /* ignore */ } this.togglePause(); return; }
      if (b.dataset.act === 'mic') { try { b.blur(); } catch (err) { /* ignore */ } this.toggleMic(); return; }
      if (b.dataset.act === 'spk') { try { b.blur(); } catch (err) { /* ignore */ } this.toggleSpk(); return; }
      if (b.dataset.act === 'how') { try { b.blur(); } catch (err) { /* ignore */ } this.showHow(this.hold || this.$('#lv-how').hidden, 0); return; }
      if (b.dataset.act === 'fx') { this.setFx(!this.fxWanted()); return; }
      if (b.dataset.act === 'how-close') {
        if (!this.hold) { this.showHow(false); return; }
        // before kick-off the press is my 확인: the card stays and shows who the match waits for
        this.okMine = true;
        this.sfx('click');
        this.drawHow();
        if (this.session && typeof this.session.ready === 'function') this.session.ready();
        return;
      }
      if (b.dataset.act === 'quit') { if (this.ended) this.home(); else this.quit(); }
      else if (b.dataset.act === 'again') this.app.go('live', { practice: true, at: this.at });
      else if (b.dataset.act === 'back') this.home();
      else if (b.dataset.act === 'pk') this.pkChoose(Number(b.dataset.k));
    };
  }

  /** Nothing is pressed any more (the window lost the keyboard, a question stands over the match). No kick comes of it. */
  letGo() {
    this.keys.clear();
    this.stick.mx = 0; this.stick.my = 0; this.stick.id = null;
    const knob = this.$('#lv-knob');
    if (knob) knob.style.transform = '';
    this.chargeDrop();
    this.spaceDown = false;
    if (this.sig) { clearTimeout(this.sig.hold); clearTimeout(this.sig.t.space); clearTimeout(this.sig.t.shift); }
    for (const kind of ['space', 'shift']) { const el = this.$(`#lv-kcap-${kind}`); if (el) { el.hidden = true; el.classList.remove('is-down'); } }
    this.push();
  }

  /**
   * The space key does everything but running. Without the ball: a tackle at once. With the ball the shot gauge
   * starts to fill: let go within HOLD_MS it is a pass, later it is a shot whose power is how full the gauge was
   * (full after CHARGE_MS, and then the shot goes by itself).
   */
  space(down) {
    if (down) {
      if (this.spaceDown) return;
      this.spaceDown = true;
      this.chargeStart(false);
      return;
    }
    if (!this.spaceDown) return;
    this.spaceDown = false;
    this.chargeEnd();
  }

  /**
   * The key tag above the pitch: 스페이스 with what it does now (패스, 길게 누르면 슛 / 슛 모으는 중 / 태클) and Shift
   * with 드리블. Up while the key is down, and for KEY_SIG_MS after.
   */
  keySig(kind, down) {
    const el = this.$(`#lv-kcap-${kind}`);
    if (!el) return;
    const lab = el.querySelector('b');
    this.sig = this.sig || { t: {}, hold: 0, at: 0, mine: false };
    clearTimeout(this.sig.t[kind]);
    if (down) {
      if (kind === 'space') {
        const head = this.snaps.length ? this.snaps[this.snaps.length - 1].s : null;
        this.sig.mine = !!head && head.b[2] === head.ctl[this.me];
        this.sig.at = this.clock();
        lab.textContent = this.sig.mine ? '패스 · 길게 누르면 슛' : '태클';
        clearTimeout(this.sig.hold);
        if (this.sig.mine) this.sig.hold = setTimeout(() => { if (this.spaceDown && el.isConnected) lab.textContent = '슛 모으는 중'; }, HOLD_MS);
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

  /** shotOnly (the 슛 key or button): there is no pass in it, so the gauge starts where the shot starts. */
  chargeStart(shotOnly) {
    if (this.charge) return;
    const head = this.snaps.length ? this.snaps[this.snaps.length - 1].s : null;
    const mine = !!head && head.b[2] === head.ctl[this.me];
    if (!mine) { this.press[shotOnly ? 'b' : 'a'] += 1; this.push(); return; }
    const lead = shotOnly ? HOLD_MS : 0;
    this.charge = { t0: this.clock() - lead, timer: setTimeout(() => this.chargeEnd(true), CHARGE_MS - lead) };
    this.gauges();
  }

  chargeEnd(full = false) {
    const ch = this.charge;
    if (!ch) return;
    clearTimeout(ch.timer);
    this.charge = null;
    const dt = full ? CHARGE_MS : this.clock() - ch.t0;
    if (dt < HOLD_MS) this.press.a += 1;
    else { this.power = Math.round(Math.max(0, Math.min(1, (dt - HOLD_MS) / (CHARGE_MS - HOLD_MS))) * 100); this.press.b += 1; }
    this.push();
    this.gauges();
  }

  /** Lets go of the gauge without a kick (the window lost the keyboard, the screen closes). */
  chargeDrop() {
    if (this.charge) { clearTimeout(this.charge.timer); this.charge = null; }
    this.gauges();
  }

  /**
   * The two gauges: the shot while the key is held, and the wait for the next dribble (full = ready). They sit
   * right under my player who has the ball and go with him (the user's "게이지 소유 선수 에 뜨게", 2026-12-20: in a
   * corner of the pitch before); without the ball there is nothing to show.
   */
  gauges(snap) {
    const shot = this.$('#lv-g-shot'), drb = this.$('#lv-g-drb'), box = this.$('#lv-gauges');
    if (!shot || !drb || !box) return;
    {
      const s0 = snap || (this.snaps.length ? this.snaps[this.snaps.length - 1].s : null);
      const c = s0 ? s0.ctl[this.me] : -1;
      const mine = !!s0 && s0.ph !== 'over' && s0.b[2] === c;
      if (box.hidden === mine) box.hidden = !mine;
      if (mine) {
        box.style.left = `${((((s0.p[c * 2] / SNAP_K) - VIEW.x) / VIEW.w) * 100).toFixed(2)}%`;
        box.style.top = `${((((s0.p[c * 2 + 1] / SNAP_K) + 3.1 - VIEW.y) / VIEW.h) * 100).toFixed(2)}%`;
      }
    }
    const r = this.charge ? Math.max(0, Math.min(1, (this.clock() - this.charge.t0) / CHARGE_MS)) : 0;
    shot.style.width = `${(r * 100).toFixed(1)}%`;
    shot.parentNode.parentNode.classList.toggle('is-on', !!this.charge);
    shot.parentNode.parentNode.classList.toggle('is-shot-now', !!this.charge && r >= HOLD_MS / CHARGE_MS);
    const s = snap || (this.snaps.length ? this.snaps[this.snaps.length - 1].s : null);
    const cd = s && Array.isArray(s.d) ? s.d[this.me] || 0 : 0;
    const full = Math.round(DRIBBLE_CD * TICK_HZ);
    drb.style.width = `${(Math.max(0, Math.min(1, 1 - cd / full)) * 100).toFixed(1)}%`;
    drb.parentNode.parentNode.classList.toggle('is-ready', cd <= 0);
  }

  /** What I press right now, to the match. */
  push() {
    let mx = this.stick.mx, my = this.stick.my;
    if (!mx && !my) {
      for (const k of this.keys) { mx += KEY_DIR[k][0]; my += KEY_DIR[k][1]; }
      const l = Math.hypot(mx, my);
      if (l > 1) { mx /= l; my /= l; }
    }
    if (this.session) this.session.setInput({ mx, my, a: this.press.a, b: this.press.b, c: this.press.c, p: this.power, k: this.pkK, kn: this.pkN });
  }

  /** 승부차기: my direction for the kick on the screen (1 위 · 2 가운데 · 3 아래), once. */
  pkChoose(k) {
    const pk = this.pkNow;
    if (!this.pkOpen || !pk || !(k >= 1 && k <= 3) || this.pkN === pk.n) return;
    this.pkK = k;
    this.pkN = pk.n;
    this.sfx('click');
    this.push();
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
    const open = pk.stage === 0 && pk.t <= PK_PICK_S * TICK_HZ;
    const chosen = this.pkN === pk.n;
    this.pkOpen = open && !chosen && !this.ended;
    const set = (id, v) => { const el = this.$(id); if (el && el.textContent !== v) el.textContent = v; };
    set('#lv-pk-sc', `나 ${pk.sc[me]} : ${pk.sc[1 - me]} 상대`);
    const marks = (l) => l.map((g) => (g ? '●' : '×')).join(' ') || '·';
    set('#lv-pk-marks', `나 ${marks(pk.log[me])}   상대 ${marks(pk.log[1 - me])}`);
    const DIR = ['위', '가운데', '아래'];
    let say = '';
    if (pk.stage === 1) {
      const out = pk.goal ? (kicking ? '골!' : '실점') : (kicking ? '막혔어요' : '막았어요!');
      say = pk.t < 40 ? `${out} · 킥 ${DIR[pk.kd]} · 키퍼 ${DIR[pk.gd]}` : `킥 ${DIR[pk.kd]} · 키퍼 ${DIR[pk.gd]}`;
    } else if (!open) say = kicking ? '내가 찰 차례 · 곧 방향 선택' : '상대가 찰 차례 · 곧 막을 방향 선택';
    else {
      const sec = Math.max(1, Math.ceil(pk.t / TICK_HZ));
      say = chosen ? `${DIR[this.pkK - 1]} 선택 · 상대를 기다리는 중` : `${kicking ? '찰 방향 선택' : '막을 방향 선택'} · ${sec}초 · 안 고르면 가운데`;
    }
    set('#lv-pk-say', say);
    box.dataset.turn = kicking ? 'kick' : 'keep';
    for (const b of box.querySelectorAll('.lv-pk-b')) {
      const k = Number(b.dataset.k);
      b.disabled = !this.pkOpen;
      b.classList.toggle('is-on', chosen && pk.stage === 0 && this.pkK === k);
    }
    if (box.hidden) box.hidden = false;
  }

  onStart({ teams, names, len }) {
    this.len = len;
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
    this.started = true;
    if (!this.practice) { this.beat(); this.beatT = setInterval(() => this.beat(), BEAT_MS); }
    this.teams = teams;
    this.names = names;
    // the keepers wear black and gloves, as in the scenes of the other matches
    for (const side of [0, 1]) {
      teams[side].players.forEach((pl, k) => {
        const i = side * N + k, g = this.inner[i];
        if (!pl || pl.pos !== 'GK' || !g) return;
        try {
          g.innerHTML = playerSVG({ key: 'gk', team: side ? 'def' : 'att', role: '' }, KITS[side], trimOf(KITS[side]));
          this.limb[i] = this.limbsOf(g, true);
        } catch (err) { /* he keeps the outfield drawing */ }
      });
    }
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
  beat() { const [k, n] = this.stake(); writeBeat({ k, n }); }
  beatOff() {
    if (!this.beatT) return;
    clearInterval(this.beatT);
    this.beatT = 0;
    const [k, n] = this.stake();
    if (this.closing && k) noteLeft(k, n); else writeBeat(null);
  }

  onSnap(s) {
    // When a picture is shown is decided by its tick, not by the moment it arrived: ticks are exactly 1 / TICK_HZ
    // apart, arrivals are not (a timer that fires late, two ticks in one turn, the network). `off` follows the
    // quickest arrivals, so the players move evenly (the user's "움직임 더 부드럽게", 2026-12-20).
    const arrive = this.win.performance && typeof this.win.performance.now === 'function' ? this.win.performance.now() : Date.now();
    const ideal = (s.n * 1000) / TICK_HZ;
    const cand = arrive - ideal;
    this.off = this.off === null || Math.abs(cand - this.off) > 400 ? cand : Math.min(cand, this.off + 0.4);
    const at = ideal + this.off;
    if (this.snaps.length && at <= this.snaps[this.snaps.length - 1].at) return;   // an old picture
    this.snaps.push({ s, at });
    if (this.snaps.length > 6) this.snaps.shift();
    if (s.e[0] !== this.lastEv) {
      this.lastEv = s.e[0];
      const k = s.e[1];
      // the kick, the net and the whistle are recorded effects (app.js SAMPLES, 2026-12-22); a pass is the same kick, softer
      if (k === 'shot' || k === 'chip' || k === 'power' || k === 'finesse') this.sfx('kick');
      else if (k === 'pass' || k === 'through' || k === 'long') this.sfx('kickSoft');
      else if (k === 'save') this.sfx('save');
      else if (k === 'miss') this.sfx('miss');
      else if (k === 'post') this.sfx('post');
      else if (k === 'whistle' || k === 'end') this.sfx('whistle');
      else if (k === 'extra' || k === 'pens') this.sfx('spin');
      else if (k === 'pkin' || k === 'pkno') { const pk = readPk(s.pk); const mineKick = pk && pk.side === this.me; this.sfx(k === 'pkin' ? (mineKick ? 'goal' : 'miss') : (mineKick ? 'miss' : 'save')); }
      else if (k === 'goal' || k === 'own') {
        const g = s.g[s.g.length - 1];
        this.sfx(g && g[0] === this.me ? 'goal' : 'miss');
        this.sfx('net');
        if (g && g[0] === this.me) this.sfx('cheer');
        // which net: the one the ball is at (side 1 = the right one)
        this.goalFx = { t0: this.clock(), side: s.b[0] / SNAP_K > FIELD.w / 2 ? 1 : 0, y: Math.max(FIELD.gy0 + 1, Math.min(FIELD.gy1 - 1, s.b[1] / SNAP_K)) };
      }
      if (POP[k]) this.pop(POP[k], k);
      if (SHAKE[k] && this.fxOn()) this.shake = { k: SHAKE[k], t0: this.clock() };
    }
    if (!this.raf) this.frame();   // a page that draws no frames (a test) still shows the newest picture
  }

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

  /** The match is over: its last moment is painted, whatever still moved in it at rest, and the frame loop ends. */
  freeze() {
    try { if (this.raf) this.win.cancelAnimationFrame(this.raf); } catch (err) { /* ignore */ }
    this.raf = 0;
    this.shake = null;
    if (this.goalFx) this.goalFx.t0 = -1e9;   // the net hangs still, the flash is out
    for (const f of this.fx || []) f.el.remove();
    this.fx = null;
    const last = this.snaps[this.snaps.length - 1];
    if (!last || !this.root.isConnected) return;
    this.snaps = [last];
    this.paint({ ...last.s, x: [] });
  }

  /** Draws the moment a little behind the newest picture. */
  frame() {
    if (!this.snaps.length || !this.root.isConnected) return;
    const now = (this.win.performance && typeof this.win.performance.now === 'function' ? this.win.performance.now() : Date.now()) - DELAY[this.role];
    const n = this.snaps.length;
    let a = this.snaps[0], b = this.snaps[n - 1];
    for (let i = 0; i < n - 1; i++) {
      if (this.snaps[i].at <= now && this.snaps[i + 1].at >= now) { a = this.snaps[i]; b = this.snaps[i + 1]; break; }
    }
    let s;
    if (!this.raf || n < 2) s = b.s;
    else if (now >= b.at) {
      // the next picture is late: go on a little along the last movement instead of standing still
      a = this.snaps[n - 2];
      s = b.s.ph === 'play' ? mixSnap(a.s, b.s, Math.min(AHEAD, (now - a.at) / Math.max(1, b.at - a.at)), AHEAD) : b.s;
    } else if (now <= a.at) s = a.s;
    else s = mixSnap(a.s, b.s, (now - a.at) / Math.max(1, b.at - a.at));
    this.paint(s);
  }

  /**
   * A 플레이스타일 at work: its logo pops up beside that player (mine or the other side's) and goes with him for
   * FX_MS. The picture carries the last few; each is shown once (by its counter).
   */
  styleFx(s, tNow) {
    const stage = this.world || this.$('#lv-stage');
    if (!stage) return;
    if (!this.fx) { this.fx = []; this.fxSeen = 0; }
    for (const v of Array.isArray(s.x) ? s.x : []) {
      if (v[0] <= this.fxSeen) continue;
      this.fxSeen = v[0];
      const logos = v[2].map((k) => styleLogoSVG(STYLE_IDS[k])).join('');
      if (!logos) continue;
      const el = this.win.document.createElement('span');
      el.className = 'lv-fx';
      el.innerHTML = logos;
      stage.appendChild(el);
      this.fx.push({ i: v[1], t0: tNow, el });
      while (this.fx.length > 6) this.fx.shift().el.remove();
    }
    for (let k = this.fx.length - 1; k >= 0; k--) {
      const f = this.fx[k];
      if (tNow - f.t0 > FX_MS) { f.el.remove(); this.fx.splice(k, 1); continue; }
      const x = s.p[f.i * 2] / SNAP_K, y = s.p[f.i * 2 + 1] / SNAP_K;
      f.el.style.left = `${(((x + 2.7 - VIEW.x) / VIEW.w) * 100).toFixed(2)}%`;
      f.el.style.top = `${(((y - 1.4 - VIEW.y) / VIEW.h) * 100).toFixed(2)}%`;
    }
  }

  /** Puts the world layer so that the stage shows `cam` ({ x, y, w, h } in metres). */
  camMove(cam) {
    this.cam = cam;
    if (!this.world) return;
    const k = CAM.w / cam.w;
    const tx = (-k * (cam.x - VIEW.x) / VIEW.w) * 100, ty = (-k * (cam.y - VIEW.y) / VIEW.h) * 100;
    const key = `${tx.toFixed(3)}|${ty.toFixed(3)}|${k.toFixed(4)}`;
    if (this.world._cam === key) return;
    this.world._cam = key;
    this.world.style.transform = `translate(${tx.toFixed(3)}%, ${ty.toFixed(3)}%) scale(${k.toFixed(4)})`;
  }

  /**
   * The camera of this picture: it goes after the ball (a little ahead of it), and near a goal it closes in, as the
   * scenes of the other matches do at a shot. It eases; at the kick-off and after a jump of the ball it is there
   * at once. With motion reduced it keeps its distance.
   */
  camFollow(s, bx, by, tNow) {
    const last = this.hist.length > 1 ? this.hist[0] : null;
    const dtAll = last ? Math.max(1, tNow - last.t) : 0;
    // where the ball goes: half a second ahead, a few metres at the most
    let lx = 0, ly = 0;
    if (last && s.ph === 'play') {
      lx = Math.max(-9, Math.min(9, ((bx - last.x) / dtAll) * 500));
      ly = Math.max(-6, Math.min(6, ((by - last.y) / dtAll) * 500));
    }
    const gx = bx < FIELD.w / 2 ? 0 : FIELD.w;
    const near = Math.hypot(gx - bx, FIELD.h / 2 - by) < CAM_NEAR && (s.ph === 'play' || s.ph === 'goal');
    const zWant = near && !this.app.reducedMotion ? CAM_ZOOM : 1;
    const c = this.camC;
    const dt = c ? Math.min(100, Math.max(0, tNow - c.t)) : 0;
    if (!c || s.ph === 'ready' || Math.hypot(bx - c.bx, by - c.by) > 30) {
      this.camC = { x: bx, y: by, z: s.ph === 'ready' ? 1 : zWant, lx: 0, ly: 0, bx, by, t: tNow };
    } else {
      const kp = 1 - Math.exp(-dt / 160), kl = 1 - Math.exp(-dt / 420), kz = 1 - Math.exp(-dt / 380);
      c.lx += (lx - c.lx) * kl; c.ly += (ly - c.ly) * kl;
      c.x += (bx + c.lx - c.x) * kp; c.y += (by + c.ly - c.y) * kp;
      c.z += (zWant - c.z) * kz;
      c.bx = bx; c.by = by; c.t = tNow;
    }
    const cam = camFor(this.camC.x, this.camC.y, this.camC.z);
    if (this.shake) {
      const ms = tNow - this.shake.t0;
      if (ms >= SHAKE_MS || !this.fxOn()) this.shake = null;
      else { const o = shakeAt(this.shake.k, Math.max(0, ms)); cam.x += o.x; cam.y += o.y; }
    }
    this.camMove(cam);
  }

  /**
   * My team-mates outside the picture: an arrow at the edge that points to each, with his name (the user's "화면 내에
   * 없는 우리팀 선수는 화살표로 표시 이름이랑 같이", 2026-12-21).
   */
  paintOffs(s) {
    const els = this.offEls;
    if (!els || !els.length || !this.cam) return;
    const show = s.ph === 'play' && !!this.teams;
    for (let k = 0; k < N; k++) {
      const el = els[k];
      if (!el) continue;
      const i = this.me * N + k;
      const m = show ? offMark(this.cam, s.p[i * 2] / SNAP_K, s.p[i * 2 + 1] / SNAP_K) : null;
      if (!m) { if (!el.hidden) el.hidden = true; continue; }
      if (el._k !== k || !el._named) {
        const pl = this.teams[this.me].players[k];
        el.lastChild.textContent = pl ? pl.name : '';
        el._k = k; el._named = true;
      }
      el.style.left = `${(m.u * 100).toFixed(1)}%`;
      el.style.top = `${(m.v * 100).toFixed(1)}%`;
      el.firstChild.style.transform = `rotate(${m.deg.toFixed(0)}deg)`;
      if (el.hidden) el.hidden = false;
    }
  }

  limbsOf(g, gk = false) {
    const q = (sel) => (g ? g.querySelector(sel) : null);
    return { f1: q('.hl-p-f1'), f2: q('.hl-p-f2'), h1: q('.hl-p-h1'), h2: q('.hl-p-h2'), gk, ph: 0, k: '', px: 0, py: 0 };
  }

  paint(s) {
    const tNow = this.clock();
    const prev = this.prev;
    for (let i = 0; i < N * 2; i++) {
      const x = s.p[i * 2] / SNAP_K, y = s.p[i * 2 + 1] / SNAP_K;
      // where he looks comes from the match itself (the sprite is drawn facing up); the screen only eases into it
      const want = faceDeg(s.h[i]);
      if (prev) {
        const d = ((((want - this.ang[i]) % 360) + 540) % 360) - 180;
        this.ang[i] += d * 0.4;
      } else {
        this.ang[i] = want;
      }
      const g = this.nodes[i];
      if (g) {
        g.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
        if (this.inner[i]) this.inner[i].setAttribute('transform', `rotate(${this.ang[i].toFixed(1)}) scale(${SPRITE})`);
        const stun = (s.s >> i) & 1;
        if (g._stun !== stun) { g._stun = stun; g.classList.toggle('is-stun', !!stun); }
      }
      // boots and hands swing with the ground he covers (about a stride every 2.4 m), and rest when he stands
      const lb = this.limb[i];
      if (lb && lb.f1) {
        const mv = prev ? Math.hypot(x - lb.px, y - lb.py) : 0;
        lb.px = x; lb.py = y;
        let sw = 0;
        if (mv > 0.012 && mv < 3) { lb.ph += mv * 2.6; sw = Math.sin(lb.ph) * Math.min(1.75, 0.5 + mv * 10); }
        const k = sw.toFixed(1);
        if (lb.k !== k) {
          lb.k = k;
          lb.f1.setAttribute('cy', (-sw).toFixed(2));
          lb.f2.setAttribute('cy', sw.toFixed(2));
          if (!lb.gk && lb.h1 && lb.h2) { lb.h1.setAttribute('cy', (sw * 0.55).toFixed(2)); lb.h2.setAttribute('cy', (-sw * 0.55).toFixed(2)); }
        }
      }
    }
    const bx = s.b[0] / SNAP_K, by = s.b[1] / SNAP_K;
    const o = s.b[2], ld = this.lead;
    const feet = o >= 0 && s.ph === 'play' && !(this.limb[o] && this.limb[o].gk);
    if (feet) { const dx = bx - s.p[o * 2] / SNAP_K, dy = by - s.p[o * 2 + 1] / SNAP_K, l = Math.hypot(dx, dy); if (l > 0.3) { ld.x = dx / l; ld.y = dy / l; } }
    ld.m += ((feet ? BALL_AHEAD : 0) - ld.m) * (1 - Math.exp(-Math.min(200, tNow - ld.t) / 40));
    ld.t = tNow;
    const ballX = bx + ld.x * ld.m, ballY = by + ld.y * ld.m;
    // in the air (a 긴 패스, a throw, a 칩 슛) the ball is bigger and leaves its shadow
    const air = (s.a || 0) / 100;
    this.ballEl.setAttribute('transform', air > 0.01 ? `translate(${ballX.toFixed(2)} ${(ballY - air * 1.6).toFixed(2)}) scale(${(1 + air * 0.55).toFixed(3)})` : `translate(${ballX.toFixed(2)} ${ballY.toFixed(2)})`);
    // the ball rolls, and a hard one leaves a streak
    const last = this.hist.length ? this.hist[this.hist.length - 1] : null;
    const moved = last ? Math.hypot(bx - last.x, by - last.y) : 0;
    if (moved > 0.005 && this.ballIn) { this.spin = (this.spin + moved * 28) % 360; this.ballIn.setAttribute('transform', `rotate(${this.spin.toFixed(0)})`); }
    const speed = last && tNow > last.t ? (moved / (tNow - last.t)) * 1000 : 0;
    this.hist.push({ x: bx, y: by, t: tNow });
    while (this.hist.length > 2 && tNow - this.hist[0].t > 90) this.hist.shift();
    if (this.trail) {
      const from = this.hist[0];
      const on = s.b[2] < 0 && s.ph === 'play' && speed > 15 && moved < 6 && Math.hypot(bx - from.x, by - from.y) < 8;
      if (on) {
        this.trail.setAttribute('x1', from.x.toFixed(2)); this.trail.setAttribute('y1', from.y.toFixed(2));
        this.trail.setAttribute('x2', bx.toFixed(2)); this.trail.setAttribute('y2', by.toFixed(2));
      }
      const op = on ? (speed > 26 ? '.55' : '.28') : '0';
      if (this.trail._op !== op) { this.trail._op = op; this.trail.setAttribute('opacity', op); }
    }
    // a goal: the net bulges where the ball went in and swings back, and the pitch flashes once
    const fx = this.goalFx;
    if (fx) {
      const tau = tNow - fx.t0, net = this.nets[fx.side];
      const done = tau > 1500;
      const env = done ? 0 : Math.exp(-tau / 380) * (0.62 + 0.38 * Math.cos(tau / 75));
      if (net) net.setAttribute('d', netPath(fx.side ? FIELD.w : 0, fx.side ? 1 : -1, env, fx.y));
      if (this.flash) this.flash.setAttribute('opacity', done || !this.fxOn() ? '0' : (0.3 * Math.exp(-tau / 150)).toFixed(3));
      if (done) this.goalFx = null;
    }
    this.ballSh.setAttribute('cx', (ballX + 0.3 + air * 1.1).toFixed(2));
    this.ballSh.setAttribute('cy', (ballY + 0.45 + air * 0.8).toFixed(2));
    this.camFollow(s, bx, by, tNow);
    this.paintOffs(s);
    const c = s.ctl[this.me];
    const cx = s.p[c * 2] / SNAP_K, cy = s.p[c * 2 + 1] / SNAP_K;
    this.ring.setAttribute('cx', cx.toFixed(2));
    this.ring.setAttribute('cy', cy.toFixed(2));
    this.ring.setAttribute('opacity', s.ph === 'over' ? '0' : '.95');
    // the yellow circles round my player: how far his tackle reaches while the other side has the ball, and from
    // how far he gets a ball that nobody has (live-sim TACKLE_R, CATCH_R)
    if (this.reachT && this.reachC) {
      const own = s.b[2];
      const play = s.ph === 'play';
      const theirs = own >= 0 && Math.floor(own / N) !== this.me;
      for (const [el, on] of [[this.reachT, play && theirs], [this.reachC, play && own < 0]]) {
        el.setAttribute('cx', cx.toFixed(2));
        el.setAttribute('cy', cy.toFixed(2));
        el.setAttribute('opacity', on ? '1' : '0');
      }
    }
    const tag = this.$('#lv-tag');
    if (tag && this.teams) {
      const pl = this.teams[this.me].players[c - this.me * N];
      // his name and his 플레이스타일
      // his name and the logos of his 플레이스타일 (logos, not names: the user's "이름 말고 로고")
      const name = pl ? pl.name : '';
      const key = pl ? `${c}|${name}` : '';
      if (tag._key !== key) {
        tag._key = key;
        tag.innerHTML = `<b>${esc(name)}</b>${pl && Array.isArray(pl.ps) ? pl.ps.map((id) => styleLogoSVG(id)).join('') : ''}`;
      }
      tag.hidden = !name || s.ph === 'over';
      tag.style.left = `${(((cx - VIEW.x) / VIEW.w) * 100).toFixed(2)}%`;
      tag.style.top = `${(((cy - TAG_UP - VIEW.y) / VIEW.h) * 100).toFixed(2)}%`;
    }
    // the opponent who has the ball: his name over him too (the user's "상대가 볼 잡으면 볼 잡은 상대 선수 이름 뜨게", 2026-12-20)
    const otag = this.$('#lv-tag-opp');
    if (otag && this.teams) {
      const o = Array.isArray(s.b) ? s.b[2] : -1;
      const opp = 1 - this.me;
      const theirs = Number.isInteger(o) && o >= opp * N && o < (opp + 1) * N;
      const pl = theirs ? this.teams[opp].players[o - opp * N] : null;
      const name = pl ? pl.name : '';
      const key = pl ? `${o}|${name}` : '';
      if (otag._key !== key) {
        otag._key = key;
        otag.innerHTML = pl ? `<b>${esc(name)}</b>${Array.isArray(pl.ps) ? pl.ps.map((id) => styleLogoSVG(id)).join('') : ''}` : '';
      }
      otag.hidden = !name || s.ph === 'over';
      if (pl) {
        otag.style.left = `${(((s.p[o * 2] / SNAP_K - VIEW.x) / VIEW.w) * 100).toFixed(2)}%`;
        otag.style.top = `${(((s.p[o * 2 + 1] / SNAP_K - TAG_UP - VIEW.y) / VIEW.h) * 100).toFixed(2)}%`;
      }
    }
    this.styleFx(s, tNow);
    this.gauges(s);
    this.prev = s;
    const head = this.snaps[this.snaps.length - 1].s;
    if (this.shown && this.shown.n === head.n) return;
    // the words follow the newest picture, not the one being slid to
    const set = (id, v) => { const el = this.$(id); if (el && el.textContent !== v) el.textContent = v; };
    set('#lv-s0', String(head.sc[0]));
    set('#lv-s1', String(head.sc[1]));
    set('#lv-clock', head.ph === 'pens' || head.pk ? 'PK' : head.et ? '연장' : `${minuteOf(head.c, this.len)}'`);
    this.pkPaint(head.ph === 'pens' ? readPk(head.pk) : null);
    const banner = this.$('#lv-banner');
    if (banner) {
      let text = '';
      if (head.ph === 'ready') text = head.et ? '연장전 · 먼저 넣으면 승리' : '준비';
      else if (head.ph === 'goal') {
        const g = head.g[head.g.length - 1];
        const pl = g && g[1] >= 0 && this.teams ? this.teams[g[0]].players[g[1]] : null;
        // an own goal: the one who put it in plays for the other side
        const og = g && g[1] < 0 && this.teams ? this.teams[1 - g[0]].players[-g[1] - 1] : null;
        text = (g && g[1] < 0 ? `자책골 ${og ? og.name : ''}` : `골! ${pl ? pl.name : ''}`).trim();
      } else if (head.ph === 'over') text = '경기 종료';
      if (banner.textContent !== text) banner.textContent = text;
      banner.hidden = !text;
      banner.dataset.kind = head.ph;
    }
    this.shown = head;
  }

  /** The tournament of this match goes on for me (cup4.js). */
  cupOn() { return !!this.cup && typeof this.cup.still === 'function' && this.cup.still(); }

  /** Off the match screen, back to where the match was asked. */
  home() {
    if (this.cup) this.app.go('cup4');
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
    if (!this.practice && (this.started || this.cup)) {
      this.letGo();   // what is held now is let go over the question
      const fee = this.cup ? this.stake()[1] : 0;
      const text = this.cup ? `온라인 토너먼트 · 지금 나가면 탈락${fee ? ' · 참가비는 돌아오지 않음' : ''}` : this.bet > 0 ? `코인 내기 ${fmt(this.bet)} · 지금 나가면 패배 · 건 코인을 잃음` : this.fromFriends ? '친선 경기 · 기록 없음. 친구의 경기도 함께 종료' : '온라인 대전 · 기록 없음. 상대의 경기도 함께 종료';
      const dlg = this.app.dialog({
        title: '경기를 나갈까요?',
        body: `<p class="dlg-text">${esc(text)}</p>`,
        actions: [{ label: '계속하기', kind: 'ghost', value: false }, { label: '나가기', kind: 'danger', value: true }],
      });
      this.leaveDlg = dlg;   // onEnd closes it when the match ends by itself
      const ok = (await dlg) === true;
      if (this.leaveDlg === dlg) this.leaveDlg = null;
      if (!ok || this.ended) return false;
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
    this.letGo();
    this.beatOff();
    this.voiceDown();
    this.hold = false;   // nothing waits for a 확인 any more
    this.drawHow();
    this.showHow(false);
    const stopped = this.$('#lv-paused');
    if (stopped) stopped.hidden = true;
    this.freeze();
    const app = this.app;
    if (this.practice) {
      // a 연습 changes nothing: its score stays on the screen with two ways on
      if (r.reason === 'quit') { this.later(() => { if (this.root.isConnected) app.go('stadium', { tab: 'online' }); }, 0); return; }
      const mine = r.score[0], theirs = r.score[1];
      const word = mine > theirs ? '승리' : mine < theirs ? '패배' : '무승부';
      const box = this.$('#lv-end'), text = this.$('#lv-end-text');
      if (text) text.textContent = `연습 종료 · ${mine} : ${theirs} ${word} · 보상과 기록 없음`;
      if (box) box.hidden = false;
      const pad = this.$('#lv-pad'), help = this.$('#lv-help');
      if (pad) pad.hidden = true;
      if (help) help.hidden = true;
      this.sfx(mine > theirs ? 'record' : 'stop');
      const first = this.$('#lv-end .btn');
      if (first) { try { first.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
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
      if (text) text.textContent = r.void ? `${bet ? '코인 내기' : this.fromFriends ? '친선 경기' : '온라인 대전'} 무효 · 상대와 연결이 끊김${bet ? ' · 건 코인을 돌려받음' : ''}` : bet ? `코인 내기 종료 · ${mine} : ${theirs}${pkText} ${word}.${why} ${coin} · 트로피 변동 없음` : `${this.fromFriends ? '친선 경기' : '온라인 대전'} 종료 · ${mine} : ${theirs} ${word}.${why} 코인과 트로피 변동 없음`;
      if (box) box.hidden = false;
      const pad = this.$('#lv-pad'), help = this.$('#lv-help');
      if (pad) pad.hidden = true;
      if (help) help.hidden = true;
      this.sfx(mine > theirs ? 'record' : 'stop');
      const first = this.$('#lv-end .btn');
      if (first) { try { first.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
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

  settle(r, forfeit) {
    if (this.settled) return null;
    this.settled = true;
    const app = this.app;
    const teams = r.teams || this.teams;
    const head = this.snaps.length ? this.snaps[this.snaps.length - 1].s : null;
    const live = liveResult(teams, r.score || (head ? head.sc : [0, 0]), r.goals || (head ? head.g : []), this.me);
    const theirs = teams ? teams[1 - this.me] : { players: [] };
    const res = G.finishLiveDuel(app.save, { uid: this.rival.uid, name: this.rival.name, players: theirs.players }, live, forfeit, app.now());
    try { app.store.save(app.save); } catch (err) { console.error('[live] store.save', err); }
    return res;
  }

  destroy() {
    const doc = this.root.ownerDocument;
    // the screen is left in the middle of the match by another way than its own buttons: that is leaving it too. onEnd
    // settles it, tells the tournament's room and says what it cost (its own way on ends with the timers below)
    if (!this.ended) { try { this.session.leave(); } catch (err) { console.error('[live] leave', err); } }
    this.beatOff();
    try { if (this.raf) this.win.cancelAnimationFrame(this.raf); } catch (err) { /* ignore */ }
    this.raf = 0;
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.chargeDrop();
    if (this.popT) { clearTimeout(this.popT); this.popT = 0; }
    doc.removeEventListener('keydown', this.onKey);
    doc.removeEventListener('keyup', this.onKey);
    this.win.removeEventListener('blur', this.onBlur);
    this.win.removeEventListener('pagehide', this.onHide);
    this.root.onclick = null;
    this.voiceDown();
  }
}

let screen = null;

export const liveView = {
  id: 'live',
  render(root, params, app) {
    if (screen) { screen.destroy(); screen = null; }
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
