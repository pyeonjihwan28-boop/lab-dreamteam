// intro.js - 인트로: the opening a player sees the very first time the game opens (the user's "완전 처음 들어갈떄
// 인트로 재생 하게(인트로 초고퀄리티로 새로 만들어)", 2026-12-21).
//
// Five scenes drawn by the page itself (no video, no picture files): the floodlights come on over a pitch that
// draws its own lines, five real cards fan out, seven players take their places and the links between them
// light up, a shot goes into the net, and the title. About eleven seconds; 건너뛰기, Esc or a press on the last
// scene's 시작하기 ends it, a press anywhere else goes to the next scene. It plays once per browser
// (localStorage `lab-dreamteam:intro`) for a player who has not drafted yet, before the name request and the
// tutorial; 설정 > 인트로 보기 plays it again. With reduced motion only the title scene is shown, still.
// Styles: base.css (.intro, .in-*).
//
// 2026-12-26 (the owner: "그 인트로도 훨씬 업데이트"): the fourth scene is a goal of the game's own 3D match (view/reel.js, in the great stadium, with its close-up of the
// scorer), not a drawing; where that picture cannot be made the drawing stays. The lights come on over stands with camera flashes, the cards get a sweep of light and
// their 강화 stars, and the title names what the game has now: 드래프트 대회, 아레나, 연구실 대회, 온라인 대전.

import { buildDB, FORMATIONS, LAB, fits } from './data.js';
import { cardHTML } from './components.js';
import { buildScenes } from './highlight.js';
import { createReel } from './view/reel.js';

export const INTRO_KEY = 'lab-dreamteam:intro';
/** The scenes in order; ms = how long each stays (0 = until the player goes on). */
export const INTRO_SCENES = Object.freeze([
  Object.freeze({ id: 'lights', ms: 2400, cap: '불이 켜지고' }),
  Object.freeze({ id: 'cards', ms: 2800, cap: '연구실 최고의 선수를 뽑아' }),
  Object.freeze({ id: 'team', ms: 2800, cap: '나만의 드림팀을 완성하고' }),
  Object.freeze({ id: 'goal', ms: 2400, cap: '직접 뛰어 골을 넣어요' }),
  Object.freeze({ id: 'title', ms: 0, cap: '' }),
]);
/** The 3D goal: how long its scene may stay at most, and how long after the ball is in (the scorer's close-up) the title comes (ms). */
export const INTRO_FILM_MS = 26000, INTRO_FILM_AFTER_MS = 4100;
/** What the game has, on the title. */
export const INTRO_MODES = Object.freeze(['드래프트 대회', '아레나', '연구실 대회', '온라인 대전']);
/** The two teams of the 3D goal: the strongest squad and the strongest of another lab, seven each; null when the data has none. */
export function introTeams(db) {
  try {
    const sq = db.squads.slice().sort((a, b) => b.strength - a.strength || (a.id < b.id ? -1 : 1)), a = sq[0], b = sq.find((x) => x.lab !== a.lab);
    // seven of the squad in the places of a 3-2-1: each place its man, the rest where there is room
    const men = (x) => {
      const left = x.cardIds.map((id) => db.byId[id]).filter(Boolean), out = Array(7).fill(null);
      FORMATIONS['321'].slots.forEach((sl, i) => { const k = left.findIndex((c) => fits(c.pos, sl.pos)); if (k >= 0) out[i] = left.splice(k, 1)[0]; });
      for (let i = 0; i < 7; i++) if (!out[i]) out[i] = left.shift() || null;
      return out;
    };
    if (!a || !b) return null;
    const home = men(a), away = men(b), name = (LAB[b.lab] && LAB[b.lab].short) || '상대';
    if (home.some((c) => !c) || away.some((c) => !c)) return null;
    return { home: { name: '드림팀', short: '드림팀', players: home, formation: '321' }, away: { name, short: name, players: away, lab: b.lab, formation: '321' } };
  } catch { return null; }
}
/** The title scene closes by itself after this long (ms), so the intro never holds a player up. */
export const INTRO_TITLE_MS = 9000;

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Whether the intro should play by itself: a player who never drafted, in a browser that has not shown it. */
export function introDue(save, storage) {
  try {
    if (!save || (Number(save.stats && save.stats.drafts) || 0) > 0) return false;
    if (save.settings && save.settings.tutorial === true) return false;
    return !(storage && storage.getItem(INTRO_KEY) === '1');
  } catch { return false; }
}
function markSeen(storage) { try { if (storage) storage.setItem(INTRO_KEY, '1'); } catch { /* shown again next time */ } }

