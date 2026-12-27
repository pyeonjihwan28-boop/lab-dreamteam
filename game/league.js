// league.js - the 경기장 리그 rules (SPEC 3.19, DEC-0016; the user's decisions of 2026-12-19).
// No DOM. Imports data.js, logic.js, sim.js and league-data.js (the tables and the save schema); nothing
// imports this module but the screens (stadium.js, app.js, meta.js, draft.js).
//
// One 출전 per finished draft: a team that is still in save.history (found by its `at`) plays once - one
// stadium match, one 스페셜 경기장 match, or one 토너먼트 run of up to three rounds - and is then marked in
// save.league.used. The team plays with the player's 강화 stars for each card (like the 베스트 VII), so its
// 경기력 may pass 99. Opponents are the real labs' squads, scaled to the stadium's strength.
// Every function that changes the game settles the whole result in the save BEFORE it returns (fee,
// prize, 트로피, league, log): the screen commits first and only then shows the match, so closing or
// reloading the page can never undo a loss.

import { LAB, FORMATIONS, buildDB, hashStr, mulberry32, OVR_MAX } from './data.js';
import * as L from './logic.js';
import * as TK from './tickets.js';
import { dreamTeam, squadTeam, simulateMatch, strength, matchOdds } from './sim.js';
import { BESTXI_HALF, LEAGUES, LEAGUE_MAX, RELEGATION_SHARE, PROMO_SHIELD, STADIUMS, SPECIALS, SPECIAL_DAYS, CUPS, CUP_ROUNDS, CUP_REFRESH_SHARE, LOG_MAX, USED_MAX, newLeague, PACK_SLOTS, PACK_WAIT_MIN, ONLINE, duelDef, onlineDef, DUEL, ONLINE_SEATS, WIN_CURVES, WIN_CURVE_FROM, OPP_FORM, RIVAL_FROM, RIVAL_FOLLOW, REC_WINS, CUP_DAY_STEP, OPP_1221, SEASON, SEASON_LOG_MAX, DAYS_KEPT, trophyText, trophyChange, LEVEL_STEP, LEVEL_KEEP, LEVEL_TOP_STEP, LEVEL_NAMES, levelNo } from './league-data.js';

const DB = buildDB();
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const hasOwn = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const NUM_KO = new Intl.NumberFormat('ko-KR');
const fmt = (n) => NUM_KO.format(Number.isFinite(Number(n)) ? Number(n) : 0);

function rand(rng) {
  let x;
  try { x = Number((typeof rng === 'function' ? rng : Math.random)()); } catch { x = NaN; }
  if (!Number.isFinite(x) || x < 0) x = 0;
  if (x >= 1) x = 1 - 1e-12;
  return x;
}
const newSeed = (rng) => Math.floor(rand(rng) * 4294967296) >>> 0;
function toDate(now) {
  if (now instanceof Date && Number.isFinite(now.getTime())) return now;
  if (typeof now === 'number' && Number.isFinite(now)) return new Date(now);
  return new Date();
}

/** save.league, created in place for a hand-made or older in-memory save. */
function lg(save) {
  if (!isObj(save.league)) save.league = newLeague();
  const g = save.league;
  if (!isObj(g.stat)) g.stat = newLeague().stat;
  if (!Array.isArray(g.used)) g.used = [];
  if (!Array.isArray(g.log)) g.log = [];
  if (!isObj(g.cups)) g.cups = {};
  if (!Array.isArray(g.packs)) g.packs = [];
  if (!isObj(g.pk)) g.pk = null;
  if (!isObj(g.on)) g.on = null;
  return g;
}
const leagueDef = (lv) => LEAGUES[Math.max(1, Math.min(LEAGUE_MAX, Math.trunc(Number(lv)) || 1)) - 1];
/** The 트로피 line under which league `lv` is lost (null in the 루키 리그). */
export function relegationLine(lv) {
  const d = leagueDef(lv);
  return d.lv > 1 ? Math.floor(d.min * RELEGATION_SHARE) : null;
}

// ---------------------------------------------------------------------------
// League state
// ---------------------------------------------------------------------------

/**
 * { lv, id, name, en, trophies, peak, shield, next: { lv, name, min } | null, toNext, relegAt, progress }
 * toNext = 트로피 still needed for the next league (0 in the 레전드 리그); relegAt = the line under which this
 * league is lost (null in the 루키 리그); progress 0..1 = the way from this league's start to the next one.
 */
export function leagueInfo(save) {
  const g = isObj(save) && isObj(save.league) ? save.league : newLeague();
  const d = leagueDef(g.lv);
  const tr = Math.max(0, Math.trunc(Number(g.tr)) || 0);
  const nx = d.lv < LEAGUE_MAX ? LEAGUES[d.lv] : null;
  const span = nx ? nx.min - d.min : 1;
  return {
    lv: d.lv, id: d.id, name: d.name, en: d.en, trophies: tr,
    peak: Math.max(d.lv, Math.min(LEAGUE_MAX, Math.trunc(Number(g.peak)) || d.lv)),
    shield: Math.max(0, Math.min(PROMO_SHIELD, Math.trunc(Number(g.shield)) || 0)),
    next: nx ? { lv: nx.lv, name: nx.name, min: nx.min } : null,
    toNext: nx ? Math.max(0, nx.min - tr) : 0,
    relegAt: relegationLine(d.lv),
    progress: nx ? Math.max(0, Math.min(1, (tr - d.min) / span)) : 1,
  };
}

/** Promotions after a gain: every league whose `min` the 트로피 now reach. Returns the leagues gained. */
function promote(g) {
  let up = 0;
  while (g.lv < LEAGUE_MAX && g.tr >= LEAGUES[g.lv].min) {
    g.lv += 1;
    up += 1;
  }
  if (up) {
    g.shield = PROMO_SHIELD;
    g.stat.up += up;
    g.peak = Math.max(g.peak | 0, g.lv);
  }
  return up;
}

/**
 * 트로피 that came from outside a match (a gift of the game's owner, logic.takeGifts): the leagues they reach are
 * gained now, as after a win. Returns how many leagues up.
 */
export function promoteNow(save) {
  if (!isObj(save)) return 0;
  const g = lg(save);
  g.tr = Math.max(0, Math.trunc(Number(g.tr)) || 0);
  g.lv = Math.max(1, Math.min(LEAGUE_MAX, Math.trunc(Number(g.lv)) || 1));
  const up = promote(g);
  L.writeNote(save);
  return up;
}

// ---------------------------------------------------------------------------
// 레전드 시즌 (league-data.js SEASON; 2026-12-22): one calendar month in Korean time, whatever clock zone the device
// has. save.league.sn = { s, n, top, best, log, u } (league-data.js normSeason) from the first match in the 레전드 리그 on.
// syncSeason closes a season that is over (the screens call it, and every match before it is booked); noteSeason counts
// a match.
// ---------------------------------------------------------------------------

const KST_MS = 9 * 3600000;
/** The Korean month a clock shows: year x 12 + month (0..11). */
function monthNo(now) {
  const d = new Date(toDate(now).getTime() + KST_MS);
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}
/** The season of a moment: its month, never before the first one. */
export const seasonNo = (now) => Math.max(SEASON.first, monthNo(now));
/** "1월 시즌" (with `year`: "2027년 1월"). */
export const seasonName = (no, year = false) => (year ? `${Math.floor(no / 12)}년 ${(no % 12) + 1}월` : `${(no % 12) + 1}월 시즌`);
const legendLine = () => LEAGUES[LEAGUE_MAX - 1].min;
const overLine = (g) => Math.max(0, (Math.trunc(Number(g.tr)) || 0) - legendLine());
/** The 트로피 a season that counted leaves of `tr`: SEASON.keep of what stands above the 레전드 line, never less than the line. */
export const afterSeason = (tr) => Math.min(tr, legendLine() + Math.floor(Math.max(0, tr - legendLine()) * SEASON.keep));
/** The rank { r, name, min } that `top` 트로피 above the line give. */
export function seasonRank(top) {
  let out = SEASON.ranks[0];
  for (const k of SEASON.ranks) if ((Number(top) || 0) >= k.min) out = k;
  return out;
}

/**
 * Closes the season in the save when it is over: its rank goes into the log and, of the 트로피 above the 레전드 line,
 * SEASON.keep stays (afterSeason). Once, however long the player was away: the months between do not count. A month with
 * fewer than SEASON.least matches leaves no trace. { no, name, rank, top, cut } of the closed one (cut = the 트로피 it took), or null.
 *
 * A clock that is wrong for a moment costs nothing. One that has lost its time (an empty battery: a year before the game)
 * says nothing at all. One that had run ahead closed a season too early: that close is taken back (sn.u is what it did)
 * as long as the month after it does not count yet, or lies more than a month ahead.
 */
export function syncSeason(save, now) {
  const g = isObj(save) && isObj(save.league) ? save.league : null;
  const sn = g && isObj(g.sn) ? g.sn : null;
  if (!sn) return null;
  const cur = seasonNo(now);
  if (sn.s === cur) return null;
  if (sn.s > cur) {
    if (monthNo(now) < SEASON.first - 1) return null;
    const u = sn.u, far = sn.s > cur + 1;
    if (isObj(u) && cur >= u.s && (far || sn.n < SEASON.least)) {
      g.tr = Math.max(0, Math.trunc(Number(g.tr)) || 0) + u.cut;
      sn.s = u.s; sn.n += u.n; sn.top = Math.max(sn.top, u.top);
      sn.log = sn.log.filter((e) => e.s !== u.s);
      delete sn.u;
      L.writeNote(save);
      return syncSeason(save, now);
    }
    if (far) { sn.s = cur; sn.n = 0; sn.top = 0; delete sn.u; }   // counted anew from here; nothing is halved for it
    return null;
  }
  const no = sn.s, played = (Number(sn.n) || 0) >= SEASON.least, top = Math.max(0, Number(sn.top) || 0), rank = seasonRank(top);
  let cut = 0;
  if (played) {
    if (!Array.isArray(sn.log)) sn.log = [];
    const same = sn.log.find((e) => isObj(e) && e.s === no);
    if (same) { same.top = Math.max(Number(same.top) || 0, top); same.r = Math.max(same.r | 0, rank.r); } else sn.log.unshift({ s: no, r: rank.r, top });
    if (sn.log.length > SEASON_LOG_MAX) sn.log.length = SEASON_LOG_MAX;
    sn.best = Math.max(sn.best | 0, rank.r);
    const left = afterSeason(g.tr);
    cut = g.tr - left;
    sn.u = { s: no, n: sn.n, top, cut };
    g.tr = left;
  }
  sn.s = cur;
  sn.n = 0;
  sn.top = 0;
  L.writeNote(save);
  return played ? { no, name: seasonName(no), rank, top, cut } : null;
}
/** The one line that tells of it (a toast, or the result of the match that found the month over). */
export const seasonEndText = (e) => `${e.name} 끝 · ${e.rank.name}${e.cut > 0 ? ' · 넘은 트로피는 절반으로' : ''}`;

/** Counts a booked match in the 레전드 리그 for the season: the rank it newly reached, or null (none before SEASON.least matches). */
function noteSeason(save, now) {
  const g = lg(save);
  if (g.lv < LEAGUE_MAX) return null;
  if (!isObj(g.sn)) g.sn = { s: seasonNo(now), n: 0, top: 0, best: 0, log: [] };
  const sn = g.sn, was = (sn.n | 0) >= SEASON.least ? seasonRank(sn.top).r : 0;
  sn.n = (sn.n | 0) + 1;
  sn.top = Math.max(Number(sn.top) || 0, overLine(g));
  if (sn.n < SEASON.least) return null;
  const rank = seasonRank(sn.top);
  sn.best = Math.max(sn.best | 0, rank.r);
  return rank.r > was ? { r: rank.r, name: rank.name } : null;
}

/**
 * The season for the screens of a player in the 레전드 리그 (null in a lower one):
 * { no, name, played, more (matches until the season counts, 0 = it does), top (the most above the line this season, or what
 *   stands there now), rank { r, name }, next { r, name, min } | null, toNext, progress 0..1 (to the next rank), end ("1월 31일"),
 *   msLeft, best (the highest rank ever, 0 = none), record (the most above the line in a season that is over), log: [{ no, name, rank, top }] }.
 */
export function seasonInfo(save, now) {
  const g = isObj(save) && isObj(save.league) ? save.league : null;
  if (!g || (Math.trunc(Number(g.lv)) || 1) < LEAGUE_MAX) return null;
  const no = seasonNo(now), sn = isObj(g.sn) ? g.sn : null;
  const played = !!sn && sn.s >= no && (sn.n | 0) > 0;
  const top = Math.max(overLine(g), played ? Number(sn.top) || 0 : 0);
  const rank = seasonRank(top), next = SEASON.ranks[rank.r] || null;
  const endsAt = Date.UTC(Math.floor((no + 1) / 12), (no + 1) % 12, 1) - KST_MS;
  const last = new Date(endsAt + KST_MS - 86400000);
  const log = seasonLog(save);
  return {
    no, name: seasonName(no), played, more: Math.max(0, SEASON.least - (played ? sn.n : 0)), top, rank: { r: rank.r, name: rank.name }, next: next ? { ...next } : null,
    toNext: next ? next.min - top : 0, progress: next ? (top - rank.min) / (next.min - rank.min) : 1,
    end: `${last.getUTCMonth() + 1}월 ${last.getUTCDate()}일`, msLeft: Math.max(0, endsAt - toDate(now).getTime()),
    best: sn ? sn.best | 0 : 0, record: Math.max(0, ...log.map((e) => e.top)), log,
  };
}
/** The season this save's 트로피 above the line are halved for when it is over, or 0 (profile.js: others see it before its owner is back). */
export function seasonDue(save) {
  const g = isObj(save) && isObj(save.league) ? save.league : null;
  const sn = g && g.lv === LEAGUE_MAX && isObj(g.sn) ? g.sn : null;
  return sn && sn.n >= SEASON.least && overLine(g) > 0 ? sn.s : 0;
}
/** The seasons that are over, newest first: [{ no, name ("2027년 1월"), rank, top }]. */
export function seasonLog(save) {
  const sn = isObj(save) && isObj(save.league) && isObj(save.league.sn) ? save.league.sn : null;
  const R = SEASON.ranks;
  return (sn && Array.isArray(sn.log) ? sn.log : []).filter(isObj).map((e) => ({ no: e.s, name: seasonName(e.s, true), rank: R[Math.max(1, Math.min(R.length, e.r | 0)) - 1].name, top: Number(e.top) || 0 }));
}

// ---------------------------------------------------------------------------
// Teams: the finished drafts that may still play
// ---------------------------------------------------------------------------

