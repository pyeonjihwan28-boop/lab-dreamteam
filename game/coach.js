// coach.js - 직접 해 보는 튜토리얼 (the user's "튜토리얼을 직접 화면과 상호 작용하는 튜토리얼로 업그레이드" and
// "튜토리얼에서 한 드래프트 다 진행하고 베스트 11 로 경기하는 법도 넣어", 2026-12-21).
//
// A coach that stands beside the real game: a small card says what to do now, a ring marks the thing to press on
// the real screen, and the next step comes when the player has really done it - a whole draft from 플레이 to the
// finished team, then a stadium match with the 베스트 VII; after it a walk round the lobby (보관함, 도감, 베스트 VII,
// 친구와 거래소) and the keys of the hand-played match in a 연습 against the computer (the user's "튜토리얼 더 보완",
// 2026-12-21). The coach presses nothing and changes nothing in the save: every draft pick, coin and match is the
// player's own, played by the game's ordinary rules.
// - Steps (COACH_STEPS): each has the screen it belongs to (view), a title and a line, the thing it points at
//   (target) and either done(app, c) - the game's own state says the step is over - or next (a 다음 button: a step
//   that only shows something). A step whose done() already holds is passed at once, so the coach fits a player
//   who is in the middle of a draft as well as a new one.
// - Away from the step's screen the card says so and offers 이어 하기 (app.go to that screen).
// - The card and the ring live in one layer above the page (the Popover API, like the toasts). While a dialog is open
//   the layer moves into it: everything outside a modal dialog is inert, so a card that was only drawn above it could
//   not be pressed, and the press closed the dialog instead (F54). A dialog the step does not point into (the bonus
//   penalty's, a card that comes out alone, a question) has the screen to itself: the coach is away until it closes; so it is while the player looks at 오늘의 드래프트.
// - 끝내기 ends it at any time. Where it stands is kept for the tab (sessionStorage), so the automatic update's
//   reload does not lose it.
// The words are in the game's voice; nothing here is shown that the game does not do.

const KEY = 'lab-dreamteam.coach';
export const COACH_TICK_MS = 300;

/**
 * Whether the coach comes by itself to somebody new. Since 2026-12-27 it does not: its card lay over the pitch where the first team comes together and over the buttons,
 * and it scrolled past "드림팀 완성" (work/beginner). The draft says two short things at their own place instead (draft.js firstEver). 설정 and 랩 start it as ever.
 * The one switch for it: true brings back what the owner had asked for on 2026-12-21.
 */
export const COACH_BY_ITSELF = false;

const doc = () => (typeof document !== 'undefined' ? document : null);
const q = (sel) => { try { return doc().querySelector(sel); } catch (err) { return null; } };
const filled = (app) => {
  const c = app.save && app.save.current;
  return c && Array.isArray(c.slots) ? c.slots.filter(Boolean).length : 0;
};
const draftsOf = (app) => Number(app.save && app.save.stats && app.save.stats.drafts) || 0;
/** A draft was finished since the coach began. */
const drafted = (app, c) => draftsOf(app) > c.base;
/** The formation dialog is open (over the lobby or the draft screen). */
const picking = () => !!q('dialog[open] .dr-fopts');
const rolled = (app) => !!(app.save && app.save.current && app.save.current.roll);
const inMatch = () => !!q('#st-hl, #st-result');
const matchOver = () => { const r = q('#st-result'); return !!r && !r.hidden && !q('#st-pk-box'); };
/** The hand-played match is on and still running (its end panel is not up). */
const livePlaying = (app) => app.viewId === 'live' && !(q('#lv-end') && !q('#lv-end').hidden);
/** What the player did in the hand-played match since the step began (the coach's own listeners count it). */
const did = (c, k) => (c.live[k] || 0) - ((c.mark && c.mark[k]) || 0);
/** The steps of a finished draft's result: on the draft screen, until the result is left (that clears lastResult; F63). */
const RESULT_STEP = { goto: 'draft', here: (app) => app.viewId === 'draft', gone: (app) => !(app.save && app.save.lastResult) };

