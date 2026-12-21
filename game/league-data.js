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
/**
 * What a defeat costs in coins, in fees (the user's "경기장 1~3은 패배시 건거의 1배, 4~6은 건거의 2배, 7~9는 건거의 3배
 * 잃게 돈", 2026-12-21): the fee itself in stadiums 1-3, twice the fee in 4-6, three times in 7-9. The 스페셜 경기장
 * keep 1. The 트로피 a defeat takes stay the fee's number.
 */
export const LOSS_FEES = freeze({ s1: 1, s2: 1, s3: 1, s4: 2, s5: 2, s6: 2, s7: 3, s8: 3, s9: 3 });
const tuneMatch = (d) => ({ ...d, fee: d.fee * K, coins: d.coins * K, trophies: d.trophies * K, loss: LEGACY ? 1 : LOSS_FEES[d.id] || 1, opp: LEGACY ? OPP_LEGACY[d.id] : d.opp });
const tuneCup = (d) => ({ ...d, fee: d.fee * K, miles: d.miles.map((m) => m * K), opp: LEGACY ? OPP_LEGACY[d.id] : d.opp });

/** Leagues 1-5, named after the card grades. min = 트로피 to be promoted into it. */
export const LEAGUES = freeze([
  { lv: 1, id: 'rook', name: '루키 리그', en: 'ROOKIE', min: 0 },
  { lv: 2, id: 'reg', name: '주전 리그', en: 'REGULAR', min: 1000 },
  { lv: 3, id: 'ace', name: '에이스 리그', en: 'ACE', min: 10000 },
  { lv: 4, id: 'star', name: '스타 리그', en: 'STAR', min: 60000 },
  { lv: 5, id: 'leg', name: '레전드 리그', en: 'LEGEND', min: 250000 },
].map((d) => ({ ...d, min: d.min * K })));
export const LEAGUE_MAX = LEAGUES.length;
/** A league is lost when the 트로피 fall under this share of its `min` (the buffer against flip-flopping). */
export const RELEGATION_SHARE = 0.8;
/** Matches after a promotion during which the player cannot be relegated. */
export const PROMO_SHIELD = 3;

/**
 * How often a team wins (and loses) by how far its 경기력 is above the opponent's strength: percent at the margins
 * WIN_CURVE_FROM .. WIN_CURVE_FROM + 20, measured with the real match engine (tools/measure-rec.mjs, 6,000 matches
 * a point, teams as a draft makes them; 2026-12-21, the user's "경기장 별 추천 오버롤을 더 잘맞게"). One curve per
 * kind of match: plain (a stadium), ko (a tournament round or 무승부 없음: a draw goes to the shootout), five
 * (5 대 5) and chem2 (케미 2배). league.js reads the 추천 오버롤 and the chosen team's 예상 승률 from them. Measure
 * again when sim.js changes how goals fall (tests/league.test.js checks a few points).
 */
export const WIN_CURVE_FROM = -8;
export const WIN_CURVES = freeze({
  plain: { win: [0, 0, 0, 0, 0.2, 2.3, 6.4, 12.2, 20.4, 31.3, 43.7, 57.3, 72.1, 85.2, 95, 98.3, 99.7, 100, 100, 100, 100], loss: [99.9, 99.3, 96.5, 89.8, 78.6, 64.6, 49.2, 36.4, 24.7, 15.7, 7.9, 3.2, 1, 0.1, 0, 0, 0, 0, 0, 0, 0] },
  ko: { win: [0, 0.3, 1.6, 4.1, 9.4, 17, 26.7, 37.5, 49.6, 58.6, 68.8, 79.3, 87.9, 94.1, 97.9, 99.3, 99.9, 100, 100, 100, 100], loss: [100, 99.7, 98.4, 95.9, 90.6, 83, 73.3, 62.5, 50.4, 41.4, 31.2, 20.7, 12.1, 5.9, 2.1, 0.7, 0.1, 0, 0, 0, 0] },
  five: { win: [0, 0, 0, 0.2, 0.6, 1.9, 5.3, 9.1, 17.6, 27.7, 39.8, 54, 67.8, 78.3, 88, 94.6, 97.9, 99.5, 99.9, 100, 100], loss: [99.5, 98.1, 94.6, 87.7, 79, 67.3, 52.3, 39, 27, 16.7, 10.2, 4.4, 1.7, 0.7, 0.2, 0, 0, 0, 0, 0, 0] },
  chem2: { win: [0, 0, 0.1, 0.7, 2.2, 6, 11.7, 19.7, 29.3, 42.4, 54.5, 69.4, 82.8, 92, 97, 99.4, 99.8, 100, 100, 100, 100], loss: [98.8, 96.3, 90, 79.4, 66.8, 52.6, 39.4, 27.7, 18.8, 9.9, 4.5, 1.7, 0.5, 0, 0, 0, 0, 0, 0, 0, 0] },
});

