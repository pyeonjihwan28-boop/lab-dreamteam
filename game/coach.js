// coach.js - 직접 해 보는 튜토리얼 (the user's "튜토리얼을 직접 화면과 상호 작용하는 튜토리얼로 업그레이드" and
// "튜토리얼에서 한 드래프트 다 진행하고 베스트 11 로 경기하는 법도 넣어", 2026-12-21).
//
// A coach that stands beside the real game: a small card says what to do now, a ring marks the thing to press on
// the real screen, and the next step comes when the player has really done it - a whole draft from 플레이 to the
// finished team, then a stadium match with the 베스트 XI. The coach presses nothing and changes nothing in the
// save: every draft pick, coin and match is the player's own, played by the game's ordinary rules.
// - Steps (COACH_STEPS): each has the screen it belongs to (view), a title and a line, the thing it points at
//   (target) and either done(app, c) - the game's own state says the step is over - or next (a 다음 button: a step
//   that only shows something). A step whose done() already holds is passed at once, so the coach fits a player
//   who is in the middle of a draft as well as a new one.
// - Away from the step's screen the card says so and offers 이어 하기 (app.go to that screen).
// - The card and the ring live in one layer above the page; while a dialog is open it is raised above the dialog
//   (the Popover API, like the toasts), so the line stays readable there.
// - 끝내기 ends it at any time. Where it stands is kept for the tab (sessionStorage), so the automatic update's
//   reload does not lose it.
// The words are in the game's voice; nothing here is shown that the game does not do.

const KEY = 'lab-dreamteam.coach';
export const COACH_TICK_MS = 300;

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
/** The finished draft's result is still on its screen (leaving that screen clears it). */
const resultUp = (app) => app.viewId === 'draft' && !!(app.save && app.save.lastResult);

/**
 * The steps in order. view: the screen the step is on; goto / params: where 이어 하기 leads (default: view);
 * here(app): where the step's place is more than one screen;
 * target: a selector, a list of selectors (the first that is on screen) or (app) => selector; done(app, c);
 * next: the label of the button of a step that only shows something; gone(app): such a step's screen is no
 * longer there (the step is passed); count(app): a small "2 / 7".
 */