/**
 * The steps in order. view: the screen the step is on; goto / params: where 이어 하기 leads (default: view);
 * here(app): where the step's place is more than one screen;
 * target: a selector, a list of selectors (the first that is on screen) or (app) => selector; done(app, c);
 * next: the label of the button of a step that only shows something; gone(app): such a step's screen is no
 * longer there (the step is passed); count(app): a small "2 / 7"; tag: the word on the pointer beside the ring;
 * dim: the rest of the screen is darkened a little (one clear thing to press); corner: the card keeps to a corner
 * (the hand-played match needs its pitch); skip(app): the step's moment has passed.
 */
export const COACH_STEPS = Object.freeze([
  {
    id: 'play', view: 'lobby', title: '플레이 누르기',
    text: '드래프트로 7인 팀 만들기 · 플레이 버튼으로 시작',
    target: '#btn-start', dim: true,
    // a new player's 플레이 opens the formation dialog over the lobby; later ones lead to the draft screen
    done: (app, c) => app.viewId === 'draft' || picking() || !!(app.save && app.save.current) || drafted(app, c),
  },
  {
    id: 'formation', view: 'draft', title: '포메이션 고르기',
    text: '선수 7명이 설 자리 정하기 · 포메이션 하나를 누르면 드래프트 시작',
    target: ['dialog[open] .dr-fopts', '[data-act="formation"]'],
    here: (app) => app.viewId === 'draft' || picking(),
    done: (app, c) => !!(app.save && app.save.current) || drafted(app, c),
  },
  {
    id: 'spin', view: 'draft', title: '스핀 누르기',
    text: '스핀을 누르면 연구실과 경기 결정 · 그 스쿼드의 카드 4장 등장 · 스핀은 무료',
    target: '#dr-spin',
    done: (app, c) => rolled(app) || filled(app) > 0 || drafted(app, c),
  },
  {
    id: 'pick', view: 'draft', title: '카드 1장 고르기',
    text: '카드를 누르면 가장 좋은 자리로 자동 배치 · 카드 아래 숫자 = 놓았을 때 바뀌는 평균과 케미',
    target: '#dr-cards',
    done: (app, c) => filled(app) > 0 || drafted(app, c),
  },
  {
    id: 'fill', view: 'draft', title: '일곱 자리 채우기',
    text: '스핀하고 고르기 반복 · 같은 연구실 선수가 이어지면 케미 상승 · 마음에 드는 카드가 없으면 리롤 1회 무료',
    target: (app) => (rolled(app) ? '#dr-cards' : '#dr-spin'),
    count: (app, c) => (drafted(app, c) ? '7 / 7' : `${filled(app)} / 7`),
    done: (app, c) => drafted(app, c),
  },
  {
    id: 'result', view: 'draft', title: '팀 완성',
    text: '평균 OVR과 케미에 따라 코인 지급 · 처음 뽑은 카드는 도감에 등록, 보너스 코인 추가',
    target: ['.dr-ledger', '.dr-stats'],
    next: '다음', ...RESULT_STEP,
  },
  {
    id: 'penalty', view: 'draft', title: '보너스 페널티킥',
    text: '1회 도전 · 골이면 이번 드래프트 코인 2배, 실패하면 절반 · 차지 않고 넘어가도 됨',
    target: '.dr-pkbox',
    next: '다음', ...RESULT_STEP,
  },
  {
    id: 'bestxi', view: 'draft', title: '베스트 VII',
    text: '지금까지 만든 팀 중 가장 강한 팀이 베스트 VII로 저장 · 경기장에 몇 번이든 다시 출전',
    target: ['#dr-bx', '.dr-stats'],
    next: '다음', ...RESULT_STEP,
  },
  {
    id: 'tostadium', view: 'draft', goto: 'stadium', params: { tab: 'stadium' }, title: '경기장으로 이동',
    text: '이제 경기 차례 · "이 팀으로 경기장 출전" 누르기',
    target: '#dr-stadium', dim: true,
    done: (app) => app.viewId === 'stadium',
  },
  {
    id: 'pickxi', view: 'stadium', params: { tab: 'stadium' }, title: '베스트 VII 고르기',
    text: '방금 뽑은 팀은 티켓 없이 한 번 출전 · 그다음은 베스트 VII로, 한 경기에 난이도 티켓 1장',
    // (nobody chooses here since 2026-12-26: the draft's own button brings its team along, and the step waited for ever for the other one)
    target: '.st-team', dim: true, tag: '출전할 팀',
    next: '다음', gone: () => inMatch(),
  },
  {
    id: 'enter', view: 'stadium', params: { tab: 'stadium' }, title: '출전 누르기',
    text: '열려 있는 경기장의 출전 버튼 누르기 · 확인 창에서 입장료와 보상 확인 후 한 번 더 누르면 경기 시작',
    // (the question's 출전 is red where a defeat would cost the league)
    target: ['dialog[open] .dlg-actions .btn-primary, dialog[open] .dlg-actions .btn-danger', '.st-go[data-act="play"]:not([disabled])', '#st-list'],
    done: () => inMatch(),
  },
  {
    id: 'watch', view: 'stadium', title: '경기 보기',
    text: '주요 장면이 차례로 재생 · "결과 바로 보기"로 건너뛰기 · 비기면 승부차기 직접 차기',
    target: ['#st-pk-box', '.st-match'],
    // over, or the player left the match (its result is booked either way)
    done: () => matchOver() || !inMatch(),
  },
  {
    id: 'matchdone', view: 'stadium', title: '경기 종료',
    text: '승리: 상금 코인, 트로피, 승리 팩 · 무승부: 입장료 반환 · 패배: 입장료와 트로피 손실 · 기본은 여기까지, 이어서 로비와 직접 조작 안내',
    target: '#st-result', tag: '결과',
    next: '다음', gone: (app) => app.viewId !== 'stadium',
  },
  {
    id: 'home', view: 'lobby', title: '로비로 돌아가기',
    text: '왼쪽 위 게임 로고를 누르면 어느 화면에서든 로비로 이동',
    target: '#btn-home', dim: true, here: () => true,
    done: (app) => app.viewId === 'lobby',
  },
  {
    id: 'slots', view: 'lobby', title: '승리 팩 보관함',
    text: '경기장에서 이기면 받는 팩이 여기 네 칸에 보관 · 등급이 높을수록 여는 데 오래 걸림 · 꽉 차면 이겨도 새 팩 없음',
    target: '#lob-slots', tag: '보관함', next: '다음',
  },
  {
    id: 'album', view: 'lobby', title: '도감과 강화',
    text: '모은 카드는 모두 도감에 보관 · 같은 카드가 여러 장이면 코인과 함께 강화 · 별 5개까지 · 강화 재료로 성공 확률 최대 +20%',
    target: '#tile-album', tag: '도감', next: '다음',
  },
  {
    id: 'xi', view: 'lobby', title: '베스트 VII 다듬기',
    text: '가장 강한 팀으로 자동 편성 · 선수를 눌러 직접 교체 가능 · 강화한 별의 능력치 적용',
    target: ['#tile-bestxi', '#lob-xi'], tag: '베스트 VII', next: '다음',
  },
  {
    id: 'people', view: 'lobby', title: '친구와 거래소',
    text: '친구를 추가하면 채팅과 친선 경기 · 남는 카드는 거래소에서 코인으로 판매',
    target: ['#tile-friends', '#tile-trade'], tag: '친구', next: '다음',
  },
  {
    id: 'tolive', view: 'stadium', params: { tab: 'online' }, title: '직접 조작해 보기',
    text: '온라인 대전 = 선수를 직접 움직이는 경기 · 온라인 대전에서 "컴퓨터와 연습" 누르기 · 연습은 보상과 기록 없음',
    target: ['#st-practice', '#st-tab-online', '#tile-online'], dim: true,
    here: (app) => app.viewId === 'lobby' || app.viewId === 'stadium',
    done: (app) => app.viewId === 'live',
  },
  {
    id: 'move', view: 'live', corner: true, title: '선수 움직이기',
    text: '방향키 또는 W A S D로 이동 · 고리가 있는 선수 = 내가 조종하는 선수 · 터치 화면은 왼쪽 스틱',
    target: '#lv-stick', tag: '스틱', count: (app, c) => `${Math.min(4, did(c, 'move'))} / 4`,
    skip: (app) => !livePlaying(app),
    done: (app, c) => did(c, 'move') >= 4,
  },
  {
    id: 'pass', view: 'live', corner: true, title: '패스와 태클',
    text: '스페이스를 짧게 눌렀다 떼면 패스 · 공이 없을 때는 태클 · 한번 눌러 보기',
    target: '#lv-a',
    skip: (app) => !livePlaying(app),
    done: (app, c) => did(c, 'tap') >= 1,
  },
  {
    id: 'shoot', view: 'live', corner: true, title: '슛',
    text: '스페이스를 길게 누르면 슛 게이지 충전 · 골대 쪽을 보고 떼면 슛, 오래 누를수록 강함 · 길게 눌러 보기',
    target: ['#lv-b', '#lv-gauges'], tag: '슛',
    skip: (app) => !livePlaying(app),
    done: (app, c) => did(c, 'hold') >= 1,
  },
  {
    id: 'dribble', view: 'live', corner: true, title: '드리블',
    text: 'Shift = 드리블로 수비수 돌파 · 한 번 쓰면 게이지가 다시 찰 때까지 대기 · 눌러 보기',
    target: ['#lv-c', '#lv-gauges'], tag: '드리블',
    skip: (app) => !livePlaying(app),
    done: (app, c) => did(c, 'drb') >= 1,
  },
  {
    id: 'end', view: 'live', corner: true, title: '튜토리얼 완료',
    text: '안내 끝 · 연습 경기는 끝까지 하거나 왼쪽 위 버튼으로 나가기 · 카드를 모으고 강화해 베스트 VII 키우기',
    target: null,
    next: '마치기', gone: () => false, last: true,
  },
]);

