// walkout.js - the long reveal of a 스타 or 레전드 card that comes out of a pack.
// The user's ask (2026-12-21): "팩 깔때 희귀한 카드면 … 우리는 학년, 포지션, 팀 순으로 보여주게 초 고퀄리티로",
// "스타하고 레전드만". One clue at a time under moving lights - 학년 (where the player's year is known),
// 포지션, 팀 (the 연구실) - and then the card itself. Drawn by the page: no pictures, no outside files.
// A press moves on (clues -> card -> close). Nothing plays with reduced motion or 빠른 공개.
import { LABS, POS_NAME } from './data.js';
import { esc, cardHTML } from './components.js';

/** Grades that get the long reveal. */
export const WALKOUT_TIERS = ['star', 'leg'];
export const WALKOUT_NAME = { star: '스타', leg: '레전드' };
/** How long each part stays (ms): the lights, each clue, and the card before it closes by itself. */
export const WALKOUT_MS = { lights: 1100, clue: 1250, card: 3200 };

/**
 * 학년 of each player, by name: { '이름': 2 }. Empty until the game's owner gives the list - a player
 * who is not in it simply has no 학년 clue (the reveal then goes 포지션, 팀).
 */
export const PLAYER_YEARS = {};

/** The one card of a pack that gets the long reveal: its highest 스타 / 레전드 (the 레전드 first), or null. */
export function walkoutPick(cards) {
  let best = null;
  for (const c of Array.isArray(cards) ? cards : []) {
    if (!c || !WALKOUT_TIERS.includes(c.tier)) continue;
    if (!best || (c.tier === 'leg' && best.tier !== 'leg') || (c.tier === best.tier && Number(c.ovr) > Number(best.ovr))) best = c;
  }
  return best;
}

/** The clues of a card, in the order they show: [{ k: 'year' | 'pos' | 'lab', label, big, sub, color }]. */
export function walkoutClues(card, years = PLAYER_YEARS) {
  if (!card) return [];
  const out = [];
  const y = Number(years && years[card.name]);
  if (Number.isInteger(y) && y >= 1 && y <= 6) out.push({ k: 'year', label: '학년', big: `${y}학년`, sub: '', color: '' });
  if (POS_NAME[card.pos]) out.push({ k: 'pos', label: '포지션', big: card.pos, sub: POS_NAME[card.pos], color: '' });
  const lab = LABS.find((l) => l.code === card.lab);
  if (lab) out.push({ k: 'lab', label: '팀', big: lab.mark, sub: lab.name, color: lab.color });
  return out;
}

let playing = false;
/** Whether a reveal is on the screen. */
export function walkoutUp() { return playing; }

/**
 * Plays the reveal of one card and resolves when it is over: 'done' | 'skip' | null (nothing to play: not a 스타 /
 * 레전드, reduced motion, 빠른 공개, no document, or one is already playing).
 */
export function playWalkout(app, card, o = {}) {
  if (playing || typeof document === 'undefined' || !card || !WALKOUT_TIERS.includes(card.tier)) return Promise.resolve(null);
  if (app && (app.reducedMotion || app.fast === true)) return Promise.resolve(null);
  const ms = { ...WALKOUT_MS, ...(o.ms || {}) };
  const clues = walkoutClues(card, o.years || PLAYER_YEARS);
  const tierName = WALKOUT_NAME[card.tier];
  const d = document.createElement('dialog');
  d.className = `wo is-${card.tier}`;
  d.id = 'walkout';
  d.setAttribute('aria-label', `${tierName} 카드 공개`);
  d.innerHTML = `<div class="wo-stage" id="wo-stage">
      <div class="wo-beams" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
      <div class="wo-floor" aria-hidden="true"></div>
      <div class="wo-sparks" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>
      <p class="wo-tier" id="wo-tier"><span>${esc(tierName)}</span><b>${card.tier === 'leg' ? 'LEGEND' : 'STAR'}</b></p>
      <ul class="wo-past" id="wo-past" aria-hidden="true"></ul>
      <div class="wo-now" id="wo-now" role="status" aria-live="polite"></div>
      <div class="wo-card" id="wo-card" hidden>
        <span class="wo-flash" aria-hidden="true"></span>
        <span class="wo-ring" aria-hidden="true"></span><span class="wo-ring is-2" aria-hidden="true"></span>
        <div class="wo-card-in">${cardHTML(card, { size: 'lg' })}<span class="wo-shine" aria-hidden="true"></span></div>
        <p class="wo-name"><b>${esc(card.name)}</b><span>${esc(tierName)} · OVR ${esc(card.ovr)}</span></p>
      </div>
      <p class="wo-hint" id="wo-hint">눌러서 넘기기</p>
    </div>`;
  let at = -1;           // -1 lights, 0..n-1 clues, n the card
  let timer = 0;
  let done = false;
  let resolveFn = () => {};
  const p = new Promise((res) => { resolveFn = res; });
  const sfx = (n) => { try { if (app && typeof app.sfx === 'function') app.sfx(n); } catch { /* no sound */ } };
  const finish = (how) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    playing = false;
    try { if (d.open && typeof d.close === 'function') d.close(); } catch { /* ignore */ }
    try { d.remove(); } catch { /* ignore */ }
    resolveFn(how);
  };
  const showCard = () => {
    at = clues.length;
    clearTimeout(timer);
    d.dataset.step = 'card';
    const now = d.querySelector('#wo-now');
    if (now) now.textContent = '';
    const c = d.querySelector('#wo-card');
    if (c) c.hidden = false;
    const hint = d.querySelector('#wo-hint');
    if (hint) hint.textContent = '눌러서 계속';
    sfx(card.tier === 'leg' ? 'fanfare' : 'reveal');
    timer = setTimeout(() => finish('done'), ms.card);
  };
  const showClue = (i) => {
    if (done) return;
    if (i >= clues.length) { showCard(); return; }
    // the clue that was in the middle moves up into the row of small ones
    const past = d.querySelector('#wo-past');
    if (past && at >= 0 && clues[at]) {
      const q = clues[at];
      const li = document.createElement('li');
      li.className = `wo-chip is-${q.k}`;
      if (q.color) li.style.setProperty('--wo-lab', q.color);
      li.innerHTML = `<small>${esc(q.label)}</small><b>${esc(q.big)}</b>`;
      past.appendChild(li);
    }
    at = i;
    const q = clues[i];
    d.dataset.step = q.k;
    const now = d.querySelector('#wo-now');
    if (now) {
      const el = document.createElement('div');
      el.className = `wo-clue is-${q.k}`;
      if (q.color) el.style.setProperty('--wo-lab', q.color);
      el.innerHTML = `<small>${esc(q.label)}</small><b>${esc(q.big)}</b>${q.sub ? `<span>${esc(q.sub)}</span>` : ''}`;
      now.textContent = '';
      now.appendChild(el);
    }
    sfx('tick');
    clearTimeout(timer);
    timer = setTimeout(() => showClue(i + 1), ms.clue);
  };
  const press = (e) => {
    if (e) { try { e.preventDefault(); } catch { /* ignore */ } }
    if (done) return;
    if (at >= clues.length) finish('skip'); else showCard();
  };
  d.addEventListener('click', press);
  d.addEventListener('cancel', (e) => { e.preventDefault(); finish('skip'); });
  d.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') press(e);
  });
  playing = true;
  document.body.appendChild(d);
  try { d.showModal(); } catch { d.setAttribute('open', ''); }
  d.dataset.step = 'lights';
  sfx('spin');
  timer = setTimeout(() => showClue(0), ms.lights);
  return p;
}