export const COACH_STEPS = Object.freeze([
  {
    id: 'play', view: 'lobby', title: '플레이를 눌러요',
    text: '드래프트로 나만의 7인 팀을 만들 거예요. 플레이 버튼을 눌러 시작해요.',
    target: '#btn-start',
    // a new player's 플레이 opens the formation dialog over the lobby; later ones lead to the draft screen
    done: (app, c) => app.viewId === 'draft' || picking() || !!(app.save && app.save.current) || drafted(app, c),
  },
  {
    id: 'formation', view: 'draft', title: '포메이션을 골라요',
    text: '선수 일곱 명이 설 자리를 정해요. 마음에 드는 포메이션을 하나 누르면 드래프트가 시작돼요.',
    target: ['dialog[open] .dr-fopts', '[data-act="formation"]'],
    here: (app) => app.viewId === 'draft' || picking(),
    done: (app, c) => !!(app.save && app.save.current) || drafted(app, c),
  },
  {
    id: 'spin', view: 'draft', title: '스핀을 눌러요',
    text: '스핀을 누르면 연구실과 경기가 정해지고, 그 스쿼드의 카드 4장이 나와요. 스핀은 무료예요.',
    target: '#dr-spin',
    done: (app, c) => rolled(app) || filled(app) > 0 || drafted(app, c),
  },
  {
    id: 'pick', view: 'draft', title: '카드 한 장을 골라요',
    text: '카드를 누르면 가장 좋은 자리에 바로 들어가요. 카드 아래 숫자는 놓았을 때 바뀌는 평균과 케미예요.',
    target: '#dr-cards',
    done: (app, c) => filled(app) > 0 || drafted(app, c),
  },
  {
    id: 'fill', view: 'draft', title: '일곱 자리를 모두 채워요',
    text: '스핀하고 고르기를 되풀이해요. 같은 연구실 선수끼리 이어지면 케미가 올라가요. 마음에 드는 카드가 없으면 리롤을 한 번 무료로 쓸 수 있어요.',
    target: (app) => (rolled(app) ? '#dr-cards' : '#dr-spin'),
    count: (app, c) => (drafted(app, c) ? '7 / 7' : `${filled(app)} / 7`),
    done: (app, c) => drafted(app, c),
  },
  {
    id: 'result', view: 'draft', title: '팀이 완성됐어요',
    text: '평균 OVR과 케미에 따라 코인을 받았어요. 처음 뽑은 카드는 도감에 새로 들어가고 보너스 코인도 줘요.',
    target: ['.dr-ledger', '.dr-stats'],
    next: '다음', gone: (app) => !resultUp(app),
  },
  {
    id: 'penalty', view: 'draft', title: '보너스 페널티킥',
    text: '한 번 찰 수 있어요. 골이면 이번 드래프트 코인이 2배, 실패하면 절반이 돼요. 차지 않고 넘어가도 돼요.',
    target: '.dr-pkbox',
    next: '다음', gone: (app) => !resultUp(app),
  },
  {
    id: 'bestxi', view: 'draft', title: '베스트 XI',
    text: '지금까지 만든 팀 가운데 가장 강한 팀이 베스트 XI로 저장돼요. 베스트 XI는 경기장에 몇 번이든 나갈 수 있어요.',
    target: ['#dr-bx', '.dr-stats'],
    next: '다음', gone: (app) => !resultUp(app),
  },
  {
    id: 'tostadium', view: 'draft', goto: 'stadium', params: { tab: 'stadium' }, title: '경기장으로 가요',
    text: '이제 경기를 해 봐요. "이 팀으로 경기장 출전"을 눌러 경기장으로 가요.',
    target: '#dr-stadium',
    done: (app) => app.viewId === 'stadium',
  },
  {
    id: 'pickxi', view: 'stadium', params: { tab: 'stadium' }, title: '베스트 XI를 골라요',
    text: '출전할 팀 고르기에서 베스트 XI를 골라요. 방금 뽑은 팀은 한 번만 나갈 수 있고, 베스트 XI는 몇 번이든 나가지만 입장료와 보상이 절반이에요.',
    target: ['.st-team-pick', '.st-team'],
    done: () => !!q('.st-team.is-bx') || inMatch(),
  },
  {
    id: 'enter', view: 'stadium', params: { tab: 'stadium' }, title: '출전을 눌러요',
    text: '열려 있는 경기장의 출전 버튼을 눌러요. 확인 창에서 입장료와 보상을 보고 한 번 더 누르면 경기가 시작돼요.',
    target: ['dialog[open] .dlg-actions .btn-primary', '.st-go[data-act="play"]:not([disabled])', '#st-list'],
    done: () => inMatch(),
  },
  {
    id: 'watch', view: 'stadium', title: '경기를 지켜봐요',
    text: '경기의 주요 장면이 차례로 나와요. "결과 바로 보기"로 넘길 수도 있어요. 비기면 승부차기를 직접 차요.',
    target: ['#st-pk-box', '.st-match'],
    // over, or the player left the match (its result is booked either way)
    done: () => matchOver() || !inMatch(),
  },
  {
    id: 'end', view: 'stadium', title: '튜토리얼을 마쳤어요',
    text: '이기면 상금 코인과 트로피, 승리 팩을 받아요. 이제 카드를 모으고 강화해서 베스트 XI를 키워 보세요.',
    target: '#st-result',
    next: '마치기', gone: () => false, last: true,
  },
]);

const VIEW_NAME = { lobby: '로비', draft: '드래프트 화면', stadium: '경기장' };