const VIEW_NAME = { lobby: '로비', draft: '드래프트 화면', stadium: '경기장', live: '연습 경기' };

let C = null; // the running coach: { app, at, base, root, ring, card, timer, sig, popover, scrolled }

/** Whether the coach is running. */
export const coachActive = () => !!C;
/** The id of the step the coach is on, or ''. */
export const coachStep = () => (C ? COACH_STEPS[C.at].id : '');

function keep() {
  if (!C) return;
  try { window.sessionStorage.setItem(KEY, JSON.stringify({ at: COACH_STEPS[C.at].id, base: C.base })); } catch (err) { /* a reload starts it over */ }
}
function forget() {
  try { window.sessionStorage.removeItem(KEY); } catch (err) { /* ignore */ }
}

function build() {
  const d = doc();
  const root = d.createElement('div');
  root.id = 'coach';
  root.className = 'coach';
  root.innerHTML = `<div class="coach-dim" id="coach-dim" hidden aria-hidden="true"></div>
    <div class="coach-ring" id="coach-ring" hidden aria-hidden="true"></div>
    <div class="coach-tag" id="coach-tag" hidden aria-hidden="true"></div>
    <section class="coach-card" id="coach-card" aria-label="튜토리얼">
      <p class="coach-top"><span class="coach-k">튜토리얼</span><span class="coach-n num" id="coach-n"></span></p>
      <p class="coach-bar" aria-hidden="true"><i id="coach-bar"></i></p>
      <h2 class="coach-h" id="coach-h"></h2>
      <p class="coach-t" id="coach-t" role="status" aria-live="polite"></p>
      <p class="coach-c num" id="coach-c" hidden></p>
      <div class="coach-acts">
        <button type="button" class="btn btn-ghost btn-sm" id="coach-quit" data-coach="quit">끝내기</button>
        <button type="button" class="btn btn-primary btn-sm" id="coach-go" data-coach="go" hidden>이어 하기</button>
        <button type="button" class="btn btn-primary btn-sm" id="coach-next" data-coach="next" hidden>다음</button>
      </div>
    </section>`;
  d.body.appendChild(root);
  root.addEventListener('click', (e) => {
    e.stopPropagation(); // the layer may stand in a dialog that goes on at a press anywhere (walkout.js, intro.js)
    const b = e.target && e.target.closest ? e.target.closest('[data-coach]') : null;
    if (!b || !C) return;
    const act = b.getAttribute('data-coach');
    try { C.app.sfx('click'); } catch (err) { /* no sound */ }
    // the focus does not stay on the card: the next Space belongs to the game (the hand-played match's key)
    try { b.blur(); } catch (err) { /* ignore */ }
    if (act === 'quit') { stopCoach('quit'); return; }
    const step = COACH_STEPS[C.at];
    if (act === 'next') {
      if (step.last) { stopCoach('done'); return; }
      move(C.at + 1);
      tick();
    } else if (act === 'go') {
      try { C.app.go(step.goto || step.view, step.params || {}); } catch (err) { console.error('[coach] go', err); }
      setTimeout(tick, 60);
    }
  });
  wireDrag(root.querySelector('#coach-card'));
  let popover = false;
  try {
    if (typeof root.showPopover === 'function') { root.setAttribute('popover', 'manual'); root.showPopover(); popover = true; }
  } catch (err) { popover = false; }
  return { root, popover };
}

