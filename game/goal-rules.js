// goal-rules.js - what the screens read about the goals: 이번 주 도전, the 감독 수첩 (the goals of months) with its stamps and
// the badge others see, and the matches by hand (results, the fitting level, the next 연습 과제). No DOM, never throws on a damaged save.
// Only noteHand counts something; everything else reads (weekStatus also makes the set of a new week, as missionsToday does).
// The words are for the player: short, ready to show as they are.

import * as L from './logic.js';
import * as G from './league.js';
import { TIERS, FORMATIONS, LAB } from './data.js';
import { SEASON, trophyText } from './league-data.js';
import { LEVELS } from './live-tactics.js';
import { COUNT_ROWS, GOAL_CUPS, HAND_TASKS, WEEK_DEFS, WEEK_KINDS, goalValue, lastByHand, stampsOf, stepOf, weekCount } from './goal-data.js';

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const fmt = (n) => Math.trunc(Number(n) || 0).toLocaleString('ko-KR');
const whole = (n) => Math.max(0, Math.trunc(Number(n)) || 0);
const pctOf = (n, of) => (of > 0 ? Math.max(0, Math.min(100, Math.floor((100 * n) / of))) : 100);

// ---------------------------------------------------------------------------
// Where a goal is worked at
// ---------------------------------------------------------------------------

/**
 * The way to a place of the game: { label (the button's words), view, params } or { label, modal, args }; follow(app, action) goes there.
 * `more` = { formation (draft: the one to mark in the picker), at (the team to choose; finishedTeams' `at`), id (the ground, the cup), card }.
 * A place that is not open to this save leads to the draft instead (practice without a team).
 */
export function placeOf(save, place, more = {}) {
  const at = Number.isFinite(more.at) ? { at: more.at } : {};
  if (place === 'draft') {
    if (save && (save.current || save.lastResult)) return { label: save.current ? '드래프트 이어서' : '드래프트 결과', view: 'draft', params: {} };
    return { label: '드래프트', modal: 'formation', args: more.formation ? [{ formation: more.formation }] : [] };
  }
  if (place === 'stadium') return { label: '경기장', view: 'stadium', params: { tab: 'stadium', ...at, ...(more.id ? { id: more.id } : {}) } };
  if (place === 'special') return { label: '스페셜 경기장', view: 'stadium', params: { tab: 'special', ...at } };
  if (place === 'cup') return { label: '토너먼트', view: 'stadium', params: { tab: 'cup', ...at, ...(more.id ? { id: more.id } : {}) } };
  if (place === 'online') return { label: '온라인', view: 'stadium', params: { tab: 'online' } };
  if (place === 'practice') {
    const t = G.practiceTeam(save, Number.isFinite(more.at) ? more.at : G.BESTXI_AT);
    return t.ok ? { label: '연습 경기', view: 'live', params: { practice: true, at: t.team.at } } : placeOf(save, 'draft');
  }
  if (place === 'card') return { label: '선수 강화', modal: 'card', args: [more.card] };
  if (place === 'album') return { label: '도감', view: 'album', params: {} };
  if (place === 'shop') return { label: '상점', view: 'shop', params: {} };
  if (place === 'bestxi') return { label: '베스트 VII', view: 'bestxi', params: {} };
  if (place === 'daily') return { label: '출석 보상', modal: 'daily', args: [] };
  if (place === 'goals') return { label: '미션', view: 'missions', params: {} };
  return { label: '로비', view: 'lobby', params: {} };
}
/** Goes where an action leads (a button's click). */
export function follow(app, action) {
  if (!app || !action) return null;
  return action.modal ? app.openModal(action.modal, ...(action.args || [])) : app.go(action.view, action.params || {});
}

// ---------------------------------------------------------------------------
// 이번 주 도전
// ---------------------------------------------------------------------------

/**
 * The set of the week: { name, goals: [{ id, kind, kindName, text, n, of, count ('2/3'), left, leftText ('1승 남음'), pct, done, action }] (always three), done, of, state:
 * 'open' | 'ready' (the ticket waits: L.claimWeek) | 'taken', reward, weeks (sets finished so far), say (one line for the head) }.
 * An open set has no end: it stays until it is done.
 */
