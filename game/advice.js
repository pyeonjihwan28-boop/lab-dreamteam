// advice.js - the one thing worth doing now, why, and where; and what comes next when the day's work is done. No DOM, never throws.
// It names one step, never a list: something waiting first, then what is quick and pays, then a match with a fair chance, then
// something new. What was just done is not offered again, and nothing here has a clock that runs out.
// `why` is at most fourteen letters and always true: a chance comes from the engine (league.teamOdds), a number from the save.

import * as L from './logic.js';
import * as G from './league.js';
import * as TK from './tickets.js';
import { FORMATIONS, FORMATION_IDS, LAB, buildDB } from './data.js';
import { CUPS } from './league-data.js';
import { LAB_MEN, WEEK_DEFS, lastByHand, stampsOf } from './goal-data.js';
import { monthGoals, placeOf, practiceAdvice, weekStatus } from './goal-rules.js';
import { matchFacts, outcomeOf } from './match-facts.js';
import { teamLines } from './team-style.js';

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const fmt = (n) => Math.trunc(Number(n) || 0).toLocaleString('ko-KR');
const personOf = (id) => { const c = buildDB().byId[id]; return c ? c.name : ''; };

/** A chance from here on (percent) is a fair one. */
const FAIR = 40;
/** So many matches, then something else. */
const PACE = 5;
const WHY_MAX = 14;

// ---------------------------------------------------------------------------
// What comes next
// ---------------------------------------------------------------------------

/** The 스페셜 경기장 in a word, for a tile. */
const SHORT = Object.freeze({ x1: '옥상 풋살', x2: '야간 조명', x3: '개교기념 더비', x4: '명예의 전당' });
const dateOf = (now) => { const d = now instanceof Date ? now : new Date(now); return Number.isFinite(d.getTime()) ? d : new Date(); };
const dayNo = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

/**
 * The 스페셜 경기장 as a calendar, not as a countdown: { now, next }, each { id, name, short ('야간 조명'), twist ('무승부 없음'), open (this player may enter), lockText },
 * now with until ('오늘까지' | '내일까지'), next with when ('내일' | '모레'), startsAt (ms) and text ('내일 야간 조명').
 */
export function specialDays(save, now) {
  const t = dateOf(now), cur = G.currentSpecial(t), days = dayNo(new Date(cur.endsAt)) - dayNo(t);
  const row = (def) => { const lockText = G.lockText(isObj(save) ? save : L.newSave(), def); return { id: def.id, name: def.name, short: SHORT[def.id] || def.name, twist: def.twistName, open: !lockText, lockText }; };
  const when = days <= 1 ? '내일' : '모레', next = row(cur.next);
  return { now: { ...row(cur.def), until: days <= 1 ? '오늘까지' : '내일까지' }, next: { ...next, when, startsAt: cur.endsAt, text: `${when} ${next.short}` } };
}

/**
 * What is there again tomorrow, or opens soon, the best first: [{ id: 'special' | 'week' | 'daily' | 'bestxi' | 'missions', when ('내일' | '월요일'), text }]. Something to look
 * forward to at the end of the day; nothing of it is lost by staying away.
 */
export function tomorrow(save, now) {
  const s = isObj(save) ? save : L.newSave(), t = dateOf(now), next = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 12), out = [];
  const sp = specialDays(s, t).next;
  if (sp.when === '내일' && sp.open) out.push({ id: 'special', when: '내일', text: sp.name });
  if (weekStatus(s, t).state === 'taken') out.push({ id: 'week', when: next.getDay() === 1 ? '내일' : '월요일', text: '새 주간 도전' });
  if (!L.dailyStatus(s, t).canClaim) out.push({ id: 'daily', when: '내일', text: `출석 ${fmt(L.dailyStatus(s, next).reward)}코인` });
  if (TK.ON && TK.everyDay() && L.bestXIView(s)) out.push({ id: 'bestxi', when: '내일', text: `쉬움 티켓 ${TK.T.day.e}장` });
  out.push({ id: 'missions', when: '내일', text: '새 미션 3개' });
  return out;
}