function move(to) {
  if (!C) return;
  C.at = Math.max(0, Math.min(COACH_STEPS.length - 1, to));
  C.scrolled = false;
  C.mark = { ...C.live };
  keep();
}

// What the player does in the hand-played match, counted for the steps that teach its keys: a direction key or the
// stick (move), a short Space or the 패스 button (tap), a long Space or the 슛 button (hold), Shift / C / L or the
// 드리블 button (drb). The coach only listens: the keys reach the game as always.
const MOVE_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyW', 'KeyA', 'KeyS', 'KeyD'];
const DRB_KEYS = ['ShiftLeft', 'ShiftRight', 'KeyC', 'KeyL'];
const HOLD_MS = 220; // live.js HOLD_MS: Space held this long is a shot
function onKey(e) {
  if (!C || C.app.viewId !== 'live' || e.repeat) return;
  const down = e.type === 'keydown';
  if (down && MOVE_KEYS.includes(e.code)) C.live.move += 1;
  else if (down && DRB_KEYS.includes(e.code)) C.live.drb += 1;
  else if (e.code === 'Space') {
    if (down) C.spaceAt = Date.now();
    else if (C.spaceAt) { if (Date.now() - C.spaceAt >= HOLD_MS) C.live.hold += 1; else C.live.tap += 1; C.spaceAt = 0; }
  } else if (down && (e.code === 'KeyJ' || e.code === 'KeyZ')) C.live.tap += 1;
  else if (down && (e.code === 'KeyK' || e.code === 'KeyX')) C.live.hold += 1;
}
function onPointer(e) {
  if (!C || C.app.viewId !== 'live') return;
  const t = e.target && e.target.closest ? e.target : null;
  if (!t) return;
  if (t.closest('#lv-stick')) C.live.move += 2;
  else if (t.closest('#lv-a')) C.live.tap += 1;
  else if (t.closest('#lv-b')) C.live.hold += 1;
  else if (t.closest('#lv-c')) C.live.drb += 1;
}