export function weekStatus(save, now) {
  const w = L.weekSet(isObj(save) ? save : L.newSave(), now);
  const goals = w.ids.map((id) => {
    const d = WEEK_DEFS.find((x) => x.id === id), n = weekCount(d, w.prog[id]);
    return {
      id, kind: d.kind, kindName: WEEK_KINDS.find((k) => k.id === d.kind).name, text: d.text, n, of: d.n, count: `${n}/${d.n}`, left: d.n - n, leftText: n >= d.n ? '달성' : `${d.n - n}${d.unit} 남음`, pct: pctOf(n, d.n), done: n >= d.n,
      action: placeOf(save, d.go, { formation: d.formation }),
    };
  });
  const done = goals.filter((g) => g.done).length, state = w.end === null ? 'open' : w.got ? 'taken' : 'ready';
  return {
    name: '이번 주 도전', goals, done, of: goals.length, state, reward: 'MOM 티켓 1장', weeks: w.n,
    say: state === 'taken' ? '새 도전 · 다음 주 월요일' : state === 'ready' ? 'MOM 티켓 1장 받기' : `${done}/${goals.length} 달성 · 기한 없음`,
  };
}

// ---------------------------------------------------------------------------
// 감독 수첩: the goals of months
// ---------------------------------------------------------------------------

const GROUPS = Object.freeze([
  { id: 'lab', name: '연구실' }, { id: 'fm', name: '포메이션' }, { id: 'ground', name: '경기장' }, { id: 'cup', name: '토너먼트' }, { id: 'hand', name: '직접 조작' }, { id: 'team', name: '내 팀' }, { id: 'career', name: '기록' },
]);
const PLACE_OF_GROUP = { lab: 'bestxi', fm: 'draft', ground: 'stadium', cup: 'cup', hand: 'practice', week: 'goals' };
/** A step as a card grade (루키 ... 레전드), for the colour and the pattern of its mark; '' before the first one. */
const tierAt = (step, of) => (step > 0 ? TIERS[Math.min(TIERS.length - 1, Math.ceil((step * TIERS.length) / of) - 1)].id : '');

/** One row: see monthGoals. `span` = the meter runs from the last step to the next (for a rating), not from nothing. */
function rowOf(r, n, { span = false, text = (v) => `${fmt(v)}${r.unit}`, action } = {}) {
  const step = stepOf(r, n), of = r.steps.length, done = step >= of, to = done ? r.steps[of - 1] : r.steps[step], from = step ? r.steps[step - 1] : 0;
  const title = L.TITLE_DEFS.find((t) => t.goal === r.id && t.n > n);
  return {
    id: r.id, group: r.group === 'week' ? 'career' : r.group, name: r.name, how: r.how, n, unit: r.unit, step, of, steps: r.steps.slice(), from, to, left: Math.max(0, to - n), done,
    pct: done ? 100 : span ? pctOf(n - from, to - from) : pctOf(n, to),
    count: done ? text(n) : `${text(n).replace(r.unit, '')}/${text(to)}`, stepText: step ? `${step}단계` : '시작 전', leftText: done ? '모두 달성' : `${text(to - n)} 남음`,
    title: title ? title.name : '', tier: tierAt(step, of), action,
  };
}