/** The 베스트 VII has no 쉬움 티켓 (a draft brings some), nothing waits for an answer and nothing is there to be taken. */
function matchesOver(save, now) {
  if (save.current || L.claimableCount(save, now) || G.shootout(save) || G.cupRun(save) || G.onlineRun(save) || G.openTeam(save)) return false;
  return !G.packSlots(save, now).some((p) => p && p.ready) && (!L.bestXIView(save) || !TK.canPlay(save, 0));
}
/** Whether everything a day has is done: matchesOver and all three 미션 as well. A good moment to stop. */
export function dayDone(save, now) {
  try { return isObj(save) && matchesOver(save, now) && L.missionsToday(save, now).every((m) => m.claimed); } catch { return false; }
}

// ---------------------------------------------------------------------------
// Where a team stands best
// ---------------------------------------------------------------------------

/** The grounds a team can play at now, the most worth first: [{ def, kind: 's' | 'x', odds, worth }]. A fair chance first; without one the best there is. */
export function groundsFor(save, team, now) {
  if (!isObj(save) || !teamLines(team)) return [];
  const half = team.bestxi === true, rows = [...G.stadiumList(save, half).map((def) => ({ def, kind: 's' })), { def: G.specialNow(save, now, half), kind: 'x' }].filter((x) => x.def.open && x.def.canPay);
  for (const x of rows) {
    x.odds = G.teamOdds(save, x.def, team);
    x.worth = (x.odds.win * (half ? G.halfPrize(x.def.trophies) : x.def.trophies) - x.odds.loss * G.lossAt(save, x.def.id, half).trophies) / 100;
  }
  const fair = (x) => (x.odds.win >= FAIR ? 1 : 0);
  return rows.sort((a, b) => fair(b) - fair(a) || (fair(a) ? b.worth - a.worth : b.odds.win - a.odds.win));
}

const labOf = (ids) => { const n = {}; for (const id of ids) { const c = buildDB().byId[id]; if (c) n[c.lab] = (n[c.lab] | 0) + 1; } return { lab: Object.keys(n).find((k) => n[k] >= LAB_MEN) || '', labs: Object.keys(n).length }; };
/** What a win there would be, as goal-data.js counts it. */
const winAt = (save, team, x) => ({ k: 'match', won: true, kind: x.kind, id: x.def.id, gf: 0, formation: team.formation, drafted: !team.bestxi, champion: false, first: !stampsOf(save.goals, x.def.id).some((s) => s.have), ...labOf(team.ids) });
/** The first team that can play now with a fair ground whose win `fits`: { team, x } or null. `not` = the ground the 베스트 VII comes from. */
function matchFor(save, now, fits, not) {
  const teams = G.entryTeams(save), xi = teams.filter((t) => t.bestxi && TK.canPlay(save, 0));
  for (const team of [...teams.filter((t) => !t.bestxi).slice(0, 2), ...xi]) {
    const x = groundsFor(save, team, now).find((r) => r.odds.win >= FAIR && !(team.bestxi && r.def.id === not) && fits(winAt(save, team, r)));
    if (x) return { team, x };
  }
  return null;
}

// ---------------------------------------------------------------------------
// The steps. id: what it is; key: this very one ('card:KH0-a'), so that one can be passed over and the next still be named
// ---------------------------------------------------------------------------

const step = (id, title, why, action, more = {}) => ({ id, key: more.goal || more.card || more.ground || more.cup ? `${id}:${more.goal || more.card || more.ground || more.cup}` : id, title, why, action, ...more });
/** What waits for an answer; never passed over. */
const WAITING = ['shootout', 'run', 'resume'];

function waiting(save) {
  const so = G.shootout(save), tab = { c: 'cup', o: 'online', x: 'special', s: 'stadium' };
  if (so) return step('shootout', so.roundName ? `${so.def.name} ${so.roundName}` : so.def.name, '승부차기 차례', placeOf(save, tab[so.kind]));
  for (const [run, place] of [[G.cupRun(save), 'cup'], [G.onlineRun(save), 'online']]) if (run) return step('run', `${run.def.name} ${run.roundName}`, `우승까지 ${4 - run.round}승`, placeOf(save, place));
  if (save.current) { const left = 7 - (Array.isArray(save.current.slots) ? save.current.slots.filter(Boolean).length : 0); return step('resume', '드래프트 이어서', `${left}명 남음`, placeOf(save, 'draft')); }
  return null;
}
const first = (save) => (G.entryTeams(save).length ? null : step('first', '첫 드림팀', '선수 7명 뽑기', placeOf(save, 'draft')));