/** Five cards for the fan: the strongest card of each lab, then of other players, the best in the middle. */
export function introCards(db) {
  const out = [];
  const labs = new Set();
  const cards = (db && Array.isArray(db.cards) ? db.cards.slice() : []).sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1));
  const people = new Set();
  for (const c of cards) {
    if (labs.has(c.lab)) continue;
    labs.add(c.lab); people.add(c.person);
    out.push(c);
    if (out.length === 5) break;
  }
  // fewer than five labs: the next strongest cards of other players fill the fan
  for (const c of cards) {
    if (out.length >= 5) break;
    if (people.has(c.person)) continue;
    people.add(c.person);
    out.push(c);
  }
  out.sort((a, b) => b.ovr - a.ovr || (a.id < b.id ? -1 : 1));
  // best in the middle, then outwards
  const order = [3, 1, 0, 2, 4];
  return order.map((i) => out[i]).filter(Boolean);
}

// the seven places of a 3-2-1 on a pitch 100 wide and 64 high (own goal at the bottom), and the lines between them
const SPOTS = [[50, 57, 'GK'], [24, 43, 'DF'], [50, 45, 'DF'], [76, 43, 'DF'], [36, 28, 'MF'], [64, 28, 'MF'], [50, 12, 'FW']];
const LINKS = [[0, 1], [0, 2], [0, 3], [1, 4], [2, 4], [2, 5], [3, 5], [4, 5], [4, 6], [5, 6]];

function pitchLines() {
  // one path per line so that each draws itself (pathLength 1)
  const P = (d, i) => `<path class="in-draw" style="--i:${i}" pathLength="1" d="${d}"/>`;
  return [
    P('M4 4H116V66H4Z', 0), P('M60 4V66', 1), P('M60 26a9 9 0 1 0 .01 0', 2),
    P('M4 20H20V50H4', 3), P('M116 20H100V50H116', 3), P('M4 28H9V42H4', 4), P('M116 28H111V42H116', 4),
  ].join('');
}