// The rows the save knows without counting: what a player did before 2026-12-23 stands there at once.
const targets = (ids) => L.ACHIEVEMENT_DEFS.filter((a) => ids.test(a.id)).map((a) => a.target);
const CUPS_ROW = { id: 'cups', group: 'cup', name: '토너먼트 우승', how: '우승 횟수', unit: '번', steps: [1, 5, 20, 50, 100] };
const STAR_ROW = { id: 'stars', group: 'team', name: '별 도감', how: '도감 카드의 별', unit: '개', steps: targets(/^st(\d|All)/) };
const RATE_ROW = { id: 'rating', group: 'team', name: '베스트 VII', how: '팀 평점', unit: '점', steps: targets(/^bx/) };
const WINS_ROW = { id: 'wins', group: 'career', name: '통산 승리', how: '경기장 · 토너먼트', unit: '승', steps: [10, 100, 500, 1500, 3000] };
const statOf = (save, k) => { const g = isObj(save) && isObj(save.league) ? save.league.stat : null; return whole(isObj(g) ? g[k] : 0); };
/** The highest target of these achievements whose reward was taken: a step that was reached stays, whatever the team is today. */
function taken(save, ids) {
  try { return Math.max(0, ...L.achievementList(save).filter((a) => a.claimed && ids.test(a.id)).map((a) => a.target)); } catch { return 0; }
}
/** How far a row with five steps is, counted or known. */
const standOf = (save, id) => (id === 'cups' ? statOf(save, 'cw') : id === 'wins' ? statOf(save, 'w') : id === 'stars' ? Math.max(L.totalStars(save), taken(save, /^st/)) : goalValue(isObj(save) ? save.goals : null, id));

function knownRows(save, now) {
  const row = (r, place, more) => rowOf(r, standOf(save, r.id), { action: placeOf(save, place), ...more });
  const out = [row(WINS_ROW, 'stadium'), row(CUPS_ROW, 'cup'), row(STAR_ROW, 'album')];
  const xi = G.bestXITeam(save);
  if (xi) out.push(rowOf(RATE_ROW, Math.max(xi.rating, taken(save, /^bx/)), { span: true, action: placeOf(save, 'bestxi') }));
  const s = G.seasonInfo(save, now);
  if (s) {
    const min = SEASON.ranks.map((r) => r.min), r = { id: 'season', group: 'career', name: '레전드 시즌', how: `${s.end}까지`, unit: '', steps: min.map((m) => Math.max(1, m)) };
    out.push({ ...rowOf(r, Math.max(1, s.top), { span: true, text: trophyText, action: placeOf(save, 'stadium') }), left: s.toNext, leftText: s.next ? `${s.next.name}까지 ${trophyText(s.toNext)}` : '가장 높은 등급', stepText: s.rank.name, pct: Math.floor(100 * s.progress) });
  }
  return out;
}

/**
 * The goals of months: { name: '감독 수첩', groups: [{ id, name, rows, title (the 칭호 for all of its rows, '' when it is had or there is none),
 * titleHow }], near: the three rows nearest to their next step (one a group), badge (badgeOf) }.
 * row = { id, group, name, how, n, unit, step (0 .. of), of, steps, from, to (the next step), left, pct (0..100, the meter), done, count ('37/50승'),
 * stepText ('1단계', a season's rank), leftText ('13승 남음'), title (the 칭호 a later step leaves), tier (a card grade's id for the colour of the step, ''), action }.
 * Steps are never lost. A row that cannot be worked at yet (레전드 시즌) is not there.
 */
export function monthGoals(save, now) {
  const s = isObj(save) ? save : L.newSave();
  const rows = [
    ...knownRows(s, now),
    ...COUNT_ROWS.map((r) => rowOf(r, goalValue(s.goals, r.id), { action: placeOf(s, PLACE_OF_GROUP[r.group], { formation: r.group === 'fm' ? r.id.slice(3) : undefined }) })),
  ];
  const groups = GROUPS.map((g) => {
    const t = L.TITLE_DEFS.find((x) => x.goal === g.id && !COUNT_ROWS.some((r) => r.id === g.id)), open = t && goalValue(s.goals, t.goal) < t.n;
    return { ...g, rows: rows.filter((r) => r.group === g.id), title: open ? t.name : '', titleHow: open ? `모두 ${fmt(t.n)}승` : '' };
  });
  return { name: '감독 수첩', groups, near: nearRows(groups), badge: badgeOf(s) };
}
// Where nothing has begun yet, the plain ones come first.
const PLAIN = ['career', 'fm', 'hand', 'ground', 'team', 'lab', 'cup'];
function nearRows(groups) {
  const best = groups.map((g) => g.rows.filter((r) => !r.done).reduce((a, b) => (a && a.pct >= b.pct ? a : b), null)).filter(Boolean);
  return best.sort((a, b) => b.pct - a.pct || PLAIN.indexOf(a.group) - PLAIN.indexOf(b.group)).slice(0, 3);
}

