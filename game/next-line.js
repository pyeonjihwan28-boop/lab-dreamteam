// next-line.js - the lobby's "다음" line for somebody new (the owner: "전체적으로 부족한 느낌이야 뭔가 초심자에겐", "처음오는 사람들이 게임 기능을 효율적으로
// 이해하면", 2026-12-27): one thing of the game he has not done yet, with its reason, in the place of the five leagues above 플레이; a press goes there.
// No DOM here. A line is gone for good once the thing is done or was opened, or when he has walked past it twice; there is never more than one, it closes by
// itself and it says nothing of what waits or is lost. When nothing else is left, the 평점 he works for (90) stands there until it is reached: the line is never used up
// before that (on the third day it said nothing, one point short of the goal). After FEW_DRAFTS teams, or once that is reached, the lobby is as it always was.
// What was opened or passed stands in save.tips { at, n, seen }; a save that never had a line has no such field. A new thing of the game = one more row in STEPS.

import * as L from './logic.js';
import * as G from './league.js';
import * as TK from './tickets.js';
import { stepOf } from './advice.js';
import { dayStatus } from './day-rules.js';
import { placeOf } from './goal-rules.js';

/** Somebody with more teams or matches than this knows his way. */
export const FEW_DRAFTS = 8, FEW_MATCHES = 30;
/** So many times the lobby comes up with a line; then the next one has its turn. */
export const LOOKS = 2;

const stat = (save, k) => Number(save.league && save.league.stat && save.league.stat[k]) || 0;
const count = (o, k) => Number(o && o[k]) || 0;
/** Not on his very first day: what he meets then is enough. */
const laterDay = (s, now) => count(s.metrics, 'activeDays') > 1 || (!!(s.metrics && s.metrics.lastDay) && s.metrics.lastDay !== L.todayKey(now));
const fmt = (n) => Number(n).toLocaleString('ko-KR');

/**
 * In this order. known(save): he has done it. make(save, now, x): { title, why, action } while it can be done, else null: never a match without its 티켓, never a place that is shut.
 * x (app.js lobbyCtx): buy() = trade.js bestBuy, away() = somebody is there for a 한 판, news() = the 오늘의 드래프트 button has news of its own (then nothing here leads there too).
 */
export const STEPS = Object.freeze([
  { id: 'first', known: (s) => count(s.stats, 'drafts') > 0 || !!s.bestXI,
    make: (s) => ({ title: '첫 드림팀', why: s.current ? `${7 - s.current.slots.filter(Boolean).length}명 남음` : '선수 7명 뽑기', action: placeOf(s, 'draft') }) },
  { id: 'match', known: (s) => stat(s, 'p') > 0, make: (s, now) => stepOf(s, now, 'match') },
  { id: 'pack', known: (s) => count(s.stats, 'packs') > 0, make: (s, now) => stepOf(s, now, 'pack') },
  // (평점 85 comes with a good first team; 90 is the first one to work for)
  { id: 'goal', known: (s) => L.bestXIGoals(s).goals.some((g) => g.done && g.target >= 90), make: (s) => {
    const { rating, next } = L.bestXIGoals(s);
    return next && rating && next.target > rating ? { title: `베스트 VII 평점 ${next.target}`, why: `${next.target - rating}점 남음 · ${fmt(next.reward)}코인`, action: placeOf(s, 'bestxi') } : null;
  } },
  { id: 'buy', known: (s) => s.trade.entries.some((e) => e.role === 'buy'), make: (s, now, x) => { const b = x && x.buy ? x.buy() : null; return b ? { title: `거래소의 ${b.name} ${b.ovr}`, why: `${b.out} 대신`, action: { label: '거래소', view: 'trade', params: { first: b.id } } } : null; } },
  { id: 'cup', known: (s) => stat(s, 'cp') > 0, make: (s, now) => stepOf(s, now, 'cup') },
  // (whoever has played 바로 한 경기 to its end has had the ball under his own fingers: x.hand)
  { id: 'practice', known: (s, x) => !!(x && x.hand && x.hand()), make: (s, now) => { const p = stat(s, 'p') ? stepOf(s, now, 'practice') : null; return p && { ...p, why: '선수를 내 손으로' }; } },
  // (난이도 and its 티켓 stand on every ground's card: told once, when a win on 보통 is within reach)
  { id: 'level', known: (s) => Object.keys((s.settings && s.settings.lv) || {}).length > 0, make: (s, now) => stepOf(s, now, 'level') },
  { id: 'day', known: (s) => !!(s.day && s.day.met), make: (s, now, x) => (laterDay(s, now) && !s.current && !(x.news && x.news()) && dayStatus(s, new Date(now).getTime()).state === 'new' ? { title: '오늘의 드래프트', why: '모두 같은 카드로', action: { label: '오늘의 드래프트', view: 'day', params: {} } } : null) },
  { id: 'away', known: (s) => !!(s.away && s.away.out && s.away.out.length), make: (s, now, x) => (laterDay(s, now) && !(x.news && x.news()) && x.away && x.away() ? { title: '한 판', why: '다른 사람의 팀과 직접', action: { label: '한 판', view: 'day', params: { mode: 'away', down: true } } } : null) },
  { id: 'card', known: (s) => count(s.metrics, 'enhTries') > 0, make: (s, now) => stepOf(s, now, 'card') },
  // (the last word waits for the ones before it that need a second match or a second day)
  { id: 'lab', known: () => false, make: (s) => (stat(s, 'p') > 1 && did(s, 'day') ? { title: '더 궁금하면 랩', why: '무엇이든 물어보세요', action: { label: '랩', lab: true } } : null) },
]);
const IDS = STEPS.map((x) => x.id);