/** What only has to be taken. */
function reward(save, now) {
  const b = L.claimableBreakdown(save, now);
  if (b.daily) { const d = L.dailyStatus(save, now); return step('reward', `출석 ${d.streak}일째`, `${fmt(d.reward)}코인`, placeOf(save, 'daily')); }
  if (b.week) return step('reward', '이번 주 도전 달성', 'MOM 티켓 1장', placeOf(save, 'goals'));
  return b.total ? step('reward', '보상 받기', b.missions ? `미션 ${b.missions}개 달성` : `업적 ${b.achievements}개 달성`, placeOf(save, 'goals')) : null;
}
function pack(save, now) {
  const ready = G.packSlots(save, now).filter((p) => p && p.ready);
  return ready.length ? step('pack', '승리 팩 열기', ready.length > 1 ? `도착한 팩 ${ready.length}개` : `${ready[0].name} 도착`, { label: '승리 팩', view: 'lobby', params: { pack: ready[0].i } }) : null;
}

/** What a win there would bring besides the prize, in a few words; else the chance. */
function winWords(save, team, x, now) {
  if (!statOf(save, 'w')) return '첫 승 도전';
  const info = G.leagueInfo(save), gain = team.bestxi ? G.halfPrize(x.def.trophies) : x.def.trophies, ev = winAt(save, team, x);
  if (info.next && info.toNext > 0 && info.toNext <= gain) return `이기면 ${info.next.name}`;
  if (weekStatus(save, now).goals.some((g) => { const d = weekDef(g.id); return !g.done && g.left === 1 && !d.set && d.hit(ev) > 0; })) return '주간 도전 1승 남음';
  if (x.odds.win >= FAIR && unstamped(save, team)(x)) return `${FORMATIONS[team.formation].name} 첫 승 도전`;
  return `승리 확률 ${x.odds.win}%`;
}
const weekDef = (id) => WEEK_DEFS.find((d) => d.id === id);
/** A match of `team` at the ground x; `more` may name the goal it is for. */
function matchAt(save, id, team, x, now, why = '', more = {}) {
  return step(id, more.title || x.def.name, why || winWords(save, team, x, now), placeOf(save, x.kind === 'x' ? 'special' : 'stadium', { at: team.at, id: x.def.id }), { ...more, odds: x.odds.win, ground: x.def.id, where: x.def.name, at: team.at, team: team.bestxi ? '베스트 VII' : '드래프트 팀' });
}
const statOf = (save, k) => (isObj(save.league) && isObj(save.league.stat) ? save.league.stat[k] | 0 : 0), played = (save) => statOf(save, 'p');
/**
 * The ground for a team now, a row of groundsFor or null; `not` = one to leave out. A drafted team goes where it stands best, for the first match of all
 * where it is surest; the 베스트 VII to a ground it has not won yet in this formation, else in turn to those that pay well.
 */
function choose(save, team, now, not = '') {
  const rows = groundsFor(save, team, now).filter((x) => x.def.id !== not);
  if (!rows.length) return null;
  if (!team.bestxi) return played(save) ? rows[0] : rows.reduce((a, b) => (b.odds.win > a.odds.win ? b : a));
  const fair = rows.filter((x) => x.odds.win >= FAIR), good = fair.filter((x) => x.worth >= fair[0].worth * 0.7);
  return fair.find((x) => x.worth >= fair[0].worth / 4 && unstamped(save, team)(x)) || good[played(save) % good.length] || rows[0];
}
/**
 * The ground to recommend to this team (a row of finishedTeams or G.bestXITeam) on the 경기장 screen, with its reason: { id, kind: 's' | 'x' (스페셜), name, odds (percent),
 * why (at most fourteen letters) }, or null when it can play nowhere now. The same choice as nextStep's.
 */