/**
 * The nine stadiums. fee -> prize coins + prize trophies are the user's amounts (2026-12-19).
 * lv = the league that opens it; bx = the 베스트 VII rating it also asks for (0 = none; our stand-in for
 * the reference's player level); opp = the opponent's mean OVR (league.js scales a lab squad to it).
 * opp was set with the real match engine (2026-12-19, 4,000 matches each, drafted teams rated 82-86): a team
 * without 강화 stars wins / draws / loses about 59/17/24 % at s1, 47/18/34 at s2, 40/18/41 at s3, 32/19/50 at s5,
 * 26/16/58 at s6, 21/16/62 at s8 and 17/14/69 at s9; with +4 OVR of stars about 40/19/41 at s6, with +8 about
 * 48/18/34 at s8 and 40/18/42 at s9 - the upper stadiums are for teams whose cards have stars.
 */
// 2026-12-21, the user's balance ("경기장 9개니까 올라갈수록 … 추천 OVR 5씩 증가하게", "아 75"): the 추천 오버롤 of the
// nine stadiums is 75, 80, 85, 90, 95, 100, 105, 110, 115 - the opponent's strength is 4 under it (71 ... 111, the
// margin that wins seven matches in ten by WIN_CURVES.plain). The specials and the tournaments stand beside the
// stadiums of their league. The win rates in the comment above were measured with the strengths before this.
export const STADIUMS = freeze([
  { id: 's1', lv: 1, name: '연구동 앞 잔디밭', fee: 25, coins: 50, trophies: 50, bx: 0, opp: 71, art: 'lawn' },
  { id: 's2', lv: 1, name: '기숙사 뒤 흙운동장', fee: 250, coins: 500, trophies: 500, bx: 0, opp: 76, art: 'dirt' },
  { id: 's3', lv: 2, name: '체육관 옆 풋살장', fee: 1000, coins: 2000, trophies: 2000, bx: 0, opp: 81, art: 'cage' },
  { id: 's4', lv: 2, name: '학생회관 인조잔디 구장', fee: 2000, coins: 4000, trophies: 4000, bx: 0, opp: 86, art: 'turf' },
  { id: 's5', lv: 3, name: '본관 앞 중앙 운동장', fee: 4000, coins: 8000, trophies: 8000, bx: 0, opp: 91, art: 'track' },
  { id: 's6', lv: 3, name: '공학관 옥상 구장', fee: 8000, coins: 16000, trophies: 16000, bx: 0, opp: 96, art: 'roof' },
  { id: 's7', lv: 4, name: '종합운동장 보조 구장', fee: 16000, coins: 32000, trophies: 32000, bx: 0, opp: 101, art: 'stand' },
  { id: 's8', lv: 4, name: '종합운동장 주경기장', fee: 25000, coins: 50000, trophies: 50000, bx: 90, opp: 106, art: 'bowl' },
  { id: 's9', lv: 5, name: '대학 연합 결승 경기장', fee: 32000, coins: 64000, trophies: 64000, bx: 95, opp: 111, art: 'final' },
].map(tuneMatch));

/**
 * 스페셜 경기장: one is open at a time, SPECIAL_DAYS local days each, in this order (league.js currentSpecial).
 * twist: 'five' (GK + the 4 strongest of each side play) · 'nodraw' (a draw goes to penalties) ·
 * 'chem2' (the chemistry bonus counts twice) · 'glory' (no prize coins, 트로피 only).
 */