export const isNew = (save) => count(save && save.stats, 'drafts') <= FEW_DRAFTS && stat(save || {}, 'p') <= FEW_MATCHES;
const tipsOf = (save) => L.cleanTips(save.tips) || { at: '', n: 0, seen: [] };
const did = (s, id) => tipsOf(s).seen.includes(id) || STEPS.find((r) => r.id === id).known(s);
/** May the 거래소's line come up soon? Then its listings are looked at once (app.js; trade.js bestBuy), so that it stands there without his having been in the 거래소. */
export const buyDue = (save) => !!save && isNew(save) && !!save.bestXI && stat(save, 'p') > 0 && !did(save, 'buy');

/** The line for now: { id, title, why, action } or null (then the lobby is as it always was). What stands there stays until it is done, opened or passed; back: the goal, once more. */
export function nextLine(save, now, x = {}) {
  if (!save || !isNew(save)) return null;
  // (no 드래프트 티켓: the words under 플레이 say where the next one comes from, and that is the one thing to do)
  if (!save.current && !save.lastResult && !TK.canDraft(save)) return null;
  const { at, seen } = tipsOf(save);
  const of = (id) => {
    const s = STEPS.find((r) => r.id === id);
    try { const m = s && !s.known(save, x) ? s.make(save, now, x) : null; return m && { ...m, id }; } catch (err) { return null; /* not this one */ }
  };
  for (const id of [at, ...IDS]) { const m = seen.includes(id) ? null : of(id); if (m) return m; }
  const goal = of('goal');
  return goal && { ...goal, back: true };
}

/** The lobby has come up. True when the save changed (to be written). The first line of all waits as long as it takes and is not counted. */
export function look(save, now, x = {}) {
  const line = nextLine(save, now, x);
  if (!line || line.id === 'first' || line.back) return false;
  const t = tipsOf(save);
  if (line.id !== t.at) { save.tips = { ...t, at: line.id, n: 1 }; return true; }
  if (t.n < LOOKS) { save.tips = { ...t, n: t.n + 1 }; return true; }
  pass(save, line.id);
  look(save, now, x);
  return true;
}

/** It was pressed: true when that is all there is to it and it does not come again. The first ones are known only by doing them. */
export const opened = (save, id) => !['first', 'match', 'pack'].includes(id) && pass(save, id);
function pass(save, id) {
  if (!IDS.includes(id)) return false;
  const t = tipsOf(save);
  if (t.seen.includes(id)) return false;
  save.tips = { at: '', n: 0, seen: [...t.seen, id] };
  return true;
}