export function groundTip(save, team, now) {
  try {
    const x = isObj(save) && teamLines(team) ? choose(save, team, now) : null;
    return x ? { id: x.def.id, kind: x.kind, name: x.def.name, odds: x.odds.win, why: winWords(save, team, x, now) } : null;
  } catch { return null; }
}
/** A drafted team that has not played yet. */
function team(save, now) {
  const t = G.openTeam(save), x = t ? choose(save, t, now) : null;
  return x ? matchAt(save, 'team', t, x, now) : null;
}
/** The 베스트 VII's team while it has matches today, or null. */
const xiToday = (save, now) => (TK.canPlay(save, 0) ? G.bestXITeam(save) : null);
/** A ground without the stamp of the team's formation (감독 수첩). */
const unstamped = (save, team) => (x) => stampsOf(save.goals, x.def.id).some((s) => s.id === team.formation && !s.have);
/** The next match of the 베스트 VII, if there is a fair one; never at the ground of `not`. */
function xi(save, now, not = '') {
  const t = xiToday(save, now), x = t ? choose(save, t, now, not) : null;
  return x && x.odds.win >= FAIR ? matchAt(save, 'xi', t, x, now) : null;
}
/** A stamp for the 감독 수첩: at any ground within reach, and in another formation once this one has them all. A line-up set by hand is left alone. */
function stamp(save, now, not = '') {
  const t = xiToday(save, now), v = L.bestXIView(save);
  if (!t) return null;
  const open = (team) => groundsFor(save, team, now).filter((x) => x.odds.win >= FAIR && unstamped(save, team)(x)), here = open(t).filter((x) => x.def.id !== not);
  if (here.length) return matchAt(save, 'goal', t, here[0], now, `${FORMATIONS[t.formation].name} 첫 승 도전`, { goal: 'ground' });
  if (v.manual) return null;
  const rows = FORMATION_IDS.filter((f) => f !== t.formation).map((f) => { const p = L.autoBestXIPreview(save, f); return { f, n: p && p.ok ? open({ ...t, formation: f, ids: p.slots }).length : 0 }; }).sort((x, y) => y.n - x.n);
  return rows[0].n >= 3 ? toFormation(save, rows[0].f, `도장 없는 경기장 ${rows[0].n}곳`) : null;
}
const toFormation = (save, f, why, more) => step('formation', `포메이션 ${FORMATIONS[f].name}`, why, { ...placeOf(save, 'bestxi'), params: { formation: f } }, { formation: f, ...more });
/** A tournament for the 베스트 VII, its first run of the day: the one of its league, or of the league below while a stamp is missing there. */
function cup(save, now) {
  const t = G.bestXITeam(save), info = G.leagueInfo(save), begin = !statOf(save, 'cw');
  if (!t || played(save) < 2) return null;
  const { lab } = labOf(t.ids), fresh = (c) => !!lab && stampsOf(save.goals, c.id).some((s) => s.id === lab && !s.have);
  const rows = G.cupList(save, now, true).filter((c) => c.open && c.canPay && !c.today && c.fee * 2 <= save.coins && (c.lv === info.lv || (c.lv === info.lv - 1 && fresh(c)))).map((c) => ({ c, win: G.teamCupOdds(save, c, t) }));
  const best = rows.filter((x) => x.win >= (begin ? 60 : FAIR)).sort((a, b) => b.c.lv - a.c.lv || b.win - a.win)[0];
  if (!best) return null;
  const week = weekStatus(save, now).goals.some((g) => !g.done && weekDef(g.id).go === 'cup');
  return step('cup', best.c.name, begin ? '첫 우승 도전' : week ? '이번 주 도전' : fresh(best.c) ? `${LAB[lab].mark} 첫 우승 도전` : `우승 확률 ${best.win}%`, placeOf(save, 'cup', { at: t.at, id: best.c.id }), { cup: best.c.id, odds: best.win, at: t.at, team: '베스트 VII' });
}