function sceneHTML(s, db) {
  if (s.id === 'lights') {
    return `<div class="in-stands" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => `<i style="--x:${(i * 53 + 7) % 100}%;--y:${8 + ((i * 29) % 30)}%;--d:${((i * 7) % 20) / 10}s"></i>`).join('')}</div>
      <i class="in-beam is-l" aria-hidden="true"></i><i class="in-beam is-r" aria-hidden="true"></i>
      <svg class="in-pitch" viewBox="0 0 120 70" aria-hidden="true" focusable="false"><g fill="none" stroke="#1ed760" stroke-width=".7" stroke-linecap="round" stroke-linejoin="round">${pitchLines()}</g><circle class="in-spot" cx="60" cy="35" r="1.1" fill="#1ed760"/></svg>
      <p class="in-eyebrow"><span aria-hidden="true">/// </span>LAB FOOTBALL CUP</p>`;
  }
  if (s.id === 'cards') {
    const cards = introCards(db);
    return `<div class="in-fan" aria-hidden="true">${cards.map((c, i) => `<div class="in-card" style="--i:${i};--n:${cards.length}">${cardHTML(c, { size: 'md', enh: i === 2 ? { level: 5, ovr: c.ovr, base: c.ovr } : null })}<b class="in-sheen"></b></div>`).join('')}</div>
      <p class="in-chip" aria-hidden="true">강화 카드 ★★★★★</p>`;
  }
  if (s.id === 'team') {
    return `<svg class="in-team" viewBox="0 0 100 64" aria-hidden="true" focusable="false">
        <rect x="1" y="1" width="98" height="62" rx="3" fill="#17602c" stroke="#fff" stroke-opacity=".5" stroke-width=".5"/>
        <path d="M1 32H99M50 24a8 8 0 1 0 .01 0M30 63V52H70V63" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width=".5"/>
        <g fill="none" stroke="#1ed760" stroke-width=".9" stroke-linecap="round">${LINKS.map(([a, b], i) => `<path class="in-link" style="--i:${i}" pathLength="1" d="M${SPOTS[a][0]} ${SPOTS[a][1]}L${SPOTS[b][0]} ${SPOTS[b][1]}"/>`).join('')}</g>
        ${SPOTS.map(([x, y, p], i) => `<g class="in-tok" style="--i:${i}" transform="translate(${x} ${y})"><g class="in-tok-in"><circle r="4.6" fill="#121212" stroke="#1ed760" stroke-width=".9"/><text y="1.5" text-anchor="middle" font-size="3.4" font-weight="900" fill="#fff">${p}</text></g></g>`).join('')}
      </svg>
      <p class="in-rate" aria-hidden="true"><small>팀 평점</small><b class="num" id="in-rate-n">70</b></p>`;
  }
  if (s.id === 'goal') {
    return `<div class="in-film" id="in-film" aria-hidden="true" hidden></div><svg class="in-goal" viewBox="0 0 120 70" aria-hidden="true" focusable="false">
        <path d="M0 58H120" stroke="#fff" stroke-opacity=".35" stroke-width=".6"/>
        <g class="in-net" fill="none" stroke="#fff" stroke-width=".5" stroke-opacity=".8">
          <path d="M84 58V22H116V58" stroke-width="1.4" stroke-opacity="1"/>
          <path d="M88 22V58M92 22V58M96 22V58M100 22V58M104 22V58M108 22V58M112 22V58M84 28H116M84 34H116M84 40H116M84 46H116M84 52H116"/>
        </g>
        <path class="in-trail" pathLength="1" d="M10 54Q52 4 100 36" fill="none" stroke="#1ed760" stroke-width="1.2" stroke-linecap="round"/>
        <g class="in-ball"><circle r="3.2" fill="#fff" stroke="#121212" stroke-width=".5"/><path d="M0 -1.7L1.6 -.5L1 1.4H-1L-1.6 -.5Z" fill="#121212"/></g>
      </svg>
      <p class="in-shout" aria-hidden="true">GOAL!</p><i class="in-flash" aria-hidden="true"></i>`;
  }
  // title
  const name = ['연', '구', '실', ' ', '드', '림', '팀'];
  return `<i class="in-glow" aria-hidden="true"></i>
    <div class="in-sparks" aria-hidden="true">${Array.from({ length: 14 }, (_, i) => `<i style="--x:${(i * 37 + 11) % 100}%;--d:${(i % 7) * 0.35}s;--s:${6 + (i % 4) * 3}px"></i>`).join('')}</div>
    <p class="in-slash" aria-hidden="true"><i></i><i></i><i></i></p>
    <h1 class="in-title" id="in-title" aria-label="연구실 드림팀">${name.map((ch, i) => (ch === ' ' ? '<span class="in-sp"> </span>' : `<span style="--i:${i}" aria-hidden="true">${esc(ch)}</span>`)).join('')}</h1>
    <p class="in-sub">LAB DREAM TEAM</p>
    <p class="in-tag">드래프트로 팀을 만들고, 직접 뛰어 정상에 올라요</p>
    <ul class="in-modes" aria-label="게임 모드">${INTRO_MODES.map((m, i) => `<li style="--i:${i}">${esc(m)}</li>`).join('')}</ul>
    <button type="button" class="btn btn-primary in-start" id="in-start">시작하기</button>`;
}

