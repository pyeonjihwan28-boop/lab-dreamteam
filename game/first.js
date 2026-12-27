// first.js - 첫 경기: the short match a newcomer may play before the first draft (the owner's "플러스로 작업하나해봐", 2026-12-26: from the
// link to the first ball it took two minutes, because every match needs a drafted team).
//
// The intro of a very first visit offers "바로 한 경기" (intro.js, playIntro play: true); live.js plays it as go('live', { first: true }):
// the ordinary hand-played match with the ordinary way in, a borrowed team of the game's own lab squads against another lab, the
// computer on 쉬움 (the title says so). It ends with my first goal and its story - when that came very early, a little later (firstDone) -, or when
// FIRST_S are over, and leads to the draft. A goal against is told short: its joy, no replay (AGAINST_S).
// Whoever leaves it before its end finds the title with the same two ways again (offerDue), until the end was reached once or a draft has begun.
// Nothing of it is kept: no reward, no record, no word in the save. Whoever has drafted once never gets here.
// What is here: the two teams (firstMatch), the few words on the pitch while they are needed (Guide), the card at the end.

import { introTeams } from './intro.js';
import { esc } from './components.js';
import { FIELD } from './live-sim.js';
import { namesOf } from './live-input.js';

/** So long the first match lasts at most, on its clock (s). */
export const FIRST_S = 75;
export const FIRST_LEVEL = 'easy';
/** The card at the end comes in the cut after the story of his goal, and so many steps later the match behind it stops (60 a second): the blade has left by then. */
export const FIRST_REST = 36;
/** A first goal before `least` (s of the clock) ends nothing yet: it goes on until his next one, or while he leads until `more` and the ball is far from both goals. */
export const FIRST_LEAST = 25, FIRST_MORE = 40;
/** So long (s) a goal against is told: from then on 건너뛰기 is pressed for him (it counts from HEARD_S = 3.4 on, live-sim.js). */
export const AGAINST_S = 3.45;

/** May this save play it? Only before the first draft. */
export const firstOpen = (save) => !!save && !((Number(save.stats && save.stats.drafts) || 0) > 0) && !save.current;

/** Where the offer stands in this browser: 'open' = made, 'done' = the end of the match was reached. */
export const OFFER_KEY = 'lab-dreamteam:first';
export function noteOffer(win, how) { try { const s = win.localStorage; if (s.getItem(OFFER_KEY) !== 'done') s.setItem(OFFER_KEY, how); } catch { /* storage is shut: the intro is due again by itself */ } }
/** Is 바로 한 경기 still to be offered to somebody who has seen the intro? Never to a save from before the offer: it has no mark. */
export function offerDue(save, storage) { try { return firstOpen(save) && !!storage && storage.getItem(OFFER_KEY) === 'open'; } catch { return false; } }

/** Has this browser seen the end of it? Then the ball has been under his own fingers. */
export function handDone(storage) { try { return !!storage && storage.getItem(OFFER_KEY) === 'done'; } catch { return false; } }

/** The match has run its course at the frame f: his goal has been told to its end, or it came early and enough has been played since. */
export function firstDone(f) {
  const mine = f.goals.filter((g) => g.side === 0).length, last = f.goals[f.goals.length - 1];
  if (!mine || (f.phase !== 'ready' && f.phase !== 'play')) return false;
  if (f.phase === 'ready' && last.side === 0) return mine > 1 || f.clock >= FIRST_LEAST;
  return f.clock >= FIRST_MORE && f.score[0] > f.score[1] && Math.abs(f.ball.x / FIELD.w - 0.5) < 0.2;
}