/** The star that is best tried next among these cards, likely to succeed and leaving coins for matches: { id, e: enhanceInfo } or null. */
function starFor(save, ids, by) {
  const rows = [...new Set(ids)].map((id) => ({ id, e: L.enhanceInfo(save, id) })).filter((x) => x.e.can && x.e.rate >= 0.4 && x.e.next.coins * 2 <= save.coins);
  return rows.sort((a, b) => by(b.e) - by(a.e) || a.e.next.coins - b.e.next.coins)[0] || null;
}
/** A star for a card of the 베스트 VII. */
function card(save) {
  const v = L.bestXIView(save), x = v ? starFor(save, v.slots, (e) => e.rate * e.gain) : null;
  return x ? step('card', `${personOf(x.id)} 강화`, `성공 확률 ${Math.round(x.e.rate * 100)}%`, placeOf(save, 'card', { card: x.id }), { card: x.id }) : null;
}
/** A 카드 선택권 for the card of the 베스트 VII whose next star it makes possible. */
function pick(save) {
  const n = isObj(save.inv) ? save.inv.pick | 0 : 0, v = n > 0 ? L.bestXIView(save) : null;
  if (!v) return null;
  const rows = [...new Set(v.slots)].map((id) => ({ id, e: L.enhanceInfo(save, id) })).filter((x) => x.e.next).map((x) => ({ ...x, miss: x.e.next.copies + 1 - x.e.have.copies })).filter((x) => x.miss > 0 && x.miss <= n);
  const best = rows.sort((a, b) => b.e.rate * b.e.gain - a.e.rate * a.e.gain || a.miss - b.miss)[0];
  return best ? step('pick', `카드 선택권 ${n}장`, `${personOf(best.id)} 사본 ${best.miss}장 부족`, placeOf(save, 'card', { card: best.id }), { card: best.id }) : null;
}
/** The best card pack, for somebody with coins for a row of them and no star to put them into: copies are what is missing then. */
function shop(save) {
  const p = L.SHOP_ITEMS.find((x) => x.id === 'pack5');
  return save.coins >= 4 * p.price && !card(save) ? step('shop', p.name, '레전드 1장 확정', placeOf(save, 'shop')) : null;
}

/** A match now whose win takes the last step of something: a goal of the week that not just any win reaches, or a step of the 감독 수첩. */
function near(save, now, not = '') {
  for (const g of weekStatus(save, now).goals) {
    const m = g.done || (g.left > 1 && g.pct < 75) || ['win', 'gol'].includes(g.id) ? null : weekMatch(save, now, g, not);
    if (m && g.n) return matchAt(save, 'goal', m.team, m.x, now, g.leftText, { title: g.text, goal: g.id });
  }
  for (const r of monthGoals(save, now).groups.filter((x) => x.id === 'lab' || x.id === 'fm').flatMap((x) => x.rows)) {
    if (r.done || r.n === 0 || r.left > 2) continue;
    const [group, key] = r.id.split('-'), m = matchFor(save, now, (ev) => (group === 'fm' ? ev.formation : ev.lab) === key, not);
    if (m) return matchAt(save, 'goal', m.team, m.x, now, r.leftText, { title: `${r.name} ${r.to}${r.unit}`, goal: r.id });
  }
  return null;
}
/** The match now that counts for a goal of the week: { team, x } or null. */
function weekMatch(save, now, g, not) {
  const d = weekDef(g.id), had = save.goals.week.prog[g.id] | 0;
  return matchFor(save, now, (ev) => (d.set ? d.hit(ev) & ~had : d.hit(ev)) > 0, not);
}
/** The first goal of the week that asks for something else than the next match (색다르게 first) and can be worked at now. */
function weekly(save, now, not) {
  const open = weekStatus(save, now).goals.filter((x) => !x.done);
  for (const g of [...open.filter((x) => x.kind === 'other'), ...open.filter((x) => x.kind === 'team')]) {
    const d = weekDef(g.id), m = weekMatch(save, now, g, not), why = g.n ? g.leftText : '이번 주 도전';
    if (m) return matchAt(save, 'goal', m.team, m.x, now, why, { title: g.text, goal: g.id });
    if (g.id === 'enh') {
      const x = starFor(save, L.ownedIds(save), (e) => e.rate);   // any card counts, the surest one is enough
      if (x) return step('goal', g.text, why, placeOf(save, 'card', { card: x.id }), { goal: g.id, card: x.id });
    } else if (d.go !== 'stadium' && d.go !== 'special') return step('goal', g.text, why, g.action, { goal: g.id });
  }
  return null;
}
/** A match by hand on the level that fits. */
function practice(save) {
  if (!G.practiceTeam(save, G.BESTXI_AT).ok) return null;
  const a = practiceAdvice(save);
  return step('practice', '직접 조작 연습', byHand(save) ? `난이도 ${a.name} 추천` : a.why, placeOf(save, 'practice'));
}
const byHand = (save) => lastByHand(save.goals).length > 0;
/** After every fifth match something else than the next one: the week, a stamp, a tournament, once in a while the shop; three times in all a first match by hand. */
function pace(save, now, not = '') {
  const k = played(save) / PACE;
  if (!k || k % 1 || !TK.canPlay(save, 0)) return null;
  return (k % 4 === 3 && k < 12 && !byHand(save) ? practice(save) : null) || (k % 4 ? null : shop(save)) || (k % 2 ? null : cup(save, now)) || weekly(save, now, not) || stamp(save, now, not) || cup(save, now);
}