export const SPECIALS = freeze([
  { id: 'x1', lv: 4, name: '옥상 풋살 코트', fee: 10000, coins: 20000, trophies: 20000, bx: 0, opp: 101, twist: 'five', twistName: '5 대 5', twistText: '골키퍼와 가장 강한 4명만 뛰어요', art: 'court' },
  { id: 'x2', lv: 4, name: '야간 조명 경기', fee: 10000, coins: 20000, trophies: 20000, bx: 0, opp: 101, twist: 'nodraw', twistName: '무승부 없음', twistText: '비기면 승부차기로 끝까지 가요', art: 'night' },
  { id: 'x3', lv: 5, name: '개교기념 더비', fee: 26000, coins: 52000, trophies: 52000, bx: 90, opp: 109, twist: 'chem2', twistName: '케미 2배', twistText: '케미 보너스가 두 배로 들어가요', art: 'derby' },
  { id: 'x4', lv: 5, name: '명예의 전당 초청전', fee: 30000, coins: 0, trophies: 90000, bx: 95, opp: 111, twist: 'glory', twistName: '트로피만', twistText: '코인 상금 없이 트로피를 크게 걸어요', art: 'hall' },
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
  { id: 't1', lv: 1, name: '새내기 컵', fee: 100, miles: [50, 75, 150], bx: 0, opp: [70, 73, 76],
    prizes: [{ kind: 'card', tier: 'reg', n: 1 }, { kind: 'pack', grade: 1, n: 1 }, { kind: 'item', pick: [['reroll', 2], ['charm', 3]] }] },
  { id: 't2', lv: 2, name: '연구실 컵', fee: 2500, miles: [1250, 1875, 3750], bx: 0, opp: [80, 83, 86],
    prizes: [{ kind: 'card', tier: 'ace', n: 1 }, { kind: 'pack', grade: 3, n: 1 }, { kind: 'item', pick: [['mom', 2], ['reroll', 10]] }] },
  { id: 't3', lv: 3, name: '단과대 컵', fee: 10000, miles: [5000, 7500, 15000], bx: 0, opp: [90, 93, 96],
    prizes: [{ kind: 'card', tier: 'star', n: 2 }, { kind: 'pack', grade: 4, n: 2 }, { kind: 'item', pick: [['pick', 1], ['mom', 6]] }] },
  { id: 't4', lv: 4, name: '총장배', fee: 100000, miles: [50000, 75000, 150000], bx: 0, opp: [100, 103, 106],
    prizes: [{ kind: 'card', tier: 'leg', n: 3 }, { kind: 'pack', grade: 5, n: 5 }, { kind: 'item', pick: [['pick', 5]] }] },
  { id: 't5', lv: 5, name: '연합 챔피언스 컵', fee: 150000, miles: [75000, 100000, 225000], bx: 95, opp: [106, 109, 111],
    prizes: [{ kind: 'card', tier: 'leg', n: 4 }, { kind: 'pack', grade: 5, n: 8 }, { kind: 'item', pick: [['pick', 8]] }] },
  { id: 't6', lv: 5, name: '레전드 초청 컵', fee: 200000, miles: [100000, 125000, 250000], bx: 100, opp: [108, 111, 113],
    prizes: [{ kind: 'card', tier: 'leg', n: 5 }, { kind: 'pack', grade: 5, n: 10 }, { kind: 'item', pick: [['pick', 10]] }] },
].map(tuneCup));
export const CUP_ROUNDS = freeze(['8강', '4강', '결승']);

/**
 * 온라인 토너먼트 (the user's "여기에 온라인 토너먼트 하고 친선 경기도 추가해" on the 경기장 tabs, 2026-12-20): eight teams,
 * the three CUP_ROUNDS with the same team. The seven others are other accounts' 베스트 VII as their profiles show
 * them when the run starts (a lab squad takes a seat no account fills). fee is paid once; winning round k+1
 * gives coins[k] and trophies[k]; a loss ends the run and costs no 트로피. The 베스트 VII pays and wins half, as
 * everywhere. The amounts are ours (the user gave none).
 */
export const ONLINE = freeze({ id: 'online', name: '온라인 토너먼트', fee: 100 * K, coins: [100, 200, 400].map((n) => n * K), trophies: [10, 20, 40].map((n) => n * K) });
/**
 * 온라인 대전 (the user's "온라인 대전, 온라인 토너먼트 만들고", 2026-12-20): one match against another account's 베스트 XI,
 * found near the player's own 경기력. No fee. A win gives `coins` and `trophies`, a draw nothing, a loss costs `lose`
 * 트로피 (never under 0, and it never relegates). The 베스트 VII wins and loses half.
 */