/** The first match in the shape live.js takes a match by hand in (league.js handFriendly), or null where the data has no two teams. */
export function firstMatch(db, seed = Math.floor(Math.random() * 2 ** 31)) {
  const t = introTeams(db);
  if (!t) return null;
  const { home, away } = t;
  return {
    ok: true, hand: true, friendly: true, first: true, kind: 'f', def: { name: '첫 경기 · 쉬움', art: 'night' }, twist: '', ko: false, half: false, round: 0, roundName: '', left: 0, broken: false, last: false,
    place: { clock: 0, et: false, goals: [] }, seed, edge: null, seconds: FIRST_S, level: FIRST_LEVEL,
    team: { name: '빌린 팀', formation: home.formation, players: home.players }, opp: { short: away.short, lab: away.lab, formation: away.formation, players: away.players },
  };
}

/* ------------------------------------------------------------------ the words on the pitch */

/** From this share of the pitch on a shot is worth it, an opponent this near (m) makes a pass worth it, and a word stands at least so long (ms). */
export const NEAR_GOAL = 0.7, PRESSED = 5.5, WORD_MS = 900;
/** What has been learnt is not said again: so long run (s), so many shots, passes, balls won. */
export const LEARNT = Object.freeze({ run: 1.2, shot: 2, pass: 1, win: 1 });

/** The one word for this moment, or '': k = { run (s), shot, pass, win, far } done so far, at = { mine, x (0 .. 1 of the pitch), near (m), theirs }. */
export function wordFor(k, at) {
  if (at.mine && at.x >= NEAR_GOAL && k.shot < LEARNT.shot) return 'shot';
  if (k.run < LEARNT.run) return 'run';
  if (at.mine && at.near < PRESSED && k.pass < LEARNT.pass) return 'pass';
  if (at.mine && !k.far) return 'goal';
  if (at.theirs && k.win < LEARNT.win) return 'win';
  return '';
}

/** The words for the device in use (names = live-input.js namesOf), and the control they speak of. */
export function sayOf(word, device, names) {
  const kick = device === 'keys' ? { pass: '스페이스 짧게', shot: '스페이스 길게', win: '스페이스' } : { pass: names.pass, shot: device === 'touch' ? '슛 버튼 꾹' : `${names.shot} 길게`, win: names.pass };
  if (word === 'run') return { text: `고리가 있는 선수가 나 · <b>${esc(names.way)}</b>${device === 'keys' ? '로' : '으로'} 달리기`, on: '#lv-stick' };
  if (word === 'goal') return { text: '오른쪽 골대로 <b>→</b>', on: '' };
  if (word === 'shot') return { text: `지금 <b>${esc(kick.shot)}</b>${device === 'touch' ? '' : ' = 슛'}`, on: '#lv-b' };
  if (word === 'pass') return { text: `상대가 붙으면 <b>${esc(kick.pass)}</b> = 패스`, on: '#lv-a' };
  if (word === 'win') return { text: `상대에게 붙어서 <b>${device === 'touch' ? '태클' : `${esc(kick.win)}</b> = <b>태클`}</b>`, on: '#lv-a' };
  return { text: '', on: '' };
}