/** The stamps of a ground ('s1' .. 'x4': one a formation) or a cup ('t1' .. 't6': one a lab): { n, of, marks: [{ id, name, have }], next (the name of the first one that is missing, '') }. */
export function stampRow(save, id) {
  const cup = GOAL_CUPS.some((c) => c.id === id);
  const marks = stampsOf(isObj(save) ? save.goals : null, id).map((s) => ({ ...s, name: cup ? LAB[s.id].mark : FORMATIONS[s.id].name }));
  const miss = marks.find((m) => !m.have);
  return { n: marks.filter((m) => m.have).length, of: marks.length, marks, next: miss ? miss.name : '' };
}

// ---------------------------------------------------------------------------
// The badge: the row with five steps somebody has come furthest in. Others see it through the profile (badgeCode -> readBadge).
// ---------------------------------------------------------------------------
const BADGE_RE = /^([a-zA-Z0-9-]{1,12})\.([1-5])$/;
const BADGE_ROWS = [...COUNT_ROWS, STAR_ROW, CUPS_ROW, WINS_ROW];
/** On the same step the rarer one goes first. */
const BADGE_ORDER = ['cup', 'ground', 'task', 'hard', 'stars', 'lab', 'fm', 'week', 'cups', 'wins'];
const badgeAt = (r, step) => ({ id: r.id, group: r.group, name: r.name, step, of: r.steps.length, tier: tierAt(step, r.steps.length), text: `${r.name} ${step}단계`, how: `${fmt(r.steps[step - 1])}${r.unit}` });

/** { id, group, name, step, of, tier, text ('강현 연구실 3단계'), how ('200승') } or null before the first step. */
export function badgeOf(save) {
  let best = null;
  for (const r of BADGE_ROWS) {
    const n = standOf(save, r.id), step = stepOf(r, n), order = BADGE_ORDER.indexOf(r.group === 'lab' || r.group === 'fm' ? r.group : r.id);
    if (step && (!best || step > best.step || (step === best.step && (order < best.order || (order === best.order && n > best.n))))) best = { r, n, step, order };
  }
  return best ? badgeAt(best.r, best.step) : null;
}
/** The badge as a short text for the profile in the shared store ('lab-KH.3', '' without one) ... */
export function badgeCode(save) {
  const b = badgeOf(save);
  return b ? `${b.id}.${b.step}` : '';
}
/** ... and read back from anybody's profile: badgeOf's shape, or null for anything that is no badge. */
export function readBadge(code) {
  const m = typeof code === 'string' ? BADGE_RE.exec(code) : null, r = m ? BADGE_ROWS.find((x) => x.id === m[1]) : null;
  return r && Number(m[2]) <= r.steps.length ? badgeAt(r, Number(m[2])) : null;
}

// ---------------------------------------------------------------------------
// Matches by hand
// ---------------------------------------------------------------------------
const rankOf = (level) => LEVELS.findIndex((l) => l.id === level);
const levelName = (level) => (LEVELS[rankOf(level)] || LEVELS[1]).name;

/** The matches already booked in this session (by their stats): a screen that is drawn again books nothing twice. */
const BOOKED = new WeakSet();
/** The numbers of a finished match for my side, from what live-net's onEnd gives (score, me, stats). */
function handFacts(end) {
  const me = end.me === 1 ? 1 : 0, score = Array.isArray(end.score) ? end.score : [0, 0];
  const men = isObj(end.stats) && Array.isArray(end.stats.men) ? end.stats.men.slice(me * 7, me * 7 + 7).filter(isObj) : [];
  const sum = (k) => men.reduce((n, m) => n + whole(m[k]), 0);
  const gf = whole(score[me]), ga = whole(score[1 - me]);
  return { gf, ga, by: gf - ga, win: gf > ga, top: Math.max(0, ...men.map((m) => whole(m.goals))), assists: sum('assists'), passes: sum('passes'), done: sum('done'), steals: sum('steals'), saves: sum('saves') };
}