const pad2 = (n) => String(n).padStart(2, '0');
function whenText(at) {
  const d = new Date(at);
  if (!at || !Number.isFinite(d.getTime())) return '';
  return `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
function validIds(ids) {
  return Array.isArray(ids) && ids.length === 7 && ids.every((id) => typeof id === 'string' && hasOwn(DB.byId, id));
}

/**
 * Finished teams still on record, newest first: [{ at, formation, ids, rating, power, used, label }].
 * rating = the draft's own rating; power = its 경기력 with the player's stars (teamPower); used = it has
 * already played its 출전. Only these teams can play (a team that left the history cannot).
 */
export function finishedTeams(save) {
  const out = [];
  if (!isObj(save)) return out;
  const g = lg(save);
  const seen = new Set();
  const hist = Array.isArray(save.history) ? save.history : [];
  hist.forEach((h, i) => {
    if (!isObj(h) || !validIds(h.ids)) return;
    const at = Number(h.at) || 0;
    if (seen.has(at)) return;
    seen.add(at);
    const rating = Number(h.rating) || 0;
    out.push({
      at, formation: h.formation, ids: h.ids.slice(), rating,
      power: teamPower(save, h.formation, h.ids).power,
      used: g.used.includes(at),
      label: `${i === 0 ? '방금 뽑은 팀' : `${whenText(at) || '지난'} 드래프트`} · 평점 ${rating}`,
    });
  });
  return out;
}

// The 베스트 XI plays too (the user's request of 2026-12-20: "요거 베스트 XI도 되게", "단 보상은 반으로 줄어듬"):
// any number of times, for half of what a win gives (prize coins, 트로피, a cup's milestones and prize counts).
// A loss costs what it always costs, and a won stadium match still brings its one 승리 팩.
/** The 베스트 VII's `at` among the teams that can play: never a drafted team's (those are times). */
export const BESTXI_AT = -1;
/** Half of a prize, rounded up (a prize of 0 stays 0). */
export function halfPrize(n) {
  const v = Math.max(0, Number(n) || 0);
  return BESTXI_HALF ? Math.ceil(v / 2) : v;   // in full since 2026-12-21 (league-data.js BESTXI_HALF)
}
/** Whether the 베스트 VII still plays for half (league-data.js BESTXI_HALF; only the tests of the first rules). */
export const BESTXI_HALVES = BESTXI_HALF;
/** Half of a prize count, at least one. */
const halfCount = (n) => (BESTXI_HALF ? Math.max(1, Math.floor((Number(n) || 0) / 2)) : n);

/** The 베스트 VII as a team that can play: { at: BESTXI_AT, formation, ids, rating, power, used: false, bestxi: true, label } or null. */
export function bestXITeam(save) {
  let v = null;
  try { v = isObj(save) ? L.bestXIView(save) : null; } catch { v = null; }
  if (!v || !validIds(v.slots)) return null;
  const rating = Number(v.stats && v.stats.rating) || 0;
  return {
    at: BESTXI_AT, formation: v.formation, ids: v.slots.slice(), rating,
    power: teamPower(save, v.formation, v.slots).power, used: false, bestxi: true, label: `베스트 VII · 평점 ${rating}`,
  };
}

/** Every team that can play now: the drafted teams that have not played yet (newest first), then the 베스트 VII. */
export function entryTeams(save) {
  const out = finishedTeams(save).filter((t) => !t.used);
  const bx = bestXITeam(save);
  if (bx) out.push(bx);
  return out;
}

/** The newest finished team that has not played yet, or null. */
export function openTeam(save) {
  return finishedTeams(save).find((t) => !t.used) || null;
}
/** How many finished teams may still play. */
export function openTeamCount(save) {
  return finishedTeams(save).filter((t) => !t.used).length;
}

/** GK + the 4 strongest others (the 5 대 5 twist), in squad order. */
function fiveOf(players) {
  const gk = players.find((p) => p.pos === 'GK') || null;
  const rest = players.filter((p) => p !== gk).map((p, i) => ({ p, i }))
    .sort((a, b) => (b.p.ovr - a.p.ovr) || (a.i - b.i)).slice(0, gk ? 4 : 5).map((x) => x.p);
  return players.filter((p) => p === gk || rest.includes(p));
}
const meanOvr = (players) => (players.length ? players.reduce((s, p) => s + p.ovr, 0) / players.length : 0);

/**
 * The team as it plays: { team (for sim.simulateMatch), power, chemBonus, stars: [7 levels], boosts }.
 * Each card plays with OVR + the chemistry bonus (cap 99) + its 강화 stars' bonus (no cap). twist 'chem2'
 * doubles the chemistry bonus; 'five' fields the goalkeeper and the 4 strongest others. power = the
 * rounded mean OVR of the players who play.
 */
export function teamPower(save, formation, ids, twist = '') {
  const ts = L.teamStats(formation, ids);
  const chemBonus = ts.chemBonus * (twist === 'chem2' ? 2 : 1);
  // stars once per card id: the first slot holds the 강화한 card, a repeat is a plain copy (logic.slotStars)
  const stars = L.slotStars(save, ids);
  const boosts = ids.map((id, i) => stars[i] * L.enhGain(id));
  const team = dreamTeam(ids, DB, { chemBonus, boosts });
  if (twist === 'five') team.players = fiveOf(team.players);
  return { team, power: Math.round(meanOvr(team.players)), chemBonus, stars, boosts };
}

/** The opponent: a lab squad chosen by the seed, shifted so its mean OVR is `target`. */
/**
 * 강화한 상대 (2026-12-21, the user's "리그에도 상대에강화선수 잇게"): the players of a league opponent show 강화 stars
 * like the player's own cards. A lab squad is lifted to the stadium's strength by some OVR; that lift reads as
 * stars - as many as it takes at the card's own gain per star - up to RIVAL_STARS of the stadium's league, and up
 * to five when the opponent was raised to keep up with a strong team (oppFor). The OVR is the same either way.
 */
export const RIVAL_STARS = Object.freeze({ 1: 0, 2: 1, 3: 2, 4: 3, 5: 4 });
export function rivalStars(lift, cardId, lv, raised = false) {
  const cap = raised ? 5 : RIVAL_STARS[lv] || 0;
  const k = Math.round(Number(lift) || 0);
  if (!cap || k <= 0) return 0;
  const g = L.enhGain(cardId) || 1;
  return Math.max(1, Math.min(cap, Math.round(k / g)));
}
function opponent(rng, target, twist, lv = 0, raised = false, form = true) {
  const squad = DB.squads[Math.min(DB.squads.length - 1, Math.floor(rng() * DB.squads.length))];
  // 상대의 그날 전력 (2026-12-22; the owner's "조금씩 달라지게"): every opponent stands up to OPP_FORM above or below the
  // strength of its stadium, drawn with the match. How goals fall stays as it is (sim.goalsFor): who wins follows the
  // two strengths, and the opponent's is not the same every time. (Not a whole number, so that a strength between two
  // points comes out right on average.)
  const day = form && OPP_FORM ? (rng() - 0.5) * 2 * OPP_FORM : 0;
  const lift = Math.round(target + day - squad.strength);
  const team = squadTeam(squad.id, DB, { shift: lift });
  for (const p of team.players) {
    const st = rivalStars(lift, p.id, lv, raised);
    if (st > 0) p.stars = st;
  }
  if (twist === 'five') team.players = fiveOf(team.players);
  return { team, squad: squad.id, lab: squad.lab, short: LAB[squad.lab].short, label: squad.label, power: Math.round(meanOvr(team.players)) };
}

// ---------------------------------------------------------------------------
// Stadiums and specials
// ---------------------------------------------------------------------------

function bestXIRating(save) {
  try {
    const v = L.bestXIView(save);
    return v ? v.stats.rating : 0;
  } catch { return 0; }
}

/** Why a stadium / special / cup is closed for this save ('' = open). */
export function lockText(save, def) {
  const g = lg(save);
  if (g.lv < def.lv) return `${leagueDef(def.lv).name}부터 열려요`;
  if (def.bx > 0) {
    const r = bestXIRating(save);
    if (r < def.bx) return `베스트 VII 평점 ${def.bx}부터 열려요 (지금 ${r})`;
  }
  return '';
}

/** The local day number (days since 1970-01-01 of the LOCAL calendar date) and the local date parts. */
function localDay(now) {
  const d = toDate(now);
  return { n: Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000), y: d.getFullYear(), m: d.getMonth(), d: d.getDate() };
}

/**
 * The 스페셜 경기장 open now: { def, endsAt (ms, the local midnight it closes), msLeft, next (the def after it) }.
 * They rotate by the local date, SPECIAL_DAYS days each, in SPECIALS order.
 */
export function currentSpecial(now) {
  const t = toDate(now);
  const day = localDay(t);
  const w = Math.floor(day.n / SPECIAL_DAYS);
  const idx = ((w % SPECIALS.length) + SPECIALS.length) % SPECIALS.length;
  const left = SPECIAL_DAYS - (((day.n % SPECIAL_DAYS) + SPECIAL_DAYS) % SPECIAL_DAYS);
  const endsAt = new Date(day.y, day.m, day.d + left).getTime();
  return { def: SPECIALS[idx], endsAt, msLeft: Math.max(0, endsAt - t.getTime()), next: SPECIALS[(idx + 1) % SPECIALS.length] };
}

/**
 * The two largest units of 일 / 시간 / 분 / 초 (the user's "일, 시간, 분, 초 순으로 ... 2개 단위로", 2026-12-20):
 * "1일 6시간" · "6시간 10분" · "9분 30초" · "45초". A second unit of 0 is left out ("2시간", "10분").
 */
export function countdownText(ms) {
  const s = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  const two = (a, au, b, bu) => (b > 0 ? `${a}${au} ${b}${bu}` : `${a}${au}`);
  if (d > 0) return two(d, '일', h, '시간');
  if (h > 0) return two(h, '시간', m, '분');
  if (m > 0) return two(m, '분', ss, '초');
  return `${ss}초`;
}

/**
 * The 베스트 XI's entry fee: half, like its prize (the user's "베스트 XI 출전시 보상을 절반으로 하면 남는게 없는 문제",
 * 2026-12-20: a prize is twice the fee, so half a prize for a whole fee left nothing after a win). What a loss
 * takes follows it: half the fee in coins and in 트로피.
 */
export const feeOf = (def, half = false) => (half ? halfPrize(def.fee) : def.fee);

/** The 트로피 a loss there takes: the fee's worth (league-data.js tuneMatch). */
const loseOf = (def, half = false) => (half ? halfPrize(def.lose) : def.lose);

/** What entering costs right now: the lowest stadium is free for a player who cannot pay it (no dead end). */
function feeNow(save, def, half = false) {
  const coins = Math.max(0, Number(save.coins) || 0);
  const fee = feeOf(def, half);
  if (def.id === STADIUMS[0].id && coins < fee) return 0;
  return fee;
}

function statusOf(save, def, half = false) {
  const lock = lockText(save, def);
  const fee = feeNow(save, def, half);
  const coins = Math.max(0, Number(save.coins) || 0);
  return { open: !lock, lockText: lock, fee, free: fee === 0, canPay: coins >= fee };
}

/**
 * What a loss at a stadium / special would take now (settleStadium books the same): { trophies, down }. trophies = the
 * whole fee's worth or as many as there are, also when the entry is free; down = the league it would drop to, or null.
 */
export function lossAt(save, id, half = false) {
  const g = lg(save);
  const def = STADIUMS.find((d) => d.id === id) || SPECIALS.find((d) => d.id === id) || null;
  if (!def) return { trophies: 0, down: null };
  const tr = Math.max(0, Number(g.tr) || 0);
  const trophies = Math.min(tr, loseOf(def, half));
  const line = relegationLine(g.lv);
  const down = !(g.shield > 0) && line !== null && tr - trophies < line ? leagueDef(g.lv - 1) : null;
  return { trophies, down };
}

/** Every stadium with its state: [{ ...def, open, lockText, fee (now), free, canPay }]. */
export function stadiumList(save, half = false) {
  return STADIUMS.map((def) => ({ ...def, ...statusOf(save, def, half), fee: feeNow(save, def, half), baseFee: feeOf(def, half) }));
}

/** The special open now with its state and countdown: { ...def, open, lockText, fee, canPay, endsAt, msLeft, left, next }. */
export function specialNow(save, now, half = false) {
  const cur = currentSpecial(now);
  return { ...cur.def, ...statusOf(save, cur.def, half), baseFee: feeOf(cur.def, half), endsAt: cur.endsAt, msLeft: cur.msLeft, left: countdownText(cur.msLeft), next: cur.next };
}

/** What a day book (save.league.bxd / cd, league-data.js normDays) holds for a date. */
const dayOf = (book, d) => (!isObj(book) ? undefined : book.d === d ? book.n : isObj(book.h) ? book.h[d] : undefined);
/** The book opened at date `d`. The other dates stay in it, so a clock moved to and fro starts no day anew (2026-12-22). */
function turnDay(book, d, empty) {
  if (isObj(book) && book.d === d) return book;
  const h = isObj(book) ? { ...(isObj(book.h) ? book.h : {}), [book.d]: book.n } : {};
  const n = d in h ? h[d] : empty;
  delete h[d];
  const keep = Object.keys(h).sort().slice(-DAYS_KEPT);
  return keep.length ? { d, n, h: Object.fromEntries(keep.map((k) => [k, h[k]])) } : { d, n };
}

/**
 * 티켓 (tickets.js; they took the place of the 베스트 VII's fifty matches a day on 2026-12-27): a match of the 베스트 VII at a stadium or a special costs one of
 * its 난이도. noTicket = what is said when there is none left of a kind.
 */
export const noTicket = (kind) => `${TK.NAME[kind]}이 없어요`;
/** A match is over and goes into the count: the 드래프트 티켓 it brings while there are few of them, or null. */
function booked(save) {
  lg(save).stat.p += 1;
  return TK.played(save);
}

function findTeam(save, at) {
  const n = Number(at);
  if (n === BESTXI_AT) return bestXITeam(save);
  return Number.isFinite(n) ? finishedTeams(save).find((t) => t.at === n) || null : null;
}
function markUsed(g, at) {
  if (!g.used.includes(at)) g.used.unshift(at);
  if (g.used.length > USED_MAX) g.used.length = USED_MAX;
}
function pushLog(g, row) {
  g.log.unshift(row);
  if (g.log.length > LOG_MAX) g.log.length = LOG_MAX;
}
function addCoins(save, n) {
  save.coins = Math.min(1e9, Math.max(0, (Number(save.coins) || 0) + n));
}
function earned(save, n) {
  if (!isObj(save.stats)) save.stats = {};
  save.stats.coinsEarned = (Number(save.stats.coinsEarned) || 0) + Math.max(0, n);
}
const publicMatch = (m) => ({ gf: m.goals.DT, ga: m.goals.OP, pk: m.pk ? [m.pk.DT, m.pk.OP] : null, winner: m.winner, scorers: m.scorers, mom: m.mom });

/** What a kick-off at a stadium / special asks for, with nothing changed: { ok: true, kind, def (on the level v), v, t (the team), half, fee } or the refusal. */
function stadiumEntry(save, at, id, now, level = 0) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  if (waits(save)) return { ok: false, reason: waits(save) };
  let kind = 's';
  let def = STADIUMS.find((s) => s.id === id) || null;
  if (!def) {
    const sp = SPECIALS.find((s) => s.id === id) || null;
    if (!sp) return { ok: false, reason: '없는 경기장이에요' };
    if (currentSpecial(now).def.id !== sp.id) return { ok: false, reason: '지금 열린 스페셜 경기장이 아니에요' };
    def = sp;
    kind = 'x';
  }
  const t = findTeam(save, at);
  if (!t) return { ok: false, reason: '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' };
  if (t.used) return { ok: false, reason: '이 팀은 이미 출전했어요' };
  const half = !!t.bestxi;
  const st = statusOf(save, def, half);
  if (!st.open) return { ok: false, reason: st.lockText };
  const v = levelNo(level), ticket = half ? TK.kindOf(v) : '';
  if (ticket && !TK.canPlay(save, v)) return { ok: false, reason: noTicket(ticket), ticket };
  if (!st.canPay) return { ok: false, reason: '코인이 부족해요' };
  return { ok: true, kind, def: atLevel(def, v), v, t, half, fee: st.fee };
}

/**
 * One match at a stadium ('s1'..'s9') or at the special open now ('x1'..'x4') with the finished team `at`
 * (BESTXI_AT = the 베스트 VII: it is not used up, and a win gives half the prize coins and half the 트로피; `half` says so).
 * level = the 난이도 (atLevel: 0 쉬움, 1 보통, 2 어려움); the result's `v` says it.
 * Refusals { ok: false, reason }: '없는 경기장이에요' · '지금 열린 스페셜 경기장이 아니에요' · '출전할 팀이 없어요. 드래프트를
 * 먼저 마쳐 주세요' · '이 팀은 이미 출전했어요' · the lock text · '코인이 부족해요'. Nothing changes on a refusal.
 * Else the whole result is settled in the save and returned:
 * { ok: true, kind: 's' | 'x', def, twist, team: { at, formation, ids, power, stars }, opp: { squad, lab, short, label, power, players },
 *   match: { gf, ga, pk, winner, scorers, mom }, result: 'W' | 'D' | 'L', fee, coins (net change), trophies (change),
 *   before, after (leagueInfo), promoted (leagues gained), relegated (boolean), shieldUsed (a loss the shield covered),
 *   season (the season rank it reached), seasonEnd (syncSeason: the season that was over when it was booked) }
 */
export function playStadium(save, at, id, rng = Math.random, now, level = 0) {
  const e = stadiumEntry(save, at, id, now, level);
  if (!e.ok) return e;
  const g = lg(save), { kind, def, v, t, half, fee } = e;
  if (half) TK.pay(save, TK.kindOf(v)); // the match is played from here on (a shootout too)

  const seed = newSeed(rng);
  const c = stadiumCtx(save, def, t.formation, t.ids, seed);
  if ((def.twist || '') === 'nodraw' && c.m.pk) {
    // level after normal time where a winner is needed: the player takes the shootout (the user's request of
    // 2026-12-20). The fee is paid and the team used NOW, so leaving the page cannot take the match back.
    addCoins(save, -fee);
    if (!half) markUsed(g, t.at);
    g.pk = { k: kind, id: def.id, at: half ? 0 : t.at, formation: t.formation, ids: t.ids.slice(), seed, opp: c.opp.squad, gf: c.m.goals.DT, ga: c.m.goals.OP, fee, my: [], op: [] };
    if (half) g.pk.bx = true;
    if (v) g.pk.v = v;
    if (OPP_FORM) g.pk.fm = 1; // the opponent was drawn with its form (opponent): the rebuilt match draws it too
    return pendingMatch(save);
  }
  const result = c.m.winner === 'DT' ? 'W' : c.m.winner === 'OP' ? 'L' : 'D';
  return settleStadium(save, { def, kind, at: t.at, formation: t.formation, ids: t.ids, half, v, fee, feePaid: false, result, match: publicMatch(c.m), mine: c.mine, opp: c.opp }, now);
}

/**
 * 따라오는 상대. First built on 2026-12-21 (the user's "어느순간부터 레전드 리그까지 가는게 너무 쉬워지는 문제"), switched off the same
 * day when the user set the 추천 오버롤 (75 ... 115) himself, and back since 2026-12-22 in a softer form (his "고점에
 * 도달하기 너무 쉬워 어느 순간부터"): up to the 추천 오버롤 a team meets the listed strength, as before. Above it, from the 주전
 * 리그's stadiums up, the opponent takes back RIVAL_FOLLOW of the lead. So a better team still wins a little more often,
 * never nearly every time, and goes on to the next stadium for the bigger prize. Tournaments follow the same rule.
 *
 * What it follows is what the team is worth on the pitch (`worth`), not the mean of its cards: a star in goal and one in
 * attack move a match differently, and in 5 대 5 only five play. So its chance hangs on its worth alone, and every star
 * raises both (tests/league-balance.test.js). oppFor / cupOppFor say it for a typical team of a 경기력, targetFor /
 * cupTargets for the very team.
 */
const raiseFor = (rec, power) => Math.max(0, (Number(power) || 0) - rec) * RIVAL_FOLLOW;
/** The 경기력 of the typical team (WIN_CURVES) that wins as often as this one against opponents around `target`. */
function worth(team, target, twist) {
  const o = oddsAgainst(team, target, twist);
  const w = 100 * (twist === 'nodraw' ? o.win + o.draw / 2 : o.win);
  const c = WIN_CURVES[curveKind(twist)].win;
  let i = 1;
  while (i < c.length - 1 && c[i] < w) i += 1;
  return target + WIN_CURVE_FROM + i - 1 + Math.max(0, Math.min(1, (w - c[i - 1]) / ((c[i] - c[i - 1]) || 1)));
}
/** The strength that keeps up with this team from `rec` on, `base` up to there (each step comes about ten times nearer). */
function chase(team, base, rec, twist = '') {
  const s = strength(team);
  let t = base + raiseFor(rec, (s.atk + s.def) / 2);
  for (let k = 0; k < 4; k++) t = base + raiseFor(rec, worth(team, t, twist));
  return t;
}
const follows = (def) => def.lv >= RIVAL_FROM && !def.still;
/**
 * 난이도 (2026-12-27, the owner's "경기장 1 보통은 경기장 2랑 난이도 같게 그리고 어려움은 경기장 3", "난이도별로 차이 많이 크게"): 0 쉬움 = the ground as it is,
 * 1 보통 = as the next stadium, 2 어려움 = as the one after that. Because the opponents follow a strong team, the next stadium is hardly harder for it:
 * at least LEVEL_KEEP of the step to the level below stays for every team. Above the last stadium (no team is stronger than 117) the row goes on in steps of LEVEL_TOP_STEP.
 * `like` = the ground whose strength it has, `below` = the level under it; fee, name, twist and what a loss takes stay the ground's own,
 * a win pays more (prizeAt). 쉬움 is the very same object.
 */
/** What a win pays on a level: coins and 트로피 of the ground times the one row in tickets.js (T.prize); 쉬움 as ever. */
const prizeAt = (n, k) => Math.round((Number(n) || 0) * (TK.T.prize[k] || 1));
const offersAt = (list, k) => (k > 0 ? list.map((o) => ({ ...o, mile: prizeAt(o.mile, k), gain: prizeAt(o.mile, k) - prizeAt(o.mile - o.gain, k) })) : list);
export function atLevel(def, k = 0) {
  if (!def || !(k > 0)) return def;
  const top = STADIUMS[STADIUMS.length - 1].opp, up = LEVEL_STEP * k, i = STADIUMS.findIndex((d) => d.id === def.id);
  const lift = (o) => { const to = o + up, over = Math.max(0, to - Math.max(top, o)); return to - over + (over * LEVEL_TOP_STEP) / LEVEL_STEP; };
  const n = i >= 0 && STADIUMS[i + k] ? STADIUMS[i + k] : { lv: i >= 0 ? LEAGUE_MAX : def.lv, opp: Array.isArray(def.opp) ? def.opp.map(lift) : i >= 0 ? top + LEVEL_TOP_STEP * (i + k - STADIUMS.length + 1) : lift(def.opp) };
  const pay = Array.isArray(def.opp) ? (def.offers ? { offers: offersAt(def.offers, k) } : {}) : { coins: prizeAt(def.coins, k), trophies: prizeAt(def.trophies, k) };
  return { ...def, ...pay, level: k, below: atLevel(def, k - 1), like: { lv: n.lv, opp: n.opp, twist: def.twist || '', up: def.up || 0 } };
}
/** A ground's or cup's name with its level behind it: '연구동 앞 잔디밭 · 어려움'; 쉬움 is not said. */
export const placeName = (def) => `${def.name}${def.level ? ` · ${LEVEL_NAMES[def.level]}` : ''}`;
const stepOf = (def, i = -1) => { const a = def.like.opp, b = (def.below.like || def.below).opp; return LEVEL_KEEP * (i < 0 ? a - b : a[i] - b[i]); };
const stepped = (def, f) => Math.max(f(def.like), f(def.below) + stepOf(def));
const steppedCup = (def, f) => { const low = f(def.below); return f(def.like).map((x, i) => Math.max(x, low[i] + stepOf(def, i))); };
/** The strength this team (as it plays) meets at a stadium / special. */
const targetFor = (def, team) => (def.like ? stepped(def, (d) => targetFor(d, team))
  : follows(def) ? chase(team, Number(def.opp) || 0, recOvr(def), def.twist || '') : Number(def.opp) || 0);
/** The strengths it meets in the three rounds of a tournament: raised together, by what the last one follows. */
function cupTargets(def, team) {
  if (def.like) return steppedCup(def, (d) => cupTargets(d, team));
  const top = Math.max(...def.opp);
  const more = (Number(def.up) || 0) + (follows(def) ? chase(team, top, cupRec({ opp: def.opp }), 'nodraw') - top : 0);
  return def.opp.map((o) => o + more);
}
/** The strength of the opponent a team of 경기력 `power` meets at a stadium / special (def.opp without a league or a team). */
export function oppFor(def, power) {
  if (def && def.like) return stepped(def, (d) => oppFor(d, power));
  const base = Number(def && def.opp) || 0;
  return def && follows(def) ? base + raiseFor(recOvr(def), power) : base;
}
/** The three strengths a team of 경기력 `power` meets in a tournament (def.up: how much stronger today's further runs are, cupDay). */
export function cupOppFor(def, power) {
  if (def && def.like) return steppedCup(def, (d) => cupOppFor(d, power));
  const up = Math.max(0, Number(def && def.up) || 0);
  const list = def && Array.isArray(def.opp) ? def.opp.map((o) => (Number(o) || 0) + up) : [];
  // followed from the day's first 추천 오버롤, so that a further run is `up` stronger for every team
  const raise = list.length && follows(def) ? raiseFor(cupRec({ opp: def.opp }), power) : 0;
  return list.map((o) => o + raise);
}

/** Whether an opponent stands clearly above the listed strength: the card says so, and its players may show five stars. */
const isRaised = (target, listed) => target - (Number(listed) || 0) >= 0.5;

/** The two teams and the match of a stadium / special for a seed: always the same for the same save, team and seed. */
function stadiumCtx(save, def, formation, ids, seed, form = true) {
  const twist = def.twist || '';
  const r = mulberry32(seed);
  const mine = teamPower(save, formation, ids, twist);
  const target = targetFor(def, mine.team);
  const at = def.like || def, opp = opponent(r, target, twist, at.lv, isRaised(target, at.opp), form);
  const m = simulateMatch(mine.team, opp.team, Math.floor(r() * 4294967296) >>> 0, { ko: twist === 'nodraw' });
  return { r, opp, mine, m };
}

/**
 * One match as a stadium / special plays it, with nothing booked (tools/measure-rec.mjs and the tests measure the
 * 추천 오버롤 with it): def = { opp, twist, lv } (without lv the opponent never follows a strong team), the team as
 * drafted. { shown (the team's 경기력 as the stadium screen shows it), result: 'W' | 'D' | 'L' }. ko true plays it as a
 * tournament round (a draw goes to the shootout).
 */
export function trialMatch(def, formation, ids, seed, save = null, ko = false) {
  const sv = isObj(save) ? save : {};
  const d = { opp: Number(def && def.opp) || 0, twist: ko ? 'nodraw' : (def && def.twist) || '', lv: Number(def && def.lv) || 0, like: (def && def.like) || null, below: (def && def.below) || null };
  const c = stadiumCtx(sv, d, formation, ids, seed >>> 0);
  return { shown: teamPower(sv, formation, ids).power, result: c.m.winner === 'DT' ? 'W' : c.m.winner === 'OP' ? 'L' : 'D' };
}

/** Books a finished stadium / special match (c.result 'W' | 'D' | 'L') and returns playStadium's result. */
function settleStadium(save, c, now) {
  const g = lg(save);
  const { def, kind, half, fee, result, v = 0 } = c;
  const seasonEnd = syncSeason(save, now);
  const before = leagueInfo(save);
  const prize = half ? halfPrize(def.coins) : def.coins;
  let coins = 0;
  let trophies = 0;
  if (result === 'W') {
    coins = prize - fee;
    trophies = half ? halfPrize(def.trophies) : def.trophies;
  } else if (result === 'L') {
    coins = -fee;
    trophies = -Math.min(g.tr, loseOf(def, half));
  }
  addCoins(save, c.feePaid ? coins + fee : coins);   // a shootout's fee was paid at kick-off
  if (coins > 0) earned(save, coins);
  g.tr = Math.max(0, g.tr + trophies);
  const tickets = booked(save);
  if (result === 'W') { g.stat.w += 1; g.stat.won += prize; g.stat.paid += fee; }
  else if (result === 'L') { g.stat.l += 1; g.stat.paid += fee; }
  else g.stat.d += 1;

  // league: a promotion gives PROMO_SHIELD protected matches; else a protected match uses one up; else a loss
  // under the line costs one league. Only a win promotes: who stood above a line that came down (the 레전드 line of
  // 2026-12-23) goes up with the next one
  let promoted = 0, relegated = false, shieldUsed = false;
  const hadShield = g.shield > 0;
  if (result === 'W') promoted = promote(g);
  if (!promoted) {
    const line = relegationLine(g.lv);
    const under = result === 'L' && line !== null && g.tr < line;
    if (hadShield) {
      g.shield -= 1;
      shieldUsed = under;
    } else if (under) {
      g.lv -= 1;
      g.stat.down += 1;
      relegated = true;
    }
  }

  const season = noteSeason(save, now);
  // a win brings a pack of the stadium's league into the 보관함, if a slot is free
  const pack = result === 'W' ? addWinPack(save, def.lv, now) : null;

  if (!half) markUsed(g, c.at);
  const m = c.match;
  pushLog(g, { t: toDate(now).getTime(), k: kind, id: def.id, opp: c.opp.squad, r: result, gf: m.gf, ga: m.ga, pk: m.pk, dc: coins, dt: trophies, ...(v ? { v } : {}) });
  const goals = L.noteLeagueMatch(save, result === 'W', now, { kind, id: def.id, formation: c.formation, ids: c.ids, gf: m.gf, drafted: !half });

  return {
    ok: true, kind, def, twist: def.twist || '',
    team: { at: c.at, formation: c.formation, ids: c.ids.slice(), power: c.mine.power, stars: c.mine.stars, players: c.mine.team.players },
    opp: { squad: c.opp.squad, lab: c.opp.lab, short: c.opp.short, label: c.opp.label, power: c.opp.power, players: c.opp.team.players },
    match: m, result, fee, coins, trophies, half, v, prize,
    before, after: leagueInfo(save), promoted, relegated, shieldUsed, pack, season, seasonEnd, goals, tickets,
  };
}

// ---------------------------------------------------------------------------
// 승부차기 (the user's request of 2026-12-20: "이거 승부차기 자동으로 되는데 직접 하게"). A knockout match that is level
// after normal time - every tournament round, and the 무승부 없음 special - is not decided by the simulation any
// more: it waits in save.league.pk and the player takes it. Five kicks each, the player first; then one each
// until one side leads after a pair (at PK_MAX kicks each the match seed decides). The player picks left /
// centre / right for every kick of their own; the opponent's kicks are played by themselves (the user: "차는것만
// 만들어 막는건 괜찮음"). The chances are the bonus penalty's (logic.js): a keeper - and the opponent's kicker - goes
// left / centre / right with PK_DIVE, a kick to a side misses the goal with PK_WIDE, and a kick is saved when
// the keeper went its way. So both sides score alike and no aim is better than another: the shootout is a guessing
// game, not a rating check.
// Every kick is written to the save at once, and while one waits no other match starts.
// ---------------------------------------------------------------------------

export const PK_ROUNDS = 5;
export const PK_MAX = 30;
// As in logic.js (the bonus penalty). A centre kick never goes wide, so the keeper stays there more often: every aim
// scores 64 % (centre 1 - 0.36, a side 0.94 x 0.68). With 36 / 28 / 36 the centre scored 72 % and a side 60 %.
const PK_DIVE = [0.32, 0.36, 0.32];
const PK_WIDE = 0.06;
const PK_PENDING = '승부차기를 먼저 끝내 주세요';
const sum01 = (a) => a.reduce((n, x) => n + (x ? 1 : 0), 0);
const side3 = (x) => (x < PK_DIVE[0] ? 0 : x < PK_DIVE[0] + PK_DIVE[1] ? 1 : 2);

/** 'W' | 'L' once the kicks decide it, else null. */
function pkDecided(pk) {
  const m = sum01(pk.my), o = sum01(pk.op);
  const a = pk.my.length, b = pk.op.length;
  if (a <= PK_ROUNDS && b <= PK_ROUNDS) {
    if (m > o + (PK_ROUNDS - b)) return 'W';
    if (o > m + (PK_ROUNDS - a)) return 'L';
    return null;
  }
  if (a !== b) return null;
  if (m !== o) return m > o ? 'W' : 'L';
  return a >= PK_MAX ? ((pk.seed & 1) ? 'W' : 'L') : null;
}

/** The waiting shootout of this save with its definition, or null (a broken one is dropped). */
function pkOf(save) {
  const g = isObj(save) && isObj(save.league) ? save.league : null;
  const pk = g && isObj(g.pk) ? g.pk : null;
  if (!pk) return null;
  let def = null;
  if (pk.k === 'c') {
    const run = cupRun(save);
    def = run && run.def.id === pk.id ? run.def : null;
  } else if (pk.k === 'o') {
    def = pk.id === ONLINE.id && onlineState(save) ? ONLINE : null;   // an 온라인 토너먼트's opponent is a seat, not a squad
  } else {
    def = atLevel((pk.k === 'x' ? SPECIALS : STADIUMS).find((d) => d.id === pk.id) || null, levelNo(pk.v));
  }
  if (!def || !validIds(pk.ids) || !Array.isArray(pk.my) || !Array.isArray(pk.op) || (pk.k !== 'o' && !hasOwn(DB.squadById, pk.opp))) {
    g.pk = null;
    return null;
  }
  return { pk, def };
}

/** The teams and the normal-time match of the waiting shootout, rebuilt from its seed. */
function pkCtx(save, p) {
  const { pk } = p;
  // kicked off before the opponents changed (2026-12-22, no `fm`): the strength it was played with, and no form
  const fresh = pk.fm === 1 || !OPP_FORM;
  const as = (d) => (fresh ? d : { ...d, opp: OPP_1221[d.id] || d.opp, still: true });
  const def = as(p.def);
  if (pk.k === 'c') {
    const run = cupRun(save);
    return { ...cupCtx(save, { ...run, def: as(run.def) }, pk.seed, fresh), run, k: run.won };
  }
  if (pk.k === 'o') {
    const st = onlineState(save);
    return { ...onlineCtx(save, st, pk.seed), run: st, k: st.won };
  }
  return stadiumCtx(save, def, pk.formation, pk.ids, pk.seed, fresh);
}
/** The normal-time match of the waiting shootout for the screen: its goals as stored, scorers when the rebuilt match agrees. */
function pkMatch(pk, c, done) {
  const same = c.m.goals.DT === pk.gf && c.m.goals.OP === pk.ga;
  const m = sum01(pk.my), o = sum01(pk.op);
  return { gf: pk.gf, ga: pk.ga, pk: done ? [m, o] : null, winner: done ? (done === 'W' ? 'DT' : 'OP') : null, scorers: same ? c.m.scorers : [], mom: same ? c.m.mom : null };
}

/** Why no other match may begin: a 승부차기 or a hand-played match waits ('' = nothing does). */
const waits = (save) => (pkOf(save) ? PK_PENDING : lmOf(save) ? LM_PENDING : '');

/**
 * The shootout that waits, for the screen, or null:
 * { kind: 's' | 'x' | 'c' | 'o', def, roundName ('' outside a tournament), gf, ga, my: [0 | 1], op: [0 | 1], score: [mine, theirs],
 *   no (the number of the player's next kick, from 1), sudden (after five each) }
 */
export function shootout(save) {
  const p = pkOf(save);
  if (!p) return null;
  const { pk, def } = p;
  const run = pk.k === 'c' ? cupRun(save) : pk.k === 'o' ? onlineRun(save) : null;
  return {
    kind: pk.k, def, roundName: run ? run.roundName : '', gf: pk.gf, ga: pk.ga,
    my: pk.my.slice(), op: pk.op.slice(), score: [sum01(pk.my), sum01(pk.op)],
    no: pk.my.length + 1, sudden: pk.my.length >= PK_ROUNDS,
    // (2026-12-26: 'keep' = the player's kick of this pair is taken and the opponent's waits for the way the player's keeper goes, shootoutDive)
    turn: pk.my.length > pk.op.length ? 'keep' : 'kick',
  };
}

/**
 * The match that waits for its shootout, in the shape of playStadium's / playCupRound's result but unsettled:
 * { ok: true, shootout: true, kind | (round, roundName) | (online: true, round, roundName), def, twist, team, opp, match: { gf, ga, pk: null, winner: null, scorers, mom } },
 * or null when none waits.
 */
export function pendingMatch(save) {
  const p = pkOf(save);
  if (!p) return null;
  const { pk, def } = p;
  const c = pkCtx(save, p);
  const base = {
    ok: true, shootout: true, def, half: pk.bx === true, v: levelNo(def.level),
    team: { at: pk.at, formation: pk.formation, ids: pk.ids.slice(), power: c.mine.power, stars: c.mine.stars, players: c.mine.team.players },
    opp: oppOut(c.opp),
    match: pkMatch(pk, c, null),
  };
  if (pk.k === 'c') return { ...base, round: c.k + 1, roundName: CUP_ROUNDS[c.k] };
  if (pk.k === 'o') return { ...base, online: true, round: c.k + 1, roundName: CUP_ROUNDS[c.k] };
  return { ...base, kind: pk.k, twist: def.twist || '' };
}

/** Ends the waiting shootout with `res` ('W' | 'L'): books the match and returns its settled result. */
function settlePk(save, p, res, now) {
  const g = lg(save);
  const { pk, def } = p;
  const c = pkCtx(save, p);
  const match = pkMatch(pk, c, res);
  g.pk = null;
  if (pk.k === 'c') return settleCup(save, { run: c.run, def, k: c.k, r: c.r, opp: c.opp, mine: c.mine, match, won: res === 'W' }, now);
  if (pk.k === 'o') return settleOnline(save, { run: c.run, k: c.k, opp: c.opp, mine: c.mine, match, won: res === 'W' }, now);
  return settleStadium(save, { def, kind: pk.k, at: pk.bx === true ? BESTXI_AT : pk.at, formation: pk.formation, ids: pk.ids, half: pk.bx === true, v: levelNo(pk.v), fee: pk.fee, feePaid: true, result: res, match, mine: c.mine, opp: c.opp }, now);
}

/** One kick: the keeper goes `dive`, the ball `aim`; a side kick may miss wide. */
function kickOf(aim, dive, rng) {
  const miss = aim !== 1 && rand(rng) < PK_WIDE;
  return { aim, dive, miss, goal: !miss && dive !== aim };
}

/**
 * The player's kick: aim 0 left / 1 centre / 2 right. Then, unless that kick decided it, the opponent's kick of the
 * same pair is played at once (the player only kicks: "차는것만 만들어 막는건 괜찮음"; the player's keeper picks a side by
 * the same odds). { ok: false, reason } without a waiting shootout or with a bad aim; else
 * { ok: true, aim, dive (their keeper), miss (wide), goal, opp: { aim, dive (my keeper), miss, goal } | null, score: [mine, theirs],
 *   done, state (shootout) | null, final (the settled match, as playStadium / playCupRound return it) | null }.
 */
export function shootoutKick(save, aim, rng = Math.random, now, opts = null) {
  const p = pkOf(save);
  if (!p) return { ok: false, reason: '진행 중인 승부차기가 없어요' };
  const { pk } = p;
  if (pk.my.length > pk.op.length) return { ok: false, reason: '키퍼가 막을 방향을 골라 주세요' };
  const pick = typeof aim === 'number' ? aim : typeof aim === 'string' && aim.trim() !== '' ? Number(aim) : NaN;
  if (pick !== 0 && pick !== 1 && pick !== 2) return { ok: false, reason: '방향을 골라 주세요' };
  const mine = kickOf(pick, side3(rand(rng)), rng);
  pk.my.push(mine.goal ? 1 : 0);
  let res = pkDecided(pk);
  let opp = null;
  // (opts.hold: the opponent's kick of the pair is not played here - the player chooses the way of his keeper first, shootoutDive.
  //  The owner, 2026-12-26: "키퍼도 방향 설정해서 막을수 잇게". Without it both kicks are played at once, as before)
  if (!res && !(opts && opts.hold === true)) {
    opp = kickOf(side3(rand(rng)), side3(rand(rng)), rng);
    pk.op.push(opp.goal ? 1 : 0);
    res = pkDecided(pk);
  }
  const out = { ok: true, aim: mine.aim, dive: mine.dive, miss: mine.miss, goal: mine.goal, opp, score: [sum01(pk.my), sum01(pk.op)], done: !!res, state: null, final: null };
  if (res) out.final = settlePk(save, p, res, now);
  else out.state = shootout(save);
  return out;
}
/**
 * The opponent's kick of a pair whose first kick was taken with opts.hold: the player's keeper goes `dive` (0 left / 1 centre / 2 right, the same ways as an aim:
 * he holds the kick that comes his way). { ok: false, reason } when no such kick waits or with a bad way; else
 * { ok: true, aim (theirs), dive, miss, goal, score: [mine, theirs], done, state | null, final | null }.
 */
export function shootoutDive(save, dive, rng = Math.random, now) {
  const p = pkOf(save);
  if (!p) return { ok: false, reason: '진행 중인 승부차기가 없어요' };
  const { pk } = p;
  if (pk.my.length <= pk.op.length) return { ok: false, reason: '먼저 찰 방향을 골라 주세요' };
  const pick = typeof dive === 'number' ? dive : typeof dive === 'string' && dive.trim() !== '' ? Number(dive) : NaN;
  if (pick !== 0 && pick !== 1 && pick !== 2) return { ok: false, reason: '방향을 골라 주세요' };
  const opp = kickOf(side3(rand(rng)), pick, rng);
  pk.op.push(opp.goal ? 1 : 0);
  const res = pkDecided(pk);
  const out = { ok: true, aim: opp.aim, dive: opp.dive, miss: opp.miss, goal: opp.goal, score: [sum01(pk.my), sum01(pk.op)], done: !!res, state: null, final: null };
  if (res) out.final = settlePk(save, p, res, now);
  else out.state = shootout(save);
  return out;
}
/**
 * The chances of the waiting shootout in percent, for the screen, or null without one: { kick (the player's next kick goes in, the same for every way:
 * logic.js pkChance), theirs (one of the opponent's), win (the whole shootout, from the kicks so far) }.
 */
export function shootoutOdds(save) {
  const p = pkOf(save);
  if (!p) return null;
  const goal = (aim) => (1 - PK_DIVE[aim]) * (aim === 1 ? 1 : 1 - PK_WIDE), mine = goal(1), theirs = PK_DIVE.reduce((n, d, aim) => n + d * goal(aim), 0);
  // from `a` kicks each, m against o: the player kicks, then, unless that decided it, the opponent
  const win = (a, m, o) => {
    if (a >= PK_ROUNDS) return m !== o ? (m > o ? 1 : 0) : (mine * (1 - theirs)) / (mine * (1 - theirs) + theirs * (1 - mine));
    const after = (x, y, b) => { const r = pkDecided({ my: ones(a + 1, x), op: ones(b, y) }); return r ? (r === 'W' ? 1 : 0) : null; };
    let sum = 0;
    for (const [x, p1] of [[m + 1, mine], [m, 1 - mine]]) {
      const now = after(x, o, a);
      sum += p1 * (now !== null ? now : [[o + 1, theirs], [o, 1 - theirs]].reduce((n, [y, p2]) => n + p2 * (after(x, y, a + 1) ?? win(a + 1, x, y)), 0));
    }
    return sum;
  };
  const ones = (n, k) => Array.from({ length: n }, (_, i) => (i < k ? 1 : 0)), A = p.pk.op.length, M = sum01(p.pk.my), O = sum01(p.pk.op);
  // (when only the opponent's kick of the pair is left - the player chooses his keeper's way first - the chance is taken from after that kick)
  const whole = p.pk.my.length > A ? [[O + 1, theirs], [O, 1 - theirs]].reduce((n, [y, p2]) => { const r = pkDecided({ my: ones(A + 1, M), op: ones(A + 1, y), seed: p.pk.seed }); return n + p2 * (r ? (r === 'W' ? 1 : 0) : win(A + 1, M, y)); }, 0) : win(A, M, O);
  const n = Math.round(100 * whole);
  return { kick: Math.round(100 * mine), theirs: Math.round(100 * theirs), win: Math.max(1, Math.min(99, n)) };
}
/** Plays the waiting shootout to its end with random aims (tests, and a way out for a screen that cannot show it): the settled match or null. */
export function autoShootout(save, rng = Math.random, now) {
  for (let i = 0; i < PK_MAX + 2; i++) {
    const st = shootout(save);
    if (!st) return null;
    const r = st.turn === 'keep' ? shootoutDive(save, side3(rand(rng)), rng, now) : shootoutKick(save, Math.min(2, Math.floor(rand(rng) * 3)), rng, now);
    if (!r.ok) return null;
    if (r.done) return r.final;
  }
  return null;
}

// ---------------------------------------------------------------------------
// 직접 하는 경기 (the owner's "일반 경기도 기존의 정해진 2D 영상 말고 이걸로 ㄱㄱ", 2026-12-23): a stadium, special or tournament match is
// played by hand (live.js), and the played score is the result. 자동 경기 (playStadium, playCupRound) stays as the other way.
//
// From the kick-off the match waits in save.league.lm: the fee is paid, the team used, the 베스트 VII's match of the day counted, the
// opponent drawn by the seed. It is settled once, by finishHandMatch (the final whistle) or forfeitHandMatch (given up: 0:3).
// Whoever closes the game in the middle may go on ONCE, with the goals and the clock of where it broke off (handPlace notes them), so
// nothing is won by it; a second time, or a break in the 승부차기, is a defeat.
// ---------------------------------------------------------------------------

const LM_PENDING = '진행 중인 경기를 먼저 끝내 주세요';
/** So often a match may be opened: the kick-off and one 이어서 하기. */
export const HAND_OPENS = 2;

/** The hand-played match that waits, with its definition, or null (a broken one is dropped). */
function lmOf(save) {
  const g = isObj(save) && isObj(save.league) ? save.league : null;
  const lm = g && isObj(g.lm) ? g.lm : null;
  if (!lm) return null;
  const run = lm.k === 'c' ? cupRun(save) : null;
  const def = lm.k === 'c' ? (run && run.def.id === lm.id ? run.def : null) : atLevel((lm.k === 'x' ? SPECIALS : STADIUMS).find((d) => d.id === lm.id) || null, levelNo(lm.v));
  if (!def || !validIds(lm.ids)) { delete g.lm; return null; }
  return { lm, def, run };
}
const lmCtx = (save, p) => (p.lm.k === 'c' ? { ...cupCtx(save, p.run, p.lm.seed), k: p.run.won } : stadiumCtx(save, p.def, p.lm.formation, p.lm.ids, p.lm.seed));

/**
 * How strong the computer plays, so that a match by hand is worth to an average player what the 예상 승률 says. HAND_WIN: what
 * the bot 'average' of the bench gets (%, 120 matches a point, 2026-12-23, results/byhand-measure) when his team is `at` points above (< 0:
 * below) the computer's (보통). By hand fewer matches end level than in the simulation, so a win and a defeat are weighed together:
 * win - HAND_LOSS x loss is what stays the same. 0 would keep the shown chance to win, about 0.75 the 코인 and 트로피 of many matches (a
 * defeat costs what a win brings, and half of its 트로피); this lies between: some wins more than shown, a little less income. ko = a
 * winner is needed.
 */
export const HAND_WIN = Object.freeze({
  at: Object.freeze([-20, -16, -12, -8, -4, 0, 5, 10]),
  win: Object.freeze([4, 7, 13, 25, 45, 67, 83, 93]), loss: Object.freeze([88, 81, 71, 52, 31, 14, 3, 1]), ko: Object.freeze([6, 10, 20, 38, 60, 80, 93, 97]),
});
export const HAND_LOSS = 0.4;
/** 5 대 5 leaves a hand more room: the computer's five play so many points better (measured). */
const HAND_FIVE = 3.5;
/** The teams play as if mine had this mean 경기력, at the least and the most (beyond it the engine knows few differences any more). */
const HAND_BASE = [80, 100];
/**
 * How much of what the difference between the cards does counts in a match by hand against the best seven of somebody who is not there (the owner,
 * 2026-12-27: a weaker team shall have a real chance there and want to play back, the better one keep its advantage). 1 = all of it, 0 = nothing.
 * Only handFriendly asks for it: every other match has the whole difference.
 */
export const AWAY_GAP = 0.5;
/**
 * [mine, theirs]: the points by which the two teams play above their cards. part: so much of the difference counts. It is taken from the points in the match,
 * counted from where two equal teams stand - not from the cards: five points between those already reach the end of the table, and half of them nearly do.
 */
export function handEdge(mine, opp, ko, part = 1) {
  const all = handGap(mine, opp, ko), even = part === 1 ? 0 : handGap(mine, mine, ko), gap = part === 1 ? all : even + (all - even) * part;
  const five = mine.players.length < 7 ? HAND_FIVE : 0;
  const a = meanOvr(mine.players), b = meanOvr(opp.players), base = Math.max(HAND_BASE[0], Math.min(HAND_BASE[1], a));
  return [base - a, base - gap + five - b].map((x) => Math.round(x * 10) / 10);
}
/** So many points my team plays above theirs (< 0: below), by the chances the two teams' cards give. */
function handGap(mine, opp, ko) {
  const o = matchOdds(strength(mine), strength(opp)), { at, win, loss } = HAND_WIN;
  const want = 100 * (ko ? o.win + o.draw / 2 : o.win - HAND_LOSS * o.loss), c = ko ? HAND_WIN.ko : win.map((w, k) => w - HAND_LOSS * loss[k]);
  let i = 1;
  while (i < c.length - 1 && c[i] < want) i += 1;
  return Math.max(-22, Math.min(14, at[i - 1] + ((want - c[i - 1]) / (c[i] - c[i - 1])) * (at[i] - at[i - 1])));
}

/**
 * The hand-played match that waits, for the screens, or null:
 * { ok: true, hand: true, kind: 's' | 'x' | 'c', def, twist, ko (a winner is needed), half, round, roundName, left (how often it may be opened
 *   yet), broken (it broke off in the 승부차기), place: { clock (s), et, goals: [{ side, slot, minute }] }, seed, edge (handEdge),
 *   team: { at, formation, ids, power, stars, players: [7] }, opp: { squad, lab, short, label, power, players: [7] } }
 * In 5 대 5 the two of each team who do not play carry bench: true.
 */
export function handMatch(save) {
  const p = lmOf(save);
  if (!p) return null;
  const { lm, def, run } = p, twist = lm.k === 'c' ? '' : def.twist || '', ko = lm.k === 'c' || twist === 'nodraw';
  const c = lmCtx(save, p), oppOf = oppOut(c.opp);
  let players = c.mine.team.players;
  if (twist === 'five') {
    const all = teamPower(save, lm.formation, lm.ids).team.players, on = new Set(players.map((x) => x.id));
    players = all.map((x) => (on.has(x.id) ? x : { ...x, bench: true }));
    const five = new Set(c.opp.team.players.map((x) => x.id)), seven = squadTeam(c.opp.squad, DB).players, lift = c.opp.team.players[0].ovr - seven.find((x) => x.id === c.opp.team.players[0].id).ovr;
    oppOf.players = seven.map((x) => c.opp.team.players.find((y) => y.id === x.id) || { ...x, ovr: Math.max(40, x.ovr + lift), bench: !five.has(x.id) });
  }
  return {
    ok: true, hand: true, kind: lm.k, def, twist, ko, half: lm.bx === true, round: run ? run.won + 1 : 0, roundName: run ? CUP_ROUNDS[run.won] : '', last: !!run && run.won === CUP_ROUNDS.length - 1,
    left: Math.max(0, HAND_OPENS - lm.n), broken: lm.e === 2, place: { clock: lm.c, et: lm.e === 1, goals: lm.g.map(([side, slot, minute]) => ({ side, slot, minute })) },
    seed: lm.seed, edge: handEdge(c.mine.team, c.opp.team, ko),
    team: { at: lm.at, formation: lm.formation, ids: lm.ids.slice(), power: c.mine.power, stars: c.mine.stars, players }, opp: oppOf,
  };
}

/** Kick-off of a match played by hand: at a stadium / special (playStadium's checks), or with id null the next round of the tournament. handMatch() or a refusal. */
export function startHandMatch(save, at, id = null, rng = Math.random, now, level = 0) {
  if (id === null) {
    if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
    if (waits(save)) return { ok: false, reason: waits(save) };
    const run = cupRun(save);
    if (!run) return { ok: false, reason: '진행 중인 토너먼트가 없어요' };
    const lm = { k: 'c', id: run.def.id, at: run.at, formation: run.formation, ids: run.ids.slice(), seed: newSeed(rng), fee: 0, t: toDate(now).getTime(), n: 1, c: 0, e: 0, g: [] };
    if (run.bx) lm.bx = true;
    lg(save).lm = lm;
    return handMatch(save);
  }
  const e = stadiumEntry(save, at, id, now, level);
  if (!e.ok) return e;
  const g = lg(save), { kind, def, v, t, half, fee } = e;
  if (half) TK.pay(save, TK.kindOf(v));
  addCoins(save, -fee);
  if (!half) markUsed(g, t.at);
  g.lm = { k: kind, id: def.id, at: half ? 0 : t.at, formation: t.formation, ids: t.ids.slice(), seed: newSeed(rng), fee, t: toDate(now).getTime(), n: 1, c: 0, e: 0, g: [] };
  if (half) g.lm.bx = true;
  if (v) g.lm.v = v;
  return handMatch(save);
}

/** Notes where the running match stands: { clock (s), et, pens, goals }. False when none runs. */
export function handPlace(save, at) {
  const p = lmOf(save);
  if (!p || !isObj(at)) return false;
  const { lm } = p;
  lm.c = Math.max(lm.c, Math.min(999, Math.floor(Number(at.clock) || 0)));
  lm.e = Math.max(lm.e, at.pens ? 2 : at.et ? 1 : 0);
  if (Array.isArray(at.goals) && at.goals.length >= lm.g.length) lm.g = at.goals.slice(0, LIVE_SCORE_MAX * 2).map((x) => [x.side === 1 ? 1 : 0, Math.trunc(Number(x.slot)) || 0, Math.trunc(Number(x.minute)) || 1]);
  return true;
}

const copyOf = (x) => JSON.parse(JSON.stringify(x));   // (structuredClone is missing in older browsers: no match would open there)

/**
 * A tab that still runs an older version knows nothing of save.league.lm: whatever it stores while a match is played in this tab drops
 * the match from the save. So the screen that plays holds what handKept() gives at the kick-off (null when no match waits) and asks
 * handBack() before it writes: true = that very match waits in the save, put back when it had vanished; false = it is settled
 * already (played or given up in another tab), it was gone on with in another window while this one slept (`n`: who opened it last plays it;
 * else a losing 이어서 하기 could be closed and the older score booked), or this is another save by now. Nothing is noted or booked then.
 */
export function handKept(save) {
  const p = lmOf(save);
  return p ? { lm: copyOf(p.lm), played: lg(save).stat.p, won: p.run ? p.run.won : 0 } : null;
}
export function handBack(save, kept) {
  if (!isObj(save) || !kept) return false;
  const g = lg(save), was = kept.lm;
  if (isObj(g.lm)) {
    if (g.lm.k !== was.k || g.lm.id !== was.id || g.lm.seed !== was.seed || g.lm.t !== was.t || g.lm.n !== was.n || !lmOf(save)) return false;
    kept.lm = copyOf(g.lm);   // (how far it has come)
    return true;
  }
  // every settled match has its row: one more of this kind and place since the kick-off is taken for this match, so it never counts twice
  const since = g.stat.p - kept.played;
  if (!(since >= 0) || since > g.log.length || g.log.slice(0, since).some((e) => e.k === was.k && e.id === was.id)) return false;
  // and what the kick-off did must still stand in the save
  const run = was.k === 'c' ? cupRun(save) : null;
  if (was.k === 'c' ? !run || run.def.id !== was.id || run.at !== was.at || run.won !== kept.won : !was.bx && !g.used.includes(was.at)) return false;
  g.lm = copyOf(was);
  return !!lmOf(save);
}

/** 이어서 하기: opens the match that broke off once more. handMatch() or { ok: false } (then only forfeitHandMatch is left). */
export function resumeHandMatch(save) {
  const h = handMatch(save);
  if (!h) return { ok: false, reason: '진행 중인 경기가 없어요' };
  if (!h.left || h.broken) return { ok: false, reason: '다시 이어서 할 수 없는 경기예요' };
  lg(save).lm.n += 1;
  return handMatch(save);
}

/**
 * The final whistle: books the match that waits with the played score, once, and returns what playStadium / playCupRound return, with
 * hand: true. live = { gf, ga, pk: [mine, theirs] | null, scorers: [{ team, id, name, minute }], mom: { team, id, name } | null }.
 */
export function finishHandMatch(save, live, now, forfeit = '') {
  const p = lmOf(save);
  if (!p) return { ok: false, reason: '진행 중인 경기가 없어요' };
  const { lm, def, run } = p, c = lmCtx(save, p), ko = lm.k === 'c' || def.twist === 'nodraw', l = isObj(live) ? live : {};
  const n = (v) => Math.max(0, Math.min(LIVE_SCORE_MAX, Math.floor(Number(v)) || 0)), gf = n(l.gf), ga = n(l.ga);
  const pk = ko && gf === ga && Array.isArray(l.pk) ? [n(l.pk[0]), n(l.pk[1])] : null;
  // (a knockout is never level: without a 승부차기 that somebody won it is lost)
  const winner = gf !== ga ? (gf > ga ? 'DT' : 'OP') : pk && pk[0] > pk[1] ? 'DT' : ko ? 'OP' : null;
  const m = isObj(l.mom) && typeof l.mom.id === 'string' ? { team: l.mom.team === 'OP' ? 'OP' : 'DT', id: l.mom.id, name: String(l.mom.name || '') } : null;
  const match = { gf, ga, pk, winner, scorers: liveScorers(l), mom: m };
  delete lg(save).lm;
  const out = lm.k === 'c'
    ? settleCup(save, { run, def, k: c.k, r: c.r, opp: c.opp, mine: c.mine, match, won: winner === 'DT' }, now)
    : settleStadium(save, { def, kind: lm.k, at: lm.bx === true ? BESTXI_AT : lm.at, formation: lm.formation, ids: lm.ids, half: lm.bx === true, v: levelNo(lm.v), fee: lm.fee, feePaid: true, result: winner === 'DT' ? 'W' : winner === 'OP' ? 'L' : 'D', match, mine: c.mine, opp: c.opp }, now);
  out.hand = true;
  if (forfeit) out.forfeit = 'loss';
  return out;
}

/** The match that waits is given up: a 0:3 defeat, booked like any other. */
export const forfeitHandMatch = (save, now) => finishHandMatch(save, { gf: 0, ga: 3, scorers: [] }, now, 'loss');

/** A match by hand against the 베스트 VII of somebody who is not there: handMatch's shape, nothing noted in the save. The difference between the cards counts AWAY_GAP times here. */
export function handFriendly(save, at, friend) {
  const r = playFriendly(save, at, friend, () => 0.5);
  if (!r.ok) return r;
  return {
    ok: true, hand: true, friendly: true, kind: 'f', def: r.def, twist: '', ko: false, half: false, round: 0, roundName: '', left: 0, broken: false,
    place: { clock: 0, et: false, goals: [] }, seed: newSeed(Math.random), last: false, edge: handEdge(r.team, r.opp, false, AWAY_GAP), team: r.team, opp: r.opp,
  };
}
/** ... and its result with the played score, in playFriendly's shape. */
export function finishHandFriendly(save, at, friend, live) {
  const r = playFriendly(save, at, friend, () => 0.5);
  if (!r.ok) return r;
  const gf = Math.max(0, Math.trunc(Number(live.gf)) || 0), ga = Math.max(0, Math.trunc(Number(live.ga)) || 0);
  return { ...r, hand: true, result: gf > ga ? 'W' : gf < ga ? 'L' : 'D', match: { gf, ga, pk: null, winner: gf > ga ? 'DT' : gf < ga ? 'OP' : null, scorers: liveScorers(live), mom: live.mom || null } };
}

// ---------------------------------------------------------------------------
// 승리 팩 보관함 (the user's request of 2026-12-19): PACK_SLOTS slots; a won stadium match puts a pack of the
// stadium's league there; each waits PACK_WAIT_MIN[grade - 1] minutes from the win (all at once, not one after
// another); a full 보관함 takes no more.
// ---------------------------------------------------------------------------

const packGradeOf = (g) => Math.max(1, Math.min(PACK_WAIT_MIN.length, Math.trunc(Number(g)) || 1));
/** "10분" · "2시간" · "6시간" for a pack grade. */
export function packWaitText(grade) {
  return countdownText(PACK_WAIT_MIN[packGradeOf(grade) - 1] * 60000);
}

/** { got: true, grade, name, wait } - or { got: false, full: true, grade, name } when every slot is taken. */
export function addWinPack(save, grade, now) {
  const g = lg(save);
  const gr = packGradeOf(grade);
  const name = PACK_NAME[gr - 1];
  if (g.packs.length >= PACK_SLOTS) return { got: false, full: true, grade: gr, name };
  const at = toDate(now).getTime();
  g.packs.push({ g: gr, at, open: at + PACK_WAIT_MIN[gr - 1] * 60000 });
  return { got: true, grade: gr, name, wait: packWaitText(gr) };
}

/** The PACK_SLOTS slots: { i, grade, name, openAt, ready, msLeft, left } or null for a free one. */
export function packSlots(save, now) {
  const g = isObj(save) && isObj(save.league) && Array.isArray(save.league.packs) ? save.league.packs : [];
  const t = toDate(now).getTime();
  const out = [];
  for (let i = 0; i < PACK_SLOTS; i++) {
    const p = g[i];
    if (!isObj(p)) { out.push(null); continue; }
    const gr = packGradeOf(p.g);
    const msLeft = Math.max(0, (Number(p.open) || 0) - t);
    out.push({ i, grade: gr, name: PACK_NAME[gr - 1], openAt: Number(p.open) || 0, ready: msLeft <= 0, msLeft, left: countdownText(msLeft) });
  }
  return out;
}

/**
 * Opens the pack in slot i once its wait is over: three cards into the 도감, the slot is free again.
 * { ok: false, reason } | { ok: true, grade, name, pack: [{ id, isNew, copies }] }
 */
export function openWinPack(save, i, rng = Math.random, now) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const g = lg(save);
  const k = Math.trunc(Number(i));
  const p = g.packs[k];
  if (!isObj(p)) return { ok: false, reason: '빈 칸이에요' };
  const left = (Number(p.open) || 0) - toDate(now).getTime();
  if (left > 0) return { ok: false, reason: `${countdownText(left)} 뒤에 열 수 있어요` };
  const gr = packGradeOf(p.g);
  g.packs.splice(k, 1);
  const pack = L.drawPack(gr, rng).map((id) => L.addPackCard(save, id, rng)); // now and then with stars (logic.js)
  const tickets = TK.roll(save, TK.T.pack[gr], rng);   // (after the cards: their chances are what they were)
  if (isObj(save.stats)) save.stats.packs = (Math.max(0, Math.trunc(Number(save.stats.packs)) || 0)) + 1;
  return { ok: true, grade: gr, name: PACK_NAME[gr - 1], pack, ...(tickets ? { tickets } : {}) };
}

// ---------------------------------------------------------------------------
// Tournaments
// ---------------------------------------------------------------------------

const TIER_NAME = { rook: '루키', reg: '주전', ace: '에이스', star: '스타', leg: '레전드' };
const PACK_NAME = ['루키 팩', '주전 팩', '에이스 팩', '스타 팩', '레전드 팩'];
const ITEM_NAME = { reroll: '리롤 티켓', charm: '행운 부적', mom: 'MOM 티켓', pick: '카드 선택권' };
const ITEM_UNIT = { reroll: '장', charm: '개', mom: '장', pick: '장' };
const cupDef = (id) => CUPS.find((c) => c.id === id) || null;

/**
 * The three prizes a cup offers at offer number `n` (0, 1, 2, ...: a 갱신 or a finished run moves to the next):
 * [{ kind: 'card', cardId, name, tier, n, text } · { kind: 'pack', grade, n, text } · { kind: 'item', key, n, text }]
 * in round order, with its 트로피 milestone in `mile` (the run's total once that round is won) and in `gain` what winning
 * that round adds to the 트로피. Deterministic in (cup id, n). half = as the 베스트 VII gets them: the same prizes with
 * half the count (at least one) and half the milestone.
 */
export function cupOffers(cupId, n = 0, half = false) {
  const def = cupDef(cupId);
  if (!def) return [];
  const rng = mulberry32(hashStr(`${def.id}:offer:${Math.max(0, Math.trunc(Number(n)) || 0)}`));
  const miles = def.miles.map((m) => (half ? halfPrize(m) : m));
  return def.prizes.map((p, i) => {
    const mile = miles[i];
    const gain = mile - (i > 0 ? miles[i - 1] : 0);
    const cntOf = (x) => (half ? halfCount(x) : x);
    if (p.kind === 'card') {
      const pool = DB.cards.filter((c) => c.tier === p.tier);
      const c = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
      return { kind: 'card', cardId: c.id, name: c.name, label: c.label, tier: p.tier, n: cntOf(p.n), mile, gain, text: `${c.name} ${c.label} (${TIER_NAME[p.tier]}) ${cntOf(p.n)}장` };
    }
    if (p.kind === 'pack') return { kind: 'pack', grade: p.grade, n: cntOf(p.n), mile, gain, text: `${PACK_NAME[p.grade - 1]} ${cntOf(p.n)}개` };
    const [key, cnt] = p.pick[Math.min(p.pick.length - 1, Math.floor(rng() * p.pick.length))];
    return { kind: 'item', key, n: cntOf(cnt), mile, gain, text: `${ITEM_NAME[key]} ${cntOf(cnt)}${ITEM_UNIT[key]}` };
  });
}

const offerNo = (g, cupId) => Math.max(0, Math.trunc(Number(g.cups[cupId])) || 0);

/** The tournament in progress: { def, at, bx (the 베스트 VII's run: half prizes), formation, ids, won, round (1..3, the next one), roundName, offers, power, v (its level) } or null. */
export function cupRun(save) {
  const g = isObj(save) && isObj(save.league) ? save.league : null;
  const run = g && isObj(g.run) ? g.run : null;
  const def = run ? cupDef(run.cup) : null;
  if (!def || !validIds(run.ids)) return null;
  const won = Math.max(0, Math.min(CUP_ROUNDS.length - 1, Math.trunc(Number(run.won)) || 0));
  const bx = run.bx === true;
  return {
    def: atLevel(run.up > 0 ? { ...def, up: run.up } : def, levelNo(run.v)), v: levelNo(run.v), at: run.at, bx, formation: run.formation, ids: run.ids.slice(), won, round: won + 1, roundName: CUP_ROUNDS[won],
    offers: offersAt(cupOffers(def.id, run.n, bx), levelNo(run.v)), power: teamPower(save, run.formation, run.ids).power,
  };
}

/** The date the runs of a cup count on: the server's as soon as it has said it, so the clock of the device brings no fresh cup. */
const cupDate = (now) => L.todayKey(TK.trueTime() || now);
/** Today's runs at one cup: { runs, up } (up = how much stronger the opponents of the next run are, league-data.js CUP_DAY_STEP). */
export function cupDay(save, cupId, now) {
  let runs = 0;
  try {
    const n = dayOf(isObj(save) && isObj(save.league) ? save.league.cd : null, cupDate(now));
    runs = isObj(n) ? Math.max(0, Math.trunc(Number(n[cupId])) || 0) : 0;
  } catch { runs = 0; }
  return { runs, up: runs * CUP_DAY_STEP };
}
function countCup(g, cupId, now) {
  if (!CUP_DAY_STEP) return;
  g.cd = turnDay(g.cd, cupDate(now), {});
  if (!isObj(g.cd.n)) g.cd.n = {};
  g.cd.n[cupId] = (Math.trunc(Number(g.cd.n[cupId])) || 0) + 1;
}

/**
 * Every cup with its state: [{ ...def, up, today, open, lockText, canPay, running, offers, refreshCost, refreshFree }].
 * refreshFree = today's free 갱신 is still there; refreshCost = what a paid one costs; up / today = cupDay (cupOdds and
 * cupRec of this row count it).
 */
export function cupList(save, now, half = false) {
  const g = lg(save);
  const run = cupRun(save);
  const today = L.todayKey(now);
  const coins = Math.max(0, Number(save.coins) || 0);
  return CUPS.map((def) => {
    const lock = lockText(save, def);
    const running = !!run && run.def.id === def.id;
    const day = cupDay(save, def.id, now);
    return {
      ...def, up: running ? run.def.up || 0 : day.up, today: day.runs, fee: feeOf(def, half), open: !lock, lockText: lock, canPay: coins >= feeOf(def, half), running,
      offers: running ? cupOffers(def.id, g.run.n, run.bx) : cupOffers(def.id, offerNo(g, def.id), half),   // (as on 쉬움: atLevel raises them)
      refreshCost: Math.round(def.fee * CUP_REFRESH_SHARE), refreshFree: g.freeRefresh !== today,
    };
  });
}

/**
 * 갱신: replaces a cup's three offered prizes. The first one of a local day is free, later ones cost
 * CUP_REFRESH_SHARE of the fee. { ok: true, cost, offers } | { ok: false, reason }: '없는 토너먼트예요' ·
 * the lock text · '진행 중인 토너먼트는 갱신할 수 없어요' · '코인이 부족해요'.
 */
export function refreshCup(save, cupId, now) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const g = lg(save);
  const def = cupDef(cupId);
  if (!def) return { ok: false, reason: '없는 토너먼트예요' };
  const lock = lockText(save, def);
  if (lock) return { ok: false, reason: lock };
  if (isObj(g.run) && g.run.cup === def.id) return { ok: false, reason: '진행 중인 토너먼트는 갱신할 수 없어요' };
  const today = L.todayKey(now);
  const free = g.freeRefresh !== today;
  const cost = free ? 0 : Math.round(def.fee * CUP_REFRESH_SHARE);
  if ((Number(save.coins) || 0) < cost) return { ok: false, reason: '코인이 부족해요' };
  addCoins(save, -cost);
  if (free) g.freeRefresh = today;
  g.cups[def.id] = offerNo(g, def.id) + 1;
  return { ok: true, cost, offers: cupOffers(def.id, g.cups[def.id]) };
}

/**
 * Enters a tournament with the finished team `at`: pays the fee, marks the team used and stores the run. level = its 난이도, for all three rounds.
 * { ok: true, run (cupRun) } | { ok: false, reason }: '없는 토너먼트예요' · '진행 중인 토너먼트를 먼저 끝내 주세요' ·
 * '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' · '이 팀은 이미 출전했어요' · the lock text · '코인이 부족해요'.
 */
export function startCup(save, at, cupId, rng = Math.random, now, level = 0) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const g = lg(save);
  const def = cupDef(cupId);
  if (!def) return { ok: false, reason: '없는 토너먼트예요' };
  if (waits(save)) return { ok: false, reason: waits(save) };
  if (cupRun(save)) return { ok: false, reason: '진행 중인 토너먼트를 먼저 끝내 주세요' };
  const t = findTeam(save, at);
  if (!t) return { ok: false, reason: '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' };
  if (t.used) return { ok: false, reason: '이 팀은 이미 출전했어요' };
  const lock = lockText(save, def);
  if (lock) return { ok: false, reason: lock };
  const fee = feeOf(def, !!t.bestxi); // the 베스트 VII pays half, as it wins half
  if ((Number(save.coins) || 0) < fee) return { ok: false, reason: '코인이 부족해요' };
  addCoins(save, -fee);
  g.stat.paid += fee;
  g.stat.cp += 1;
  if (t.bestxi) {
    g.run = { cup: def.id, at: 0, n: offerNo(g, def.id), formation: t.formation, ids: t.ids.slice(), won: 0, seed: newSeed(rng), bx: true };
  } else {
    markUsed(g, t.at);
    g.run = { cup: def.id, at: t.at, n: offerNo(g, def.id), formation: t.formation, ids: t.ids.slice(), won: 0, seed: newSeed(rng) };
  }
  const up = cupDay(save, def.id, now).up;
  if (up) g.run.up = up;
  if (levelNo(level)) g.run.v = levelNo(level);
  countCup(g, def.id, now);
  return { ok: true, run: cupRun(save) };
}

/** Puts a won prize into the save: { ...offer, cards: [{ id, isNew }] } (the cards it brought, for the screen). */
function grant(save, offer, rng) {
  const cards = [];
  let tickets = null;
  const add = (id) => {
    const got = L.addCopy(save, id);
    cards.push({ id, isNew: got.isNew });
  };
  // a pack's cards come with stars now and then, as from every pack (logic.addPackCard)
  const addFromPack = (id) => {
    const got = L.addPackCard(save, id, rng);
    cards.push(got.stars ? { id, isNew: got.isNew, stars: got.stars, raised: got.raised } : { id, isNew: got.isNew });
  };
  if (offer.kind === 'card') {
    for (let i = 0; i < offer.n; i++) add(offer.cardId);
  } else if (offer.kind === 'pack') {
    for (let i = 0; i < offer.n; i++) for (const id of L.drawPack(offer.grade, rng)) addFromPack(id);
    for (let i = 0; i < offer.n; i++) tickets = TK.sum(tickets, TK.roll(save, TK.T.pack[packGradeOf(offer.grade)], rng));
  } else if (offer.kind === 'item') {
    if (!isObj(save.inv)) save.inv = { reroll: 0, charm: 0, mom: 0, pick: 0 };
    save.inv[offer.key] = Math.min(99999, (Math.max(0, Math.trunc(Number(save.inv[offer.key])) || 0)) + offer.n);
  }
  return { ...offer, cards, ...(tickets ? { tickets } : {}) };
}

/**
 * Plays the next round of the tournament in progress (a draw goes to penalties). A win gives that round's
 * prize and lifts the run's 트로피 to its milestone; a loss ends the run (what was won stays; no 트로피 lost).
 * { ok: false, reason: '진행 중인 토너먼트가 없어요' } |
 * { ok: true, def, round (1..3), roundName, team, opp, match, won, prize (granted offer | null), trophies (gained now),
 *   done, champion, before, after, promoted }
 */
export function playCupRound(save, rng = Math.random, now) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const g = lg(save);
  if (waits(save)) return { ok: false, reason: waits(save) };
  const run = cupRun(save);
  if (!run) return { ok: false, reason: '진행 중인 토너먼트가 없어요' };
  const def = run.def;
  const k = run.won;                       // 0-based round index
  const seed = newSeed(rng);
  const c = cupCtx(save, run, seed);
  if (c.m.pk) {
    // level after normal time: the player takes the shootout (see 승부차기 above); nothing is booked yet
    g.pk = { k: 'c', id: def.id, at: run.at, formation: run.formation, ids: run.ids.slice(), seed, opp: c.opp.squad, gf: c.m.goals.DT, ga: c.m.goals.OP, fee: 0, my: [], op: [] };
    if (run.bx) g.pk.bx = true;
    if (OPP_FORM) g.pk.fm = 1;
    return pendingMatch(save);
  }
  return settleCup(save, { run, def, k, r: c.r, opp: c.opp, mine: c.mine, match: publicMatch(c.m), won: c.m.winner === 'DT' }, now);
}

/** The two teams and the match of the run's next round for a seed (c.r = the stream the prize is drawn from). */
function cupCtx(save, run, seed, form = true) {
  const r = mulberry32(seed);
  const mine = teamPower(save, run.formation, run.ids);
  const target = cupTargets(run.def, mine.team)[run.won];
  const like = run.def.like || run.def, opp = opponent(r, target, '', like.lv, isRaised(target, like.opp[run.won]), form);
  const m = simulateMatch(mine.team, opp.team, Math.floor(r() * 4294967296) >>> 0, { ko: true });
  return { r, opp, mine, m };
}

/** Books a finished tournament round (c.won) and returns playCupRound's result. */
function settleCup(save, c, now) {
  const g = lg(save);
  const { run, def, k, r, opp, mine, won } = c;
  const m = c.match;
  const seasonEnd = syncSeason(save, now);
  const before = leagueInfo(save);

  let prize = null, trophies = 0, promoted = 0, tickets = booked(save);
  if (won) {
    g.stat.w += 1;
    trophies = run.offers[k].gain;   // the number on the round's row
    g.tr += trophies;
    prize = grant(save, run.offers[k], r);
    promoted = promote(g);
  } else {
    g.stat.l += 1;
  }
  const champion = won && k === CUP_ROUNDS.length - 1;
  const done = !won || champion;
  if (champion) { g.stat.cw += 1; tickets = TK.sum(tickets, TK.claimed(save, TK.T.cup[def.id], def.id, now)); }
  if (prize && prize.tickets) tickets = TK.sum(tickets, prize.tickets);
  if (done) {
    g.cups[def.id] = offerNo(g, def.id) + 1; // new prizes next time
    g.run = null;
  } else {
    g.run.won = k + 1;
  }
  pushLog(g, { t: toDate(now).getTime(), k: 'c', id: def.id, opp: opp.squad, r: won ? 'W' : 'L', gf: m.gf, ga: m.ga, pk: m.pk, dc: k === 0 ? -feeOf(def, !!run.bx) : 0, dt: trophies, rd: k + 1, ...(run.v ? { v: run.v } : {}) });
  const season = noteSeason(save, now);
  const goals = L.noteLeagueMatch(save, won, now, { kind: 'c', id: def.id, formation: run.formation, ids: run.ids, gf: m.gf, drafted: !run.bx, champion });

  return {
    ok: true, def, round: k + 1, roundName: CUP_ROUNDS[k],
    team: { at: run.at, formation: run.formation, ids: run.ids.slice(), power: mine.power, stars: mine.stars, players: mine.team.players },
    opp: { squad: opp.squad, lab: opp.lab, short: opp.short, label: opp.label, power: opp.power, players: opp.team.players },
    match: m, won, prize, trophies, half: run.bx, v: run.v, done, champion,
    before, after: leagueInfo(save), promoted, season, seasonEnd, goals, tickets,
  };
}

// ---------------------------------------------------------------------------
// 친선 경기 · 온라인 토너먼트 (the user's "여기에 온라인 토너먼트 하고 친선 경기도 추가해" on the 경기장 tabs, 2026-12-20).
// Both play against other accounts' 베스트 VII as their profiles show it (profile.js readProfile: { formation, ids,
// stars }): the opponent's team is built here from those cards, never from numbers the other account wrote, and the
// match is simulated on this device like every other match. There is no live two-player match.
// - 친선 경기: one match of a team that can play against a friend's 베스트 VII. Nothing is paid, won, lost, used up or
//   written: the save stays as it is.
// - 온라인 토너먼트: eight teams, the three knockout rounds. The seven others are taken when the run starts and kept in
//   save.league.on (ONLINE_SEATS seats: an account's 베스트 VII as it was then, or a lab squad where no account fills
//   the seat), so the bracket never changes under the player and later rounds need no network. The other ties are
//   decided by the run's seed. A level match is the player's own 승부차기, like every knockout match.
// ---------------------------------------------------------------------------

const SEAT_UID_RE = /^[A-Za-z0-9_\-.~:@+]{1,128}$/;
/** How many of the nearest accounts the seven seats are drawn from. */
const ONLINE_NEAR = 14;
/** A lab squad that fills a seat is this many OVR around the player's 경기력. */
const ONLINE_BOT_SPREAD = 3;

/** What the screens get of an opponent: a lab squad, or (player: true, uid) another account's 베스트 VII. */
function oppOut(o) {
  const out = { squad: o.squad, lab: o.lab, short: o.short, label: o.label, power: o.power, players: o.team.players };
  if (o.player) { out.player = true; out.uid = o.uid; }
  return out;
}

/**
 * A profile's 베스트 VII ({ formation, ids: [7], stars: [7] }) as a team that plays: { team, power } or null when it is
 * not one. Each card plays with OVR + the team's chemistry bonus (cap 99) + its stars' bonus, as the owner's does.
 */
export function xiTeam(xi) {
  try {
    if (!isObj(xi) || typeof xi.formation !== 'string' || !hasOwn(FORMATIONS, xi.formation) || !validIds(xi.ids)) return null;
    const ts = L.teamStats(xi.formation, xi.ids);
    const st = Array.isArray(xi.stars) ? xi.stars : [];
    const boosts = xi.ids.map((id, i) => Math.max(0, Math.min(L.ENH_MAX, Math.trunc(Number(st[i])) || 0)) * L.enhGain(id));
    const team = dreamTeam(xi.ids, DB, { chemBonus: ts.chemBonus, boosts });
    return { team, power: Math.round(meanOvr(team.players)) };
  } catch {
    return null;
  }
}

/**
 * 친선 경기: the team `at` (any team that can play; it is not used up) against a friend's 베스트 VII.
 * friend = { uid, name, xi } (a profile). A draw stays a draw. Nothing in the save changes.
 * { ok: false, reason }: '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' · '이 팀은 이미 출전했어요' · '상대의 베스트 VII가 아직 없어요'.
 * Else playStadium's shape: { ok: true, kind: 'f', friendly: true, def: { id: 'friendly', name: '친선 경기' }, twist: '',
 *   team, opp: { player: true, uid, squad: '', lab: '', short (their name), label: '베스트 VII', power, players },
 *   match, result, fee: 0, coins: 0, trophies: 0, half: false, prize: 0, before, after (the same leagueInfo), ... }
 */
export function playFriendly(save, at, friend, rng = Math.random) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const t = findTeam(save, at);
  if (!t) return { ok: false, reason: '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' };
  if (t.used) return { ok: false, reason: '이 팀은 이미 출전했어요' };
  const x = isObj(friend) ? xiTeam(friend.xi) : null;
  if (!x) return { ok: false, reason: '상대의 베스트 VII가 아직 없어요' };
  const mine = teamPower(save, t.formation, t.ids);
  const m = simulateMatch(mine.team, x.team, newSeed(rng), { ko: false });
  const info = leagueInfo(save);
  const name = L.cleanName(friend.name) || '플레이어';
  return {
    ok: true, kind: 'f', friendly: true, def: { id: 'friendly', name: '친선 경기' }, twist: '',
    team: { at: t.at, formation: t.formation, ids: t.ids.slice(), power: mine.power, stars: mine.stars, players: mine.team.players },
    opp: oppOut({ team: x.team, player: true, uid: typeof friend.uid === 'string' ? friend.uid : '', squad: '', lab: '', short: name, label: '베스트 VII', power: x.power }),
    match: publicMatch(m), result: m.winner === 'DT' ? 'W' : m.winner === 'OP' ? 'L' : 'D',
    fee: 0, coins: 0, trophies: 0, half: false, prize: 0,
    before: info, after: info, promoted: 0, relegated: false, shieldUsed: false, pack: null,
  };
}

/**
 * 추천 오버롤 and 예상 승률 (the user's "경기별 추천 오버롤도 넣어", 2026-12-20, and "경기장 별 추천 오버롤을 더
 * 잘맞게", 2026-12-21). Both are read from league-data's WIN_CURVES, the win rates measured with the real engine
 * for each kind of match, so they say what really happens there:
 * - winOdds(def, power): { win, draw, loss } in percent for a team of that 경기력 at a stadium / special
 *   (def = { opp, twist }; a number is a plain match against that strength).
 * - recOvr(def): the lowest 경기력 that wins there at least REC_WINS[league] percent of the time (league-data.js; seven
 *   matches in ten below, a closer contest in the upper leagues; REC_WIN where no league is given).
 *   Until 2026-12-21 it was the opponent's strength + 5 everywhere, which asked for more than a plain stadium
 *   needs (+4 wins 72 %, +5 85 %) and did not know 5 대 5, 케미 2배, 무승부 없음 or a tournament's three rounds.
 * - cupOdds(def, power): the chance in percent to win all three rounds of a tournament (def.opp = the three
 *   strengths); cupRec(def): the lowest 경기력 that takes the cup at least CUP_REC_WIN percent of the time.
 */
export const REC_WIN = 70;
export const CUP_REC_WIN = 50;
const curveKind = (twist, ko = false) => (ko || twist === 'nodraw' ? 'ko' : twist === 'five' ? 'five' : twist === 'chem2' ? 'chem2' : 'plain');
function curveAt(arr, margin) {
  const x = Math.max(0, Math.min(arr.length - 1, margin - WIN_CURVE_FROM));
  const i = Math.floor(x);
  const k = Math.min(arr.length - 1, i + 1);
  return arr[i] + (arr[k] - arr[i]) * (x - i);
}
function oddsOf(kind, margin) {
  const c = WIN_CURVES[kind] || WIN_CURVES.plain;
  const win = curveAt(c.win, margin);
  const loss = Math.min(100 - win, curveAt(c.loss, margin));
  // the draw is what the rounded win and loss leave: rounding all three by themselves gave 99 or 101 in all
  const w = Math.round(win);
  const l = Math.min(100 - w, Math.round(loss));
  return { win: w, draw: 100 - w - l, loss: l };
}
const recDef = (def) => (isObj(def) ? { opp: Number(def.opp) || 0, twist: def.twist || '' } : { opp: Number(def) || 0, twist: '' });
export function winOdds(def, power) {
  const d = recDef(def);
  return oddsOf(curveKind(d.twist), (Number(power) || 0) - (isObj(def) ? oppFor(def, power) : d.opp));
}
/**
 * The chances of this very team, exactly (2026-12-22): every lab squad that may come, with every strength it may have
 * that day (opponent), by the goals' own odds (sim.matchOdds) - so the number on a card is the engine's, whatever the
 * team's lines, chemistry or stars, and in 5 대 5 and 케미 2배 too. The curves above are for a typical team of a 경기력: the
 * 추천 오버롤 comes from them. A knockout that is level is an even 승부차기.
 * - teamOdds(save, def, team): { win, draw, loss } in percent at a stadium / special; team = { formation, ids }.
 * - teamCupOdds(save, def, team): the chance in percent to win all three rounds of a tournament (def.up counted).
 * - oppRange(save, def, team): the weakest and the strongest 상대 전력 that may come there.
 */
let squadsMemo = null;
function squadStrengths() {
  if (!squadsMemo) {
    squadsMemo = DB.squads.map((q) => {
      const seven = squadTeam(q.id, DB).players, five = fiveOf(seven);
      return { mean: q.strength, all: strength({ players: seven }), five: strength({ players: five }), fiveMean: meanOvr(five) };
    });
  }
  return squadsMemo;
}
function oddsAgainst(team, target, twist = '') {
  const mine = strength(team), half = OPP_FORM;
  let win = 0, draw = 0;
  for (const q of squadStrengths()) {
    const base = twist === 'five' ? q.five : q.all, from = target - q.mean;
    for (let lift = Math.round(from - half); lift <= Math.round(from + half); lift++) {
      // the share of the days whose strength rounds to this lift (without a form there is one day only)
      const share = OPP_FORM ? Math.max(0, Math.min(from + half, lift + 0.5) - Math.max(from - half, lift - 0.5)) / (2 * half) : lift === Math.round(from) ? 1 : 0;
      if (!share) continue;
      const o = matchOdds(mine, { atk: base.atk + lift, def: base.def + lift });
      win += share * o.win;
      draw += share * o.draw;
    }
  }
  const n = squadStrengths().length;
  return { win: win / n, draw: draw / n };
}
export function teamOdds(save, def, team) {
  const twist = def.twist || '', mine = teamPower(save, team.formation, team.ids, twist).team;
  const o = oddsAgainst(mine, targetFor(def, mine), twist);
  const w = twist === 'nodraw' ? o.win + o.draw / 2 : o.win, d = twist === 'nodraw' ? 0 : o.draw;
  const win = Math.round(100 * w), loss = Math.min(100 - win, Math.round(100 * (1 - w - d)));
  return { win, draw: 100 - win - loss, loss };
}
export function teamCupOdds(save, def, team) {
  const mine = teamPower(save, team.formation, team.ids).team;
  let p = 1;
  for (const opp of cupTargets(def, mine)) { const o = oddsAgainst(mine, opp); p *= o.win + o.draw / 2; }
  return Math.round(100 * p);
}
/** { lo, hi, up }: the 상대 전력 this team may meet at a stadium / special (null: any team up to the 추천 오버롤); up = raised to keep up with it. */
export function oppRange(save, def, team = null) {
  const twist = def.twist || '', like = def.like || def, target = team ? targetFor(def, teamPower(save, team.formation, team.ids, twist).team) : like.opp;
  let lo = Infinity, hi = 0;
  for (const q of squadStrengths()) {
    const shown = (day) => Math.round((twist === 'five' ? q.fiveMean : q.mean) + Math.round(target + day - q.mean));
    lo = Math.min(lo, shown(-OPP_FORM));
    hi = Math.max(hi, shown(OPP_FORM));
  }
  return { lo, hi, up: isRaised(target, like.opp) };
}
export function recOvr(def) {
  if (isObj(def) && def.like) {
    const kind = curveKind(def.twist), goal = REC_WINS[def.like.lv] || REC_WIN;
    for (let p = Math.round(def.like.opp); p < 200; p++) if (curveAt(WIN_CURVES[kind].win, p - oppFor(def, p)) >= goal) return p;
  }
  const d = recDef(def);
  const c = (WIN_CURVES[curveKind(d.twist)] || WIN_CURVES.plain).win;
  const goal = (isObj(def) && REC_WINS[def.lv]) || REC_WIN;
  let m = c.findIndex((w) => w >= goal);
  if (m < 0) m = c.length - 1;
  return Math.round(d.opp) + WIN_CURVE_FROM + m;
}
export function cupOdds(def, power) {
  const opp = cupOppFor(isObj(def) ? def : null, power);
  let p = 1;
  for (const o of opp) p *= curveAt(WIN_CURVES.ko.win, (Number(power) || 0) - (Number(o) || 0)) / 100;
  return Math.round(p * 100);
}
export function cupRec(def) {
  if (isObj(def) && def.like) for (let p = Math.round(def.like.opp[2]); p < 200; p++) if (cupOdds(def, p) >= CUP_REC_WIN) return p;
  const up = isObj(def) ? Math.max(0, Number(def.up) || 0) : 0;
  const opp = isObj(def) && Array.isArray(def.opp) && def.opp.length ? def.opp.map((o) => (Number(o) || 0) + up) : [0];
  const top = Math.round(Math.max(...opp));
  let rec = top + 13;
  for (let p = top + WIN_CURVE_FROM; p <= top + 13; p++) if (cupOdds({ opp }, p) >= CUP_REC_WIN) { rec = p; break; }
  return rec;
}

/** How many of the nearest accounts (by 경기력) an 온라인 대전 picks its rival from. */
const DUEL_NEAR = 5;
/**
 * The rival of an 온라인 대전: one of the DUEL_NEAR accounts of `pool` (other accounts' profiles) whose 베스트 VII is
 * nearest to `myPower`, drawn by rng. { uid, name, xi, power } or null when no account has a 베스트 VII that plays.
 */
/** The accounts of `pool` that can be an 온라인 대전's rival, nearest 경기력 first: [{ uid, name, xi, power }]. */
export function duelRivals(pool, myPower) {
  const mine = Number(myPower) || 0;
  const seen = new Set();
  const cands = [];
  for (const p of Array.isArray(pool) ? pool : []) {
    if (!isObj(p) || typeof p.uid !== 'string' || !SEAT_UID_RE.test(p.uid) || seen.has(p.uid)) continue;
    const x = xiTeam(p.xi);
    if (!x) continue;
    seen.add(p.uid);
    cands.push({ p, power: x.power });
  }
  cands.sort((a, b) => (Math.abs(a.power - mine) - Math.abs(b.power - mine)) || (a.p.uid < b.p.uid ? -1 : a.p.uid > b.p.uid ? 1 : 0));
  return cands.map((c) => ({
    uid: c.p.uid,
    name: L.cleanName(c.p.name) || (typeof c.p.code === 'string' && /^[A-Z2-9]{1,12}$/.test(c.p.code) ? `플레이어 ${c.p.code}` : '플레이어'),
    xi: c.p.xi,
    power: c.power,
  }));
}
export function duelRival(pool, myPower, rng = Math.random) {
  const near = duelRivals(pool, myPower).slice(0, DUEL_NEAR);
  if (!near.length) return null;
  return near[Math.min(near.length - 1, Math.floor(rand(rng) * near.length))];
}

/** What an 온라인 대전 gives the team that plays it: { coins, trophies, lose } (half for the 베스트 VII). */
export function duelOffer(half = false, save = null) {
  // by the league of the save (league-data.js duelDef); without a save the flat amounts
  const d = duelDef(isObj(save) ? leagueInfo(save).lv : 0);
  return { coins: half ? halfPrize(d.coins) : d.coins, trophies: half ? halfPrize(d.trophies) : d.trophies, lose: half ? halfPrize(d.lose) : d.lose };
}

/**
 * 온라인 대전: the team `at` against `rival` ({ uid, name, xi }: duelRival's pick). A drafted team is used up (one 출전),
 * the 베스트 VII plays any number of times for half. Settled in the save before it returns, like playStadium.
 * { ok: false, reason }: the waiting shootout · '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' · '이 팀은 이미 출전했어요' ·
 * '상대의 베스트 VII가 아직 없어요'. Else playStadium's shape with kind 'd', duel: true, def DUEL, a player opponent.
 */
export function playDuel(save, at, rival, rng = Math.random, now) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  if (waits(save)) return { ok: false, reason: waits(save) };
  const t = findTeam(save, at);
  if (!t) return { ok: false, reason: '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' };
  if (t.used) return { ok: false, reason: '이 팀은 이미 출전했어요' };
  const x = isObj(rival) ? xiTeam(rival.xi) : null;
  if (!x) return { ok: false, reason: '상대의 베스트 VII가 아직 없어요' };
  const mine = teamPower(save, t.formation, t.ids);
  const m = simulateMatch(mine.team, x.team, newSeed(rng), { ko: false });
  return settleDuel(save, { t, mine, pm: publicMatch(m), rival, oppPlayers: x.team.players, oppPower: x.power }, now);
}

/** An 온라인 대전 with its score known: coins, 트로피, the log; the result in playStadium's shape. */
function settleDuel(save, { t, mine, pm, rival, oppPlayers, oppPower, given = false }, now) {
  const g = lg(save);
  const half = !!t.bestxi;
  const offer = duelOffer(half, save);
  const result = pm.winner === 'DT' ? 'W' : pm.winner === 'OP' ? 'L' : 'D';
  const before = leagueInfo(save);
  let coins = 0, trophies = 0, promoted = 0;
  const tickets = booked(save);
  if (result === 'W') {
    coins = offer.coins;
    trophies = offer.trophies;
    addCoins(save, coins);
    earned(save, coins);
    g.stat.w += 1;
    g.stat.won += coins;
    g.tr += trophies;
    promoted = promote(g);
  } else if (result === 'L') {
    trophies = -Math.min(g.tr, offer.lose);
    g.tr += trophies;
    g.stat.l += 1;
  } else {
    g.stat.d += 1;
  }
  if (!half) markUsed(g, t.at);
  pushLog(g, { t: toDate(now).getTime(), k: 'd', id: DUEL.id, opp: '', r: result, gf: pm.gf, ga: pm.ga, pk: null, dc: coins, dt: trophies });
  const goals = L.noteLeagueMatch(save, result === 'W', now, given ? null : { kind: 'd', id: DUEL.id, formation: t.formation, ids: t.ids, gf: pm.gf, drafted: !half });
  const name = L.cleanName(rival.name) || '플레이어';
  return {
    ok: true, kind: 'd', duel: true, def: DUEL, twist: '',
    team: { at: t.at, formation: t.formation, ids: t.ids.slice(), power: mine.power, stars: mine.stars, players: mine.team.players },
    opp: oppOut({ team: { players: oppPlayers }, player: true, uid: typeof rival.uid === 'string' ? rival.uid : '', squad: '', lab: '', short: name, label: '베스트 VII', power: oppPower }),
    match: pm, result, fee: 0, coins, trophies, half, prize: offer.coins,
    before, after: leagueInfo(save), promoted, relegated: false, shieldUsed: false, pack: null, goals, tickets,
  };
}

/* ----- the hand-played 온라인 대전 (live-sim.js, live-net.js; the user's "두 사람이 동시에 조작", 2026-12-20) ----- */

/**
 * The team `at` as it goes into a hand-played 온라인 대전, without changing anything:
 * { ok: true, half, offer, team: { at, formation, ids, power, stars, players } } or { ok: false, reason } (the waiting
 * shootout · no team · a team that already played · a match that has kicked off and is not settled).
 */
export function liveDuelTeam(save, at) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const g = lg(save);
  if (waits(save)) return { ok: false, reason: waits(save) };
  if (g.dl) return { ok: false, reason: '끝나지 않은 온라인 대전이 있어요' };
  const t = findTeam(save, at);
  if (!t) return { ok: false, reason: '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' };
  if (t.used) return { ok: false, reason: '이 팀은 이미 출전했어요' };
  const mine = teamPower(save, t.formation, t.ids);
  const half = !!t.bestxi;
  return { ok: true, half, offer: duelOffer(half, save), team: { at: t.at, formation: t.formation, ids: t.ids.slice(), power: mine.power, stars: mine.stars, players: mine.team.players } };
}

/**
 * The team for a 연습 against the computer (the user's "다른 플레이어가 없으면 컴퓨터랑 연습하기도 지원하게", 2026-12-20): the
 * team `at` whether it already played or not, else the 베스트 VII. Nothing changes, nothing is used up.
 * { ok: true, team: { at, formation, ids, power, players } } or { ok: false, reason }.
 */
export function practiceTeam(save, at) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const t = findTeam(save, at) || bestXITeam(save);
  if (!t) return { ok: false, reason: '연습할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' };
  const mine = teamPower(save, t.formation, t.ids);
  return { ok: true, team: { at: t.at, formation: t.formation, ids: t.ids.slice(), power: mine.power, players: mine.team.players } };
}

/**
 * Kick-off of a hand-played 온라인 대전: from now on the match counts. It is noted in the save (league.dl), so a
 * player who closes the game in the middle finds it settled as a defeat the next time (forfeitLiveDuel).
 */
export function startLiveDuel(save, at, now) {
  const r = liveDuelTeam(save, at);
  if (!r.ok) return r;
  lg(save).dl = { t: toDate(now).getTime(), at: r.team.at };
  return r;
}

/** The hand-played 온라인 대전 that has kicked off and is not settled: { t, at } or null. */
export function liveDuelPending(save) {
  const g = isObj(save) ? lg(save) : null;
  return g && g.dl ? { t: g.dl.t, at: g.dl.at } : null;
}

const LIVE_SCORE_MAX = 30;
/** The goals of a played match (live-sim liveResult), checked. */
const liveScorers = (live) => (isObj(live) && Array.isArray(live.scorers) ? live.scorers : []).filter(isObj).slice(0, LIVE_SCORE_MAX * 2).map((s) => ({
  team: s.team === 'OP' ? 'OP' : 'DT', id: typeof s.id === 'string' ? s.id : '', name: L.cleanName(s.name) || (s.name === '자책골' ? '자책골' : '선수'),
  minute: Math.max(1, Math.min(90, Math.round(Number(s.minute)) || 1)),
}));
/**
 * Full time (or the end by other means) of the hand-played 온라인 대전 that startLiveDuel noted.
 * rival = { uid, name, power, players: [{ id, name, pos, ovr }] } (what the other browser said of itself),
 * live = { gf, ga, scorers: [{ team: 'DT' | 'OP', id, name, minute }] } (live-sim liveResult for my side),
 * forfeit = '' | 'win' (the other left: I win, 3:0 at least) | 'loss' (I left: I lose, 0:3 at least).
 * playDuel's result shape with live: true and forfeit; { ok: false } when no such match is noted.
 */
export function finishLiveDuel(save, rival, live, forfeit = '', now) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const g = lg(save);
  const dl = g.dl;
  if (!dl) return { ok: false, reason: '진행 중인 온라인 대전이 없어요' };
  g.dl = null;
  const t = findTeam(save, dl.at);
  if (!t) return { ok: false, reason: '출전한 팀을 찾을 수 없어요' };
  const n = (v) => Math.max(0, Math.min(LIVE_SCORE_MAX, Math.floor(Number(v)) || 0));
  let gf = n(isObj(live) ? live.gf : 0), ga = n(isObj(live) ? live.ga : 0);
  // a win that was not there yet when the other left counts for the league as ever, but for no goal of the week or of months: two
  // friends who leave each other's matches would have the 칭호 in an afternoon
  const given = forfeit === 'win' && gf <= ga;
  if (forfeit === 'win' && gf <= ga) gf = Math.max(3, ga + 1);
  if (forfeit === 'loss' && ga <= gf) ga = Math.max(3, gf + 1);
  const scorers = liveScorers(live);
  const r = isObj(rival) ? rival : {};
  const oppPlayers = (Array.isArray(r.players) ? r.players : []).filter(isObj).slice(0, 7).map((p, i) => ({
    id: typeof p.id === 'string' ? p.id : `x${i}`, person: '', name: L.cleanName(p.name) || `${i + 1}번`,
    pos: ['GK', 'DF', 'MF', 'FW'].includes(p.pos) ? p.pos : 'MF', ovr: Math.max(1, Math.min(OVR_MAX, Math.round(Number(p.ovr)) || 70)), lab: '',
  }));
  const oppPower = oppPlayers.length ? Math.round(oppPlayers.reduce((a, p) => a + p.ovr, 0) / oppPlayers.length) : 0;
  const mine = teamPower(save, t.formation, t.ids);
  const pm = { gf, ga, pk: null, winner: gf > ga ? 'DT' : gf < ga ? 'OP' : null, scorers, mom: null };
  const out = settleDuel(save, { t, mine, pm, rival: { uid: r.uid, name: r.name }, oppPlayers, oppPower, given }, now);
  out.live = true;
  out.forfeit = forfeit === 'win' || forfeit === 'loss' ? forfeit : '';
  return out;
}

/**
 * A hand-played 온라인 대전 that kicked off and was never settled (the game was closed in the middle): a 0:3 defeat.
 * { ok: true, trophies (what was lost, 0 or less) } or { ok: false } when there is none.
 */
export function forfeitLiveDuel(save, now) {
  if (!liveDuelPending(save)) return { ok: false };
  const out = finishLiveDuel(save, { uid: '', name: '', players: [] }, { gf: 0, ga: 0, scorers: [] }, 'loss', now);
  return out.ok ? { ok: true, trophies: out.trophies } : { ok: false };
}

/** A stored seat as a team: { team, player, uid, squad, lab, short, label, name, power } or null. */
function seatTeam(seat) {
  if (!isObj(seat)) return null;
  if (typeof seat.b === 'string') {
    if (!hasOwn(DB.squadById, seat.b)) return null;
    const sq = DB.squadById[seat.b];
    const team = squadTeam(sq.id, DB, { shift: Math.trunc(Number(seat.sh)) || 0 });
    const short = LAB[sq.lab].short;
    return { team, player: false, uid: '', squad: sq.id, lab: sq.lab, short, label: sq.label, name: `${short} ${sq.label}`, power: Math.round(meanOvr(team.players)) };
  }
  if (typeof seat.u !== 'string' || !SEAT_UID_RE.test(seat.u)) return null;
  const x = xiTeam({ formation: seat.f, ids: seat.ids, stars: seat.st });
  if (!x) return null;
  const name = L.cleanName(seat.n) || '플레이어';
  return { team: x.team, player: true, uid: seat.u, squad: '', lab: '', short: name, label: '베스트 VII', name, power: x.power };
}

/**
 * The seven seats of a new 온라인 토너먼트. pool = other accounts' profiles (profile.js readProfile); those with a
 * 베스트 VII that plays are sorted by how near their 경기력 is to `myPower`, the seats are drawn from the ONLINE_NEAR
 * nearest, and lab squads shifted to about `myPower` take what is left. The order (the bracket) is shuffled.
 */
export function onlineSeats(pool, myPower, rng = Math.random) {
  const mine = Number(myPower) || 0;
  const seen = new Set();
  const cands = [];
  for (const p of Array.isArray(pool) ? pool : []) {
    if (!isObj(p) || typeof p.uid !== 'string' || !SEAT_UID_RE.test(p.uid) || seen.has(p.uid)) continue;
    const x = xiTeam(p.xi);
    if (!x) continue;
    seen.add(p.uid);
    cands.push({ p, power: x.power });
  }
  cands.sort((a, b) => (Math.abs(a.power - mine) - Math.abs(b.power - mine)) || (a.p.uid < b.p.uid ? -1 : a.p.uid > b.p.uid ? 1 : 0));
  const shuffle = (list) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.min(i, Math.floor(rand(rng) * (i + 1)));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const seats = shuffle(cands.slice(0, ONLINE_NEAR)).slice(0, ONLINE_SEATS).map(({ p }) => ({
    u: p.uid,
    n: L.cleanName(p.name) || (typeof p.code === 'string' && /^[A-Z2-9]{1,12}$/.test(p.code) ? `플레이어 ${p.code}` : '플레이어'),
    f: p.xi.formation,
    ids: p.xi.ids.slice(),
    st: p.xi.ids.map((_, i) => Math.max(0, Math.min(L.ENH_MAX, Math.trunc(Number(Array.isArray(p.xi.stars) ? p.xi.stars[i] : 0)) || 0))),
  }));
  while (seats.length < ONLINE_SEATS) {
    const squad = DB.squads[Math.min(DB.squads.length - 1, Math.floor(rand(rng) * DB.squads.length))];
    const target = mine + Math.round((rand(rng) * 2 - 1) * ONLINE_BOT_SPREAD);
    seats.push({ b: squad.id, sh: Math.max(-60, Math.min(60, Math.round(target - squad.strength))) });
  }
  return shuffle(seats);
}

/** The run in save.league.on with its teams, or null (a run this game cannot rebuild is not a run). */
function onlineState(save) {
  const g = isObj(save) && isObj(save.league) ? save.league : null;
  const on = g && isObj(g.on) ? g.on : null;
  if (!on || !validIds(on.ids) || !Array.isArray(on.opps) || on.opps.length !== ONLINE_SEATS) return null;
  const teams = on.opps.map(seatTeam);
  if (teams.some((t) => !t)) return null;
  const won = Math.max(0, Math.min(CUP_ROUNDS.length - 1, Math.trunc(Number(on.won)) || 0));
  const bx = on.bx === true;
  // the ties the player is not in: always the same for the run's seed
  const r = mulberry32(((Number(on.seed) >>> 0) ^ 0x6f6e6c69) >>> 0);
  const tie = (a, b) => (simulateMatch(teams[a].team, teams[b].team, Math.floor(r() * 4294967296) >>> 0, { ko: true }).winner === 'DT' ? a : b);
  const quarters = [tie(1, 2), tie(3, 4), tie(5, 6)];
  const semi = tie(quarters[1], quarters[2]);
  const od = onlineDef(on.lv || 0); // the league the run was entered in
  const prizes = od.coins.map((c, i) => ({ coins: bx ? halfPrize(c) : c, trophies: bx ? halfPrize(od.trophies[i]) : od.trophies[i] }));
  return { on, teams, won, bx, quarters, semi, path: [0, quarters[0], semi], prizes, fee: Math.max(0, Number(on.fee) || 0) };
}

/**
 * The 온라인 토너먼트 in progress, or null: { def, at, bx, formation, ids, won, round (1..3, the next one), roundName,
 *   power, fee, seats: [{ name, power, player, uid, lab }] (the seven others), path: [seat, seat, seat] (the player's
 *   opponents by round), next (the seat of the next match), prizes: [{ coins, trophies }] (as this run gets them),
 *   bracket: { quarters: [[ME, 0], [1, 2], [3, 4], [5, 6]], quarterWinners: [ME, s, s, s], semis: [[ME, s], [s, s]],
 *   semiWinners: [ME, s], final: [ME, s] } } - ME = ONLINE_ME (-1), s = a seat index. The other ties' winners are part
 * of the run from its start; the screen shows a round's winners once the player has won that round.
 */
export const ONLINE_ME = -1;
export function onlineRun(save) {
  const st = onlineState(save);
  if (!st) return null;
  const { on, teams, won, quarters, semi } = st;
  const seats = teams.map((t) => ({ name: t.name, power: t.power, player: t.player, uid: t.uid, lab: t.lab }));
  return {
    def: ONLINE, at: on.at, bx: st.bx, formation: on.formation, ids: on.ids.slice(), won, round: won + 1, roundName: CUP_ROUNDS[won],
    power: teamPower(save, on.formation, on.ids).power, fee: st.fee, seats, path: st.path.slice(), next: seats[st.path[won]], prizes: st.prizes,
    bracket: {
      quarters: [[ONLINE_ME, 0], [1, 2], [3, 4], [5, 6]], quarterWinners: [ONLINE_ME, quarters[0], quarters[1], quarters[2]],
      semis: [[ONLINE_ME, quarters[0]], [quarters[1], quarters[2]]], semiWinners: [ONLINE_ME, semi], final: [ONLINE_ME, semi],
    },
  };
}

/** What entering costs and gives: { fee, prizes: [{ coins, trophies }], canPay } for the chosen team (half = the 베스트 VII). */
export function onlineOffer(save, half = false) {
  const od = onlineDef(isObj(save) ? leagueInfo(save).lv : 0);
  const fee = feeOf(od, half);
  return {
    fee, canPay: Math.max(0, Number(isObj(save) ? save.coins : 0) || 0) >= fee,
    prizes: od.coins.map((c, i) => ({ coins: half ? halfPrize(c) : c, trophies: half ? halfPrize(od.trophies[i]) : od.trophies[i] })),
  };
}

/**
 * Enters the 온라인 토너먼트 with the team `at` against seven teams drawn from `pool` (onlineSeats): pays the fee, marks
 * a drafted team used and stores the run. { ok: true, run (onlineRun), players (seats other accounts fill) } |
 * { ok: false, reason }: the waiting 승부차기 · '진행 중인 온라인 토너먼트를 먼저 끝내 주세요' · '출전할 팀이 없어요. 드래프트를 먼저
 * 마쳐 주세요' · '이 팀은 이미 출전했어요' · '코인이 부족해요'. Nothing changes on a refusal.
 */
export function startOnline(save, at, pool, rng = Math.random, now) { // eslint-disable-line no-unused-vars -- now: like startCup
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const g = lg(save);
  if (waits(save)) return { ok: false, reason: waits(save) };
  if (onlineState(save)) return { ok: false, reason: '진행 중인 온라인 토너먼트를 먼저 끝내 주세요' };
  const t = findTeam(save, at);
  if (!t) return { ok: false, reason: '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' };
  if (t.used) return { ok: false, reason: '이 팀은 이미 출전했어요' };
  const bx = !!t.bestxi;
  const lvNow = leagueInfo(save).lv;
  const fee = feeOf(onlineDef(lvNow), bx); // the 베스트 VII pays half, as it wins half
  if ((Number(save.coins) || 0) < fee) return { ok: false, reason: '코인이 부족해요' };
  const opps = onlineSeats(pool, teamPower(save, t.formation, t.ids).power, rng);
  addCoins(save, -fee);
  g.stat.paid += fee;
  if (!bx) markUsed(g, t.at);
  g.on = { at: bx ? 0 : t.at, formation: t.formation, ids: t.ids.slice(), won: 0, seed: newSeed(rng), fee, opps };
  if (bx) g.on.bx = true;
  if (onlineDef(lvNow) !== ONLINE) g.on.lv = lvNow; // the run pays by the league it was entered in
  return { ok: true, run: onlineRun(save), players: opps.filter((o) => typeof o.u === 'string').length };
}

/** The two teams and the match of the run's next round for a seed. */
function onlineCtx(save, st, seed) {
  const r = mulberry32(seed);
  const opp = st.teams[st.path[st.won]];
  const mine = teamPower(save, st.on.formation, st.on.ids);
  const m = simulateMatch(mine.team, opp.team, Math.floor(r() * 4294967296) >>> 0, { ko: true });
  return { r, opp, mine, m };
}

/**
 * Plays the next round of the 온라인 토너먼트 in progress (level after normal time: the player's 승부차기). A win gives
 * that round's coins and 트로피; a loss ends the run (what was won stays; no 트로피 lost).
 * { ok: false, reason: '진행 중인 온라인 토너먼트가 없어요' } |
 * { ok: true, online: true, def (ONLINE), round (1..3), roundName, team, opp, match, won, prize: null, coins (won now),
 *   trophies (gained now), half, done, champion, before, after, promoted }
 */
export function playOnlineRound(save, rng = Math.random, now) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const g = lg(save);
  if (waits(save)) return { ok: false, reason: waits(save) };
  const st = onlineState(save);
  if (!st) return { ok: false, reason: '진행 중인 온라인 토너먼트가 없어요' };
  const seed = newSeed(rng);
  const c = onlineCtx(save, st, seed);
  if (c.m.pk) {
    // level after normal time: the player takes the shootout (see 승부차기 above); nothing is booked yet
    g.pk = { k: 'o', id: ONLINE.id, at: st.on.at, formation: st.on.formation, ids: st.on.ids.slice(), seed, opp: 'ON', gf: c.m.goals.DT, ga: c.m.goals.OP, fee: 0, my: [], op: [] };
    if (st.bx) g.pk.bx = true;
    return pendingMatch(save);
  }
  return settleOnline(save, { run: st, k: st.won, opp: c.opp, mine: c.mine, match: publicMatch(c.m), won: c.m.winner === 'DT' }, now);
}

/** Books a finished 온라인 토너먼트 round (c.won) and returns playOnlineRound's result. */
function settleOnline(save, c, now) {
  const g = lg(save);
  const { run, k, opp, mine, won } = c;
  const m = c.match;
  const seasonEnd = syncSeason(save, now);
  const before = leagueInfo(save);
  let coins = 0, trophies = 0, promoted = 0;
  const tickets = booked(save);
  if (won) {
    g.stat.w += 1;
    coins = run.prizes[k].coins;
    trophies = run.prizes[k].trophies;
    addCoins(save, coins);
    earned(save, coins);
    g.stat.won += coins;
    g.tr += trophies;
    promoted = promote(g);
  } else {
    g.stat.l += 1;
  }
  const champion = won && k === CUP_ROUNDS.length - 1;
  const done = !won || champion;
  if (done) g.on = null;
  else g.on.won = k + 1;
  pushLog(g, { t: toDate(now).getTime(), k: 'o', id: ONLINE.id, opp: opp.squad || '', r: won ? 'W' : 'L', gf: m.gf, ga: m.ga, pk: m.pk, dc: coins - (k === 0 ? run.fee : 0), dt: trophies, rd: k + 1 });
  const goals = L.noteLeagueMatch(save, won, now, { kind: 'o', id: ONLINE.id, formation: run.on.formation, ids: run.on.ids, gf: m.gf, drafted: !run.bx, champion });
  return {
    ok: true, online: true, def: ONLINE, round: k + 1, roundName: CUP_ROUNDS[k],
    team: { at: run.on.at, formation: run.on.formation, ids: run.on.ids.slice(), power: mine.power, stars: mine.stars, players: mine.team.players },
    opp: oppOut(opp), match: m, won, prize: null, coins, trophies, half: run.bx, done, champion,
    before, after: leagueInfo(save), promoted, seasonEnd, goals, tickets,
  };
}

// ---------------------------------------------------------------------------
// Records and share text
// ---------------------------------------------------------------------------

const defOf = (k, id) => (k === 's' ? STADIUMS : k === 'x' ? SPECIALS : k === 'o' ? [ONLINE] : k === 'd' ? [DUEL] : CUPS).find((d) => d.id === id) || null;
const RESULT_WORD = { W: '승', D: '무', L: '패' };

/**
 * For the 기록실 and the lobby: { info (leagueInfo), stat: { p, w, d, l, up, down, cp, cw, won, paid }, winRate (0..100 | null),
 *   log: [{ t, when, kind, name, round, opp, result, word, score, coins, trophies }] } newest first.
 */
export function leagueSummary(save) {
  const g = isObj(save) && isObj(save.league) ? save.league : newLeague();
  const st = { ...newLeague().stat, ...(isObj(g.stat) ? g.stat : {}) };
  const log = (Array.isArray(g.log) ? g.log : []).map((e) => {
    const def = isObj(e) ? defOf(e.k, e.id) : null;
    if (!def) return null;
    const sq = hasOwn(DB.squadById, e.opp) ? DB.squadById[e.opp] : null;
    const pk = Array.isArray(e.pk) ? ` (PK ${e.pk[0]}:${e.pk[1]})` : '';
    return {
      t: e.t, when: whenText(e.t), kind: e.k, name: placeName({ ...def, level: levelNo(e.v) }), round: e.k === 'c' || e.k === 'o' ? CUP_ROUNDS[(e.rd | 0) - 1] || '' : '',
      opp: sq ? `${LAB[sq.lab].short} ${sq.label}` : e.k === 'o' || e.k === 'd' ? '다른 플레이어' : '', result: e.r, word: RESULT_WORD[e.r] || '',
      score: `${e.gf | 0}:${e.ga | 0}${pk}`, coins: Number(e.dc) || 0, trophies: Number(e.dt) || 0,
    };
  }).filter(Boolean);
  const p = Math.max(0, st.p | 0);
  return { info: leagueInfo(save), stat: st, winRate: p ? Math.round((100 * Math.max(0, st.w | 0)) / p) : null, log };
}

const signed = (n) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `-${fmt(-n)}` : '0');

/**
 * Plain text for the result screen's "결과 복사" (pillar P5); '' when `res` is not a playStadium / playCupRound /
 * playOnlineRound / playFriendly result (a friendly's third line only names the league: it changes nothing).
 *   [연구실 드림팀] 경기장 리그 · 체육관 옆 풋살장 3:1 승
 *   상대 강승환·현지우 01경기 · MOM 천서준
 *   코인 +1,000 · 트로피 +2,000 · 주전 리그 3,250
 *   /// LAB FOOTBALL CUP
 */
export function matchShareText(res) {
  try {
    if (!isObj(res) || res.ok !== true || !isObj(res.match) || !isObj(res.def) || !isObj(res.after)) return '';
    const m = res.match;
    const pk = Array.isArray(m.pk) ? ` (PK ${m.pk[0]}:${m.pk[1]})` : '';
    const isCup = typeof res.round === 'number';
    const word = isCup ? (res.won ? (res.champion ? '우승' : '승') : '패') : RESULT_WORD[res.result];
    const head = res.online === true ? `${res.def.name} · ${res.roundName}`
      : isCup ? `토너먼트 · ${placeName(res.def)} ${res.roundName}`
        : res.friendly === true || res.duel === true ? res.def.name
          : `${res.kind === 'x' ? '스페셜 경기장' : '경기장 리그'} · ${placeName(res.def)}`;
    const mom = isObj(m.mom) && typeof m.mom.name === 'string' && m.mom.name ? ` · MOM ${m.mom.name}` : '';
    const gains = [];
    if (res.friendly !== true && (!isCup || res.online === true)) gains.push(`코인 ${signed(res.coins)}`);
    if (res.friendly !== true) gains.push(`트로피 ${trophyChange(res.trophies)}`);
    if (isCup && isObj(res.prize)) gains.push(`보상 ${res.prize.text}`);
    gains.push(`${res.after.name} ${trophyText(res.after.trophies)}`);
    return [
      `[연구실 드림팀] ${head} ${m.gf}:${m.ga}${pk} ${word}`,
      `상대 ${res.opp.short} ${res.opp.label}${mom}`,
      gains.join(' · '),
      '/// LAB FOOTBALL CUP',
    ].join('\n');
  } catch {
    return '';
  }
}

/* ---------------------------------------------------------------------------
 * 아레나 (2026-12-26). The owner's words: "연속대결하게 예를 들어서 1라운드 이기면 다음 라운드로 넘어가는거야 ... 대결 포기하면 그 금액 받고",
 * "기존 그 라운드 승리시 받는 금액의 2배", "입장료 내야되", "라운드별 추천 OVR ... 실제 플레이어 중에 가장 비슷한 플레이어를 그 라운드 상대로",
 * "기존 일반 경기에 넣지말고 아레나라는 메뉴를 메인 메뉴에 새로 만들어서 넣어".
 * Then, the same day: "아 아레나 입장료 라운드 별로 없게하고 걍 하루에 3회로 제한" - no fee at all, three runs a day; and "아레나에서 상대 플레이어 스쿼드는 베스트 VII야".
 * What nobody said and was decided here: the rounds are the nine stadiums in their order (their 추천 오버롤 and their prize); the 베스트 VII plays; a round has no
 * draw (a level match goes to its 승부차기 by itself); whoever loses a round loses what stands in the pot; no 트로피; a run counts for the day it begins on (the
 * player's local day, as the 베스트 VII's matches do), and a run that is under way may be played on after midnight.
 * ------------------------------------------------------------------------- */
export const ARENA = Object.freeze({ id: 'arena', name: '아레나', mult: 2, day: 3 });
/** The runs begun today: { max, used, left }. */
export function arenaDay(save, now) {
  let used = 0;
  try { used = Math.max(0, Math.trunc(Number(dayOf(isObj(save) && isObj(save.league) ? save.league.ard : null, L.todayKey(now)))) || 0); } catch { used = 0; }
  return { max: ARENA.day, used, left: Math.max(0, ARENA.day - used) };
}
/** The rounds: [{ no, id, name, art, lv, rec (추천 오버롤), fee, prize (what a win puts into the pot) }]. */
export function arenaRounds() {
  return STADIUMS.map((d, i) => ({ no: i + 1, id: d.id, name: d.name, art: d.art, lv: d.lv, opp: d.opp, rec: recOvr(d), fee: 0, prize: d.coins * ARENA.mult }));
}
/** The run in progress: { k (rounds won), pot, met: [uid] } or null. */
export function arenaRun(save) {
  const a = isObj(save) && isObj(save.league) && isObj(save.league.ar) ? save.league.ar : null;
  return a ? { k: Math.max(0, Math.trunc(Number(a.k)) || 0), pot: Math.max(0, Math.trunc(Number(a.pot)) || 0), met: Array.isArray(a.met) ? a.met.filter((u) => typeof u === 'string') : [] } : null;
}
/** For the screen: { rounds, run, k, next (the round to play), pot, coins, canPay, day ({ max, used, left }), canPlay (a run is under way or one may begin today), team (the 베스트 VII: { power, formation, ids } | null), wait ('' or why no match may begin) }. */
export function arenaInfo(save, now) {
  const rounds = arenaRounds(), run = arenaRun(save), k = Math.min(rounds.length - 1, run ? run.k : 0), next = rounds[k];
  const t = bestXITeam(save), coins = Math.floor(Number(isObj(save) ? save.coins : 0) || 0);
  const day = arenaDay(save, now);
  return { rounds, run, k, next, pot: run ? run.pot : 0, coins, canPay: coins >= next.fee, day, canPlay: !!run || day.left > 0, team: t ? { power: t.power, formation: t.formation, ids: t.ids.slice() } : null, wait: isObj(save) ? waits(save) : '' };
}
/** The real player the next round is played against: of `pool` (other accounts' profiles) the one whose 베스트 VII is nearest to the round's 추천 오버롤 and was not met in this run. null: none. */
export function arenaRival(save, pool, me = '') {
  const info = arenaInfo(save), met = new Set(info.run ? info.run.met : []);
  return duelRivals(pool, info.next.rec).find((r) => r.uid !== me && !met.has(r.uid)) || null;
}
/**
 * The next round: the 베스트 VII against `rival` ({ uid, name, xi }: arenaRival's pick) or, without one, a team of the round's stadium.
 * A run that begins counts as one of the day's three. A win puts the round's prize into the pot; after the last round the pot is paid out. A loss empties the pot and ends the run.
 * { ok: false, reason } or playStadium's shape with kind 'a', arena: true, round, won, fee, prize (this round's), pot (after), lost, paid (coins paid out now), cleared.
 */
export const ARENA_DAY_MSG = '아레나는 하루 3번까지 · 내일 다시 도전 가능';
export function playArena(save, rival, rng = Math.random, now) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  if (waits(save)) return { ok: false, reason: waits(save) };
  const t = bestXITeam(save);
  if (!t) return { ok: false, reason: '베스트 VII가 아직 없어요. 카드를 7장 모아 주세요' };
  const info = arenaInfo(save, now), round = info.next;
  if (!info.canPlay) return { ok: false, reason: ARENA_DAY_MSG };
  if (!info.canPay) return { ok: false, reason: '코인이 부족해요' };
  const g = lg(save);
  if (!isObj(g.ar)) { g.ar = { k: 0, pot: 0, met: [] }; g.ard = turnDay(g.ard, L.todayKey(now), 0); g.ard.n = (Math.trunc(Number(g.ard.n)) || 0) + 1; }
  const a = g.ar;
  a.k = info.k; a.pot = info.pot; if (!Array.isArray(a.met)) a.met = [];
  save.coins = Math.max(0, Math.floor(Number(save.coins) || 0) - round.fee);
  g.stat.paid += round.fee;
  const mine = teamPower(save, t.formation, t.ids);
  const x = isObj(rival) ? xiTeam(rival.xi) : null;
  const r = mulberry32(newSeed(rng));
  const opp = x
    ? { team: x.team, player: true, uid: typeof rival.uid === 'string' ? rival.uid : '', squad: '', lab: '', short: L.cleanName(rival.name) || '플레이어', label: '베스트 VII', power: x.power }
    : opponent(r, round.rec, '', round.lv, false, true);
  const pm = publicMatch(simulateMatch(mine.team, opp.team, Math.floor(r() * 4294967296) >>> 0, { ko: true }));
  const won = pm.winner === 'DT';
  let lost = 0, paid = 0, cleared = false;
  const tickets = booked(save);
  if (won) {
    g.stat.w += 1;
    a.pot += round.prize;
    a.k += 1;
    if (opp.player && opp.uid && !a.met.includes(opp.uid)) a.met.push(opp.uid);
    if (a.k >= info.rounds.length) { paid = a.pot; cleared = true; addCoins(save, paid); earned(save, paid); g.stat.won += paid; g.ar = null; }
  } else {
    g.stat.l += 1;
    lost = a.pot;
    g.ar = null;
  }
  return {
    ok: true, kind: 'a', arena: true, def: { id: ARENA.id, name: `${ARENA.name} ${round.no}라운드`, art: round.art }, twist: '',
    team: { at: t.at, formation: t.formation, ids: t.ids.slice(), power: mine.power, stars: mine.stars, players: mine.team.players },
    opp: oppOut(opp), match: pm, result: won ? 'W' : 'L', won, fee: round.fee, round: round.no, prize: won ? round.prize : 0,
    pot: g.ar ? g.ar.pot : 0, lost, paid, cleared, coins: paid, trophies: 0, tickets,
  };
}
/* A round against a real player is played by hand, online (2026-12-26, the owner: "아레나에서 실제 플레이어랑 붙을떄 진짜 온라인으로 플레이하게", "접속한 사람만 만나게").
 * live.js plays it; the run only learns when it kicks off and how it ended. Decided here: a level match changes nothing and the round is played again; a match that
 * kicked off and never came to its end (the game was closed) is a lost round. */
/** The round kicks off against a player: the run begins if it has not (one of the day's three). { ok } or { ok: false, reason }. */
export function arenaLiveBegin(save, now) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const info = arenaInfo(save, now);
  if (!info.team) return { ok: false, reason: '베스트 VII가 아직 없어요. 카드를 7장 모아 주세요' };
  if (!info.canPlay) return { ok: false, reason: ARENA_DAY_MSG };
  const g = lg(save);
  if (!isObj(g.ar)) { g.ar = { k: 0, pot: 0, met: [] }; g.ard = turnDay(g.ard, L.todayKey(now), 0); g.ard.n = (Math.trunc(Number(g.ard.n)) || 0) + 1; }
  g.ar.live = 1;
  return { ok: true };
}
/** Did a round against a player kick off without ever ending? Then it is lost now: { lost (the pot that went) } or null. */
export function arenaLiveLost(save) {
  const g = isObj(save) && isObj(save.league) ? save.league : null, a = g && isObj(g.ar) ? g.ar : null;
  if (!a || !a.live) return null;
  const lost = Math.max(0, Math.trunc(Number(a.pot)) || 0);
  g.ar = null; booked(save); g.stat.l += 1;
  return { lost };
}
/**
 * The round against the player `rival` ({ uid, name }) is over: out 'W' | 'L' | 'D' (level: played again) | 'void' (the line broke before a result), score { gf, ga }.
 * playArena's shape with live: true and no scorers; null when no such round was under way.
 */
export function arenaLiveEnd(save, rival, out, score = null) {
  const g = isObj(save) && isObj(save.league) ? save.league : null, a = g && isObj(g.ar) ? g.ar : null;
  if (!a || !a.live) return null;
  delete a.live;
  const rounds = arenaRounds(), k = Math.min(rounds.length - 1, Math.max(0, Math.trunc(Number(a.k)) || 0)), round = rounds[k];
  const gf = Math.max(0, Math.trunc(Number(score && score.gf)) || 0), ga = Math.max(0, Math.trunc(Number(score && score.ga)) || 0);
  const name = L.cleanName(isObj(rival) ? rival.name : '') || '플레이어', uid = isObj(rival) && typeof rival.uid === 'string' ? rival.uid : '';
  let lost = 0, paid = 0, cleared = false;
  const won = out === 'W', over = out === 'L';
  const tickets = won || over ? booked(save) : null;
  if (won) {
    g.stat.w += 1; a.pot = (Math.trunc(Number(a.pot)) || 0) + round.prize; a.k = k + 1;
    if (!Array.isArray(a.met)) a.met = [];
    if (uid && !a.met.includes(uid)) a.met.push(uid);
    if (a.k >= rounds.length) { paid = a.pot; cleared = true; addCoins(save, paid); earned(save, paid); g.stat.won += paid; g.ar = null; }
  } else if (over) { g.stat.l += 1; lost = Math.max(0, Math.trunc(Number(a.pot)) || 0); g.ar = null; }
  return {
    ok: true, kind: 'a', arena: true, live: true, def: { id: ARENA.id, name: `${ARENA.name} ${round.no}라운드`, art: round.art }, twist: '',
    opp: { player: true, uid, squad: '', lab: '', short: name, label: '베스트 VII', power: 0, players: [] },
    match: { gf, ga, pk: null, winner: won ? 'DT' : over ? 'OP' : null, scorers: [], mom: null }, result: won ? 'W' : over ? 'L' : 'D', won, again: !won && !over, voided: out === 'void',
    fee: 0, round: round.no, prize: won ? round.prize : 0, pot: g.ar ? g.ar.pot : 0, lost, paid, cleared, coins: paid, trophies: 0, tickets,
  };
}
/** 포기: the pot is paid out and the run ends. { ok: true, coins } or { ok: false, reason }. */
export function arenaCashOut(save) {
  const run = arenaRun(save);
  if (!run) return { ok: false, reason: '진행 중인 아레나가 없어요' };
  const g = lg(save);
  addCoins(save, run.pot); earned(save, run.pot); g.stat.won += run.pot;
  g.ar = null;
  return { ok: true, coins: run.pot, rounds: run.k };
}

/* ---------------------------------------------------------------------------
 * 연구실 대회 (2026-12-26): the tournament the game is modelled on. The owner's words: "예선 끝나면 3,4위전 하고 거기서 이긴팀 2,3위전 또 거기서 이긴뒤 1,2위전해서
 * 우승팀 결정 즉 이 게임의 모티브인 대회를 반영", "여기에 방금 말한 대회도 베스트 VII로 하는 새로운 창 만들어서 넣어", "그것도 50회 제한에 포함되게 해".
 * Four teams: the player's and three labs. 예선: everybody meets everybody once (the player's three matches, one on each matchday). Then the 3rd meets the 4th,
 * the winner the 2nd, that winner the 1st. The functions with `lc` in their name work on a plain state object, so that a draft run can keep one of its own.
 * Decided here, nobody said it: three points for a win and one for a draw, then goal difference, goals, and the draw of the run; a knockout match has no draw
 * (level: the match's own 승부차기); the labs stand 3 below, 1 below and 1 above the player's 경기력 when the run begins; for the 베스트 VII the entry costs twice
 * the 입장료 of the stadium that fits its 경기력, a 예선 win pays that 입장료 (a draw half), the three knockout wins pay 1, 2 and 4 times it, and every goal of
 * margin beyond the first adds a tenth, three tenths at most ("경기 성적 반영해서"); a run costs one 쉬움 티켓 (until 2026-12-27 every match was one of the 베스트 VII's fifty a day).
 * ------------------------------------------------------------------------- */
export const LABCUP = Object.freeze({ id: 'labcup', name: '연구실 대회', fee: 2, group: 1, draw: 0.5, po: Object.freeze([1, 2, 4]), margin: 0.1, marginMost: 3, steps: Object.freeze(['3·4위전', '2·3위전', '결승']), spread: Object.freeze([-3, -1, 1]) });
const LC_ME = -1;
/** On matchday d the player meets lab d and the two other labs meet each other. */
const lcOthers = (d) => [0, 1, 2].filter((i) => i !== d);
const lcRng = (lc, salt) => mulberry32((((Number(lc.seed) >>> 0) ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0) || 1);
/** A new run: the labs (three codes) in the order the player meets them, each with a squad and a strength, drawn with the seed. */
export function lcNew({ labs, power, seed, unit = 0 }) {
  const r = mulberry32((Number(seed) >>> 0) || 1), off = LABCUP.spread.slice();
  for (let i = off.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [off[i], off[j]] = [off[j], off[i]]; }
  const sq = labs.map((code) => { const own = DB.squads.filter((s) => s.lab === code); return own[Math.min(own.length - 1, Math.floor(r() * own.length))].id; });
  return { labs: labs.slice(0, 3), sq, pw: off.map((o) => Math.round((Number(power) || 0) + o)), seed: (Number(seed) >>> 0) || 1, unit: Math.max(0, Math.floor(Number(unit) || 0)), my: [], ot: [], po: [], out: 0, won: 0 };
}
/** Lab i of the run as a team that plays. */
function lcTeam(lc, i) {
  const squad = DB.squadById[lc.sq[i]], lift = Math.round(lc.pw[i] - squad.strength), team = squadTeam(squad.id, DB, { shift: lift });
  for (const p of team.players) { const st = rivalStars(lift, p.id, 5, true); if (st > 0) p.stars = st; }
  return { team, squad: squad.id, lab: squad.lab, short: LAB[squad.lab].short, label: squad.label, power: Math.round(meanOvr(team.players)) };
}
const lcName = (lc, id) => (id === LC_ME ? '드림팀' : LAB[lc.labs[id]].short);
/** The table after the matches played so far: [{ id (-1 the player, 0..2 the labs), name, p, w, d, l, gf, ga, pts }], best first. */
export function lcTable(lc) {
  const rows = [LC_ME, 0, 1, 2].map((id) => ({ id, name: lcName(lc, id), p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }));
  const row = (id) => rows.find((x) => x.id === id);
  const book = (a, b, ga, gb) => { for (const [x, f, g] of [[row(a), ga, gb], [row(b), gb, ga]]) { x.p += 1; x.gf += f; x.ga += g; if (f > g) { x.w += 1; x.pts += 3; } else if (f === g) { x.d += 1; x.pts += 1; } else x.l += 1; } };
  lc.my.forEach((m, d) => book(LC_ME, d, m.gf, m.ga));
  lc.ot.forEach((m) => book(m.a, m.b, m.ga, m.gb));
  const tie = (id) => (((lc.seed >>> 0) ^ Math.imul(id + 2, 0x85ebca6b)) >>> 0);
  rows.sort((x, y) => (y.pts - x.pts) || ((y.gf - y.ga) - (x.gf - x.ga)) || (y.gf - x.gf) || (tie(x.id) - tie(y.id)));
  return rows;
}
/** Is the 예선 over, and who meets whom in the knockout step that comes next: { step, name, a, b } or null (the run is over or still in its 예선). */
function lcStep(lc) {
  if (lc.my.length < 3 || lc.out) return null;
  const t = lcTable(lc).map((x) => x.id), k = lc.po.length;
  if (k >= 3) return null;
  const a = k === 0 ? t[2] : lc.po[k - 1].w, b = k === 0 ? t[3] : t[2 - k];
  return { step: k, name: LABCUP.steps[k], a, b };
}
/** The knockout matches without the player are played until one with the player waits or the run is over. */
function lcRun(lc) {
  for (let s = lcStep(lc); s && s.a !== LC_ME && s.b !== LC_ME; s = lcStep(lc)) {
    const r = lcRng(lc, 20 + s.step), m = simulateMatch(lcTeam(lc, s.a).team, lcTeam(lc, s.b).team, Math.floor(r() * 4294967296) >>> 0, { ko: true });
    lc.po.push({ a: s.a, b: s.b, ga: m.goals.DT, gb: m.goals.OP, pk: m.pk ? [m.pk.DT, m.pk.OP] : null, w: m.winner === 'DT' ? s.a : s.b });
  }
  if (!lc.out && lc.my.length >= 3 && lc.po.length >= 3) lc.out = lc.po[2].w === LC_ME ? 1 : 2;
}
/**
 * For the screen: { table, days: [{ no, mine: { opp, gf, ga } | { opp }, other: { a, b, ga, gb } | { a, b } }] (names), steps: [{ name, a, b, ga, gb, pk, w }] (names; played ones),
 *   next: { stage: 'group' | 'po', no | step, name, opp: { lab, short, power } } | null, done, place (1..4 when done), won (coins so far), unit }.
 */
export function lcView(lc) {
  const nm = (id) => lcName(lc, id);
  const days = [0, 1, 2].map((d) => {
    const [a, b] = lcOthers(d), m = lc.my[d], o = lc.ot[d];
    return { no: d + 1, mine: m ? { opp: nm(d), gf: m.gf, ga: m.ga } : { opp: nm(d) }, other: o ? { a: nm(a), b: nm(b), ga: o.ga, gb: o.gb } : { a: nm(a), b: nm(b) } };
  });
  const steps = lc.po.map((p, k) => ({ name: LABCUP.steps[k], a: nm(p.a), b: nm(p.b), ga: p.ga, gb: p.gb, pk: p.pk, w: nm(p.w), mine: p.a === LC_ME || p.b === LC_ME }));
  let next = null;
  const oppOf = (i) => { const o = lcTeam(lc, i); return { lab: o.lab, short: o.short, power: o.power }; };
  if (!lc.out) {
    if (lc.my.length < 3) next = { stage: 'group', no: lc.my.length + 1, name: `예선 ${lc.my.length + 1}차전`, opp: oppOf(lc.my.length) };
    else { const s = lcStep(lc); if (s) next = { stage: 'po', step: s.step, name: s.name, opp: oppOf(s.a === LC_ME ? s.b : s.a) }; }
  }
  return { table: lcTable(lc), days, steps, next, done: !!lc.out, place: lc.out || 0, won: lc.won || 0, unit: lc.unit || 0 };
}
/** What a match of the run pays: the stage's share of the unit, more for a clear win. */
export function lcPrize(lc, stage, step, gf, ga) {
  const base = (lc.unit || 0) * (stage === 'po' ? LABCUP.po[step] : gf === ga ? LABCUP.draw : LABCUP.group);
  if (gf < ga) return 0;
  return Math.round(base * (1 + LABCUP.margin * Math.max(0, Math.min(LABCUP.marginMost, gf - ga - 1))));
}
/**
 * The player's next match of the run with the team `mine` (teamPower's or xiTeam's { team, power }): the run goes on, the knockout matches of the others are played.
 * null when no match of the player waits. Else { stage, no | step, name, opp (as opponent() gives it), pm (publicMatch), result: 'W' | 'D' | 'L', prize, done, place, champion }.
 */
export function lcPlay(lc, mine, rng = Math.random) {
  lcRun(lc);
  if (lc.out) return null;
  if (lc.my.length < 3) {
    const d = lc.my.length, opp = lcTeam(lc, d), pm = publicMatch(simulateMatch(mine.team, opp.team, newSeed(rng), { ko: false }));
    lc.my.push({ gf: pm.gf, ga: pm.ga });
    const [a, b] = lcOthers(d), r = lcRng(lc, d), o = simulateMatch(lcTeam(lc, a).team, lcTeam(lc, b).team, Math.floor(r() * 4294967296) >>> 0, { ko: false });
    lc.ot.push({ a, b, ga: o.goals.DT, gb: o.goals.OP });
    const prize = lcPrize(lc, 'group', 0, pm.gf, pm.ga);
    lc.won = (lc.won || 0) + prize;
    lcRun(lc);
    return { stage: 'group', no: d + 1, name: `예선 ${d + 1}차전`, opp, pm, result: pm.gf > pm.ga ? 'W' : pm.gf < pm.ga ? 'L' : 'D', prize, done: !!lc.out, place: lc.out || 0, champion: lc.out === 1 };
  }
  const s = lcStep(lc);
  if (!s) return null;
  const other = s.a === LC_ME ? s.b : s.a, opp = lcTeam(lc, other), pm = publicMatch(simulateMatch(mine.team, opp.team, newSeed(rng), { ko: true })), won = pm.winner === 'DT';
  lc.po.push({ a: s.a, b: s.b, ga: s.a === LC_ME ? pm.gf : pm.ga, gb: s.a === LC_ME ? pm.ga : pm.gf, pk: pm.pk ? (s.a === LC_ME ? pm.pk : [pm.pk[1], pm.pk[0]]) : null, w: won ? LC_ME : other });
  const prize = won ? lcPrize(lc, 'po', s.step, Math.max(pm.gf, pm.ga + 1), pm.ga) : 0;
  lc.won = (lc.won || 0) + prize;
  if (!won) lc.out = 4 - s.step; else lcRun(lc);
  return { stage: 'po', step: s.step, name: s.name, opp, pm, result: won ? 'W' : 'L', prize, done: !!lc.out, place: lc.out || 0, champion: lc.out === 1 };
}

/** The lab most of a team's cards are from (the first of the most). */
function homeLab(ids) {
  const n = {};
  for (const id of ids) { const c = DB.byId[id]; if (c) n[c.lab] = (n[c.lab] || 0) + 1; }
  return Object.keys(LAB).reduce((best, code) => ((n[code] || 0) > (n[best] || 0) ? code : best), Object.keys(LAB)[0]);
}
/** The stadium whose 추천 오버롤 a 경기력 has reached (the first one at least): its 입장료 is the unit of the 베스트 VII's 연구실 대회. */
function lcStadium(power) {
  let k = 0;
  STADIUMS.forEach((d, i) => { if (recOvr(d) <= power) k = i; });
  return STADIUMS[k];
}
/** What the 베스트 VII's 연구실 대회 costs and pays now: { fee, unit, canPay, team: { power } | null, ticket (one 쉬움 티켓 is there), prizes: { group, draw, po: [3] } }. */
export function labCupOffer(save, now) {
  const t = bestXITeam(save), d = lcStadium(t ? t.power : 0), unit = d.fee, coins = Math.floor(Number(isObj(save) ? save.coins : 0) || 0);
  return { fee: unit * LABCUP.fee, unit, canPay: coins >= unit * LABCUP.fee, team: t ? { power: t.power } : null, ticket: TK.canPlay(save, 0), prizes: { group: unit * LABCUP.group, draw: Math.round(unit * LABCUP.draw), po: LABCUP.po.map((k) => unit * k) } };
}
/** The 베스트 VII's run: lcView's shape, or null when none was begun. */
export function labCup(save) {
  const lc = isObj(save) && isObj(save.league) && isObj(save.league.lc) ? save.league.lc : null;
  if (!lc) return null;
  try { return lcView(lc); } catch { return null; }
}
/** Begins a run with the 베스트 VII (a finished one is replaced): the entry is paid. { ok: true } or { ok: false, reason }. */
export function startLabCup(save, rng = Math.random, now) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  if (waits(save)) return { ok: false, reason: waits(save) };
  const t = bestXITeam(save);
  if (!t) return { ok: false, reason: '베스트 VII가 아직 없어요. 카드를 7장 모아 주세요' };
  const g = lg(save), old = isObj(g.lc) ? g.lc : null;
  if (old && !old.out) return { ok: false, reason: '진행 중인 연구실 대회가 있어요' };
  const offer = labCupOffer(save, now);
  if (!offer.ticket) return { ok: false, reason: noTicket('e'), ticket: 'e' };
  if (!offer.canPay) return { ok: false, reason: '코인이 부족해요' };
  TK.pay(save, 'e');
  save.coins = Math.max(0, Math.floor(Number(save.coins) || 0) - offer.fee);
  g.stat.paid += offer.fee;
  const home = homeLab(t.ids), labs = Object.keys(LAB).filter((c) => c !== home).slice(0, 3), r = mulberry32(newSeed(rng));
  for (let i = labs.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [labs[i], labs[j]] = [labs[j], labs[i]]; }
  g.lc = lcNew({ labs, power: t.power, seed: Math.floor(r() * 4294967296) >>> 0, unit: offer.unit });
  return { ok: true, fee: offer.fee };
}
/**
 * The 베스트 VII's next match of its run (the run's one ticket was paid as it began). The prize is paid at once. { ok: false, reason } or playStadium's shape with kind 'l',
 * labcup: { stage, name, prize, done, place, champion }, half: true (so that the screen offers no new draft), coins = the prize, trophies 0.
 */
export function playLabCup(save, rng = Math.random, now) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  if (waits(save)) return { ok: false, reason: waits(save) };
  const g = lg(save), lc = isObj(g.lc) ? g.lc : null;
  if (!lc || lc.out) return { ok: false, reason: '진행 중인 연구실 대회가 없어요' };
  const t = bestXITeam(save);
  if (!t) return { ok: false, reason: '베스트 VII가 아직 없어요. 카드를 7장 모아 주세요' };
  const mine = teamPower(save, t.formation, t.ids), before = leagueInfo(save);
  const out = lcPlay(lc, mine, rng);
  if (!out) return { ok: false, reason: '진행 중인 연구실 대회가 없어요' };
  const tickets = booked(save);
  if (out.result === 'W') g.stat.w += 1; else if (out.result === 'L') g.stat.l += 1; else g.stat.d += 1;
  if (out.prize) { addCoins(save, out.prize); earned(save, out.prize); g.stat.won += out.prize; }
  return {
    ok: true, kind: 'l', def: { id: LABCUP.id, name: `${LABCUP.name} · ${out.name}`, art: out.stage === 'po' && out.step === 2 ? 'final' : 'stand' }, twist: '',
    team: { at: t.at, formation: t.formation, ids: t.ids.slice(), power: mine.power, stars: mine.stars, players: mine.team.players },
    opp: oppOut(out.opp), match: out.pm, result: out.result, fee: 0, coins: out.prize, trophies: 0, half: true, prize: out.prize,
    before, after: leagueInfo(save), promoted: 0, relegated: false, shieldUsed: false, pack: null, goals: null, tickets,
    labcup: { stage: out.stage, name: out.name, prize: out.prize, done: out.done, place: out.place, champion: out.champion },
  };
}

/* ------------------------------------------------------------------ 드래프트 대회 */
/* 2026-12-26, the owner: "라운드를 3개로 나눌거야 즉 7개 뽑고 선택하지 않은 연구실 하나랑 붙고 다시 뽑고 또 붙고(다른 연구실) 이런식으로 해서 예선 끝나면 3,4위전 하고 거기서 이긴팀
 * 2,3위전 또 거기서 이긴뒤 1,2위전해서 우승팀 결정", "기존의 드래프트는 뽑고 한번 붙으면 끝이지만 이제는 한 판을 하는 느낌", "그 판에서 승리하면 라운드별로 코인주고(경기 성적 반영해서)
 * 그 코인으로 강화도 되게(여기서는 카드 하나만 있으면 강화 1 가능(5강화까지 카드 5개), 그리고 강화 비용 배율로 증가)".
 * A run (save.league.dc) is a 연구실 대회 (lc*) played with drafted teams: every 예선 match wants a team drafted for it, the play-offs are played with the last one.
 * The three labs are the ones the 선호 연구실 is not. No entry: a draft has its own cost. Decided here: the prizes are shares of half the 입장료 of the stadium the
 * first team's 경기력 fits (DRAFTCUP.unit); 판 안 강화 costs coins only - one star at a time on a card of the team, the first DRAFTCUP.enh of the unit and twice as much
 * for every star the run has given that card already - holds for this run alone, and stands on top of the 도감's stars, five together at most. */
export const DRAFTCUP = Object.freeze({ id: 'draftcup', name: '드래프트 대회', unit: 0.5, enh: 0.25 });
const dcOf = (save) => (isObj(save) && isObj(save.league) && isObj(save.league.dc) ? save.league.dc : null);
const dcTeamOk = (t) => isObj(t) && typeof t.formation === 'string' && Array.isArray(t.ids) && t.ids.length === 7 && t.ids.every((id) => DB.byId[id]);
/** The drafted team of a run as it plays: teamPower's shape with the run's stars on top of the 도감's (once per card, five at most). */
function dcPower(save, dc, t) {
  const base = teamPower(save, t.formation, t.ids), run = isObj(dc && dc.enh) ? dc.enh : {}, seen = new Set();
  const stars = t.ids.map((id, i) => { const first = !seen.has(id); seen.add(id); return first ? Math.min(L.ENH_MAX, base.stars[i] + (Math.trunc(Number(run[id])) || 0)) : base.stars[i]; });
  const boosts = t.ids.map((id, i) => stars[i] * L.enhGain(id)), team = dreamTeam(t.ids, DB, { chemBonus: base.chemBonus, boosts });
  return { team, power: Math.round(meanOvr(team.players)), chemBonus: base.chemBonus, stars, boosts };
}
/** A finished draft that has not played in the run yet: { formation, ids, at } or null. */
function dcFresh(save, dc) {
  const r = isObj(save) && isObj(save.lastResult) ? save.lastResult : null;
  if (!r || !dcTeamOk(r) || !(Number(r.at) > 0) || (dc && Number(dc.at) === Number(r.at))) return null;
  return { formation: r.formation, ids: r.ids.slice(), at: Number(r.at) };
}
/** What a star more on card id costs in the run now, or 0 when it can get none. */
function dcEnhCost(save, dc, id) {
  const run = Math.trunc(Number(dc.enh && dc.enh[id])) || 0;
  if (!DB.byId[id] || L.enhLevel(save, id) + run >= L.ENH_MAX) return 0;
  return Math.max(1, Math.round((dc.unit || 0) * DRAFTCUP.enh)) * 2 ** run;
}
/**
 * The run for the screens: null without one, else lcView's shape and { fav, group (the 예선 is not over), needDraft (the next match wants a new draft first),
 *   team: { formation, ids, power, stars: [7], cards: [{ id, stars, run, cost (0 = no more) }] } | null (the team the next match is played with), fresh (that team is a draft not yet played with) }.
 */
export function draftCup(save) {
  const dc = dcOf(save);
  if (!dc) return null;
  let v;
  try { v = lcView(dc); } catch { return null; }
  const group = dc.my.length < 3, fresh = group ? dcFresh(save, dc) : null, used = dcTeamOk(dc.team) ? dc.team : null;
  const t = v.done ? used : group ? (fresh || (dc.at ? null : used)) : used;
  let team = null;
  if (t) {
    const p = dcPower(save, dc, t), seen = new Set();
    team = { formation: t.formation, ids: t.ids.slice(), power: p.power, stars: p.stars, cards: t.ids.map((id, i) => { const first = !seen.has(id); seen.add(id); return { id, stars: p.stars[i], run: first ? (Math.trunc(Number(dc.enh[id])) || 0) : 0, cost: first && !v.done ? dcEnhCost(save, dc, id) : 0 }; }) };
  }
  return { ...v, fav: dc.fav || null, group, needDraft: !v.done && group && !team, team, fresh: !!fresh, spent: dc.spent || 0 };
}
/** A run that can be gone on with as it stands, without a new draft: the play-offs, or a draft of the 예선 not yet played with. */
export const draftCupWaits = (save) => { const v = draftCup(save); return !!v && !v.done && !v.needDraft; };
/** Begins a run with the draft that has just been finished (save.lastResult): { ok: true } or { ok: false, reason }. A finished run is replaced. */
export function startDraftCup(save, rng = Math.random) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const g = lg(save), old = dcOf(save);
  if (old && !old.out) return { ok: false, reason: '진행 중인 드래프트 대회가 있어요' };
  const t = dcFresh(save, null);
  if (!t) return { ok: false, reason: '먼저 드래프트로 팀을 완성해 주세요' };
  const fav = typeof save.lastResult.fav === 'string' && LAB[save.lastResult.fav] ? save.lastResult.fav : homeLab(t.ids);
  const labs = Object.keys(LAB).filter((c) => c !== fav).slice(0, 3), r = mulberry32(newSeed(rng));
  for (let i = labs.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [labs[i], labs[j]] = [labs[j], labs[i]]; }
  const power = teamPower(save, t.formation, t.ids).power;
  g.dc = { ...lcNew({ labs, power, seed: Math.floor(r() * 4294967296) >>> 0, unit: Math.round(lcStadium(power).fee * DRAFTCUP.unit) }), fav, team: { formation: t.formation, ids: t.ids }, at: 0, enh: {}, spent: 0, ...(save.lastResult.cup === true ? { f: 3 } : {}) };   // f: no free drafts behind the team of a free one (tickets.js)
  return { ok: true };
}
/** The run is given up: what it paid stays. */
export function quitDraftCup(save) {
  if (!dcOf(save)) return { ok: false, reason: '진행 중인 드래프트 대회가 없어요' };
  save.league.dc = null;
  return { ok: true };
}
/** 판 안 강화: one star more on a card of the run's team, for coins. { ok: true, cost, stars (the run's on that card) } or { ok: false, reason }. */
export function draftCupEnhance(save, cardId) {
  const dc = dcOf(save), v = dc ? draftCup(save) : null;
  if (!v || v.done) return { ok: false, reason: '진행 중인 드래프트 대회가 없어요' };
  const card = v.team ? v.team.cards.find((c) => c.id === cardId && c.cost > 0) : null;
  if (!card) return { ok: false, reason: v.team && v.team.ids.includes(cardId) ? '이 카드는 더 강화할 수 없어요' : '이번 대회 팀의 카드가 아니에요' };
  const coins = Math.floor(Number(save.coins) || 0);
  if (coins < card.cost) return { ok: false, reason: '코인이 부족해요' };
  save.coins = coins - card.cost;
  dc.enh[cardId] = (Math.trunc(Number(dc.enh[cardId])) || 0) + 1;
  dc.spent = (dc.spent || 0) + card.cost;
  return { ok: true, cost: card.cost, stars: dc.enh[cardId] };
}
/**
 * The next match of the run: a 예선 match with the draft just finished (each draft plays one), a play-off with the last drafted team. The prize is paid at once.
 * { ok: false, reason, needDraft? } or playLabCup's shape with labcup.draft = true and labcup.needDraft (the next match wants a new draft).
 */
export function playDraftCup(save, rng = Math.random) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  if (waits(save)) return { ok: false, reason: waits(save) };
  const g = lg(save), dc = dcOf(save);
  if (!dc || dc.out) return { ok: false, reason: '진행 중인 드래프트 대회가 없어요' };
  if (dc.my.length < 3) {
    const fresh = dcFresh(save, dc);
    if (fresh) { dc.team = { formation: fresh.formation, ids: fresh.ids }; dc.at = fresh.at; }
    else if (dc.at) return { ok: false, needDraft: true, reason: '다음 예선은 새로 드래프트한 팀으로 해요' };
    else dc.at = Number(isObj(save.lastResult) ? save.lastResult.at : 0) || 1;
  }
  if (!dcTeamOk(dc.team)) return { ok: false, reason: '대회에 나갈 팀이 없어요' };
  const t = dc.team, mine = dcPower(save, dc, t), before = leagueInfo(save);
  const out = lcPlay(dc, mine, rng);
  if (!out) return { ok: false, reason: '진행 중인 드래프트 대회가 없어요' };
  const tickets = booked(save);
  if (out.result === 'W') g.stat.w += 1; else if (out.result === 'L') g.stat.l += 1; else g.stat.d += 1;
  if (out.prize) { addCoins(save, out.prize); earned(save, out.prize); g.stat.won += out.prize; }
  return {
    ok: true, kind: 'l', def: { id: DRAFTCUP.id, name: `${DRAFTCUP.name} · ${out.name}`, art: out.stage === 'po' && out.step === 2 ? 'final' : 'stand' }, twist: '',
    team: { at: dc.at, formation: t.formation, ids: t.ids.slice(), power: mine.power, stars: mine.stars, players: mine.team.players },
    opp: oppOut(out.opp), match: out.pm, result: out.result, fee: 0, coins: out.prize, trophies: 0, half: true, prize: out.prize,
    before, after: leagueInfo(save), promoted: 0, relegated: false, shieldUsed: false, pack: null, goals: null, tickets,
    labcup: { stage: out.stage, name: out.name, prize: out.prize, done: out.done, place: out.place, champion: out.champion, draft: true, needDraft: !out.done && dc.my.length < 3 },
  };
}