// The first of the step's targets that is on the screen (it has a size, or - where sizes are not known - is there).
function targetOf(step, app) {
  let t = step.target;
  if (typeof t === 'function') { try { t = t(app); } catch (err) { t = null; } }
  const list = Array.isArray(t) ? t : (t ? [t] : []);
  let first = null;
  for (const sel of list) {
    const el = q(sel);
    if (!el) continue;
    if (!first) first = el;
    // the first that has a size on the screen (a hidden touch pad is passed over); without sizes, the first there
    let r = null;
    try { r = el.getBoundingClientRect(); } catch (err) { r = null; }
    if (r && r.width > 1 && r.height > 1) return el;
  }
  return first;
}

/** The card is dragged this far (px) before it starts to follow: a plain click on it moves nothing. */
export const COACH_DRAG_START = 4;
/** The card keeps this far (px) inside the edges of the window. */
export const COACH_DRAG_EDGE = 6;

/**
 * Where a dragged card goes: its left and top, kept inside the window.
 * @param {{ left: number, top: number, width: number, height: number }} box  the card when the drag began
 * @param {number} dx  the pointer's way since then
 * @param {number} dy
 * @param {number} vw  the window
 * @param {number} vh
 */
export function coachDragPos(box, dx, dy, vw, vh) {
  const fit = (v, size, room) => {
    const max = Math.max(COACH_DRAG_EDGE, room - size - COACH_DRAG_EDGE);
    return Math.round(Math.min(max, Math.max(COACH_DRAG_EDGE, v)));
  };
  return { left: fit(box.left + dx, box.width, vw), top: fit(box.top + dy, box.height, vh) };
}

