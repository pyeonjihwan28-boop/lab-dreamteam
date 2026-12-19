// league.js - the 경기장 리그 rules (SPEC 3.19, DEC-0016; the user's decisions of 2026-12-19).
// No DOM. Imports data.js, logic.js, sim.js and league-data.js (the tables and the save schema); nothing
// imports this module but the screens (stadium.js, app.js, meta.js, draft.js).
//
// One 출전 per finished draft: a team that is still in save.history (found by its `at`) plays once - one
// stadium match, one 스페셜 경기장 match, or one 토너먼트 run of up to three rounds - and is then marked in
// save.league.used. The team plays with the player's 강화 stars for each card (like the 베스트 XI), so its
// 경기력 may pass 99. Opponents are the real labs' squads, scaled to the stadium's strength.
// Every function that changes the game settles the whole result in the save BEFORE it returns (fee,
// prize, 트로피, league, log): the screen commits first and only then shows the match, so closing or
// reloading the page can never undo a loss.

import { LAB, buildDB, hashStr, mulberry32 } from './data.js';
import * as L from './logic.js';
import { dreamTeam, squadTeam, simulateMatch } from './sim.js';
import { LEAGUES, LEAGUE_MAX, RELEGATION_SHARE, PROMO_SHIELD, STADIUMS, SPECIALS, SPECIAL_DAYS, CUPS, CUP_ROUNDS, CUP_REFRESH_SHARE, LOG_MAX, USED_MAX, newLeague, PACK_SLOTS, PACK_WAIT_MIN } from './league-data.js';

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
/** The 베스트 XI's `at` among the teams that can play: never a drafted team's (those are times). */
export const BESTXI_AT = -1;
/** Half of a prize, rounded up (a prize of 0 stays 0). */
export function halfPrize(n) {
  return Math.ceil(Math.max(0, Number(n) || 0) / 2);
}
/** Half of a prize count, at least one. */
const halfCount = (n) => Math.max(1, Math.floor((Number(n) || 0) / 2));

/** The 베스트 XI as a team that can play: { at: BESTXI_AT, formation, ids, rating, power, used: false, bestxi: true, label } or null. */
export function bestXITeam(save) {
  let v = null;
  try { v = isObj(save) ? L.bestXIView(save) : null; } catch { v = null; }
  if (!v || !validIds(v.slots)) return null;
  const rating = Number(v.stats && v.stats.rating) || 0;
  return {
    at: BESTXI_AT, formation: v.formation, ids: v.slots.slice(), rating,
    power: teamPower(save, v.formation, v.slots).power, used: false, bestxi: true, label: `베스트 XI · 평점 ${rating}`,
  };
}