/** A new team, with the best reason there is; `only`: just for a 미션 that a draft can do. */
function draft(save, now, why = '', only = false) {
  const inv = isObj(save.inv) ? save.inv : {}, best = isObj(save.best) ? Number(save.best.rating) || 0 : 0;
  const todo = L.missionsToday(save, now).filter((m) => !m.done && DRAFT_MISSIONS.includes(m.id)).length, g = weekStatus(save, now).goals.find((x) => !x.done && x.kind === 'team' && weekDef(x.id).go === 'draft');
  if (only && !todo) return null;
  const words = why || (todo ? `미션 ${todo}개 남음` : g ? (g.id === 'lab' ? '한 연구실 4명 도전' : g.id === 'mix' ? '네 연구실 팀 도전' : /^평점|^케미/.test(g.text) ? `${g.text.split('인 팀')[0]} 도전` : '이번 주 도전') : inv.mom > 0 ? `MOM 티켓 ${inv.mom}장` : inv.charm > 0 ? `행운 부적 ${inv.charm}장` : best ? `최고 평점 ${best} 도전` : '새 팀 만들기');
  return step('draft', '드래프트', [...words].length <= WHY_MAX ? words : '새 팀 만들기', placeOf(save, 'draft'));
}
/** From so few wins to the next step a formation is named for it. */
const FEW = 5;
/**
 * The formation to recommend for the next draft, with its reason: { formation, name ('3-1-2'), why (at most fourteen letters) }. For the first teams 3-2-1, then the one
 * a goal of the week asks for, one that is close to its next step in the 감독 수첩, else of those they do not play now the one with the fewest wins. Always one; what it gives and costs: team-style.js formationInfo.
 */
export function formationTip(save, now) {
  const s = isObj(save) ? save : L.newSave(), tip = (f, why) => ({ formation: f, name: FORMATIONS[f].name, why });
  try {
    if (statOf(s, 'w') < 5) return tip('321', '첫 팀 추천');
    const g = weekStatus(s, now).goals.find((x) => !x.done && weekDef(x.id).formation);
    if (g) return tip(weekDef(g.id).formation, g.n ? g.leftText : '이번 주 도전');
    const all = monthGoals(s, now).groups.find((x) => x.id === 'fm').rows, rows = FORMATION_IDS.map((f) => ({ f, r: all.find((x) => x.id === `fm-${f}`) })), few = rows.filter((x) => !x.r.done && x.r.n && x.r.left <= FEW).sort((a, b) => a.r.left - b.r.left)[0];
    if (few) return tip(few.f, few.r.leftText);
    // (not the one they play anyway: what was won in it before 2026-12-23 is not counted)
    const usual = [s.settings, s.bestXI].map((x) => (isObj(x) ? String(x.formation) : ''));
    return tip(rows.filter((x) => !usual.includes(x.f)).reduce((a, b) => (b.r.n < a.r.n ? b : a)).f, '색다른 포메이션');
  } catch { return tip('321', '첫 팀 추천'); }
}
const DRAFT_MISSIONS = ['d1', 'd3', 'r82', 'c50', 's2', 'm1', 'rr', 'pk', 'l4'];
function rest(save, now) {
  if (!matchesOver(save, now)) return null;
  const later = tomorrow(save, now), say = later.map((x) => `${x.when} ${x.text}`).find((t) => [...t].length <= WHY_MAX) || '내일 다시';
  return step('rest', dayDone(save, now) ? '오늘 할 일 끝' : '쉬움 티켓 없음', say, { ...placeOf(save, 'draft'), label: '한 판 더' }, { later });
}