/** The card follows the mouse (or a finger) when it is held anywhere but on its buttons, and stays where it is let go. */
function wireDrag(card) {
  if (!card) return;
  let d = null; // { id, x, y, box, on }
  const put = (pos) => {
    card.classList.add('is-moved');
    card.style.left = `${pos.left}px`;
    card.style.top = `${pos.top}px`;
    card.style.right = 'auto';
    card.style.bottom = 'auto';
    card.style.margin = '0';
  };
  const rect = () => {
    let r = null;
    try { r = card.getBoundingClientRect(); } catch (err) { r = null; }
    return { left: r ? r.left : 0, top: r ? r.top : 0, width: r ? r.width : 0, height: r ? r.height : 0 };
  };
  const down = (e) => {
    if (e.button) return; // the main button only
    const t = e.target;
    if (t && t.closest && t.closest('button, a, input, textarea, select')) return;
    d = { id: e.pointerId, x: e.clientX || 0, y: e.clientY || 0, box: rect(), on: false };
  };
  const moveTo = (e) => {
    if (!d || (d.id !== undefined && e.pointerId !== undefined && e.pointerId !== d.id)) return;
    const dx = (e.clientX || 0) - d.x;
    const dy = (e.clientY || 0) - d.y;
    if (!d.on) {
      if (Math.abs(dx) < COACH_DRAG_START && Math.abs(dy) < COACH_DRAG_START) return;
      d.on = true;
      card.classList.add('is-drag');
      try { if (d.id !== undefined && card.setPointerCapture) card.setPointerCapture(d.id); } catch (err) { /* it follows without */ }
    }
    if (e.cancelable) e.preventDefault();
    put(coachDragPos(d.box, dx, dy, window.innerWidth || 0, window.innerHeight || 0));
  };
  const up = () => {
    if (d && d.on) card.classList.remove('is-drag');
    d = null;
  };
  card.addEventListener('pointerdown', down);
  card.addEventListener('pointermove', moveTo);
  card.addEventListener('pointerup', up);
  card.addEventListener('pointercancel', up);
  // a window made smaller does not leave a moved card outside it (the listener goes with the card)
  const fit = () => {
    if (!card.isConnected) { window.removeEventListener('resize', fit); return; }
    if (card.classList.contains('is-moved')) put(coachDragPos(rect(), 0, 0, window.innerWidth || 0, window.innerHeight || 0));
  };
  window.addEventListener('resize', fit);
}

/** Whether something else lies over the middle of a thing (the buttons that stick to the bottom of the result's panel). */
function covered(el, r) {
  try {
    const h = doc().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!h && !el.contains(h) && !h.contains(el) && !C.root.contains(h);
  } catch (err) { return false; }
}