/** Every team that can play now: the drafted teams that have not played yet (newest first), then the 베스트 XI. */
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
function opponent(rng, target, twist) {
  const squad = DB.squads[Math.min(DB.squads.length - 1, Math.floor(rng() * DB.squads.length))];
  const team = squadTeam(squad.id, DB, { shift: Math.round(target - squad.strength) });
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
function lockText(save, def) {
  const g = lg(save);
  if (g.lv < def.lv) return `${leagueDef(def.lv).name}부터 열려요`;
  if (def.bx > 0) {
    const r = bestXIRating(save);
    if (r < def.bx) return `베스트 XI 평점 ${def.bx}부터 열려요 (지금 ${r})`;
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

/** "1일 23시간" · "5시간 12분" · "12분" · "1분 미만". */
export function countdownText(ms) {
  const m = Math.max(0, Math.floor((Number(ms) || 0) / 60000));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  if (d > 0) return `${d}일 ${h}시간`;
  if (h > 0) return `${h}시간 ${mm}분`;
  if (mm > 0) return `${mm}분`;
  return '1분 미만';
}

/** What entering costs right now: the lowest stadium is free for a player who cannot pay it (no dead end). */
function feeNow(save, def) {
  const coins = Math.max(0, Number(save.coins) || 0);
  if (def.id === STADIUMS[0].id && coins < def.fee) return 0;
  return def.fee;
}

function statusOf(save, def) {
  const lock = lockText(save, def);
  const fee = feeNow(save, def);
  const coins = Math.max(0, Number(save.coins) || 0);
  return { open: !lock, lockText: lock, fee, free: fee === 0, canPay: coins >= fee };
}

/** Every stadium with its state: [{ ...def, open, lockText, fee (now), free, canPay }]. */
export function stadiumList(save) {
  return STADIUMS.map((def) => ({ ...def, ...statusOf(save, def), fee: feeNow(save, def), baseFee: def.fee }));
}

/** The special open now with its state and countdown: { ...def, open, lockText, fee, canPay, endsAt, msLeft, left, next }. */
export function specialNow(save, now) {
  const cur = currentSpecial(now);
  return { ...cur.def, ...statusOf(save, cur.def), baseFee: cur.def.fee, endsAt: cur.endsAt, msLeft: cur.msLeft, left: countdownText(cur.msLeft), next: cur.next };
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

/**
 * One match at a stadium ('s1'..'s9') or at the special open now ('x1'..'x4') with the finished team `at`
 * (BESTXI_AT = the 베스트 XI: it is not used up, and a win gives half the prize coins and half the 트로피; `half` says so).
 * Refusals { ok: false, reason }: '없는 경기장이에요' · '지금 열린 스페셜 경기장이 아니에요' · '출전할 팀이 없어요. 드래프트를
 * 먼저 마쳐 주세요' · '이 팀은 이미 출전했어요' · the lock text · '코인이 부족해요'. Nothing changes on a refusal.
 * Else the whole result is settled in the save and returned:
 * { ok: true, kind: 's' | 'x', def, twist, team: { at, formation, ids, power, stars }, opp: { squad, lab, short, label, power, players },
 *   match: { gf, ga, pk, winner, scorers, mom }, result: 'W' | 'D' | 'L', fee, coins (net change), trophies (change),
 *   before, after (leagueInfo), promoted (leagues gained), relegated (boolean), shieldUsed (a loss the shield covered) }
 */
export function playStadium(save, at, id, rng = Math.random, now) {
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const g = lg(save);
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
  const st = statusOf(save, def);
  if (!st.open) return { ok: false, reason: st.lockText };
  if (!st.canPay) return { ok: false, reason: '코인이 부족해요' };

  const twist = def.twist || '';
  const seed = newSeed(rng);
  const r = mulberry32(seed);
  const opp = opponent(r, def.opp, twist);
  const mine = teamPower(save, t.formation, t.ids, twist);
  const m = simulateMatch(mine.team, opp.team, Math.floor(r() * 4294967296) >>> 0, { ko: twist === 'nodraw' });
  const result = m.winner === 'DT' ? 'W' : m.winner === 'OP' ? 'L' : 'D';

  const before = leagueInfo(save);
  const fee = st.fee;
  let coins = 0;
  let trophies = 0;
  const half = !!t.bestxi;
  const prize = half ? halfPrize(def.coins) : def.coins;
  if (result === 'W') {
    coins = prize - fee;
    trophies = half ? halfPrize(def.trophies) : def.trophies;
  } else if (result === 'L') {
    coins = -fee;
    trophies = -Math.min(g.tr, def.fee);
  }
  addCoins(save, coins);
  if (coins > 0) earned(save, coins);
  g.tr = Math.max(0, g.tr + trophies);
  g.stat.p += 1;
  if (result === 'W') { g.stat.w += 1; g.stat.won += prize; g.stat.paid += fee; }
  else if (result === 'L') { g.stat.l += 1; g.stat.paid += fee; }
  else g.stat.d += 1;

  // league: a promotion gives PROMO_SHIELD protected matches; else a protected match uses one up; else a loss
  // under the line costs one league
  let promoted = 0, relegated = false, shieldUsed = false;
  const hadShield = g.shield > 0;
  promoted = promote(g);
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

  // a win brings a pack of the stadium's league into the 보관함, if a slot is free
  const pack = result === 'W' ? addWinPack(save, def.lv, now) : null;

  if (!half) markUsed(g, t.at);
  pushLog(g, { t: toDate(now).getTime(), k: kind, id: def.id, opp: opp.squad, r: result, gf: m.goals.DT, ga: m.goals.OP, pk: m.pk ? [m.pk.DT, m.pk.OP] : null, dc: coins, dt: trophies });
  L.noteLeagueMatch(save, result === 'W', now);

  return {
    ok: true, kind, def, twist,
    team: { at: t.at, formation: t.formation, ids: t.ids.slice(), power: mine.power, stars: mine.stars, players: mine.team.players },
    opp: { squad: opp.squad, lab: opp.lab, short: opp.short, label: opp.label, power: opp.power, players: opp.team.players },
    match: publicMatch(m), result, fee, coins, trophies, half, prize,
    before, after: leagueInfo(save), promoted, relegated, shieldUsed, pack,
  };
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
  const pack = L.drawPack(gr, rng).map((id) => {
    const got = L.addCopy(save, id);
    return { id, isNew: got.isNew, copies: got.copies };
  });
  if (isObj(save.stats)) save.stats.packs = (Math.max(0, Math.trunc(Number(save.stats.packs)) || 0)) + 1;
  return { ok: true, grade: gr, name: PACK_NAME[gr - 1], pack };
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
 * in round order, with its 트로피 milestone in `mile`. Deterministic in (cup id, n). half = as the 베스트 XI gets them:
 * the same prizes with half the count (at least one) and half the milestone.
 */
export function cupOffers(cupId, n = 0, half = false) {
  const def = cupDef(cupId);
  if (!def) return [];
  const rng = mulberry32(hashStr(`${def.id}:offer:${Math.max(0, Math.trunc(Number(n)) || 0)}`));
  return def.prizes.map((p, i) => {
    const mile = half ? halfPrize(def.miles[i]) : def.miles[i];
    const cntOf = (x) => (half ? halfCount(x) : x);
    if (p.kind === 'card') {
      const pool = DB.cards.filter((c) => c.tier === p.tier);
      const c = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
      return { kind: 'card', cardId: c.id, name: c.name, label: c.label, tier: p.tier, n: cntOf(p.n), mile, text: `${c.name} ${c.label} (${TIER_NAME[p.tier]}) ${cntOf(p.n)}장` };
    }
    if (p.kind === 'pack') return { kind: 'pack', grade: p.grade, n: cntOf(p.n), mile, text: `${PACK_NAME[p.grade - 1]} ${cntOf(p.n)}개` };
    const [key, cnt] = p.pick[Math.min(p.pick.length - 1, Math.floor(rng() * p.pick.length))];
    return { kind: 'item', key, n: cntOf(cnt), mile, text: `${ITEM_NAME[key]} ${cntOf(cnt)}${ITEM_UNIT[key]}` };
  });
}

const offerNo = (g, cupId) => Math.max(0, Math.trunc(Number(g.cups[cupId])) || 0);

/** The tournament in progress: { def, at, bx (the 베스트 XI's run: half prizes), formation, ids, won, round (1..3, the next one), roundName, offers, power } or null. */
export function cupRun(save) {
  const g = isObj(save) && isObj(save.league) ? save.league : null;
  const run = g && isObj(g.run) ? g.run : null;
  const def = run ? cupDef(run.cup) : null;
  if (!def || !validIds(run.ids)) return null;
  const won = Math.max(0, Math.min(CUP_ROUNDS.length - 1, Math.trunc(Number(run.won)) || 0));
  const bx = run.bx === true;
  return {
    def, at: run.at, bx, formation: run.formation, ids: run.ids.slice(), won, round: won + 1, roundName: CUP_ROUNDS[won],
    offers: cupOffers(def.id, run.n, bx), power: teamPower(save, run.formation, run.ids).power,
  };
}

/**
 * Every cup with its state: [{ ...def, open, lockText, canPay, running, offers, refreshCost, refreshFree }].
 * refreshFree = today's free 갱신 is still there; refreshCost = what a paid one costs.
 */
export function cupList(save, now, half = false) {
  const g = lg(save);
  const run = cupRun(save);
  const today = L.todayKey(now);
  const coins = Math.max(0, Number(save.coins) || 0);
  return CUPS.map((def) => {
    const lock = lockText(save, def);
    const running = !!run && run.def.id === def.id;
    return {
      ...def, open: !lock, lockText: lock, canPay: coins >= def.fee, running,
      offers: running ? run.offers : cupOffers(def.id, offerNo(g, def.id), half),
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
 * Enters a tournament with the finished team `at`: pays the fee, marks the team used and stores the run.
 * { ok: true, run (cupRun) } | { ok: false, reason }: '없는 토너먼트예요' · '진행 중인 토너먼트를 먼저 끝내 주세요' ·
 * '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' · '이 팀은 이미 출전했어요' · the lock text · '코인이 부족해요'.
 */
export function startCup(save, at, cupId, rng = Math.random, now) { // eslint-disable-line no-unused-vars -- now: like playStadium
  if (!isObj(save)) return { ok: false, reason: '저장 데이터가 없어요' };
  const g = lg(save);
  const def = cupDef(cupId);
  if (!def) return { ok: false, reason: '없는 토너먼트예요' };
  if (cupRun(save)) return { ok: false, reason: '진행 중인 토너먼트를 먼저 끝내 주세요' };
  const t = findTeam(save, at);
  if (!t) return { ok: false, reason: '출전할 팀이 없어요. 드래프트를 먼저 마쳐 주세요' };
  if (t.used) return { ok: false, reason: '이 팀은 이미 출전했어요' };
  const lock = lockText(save, def);
  if (lock) return { ok: false, reason: lock };
  if ((Number(save.coins) || 0) < def.fee) return { ok: false, reason: '코인이 부족해요' };
  addCoins(save, -def.fee);
  g.stat.paid += def.fee;
  g.stat.cp += 1;
  if (t.bestxi) {
    g.run = { cup: def.id, at: 0, n: offerNo(g, def.id), formation: t.formation, ids: t.ids.slice(), won: 0, seed: newSeed(rng), bx: true };
  } else {
    markUsed(g, t.at);
    g.run = { cup: def.id, at: t.at, n: offerNo(g, def.id), formation: t.formation, ids: t.ids.slice(), won: 0, seed: newSeed(rng) };
  }
  return { ok: true, run: cupRun(save) };
}

/** Puts a won prize into the save: { ...offer, cards: [{ id, isNew }] } (the cards it brought, for the screen). */
function grant(save, offer, rng) {
  const cards = [];
  const add = (id) => {
    const got = L.addCopy(save, id);
    cards.push({ id, isNew: got.isNew });
  };
  if (offer.kind === 'card') {
    for (let i = 0; i < offer.n; i++) add(offer.cardId);
  } else if (offer.kind === 'pack') {
    for (let i = 0; i < offer.n; i++) for (const id of L.drawPack(offer.grade, rng)) add(id);
  } else if (offer.kind === 'item') {
    if (!isObj(save.inv)) save.inv = { reroll: 0, charm: 0, mom: 0, pick: 0 };
    save.inv[offer.key] = Math.min(99999, (Math.max(0, Math.trunc(Number(save.inv[offer.key])) || 0)) + offer.n);
  }
  return { ...offer, cards };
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
  const run = cupRun(save);
  if (!run) return { ok: false, reason: '진행 중인 토너먼트가 없어요' };
  const def = run.def;
  const k = run.won;                       // 0-based round index
  const seed = newSeed(rng);
  const r = mulberry32(seed);
  const opp = opponent(r, def.opp[k], '');
  const mine = teamPower(save, run.formation, run.ids);
  const m = simulateMatch(mine.team, opp.team, Math.floor(r() * 4294967296) >>> 0, { ko: true });
  const won = m.winner === 'DT';
  const before = leagueInfo(save);

  let prize = null, trophies = 0, promoted = 0;
  g.stat.p += 1;
  if (won) {
    g.stat.w += 1;
    const mile = (i) => (run.bx ? halfPrize(def.miles[i]) : def.miles[i]);
    trophies = mile(k) - (k > 0 ? mile(k - 1) : 0);
    g.tr += trophies;
    prize = grant(save, run.offers[k], r);
    promoted = promote(g);
  } else {
    g.stat.l += 1;
  }
  const champion = won && k === CUP_ROUNDS.length - 1;
  const done = !won || champion;
  if (champion) g.stat.cw += 1;
  if (done) {
    g.cups[def.id] = offerNo(g, def.id) + 1; // new prizes next time
    g.run = null;
  } else {
    g.run.won = k + 1;
  }
  pushLog(g, { t: toDate(now).getTime(), k: 'c', id: def.id, opp: opp.squad, r: won ? 'W' : 'L', gf: m.goals.DT, ga: m.goals.OP, pk: m.pk ? [m.pk.DT, m.pk.OP] : null, dc: k === 0 ? -def.fee : 0, dt: trophies, rd: k + 1 });
  L.noteLeagueMatch(save, won, now);

  return {
    ok: true, def, round: k + 1, roundName: CUP_ROUNDS[k],
    team: { at: run.at, formation: run.formation, ids: run.ids.slice(), power: mine.power, stars: mine.stars, players: mine.team.players },
    opp: { squad: opp.squad, lab: opp.lab, short: opp.short, label: opp.label, power: opp.power, players: opp.team.players },
    match: publicMatch(m), won, prize, trophies, half: run.bx, done, champion,
    before, after: leagueInfo(save), promoted,
  };
}

// ---------------------------------------------------------------------------
// Records and share text
// ---------------------------------------------------------------------------

const defOf = (k, id) => (k === 's' ? STADIUMS : k === 'x' ? SPECIALS : CUPS).find((d) => d.id === id) || null;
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
      t: e.t, when: whenText(e.t), kind: e.k, name: def.name, round: e.k === 'c' ? CUP_ROUNDS[(e.rd | 0) - 1] || '' : '',
      opp: sq ? `${LAB[sq.lab].short} ${sq.label}` : '', result: e.r, word: RESULT_WORD[e.r] || '',
      score: `${e.gf | 0}:${e.ga | 0}${pk}`, coins: Number(e.dc) || 0, trophies: Number(e.dt) || 0,
    };
  }).filter(Boolean);
  const p = Math.max(0, st.p | 0);
  return { info: leagueInfo(save), stat: st, winRate: p ? Math.round((100 * Math.max(0, st.w | 0)) / p) : null, log };
}

const signed = (n) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `-${fmt(-n)}` : '0');

/**
 * Plain text for the result screen's "결과 복사" (pillar P5); '' when `res` is not a playStadium / playCupRound result.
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
    const head = isCup ? `토너먼트 · ${res.def.name} ${res.roundName}` : `${res.kind === 'x' ? '스페셜 경기장' : '경기장 리그'} · ${res.def.name}`;
    const mom = isObj(m.mom) && typeof m.mom.name === 'string' && m.mom.name ? ` · MOM ${m.mom.name}` : '';
    const gains = [];
    if (!isCup) gains.push(`코인 ${signed(res.coins)}`);
    gains.push(`트로피 ${signed(res.trophies)}`);
    if (isCup && isObj(res.prize)) gains.push(`보상 ${res.prize.text}`);
    gains.push(`${res.after.name} ${fmt(res.after.trophies)}`);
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
