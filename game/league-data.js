// league-data.js - the 경기장 리그's tables and save schema (DEC-0016, the user's decisions of 2026-12-19).
// No DOM and no imports: logic.js (newSave / migrate) and league.js (the rules) both read it.
//
// The 경기장 리그 replaces the 9경기 시뮬레이션: after a draft the finished team plays ONE match at a
// stadium (입장료 in coins; win = 상금 coins + the same number of 트로피, draw = the fee back, loss = the fee
// and that many 트로피 gone), 트로피 move the player up and down five leagues, 스페셜 경기장 open for two
// days at a time with a rule twist, and 토너먼트 are three knockout rounds with three prizes.
// The coin and trophy amounts are the user's ("코인 량은 저거랑 똑같게", 2026-12-19): never retune them
// here without the user. Names, art and every other number are this game's own.

const freeze = (o) => {
  for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v);
  return Object.freeze(o);
};

/**
 * The scale of the amounts and the strengths (2026-12-21, the user's balance):
 * - "입장료, 승패 시 얻는 트로피, 리그 구간 트로피 등등 … 각각 10배로 (단 기존 플레이어의 트로피는 그대로 유지)": every fee,
 *   prize (coins and 트로피, so a win still pays twice the fee) and league line below is written in the units of
 *   2026-12-19 and multiplied by AMOUNT_SCALE here. A save's 트로피 are not touched: a player who had them keeps the
 *   number and stands lower against the new lines.
 * - "경기장 9개니까 올라갈수록 … 추천 OVR 5씩 증가하게", "아 75": the nine stadiums' 추천 오버롤 is 75, 80, ... 115 (the
 *   opponent's strength is 4 under it); the specials and tournaments stand beside the stadiums of their league.
 * tests/league.test.js and the page play-through keep the tables as they were first written (LEGACY: their fixtures
 * are pairings and amounts of those tables); tests/league-balance.test.js checks the tables the game plays with.
 */
const LEGACY = (() => { try { return globalThis.__LAB_LEAGUE_LEGACY__ === true; } catch { return false; } })();
export const AMOUNT_SCALE = LEGACY ? 1 : 10;
const K = AMOUNT_SCALE;
const OPP_LEGACY = {
  s1: 79, s2: 82, s3: 84, s4: 85, s5: 86, s6: 88, s7: 89, s8: 90, s9: 92, x1: 89, x2: 89, x3: 91, x4: 92,
  t1: [80, 82, 84], t2: [83, 84, 86], t3: [85, 86, 88], t4: [87, 88, 90], t5: [88, 90, 92], t6: [89, 91, 93],
};
const tuneMatch = (d) => ({ ...d, fee: d.fee * K, coins: d.coins * K, trophies: gainOf(d.trophies * K), lose: lossOf(d.fee * K), opp: LEGACY ? OPP_LEGACY[d.id] : d.opp });
const tuneCup = (d) => ({ ...d, fee: d.fee * K, miles: d.miles.map((m) => gainOf(m * K)), opp: LEGACY ? OPP_LEGACY[d.id] : d.opp });

/**
 * The unit of the 트로피 (2026-12-23, the owner's "/10 ... 숫자 전체 표시하게", "아 1/100", "거기서 또 1/2로"): what a match gives
 * and takes, the league lines, the season ranks and what people own are a 200th of the numbers of the day before. The tables
 * below are still written as they were first set; a win is rounded up, a loss down but never to nothing.
 */
export const TROPHY_UNIT = LEGACY ? 1 : 200;
const gainOf = (n) => Math.ceil(n / TROPHY_UNIT);
const lossOf = (n) => (n > 0 ? Math.max(1, Math.floor(n / TROPHY_UNIT)) : 0);

/**
 * The league lines (트로피 to be promoted into league 1..5). Since 2026-12-22 (the owner's "고점에 도달하기 너무 쉬워 어느
 * 순간부터", then "6~8주로 해" for the way to the 레전드 리그) the way to the 에이스, 스타 and 레전드 리그 is a long one, and since
 * 2026-12-23 the last line is 170,000,000 of that day's numbers (850,000): the careful player and the one who opens packs all
 * day are there within eight weeks too. LINES_1221 and LINES_1222 are the lines of those days: a save or a profile counted on
 * them is moved over by `rebase`, so nobody loses a league or the way already made in it.
 */