function place(el, step) {
  const ring = C.ring;
  const card = C.card;
  const dim = C.root.querySelector('#coach-dim');
  const tag = C.root.querySelector('#coach-tag');
  const off = () => { ring.hidden = true; if (dim) dim.hidden = true; if (tag) tag.hidden = true; };
  card.classList.toggle('is-corner', !!(step && step.corner));
  let r = null;
  try { r = el ? el.getBoundingClientRect() : null; } catch (err) { r = null; }
  const vw = window.innerWidth || 0;
  const vh = window.innerHeight || 0;
  if (!r || r.width < 2 || r.height < 2) {
    off();
    card.classList.remove('is-top');
    return;
  }
  // a thing off the screen, cut by its edge or covered is brought into view once per step (one taller than the screen stays)
  const cut = r.height <= vh && (r.top < 0 || r.bottom > vh || (!C.scrolled && covered(el, r)));
  if (!C.scrolled && (cut || r.bottom < 0 || r.top > vh) && typeof el.scrollIntoView === 'function') {
    C.scrolled = true;
    try { el.scrollIntoView({ block: 'center', behavior: C.app.reducedMotion ? 'auto' : 'smooth' }); } catch (err) { /* ignore */ }
  }
  const pad = 6;
  const x = Math.max(4, r.left - pad);
  const y = Math.max(4, r.top - pad);
  const w = Math.min(vw - 4, r.right + pad) - x;
  const h = Math.min(vh - 4, r.bottom + pad) - y;
  if (w < 8 || h < 8) { off(); return; }
  for (const box of [ring, dim]) {
    if (!box) continue;
    box.style.left = `${Math.round(x)}px`;
    box.style.top = `${Math.round(y)}px`;
    box.style.width = `${Math.round(w)}px`;
    box.style.height = `${Math.round(h)}px`;
  }
  ring.hidden = false;
  if (dim) dim.hidden = !(step && step.dim);
  // the pointer: a word above the ring (under it where there is no room above)
  if (tag) {
    const word = step ? (step.tag || (step.next ? '여기' : '여기 누르기')) : '';
    tag.hidden = !word;
    if (word) {
      if (tag.textContent !== word) tag.textContent = word;
      const below = y < 44;
      tag.classList.toggle('is-below', below);
      tag.style.left = `${Math.round(Math.max(8, Math.min(vw - 128, x + w / 2 - 60)))}px`;
      tag.style.top = `${Math.round(below ? y + h + 10 : y - 38)}px`;
    }
  }
  // the card keeps off the thing it points at: up when that is in the lower part of the screen
  card.classList.toggle('is-top', vh > 0 && (r.top + r.height / 2) > vh * 0.56);
}

function tick() {
  if (!C) return;
  const app = C.app;
  // steps the game's state already passed (not past a step that waits for 다음, unless its screen is gone)
  for (let guard = 0; guard < COACH_STEPS.length; guard++) {
    const s = COACH_STEPS[C.at];
    let over = false;
    try {
      over = s.next ? (!s.last && typeof s.gone === 'function' && !!s.gone(app, C)) : !!s.done(app, C);
      // a step whose moment has passed (the 연습 is over or was left) is not waited for
      if (!over && !s.last && typeof s.skip === 'function') over = !!s.skip(app, C);
    } catch (err) { over = false; }
    if (!over || C.at >= COACH_STEPS.length - 1) break;
    move(C.at + 1);
  }
  const step = COACH_STEPS[C.at];
  let here = app.viewId === step.view;
  if (typeof step.here === 'function') { try { here = !!step.here(app, C); } catch (err) { /* the view decides */ } }
  // away from the step's screen (the last step only says goodbye: it shows anywhere)
  const lost = !here && !step.last;
  let count = '';
  try { count = !lost && typeof step.count === 'function' ? String(step.count(app, C) || '') : ''; } catch (err) { count = ''; }
  const sig = `${step.id}|${lost ? 1 : 0}|${count}`;
  if (sig !== C.sig) {
    C.sig = sig;
    const set = (id, text) => { const el = C.root.querySelector(id); if (el) el.textContent = text; return el; };
    set('#coach-n', `${C.at + 1} / ${COACH_STEPS.length}`);
    const bar = C.root.querySelector('#coach-bar');
    if (bar) bar.style.width = `${Math.round(((C.at + 1) / COACH_STEPS.length) * 100)}%`;
    set('#coach-h', step.title);
    set('#coach-t', lost ? `${VIEW_NAME[step.goto || step.view] || '그 화면'}에서 이어짐 · 아래 버튼으로 이동` : step.text);
    const c = set('#coach-c', count);
    if (c) c.hidden = !count;
    const next = C.root.querySelector('#coach-next');
    const go = C.root.querySelector('#coach-go');
    if (next) { next.hidden = lost || !step.next; next.textContent = step.next || '다음'; }
    if (go) go.hidden = !lost;
    C.root.dataset.step = step.id;
    C.root.classList.toggle('is-lost', lost);
  }
  // a dialog that is not the step's own lies over the thing to point at, and the card would lie on its buttons
  const el = lost ? null : targetOf(step, app);
  const open = doc().querySelectorAll('dialog[open]');
  // so does 오늘의 드래프트: its cards and its button stand where the card would (on a phone it lay on both); it comes back with the lobby
  const aside = app.viewId === 'day' || (open.length > 0 && !(el && open[open.length - 1].contains(el)));
  C.root.classList.toggle('is-aside', aside);
  place(aside ? null : el, step);
  settle();
}