/**
 * Books a match by hand at its end (live.js onEnd; before app.commit()). end = { level: the 연습 level it was played on ('' against a person), reason, me, score, stats }
 * as onEnd gives them. Only a match that was played to its end counts ('full'): one that was left is neither a win nor a loss. The same `end` counts once.
 * { counted, news: [{ kind, id, text }] (what it reached, the best first), advice: practiceAdvice after it, task: the next 연습 과제 | null }.
 */
export function noteHand(save, end, now) {
  const e = isObj(end) ? end : {}, rank = rankOf(e.level), counted = isObj(save) && e.reason === 'full' && Array.isArray(e.score) && !BOOKED.has(e.stats || e);
  if (counted) BOOKED.add(isObj(e.stats) ? e.stats : e);
  const news = counted ? L.noteHandMatch(save, { ...handFacts(e), rank, level: rank >= 0 ? e.level : '' }, now) : [];
  return { counted, news, advice: practiceAdvice(save), task: practiceTask(save) };
}

/**
 * The level that fits, with its reason (at most fourteen letters): { level, name, why, change: 'up' | 'down' | '' (against the level that is set), now }.
 * Three wins in a row (or two with three goals more) lead a level up, three defeats in a row (or two by three goals) one down; only
 * matches since the level was last changed count, so a changed level gets its own chance. A first match is best played on 쉬움.
 */
export function practiceAdvice(save) {
  const now = L.settingLevel(save), all = lastByHand(isObj(save) ? save.goals : null), i = rankOf(now);
  const out = (level, why) => ({ level, name: levelName(level), why, change: rankOf(level) > i ? 'up' : rankOf(level) < i ? 'down' : '', now });
  if (!all.length) return out(LEVELS[0].id, '첫 직접 조작 경기');
  const end = all.findIndex((m) => m.level !== now), run = end < 0 ? all : all.slice(0, end);
  const row = (test) => { const k = run.findIndex((m) => !test(m.by)); return k < 0 ? run.length : k; };
  const won = row((by) => by > 0), lost = row((by) => by < 0);
  if (i < LEVELS.length - 1 && (won >= 3 || row((by) => by >= 3) >= 2)) return out(LEVELS[i + 1].id, `${levelName(now)} ${won}연승`);
  if (i > 0 && (lost >= 3 || row((by) => by <= -3) >= 2)) return out(LEVELS[i - 1].id, `${levelName(now)} ${lost}연패`);
  return out(now, won >= 2 ? `${levelName(now)} ${won}연승` : run.length >= 2 && lost < 2 ? '비슷한 승부' : '');
}

/** What was played on each level: [{ id, name, wins, last: ['승' | '무' | '패'] (newest first, at most five), text ('최근 3승 1패', '') }]. */
export function practiceRecord(save) {
  const goals = isObj(save) ? save.goals : null, all = lastByHand(goals);
  return LEVELS.map((l) => {
    const last = all.filter((m) => m.level === l.id).map((m) => (m.by > 0 ? '승' : m.by < 0 ? '패' : '무'));
    const say = ['승', '무', '패'].map((w) => [w, last.filter((x) => x === w).length]).filter(([, n]) => n).map(([w, n]) => `${n}${w}`).join(' ');
    return { id: l.id, name: l.name, wins: whole(isObj(goals) && isObj(goals.hand) && isObj(goals.hand.w) ? goals.hand.w[l.id] : 0), last, text: say ? `최근 ${say}` : '' };
  });
}

/** The next 연습 과제: { id, text, no (1 .. of), of, done (how many are) } or null when all twelve are done. */
export function practiceTask(save) {
  const list = practiceTasks(save), next = list.find((t) => !t.done);
  return next ? { id: next.id, text: next.text, no: next.no, of: list.length, done: list.filter((t) => t.done).length } : null;
}
/** All twelve, from easy to hard: [{ id, text, no, done }]. */
export function practiceTasks(save) {
  const done = whole(isObj(save) && isObj(save.goals) && isObj(save.goals.hand) ? save.goals.hand.done : 0);
  return HAND_TASKS.map((t, i) => ({ id: t.id, text: t.text, no: i + 1, done: ((done >> i) & 1) === 1 }));
}