export const LINES_1221 = freeze([0, 10000, 100000, 600000, 2500000]);
export const LINES_1222 = freeze([0, 10000, 1000000, 30000000, 200000000]);
const LINES = LEGACY ? [0, 1000, 10000, 60000, 250000] : [0, 50, 5000, 150000, 850000];
/** Leagues 1-5, named after the card grades. min = 트로피 to be promoted into it. */
export const LEAGUES = freeze([
  { lv: 1, id: 'rook', name: '루키 리그', en: 'ROOKIE' },
  { lv: 2, id: 'reg', name: '주전 리그', en: 'REGULAR' },
  { lv: 3, id: 'ace', name: '에이스 리그', en: 'ACE' },
  { lv: 4, id: 'star', name: '스타 리그', en: 'STAR' },
  { lv: 5, id: 'leg', name: '레전드 리그', en: 'LEGEND' },
].map((d) => ({ ...d, min: LINES[d.lv - 1] })));
export const LEAGUE_MAX = LEAGUES.length;
const NUM_KO = new Intl.NumberFormat('ko-KR');
/** 트로피 on every screen: the whole number (the owner's "숫자 전체 표시하게", 2026-12-23; "1억 8,400만" the day before): "850,000". */
export const trophyText = (n) => NUM_KO.format(Math.max(0, Math.trunc(Number(n) || 0)));
/** What a match changed: "+3,200", "−800", "0". */
export const trophyChange = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${trophyText(Math.abs(n))}`;
/** A league is lost when the 트로피 fall under this share of its `min` (the buffer against flip-flopping). */
export const RELEGATION_SHARE = 0.8;
/** Matches after a promotion during which the player cannot be relegated. */
export const PROMO_SHIELD = 3;

/**
 * The basis a league's 트로피 are counted on: league.ln = 23 for today's unit (2026-12-23), 22 for the lines of 2026-12-22
 * (LINES_1222); without it league.rb = 10 says those of 2026-12-21 (the AMOUNT_SCALE of that day), and a save without either
 * is older than both. `rb` stays in the save: an older build that opens it reads it and leaves the league alone.
 */
export const RANK_BASIS = LEGACY ? K : 23;
/**
 * What leaves the game says its 트로피 in the numbers of 2026-12-22, 200 times today's: the stored save (storedLeague, `ln` 22) and
 * the profile in the shared store (`b` 22). The game itself counts in today's unit; reading divides (rebase), writing gives the
 * same number back. So a tab with an older build finds a save of its own kind: it wins, loses, closes a season and writes a
 * profile in its own amounts, all of it right, and nothing can be divided twice. The store orders everybody by one unit.
 */
export const SHARED_BASIS = LEGACY ? K : 22;
const leagueOn = (lines, tr) => { let lv = 1; lines.forEach((min, i) => { if (tr >= min) lv = i + 1; }); return lv; };
/** 트로피 of league `lv` on the lines of 2026-12-21 as they stood on those of 2026-12-22: the same league, the same share of the way on. */
function moveTrophies(tr, lv) {
  const A = LINES_1221, B = LINES_1222, i = lv - 1;
  if (tr < A[i]) return Math.floor((tr * B[i]) / A[i]);          // under the line of a league that is still held
  if (lv === LEAGUE_MAX) return B[i] + (tr - A[i]);              // what stands above the 레전드 line stays the same number
  return B[i] + Math.floor(((tr - A[i]) * (B[i + 1] - B[i])) / (A[i + 1] - A[i]));
}
/** { tr, lv } of the lines of 2026-12-21 or before on those of 2026-12-22 (`basis` 10 or none). */
function onLines1222(tr, lv, basis) {
  const A = LINES_1221, B = LINES_1222, fair = leagueOn(A, tr);
  let l = lv;
  // ranked again, once, when the lines went up ten times (2026-12-21, the user's "트로피 60만이면 레전드 리그는 아닌데 레전드
  // 리그로 표시되는 문제"): a save from before that day has the league its 트로피 reached by those lines
  if (basis !== K && l > fair) l = fair;
  if (l === LEAGUE_MAX ? tr >= B[l - 1] * RELEGATION_SHARE : tr >= A[l]) {
    // more than this league held on the old lines: counted on the later ones already (an older build kept the number and
    // lost the mark), or a gift that had not lifted the league yet
    if (l === 1 || l === LEAGUE_MAX || tr >= B[l - 1] * RELEGATION_SHARE) return { tr, lv: l };
    l = fair;
  }
  return { tr: moveTrophies(tr, l), lv: l };
}
/**
 * The numbers of 2026-12-22 in today's unit: a TROPHY_UNIT-th, rounded down (never over a line: the lines divide evenly).
 * Only the 레전드 line moved besides (200,000,000 was 1,000,000, it is 850,000): in that league the surplus above the line
 * counts, and under it the share of the line, so nobody falls. Who stood between the two lines keeps the 스타 리그 until
 * the next win.
 */
function toUnit(tr, lv) {
  const A = LINES_1222[LEAGUE_MAX - 1], B = LINES[LEAGUE_MAX - 1];
  if (lv < LEAGUE_MAX) return Math.floor(tr / TROPHY_UNIT);
  return tr < A ? Math.floor((tr * B) / A) : B + Math.floor((tr - A) / TROPHY_UNIT);
}
/** Today's 트로피 in the numbers of 2026-12-22 (toUnit gives them back exactly). */
export function sharedTrophies(tr, lv) {
  if (LEGACY) return tr;
  const A = LINES_1222[LEAGUE_MAX - 1], B = LINES[LEAGUE_MAX - 1];
  if (lv < LEAGUE_MAX) return tr * TROPHY_UNIT;
  return tr < B ? Math.ceil((tr * A) / B) : A + (tr - B) * TROPHY_UNIT;
}
/** { tr, lv } counted on what `basis` says (23, 22, 10 or none: see RANK_BASIS), as they stand today. */
export function rebase(tr, lv, basis) {
  if (LEGACY || basis === RANK_BASIS) return { tr, lv };
  const at = basis === 22 ? { tr, lv } : onLines1222(tr, lv, basis);
  return { tr: toUnit(at.tr, at.lv), lv: at.lv };
}
/**
 * The league of a save whose 트로피 are counted on the lines of 2026-12-22 but that an older build has played with since: at
 * its next win that build's lower lines lift it, an 에이스 save into the 레전드 리그. It is in the league it had (`was`, from
 * the note logic.js keeps) or in a higher one that its 트로피 reach on those lines; one that was lost there is lost.
 */
const leagueBack = (tr, lv, was) => (lv < was ? lv : Math.max(was, leagueOn(LINES_1222, tr)));
/**
 * save.league as it is stored: its 트로피, the rows of its log and its season in the numbers of 2026-12-22 (SHARED_BASIS).
 * normalizeLeague reads exactly the same league from it. A new object; the league itself is not touched.
 */
export function storedLeague(league) {
  if (LEGACY || !isObj(league) || league.ln !== RANK_BASIS) return league;
  const big = (n) => (Number(n) || 0) * TROPHY_UNIT, out = { ...league, ln: SHARED_BASIS };
  out.tr = sharedTrophies(int(league.tr, 0, 0, TROPHY_MAX), int(league.lv, 1, 1, LEAGUE_MAX));
  if (Array.isArray(league.log)) out.log = league.log.map((e) => (isObj(e) ? { ...e, dt: big(e.dt) } : e));
  const sn = league.sn;
  if (isObj(sn)) {
    out.sn = { ...sn, top: big(sn.top) };
    if (Array.isArray(sn.log)) out.sn.log = sn.log.map((e) => (isObj(e) ? { ...e, top: big(e.top) } : e));
    if (isObj(sn.u)) out.sn.u = { ...sn.u, top: big(sn.u.top), cut: big(sn.u.cut) };
  }
  return out;
}
/** 트로피 given in the amounts of 2026-12-21 (logic.GIFTS), added to a league's: they are worth today what they were then. */
export function addGiftTrophies(league, n) {
  const tr = int(get(league, 'tr'), 0, 0, TROPHY_MAX);
  if (LEGACY) return tr + n;
  const A = LINES_1221, B = LINES_1222, lv = int(get(league, 'lv'), 1, 1, LEAGUE_MAX), i = lv - 1, on = sharedTrophies(tr, lv);
  const was = on < B[i] ? (on * A[i]) / B[i] : lv === LEAGUE_MAX ? A[i] + (on - B[i]) : A[i] + ((on - B[i]) * (A[i + 1] - A[i])) / (B[i + 1] - B[i]);
  const then = Math.floor(was + 1e-6) + n, to = Math.max(lv, leagueOn(A, then));
  return Math.max(tr, toUnit(moveTrophies(then, to), to));
}

/**
 * 레전드 시즌 (2026-12-22): a reason to go on after the last promotion. A season is a calendar month in Korean time. Its rank
 * is the most 트로피 above the 레전드 line at any moment of it. When a season the player took part in is over, half of what
 * stands above the line stays (never under it; coins, cards, stars and 칭호 are not touched), and the rank is kept in the
 * save. A month counts from `least` matches on, one day of 베스트 VII matches: one with fewer leaves no rank and costs
 * nothing, so looking in now and then is never worse than staying away. No server: every device does this for itself.
 */
export const SEASON = freeze({
  first: 2027 * 12,   // January 2027 is the first one (year x 12 + month): what is played before it counts for it
  keep: 0.5,
  least: 15,
  ranks: [
    // simulated: somebody who plays much (20 drafts, 15 베스트 VII matches a day) comes back to 챔피언 about the 25th of a
    // month from the fourth or fifth season on; 3 drafts and 10 matches a day come near 다이아
    { r: 1, name: '브론즈', min: 0 }, { r: 2, name: '실버', min: 250000 }, { r: 3, name: '골드', min: 600000 },
    { r: 4, name: '다이아', min: 1100000 }, { r: 5, name: '챔피언', min: 1750000 },
  ],
});
export const SEASON_LOG_MAX = 24;

/**
 * How often a team wins (and loses) by how far its 경기력 is above the opponent's strength: percent at the margins from
 * WIN_CURVE_FROM up, one step a point, measured with the real match engine (tools/measure-rec.mjs, teams as a draft
 * makes them; 2026-12-21, the user's "경기장 별 추천 오버롤을 더 잘맞게"). One curve per kind of match: plain (a stadium), ko
 * (a tournament round or 무승부 없음: a draw goes to the shootout), five (5 대 5) and chem2 (케미 2배). league.js reads the
 * 추천 오버롤 from them; the 예상 승률 on a card is worked out for the very team (league.js teamOdds). CURVES_FORM (96,000
 * matches a point) are those of the opponents with a form (OPP_FORM, 2026-12-22), CURVES_FIRST those before, for the
 * rule tests. Measure again when sim.js changes how goals fall or OPP_FORM changes (tests/league-balance.test.js and
 * league.test.js check points of both).
 */
const CURVES_FIRST = {
  plain: { win: [0, 0, 0, 0, 0.2, 2.3, 6.4, 12.2, 20.4, 31.3, 43.7, 57.3, 72.1, 85.2, 95, 98.3, 99.7, 100, 100, 100, 100], loss: [99.9, 99.3, 96.5, 89.8, 78.6, 64.6, 49.2, 36.4, 24.7, 15.7, 7.9, 3.2, 1, 0.1, 0, 0, 0, 0, 0, 0, 0] },
  ko: { win: [0, 0.3, 1.6, 4.1, 9.4, 17, 26.7, 37.5, 49.6, 58.6, 68.8, 79.3, 87.9, 94.1, 97.9, 99.3, 99.9, 100, 100, 100, 100], loss: [100, 99.7, 98.4, 95.9, 90.6, 83, 73.3, 62.5, 50.4, 41.4, 31.2, 20.7, 12.1, 5.9, 2.1, 0.7, 0.1, 0, 0, 0, 0] },
  five: { win: [0, 0, 0, 0.2, 0.6, 1.9, 5.3, 9.1, 17.6, 27.7, 39.8, 54, 67.8, 78.3, 88, 94.6, 97.9, 99.5, 99.9, 100, 100], loss: [99.5, 98.1, 94.6, 87.7, 79, 67.3, 52.3, 39, 27, 16.7, 10.2, 4.4, 1.7, 0.7, 0.2, 0, 0, 0, 0, 0, 0] },
  chem2: { win: [0, 0, 0.1, 0.7, 2.2, 6, 11.7, 19.7, 29.3, 42.4, 54.5, 69.4, 82.8, 92, 97, 99.4, 99.8, 100, 100, 100, 100], loss: [98.8, 96.3, 90, 79.4, 66.8, 52.6, 39.4, 27.7, 18.8, 9.9, 4.5, 1.7, 0.5, 0, 0, 0, 0, 0, 0, 0, 0] },
};
const CURVES_FORM = {
  plain: { win: [0, 0, 0, 0, 0, 0, 0.2, 0.6, 1.6, 3.3, 6, 10, 15, 21.7, 30.2, 39.1, 48.4, 58.1, 66.9, 75.3, 82.5, 88.5, 93.4, 96.7, 98.8, 99.6, 99.9, 100, 100, 100, 100], loss: [100, 100, 100, 99.7, 99, 97.3, 94.3, 89.8, 83.8, 76.9, 68.8, 60, 50.5, 40.9, 31.3, 23.5, 16.4, 10.9, 6.8, 3.8, 1.9, 0.8, 0.2, 0, 0, 0, 0, 0, 0, 0, 0] },
  ko: { win: [0, 0, 0, 0.1, 0.5, 1.2, 2.5, 4.9, 8.3, 12.5, 18.1, 24.4, 31.9, 40.3, 48.9, 57.8, 66.4, 74.1, 80.6, 86.6, 91, 94.4, 97.1, 98.7, 99.5, 99.8, 100, 100, 100, 100, 100], loss: [100, 100, 100, 99.9, 99.6, 98.9, 97.5, 95.1, 91.8, 87.5, 81.9, 75.6, 68.1, 59.7, 51.1, 42.2, 33.6, 26, 19.4, 13.4, 9, 5.6, 2.9, 1.3, 0.5, 0.2, 0.1, 0, 0, 0, 0] },
  five: { win: [0, 0, 0, 0, 0, 0.1, 0.2, 0.6, 1.3, 2.7, 5, 8.6, 13.3, 19.4, 27, 35.4, 44.6, 53.7, 62.8, 71.2, 78.8, 85.5, 90.8, 94.6, 97.1, 98.7, 99.5, 99.8, 100, 100, 100], loss: [100, 100, 99.9, 99.5, 98.6, 96.8, 93.8, 89.9, 84.3, 77.4, 69.5, 60.8, 51.4, 42.4, 33.3, 25.2, 17.7, 11.9, 7.5, 4.4, 2.3, 1, 0.4, 0.2, 0, 0, 0, 0, 0, 0, 0] },
  chem2: { win: [0, 0, 0, 0, 0, 0.2, 0.6, 1.6, 3.1, 5.8, 9.5, 14.5, 20.7, 28.6, 37.3, 46.7, 56.1, 65.3, 73.6, 81, 87.4, 92.4, 95.9, 98.2, 99.3, 99.8, 100, 100, 100, 100, 100], loss: [100, 99.9, 99.7, 99, 97.4, 94.6, 90.4, 84.7, 77.9, 70, 61.4, 52.1, 43, 33.6, 25.3, 18.1, 12, 7.7, 4.4, 2.4, 1, 0.4, 0.1, 0, 0, 0, 0, 0, 0, 0, 0] },
};
export const WIN_CURVE_FROM = LEGACY ? -8 : -14;
export const WIN_CURVES = freeze(LEGACY ? CURVES_FIRST : CURVES_FORM);
/** How far a match's opponent may stand above or below the strength of its stadium (league.js opponent; the owner's "조금씩 달라지게"). */
export const OPP_FORM = LEGACY ? 0 : 5;
/**
 * 추천 오버롤 (league.js recOvr) = the lowest 경기력 that wins there at least this often (percent), by the league of the
 * stadium: seven matches in ten in the first two leagues, a real contest in the upper ones. The nine numbers the player
 * reads are the owner's (75 ... 115); the opponents' strengths in the tables below are set so that they come out.
 */
export const REC_WINS = freeze(LEGACY ? {} : { 1: 70, 2: 70, 3: 60, 4: 55, 5: 55 });
/** 따라오는 상대 (league.js oppFor): from this league's stadiums up ... */
export const RIVAL_FROM = LEGACY ? Infinity : 2;
/** ... the opponent takes back this share of what a team stands above the 추천 오버롤. */
export const RIVAL_FOLLOW = 0.8;
/**
 * 난이도 of the automatic matches (league.js atLevel; the owner, 2026-12-27): 쉬움 is the ground as it is, 보통 as hard as the next stadium, 어려움 as the one
 * after it. LEVEL_STEP: what lies between two stadiums. LEVEL_KEEP: this share of it stays for a team the opponents follow (0 = nothing but the next
 * stadium, where a strong team wins as often; 1 = the whole step, where nobody above the 추천 오버롤 wins much). LEVEL_TOP_STEP: above the last stadium,
 * where no team is strong enough for steps of five.
 */
export const LEVEL_STEP = 5;
export const LEVEL_KEEP = 0.4;
export const LEVEL_TOP_STEP = 3;
/** The levels by their number (the save keeps it as v; none = 쉬움). */
export const LEVEL_NAMES = freeze(['쉬움', '보통', '어려움']);
/** A level's number from the outside: 0, 1 or 2. */
export const levelNo = (v) => (v === 1 || v === 2 ? v : 0);

/**
 * The nine stadiums. fee -> prize coins + prize trophies are the user's amounts (2026-12-19; the 트로피 in today's unit: tuneMatch,
 * which also adds `lose`, the 트로피 a loss takes: as many as the fee, in that unit).
 * lv = the league that opens it; bx = the 베스트 VII rating it also asks for (0 = none; our stand-in for
 * the reference's player level); opp = the opponent's mean OVR (league.js scales a lab squad to it).
 * opp was set with the real match engine (2026-12-19, 4,000 matches each, drafted teams rated 82-86): a team
 * without 강화 stars wins / draws / loses about 59/17/24 % at s1, 47/18/34 at s2, 40/18/41 at s3, 32/19/50 at s5,
 * 26/16/58 at s6, 21/16/62 at s8 and 17/14/69 at s9; with +4 OVR of stars about 40/19/41 at s6, with +8 about
 * 48/18/34 at s8 and 40/18/42 at s9 - the upper stadiums are for teams whose cards have stars.
 */
// 2026-12-21, the user's balance ("경기장 9개니까 올라갈수록 … 추천 OVR 5씩 증가하게", "아 75"): the 추천 오버롤 of the
// nine stadiums is 75, 80, 85, 90, 95, 100, 105, 110, 115. Since 2026-12-22 the opponent's strength is 5 under it in the
// first two leagues, 4 in the 에이스 리그 and 3 above (REC_WINS; 4 everywhere before). The specials and the tournaments stand beside the
// stadiums of their league. The win rates in the comment above were measured with the strengths before this.
export const STADIUMS = freeze([
  { id: 's1', lv: 1, name: '연구동 앞 잔디밭', fee: 25, coins: 50, trophies: 50, bx: 0, opp: 70, art: 'lawn' },
  { id: 's2', lv: 1, name: '기숙사 뒤 흙운동장', fee: 250, coins: 500, trophies: 500, bx: 0, opp: 75, art: 'dirt' },
  { id: 's3', lv: 2, name: '체육관 옆 풋살장', fee: 1000, coins: 2000, trophies: 2000, bx: 0, opp: 80, art: 'cage' },
  { id: 's4', lv: 2, name: '학생회관 인조잔디 구장', fee: 2000, coins: 4000, trophies: 4000, bx: 0, opp: 85, art: 'turf' },
  { id: 's5', lv: 3, name: '본관 앞 중앙 운동장', fee: 4000, coins: 8000, trophies: 8000, bx: 0, opp: 91, art: 'track' },
  { id: 's6', lv: 3, name: '공학관 옥상 구장', fee: 8000, coins: 16000, trophies: 16000, bx: 0, opp: 96, art: 'roof' },
  { id: 's7', lv: 4, name: '종합운동장 보조 구장', fee: 16000, coins: 32000, trophies: 32000, bx: 0, opp: 102, art: 'stand' },
  { id: 's8', lv: 4, name: '종합운동장 주경기장', fee: 25000, coins: 50000, trophies: 50000, bx: 90, opp: 107, art: 'bowl' },
  { id: 's9', lv: 5, name: '대학 연합 결승 경기장', fee: 32000, coins: 64000, trophies: 64000, bx: 95, opp: 112, art: 'final' },
].map(tuneMatch));

/**
 * 스페셜 경기장: one is open at a time, SPECIAL_DAYS local days each, in this order (league.js currentSpecial).
 * twist: 'five' (GK + the 4 strongest of each side play) · 'nodraw' (a draw goes to penalties) ·
 * 'chem2' (the chemistry bonus counts twice) · 'glory' (no prize coins, 트로피 only).
 */
export const SPECIALS = freeze([
  { id: 'x1', lv: 4, name: '옥상 풋살 코트', fee: 10000, coins: 20000, trophies: 20000, bx: 0, opp: 102, twist: 'five', twistName: '5 대 5', twistText: '골키퍼와 가장 강한 4명만 뛰어요', art: 'court' },
  { id: 'x2', lv: 4, name: '야간 조명 경기', fee: 10000, coins: 20000, trophies: 20000, bx: 0, opp: 103, twist: 'nodraw', twistName: '무승부 없음', twistText: '비기면 승부차기로 끝까지 가요', art: 'night' },
  { id: 'x3', lv: 5, name: '개교기념 더비', fee: 26000, coins: 52000, trophies: 52000, bx: 90, opp: 111, twist: 'chem2', twistName: '케미 2배', twistText: '케미 보너스가 두 배로 들어가요', art: 'derby' },
  { id: 'x4', lv: 5, name: '명예의 전당 초청전', fee: 30000, coins: 0, trophies: 90000, bx: 95, opp: 112, twist: 'glory', twistName: '트로피만', twistText: '코인 상금 없이 트로피를 크게 걸어요', art: 'hall' },
].map(tuneMatch));
export const SPECIAL_DAYS = 2;

/**
 * 토너먼트: three knockout rounds with the same team. fee and the three 트로피 milestones (0.5x / 0.75x /
 * 1.5x the fee, reached by winning round 1 / 2 / 3) are the user's amounts; t5 and t6 were paid in a
 * premium currency in the reference, which this game does not have, so they take coins.
 * prizes[k] is won with round k+1: { kind: 'card', tier, n } (n copies of one card of that grade, which
 * card is part of the offer) · { kind: 'pack', grade, n } · { kind: 'item', pick: [[key, n], ...] } (one of them).
 * opp = the three rounds' opponent mean OVR.
 */
export const CUPS = freeze([
  { id: 't1', lv: 1, name: '새내기 컵', fee: 100, miles: [50, 75, 150], bx: 0, opp: [69, 72, 75],
    prizes: [{ kind: 'card', tier: 'reg', n: 1 }, { kind: 'pack', grade: 1, n: 1 }, { kind: 'item', pick: [['reroll', 2], ['charm', 3]] }] },
  { id: 't2', lv: 2, name: '연구실 컵', fee: 2500, miles: [1250, 1875, 3750], bx: 0, opp: [79, 82, 85],
    prizes: [{ kind: 'card', tier: 'ace', n: 1 }, { kind: 'pack', grade: 3, n: 1 }, { kind: 'item', pick: [['mom', 2], ['reroll', 10]] }] },
  { id: 't3', lv: 3, name: '단과대 컵', fee: 10000, miles: [5000, 7500, 15000], bx: 0, opp: [89, 92, 95],
    prizes: [{ kind: 'card', tier: 'star', n: 2 }, { kind: 'pack', grade: 4, n: 2 }, { kind: 'item', pick: [['pick', 1], ['mom', 6]] }] },
  { id: 't4', lv: 4, name: '총장배', fee: 100000, miles: [50000, 75000, 150000], bx: 0, opp: [99, 102, 105],
    prizes: [{ kind: 'card', tier: 'leg', n: 3 }, { kind: 'pack', grade: 5, n: 5 }, { kind: 'item', pick: [['pick', 5]] }] },
  { id: 't5', lv: 5, name: '연합 챔피언스 컵', fee: 150000, miles: [75000, 100000, 225000], bx: 95, opp: [106, 109, 111],
    prizes: [{ kind: 'card', tier: 'leg', n: 4 }, { kind: 'pack', grade: 5, n: 8 }, { kind: 'item', pick: [['pick', 8]] }] },
  { id: 't6', lv: 5, name: '레전드 초청 컵', fee: 200000, miles: [100000, 125000, 250000], bx: 100, opp: [108, 111, 113],
    prizes: [{ kind: 'card', tier: 'leg', n: 5 }, { kind: 'pack', grade: 5, n: 10 }, { kind: 'item', pick: [['pick', 10]] }] },
].map(tuneCup));
export const CUP_ROUNDS = freeze(['8강', '4강', '결승']);
/**
 * 2026-12-22 (the owner's "강해지게"): every further run at the same cup on one day meets opponents this much stronger (the
 * first run of a day the listed ones, the next day starts again). A tournament has no limit a day, costs no 트로피 when it
 * is lost and could turn coins into 트로피 without end; now the first runs of a day are worth the most and nobody is ever
 * turned away.
 */
export const CUP_DAY_STEP = LEGACY ? 0 : 3;
const CUP_UP_MAX = 300;
/**
 * The opponents' strengths of 2026-12-21 where a shootout can wait: one that was kicked off before the strengths changed
 * (2026-12-22) is finished against the team it began with (league.js pkCtx).
 */
export const OPP_1221 = freeze({ x2: 101, t1: [70, 73, 76], t2: [80, 83, 86], t3: [90, 93, 96], t4: [100, 103, 106], t5: [106, 109, 111], t6: [108, 111, 113] });

/**
 * 온라인 토너먼트 (the user's "여기에 온라인 토너먼트 하고 친선 경기도 추가해" on the 경기장 tabs, 2026-12-20): eight teams,
 * the three CUP_ROUNDS with the same team. The seven others are other accounts' 베스트 VII as their profiles show
 * them when the run starts (a lab squad takes a seat no account fills). fee is paid once; winning round k+1
 * gives coins[k] and trophies[k]; a loss ends the run and costs no 트로피. The 베스트 VII pays and wins half, as
 * everywhere. The amounts are ours (the user gave none).
 */
export const ONLINE = freeze({ id: 'online', name: '온라인 토너먼트', fee: 100 * K, coins: [100, 200, 400].map((n) => n * K), trophies: [10, 20, 40].map((n) => gainOf(n * K)) });
/**
 * 온라인 대전 (the user's "온라인 대전, 온라인 토너먼트 만들고", 2026-12-20): one match against another account's 베스트 XI,
 * found near the player's own 경기력. No fee. A win gives `coins` and `trophies`, a draw nothing, a loss costs `lose`
 * 트로피 (never under 0, and it never relegates). The 베스트 VII wins and loses half.
 */
export const DUEL = freeze({ id: 'duel', name: '온라인 대전', coins: 100 * K, trophies: gainOf(15 * K), lose: lossOf(10 * K) });
/**
 * By the player's league since the balance pass of 2026-12-21 (the user's "전체 게임 밸런스 황금밸런스로 최대한 조정"):
 * the flat amounts above were a hundredth of what one stadium win pays in the upper leagues, so the two online
 * modes - the only ones against other players - were not worth a match. Our numbers:
 * - 온라인 대전: a win pays what the league's last stadium pays (coins and 트로피), a loss costs a quarter of those
 *   in 트로피 (never under 0, never a relegation, as before), a draw nothing.
 * - 온라인 토너먼트: the fee is a fifth of that amount; the three rounds pay 1, 2 and 4 times the fee in coins and
 *   half as many 트로피 (both before the 트로피 are put into today's unit).
 * duelDef(lv) / onlineDef(lv): the amounts of league lv (1..5); lv 0, an unknown league or the first tables of the
 * rule tests give the flat ones. The 베스트 VII plays for half, as everywhere.
 */
const ONLINE_BASE = freeze([5000, 40000, 160000, 500000, 640000]); // the last stadium's prize of leagues 1..5
/**
 * 베스트 VII: this many stadium matches (경기장 and 스페셜) a day (2026-12-21; the user's "제한하기" when asked, after
 * the balance pass): a team 4 above a stadium's 추천 오버롤 wins every time, and the 베스트 VII could enter without end,
 * so coins and 트로피 had no limit. Tournaments and the online modes are not counted. The rule tests play on the
 * first tables without the limit.
 */
// 15 since 2026-12-21 (the user's "베스트 XI 하루 10에서 15회 출전 가능으로"; 10 at first)
// 50 since 2026-12-26 (the owner's "베스트 VII는 하루에 50회 까지 출전되게")
export const BESTXI_DAY_MAX = LEGACY ? Infinity : 50;
// The 베스트 VII played for half the fee and half the prizes until 2026-12-21 (the user, under the badge "입장료와
// 보상은 절반": "이거 삭제, 즉 반으로 하지마"): now it pays and wins in full, like a drafted team. The tests of the
// first rules keep the half.
export const BESTXI_HALF = LEGACY;
const DUEL_LV = LEGACY ? null : freeze(ONLINE_BASE.map((n) => freeze({ ...DUEL, coins: n, trophies: gainOf(n), lose: lossOf(n / 4) })));
const ONLINE_LV = LEGACY ? null : freeze(ONLINE_BASE.map((n) => {
  const fee = n / 5;
  return freeze({ ...ONLINE, fee, coins: freeze([fee, fee * 2, fee * 4]), trophies: freeze([fee / 2, fee, fee * 2].map(gainOf)) });
}));
const lvIndex = (lv) => { const i = Math.trunc(Number(lv)) - 1; return i >= 0 && i < ONLINE_BASE.length ? i : -1; };
export function duelDef(lv) { const i = lvIndex(lv); return DUEL_LV && i >= 0 ? DUEL_LV[i] : DUEL; }
export function onlineDef(lv) { const i = lvIndex(lv); return ONLINE_LV && i >= 0 ? ONLINE_LV[i] : ONLINE; }
/** The other teams of an 온라인 토너먼트. */
export const ONLINE_SEATS = 7;
/** A paid 갱신 of a cup's offered prizes costs this share of its fee (one 갱신 a day is free). */
export const CUP_REFRESH_SHARE = 0.1;

// 승리 팩 보관함 (the user's request of 2026-12-19): a won stadium match puts one pack in a free slot; it opens
// after its grade's wait; with every slot taken a win brings no pack.
export const PACK_SLOTS = 4;
/** Minutes to wait, by pack grade 1..5 (루키 … 레전드): a higher grade waits longer. */
// 1 분 ~ 1 시간 since 2026-12-21 (the user's "팩 시간 훨씬 짧게"; 10 분, 30 분, 2, 6 and 12 시간 before). The numbers are ours.
// A pack already waiting is shortened too: normalizeLeague never lets a pack wait longer than its grade's time.
export const PACK_WAIT_MIN = freeze([1, 5, 15, 30, 60]);
export const LOG_MAX = 20;
export const USED_MAX = 40;
const TROPHY_MAX = 1e12;
const COUNT_MAX = Number.MAX_SAFE_INTEGER;

const STAT_KEYS = ['p', 'w', 'd', 'l', 'up', 'down', 'cp', 'cw', 'won', 'paid'];

/** A fresh save.league. */
export function newLeague() {
  return {
    v: 1,
    lv: 1,            // current league 1..5
    peak: 1,          // the highest league reached
    tr: 0,            // 트로피
    shield: 0,        // matches of promotion protection left
    used: [],         // `at` of the finished teams that already played their 출전 (newest first)
    // p matches · w / d / l · up promotions · down relegations · cp cup runs · cw cups won · won prize coins · paid fees
    stat: { p: 0, w: 0, d: 0, l: 0, up: 0, down: 0, cp: 0, cw: 0, won: 0, paid: 0 },
    log: [],          // the last LOG_MAX matches, newest first (league.js writes them)
    run: null,        // the tournament in progress
    cups: {},         // { [cupId]: n } how many times its offers were replaced (갱신 or a finished run)
    freeRefresh: null, // the local date the free 갱신 was used
    packs: [],        // 승리 팩 보관함: [{ g: grade 1..5, at: when it was won (ms), open: when it may be opened (ms) }], at most PACK_SLOTS
    pk: null,         // the 승부차기 that waits for the player (league.js), or null
    on: null,         // the 온라인 토너먼트 in progress (league.js), or null
    dl: null,         // the hand-played 온라인 대전 that has kicked off and is not settled yet: { t, at } (league.js), or null
    // rb, ln: what its 트로피 are counted on (RANK_BASIS). Only where the amounts were scaled, so a league of the
    // first tables keeps the shape it always had.
    ...(K > 1 ? { rb: K, ln: RANK_BASIS } : {}),
  };
}

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
function get(o, k) {
  try { return o == null ? undefined : o[k]; } catch { return undefined; }
}
function int(x, def, lo, hi) {
  const n = typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x) : NaN;
  if (!Number.isFinite(n)) return def;
  return Math.min(hi, Math.max(lo, Math.trunc(n)));
}
const has = (list, id) => list.some((x) => x.id === id);
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Dates a day book keeps beside its own (league.js turnDay). */
export const DAYS_KEPT = 40;

/** The 난이도 of a stored match or run: v 1 or 2, absent on 쉬움 and in everything from before 2026-12-27. */
const putLevel = (out, raw) => { const v = levelNo(get(raw, 'v')); if (v) out.v = v; };

/** `old`: the row's 트로피 are still in the unit of 2026-12-22. */
function normLog(raw, old = false) {
  if (!isObj(raw)) return null;
  const k = get(raw, 'k');
  const id = get(raw, 'id');
  const table = k === 's' ? STADIUMS : k === 'x' ? SPECIALS : k === 'c' ? CUPS : k === 'o' ? [ONLINE] : k === 'd' ? [DUEL] : null;
  if (!table || typeof id !== 'string' || !has(table, id)) return null;
  const r = get(raw, 'r');
  if (r !== 'W' && r !== 'D' && r !== 'L') return null;
  const opp = get(raw, 'opp');
  const out = {
    t: int(get(raw, 't'), 0, 0, COUNT_MAX), k, id,
    opp: typeof opp === 'string' && opp.length <= 12 && /^[A-Z0-9]+$/.test(opp) ? opp : '',
    r,
    gf: int(get(raw, 'gf'), 0, 0, 99), ga: int(get(raw, 'ga'), 0, 0, 99),
    pk: null,
    dc: int(get(raw, 'dc'), 0, -1e9, 1e9), dt: int(get(raw, 'dt'), 0, -TROPHY_MAX, TROPHY_MAX),
  };
  const pk = get(raw, 'pk');
  if (Array.isArray(pk) && pk.length === 2) out.pk = [int(pk[0], 0, 0, 99), int(pk[1], 0, 0, 99)];
  if (old && out.dt) out.dt = out.dt > 0 ? gainOf(out.dt) : -lossOf(-out.dt);
  if (k === 'c' || k === 'o') out.rd = int(get(raw, 'rd'), 1, 1, CUP_ROUNDS.length);
  if (k !== 'o' && k !== 'd') putLevel(out, raw);
  return out;
}

/**
 * The tournament in progress: { cup, at, n, formation, ids, won, seed } (+ bx: true when the 베스트 VII plays it) or null. formation / ids are checked
 * by the caller's `teamOk(formation, ids)` (logic.js knows the cards), which returns the clean ids or null.
 */
function normRun(raw, teamOk) {
  if (!isObj(raw)) return null;
  const cup = get(raw, 'cup');
  if (typeof cup !== 'string' || !has(CUPS, cup)) return null;
  const formation = get(raw, 'formation');
  const ids = typeof teamOk === 'function' ? teamOk(formation, get(raw, 'ids')) : null;
  if (!ids) return null;
  const won = int(get(raw, 'won'), 0, 0, CUP_ROUNDS.length);
  if (won >= CUP_ROUNDS.length) return null; // a finished run is never stored
  const out = {
    cup, at: int(get(raw, 'at'), 0, 0, COUNT_MAX), n: int(get(raw, 'n'), 0, 0, COUNT_MAX),
    formation: String(formation), ids, won, seed: int(get(raw, 'seed'), 0, 0, 0xffffffff),
  };
  if (get(raw, 'bx') === true) out.bx = true;
  // how much stronger this run's opponents are (a further run on one day, CUP_DAY_STEP); absent for the first
  const up = int(get(raw, 'up'), 0, 0, CUP_UP_MAX);
  if (up > 0) out.up = up;
  putLevel(out, raw);
  return out;
}

const UID_RE = /^[A-Za-z0-9_\-.~:@+]{1,128}$/;
const SEAT_NAME_MAX = 24;
const SEAT_STARS_MAX = 10;   // league.js caps a seat's stars at logic.ENH_MAX when it builds the team
const SEAT_SHIFT_MAX = 60;

/**
 * One of the seven other teams of an 온라인 토너먼트: an account's 베스트 VII as it was when the run started
 * { u: account id, n: name, f: formation, ids: [7], st: [7 stars] }, or a lab squad { b: squad id, sh: OVR shift }.
 */
function normSeat(raw, teamOk) {
  if (!isObj(raw)) return null;
  const b = get(raw, 'b');
  if (typeof b === 'string') {
    if (!/^[A-Z0-9]{1,12}$/.test(b)) return null;
    return { b, sh: int(get(raw, 'sh'), 0, -SEAT_SHIFT_MAX, SEAT_SHIFT_MAX) };
  }
  const u = get(raw, 'u');
  if (typeof u !== 'string' || !UID_RE.test(u)) return null;
  const f = get(raw, 'f');
  const ids = typeof teamOk === 'function' ? teamOk(f, get(raw, 'ids')) : null;
  if (!ids) return null;
  const st = get(raw, 'st');
  const n = get(raw, 'n');
  // eslint-disable-next-line no-control-regex -- a stored name never carries control characters
  const name = typeof n === 'string' ? n.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, SEAT_NAME_MAX) : '';
  return { u, n: name, f: String(f), ids, st: ids.map((_, i) => int(Array.isArray(st) ? st[i] : 0, 0, 0, SEAT_STARS_MAX)) };
}

/**
 * The 온라인 토너먼트 in progress: { at, formation, ids, won, seed, fee, opps: [ONLINE_SEATS seats] } (+ bx: true when the
 * 베스트 VII plays it) or null. A run with a broken seat is dropped whole: its bracket would not be the one that was shown.
 */
function normOnline(raw, teamOk) {
  if (!isObj(raw)) return null;
  const formation = get(raw, 'formation');
  const ids = typeof teamOk === 'function' ? teamOk(formation, get(raw, 'ids')) : null;
  if (!ids) return null;
  const won = int(get(raw, 'won'), 0, 0, CUP_ROUNDS.length);
  if (won >= CUP_ROUNDS.length) return null; // a finished run is never stored
  const seats = get(raw, 'opps');
  if (!Array.isArray(seats) || seats.length !== ONLINE_SEATS) return null;
  const opps = [];
  for (const x of seats) {
    const seat = normSeat(x, teamOk);
    if (!seat) return null;
    opps.push(seat);
  }
  const out = {
    at: int(get(raw, 'at'), 0, 0, COUNT_MAX), formation: String(formation), ids, won,
    seed: int(get(raw, 'seed'), 0, 0, 0xffffffff), fee: int(get(raw, 'fee'), 0, 0, COUNT_MAX), opps,
  };
  if (get(raw, 'bx') === true) out.bx = true;
  // the league the run was entered in (its prizes, onlineDef); a run from before 2026-12-21 has none and pays the flat ones
  const lv = int(get(raw, 'lv'), 0, 0, 99);
  if (lv > 0) out.lv = lv;
  return out;
}

/**
 * The shootout that waits: { k: 's' | 'x' | 'c' | 'o', id, at, formation, ids, seed, opp, gf, ga, fee, my: [0 | 1], op: [0 | 1] }
 * (+ bx: true for the 베스트 VII) or null. gf = ga (it was level); `my` and `op` are equally long, or `my` one longer (kicks are stored
 * in pairs; between the two kicks of a pair the opponent's waits for the way of the player's keeper). A tournament's shootout needs its run (`run`: the normalized run), an 온라인 토너먼트's its run (`on`).
 */
const PK_KICKS_MAX = 30;
function normPk(raw, teamOk, run, on) {
  if (!isObj(raw)) return null;
  const k = get(raw, 'k');
  const id = get(raw, 'id');
  if (typeof id !== 'string') return null;
  if (k === 'c') { if (!run || run.cup !== id) return null; }
  else if (k === 'o') { if (!on || id !== ONLINE.id) return null; }
  else if (k === 'x') { if (!has(SPECIALS, id)) return null; }
  else if (k === 's') { if (!has(STADIUMS, id)) return null; }
  else return null;
  const formation = get(raw, 'formation');
  const ids = typeof teamOk === 'function' ? teamOk(formation, get(raw, 'ids')) : null;
  if (!ids) return null;
  const opp = get(raw, 'opp');
  if (typeof opp !== 'string' || !/^[A-Za-z0-9_-]{1,24}$/.test(opp)) return null;
  const gf = int(get(raw, 'gf'), -1, -1, 99);
  if (gf < 0 || int(get(raw, 'ga'), -1, -1, 99) !== gf) return null;
  const kicks = (x) => (Array.isArray(x) ? x.slice(0, PK_KICKS_MAX).map((v) => (v === 1 || v === true ? 1 : 0)) : []);
  // kicks come in pairs (the player's, then the opponent's): a stored half pair is dropped
  let my = kicks(get(raw, 'my'));
  let op = kicks(get(raw, 'op'));
  // (equally long, or mine one longer: since 2026-12-26 the opponent's kick of a pair waits for the way the player's keeper goes, league.js shootoutDive)
  op = op.slice(0, my.length);
  my = my.slice(0, op.length + 1);
  const out = {
    k, id, at: int(get(raw, 'at'), 0, 0, COUNT_MAX), formation: String(formation), ids,
    seed: int(get(raw, 'seed'), 0, 0, 0xffffffff), opp, gf, ga: gf, fee: int(get(raw, 'fee'), 0, 0, COUNT_MAX), my, op,
  };
  if (get(raw, 'bx') === true) out.bx = true;
  if (k === 's' || k === 'x') putLevel(out, raw);
  if (get(raw, 'fm') === 1) out.fm = 1;   // kicked off since the opponents have a form (league.js opponent)
  return out;
}

/**
 * The hand-played match that waits (league.js 직접 하는 경기): { k: 's' | 'x' | 'c', id, at, formation, ids, seed, fee, t (kick-off, ms), n (how often it was
 * opened), c (its clock, s), e (0 | 1 연장전 | 2 승부차기), g: [[side, slot, minute]] } (+ bx: true for the 베스트 VII) or null. A
 * tournament's needs its run.
 */
function normHand(raw, teamOk, run) {
  if (!isObj(raw)) return null;
  const k = get(raw, 'k'), id = get(raw, 'id');
  if (k === 'c' ? !run || run.cup !== id : !(k === 's' ? has(STADIUMS, id) : k === 'x' && has(SPECIALS, id))) return null;
  const formation = get(raw, 'formation'), ids = typeof teamOk === 'function' ? teamOk(formation, get(raw, 'ids')) : null;
  if (!ids) return null;
  const g = get(raw, 'g');
  const out = {
    k, id, at: int(get(raw, 'at'), 0, 0, COUNT_MAX), formation: String(formation), ids, seed: int(get(raw, 'seed'), 0, 0, 0xffffffff), fee: int(get(raw, 'fee'), 0, 0, COUNT_MAX),
    t: int(get(raw, 't'), 0, 0, COUNT_MAX), n: int(get(raw, 'n'), 99, 1, 99), c: int(get(raw, 'c'), 0, 0, 999), e: int(get(raw, 'e'), 0, 0, 2),
    g: (Array.isArray(g) ? g : []).filter(Array.isArray).slice(0, 60).map((x) => [x[0] === 1 ? 1 : 0, int(x[1], 0, -7, 6), int(x[2], 1, 1, 90)]),
  };
  if (get(raw, 'bx') === true) out.bx = true;
  if (k !== 'c') putLevel(out, raw);
  return out;
}

/** A day book: { d: date, n: what was counted on it, h: { [another date]: n } } (league.js bestXIDay, cupDay) or null. */
function normDays(raw, countOf) {
  const d = get(raw, 'd'), n = countOf(get(raw, 'n')), rest = get(raw, 'h');
  if (typeof d !== 'string' || !DATE_KEY_RE.test(d) || n === null) return null;
  const h = {};
  if (isObj(rest)) for (const k of Object.keys(rest).filter((x) => x !== d && DATE_KEY_RE.test(x)).sort().slice(-DAYS_KEPT)) { const c = countOf(rest[k]); if (c !== null) h[k] = c; }
  return Object.keys(h).length ? { d, n, h } : { d, n };
}

/**
 * The season kept in the save: { s: its number, n: matches in it, top: the most 트로피 above the line, best: the highest rank
 * ever, log: [{ s, r, top }] newest first, u: { s, n, top, cut } what the last close did (absent before the first) } or null.
 * best = the highest rank a save's note tells of, when the season itself was lost (logic.js readNote); unit = by what its
 * 트로피 are still to be divided.
 */
function normSeason(raw, best = 0, unit = 1) {
  const no = (x) => int(x, -1, -1, 1200000);
  const s = no(get(raw, 's'));
  if (s < SEASON.first) return best > 0 ? { s: SEASON.first, n: 0, top: 0, best, log: [] } : null;
  const R = SEASON.ranks.length, tr = (x) => Math.floor(int(x, 0, 0, TROPHY_MAX) / unit);
  const out = { s, n: int(get(raw, 'n'), 0, 0, COUNT_MAX), top: tr(get(raw, 'top')), best: Math.max(best, int(get(raw, 'best'), 0, 0, R)), log: [] };
  const log = get(raw, 'log');
  for (const e of Array.isArray(log) ? log : []) {
    if (!isObj(e) || out.log.length >= SEASON_LOG_MAX) continue;
    const es = no(get(e, 's')), r = int(get(e, 'r'), 0, 0, R);
    if (es < SEASON.first || r < 1) continue;
    out.log.push({ s: es, r, top: tr(get(e, 'top')) });
    out.best = Math.max(out.best, r);
  }
  const u = get(raw, 'u'), us = no(get(u, 's'));
  if (us >= SEASON.first && us < s) out.u = { s: us, n: int(get(u, 'n'), 0, 0, COUNT_MAX), top: tr(get(u, 'top')), cut: tr(get(u, 'cut')) };
  return out;
}

/** A run of the 연구실 대회 as it may stand in a save (league.js lcNew), or null. */
function normLc(x) {
        if (!isObj(x)) return null;
        const labs = get(x, 'labs'), sq = get(x, 'sq'), pw = get(x, 'pw');
        if (![labs, sq, pw].every((a) => Array.isArray(a) && a.length === 3) || !labs.every((c) => typeof c === 'string' && /^[A-Z]{1,4}$/.test(c)) || !sq.every((c) => typeof c === 'string' && /^[A-Z0-9]{1,12}$/.test(c))) return null;
        const score = (m, keys) => (isObj(m) ? Object.fromEntries(keys.map((k) => [k, int(get(m, k), 0, k === 'a' || k === 'b' || k === 'w' ? -1 : 0, k === 'a' || k === 'b' || k === 'w' ? 2 : 99)])) : null);
        const list = (v, keys, most) => (Array.isArray(v) ? v.slice(0, most).map((m) => score(m, keys)).filter(Boolean) : []);
        const po = (Array.isArray(get(x, 'po')) ? get(x, 'po') : []).slice(0, 3).map((m) => { const o = score(m, ['a', 'b', 'ga', 'gb']); if (!o) return null; const pk = get(m, 'pk'); o.pk = Array.isArray(pk) && pk.length === 2 ? [int(pk[0], 0, 0, 99), int(pk[1], 0, 0, 99)] : null; o.w = int(get(m, 'w'), -1, -1, 2); return o; }).filter(Boolean);
        return { labs: labs.slice(), sq: sq.slice(), pw: pw.map((n) => int(n, 0, 0, 200)), seed: int(get(x, 'seed'), 1, 1, 0xffffffff), unit: int(get(x, 'unit'), 0, 0, 1e9), my: list(get(x, 'my'), ['gf', 'ga'], 3), ot: list(get(x, 'ot'), ['a', 'b', 'ga', 'gb'], 3), po, out: int(get(x, 'out'), 0, 0, 4), won: int(get(x, 'won'), 0, 0, 1e9) };
      }

/**
 * Coerces any stored value into a valid save.league (never throws; a missing or broken one is a fresh
 * league). Idempotent, and a league written by the game comes back with the same keys in the same order.
 * note = { lv, peak, best }: what the save noted for the case that an older build drops keys of the league (logic.js readNote).
 */
export function normalizeLeague(raw, teamOk, note = null) {
  const out = newLeague();
  try {
    if (!isObj(raw)) return out;
    out.tr = int(get(raw, 'tr'), 0, 0, TROPHY_MAX);
    out.lv = int(get(raw, 'lv'), 1, 1, LEAGUE_MAX);
    out.peak = Math.max(out.lv, int(get(raw, 'peak'), out.lv, 1, LEAGUE_MAX));
    out.shield = int(get(raw, 'shield'), 0, 0, PROMO_SHIELD);
    // the lines moved twice (2026-12-21 and -22), then the unit (-23): counted in today's, once
    const ln = get(raw, 'ln'), old = K > 1 && ln !== RANK_BASIS;   // old: the log and the season are still in the numbers of 2026-12-22
    if (old) {
      const back = !!note && ln !== 22;   // it was counted on the lines of 2026-12-22 before a build of the day before had it
      const now = rebase(out.tr, back ? leagueBack(out.tr, out.lv, note.lv) : out.lv, back || ln === 22 ? 22 : get(raw, 'rb'));
      if (now.lv < out.lv) out.shield = 0;
      out.tr = Math.min(TROPHY_MAX, now.tr);
      out.lv = now.lv;
      out.peak = Math.max(back ? note.peak : out.peak, out.lv);
    }
    const used = get(raw, 'used');
    if (Array.isArray(used)) {
      for (const x of used) {
        const n = int(x, -1, -1, COUNT_MAX);
        if (n >= 0 && !out.used.includes(n) && out.used.length < USED_MAX) out.used.push(n);
      }
    }
    const st = get(raw, 'stat');
    if (isObj(st)) for (const k of STAT_KEYS) out.stat[k] = int(get(st, k), 0, 0, COUNT_MAX);
    const log = get(raw, 'log');
    if (Array.isArray(log)) {
      for (const e of log) {
        let row = null;
        try { row = normLog(e, old); } catch { row = null; }
        if (row && out.log.length < LOG_MAX) out.log.push(row);
      }
    }
    try { out.run = normRun(get(raw, 'run'), teamOk); } catch { out.run = null; }
    const cups = get(raw, 'cups');
    if (isObj(cups)) {
      for (const k of Object.keys(cups)) {
        if (!has(CUPS, k)) continue;
        const n = int(get(cups, k), 0, 0, COUNT_MAX);
        if (n > 0) out.cups[k] = n;
      }
    }
    const fr = get(raw, 'freeRefresh');
    out.freeRefresh = typeof fr === 'string' && DATE_KEY_RE.test(fr) ? fr : null;
    const packs = get(raw, 'packs');
    if (Array.isArray(packs)) {
      for (const p of packs) {
        if (!isObj(p) || out.packs.length >= PACK_SLOTS) continue;
        const g = Number(get(p, 'g'));
        const at = int(get(p, 'at'), -1, -1, COUNT_MAX);
        if (!Number.isInteger(g) || g < 1 || g > PACK_WAIT_MIN.length || at < 0) continue;
        // never later than the grade's own wait after it was won (a hand-edited or clock-skewed value)
        const open = Math.min(int(get(p, 'open'), at, 0, COUNT_MAX), at + PACK_WAIT_MIN[g - 1] * 60000);
        out.packs.push({ g, at, open });
      }
    }
    try { out.on = normOnline(get(raw, 'on'), teamOk); } catch { out.on = null; }
    try { out.pk = normPk(get(raw, 'pk'), teamOk, out.run, out.on); } catch { out.pk = null; }
    const dl = get(raw, 'dl');
    if (isObj(dl) && Number.isFinite(Number(get(dl, 'at')))) out.dl = { t: int(get(dl, 't'), 0, 0, COUNT_MAX), at: Number(get(dl, 'at')) };
    // what a league gets on the way, in the order it got it: bxd = the 베스트 VII's stadium matches of a day (n = how many),
    // cd = the tournaments entered on it (n = { [cupId]: runs }), sn = the 레전드 시즌 (league.js syncSeason)
    const later = {
      bxd: (x) => normDays(x, (n) => int(n, 0, 0, 9999)),
      cd: (x) => normDays(x, (runs) => {
        if (!isObj(runs)) return null;
        const n = {};
        for (const k of Object.keys(runs)) { const c = has(CUPS, k) ? int(get(runs, k), 0, 0, 9999) : 0; if (c > 0) n[k] = c; }
        return n;
      }),
      lm: (x) => normHand(x, teamOk, out.run),   // a hand-played match in progress
      // 아레나 (league.js playArena, 2026-12-26): ard = the runs begun on a day, ar = the run in progress - rounds won, the pot, the accounts met
      ard: (x) => normDays(x, (n) => int(n, 0, 0, 9999)),
      // 연구실 대회 (league.js lcNew, 2026-12-26): the 베스트 VII's run - the labs, their squads and strengths, the matches so far
      lc: (x) => normLc(x),
      // 드래프트 대회 (league.js startDraftCup, 2026-12-26): a run as the 연구실 대회's, with the drafted team that plays, the 선호 연구실 and the run's own stars
      dc: (x) => {
        const lc = normLc(x);
        if (!lc) return null;
        const fav = get(x, 'fav'), team = get(x, 'team'), enh = get(x, 'enh'), ids = isObj(team) && Array.isArray(get(team, 'ids')) ? get(team, 'ids') : null;
        if (typeof fav === 'string' && /^[A-Z]{1,4}$/.test(fav)) lc.fav = fav;
        if (ids && ids.length === 7 && ids.every((id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(id)) && typeof get(team, 'formation') === 'string' && /^[0-9]{3,4}$/.test(get(team, 'formation'))) lc.team = { formation: get(team, 'formation'), ids: ids.slice() };
        lc.at = int(get(x, 'at'), 0, 0, 9e15);
        lc.enh = {};
        if (isObj(enh)) for (const id of Object.keys(enh).slice(0, 40)) { const n = int(enh[id], 0, 0, 5); if (n > 0 && /^[A-Za-z0-9_-]{1,24}$/.test(id)) lc.enh[id] = n; }
        lc.spent = int(get(x, 'spent'), 0, 0, 1e12);
        return lc;
      },
      ar: (x) => (isObj(x) ? { k: int(get(x, 'k'), 0, 0, STADIUMS.length - 1), pot: int(get(x, 'pot'), 0, 0, 1e9), met: (Array.isArray(get(x, 'met')) ? get(x, 'met') : []).filter((u) => typeof u === 'string' && /^[A-Za-z0-9_\-.~:@+]{1,128}$/.test(u)).slice(0, STADIUMS.length), ...(get(x, 'live') ? { live: 1 } : {}) } : null),
      sn: (x) => normSeason(x, note ? note.best : 0, old ? TROPHY_UNIT : 1),
    };
    for (const k of new Set([...Object.keys(raw).filter((x) => Object.prototype.hasOwnProperty.call(later, x)), 'sn'])) {
      const v = later[k](get(raw, k));
      if (v) out[k] = v;
    }
  } catch { /* keep what was read */ }
  return out;
}