/**
 * One thing to try after a defeat, that this player can really do now, the greater help first: another formation for the 베스트 VII with a better
 * chance at the same place, a star for one of its cards, its own best line-up; copies for the next star; the 베스트 VII where a drafted team lost;
 * a ground with a better chance; else a new draft with the line that was missing.
 */
function afterLoss(save, res, now) {
  const mine = res.team.at === G.BESTXI_AT, isCup = CUPS.some((c) => c.id === res.def.id), v = L.bestXIView(save), t = G.bestXITeam(save);
  const def = isCup ? { ...res.def, up: G.cupDay(save, res.def.id, now).up } : res.def, chance = (s, x) => (isCup ? G.teamCupOdds(s, def, x) : G.teamOdds(s, def, x).win), say = (n) => `${isCup ? '우승' : '승리'} 확률 ${n}%`;
  const grounds = t && TK.canPlay(save, 0) ? groundsFor(save, t, now) : [], here = grounds.find((g) => g.def.id === def.id), out = [];
  if (mine && v && (isCup || here)) {
    const was = chance(save, t), better = (to) => to >= was + 4 && to >= 25;
    for (const f of FORMATION_IDS) {
      const p = f === v.formation ? null : L.autoBestXIPreview(save, f), to = p && p.ok ? chance(save, { formation: f, ids: p.slots }) : 0;
      if (better(to)) out.push({ by: to - was, s: toFormation(save, f, say(to), { odds: to }) });
    }
    const auto = v.manual ? L.autoBestXISlots(save, v.formation) : null, to = auto ? chance(save, { formation: v.formation, ids: auto }) : 0;
    if (better(to)) out.push({ by: to - was, s: step('lineup', '자동 편성', say(to), placeOf(save, 'bestxi'), { odds: to }) });
    const c = card(save);
    if (c) { const lv = L.enhLevel(save, c.card); out.push({ by: (chance({ ...save, enh: { ...save.enh, [c.card]: lv + 1 } }, t) - was) * L.ENH_RATE[lv] + 1, s: c }); }
  }
  if (out.length) return out.sort((a, b) => b.by - a.by)[0].s;
  const copies = mine ? pick(save) : null;   // (a 카드 선택권 that is there; a defeat is no moment to sell a pack)
  if (copies) return copies;
  if (!mine && here && here.odds.win >= FAIR && here.odds.win >= chance(save, res.team) + 4) return matchAt(save, 'xi', t, here, now, say(here.odds.win));
  const softer = mine ? grounds.find((g) => g.def.id !== def.id && g.odds.win >= 55) : null;
  if (softer) return matchAt(save, 'xi', t, softer, now, `승리 확률 ${softer.odds.win}%`);
  const bad = matchFacts(res).filter((f) => !f.good), line = bad.find((f) => f.id === 'line');
  return draft(save, now, line ? `강한 ${line.name} 먼저` : bad.some((f) => f.id === 'chem') ? '케미 25부터 보너스' : '');
}
/** The ground a promotion has just opened, if there is a fair chance. */
function promoted(save, res, now) {
  if (!(res.promoted > 0)) return null;
  const t = G.openTeam(save) || xiToday(save, now), lv = G.leagueInfo(save).lv;
  const x = t ? groundsFor(save, t, now).find((g) => g.def.lv === lv && g.odds.win >= FAIR) : null;
  return x ? matchAt(save, t.bestxi ? 'xi' : 'team', t, x, now, '새로 열린 경기장') : null;
}

/**
 * The one thing worth doing now: { id, key, title (at most 18 letters), why (at most fourteen), action (goal-rules.js follow goes there) }. Always one.
 * With a match also { odds (percent), ground, where (its name), at, team ('베스트 VII' | '드래프트 팀') }, a tournament { cup, odds (to win it), at, team }, a card { card }, a goal { goal },
 * a formation { formation, odds }, the end of a day { later: tomorrow() }.
 * id: 'shootout' | 'run' | 'resume' (these wait and always come first) | 'first' (no team yet) | 'reward' | 'pack' | 'team' | 'goal' | 'pick' | 'card' | 'cup' | 'xi' |
 * 'formation' | 'lineup' | 'shop' | 'draft' | 'rest' | 'practice' | 'album'.
 * `just`: ids or keys of what the player has done or passed over since the last match (the screen keeps the list and empties it when a match has ended): not named again.
 * `res`: the result of the match that has just ended, as league.js gave it: the step then fits a win or a defeat, and is not the same match again.
 */