let playing = null;

/**
 * Plays the intro over the page. app: { sfx, reducedMotion }. o.at: a scene id to begin at (tests). o.play: with the button
 * 바로 한 경기 on every scene (first.js; until the first match or a draft): then the title waits for a press, it does not go on by itself.
 * Resolves 'done' (시작하기 or the title's own end), 'skip' (건너뛰기, Esc) or 'play' (바로 한 경기); null when it is already up.
 */
export function playIntro(app, o = {}) {
  if (playing || typeof document === 'undefined') return Promise.resolve(null);
  const storage = (() => { try { return window.localStorage; } catch { return null; } })();
  const still = !!(app && app.reducedMotion);
  let db = null;
  try { db = (app && app.db) || buildDB(); } catch { db = { cards: [] }; }
  const d = document.createElement('dialog');
  const play = o.play === true;
  d.className = `intro${still ? ' is-still' : ''}${play ? ' has-play' : ''}`;
  d.id = 'intro';
  d.setAttribute('aria-labelledby', 'in-title');
  d.innerHTML = `<div class="in-stage" id="in-stage">
      ${INTRO_SCENES.map((s) => `<section class="in-sc in-sc-${s.id}" data-sc="${s.id}">${sceneHTML(s, db)}</section>`).join('')}
    </div>
    <p class="in-cap" id="in-cap" aria-live="polite"></p>
    <div class="in-dots" aria-hidden="true">${INTRO_SCENES.map((s) => `<i data-sc="${s.id}"></i>`).join('')}</div>
    <button type="button" class="btn btn-ghost btn-sm in-skip" id="in-skip">건너뛰기</button>${play ? '<button type="button" class="btn btn-primary in-play" id="in-play" autofocus><b>바로 한 경기</b><small>빌린 팀으로 직접 뛰기</small></button>' : ''}`;
  // two ways on: the loud one is the match, the title's own button says where the other one leads
  if (play) { const b = d.querySelector('#in-start'); b.textContent = '팀부터 뽑기'; b.classList.replace('btn-primary', 'btn-ghost'); }
  let at = -1;
  let timer = 0;
  let rate = 0;
  let done = false;
  let resolveFn = () => {};
  const p = new Promise((res) => { resolveFn = res; });
  const sfx = (n) => { try { if (app && typeof app.sfx === 'function') app.sfx(n); } catch { /* no sound */ } };
  // the 3D goal of the fourth scene (null where it cannot be drawn: then the drawing shows the goal)
  let reel = null;
  const endFilm = () => {
    if (reel) { try { reel.destroy(); } catch { /* ignore */ } }
    reel = null;
    const box = d.querySelector('#in-film');
    if (box) { box.hidden = true; box.innerHTML = ''; }
    d.classList.remove('has-film', 'is-scored');
  };
  const startFilm = () => {
    const box = d.querySelector('#in-film'), teams = introTeams(db);
    if (still || !box || !teams) return false;
    try {
      const fw = teams.home.players.find((c) => c.pos === 'FW') || teams.home.players[6], scorers = [{ team: 'DT', id: fw.id, name: fw.name, minute: 90 }];
      const scenes = buildScenes({ scorers, home: teams.home, away: teams.away, seed: 20261226, extras: 0 });
      if (!scenes.length) return false;
      box.hidden = false;
      reel = createReel({ box, home: teams.home, away: teams.away, venue: 'final', cup: true, sfx, reduced: () => false });
      if (!reel) { box.hidden = true; return false; }
      d.classList.add('has-film');
      const mine = reel;
      mine.play(scenes, { seed: 20261226, way: false, goal: () => {
        if (done || reel !== mine) return;
        d.classList.add('is-scored');
        clearTimeout(timer);
        timer = setTimeout(() => { if (reel === mine) show(at + 1); }, INTRO_FILM_AFTER_MS);
      } }).then(() => { if (!done && reel === mine && INTRO_SCENES[at] && INTRO_SCENES[at].id === 'goal') { clearTimeout(timer); timer = setTimeout(() => show(at + 1), 600); } }).catch(() => {});
      return true;
    } catch (err) { console.error('[intro] film', err); endFilm(); return false; }
  };
  const finish = (how) => {
    if (done) return;
    done = true;
    endFilm();
    clearTimeout(timer);
    clearInterval(rate);
    markSeen(storage);
    playing = null;
    try { if (d.open && typeof d.close === 'function') d.close(); } catch { /* ignore */ }
    try { d.remove(); } catch { /* ignore */ }
    resolveFn(how);
  };
  const show = (i) => {
    if (done) return;
    at = Math.max(0, Math.min(INTRO_SCENES.length - 1, i));
    const s = INTRO_SCENES[at];
    endFilm();
    clearTimeout(timer);
    clearInterval(rate);
    for (const el of d.querySelectorAll('.in-sc')) {
      const on = el.dataset.sc === s.id;
      el.classList.toggle('is-out', !on && el.classList.contains('is-on'));
      el.classList.toggle('is-on', on);
    }
    for (const el of d.querySelectorAll('.in-dots i')) el.classList.toggle('is-on', INTRO_SCENES.findIndex((x) => x.id === el.dataset.sc) <= at);
    d.dataset.scene = s.id;
    const cap = d.querySelector('#in-cap');
    if (cap) cap.textContent = s.cap;
    const skip = d.querySelector('#in-skip');
    if (skip) skip.hidden = s.id === 'title';
    if (s.id === 'team') {
      // the rating counts up as the players take their places
      const el = d.querySelector('#in-rate-n');
      let n = 70;
      if (el) { el.textContent = '70'; rate = setInterval(() => { n = Math.min(96, n + 1); el.textContent = String(n); if (n >= 96) clearInterval(rate); }, 70); }
    }
    if (s.id === 'cards') sfx('reveal');
    // the goal: the game's own match where it can be drawn (it goes on when the ball is in), else the drawing
    if (s.id === 'goal') { if (startFilm()) { timer = setTimeout(() => show(at + 1), INTRO_FILM_MS); return; } sfx('stop'); }
    if (s.id === 'title') {
      sfx('fanfare');
      const b = d.querySelector(play ? '#in-play' : '#in-start');
      try { if (b) b.focus({ preventScroll: true }); } catch { /* ignore */ }
      if (!play) timer = setTimeout(() => finish('done'), INTRO_TITLE_MS);
      return;
    }
    timer = setTimeout(() => show(at + 1), s.ms);
  };
  d.addEventListener('cancel', (e) => { e.preventDefault(); finish('skip'); });
  d.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); finish('skip'); return; }
    if ((e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') && !(e.target instanceof Element && e.target.closest('button'))) { e.preventDefault(); if (at < INTRO_SCENES.length - 1) show(at + 1); else if (!play) finish('done'); else if (e.key !== 'ArrowRight') finish('play'); }
    e.stopPropagation();
  });
  d.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (b && b.id === 'in-skip') { finish('skip'); return; }
    if (b && b.id === 'in-play') { sfx('click'); finish('play'); return; }
    if (b && b.id === 'in-start') { sfx('click'); finish('done'); return; }
    if (at < INTRO_SCENES.length - 1) show(at + 1);
  });
  document.body.appendChild(d);
  playing = d;
  try { d.showModal(); } catch { d.setAttribute('open', ''); }
  const first = still ? INTRO_SCENES.length - 1 : Math.max(0, INTRO_SCENES.findIndex((s) => s.id === o.at));
  show(first);
  p.next = () => { if (at >= INTRO_SCENES.length - 1) finish('done'); else show(at + 1); };
  return p;
}
export function introUp() { return !!playing; }