/** The layer belongs into the topmost open dialog, else onto the page (a dialog that is taken away takes it along). */
function settle() {
  if (!C || !C.popover) return;
  try {
    const open = doc().querySelectorAll('dialog[open]');
    const host = open.length ? open[open.length - 1] : doc().body;
    if (C.root.parentNode === host) return;
    host.appendChild(C.root); // moving it closes the popover
    if (!C.root.matches(':popover-open')) C.root.showPopover();
  } catch (err) { /* stays where it is */ }
}
/** A dialog closed: out of it at once, before it is removed (not at the next tick). */
function onDialogClose(e) {
  if (C && e.target && e.target.contains && e.target.contains(C.root)) settle();
}

/**
 * Starts the coach (or goes on with the one that runs). o = { at: a step id to start from, base }.
 * Returns true when it runs.
 */
export function startCoach(app, o = {}) {
  if (!app || !doc() || !doc().body) return false;
  if (C) { tick(); return true; }
  const made = build();
  const save = app.save || {};
  // a result that still waits on its screen is the coach's draft: the walk begins at its result
  const waiting = !!save.lastResult && !save.current;
  const base = Number.isFinite(o.base) ? o.base : draftsOf(app) - (waiting ? 1 : 0);
  const from = Math.max(0, COACH_STEPS.findIndex((s) => s.id === o.at));
  C = {
    app, at: from, base, root: made.root, popover: made.popover,
    ring: made.root.querySelector('#coach-ring'), card: made.root.querySelector('#coach-card'),
    sig: '', scrolled: false, timer: 0,
    live: { move: 0, tap: 0, hold: 0, drb: 0 }, mark: { move: 0, tap: 0, hold: 0, drb: 0 }, spaceAt: 0,
  };
  keep();
  C.timer = setInterval(tick, COACH_TICK_MS);
  try { window.addEventListener('resize', tick); window.addEventListener('scroll', tick, true); } catch (err) { /* ignore */ }
  try { doc().addEventListener('keydown', onKey, true); doc().addEventListener('keyup', onKey, true); doc().addEventListener('pointerdown', onPointer, true); doc().addEventListener('close', onDialogClose, true); } catch (err) { /* ignore */ }
  tick();
  return true;
}

/** Ends the coach. how: 'done' (the last step's 마치기) | 'quit' (끝내기) | 'silent'. */
export function stopCoach(how = 'quit') {
  if (!C) return;
  const app = C.app;
  clearInterval(C.timer);
  try { window.removeEventListener('resize', tick); window.removeEventListener('scroll', tick, true); } catch (err) { /* ignore */ }
  try { doc().removeEventListener('keydown', onKey, true); doc().removeEventListener('keyup', onKey, true); doc().removeEventListener('pointerdown', onPointer, true); doc().removeEventListener('close', onDialogClose, true); } catch (err) { /* ignore */ }
  try { if (C.popover) C.root.hidePopover(); } catch (err) { /* ignore */ }
  try { C.root.remove(); } catch (err) { /* ignore */ }
  C = null;
  forget();
  if (how === 'silent') return;
  try {
    app.toast(how === 'done' ? '튜토리얼 완료 · 설정에서 다시 보기 가능' : '튜토리얼 종료 · 설정에서 다시 시작 가능', { kind: how === 'done' ? 'good' : 'info', icon: 'info' });
  } catch (err) { /* no toast */ }
}

/** After a reload inside the tab: goes on where the coach stood. */
export function resumeCoach(app) {
  let kept = null;
  try { kept = JSON.parse(window.sessionStorage.getItem(KEY) || 'null'); } catch (err) { kept = null; }
  if (!kept || typeof kept.at !== 'string' || !COACH_STEPS.some((s) => s.id === kept.at)) return false;
  return startCoach(app, { at: kept.at, base: Number.isFinite(kept.base) ? kept.base : undefined });
}