export function nextStep(save, now, { just = '', res = null } = {}) {
  const s = isObj(save) ? save : L.newSave(), skip = [].concat(just), out = isObj(res) && isObj(res.team) && isObj(res.def) ? outcomeOf(res) : '', half = !!out && res.team.at === G.BESTXI_AT, not = half ? res.def.id : '';
  const mission = () => draft(s, now, '', true), go = () => xi(s, now, not);
  const end = [() => rest(s, now), () => draft(s, now), () => practice(s), () => step('album', '도감', '모은 선수 카드', placeOf(s, 'album'))];
  const row = out ? [
    ...(out === 'L' && !res.live ? [() => afterLoss(s, res, now)] : []),
    () => promoted(s, res, now), () => (L.claimableBreakdown(s, now).week ? reward(s, now) : null), () => team(s, now), () => near(s, now, not), () => pace(s, now, not),
    // from draft to draft while a 미션 asks for it, but after every third one back to the 베스트 VII
    ...(half || (isObj(s.stats) ? s.stats.drafts | 0 : 0) % 3 === 0 ? [go, mission] : [mission, go]), () => reward(s, now), () => pack(s, now),
  ] : [
    // the first match, and that of a team that was just drafted, before anything else
    () => (!played(s) || skip.includes('draft') ? team(s, now) : null), () => reward(s, now), () => pack(s, now), () => team(s, now), () => near(s, now),
    // what makes the team stronger is named every other time, so that it gives way to a match when the player walks past it
    () => (played(s) % 2 ? null : pick(s) || card(s)), () => (statOf(s, 'cw') ? null : cup(s, now)), () => pace(s, now), go, mission,
  ];
  for (const f of [() => waiting(s), () => first(s), ...row, ...end]) {
    let x = null;
    try { x = f(); } catch { x = null; }
    if (x && (WAITING.includes(x.id) || !(skip.includes(x.id) || skip.includes(x.key)))) return x;
  }
  return step('draft', '드래프트', '새 팀 만들기', placeOf(s, 'draft'));
}

/** A match on 보통 for the 베스트 VII, once it has won: there is a 보통 티켓, the ground is open, and the chance is fair. */
function level(save, now) {
  const t = statOf(save, 'w') && TK.canPlay(save, 1) ? G.bestXITeam(save) : null;
  const x = t ? groundsFor(save, t, now).filter((r) => r.kind === 's').map((r) => ({ id: r.def.id, win: G.teamOdds(save, G.atLevel(r.def, 1), t).win })).sort((a, b) => b.win - a.win)[0] : null;
  return x && x.win >= FAIR ? step('level', '난이도 보통에 도전', `이기면 상금 ${TK.T.prize[1]}배`, placeOf(save, 'stadium', { at: t.at, id: x.id }), { odds: x.win, ground: x.id }) : null;
}

/** One kind of step alone, for the lobby's line for newcomers (next-line.js): 'match' (the team just drafted, else the 베스트 VII) | 'pack' | 'cup' | 'practice' | 'card' | 'level'; null when there is none now. */
export function stepOf(save, now, id) {
  const f = { match: () => team(save, now) || xi(save, now), pack: () => pack(save, now), cup: () => cup(save, now), practice: () => practice(save), card: () => card(save), level: () => level(save, now) }[id];
  try { return isObj(save) && f ? f() : null; } catch { return null; }
}

/**
 * All a result screen needs in one call: { facts (match-facts.js matchFacts), news (what the match reached: res.goals), step (nextStep), later (after the last match
 * the 베스트 VII has today: tomorrow(), else null) }. The stored match and `res` stay as they are.
 */
export function afterMatch(save, res, now) {
  const over = !!outcomeOf(res) && isObj(res.team) && res.team.at === G.BESTXI_AT && !TK.canPlay(save, 0);
  return { facts: matchFacts(res), news: isObj(res) && Array.isArray(res.goals) ? res.goals : [], step: nextStep(save, now, { res }), later: over ? tomorrow(save, now) : null };
}