/** Says the one thing to do now over the pitch and lights its control, until it has been done. */
export class Guide {
  constructor(root) {
    this.root = root;
    this.k = { run: 0, shot: 0, pass: 0, win: 0, far: false };
    this.word = ''; this.key = ''; this.at = -1e9; this.tick = NaN; this.lit = null;
    const el = this.el = root.ownerDocument.createElement('p');
    el.className = 'lv-word'; el.id = 'lv-word'; el.setAttribute('role', 'status'); el.hidden = true;
    root.querySelector('#lv-stage').append(el);
  }
  /** What he plays with, for the words: before the first press of all the stick on the screen counts as a finger ({ device, names }). */
  device(input) {
    if (input.device !== 'keys' || input.moving) this.sure = true;
    if (!this.sure && this.pad === undefined) { const p = this.root.querySelector('#lv-pad'), w = this.root.ownerDocument.defaultView; this.pad = !!p && !!w && w.getComputedStyle(p).display === 'grid'; }
    return !this.sure && this.pad ? { device: 'touch', names: namesOf('touch') } : { device: input.device, names: input.names };
  }
  /** Something happened (live-sim.js events): what I did myself counts as learnt. */
  event(ev) {
    if (!(ev.actor >= 0 && ev.actor < 7)) return;
    if (['shot', 'finesse', 'power', 'chip', 'volley', 'header'].includes(ev.name)) this.k.shot += 1;
    else if (['pass', 'through', 'lob', 'long'].includes(ev.name)) this.k.pass += 1;
    else if (ev.name === 'steal' || ev.name === 'slide') this.k.win += 1;
  }
  /** The match stands at the frame f; o = { device, names, moving (the way is held), told (a story has the picture) }. */
  frame(f, now, o) {
    const dt = Number.isFinite(this.tick) ? Math.max(0, Math.min(0.2, (f.tick - this.tick) / 60)) : 0, b = f.ball, me = f.players[f.ctl[0]];
    this.tick = f.tick;
    if (f.phase !== 'play' || o.told || !me) { this.say('', now, o, true); return; }
    if (o.moving) this.k.run += dt;
    const mine = b.owner === f.ctl[0];
    if (mine && me.x / FIELD.w >= NEAR_GOAL - 0.08) this.k.far = true;
    const near = Math.min(...f.players.slice(7).map((p) => Math.hypot(p.x - me.x, p.y - me.y)));
    this.say(wordFor(this.k, { mine, x: me.x / FIELD.w, near, theirs: b.owner >= 7 }), now, o);
  }
  say(word, now, o, soon = false) {
    const key = word && `${word} ${o.device}`;
    if (key === this.key || (!soon && this.word && word !== this.word && word !== 'shot' && now - this.at < WORD_MS)) return;
    this.word = word; this.key = key; this.at = now;
    const { text, on } = sayOf(word, o.device, o.names);
    this.el.hidden = !text;
    if (text) this.el.innerHTML = text;
    if (this.lit) this.lit.classList.remove('is-lit');
    this.lit = on ? this.root.querySelector(on) : null;
    if (this.lit) this.lit.classList.add('is-lit');
  }
}

/* ------------------------------------------------------------------ the end */

/**
 * What the card at the end says: goals = the match's ([{ side, slot }]), score = [mine, theirs], men = the names of the borrowed seven in their places,
 * best = the place of the one who played best (or -1). The man it names is a card of the game like any other: a spin of the draft may bring him.
 */
export function endWords(score, goals = [], men = [], best = -1) {
  const [a, b] = score, shot = goals.filter((g) => g.side === 0 && g.slot >= 0).pop(), lost = a < b, who = men[shot ? shot.slot : best];
  return {
    big: shot ? `${a > 1 ? '' : '첫 골! '}${a} : ${b}` : `${a} : ${b}`,
    next: lost ? '아쉬워요. 이제 내 팀을 뽑아요' : '이제 내 팀을 뽑아요',
    why: !who ? '' : shot ? `골을 넣은 ${who} 선수` : `빌린 팀에서 가장 잘 뛴 ${who} 선수`,
    can: who ? '드래프트에서 뽑을 수 있는 선수예요' : '내 팀으로 리그와 온라인 대전에 나가요',
  };
}
export function endHTML(score, goals, men, best) {
  const w = endWords(score, goals, men, best);
  return `<div class="lv-end-text" id="lv-end-text" role="status" tabindex="-1"><b class="lv-first-n num">${esc(w.big)}</b><b class="lv-first-h">${esc(w.next)}</b><span class="lv-first-w">${w.why ? `<b>${esc(w.why)}</b>` : ''}${esc(w.can)}</span></div>
    <div class="lv-end-btns"><button type="button" class="btn btn-primary" data-act="first-draft" id="lv-first-go">내 팀 뽑기</button><button type="button" class="btn btn-ghost" data-act="first-again">한 번 더 뛰기</button></div>`;
}