let C = null; // the running coach: { app, at, base, root, ring, card, timer, sig, dlgN, popover, scrolled }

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
  root.innerHTML = `<div class="coach-ring" id="coach-ring" hidden aria-hidden="true"></div>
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
    const b = e.target && e.target.closest ? e.target.closest('[data-coach]') : null;
    if (!b || !C) return;
    const act = b.getAttribute('data-coach');
    try { C.app.sfx('click'); } catch (err) { /* no sound */ }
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
  keep();
}

// The first of the step's targets that is on the screen (it has a size, or - where sizes are not known - is there).
function targetOf(step, app) {
  let t = step.target;
  if (typeof t === 'function') { try { t = t(app); } catch (err) { t = null; } }
  const list = Array.isArray(t) ? t : (t ? [t] : []);
  for (const sel of list) {
    const el = q(sel);
    if (el) return el;
  }
  return null;
}

function place(el) {
  const ring = C.ring;
  const card = C.card;
  let r = null;
  try { r = el ? el.getBoundingClientRect() : null; } catch (err) { r = null; }
  const vw = window.innerWidth || 0;
  const vh = window.innerHeight || 0;
  if (!r || r.width < 2 || r.height < 2) {
    ring.hidden = true;
    card.classList.remove('is-top');
    return;
  }
  // a thing far off the screen is brought into view once per step
  if (!C.scrolled && (r.bottom < 0 || r.top > vh) && typeof el.scrollIntoView === 'function') {
    C.scrolled = true;
    try { el.scrollIntoView({ block: 'center', behavior: C.app.reducedMotion ? 'auto' : 'smooth' }); } catch (err) { /* ignore */ }
  }
  const pad = 6;
  const x = Math.max(4, r.left - pad);
  const y = Math.max(4, r.top - pad);
  const w = Math.min(vw - 4, r.right + pad) - x;
  const h = Math.min(vh - 4, r.bottom + pad) - y;
  if (w < 8 || h < 8) { ring.hidden = true; return; }
  ring.hidden = false;
  ring.style.left = `${Math.round(x)}px`;
  ring.style.top = `${Math.round(y)}px`;
  ring.style.width = `${Math.round(w)}px`;
  ring.style.height = `${Math.round(h)}px`;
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
    try { over = s.next ? (!s.last && typeof s.gone === 'function' && !!s.gone(app, C)) : !!s.done(app, C); } catch (err) { over = false; }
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
    set('#coach-t', lost ? `${VIEW_NAME[step.goto || step.view] || '그 화면'}에서 이어져요. 아래 버튼을 누르면 그곳으로 가요.` : step.text);
    const c = set('#coach-c', count);
    if (c) c.hidden = !count;
    const next = C.root.querySelector('#coach-next');
    const go = C.root.querySelector('#coach-go');
    if (next) { next.hidden = lost || !step.next; next.textContent = step.next || '다음'; }
    if (go) go.hidden = !lost;
    C.root.dataset.step = step.id;
    C.root.classList.toggle('is-lost', lost);
  }
  place(lost ? null : targetOf(step, app));
  // above a dialog that opened since: taken out of the top layer and put back on top
  if (C.popover) {
    try {
      const open = doc().querySelectorAll('dialog[open]').length;
      if (open !== C.dlgN) {
        C.dlgN = open;
        if (open) { C.root.hidePopover(); C.root.showPopover(); }
      }
    } catch (err) { /* stays where it is */ }
  }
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
    sig: '', dlgN: 0, scrolled: false, timer: 0,
  };
  keep();
  C.timer = setInterval(tick, COACH_TICK_MS);
  try { window.addEventListener('resize', tick); window.addEventListener('scroll', tick, true); } catch (err) { /* ignore */ }
  tick();
  return true;
}

/** Ends the coach. how: 'done' (the last step's 마치기) | 'quit' (끝내기) | 'silent'. */
export function stopCoach(how = 'quit') {
  if (!C) return;
  const app = C.app;
  clearInterval(C.timer);
  try { window.removeEventListener('resize', tick); window.removeEventListener('scroll', tick, true); } catch (err) { /* ignore */ }
  try { if (C.popover) C.root.hidePopover(); } catch (err) { /* ignore */ }
  try { C.root.remove(); } catch (err) { /* ignore */ }
  C = null;
  forget();
  if (how === 'silent') return;
  try {
    app.toast(how === 'done' ? '튜토리얼을 마쳤어요. 설정에서 언제든 다시 볼 수 있어요' : '튜토리얼을 끝냈어요. 설정에서 다시 시작할 수 있어요', { kind: how === 'done' ? 'good' : 'info', icon: 'info' });
  } catch (err) { /* no toast */ }
}

/** After a reload inside the tab: goes on where the coach stood. */
export function resumeCoach(app) {
  let kept = null;
  try { kept = JSON.parse(window.sessionStorage.getItem(KEY) || 'null'); } catch (err) { kept = null; }
  if (!kept || typeof kept.at !== 'string' || !COACH_STEPS.some((s) => s.id === kept.at)) return false;
  return startCoach(app, { at: kept.at, base: Number.isFinite(kept.base) ? kept.base : undefined });
}