export const DUEL = freeze({ id: 'duel', name: '온라인 대전', coins: 100 * K, trophies: 15 * K, lose: 10 * K });
/**
 * By the player's league since the balance pass of 2026-12-21 (the user's "전체 게임 밸런스 황금밸런스로 최대한 조정"):
 * the flat amounts above were a hundredth of what one stadium win pays in the upper leagues, so the two online
 * modes - the only ones against other players - were not worth a match. Our numbers:
 * - 온라인 대전: a win pays what the league's last stadium pays (coins and 트로피), a loss costs a quarter of that
 *   in 트로피 (never under 0, never a relegation, as before), a draw nothing.
 * - 온라인 토너먼트: the fee is a fifth of that amount; the three rounds pay 1, 2 and 4 times the fee in coins and
 *   half of that in 트로피.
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
export const BESTXI_DAY_MAX = LEGACY ? Infinity : 15;
// The 베스트 VII played for half the fee and half the prizes until 2026-12-21 (the user, under the badge "입장료와
// 보상은 절반": "이거 삭제, 즉 반으로 하지마"): now it pays and wins in full, like a drafted team. The tests of the
// first rules keep the half.
export const BESTXI_HALF = LEGACY;
const DUEL_LV = LEGACY ? null : freeze(ONLINE_BASE.map((n) => freeze({ ...DUEL, coins: n, trophies: n, lose: n / 4 })));
const ONLINE_LV = LEGACY ? null : freeze(ONLINE_BASE.map((n) => {
  const fee = n / 5;
  return freeze({ ...ONLINE, fee, coins: freeze([fee, fee * 2, fee * 4]), trophies: freeze([fee / 2, fee, fee * 2]) });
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
    // rb: the AMOUNT_SCALE this league was last ranked by (normalizeLeague). Only where the amounts were scaled,
    // so a league of the first tables keeps the shape it always had.
    ...(K > 1 ? { rb: K } : {}),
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

function normLog(raw) {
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
  if (k === 'c' || k === 'o') out.rd = int(get(raw, 'rd'), 1, 1, CUP_ROUNDS.length);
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
 * (+ bx: true for the 베스트 VII) or null. gf = ga (it was level); `my` and `op` are equally long (kicks are stored
 * in pairs). A tournament's shootout needs its run (`run`: the normalized run), an 온라인 토너먼트's its run (`on`).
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
  const n = Math.min(my.length, op.length);
  my = my.slice(0, n);
  op = op.slice(0, n);
  const out = {
    k, id, at: int(get(raw, 'at'), 0, 0, COUNT_MAX), formation: String(formation), ids,
    seed: int(get(raw, 'seed'), 0, 0, 0xffffffff), opp, gf, ga: gf, fee: int(get(raw, 'fee'), 0, 0, COUNT_MAX), my, op,
  };
  if (get(raw, 'bx') === true) out.bx = true;
  return out;
}

/**
 * Coerces any stored value into a valid save.league (never throws; a missing or broken one is a fresh
 * league). Idempotent, and a league written by the game comes back with the same keys in the same order.
 */
export function normalizeLeague(raw, teamOk) {
  const out = newLeague();
  try {
    if (!isObj(raw)) return out;
    out.tr = int(get(raw, 'tr'), 0, 0, TROPHY_MAX);
    out.lv = int(get(raw, 'lv'), 1, 1, LEAGUE_MAX);
    out.peak = Math.max(out.lv, int(get(raw, 'peak'), out.lv, 1, LEAGUE_MAX));
    out.shield = int(get(raw, 'shield'), 0, 0, PROMO_SHIELD);
    // Ranked again, once, when the lines moved (2026-12-21: every line ten times, "단 기존 플레이어의 트로피는 그대로
    // 유지"; the user's "트로피 60만이면 레전드 리그는 아닌데 레전드 리그로 표시되는 문제"): a save from before keeps its
    // 트로피 and takes the league they reach by the new lines. The highest league it once reached (peak) stays.
    if (K > 1 && get(raw, 'rb') !== K) {
      let fair = 1;
      for (const lg of LEAGUES) if (out.tr >= lg.min) fair = lg.lv;
      if (out.lv > fair) { out.lv = fair; out.shield = 0; }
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
        try { row = normLog(e); } catch { row = null; }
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
    // the 베스트 VII's stadium matches of one day: { d: 'YYYY-MM-DD', n } (league.js bestXIDay); absent until the first
    const bxd = get(raw, 'bxd');
    if (isObj(bxd) && typeof get(bxd, 'd') === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(get(bxd, 'd'))) out.bxd = { d: get(bxd, 'd'), n: int(get(bxd, 'n'), 0, 0, 9999) };
  } catch { /* keep what was read */ }
  return out;
}
